// Dressed stone, metal and signal glass of the Undercroft, from the room's src/render/stoneLight.ts and galleryLight.ts. The room works
// out its lamps at every point; here that is done beforehand (src/undercroft.ts): a point's colour is half the light on it, its fourth
// number the room's own shade, and beside what it is made of it knows the way most of its light comes from.
import type { Texture } from 'three';
import { surface, wgsl, type Shader, type SurfaceMaterial } from '@engine2/sdk';
import { apertures } from '../src/room/render/galleryLight.ts';
import { f } from './common.ts';

const v4 = (v: readonly number[]): string => `vec4f(${v.map(f).join(', ')})`, N = apertures.length;
/** The seat of the great signal glass in the chamber, and how high its light hangs. */
const DAIS = { x: 64, y: -86, z: 172 };
/** All five chords are found: the glass is fully awake. */
const GLASS = '1.01';

/** `ports`: whether the pattern of the grilles is drawn. Only stone is wide enough to show it; the rest has that daylight, and the chamber's golden light, in its points. */
const COMMON = (n: string, ports: boolean): string => /* wgsl */ `
struct ${n}_Made { albedo: vec3f, rough: f32, spec: f32, ao: f32, reveal: f32, metal: vec3f, extra: vec3f, bump: vec2f, grain: f32 }
${ports ? `fn ${n}_bell(p: vec2f, size: f32) -> f32 { return exp(-dot(p, p) / max(0.0001, size)); }
` : ''}fn ${n}_cut(x: f32, r: f32, px: f32) -> f32 { return 1.0 - smoothstep(max(0.0, r - px * 0.5), r + max(0.001, px * 0.5), abs(x)); }
fn ${n}_gleam(nn: vec3f, eye: vec3f, lamp: vec3f, power: f32) -> f32 { let h = eye + lamp; return pow(clamp(dot(nn, h) * inverseSqrt(max(dot(h, h), 0.00001)), 0.0, 1.0), power); }
${ports ? `fn ${n}_grille(q: vec2f, h: f32) -> f32 {
  let stroke = abs(fract((q.x * 0.76 + q.y * 0.44) * 3.57) - 0.5); let blend = 1.0 - h; let lit = smoothstep(0.085 - 0.036 * blend, 0.15 + 0.069 * blend, stroke);
  let r = dot(q, q); return (1.0 - smoothstep(0.11, 0.93, r)) * (0.085 + 0.915 * lit) + 0.316 * (1.0 - smoothstep(0.0, 0.18, r));
}
` : ''}fn ${n}_finish(p: PixelIn, s: ${n}_Made, across: vec3f, up: vec3f) -> Surface {
  let nn = normalize(p.nrm + across * s.bump.x + up * s.bump.y); let eye = p.view; let W = p.pos; let foot = W.y - ${f(DAIS.y)}; let vault = 1.0 - smoothstep(11.0, 18.0, foot);
  let main = p.extra.yzw / max(length(p.extra.yzw), 0.001); let gain = p.col.rgb * 2.0 * vec3f(0.831, 0.776, 0.64); let bounce = vec3f(0.041, 0.051, 0.066) + vault * vec3f(0.029, 0.026, 0.016);
  let power = mix(223.0, 32.0, s.rough); let fres = pow(1.0 - clamp(dot(nn, eye), 0.0, 1.0), 3.0);
  var fill = bounce + gain * (0.66 + 0.55 * max(0.0, dot(nn, main))); var glints = gain * ${n}_gleam(nn, eye, main, power) * 0.84;
${ports ? `  // Daylight through the bronze grilles above.
  let base = array<vec4f, ${N}>(${apertures.map((a) => v4(a.base)).join(', ')}); let slant = array<vec4f, ${N}>(${apertures.map((a) => v4(a.slope)).join(', ')}); let leak = array<vec3f, ${N}>(${apertures.map((a) => `vec3f(${a.light.map(f).join(', ')})`).join(', ')});
  for (var j = 0; j < ${N}; j++) {
    let b = base[j]; let k = slant[j]; let a = W - b.xyz; let q = (a.xz - k.xy * a.y) / k.zw;
    if (a.y > -0.25 && a.y < b.w && dot(q, q) < 1.0) { let way = normalize(vec3f(k.x, 1.0, k.y)); let key = ${n}_grille(q, a.y / b.w) * leak[j]; fill += key * (0.163 + 0.756 * max(0.0, dot(nn, way))); glints += key * ${n}_gleam(nn, eye, way, power * 0.73) * 0.74; }
  }
  // The chamber's own golden light, through a slit in the gallery.
  let sun = vec3f(-0.5064, 0.818, -0.2727); let dp = W.xz - vec2f(${f(DAIS.x)}, ${f(DAIS.z)}); let shaft = dp - sun.xz / sun.y * (foot - 5.0);
  let gold = vec3f(0.49, 0.372, 0.218) * (0.71 * ${n}_bell((dp - vec2f(1.0, 3.0)) * vec2f(0.46, 1.0), 29.0) + 0.47 * ${n}_bell(shaft * vec2f(0.63, 1.0), 22.0) + 0.42 * ${n}_bell((shaft + vec2f(5.0, -0.8)) * vec2f(1.0, 0.63), 5.0));
  fill += gold * vault * (0.42 + 0.73 * max(dot(nn, sun), 0.0)); glints += gold * vault * ${n}_gleam(nn, eye, sun, power * 0.56);
` : ''}  let ao = s.ao * p.col.a; var c = s.albedo * s.grain * fill + s.spec * s.metal * (glints * (1.0 + 0.83 * fres) + bounce * (0.09 + fres * 0.54)); c += s.reveal * vec3f(0.094, 0.056, 0.023) * (0.18 + 0.82 * s.grain);
  c = c * ao + s.extra * mix(1.0, ao, 0.54); c = mix(c, vec3f(0.014, 0.019, 0.024), 1.0 - exp(-p.dist * 0.011));
  var o: Surface; o.color = max(c, vec3f(0.0)); o.alpha = 1.0; o.nrm = nn; o.rough = 1.0; o.glow = vec3f(0.0); o.metal = 0.0; o.lit = 1.0; return o;
}`;

/** What every kind here begins with: where it is on its own face, and how old and worn that place is. */
const BEGIN = (turned: boolean): string => /* wgsl */ `
  let W = p.pos; let an = abs(p.nrm); let kind = i32(p.extra.x + 0.5); let flat = an.y > 0.66; let across = select(vec3f(0.0, 0.0, 1.0), vec3f(1.0, 0.0, 0.0), flat || an.z > an.x); let up = select(vec3f(0.0, 1.0, 0.0), vec3f(0.0, 0.0, 1.0), flat);
  let dx = vec2f(dot(p.ddx_pos, across), dot(p.ddx_pos, up)); let dy = vec2f(dot(p.ddy_pos, across), dot(p.ddy_pos, up)); let uv = vec2f(dot(W, across), dot(W, up))${turned ? ' + select(vec2f(0.0), vec2f(W.z * 0.23, W.x * 0.15), kind >= 9)' : ''};
  let wide = abs(dx) + abs(dy); let px = max(wide.x, wide.y); let near = 1.0 - smoothstep(0.055, 0.235, px);
  let vein = ws_tex(m, $noise, uv * 0.127 + 3.56, dx * 0.127, dy * 0.127); let r = mat2x2f(vec2f(0.857, -0.516), vec2f(0.516, 0.857)); let ga = r * uv; let gx = r * dx; let gy = r * dy;
  let spall = ws_tex(m, $noise, ga * 0.731 + vein.bg * 0.244, gx * 0.731, gy * 0.731); let grit = ws_tex(m, $noise, (uv + vein.rg * 0.312) * 3.413 + spall.rg * 0.229, dx * 3.413, dy * 3.413); let sand = ws_tex(m, $noise, ga * 9.917 + vein.rb * 0.174, gx * 9.917, gy * 9.917);
  let gritK = (grit.b - 0.5) * 1.14 + (sand.g - 0.5) * 0.85; let cloud = vein.b * 0.65 + spall.g * 0.35; let age = clamp((vein.r - 0.42) * 1.43 + (spall.r - 0.47) * 1.34 + gritK * 0.58 + 0.39, 0.0, 1.0);
  let polish = smoothstep(0.37, 0.64, cloud + gritK * 0.27); let tooth = (grit.rg - 0.5) * 0.45 + (sand.ba - 0.5) * 0.29 + (spall.ga - 0.5) * 0.145; let gilt = mix(vec3f(0.51, 0.246, 0.067), vec3f(0.95, 0.66, 0.29), polish);`;

/** 0 blocks, 1 carved, 2 sand, 5 the mural, 6 rubble, 7 stairs. */
const stone: Shader = wgsl({
  name: 'under_stone', textures: ['noise'], extra: ['aMat', 'aRay'],
  code: /* wgsl */ `${COMMON('under_stone', true)}
fn under_stone_coin(p: vec2f) -> f32 { var q = fract(p.xyx * vec3f(0.1031, 0.11369, 0.13787)); q += dot(q, q.yzx + 19.19); return fract((q.x + q.y) * q.z); }
fn surface_under_stone(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {${BEGIN(false)}
  let chip = smoothstep(0.49, 0.71, spall.b + gritK * 0.32); let carved = kind == 1; let painting = kind == 5; let flag = carved && flat; let foot = W.y - ${f(DAIS.y)};
  var s: under_stone_Made; s.metal = vec3f(1.0); s.extra = vec3f(0.0); s.reveal = 0.0; s.grain = clamp(1.0 + gritK * 0.85 + (spall.a - 0.5) * 0.71 + (vein.a - 0.5) * 0.69, 0.32, 1.46); s.rough = 0.62; s.spec = 0.08; s.ao = 1.0; s.bump = tooth;
  if (kind == 2) { s.albedo = vec3f(0.58, 0.418, 0.282) * (0.9 + 0.1 * sin(uv.x * 9.1 + vein.r * 6.0 + spall.g * 0.6)); return under_stone_finish(p, s, across, up); }
  // The nearest joint between the blocks, with a small chip at each corner.
  let size = select(select(select(vec2f(2.12, 1.14), vec2f(1.78, 1.2), flat), vec2f(1.28, 0.82), carved), vec2f(1.5, 1.0), painting); let at = uv + (spall.bg - 0.5) * 0.037 + tooth * 0.024; var u = at / size; u.x += 0.5 * (floor(u.y) - 2.0 * floor(floor(u.y) * 0.5));
  let id = floor(u); let q = (fract(u) - 0.5) * size; let margin = size * 0.5 - abs(q); var face = select(vec2f(0.0, sign(q.y)), vec2f(sign(q.x), 0.0), margin.x < margin.y); var d = min(margin.x, margin.y); let corner = (margin.x + margin.y - 0.052 * chip) * 0.7071; if (corner < d) { face = sign(q) * 0.7071; d = corner; }
  let roll = under_stone_coin(id + 8.5); let dice = under_stone_coin(id - 16.5); let gap = d - chip * 0.023 - smoothstep(0.83, 0.98, age) * 0.012; let joint = smoothstep(-0.001 - 0.27 * px, 0.032 + px * 0.28, gap); let bevel = smoothstep(-0.01, 0.012, gap) * (1.0 - smoothstep(0.01, 0.051, gap)); let wear = 1.0 - smoothstep(0.016, 0.073, gap);
  s.bump = tooth * select(0.84, 0.55, flag) + vec2f((dice - 0.5) * 0.064, (roll - 0.5) * 0.061) + face * bevel * 0.68 * near;
  let stock = clamp(roll * 0.4 + 0.27 * cloud + 0.33 * age, 0.0, 1.0); s.albedo = mix(vec3f(0.107, 0.115, 0.134), vec3f(0.304, 0.239, 0.171), stock);
  if (carved || painting) {
    s.albedo = mix(mix(vec3f(0.055, 0.062, 0.071), vec3f(0.206, 0.177, 0.147), stock), vec3f(0.079, 0.105, 0.115), smoothstep(0.25, 0.66, age) * 0.36); s.rough = mix(0.57, 0.23, polish); s.spec = (0.17 + 0.27 * polish) * (0.38 + 0.62 * joint);
    if (painting) {
      let band = floor(foot / 3.0) - 2.0 * floor(floor(foot / 3.0) * 0.5); let wash = ws_tex(m, $noise, uv * vec2f(2.0, 0.106) + vein.gb * 0.08, dx * vec2f(2.0, 0.106), dy * vec2f(2.0, 0.106)).a;
      s.albedo = mix(s.albedo * 0.77, mix(vec3f(0.038, 0.055, 0.125), vec3f(0.205, 0.074, 0.032), band), (1.0 - age) * 0.62) * (0.77 + 0.48 * wash); s.spec *= 0.31;
    }
    if (flag) {
      // The masons' mark on some flags, and a gilt line round the rest.
      let sx = abs(q.x); let sy = abs(q.y); var mark = max(under_stone_cut(length(q) - 0.109, 0.009, px), under_stone_cut(sx, 0.009, px) * step(sy, 0.26)); mark = max(mark, under_stone_cut(sx + sy - 0.216, 0.007, px) * step(sx, 0.118));
      s.reveal = 0.63 * max(step(0.72, dice) * mark * near * smoothstep(0.18, 0.58, age), 0.43 * under_stone_cut(gap - 0.07, 0.006, px) * smoothstep(0.51, 0.55, age) * near);
      s.albedo = mix(s.albedo, gilt, s.reveal * 0.82); s.spec += 0.39 * s.reveal; s.metal = mix(s.metal, vec3f(1.0, 0.59, 0.217), s.reveal); s.extra = vec3f(0.163, 0.08, 0.028) * s.reveal * (0.18 + 0.82 * ${GLASS});
    }
  } else if (flat && p.nrm.y > 0.0) { s.albedo = mix(s.albedo, vec3f(0.52, 0.382, 0.235), smoothstep(0.62, 0.81, cloud + chip * 0.097 + wear * 0.17) * 0.83); s.spec = 0.101 + 0.119 * polish; }
  s.albedo = mix(s.albedo * select(select(1.0, 0.91, kind == 7), 0.58, kind == 6), vec3f(0.37, 0.263, 0.18), wear * 0.45 * age); s.ao = mix((0.28 + 0.72 * joint) * (0.79 + 0.21 * smoothstep(0.035, 0.13, gap)), 1.0, smoothstep(0.19, 0.56, px));
  return under_stone_finish(p, s, across, up);
}`,
});

/**
 * All that isn't stone, in one shader, since a zone has room for only so many. 3 bronze, 8 wood, 9 gilt, 10 to 13 enamels, 14 hemp, 15 and 30 the
 * keepers' cloth, 31 blue dust; 4 signal glass, 16 to 28 the chimes in their voice's colour, 32 and up the grilles that daylight falls through.
 */
const worked = (voices: readonly (readonly number[])[]): Shader => wgsl({
  name: 'under_worked', textures: ['noise'], extra: ['aMat', 'aRay'],
  code: /* wgsl */ `${COMMON('under_worked', false)}
fn surface_under_worked(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {${BEGIN(true)}
  var s: under_worked_Made; s.metal = vec3f(1.0); s.extra = vec3f(0.0); s.reveal = 0.0; s.grain = clamp(1.0 + gritK * 0.85 + (spall.a - 0.5) * 0.71 + (vein.a - 0.5) * 0.69, 0.32, 1.46); s.rough = 0.62; s.spec = 0.08; s.ao = 1.0; s.bump = tooth; s.albedo = vec3f(0.056, 0.04, 0.032);
  if (kind == 4 || (kind >= 16 && kind <= 28) || kind >= 32) {
    let nn = p.nrm; let eye = p.view; let none = vec2f(0.0);
    if (kind == 4) {
      // Silvered facets over a darker core, whose bands move on ways of their own.
      let q = reflect(-eye, nn); let axis = vec2f(W.x * 0.78 - W.z * 0.622, W.y); let ax = vec2f(p.ddx_pos.x * 0.78 - p.ddx_pos.z * 0.622, p.ddx_pos.y); let ay = vec2f(p.ddy_pos.x * 0.78 - p.ddy_pos.z * 0.622, p.ddy_pos.y); let rim = pow(1.0 - clamp(dot(nn, eye), 0.0, 1.0), 2.0);
      let k = vec2f(1.13, 0.048); let curl = axis * k + q.xy * vec2f(0.086, 0.12); let ca = ws_tex(m, $noise, curl - vec2f(0.0, p.time * 0.014), ax * k, ay * k); let k2 = vec2f(0.617, 0.213); let inner = ws_tex(m, $noise, axis * k2 + q.xy * 0.24, ax * k2, ay * k2).b;
      let k3 = vec2f(5.7, 0.88); let line = ws_tex(m, $noise, curl * k3, ax * k * k3, ay * k * k3).a; let net = under_worked_cut(abs(ca.g - 0.63 + (inner - 0.5) * 0.38), 0.019, px * 0.54) * near; let stria = smoothstep(0.566, 0.811, line); let streak = clamp(ca.r * 0.37 + ca.b * 0.34 + inner * 0.34, 0.0, 1.0);
      let pulse = 0.86 + 0.14 * sin(p.time * 1.68 + W.y * 0.8); let path = pow(max(0.0, q.y * 0.52 + 0.48), 7.0); let core = 1.0 - smoothstep(0.15, 0.72, distance(W.xz, vec2f(${f(DAIS.x)}, ${f(DAIS.z)})));
      s.albedo = vec3f(0.033, 0.122, 0.115); s.extra = mix(vec3f(0.013, 0.056, 0.069), vec3f(0.084, 0.43, 0.42), streak * streak) * (0.71 + 1.33 * ${GLASS} * pulse) * (0.55 + 0.84 * rim + path * 1.3) + vec3f(0.43, 1.23, 1.21) * (0.25 * net + 0.17 * stria + 0.62 * rim + 0.37 * path) + vec3f(0.42, 1.52, 1.19) * core * (0.46 + 0.65 * streak + 0.62 * stria);
      s.spec = 0.72; s.rough = 0.184; s.bump = tooth * 0.19; return under_worked_finish(p, s, across, up);
    }
    let glow = array<vec3f, ${voices.length + N}>(${[...voices, ...apertures.map((a) => a.light)].map((c) => `vec3f(${c.map(f).join(', ')})`).join(', ')}); let c = glow[clamp(select(kind - 16, kind - ${32 - voices.length}, kind >= 32), 0, ${voices.length + N - 1})];
    if (kind >= 32) {
      // A grille: its points know where they lie on its disc.
      let q = p.extra.yz; let u = abs(fract((q.x * 0.76 + q.y * 0.44) * 3.57) - 0.5); let open = smoothstep(0.056, 0.126, u) * (1.0 - smoothstep(0.688, 0.786, length(q)));
      s.albedo = mix(vec3f(0.034, 0.026, 0.018), gilt, 0.195); s.spec = 0.52; s.rough = 0.62; s.bump = tooth * 0.25; s.extra = c * open * (0.94 + 0.35 * s.grain); return under_worked_finish(p, s, across, up);
    }
    s.albedo = mix(vec3f(0.005, 0.021, 0.031), c, 0.187); s.rough = 0.296; s.spec = 0.52; s.bump = tooth * 0.215; s.extra = c * (0.39 + 0.72 * 2.14) * (0.664 + 0.53 * polish); return under_worked_finish(p, s, across, up);
  }
  let chip = smoothstep(0.49, 0.71, spall.b + gritK * 0.32); let green = mix(vec3f(0.096, 0.124, 0.135), vec3f(0.085, 0.264, 0.24), spall.a);
  if (kind == 3 || kind == 9) {
    let bronze = kind == 3; let patina = smoothstep(0.38, 0.69, vein.g * 0.37 + spall.r * 0.63 + gritK * 0.23); let old = smoothstep(0.12, 0.97, patina + 0.24 * gritK) * select(0.56, 0.86, bronze);
    s.metal = mix(vec3f(1.0, 0.64, 0.3), vec3f(0.46, 0.8, 0.74), old); s.albedo = mix(gilt * select(1.04, 0.52, bronze), green, old); s.spec = mix(0.84, 1.3, polish) * (1.0 - old * 0.74); s.rough = 0.51 - 0.26 * polish; s.bump = tooth * 0.49; s.reveal = select(0.37, 0.15, bronze);
    if (W.z > 175.06 && W.y < -73.95) { let ruin = smoothstep(0.51, 0.76, spall.g + gritK * 0.27 + 0.06 * vein.g); s.spec *= 0.61 * (1.0 - 0.86 * ruin); s.albedo = mix(s.albedo * 0.72, green * 0.68, ruin); s.reveal *= 1.0 - ruin; }
  } else if (kind == 8) {
    s.albedo = mix(vec3f(0.134, 0.066, 0.035), vec3f(0.315, 0.16, 0.088), ws_tex(m, $noise, uv * vec2f(2.91, 0.275), dx * vec2f(2.91, 0.275), dy * vec2f(2.91, 0.275)).r);
  } else if (kind >= 10 && kind <= 13) {
    let enamel = array<vec3f, 4>(vec3f(0.031, 0.076, 0.198), vec3f(0.275, 0.084, 0.04), vec3f(0.023, 0.025, 0.03), vec3f(0.105, 0.261, 0.232)); let hollow = kind == 12;
    s.albedo = mix(enamel[kind - 10], vec3f(0.281, 0.209, 0.153), select(0.64, 0.064, hollow) * age * age); s.spec = select(0.13 + 0.17 * polish, 0.01, hollow); s.rough = 0.39;
  } else if (kind == 14) {
    s.albedo = mix(vec3f(0.24, 0.126, 0.058), vec3f(0.808, 0.591, 0.311), 0.42 + 0.19 * sin(W.y * 93.0 + (W.x + W.z) * 18.0 + gritK * 3.0) * near + 0.29 * polish); s.bump = tooth * 1.67; s.rough = 0.87;
  } else if (kind == 15 || kind == 30) {
    let lines = vec2f(W.x, W.y + 0.984 * W.z); let lint = clamp(0.5 + 0.21 * gritK + 0.26 * spall.r, 0.0, 1.0); s.bump = tooth * 0.67; s.rough = 0.91; s.spec = 0.026;
    if (kind == 15) {
      let rep = abs(fract(lines.x * 0.65) - 0.5); let pick = abs(fract(lines.y * 6.8) - 0.5) * 0.042; s.albedo = mix(mix(vec3f(0.066, 0.103, 0.164), vec3f(0.166, 0.261, 0.33), lint), vec3f(0.77, 0.127, 0.056), 1.0 - smoothstep(0.049, 0.059, abs(rep - 0.307)));
      s.albedo = mix(s.albedo, vec3f(0.84, 0.53, 0.277), max(1.0 - smoothstep(0.008, 0.021, abs(rep - 0.412)), 1.0 - smoothstep(0.009, 0.018, abs(rep - 0.305) - pick)));
    } else { s.albedo = vec3f(0.792, 0.603, 0.359) * (0.59 + 0.49 * lint) * (1.0 - 0.57 * step(0.444, abs(W.x - 33.0))); }
  } else if (kind == 31) { s.albedo = mix(vec3f(0.017, 0.105, 0.48), vec3f(0.016, 0.37, 0.89), polish); s.extra = vec3f(0.009, 0.117, 0.514) * (0.81 + gritK * 0.62) + vec3f(0.23, 0.49, 0.63) * chip; s.bump = tooth * 0.45; s.rough = 0.85; }
  return under_worked_finish(p, s, across, up);
}`,
});

export type Look = 'stone' | 'worked';
/** What a point's number means, and so which of the two shaders draws it. */
export const lookOf = (kind: number): Look => (kind <= 2 || (kind >= 5 && kind <= 7) ? 'stone' : 'worked');
export const undercroftLooks = (noise: Texture, voices: readonly (readonly number[])[]): Record<Look, SurfaceMaterial> => ({
  stone: surface(stone, { noise } as any, { name: 'under stone', side: 'double' }), worked: surface(worked(voices), { noise } as any, { name: 'under metal, cloth and glass', side: 'double' }),
});
