//! Runs a zone's own shaders in the cook, to learn what their surfaces look like from far
//! away. The same WGSL that draws them near is run as a compute job on this machine's
//! graphics processor, over the points instead of over pixels.

use crate::look::{Look, Spot, split_glow};
use crate::texture::Pictures;
use crate::wspack::{Pack, Result, Screen, ShaderModule};
use bytemuck::{Pod, Zeroable};
use format::NONE;
use glam::{Vec2, Vec3};
use std::collections::BTreeMap;
use wgpu::util::DeviceExt as _;

const HELPERS: &str = include_str!("../../../packages/shader/prelude/helpers.wgsl");

/// Where the baked look is seen from, in metres.
pub const FAR: f32 = 400.0;
/// Where a zone's own shader still has all of its say.
pub const NEAR: f32 = 12.0;
/// The least and the most metres that a point of a mesh stands for. A shader draws no line thinner than that.
const OF_POINTS: [f32; 2] = [0.25, 4.0];
/// The same for a texel's looks.
pub const OF_LOOKS: [f32; 2] = [0.01, 4.0];

/// Spots in one job.
const BATCH: usize = 128 * 1024;

const FRAME: &str = "
struct ZoneRow {
  sun_dir: vec4f, sun_col: vec4f, sky_zenith: vec4f, sky_horizon: vec4f,
  sky_ground: vec4f, amb_up: vec4f, amb_down: vec4f, fog: vec4f,
}
struct MaterialRow { p: array<vec4f, 8>, tex: array<u32, 16> }
struct VertexIn {
  pos: vec3f, nrm: vec3f, uv: vec2f, col: vec4f, extra: vec4f,
  origin: vec3f, seed: f32, time: f32, eye: vec3f,
}
struct PixelIn {
  pos: vec3f, nrm: vec3f, uv: vec2f, col: vec4f, extra: vec4f,
  view: vec3f, dist: f32, sun: f32, sky: f32, time: f32, seed: f32,
  ddx_uv: vec2f, ddy_uv: vec2f, ddx_pos: vec3f, ddy_pos: vec3f, origin: vec3f, front: bool, px: vec2f,
  air: f32,
}
struct Surface { color: vec3f, alpha: f32, nrm: vec3f, rough: f32, glow: vec3f, metal: f32, lit: f32 }
struct Far { bend: vec3f, tone: vec3f, sun: f32 }
struct SpotIn {
  pos: vec3f, material: u32, nrm: vec3f, space: u32, col: vec4f, extra: vec4f,
  uv: vec2f, uv_size: f32, size: f32, origin: vec3f, sun: f32, sky: f32, a: f32, b: f32, c: f32,
}
struct SpotOut { color: vec3f, lit: f32, glow: vec3f, alpha: f32 }
struct MipIn { first: u32, w: u32, h: u32, repeat: u32 }

@group(0) @binding(0) var<storage, read> ws_spots: array<SpotIn>;
@group(0) @binding(1) var<storage, read_write> ws_out: array<SpotOut>;
@group(0) @binding(2) var<storage, read> ws_rows: array<MaterialRow>;
@group(0) @binding(3) var<storage, read> ws_zones: array<ZoneRow>;
@group(0) @binding(4) var<storage, read> ws_live_values: array<f32>;
@group(0) @binding(5) var<storage, read> ws_mips: array<MipIn>;
@group(0) @binding(6) var<storage, read> ws_texels: array<vec2u>;

var<private> ws_zone: ZoneRow;
var<private> ws_mirror: bool;

fn ws_live(index: u32) -> f32 { return ws_live_values[index]; }
fn ws_own_look() -> f32 { return 160.0; }
fn ws_texel(m: MipIn, at: vec2i) -> vec4f {
  let size = vec2i(i32(m.w), i32(m.h));
  let wrapped = ((at % size) + size) % size;
  let p = select(clamp(at, vec2i(0), size - 1), wrapped, m.repeat != 0u);
  let t = ws_texels[m.first + u32(p.y) * m.w + u32(p.x)];
  return vec4f(unpack2x16float(t.x), unpack2x16float(t.y));
}
fn ws_level(m: MipIn, uv: vec2f) -> vec4f {
  let p = uv * vec2f(f32(m.w), f32(m.h)) - 0.5;
  let i = vec2i(floor(p));
  let f = p - floor(p);
  return mix(mix(ws_texel(m, i), ws_texel(m, i + vec2i(1, 0)), f.x),
             mix(ws_texel(m, i + vec2i(0, 1)), ws_texel(m, i + vec2i(1, 1)), f.x), f.y);
}
// Each texture has 16 rows of mips; the ones past its last repeat it.
fn ws_tex(m: MaterialRow, slot: u32, uv: vec2f, ddx: vec2f, ddy: vec2f) -> vec4f {
  let id = m.tex[min(slot, 15u)];
  if (id == 0xffffffffu) { return vec4f(1.0); }
  let top = ws_mips[id * 16u];
  let size = vec2f(f32(top.w), f32(top.h));
  let dx = ddx * size;
  let dy = ddy * size;
  let lod = clamp(0.5 * log2(max(max(dot(dx, dx), dot(dy, dy)), 1e-12)), 0.0, 14.9);
  let low = u32(lod);
  return mix(ws_level(ws_mips[id * 16u + low], uv), ws_level(ws_mips[id * 16u + low + 1u], uv), fract(lod));
}
fn ws_sure(m: MaterialRow, slot: u32, uv: vec2f) -> vec4f { return ws_tex(m, slot, clamp(uv, vec2f(0.0), vec2f(1.0)), vec2f(0.0), vec2f(0.0)); }
struct WsOnce { first: u32, mip: u32 }
struct WsSpot { at: u32 }
fn ws_once(m: MaterialRow, slot: u32, mip: u32) -> WsOnce { return WsOnce(m.tex[min(slot, 15u)], min(mip, 15u)); }
fn ws_other(o: WsOnce, mip: u32) -> WsOnce { return WsOnce(o.first, min(mip, 15u)); }
fn ws_size(o: WsOnce) -> vec2f { let top = ws_mips[o.first * 16u]; return vec2f(f32(top.w), f32(top.h)); }
fn ws_spot(o: WsOnce, uv: vec2f) -> WsSpot { return WsSpot(select(o.first * 16u + o.mip, 0xffffffffu, o.first == 0xffffffffu)); }
fn ws_spot_sure(o: WsOnce, uv: vec2f) -> WsSpot { return ws_spot(o, uv); }
fn ws_near(s: WsSpot, uv: vec2f) -> vec4f {
  if (s.at == 0xffffffffu) { return vec4f(1.0); }
  return ws_level(ws_mips[s.at], uv);
}
fn ws_wide(o: WsOnce, uv: vec2f, size: f32) -> vec4f {
  if (o.first == 0xffffffffu) { return vec4f(1.0); }
  let top = ws_mips[o.first * 16u];
  let lod = clamp(log2(max(size * f32(max(top.w, top.h)), 1e-6)), 0.0, 14.9);
  return mix(ws_level(ws_mips[o.first * 16u + u32(lod)], uv), ws_level(ws_mips[o.first * 16u + u32(lod) + 1u], uv), fract(lod));
}
fn ws_long(o: WsOnce, uv: vec2f, way: vec2f, lod: f32, reads: f32) -> vec4f {
  var sum = vec4f(0.0);
  for (var i = 0.5 / reads; i < 1.0; i += 1.0 / reads) { sum += ws_near(ws_spot(ws_other(o, u32(lod + i)), uv), uv + way * (i - 0.5)) / reads; }
  return sum;
}
fn ws_whole(m: MaterialRow, slot: u32) -> bool { return m.tex[min(slot, 15u)] != 0xffffffffu; }
fn ws_whole_at(m: MaterialRow, slot: u32, at: vec2f) -> vec4f {
  let top = ws_mips[m.tex[min(slot, 15u)] * 16u];
  let i = vec2i(at) * vec2i(4, 1);
  return vec4f(ws_texel(top, i).x, ws_texel(top, i + vec2i(1, 0)).x, ws_texel(top, i + vec2i(2, 0)).x, ws_texel(top, i + vec2i(3, 0)).x);
}
fn ws_whole_between(m: MaterialRow, slot: u32, at: vec2f) -> vec4f {
  let p = at - 0.5;
  let i = floor(p);
  let f = p - i;
  return mix(mix(ws_whole_at(m, slot, i), ws_whole_at(m, slot, i + vec2f(1.0, 0.0)), f.x),
             mix(ws_whole_at(m, slot, i + vec2f(0.0, 1.0)), ws_whole_at(m, slot, i + vec2f(1.0, 1.0)), f.x), f.y);
}
fn ws_screen(p: PixelIn, bend: vec2f) -> vec3f {
  let ahead = select(-p.view, reflect(-p.view, p.nrm), ws_mirror);
  return ws_sky(ws_zone.sky_zenith.xyz, ws_zone.sky_horizon.xyz, ws_zone.sky_ground.xyz,
                normalize(ahead + vec3f(bend.x, bend.y, 0.0)));
}
";

/// The mean of four looks from around the surface at different moments, since the far
/// picture is one colour from everywhere, always.
fn entry(name: &str, mirror: bool) -> String {
    format!(
        "
@compute @workgroup_size(64) fn ws_main(@builtin(global_invocation_id) id: vec3u) {{
  let index = id.x;
  if (index >= arrayLength(&ws_spots)) {{ return; }}
  let s = ws_spots[index];
  ws_zone = ws_zones[s.space];
  ws_mirror = {mirror};
  let side = normalize(select(cross(s.nrm, vec3f(0.0, 1.0, 0.0)), vec3f(1.0, 0.0, 0.0), abs(s.nrm.y) > 0.99));
  let up = cross(side, s.nrm);
  var sum = SpotOut(vec3f(0.0), 0.0, vec3f(0.0), 0.0);
  for (var k = 0u; k < 4u; k++) {{
    let turn = f32(k) * 1.5707964 + 0.6;
    var p: PixelIn;
    p.pos = s.pos;
    p.nrm = s.nrm;
    p.uv = s.uv;
    p.col = s.col;
    p.extra = s.extra;
    p.view = normalize(s.nrm + (side * cos(turn) + up * sin(turn)) * 0.8);
    p.dist = s.a;
    p.air = p.dist;
    p.sun = s.sun;
    p.sky = s.sky;
    p.time = f32(k) * 7.31;
    p.seed = 0.5;
    p.ddx_uv = vec2f(s.uv_size, 0.0);
    p.ddy_uv = vec2f(0.0, s.uv_size);
    p.ddx_pos = side * s.size;
    p.ddy_pos = up * s.size;
    p.origin = s.origin;
    p.front = true;
    let r = surface_{name}(p, ws_rows[s.material], ws_zone);
    sum.color += max(r.color, vec3f(0.0)) * 0.25;
    sum.glow += max(r.glow, vec3f(0.0)) * 0.25;
    sum.lit += r.lit * 0.25;
    sum.alpha += r.alpha * 0.25;
  }}
  ws_out[index] = sum;
}}
"
    )
}

/// One look from a given place, with nothing averaged, for comparing with what a camera sees.
fn entry_live(name: &str, mirror: bool, moves: bool) -> String {
    let offset = if moves {
        format!(
            "move_{name}(VertexIn(s.pos, s.nrm, s.uv, s.col, s.extra, s.origin, l.seed, l.time, s.pos + l.view * l.dist), ws_rows[s.material], ws_zone)"
        )
    } else {
        "vec3f(0.0)".into()
    };
    format!(
        "
struct LiveIn {{ s: SpotIn, view: vec3f, dist: f32, air: f32, time: f32, seed: f32, front: f32,
  ddx_pos: vec4f, ddy_pos: vec4f, d_uv: vec4f }}
struct LiveOut {{ color: vec3f, lit: f32, glow: vec3f, alpha: f32, nrm: vec3f, rough: f32, metal: vec4f }}
@compute @workgroup_size(64) fn ws_main(@builtin(global_invocation_id) id: vec3u) {{
  if (id.x >= arrayLength(&ws_spots)) {{ return; }}
  let l = ws_spots[id.x];
  let s = l.s;
  ws_zone = ws_zones[s.space];
  ws_mirror = {mirror};
  let p = PixelIn(s.pos, s.nrm, s.uv, s.col, s.extra, l.view, l.dist, s.sun, s.sky, l.time, l.seed,
                  l.d_uv.xy, l.d_uv.zw, l.ddx_pos.xyz, l.ddy_pos.xyz, s.origin, l.front > 0.5, vec2f(0.0), l.air);
  let r = surface_{name}(p, ws_rows[s.material], ws_zone);
  ws_out[id.x] = LiveOut(r.color, r.lit, r.glow, r.alpha, r.nrm, r.rough, vec4f(r.metal, {offset}));
}}
"
    )
}

/// From where a spot is looked at, and how it lies under the pixel.
#[derive(Clone, Copy, Debug)]
pub struct Eye {
    /// From the surface to the eye.
    pub view: Vec3,
    pub dist: f32,
    /// How much of `dist` lies in the zone's own air.
    pub air: f32,
    pub time: f32,
    pub seed: f32,
    pub front: bool,
    /// How far the place and the UV move across a pixel.
    pub across: [Vec3; 2],
    pub across_uv: [Vec2; 2],
}

/// All that a shader says of one spot.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, Pod, Zeroable)]
pub struct LiveOut {
    pub color: [f32; 3],
    pub lit: f32,
    pub glow: [f32; 3],
    pub alpha: f32,
    pub nrm: [f32; 3],
    pub rough: f32,
    pub metal: f32,
    /// How far the shader moves a point that lies here.
    pub offset: [f32; 3],
}

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct LiveIn {
    spot: SpotIn,
    view: [f32; 3],
    dist: f32,
    air: f32,
    time: f32,
    seed: f32,
    front: f32,
    across: [[f32; 4]; 2],
    across_uv: [[f32; 2]; 2],
}

/// The largest move of a corner: over 24 moments of three minutes, for four seeds, seen from
/// near and far on every side. What stays as it is: the zone's light and its live values as the
/// author set them, and one corner at a time. A move that isn't a number counts as a large one.
fn moves_entry(name: &str) -> String {
    format!(
        "
@compute @workgroup_size(64) fn ws_moves(@builtin(global_invocation_id) id: vec3u) {{
  let index = id.x;
  if (index >= arrayLength(&ws_spots)) {{ return; }}
  let s = ws_spots[index];
  ws_zone = ws_zones[s.space];
  var away = array<f32, 5>(1.0, 3.0, 12.0, 60.0, 300.0);
  var most = 0.0;
  for (var k = 0u; k < 24u; k++) {{
    let turn = f32(k) * 2.4;
    let eye = s.pos + vec3f(cos(turn), 0.4, sin(turn)) * away[k % 5u];
    let v = VertexIn(s.pos, s.nrm, s.uv, s.col, s.extra, s.origin, f32(k % 4u) * 0.31, f32(k) * 7.31, eye);
    let move_by = length(move_{name}(v, ws_rows[s.material], ws_zone));
    if (move_by < 1000.0) {{ most = max(most, move_by); }} else {{ most = 1000.0; }}
  }}
  ws_out[index] = SpotOut(vec3f(0.0), most, vec3f(0.0), 0.0);
}}
"
    )
}

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct SpotIn {
    pos: [f32; 3],
    material: u32,
    nrm: [f32; 3],
    space: u32,
    col: [f32; 4],
    extra: [f32; 4],
    uv: [f32; 2],
    uv_size: f32,
    size: f32,
    origin: [f32; 3],
    sun: f32,
    sky: f32,
    dist: f32,
    unused: [f32; 2],
}

#[repr(C)]
#[derive(Clone, Copy, Debug, Default, Pod, Zeroable)]
pub struct SpotOut {
    pub color: [f32; 3],
    pub lit: f32,
    pub glow: [f32; 3],
    pub alpha: f32,
}
/// A difference on the screen that nobody would notice, where the whole range is 1.
const UNSEEN: f32 = 0.03;
impl SpotOut {
    /// How bright each colour comes out on the screen in full light, 0 to 1.
    fn seen(&self) -> Vec3 {
        let c = (Vec3::from(self.color).max(Vec3::ZERO) + Vec3::from(self.glow).max(Vec3::ZERO)).min(Vec3::splat(1e6));
        (c / (c + 1.0)).map(f32::sqrt)
    }
    /// How much more of each colour a surface shows from near than from afar, in 127ths of the whole range. What
    /// nobody would notice is 0, so that shaders which look the same from everywhere have none.
    pub fn more_near(&self, far: &Self) -> [i8; 3] {
        let more = self.seen() - far.seen();
        more.to_array().map(|v| (v.signum() * (v.abs() - UNSEEN).max(0.0) * 127.0).round() as i8)
    }
    pub fn look(&self, unlit: bool) -> Look {
        let c = Vec3::from(self.color);
        if unlit {
            // Finished light, which can be brighter than white.
            let g = (c + Vec3::from(self.glow)).max(Vec3::ZERO);
            let top = g.max_element().max(1e-4);
            return Look { color: (g / top).to_array(), glow: top };
        }
        split_glow(c.min(Vec3::ONE), Vec3::from(self.glow))
    }
}

/// How the cook used the graphics card so far: jobs, seconds in them, and when the last one ended.
pub static USED: std::sync::Mutex<(u32, f64, Option<std::time::Instant>)> = std::sync::Mutex::new((0, 0.0, None));

pub struct Evaluator {
    device: wgpu::Device,
    queue: wgpu::Queue,
    /// One for each of the pack's shaders, for refraction and for mirrors.
    pipelines: Vec<[Option<wgpu::ComputePipeline>; 2]>,
    rows: wgpu::Buffer,
    zones: wgpu::Buffer,
    live: wgpu::Buffer,
    mips: wgpu::Buffer,
    texels: wgpu::Buffer,
}

fn mirrors(pack: &Pack, material: usize) -> bool {
    pack.json.materials[material].screen == Some(Screen::Mirror)
}

impl Evaluator {
    /// None if no material has a shader of its own.
    pub fn new(pack: &Pack, pictures: &Pictures) -> Result<Option<Self>> {
        Self::with(pack, pictures, false)
    }
    /// For `run_live` alone.
    pub fn live(pack: &Pack, pictures: &Pictures) -> Result<Option<Self>> {
        Self::with(pack, pictures, true)
    }
    fn with(pack: &Pack, pictures: &Pictures, live: bool) -> Result<Option<Self>> {
        let j = &pack.json;
        if j.materials.iter().all(|m| m.surface.is_none()) {
            return Ok(None);
        }
        if wgpu::Instance::enabled_backend_features().is_empty() {
            return Err("this zone has shaders of its own, and to bake them the cook needs a graphics card: on this system it has none".into());
        }
        let instance = wgpu::Instance::default();
        let adapter = pollster::block_on(instance.request_adapter(&Default::default()))
            .map_err(|e| format!("shaders can't be baked without a graphics processor: {e}"))?;
        let (device, queue) = pollster::block_on(adapter.request_device(&wgpu::DeviceDescriptor {
            required_limits: adapter.limits(),
            ..Default::default()
        }))
        .map_err(|e| format!("graphics processor: {e}"))?;

        let mut wanted = vec![[false; 2]; j.shaders.len()];
        for (i, m) in j.materials.iter().enumerate() {
            if let Some(s) = &m.surface {
                wanted[s.shader][mirrors(pack, i) as usize] = true;
            }
        }
        let mut pipelines = Vec::new();
        for (s, wanted) in j.shaders.iter().zip(wanted) {
            let mut pair = [None, None];
            for mirror in [false, true] {
                if !wanted[mirror as usize] {
                    continue;
                }
                pair[mirror as usize] = Some(if live {
                    let frame = FRAME.replace("array<SpotIn>", "array<LiveIn>").replace("array<SpotOut>", "array<LiveOut>");
                    build_in(&device, s, &frame, &entry_live(&s.name, mirror, s.wgsl.contains(&format!("fn move_{}(", s.name))), "ws_main")?
                } else {
                    build(&device, s, &entry(&s.name, mirror), "ws_main")?
                });
            }
            pipelines.push(pair);
        }

        let mut rows: Vec<u32> = Vec::new();
        for m in &j.materials {
            let mut params = [0f32; 32];
            let mut textures = [NONE; 16];
            if let Some(s) = &m.surface {
                params[..s.params.len()].copy_from_slice(&s.params);
                for (a, b) in textures.iter_mut().zip(&s.textures) {
                    *a = *b as u32;
                }
            }
            rows.extend(params.map(f32::to_bits));
            rows.extend(textures);
        }
        let mut zones: Vec<[f32; 4]> = Vec::new();
        for s in &j.spaces {
            zones.extend(crate::records::zone_row(s));
        }
        let mut live: Vec<f32> = j.live.iter().map(|l| l.value).collect();
        live.push(0.0);
        let (mut mips, mut texels): (Vec<[u32; 4]>, Vec<[u32; 2]>) = (vec![], vec![[0; 2]]);
        for p in &pictures.0 {
            for k in 0..16 {
                if let Some(m) = p.mips.get(k) {
                    let first = texels.len() as u32;
                    // The first layer: shaders can't name another one yet.
                    texels.extend(m.texels[..m.w * m.h].iter().map(|t| {
                        let h = t.to_array().map(|v| crate::half::encode(v) as u32);
                        [h[0] | h[1] << 16, h[2] | h[3] << 16]
                    }));
                    mips.push([first, m.w as u32, m.h as u32, p.repeat as u32]);
                } else if let Some(&last) = mips.last() {
                    mips.push(last);
                }
            }
        }
        mips.push([0, 1, 1, 0]);
        let buffer = |bytes: &[u8]| {
            device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
                label: None,
                contents: bytes,
                usage: wgpu::BufferUsages::STORAGE,
            })
        };
        Ok(Some(Self {
            rows: buffer(bytemuck::cast_slice(&rows)),
            zones: buffer(bytemuck::cast_slice(&zones)),
            live: buffer(bytemuck::cast_slice(&live)),
            mips: buffer(bytemuck::cast_slice(&mips)),
            texels: buffer(bytemuck::cast_slice(&texels)),
            pipelines,
            device,
            queue,
        }))
    }

    /// The farthest that its material's shader moves each corner, in metres.
    pub fn moves(&self, pack: &Pack, corners: &[(u32, Spot)]) -> Result<Vec<f32>> {
        let mut out = vec![0.0; corners.len()];
        let mut by_shader: BTreeMap<usize, Vec<usize>> = BTreeMap::new();
        for (i, (m, _)) in corners.iter().enumerate() {
            if let Some(s) = &pack.json.materials[*m as usize].surface {
                by_shader.entry(s.shader).or_default().push(i);
            }
        }
        for (s, all) in by_shader {
            let s = &pack.json.shaders[s];
            if !s.wgsl.contains(&format!("fn move_{}(", s.name)) {
                continue;
            }
            let pipeline = build(&self.device, s, &moves_entry(&s.name), "ws_moves")?;
            for ids in all.chunks(BATCH) {
                let input: Vec<SpotIn> = ids.iter().map(|&i| spot_in(&corners[i], FAR, OF_POINTS)).collect();
                for (&i, r) in ids.iter().zip(self.job(&pipeline, &input)?) {
                    out[i] = r.lit;
                }
            }
        }
        Ok(out)
    }

    /// Looks of many spots, all of materials that have shaders, from so many metres away.
    pub fn run(&self, pack: &Pack, spots: &[(u32, Spot)], dist: f32) -> Result<Vec<SpotOut>> {
        self.run_as(pack, spots, dist, OF_POINTS)
    }

    pub fn run_as(&self, pack: &Pack, spots: &[(u32, Spot)], dist: f32, sizes: [f32; 2]) -> Result<Vec<SpotOut>> {
        let shader = |m: u32| {
            let m = m as usize;
            let s = pack.json.materials[m].surface.as_ref().map_or(0, |s| s.shader);
            (s, mirrors(pack, m) as usize)
        };
        let mut order: Vec<u32> = (0..spots.len() as u32).collect();
        order.sort_by_key(|&i| (shader(spots[i as usize].0), i));
        let mut out = vec![SpotOut::default(); spots.len()];
        for same in order.chunk_by(|&a, &b| shader(spots[a as usize].0) == shader(spots[b as usize].0)) {
            let (s, mirror) = shader(spots[same[0] as usize].0);
            let pipeline = self.pipelines[s][mirror].as_ref().ok_or("shader wasn't built")?;
            for ids in same.chunks(BATCH) {
                let input: Vec<SpotIn> = ids.iter().map(|&i| spot_in(&spots[i as usize], dist, sizes)).collect();
                for (&i, r) in ids.iter().zip(self.job(pipeline, &input)?) {
                    let bad = r.color.iter().chain(&r.glow).any(|v| !v.is_finite());
                    out[i as usize] = if bad { SpotOut::default() } else { r };
                }
            }
        }
        Ok(out)
    }

    /// Each spot from a place of its own. Only for an evaluator made with `live`.
    pub fn run_live(&self, pack: &Pack, spots: &[(u32, Spot, Eye)]) -> Result<Vec<LiveOut>> {
        let shader = |i: u32| {
            let m = spots[i as usize].0 as usize;
            (pack.json.materials[m].surface.as_ref().map_or(0, |s| s.shader), mirrors(pack, m) as usize)
        };
        let mut order: Vec<u32> = (0..spots.len() as u32).collect();
        order.sort_by_key(|&i| (shader(i), i));
        let mut out = vec![LiveOut::default(); spots.len()];
        for same in order.chunk_by(|&a, &b| shader(a) == shader(b)) {
            let (s, mirror) = shader(same[0]);
            let pipeline = self.pipelines[s][mirror].as_ref().ok_or("shader wasn't built")?;
            for ids in same.chunks(BATCH) {
                let input: Vec<LiveIn> = ids
                    .iter()
                    .map(|&i| {
                        let (m, s, f) = &spots[i as usize];
                        LiveIn {
                            spot: spot_in(&(*m, *s), f.dist, OF_POINTS),
                            view: f.view.to_array(),
                            dist: f.dist,
                            air: f.air,
                            time: f.time,
                            seed: f.seed,
                            front: f.front as u32 as f32,
                            across: f.across.map(|v| v.extend(0.0).to_array()),
                            across_uv: f.across_uv.map(|v| v.to_array()),
                        }
                    })
                    .collect();
                for (&i, r) in ids.iter().zip(self.job_of::<LiveIn, LiveOut>(pipeline, &input)?) {
                    out[i as usize] = r;
                }
            }
        }
        Ok(out)
    }

    fn job(&self, pipeline: &wgpu::ComputePipeline, input: &[SpotIn]) -> Result<Vec<SpotOut>> {
        self.job_of(pipeline, input)
    }
    fn job_of<I: Pod, O: Pod>(&self, pipeline: &wgpu::ComputePipeline, input: &[I]) -> Result<Vec<O>> {
        use wgpu::BufferUsages as U;
        let start = std::time::Instant::now();
        let d = &self.device;
        let spots = d.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: None,
            contents: bytemuck::cast_slice(input),
            usage: U::STORAGE,
        });
        let size = (input.len() * size_of::<O>()) as u64;
        let make = |usage| {
            let mapped_at_creation = false;
            d.create_buffer(&wgpu::BufferDescriptor { label: None, size, usage, mapped_at_creation })
        };
        let (out, back) = (make(U::STORAGE | U::COPY_SRC), make(U::COPY_DST | U::MAP_READ));
        let list =
            [&spots, &out, &self.rows, &self.zones, &self.live, &self.mips, &self.texels];
        let entries: Vec<_> = list
            .iter()
            .enumerate()
            .map(|(i, b)| wgpu::BindGroupEntry {
                binding: i as u32,
                resource: b.as_entire_binding(),
            })
            .collect();
        let group = d.create_bind_group(&wgpu::BindGroupDescriptor {
            label: None,
            layout: &pipeline.get_bind_group_layout(0),
            entries: &entries,
        });
        let mut e = d.create_command_encoder(&Default::default());
        {
            let mut pass = e.begin_compute_pass(&Default::default());
            pass.set_pipeline(pipeline);
            pass.set_bind_group(0, &group, &[]);
            pass.dispatch_workgroups((input.len() as u32).div_ceil(64), 1, 1);
        }
        e.copy_buffer_to_buffer(&out, 0, &back, 0, size);
        self.queue.submit([e.finish()]);
        back.slice(..).map_async(wgpu::MapMode::Read, |_| {});
        d.poll(wgpu::PollType::wait_indefinitely()).map_err(|e| format!("shader bake: {e}"))?;
        let view = back.slice(..).get_mapped_range().map_err(|e| format!("shader bake: {e}"))?;
        if let Ok(mut used) = USED.lock() {
            *used = (used.0 + 1, used.1 + start.elapsed().as_secs_f64(), Some(std::time::Instant::now()));
        }
        Ok(bytemuck::pod_collect_to_vec(&view))
    }
}

fn spot_in((material, s): &(u32, Spot), dist: f32, [least, most]: [f32; 2]) -> SpotIn {
    SpotIn {
        pos: s.pos.to_array(),
        material: *material,
        nrm: s.normal.normalize_or(Vec3::Y).to_array(),
        space: s.space as u32,
        col: s.color.to_array(),
        extra: s.extra.to_array(),
        uv: s.uv.to_array(),
        uv_size: s.uv_size,
        size: s.size.clamp(least, most),
        origin: s.origin.to_array(),
        sun: s.light[0],
        sky: s.light[1],
        dist,
        unused: [0.0; 2],
    }
}

/// One of the zone's shaders with a job that calls it.
fn build(device: &wgpu::Device, s: &ShaderModule, entry: &str, name: &str) -> Result<wgpu::ComputePipeline> {
    build_in(device, s, FRAME, entry, name)
}
fn build_in(device: &wgpu::Device, s: &ShaderModule, frame: &str, entry: &str, name: &str) -> Result<wgpu::ComputePipeline> {
    let text = [HELPERS, frame, &s.wgsl, entry].join("\n");
    let scope = device.push_error_scope(wgpu::ErrorFilter::Validation);
    let module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
        label: Some(&s.name),
        source: wgpu::ShaderSource::Wgsl(text.into()),
    });
    let pipeline = device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
        label: Some(&s.name),
        layout: Some(&layout(device)),
        module: &module,
        entry_point: Some(name),
        compilation_options: Default::default(),
        cache: None,
    });
    match pollster::block_on(scope.pop()) {
        Some(e) => Err(format!("shader {}: {e}", s.name)),
        None => Ok(pipeline),
    }
}

fn layout(device: &wgpu::Device) -> wgpu::PipelineLayout {
    let entries: Vec<_> = (0..7)
        .map(|binding| wgpu::BindGroupLayoutEntry {
            binding,
            visibility: wgpu::ShaderStages::COMPUTE,
            ty: wgpu::BindingType::Buffer {
                ty: wgpu::BufferBindingType::Storage { read_only: binding != 1 },
                has_dynamic_offset: false,
                min_binding_size: None,
            },
            count: None,
        })
        .collect();
    let group = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
        label: None,
        entries: &entries,
    });
    device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
        label: None,
        bind_group_layouts: &[Some(&group)],
        immediate_size: 0,
    })
}
