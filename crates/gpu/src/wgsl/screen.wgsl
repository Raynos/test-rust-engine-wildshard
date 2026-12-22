// Only in groups that call ws_screen, so changing this never recompiles other shaders.
@group(0) @binding(12) var ws_solid_picture: texture_2d<f32>;    // the solid scene so far
@group(0) @binding(13) var ws_mirror_picture: texture_2d<f32>;   // the one flat mirror

var<private> ws_space: u32;
var<private> ws_mirrors: bool;

// What is behind a surface, or reflected in it. `bend` is in parts of the screen's height,
// right and up. For now it is always the fallback: the space's own sky in that direction,
// from its sky shader if it has one.
fn ws_screen(p: PixelIn, bend: vec2f) -> vec3f {
  let ahead = select(-p.view, reflect(-p.view, p.nrm), ws_mirrors);
  let height = 2.0 * length(ws_frame.up.xyz);
  let bent = ahead + (normalize(ws_frame.right.xyz) * bend.x + normalize(ws_frame.up.xyz) * bend.y) * height;
  return ws_far_sky(normalize(bent), ws_zones[ws_space]);
}
