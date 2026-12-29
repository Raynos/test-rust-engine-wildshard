// The shared part of every world shader. docs/architecture.md sections 3 to 5 say what
// these mean; rows.rs holds the same records in Rust.

struct Frame {
  view_proj: mat4x4f,        // from metres relative to the camera
  planes: array<vec4f, 5>,   // the view's sides and front, relative to the camera
  cam_pos: vec4f,            // metres inside the camera's cell; w = time in seconds
  cam_cell: vec4i,           // xy = cell; z = 1 while pixels name their shape; w: 1 looks for holes, 2 for missing colours, 4 loses some
  screen: vec4f,             // width, height, 1/width, 1/height
  blend: vec4f,              // real shaders fully in at x metres, fully out at y; z = the sky's look;
                             // w = metres to the side of the camera in which the shadow picture is read
  right: vec4f, up: vec4f, forward: vec4f,   // right and up reach the edge of the view; forward.w
                             // = metres to the near plane; up.w = how many of `beyond` there are; right.w = how many times as far off as they are
                             // copies count when it's asked whether they still stand: 1 where all find room
  world: vec4f,              // least x, z and greatest x, z of the land, relative to the camera
  cut: vec4f,                // x = metres of reach for each metre of error; z = the same for plants in
                             // fields; y = how much further out than usual all of them stand
  soft: vec4f,               // when not all fits: see ws_wanted in cut_parts.wgsl; w = 1 while hidden
                             // things are left out, -1 while the sun looks
  counts: vec4u,             // frame number, entries in the cut, first instance the cut may write,
                             // blocks of plants
  detail: vec4f,             // from the camera to where detail is judged from: 0, but for tests
  skies: array<vec4f, 4>,    // space, material, and x and z of the zone's middle in the camera's cell
  mist_from: vec4i,          // the first of 16 x 16 cells; z = 1 while there is mist
  mist_eye: vec4f,           // from the camera to the place that it was hidden from; w = pixels that a blade is wide at least
  mist: array<vec4u, 16>,    // a byte for the zone in each of them: 255 is nothing but sky
  // The shadow picture, which lies in strips side by side: sun.rs. To the right across them; w = metres from the first
  // one's side to the camera. Up along them; w = pixels across one. Then metres across one, pixels to its middle, 1 /
  // metres of depth and pixels at its sides that its neighbour has too. Then to the sun; w = metres to a pixel, 0
  // while there is none.
  sun: array<vec4f, 4>,
  // Of each: metres from its middle to the camera, along it; the camera's depth, 1 nearest to the sun; its layer; how
  // much of it counts, and the rest is the baked sun: 0 while it isn't there, 1 but past a border.
  strips: array<vec4f, 11>,
  beyond: array<vec4f, 4>,   // of each zone in view whose haze lies on what stands past its border: how it does, `SkyView::beyond`
  copies: vec4f,             // x = metres up to which every thing is wholly there that a plain shape stands in for: `ws_starts`
  // Of each of `beyond`, for `ws_beyond`: what is the same for the whole picture.
  haze_at: array<vec4f, 4>,     // x and z of the zone's middle in the camera's cell; `ws_haze_below` at the eye; 1 = the eye is inside
  haze_sides: array<vec4f, 4>,  // metres from the eye to its least x and z, and to its greatest
  haze_light: array<vec4f, 4>,  // the fog's colour, and the exposure
  haze_warm: array<vec4f, 4>,   // `ZoneRow::sun_fog`
  haze_sun: array<vec4f, 4>,    // to the sun; w = the least that shows through
  haze_low: array<vec4f, 4>,    // of the fog in the valleys: its density at y 0, and metres up in which it thins to 37%
  // The world's one sky, heaven.wgsl. 0: zenith; seconds that the wind has blown. 1: horizon; how soon the haze over it ends. 2: horizon towards
  // the sun. 3: to the sun. 4: its glow; its disc. 5 and 6: sunlight and skylight on clouds. 7: haze; how much of it lies right on the horizon.
  // 8: haze towards the sun; its power. 9: of each of `skies` how much its zone's own sky covers, 0 to 1 only below the horizon, under 0 everywhere.
  heaven: array<vec4f, 10>,
}
struct ZoneRow {
  sun_dir: vec4f, sun_col: vec4f, sky_zenith: vec4f, sky_horizon: vec4f,
  sky_ground: vec4f, amb_up: vec4f, amb_down: vec4f, fog: vec4f,
  // The engine's own; zones don't know of them. The `w`s are for the picture of the ground:
  // 1 + where its row starts in the texture table, or 0, and how much of it shows.
  box_min: vec4f, box_max: vec4f,
  sun_fog: vec4f,            // what the fog's colour turns to towards the sun; w = power, 0 = it doesn't
  light: vec4f,              // x: 1 = nothing dims the light of sky and ground, 2 = see ws_sky_light;
                             // y: 1 = takes the sun from the shadow picture, see `PixelIn.sky`; + 2 = `ws_glow_across`
                             // z, w: 1 + the materials of the looks that far_<name> gives, or 0
}
struct MaterialRow { p: array<vec4f, 8>, tex: array<u32, 16> }
// `space` is the first space of its zone, then baked sun and sky << 16 and << 24. Whole numbers in
// `seed` say that a tree hasn't its full width yet: its rows are narrower, but not lower. `ws_copy_wide`.
// The upper halves of `cell` say how much darker its place makes finished light: `ws_home`, `ws_dark`.
// In a copy's `space`, above the number of its zone's first: a plant that `grow` made, and nothing that a file holds.
const GROWN = 0x8000u;
struct InstanceRow { r0: vec4f, r1: vec4f, r2: vec4f, tint: vec4f, cell: vec2i, space: u32, seed: f32 }
// A cluster in one place that may be drawn. `cluster` is the word in the page pool where its
// record starts. `material` has the weight of its detail << 16, 65535 being its own shape.
struct PlacedRow { cluster: u32, instance: u32, material: u32, bits: u32 }
// bits: 0-2 function in the group, 3 moves, 4-13 draw list, 14 no fog, 15 mirror, 16-23 cut-out level,
//   27 has the numbers of a standard material, 28 and 29 KEEPS. 24-26, 30 and 31 are set once it is seen: how its
//   painted look is finished, `format::far::finish`. FROM_TABLE: `material` is a zone's row in the cells
//   table instead, and the cluster's own record names its material.
const FROM_TABLE = 0xffffffffu;
const STANDARD = 0x8000000u;
const KEEPS = 0x30000000u;   // bits 28, 29: its material is the first or the second of the zone's looks that keep their picture far away
// A cluster that is drawn. `lamps` and `lamp_base`: up to eight lamps that reach it, see `ws_lamp_put`.
// `tie`: see `ws_tie`; from bit 8 on its place among the sheets, counted from 1.
struct SeenRow { cluster: u32, instance: u32, material: u32, bits: u32, lamps: vec2u, lamp_base: u32, tie: u32 }

// The lamps of a cluster in three words, `lamps` and then `lamp_base`: the row of the first one, counted from 1, in 14 bits,
// and how many rows further each of the others is, in 10 bits, never 0. So of a zone's lamps any may shine that is at
// most LAMPS_AHEAD behind the first one that reaches the cluster. `rows::LAMPS_AHEAD` has the same numbers.
const LAMPS_AHEAD = 1023u;
fn ws_lamp_put(n: u32, ahead: u32) -> vec3u {
  if (n == 1u) { return vec3u(0u, 0u, ahead << 14u); }
  let put = ahead << (((n - 2u) % 3u) * 10u);
  return select(vec3u(0u, put, 0u), vec3u(put, 0u, 0u), n < 5u);
}
// The row of its lamp `n`, counted from 1, or 0: there are no more.
fn ws_lamp_row(lamps: vec3u, n: u32) -> u32 {
  let first = lamps.z & 0x3fffu;
  if (n == 0u) { return first; }
  var ahead = lamps.z >> 14u;
  if (n > 1u) { ahead = (select(lamps.y, lamps.x, n < 5u) >> (((n - 2u) % 3u) * 10u)) & LAMPS_AHEAD; }
  return select(0u, first + ahead, ahead != 0u);
}

const CELL = 562.5;
const NO_FOG = 0x4000u;
const PI = 3.14159265;
const NONE = 0xffffffffu;
const MISSING = 0xfffffffeu;   // from `ws_near_page`: it has one, which isn't here

@group(0) @binding(0) var<uniform> ws_frame: Frame;
@group(0) @binding(1) var<storage, read> ws_pages: array<u32>;

// A cluster record and its page, as docs/format.md section 3 lays them out.
struct Cluster {
  center: vec3f, radius: f32, origin: vec3f, step: f32,
  uv_offset: vec2f, uv_step: vec2f,
  cone: vec4f, first_point: u32, points_at: u32, triangles_at: u32, triangles: u32, points: u32, flags: u32,
  page_points: u32, space: u32, material: u32,
}
const PAGE_WORDS = 4096u;    // the most that a page takes. One of copies takes it all, and starts at a multiple of it
const PIECE_WORDS = 512u;    // where a page lies is counted in these
const WARM_CLUSTERS = 8u;   // the first placed clusters, for hidden first draws only
const FLAT = 2u;
const LOOSE = 128u;   // leaves that share no edge
const UNLIT = 4u;

fn ws_home(inst: InstanceRow) -> vec2i { return extractBits(inst.cell, 0u, 16u); }
// The part of red, green and blue that a painted surface with finished light lacks here. It was painted for full
// sun. `dark`, from the tables of its kind, has what goes when no sun comes at all, a byte for each: that is for a
// face that looks at the sun. One turned away had none to lose. The highest byte is the part it loses all the same.
fn ws_dark(inst: InstanceRow, nrm: vec3f, to_sun: vec3f) -> vec3f {
  let up = bitcast<vec2u>(inst.cell) >> vec2u(16u);
  let lost = vec4f(vec4u(up.x & 255u, up.x >> 8u, up.y & 255u, up.y >> 8u)) / 255.0;
  return lost.rgb * mix(lost.a, 1.0, sqrt(saturate(dot(nrm, to_sun))));
}
fn ws_with_dark(cell: vec2i, dark: u32, sun: f32) -> vec2i {
  let d = vec3u(unpack4x8unorm(dark).rgb * (1.0 - sun) * 255.0 + 0.5);
  return (cell & vec2i(0xffff)) | bitcast<vec2i>(vec2u(d.x | (d.y << 8u), d.z | ((dark >> 24u) << 8u)) << vec2u(16u));
}
fn ws_copy_wide(inst: InstanceRow) -> f32 { return 1.0 - floor(inst.seed) / 255.0; }
fn ws_f32(at: u32) -> f32 { return bitcast<f32>(ws_pages[at]); }
fn ws_step(log2_byte: u32) -> f32 { return exp2(-f32(extractBits(i32(log2_byte), 0u, 8u))); }
// Where the page of a cluster starts, from its own number in it: `gpu::rows::number_clusters`.
fn ws_page_of(at: u32) -> u32 { return at - 16u - (ws_pages[at + 11u] >> 22u) * 16u; }
// The first word of the NEAR page of a page, NONE or MISSING.
fn ws_near_page(page: u32) -> u32 {
  let near = ws_pages[page + 14u] - 1u;
  return select(near, near * PIECE_WORDS, near < MISSING);
}
fn ws_cluster(at: u32) -> Cluster {
  let w7 = ws_pages[at + 7u];
  let w11 = ws_pages[at + 11u];
  let page = at - 16u - (w11 >> 22u) * 16u;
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
  c.first_point = w11 & 1023u;
  c.page_points = page + (offsets >> 16u) / 4u;
  c.points_at = c.page_points + c.first_point * 5u;
  c.triangles_at = page + triangles / 4u + ((w11 >> 10u) & 4095u);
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
