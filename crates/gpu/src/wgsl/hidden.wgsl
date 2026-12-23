// Is a ball hidden behind near ground and buildings? `cover` and `pyramid` in cover.wgsl make the
// picture this asks: for squares of 8 to 64 pixels, the farthest thing in and around them, as
// near plane / distance. It is made from this frame's own shapes, so nothing is late.
@group(1) @binding(0) var ws_cover: texture_2d<f32>;

fn ws_shows(from_eye: vec3f, radius: f32) -> bool {
  return ws_ball_in_view(from_eye, radius) && !ws_hidden(from_eye, radius);
}
fn ws_hidden(from_eye: vec3f, radius: f32) -> bool {
  if (ws_frame.soft.w == 0.0) { return false; }   // off in this frame
  let depth = dot(from_eye, ws_frame.forward.xyz);
  let near = depth - radius;
  if (near < 1.0) { return false; }
  // A box round the ball, on the screen: `right` and `up` reach the edge at depth 1.
  let w = vec2f(length(ws_frame.right.xyz), length(ws_frame.up.xyz));
  let at = vec2f(dot(from_eye, ws_frame.right.xyz), dot(from_eye, ws_frame.up.xyz)) / (w * w);
  let ends = ws_ends(at, radius / w, near, depth + radius);
  return ws_covered(ends.xy, ends.zw, near);
}
// Both ends on the screen of what lies within `wide` of `at`, both as they are at depth 1, somewhere from `near` to `far`.
fn ws_ends(at: vec2f, wide: vec2f, near: f32, far: f32) -> vec4f {
  let least = at - wide;
  let most = at + wide;
  return vec4f(min(least / near, least / far), max(most / near, most / far));
}
// Is everything in a box on the screen, from `lo` to `hi`, covered nearer than `near` metres?
fn ws_covered(lo: vec2f, hi: vec2f, near: f32) -> bool {
  // Squares of 8 pixels, from the top left.
  let size = ws_frame.screen.xy / 8.0;
  let a = clamp(vec2f(lo.x, -hi.y) * 0.5 + 0.5, vec2f(0.0), vec2f(1.0)) * size;
  let b = clamp(vec2f(hi.x, -lo.y) * 0.5 + 0.5, vec2f(0.0), vec2f(1.0)) * size;
  let wide = max(b.x - a.x, b.y - a.y);
  // At most seven squares each way. With fewer and larger ones more of what is hidden reaches past the hider's edge.
  let level = u32(clamp(ceil(log2(max(wide, 1.0) / 6.0)), 0.0, 3.0));
  let last = vec2i(textureDimensions(ws_cover, level)) - 1;
  let from_square = min(vec2i(a) >> vec2u(level), last);
  let to_square = min(vec2i(b) >> vec2u(level), last);
  let count = to_square - from_square + 1;
  if (count.x * count.y > 64) { return false; }
  // A little nearer than it is, for what rounding may do.
  let mine = ws_frame.forward.w / near * 1.0002;
  for (var y = from_square.y; y <= to_square.y; y++) {
    for (var x = from_square.x; x <= to_square.x; x++) {
      if (textureLoad(ws_cover, vec2i(x, y), level).x <= mine) { return false; }
    }
  }
  return true;
}
