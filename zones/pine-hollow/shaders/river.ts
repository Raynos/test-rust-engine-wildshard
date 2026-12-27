// The surface of the river and the pond, from the room's src/world/water.ts.
import type { Texture } from 'three';
import { surface, wgsl, type Shader, type SurfaceMaterial } from '@engine2/sdk';
import { BREEZE } from './tree.ts';
import { NOISE } from './water.ts';

/** `extra` is the depth in metres and the way the water runs. The river mirrors a painted sky and treeline; the pond mirrors a picture of its own woods, and the
 *  dock and the torch on its shore. A pattern pushed by the stream for good gets squeezed into stripes, so two take turns, each set back while it can't be seen. */
const water: Shader = wgsl({
  name: 'pine_water', textures: ['shore'], params: { fallX: 0, fallZ: 0, fallWide: 6, torch: [0, 0, 0] }, extra: ['aWater'],
  code: /* wgsl */ `${NOISE('pine_water', true)}${BREEZE('pine_water')}
/** How steep the noise is at a place. Worked out, which takes four corners of one square; to feel for it takes three samples of four. */
fn pine_water_s(p: vec2f) -> vec2f {
  let i = floor(p); let f = p - i; let u = f * f * (3.0 - 2.0 * f); let v = 6.0 * f * (1.0 - f);
  let a = pine_water_h(i); let b = pine_water_h(i + vec2f(1.0, 0.0)); let c = pine_water_h(i + vec2f(0.0, 1.0)); let d = pine_water_h(i + vec2f(1.0, 1.0));
  return v * vec2f(mix(b - a, d - c, u.y), mix(c - a, d - b, u.x));
}
fn pine_water_push(p: vec2f, run: vec2f, t: f32) -> vec2f { let a = fract(t); let b = fract(t + 0.5); return mix(pine_water_s(p - a * run), pine_water_s(p - b * run + 12.3), abs(2.0 * a - 1.0)); }
fn pine_water_foam(p: vec2f, run: vec2f, t: f32) -> f32 { let a = fract(t); let b = fract(t + 0.5); return mix(pine_water_n(p - a * run), pine_water_n(p - b * run + 12.3), abs(2.0 * a - 1.0)); }
/** The pond's own woods, from a picture taken on it all the way round. The ray meets the sloping shore's tree line; the picture's height is the rise over the way there. */
fn pine_water_woods(m: MaterialRow, at: vec2f, r: vec3f, sky: vec3f, wide: f32) -> vec3f {
  let start = at - vec2f(-88.0, 168.0); let o = start * vec2f(0.78, 1.0); let dir = normalize(r.xz + 1e-6); let d = dir * vec2f(0.78, 1.0); let b = dot(o, d); let a = dot(d, d);
  let dist = max(0.0, (sqrt(max(0.0, b * b + a * (1936.0 - dot(o, o)))) - b) / a); let hit = start + dir * dist; let rise = r.y * dist / max(0.01, length(r.xz) * length(hit));
  let woods = ws_tex(m, $shore, vec2f(atan2(hit.y, hit.x) / 6.283185, clamp(rise / 0.67, 0.01, 0.98)), vec2f(wide / 6.283185, 0.0), vec2f(0.0, wide / 0.67)).rgb;
  return mix(woods * vec3f(0.75, 0.84, 0.9), sky, smoothstep(0.46, 0.66, rise));
}
/** A lamp on a post, mirrored: where the ray passes it closest, and how high it is there. */
fn pine_water_lamp(toward: vec2f, r: vec3f, high: f32, c: vec3f, glow: vec3f) -> vec3f {
  let along = dot(toward, r.xz) / max(dot(r.xz, r.xz), 0.0001); let off = length(toward - r.xz * along); let h = along * r.y; let lamp = length(vec2f(off, h - high));
  let post = step(0.0, h) * (1.0 - smoothstep(high - 0.14, high, h)) * (1.0 - smoothstep(0.04, 0.13, off));
  return mix(c, vec3f(0.012, 0.009, 0.006), 0.86 * post) + glow * (0.32 * exp(-lamp * 2.9) + 2.3 * exp(-lamp * 10.0));
}
/** One of the dock's two rows of piles. */
fn pine_water_piles(o: vec2f, dir: vec2f, side: f32) -> f32 {
  let k = max(0.0, (side - o.x) / select(dir.x, 0.00001, abs(dir.x) < 0.00001)); let z = clamp(floor((o.y + dir.y * k) / 3.4 + 0.5), 0.0, 4.0) * 3.4; let d = vec2f(side, z) - o;
  return 1.0 - smoothstep(0.09, 0.22, length(d - dir * clamp(dot(d, dir) / max(dot(dir, dir), 0.0001), 0.0, 1.05 + step(12.0, z) * 0.5)));
}
/** The dock, its two canoes and its lamp, each mirrored at its own height. */
fn pine_water_dock(at: vec2f, r: vec3f, c: vec3f) -> vec3f {
  let axis = normalize(vec2f(-23.0, 26.0)); let frame = mat2x2f(axis.y, axis.x, -axis.x, axis.y); let foot = frame * (at - vec2f(-65.0, 142.0)); let way = frame * r.xz; let rise = way / max(0.001, r.y);
  let deck = foot + rise * 0.48; let rim = min(abs(deck - vec2f(0.0, 6.5)) - vec2f(1.12, 7.5), abs(deck - vec2f(1.9, 12.8)) - vec2f(0.95, 1.7)); let boat = foot + rise * 0.185;
  let hull = min(length((boat - vec2f(-2.0, 10.5)) / vec2f(0.48, 2.36)), length((boat - vec2f(2.9, 6.5)) / vec2f(0.48, 2.36)));
  let dark = max(max(pine_water_piles(foot, rise, -1.05), pine_water_piles(foot, rise, 1.05)), max(1.0 - smoothstep(0.0, 0.28, max(rim.x, rim.y)), 1.0 - smoothstep(0.8, 1.3, hull)));
  return pine_water_lamp(vec2f(-1.05, 13.8) - foot, vec3f(way.x, r.y, way.y), 2.97, mix(c, vec3f(0.012, 0.009, 0.006), 0.9 * dark), vec3f(1.0, 0.45, 0.13));
}
fn surface_pine_water(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let deep = max(p.extra.x, 0.0); let fl = p.extra.yz; let speed = length(fl); let at = p.pos.xz; let t = p.time; let to = vec2f($fallX, $fallZ) - at; let far = length(to);
  let foot = max(length(p.ddx_pos.xz), length(p.ddy_pos.xz));
  // Small ripples travel across a slow swell. Each kind flattens out before it is finer than a pixel, or far water glitters.
  var lean = pine_water_push(at * 0.67 - vec2f(t * 0.31, 0.0), fl * 2.8, t * 0.23) * 0.6;
  if (foot < 0.55) { lean += pine_water_push(at * 1.9 + vec2f(-0.4, 0.16) * t, fl * 5.0, t * 0.32) * 0.52 * (1.0 - smoothstep(0.13, 0.55, foot)); }
  if (foot < 0.2) { lean += pine_water_s(at * vec2f(3.3, 5.6) - t * vec2f(0.55, 0.74)) * 0.32 * (1.0 - smoothstep(0.05, 0.2, foot)); }
  let gust = 0.35 + 1.3 * pine_water_n(at * 0.16 - vec2f(t * 0.18, 0.0)); let chop = smoothstep(0.11, 0.86, speed) + 0.55 * (1.0 - smoothstep($fallWide * 0.3, $fallWide * 2.2, far));
  lean *= ((0.019 + 0.015 * pine_water_breeze(p.pos, t)) * gust + 0.1 * chop) * mix(0.5, 1.0, smoothstep(0.0, 0.5, deep));
  let n = normalize(vec3f(-lean.x, 1.0, -lean.y));

  var r = reflect(-p.view, n); r.y = abs(r.y); let f = 0.03 + 0.97 * pow(clamp(1.0 - dot(n, p.view), 0.0, 1.0), 5.0);
  let sky = mix(vec3f(1.05, 0.9, 0.68), vec3f(0.3, 0.42, 0.6), pow(r.y, 0.55)); let lake = 1.0 - smoothstep(32.0, 43.0, length((at - vec2f(-88.0, 168.0)) * vec2f(0.78, 1.0))); var mirror = vec3f(0.0);
  if (lake < 1.0) {
    let az = atan2(r.z, r.x); let line = 0.36 + 0.34 * pine_water_n(vec2f(az * 5.0, 1.7)) + 0.1 * pine_water_n(vec2f(az * 23.0, 4.1));
    let gap = smoothstep(0.3, 0.75, pine_water_n(vec2f(az * 9.0, r.y * 13.0)));
    mirror = mix(mix(vec3f(0.009, 0.017, 0.014), vec3f(0.045, 0.07, 0.035), smoothstep(0.0, line, r.y)), sky * 0.62, smoothstep(line - 0.1, line + 0.26, r.y) * mix(0.3, 1.0, gap));
  }
  if (lake > 0.0) {
    var pond = pine_water_dock(at, r, pine_water_woods(m, at, r, sky, foot / max(p.dist, 1.0)));
    // The torch's flame, split into low orange lights by the ripples close to it.
    let flame = $torch.xz - at; let away = length(flame);
    if (away < 38.0) {
      let wave = dot(at, vec2f(0.51, 0.86)) * 61.0 - 4.6 * t; let ridge = 0.5 + 0.5 * sin(wave + 1.3 * sin(wave * 0.48 + t) + 35.0 * n.x); let band = mix(0.16, 0.97, smoothstep(0.26, 0.85, ridge));
      let gain = (1.0 - smoothstep(2.0, 7.0, away)) * (1.0 - smoothstep(0.35, 2.6, foot * 61.0)); let much = (1.0 - smoothstep(22.0, 38.0, away)) * (1.15 + 0.13 * sin(5.3 * t) + 0.08 * sin(8.53 * t));
      pond = pine_water_lamp(flame, normalize(r + vec3f(0.049 * gain * (ridge - 0.5), 0.028 * gain * (band - 0.5), 0.0)), $torch.y, pond, vec3f(0.91, 0.21, 0.024) * much * mix(0.84, band, gain));
    }
    mirror = mix(mirror, pond, lake);
  }
  let column = smoothstep(0.965, 0.998, dot(normalize(r.xz + 1e-4), to / max(far, 0.01))) * smoothstep(0.02, 0.16, r.y) * (1.0 - smoothstep(0.35, 0.95, r.y)) * (1.0 - smoothstep(12.0, 70.0, far));
  mirror = mix(mirror, vec3f(0.78, 0.85, 0.87), column * 0.85);

  var lace = (1.0 - smoothstep(0.06, 0.2, deep)) * smoothstep(0.0, 0.05, deep); var streak = smoothstep(0.35, 0.9, speed);
  if (lace > 0.0) { lace *= smoothstep(0.35, 0.75, pine_water_foam(at * 3.2, fl * 4.0, t * 0.32)); }
  if (streak > 0.0) { streak *= smoothstep(0.77, 0.96, pine_water_foam(at * 2.6, fl * 7.0, t * 0.5)); }
  // White under the fall, breaking up further out. The room pushes it outwards for good, which squeezes it in time; here two take turns.
  var churn = 1.0 - smoothstep($fallWide * 0.25, $fallWide * 1.5, far);
  if (churn > 0.0) {
    let push = to / max(far, 0.1) * -3.2; let a = fract(t * 0.25); let b = fract(t * 0.25 + 0.5);
    churn *= smoothstep(0.3, 0.62, mix(pine_water_f(at * 1.5 - push * a), pine_water_f(at * 1.5 - push * b + 12.3), abs(2.0 * a - 1.0)) + 0.55 * (1.0 - smoothstep(0.0, $fallWide * 0.7, far)));
  }
  // Seeds gather in the shallows.
  var pollen = (1.0 - smoothstep(0.02, 0.06, foot)) * (1.0 - smoothstep(0.15, 0.85, deep));
  if (pollen > 0.0) { pollen *= smoothstep(0.86, 0.98, pine_water_n(at * 48.0 + 0.23 * sin(t * 1.1))); }
  let foam = clamp(lace * (0.1 + speed) + streak * 0.5 + churn + pollen * 0.48, 0.0, 1.0);

  let bed = mix(vec3f(0.082, 0.069, 0.042), vec3f(0.004, 0.022, 0.024), smoothstep(0.0, 1.6, deep));
  let sunlit = dot(bed * z.sun_col.rgb, vec3f(0.33)) * max(dot(n, z.sun_dir.xyz), 0.0) * p.sun / 3.14159;
  var s: Surface;
  s.color = bed * (1.0 - f) * (1.0 - foam); s.nrm = n; s.rough = 0.07; s.metal = 0.0; s.lit = 0.0;
  s.glow = mirror * f * (1.0 - foam) + vec3f(0.85, 0.9, 0.9) * (0.35 + 0.65 * 6.0 * sunlit) * foam;
  s.alpha = max(max(mix(0.3, 0.93, smoothstep(0.0, 1.1, deep)), f), foam) * smoothstep(0.0, 0.044, deep);
  return s;
}`,
});
export interface Pond { shore: Texture; torch: [number, number, number] }
export const waterMaterial = (fall: { x: number; z: number; wide: number }, pond: Pond): SurfaceMaterial => surface(water, { fallX: fall.x, fallZ: fall.z, fallWide: fall.wide, ...pond }, { name: 'water', alpha: 'blend' });
