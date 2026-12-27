// The world's last picture as it would look from where the camera is now, for a screen that shows more pictures than are drawn.
// Each pixel looks for the place of the old picture that has moved here. Where nothing has, what is beside it is drawn out.
// The depth moves along, so that whoever is in the world can be drawn into the moved picture.
@group(0) @binding(0) var ws_light: texture_2d<f32>;
@group(0) @binding(1) var ws_depth: texture_depth_2d;   // near metres / metres ahead, 0 for the sky
// Times (x, y, 1, depth) of a pixel of the old picture, x and y from -1 to 1: where it is now, as x, y and w. The first z is
// `near` of the depth.
@group(0) @binding(2) var<uniform> ws_moves: mat4x4f;

@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}

// How far the pixel at `p` of the old picture has moved, in pixels.
fn ws_moved(p: vec2f, size: vec2f) -> vec2f {
  let d = textureLoad(ws_depth, vec2i(clamp(p, vec2f(0.0), size - 1.0)), 0);
  let at = vec2f(p.x / size.x * 2.0 - 1.0, 1.0 - p.y / size.y * 2.0);
  let to = ws_moves * vec4f(at, 1.0, d);
  if (to.w <= 0.0) { return vec2f(0.0); }
  let now = to.xy / to.w;
  return (now - at) * vec2f(0.5, -0.5) * size;
}

struct Moved {
  @location(0) light: vec4f,
  @builtin(frag_depth) depth: f32,
}

// Shadows are laid on the ground that is drawn once more for them, HERO_RAISED nearer than it is. This much further away it
// stays under them also where a slope has moved by a part of a pixel.
const BEHIND = 0.998;

@fragment fn fs(@builtin(position) here: vec4f) -> Moved {
  let size = vec2f(textureDimensions(ws_light));
  var p = here.xy;
  for (var i = 0; i < 4; i++) { p = here.xy - ws_moved(p, size); }
  // Evenly between four pixels, but the zone's number in alpha is that of the nearest.
  let last = vec2i(size) - 1;
  let first = floor(p - 0.5);
  let f = p - 0.5 - first;
  let at = vec2i(first);
  let nearest = textureLoad(ws_light, clamp(vec2i(floor(p)), vec2i(0), last), 0);
  let a = textureLoad(ws_light, clamp(at, vec2i(0), last), 0).rgb;
  let b = textureLoad(ws_light, clamp(at + vec2i(1, 0), vec2i(0), last), 0).rgb;
  let c = textureLoad(ws_light, clamp(at + vec2i(0, 1), vec2i(0), last), 0).rgb;
  let d = textureLoad(ws_light, clamp(at + vec2i(1, 1), vec2i(0), last), 0).rgb;
  // Metres ahead of the camera of then times the depth of then are `near`, and `to.w` is those of now times the same.
  let was = textureLoad(ws_depth, clamp(vec2i(floor(p)), vec2i(0), last), 0);
  let to = ws_moves * vec4f(p.x / size.x * 2.0 - 1.0, 1.0 - p.y / size.y * 2.0, 1.0, was);
  let depth = select(0.0, min(ws_moves[0].z * was / to.w * BEHIND, 1.0), to.w > 0.0);
  return Moved(vec4f(mix(mix(a, b, f.x), mix(c, d, f.x), f.y), nearest.a), depth);
}
