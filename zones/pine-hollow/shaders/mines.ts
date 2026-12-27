// Brakkenhold's rock, crystals, webs and black water, from the room's src/world/mines.ts.
import type { Color, Texture } from 'three';
import { surface, wgsl, type Shader, type SurfaceMaterial } from '@engine2/sdk';
import { SKYLIGHT } from './light.ts';

/** The point colour's red, green and blue say how much is masonry, ore and crystal-lit rock; the rest is plain rock.
 *  `extra`: the lamps' light, baked there, and the mesher's own shade. */
const cave: Shader = wgsl({
  name: 'pine_cave', textures: ['rockA', 'rockN', 'blockA', 'blockN', 'flagA', 'flagN', 'pebbleA', 'pebbleN', 'market'], extra: ['aCave'],
  code: /* wgsl */ `
fn pine_cave_h(a: vec3f) -> f32 { let p = fract(a * 0.3183099 + 0.1) * 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
fn pine_cave_n(x: vec3f) -> f32 {
  let i = floor(x); var f = fract(x); f = f * f * (3.0 - 2.0 * f); let e = vec2f(0.0, 1.0);
  return mix(mix(mix(pine_cave_h(i), pine_cave_h(i + e.yxx), f.x), mix(pine_cave_h(i + e.xyx), pine_cave_h(i + e.yyx), f.x), f.y),
             mix(mix(pine_cave_h(i + e.xxy), pine_cave_h(i + e.yxy), f.x), mix(pine_cave_h(i + e.xyy), pine_cave_h(i + e.yyy), f.x), f.y), f.z);
}
fn surface_pine_cave(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let n = p.nrm; let q = p.pos; var w = pow(abs(n), vec3f(4.0)); w /= w.x + w.y + w.z; let third = vec3f(0.3333);
  let up = smoothstep(0.55, 0.85, n.y); var mM = p.col.r; let mO = p.col.g; let mC = p.col.b; var mR = clamp(1.0 - mM - mO - mC, 0.0, 1.0);
  // The market: ground down from the east stair past the thane's seat, with a branch up to the terrace, and the shade of its stalls.
  var hallway = q.xz - vec2f(64.0, -22.0); let court = (1.0 - smoothstep(31.0, 37.0, length(hallway))) * (1.0 - smoothstep(0.15, 0.75, abs(q.y + 58.0))) * up;
  var shadow = 0.0; var lane = 0.0; var rut = 0.0; var edging = 0.0; var grit = 0.0;
  if (court > 0.0) {
    shadow = ws_tex(m, $market, (q.xz - vec2f(18.0, -62.0)) / 80.0, p.ddx_pos.xz / 80.0, p.ddy_pos.xz / 80.0).r * court;
    hallway += vec2f(pine_cave_n(q * 0.34) - 0.5, pine_cave_n(q * 0.29 + 2.0) - 0.5) * 0.45; hallway.y -= 0.95 * exp(-0.065 * hallway.x * hallway.x);
    let main_ = min(length(hallway - vec2f(clamp(hallway.x, -27.0, 0.0), 0.0)), length(hallway - vec2f(0.723, 0.691) * clamp(dot(hallway, vec2f(0.723, 0.691)), 0.0, 30.0)));
    let path = min(main_, length(hallway - vec2f(0.7071, -0.7071) * clamp(dot(hallway, vec2f(0.7071, -0.7071)), 0.0, 9.0)) + 0.45);
    grit = pine_cave_n(q * 2.2) - 0.5; let silt = pine_cave_n(q * 0.68 + 65.0) * 0.76 + 0.24 * pine_cave_n(q * 5.0);
    lane = court * (1.0 - smoothstep(1.15, 2.31, path + grit * 0.74 + silt * 0.36)); rut = lane * smoothstep(0.29, 0.59, silt) * (1.0 - smoothstep(0.02, 0.157, abs(main_ - 0.69 + grit * 0.065)));
    edging = lane * smoothstep(0.4, 0.76, 1.0 - silt) * (1.0 - smoothstep(0.03, 0.17, abs(path - 1.31 + grit * 0.14))); let pave = mR * lane * (0.51 + silt * 0.34); mR -= pave; mM += pave;
  }
  let rock = mR + mO + mC;
  // A masonry hall's vault is the rock it was cut from.
  let vault = smoothstep(0.3, 0.7, -n.y) * mM;
  var a = vec3f(0.0); var dn = vec3f(0.0); var ra = vec2f(0.0);
  let wr = rock - up * mR * 0.55 + vault; let wp = up * mR * 0.55; let wb = max(mM * (1.0 - up) - vault, 0.0); let wf = mM * up;
  if (wr > 0.004) {
    let t = q * 0.19; let dx = p.ddx_pos * 0.19; let dy = p.ddy_pos * 0.19;
    let nx = ws_tex(m, $rockN, t.zy, dx.zy, dy.zy); let ny = ws_tex(m, $rockN, t.xz, dx.xz, dy.xz); let nz = ws_tex(m, $rockN, t.xy, dx.xy, dy.xy);
    a += wr * (ws_tex(m, $rockA, t.zy, dx.zy, dy.zy).rgb * w.x + ws_tex(m, $rockA, t.xz, dx.xz, dy.xz).rgb * w.y + ws_tex(m, $rockA, t.xy, dx.xy, dy.xy).rgb * w.z);
    dn += wr * (vec3f(0.0, nx.y * 2.0 - 1.0, nx.x * 2.0 - 1.0) * w.x + vec3f(ny.x * 2.0 - 1.0, 0.0, ny.y * 2.0 - 1.0) * w.y + vec3f(nz.x * 2.0 - 1.0, nz.y * 2.0 - 1.0, 0.0) * w.z);
    ra += wr * (nx.ba * w.x + ny.ba * w.y + nz.ba * w.z);
  }
  if (wb > 0.004) {
    let t = q * 0.27; let dx = p.ddx_pos * 0.27; let dy = p.ddy_pos * 0.27;
    let nx = ws_tex(m, $blockN, t.zy, dx.zy, dy.zy); let ny = ws_tex(m, $blockN, t.xz, dx.xz, dy.xz); let nz = ws_tex(m, $blockN, t.xy, dx.xy, dy.xy);
    a += wb * (ws_tex(m, $blockA, t.zy, dx.zy, dy.zy).rgb * w.x + ws_tex(m, $blockA, t.xz, dx.xz, dy.xz).rgb * w.y + ws_tex(m, $blockA, t.xy, dx.xy, dy.xy).rgb * w.z);
    dn += wb * (vec3f(0.0, nx.y * 2.0 - 1.0, nx.x * 2.0 - 1.0) * w.x + vec3f(ny.x * 2.0 - 1.0, 0.0, ny.y * 2.0 - 1.0) * w.y + vec3f(nz.x * 2.0 - 1.0, nz.y * 2.0 - 1.0, 0.0) * w.z);
    ra += wb * (nx.ba * w.x + ny.ba * w.y + nz.ba * w.z);
  }
  if (wp > 0.004) { let k = ws_tex(m, $pebbleN, q.xz * 0.58, p.ddx_pos.xz * 0.58, p.ddy_pos.xz * 0.58); a += wp * ws_tex(m, $pebbleA, q.xz * 0.58, p.ddx_pos.xz * 0.58, p.ddy_pos.xz * 0.58).rgb; dn += wp * vec3f(k.x * 2.0 - 1.0, 0.0, k.y * 2.0 - 1.0); ra += wp * k.ba; }
  if (wf > 0.004) { let k = ws_tex(m, $flagN, q.xz * 0.3, p.ddx_pos.xz * 0.3, p.ddy_pos.xz * 0.3); a += wf * ws_tex(m, $flagA, q.xz * 0.3, p.ddx_pos.xz * 0.3, p.ddy_pos.xz * 0.3).rgb; dn += wf * vec3f(k.x * 2.0 - 1.0, 0.0, k.y * 2.0 - 1.0); ra += wf * k.ba; }
  let big = pine_cave_n(q * 0.031);
  a *= (mR * vec3f(0.78, 0.72, 0.64) + mM * vec3f(0.95, 0.86, 0.72) + mO * vec3f(0.62, 0.52, 0.44) + mC * vec3f(0.52, 0.56, 0.68)) * mix(1.0, (0.78 + 0.44 * big) * (0.88 + 0.12 * sin(q.y * 1.6 + big * 6.0)), rock);
  // Grey dwarven stone, stone by stone: the pictures are orange.
  a *= mix(1.0, 0.9 + 0.2 * pine_cave_n(q * 0.4), mM); a = mix(a, dot(a, third) * vec3f(0.95, 0.97, 1.02), 0.62 * mM);
  // A hall's floor: dark flags with black joints, worn smooth in lanes.
  let hall = mM * up; let flag = pine_cave_n(q * vec3f(1.3, 0.0, 1.3) + 7.0); let worn = mix(smoothstep(0.38, 0.62, pine_cave_n(q * vec3f(0.13, 0.0, 0.13) + 31.0)) * smoothstep(0.35, 0.8, ra.y), 0.15 + 0.38 * lane + 0.36 * rut, court);
  a *= mix(1.0, (0.3 + 0.26 * flag) * mix(0.4, 1.0, smoothstep(0.3, 0.75, ra.y)), hall); a = mix(a, a * vec3f(1.12, 0.96, 0.82), hall * 0.6);
  // A cave's own floor: gravel trodden dark along the ways through, and damp where the rock sweats.
  let raw = up * (mR + mC); let trod = smoothstep(0.42, 0.6, pine_cave_n(q * vec3f(0.09, 0.0, 0.09) + 17.0));
  let wet = smoothstep(mix(0.6, 0.46, mC), mix(0.74, 0.6, mC), pine_cave_n(q * vec3f(0.21, 0.0, 0.21) + 53.0)) * smoothstep(0.2, 0.6, ra.y) * (1.0 - court * 0.93);
  a = mix(a, mix(dot(a, third) * vec3f(1.06, 1.0, 0.92), a, 0.4), raw);
  a *= mix(1.0, mix(0.5, 0.32, trod) * (0.85 + 0.3 * pine_cave_n(q * vec3f(0.7, 0.0, 0.7) + 3.0)) * mix(1.0, 0.6, wet), raw);
  a *= mix(1.0, 0.54, mM * (1.0 - up));
  // Walls: damp runs down them from the vault, and whole reaches are darker.
  let wall = mM * (1.0 - up) * (1.0 - vault); let damp = smoothstep(0.5, 0.8, pine_cave_n(q * vec3f(0.6, 0.06, 0.6) + 11.0)) * smoothstep(0.35, 0.65, pine_cave_n(q * 0.07 + 4.0));
  a *= mix(1.0, mix(1.0, 0.5, damp) * (0.74 + 0.5 * pine_cave_n(q * 0.09 + 2.0)), wall) * mix(1.0, 0.6, vault);
  var rough = clamp(ra.x * mix(1.0, mix(0.62, 0.3, worn), hall) * mix(1.0, 0.3, wet * raw) * mix(1.0, 0.62, trod * raw) * mix(1.0, 0.5, damp * wall), 0.2, 1.0);
  // Powdery ash lies to either side of the cart ruts.
  a *= 1.0 - 0.31 * rut - 0.39 * edging; a = mix(a, dot(a, third) * vec3f(0.55, 0.69, 0.81), court * (0.68 - lane * 0.38)); rough = mix(rough, 0.77 - 0.18 * lane - 0.21 * rut + 0.11 * grit, court);
  var metal = 0.0; var glow = vec3f(0.0);
  if (mO > 0.01) {
    let vein = (1.0 - smoothstep(0.0, 0.011, abs(pine_cave_n(q * vec3f(0.35, 0.9, 0.35) + 3.1) - 0.5))) * mO * smoothstep(0.55, 0.7, pine_cave_n(q * 0.06 + 9.0)) * smoothstep(0.25, 0.6, ra.y);
    a = mix(a, vec3f(0.5, 0.3, 0.14), vein * 0.8); metal = vein * 0.6; rough = mix(rough, 0.45, vein); glow += vec3f(0.5, 0.3, 0.14) * vein * 0.015;
  }
  if (mC > 0.01) {
    let seam = (1.0 - smoothstep(0.0, 0.012, abs(pine_cave_n(q * 0.27 + 7.0) - 0.5))) * mC * smoothstep(0.58, 0.72, pine_cave_n(q * 0.045 + 2.0));
    glow += mix(vec3f(0.2, 1.5, 2.0), vec3f(1.3, 0.45, 2.2), pine_cave_n(q * 0.05)) * seam * 0.9; a = mix(a, vec3f(0.25, 0.4, 0.5), seam * 0.6);
  }
  a *= mix(0.2, 1.0, p.extra.w) * mix(1.0, ra.y, 0.7) * (1.0 - shadow * 0.84);
  // Firelight pooled on stone reads gold and never clips. What no lamp reaches is the blue dark of deep stone.
  let l = dot(p.extra.xyz, third); let warm = smoothstep(0.0, 0.3, (p.extra.x - p.extra.z) / max(l, 1e-4));
  let lamps = mix(p.extra.xyz, l * vec3f(1.12, 0.9, 0.66), 0.87 * warm) * (l / (l + 0.55)) * 1.25 / (1.0 + l * 0.3);
  glow += a * lamps * 0.62 * (1.0 + 1.6 * mC * (1.0 - warm)) + a * vec3f(0.2, 0.25, 0.34) * (1.0 - smoothstep(0.0, 0.6, l)) * mix(0.6, 1.5, smoothstep(-0.2, 0.7, n.y));
  let bumped = normalize(n + dn * 0.85);
  // Worn flags and wet gravel throw the firelight back at a low angle.
  let grazing = pow(1.0 - clamp(dot(bumped, p.view), 0.0, 1.0), 4.0); let tilt = smoothstep(0.3, 0.8, dot(dn.xz, p.view.xz) * 2.6 + 0.2);
  glow += lamps * mix(vec3f(1.0), vec3f(1.2, 0.82, 0.5), warm) * (1.0 + 0.5 * mC * (1.0 - warm)) * 0.62 * (hall * (0.15 + 0.85 * worn) + raw * (0.1 + 0.9 * wet)) * (grazing * 1.6 + 0.03) * tilt * smoothstep(0.25, 0.7, ra.y);
  glow *= 1.0 - 0.68 * shadow; rough = mix(rough, 0.96, shadow);
  var s: Surface;
  s.color = a; s.nrm = bumped; s.alpha = 1.0; s.rough = rough; s.metal = metal; s.lit = 0.0; s.glow = glow;
  ${SKYLIGHT}
  return s;
}`,
});
export interface CaveMaps { rockA: Texture; rockN: Texture; blockA: Texture; blockN: Texture; flagA: Texture; flagN: Texture; pebbleA: Texture; pebbleN: Texture; market: Texture }
export const caveMaterial = (o: CaveMaps): SurfaceMaterial => surface(cave, { ...o }, { name: 'mine rock' });

/** Crystals, fungi and glints of ore. The point colour's alpha is how many times brighter than white it is. */
const crystal: Shader = wgsl({
  name: 'pine_crystal',
  code: /* wgsl */ `
fn surface_pine_crystal(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let n = p.nrm; let facing = abs(dot(n, p.view)); let edge = pow(1.0 - facing, 3.0);
  var c = p.col.rgb * p.col.a; c /= 1.0 + dot(c, vec3f(0.3333)) * 0.9; c = max(mix(vec3f(dot(c, vec3f(0.3333))), c, 1.5), vec3f(0.0));
  let inner = 0.5 + 0.5 * sin(dot(p.pos, vec3f(5.1, 3.3, 4.7)) + dot(p.view, n) * 9.0 + p.time * 0.35);
  let facet = 0.55 + 0.45 * fract(sin(dot(floor(n * 3.0 + 0.5), vec3f(12.9898, 78.233, 37.719))) * 43758.5453);
  var s: Surface;
  s.color = c * (0.3 + 0.55 * facing * facet + 0.5 * inner * inner) + (c * 1.6 + 0.2) * edge;
  s.nrm = n; s.alpha = 1.0; s.rough = 1.0; s.metal = 0.0; s.lit = 1.0; s.glow = vec3f(0.0);
  return s;
}`,
});
export const crystalMaterial = (): SurfaceMaterial => surface(crystal, {}, { name: 'crystal' });

/** Molten metal: a skin of dark slag that drifts and tears over the heat. */
const melt: Shader = wgsl({
  name: 'pine_molten',
  code: /* wgsl */ `
fn pine_molten_h(p: vec2f) -> f32 { return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453); }
fn pine_molten_n(p: vec2f) -> f32 {
  let i = floor(p); var f = fract(p); f = f * f * (3.0 - 2.0 * f); let e = vec2f(0.0, 1.0);
  return mix(mix(pine_molten_h(i), pine_molten_h(i + e.yx), f.x), mix(pine_molten_h(i + e.xy), pine_molten_h(i + e.yy), f.x), f.y);
}
fn surface_pine_molten(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let q = p.pos.xz * 1.9 + p.pos.y * 1.3; let t = p.time;
  let a = pine_molten_n(q * 0.8 + vec2f(t * 0.05, t * 0.03)); let b = pine_molten_n(q * 2.9 - vec2f(t * 0.04, t * 0.09)); let d = pine_molten_n(q * 7.0 + vec2f(t * 0.11, -t * 0.06));
  let h = a * 0.55 + b * 0.3 + d * 0.15; let crack = 1.0 - smoothstep(0.0, 0.06, abs(pine_molten_n(q * 3.3 + vec2f(-t * 0.03, t * 0.02)) - 0.5));
  let crust = smoothstep(0.5, 0.62, h) * (1.0 - crack * 0.9);
  let hot = mix(vec3f(1.0, 0.2, 0.02), vec3f(1.0, 0.7, 0.2), 1.0 - smoothstep(0.2, 0.55, h)) * (1.5 + 1.4 * (1.0 - smoothstep(0.16, 0.46, h))) * (0.93 + 0.07 * sin(t * 1.7 + q.x * 2.0));
  let c = mix(hot, vec3f(0.075, 0.03, 0.018) + vec3f(0.45, 0.07, 0.0) * d * 0.3, crust);
  var s: Surface;
  s.color = c; s.nrm = p.nrm; s.alpha = 1.0; s.rough = 1.0; s.metal = 0.0; s.lit = 1.0; s.glow = vec3f(0.0);
  return s;
}`,
});
export const moltenMaterial = (): SurfaceMaterial => surface(melt, {}, { name: 'molten metal' });

/** The tarn: still black water that shows itself by the blue of the fungus round it, by slow rings, and by the lamps on its shore. */
const tarn: Shader = wgsl({
  name: 'pine_tarn',
  code: /* wgsl */ `
fn surface_pine_tarn(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let q = p.pos; let t = p.time;
  let a = sin(q.x * 0.9 + t * 0.35 + sin(q.z * 0.6 - t * 0.21) * 1.7); let b = sin(q.z * 1.1 - t * 0.29 + sin(q.x * 0.7 + t * 0.17) * 1.7);
  let n = normalize(vec3f(a * 0.05, 1.0, b * 0.05)); let low = pow(1.0 - clamp(dot(n, p.view), 0.0, 1.0), 4.0); let net = pow(0.5 + 0.5 * a * b, 3.0);
  var s: Surface;
  s.color = vec3f(0.004, 0.012, 0.016); s.nrm = n; s.alpha = 1.0; s.rough = 0.08; s.metal = 0.0; s.lit = 0.0;
  s.glow = vec3f(0.004, 0.015, 0.02) + vec3f(0.002, 0.009, 0.012) * net * (1.0 - low) + vec3f(0.035, 0.085, 0.1) * low * (0.75 + 0.25 * a * b);
  return s;
}`,
});
export const tarnMaterial = (): SurfaceMaterial => surface(tarn, {}, { name: 'tarn water' });

/** Webs hang in the dark and show by themselves, as in the room. */
const web: Shader = wgsl({
  name: 'pine_web', textures: ['threads'],
  code: /* wgsl */ `
fn surface_pine_web(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let k = ws_tex(m, $threads, p.uv, p.ddx_uv, p.ddy_uv);
  var s: Surface;
  s.color = k.rgb * vec3f(0.578, 0.604, 0.631) * 0.35; s.nrm = p.nrm; s.alpha = k.a * 0.5; s.rough = 1.0; s.metal = 0.0; s.lit = 1.0; s.glow = vec3f(0.0);
  return s;
}`,
});
export const webMaterial = (threads: Texture): SurfaceMaterial => surface(web, { threads }, { name: 'webs', alpha: 'blend', side: 'double' });

/** Cloth, rope, painted boards and plain colours down here: nothing lights them but the lamps baked on their points. */
const plain: Shader = wgsl({
  name: 'pine_lamplit', params: { tint: '#ffffff', shine: [0, 0, 0], repeat: [1, 1], pictured: 0, rough: 1, metal: 0 }, textures: ['map'], extra: ['aLampLit'],
  code: /* wgsl */ `
fn surface_pine_lamplit(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  var a = $tint; if ($pictured > 0.5) { a *= ws_tex(m, $map, p.uv * $repeat, p.ddx_uv * $repeat, p.ddy_uv * $repeat).rgb; }
  let l = dot(p.extra.xyz, vec3f(0.3333)); let lamps = mix(l * vec3f(1.12, 0.9, 0.66), p.extra.xyz, 0.3) / (1.0 + l * 0.5);
  var s: Surface;
  s.color = a; s.nrm = p.nrm; s.alpha = 1.0; s.rough = $rough; s.metal = $metal; s.lit = 0.0; s.glow = a * lamps * 0.6 + $shine;
  ${SKYLIGHT}
  return s;
}`,
});
export interface LamplitOptions { name: string; map: Texture; pictured: boolean; tint: Color; shine: Color; repeat: [number, number]; rough: number; metal: number; double: boolean }
export const lamplitMaterial = ({ name, pictured, shine, double, ...o }: LamplitOptions): SurfaceMaterial => surface(plain, { ...o, pictured: pictured ? 1 : 0, shine: [shine.r, shine.g, shine.b] }, { name, side: double ? 'double' : 'front' });

/** What lies behind the rock: nothing. The haze of the halls settles on it like on everything else. */
const behind: Shader = wgsl({
  name: 'pine_behind',
  code: /* wgsl */ `
fn surface_pine_behind(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  var s: Surface;
  s.color = vec3f(0.0); s.nrm = p.nrm; s.alpha = 1.0; s.rough = 1.0; s.metal = 0.0; s.lit = 0.0; s.glow = vec3f(0.0);
  return s;
}`,
});
/** Its name says fog, so nobody walks on it. */
export const behindMaterial = (): SurfaceMaterial => surface(behind, {}, { name: 'fog behind the rock', side: 'double' });
