@fragment fn fs_sun(packed: Packed, @builtin(front_facing) front: bool) {
  let v = ws_unpack(packed);
  // Finer copies of the leaves' pictures than its pixels ask for. In the small ones leaflets run into each other, and
  // a shader may ask for less leaf there, so that far crowns don't go bald: a shadow would have no gaps left.
  let p = ws_pixel(v, front, dpdx(v.uv) * 0.25, dpdy(v.uv) * 0.25, dpdx(v.to_eye) * -0.25, dpdy(v.to_eye) * -0.25);
  let unlit = ((v.ids.z >> 24u) & UNLIT) != 0u;
  let z = ws_zones[v.ids.x];
  ws_first_live = ws_own(z).x;
//@HOLE
}
