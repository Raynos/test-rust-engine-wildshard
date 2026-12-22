// Puts a cluster on the list for `cull`.
fn ws_offer(cluster: u32, instance: u32, cell: u32, morph: u32) {
  let at = atomicAdd(&ws_clusters_next.items, 1u);
  if (at >= arrayLength(&ws_placed)) { atomicAdd(&ws_clusters_next.lost, 1u); return; }
  atomicMax(&ws_clusters_next.x, at / THREADS + 1u);
  ws_placed[at] = PlacedRow(cluster, instance, cell | (morph << 16u), FROM_TABLE);
}
