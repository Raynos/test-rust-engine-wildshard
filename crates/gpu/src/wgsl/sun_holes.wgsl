@fragment fn fs_sun(v: Varying, @builtin(front_facing) front: bool) {
  // Finer copies of the leaves' pictures than its pixels ask for. In the small ones leaflets run into each other, and
  // a shader may ask for less leaf there, so that far crowns don't go bald: a shadow would have no gaps left.
  let p = ws_pixel(v, front, dpdx(v.uv) * 0.25, dpdy(v.uv) * 0.25, dpdx(v.to_eye) * -0.25, dpdy(v.to_eye) * -0.25);
  let unlit = ((v.ids.z >> 24u) & UNLIT) != 0u;
  let z = ws_zones[v.ids.x];
  ws_first_live = ws_own(z).x;
//@HOLE
}
// For the small depth picture of what hides other things, which has half the pixels each way. Leaves hide only where
// none of the four pixels of the finished picture in here is a hole, each asked just as that picture asks.
@fragment fn fs_hide(v: Varying, @builtin(front_facing) front: bool) {
  let dx = dpdx(v.uv) * 0.5;
  let dy = dpdy(v.uv) * 0.5;
  let ex = dpdx(v.to_eye) * -0.5;
  let ey = dpdy(v.to_eye) * -0.5;
  let unlit = ((v.ids.z >> 24u) & UNLIT) != 0u;
  let z = ws_zones[v.ids.x];
  ws_first_live = ws_own(z).x;
  for (var i = 0u; i < 4u; i++) {
    var one = v;
    one.uv += dx * (f32(i & 1u) - 0.5) + dy * (f32(i >> 1u) - 0.5);
    one.clip = vec4f(floor(v.clip.xy) * 2.0 + vec2f(f32(i & 1u), f32(i >> 1u)) + 0.5, v.clip.zw);
    let p = ws_pixel(one, front, dx, dy, ex, ey);
//@HOLE
  }
}
