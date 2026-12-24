// The shape of the fen: heights, colours and where things stand. Ported from shard-glowfen/src/generators/world.ts.
import * as THREE from 'three';

/** The live zone's own seeded numbers, kept so everything lands where it does there. */
export function stream(seed: number): () => number {
  let s = seed % 2147483647 || 1;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}
function hash(x: number, z: number): number { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x: number, z: number): number {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x: number, z: number, oct = 4): number {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { s += a * vnoise(x * f, z * f); f *= 2.03; a *= 0.5; }
  return s;
}
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export interface Spot { readonly x: number; readonly z: number }
/** The spawn bank is south (+z), the shrine island north (-z). */
export const SPAWN: Spot = { x: 0, z: 70 };
export const SHRINE: Spot = { x: 0, z: -70 };
export const WATER_LEVEL = 0.05;
export const WATER_RADIUS = 196;
/** The travel version's mist: how thick at the ground, and after how many metres upwards it is down to a third. */
export const HAZE = { density: 0.02, height: 8 };
export const LANTERNS: readonly Spot[] = [
  { x: -8, z: 58 }, { x: 9, z: 55 }, { x: 2, z: 47 },
  { x: -30, z: 20 }, { x: -14, z: -30 }, { x: 28, z: -8 },
];
/** The shortest walk from the spawn past every lantern to the shrine. Trees keep clear of it. */
const TRAIL: readonly Spot[] = [SPAWN, LANTERNS[1], LANTERNS[2], LANTERNS[0], LANTERNS[3], LANTERNS[4], LANTERNS[5], SHRINE];
const segDist = (x: number, z: number, a: Spot, b: Spot): number => {
  const dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
};
/** The main channel's centre line, winding from the spawn bank to the shrine. */
export const channelX = (z: number): number => Math.sin(z * 0.025) * 12;

/** Mostly a hand below the water, with hummocks, the channel, two flat banks, and a dry rim cut to 0 m where the roads come in. */
export function fenHeight(x: number, z: number): number {
  let h = (fbm(x * 0.03, z * 0.03, 4) - 0.5) * 3.4 - 0.3;
  h = lerp(-0.55, h, smooth(3, 9, Math.abs(x - channelX(z))));
  for (const [cx, cz, r, top] of [[SPAWN.x, SPAWN.z + 4, 8, 0.3], [SHRINE.x, SHRINE.z, 12, 0.6]] as const) {
    h = lerp(h, top, 1 - smooth(r * 0.7, r, Math.hypot(x - cx, z - cz)));
  }
  const r = Math.hypot(x, z), axis = Math.min(Math.abs(x), Math.abs(z));
  const rim = smooth(170, 228, r) * smooth(10, 30, axis) * (2.5 + fbm(x * 0.02 + 9, z * 0.02, 3) * 7);
  h = lerp(h, 0, smooth(186, 197, r) * (1 - smooth(9, 18, axis)));
  return h + rim;
}
/** Wet black mud below the water, moss green on the hummocks and the rim. */
export function fenColour(x: number, z: number, y: number): [number, number, number] {
  const mud = new THREE.Color('#0f1813').lerp(new THREE.Color('#1a2a1e'), fbm(x * 0.05, z * 0.05, 3));
  const moss = new THREE.Color('#1d3a26').lerp(new THREE.Color('#2e5a33'), fbm(x * 0.08 + 4, z * 0.08, 2));
  const c = mud.lerp(moss, smooth(0.0, 0.6, y));
  return [c.r, c.g, c.b];
}

/** Where the mangroves stand, and their sizes: off the channel, the banks, the lanterns and the trail. */
export function mangroveSpots(): [number, number, number][] {
  const rand = stream(7), spots: [number, number, number][] = [];
  for (let i = 0; i < 600 && spots.length < 70; i++) {
    const x = lerp(-150, 150, rand()), z = lerp(-150, 150, rand());
    if (Math.hypot(x, z) > 165 || Math.abs(x - channelX(z)) < 10) continue;
    if (Math.hypot(x - SPAWN.x, z - SPAWN.z) < 18 || Math.hypot(x - SHRINE.x, z - SHRINE.z) < 20) continue;
    if (LANTERNS.some((l) => Math.hypot(x - l.x, z - l.z) < 9)) continue;
    if (TRAIL.slice(1).some((b, k) => segDist(x, z, TRAIL[k], b) < 6)) continue;
    if (spots.some(([sx, sz]) => Math.hypot(x - sx, z - sz) < 7)) continue;
    spots.push([x, z, 0.8 + rand() * 0.8]);
  }
  return spots;
}

/** What the travel version changes about the land; the full version changes nothing. */
export interface Land {
  height(x: number, z: number): number;
  colour(x: number, z: number, y: number): [number, number, number];
  /** Metres from the middle of the nearest road. */
  toRoad(x: number, z: number): number;
  travel?: true;
}
export const FEN: Land = { height: fenHeight, colour: fenColour, toRoad: () => Infinity };
