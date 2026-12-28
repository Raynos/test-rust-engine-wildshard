// From the depth picture, the farthest depth in squares of 4, 8, 16 and 32 of its pixels. Each
// square of 4 also looks one pixel past its edges: what lies between two samples may be covered in
// both and still be open. There are four samples to a pixel, as many as the finished picture has
// pixels there. With one, single pixels at the edge of a hill went missing.
@group(0) @binding(0) var ws_depth: texture_depth_multisampled_2d;
@group(0) @binding(1) var ws_level0: texture_storage_2d<r32float, write>;
@group(0) @binding(2) var ws_level1: texture_storage_2d<r32float, write>;
@group(0) @binding(3) var ws_level2: texture_storage_2d<r32float, write>;
@group(0) @binding(4) var ws_level3: texture_storage_2d<r32float, write>;
const SQUARE = 4;
var<workgroup> wg_far: array<f32, 64>;
// Of each square its left and right column, its top and bottom row, and its four corners. The squares beside it look there and
// not at the picture, so most pixels are read once.
var<workgroup> wg_sides: array<vec4f, 64>;
var<workgroup> wg_corners: array<vec4f, 64>;

fn ws_least(at: vec2i) -> f32 {
  return min(
    min(textureLoad(ws_depth, at, 0), textureLoad(ws_depth, at, 1)),
    min(textureLoad(ws_depth, at, 2), textureLoad(ws_depth, at, 3)),
  );
}

fn ws_four(i: u32, step: u32) -> f32 {
  return min(min(wg_far[i], wg_far[i + step]), min(wg_far[i + step * 8u], wg_far[i + step * 9u]));
}

@compute @workgroup_size(8, 8)
fn pyramid(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) i: u32) {
  let last = vec2i(textureDimensions(ws_depth)) - 1;
  let first = vec2i(id.xy) * SQUARE;
  // Always 0, which a compiler can't know. If it does, it writes all the reads one after another, and Apple's driver keeps
  // 75 MB for that as long as the page is open.
  let none = min(last.x, 0);
  var far = 1.0;
  var sides = vec4f(1.0);
  var corners = vec4f(1.0);
  for (var y = 0; y < SQUARE + none; y++) {
    for (var x = 0; x < SQUARE + none; x++) {
      let d = ws_least(min(first + vec2i(x, y), last));
      far = min(far, d);
      let edge = vec4<bool>(x == 0, x == SQUARE - 1, y == 0, y == SQUARE - 1);
      sides = min(sides, select(vec4f(1.0), vec4f(d), edge));
      corners = min(corners, select(vec4f(1.0), vec4f(d), edge.xyxy & edge.zzww));
    }
  }
  wg_sides[i] = sides;
  wg_corners[i] = corners;
  workgroupBarrier();
  let own = vec2i(i32(i & 7u), i32(i >> 3u));
  for (var k = 0; k < 9 + none; k++) {
    let to = vec2i(k % 3, k / 3) - 1;
    if (all(to == vec2i(0))) { continue; }
    let beside = own + to;
    if (all(beside >= vec2i(0)) && all(beside < vec2i(8))) {
      let j = u32(beside.y * 8 + beside.x);
      let s = wg_sides[j];
      let c = wg_corners[j];
      if (to.y == 0) {
        far = min(far, select(s.y, s.x, to.x > 0));
      } else if (to.x == 0) {
        far = min(far, select(s.w, s.z, to.y > 0));
      } else {
        far = min(far, select(select(c.w, c.z, to.x > 0), select(c.y, c.x, to.x > 0), to.y > 0));
      }
    } else {
      // Another group has that square: one row, one column or one pixel of it is read here.
      let at = first + select(select(vec2i(0), vec2i(SQUARE), to > vec2i(0)), vec2i(-1), to < vec2i(0));
      let way = select(vec2i(0), vec2i(1), to == vec2i(0));
      let many = select(1, SQUARE, any(to == vec2i(0)));
      for (var m = 0; m < many; m++) { far = min(far, ws_least(clamp(at + way * m, vec2i(0), last))); }
    }
  }
  textureStore(ws_level0, id.xy, vec4f(far));
  wg_far[i] = far;
  workgroupBarrier();
  if (all((id.xy & vec2u(1u)) == vec2u(0u))) {
    far = ws_four(i, 1u);
    textureStore(ws_level1, id.xy >> vec2u(1u), vec4f(far));
  }
  workgroupBarrier();
  if (all((id.xy & vec2u(1u)) == vec2u(0u))) { wg_far[i] = far; }
  workgroupBarrier();
  if (all((id.xy & vec2u(3u)) == vec2u(0u))) {
    far = ws_four(i, 2u);
    textureStore(ws_level2, id.xy >> vec2u(2u), vec4f(far));
  }
  workgroupBarrier();
  if (all((id.xy & vec2u(3u)) == vec2u(0u))) { wg_far[i] = far; }
  workgroupBarrier();
  if (all((id.xy & vec2u(7u)) == vec2u(0u))) { textureStore(ws_level3, id.xy >> vec2u(3u), vec4f(ws_four(i, 4u))); }
}
