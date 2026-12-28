// The room's light at the zone's one hour, as numbers, and the noise lookups every shader here shares.
import '../src/cuts/browser.ts';
import { Color } from 'three';
import { MOOD as M } from '../src/hour.ts';
import { WIND_DIR } from '../src/room/world/zone.ts';

type Three = [number, number, number];
const ce = Math.cos(M.sunEl);
export const SUN_DIR: Three = [-Math.sin(M.sunAz) * ce, Math.sin(M.sunEl), -Math.cos(M.sunAz) * ce];
/** The room multiplies a colour by its sunlight with no 1/pi, so the engine's lamp is pi times this. */
export const SUN: Three = M.sun.map((v) => v * M.sunIntensity) as Three;
export const { zenith: ZENITH, horizon: HORIZON, fog: FOG, fogSun: FOG_SUN, ambSky: AMB_SKY, ambGround: AMB_GROUND } = M;
/** How much of the night there is, 0 to 1: a twentieth at dawn, none from noon to the golden afternoon. */
export const STARS = M.stars;
export const MOOD = M, WIND = { x: WIND_DIR[0], z: WIND_DIR[1], gust: M.wind };
export const f = (v: number): string => { const s = String(+v.toFixed(6)); return /[.e]/.test(s) ? s : `${s}.0`; };
export const v3 = (v: readonly number[]): string => `vec3f(${v.map(f).join(', ')})`;
/** A screen colour as linear light, for writing into a shader. */
export const hex = (c: number): string => v3(new Color(c).toArray());

/** Names for the light, inside a function. `sunC` is the room's sun, `ambient(n)` its light from around. */
export const LIGHT = (name: string): string => /* wgsl */ `
fn ${name}_amb(n: vec3f) -> vec3f { return mix(${v3(AMB_GROUND)}, ${v3(AMB_SKY)}, n.y * 0.5 + 0.5); }`;
export const SUNC = v3(SUN), SKYH = v3(HORIZON), SKYZ = v3(ZENITH), AMBS = v3(AMB_SKY);

/** Noise laid from three sides: the two that face it most, which is all the room's sharp blend shows. */
export const SIDES = (name: string): string => /* wgsl */ `
struct ${name}_Two { a: i32, b: i32, wa: f32, wb: f32 }
fn ${name}_two(n: vec3f, sharp: f32) -> ${name}_Two {
  let w = pow(abs(n), vec3f(sharp)); var t: ${name}_Two;
  if (w.x >= w.y && w.x >= w.z) { t.a = 0; t.b = select(2, 1, w.y >= w.z); } else if (w.y >= w.z) { t.a = 1; t.b = select(2, 0, w.x >= w.z); } else { t.a = 2; t.b = select(1, 0, w.x >= w.y); }
  t.wa = w[t.a] / (w[t.a] + w[t.b]); t.wb = 1.0 - t.wa; return t;
}
fn ${name}_flat(axis: i32, q: vec3f) -> vec2f { return select(select(q.xy, q.xz, axis == 1), q.zy, axis == 0); }`;
/** `name_tri(p, m, t, place, scale)`: one noise lookup laid that way. `lean` doesn't read a side without a share. It is for the rock, which fills the
 * screen: twenty small shaders have this piece too, and the zone's eight groups of shaders have little room for more steps in each. */
export const TRI = (name: string, lean = false): string => /* wgsl */ `${SIDES(name)}
fn ${name}_side(p: PixelIn, m: MaterialRow, axis: i32, q: vec3f, s: f32) -> vec4f { return ws_tex(m, $noise, ${name}_flat(axis, q) * s, ${name}_flat(axis, p.ddx_pos) * s, ${name}_flat(axis, p.ddy_pos) * s); }
fn ${name}_tri(p: PixelIn, m: MaterialRow, t: ${name}_Two, q: vec3f, s: f32) -> vec4f {
  let a = ${name}_side(p, m, t.a, q, s) * t.wa;${lean ? ' if (t.wb <= 0.0) { return a; }' : ''}
  return a + ${name}_side(p, m, t.b, q, s) * t.wb;
}`;
