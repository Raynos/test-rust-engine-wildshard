// The draw of the pieces of trees that hide others. If there is no room for all, none hides: which ones found room is
// another matter in every picture. The last word is how many there are.
@group(0) @binding(3) var<storage, read> ws_clusters_done: array<u32, 137>;   // `Steps`
@group(0) @binding(4) var<storage, read_write> ws_tree_draw: array<u32, 5>;

@compute @workgroup_size(1)
fn cover_trees() {
  let wanted = ws_clusters_done[136];
  ws_tree_draw = array(288u, select(0u, wanted, wanted <= TREES), 0u, 0u, wanted);
}
