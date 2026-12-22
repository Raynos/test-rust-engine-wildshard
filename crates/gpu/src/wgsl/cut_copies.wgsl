@group(0) @binding(3) var<storage, read> ws_spots: array<Spot>;
@group(0) @binding(4) var<storage, read> ws_tables: array<u32>;
@group(0) @binding(5) var<storage, read> ws_parts: array<PartRow>;
@group(0) @binding(6) var<storage, read_write> ws_placed: array<PlacedRow>;
@group(0) @binding(7) var<storage, read_write> ws_instances: array<InstanceRow>;
@group(0) @binding(8) var<storage, read_write> ws_clusters_next: Steps;
@group(0) @binding(9) var<storage, read> ws_spots_done: array<u32, 8>;

// The weight this copy wants from a group by its own distance: the streamer's own rule, with
// the group's ball carried to where the copy stands.
fn ws_wanted(part: u32, inst: InstanceRow, big: f32) -> f32 {
  let sphere = ws_parts[part].sphere;
  if (ws_parts[part].error > 1e30) { return 1.0; }   // nothing coarser replaces it
  let full = ws_parts[part].error * big * ws_frame.cut.x;
  // `stream::Softness`: what is seen from far away gives way more.
  let soft = ws_frame.soft;
  let reach = full * soft.x * exp2(-min(soft.y, 0.5 * log2(max(full / soft.z, 1.0))));
  let far = max(length(ws_from_eye(inst, sphere.xyz)) - sphere.w * big, 0.0);
  return clamp((reach - far) / max(reach * 0.25, 1e-6), 0.0, 1.0);
}

@compute @workgroup_size(64)
fn place(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= min(ws_spots_done[3], arrayLength(&ws_spots))) { return; }
  let spot = ws_spots[id.x];
  let row = spot.cell_morph & 0xffffu;
  let batch = f32(spot.cell_morph >> 16u) / 65535.0;
  let cell = ws_cell_row(row);
  let carrier = ws_instances[spot.carrier];
  let model = MODELS_AT + (cell.models + (ws_pages[spot.run] & 0xffffu)) * 8u;
  let first_part = cell.parts + ws_tables[model];
  let parts = ws_tables[model + 1u];
  let r = spot.record;
  let pos = vec3f(ws_f32(r), ws_f32(r + 1u), ws_f32(r + 2u));
  let turn_rank = vec2u(ws_pages[r + 4u], ws_pages[r + 3u]);
  let xyz = vec3f(vec3i(extractBits(vec3i(vec3u(turn_rank.y, turn_rank.y >> 16u, turn_rank.x)), 0u, 16u))) / 32767.0;
  let rank = f32(turn_rank.x >> 16u) / 65535.0;
  let w5 = ws_pages[r + 5u];
  let w6 = ws_pages[r + 6u];
  let size = vec3f(unpack2x16float(w5), unpack2x16float(w6).x);

  // Copies with nothing to replace them shrink away one by one, in a fixed order.
  var grow = 1.0;
  let gone_at = ws_f32(spot.run + 3u);
  if (gone_at > 0.0) {
    let thin_from = ws_f32(spot.run + 2u);
    let far = length(ws_from_eye(carrier, pos));
    let share = min((gone_at - far) / max(gone_at - thin_from, 1e-3), batch);
    grow = clamp((share * 1.1 - rank) * 10.0, 0.0, 1.0);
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
  inst.space = (carrier.space & 0xffffu) + ((ws_pages[spot.run + 1u] >> 16u) & 0xffu) + ((w6 >> 16u) << 16u);
  inst.seed = ws_unit(ws_pcg(ws_pages[(r & ~(PAGE_WORDS - 1u)) + 1u] * 1024u + (r & (PAGE_WORDS - 1u)) / 8u));

  let big = max(size.x, max(size.y, size.z)) * length(vec3f(carrier.r0.x, carrier.r1.x, carrier.r2.x));
  let ball = vec4f(ws_f32_of(model + 4u), ws_f32_of(model + 5u), ws_f32_of(model + 6u), ws_f32_of(model + 7u));
  if (!ws_in_view(inst, ball.xyz, ball.w * big + 2.0)) { return; }   // a shader may move a point 2 m

  // Shrinking away doesn't change which detail it asks for: that goes by `inst`, at full size.
  var small = inst;
  small.r0 = vec4f(inst.r0.xyz * grow, inst.r0.w);
  small.r1 = vec4f(inst.r1.xyz * grow, inst.r1.w);
  small.r2 = vec4f(inst.r2.xyz * grow, inst.r2.w);
  let mine = ws_frame.counts.z + atomicAdd(&ws_clusters_next.instances, 1u);
  if (mine >= arrayLength(&ws_instances)) { atomicAdd(&ws_clusters_next.lost, 1u); return; }
  ws_instances[mine] = small;
  for (var i = first_part; i < first_part + parts; i++) {
    if (ws_parts[i].frame != ws_frame.counts.x) { continue; }
    let news = ws_parts[i].slot_morph;
    let weight = min(ws_wanted(i, inst, big), f32(news >> 16u) / 65535.0);
    if (weight <= 0.0) { continue; }
    let page = (news & 0xffffu) * PAGE_WORDS;
    let clusters = ws_pages[page + 3u] >> 16u;
    let records = page + (ws_pages[page + 4u] & 0xffffu) / 4u;
    for (var k = 0u; k < clusters; k++) {
      let c = records + k * 16u;
      let finer = ws_pages[c + 14u];
      if (finer == SKIP) { continue; }
      if (finer < 32u && ((ws_parts[i].hidden >> finer) & 1u) == 1u) {
        let by = cell.parts + ws_pages[c + 13u];   // counted over all models of its zone
        if (ws_wanted(by, inst, big) > 0.0) { continue; }
      }
      ws_offer(c, mine, row, u32(round(weight * 65535.0)));
    }
  }
}
fn ws_f32_of(at: u32) -> f32 { return bitcast<f32>(ws_tables[at]); }
fn ws_row(c: vec4f, x: vec3f, y: vec3f, z: vec3f, pos: vec3f) -> vec4f {
  return vec4f(dot(c.xyz, x), dot(c.xyz, y), dot(c.xyz, z), dot(c.xyz, pos) + c.w);
}
