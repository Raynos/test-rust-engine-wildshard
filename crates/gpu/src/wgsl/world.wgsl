// The shared part of every world shader. docs/architecture.md sections 3 to 5 say what
// these mean; rows.rs holds the same records in Rust.

struct Frame {
  view_proj: mat4x4f,        // from metres relative to the camera
  planes: array<vec4f, 5>,   // the view's sides and front, relative to the camera
  cam_pos: vec4f,            // metres inside the camera's cell; w = time in seconds
  cam_cell: vec4i,           // xy = cell; z = the camera's space; w = 1 while looking for holes
  screen: vec4f,             // width, height, 1/width, 1/height
  blend: vec4f,              // real shaders fully in at x metres, fully out at y; z = the sky's material
  right: vec4f, up: vec4f, forward: vec4f,   // right and up reach the edge of the view
  world: vec4f,              // least x, z and greatest x, z of the land, relative to the camera
}
struct ZoneRow {
  sun_dir: vec4f, sun_col: vec4f, sky_zenith: vec4f, sky_horizon: vec4f,
  sky_ground: vec4f, amb_up: vec4f, amb_down: vec4f, fog: vec4f,
}
struct MaterialRow { p: array<vec4f, 8>, tex: array<u32, 16> }
struct InstanceRow { r0: vec4f, r1: vec4f, r2: vec4f, tint: vec4f, cell: vec2i, space: u32, seed: f32 }
// A cluster in one place. `cluster` is the word in the page pool where its record starts.
struct PlacedRow { cluster: u32, instance: u32, material: u32, bits: u32 }
// bits: 0-2 function in the group, 3 moves, 4-13 draw list, 14 no fog, 15 mirror, 16-23 cut-out level

const CELL = 562.5;
const NO_FOG = 0x4000u;
const PI = 3.14159265;
const NONE = 0xffffffffu;

@group(0) @binding(0) var<uniform> ws_frame: Frame;
@group(0) @binding(1) var<storage, read> ws_pages: array<u32>;
@group(0) @binding(2) var<storage, read> ws_near_page: array<u32>;   // slot of a page's NEAR page
@group(0) @binding(3) var<storage, read> ws_placed: array<PlacedRow>;
@group(0) @binding(4) var<storage, read> ws_instances: array<InstanceRow>;

// A cluster record and its page, as docs/format.md section 3 lays them out.
struct Cluster {
  center: vec3f, radius: f32, origin: vec3f, step: f32,
  uv_offset: vec2f, uv_step: vec2f,
  cone: vec4f, first_point: u32, points_at: u32, triangles_at: u32, triangles: u32, flags: u32,
}
const PAGE_WORDS = 4096u;
const WARM_CLUSTERS = 8u;   // the first placed clusters, for hidden first draws only
const FLAT = 2u;
const UNLIT = 4u;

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
  c.points_at = page + (offsets >> 16u) / 4u + c.first_point * 5u;
  c.triangles_at = page + triangles / 4u + (w11 >> 16u);
  c.triangles = (w12 >> 8u) & 0xffu;
  c.flags = ws_pages[at + 15u];
  return c;
}
