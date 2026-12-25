// What hides other things: solid, still ground and buildings that cover much of the screen, as
// this frame draws them. Nothing with holes, nothing see-through, nothing a shader moves there, and
// nothing with two sides. hidden.wgsl asks the result.
@group(0) @binding(3) var<storage, read> ws_entries: array<Entry>;
@group(0) @binding(4) var<storage, read> ws_tables: array<u32>;
@group(0) @binding(5) var<storage, read_write> ws_hiders: array<PlacedRow>;
@group(0) @binding(6) var<storage, read_write> ws_hide_draw: Hide;

// A hider's radius is at least this share of half the screen's height. Below it is hardly worth it.
const LEAST = 0.02;
// First everything is taken, and counted by its size. If there wasn't room for all of it, the step runs `AGAIN` and
// takes only what is large enough: see cover_room.wgsl. Whoever comes first may not decide, since the card counts in
// another order in every frame, and then in every frame something else is hidden.
override AGAIN: bool;

@compute @workgroup_size(64)
fn cover(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= ws_frame.counts.y) { return; }
  let e = ws_entries[id.x];
  let slot = e.slot_morph & 0xffffu;
  if (slot == NO_SLOT || (e.kind & 0xffu) != 0u) { return; }
  let page = slot * PAGE_WORDS;
  if (ws_pages[page + 8u] != USE_SHAPE) { return; }
  let row = e.cell_space & 0xffffu;
  let cell = ws_cell_row(row);
  let test = u32(ws_frame.cut.w);      // `FrameView::test`
  let cells = abs(cell.cell - ws_frame.cam_cell.xy);
  if ((test & 1u) != 0u || (test > 3u && max(cells.x, cells.y) > i32(test >> 2u))) { return; }
  let away = vec2f(cell.cell - ws_frame.cam_cell.xy) * CELL;
  let stands = vec3f(away.x, 0.0, away.y) - ws_frame.cam_pos.xyz;
  let counts = ws_pages[page + 3u] >> 16u;
  let records = page + (ws_pages[page + 4u] & 0xffffu) / 4u;
  let half = length(ws_frame.up.xyz);
  for (var i = 0u; i < counts; i++) {
    let c = records + i * 16u;
    let finer = ws_pages[c + 14u];
    if (finer < 32u && ((e.hidden >> finer) & 1u) == 1u) { continue; }
    let flags = ws_pages[c + 15u];
    if ((flags & (DOUBLE_SIDED | 56u)) != 0u) { continue; }    // cut out, blended or added
    let ball = vec4f(ws_f32(c), ws_f32(c + 1u), ws_f32(c + 2u), ws_f32(c + 3u));
    let at = ball.xyz + stands;
    let size = ball.w / (half * max(dot(at, ws_frame.forward.xyz), 1e-3));
    if (size < LEAST) { continue; }
    let step = min(u32(log2(size / LEAST) * 32.0), HIDE_STEPS - 1u);
    if (AGAIN && step < ws_hide_draw.least) { continue; }
    if (!ws_ball_in_view(at, ball.w)) { continue; }
    let material = ws_pages[c + 12u] >> 16u;
    // Past the blend nothing moves: see `keep` in entry.wgsl.
    if (length(at) - ball.w < ws_frame.blend.y && material != BAKED && cell.materials != NONE && (ws_tables[8u + cell.materials + material] & 8u) != 0u) { continue; }
    if (!AGAIN) { atomicAdd(&ws_hide_draw.steps[step], 1u); }
    let mine = atomicAdd(&ws_hide_draw.clusters, 1u);
    if (mine >= arrayLength(&ws_hiders)) { continue; }
    ws_hiders[mine] = PlacedRow(c, cell.instance, row | (e.slot_morph & 0xffff0000u), 0u);
  }
}
