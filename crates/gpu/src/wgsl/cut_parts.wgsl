// `choose` takes a few parts of one copy, and offers their clusters where the copy wants them.
@group(0) @binding(3) var<storage, read> ws_chores: array<Chore>;
@group(0) @binding(4) var<storage, read> ws_tables: array<u32>;
@group(0) @binding(5) var<storage, read> ws_parts: array<PartRow>;
@group(0) @binding(6) var<storage, read_write> ws_placed: array<PlacedRow>;
@group(0) @binding(7) var<storage, read> ws_instances: array<InstanceRow>;
@group(0) @binding(8) var<storage, read_write> ws_clusters_next: Steps;
@group(0) @binding(9) var<storage, read> ws_chores_done: array<u32, 8>;

const WHOLE_WITHIN = 15.0;
const NEAR_POWER = 0.415;

// The weight this copy wants from a group by its own distance: the streamer's own rule, with
// the group's ball carried to where the copy stands. `grow` undoes its shrinking away.
fn ws_wanted(part: u32, inst: InstanceRow, big: f32, grow: f32) -> f32 {
  let sphere = ws_parts[part].sphere;
  if (ws_parts[part].error > 1e30) { return 4.0; }   // nothing coarser replaces it
  let full = ws_parts[part].error * big * ws_frame.cut.x;
  // `stream::Softness`: what is seen from far away gives way more.
  let soft = ws_frame.soft;
  let soft_reach = full * soft.x * exp2(-min(soft.y, 0.5 * log2(max(full / soft.z, 1.0))));
  // Close to the eye they stay whole, whatever the card holds: `stream::WHOLE_WITHIN`. The power
  // keeps one step's change from starting before the last one's has ended.
  let near = min(full, WHOLE_WITHIN * pow(max(full, 1e-3) / WHOLE_WITHIN, NEAR_POWER));
  let reach = max(soft_reach, near);
  let far = max(length(ws_from_eye(inst, sphere.xyz / grow) - ws_frame.detail.xyz) - sphere.w * big, 0.0);
  return (reach - far) / max(reach, 1e-6);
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
    let weight = ws_wanted(i, inst, chore.big, grow);
    if (weight <= 0.0 || (news >> 16u) == 0u) { continue; }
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
      // Leaf children have at most half the reach. Leave room for the
      // change in that ratio when distant detail softens. The cut itself
      // and the amount of geometry drawn are unchanged.
      let flags = ws_pages[c + 15u];
      var band = 0.25;
      if ((flags & 128u) != 0u && (flags & 0xff00u) != 0u) {
        band = min(0.445, 1.0 - 0.5 * exp2(min(0.5, ws_frame.soft.y)));
      }
      let slide = min(weight / band, f32(news >> 16u) / 65535.0);
      ws_offer(c, chore.instance, row, u32(round(slide * 65535.0)));
      offered++;
      triangles += (ws_pages[c + 12u] >> 8u) & 0xffu;
    }
  }
  atomicAdd(&ws_clusters_next.of_copies, offered);
  let rank = ws_rank(cell.cell, true);
  atomicAdd(&ws_clusters_next.wanted[rank], offered);
  atomicAdd(&ws_clusters_next.wanted[RANKS + rank], triangles);
}
