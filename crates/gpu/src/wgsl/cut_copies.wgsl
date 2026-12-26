@group(0) @binding(3) var<storage, read> ws_spots: array<Spot>;
@group(0) @binding(4) var<storage, read> ws_tables: array<u32>;
@group(0) @binding(5) var<storage, read_write> ws_chores: array<Chore>;
@group(0) @binding(6) var<storage, read_write> ws_instances: array<InstanceRow>;
@group(0) @binding(7) var<storage, read_write> ws_chores_next: Steps;
@group(0) @binding(8) var<storage, read> ws_spots_done: array<u32, 8>;
// Trees that wear a picture: far_trees.wgsl. `whole_at` is 0 while there are none.
struct FarTrees {
  vertices: u32, trees: atomic<u32>, first: u32, from_tree: u32,
  whole_at: f32, room: u32, above: f32, shown: f32,   // `shown`: 0 to 1 when they have just arrived
  kinds: array<vec4f, 32>,
  rows: array<vec2u>,
}
@group(0) @binding(9) var<storage, read_write> ws_far_trees: FarTrees;

// About as long as a slide between two shapes takes.
const LATE_S = 0.5;

@compute @workgroup_size(64)
fn place(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= min(ws_spots_done[3], arrayLength(&ws_spots))) { return; }
  let spot = ws_spots[id.x];
  let row = spot.cell_morph & 0xffffu;
  let batch = f32(spot.cell_morph >> 16u) / 65535.0;
  let cell = ws_cell_row(row);
  let carrier = ws_instances[spot.carrier];
  let model = MODELS_AT + (cell.models + (ws_pages[spot.run] & 0xffffu)) * 8u;
  let first_part = ws_tables[model];   // of its kind
  let parts = ws_tables[model + 1u];
  if (first_part + parts > cell.part_count) { return; }
  let r = spot.record;
  let pos = vec3f(ws_f32(r), ws_f32(r + 1u), ws_f32(r + 2u));
  let turn_rank = vec2u(ws_pages[r + 4u], ws_pages[r + 3u]);
  let xyz = vec3f(vec3i(extractBits(vec3i(vec3u(turn_rank.y, turn_rank.y >> 16u, turn_rank.x)), 0u, 16u))) / 32767.0;
  let rank = f32(turn_rank.x >> 16u) / 65535.0;
  let w5 = ws_pages[r + 5u];
  let w6 = ws_pages[r + 6u];
  let size = vec3f(unpack2x16float(w5), unpack2x16float(w6).x);
  let big = max(size.x, max(size.y, size.z)) * length(vec3f(carrier.r0.x, carrier.r1.x, carrier.r2.x));
  let ball = vec4f(ws_f32_of(model + 4u), ws_f32_of(model + 5u), ws_f32_of(model + 6u), ws_f32_of(model + 7u));
  // Most copies are out of view, whichever way they are turned. The exact test comes once it is known how.
  if (!ws_ball_in_view(ws_from_eye(carrier, pos), (length(ball.xyz) + ball.w) * big + 2.0)) { return; }

  // Copies with nothing to replace them shrink away one by one, in a fixed order. When their batch
  // comes or goes, each takes all of its time for that: a tenth of it would be a single picture.
  let tree = (ws_tables[model + 2u] & 255u) != 0u;
  // All parts of a tree stand in one place, so all of them hear the same distance.
  let picture = ws_tables[model + 2u] >> 8u;
  let whole_at = ws_far_trees.whole_at;
  var wears = 0.0;
  if (picture != 0u && whole_at > 0.0 && ws_frame.soft.w >= 0.0) {
    let foot = ws_from_eye(carrier, pos) - ws_frame.detail.xyz;
    let far = length(foot);
    // The pictures were taken from the side. Who looks down at a tree by more than 20 to 30 degrees sees the tree itself.
    wears = saturate(10.0 * far / whole_at - 9.0) * saturate((0.5 + foot.y / far) / 0.16) * ws_far_trees.shown;
    if (wears >= 1.0 && picture == 255u) { return; }
  }
  let test = u32(ws_frame.detail.w);   // `View::crowns`
  var grow = 1.0;
  let gone_at = ws_f32(spot.run + 3u);
  if (gone_at > 0.0) {
    let thin_from = ws_f32(spot.run + 2u);
    let far = length(ws_from_eye(carrier, pos) - ws_frame.detail.xyz);
    let share = (gone_at - far) / max(gone_at - thin_from, 1e-3);
    // Each does so on a part of the way, so that a wood thins out tree by tree. The part is an
    // eleventh for small things, and up to all of it for a giant: at 40 m/s and 30 pictures a second,
    // seen from the side, none changes by more than 8 of 1,504 rows at once. `far` goes to its foot,
    // so from above, close to a giant's tip, it can be 15.
    let steep = clamp((gone_at - thin_from) * (gone_at + thin_from) / (450.0 * big * ball.w), 1.0, 11.0);
    grow = min(clamp(share * steep - rank * (steep - 1.0), 0.0, 1.0), batch);
    if (tree && (test & 127u) != 0u) { grow = f32((test & 127u) - 1u) / 100.0; }
    grow = round(grow * 255.0) / 255.0;
    if (grow <= 0.0) { return; }
  }
  // Their zone had no room for them until just now. They grow in, or all would stand there at once.
  var here = 1.0;
  if (cell.late != 0u && first_part + parts >= cell.late) {
    let since = ws_frame.cam_pos.w - cell.came;   // less than 0 if the clock was put back for a still
    here = select(round(min(since / LATE_S, 1.0) * 255.0) / 255.0, 1.0, since < 0.0);
    grow = min(grow, here);
    if (grow <= 0.0) { return; }
  }
  let q = vec4f(xyz, sqrt(max(1.0 - dot(xyz, xyz), 0.0)));
  // The columns of its turn, each by its own scale.
  let x = vec3f(1.0 - 2.0 * (q.y * q.y + q.z * q.z), 2.0 * (q.x * q.y + q.w * q.z), 2.0 * (q.x * q.z - q.w * q.y)) * size.x;
  let y = vec3f(2.0 * (q.x * q.y - q.w * q.z), 1.0 - 2.0 * (q.x * q.x + q.z * q.z), 2.0 * (q.y * q.z + q.w * q.x)) * size.y;
  let z = vec3f(2.0 * (q.x * q.z + q.w * q.y), 2.0 * (q.y * q.z - q.w * q.x), 1.0 - 2.0 * (q.x * q.x + q.y * q.y)) * size.z;
  var inst = carrier;
  inst.r0 = ws_row(carrier.r0, x, y, z, pos);
  inst.r1 = ws_row(carrier.r1, x, y, z, pos);
  inst.r2 = ws_row(carrier.r2, x, y, z, pos);
  let root = unpack4x8unorm(ws_pages[r + 7u]);
  inst.tint = vec4f(root.rgb * root.rgb, root.a) * carrier.tint;
  if (tree && gone_at > 0.0 && (test & 128u) != 0u) { inst.tint = vec4f(6.0, 0.05, 0.05, inst.tint.a); }
  inst.space = (carrier.space & 0xffffu) + ((ws_pages[spot.run + 1u] >> 16u) & 0xffu) + ((w6 >> 16u) << 16u);
  inst.cell = ws_with_dark(carrier.cell, ws_tables[model + 3u], f32((w6 >> 16u) & 255u) / 255.0);
  // What a tree grows by is its width: it comes out of its trunk, so whatever it stands inside hides
  // it until it reaches through, and no leaf is ever without its branch. All else grows from its foot.
  let high = select(grow, 1.0, tree);
  // 16 bits of it, always the same ones, so that `ws_copy_wide` has room.
  inst.seed = select(0.0, round((1.0 - grow) * 255.0), tree) + floor(65536.0 * ws_unit(ws_pcg(ws_pages[(r & ~(PAGE_WORDS - 1u)) + 1u] * 1024u + (r & (PAGE_WORDS - 1u)) / 8u))) / 65536.0;

  let at = ws_from_eye(inst, ball.xyz);
  if (!ws_ball_in_view(at, ball.w * big + 2.0)) { return; }   // a shader may move a point 2 m
  // A tree's coarser crown stands inside its full one, and its shader hides it up to there. It isn't even drawn while all of it is
  // nearer. Painted steps no shader can hide, so from where they begin it is drawn as ever.
  let shown = min(f32(ws_pages[spot.run + 1u] >> 24u) * 2.0, ws_frame.blend.y);   // 2: `format::batch::SHOWN`
  // The one that carries the picture has to be there as soon as the picture comes in.
  if (wears == 0.0 && length(at) + ball.w * big + 2.0 < shown) { return; }
  if (ws_hidden(at, ball.w * big + 2.0)) { atomicAdd(&ws_chores_next.hidden, 1u); return; }

  // Shrinking away doesn't change which detail it asks for: that goes by its full size.
  var small = inst;
  small.r0 = vec4f(inst.r0.xyz * vec3f(grow, high, grow), inst.r0.w);
  small.r1 = vec4f(inst.r1.xyz * vec3f(grow, high, grow), inst.r1.w);
  small.r2 = vec4f(inst.r2.xyz * vec3f(grow, high, grow), inst.r2.w);
  let mine = ws_frame.counts.z + atomicAdd(&ws_chores_next.instances, 1u);
  if (mine >= arrayLength(&ws_instances)) { atomicAdd(&ws_chores_next.lost, 1u); return; }
  ws_instances[mine] = small;
  if (wears > 0.0 && picture != 255u) {
    let row = atomicAdd(&ws_far_trees.trees, 1u);
    if (row < ws_far_trees.room) {
      ws_far_trees.rows[row] = vec2u(mine, (picture - 1u) | (u32(round(wears * 255.0)) << 16u));
      if (wears >= 1.0) { return; }
    }
  }
  // Parts come with the largest error first, and no part of it is nearer than this: the first few
  // are all it can want.
  var nearest = length(at - ws_frame.detail.xyz) - ball.w * big;
  // The land shows its copies in their coarsest form. Where they part from it, or go back, they
  // pass through all forms in between: no part of them looks nearer than `away`, and that sinks to
  // nothing. A form's error is in proportion to the distance from which it is wanted, so the picture
  // changes by the same number of pixels in every moment, however near the eye is.
  var away = 0.0;
  if (gone_at <= 0.0 && batch < 1.0 && here >= 1.0) {
    var top = 0u;
    while (top < parts && ws_part_error(cell, first_part + top) > 1e30) { top++; }
    if (top < parts) {
      let coarsest = ws_reach(ws_part_error(cell, first_part + top), big);
      // As `choose` will read it, or the two would not agree on which parts it can want.
      away = unpack2x16float(pack2x16float(vec2f(min(coarsest * (1.0 - batch), 60000.0), 0.0))).x;
      nearest = max(nearest, away);
    }
  }
  var few = 0u;
  var most = parts;
  while (few < most) {
    let mid = (few + most) / 2u;
    if (min(ws_part_error(cell, first_part + mid), 1e30) * big * ws_frame.cut.x >= nearest) {
      few = mid + 1u;
    } else {
      most = mid;
    }
  }
  // Shared out in even portions, or all threads would wait for the one with the nearest tree.
  let chores = (few + CHORE - 1u) / CHORE;
  atomicAdd(&ws_chores_next.wanted[ws_rank(cell.cell, true)], chores);
  let start = atomicAdd(&ws_chores_next.items, chores);
  let end = min(start + chores, arrayLength(&ws_chores));
  if (start + chores > end) { atomicAdd(&ws_chores_next.lost, min(start + chores - end, chores)); }
  if (end <= start) { return; }
  atomicMax(&ws_chores_next.x, (end - 1u) / THREADS + 1u);
  let shrunk = row | (select(u32(round(grow * 65535.0)), pack2x16float(vec2f(away, 0.0)), away > 0.0) << 16u);
  let leaves = select(0u, AWAY, away > 0.0);
  for (var i = start; i < end; i++) {
    let past = (i - start) * CHORE;
    ws_chores[i] = Chore(mine, (cell.parts + first_part + past) | ((min(few - past, CHORE) - 1u) << 24u) | leaves, shrunk, big);
  }
}
fn ws_f32_of(at: u32) -> f32 { return bitcast<f32>(ws_tables[at]); }
fn ws_row(c: vec4f, x: vec3f, y: vec3f, z: vec3f, pos: vec3f) -> vec4f {
  return vec4f(dot(c.xyz, x), dot(c.xyz, y), dot(c.xyz, z), dot(c.xyz, pos) + c.w);
}
