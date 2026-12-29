// What only the built places on the forest floor have: roofs of split shakes, window panes, leaf-silk awnings, the water off the mill wheel,
// what drifts and drips there, the wash at the pond, and smoke from the chimneys. From the room's src/world/kit.ts, works.ts and bank.ts.
import type { Texture } from 'three';
import { surface, wgsl, type Shader, type SurfaceMaterial } from '@engine2/sdk';
import { SKYLIGHT } from './light.ts';
import { BUMP } from './tree.ts';

/** Courses that follow the pitch whichever way a roof faces, each shake its own grey, moss where water sits. */
const roof: Shader = wgsl({
  name: 'pine_shakes', textures: ['map', 'nra'], extra: ['aLampLit'],
  code: /* wgsl */ `${BUMP('pine_shakes')}
fn pine_shakes_h(q: vec2f) -> f32 { var p = fract(q * vec2f(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.y); }
fn pine_shakes_n(p: vec2f) -> f32 {
  let i = floor(p); var f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(pine_shakes_h(i), pine_shakes_h(i + vec2f(1.0, 0.0)), f.x), mix(pine_shakes_h(i + vec2f(0.0, 1.0)), pine_shakes_h(i + vec2f(1.0, 1.0)), f.x), f.y);
}
fn surface_pine_shakes(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  var a = ws_tex(m, $map, p.uv, p.ddx_uv, p.ddy_uv).rgb * vec3f(0.631, 0.565, 0.468); let k = ws_tex(m, $nra, p.uv, p.ddx_uv, p.ddy_uv);
  var n = pine_shakes_bump(p, k.xy * 2.0 - 1.0); var rough = k.b; let flat_ = length(p.nrm.xz);
  if (p.nrm.y > 0.15 && flat_ > 0.18) {
    let d = p.nrm.xz / flat_; let along = dot(p.pos.xz, vec2f(-d.y, d.x)); let row = p.pos.y / (0.26 * flat_); let ri = floor(row); let rf = fract(row);
    let col = along / 0.19 + pine_shakes_h(vec2f(ri, 3.7)) * 9.0; let ci = floor(col); let cf = fract(col); let id = pine_shakes_h(vec2f(ci, ri));
    // Courses finer than a pixel fade to their average, or a far roof would swarm.
    let near = 1.0 - smoothstep(0.05, 0.2, max(length(p.ddx_pos), length(p.ddy_pos)));
    let wide = 0.035 + 0.05 * pine_shakes_h(vec2f(ri, ci + 9.1)); let gap = mix(0.12, 1.0 - smoothstep(0.0, wide, min(cf, 1.0 - cf)), near);
    let lip = mix(0.09, smoothstep(0.82, 1.0, rf), near); let butt = mix(0.05, 1.0 - smoothstep(0.0, 0.07 + 0.06 * id, rf), near);
    let moss = smoothstep(0.6, 0.82, pine_shakes_n(p.pos.xz * 0.55 + 4.0) * 0.6 + pine_shakes_n(p.pos.xz * 2.3) * 0.4 + 0.22 * lip + 0.1 * gap);
    let wood = a * mix(vec3f(0.5, 0.47, 0.44), vec3f(1.3, 1.22, 1.08), mix(0.33, id * id, near)) * (1.0 - 0.8 * gap) * (1.0 - 0.7 * lip) * (1.0 + 0.3 * butt);
    a = mix(wood, vec3f(0.07, 0.09, 0.035) * (0.6 + 0.8 * pine_shakes_n(p.pos.xz * 7.0)), moss * 0.8); rough = mix(rough, 1.0, moss);
    n = normalize(n + vec3f(-d.y, 0.0, d.x) * (id - 0.5) * 0.22 * (1.0 - moss) * near + vec3f(0.0, lip * 0.5 - butt * 0.2, 0.0));
  }
  let l = dot(p.extra.xyz, vec3f(0.3333)); let lamps = mix(l * vec3f(1.12, 0.9, 0.66), p.extra.xyz, 0.3) / (1.0 + l * 0.5);
  var s: Surface;
  s.color = a * mix(1.0, k.a, 0.5); s.nrm = n; s.alpha = 1.0; s.rough = rough; s.metal = 0.0; s.lit = 0.0; s.glow = a * lamps * 0.6;
  ${SKYLIGHT}
  return s;
}`,
});
export const roofMaterial = (map: Texture, nra: Texture): SurfaceMaterial => surface(roof, { map, nra }, { name: 'roof_slate shakes' });

/** From outside a lit room behind old glass; from inside, where the point colour's red is 0, the pale day. */
const glass: Shader = wgsl({
  name: 'pine_glass',
  code: /* wgsl */ `
fn pine_glass_h(p: vec3f) -> f32 { return fract(sin(dot(p, vec3f(127.1, 311.7, 74.7))) * 43758.5453); }
fn pine_glass_n(p: vec3f) -> f32 {
  let i = floor(p); var f = fract(p); f = f * f * (3.0 - 2.0 * f); let e = vec2f(0.0, 1.0);
  return mix(mix(mix(pine_glass_h(i), pine_glass_h(i + e.yxx), f.x), mix(pine_glass_h(i + e.xyx), pine_glass_h(i + e.yyx), f.x), f.y),
             mix(mix(pine_glass_h(i + e.xxy), pine_glass_h(i + e.yxy), f.x), mix(pine_glass_h(i + e.xyy), pine_glass_h(i + e.yyy), f.x), f.y), f.z);
}
fn surface_pine_glass(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let out_ = step(0.5, p.col.r); let lamp = vec3f(2.5, 1.12, 0.3) * (0.42 + pine_glass_n(p.pos * 2.3)); let day = vec3f(0.5, 0.62, 0.7) * (0.7 + 0.6 * pine_glass_n(p.pos * 1.7));
  var s: Surface;
  s.color = vec3f(0.687, 0.578, 0.352) * 0.4; s.nrm = p.nrm; s.alpha = mix(0.5, 0.62, out_); s.rough = 0.08; s.metal = 0.0; s.lit = 0.0;
  s.glow = mix(day, lamp, out_) * (0.8 + 0.4 * pine_glass_n(p.pos * 13.0));
  return s;
}`,
});
export const glassMaterial = (): SurfaceMaterial => surface(glass, {}, { name: 'window glass', alpha: 'blend' });

/** Awnings cut like leaves: u runs across, v from the socket to the tip. Seams, veins and golden stitching, and the loose edges lift in the wind. */
const sail: Shader = wgsl({
  name: 'pine_sail', maxOffset: 0.2,
  code: /* wgsl */ `
fn move_pine_sail(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let free = abs(v.uv.x * 2.0 - 1.0) * sin(3.14159265 * clamp(v.uv.y, 0.0, 1.0)); let phase = v.pos.x * 1.6 - v.time * 2.3;
  return vec3f(0.0, free * 0.049 * (sin(phase) + 0.23 * sin(2.8 * phase + v.pos.z)), 0.0);
}
fn surface_pine_sail(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let leaf = abs(p.uv.x * 2.0 - 1.0); let seam = abs(leaf - 0.88); let wide = 2.0 * (abs(p.ddx_uv.x) + abs(p.ddy_uv.x)); let long = abs(p.ddx_uv.y) + abs(p.ddy_uv.y); let pix = clamp(wide, 0.001, 0.13);
  let piping = 1.0 - smoothstep(0.018, 0.023 + pix, seam); let border = smoothstep(0.92, 0.95 + pix, leaf);
  let branch = abs(fract(p.uv.y * 6.0 - leaf * 0.57) - 0.5); let vein = 1.0 - smoothstep(0.022, 0.045 + min(0.18, long * 6.0 + wide * 0.57), branch);
  let stitch = mix(0.5 + 0.5 * cos(6.28318 * p.uv.y * 32.0), 0.5, smoothstep(0.006, 0.025, long));
  var c = vec3f(0.571, 0.571, 0.352) * mix(vec3f(0.44, 0.71, 0.69), vec3f(1.12, 1.05, 0.86), smoothstep(0.18, 0.92, p.uv.y)) * (1.0 - 0.13 * vein - 0.08 * cos(leaf * 11.0));
  c = mix(mix(c, vec3f(0.039, 0.105, 0.085), border), vec3f(0.72, 0.39, 0.116), piping * (0.64 + 0.36 * stitch));
  var s: Surface;
  s.color = c; s.nrm = p.nrm; s.alpha = 1.0; s.rough = 0.73; s.metal = 0.0; s.lit = 0.0; s.glow = c * (0.07 + abs(dot(p.nrm, z.sun_dir.xyz)) * 0.21);
  ${SKYLIGHT}
  return s;
}`,
});
export const sailMaterial = (): SurfaceMaterial => surface(sail, {}, { name: 'leaf silk', side: 'double' });

/** Spent water off the turning buckets, and the foam where it lands: v above 1.5. */
const runoff: Shader = wgsl({
  name: 'pine_runoff',
  code: /* wgsl */ `
fn surface_pine_runoff(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  var q = p.uv; let foam = q.y > 1.5; let time = p.time;
  if (foam) { q = vec2f(q.x - 0.5, q.y - 2.36); }
  let f = select(q.y, length(q + vec2f(0.036 * sin(31.0 * q.y + time * 4.0), 0.041 * sin(24.0 * q.x - time * 3.0))) * 2.0, foam);
  let t = 5.8 * (f - time * 1.12); let a = 0.5 + 0.25 * sin(t * 3.0 + sin(q.x * 61.0)) + 0.25 * sin(t * 6.0 + sin(19.0 * q.x + t) * 2.0);
  let bands = 0.5 + 0.5 * sin(55.0 * q.x + sin(23.0 * q.x + t * 0.93)); let edge = smoothstep(0.0, 0.14, min(q.x, 1.0 - q.x));
  let flow = edge * (0.16 + 0.26 * a + 0.22 * bands) * smoothstep(0.0, 0.12, f) * (1.0 - 0.54 * f); let pool = (0.23 + 0.59 * a) * (1.0 - smoothstep(0.13, 0.83, f + 0.23 * bands));
  var s: Surface;
  s.color = mix(vec3f(0.074, 0.154, 0.155), vec3f(0.84, 0.91, 0.85), clamp(a * a + 0.19 * bands, 0.0, 1.0)); s.nrm = p.nrm; s.alpha = clamp(select(flow, pool, foam), 0.0, 1.0); s.rough = 1.0; s.metal = 0.0; s.lit = 1.0; s.glow = vec3f(0.0);
  return s;
}`,
});
export const runoffMaterial = (): SurfaceMaterial => surface(runoff, {}, { name: 'wheel water', alpha: 'blend', side: 'double' });

/** Things in a row that all move on by one place and begin again, so that a stream of them never ends or jumps: \`aNext\` leads each point to where the next one's is, its fourth number is how often a second. */
const drift: Shader = wgsl({
  name: 'pine_drift', params: { tint: '#ffffff', alpha: 1, lit: 0 }, extra: ['aNext'], maxOffset: 2,
  code: /* wgsl */ `
fn move_pine_drift(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f { return v.extra.xyz * fract(v.time * v.extra.w); }
fn surface_pine_drift(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  var s: Surface;
  s.color = $tint; s.nrm = p.nrm; s.alpha = $alpha; s.rough = 1.0; s.metal = 0.0; s.lit = $lit; s.glow = vec3f(0.0);
  if ($lit < 0.5) { ${SKYLIGHT} }
  return s;
}`,
});
export const dropMaterial = (): SurfaceMaterial => surface(drift, { tint: '#b4d5dc', alpha: 0.31, lit: 1 }, { name: 'wheel drops', alpha: 'blend' });
export const chipMaterial = (): SurfaceMaterial => surface(drift, { tint: '#a58358' }, { name: 'wood chips' });

/** The wash by the pond: shingle, a burnt stake, sedge and the wolves' tracks in one shape. The point colour's alpha says which: 0 tracks, a third stone, two thirds wood, 1 blades. */
const wash: Shader = wgsl({
  name: 'pine_wash', textures: ['shingle', 'fibre'], extra: ['aLoose'], maxOffset: 0.5,
  code: /* wgsl */ `
fn move_pine_wash(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let gust = 0.26 * sin(v.time * 0.9 + v.pos.x * 0.35 + v.pos.z * 0.2) + 0.05 * sin(4.2 * v.time + v.pos.x * 8.0);
  return vec3f(0.35 * v.extra.x * gust, 0.0, 0.0);
}
fn surface_pine_wash(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let w = p.pos; var c = p.col.rgb; let what = p.col.a * 3.0; var n = p.nrm;
  if (what < 1.5) {
    let f = ws_tex(m, $shingle, w.xz * 1.55 + w.y * 0.61, p.ddx_pos.xz * 1.55 + p.ddx_pos.y * 0.61, p.ddy_pos.xz * 1.55 + p.ddy_pos.y * 0.61).rgb;
    if (what < 0.5) { c *= 0.46 + f * 2.3; } else { c *= (0.48 + f * 3.3) * mix(0.49, 1.0, smoothstep(0.045, 0.185, w.y)); }
  } else if (what < 2.5) {
    c *= 0.47 + ws_tex(m, $fibre, vec2f(w.x * 0.9 + w.z * 1.64, w.y * 0.34), vec2f(p.ddx_pos.x * 0.9 + p.ddx_pos.z * 1.64, p.ddx_pos.y * 0.34), vec2f(p.ddy_pos.x * 0.9 + p.ddy_pos.z * 1.64, p.ddy_pos.y * 0.34)).rgb * 2.85;
  } else { c *= 0.78 + min(1.0, p.extra.x * 4.0) * 0.21; n = normalize(vec3f(0.0, 1.0, 0.0) + n * 0.62); }
  var s: Surface;
  s.color = c; s.nrm = n; s.alpha = 1.0; s.rough = mix(0.25, 0.84, smoothstep(0.03, 0.24, w.y)); s.metal = 0.0; s.lit = 0.0; s.glow = vec3f(0.0);
  ${SKYLIGHT}
  return s;
}`,
});
/** Its name says leaves: the cook then lets people through, as the room does. */
export const washMaterial = (shingle: Texture, fibre: Texture): SurfaceMaterial => surface(wash, { shingle, fibre }, { name: 'pond wash, sticks and leaves', side: 'double' });

/** Chimney smoke: two crossed, still sheets of these metres, with soft puffs that rise, widen and thin out on them. Never painted: phones then showed the whole sheet as a pale board over the roof. */
export const SMOKE = { wide: 4, tall: 6 };
const smoke: Shader = wgsl({
  name: 'pine_smoke',
  code: /* wgsl */ `
fn surface_pine_smoke(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let at = vec2f((p.uv.x - 0.5) * ${SMOKE.wide}.0, (1.0 - p.uv.y) * ${SMOKE.tall}.0); var cover = 0.0;
  for (var i = 0u; i < 9u; i++) {
    let k = f32(i) / 9.0 + p.seed; let life = fract(k + p.time * 0.125); let turn = floor(k + p.time * 0.125) + f32(i) * 7.0 + p.seed * 31.0;
    let size = 0.42 + 0.63 * life; let to = vec2f((fract(sin(turn * 12.99) * 43758.5) - 0.5) * 0.9 * min(life * 4.0, 1.0) + life * life * 0.5, 0.4 + 1.7 * (1.0 - exp(-8.0 * life)) + 2.0 * life);
    let r = length(at - to) / size; cover = 1.0 - (1.0 - cover) * (1.0 - pow(max(0.0, 1.0 - r), 1.6) * 0.3 * smoothstep(0.0, 0.1, life) * (1.0 - life));
  }
  var s: Surface;
  s.color = vec3f(0.37, 0.36, 0.34); s.lit = 1.0; s.nrm = p.nrm; s.rough = 1.0; s.metal = 0.0; s.glow = vec3f(0.0); s.alpha = cover;
  return s;
}`,
});
export const smokeMaterial = (): SurfaceMaterial => surface(smoke, {}, { name: 'chimney smoke', alpha: 'blend', side: 'double', painted: false });
