// Only in groups whose shaders read such a picture (`ws_whole`): all others are the same text as without it.
// In the table of textures its second number has 1 << 17 while all of it is on the card.
@group(0) @binding(22) var ws_whole_picture: texture_2d<f32>;   // a zone's picture of numbers that is always whole
// A picture of numbers that is always whole while its zone is near: four of its texels side by side are one here. False
// while not all of it is there, and then the shader has to do without. No tile to look up, so reads don't wait for reads.
fn ws_whole(m: MaterialRow, slot: u32) -> bool {
  let id = ws_slot(m, slot);
  return id != NONE && (ws_tex_table[id].y & 0x20000u) != 0u;
}
fn ws_whole_at(m: MaterialRow, slot: u32, at: vec2f) -> vec4f { return textureLoad(ws_whole_picture, vec2i(at), 0); }
// the same between its texels: `at` counts them, and .5 is the middle of the first
fn ws_whole_between(m: MaterialRow, slot: u32, at: vec2f) -> vec4f {
  return textureSampleLevel(ws_whole_picture, ws_linear, at / vec2f(textureDimensions(ws_whole_picture)), 0.0);
}
