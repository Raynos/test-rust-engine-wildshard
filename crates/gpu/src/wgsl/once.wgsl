// Only in groups whose shaders ask for it (`ws_once`): all others are the same text as without it.
// The rows of the table of tiles, read once for many reads of one picture. `ws_tex` walks from the picture to its mip and
// from there to the tile each time, and those reads wait for each other: for a shader that asks a picture often that costs
// more than the texels.
//   let o = ws_once(m, $picture, 0u);      the picture, at one of its mips
//   let s = ws_spot(o, uv);                the tile round uv, 0 to 1
//   ws_near(s, uv)                         a texel there, or up to 3.5 texels from there: so wide is a tile's rim
//   ws_wide(o, uv, size)                   `ws_tex` for a dot that covers so much of the picture both ways; it repeats
//   ws_long(o, uv, way, lod, reads)        for one that covers much of it along `way` and little across: so many reads in a row,
//                                          shared out over the two mips from `lod` on; all within 3.5 texels of their middle
struct WsOnce { row: vec4u, level: vec4u, mip: u32 }
struct WsSpot { off: vec2f, dim: vec2f, layer: i32, flags: u32 }   // layer below 0: see `ws_near`
fn ws_once(m: MaterialRow, slot: u32, mip: u32) -> WsOnce {
  let id = ws_slot(m, slot);
  if (id == NONE) { return WsOnce(vec4u(0u), vec4u(0u), NONE); }
  return ws_other(WsOnce(ws_tex_table[id], vec4u(0u), 0u), mip);
}
// The same picture at another mip, or at its last.
fn ws_other(o: WsOnce, mip: u32) -> WsOnce {
  if (o.mip == NONE) { return o; }
  let k = min(mip, max(o.row.y, 1u) - 1u);
  return WsOnce(o.row, ws_tex_table[(o.row.x >> 2u) + k], k);
}
fn ws_size(o: WsOnce) -> vec2f { return vec2f(vec2u(o.row.w & 0xffffu, o.row.w >> 16u)); }
fn ws_spot_in(row: vec4u, uv: vec2f, flags: u32) -> WsSpot {
  let dim = vec2f(vec2u(row.w & 0xffffu, row.w >> 16u));
  let tile = min(vec2u(uv * dim) / 120u, vec2u(max(dim, vec2f(1.0)) - 1.0) / 120u);
  let slot = ws_tile_slot(row.x + tile.y * row.y + tile.x);
  if (slot == NONE) { return WsSpot(vec2f(0.0), dim, -1, flags); }
  let place = vec2f(f32(slot & 3u), f32((slot >> 2u) & 1u)) * 128.0;
  return WsSpot(place + vec2f(vec2u(row.z & 0xffffu, row.z >> 16u)) - vec2f(tile * 120u), dim, i32(slot >> 3u), flags);
}
// While a tile is missing, the next smaller mip stands in, as with `ws_tex`.
fn ws_spot(o: WsOnce, uv: vec2f) -> WsSpot {
  if (o.mip == NONE) { return WsSpot(vec2f(0.0), vec2f(0.0), -3, 0u); }
  var s = ws_spot_in(o.level, uv, o.row.z);
  for (var k = o.mip + 1u; s.layer < 0 && k < min(o.row.y, 16u); k++) { s = ws_spot_in(ws_tex_table[(o.row.x >> 2u) + k], uv, o.row.z); }
  return s;
}
// For numbers: nothing stands in for them, and what `ws_near` gives then is below 0. `ws_sure` in fewer steps.
fn ws_spot_sure(o: WsOnce, uv: vec2f) -> WsSpot {
  var s = WsSpot(vec2f(0.0), vec2f(0.0), -1, 0u);
  if (o.mip != NONE) { s = ws_spot_in(o.level, uv, o.row.z); }
  if (s.layer < 0) { s.layer = -2; }
  return s;
}
fn ws_near(s: WsSpot, uv: vec2f) -> vec4f {
  if (s.layer < 0) {
    if (s.layer == -2) { return vec4f(-1.0); }
    if (s.layer == -3) { return vec4f(1.0); }
    if ((s.flags & 8u) != 0u) { return vec4f(vec4u(s.flags >> 4u, s.flags >> 11u, s.flags >> 18u, s.flags >> 25u) & vec4u(127u)) / 127.0; }
    return vec4f(0.5, 0.5, 0.5, 1.0);
  }
  let at = (s.off + uv * s.dim) / vec2f(512.0, 256.0);
  if ((s.flags & 1u) != 0u) { return textureSampleLevel(ws_tiles_srgb, ws_linear, at, s.layer, 0.0); }
  if (ws_has_numbers && (s.flags & 4u) != 0u) { return vec4f(textureSampleLevel(ws_numbers, ws_linear, at, s.layer, 0.0).rrr, 1.0); }
  return textureSampleLevel(ws_tiles, ws_linear, at, s.layer, 0.0);
}
fn ws_wide(o: WsOnce, uv: vec2f, size: f32) -> vec4f {
  let lod = max(log2(max(size * max(f32(o.row.w & 0xffffu), f32(o.row.w >> 16u)), 1e-6)), 0.0);
  let at = fract(uv);
  // All of it in one look, where it lies on the card whole: `ws_small` in shade.wgsl.
  if (ws_has_small && (o.row.z & 24u) == 16u) {
    return textureSampleLevel(ws_small, ws_round, at * f32(o.row.w & 0xffffu) / 512.0, o.row.z >> 5u, min(lod, f32(max(o.row.y, 1u) - 1u)));
  }
  let one = ws_near(ws_spot(ws_other(o, u32(lod)), at), at);
  if (fract(lod) < 0.02) { return one; }
  return mix(one, ws_near(ws_spot(ws_other(o, u32(lod) + 1u), at), at), fract(lod));
}
fn ws_long(o: WsOnce, uv: vec2f, way: vec2f, lod: f32, reads: f32) -> vec4f {
  let part = 1.0 / reads;
  let low = u32(lod);
  let fine = ws_spot(ws_other(o, low), uv);
  var next = fine;
  if (u32(lod + 1.0 - part * 0.5) > low) { next = ws_spot(ws_other(o, low + 1u), uv); }
  var sum = vec4f(0.0);
  for (var i = part * 0.5; i < 1.0; i += part) {
    var s = fine;
    if (u32(lod + i) > low) { s = next; }
    sum += ws_near(s, uv + way * (i - 0.5)) * part;
  }
  return sum;
}
