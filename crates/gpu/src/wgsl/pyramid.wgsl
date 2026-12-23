// From the depth picture, the farthest depth in squares of 4, 8, 16 and 32 of its pixels. Each
// square of 4 also looks one pixel past its edges: what lies between two samples may be covered in
// both and still be open. There are four samples to a pixel, as many as the finished picture has
// pixels there. With one, single pixels at the edge of a hill went missing.
@group(0) @binding(0) var ws_depth: texture_depth_multisampled_2d;
@group(0) @binding(1) var ws_level0: texture_storage_2d<r32float, write>;
@group(0) @binding(2) var ws_level1: texture_storage_2d<r32float, write>;
@group(0) @binding(3) var ws_level2: texture_storage_2d<r32float, write>;
@group(0) @binding(4) var ws_level3: texture_storage_2d<r32float, write>;
var<workgroup> wg_far: array<f32, 64>;

fn ws_four(i: u32, step: u32) -> f32 {
  return min(min(wg_far[i], wg_far[i + step]), min(wg_far[i + step * 8u], wg_far[i + step * 9u]));
}

@compute @workgroup_size(8, 8)
fn pyramid(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) i: u32) {
  let last = vec2i(textureDimensions(ws_depth)) - 1;
  let first = vec2i(id.xy) * 4;
  var far = 1.0;
  for (var y = -1; y <= 4; y++) {
    for (var x = -1; x <= 4; x++) {
      let at = clamp(first + vec2i(x, y), vec2i(0), last);
      for (var i = 0; i < 4; i++) { far = min(far, textureLoad(ws_depth, at, i)); }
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
