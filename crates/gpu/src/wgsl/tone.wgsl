// The last step: light becomes screen colours.
@group(0) @binding(0) var ws_light: texture_2d<f32>;
@group(0) @binding(1) var ws_glow: texture_2d<f32>;   // a single black pixel when bloom is off
@group(0) @binding(2) var ws_linear: sampler;
// For test tools: x 1 = paint the frame's number, 2 = show holes, 4 = as it is, 8 = show where a zone's
// own shader lacks its colours, 16 = smooth the edges (not a test: `Renderer::edges`); y = the number;
// z = the size of a block in pixels. w is where the text panel starts, in pixels from the
// top left, or 0 for no panel.
@group(0) @binding(3) var<uniform> ws_test: vec4u;
@group(0) @binding(4) var ws_panel: texture_2d<f32>;   // finished colours x opacity

// The spaces' own tables of final colours, one behind the other.
@group(0) @binding(5) var ws_grades: texture_3d<f32>;
@group(0) @binding(6) var<uniform> ws_looks: array<vec4f, 37>;   // looks.wgsl

@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}

// ACES as three.js has it (Stephen Hill's fit), so rooms can be compared with their zone.
fn aces(c: vec3f) -> vec3f {
  let a = mat3x3f(0.59719, 0.076, 0.0284, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
  let b = mat3x3f(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
  let v = a * (c / 0.6);
  return clamp(b * ((v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081)), vec3f(0.0), vec3f(1.0));
}

// Entry i of a table stands for light exp2(i / 31 * 16 - 10) - exp2(-10).
fn ws_grade(light: vec3f, place: u32) -> vec3f {
  let at = clamp((log2(max(light, vec3f(0.0)) + exp2(-10.0)) + 10.0) * (31.0 / 16.0), vec3f(0.0), vec3f(31.0));
  let to = at + vec3f(0.5, 0.5, 0.5 + f32(place - 1u) * 32.0);
  return textureSampleLevel(ws_grades, ws_linear, to / vec3f(textureDimensions(ws_grades)), 0.0).rgb;
}

fn ws_final(light: vec3f, place: u32) -> vec3f {
  if (place != 0u) { return ws_grade(light, place); }
  let c = aces(light);
  return select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308));
}

// How much of the sky's look the pixel has beside its own: what a zone's haze has turned into sky. Nearly always 0.
var<private> ws_behind: f32 = 0.0;
fn ws_mixed(alpha: f32) -> u32 {
  ws_behind = ws_mixed_sky(alpha);
  return ws_mixed_own(alpha);
}
// The look of a pixel. On an edge between two spaces, that of a pixel beside it.
fn ws_look(at: vec2i, here: f32) -> u32 {
  var look = ws_look_of(here);
  if (look < LOOKS) { return look; }
//@SAMPLES
  let last = vec2i(ws_looks[PICTURE].xy) - 1;
  const beside = array(vec2i(-1, 0), vec2i(1, 0), vec2i(0, -1), vec2i(0, 1));
  // An average of other looks may lie where the mixed ones are, but hardly beside one that says the same.
  if (ws_is_mixed(here)) {
    for (var i = 0u; i < 4u; i++) {
      let a = textureLoad(ws_light, clamp(at + beside[i], vec2i(0), last), 0).a;
      if (ws_is_mixed(a) && ws_mixed_own(a) == ws_mixed_own(here)) { return ws_mixed(here); }
    }
  }
  for (var i = 0u; i < 4u; i++) {
    let a = textureLoad(ws_light, clamp(at + beside[i], vec2i(0), last), 0).a;
    look = ws_look_of(a);
    if (look < LOOKS) { return look; }
    if (ws_is_mixed(a)) { return ws_mixed(a); }
  }
  if (here < 0.0) { return u32(ws_looks[SKY_LOOK].w); }
  look = ws_nearest_look(here);
//@FIRST
  if (ws_is_mixed(here)) { return ws_mixed(here); }
  return min(look, LOOKS - 1u);
}

// The final colours of a look, or of those of all skies by their shares.
fn ws_shown(light: vec3f, look: u32) -> vec3f {
  if (look != SKY_LOOK) { return ws_final(light, u32(ws_looks[look].x)); }
  var srgb = vec3f(0.0);
  for (var i = LOOKS; i < LOOKS + 4u; i++) {
    let one = ws_looks[i];
    if (one.y > 0.0) { srgb += ws_final(light, u32(one.x)) * one.y; }
  }
  return srgb;
}

//@LATER
// A picture smaller than the screen, scaled up at `at` in its pixels: Catmull-Rom, without the four
// corners, which hardly count. Light is squeezed below 1 first, or one bright pixel would outweigh
// all others, and nothing gets brighter or darker than the four pixels around it.
fn ws_scaled(at: vec2f) -> vec3f {
  let last = vec2i(ws_looks[PICTURE].xy) - 1;
  let first = floor(at - 0.5);
  let f = at - 0.5 - first;
  let w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  let w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  let w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  let w3 = f * f * (-0.5 + 0.5 * f);
  let x = vec4f(w0.x, w1.x, w2.x, w3.x);
  let y = vec4f(w0.y, w1.y, w2.y, w3.y);
  var sum = vec4f(0.0);
  var least = vec3f(1.0);
  var most = vec3f(0.0);
  for (var j = 0; j < 4; j++) {
    for (var i = 0; i < 4; i++) {
      let inner = vec2<bool>(i == 1 || i == 2, j == 1 || j == 2);
      if (!any(inner)) { continue; }
      let c = textureLoad(ws_light, clamp(vec2i(first) + vec2i(i, j) - 1, vec2i(0), last), 0).rgb;
      let low = c / (1.0 + max(c.r, max(c.g, c.b)));
      sum += vec4f(low, 1.0) * x[i] * y[j];
      if (all(inner)) {
        least = min(least, low);
        most = max(most, low);
      }
    }
  }
  let low = clamp(sum.rgb / sum.a, least, most);
  return low / max(1.0 - max(low.r, max(low.g, low.b)), 1e-4);
}

//@FIRST
fn ws_low(at: vec2i) -> vec3f {
  let c = textureLoad(ws_light, clamp(at, vec2i(0), vec2i(ws_looks[PICTURE].xy) - 1), 0).rgb;
  return c / (1.0 + max(c.r, max(c.g, c.b)));
}
fn ws_seems(low: vec3f) -> f32 { return sqrt(dot(low, vec3f(0.3, 0.6, 0.1))); }

// With one sample for each pixel an edge is a stair. Here a pixel at a step looks along it for both its ends, and takes as
// much of the pixel across as a straight edge would let it see. A lone bright or dark dot is mixed a little too.
const EDGE_REACH = 10;
fn ws_edged(at: vec2i) -> vec3f {
  let own = ws_low(at);
  let c = ws_seems(own);
  let n = ws_seems(ws_low(at + vec2i(0, -1)));
  let s = ws_seems(ws_low(at + vec2i(0, 1)));
  let w = ws_seems(ws_low(at + vec2i(-1, 0)));
  let e = ws_seems(ws_low(at + vec2i(1, 0)));
  let most = max(c, max(max(n, s), max(w, e)));
  let range = most - min(c, min(min(n, s), min(w, e)));
  var low = own;
  if (range >= max(0.03, most * 0.1)) {
    let nw = ws_seems(ws_low(at + vec2i(-1, -1)));
    let ne = ws_seems(ws_low(at + vec2i(1, -1)));
    let sw = ws_seems(ws_low(at + vec2i(-1, 1)));
    let se = ws_seems(ws_low(at + vec2i(1, 1)));
    let rows = abs(nw + sw - 2.0 * w) + 2.0 * abs(n + s - 2.0 * c) + abs(ne + se - 2.0 * e);
    let columns = abs(nw + ne - 2.0 * n) + 2.0 * abs(w + e - 2.0 * c) + abs(sw + se - 2.0 * s);
    let lies = rows >= columns;
    let along = select(vec2i(0, 1), vec2i(1, 0), lies);
    let both = select(vec2f(w, e), vec2f(n, s), lies);
    let back = abs(both.x - c) > abs(both.y - c);
    let across = select(vec2i(1, 1) - along, along - vec2i(1, 1), back);
    let other = select(both.y, both.x, back);
    let middle = (c + other) * 0.5;
    let enough = abs(other - c) * 0.25;
    var far = vec2f(f32(EDGE_REACH) + 0.5);
    var end = vec2f(0.0);
    for (var side = 0; side < 2; side++) {
      for (var i = 1; i <= EDGE_REACH; i++) {
        let on = at + along * (i * (1 - 2 * side));
        end[side] = (ws_seems(ws_low(on)) + ws_seems(ws_low(on + across))) * 0.5 - middle;
        if (abs(end[side]) >= enough) { far[side] = f32(i) - 0.5; break; }
      }
    }
    let near = select(end.y, end.x, far.x < far.y);
    // Only the side of the step that sticks out: there the edge ends on the other's colour.
    let sticks_out = (near < 0.0) != (c < middle) && abs(near) >= enough;
    let share = select(0.0, 0.5 - min(far.x, far.y) / (far.x + far.y), sticks_out);
    let mean = (2.0 * (n + s + w + e) + nw + ne + sw + se) / 12.0;
    let alone = smoothstep(0.0, 1.0, abs(mean - c) / range);
    low = mix(own, ws_low(at + across), max(share, alone * alone * 0.5));
  }
  return low / max(1.0 - max(low.r, max(low.g, low.b)), 1e-4);
}

@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f {
//@LATER
  if ((ws_test.x & 1u) != 0u) {
    let block = vec2u(at.xy) / max(ws_test.z, 1u);
    if (block.y == 0u && block.x < 16u) { return vec4f(vec3f(f32((ws_test.y >> block.x) & 1u)), 1.0); }
  }
//@FIRST
  let smaller = ws_looks[PICTURE].z < 1.0;
  let p = select(at.xy, at.xy * ws_looks[PICTURE].zw, smaller);
  let seen = textureLoad(ws_light, min(vec2u(p), vec2u(ws_looks[PICTURE].xy) - 1u), 0);
  var light = seen.rgb;
//@LATER
  if ((ws_test.x & 2u) != 0u && light.r > 50000.0 && light.b > 50000.0 && light.g < 10000.0) {
    return vec4f(1.0, 0.0, 1.0, 1.0);
  }
  // What a zone's own shader would draw without its colours: entry.wgsl.
  if ((ws_test.x & 8u) != 0u && light.r < 10000.0 && light.g > 50000.0 && light.b > 50000.0) {
    return vec4f(0.0, 1.0, 1.0, 1.0);
  }
  if ((ws_test.x & 4u) != 0u) { return vec4f(light, 1.0); }
  if (smaller) { light = ws_scaled(p); } else
//@FIRST
  if ((ws_test.x & 16u) != 0u && !smaller) { light = ws_edged(vec2i(at.xy)); }
//@contact
  let uv = p / vec2f(textureDimensions(ws_light));
  // The upper byte of x: how much of the glow is still missing, while it comes in.
  let glow = textureSampleLevel(ws_glow, ws_linear, uv, 0.0).rgb * (1.0 - f32(ws_test.x >> 24u) / 255.0);
  var bright = light + glow;
  // As far as the lens is open, for zones that have one: lens.wgsl.
  let open = ws_looks[LOOKS + 2u].z;
  if (open > 0.0) { bright *= open; }
  let look = ws_look(vec2i(p), seen.a);
  var srgb = ws_shown(bright, look);
  if (ws_behind > 0.0) { srgb = mix(srgb, ws_shown(bright, u32(ws_looks[SKY_LOOK].w)), ws_behind); }
  // Darker towards the corners, as the zone's original is: `Looks::frame`.
  let dark = ws_looks[LOOKS].zw;
  let out = at.xy / vec2f(textureDimensions(ws_light)) * 2.0 - 1.0;
  srgb *= 1.0 - dark.x * smoothstep(min(dark.y, 0.99), 1.0, dot(out * out, vec2f(0.55, 0.45)));
  let dither = (fract(52.9829189 * fract(dot(at.xy, vec2f(0.06711056, 0.00583715)))) - 0.5) / 255.0;
//@LATER
  let spot = vec2u(at.xy) - vec2u(ws_test.w);   // wraps to something huge above and left of it
  if (ws_test.w != 0u && all(spot < textureDimensions(ws_panel))) {
    let text = textureLoad(ws_panel, spot, 0);
    return vec4f(text.rgb + srgb * (1.0 - text.a), 1.0);
  }
//@FIRST
  return vec4f(srgb + dither, 1.0);
}
