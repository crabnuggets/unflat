// Follows light through the flat, one path a pixel for each run. See tracer.ts.

struct Node { low: array<f32, 3>, high: array<f32, 3>, a: u32, b: u32 }
struct Corner { v: vec4f, e: vec4f, f: vec4f }
struct Face { n: array<u32, 3>, uv: array<f32, 6> }
struct Piece { x: vec4f, y: vec4f, z: vec4f, nodes: u32, faces: u32, looks: u32, lamp: i32 }
struct Look {
  color: vec3f, rough: f32,
  metal: f32, relief: f32, layer: i32, repeat: f32,
  // `fuzz` is the soft edge of cloth, `through` the share of light that paper lets pass, `deep` how thick a pile is.
  fuzz: f32, through: f32, kind: u32, deep: f32,
  /** From world x and z to `pressed`, or all 0 when nothing stands in this pile. */
  press: vec4f,
}
struct Window { middle: vec4f, across: vec4f, up: vec4f, inward: vec4f }
struct Lamp { at: vec3f, radius: f32, power: vec3f, area: f32, first: u32, count: u32, through: f32, pad: f32 }
struct Scene {
  eye: vec3f, run: u32,
  right: vec3f, spread: f32,
  up: vec3f, width: u32,
  ahead: vec3f, height: u32,
  sun_way: vec3f, sun_size: f32,
  sun: vec3f, clamp: f32,
  zenith: vec3f, night: f32,
  horizon: vec3f, windows: u32,
  ground: vec3f, lamps: u32,
  glow: vec3f, by_window: f32,
  row: u32, rows: u32, depth: u32, seed: u32,
  patch_unit: f32, learn: f32, knee: f32, spare: f32,
  window: array<Window, 16>,
}

const GLASS = 1u;
const BULB = 2u;
const WOOD = 3u;
const PI = 3.14159265;
/** How far legs press a pile down beside them, in metres. */
const PRESSED = 0.004;
const FAR = 1e9;

@group(0) @binding(0) var<uniform> scene: Scene;
@group(0) @binding(1) var<storage, read> nodes: array<Node>;
@group(0) @binding(2) var<storage, read> corners: array<Corner>;
@group(0) @binding(3) var<storage, read> faces: array<Face>;
@group(0) @binding(4) var<storage, read> pieces: array<Piece>;
@group(0) @binding(5) var<storage, read> looks: array<Look>;
@group(0) @binding(6) var<storage, read> lamps: array<Lamp>;
// Lamp shades as triangles in the room: corners, with the running share of area in the first `w`.
@group(0) @binding(7) var<storage, read> shades: array<vec4f>;
@group(0) @binding(8) var colors: texture_2d_array<f32>;
@group(0) @binding(9) var reliefs: texture_2d_array<f32>;
// Occlusion, roughness and height.
@group(0) @binding(10) var surfaces: texture_2d_array<f32>;
@group(0) @binding(11) var wrap: sampler;
// The neighbourhood all the way round, and what glows in it after dark. See packages/pipeline/outside.py.
@group(0) @binding(12) var estate: texture_2d<f32>;
@group(0) @binding(13) var estate_lights: texture_2d<f32>;
// How many times as bright as `estate` the sun makes each spot, over 8.
@group(0) @binding(14) var estate_sunny: texture_2d<f32>;
// How far furniture presses down each rug's pile around its legs, from 0 to 1. See pressed.ts.
@group(0) @binding(15) var pressed: texture_2d<f32>;
@group(1) @binding(0) var<storage, read_write> light: array<vec4f>;
@group(1) @binding(1) var<storage, read_write> guide: array<vec4f>;
// Light leaving each small patch of the room, averaged over many paths: a key, how many paths, then the sum.
@group(1) @binding(2) var<storage, read_write> patches: array<atomic<u32>>;

// --- Random numbers: Sobol points, scrambled for each pixel and each choice (Burley 2020) ---

var<private> pixel_seed: u32;
var<private> choice: u32;

fn mix_bits(v: u32) -> u32 {
  var x = v;
  x ^= x >> 16u; x *= 0x7feb352du; x ^= x >> 15u; x *= 0x846ca68bu; x ^= x >> 16u;
  return x;
}
fn scramble(v: u32, seed: u32) -> u32 {
  var x = reverseBits(v);
  x += seed; x ^= x * 0x6c50b47cu; x ^= x * 0xb82f1e52u; x ^= x * 0xc7afe638u; x ^= x * 0x8d22f6e6u;
  return reverseBits(x);
}
fn next2() -> vec2f {
  choice += 1u;
  let seed = mix_bits(pixel_seed ^ (choice * 0x9e3779b9u));
  var i = scramble(scene.run, seed);
  let x = reverseBits(i);
  var y = 0u;
  var bit = 0x80000000u;
  while (i != 0u) {
    if ((i & 1u) != 0u) { y ^= bit; }
    bit ^= bit >> 1u;
    i >>= 1u;
  }
  let p = vec2u(scramble(x, mix_bits(seed + 1u)), scramble(y, mix_bits(seed + 2u)));
  return vec2f(p >> vec2u(8u)) / 16777216.0;
}

// --- Rays ---

struct Hit { t: f32, u: f32, v: f32, face: u32, piece: u32 }

fn box_at(i: u32, start: vec3f, inv: vec3f, best: f32) -> f32 {
  let low = (vec3f(nodes[i].low[0], nodes[i].low[1], nodes[i].low[2]) - start) * inv;
  let high = (vec3f(nodes[i].high[0], nodes[i].high[1], nodes[i].high[2]) - start) * inv;
  let near = min(low, high);
  let far = max(low, high);
  let enter = max(max(near.x, near.y), max(near.z, 0.0));
  let leave = min(min(far.x, far.y), min(far.z, best));
  return select(FAR, enter, enter <= leave);
}

fn safe_inverse(d: vec3f) -> vec3f {
  return 1.0 / select(d, vec3f(1e-12), abs(d) < vec3f(1e-12));
}

/** The nearest thing along a ray. `any` stops at the first, and `glass` includes window panes. */
fn trace(start: vec3f, way: vec3f, far: f32, any: bool, glass: bool) -> Hit {
  var hit = Hit(far, 0.0, 0.0, 0u, 0xffffffffu);
  let inv = safe_inverse(way);
  var outer: array<u32, 24>;
  var outer_top = 0;
  var at = 0u;
  if (box_at(0u, start, inv, far) == FAR) { return hit; }
  loop {
    let b = nodes[at].b;
    if ((b >> 16u) == 0xffffu) {
      let id = nodes[at].a;
      let piece = pieces[id];
      let o = vec3f(dot(piece.x, vec4f(start, 1.0)), dot(piece.y, vec4f(start, 1.0)), dot(piece.z, vec4f(start, 1.0)));
      let d = vec3f(dot(piece.x.xyz, way), dot(piece.y.xyz, way), dot(piece.z.xyz, way));
      let i = safe_inverse(d);
      var inner: array<u32, 28>;
      var top = 0;
      var n = piece.nodes;
      if (box_at(n, o, i, hit.t) < FAR) {
        loop {
          let leaf = nodes[n].b;
          if ((leaf >> 16u) == 0xffffu) {
            let first = piece.faces + nodes[n].a;
            for (var k = first; k < first + (leaf & 0xffffu); k++) {
              let c = corners[k];
              let q = cross(d, c.f.xyz);
              let det = dot(c.e.xyz, q);
              if (abs(det) < 1e-14) { continue; }
              let s = o - c.v.xyz;
              let u = dot(s, q) / det;
              if (u < 0.0 || u > 1.0) { continue; }
              let r = cross(s, c.e.xyz);
              let v = dot(d, r) / det;
              if (v < 0.0 || u + v > 1.0) { continue; }
              let t = dot(c.f.xyz, r) / det;
              if (t > 0.0 && t < hit.t) {
                if (!glass && looks[piece.looks + bitcast<u32>(c.v.w)].kind == GLASS) { continue; }
                hit = Hit(t, u, v, k, id);
                if (any) { return hit; }
              }
            }
          } else {
            let l = n + 1u;
            let r = n + nodes[n].a;
            let tl = box_at(l, o, i, hit.t);
            let tr = box_at(r, o, i, hit.t);
            if (tl < FAR && tr < FAR) {
              if (top < 28) { inner[top] = select(l, r, tl < tr); top++; }
              n = select(r, l, tl < tr);
              continue;
            }
            if (tl < FAR) { n = l; continue; }
            if (tr < FAR) { n = r; continue; }
          }
          if (top == 0) { break; }
          top--;
          n = inner[top];
        }
      }
    } else {
      let l = at + 1u;
      let r = at + nodes[at].a;
      let tl = box_at(l, start, inv, hit.t);
      let tr = box_at(r, start, inv, hit.t);
      if (tl < FAR && tr < FAR) {
        if (outer_top < 24) { outer[outer_top] = select(l, r, tl < tr); outer_top++; }
        at = select(r, l, tl < tr);
        continue;
      }
      if (tl < FAR) { at = l; continue; }
      if (tr < FAR) { at = r; continue; }
    }
    if (outer_top == 0) { break; }
    outer_top--;
    at = outer[outer_top];
  }
  return hit;
}

// --- Sky ---

fn noise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = p - i;
  let w = f * f * (3.0 - 2.0 * f);
  let q = vec2u(vec2i(i) + vec2i(32768));
  let h = vec4f(
    f32(mix_bits(q.x + q.y * 57u)), f32(mix_bits(q.x + 1u + q.y * 57u)),
    f32(mix_bits(q.x + (q.y + 1u) * 57u)), f32(mix_bits(q.x + 1u + (q.y + 1u) * 57u))) / 4294967296.0;
  return mix(mix(h.x, h.y, w.x), mix(h.z, h.w, w.x), w.y);
}
fn clouds(p: vec2f) -> f32 {
  return noise(p) * 0.5 + noise(p * 2.1 + 7.0) * 0.27 + noise(p * 4.3 + 3.0) * 0.14 + noise(p * 8.9) * 0.09;
}
/** What a ray that leaves the flat sees. `sharp` is for the eye; other light only needs the gist. */
fn sky(way: vec3f, sharp: bool) -> vec3f {
  let y = way.y;
  let level = max(y, 0.0);
  var c = mix(scene.horizon, scene.zenith, pow(level, 0.5));
  let toward = max(dot(way, scene.sun_way), 0.0);
  c += scene.glow * (pow(toward, 6.0) * 0.35 + pow(toward, 60.0) * 0.8);
  if (y > 0.02) {
    let cover = smoothstep(0.46, 0.72, clouds(way.xz / (y + 0.15) * 1.3 + 11.0)) * smoothstep(0.02, 0.2, y);
    c = mix(c, scene.horizon * 1.25 + scene.glow * 0.5, cover * 0.75);
  }
  // The sky lights the room as a nearly white lamp would, but looks blue in the window.
  if (sharp && scene.sun.g > 0.0) { c *= mix(vec3f(0.94, 1.0, 1.06), vec3f(0.62, 0.86, 1.14), smoothstep(-0.05, 0.4, y)); }
  let degrees = asin(clamp(y, -1.0, 1.0)) * 180.0 / PI;
  let uv = vec2f(0.5 + atan2(way.x, -way.z) / (2.0 * PI), (28.0 - degrees) / 90.0);
  if (uv.y < 0.0) { return c; }
  if (uv.y > 1.0) { return scene.ground; }
  let blur = select(4.0, 0.0, sharp);
  let seen = textureSampleLevel(estate, wrap, uv, blur);
  let glow = textureSampleLevel(estate_lights, wrap, uv, max(blur - 1.0, 0.0)).rgb;
  // The walls you see face you, so they are in shade when the sun is ahead and lit when it is behind you.
  let facing = smoothstep(-0.25, 0.7, -dot(normalize(way.xz), scene.sun_way.xz));
  let sunny = scene.sun * textureSampleLevel(estate_sunny, wrap, uv, blur).r * mix(0.15, 1.0, facing) * 1.5;
  var lit = seen.rgb * seen.rgb * (scene.horizon * 1.3 + sunny) + glow * glow * vec3f(0.016, 0.0138, 0.0104);
  // Lawns and trees below would tint a white ceiling green, which a camera's white balance takes out.
  if (!sharp) { lit = mix(lit, vec3f(dot(lit, vec3f(0.2126, 0.7152, 0.0722))), 0.75); }
  return mix(mix(scene.horizon, c, 0.5), lit, seen.a);
}

// --- Surfaces ---

struct Surface {
  at: vec3f, flat_normal: vec3f, normal: vec3f,
  color: vec3f, rough: f32, metal: f32, fuzz: f32, through: f32, kind: u32, lamp: i32, look: u32,
  /** How much farther the ray goes into a pile before it meets a loop. */
  sunk: f32,
  /** Metres along and across the grain. */
  wood: vec2f,
}

fn unpack(word: u32) -> vec3f {
  let e = unpack2x16snorm(word);
  var n = vec3f(e, 1.0 - abs(e.x) - abs(e.y));
  let t = max(-n.z, 0.0);
  n.x += select(t, -t, n.x >= 0.0);
  n.y += select(t, -t, n.y >= 0.0);
  return normalize(n);
}

fn surface(hit: Hit, start: vec3f, way: vec3f, cone: f32) -> Surface {
  let piece = pieces[hit.piece];
  let c = corners[hit.face];
  let f = faces[hit.face];
  let look_id = piece.looks + bitcast<u32>(c.v.w);
  let look = looks[look_id];
  let w = vec3f(1.0 - hit.u - hit.v, hit.u, hit.v);
  let turn = mat3x3f(piece.x.xyz, piece.y.xyz, piece.z.xyz);
  var s: Surface;
  s.at = start + way * hit.t;
  s.flat_normal = normalize(turn * cross(c.e.xyz, c.f.xyz));
  s.normal = normalize(turn * (unpack(f.n[0]) * w.x + unpack(f.n[1]) * w.y + unpack(f.n[2]) * w.z));
  if (dot(s.flat_normal, way) > 0.0) { s.flat_normal = -s.flat_normal; }
  if (dot(s.normal, s.flat_normal) < 0.0) { s.normal = -s.normal; }
  s.color = look.color;
  s.rough = look.rough;
  s.metal = look.metal;
  s.fuzz = look.fuzz;
  s.through = look.through;
  s.kind = look.kind;
  s.lamp = piece.lamp;
  s.look = look_id;
  if (look.layer >= 0) {
    let a = vec2f(f.uv[0], f.uv[1]);
    let b = vec2f(f.uv[2], f.uv[3]) - a;
    let d = vec2f(f.uv[4], f.uv[5]) - a;
    var uv = (a + b * hit.u + d * hit.v) * look.repeat;
    s.wood = uv / look.repeat;
    let area = b.x * d.y - b.y * d.x;
    let mapped = abs(area) > 1e-14;
    let t = turn * ((c.e.xyz * d.y - c.f.xyz * b.y) / select(1.0, area, mapped));
    let bt = turn * ((c.f.xyz * b.x - c.e.xyz * d.x) / select(1.0, area, mapped));
    let size = f32(textureDimensions(colors).x);
    // Not made coarser for a slanting view: a pixel is sampled hundreds of times, which blends the long way by itself.
    let level = max(log2(cone * look.repeat * size) - 1.0, 0.0);
    // Legs press the loops around them down and flat. The dip is at most this deep, in metres.
    var press = 0.0;
    var dip = vec2f(0.0);
    if (look.deep > 0.0 && look.press.x > 0.0) {
      let here = s.at.xz * look.press.xy + look.press.zw;
      let texel = 1.0 / vec2f(textureDimensions(pressed));
      press = textureSampleLevel(pressed, wrap, here, 0.0).r;
      if (press > 0.002) {
        let across = textureSampleLevel(pressed, wrap, here + vec2f(texel.x, 0.0), 0.0).r - textureSampleLevel(pressed, wrap, here - vec2f(texel.x, 0.0), 0.0).r;
        let along = textureSampleLevel(pressed, wrap, here + vec2f(0.0, texel.y), 0.0).r - textureSampleLevel(pressed, wrap, here - vec2f(0.0, texel.y), 0.0).r;
        dip = vec2f(across * look.press.x / texel.x, along * look.press.y / texel.y) * 0.5 * PRESSED;
      }
    }
    let into = max(-dot(way, s.normal), 0.18);
    if (look.deep > 0.0 && mapped && level < 2.5) {
      // Up close a loop of wool hides what is behind it, so follow the ray down into the pile.
      let slide = vec2f(dot(way, t) / dot(t, t), dot(way, bt) / dot(bt, bt)) / into * look.deep * look.repeat;
      // Where the pile is pressed, the loops start lower and stand less proud of each other.
      let start = press * PRESSED / look.deep;
      let stand = 1.0 - 0.5 * press;
      let march = slide * stand;
      uv += slide * start;
      var last = 0.0;
      var above = 1.0;
      for (var i = 1; i <= 20; i++) {
        let down = f32(i) / 20.0;
        let gap = 1.0 - down - textureSampleLevel(surfaces, wrap, uv + march * down, look.layer, level).b;
        if (gap <= 0.0) {
          let met = mix(last, down, above / max(above - gap, 1e-4));
          uv += march * met;
          s.sunk = look.deep * stand * met / into;
          break;
        }
        last = down;
        above = gap;
      }
      s.sunk += PRESSED * press / into;
    } else if (press > 0.0) {
      s.sunk = PRESSED * press / into;
    }
    if (look.deep > 0.0) {
      // Feet and the vacuum cleaner push a pile about, so it catches the light in patches.
      let trodden = noise(uv / look.repeat * 3.1) * 0.6 + noise(uv / look.repeat * 9.0 + 5.0) * 0.4 - 0.5;
      s.color *= 1.0 + 0.2 * trodden;
    }
    s.color *= textureSampleLevel(colors, wrap, uv, look.layer, level).rgb;
    let more = textureSampleLevel(surfaces, wrap, uv, look.layer, level);
    // The map says where a finish is duller or shinier than its own roughness.
    s.rough = clamp(s.rough * more.g * 2.0, 0.03, 1.0);
    s.color *= mix(1.0, more.r, 0.6);
    // The sides of the dip face the leg, and the flattened loops catch the light less.
    s.normal = normalize(s.normal + vec3f(dip.x, 0.0, dip.y));
    s.color *= 1.0 - 0.06 * press;
    if (look.relief > 0.0 && mapped) {
      let side = normalize(t - s.normal * dot(t, s.normal));
      let other = normalize(bt - s.normal * dot(bt, s.normal) - side * dot(bt, side));
      var n = textureSampleLevel(reliefs, wrap, uv, look.layer, level).xyz * 2.0 - 1.0;
      n = vec3f(n.xy * look.relief * (1.0 - 0.5 * press), max(n.z, 0.1));
      s.normal = normalize(side * n.x + other * n.y + s.normal * n.z);
    }
  }
  if (s.kind == WOOD && cone < 0.003) {
    // Pores and fine lines along the grain, which are too small for the texture and go missing up close.
    let at = s.wood;
    let lines = noise(at * vec2f(24.0, 620.0)) * 0.6 + noise(at * vec2f(75.0, 1500.0) + 9.0) * 0.4;
    s.color *= 1.0 + (0.17 * (lines - 0.5) - 0.1 * smoothstep(0.66, 0.9, lines)) * (1.0 - smoothstep(0.0012, 0.003, cone));
  }
  // Relief must not turn a face away from the eye.
  let facing = dot(s.normal, -way);
  if (facing < 0.02) { s.normal = normalize(s.normal - way * (0.02 - facing)); }
  return s;
}

// --- How surfaces reflect ---

struct Bounce { value: vec3f, pdf: f32 }

fn base_reflect(s: Surface) -> vec3f { return mix(vec3f(0.03), s.color, s.metal); }
fn schlick(f0: vec3f, c: f32) -> vec3f { return f0 + (1.0 - f0) * pow(clamp(1.0 - c, 0.0, 1.0), 5.0); }

fn shine_share(s: Surface, v: vec3f) -> f32 {
  let f = schlick(base_reflect(s), max(dot(s.normal, v), 0.0)) * mix(1.0, 0.35, s.rough);
  let d = s.color * (1.0 - s.metal);
  let a = dot(f, vec3f(0.333));
  let b = dot(d, vec3f(0.333));
  return clamp(a / max(a + b, 1e-4), 0.08, 0.95);
}

/** The share of light from `l` sent to `v`, times the cosine, and how likely `pick` is to choose `l`. */
fn reflect_light(s: Surface, v: vec3f, l: vec3f) -> Bounce {
  let nl = dot(s.normal, l);
  let nv = max(dot(s.normal, v), 1e-3);
  let out = dot(s.flat_normal, l);
  let shine = shine_share(s, v);
  if (out <= 0.0 || nl <= 0.0) {
    if (s.through > 0.0 && out < 0.0) {
      let c = max(-nl, 0.0);
      return Bounce(s.color * s.through / PI * c, (1.0 - shine) * s.through * c / PI);
    }
    return Bounce(vec3f(0.0), 0.0);
  }
  let h = normalize(v + l);
  let nh = max(dot(s.normal, h), 0.0);
  let vh = max(dot(v, h), 0.0);
  let a = max(s.rough * s.rough, 0.002);
  let a2 = a * a;
  let k = nh * nh * (a2 - 1.0) + 1.0;
  let d = a2 / (PI * k * k);
  let gv = nl * sqrt(nv * nv * (1.0 - a2) + a2);
  let gl = nv * sqrt(nl * nl * (1.0 - a2) + a2);
  let f = schlick(base_reflect(s), vh);
  let gloss = f * (d * 0.5 / max(gv + gl, 1e-5));
  // Rough diffuse (Fujii's version of Oren-Nayar): cloth and plaster look flatter than a smooth ball.
  let sigma = s.rough * 0.35;
  let sn = dot(l, v) - nl * nv;
  let t = select(1.0, max(nl, nv), sn > 0.0);
  let oa = 1.0 / (PI + (PI / 2.0 - 2.0 / 3.0) * sigma);
  let rough = oa * (1.0 + sigma * sn / t);
  var soft = s.color * (1.0 - s.metal) * (1.0 - f) * max(rough, 0.0) * (1.0 - s.through);
  soft += s.fuzz * mix(vec3f(1.0), s.color, 0.5) * pow(1.0 - vh, 4.0) * 0.35 + s.fuzz * s.color * pow(1.0 - nv, 3.0) * 0.12;
  let g1 = 2.0 * nv / (nv + sqrt(a2 + (1.0 - a2) * nv * nv));
  let pdf = shine * d * g1 / (4.0 * nv) + (1.0 - shine) * (1.0 - s.through) * nl / PI;
  return Bounce((soft + gloss) * nl, pdf);
}

fn frame(n: vec3f) -> mat3x3f {
  let sg = select(-1.0, 1.0, n.z >= 0.0);
  let a = -1.0 / (sg + n.z);
  let b = n.x * n.y * a;
  return mat3x3f(vec3f(1.0 + sg * n.x * n.x * a, sg * b, -sg * n.x), vec3f(b, sg + n.y * n.y * a, -n.y), n);
}

fn pick(s: Surface, v: vec3f) -> vec3f {
  let r = next2();
  let which = next2().x;
  let shine = shine_share(s, v);
  let axes = frame(s.normal);
  let phi = 2.0 * PI * r.x;
  if (which < shine) {
    // A visible facet of the rough mirror (Heitz 2018).
    let a = max(s.rough * s.rough, 0.002);
    let ve = v * axes;
    let vh = normalize(vec3f(a * ve.xy, max(ve.z, 1e-3)));
    let len = vh.x * vh.x + vh.y * vh.y;
    let t1 = select(vec3f(1.0, 0.0, 0.0), vec3f(-vh.y, vh.x, 0.0) / sqrt(max(len, 1e-12)), len > 1e-9);
    let t2 = cross(vh, t1);
    let rad = sqrt(r.y);
    let p1 = rad * cos(phi);
    let sm = 0.5 * (1.0 + vh.z);
    let p2 = (1.0 - sm) * sqrt(max(1.0 - p1 * p1, 0.0)) + sm * rad * sin(phi);
    let nh = p1 * t1 + p2 * t2 + sqrt(max(0.0, 1.0 - p1 * p1 - p2 * p2)) * vh;
    let h = axes * normalize(vec3f(a * nh.xy, max(nh.z, 1e-6)));
    return reflect(-v, h);
  }
  let rad = sqrt(r.y);
  var l = axes * vec3f(rad * cos(phi), rad * sin(phi), sqrt(max(1.0 - r.y, 1e-6)));
  if (s.through > 0.0 && (which - shine) / (1.0 - shine) < s.through) { l = l - 2.0 * dot(l, s.normal) * s.normal; }
  return l;
}

// --- Light ---

/** How much a window matters to a point. Only sets how often it is tried, so it need not be exact. */
fn window_pull(i: u32, at: vec3f) -> f32 {
  let w = scene.window[i];
  let to = at - w.middle.xyz;
  let d2 = dot(to, to);
  let c = dot(to, w.inward.xyz);
  if (c <= 0.0) { return 0.0; }
  return w.middle.w * (c / sqrt(d2) + 0.05) / (d2 + 0.15 * w.middle.w);
}
fn windows_pull(at: vec3f) -> f32 {
  var sum = 0.0;
  for (var i = 0u; i < scene.windows; i++) { sum += window_pull(i, at); }
  return sum;
}
/** Where a ray crosses a window, as a distance, or -1. */
fn through_window(i: u32, at: vec3f, way: vec3f) -> f32 {
  let w = scene.window[i];
  let c = dot(way, w.inward.xyz);
  if (c >= -1e-4) { return -1.0; }
  let t = dot(w.middle.xyz - at, w.inward.xyz) / c;
  let p = at + way * t - w.middle.xyz;
  if (t < 0.0 || abs(dot(p, w.across.xyz)) > w.across.w || abs(dot(p, w.up.xyz)) > w.up.w) { return -1.0; }
  return t;
}
/** How likely `sample_light` is to look out of a window in this direction. */
fn window_pdf(at: vec3f, way: vec3f) -> f32 {
  let pull = windows_pull(at);
  if (pull <= 0.0) { return 0.0; }
  var pdf = 0.0;
  for (var i = 0u; i < scene.windows; i++) {
    let t = through_window(i, at, way);
    if (t > 0.0) { pdf += window_pull(i, at) / pull * t * t / (scene.window[i].middle.w * abs(dot(way, scene.window[i].inward.xyz))); }
  }
  return pdf * scene.by_window;
}

fn lamp_glow(lamp: Lamp, at: vec3f, normal: vec3f, even: f32) -> vec3f {
  let to = at - lamp.at;
  let d2 = max(dot(to, to), 1e-3);
  // Crumpled paper may face a little away from the bulb.
  let c = max(dot(to, normal) / sqrt(d2), 0.0);
  // Light also bounces about inside the shade, which evens it out.
  let mean = lamp.area / (4.0 * PI);
  return lamp.power * lamp.through / PI * (c / d2 + even / max(mean, 0.005));
}

fn balance(a: f32, b: f32) -> f32 { return a * a / max(a * a + b * b, 1e-20); }

fn lamp_total() -> f32 {
  var sum = 0.0;
  for (var i = 0u; i < scene.lamps; i++) { sum += lamps[i].power.g; }
  return sum;
}

/** A try at reaching a light. `far` is 0 when there is none to reach. */
struct Aim {
  way: vec3f, far: f32,
  /** Light arriving if nothing is in the way, over how likely this try was. The sky's own colour is left out. */
  light: vec3f,
  /** How likely this try was, or 0 when no other kind of path finds this light. */
  pdf: f32,
  sky: bool,
}

const NOTHING = Aim(vec3f(0.0), 0.0, vec3f(0.0), 0.0, false);

fn aim_at_sun(s: Surface) -> Aim {
  if (scene.sun.g <= 0.0) { return NOTHING; }
  let r = next2();
  let axes = frame(scene.sun_way);
  let rad = sqrt(r.x) * scene.sun_size;
  let l = normalize(axes * vec3f(rad * cos(2.0 * PI * r.y), rad * sin(2.0 * PI * r.y), 1.0));
  // Indoors the sun only comes through a window, which is much quicker to check than the walls.
  for (var i = 0u; i < scene.windows; i++) {
    if (through_window(i, s.at, l) > 0.0) { return Aim(l, FAR, scene.sun * 0.85, 0.0, false); }
  }
  return NOTHING;
}

fn aim_at_window(s: Surface, r: vec2f, which: f32) -> Aim {
  let pull = windows_pull(s.at);
  if (pull <= 0.0) { return NOTHING; }
  var left = which * pull;
  var i = 0u;
  loop {
    left -= window_pull(i, s.at);
    if (left <= 0.0 || i + 1u >= scene.windows) { break; }
    i++;
  }
  let w = scene.window[i];
  let p = w.middle.xyz + w.across.xyz * w.across.w * (r.x * 2.0 - 1.0) + w.up.xyz * w.up.w * (r.y * 2.0 - 1.0);
  let l = normalize(p - s.at);
  let pdf = window_pdf(s.at, l);
  if (pdf <= 0.0) { return NOTHING; }
  return Aim(l, FAR, vec3f(0.88 / pdf), pdf, true);
}

fn aim_at_lamp(s: Surface, r: vec2f, which: f32) -> Aim {
  let total = lamp_total();
  if (scene.lamps == 0u || total <= 0.0) { return NOTHING; }
  var left = which * total;
  var i = 0u;
  loop {
    left -= lamps[i].power.g;
    if (left <= 0.0 || i + 1u >= scene.lamps) { break; }
    i++;
  }
  let lamp = lamps[i];
  let share = lamp.power.g / total * (1.0 - scene.by_window);
  // Half the tries aim at the bulb and half at the shade around it.
  let to_bulb = select(1.0, 0.5, lamp.count > 0u);
  let toss = next2().x;
  if (toss < to_bulb) {
    let z = 1.0 - 2.0 * r.x;
    let ring = sqrt(max(1.0 - z * z, 0.0));
    let to = lamp.at + lamp.radius * vec3f(ring * cos(2.0 * PI * r.y), z, ring * sin(2.0 * PI * r.y)) - s.at;
    let far = length(to);
    // Light through the shade is counted on the shade itself.
    if (dot(to, s.flat_normal) <= 0.0) { return NOTHING; }
    return Aim(to / far, max(far - lamp.radius * 2.2, 1e-3), lamp.power / (far * far) / (share * to_bulb), 0.0, false);
  }
  var low = lamp.first;
  var high = lamp.first + lamp.count - 1u;
  let want = (toss - to_bulb) / (1.0 - to_bulb);
  while (low < high) {
    let mid = (low + high) / 2u;
    if (shades[mid * 3u].w < want) { low = mid + 1u; } else { high = mid; }
  }
  let a = shades[low * 3u].xyz;
  let e = shades[low * 3u + 1u].xyz - a;
  let f = shades[low * 3u + 2u].xyz - a;
  let q = sqrt(r.x);
  let p = a + e * (1.0 - q) + f * (q * r.y);
  var n = normalize(cross(e, f));
  let to = p - s.at;
  let d2 = dot(to, to);
  let l = to / sqrt(d2);
  if (dot(n, l) > 0.0) { n = -n; }
  let c = -dot(n, l);
  if (c <= 1e-3 || d2 < 1e-4) { return NOTHING; }
  let pdf = share * (1.0 - to_bulb) * d2 / (lamp.area * c);
  return Aim(l, sqrt(d2) - 2e-3, lamp_glow(lamp, p, n, 0.16) / pdf, pdf, false);
}

/**
 * Light arriving straight from the sun, a window or a lamp. All of them share one call to `trace`: the
 * graphics card's compiler copies it in at every call, and with five copies it took ten seconds to start.
 */
fn sample_light(s: Surface, v: vec3f) -> vec3f {
  var sum = vec3f(0.0);
  for (var turn = 0u; turn < 2u; turn++) {
    var aim = NOTHING;
    if (turn == 0u) {
      aim = aim_at_sun(s);
    } else {
      let r = next2();
      let which = next2();
      if (which.x < scene.by_window) { aim = aim_at_window(s, r, which.y); } else { aim = aim_at_lamp(s, r, which.y); }
    }
    if (aim.far <= 0.0) { continue; }
    let b = reflect_light(s, v, aim.way);
    if (b.pdf <= 0.0) { continue; }
    let side = select(-2e-4, 2e-4, dot(aim.way, s.flat_normal) > 0.0);
    if (trace(s.at + s.flat_normal * side, aim.way, aim.far, true, false).piece != 0xffffffffu) { continue; }
    if (aim.sky) { aim.light *= sky(aim.way, false); }
    sum += b.value * aim.light * select(1.0, balance(aim.pdf, b.pdf), aim.pdf > 0.0);
  }
  return sum;
}

// --- What earlier paths found ---

const PATCH = 0.08;
const PATCHES = 1048576u;
const MOST = 16384u;

/** The slot of the patch at a point, or -1 when there is no room for it. */
fn patch_at(at: vec3f, normal: vec3f, make: bool) -> i32 {
  let q = vec3i(floor(at / PATCH)) + vec3i(4096);
  let a = abs(normal);
  let side = select(select(select(4u, 5u, normal.z > 0.0), select(2u, 3u, normal.y > 0.0), a.y > a.z), select(0u, 1u, normal.x > 0.0), a.x > a.y && a.x > a.z);
  let place = mix_bits(u32(q.x) + mix_bits(u32(q.y) + mix_bits(u32(q.z) * 6u + side)));
  let key = max(mix_bits(place ^ (u32(q.x) * 73856093u) ^ (u32(q.z) * 19349663u) ^ side), 1u);
  for (var i = 0u; i < 8u; i++) {
    let slot = ((place + i) % PATCHES) * 5u;
    var found = atomicLoad(&patches[slot]);
    if (found == key) { return i32(slot); }
    if (found == 0u) {
      if (!make) { return -1; }
      let swap = atomicCompareExchangeWeak(&patches[slot], 0u, key);
      if (swap.exchanged || swap.old_value == key) { return i32(slot); }
    }
  }
  return -1;
}

fn remember(at: vec3f, normal: vec3f, value: vec3f) {
  let slot = patch_at(at, normal, true);
  if (slot < 0 || atomicLoad(&patches[slot + 1]) >= MOST) { return; }
  let v = vec3u(clamp(value * scene.patch_unit, vec3f(0.0), vec3f(250000.0)) + next2().x);
  atomicAdd(&patches[slot + 2], v.r);
  atomicAdd(&patches[slot + 3], v.g);
  atomicAdd(&patches[slot + 4], v.b);
  atomicAdd(&patches[slot + 1], 1u);
}

/** Light leaving a point, with the share of trust in `w`: 0 when too few paths have been there. */
fn recall(at: vec3f, normal: vec3f) -> vec4f {
  // A random nudge blends neighbouring patches, so their edges do not show.
  let r = next2() - 0.5;
  let axes = frame(normal);
  let slot = patch_at(at + (axes[0] * r.x + axes[1] * r.y) * PATCH, normal, false);
  if (slot < 0) { return vec4f(0.0); }
  let count = atomicLoad(&patches[slot + 1]);
  if (count < 48u) { return vec4f(0.0); }
  let sum = vec3f(vec3u(atomicLoad(&patches[slot + 2]), atomicLoad(&patches[slot + 3]), atomicLoad(&patches[slot + 4])));
  return vec4f(sum / f32(count) / scene.patch_unit, 1.0);
}

struct Stop { at: vec3f, normal: vec3f, carry: vec3f, sum: vec3f }

fn dim(c: vec3f, most: f32) -> vec3f {
  let top = max(c.r, max(c.g, c.b));
  return select(c, c * (most / top), top > most);
}

/** Squeezes light above `knee`, as film does, so sunlit boards keep their grain and edges against the sky stay smooth. */
fn squeeze(c: vec3f, knee: f32) -> vec3f {
  let top = max(c.r, max(c.g, c.b));
  return select(c, c * (knee * (1.0 + log(top / knee)) / top), top > knee);
}

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let px = vec2u(id.x, id.y + scene.row);
  if (px.x >= scene.width || px.y >= min(scene.height, scene.row + scene.rows)) { return; }
  let slot = px.y * scene.width + px.x;
  pixel_seed = mix_bits(px.x + px.y * 65537u + scene.seed);
  choice = 0u;

  // Samples spread past the pixel's edge. Kept inside it, thin lines come out as dots and slopes as steps.
  let r = next2();
  let spot = (1.0 + vec2f(select(1.0 - sqrt(2.0 - 2.0 * r.x), sqrt(2.0 * r.x) - 1.0, r.x < 0.5), select(1.0 - sqrt(2.0 - 2.0 * r.y), sqrt(2.0 * r.y) - 1.0, r.y < 0.5)) * 1.6) * 0.5;
  let screen = (vec2f(px) + spot) / vec2f(f32(scene.width), f32(scene.height)) * 2.0 - 1.0;
  var start = scene.eye;
  var way = normalize(scene.ahead + scene.right * screen.x - scene.up * screen.y);

  var sum = vec3f(0.0);
  var carry = vec3f(1.0);
  var last_pdf = -1.0;
  var cone = 0.0;
  var spread = scene.spread;
  var first_color = vec3f(1.0);
  var first_normal = vec3f(0.0);
  var first_depth = 1000.0;
  var seen_glass = false;
  var mirrors = 0u;
  var guided = false;
  // A few paths go all the way and record what they find. The rest stop where that is already known.
  let learning = next2().x < scene.learn;
  // A loop of pile the eye may see, unless something standing in the pile comes first.
  var pile: Surface;
  var in_pile = false;
  var reach = FAR;
  var depth = 0.0;
  var stops: array<Stop, 6>;
  var stopped = 0u;

  for (var bounce = 0u; bounce < scene.depth; ) {
    let straight = last_pdf < 0.0;
    let hit = trace(start, way, reach, false, straight && !seen_glass);
    let missed = hit.piece == 0xffffffffu;
    if (missed && !in_pile) {
      let weight = select(balance(last_pdf, window_pdf(start, way)), 1.0, straight);
      // Photos of rooms are often exposed twice, so that the view does not burn out to nothing.
      let view = select(1.0, 0.058, straight && scene.sun.g > 0.0);
      sum += carry * sky(way, straight) * weight * 0.88 * view;
      break;
    }
    cone += select(spread * hit.t, 0.0, missed);
    var s = pile;
    if (!missed) { s = surface(hit, start, way, cone); }
    // The rug has a rim and a back of its own, which its loops hide.
    if (in_pile && looks[s.look].deep > 0.0) { s = pile; }
    // Light reaches between the loops, though the rug counts as solid from its top down.
    if (in_pile && !missed) { s.at = pile.at + s.flat_normal * 2e-3 + pile.flat_normal * 1.5e-3; }
    if (!in_pile && s.sunk > 0.0 && straight) {
      pile = s;
      in_pile = true;
      reach = s.sunk;
      depth = hit.t;
      start = s.at + way * 1e-4;
      continue;
    }
    if (in_pile) { depth += select(hit.t, reach, missed); } else { depth = hit.t; }
    in_pile = false;
    reach = FAR;
    // Finishes are chosen to look right on screen, which is lighter than such paint, wool and oak really are.
    // Unchanged, light would bounce about too long and wash out every shadow.
    s.color *= 0.92;
    // Colour picked up on the way fades, as a camera's white balance and our eyes play it down.
    if (bounce > 0u) { s.color = 0.97 * mix(s.color, vec3f(dot(s.color, vec3f(0.2126, 0.7152, 0.0722))), 0.85); }
    if (s.kind == GLASS) {
      seen_glass = true;
      let c = abs(dot(s.flat_normal, way));
      // Double glazing has four faces, each reflecting a little.
      let f = 3.4 * (0.04 + 0.96 * pow(1.0 - c, 5.0));
      // The room in the glass is tried more often than its share, or it would show as speckle. After dark it is brighter than the view.
      let mirrored = min(f, 1.0);
      let odds = select(mirrored, max(mirrored, select(0.5, 0.3, scene.sun.g > 0.0)), straight);
      let bounced = next2().x < odds;
      carry *= select((1.0 - mirrored) / max(1.0 - odds, 1e-3), mirrored / odds, bounced);
      if (bounced) {
        way = reflect(way, s.flat_normal);
        // For cleaning up, a reflection belongs to the view behind it, or every pane would look like one long edge.
        guided = true;
        start = s.at + s.flat_normal * 1e-3;
      } else { start = s.at - s.flat_normal * 1e-3; }
      continue;
    }
    if (straight && s.metal > 0.9 && s.rough < 0.05 && mirrors < 4u) {
      // A mirror only turns the view, so what it shows keeps its colour and detail and is cleaned up as itself.
      carry *= schlick(looks[s.look].color, max(dot(s.normal, -way), 0.0));
      way = reflect(way, s.normal);
      start = s.at + s.flat_normal * 2e-4;
      mirrors++;
      continue;
    }
    if (!guided) {
      guided = true;
      first_color = max(s.color, vec3f(0.02));
      first_normal = s.normal;
      first_depth = depth;
    }
    if (s.kind == BULB) {
      if (straight && s.lamp >= 0) { let l = lamps[s.lamp]; sum += carry * l.power / (PI * l.radius * l.radius) ; }
      else if (straight) { sum += carry * s.color * 0.3; }
      break;
    }
    if (s.lamp >= 0 && s.through > 0.0) {
      let l = lamps[s.lamp];
      // The eye picks out the bulb behind the paper more than the room does.
      let glow = lamp_glow(l, s.at, s.flat_normal, select(0.16, 0.11, straight)) * mix(vec3f(1.0), s.color / max(max(s.color.r, max(s.color.g, s.color.b)), 0.05), 0.6);
      var weight = 1.0;
      if (!straight && l.count > 0u) {
        let pdf = l.power.g / max(lamp_total(), 1e-9) * (1.0 - scene.by_window) * 0.5 * hit.t * hit.t / (l.area * max(dot(s.flat_normal, -way), 1e-3));
        weight = balance(last_pdf, pdf);
      }
      sum += carry * glow * weight;
    }
    if (bounce > 0u && s.rough > 0.3) {
      if (!learning && hit.t > PATCH * 2.5 && spread * hit.t > PATCH * 0.5) {
        let known = recall(s.at, s.flat_normal);
        if (known.w > 0.0) { sum += carry * known.rgb; break; }
      }
      if (stopped < 6u && min(carry.r, min(carry.g, carry.b)) > 1e-4) {
        stops[stopped] = Stop(s.at, s.flat_normal, carry, sum);
        stopped++;
      }
    }
    let v = -way;
    let direct = carry * sample_light(s, v);
    sum += select(dim(direct, scene.clamp), direct, bounce == 0u);

    let l = pick(s, v);
    let b = reflect_light(s, v, l);
    if (b.pdf <= 1e-6) { break; }
    carry *= b.value / b.pdf;
    last_pdf = b.pdf;
    start = s.at + select(-s.flat_normal, s.flat_normal, dot(l, s.flat_normal) > 0.0) * 2e-4;
    way = l;
    spread = max(spread, mix(0.02, 0.35, s.rough));
    bounce++;
    if (bounce > 2u) {
      let keep = clamp(max(carry.r, max(carry.g, carry.b)), 0.05, 0.95);
      if (next2().x > keep) { break; }
      carry /= keep;
    }
  }
  for (var i = 0u; i < stopped; i++) {
    let gained = (sum - stops[i].sum) / stops[i].carry;
    if (all(gained == gained)) { remember(stops[i].at, stops[i].normal, gained); }
  }
  if (any(sum != sum)) { sum = vec3f(0.0); }
  sum = first_color * squeeze(sum / first_color, scene.knee);
  let bright = dot(sum, vec3f(0.2126, 0.7152, 0.0722));
  if (scene.run == 0u) {
    light[slot] = vec4f(sum, bright * bright);
    guide[slot * 2u] = vec4f(first_color, first_depth);
    guide[slot * 2u + 1u] = vec4f(first_normal, 1.0);
  } else {
    light[slot] += vec4f(sum, bright * bright);
    if (scene.run < 64u) {
      guide[slot * 2u] += vec4f(first_color, first_depth);
      guide[slot * 2u + 1u] += vec4f(first_normal, 1.0);
    }
  }
}
