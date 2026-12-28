// The giant tree's cut wood, from the room's src/world/heartwood.ts: rings, furrows, amber veins, and channels of sap across the crown floor.
import type { Texture } from 'three';
import { surface, wgsl, type Shader, type SurfaceMaterial } from '@engine2/sdk';

/** The point colour's red, green and blue say how much is bark, sap-stained wood and fungus; the rest is plain wood.
 *  `extra`: the mesher's own shade, the lamp light baked there, and 1 on a cut floor. */
const wood: Shader = wgsl({
  name: 'pine_heartwood', textures: ['woodA', 'woodN', 'barkA'], extra: ['aHeart'],
  params: { axis: [0, 0], arena: [0, 0], arenaY: 0, seedX: 0, seedY: 0, seedZ: 0 },
  code: /* wgsl */ `
fn pine_heartwood_h(a: vec3f) -> f32 { let p = fract(a * 0.3183099 + 0.1) * 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
fn pine_heartwood_n(x: vec3f) -> f32 {
  let i = floor(x); var f = fract(x); f = f * f * (3.0 - 2.0 * f); let e = vec2f(0.0, 1.0);
  return mix(mix(mix(pine_heartwood_h(i), pine_heartwood_h(i + e.yxx), f.x), mix(pine_heartwood_h(i + e.xyx), pine_heartwood_h(i + e.yyx), f.x), f.y),
             mix(mix(pine_heartwood_h(i + e.xxy), pine_heartwood_h(i + e.yxy), f.x), mix(pine_heartwood_h(i + e.xyy), pine_heartwood_h(i + e.yyy), f.x), f.y), f.z);
}
fn surface_pine_heartwood(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let n = p.nrm; let q = p.pos; var w = pow(abs(n), vec3f(4.0)); w /= w.x + w.y + w.z;
  let bark = p.col.r; let sap = p.col.g; let fungus = p.col.b; let plain = clamp(1.0 - bark - sap - fungus, 0.0, 1.0); let floor_ = p.extra.z; let third = vec3f(0.333);
  let t = q * 0.33; let dx = p.ddx_pos * 0.33; let dy = p.ddy_pos * 0.33; let pixel = length(p.ddx_pos) + length(p.ddy_pos);
  let lum = dot(ws_tex(m, $woodA, t.zy, dx.zy, dy.zy).rgb * w.x + ws_tex(m, $woodA, t.xz, dx.xz, dy.xz).rgb * w.y + ws_tex(m, $woodA, t.xy, dx.xy, dy.xy).rgb * w.z, third);
  // Warm red-brown, the grey picture pushed toward old resinous pine.
  var heart = mix(vec3f(0.2, 0.1, 0.06), vec3f(0.46, 0.3, 0.18), smoothstep(0.15, 0.75, lum)) * (0.75 + 0.5 * pine_heartwood_n(q * vec3f(0.6, 0.08, 0.6)));
  // Cut floors: growth rings round the trunk's heart, latewood darker, cracks running out. One ring in five runs with sap.
  let up = smoothstep(0.62, 0.9, n.y); let out = q.xz - $axis; let rr = length(out); let turn = atan2(out.y, out.x);
  // Six roots feed the seed's cradle and press the rings of its floor together where they lie.
  let root = q.xz - vec2f($seedX, $seedZ); let rs = length(root); let grad = pine_heartwood_n(q * 0.39 + vec3f(2.6, 7.1, 4.0));
  let foot = abs(sin((atan2(root.y, root.x) - 0.5 - 0.031 * (rs - 2.0)) * 3.0)) * rs / 3.0;
  let pad = up * (1.0 - smoothstep(1.0, 3.0, abs(q.y - $seedY + 1.85))) * smoothstep(1.6, 2.4, rs) * (1.0 - smoothstep(6.5, 9.0, rs)); let bed = pad * (1.0 - smoothstep(0.05, 0.72, foot));
  let ring = rr * 2.27 + pine_heartwood_n(q * 0.34) * 3.8 + pine_heartwood_n(q * 1.7) * 0.36 + bed * 1.38 + grad * 0.64;
  // How many rings a pixel spans; the shader can't ask for it.
  let ray = out / max(rr, 0.001); let span = 2.27 * (abs(dot(p.ddx_pos.xz, ray)) + abs(dot(p.ddy_pos.xz, ray))) + pixel * 0.7;
  let mask = (0.36 + 0.54 * smoothstep(0.32, 0.67, grad)) * (1.0 - 0.7 * bed); let seen = 1.0 - smoothstep(0.26, 0.93, span); let fifth = fract(ring * 0.2);
  let late = mix(0.148, 0.85 * smoothstep(0.7, 0.97, fract(ring)) + 0.5 * smoothstep(0.93, 1.0, fifth), seen) * mask;
  let sapRing = smoothstep(0.955, 0.975, fifth) * (1.0 - smoothstep(0.985, 1.0, fifth)) * smoothstep(0.33, 0.62, grad) * (1.0 - bed) * seen;
  let split = (1.0 - smoothstep(0.0, 0.035, abs(pine_heartwood_n(vec3f(turn * 9.0, rr * 0.08, 0.0)) - 0.5))) * smoothstep(0.55, 0.75, pine_heartwood_n(q * 0.21));
  let cut = mix(vec3f(0.2, 0.135, 0.09), vec3f(0.045, 0.028, 0.02), clamp(late, 0.0, 1.0)) * (0.45 + 1.1 * lum) * (1.0 - 0.6 * split) * (1.0 - 0.21 * smoothstep(0.6, 0.95, fract(ring * 3.0)) * (1.0 - smoothstep(0.07, 0.32, span))) * vec3f(0.67, 0.84, 0.96) * (0.57 + grad * 0.75);
  heart = mix(heart, cut, up * (0.55 + 0.45 * floor_));
  // Walls: long furrows up the grain, and close grain over them.
  if (up < 0.999) {
    let fur = pine_heartwood_n(vec3f(turn * max(rr, 3.0) * 0.85, q.y * 0.05, rr * 0.2)) * 0.7 + pine_heartwood_n(vec3f(turn * max(rr, 3.0) * 2.6, q.y * 0.11, 4.0)) * 0.3;
    let g = q * 1.4; let gx = p.ddx_pos * 1.4; let gy = p.ddy_pos * 1.4; let b = q * vec3f(0.22, 0.09, 0.22); let bx = p.ddx_pos * vec3f(0.22, 0.09, 0.22); let by = p.ddy_pos * vec3f(0.22, 0.09, 0.22);
    let grain = dot(ws_tex(m, $woodA, g.zy, gx.zy, gy.zy).rgb * w.x + ws_tex(m, $woodA, g.xz, gx.xz, gy.xz).rgb * w.y + ws_tex(m, $woodA, g.xy, gx.xy, gy.xy).rgb * w.z, third);
    let plate = dot(ws_tex(m, $barkA, b.zy, bx.zy, by.zy).rgb * w.x + ws_tex(m, $barkA, b.xz, bx.xz, by.xz).rgb * w.y + ws_tex(m, $barkA, b.xy, bx.xy, by.xy).rgb * w.z, third);
    heart *= mix(1.0, mix(0.2, 1.05, smoothstep(0.3, 0.62, fur)) * (0.75 + grain) * clamp(1.0 + 3.0 * (plate - 0.22), 0.45, 1.7), 1.0 - up);
  }
  var col = heart * (plain + vec3f(0.75, 0.45, 0.3) * sap);
  if (bark > 0.01) {
    let b = q * 0.25; let bx = p.ddx_pos * 0.25; let by = p.ddy_pos * 0.25;
    col += (ws_tex(m, $barkA, b.zy, bx.zy, by.zy).rgb * w.x + ws_tex(m, $barkA, b.xz, bx.xz, by.xz).rgb * w.y + ws_tex(m, $barkA, b.xy, bx.xy, by.xy).rgb * w.z) * vec3f(0.72, 0.6, 0.5) * bark;
  }
  let gill = 0.75 + 0.25 * sin(length(q.xz) * 40.0 + pine_heartwood_n(q * 3.0) * 6.0);
  col += mix(vec3f(0.86, 0.8, 0.66), vec3f(0.62, 0.55, 0.45) * gill, 1.0 - smoothstep(-0.5, 0.0, n.y)) * (0.85 + 0.3 * pine_heartwood_n(q * 2.0)) * fungus;
  // Drained wood has gone grey and dry. Under open sky the crown's wood is older and darker.
  let drained = smoothstep(0.6, 0.78, pine_heartwood_n(q * 0.045 + 3.0)) * (1.0 - fungus); let crown = smoothstep($arenaY - 4.0, $arenaY - 1.0, q.y);
  col = mix(col, dot(col, vec3f(0.3, 0.5, 0.2)) * vec3f(0.95, 0.92, 0.88), drained * 0.75) * mix(0.22, 1.0, p.extra.x) * mix(vec3f(1.0), vec3f(0.5, 0.36, 0.3), crown) * (1.0 - 0.78 * bed) * mix(vec3f(1.0), vec3f(0.77, 0.85, 0.96), up);
  // Amber veins: long cracks that follow the grain, with finer branches, pulsing down the trunk and stuttering where the wood is drained.
  let bend = pine_heartwood_n(q * 0.27); let vp = q * vec3f(0.5, 0.11, 0.5) + vec3f(bend, 0.0, pine_heartwood_n(q * 0.27 + 9.0)) * 1.4;
  let vn = abs(pine_heartwood_n(vp + 3.1) - 0.5); let vb = abs(pine_heartwood_n(vp * vec3f(2.6, 1.6, 2.6) + 5.0) - 0.5); let where_ = smoothstep(0.32, 0.58, pine_heartwood_n(q * 0.07 + 7.0));
  let veins = ((1.0 - smoothstep(0.0, 0.0055 + min(pixel * 0.45, 0.009), vn)) + 0.5 * (1.0 - smoothstep(0.0, 0.004 + min(pixel * 1.1, 0.008), vb)) * (1.0 - smoothstep(0.0, 0.06, vn))) * where_;
  let amount = (0.55 * plain + 1.4 * sap + 0.25 * bark + 0.35 * up) * (1.0 + 1.2 * smoothstep($arenaY - 3.0, $arenaY, q.y));
  let beat = (0.55 + 0.45 * sin(p.time * 1.3 + q.y * 0.35 + pine_heartwood_n(q * 0.1) * 4.0)) * mix(0.35, 1.0, 0.35 + 0.65 * smoothstep(-0.77, -0.31, sin(p.time * 3.7 + q.y * 0.19 + grad * 4.0) + 0.24 * sin(p.time * 6.3))) * (1.0 - 0.8 * drained) * amount;
  var glow = mix(vec3f(1.0, 0.36, 0.05), vec3f(1.0, 0.2, 0.02), up) * veins * beat * mix(1.2, 0.5, up) + col * vec3f(1.0, 0.5, 0.16) * (1.0 - smoothstep(0.0, 0.09, vn)) * where_ * beat * 0.9;
  glow += mix(vec3f(1.0, 0.24, 0.03), vec3f(1.0, 0.4, 0.06), crown) * (late * 0.04 + sapRing * mix(0.28, 1.5, crown)) * up * amount * (1.0 - 0.85 * crown);
  // A short pulse travels up the margin of each feeder root.
  if (pad > 0.0) { glow += vec3f(0.66, 0.26, 0.058) * pad * (1.0 - smoothstep(0.013, 0.051 + min(0.06, pixel), abs(foot - 0.265 - lum * 0.12))) * (0.11 + pow(0.5 + 0.5 * cos(rs * 1.38 + p.time * 1.15), 7.0) * 0.64) * smoothstep(0.16, 0.54, grad); }
  // The crown floor: wavy channels of sap, all running to the middle.
  if (crown > 0.0) {
    let d = q.xz - $arena; let ra = length(d); let ch = abs(fract(atan2(d.y, d.x) * 1.4324 + pine_heartwood_n(q * 0.18) * 0.5 + ra * 0.02) - 0.5);
    // How much a pixel spans round the bowl; the shader can't ask for it.
    let round_ = vec2f(-d.y, d.x) / max(ra * ra, 1.0); let wide = 1.4324 * (abs(dot(p.ddx_pos.xz, round_)) + abs(dot(p.ddy_pos.xz, round_))) + pixel * 0.03;
    let run = (1.0 - smoothstep(0.0, 0.035 + wide, ch)) * (1.0 - smoothstep(24.0, 27.0, ra)) * smoothstep(2.0, 5.0, ra) * up + (1.0 - smoothstep(0.0, 0.18, abs(ra - 5.0))) * up;
    glow += vec3f(1.0, 0.36, 0.05) * run * crown * (0.6 + 0.4 * sin(p.time * 1.1 - ra * 0.4)) * 1.9; col *= 1.0 - 0.5 * run * crown;
  }
  let k = 1.1 * (1.0 - fungus); let a = (ws_tex(m, $woodN, t.zy, dx.zy, dy.zy).xy * 2.0 - 1.0) * k; let b = (ws_tex(m, $woodN, t.xz, dx.xz, dy.xz).xy * 2.0 - 1.0) * k; let c = (ws_tex(m, $woodN, t.xy, dx.xy, dy.xy).xy * 2.0 - 1.0) * k;
  var bumped = normalize(vec3f(n.x, a.y + n.y, a.x + n.z) * w.x + vec3f(b.x + n.x, n.y, b.y + n.z) * w.y + vec3f(c.x + n.x, c.y + n.y, n.z) * w.z);
  // Below the crown the rings stand in relief, and a low light rakes them.
  if (up > 0.01 && crown < 1.0) {
    let slope = clamp((smoothstep(0.7, 0.97, fract(ring + 0.07)) - smoothstep(0.7, 0.97, fract(ring))) * 2.2 + (smoothstep(0.5, 0.95, fract(ring * 3.0 + 0.16)) - smoothstep(0.5, 0.95, fract(ring * 3.0))) * 0.65, -0.85, 0.85) * mask * seen * up * (1.0 - crown) * (0.55 + 0.45 * floor_);
    bumped = normalize(bumped + vec3f(ray.x, 0.0, ray.y) * slope);
  }
  // The seed in the hollow lights the wood round it.
  let to = vec3f($seedX, $seedY, $seedZ) - q; let far = length(to);
  if (far < 28.0) { glow += col * vec3f(1.0, 0.5, 0.15) * max(dot(bumped, to / max(far, 0.01)) + 0.12, 0.0) / (1.0 + far * far * 0.07) * (1.0 - smoothstep(16.0, 28.0, far)) * 1.13; }
  // The lamps' light, baked on the points: every lamp here has the same gold.
  let lamp = p.extra.y; let deep = clamp(1.0 - 3.2 * (1.0 - dot(bumped, n)), 0.25, 1.0);
  glow += col * mix(vec3f(1.08, 0.94, 0.76), vec3f(1.722, 0.907, 0.371), 0.45) * lamp * (lamp / (lamp + 0.6)) / (1.0 + lamp * 0.7) * 0.36 * deep * mix(1.0, 0.6, up);
  var s: Surface;
  s.color = col; s.nrm = bumped; s.alpha = 1.0; s.rough = mix(0.86, 0.32, sap) * mix(1.0, 0.7, fungus); s.metal = 0.0; s.lit = 0.0; s.glow = glow;
  return s;
}`,
});
export interface HeartPlan { woodA: Texture; woodN: Texture; barkA: Texture; axis: [number, number]; arena: [number, number]; arenaY: number; seed: [number, number, number] }
export const heartwoodMaterial = ({ seed, ...o }: HeartPlan): SurfaceMaterial => surface(wood, { ...o, seedX: seed[0], seedY: seed[1], seedZ: seed[2] }, { name: 'heartwood' });

/** Sap that shines by itself; the point colour is how bright a piece is. */
const sap: Shader = wgsl({
  name: 'pine_sap',
  code: /* wgsl */ `
fn surface_pine_sap(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let q = p.pos; let bright = p.col.g; let pool = step(bright, 0.2); let body = 1.0 - pool;
  let ripple = 0.78 + 0.22 * sin(q.x * 2.3 + p.time * 0.9 + sin(q.z * 1.7)) * sin(q.z * 2.1 - p.time * 0.6 + sin(q.x * 1.3));
  let swirl = 0.5 + 0.5 * sin(q.y * 5.0 + sin(q.x * 4.3 + p.time * 0.5) * 2.2 + sin(q.z * 4.7 - p.time * 0.37) * 2.2);
  var c = vec3f(0.95, 0.25, 0.022) * p.col.rgb * mix((0.75 + 0.25 * sin(p.time * 1.6 + q.y * 0.5 + q.x * 0.3)) * (0.45 + 0.65 * swirl), ripple, pool);
  c += vec3f(0.22, 0.08, 0.01) * swirl * swirl * swirl * body * bright;
  // A lit body, not a disc: redder where it turns away, hottest in the middle.
  let face = abs(dot(p.nrm, p.view)); c *= mix(vec3f(1.0), mix(vec3f(0.42, 0.2, 0.1), vec3f(1.15, 1.2, 1.5), face * face), body); c += vec3f(0.9, 0.42, 0.08) * pow(face, 4.0) * body * bright;
  var s: Surface;
  s.color = vec3f(0.0); s.nrm = p.nrm; s.alpha = 1.0; s.rough = 1.0; s.metal = 0.0; s.lit = 0.0; s.glow = c;
  return s;
}`,
});
export const sapMaterial = (): SurfaceMaterial => surface(sap, {}, { name: 'sap' });

/** The Heart-Seed: an amber shell, nearly brown where it turns from the eye, with slow bands of light inside it. Its middle is given, since the shader sees places in the zone. */
const seed: Shader = wgsl({
  name: 'pine_seed', params: { middle: [0, 0, 0] },
  code: /* wgsl */ `
fn surface_pine_seed(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let q = p.pos - $middle; let t = p.time; let fc = clamp(dot(p.nrm, p.view), 0.0, 1.0); let ang = atan2(q.z, q.x); let h = q.y;
  let seam = smoothstep(0.0, 0.085, abs(sin(ang * 3.5 + h * 0.45)));
  let b1 = sin(h * 3.6 + sin(ang * 2.0 + t * 0.22) * 1.9 + sin(q.x * 2.3 - t * 0.17) * 1.4); let b2 = sin(h * 8.0 - ang * 3.0 + sin(q.z * 3.1 + t * 0.27) * 2.1);
  let bands = pow(0.5 + 0.5 * b1, 6.0) * 0.85 + pow(0.5 + 0.5 * b2, 10.0) * 0.5; let pulse = 0.86 + 0.14 * sin(t * 1.15);
  var c = mix(vec3f(0.13, 0.018, 0.003), vec3f(0.85, 0.15, 0.01), smoothstep(0.1, 0.95, fc));
  c = mix(c, vec3f(1.5, 0.42, 0.045), pow(fc, 7.0) * 0.6 * pulse) + vec3f(1.3, 0.36, 0.035) * bands * (0.15 + 0.85 * fc) * pulse;
  // The shell is split by fine dark cracks, with resin shining along a few of them.
  let crack = pow(max(0.0, sin(14.0 * ang + 2.2 * sin(3.0 * h + 5.0 * ang) + h * 8.0)), 14.0) * smoothstep(-0.45, 0.87, cos(7.0 * ang + h * 4.0));
  c = c * mix(0.14, 1.0, seam) * (0.77 - 0.46 * crack) + vec3f(1.46, 0.8, 0.29) * smoothstep(0.96, 1.0, sin(ang * 7.0 + h * 0.9 + 0.86)) * bands * pulse;
  c *= (0.5 + 0.5 * smoothstep(-1.15, -0.15, h)); c += vec3f(0.8, 0.16, 0.012) * pow(1.0 - fc, 3.0) * 0.4;
  var s: Surface;
  s.color = c * 0.4; s.nrm = p.nrm; s.alpha = 1.0; s.rough = 1.0; s.metal = 0.0; s.lit = 1.0; s.glow = vec3f(0.0);
  return s;
}`,
});
export const seedMaterial = (middle: [number, number, number]): SurfaceMaterial => surface(seed, { middle }, { name: 'heart seed' });
