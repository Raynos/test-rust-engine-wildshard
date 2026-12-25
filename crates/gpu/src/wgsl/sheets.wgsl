// What covers without hiding is drawn from far to near. The lists fill in a different order in every frame,
// and where two sheets of one material lie behind each other, the picture would flicker. So `sheets`
// gives each such cluster its own place in the index buffer: the nearest comes at the end of its list.
struct DrawArgs { count: u32, instances: u32, first: u32, base: u32, first_instance: u32 }
@group(0) @binding(3) var<storage, read_write> ws_lists: Lists;
@group(0) @binding(4) var<storage, read> ws_args: array<DrawArgs>;

@compute @workgroup_size(64)
fn sheets(@builtin(global_invocation_id) id: vec3u) {
  let count = min(atomicLoad(&ws_lists.sheets), SHEETS);
  if (id.x >= count) { return; }
  let mine = ws_lists.sheet[id.x];
  // Those further away stay without a place, and `fill` puts them first, in any order.
  if (ws_ring(mine.far) >= ws_lists.rings_in_order) { return; }
  let list = mine.list & 0xffffu;
  var after = mine.list >> 16u;
  for (var i = 0u; i < count; i++) {
    let other = ws_lists.sheet[i];
    // The place in this list only settles it between two that are alike in all things.
    let alike = other.far == mine.far && other.name == mine.name && i < id.x;
    let nearer = other.far < mine.far || (other.far == mine.far && other.name < mine.name) || alike;
    if (nearer && (other.list & 0xffffu) == list) { after += other.list >> 16u; }
  }
  let args = ws_args[list];
  // A list that was cut short has no room for its furthest: past the end, `fill` leaves them out.
  ws_lists.sheet[id.x].start = select(NONE - 1u, args.first + args.count - after * 3u, after * 3u <= args.count);
}
