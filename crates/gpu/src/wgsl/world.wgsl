// The shared part of every world shader. docs/architecture.md sections 3 to 5 say what
// these mean; rows.rs holds the same records in Rust.

struct Frame {
  view_proj: mat4x4f,        // from metres relative to the camera
  planes: array<vec4f, 5>,   // the view's sides and front, relative to the camera
  cam_pos: vec4f,            // metres inside the camera's cell; w = time in seconds
  cam_cell: vec4i,           // xy = cell; z = 1 while pixels name their shape; w: 1 looks for holes, 2 for missing colours, 4 loses some
  screen: vec4f,             // width, height, 1/width, 1/height
  blend: vec4f,              // real shaders fully in at x metres, fully out at y; z = the sky's look
  right: vec4f, up: vec4f, forward: vec4f,   // right and up reach the edge of the view; forward.w
                             // = metres to the near plane
  world: vec4f,              // least x, z and greatest x, z of the land, relative to the camera
  cut: vec4f,                // x = metres of reach for each metre of error; z = the same for plants in
                             // fields; y = how much further out than usual all of them stand
  soft: vec4f,               // when not all fits: see ws_wanted in cut_parts.wgsl; w = 1 while hidden
                             // things are left out
  counts: vec4u,             // frame number, entries in the cut, first instance the cut may write,
                             // blocks of plants
  detail: vec4f,             // from the camera to where detail is judged from: 0, but for tests
  skies: array<vec4f, 4>,    // space, material, and x and z of the zone's middle in the camera's cell
}
struct ZoneRow {
  sun_dir: vec4f, sun_col: vec4f, sky_zenith: vec4f, sky_horizon: vec4f,
  sky_ground: vec4f, amb_up: vec4f, amb_down: vec4f, fog: vec4f,
  // The engine's own; zones don't know of them. The `w`s are for the picture of the ground:
  // 1 + where its row starts in the texture table, or 0, and how much of it shows.
  box_min: vec4f, box_max: vec4f,
  sun_fog: vec4f,            // what the fog's colour turns to towards the sun; w = power, 0 = it doesn't
}
struct MaterialRow { p: array<vec4f, 8>, tex: array<u32, 16> }
// `space` is the first space of its zone, then baked sun and sky << 16 and << 24. Whole numbers in
// `seed` say that a tree hasn't its full width yet: its rows are narrower, but not lower. `ws_copy_wide`.
struct InstanceRow { r0: vec4f, r1: vec4f, r2: vec4f, tint: vec4f, cell: vec2i, space: u32, seed: f32 }
// A cluster in one place that may be drawn. `cluster` is the word in the page pool where its
// record starts. `material` has the weight of its detail << 16, 65535 being its own shape.
struct PlacedRow { cluster: u32, instance: u32, material: u32, bits: u32 }
// bits: 0-2 function in the group, 3 moves, 4-13 draw list, 14 no fog, 15 mirror, 16-23 cut-out level,
//   27 has the numbers of a standard material. FROM_TABLE: `material` is a zone's row in the cells
//   table instead, and the cluster's own record names its material.
const FROM_TABLE = 0xffffffffu;
const STANDARD = 0x8000000u;
// A cluster that is drawn. `lamps`: up to eight lamps that reach it, a byte each, counted from 1
// after `lamp_base`. `tie`: see `ws_tie`; from bit 8 on its place among
// the sheets, counted from 1.
struct SeenRow { cluster: u32, instance: u32, material: u32, bits: u32, lamps: vec2u, lamp_base: u32, tie: u32 }

const CELL = 562.5;
const NO_FOG = 0x4000u;
const PI = 3.14159265;
const NONE = 0xffffffffu;
const MISSING = 0xfffffffeu;   // in `ws_near_page`: it has one, which isn't here

@group(0) @binding(0) var<uniform> ws_frame: Frame;
@group(0) @binding(1) var<storage, read> ws_pages: array<u32>;
@group(0) @binding(2) var<storage, read> ws_near_page: array<u32>;   // slot of a page's NEAR page

// A cluster record and its page, as docs/format.md section 3 lays them out.
struct Cluster {
  center: vec3f, radius: f32, origin: vec3f, step: f32,
  uv_offset: vec2f, uv_step: vec2f,
  cone: vec4f, first_point: u32, points_at: u32, triangles_at: u32, triangles: u32, points: u32, flags: u32,
  page_points: u32, space: u32, material: u32,
}
const PAGE_WORDS = 4096u;
const WARM_CLUSTERS = 8u;   // the first placed clusters, for hidden first draws only
const FLAT = 2u;
const LOOSE = 128u;   // leaves that share no edge
const UNLIT = 4u;

fn ws_copy_wide(inst: InstanceRow) -> f32 { return 1.0 - floor(inst.seed) / 255.0; }
fn ws_f32(at: u32) -> f32 { return bitcast<f32>(ws_pages[at]); }
fn ws_step(log2_byte: u32) -> f32 { return exp2(-f32(extractBits(i32(log2_byte), 0u, 8u))); }
fn ws_cluster(at: u32) -> Cluster {
  let page = at & ~(PAGE_WORDS - 1u);
  let w7 = ws_pages[at + 7u];
  let w11 = ws_pages[at + 11u];
  let w12 = ws_pages[at + 12u];
  let offsets = ws_pages[page + 4u];         // clusters, then points: bytes into the page
  let triangles = ws_pages[page + 5u] & 0xffffu;
  var c: Cluster;
  c.center = vec3f(ws_f32(at), ws_f32(at + 1u), ws_f32(at + 2u));
  c.radius = ws_f32(at + 3u);
  c.origin = vec3f(ws_f32(at + 4u), ws_f32(at + 5u), ws_f32(at + 6u));
  c.step = ws_step(w7);
  c.uv_step = vec2f(ws_step(w7 >> 8u), ws_step(w7 >> 16u));
  c.uv_offset = vec2f(ws_f32(at + 8u), ws_f32(at + 9u));
  c.cone = unpack4x8snorm(ws_pages[at + 10u]);
  c.first_point = w11 & 0xffffu;
  c.page_points = page + (offsets >> 16u) / 4u;
  c.points_at = c.page_points + c.first_point * 5u;
  c.triangles_at = page + triangles / 4u + (w11 >> 16u);
  c.triangles = (w12 >> 8u) & 0xffu;
  c.points = w12 & 0xffu;
  c.flags = ws_pages[at + 15u];
  c.space = w7 >> 24u;
  c.material = w12 >> 16u;
  return c;
}
// Where a point stands in its cluster, in steps of its grid.
fn ws_grid(at: u32) -> vec3f {
  let w0 = ws_pages[at];
  let w1 = ws_pages[at + 1u];
  return vec3f(vec3u(w0 & 0x3ffffu, (w0 >> 18u) | ((w1 & 15u) << 14u), (w1 >> 4u) & 0x3ffffu));
}
