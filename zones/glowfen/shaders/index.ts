// Glowfen's own shaders, written straight in WGSL until packages/shader is ready. The live zone's are in
// shard-glowfen/src/generators/sky.ts (the sky) and the live engine's reflectingWater.ts and sceneSurface.ts (water, motes).
import * as THREE from 'three';
import { linear, wgsl } from '@engine2/sdk';

/** Where the moon sits: low in the north-west, over the shrine. */
export const MOON_DIRECTION = new THREE.Vector3(-0.4, 0.35, -1).normalize();
export const SKY = { top: '#050816', mid: '#1b2a4a', bottom: '#0a1220', moon: '#9fb8ff' };

const v3 = (c: readonly number[]): string => `vec3f(${c.map((v) => v.toFixed(7)).join(', ')})`;
/** The night sky in direction d: an ink top, a blue band at the horizon, and the moon with its halo. */
const nightSky = `
fn fen_sky_night(d: vec3f) -> vec3f {
  let above = mix(${v3(linear(SKY.mid))}, ${v3(linear(SKY.top))}, pow(smoothstep(0.0, 1.0, max(d.y, 0.0)), 0.45));
  let below = mix(${v3(linear(SKY.mid))}, ${v3(linear(SKY.bottom))}, 1.0 - smoothstep(-0.2, 0.0, d.y));
  let md = max(dot(d, ${v3(MOON_DIRECTION.toArray())}), 0.0);
  let moon = ${v3(linear(SKY.moon))};
  return mix(below, above, smoothstep(-0.001, 0.001, d.y)) + moon * pow(md, 80.0) * 0.25 + moon * smoothstep(0.9993, 0.9995, md) * 1.6;
}`;

export const sky = wgsl({
  name: 'fen_sky',
  code: `${nightSky}
fn surface_fen_sky(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  return Surface(fen_sky_night(normalize(p.nrm)), 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 1.0);
}`,
});

/** Still, dark water: more mirror towards the horizon, with a faint ripple. */
export const water = wgsl({
  name: 'fen_water',
  params: { tint: '#2a5f66', cast: [0.82, 0.78, 0.86], fresnel: [0.35, 3], ripple: [3, 0.0022, 1] },
  code: `
fn surface_fen_water(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let ripple = $ripple;
  let w = p.pos.xz * ripple.x;
  let t = p.time * ripple.z;
  let push = vec2f(sin(w.x * 1.03 + t * 1.3) + sin(w.y * 0.77 - t * 0.9), cos(w.y * 1.23 + t * 1.1) + sin(w.x * 0.57 + w.y * 0.7 + t)) * ripple.y;
  let seen = ws_screen(p, push) * $cast;
  let edge = $fresnel.x + (1.0 - $fresnel.x) * pow(1.0 - clamp(p.view.y, 0.0, 1.0), $fresnel.y);
  return Surface(mix($tint, seen, edge), 1.0, vec3f(0.0, 1.0, 0.0), 0.08, vec3f(0.0), 0.0, 1.0);
}`,
});

/** Bark and leaves of the travel version: matt, with the light of the caps below, which `parts/fen.ts` puts into the points' colours. */
export const tree = wgsl({
  name: 'fen_tree',
  params: { colour: '#1f3d2a', rough: 0.85 },
  code: `
fn surface_fen_tree(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  return Surface($colour, 1.0, p.nrm, $rough, p.col.rgb, 0.0, 0.0);
}`,
});

/** What glows, in the travel version: the low mist doesn't hide it, only the thin haze that lies over the whole zone. */
export const glowing = wgsl({
  name: 'fen_glowing',
  params: { colour: '#3ff2e0', light: '#3ff2e0', bright: 1, rough: 0.4, haze: '#14243a', thick: 0.003 },
  code: `
fn surface_fen_glowing(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let depth = $thick * p.air;
  let clear = exp(-depth * depth);
  return Surface($colour * clear, 1.0, p.nrm, $rough, mix($haze, $light * $bright, clear), 0.0, 0.0);
}`,
});

/** A mote is a square that turns to the eye, with the room's soft round dot on it: white in the middle, 0.6 at a third of the way out, nothing at the rim. */
const dot = (name: string): string => `
fn ${name}_open(v: VertexIn, at: vec3f, size: f32) -> vec3f {
  let to = normalize(v.eye - v.origin - at);
  let side = normalize(vec3f(to.z, 0.0, -to.x) + vec3f(1e-5, 0.0, 0.0));
  let q = v.uv * 2.0 - 1.0;
  return v.origin + at + (side * q.x + cross(to, side) * q.y) * size - v.pos;
}
fn ${name}_soft(uv: vec2f) -> f32 {
  let r = min(length(uv * 2.0 - 1.0), 1.0);
  return select(0.6 * (1.0 - r) / 0.7, 1.0 - r * 0.4 / 0.3, r < 0.3);
}`;

/** Fireflies: each wanders round its own spot. */
export const drift = wgsl({
  name: 'fen_drift',
  params: { colour: '#c6ff6a', opacity: 0.9, rate: 0.3, radius: 0.8, size: 0.0635 },
  maxOffset: 1.5,
  code: `${dot('fen_drift')}
fn move_fen_drift(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let t = v.time * $rate;
  return fen_drift_open(v, vec3f(sin(t + v.seed * 6.2831853), 0.42 * sin(t * 2.3 + v.seed * 12.5), cos(t * 0.83 + v.seed * 6.2831853)) * $radius, $size);
}
fn surface_fen_drift(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  return Surface($colour, $opacity * fen_drift_soft(p.uv), p.view, 1.0, vec3f(0.0), 0.0, 1.0);
}`,
});

/** Spores: each climbs out of the trees, spreads and fades, then starts again. Offsets are from the middle of the climb. */
export const rise = wgsl({
  name: 'fen_rise',
  params: { colour: '#6af0ff', opacity: 0.5, rate: 0.1, height: 3, spread: 1, size: 0.0866 },
  maxOffset: 1.96,
  code: `${dot('fen_rise')}
fn fen_rise_part(seed: f32, time: f32, rate: f32) -> f32 { return fract(seed * 7.0 + time * rate); }
fn move_fen_rise(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let k = fen_rise_part(v.seed, v.time, $rate);
  let turn = v.seed * 40.0;
  // (a point may move 2 m at most, so it closes over the last eighth of the climb, where nothing of it is seen any more)
  return fen_rise_open(v, vec3f(cos(turn) * $spread * k, $height * (k - 0.5), sin(turn) * $spread * k), $size * min(1.0, (1.0 - k) * 8.0));
}
fn surface_fen_rise(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let fade = (1.0 - fen_rise_part(p.seed, p.time, $rate)) * $opacity;
  return Surface($colour, fade * fen_rise_soft(p.uv), p.view, 1.0, vec3f(0.0), 0.0, 1.0);
}`,
});
