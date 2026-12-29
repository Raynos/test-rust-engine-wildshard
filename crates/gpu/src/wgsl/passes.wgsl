// The world in two passes: `Setup::passes`. The first draws what showed in the last world. What that hides, all other
// clusters are asked against, and the second draws the rest. So nothing is late: whatever the first one left out, the
// second has asked for in the same picture. Who shows is kept by name, for a cluster has another place in every picture.
// The second one's clusters come behind the first one's in `ws_seen`, for people, their shadows and the waves look there for the
// ground and the lamps, whichever pass drew them.
// Two that share a name only cost: one of them is drawn in vain, or asked for again.
const NAMES = 131072u;      // words of a table, a bit for each name
const DRAWN = 2u * NAMES;   // the table of what the first pass draws. Before it, one for the last world and one for this
const FIRST = 3u * NAMES;   // behind the tables: how many clusters the first pass draws, and their triangles
fn ws_word(table: u32, key: u32) -> u32 { return table + (key >> 15u); }
fn ws_bit(key: u32) -> u32 { return 1u << ((key >> 10u) & 31u); }
fn ws_has(table: u32, key: u32) -> bool { return (atomicLoad(&ws_lists.names[ws_word(table, key)]) & ws_bit(key)) != 0u; }
fn ws_put(table: u32, key: u32) { atomicOr(&ws_lists.names[ws_word(table, key)], ws_bit(key)); }
// `mist_from.w` says which table is this world's. world.wgsl doesn't, since another word there has every browser compile all shaders anew.
fn ws_showed() -> u32 { return u32(1 - ws_frame.mist_from.w) * NAMES; }
// Whether the first pass has room for this cluster. If not, it stays without a name there and the second one draws it.
fn ws_fits(triangles: u32) -> bool {
  let clusters = atomicAdd(&ws_lists.names[FIRST], 1u);
  let before = atomicAdd(&ws_lists.names[FIRST + 1u], triangles);
  if (clusters < arrayLength(&ws_seen) - WARM_CLUSTERS && (before + triangles) * 3u <= INDICES - WARM_CLUSTERS * 3u) { return true; }
  atomicSub(&ws_lists.names[FIRST], 1u);
  atomicSub(&ws_lists.names[FIRST + 1u], triangles);
  return false;
}
fn ws_shows_now() -> u32 { return u32(ws_frame.mist_from.w) * NAMES; }
