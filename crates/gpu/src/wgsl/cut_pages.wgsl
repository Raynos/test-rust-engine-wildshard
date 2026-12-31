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
  var piece = e.page;
  var morph = e.kind >> 16u;
  let row = e.cell_space & 0xffffu;
  let cell = ws_cell_row(row);
  // Into the shadow picture only zones throw shadows that have live ones themselves. And those with another sun than the picture's
  // only from their rim, `ws_rim`: a neighbour's mountain would darken the land up to the border, and neither the originals nor the
  // cook know of it, but the trees along its road shade the whole road.
  let throws = cell.open >> 22u;
  if (ws_frame.soft.w < 0.0 && throws == 0u) { return; }
  let other = ws_frame.soft.w < 0.0 && f32(throws) != ws_frame.sun[0].x;
  // The second time round: what ranks from here on found no room.
  let end = atomicLoad(&ws_spots_next.of_copies);
  let rank = ws_rank(cell.cell, false);
  // A zone whose ground has to go shows its far shape instead.
  let instead = end != 0u && rank >= end && (cell.open & 1u) == 1u;
  if (kind > 1u || (piece == NONE && !(instead && kind == 1u))) { return; }
  let test = u32(ws_frame.cut.w);      // `FrameView::test`
  if (test > 3u) {
    let away = abs(cell.cell - ws_frame.cam_cell.xy);
    if (max(away.x, away.y) > i32(test >> 2u)) { return; }
  }
  if (kind == 1u) {        // the zone's far record, which nothing slides into yet
    piece = cell.record;
    morph = 65535u;
  }
  let page = piece * PIECE_WORDS;
  let what = ws_pages[page + 8u];
  if ((test & select(2u, 1u, what == USE_SHAPE)) != 0u) { return; }
  if (what != USE_SHAPE && cell.parts == 0xffffffffu) { return; }   // no room for its models
  if (instead && kind == 0u && what == USE_SHAPE) { return; }
  if (what == USE_MODEL) {
    if (ws_pages[page + 9u] >= cell.part_count) { return; }
    let part = cell.parts + ws_pages[page + 9u];
    ws_parts[part].page_morph = (piece & 0xffffu) | (morph << 16u);
    ws_parts[part].hidden = e.hidden;
    ws_parts[part].frame = (ws_frame.counts.x & PART_FRAMES) | ((piece >> 16u) << 29u);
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
      if (other && !ws_rim(ball.xz, ball.w)) { continue; }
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
  let stands = mover < 0;
  let cells = vec2f(cell.cell - ws_frame.cam_cell.xy) * CELL;
  let corner = vec3f(cells.x, 0.0, cells.y);
  var ball = vec4f(ws_f32(page + 10u), ws_f32(page + 11u), ws_f32(page + 12u), ws_f32(page + 13u));
  if (stands) {
    // Most pages are beside or behind the eye, and would fill the list of copies.
    ball = vec4f(ball.xyz + corner - ws_frame.cam_pos.xyz, ball.w);
    if (!ws_shows(ball.xyz, ball.w + 2.0)) { return; }   // a shader may move a point 2 m
  }
  let page_far = length(ball.xyz - ws_frame.detail.xyz) - ball.w;
  let carrier = select(cell.instance, cell.movers + bitcast<u32>(mover), !stands);
  for (var r = 0u; r < counts; r++) {
    let run = records + r * 4u;
    let count = ws_pages[run + 1u] & 0xffffu;
    // Where a mover is isn't known in this step, so all that it carries goes on the list.
    var some = Run(copies + (ws_pages[run] >> 16u) * 8u, corner, 0.0, 0.0, 0.0, 0.0, other);
    if (stands) {
      let model = MODELS_AT + (cell.models + (ws_pages[run] & 0xffffu)) * 8u;
      let own = bitcast<vec4f>(vec4u(ws_tables[model + 4u], ws_tables[model + 5u], ws_tables[model + 6u], ws_tables[model + 7u]));
      let off = length(own.xyz);
      some.reach = off + own.w;
      some.ball = own.w;
      // With `View::crowns` trees don't go by their distance.
      if (ws_tables[model + 2u] == 0u || (u32(ws_frame.detail.w) & 127u) == 0u) {
        some.thin_from = ws_f32(run + 2u);
        some.gone_at = ws_f32(run + 3u);
      }
      if (some.gone_at > 0.0) {
        // Its batch has only just come, or is all but gone: less than half of one of the 255 steps that a copy grows in.
        if (morph <= 128u) { continue; }
        // The page's ball is round all of its copies' balls, and so round their feet too if those lie in them.
        if (off <= own.w && (page_far - ROUNDED) * ws_frame.right.w > some.gone_at) { continue; }
      }
    }
    var listed = 0u;
    for (var past = 0u; past < count; past += 32u) {
      let many = min(count - past, 32u);
      var bits = 0xffffffffu >> (32u - many);
      if (stands) {
        bits = 0u;
        for (var i = 0u; i < many; i++) { bits |= select(0u, 1u, ws_may_show(some, past + i)) << i; }
      }
      let found = countOneBits(bits);
      if (found == 0u) { continue; }
      listed += found;
      let at = atomicAdd(&ws_spots_next.items, found);
      let end = min(at + found, arrayLength(&ws_spots));
      if (at + found > end) { atomicAdd(&ws_spots_next.lost, min(at + found - end, found)); }
      for (var i = at; i < end; i++) {
        ws_spots[i] = Spot(some.records + (past + firstTrailingBit(bits)) * 8u, run, carrier, row | (morph << 16u));
        bits &= bits - 1u;
      }
      if (end > at) { atomicMax(&ws_spots_next.x, (end - 1u) / THREADS + 1u); }
    }
    if (listed > 0u) { atomicAdd(&ws_spots_next.wanted[rank + 1u], listed); }
  }
}

// Whether a piece of a zone stands so near to its border that it throws shadows under a neighbour's sun too: 31 m for the smallest,
// which is all of the ring road's half, down to 23 m for what is 8 m and more from its middle to its side. `at`: in the zone's cell.
fn ws_rim(at: vec2f, size: f32) -> bool {
  return CELL * 0.5 - max(abs(at.x), abs(at.y)) <= 31.0 - min(size, 8.0);
}
// Copies of one model that stand still. `reach`: of a copy of size 1, from its foot to the far end of its ball. `other`: the zone has
// another sun than the shadow picture that is being drawn.
struct Run { records: u32, corner: vec3f, thin_from: f32, gone_at: f32, reach: f32, ball: f32, other: bool }
// Metres that a distance may come out different in the next step.
const ROUNDED = 0.01;

// `place` asks the same once more, and more than this. Here it only has to keep the list short, and must never leave out what
// `place` would draw: where the two may round differently, this one lets it pass.
fn ws_may_show(run: Run, i: u32) -> bool {
  let r = run.records + i * 8u;
  let stands = vec3f(ws_f32(r), ws_f32(r + 1u), ws_f32(r + 2u));
  let at = stands + run.corner - ws_frame.cam_pos.xyz;
  let far = (length(at - ws_frame.detail.xyz) - ROUNDED) * ws_frame.right.w;
  if (run.gone_at > 0.0 && far >= run.gone_at) { return false; }
  let w6 = ws_pages[r + 6u];
  let size = vec3f(unpack2x16float(ws_pages[r + 5u]), unpack2x16float(w6).x);
  let big = max(size.x, max(size.y, size.z));
  if (run.other && !ws_rim(stands.xz, big * run.ball)) { return false; }
  if (!ws_ball_in_view(at, run.reach * big + 2.0 + ROUNDED)) { return false; }
  // Less than half of one of the 255 steps is nothing in `place`, so what is nothing here is so there too.
  let rank = f32(ws_pages[r + 4u] >> 16u) / 65535.0;
  if (run.gone_at <= 0.0) { return run.thin_from <= 0.0 || ws_starts(length(at - ws_frame.detail.xyz) + ROUNDED, run.thin_from) > 0.0; }
  return ws_left(far, run.thin_from, run.gone_at, rank, big * run.ball) > 0.0;
}
