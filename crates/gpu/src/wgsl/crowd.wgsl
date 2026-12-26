// `crowd` looks whether everything found its place in the lists. If not, it finds the first rank
// that doesn't fit, empties the lists, and lets all steps run once more without that rank and
// those after it. So what is missing is always the furthest, and never ground: a zone whose own
// ground doesn't fit shows its far shape. In a frame where all fits the second round has no work.
struct Again { pages: vec3u, spare: u32, fields: vec3u, spare2: u32 }   // workgroups
@group(0) @binding(3) var<storage, read_write> ws_lists: Lists;
@group(0) @binding(4) var<storage, read_write> ws_again: Again;
@group(0) @binding(5) var<storage, read_write> ws_spots_next: Steps;
@group(0) @binding(6) var<storage, read_write> ws_chores_next: Steps;
@group(0) @binding(7) var<storage, read_write> ws_clusters_next: Steps;
@group(0) @binding(8) var<storage, read_write> ws_far_trees: array<u32, 2>;   // of `FarTrees`, the first words

// What far shapes may take when they stand in for ground that doesn't fit.
const FAR_SHAPES = 24576u;

var<workgroup> wg_indices: atomic<u32>;

@compute @workgroup_size(256)
fn crowd(@builtin(local_invocation_index) i: u32) {
  // Together, for one thread alone would wait 256 times for the card's memory. The rest is for the first.
  atomicAdd(&wg_indices, atomicLoad(&ws_lists.rows[i]));
  workgroupBarrier();
  if (i > 0u) { return; }
  let indices = atomicLoad(&wg_indices);
  let lost = atomicLoad(&ws_lists.lost) + atomicLoad(&ws_spots_next.lost)
    + atomicLoad(&ws_chores_next.lost) + atomicLoad(&ws_clusters_next.lost);
  let room = INDICES - WARM_CLUSTERS * 3u;
  ws_again = Again(vec3u(0u, 1u, 1u), 0u, vec3u(0u, 1u, 1u), 0u);
  atomicStore(&ws_spots_next.x, 0u);
  atomicStore(&ws_chores_next.x, 0u);
  atomicStore(&ws_clusters_next.x, 0u);
  if (lost == 0u && indices <= room) { return; }

  // A list that was full hid what the next one would have got.
  let spots = atomicLoad(&ws_spots_next.items);
  let chores = atomicLoad(&ws_chores_next.items);
  let clusters = atomicLoad(&ws_clusters_next.items);
  let more_chores = f32(spots) / f32(clamp(spots, 1u, SPOTS));
  let more = more_chores * f32(chores) / f32(clamp(chores, 1u, CHORES));
  // How many of the triangles offered are drawn: some clusters are turned away.
  var offered = 0u;
  var ranked = 0u;
  for (var i = 0u; i < RANKS; i++) {
    ranked += atomicLoad(&ws_clusters_next.wanted[i]);
    offered += atomicLoad(&ws_clusters_next.wanted[RANKS + i]);
  }
  let had = min(clusters, PLACED);
  let seen = atomicLoad(&ws_lists.seen);
  let drawn = f32(indices) / 3.0 * f32(seen) / f32(clamp(seen, 1u, SEEN - WARM_CLUSTERS));
  let share = min(drawn * f32(clusters) / f32(max(had, 1u)) / f32(max(offered, 1u)), 1.0);

  // Plants near the eye have no rank, and stay.
  var sum = vec4f(f32(clusters - min(ranked, clusters)), 0.0, 0.0, 0.0);
  let most = vec4f(f32(min(PLACED, SEEN) - FAR_SHAPES), f32(room / 3u) * 0.9, f32(SPOTS), f32(CHORES) * 0.9);
  var end = 0u;
  for (; end < RANKS; end++) {
    let grow = select(1.0, more, (end & 1u) == 1u);
    sum += vec4f(f32(atomicLoad(&ws_clusters_next.wanted[end])) * grow,
                 f32(atomicLoad(&ws_clusters_next.wanted[RANKS + end])) * grow * share,
                 f32(atomicLoad(&ws_spots_next.wanted[end])),
                 f32(atomicLoad(&ws_chores_next.wanted[end])) * more_chores);
    if (any(sum > most)) { break; }
  }
  // The ground of the nearest zones always stays.
  end = max(end, 1u);
  atomicStore(&ws_spots_next.items, 0u);
  atomicStore(&ws_spots_next.instances, 0u);
  atomicStore(&ws_spots_next.lost, 0u);
  atomicStore(&ws_spots_next.of_copies, 0u);
  atomicStore(&ws_spots_next.hidden, 0u);
  atomicStore(&ws_chores_next.items, 0u);
  atomicStore(&ws_chores_next.instances, 0u);
  atomicStore(&ws_chores_next.lost, 0u);
  atomicStore(&ws_chores_next.of_copies, 0u);
  atomicStore(&ws_chores_next.hidden, 0u);
  atomicStore(&ws_clusters_next.items, 0u);
  atomicStore(&ws_clusters_next.instances, 0u);
  atomicStore(&ws_clusters_next.lost, 0u);
  atomicStore(&ws_clusters_next.of_copies, 0u);
  atomicStore(&ws_clusters_next.hidden, 0u);
  for (var i = 0u; i < 128u; i++) {
    atomicStore(&ws_spots_next.wanted[i], 0u);
    atomicStore(&ws_chores_next.wanted[i], 0u);
    atomicStore(&ws_clusters_next.wanted[i], 0u);
  }
  atomicStore(&ws_spots_next.of_copies, end);
  for (var i = 0u; i < 256u; i++) { atomicStore(&ws_lists.rows[i], 0u); }
  for (var i = 0u; i < 256u * STEPS; i++) { atomicStore(&ws_lists.steps[i], 0u); }
  ws_far_trees[1] = 0u;   // their rows name instances that get other trees now
  atomicStore(&ws_lists.seen, 0u);
  atomicStore(&ws_lists.lost, 0u);
  atomicStore(&ws_lists.hidden[0], 0u);
  atomicStore(&ws_lists.hidden[1], 0u);
  atomicStore(&ws_lists.sheets, 0u);
  for (var i = 0u; i < RINGS; i++) { atomicStore(&ws_lists.rings[i], 0u); }
  ws_again.pages.x = (ws_frame.counts.y + 63u) / 64u;
  ws_again.fields.x = ws_frame.counts.w;
}
