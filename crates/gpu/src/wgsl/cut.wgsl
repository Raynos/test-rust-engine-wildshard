// Turns the streamer's list of pages into clusters that may be drawn. `main` looks at one page
// at a time, `place` at one copy of a model, `choose` at a few parts of one copy. None of them
// waits for the CPU, and none tests a copy's single clusters: cull.wgsl does that.

// One page the streamer says is drawn: stream::DrawEntry.
// `page`: where it lies, in pieces of 2 KiB, or NONE. `kind`: 0-7 the kind, 8-15 far pages, 16-31 how far it has slid.
struct Entry { page: u32, cell_space: u32, hidden: u32, kind: u32 }
// One page of a model's group, in one placed zone: news from `main`, true only while `frame` is
// this frame. What is the same in all zones of a kind is in the tables: `ws_part_error`.
// `page_morph` has the lower 16 bits of its page, `frame` the other 3 at the top.
struct PartRow { page_morph: u32, hidden: u32, frame: u32 }
const PART_FRAMES = 0x1fffffffu;
// One copy of a model: where its record and its run are, what carries it, and its zone's row
// in the cells table with the weight of the batch << 16.
struct Spot { record: u32, run: u32, carrier: u32, cell_morph: u32 }
// Up to `CHORE` parts of one copy in view: the first of them with their number - 1 << 24, its
// zone's row in the cells table with how far it has shrunk away << 16, and its size. If `AWAY` is
// set in `parts`, it is on its way out of the land instead, and those 16 bits say from how far away
// it still looks, in metres.
struct Chore { instance: u32, parts: u32, cell_grow: u32, big: f32 }
const CHORE = 16u;
const AWAY = 0x80000000u;

const WHOLE_WITHIN = 15.0;
const NEAR_POWER = 0.415;
// From how near a copy of size `big` wants what has this error: the streamer's own rule.
fn ws_reach(error: f32, big: f32) -> f32 {
  let full = error * big * ws_frame.cut.x;
  // `stream::Softness`: what is seen from far away gives way more.
  let soft = ws_frame.soft;
  let soft_reach = full * soft.x * exp2(-min(soft.y, 0.5 * log2(max(full / soft.z, 1.0))));
  // Close to the eye they stay whole, whatever the card holds: `stream::WHOLE_WITHIN`. The power
  // keeps one step's change from starting before the last one's has ended.
  return max(soft_reach, min(full, WHOLE_WITHIN * pow(max(full, 1e-3) / WHOLE_WITHIN, NEAR_POWER)));
}
// How much is left of a copy that nothing replaces, `far` metres away: they shrink away one by one, in a fixed order. Each does
// so on a part of the way, so that a wood thins out tree by tree. The part is an eleventh for small things, and up to all of it
// for a giant, `size` metres round: at 40 m/s and 30 pictures a second, seen from the side, none changes by more than 8 of 1,504
// rows at once. `far` goes to its foot, so from above, close to a giant's tip, it can be 15.
fn ws_left(far: f32, thin_from: f32, gone_at: f32, rank: f32, size: f32) -> f32 {
  let share = (gone_at - far) / max(gone_at - thin_from, 1e-3);
  let steep = clamp((gone_at - thin_from) * (gone_at + thin_from) / (450.0 * size), 1.0, 11.0);
  return clamp(share * steep - rank * (steep - 1.0), 0.0, 1.0);
}
// How much there is of a plain shape that stands in for a fuller thing from afar, `far` metres away. Nearer than `starts` it isn't
// drawn, and in the last 5 m before that it grows. So it is whole where the thing begins to thin out: both go by the same share of
// their distances. And it is whole from where on such a thing may be missing: `stream::fulls`.
const STARTS_IN = 5.0;
fn ws_starts(far: f32, starts: f32) -> f32 {
  let at = min(starts / ws_frame.right.w, ws_frame.copies.x);
  return clamp((far - at) / STARTS_IN + 1.0, 0.0, 1.0);
}
// How many workgroups the next step needs, and how many items it has.
struct Steps { x: atomic<u32>, y: u32, z: u32, items: atomic<u32>, instances: atomic<u32>, lost: atomic<u32>, of_copies: atomic<u32>, hidden: atomic<u32>, wanted: array<atomic<u32>, 128> }

// When a list is full, the furthest things go, and never the ground: see crowd.wgsl. Things rank
// by how far their zone is, in steps that grow with it, and in each step land comes before copies.
// For each rank `Steps::wanted` counts the items, and 64 further on their triangles.
const RANKS = 64u;
fn ws_rank(cell: vec2i, copies: bool) -> u32 {
  let off = vec2f(cell - ws_frame.cam_cell.xy) * CELL - ws_frame.cam_pos.xz;
  let away = max(abs(off) - vec2f(0.5 * CELL), vec2f(0.0));
  let far = length(vec3f(away.x, max(ws_frame.cam_pos.y, 0.0), away.y));
  return min(u32(4.0 * log2(1.0 + far / 100.0)), RANKS / 2u - 1u) * 2u + select(0u, 1u, copies);
}

// For each draw list, the indices it needs, then where they start.
// `hidden`: clusters that `cull` left out because something hides them, and their triangles.
// `sheet`: blended clusters near by, for `sheets`. `list` has the triangles in its upper half, and `name` comes
// from the file. `rings`: how many there are at which distance. Those in the first `rings_in_order` get an
// order, at most `IN_ORDER` of them.
struct Sheet { far: f32, name: u32, list: u32, start: u32 }
struct Lists {
  rows: array<atomic<u32>, 256>, seen: atomic<u32>, lost: atomic<u32>, hidden: array<atomic<u32>, 2>,
  sheets: atomic<u32>, rings_in_order: u32,
  already: u32,   // so many of `seen`, the first ones, the world's first pass has drawn: passes.wgsl
  rings: array<atomic<u32>, RINGS>,
  sheet: array<Sheet, SHEETS>,
  steps: array<atomic<u32>, 1024>,
  //@names
}
// `steps`: the indices of each step of distance in a list, then its first bucket: see order.wgsl. What is near is drawn first, since the card needn't
// work out what lies behind something it has. What one sees through has an order of its own and stays in one step.
const STEPS = 4u;
// How many metres off a step ends.
const STEP_ENDS = vec3f(20.0, 50.0, 110.0);
fn ws_list_step(away: f32) -> u32 { return dot(vec3u(1u), select(vec3u(0u), vec3u(1u), vec3f(away) >= STEP_ENDS)); }
// A cluster's list and step, in the bits that no draw looks at.
fn ws_step_of(bits: u32) -> u32 { return ((bits >> 4u) & 0xffu) * STEPS + ((bits >> 12u) & 3u); }
const RINGS = 64u;
const BUCKETS = 65536u;
// In the upper 24 bits of `SeenRow::tie`: from here on it is a key. Below, it is the number of its sheet + 1.
const KEYED = 0x800000u;
const SHEETS = 8192u;
const IN_ORDER = 2048u;   // of them
// The corner of the last neighbour is 1,600 m away. Near by the rings are narrow.
fn ws_ring(far: f32) -> u32 { return min(u32(sqrt(far) * 1.6), RINGS - 1u); }

const BAKED = 0xffffu;
const DOUBLE_SIDED = 1u;
const BLENDED = 16u;
const NO_SHADOW = 32768u;
const SEE_THROUGH = 48u;   // blended or added
const THREADS = 64u;
// The second word of `ws_use`, which the loader writes into every page's header.
const USE_SHAPE = 0u;    // part of the zone's own shape
const USE_MODEL = 1u;    // part of a model: only ever drawn through its copies
const USE_COPIES = 2u;   // copies of models
const SKIP = 0xfffffffeu;

// Is a ball in the zone's metres, carried by `inst`, in view?
fn ws_in_view(inst: InstanceRow, centre: vec3f, radius: f32) -> bool {
  return ws_ball_in_view(ws_from_eye(inst, centre), radius);
}
fn ws_ball_in_view(from_eye: vec3f, radius: f32) -> bool {
  for (var i = 0; i < 5; i++) {
    if (dot(ws_frame.planes[i], vec4f(from_eye, 1.0)) <= -radius) { return false; }
  }
  return true;
}
fn ws_from_eye(inst: InstanceRow, local: vec3f) -> vec3f {
  let l = vec4f(local, 1.0);
  let cell = vec2f(ws_home(inst) - ws_frame.cam_cell.xy) * CELL;
  return vec3f(dot(inst.r0, l), dot(inst.r1, l), dot(inst.r2, l))
       + vec3f(cell.x, 0.0, cell.y) - ws_frame.cam_pos.xyz;
}
