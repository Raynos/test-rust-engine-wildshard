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

/** How high the water stands. What lies upside down in it needs the number too: the engine asks `_level()` for it. */
export const WATER_LEVEL = 0.05;
const MIST = v3(linear('#14243a'));
/**
 * The room's mist, 0.02, by itself and only on what is the fen's: as the zone's own it would hide the neighbours. Never more than 0.6 of it, or
 * the trees far off would be gone too, which the room doesn't mind.
 */
const mist = (name: string): string => `fn ${name}_mist(dist: f32) -> f32 { return min(1.0 - exp(-0.0004 * dist * dist), 0.6); }`;
/**
 * What the room does with its mirror's picture: three's Reflector lays its colour over it, #2a5f66, in the way of "overlay", and above the mirror lies
 * a film, #03141a at 0.45, which the mist reaches. No Fresnel. That is almost black, but for what shines.
 */
const inWater = (name: string): string => `
fn ${name}_in_water(seen: vec3f, dist: f32) -> vec3f {
  let over = ${v3(linear('#2a5f66'))};
  let laid = select(1.0 - 2.0 * (1.0 - seen) * (1.0 - over), 2.0 * seen * over, seen < vec3f(0.5));
  return mix(laid, mix(${v3(linear('#03141a'))}, ${MIST}, ${name}_mist(dist)), 0.45);
}`;

/** Still, dark water: a mirror of the sky, with a faint ripple. What stands in the fen lies in it upside down: `parts/mirror.ts`. */
export const water = wgsl({
  name: 'fen_water',
  params: { ripple: [3, 0.0022, 1] },
  code: `${mist('fen_water')}${inWater('fen_water')}
fn surface_fen_water(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let ripple = $ripple;
  let w = p.pos.xz * ripple.x;
  let t = p.time * ripple.z;
  let push = vec2f(sin(w.x * 1.03 + t * 1.3) + sin(w.y * 0.77 - t * 0.9), cos(w.y * 1.23 + t * 1.1) + sin(w.x * 0.57 + w.y * 0.7 + t)) * ripple.y;
  return Surface(fen_water_in_water(ws_screen(p, push), p.dist), 1.0, vec3f(0.0, 1.0, 0.0), 0.08, vec3f(0.0), 0.0, 1.0);
}`,
});

const level = (name: string): string => `
fn ${name}_level() -> f32 { return ${WATER_LEVEL}; }`;
/** How far the water is on the way to something below it. */
const reach = (name: string): string => `${level(name)}
fn ${name}_reach(p: PixelIn) -> f32 {
  let eye = p.pos.y + p.view.y * p.dist;
  return p.dist * clamp((eye - ${name}_level()) / max(eye - p.pos.y, 1e-3), 0.0, 1.0);
}`;
/** What stands in the fen, seen in the water. By night only what shines shows there; all else is a shape against the sky, in the mist. */
export const mirrored = wgsl({
  name: 'fen_mirrored',
  params: { shine: [0, 0, 0] },
  code: `${mist('fen_mirrored')}${inWater('fen_mirrored')}${reach('fen_mirrored')}
fn surface_fen_mirrored(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let seen = mix($shine, ${MIST}, fen_mirrored_mist(p.dist));
  return Surface(fen_mirrored_in_water(seen, fen_mirrored_reach(p)), 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 1.0);
}`,
});

/**
 * Bark and leaves of the travel version: matt, in the room's mist, with a trace of the light of the caps below, which `parts/fen.ts` puts into the
 * points' colours.
 */
export const tree = wgsl({
  name: 'fen_tree',
  params: { colour: '#1f3d2a', rough: 0.85, below: 0.15 },
  code: `${mist('fen_tree')}
fn surface_fen_tree(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let mist = fen_tree_mist(p.dist);
  return Surface($colour * (1.0 - mist), 1.0, p.nrm, $rough, p.col.rgb * $below + ${MIST} * mist, 0.0, 0.0);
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

/** What of a mote's light the water gives back: "overlay" of the mirror's colour, under the film. */
const DIM = 1.1;

/** Fireflies: each wanders round its own spot. `low`: the same ones in the water. */
const drifting = (name: string, low: boolean) => wgsl({
  name,
  params: { colour: '#c6ff6a', opacity: 0.9, rate: 0.3, radius: 0.8, size: 0.0635 },
  maxOffset: 1.5,
  code: `${dot(name)}${low ? level(name) : ''}
fn move_${name}(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let t = v.time * $rate;
  return ${name}_open(v, vec3f(sin(t + v.seed * 6.2831853), ${low ? '-' : ''}0.42 * sin(t * 2.3 + v.seed * 12.5), cos(t * 0.83 + v.seed * 6.2831853)) * $radius, $size);
}
fn surface_${name}(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  return Surface($colour${low ? ` * ${v3(linear('#2a5f66'))} * ${DIM}` : ''}, $opacity * ${name}_soft(p.uv), p.view, 1.0, vec3f(0.0), 0.0, 1.0);
}`,
});

export const drift = drifting('fen_drift', false), driftLow = drifting('fen_low_drift', true);

/** Spores: each climbs out of the trees, spreads and fades, then starts again. Offsets are from the middle of the climb. */
const rising = (name: string, low: boolean) => wgsl({
  name,
  params: { colour: '#6af0ff', opacity: 0.5, rate: 0.1, height: 3, spread: 1, size: 0.0866 },
  maxOffset: 1.96,
  code: `${dot(name)}${low ? level(name) : ''}
fn ${name}_part(seed: f32, time: f32, rate: f32) -> f32 { return fract(seed * 7.0 + time * rate); }
fn move_${name}(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let k = ${name}_part(v.seed, v.time, $rate);
  let turn = v.seed * 40.0;
  // (a point may move 2 m at most, so it closes over the last eighth of the climb, where nothing of it is seen any more)
  return ${name}_open(v, vec3f(cos(turn) * $spread * k, ${low ? '-' : ''}$height * (k - 0.5), sin(turn) * $spread * k), $size * min(1.0, (1.0 - k) * 8.0));
}
fn surface_${name}(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let fade = (1.0 - ${name}_part(p.seed, p.time, $rate)) * $opacity;
  return Surface($colour${low ? ` * ${v3(linear('#2a5f66'))} * ${DIM}` : ''}, fade * ${name}_soft(p.uv), p.view, 1.0, vec3f(0.0), 0.0, 1.0);
}`,
});
export const rise = rising('fen_rise', false), riseLow = rising('fen_low_rise', true);
