// The world in two passes: `Setup::passes`. The first draws what showed in the last world. What that hides, all other
// clusters are asked against, and the second draws the rest. So nothing is late: whatever the first one left out, the
// second has asked for in the same picture. Who shows is kept by name, for a cluster has another place in every picture.
// Two that share a name only cost: one of them is drawn in vain, or asked for again.
const NAMES = 131072u;      // words of a table, a bit for each name
const DRAWN = 2u * NAMES;   // the table of what the first pass draws. Before it, one for the last world and one for this
fn ws_word(table: u32, key: u32) -> u32 { return table + (key >> 15u); }
fn ws_bit(key: u32) -> u32 { return 1u << ((key >> 10u) & 31u); }
fn ws_has(table: u32, key: u32) -> bool { return (atomicLoad(&ws_lists.names[ws_word(table, key)]) & ws_bit(key)) != 0u; }
fn ws_put(table: u32, key: u32) { atomicOr(&ws_lists.names[ws_word(table, key)], ws_bit(key)); }
fn ws_showed() -> u32 { return u32(1 - ws_frame.mist_from.w) * NAMES; }
fn ws_shows_now() -> u32 { return u32(ws_frame.mist_from.w) * NAMES; }
