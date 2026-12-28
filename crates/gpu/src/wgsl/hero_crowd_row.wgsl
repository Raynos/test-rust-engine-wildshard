// One of a crowd: `CrowdRow` in crowd.rs. It takes the place of `HeroRow`, and its bones are in a buffer that
// `crowd_bones` fills. It follows hero_row.wgsl.

struct CrowdRow {
  at: vec4f,        // these as in HeroRow
  rel: vec4f,
  change: vec4f,
  turn: vec4f,      // all of it is turned so round its feet
  place: vec4u,     // x = the space, y = moments; z = 1 on a board, w = 1 if the light there is to be found at once
  board: vec4f,     // how far it still has to come from behind, 1 to 0; cosine and sine of its wheel; w = metres to
                    // look for the ground below
  moments: array<vec2u, 16>,   // which one, and its weight as bits
}
// What all bodies of a kind have in common: `CrowdKind` in crowd.rs.
struct CrowdKind {
  low: vec4f,       // w = bones
  size: vec4f,
  heart: vec4f,     // where they are on the resting body; w = how tall it is, or 0 if it isn't a spirit
  face: vec4f,      // w = its bone; that of the heart is in `on`
  wheel: vec4f,     // the same for the board's wheel; w = its bone, or below 0
  axle: vec4f,      // which way it lies
  on: vec4f,        // x = the heart's bone, y = the board's; z = metres of a step in a phone's movements; w = 0
  paints: array<vec4f, 64>,
}
// As much of HeroRow as the shaders of a body read, but for its long lists.
struct HeroOne {
  at: vec4f, rel: vec4f, low: vec4f, size: vec4f, sun: vec4f, place: vec4u, sky: vec4f, heart: vec4f, face: vec4f, change: vec4f,
}
var<private> hero: HeroOne;

// Matrices of a body's bones: three rows for each, and after them where its heart and its face are.
fn crowd_first(row: u32, bones: u32) -> u32 { return row * (bones * 3u + 2u); }
