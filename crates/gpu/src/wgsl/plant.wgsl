// Where the plants of a field stand: crates/format/src/field.rs, line by line. A test compares
// the two, so change both together. Places are whole numbers and must agree to the bit.
const TILE = 8.0;
const WIDEST = 1.65;

struct Plant { at: vec2u, chance: f32, turn: f32, tall: f32, shape: u32, rank: f32, last: u32 }

fn ws_tile_start(seed: u32, tile: vec2i) -> u32 {
  return ws_pcg(u32(tile.y) + ws_pcg(u32(tile.x) + ws_pcg(seed)));
}
fn ws_plant(start: u32, i: u32, n: u32, shapes: u32) -> Plant {
  let disorder = (32u - countLeadingZeros(n)) / 2u;   // about the space between two plants
  let h0 = ws_pcg(ws_pcg(i + start));
  let h1 = ws_pcg(h0);
  let h2 = ws_pcg(h1);
  let h3 = ws_pcg(h2);
  let h4 = ws_pcg(h3);
  let h5 = ws_pcg(h4);
  let at = vec2u(start + i * 3242174889u + (h0 >> disorder), ws_pcg(start) + i * 2447445413u + (h1 >> disorder));
  let shape = min(u32(ws_unit(h5) * f32(shapes)), max(shapes, 1u) - 1u);
  return Plant(at, ws_unit(h2), ws_unit(h3), ws_unit(h4), shape, (f32(i) + 0.5) / f32(n), h5);
}
// How much of a field is left `d` metres away, and the fixed width of a plant of this rank.
fn ws_thin(d: f32, reach: f32, more: f32, rank: f32) -> vec2f {
  let near = reach / 8.0 * more;
  let share = near / max(d, near);
  let end = clamp((reach - d) / (0.2 * reach), 0.0, 1.0);
  let keep = share * share * end;
  // Plant::width. Grow the longer-lived tufts wider from the outset
  // so the tips of a fan never sweep sideways as its neighbours go.
  return vec2f(keep, min(0.615 * inverseSqrt(rank), WIDEST));
}
fn ws_grown(keep: f32, rank: f32) -> f32 { return clamp((keep * 1.1 - rank) * 10.0, 0.0, 1.0); }
