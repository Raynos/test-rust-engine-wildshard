@group(0) @binding(3) var<storage, read> ws_entries: array<Entry>;
@group(0) @binding(4) var<storage, read> ws_tables: array<u32>;
@group(0) @binding(5) var<storage, read_write> ws_parts: array<PartRow>;
@group(0) @binding(6) var<storage, read_write> ws_placed: array<PlacedRow>;
@group(0) @binding(7) var<storage, read_write> ws_spots: array<Spot>;
@group(0) @binding(8) var<storage, read_write> ws_clusters_next: Steps;
@group(0) @binding(9) var<storage, read_write> ws_spots_next: Steps;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= ws_frame.counts.y) { return; }
  let e = ws_entries[id.x];
  let kind = e.kind & 0xffu;
  var slot = e.slot_morph & 0xffffu;
  var morph = e.slot_morph >> 16u;
  let row = e.cell_space & 0xffffu;
  let cell = ws_cell_row(row);
  if (ws_frame.soft.w < 0.0) {
    // Only zones close by throw shadows, up to 150 m off. What stands in a zone further off never did: neither the
    // originals nor the cook know of it.
    let off = abs(vec2f(cell.cell - ws_frame.cam_cell.xy) * CELL - ws_frame.cam_pos.xz) - 0.5 * CELL;
    if (max(off.x, off.y) > 150.0) { return; }
  }
  // The second time round: what ranks from here on found no room.
  let end = atomicLoad(&ws_spots_next.of_copies);
  let rank = ws_rank(cell.cell, false);
  // A zone whose ground has to go shows its far shape instead.
  let instead = end != 0u && rank >= end && (cell.open & 1u) == 1u;
  if (kind > 1u || (slot == NO_SLOT && !(instead && kind == 1u))) { return; }
  let test = u32(ws_frame.cut.w);      // `FrameView::test`
  if (test > 3u) {
    let away = abs(cell.cell - ws_frame.cam_cell.xy);
    if (max(away.x, away.y) > i32(test >> 2u)) { return; }
  }
  if (kind == 1u) {        // the zone's far record, which nothing slides into yet
    slot = cell.record;
    morph = 65535u;
  }
  let page = slot * PAGE_WORDS;
  let what = ws_pages[page + 8u];
  if ((test & select(2u, 1u, what == USE_SHAPE)) != 0u) { return; }
  if (what != USE_SHAPE && cell.parts == 0xffffffffu) { return; }   // no room for its models
  if (instead && kind == 0u && what == USE_SHAPE) { return; }
  if (what == USE_MODEL) {
    if (ws_pages[page + 9u] >= cell.part_count) { return; }
    let part = cell.parts + ws_pages[page + 9u];
    ws_parts[part].slot_morph = slot | (morph << 16u);
    ws_parts[part].hidden = e.hidden;
    ws_parts[part].frame = ws_frame.counts.x;
    return;
  }
  let counts = ws_pages[page + 3u] >> 16u;        // clusters, or runs of copies
  let records = page + (ws_pages[page + 4u] & 0xffffu) / 4u;
  if (what == USE_SHAPE) {
    // Most of what is loaded is beside or behind the eye. Leaving it out here keeps the list
    // for what can be seen.
    let away = vec2f(cell.cell - ws_frame.cam_cell.xy) * CELL;
    let stands = vec3f(away.x, 0.0, away.y) - ws_frame.cam_pos.xyz;
    var offered = vec2u(0u);
    for (var i = 0u; i < counts; i++) {
      let c = records + i * 16u;
      let finer = ws_pages[c + 14u];
      if (finer < 32u && ((e.hidden >> finer) & 1u) == 1u) { continue; }
      let ball = vec4f(ws_f32(c), ws_f32(c + 1u), ws_f32(c + 2u), ws_f32(c + 3u));
      let at = ball.xyz + stands;
      if (!ws_ball_in_view(at, ball.w + 2.0)) { continue; }   // a shader may move a point 2 m
      if (ws_hidden(at, ball.w + 2.0)) { atomicAdd(&ws_clusters_next.hidden, 1u); continue; }
      ws_offer(c, cell.instance, row, morph);
      offered += vec2u(1u, (ws_pages[c + 12u] >> 8u) & 0xffu);
    }
    atomicAdd(&ws_clusters_next.wanted[rank], offered.x);
    atomicAdd(&ws_clusters_next.wanted[RANKS + rank], offered.y);
    return;
  }
  if (end != 0u && rank + 1u >= end) { return; }   // copies rank right after their land
  let copies = page + (ws_pages[page + 4u] >> 16u) / 4u;
  let mover = bitcast<i32>(ws_pages[page + 7u]);
  // What goes round throws no shadow, as in the cook: the shadow picture stays for seconds, and would hold it still.
  if (mover >= 0 && ws_frame.soft.w < 0.0) { return; }
  if (mover < 0) {
    // Most pages are beside or behind the eye, and would fill the list of copies.
    let away = vec2f(cell.cell - ws_frame.cam_cell.xy) * CELL;
    let ball = vec4f(ws_f32(page + 10u), ws_f32(page + 11u), ws_f32(page + 12u), ws_f32(page + 13u));
    let at = ball.xyz + vec3f(away.x, 0.0, away.y) - ws_frame.cam_pos.xyz;
    if (!ws_shows(at, ball.w + 2.0)) { return; }   // a shader may move a point 2 m
  }
  let carrier = select(cell.instance, cell.movers + bitcast<u32>(mover), mover >= 0);
  for (var r = 0u; r < counts; r++) {
    let run = records + r * 4u;
    let first = ws_pages[run] >> 16u;
    let count = ws_pages[run + 1u] & 0xffffu;
    atomicAdd(&ws_spots_next.wanted[rank + 1u], count);
    let at = atomicAdd(&ws_spots_next.items, count);
    let end = min(at + count, arrayLength(&ws_spots));
    if (at + count > end) { atomicAdd(&ws_spots_next.lost, min(at + count - end, count)); }
    if (end <= at) { continue; }
    atomicMax(&ws_spots_next.x, (end - 1u) / THREADS + 1u);
    for (var i = at; i < end; i++) {
      ws_spots[i] = Spot(copies + (first + i - at) * 8u, run, carrier, row | (morph << 16u));
    }
  }
}
