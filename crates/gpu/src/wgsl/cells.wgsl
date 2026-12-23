// Small tables of the cut, in one buffer because a shader may only have eight.
const CELLS_AT = 12296u;     // after the 8 baked lists and the bits of 12,288 materials
const CELL_WORDS = 16u;
const MODELS_AT = 135176u;   // after 7,680 cells
struct Cell {
  instance: u32, spaces: u32,
  materials: u32,    // 0xffffffff: it has no seat, and is drawn with the baked look
  models: u32,
  parts: u32, movers: u32, lamps: u32, lamp_count: u32, record: u32,
  cell: vec2i,
  part_count: u32,   // it has room for so many; models with later parts aren't shown
  open: u32,         // 1 while the zone shows more than its far shape
  late: u32,         // not 0: models with so many parts or later ones had no room until `came`
  came: f32,
}

fn ws_cell_row(row: u32) -> Cell {
  let at = CELLS_AT + row * CELL_WORDS;
  return Cell(ws_tables[at], ws_tables[at + 1u], ws_tables[at + 2u], ws_tables[at + 3u],
              ws_tables[at + 4u], ws_tables[at + 5u], ws_tables[at + 6u], ws_tables[at + 7u],
              ws_tables[at + 8u], vec2i(vec2u(ws_tables[at + 9u], ws_tables[at + 10u])),
              ws_tables[at + 11u], ws_tables[at + 12u], ws_tables[at + 13u],
              bitcast<f32>(ws_tables[at + 14u]));
}
