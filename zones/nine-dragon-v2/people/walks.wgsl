
// The light on whoever walks: at every metre of the market from +x, -x, +y / -y, +z, -z, in six tiles of the picture (crowd.ts, FIELD).
fn lit_from(b: BodyIn, at: vec2f, tile: vec2f) -> vec3f { return body_picture(b, at, vec4f(TILE_AT + tile * TILE_SIZE, TILE_SIZE), vec2f(0.0)).rgb * FIELD_MOST; }
fn walks(b: BodyIn, n: vec3f) -> vec3f {
  let at = clamp((body_place(b).xz - FIELD_FROM) / FIELD_SIZE, vec2f(0.0), vec2f(0.9999));
  let w = n * n;
  return lit_from(b, at, vec2f(select(0.0, 1.0, n.x < 0.0), 0.0)) * w.x + lit_from(b, at, select(vec2f(2.0, 0.0), vec2f(0.0, 1.0), n.y < 0.0)) * w.y
    + lit_from(b, at, vec2f(select(1.0, 2.0, n.z < 0.0), 1.0)) * w.z;
}
