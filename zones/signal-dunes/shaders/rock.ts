// Bedded sandstone: the mesas, arches, ranges, boulders and the Sleeper, from the room's src/world/rocks.ts and src/render/sandstone.ts.
import type { Color, Texture } from 'three';
import { surface, wgsl, type Shader, type SurfaceMaterial } from '@engine2/sdk';
import { AMBS, LIGHT, SUNC, TRI } from './common.ts';

/** Place and normal in the frame of a stone that carries its beds with it. */
const TURNED = (nrm: string): string => `let c = cos($yaw); let s0 = sin($yaw); let rel = p.pos - vec3f($atX, $atY, $atZ); let up = ${nrm};
  let tp = vec3f(c * rel.x - s0 * rel.z, rel.y, s0 * rel.x + c * rel.z); let n = vec3f(c * up.x - s0 * up.z, up.y, s0 * up.x + c * up.z);`;

/** What the beds and joints do far away, where only the colours at the points are known. The place is bent as below, or the cracks would move where the one takes over from the other. */
const FAR = (name: string, own: boolean): string => /* wgsl */ `
fn far_${name}(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Far {
  ${own ? TURNED('p.nrm') : 'let n = p.nrm; let tp = p.pos;'} let t = ${name}_two(n, 5.0); let steep = 1.0 - abs(n.y); let on = smoothstep(0.18, 0.42, steep);
  let nLo = ${name}_tri(p, m, t, tp, 0.017); let nMid = ${name}_tri(p, m, t, tp, 0.066);
  ${own ? 'let st = $strata;' : 'let red = tp.x > 100.0 && tp.z < 125.0 && (tp.z > -140.0 || tp.x > 249.0); let st = select(1.2, 1.0, red);'}
  let sy = (tp.y + dot(tp.xz, vec2f(0.034, 0.019)) + (nMid.b - 0.5) * 0.71 + (${name}_n(p, m, tp.xz * 0.021, p.ddx_pos.xz * 0.021, p.ddy_pos.xz * 0.021).r - 0.5) * 3.6) * st;
  let bed = vec3f(tp.x, sy, tp.z); let vein = (nLo.rgb - 0.5) * vec3f(6.67, 1.84, 5.03) + (nMid.brg - 0.5) * vec3f(0.91, 0.25, 0.75);
  let s1 = vec3f(0.024, 0.030, 0.024); let s2 = vec3f(0.083, 0.106, 0.083);
  let main = ${name}_bed(p, m, t, n, (bed + vein) * s1, s1); let chip = ${name}_bed(p, m, t, n, (bed + vein * 0.34) * s2 + 0.37, s2);
  let lichen = 0.97 + (mix(main.tone.y, chip.tone.y, 0.42) - 0.5) * 1.32 + (chip.tone.y - 0.54) * 0.51; let cavity = clamp(main.tone.x * 0.78 + chip.tone.x * 0.41 - 0.17, 0.06, 1.0);
  // The points hold next to nothing of the beds' colour and the dark streaks, so both are here, over their mean. This is 1 on average.
  let ux = vec2f(p.ddx_pos.y, 0.0) * st; let uy = vec2f(p.ddy_pos.y, 0.0) * st;
  let band = smoothstep(0.245, 0.754, 0.55 * ${name}_n(p, m, vec2f(sy * 0.018, 0.31), ux * 0.018, uy * 0.018).r + 0.45 * ${name}_n(p, m, vec2f(sy * 0.074, 0.57), ux * 0.074, uy * 0.074).g + 0.29 * (nMid.r - 0.5) + 0.19 * (nLo.g - 0.5));
  let ds = vec2f(0.17, 0.011); let side = select(2, 0, abs(n.x) > abs(n.z)); let run = smoothstep(0.53, 0.82, ${name}_n(p, m, ${name}_flat(side, tp) * ds, ${name}_flat(side, p.ddx_pos) * ds, ${name}_flat(side, p.ddy_pos) * ds).a + (nMid.a - 0.5) * 0.26) * steep;
  let paint = mix(${own ? 'vec3f(0.617, 0.637, 0.704), vec3f(2.87, 2.783, 2.472)' : 'select(vec3f(0.813, 0.794, 0.781), vec3f(0.73, 0.704, 0.752), red), select(vec3f(1.911, 2.016, 2.086), vec3f(2.321, 2.458, 2.211), red)'}, band) * (vec3f(1.028, 1.025, 1.019) - run * vec3f(0.617, 0.543, 0.408));
  // Far away a joint is narrower than a pixel and the light in it is lost: the cracks and the bend get deeper with the pixel's size.
  let more = min(1.9 + 4.0 * min(length(p.ddx_pos), length(p.ddy_pos)), 4.0);
  let dark = paint * (max(0.25, lichen) / 1.07 * pow((0.49 + 0.62 * cavity) * (0.42 + 0.72 * smoothstep(0.21, 0.91, cavity)) / 1.2, more));
  let bend = (main.slope * 0.94 + chip.slope * 0.64) * ((0.48 + 0.42 * steep) * on * more);
  return Far(${own ? 'vec3f(c * bend.x + s0 * bend.z, bend.y, c * bend.z - s0 * bend.x)' : 'bend'}, mix(vec3f(1.0), dark, on), 0.75);
}`;

/**
 * A zone has two such looks. The Sleeper has one, and all other rock the other: only the height of the beds tells the red rock from the tan, and
 * nearly all of the red stands in one block in the east. There and on the cut face south of it the look takes its beds, elsewhere the tan's.
 */
const KEPT: Record<number, string> = { 1: 'rock', 1.2: 'rock' };

/** `own` stone carries its beds with it, as the Sleeper's do: its extra numbers are where its texture lies, less where it stands. */
const make = (name: string, own: boolean, toll = false): Shader => wgsl({
  name, matt: { far: 1.1875 }, params: { dark: '#70503f', light: '#be906b', dust: '#d19e70', strata: 1, dustAmount: 0.8, facet: 0.22, ...(own ? { atX: 0, atY: 0, atZ: 0, yaw: 0 } : {}) }, textures: ['noise', 'beds', ...(toll ? ['toll'] : [])], extra: own ? ['aOff', 'aDust'] : ['aDust', 'aHollow'],
  code: /* wgsl */ `${LIGHT(name)}${TRI(name, true)}${FAR(name, own)}
fn ${name}_n(p: PixelIn, m: MaterialRow, uv: vec2f, dx: vec2f, dy: vec2f) -> vec4f { return ws_tex(m, $noise, uv, dx, dy); }
fn ${name}_slope(axis: i32, t: vec2f) -> vec3f { return select(select(vec3f(t.x, t.y, 0.0), vec3f(t.x, 0.0, t.y), axis == 1), vec3f(0.0, t.y, t.x), axis == 0); }
struct ${name}_Bed { slope: vec3f, tone: vec2f }
fn ${name}_bed(p: PixelIn, m: MaterialRow, t: ${name}_Two, n: vec3f, q: vec3f, s: vec3f) -> ${name}_Bed {
  let push = array<vec2f, 3>(vec2f(0.0), vec2f(0.27, 0.45), vec2f(0.17, 0.0)); let dx = p.ddx_pos * s; let dy = p.ddy_pos * s;
  let a = ws_tex(m, $beds, ${name}_flat(t.a, q) + push[t.a], ${name}_flat(t.a, dx), ${name}_flat(t.a, dy)); var b = vec4f(0.5); if (t.wb > 0.0) { b = ws_tex(m, $beds, ${name}_flat(t.b, q) + push[t.b], ${name}_flat(t.b, dx), ${name}_flat(t.b, dy)); }
  var o: ${name}_Bed; let g = (${name}_slope(t.a, a.rg - 0.5) * t.wa + ${name}_slope(t.b, b.rg - 0.5) * t.wb) * 4.24; o.slope = g - n * dot(n, g); o.tone = a.ba * t.wa + b.ba * t.wb; return o;
}
fn surface_${name}(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let wp = p.pos; let SUNC = ${SUNC}; let L = z.sun_dir.xyz; let V = p.view; let Ns = p.nrm; ${own ? 'let hollow = vec2f(0.0); let worn = p.extra.w;' : 'let hollow = p.extra.yz; let worn = p.extra.x;'}
  var face = cross(p.ddx_pos, p.ddy_pos); face = select(Ns, face / max(length(face), 1e-12), dot(face, face) > 1e-18); face *= select(-1.0, 1.0, dot(face, Ns) >= 0.0);
  let N = normalize(mix(Ns, face, $facet * smoothstep(0.25, 0.7, 1.0 - abs(Ns.y)) * (1.0 - worn)));
  ${own ? `let c = cos($yaw); let s0 = sin($yaw); let rel = wp - vec3f($atX, $atY, $atZ);
  let tp = vec3f(c * rel.x - s0 * rel.z, rel.y, s0 * rel.x + c * rel.z) + p.extra.xyz; let NT = vec3f(c * Ns.x - s0 * Ns.z, Ns.y, s0 * Ns.x + c * Ns.z);` : 'let tp = wp; let NT = Ns;'}
  let t = ${name}_two(NT, 5.0); let near = 1.0 - smoothstep(24.0, 118.0, p.dist); let steep = 1.0 - abs(NT.y);
  let nLo = ${name}_tri(p, m, t, tp, 0.017); let nMid = ${name}_tri(p, m, t, tp, 0.066);
  // What only tints, and doesn't move the beds, does without a side that has less than a fiftieth of the look; and from 300 m on the finest noise is one even tone.
  var u = t; if (t.wb < 0.02) { u.wa = 1.0; u.wb = 0.0; }
  let nHi = ${name}_tri(p, m, u, tp, 0.47); var nFine = vec4f(0.499, 0.476, 0.506, 0.475); if (p.dist < 300.0) { nFine = ${name}_tri(p, m, u, tp, 2.71); }
  // The same dipping bed runs on round a corner; the small faults stop and start.
  let sy = (tp.y + dot(tp.xz, vec2f(0.034, 0.019)) + (nMid.b - 0.5) * 0.71 + (${name}_n(p, m, tp.xz * 0.021, p.ddx_pos.xz * 0.021, p.ddy_pos.xz * 0.021).r - 0.5) * 3.6) * $strata;
  let ux = vec2f(p.ddx_pos.y, 0.0) * $strata; let uy = vec2f(p.ddy_pos.y, 0.0) * $strata; let b1 = ${name}_n(p, m, vec2f(sy * 0.018, 0.31), ux * 0.018, uy * 0.018).r; let b2 = ${name}_n(p, m, vec2f(sy * 0.074, 0.57), ux * 0.074, uy * 0.074).g;
  let bed = vec3f(tp.x, sy, tp.z); let vein = (nLo.rgb - 0.5) * vec3f(6.67, 1.84, 5.03) + (nMid.brg - 0.5) * vec3f(0.91, 0.25, 0.75);
  let s1 = vec3f(0.024, 0.030, 0.024); let s2 = vec3f(0.083, 0.106, 0.083); let s3 = vec3f(0.419, 0.37, 0.419);
  let main = ${name}_bed(p, m, u, NT, (bed + vein) * s1, s1); let chip = ${name}_bed(p, m, u, NT, (bed + vein * 0.34) * s2 + 0.37, s2); let grit = ${name}_bed(p, m, u, NT, (bed + (nMid.gbr - 0.5) * 0.24) * s3 + 0.74, s3);
  var a = mix($dark, $light, smoothstep(0.245, 0.754, 0.55 * b1 + 0.45 * b2 + 0.29 * (nMid.r - 0.5) + 0.19 * (nLo.g - 0.5)));
  let mineral = mix(main.tone, chip.tone, 0.42); let lichen = 0.97 + (mineral.y - 0.5) * 1.32 + (chip.tone.y - 0.54) * 0.51 + (grit.tone.y - 0.55) * 0.59 * near + (nHi.g - 0.5) * 0.27;
  let ds = vec2f(0.17, 0.011); let side = select(2, 0, abs(NT.x) > abs(NT.z)); let run = ${name}_n(p, m, ${name}_flat(side, tp) * ds, ${name}_flat(side, p.ddx_pos) * ds, ${name}_flat(side, p.ddy_pos) * ds).a;
  a = mix(a, a * vec3f(0.4, 0.47, 0.6), smoothstep(0.53, 0.82, run + (nMid.a - 0.5) * 0.26) * steep); a *= max(0.25, lichen) * (1.0 + (nFine.b - 0.5) * 0.39 * near);
  let cavity = clamp(main.tone.x * 0.78 + chip.tone.x * 0.41 + 0.21 * grit.tone.x - 0.29, 0.06, 1.0); let raised = clamp(0.11 + (main.tone.y + chip.tone.y - 1.0) * 0.68, 0.0, 0.73);
  var detail = main.slope * 0.94 + chip.slope * 0.64 + grit.slope * (0.21 + 0.32 * near) + (nFine.bgr - 0.5) * near * 0.32; ${own ? 'detail = vec3f(c * detail.x + s0 * detail.z, detail.y, c * detail.z - s0 * detail.x);' : ''}
  var Nd = normalize(N - detail * (0.48 + 0.42 * steep));
${toll ? `  // The raiders' toll painted on both walls of the Red Gate. The pigment fades across relief and drifts with the bed.
  let west = wp.z > -2.0; var panel = select(vec2f(wp.x - 198.04, wp.y + 1.49), vec2f(183.0 - wp.x, wp.y - 2.47), west) + 0.097 * (nHi.rg - 0.5) + 0.034 * (nFine.rg - 0.5) + 0.023 * (grit.tone.y - 0.5);
  let gu = panel / vec2f(7.2, 4.32) + 0.5; if (abs(wp.z + 2.0) < 9.8 && max(abs(gu.x - 0.5), abs(gu.y - 0.5)) < 0.5) {
    let gs = vec2f(0.5, 1.0) / vec2f(7.2, 4.32); let paint = ws_tex(m, $toll, vec2f((gu.x + select(1.0, 0.0, west)) * 0.5, gu.y), p.ddx_pos.xy * gs, p.ddy_pos.xy * gs);
    let wash = smoothstep(0.38, 0.63, grit.tone.y * 0.26 + nFine.r * 0.39 + nHi.g * 0.34 + nMid.r * 0.14); let hold = smoothstep(0.12, 0.59, abs(N.z)) * mix(0.18, 1.0, cavity) * (1.0 - smoothstep(0.5, 0.88, abs(N.y)));
    a = mix(a, paint.rgb * (0.43 + 0.34 * lichen + 0.11 * nFine.b), paint.a * (0.16 + 0.79 * wash) * hold * (0.47 + 0.53 * smoothstep(0.33, 0.54, chip.tone.y * 0.64 + main.tone.y * 0.29 + 0.18 * nMid.g)));
  }
` : ''}  // Sand lies in the pockets and at the toe.
  var dustK = smoothstep(0.64, 0.97, N.y + (nMid.b - 0.5) * 0.39 + (nHi.g - 0.5) * 0.26 - raised * 0.22) * $dustAmount; dustK = max(dustK, smoothstep(0.36, 0.69, worn + (nMid.r - 0.5) * 0.41 + (nHi.b - 0.5) * 0.38 + (nFine.r - 0.5) * 0.14));
  var dustC = $dust * (0.71 + nHi.r * 0.34 + nFine.g * 0.19); dustC = mix(dustC, $dark * 0.81, smoothstep(0.66, 0.76, nFine.a) * smoothstep(0.45, 0.6, nHi.a) * 0.7 * near);
  let na = smoothstep(vec3f(17.0, 7.0, -2.82), vec3f(38.0, 16.0, 1.1), vec3f(abs(wp.x - 190.0), abs(wp.z + 2.0), wp.y)); let narrows = (1.0 - na.x) * (1.0 - na.y) * (1.0 - na.z);
  let gravel = clamp(0.70 * (grit.tone.y - 0.5) + 0.42 * (nMid.r - 0.5) + 0.36 * (nHi.b - 0.5) + 0.42 * (nFine.g - 0.5), -0.42, 0.51); dustC = mix(dustC, vec3f(0.254, 0.114, 0.061) * (0.92 + gravel) * (0.57 + 0.54 * cavity), narrows);
  a = mix(a, dustC, dustK); Nd = normalize(mix(Nd, N, dustK * (0.74 - 0.49 * narrows)));
  // The room darkens sun and sky in a joint by different amounts; the engine lights one colour, so it gets the smaller and the rest is added here.
  let slab = 1.0 - 0.46 * hollow.x; let occ = mix(cavity, 0.93, dustK) * mix(1.0, slab, 0.47); a *= 1.0 + hollow.y * 0.28;
  let whole = 0.49 + 0.62 * occ; let sunK = (0.42 + 0.72 * smoothstep(0.21, 0.91, occ)) * whole * smoothstep(-0.36, 0.14, dot(N, L)); let skyK = (occ * 0.88 + 0.16) * slab * whole;
  let sh = p.sun; let ndv = clamp(dot(Nd, V), 0.0, 1.0); let fres = pow(1.0 - ndv, 4.0); let back = max(dot(-V, L), 0.0);
  // Far away, where the points are painted: on a side turned away from the sun there is no sun to be added, so the colour takes all of the sky there.
  // With the smaller of the two it came out nearly black with a strong glow, and a painted point, which has 6 bits a colour, then turned mauve or olive.
  // From close by the smaller one is the room's own: the sum would be darker there, with bright lines in the cracks.
  // The sum misses a little of the room's warmth there, which the colour adds below.
  let turned = smoothstep(60.0, 200.0, p.dist) * (1.0 - smoothstep(-0.15, 0.0, max(dot(N, L), dot(Nd, L)))); let both = mix(min(skyK, sunK), skyK, turned); var g = a * ${name}_amb(Nd) * (skyK - both) + a * SUNC * max(dot(Nd, L), 0.0) * sh * (sunK - both) + a * SUNC * vec3f(0.59, 0.30, 0.14) * 0.075 * (1.0 - N.y * 0.4) * slab * whole;
  g += SUNC * pow(max(dot(Nd, normalize(L + V)), 0.0), 32.0) * 0.084 * sh * occ * (1.0 - dustK) + a * SUNC * fres * (0.044 + 0.37 * back * back) * (0.13 + 0.87 * sh) * occ + a * ${AMBS} * fres * 0.19 * occ;
  var s: Surface; s.color = a * both * mix(vec3f(1.0), vec3f(1.2, 1.05, 1.0), turned); s.alpha = 1.0; s.nrm = Nd; s.rough = 1.0; s.glow = g; s.metal = 0.0; s.lit = 0.0; return s;
}`,
});
export const rock = make('dunes_rock', false), stone = make('dunes_sleeper', true), painted = make('dunes_toll', false, true);
export interface RockSettings { dark: Color; light: Color; dust: Color; strata: number; dustAmount: number; facet: number }
export const rockMaterial = (name: string, s: RockSettings, maps: { noise: Texture; beds: Texture }, double: boolean, own?: { atX: number; atY: number; atZ: number; yaw: number; kept: boolean }, toll?: Texture): SurfaceMaterial => {
  const { kept, ...stands } = own ?? {}, look = own ? (kept ? 'sleeper' : undefined) : KEPT[s.strata];
  return surface(own ? stone : toll ? painted : rock, { ...s, noise: maps.noise, beds: maps.beds, ...stands, ...(toll ? { toll } : {}) } as any, { name, ...(double ? { side: 'double' as const } : {}), ...(look ? { far: { look, turns: { noise: 0.017, beds: 0.024 } } } : {}) });
};
