// `choose` takes a few parts of one copy, and offers their clusters where the copy wants them.
@group(0) @binding(3) var<storage, read> ws_chores: array<Chore>;
@group(0) @binding(4) var<storage, read> ws_tables: array<u32>;
@group(0) @binding(5) var<storage, read> ws_parts: array<PartRow>;
@group(0) @binding(6) var<storage, read_write> ws_placed: array<PlacedRow>;
@group(0) @binding(7) var<storage, read> ws_instances: array<InstanceRow>;
@group(0) @binding(8) var<storage, read_write> ws_clusters_next: Steps;
@group(0) @binding(9) var<storage, read> ws_chores_done: array<u32, 8>;

// The weight this copy wants from a group by its own distance: the streamer's own rule, with
// the group's ball carried to where the copy stands. `grow` undoes its shrinking away.
fn ws_wanted(part: u32, inst: InstanceRow, big: f32, grow: f32) -> f32 {
  let sphere = ws_parts[part].sphere;
  if (ws_parts[part].error > 1e30) { return 1.0; }   // nothing coarser replaces it
  let full = ws_parts[part].error * big * ws_frame.cut.x;
  // `stream::Softness`: what is seen from far away gives way more.
  let soft = ws_frame.soft;
  let reach = full * soft.x * exp2(-min(soft.y, 0.5 * log2(max(full / soft.z, 1.0))));
  let far = max(length(ws_from_eye(inst, sphere.xyz / grow) - ws_frame.detail.xyz) - sphere.w * big, 0.0);
  return clamp((reach - far) / max(reach * 0.25, 1e-6), 0.0, 1.0);
}

@compute @workgroup_size(64)
fn choose(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= min(ws_chores_done[3], arrayLength(&ws_chores))) { return; }
  let chore = ws_chores[id.x];
  let row = chore.cell_grow & 0xffffu;
  let grow = f32(chore.cell_grow >> 16u) / 65535.0;
  let first = chore.parts & 0xffffffu;
  let inst = ws_instances[chore.instance];
  let cell = ws_cell_row(row);
  let zone_parts = cell.parts;
  var offered = 0u;
  var triangles = 0u;
  for (var i = first; i <= first + (chore.parts >> 24u); i++) {
    if (ws_parts[i].frame != ws_frame.counts.x) { continue; }
    let news = ws_parts[i].slot_morph;
    let weight = min(ws_wanted(i, inst, chore.big, grow), f32(news >> 16u) / 65535.0);
    if (weight <= 0.0) { continue; }
    let page = (news & 0xffffu) * PAGE_WORDS;
    let clusters = ws_pages[page + 3u] >> 16u;
    let records = page + (ws_pages[page + 4u] & 0xffffu) / 4u;
    for (var k = 0u; k < clusters; k++) {
      let c = records + k * 16u;
      let finer = ws_pages[c + 14u];
      if (finer == SKIP) { continue; }
      if (finer < 32u && ((ws_parts[i].hidden >> finer) & 1u) == 1u) {
        let by = zone_parts + ws_pages[c + 13u];   // counted over all models of its zone
        if (ws_wanted(by, inst, chore.big, grow) > 0.0) { continue; }
      }
      ws_offer(c, chore.instance, row, u32(round(weight * 65535.0)));
      offered++;
      triangles += (ws_pages[c + 12u] >> 8u) & 0xffu;
    }
  }
  atomicAdd(&ws_clusters_next.of_copies, offered);
  let rank = ws_rank(cell.cell, true);
  atomicAdd(&ws_clusters_next.wanted[rank], offered);
  atomicAdd(&ws_clusters_next.wanted[RANKS + rank], triangles);
}
