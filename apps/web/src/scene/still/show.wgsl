// Turns gathered light into a picture. See tracer.ts.

struct Show { width: u32, height: u32, spare: f32, exposure: f32, balance: vec3f, grain: f32 }
@group(0) @binding(0) var<uniform> show: Show;
@group(0) @binding(1) var<storage, read> light: array<vec4f>;

@vertex
fn corner(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}

// AgX, by Troy Sobotka: bright and coloured light fades towards white as film does, instead of clipping.
fn agx(c: vec3f) -> vec3f {
  let into = mat3x3f(0.842479062253094, 0.0423282422610123, 0.0423756549057051, 0.0784335999999992, 0.878468636469772, 0.0784336, 0.0792237451477643, 0.0791661274605434, 0.879142973793104);
  let back = mat3x3f(1.19687900512017, -0.0528968517574562, -0.0529716355144438, -0.0980208811401368, 1.15190312990417, -0.0980434501171241, -0.0990297440797205, -0.0989611768448433, 1.15107367264116);
  // Steeper around the middle than plain AgX, or a shadow half as bright as the wall beside it barely shows.
  // The curve must be smooth everywhere. The usual polynomial for it ripples, and a bend in the middle is no
  // better: both turned lamplit walls pink and green in turns.
  let stops = log2(max(into * c, vec3f(1e-10)) / 0.18);
  let x = stops * 0.23 / 0.51;
  let o = clamp(x / pow(1.0 + pow(abs(x), vec3f(3.0)), vec3f(1.0 / 3.0)) * 0.51 + 0.5, vec3f(0.0), vec3f(1.0));
  // A colour someone picked must still look like it, so this is gentler and less colourful than film.
  let grey = dot(o, vec3f(0.2126, 0.7152, 0.0722));
  return clamp(back * (grey + (o - grey) * 0.82), vec3f(0.0), vec3f(1.0));
}

@fragment
fn picture(@builtin(position) at: vec4f) -> @location(0) vec4f {
  // A lens spreads each point a little. Done after the film curve, or a trace of a bright wall in the pixels along
  // a dark edge would turn them white and leave steps.
  let p = vec2i(at.xy);
  let most = vec2i(i32(show.width), i32(show.height)) - 1;
  let share = array<f32, 3>(0.86, 0.03, 0.005);
  var o = vec3f(0.0);
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let q = clamp(p + vec2i(x, y), vec2i(0), most);
      o += agx(light[q.y * i32(show.width) + q.x].rgb * show.balance * show.exposure) * share[abs(x) + abs(y)];
    }
  }
  // Less than one step of brightness, so smooth walls do not show bands.
  let n = fract(52.9829189 * fract(dot(at.xy, vec2f(0.06711056, 0.00583715)))) - 0.5;
  o += n * show.grain / 255.0;
  return vec4f(o, 1.0);
}
