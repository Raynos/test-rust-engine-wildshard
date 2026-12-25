// `choose` takes a few parts of one copy, and offers their clusters where the copy wants them.
@group(0) @binding(3) var<storage, read> ws_chores: array<Chore>;
@group(0) @binding(4) var<storage, read> ws_tables: array<u32>;
@group(0) @binding(5) var<storage, read> ws_parts: array<PartRow>;
@group(0) @binding(6) var<storage, read_write> ws_placed: array<PlacedRow>;
@group(0) @binding(7) var<storage, read> ws_instances: array<InstanceRow>;
@group(0) @binding(8) var<storage, read_write> ws_clusters_next: Steps;
@group(0) @binding(9) var<storage, read> ws_chores_done: array<u32, 8>;

// The weight this copy wants from a group by its own distance, with the group's ball carried to
// where the copy stands. `grow` undoes its shrinking away. A copy that has just left the land looks
// as if no part of it were nearer than `away`, so it starts as the land showed it and gets finer.
fn ws_wanted(cell: Cell, part: u32, inst: InstanceRow, big: f32, grow: f32, away: f32) -> f32 {
  let sphere = ws_part_sphere(cell, part);
  let error = ws_part_error(cell, part);
  if (error > 1e30) { return 4.0; }   // nothing coarser replaces it
  let reach = ws_reach(error, big);
  let own = sphere.xyz / vec3f(grow, select(grow, 1.0, inst.seed >= 1.0), grow);
  let far = length(ws_from_eye(inst, own) - ws_frame.detail.xyz) - sphere.w * big;
  return (reach - max(far, away)) / max(reach, 1e-6);
}

// Trunks, boughs and rocks that are large on the screen hide others too, as long as they stand still: what is
// nearer than `blend.y` and moved by its shader hides nothing. No leaves, nothing with holes or two sides. The picture
// for hiding draws them at the same weight as the finished one: see cover_draw.wgsl.
fn ws_hides(c: u32, flags: u32, inst: InstanceRow, cell: Cell, big: f32) -> bool {
  if (ws_frame.soft.w == 0.0 || (flags & (DOUBLE_SIDED | 56u | 128u)) != 0u) { return false; }
  let at = ws_from_eye(inst, vec3f(ws_f32(c), ws_f32(c + 1u), ws_f32(c + 2u)));
  let radius = ws_f32(c + 3u) * big;
  if (radius < HIDES * length(ws_frame.up.xyz) * max(dot(at, ws_frame.forward.xyz), 1e-3) || !ws_ball_in_view(at, radius)) { return false; }
  let material = ws_pages[c + 12u] >> 16u;
  return length(at) - radius >= ws_frame.blend.y || material == BAKED || cell.materials == NONE
    || (ws_tables[8u + cell.materials + material] & 8u) == 0u;
}

@compute @workgroup_size(64)
fn choose(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= min(ws_chores_done[3], arrayLength(&ws_chores))) { return; }
  let chore = ws_chores[id.x];
  let row = chore.cell_grow & 0xffffu;
  var grow = f32(chore.cell_grow >> 16u) / 65535.0;
  var away = 0.0;
  if ((chore.parts & AWAY) != 0u) {
    away = unpack2x16float(chore.cell_grow >> 16u).x;
    grow = 1.0;
  }
  let first = chore.parts & 0xffffffu;
  let inst = ws_instances[chore.instance];
  let cell = ws_cell_row(row);
  var offered = 0u;
  var triangles = 0u;
  for (var i = first; i <= first + ((chore.parts >> 24u) & 15u); i++) {
    if (ws_parts[i].frame != ws_frame.counts.x) { continue; }
    let news = ws_parts[i].slot_morph;
    let weight = ws_wanted(cell, i - cell.parts, inst, chore.big, grow, away);
    // Its own weight may be 0 in its first picture. It still has to be drawn, in its coarser shape:
    // the coarser group has already made room for it.
    if (weight <= 0.0) { continue; }
    let page = (news & 0xffffu) * PAGE_WORDS;
    let clusters = ws_pages[page + 3u] >> 16u;
    let records = page + (ws_pages[page + 4u] & 0xffffu) / 4u;
    for (var k = 0u; k < clusters; k++) {
      let c = records + k * 16u;
      let finer = ws_pages[c + 14u];
      if (finer == SKIP) { continue; }
      if (finer < 32u && ((ws_parts[i].hidden >> finer) & 1u) == 1u) {
        let by = ws_pages[c + 13u];   // counted over all models of its kind
        if (ws_wanted(cell, by, inst, chore.big, grow, away) > 0.0) { continue; }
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
      let morph = u32(round(slide * 65535.0));
      ws_offer(c, chore.instance, row, morph);
      if (ws_hides(c, flags, inst, cell, chore.big)) {
        let at = atomicAdd(&ws_clusters_next.trees, 1u);
        if (at < TREES) { ws_placed[PLACED + at] = PlacedRow(c, chore.instance, row | (morph << 16u), FROM_TABLE); }
      }
      offered++;
      triangles += (ws_pages[c + 12u] >> 8u) & 0xffu;
    }
  }
  atomicAdd(&ws_clusters_next.of_copies, offered);
  let rank = ws_rank(cell.cell, true);
  atomicAdd(&ws_clusters_next.wanted[rank], offered);
  atomicAdd(&ws_clusters_next.wanted[RANKS + rank], triangles);
}
