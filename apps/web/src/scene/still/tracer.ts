import type { Vector3 } from 'three'
import { boxOf, type Placed, treeOver } from './geometry.ts'
import type { Pressing } from './pressed.ts'
import cleanCode from './clean.wgsl?raw'
import showCode from './show.wgsl?raw'
import type { Sky } from './sky.ts'
import traceCode from './trace.wgsl?raw'

export type Rgb = [number, number, number]

export const brightness = ([r, g, b]: Rgb) => r * 0.2126 + g * 0.7152 + b * 0.0722

/** How one material looks to the tracer. */
export interface Look {
  color: [number, number, number]
  rough: number
  metal: number
  relief: number
  /** Folder in /textures. */
  texture?: string
  repeat: number
  fuzz: number
  through: number
  /** Metres between the top and the bottom of the texture's surface, or 0 if it is as good as flat. */
  deep: number
  /** For a pile with furniture standing in it: from world x and z to where `Pressing` says how far it is pressed down. */
  press?: [number, number, number, number]
  kind: 'plain' | 'glass' | 'bulb' | 'wood'
}

export interface Pane {
  middle: Vector3
  /** Half the window's width and height, as vectors. */
  across: Vector3
  up: Vector3
  /** Into the room. */
  inward: Vector3
}

export interface Bulb {
  at: Vector3
  radius: number
  /** Light sent in each direction. */
  power: [number, number, number]
}

export interface Model {
  pieces: { placed: Placed; looks: Look[]; lamp: number }[]
  windows: Pane[]
  bulbs: Bulb[]
  pressing: Pressing
}

export interface Eye {
  at: Vector3
  /** The middle of the picture, and from there to its right and top edges, one metre ahead. */
  ahead: Vector3
  right: Vector3
  up: Vector3
}

const KINDS = { plain: 0, glass: 1, bulb: 2, wood: 3 }
const SCENE_BYTES = 192 + 16 * 64
/** Longest the graphics card may work without a pause, in ms, so that looking around again is never held up. */
const SLICE = 40
/** Blur steps in pixels, far to near and back. */
const BLURS = [1, 2, 4, 8, 16]
const PATCH_BYTES = 1048576 * 20

/** The programs for the graphics card. Building them without waiting for them would hold up Pascal's drawing for seconds. */
async function programs(device: GPUDevice, format: GPUTextureFormat) {
  const layout = device.createBindGroupLayout({
    entries: (['uniform', 'read-only-storage', 'read-only-storage', 'read-only-storage', 'storage'] as const).map((type, binding) => ({
      binding,
      visibility: GPUShaderStage.COMPUTE,
      buffer: { type },
    })),
  })
  const [trace, clean, show] = [traceCode, cleanCode, showCode].map((code) => device.createShaderModule({ code })) as [
    GPUShaderModule,
    GPUShaderModule,
    GPUShaderModule,
  ]
  const pass = (entryPoint: string) =>
    device.createComputePipelineAsync({
      layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }),
      compute: { module: clean, entryPoint },
    })
  const [tracing, display, begin, measure, blur] = await Promise.all([
    device.createComputePipelineAsync({ layout: 'auto', compute: { module: trace, entryPoint: 'main' } }),
    device.createRenderPipelineAsync({ layout: 'auto', vertex: { module: show }, fragment: { module: show, targets: [{ format }] } }),
    pass('begin'),
    pass('measure'),
    pass('blur'),
  ])
  return { tracing, display, cleaning: { layout, begin, measure, blur } }
}

async function picture(url: string, size: number) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${url}: ${response.status}`)
  return createImageBitmap(await response.blob(), {
    resizeWidth: size,
    resizeHeight: size,
    resizeQuality: 'high',
    imageOrientation: 'flipY',
    colorSpaceConversion: 'none',
    premultiplyAlpha: 'none',
  })
}

/**
 * Follows light through the flat to make a picture as a camera would see it. It keeps adding runs, so
 * the picture starts rough and settles. It has its own graphics device and canvas, apart from Pascal's.
 */
export class Tracer {
  runs = 0
  private soft = 1
  /** The graphics driver has given up on this device, so nothing more can be drawn with it. */
  lost = false
  /** Runs since the room or its light last changed. */
  private known = 0
  private size = { width: 0, height: 0 }
  private row = 0
  private rows = 64
  private busy = false
  private readonly context: GPUCanvasContext
  private readonly uniforms: GPUBuffer
  private readonly showing: GPUBuffer
  private readonly tracing: GPUComputePipeline
  private readonly display: GPURenderPipeline
  private readonly wrap: GPUSampler
  private light?: GPUBuffer
  private guide?: GPUBuffer
  private clean: GPUBuffer[] = []
  private readonly patches: GPUBuffer
  private readonly cleaning: Awaited<ReturnType<typeof programs>>['cleaning'] & { steps: GPUBuffer[] }
  private model?: { buffers: GPUBuffer[]; group: GPUBindGroup }
  private target?: { trace: GPUBindGroup; show: GPUBindGroup; clean: GPUBindGroup[] }
  private layers = { names: '', colors: null as GPUTexture | null, reliefs: null as GPUTexture | null, surfaces: null as GPUTexture | null }
  private readonly scene = new ArrayBuffer(SCENE_BYTES)
  private estate: GPUTexture[] = []
  private pressed?: GPUTexture

  static async create(canvas: HTMLCanvasElement) {
    const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' })
    if (!adapter) return null
    const big = Math.min(adapter.limits.maxStorageBufferBindingSize, 1 << 30)
    const device = await adapter.requestDevice({
      requiredLimits: {
        maxStorageBufferBindingSize: big,
        maxBufferSize: Math.min(adapter.limits.maxBufferSize, big),
        maxStorageBuffersPerShaderStage: Math.min(adapter.limits.maxStorageBuffersPerShaderStage, 10),
      },
    })
    const format = navigator.gpu.getPreferredCanvasFormat()
    const ready = await programs(device, format).catch((problem: Error) => {
      // Pascal's own view still works.
      console.error('Cannot make pictures on this device', problem.message)
      device.destroy()
    })
    if (!ready) return null
    const tracer = new Tracer(canvas, device, format, ready)
    void device.lost.then(() => {
      tracer.lost = true
    })
    try {
      tracer.estate = await Promise.all(['day', 'lights', 'sunny'].map((name) => tracer.backdrop(`/outside/${name}.webp`)))
    } catch (error) {
      console.error('Could not load the view outside', error)
      tracer.dispose()
      return null
    }
    return tracer
  }

  private readonly canvas: HTMLCanvasElement
  readonly device: GPUDevice

  private constructor(
    canvas: HTMLCanvasElement,
    device: GPUDevice,
    format: GPUTextureFormat,
    { tracing, display, cleaning }: Awaited<ReturnType<typeof programs>>,
  ) {
    this.canvas = canvas
    this.device = device
    this.context = canvas.getContext('webgpu')!
    this.context.configure({ device, format, alphaMode: 'opaque' })
    this.uniforms = device.createBuffer({ size: SCENE_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST })
    this.showing = device.createBuffer({ size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST })
    this.wrap = device.createSampler({
      addressModeU: 'repeat',
      addressModeV: 'repeat',
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
    })
    this.tracing = tracing
    this.display = display
    this.patches = device.createBuffer({ size: PATCH_BYTES, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST })
    this.cleaning = {
      ...cleaning,
      steps: [0, ...BLURS].map(() => device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST })),
    }
  }

  private buffer(data: ArrayBuffer | ArrayBufferView<ArrayBuffer>, least = 64) {
    const buffer = this.device.createBuffer({
      size: Math.max(least, (data.byteLength + 15) & ~15),
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    })
    this.device.queue.writeBuffer(buffer, 0, data)
    return buffer
  }

  private async backdrop(url: string) {
    const response = await fetch(url)
    if (!response.ok) throw new Error(`${url}: ${response.status}`)
    const image = await createImageBitmap(await response.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
    const size = [image.width, image.height]
    const texture = this.device.createTexture({
      size,
      format: 'rgba8unorm',
      mipLevelCount: 6,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    })
    this.device.queue.copyExternalImageToTexture({ source: image }, { texture }, size)
    image.close()
    this.shrink(texture, 1)
    return texture
  }

  private async textures(names: string[], size: number) {
    const key = `${size} ${names.join()}`
    if (this.layers.names === key) return
    const count = Math.max(1, names.length)
    const make = (format: GPUTextureFormat) =>
      this.device.createTexture({
        size: [size, size, Math.max(2, count)],
        format,
        mipLevelCount: Math.log2(size) + 1,
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
      })
    const next = { names: key, colors: make('rgba8unorm-srgb'), reliefs: make('rgba8unorm'), surfaces: make('rgba8unorm') }
    await Promise.all(
      names.flatMap((name, layer) =>
        (['color', 'normal', 'surface'] as const).map(async (map) => {
          const to = { color: next.colors, normal: next.reliefs, surface: next.surfaces }[map]
          const image = await picture(`/textures/${name}/${map}.webp`, size)
          this.device.queue.copyExternalImageToTexture({ source: image }, { texture: to, origin: [0, 0, layer] }, [size, size])
          image.close()
        }),
      ),
    )
    for (const t of [next.colors, next.reliefs, next.surfaces]) this.shrink(t, count)
    for (const t of [this.layers.colors, this.layers.reliefs, this.layers.surfaces]) t?.destroy()
    this.layers = next
  }

  /** Fills in the smaller copies of each texture. */
  private shrink(texture: GPUTexture, layers: number) {
    const module = this.device.createShaderModule({
      code: `@group(0) @binding(0) var t: texture_2d<f32>; @group(0) @binding(1) var s: sampler;
        struct O { @builtin(position) p: vec4f, @location(0) uv: vec2f }
        @vertex fn v(@builtin(vertex_index) i: u32) -> O { let q = vec2f(f32(i & 1u) * 2.0, f32(i >> 1u) * 2.0); return O(vec4f(q.x * 2.0 - 1.0, 1.0 - q.y * 2.0, 0.0, 1.0), q); }
        @fragment fn f(o: O) -> @location(0) vec4f { return textureSample(t, s, o.uv); }`,
    })
    const pipeline = this.device.createRenderPipeline({
      layout: 'auto',
      vertex: { module },
      fragment: { module, targets: [{ format: texture.format }] },
    })
    const encoder = this.device.createCommandEncoder()
    for (let layer = 0; layer < layers; layer++)
      for (let level = 1; level < texture.mipLevelCount; level++) {
        const view = (baseMipLevel: number) =>
          texture.createView({ dimension: '2d', baseArrayLayer: layer, arrayLayerCount: 1, baseMipLevel, mipLevelCount: 1 })
        const pass = encoder.beginRenderPass({ colorAttachments: [{ view: view(level), loadOp: 'clear', storeOp: 'store' }] })
        pass.setPipeline(pipeline)
        pass.setBindGroup(
          0,
          this.device.createBindGroup({
            layout: pipeline.getBindGroupLayout(0),
            entries: [
              { binding: 0, resource: view(level - 1) },
              { binding: 1, resource: this.wrap },
            ],
          }),
        )
        pass.draw(3)
        pass.end()
      }
    this.device.queue.submit([encoder.finish()])
  }

  async setModel({ pieces, windows, bulbs, pressing }: Model, textureSize: number) {
    const names = [...new Set(pieces.flatMap((p) => p.looks.flatMap((l) => l.texture ?? [])))].sort()
    await this.textures(names, textureSize)

    const top = treeOver(pieces.map((p) => boxOf(p.placed)))
    const shapes = [...new Set(pieces.map((p) => p.placed.shape))]
    const starts = new Map<(typeof shapes)[number], { nodes: number; faces: number }>()
    let [nodes, faces] = [top.nodes.byteLength / 32, 0]
    for (const shape of shapes) {
      starts.set(shape, { nodes, faces })
      nodes += shape.nodes.byteLength / 32
      faces += shape.corners.length / 12
    }
    const nodeData = new Uint8Array(nodes * 32)
    const corners = new Float32Array(faces * 12)
    const surface = new Uint32Array(faces * 9)
    nodeData.set(new Uint8Array(top.nodes))
    for (const shape of shapes) {
      const at = starts.get(shape)!
      nodeData.set(new Uint8Array(shape.nodes), at.nodes * 32)
      corners.set(shape.corners, at.faces * 12)
      surface.set(shape.surface, at.faces * 9)
    }

    const looks = new Float32Array(
      Math.max(
        1,
        pieces.reduce((n, p) => n + p.looks.length, 0),
      ) * 16,
    )
    const lookWords = new Uint32Array(looks.buffer)
    const lookInts = new Int32Array(looks.buffer)
    const table = new Float32Array(pieces.length * 16)
    const [tableWords, tableInts] = [new Uint32Array(table.buffer), new Int32Array(table.buffer)]
    const shade: { lamp: number; area: number; corners: number[] }[] = []
    let look = 0
    top.order.forEach((from, i) => {
      const { placed, looks: own, lamp } = pieces[from]!
      const m = placed.matrix.clone().invert().elements
      table.set([m[0], m[4], m[8], m[12], m[1], m[5], m[9], m[13], m[2], m[6], m[10], m[14]], i * 16)
      const at = starts.get(placed.shape)!
      tableWords.set([at.nodes, at.faces, look], i * 16 + 12)
      tableInts[i * 16 + 15] = lamp
      own.forEach((l) => {
        looks.set(
          [...l.color, l.rough, l.metal, l.relief, 0, l.repeat, l.fuzz, l.through, 0, l.deep, ...(l.press ?? [0, 0, 0, 0])],
          look * 16,
        )
        lookInts[look * 16 + 6] = l.texture ? names.indexOf(l.texture) : -1
        lookWords[look * 16 + 10] = KINDS[l.kind]
        look++
      })
      if (lamp < 0 || !own.some((l) => l.through > 0)) return
      const { corners: c } = placed.shape
      const groups = new Uint32Array(c.buffer)
      for (let t = 0; t < c.length; t += 12) {
        if (!own[groups[t + 3]!]?.through) continue
        const w = placed.matrix.elements
        const at3 = (o: number) => [c[t + o]!, c[t + o + 1]!, c[t + o + 2]!] as Rgb
        const turn = (d: Rgb) => [0, 1, 2].map((r) => w[r]! * d[0] + w[r + 4]! * d[1] + w[r + 8]! * d[2]) as Rgb
        const p = turn(at3(0)).map((x, r) => x + w[12 + r]!) as Rgb
        const [u, v] = [turn(at3(4)), turn(at3(8))]
        const [q, s] = [u, v].map((d) => d.map((x, r) => x + p[r]!) as Rgb) as [Rgb, Rgb]
        const area = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2
        if (area > 0) shade.push({ lamp, area, corners: [...p, 0, ...q, 0, ...s, 0] })
      }
    })

    shade.sort((a, b) => a.lamp - b.lamp)
    const shadeData = new Float32Array(Math.max(1, shade.length) * 12)
    shade.forEach((t, i) => shadeData.set(t.corners, i * 12))
    const lampData = new Float32Array(Math.max(1, bulbs.length) * 12)
    const lampWords = new Uint32Array(lampData.buffer)
    bulbs.forEach((bulb, i) => {
      const first = shade.findIndex((t) => t.lamp === i)
      const own = shade.filter((t) => t.lamp === i)
      const area = own.reduce((sum, t) => sum + t.area, 0)
      let run = 0
      own.forEach((t, k) => {
        run += t.area / area
        shadeData[(first + k) * 12 + 3] = run
      })
      const through = Math.max(0, ...pieces.filter((p) => p.lamp === i).flatMap((p) => p.looks.map((l) => l.through)))
      lampData.set([...bulb.at.toArray(), bulb.radius, ...bulb.power, area], i * 12)
      lampWords.set([Math.max(first, 0), own.length], i * 12 + 8)
      lampData[i * 12 + 10] = through
    })

    this.setWindows(windows)
    new Uint32Array(this.scene)[35] = bulbs.length

    this.pressed?.destroy()
    this.pressed = this.device.createTexture({
      size: [pressing.width, pressing.height],
      format: 'r8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    })
    this.device.queue.writeTexture({ texture: this.pressed }, pressing.data, { bytesPerRow: pressing.width }, [
      pressing.width,
      pressing.height,
    ])

    for (const b of this.model?.buffers ?? []) b.destroy()
    const buffers = [nodeData, corners, surface, table, looks, lampData, shadeData].map((d) => this.buffer(d))
    const views = [this.layers.colors, this.layers.reliefs, this.layers.surfaces].map((t) => t!.createView({ dimension: '2d-array' }))
    this.model = {
      buffers,
      group: this.device.createBindGroup({
        layout: this.tracing.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: this.uniforms } },
          ...buffers.map((buffer, i) => ({ binding: i + 1, resource: { buffer } })),
          ...views.map((resource, i) => ({ binding: i + 8, resource })),
          { binding: 11, resource: this.wrap },
          ...this.estate.map((t, i) => ({ binding: i + 12, resource: t.createView() })),
          { binding: 15, resource: this.pressed.createView() },
        ],
      }),
    }
    this.forget()
  }

  private setWindows(windows: Pane[]) {
    const f = new Float32Array(this.scene)
    new Uint32Array(this.scene)[31] = Math.min(windows.length, 16)
    windows.slice(0, 16).forEach((w, i) => {
      const [a, b] = [w.across.length(), w.up.length()]
      const row = (v: Vector3, last: number, scale = 1) => [v.x * scale, v.y * scale, v.z * scale, last]
      f.set([...row(w.middle, 4 * a * b), ...row(w.across, a, 1 / a), ...row(w.up, b, 1 / b), ...row(w.inward, 0)], 48 + i * 16)
    })
  }

  setSky(sky: Sky, lampsLit: boolean) {
    const f = new Float32Array(this.scene)
    const was = f.slice(16, 45).join()
    f.set([...sky.way.toArray(), 0.0075, ...sky.sun, sky.height > 0 ? 25 : 0.4], 16)
    f.set([...sky.zenith, sky.height < -4 ? 1 : 0], 24)
    f.set(sky.horizon, 28)
    f.set(sky.ground, 32)
    f.set([...sky.glow, lampsLit ? (sky.height > 0 ? 0.8 : 0.3) : 1], 36)
    // Night is hundreds of times dimmer, and the patches keep whole numbers.
    f[44] = sky.height > 0 ? 12_000 : 400_000
    if (f.slice(16, 45).join() !== was) this.forget()
  }

  setEye(eye: Eye, width: number, height: number) {
    if (width !== this.size.width || height !== this.size.height) {
      this.size = { width, height }
      this.canvas.width = width
      this.canvas.height = height
      this.light?.destroy()
      this.guide?.destroy()
      this.light = this.device.createBuffer({ size: width * height * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC })
      this.guide = this.device.createBuffer({ size: width * height * 32, usage: GPUBufferUsage.STORAGE })
      for (const b of this.clean) b.destroy()
      const [light, guide] = [this.light, this.guide]
      const [one, two] = [0, 1].map(() =>
        this.device.createBuffer({ size: width * height * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC }),
      ) as [GPUBuffer, GPUBuffer]
      this.clean = [one, two]
      const group = (layout: GPUBindGroupLayout, ...buffers: GPUBuffer[]) =>
        this.device.createBindGroup({ layout, entries: buffers.map((buffer, binding) => ({ binding, resource: { buffer } })) })
      this.target = {
        trace: group(this.tracing.getBindGroupLayout(1), light, guide, this.patches),
        clean: this.cleaning.steps.map((step, i) => group(this.cleaning.layout, step, light, guide, i % 2 ? one : two, i % 2 ? two : one)),
        show: group(this.display.getBindGroupLayout(0), this.showing, BLURS.length % 2 ? two : one),
      }
    }
    const [f, u] = [new Float32Array(this.scene), new Uint32Array(this.scene)]
    f.set(eye.at.toArray(), 0)
    f.set([...eye.right.toArray(), (2 * eye.up.length()) / height], 4)
    f.set(eye.up.toArray(), 8)
    f.set(eye.ahead.toArray(), 12)
    u[11] = width
    u[15] = height
    f[46] = 1e6
    this.restart()
  }

  /** Starts again when the light or the room has changed. Turning round keeps what is known about the room. */
  private forget() {
    const encoder = this.device.createCommandEncoder()
    encoder.clearBuffer(this.patches)
    this.device.queue.submit([encoder.finish()])
    this.known = 0
    this.restart()
  }

  /** Sets the light above which it is squeezed towards white, and the light at which that starts to be felt, and starts again. */
  expect(knee: number, soft: number) {
    this.soft = soft
    new Float32Array(this.scene)[46] = knee
    this.restart()
  }

  restart() {
    this.runs = 0
    this.row = 0
  }

  /** Traces for about one frame, unless the last one is still going. Resolves true when a whole run is done. */
  async step(): Promise<boolean> {
    if (this.busy || !this.model || !this.target) return false
    this.busy = true
    const { height, width } = this.size
    const u = new Uint32Array(this.scene)
    const rows = Math.min(this.rows, height - this.row)
    u[3] = this.runs
    u.set([this.row, rows, 8, 77], 40)
    new Float32Array(this.scene)[45] = this.known < 4 ? 0.5 : this.known < 24 ? 0.12 : 0.04
    this.device.queue.writeBuffer(this.uniforms, 0, this.scene)
    const encoder = this.device.createCommandEncoder()
    const pass = encoder.beginComputePass()
    pass.setPipeline(this.tracing)
    pass.setBindGroup(0, this.model.group)
    pass.setBindGroup(1, this.target.trace)
    pass.dispatchWorkgroups(Math.ceil(width / 8), Math.ceil(rows / 8))
    pass.end()
    const from = performance.now()
    this.device.queue.submit([encoder.finish()])
    this.row += rows
    let whole = false
    if (this.row >= height) {
      this.row = 0
      this.runs++
      this.known++
      whole = true
    }
    await this.device.queue.onSubmittedWorkDone()
    const took = performance.now() - from
    this.rows = Math.max(8, Math.min(height, Math.round((this.rows * Math.min(2, Math.max(0.5, SLICE / took))) / 8) * 8))
    this.busy = false
    return whole
  }

  /** Draws what has been gathered so far. */
  show(exposure: number, balance: [number, number, number]) {
    if (!this.target || this.runs < 1) return
    const { width, height } = this.size
    this.prepare()
    const data = new Float32Array([0, 0, 0, exposure, ...balance, 1.2])
    new Uint32Array(data.buffer).set([width, height])
    this.device.queue.writeBuffer(this.showing, 0, data)
    const encoder = this.device.createCommandEncoder()
    this.target.clean.forEach((group, i) => {
      const pass = encoder.beginComputePass()
      pass.setPipeline(i ? this.cleaning.blur : this.cleaning.begin)
      pass.setBindGroup(0, group)
      pass.dispatchWorkgroups(Math.ceil(width / 8), Math.ceil(height / 8))
      pass.end()
    })
    const pass = encoder.beginRenderPass({
      colorAttachments: [{ view: this.context.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store' }],
    })
    pass.setPipeline(this.display)
    pass.setBindGroup(0, this.target.show)
    pass.draw(3)
    pass.end()
    this.device.queue.submit([encoder.finish()])
  }

  private prepare() {
    const { width, height } = this.size
    this.cleaning.steps.forEach((step, i) => {
      const data = new ArrayBuffer(32)
      new Uint32Array(data).set([width, height, 0, BLURS[i - 1] ?? 0, 0, 0, i === BLURS.length ? 1 : 0])
      new Float32Array(data).set([this.runs], 2)
      new Float32Array(data).set([Math.min(this.runs, 64)], 4)
      new Float32Array(data).set([this.soft], 7)
      this.device.queue.writeBuffer(step, 0, data)
    })
  }

  /** The light falling on what the picture shows, as if everything in it were white: its middle value and colour. Null if there is none. */
  async meter() {
    if (!this.target || this.runs < 1) return null
    this.prepare()
    const size = 64 * 48 * 16
    const copy = this.device.createBuffer({ size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST })
    const encoder = this.device.createCommandEncoder()
    const pass = encoder.beginComputePass()
    pass.setPipeline(this.cleaning.measure)
    pass.setBindGroup(0, this.target.clean[0]!)
    pass.dispatchWorkgroups(8, 6)
    pass.end()
    encoder.copyBufferToBuffer(this.clean[0]!, 0, copy, 0, size)
    this.device.queue.submit([encoder.finish()])
    await copy.mapAsync(GPUMapMode.READ)
    const data = new Float32Array(copy.getMappedRange())
    const blocks: Rgb[] = []
    for (let i = 0; i < data.length; i += 4) if (data[i]! >= 0) blocks.push([data[i]!, data[i + 1]!, data[i + 2]!])
    copy.destroy()
    if (blocks.length === 0) return null
    blocks.sort((a, b) => brightness(a) - brightness(b))
    // The colour comes from the middle half, so neither a patch of sun nor a dark corner decides it.
    const middle = blocks.slice(blocks.length >> 2, Math.ceil(blocks.length * 0.75))
    const color = [0, 1, 2].map((i) => middle.reduce((sum, b) => sum + b[i]!, 0) / middle.length) as Rgb
    const half = brightness(blocks[blocks.length >> 1]!)
    return half > 0 && Math.min(...color) > 0 ? { middle: half, color } : null
  }

  dispose() {
    this.device.destroy()
  }
}
