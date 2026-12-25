// Was there room for all hiders? If not, `cover` runs again, for so many of the largest steps as fit. A step goes in
// as a whole or not at all, so the same view always has the same ones.
@group(0) @binding(3) var<storage, read> ws_hiders: array<PlacedRow>;
@group(0) @binding(4) var<storage, read_write> ws_hide_draw: Hide;
@group(0) @binding(5) var<storage, read_write> ws_hide_again: array<u32, 3>;

@compute @workgroup_size(1)
fn cover_room() {
  let room = arrayLength(&ws_hiders);
  let wanted = atomicLoad(&ws_hide_draw.clusters);
  ws_hide_draw.wanted = wanted;
  ws_hide_again[0] = 0u;
  ws_hide_again[1] = 1u;
  ws_hide_again[2] = 1u;
  if (wanted <= room) { return; }
  var least = HIDE_STEPS;
  var taken = 0u;
  while (least > 0u) {
    taken += atomicLoad(&ws_hide_draw.steps[least - 1u]);
    if (taken > room) { break; }
    least--;
  }
  ws_hide_draw.least = least;
  atomicStore(&ws_hide_draw.clusters, 0u);
  ws_hide_again[0] = (ws_frame.counts.y + 63u) / 64u;
}
