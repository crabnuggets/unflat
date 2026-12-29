// Smooths the noise out of a picture that is still settling. See tracer.ts.
//
// Works on light alone, without the colour of things, so weave and grain stay sharp. How far it blurs depends
// on how unsure each pixel still is, so it fades away as the picture settles.

struct Clean { width: u32, height: u32, runs: f32, step: i32, guides: f32, first: u32, last: u32, soft: f32 }
@group(0) @binding(0) var<uniform> clean: Clean;
@group(0) @binding(1) var<storage, read> light: array<vec4f>;
@group(0) @binding(2) var<storage, read> guide: array<vec4f>;
@group(0) @binding(3) var<storage, read> before: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> after: array<vec4f>;

fn grey(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn slot(p: vec2i) -> u32 {
  let q = clamp(p, vec2i(0), vec2i(i32(clean.width), i32(clean.height)) - 1);
  return u32(q.y) * clean.width + u32(q.x);
}
fn color_at(i: u32) -> vec3f { return max(guide[i * 2u].rgb / clean.guides, vec3f(0.03)); }

/** Light without the colour it fell on, and how unsure it is. */
fn start(p: vec2i) -> vec4f {
  let i = slot(p);
  let c = light[i];
  let color = color_at(i);
  // A single pixel cannot judge its own noise early on, so its neighbours help.
  var mean = 0.0;
  var square = 0.0;
  var weight = 0.0;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let q = light[slot(p + vec2i(x, y))];
      let g = grey(q.rgb) / clean.runs;
      mean += g;
      square += q.w / clean.runs;
      weight += 1.0;
    }
  }
  mean /= weight;
  square /= weight;
  let unsure = max(square - mean * mean, 0.0) / clean.runs / pow(grey(color), 2.0);
  return vec4f(c.rgb / clean.runs / color, unsure);
}

@compute @workgroup_size(8, 8)
fn begin(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= clean.width || id.y >= clean.height) { return; }
  after[slot(vec2i(id.xy))] = start(vec2i(id.xy));
}

/** Whether a pixel shows more than one surface, or a fold in one. */
fn edge_at(p: vec2i) -> f32 {
  let i = slot(p);
  let depth = guide[i * 2u].w;
  if (depth > 990.0 * clean.guides) { return 0.0; }
  let bend = max(
    abs(guide[slot(p + vec2i(1, 0)) * 2u].w + guide[slot(p - vec2i(1, 0)) * 2u].w - 2.0 * depth),
    abs(guide[slot(p + vec2i(0, 1)) * 2u].w + guide[slot(p - vec2i(0, 1)) * 2u].w - 2.0 * depth)) / depth;
  return max(smoothstep(0.01, 0.1, 1.0 - length(guide[i * 2u + 1u].xyz) / clean.guides), smoothstep(0.0008, 0.004, bend));
}

@compute @workgroup_size(8, 8)
fn blur(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= clean.width || id.y >= clean.height) { return; }
  let p = vec2i(id.xy);
  let i = slot(p);
  let own = before[i];
  let normal = guide[i * 2u + 1u].xyz / clean.guides;
  let depth = guide[i * 2u].w / clean.guides;
  // How fast depth changes here, so slanted floors still blend along themselves.
  let across = abs(guide[slot(p + vec2i(1, 0)) * 2u].w - guide[slot(p - vec2i(1, 0)) * 2u].w) / clean.guides * 0.5;
  let down = abs(guide[slot(p + vec2i(0, 1)) * 2u].w - guide[slot(p - vec2i(0, 1)) * 2u].w) / clean.guides * 0.5;
  let slope = min(max(across, down), depth * 0.02) + depth * 0.0004;
  var unsure = 0.0;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) { unsure += before[slot(p + vec2i(x, y))].w * select(select(0.0625, 0.125, x == 0 || y == 0), 0.25, x == 0 && y == 0); }
  }
  let own_grey = grey(own.rgb);
  let limit = 3.2 * sqrt(max(unsure, 0.0)) + own_grey * 0.004 + 1e-6;
  let kernel = array<f32, 3>(0.375, 0.25, 0.0625);
  var sum = vec4f(0.0);
  var weights = 0.0;
  for (var y = -2; y <= 2; y++) {
    for (var x = -2; x <= 2; x++) {
      let offset = vec2i(x, y) * clean.step;
      let q = p + offset;
      if (q.x < 0 || q.y < 0 || q.x >= i32(clean.width) || q.y >= i32(clean.height)) { continue; }
      let j = slot(q);
      let there = before[j];
      let other = guide[j * 2u + 1u].xyz / clean.guides;
      let gap = abs(guide[j * 2u].w / clean.guides - depth);
      let near = exp(-gap / (slope * (length(vec2f(offset)) + 1.0)));
      // What is seen through a window has no direction of its own.
      let turned = select(max(dot(normal, other) / max(length(normal) * length(other), 1e-3), 0.0), 1.0, max(length(normal), length(other)) < 0.01);
      let alike = exp(-abs(grey(there.rgb) - own_grey) / limit);
      let w = kernel[abs(x)] * kernel[abs(y)] * near * pow(turned, 64.0) * alike;
      sum += vec4f(there.rgb * w, there.w * w * w);
      weights += w;
    }
  }
  if (weights < 1e-5) { sum = own; weights = 1.0; }
  var out = vec4f(sum.rgb / weights, sum.w / (weights * weights));
  if (clean.last == 1u) {
    // Once it has settled, the picture itself is sharper than any filter. What noise is left looks like film grain.
    var settled = smoothstep(80.0, 260.0, clean.runs) * 0.45;
    // Along an edge the filter takes the mix of two sides for noise and rubs thin lines out. Pixels beside an edge
    // count too, or each step of a sloping line would switch between filtered and not, and come out as dots.
    var edge = 0.0;
    for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { edge = max(edge, edge_at(p + vec2i(x, y)) * select(0.6, 1.0, x == 0 && y == 0)); } }
    // The view outside is a picture already, and only gets softer.
    settled = max(settled, smoothstep(12.0, 60.0, clean.runs) * 0.95 * select(0.0, 1.0, guide[i * 2u].w > 990.0 * clean.guides));
    settled = max(settled, edge * smoothstep(16.0, 90.0, clean.runs) * 0.95);
    // Strong light is held back before it meets the colour of things, as a photographer blends two exposures, so
    // boards in the sun keep their grain.
    let color = color_at(i);
    let gathered = mix(out.rgb, light[i].rgb / clean.runs / color, settled);
    let top = max(gathered.r, max(gathered.g, max(gathered.b, 1e-9)));
    out = vec4f(gathered * color * (clean.soft * log(1.0 + top / clean.soft) / top), 1.0);
  }
  after[i] = out;
}

/** The average light in each of 64 x 48 blocks, for setting exposure and white balance. */
@compute @workgroup_size(8, 8)
fn measure(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= 64u || id.y >= 48u) { return; }
  let size = vec2f(f32(clean.width), f32(clean.height)) / vec2f(64.0, 48.0);
  var sum = vec4f(0.0);
  for (var i = 0u; i < 256u; i++) {
    let k = slot(vec2i((vec2f(id.xy) + (vec2f(f32(i % 16u), f32(i / 16u)) + 0.5) / 16.0) * size));
    let c = light[k].rgb / clean.runs;
    // Open sky has no colour of its own and is left out.
    sum += vec4f(c / color_at(k), 1.0) * select(0.0, 1.0, guide[k * 2u].w / clean.guides < 500.0);
  }
  after[id.y * 64u + id.x] = select(vec4f(-1.0), sum / max(sum.w, 1.0), sum.w > 128.0);
}
