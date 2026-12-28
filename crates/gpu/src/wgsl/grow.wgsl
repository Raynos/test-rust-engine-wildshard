// `grow` plants fields of grass and flowers near the eye. One workgroup looks at 64 plants of one
// tile, and the CPU only names tiles in view that have plants (crates/client/src/fields.rs).
struct Job { field_block: u32, x: i32, z: i32, cell: u32 }   // field row, then block << 16

@group(0) @binding(3) var<storage, read> ws_jobs: array<Job>;
@group(0) @binding(4) var<storage, read> ws_tables: array<u32>;
@group(0) @binding(5) var<storage, read> ws_fields: array<u32>;   // rows, shapes, list of blocks, blocks of maps
@group(0) @binding(6) var<storage, read_write> ws_placed: array<PlacedRow>;
@group(0) @binding(7) var<storage, read_write> ws_instances: array<InstanceRow>;
@group(0) @binding(8) var<storage, read_write> ws_clusters_next: Steps;
@group(0) @binding(9) var<storage, read_write> ws_chores_next: Steps;   // counts all copies

const FIELD_WORDS = 32u;
const SHAPES_AT = 4096u;   // after 128 fields
const NARROW = 0.02;       // metres; wider ones are petals and leaves
const MOST_WIDE = 4.0;
const EYE_CLEAR = 0.5;    // metres round the eye without a blade
const EYE_OPENS = 1.5;    // metres a blade may be taller for each metre further off
const TALL = 1u;
const BLOCK_ROW = 128u;   // samples; the last one is the next block's first
const BLOCK_STEP = vec2u(127u, 63u);

fn ws_ff(at: u32) -> f32 { return bitcast<f32>(ws_fields[at]); }

@compute @workgroup_size(64)
fn grow(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) thread: u32) {
  let job = ws_jobs[wg.x];
  let f = (job.field_block & 0xffffu) * FIELD_WORDS;
  let reach = ws_ff(f + 11u);
  let n = u32(ceil(ws_ff(f + 14u) * TILE * TILE));
  let i = (job.field_block >> 16u) * 64u + thread;
  if (i >= n) { return; }
  let shapes = ws_fields[f + 3u];
  let start = ws_tile_start(ws_fields[f + 5u], vec2i(job.x, job.z));
  let plant = ws_plant(start, i, n, shapes);

  // Its place on the map, between four samples.
  let flat = vec2f(vec2i(job.x, job.z)) * TILE + vec2f(plant.at) * (TILE / 4294967296.0);
  let step = ws_ff(f + 10u);
  let on = (flat - vec2f(ws_ff(f + 8u), ws_ff(f + 9u))) / step;
  let last = vec2f(f32(ws_fields[f + 12u] - 1u), f32(ws_fields[f + 13u] - 1u));
  if (any(on < vec2f(0.0)) || any(on >= last)) { return; }
  let whole = vec2u(on);
  let part = on - vec2f(whole);
  // Its block of the map has all four.
  let block = whole / BLOCK_STEP;
  let inside = whole - block * BLOCK_STEP;
  let blocks = (ws_fields[f + 12u] + BLOCK_STEP.x - 2u) / BLOCK_STEP.x;   // in a row
  let first = ws_fields[ws_fields[f + 7u] + block.y * blocks + block.x] + (inside.y * BLOCK_ROW + inside.x) * 2u;
  let below = first + BLOCK_ROW * 2u;
  let a = vec4u(ws_fields[first], ws_fields[first + 2u], ws_fields[below], ws_fields[below + 2u]);
  let b = vec4u(ws_fields[first + 1u], ws_fields[first + 3u], ws_fields[below + 1u], ws_fields[below + 3u]);
  let mixed = vec4f((1.0 - part.x) * (1.0 - part.y), part.x * (1.0 - part.y), (1.0 - part.x) * part.y, part.x * part.y);
  if (plant.chance >= dot(vec4f((a >> vec4u(16u)) & vec4u(255u)), mixed) / 255.0) { return; }

  let h = ws_ff(f + 18u) + ws_ff(f + 19u) / 65535.0 * vec4f(a & vec4u(0xffffu));
  let pos = vec3f(flat.x, dot(h, mixed), flat.y);
  let cell = ws_cell_row(job.cell);
  let away = vec2f(cell.cell - ws_frame.cam_cell.xy) * CELL;
  let from_eye = pos + vec3f(away.x, 0.0, away.y) - ws_frame.cam_pos.xyz;
  let far = length(from_eye - ws_frame.detail.xyz);
  let own = ws_ff(f + 21u);   // how much further out this field stands whole: `FURTHER` in crates/client/src/plants.rs
  var thin = ws_thin(far, reach, ws_frame.cut.y * select(1.0, own, own > 0.0), plant.rank);
  var grown = ws_grown(thin.x, plant.rank);
  if (grown <= 0.0) { return; }
  let tall = select(plant.tall, dot(vec4f(a >> vec4u(24u)), mixed) / 255.0, (ws_fields[f + 6u] & TALL) != 0u);
  let size = mix(ws_ff(f + 16u), ws_ff(f + 17u), tall);
  // Right before the eye a blade would cross half the picture. So there it ends below the eye, and a step further off it
  // may be taller by the metre: no blade in the face, and no bare ring on the ground either.
  let clear = max(length(from_eye.xz) - EYE_CLEAR, 0.0) * EYE_OPENS - from_eye.y - EYE_CLEAR;
  grown = min(grown, clear / size);
  if (grown <= 0.0) { return; }

  // The coarsest step that looks the same from here. Plants hide each other's mistakes, so more
  // is allowed than elsewhere: `cut.z` metres away for each metre of error.
  // A field may forbid its last ones: `STEPS` in crates/client/src/plants.rs.
  let steps = ws_fields[f + 4u];
  let most = select(steps, min(ws_fields[f + 22u], steps), ws_fields[f + 22u] > 0u);
  let shape = SHAPES_AT + (ws_fields[f + 2u] + plant.shape * steps) * 4u;
  var chosen = shape;
  for (var s = 1u; s < most; s++) {
    // Not all at one distance, or a line would run over the field.
    if (ws_ff(shape + s * 4u + 2u) * size * ws_frame.cut.z * (0.8 + 0.4 * plant.tall) < far) { chosen = shape + s * 4u; }
  }
  let count = ws_fields[chosen + 1u];
  let blade = f32((count >> 8u) & 255u) * 0.0005;
  if (blade > 0.0 && blade < NARROW) {
    // Fewer of them are wider, so that a meadow stays closed. And none is narrower than a pixel, or with one sample for
    // each it shows as single dots.
    let wide = thin.y * clamp(1.0 / max(ws_frame.cut.y, 0.01), 1.0, 1.75);
    let pixel = far * 2.0 * length(ws_frame.up.xyz) * ws_frame.screen.w;
    thin.y = min(max(wide, ws_frame.mist_eye.w * pixel / (blade * size)), max(wide, MOST_WIDE));
  }
  let radius = ws_ff(chosen + 3u) * size * max(1.0, thin.y) + 0.5;
  if (!ws_ball_in_view(from_eye, radius)) { return; }
  if (ws_hidden(from_eye, radius)) { atomicAdd(&ws_chores_next.hidden, 1u); return; }

  // It leans with the ground as much as the field says.
  let slope = vec2f(mix(h.y - h.x, h.w - h.z, part.y), mix(h.z - h.x, h.w - h.y, part.x)) / step;
  let up = normalize(mix(normalize(vec3f(-slope.x, 1.0, -slope.y)), vec3f(0.0, 1.0, 0.0), ws_ff(f + 15u)));
  let turn = plant.turn * 2.0 * PI;
  let x = normalize(cross(up, vec3f(sin(turn), 0.0, cos(turn))));
  let z = cross(x, up);
  let tallness = size * grown;
  // Wider but no further over: a head on a bent stalk would lie down.
  let lean = unpack4x8snorm(count >> 16u).xy;
  let more = (thin.y - 1.0) * lean.x * lean;
  let more_z = (thin.y - 1.0) * lean.y * lean;
  let wide = mat2x2f(vec2f(thin.y, 0.0) - more, vec2f(0.0, thin.y) - more_z) * tallness;
  let sides = mat2x3f(x, z) * wide;

  let mine = ws_frame.counts.z + atomicAdd(&ws_chores_next.instances, 1u);
  if (mine >= arrayLength(&ws_instances)) { atomicAdd(&ws_clusters_next.lost, 1u); return; }
  var inst: InstanceRow;
  inst.r0 = vec4f(sides[0].x, up.x * tallness, sides[1].x, pos.x);
  inst.r1 = vec4f(sides[0].y, up.y * tallness, sides[1].y, pos.y);
  inst.r2 = vec4f(sides[0].z, up.z * tallness, sides[1].z, pos.z);
  let tint = mat4x3f(unpack4x8unorm(b.x).rgb, unpack4x8unorm(b.y).rgb, unpack4x8unorm(b.z).rgb, unpack4x8unorm(b.w).rgb) * mixed;
  inst.tint = vec4f(tint, 1.0);
  let sun = dot(vec4f((b >> vec4u(24u)) & vec4u(15u)), mixed) * 17.0;
  let sky = dot(vec4f(b >> vec4u(28u)), mixed) * 17.0;
  // Only the zone's first space: the clusters of a plant carry the field's own already, and `vs` adds it to this.
  inst.space = cell.spaces | GROWN | (u32(sun + 0.5) << 16u) | (u32(sky + 0.5) << 24u);
  inst.cell = ws_with_dark(cell.cell, ws_fields[f + 20u], min(sun / 255.0, 1.0));
  inst.seed = ws_unit(ws_pcg(plant.last));
  ws_instances[mine] = inst;
  for (var k = 0u; k < (count & 255u); k++) {
    ws_offer(ws_fields[chosen] + k * 16u, mine, job.cell, 65535u);
  }
}
