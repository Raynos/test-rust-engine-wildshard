// The travel version: the same zone, easy to read and to cross. Two wide sky roads meet at Anchorhold, the
// random filler thins out, and open air parts the cloud sea, the roads and the heights.
// Everything here is in the room's own metres: its roads run at y 250.
import { CatmullRomCurve3, Vector3 } from 'three';
import type { IslandDef } from './room/world/island.ts';
import type { ZoneLayout } from './room/world/layout.ts';

/** Set before the room is built. */
export const travel = { on: false };

export const WIDTH = 14;
export interface SkyRoad { name: string; from: 'west' | 'north'; to: 'east' | 'south'; colour: number; points: readonly (readonly [number, number, number])[] }
/** Centre lines, found with tools/road-map.ts: clear of everything people built. */
export const ROADS: readonly SkyRoad[] = [
  { name: 'The Sunward Road', from: 'west', to: 'east', colour: 0xe2452a, points: [[-250, 250, 0], [-226, 250.3, 0], [-203, 250.5, 6], [-182, 250.6, 26], [-160, 250.8, 46], [-130, 251, 56], [-100, 251, 57], [-70, 251, 60], [-40, 251, 66], [-18, 251, 58], [-7, 251, 40], [2, 251, 20], [18, 251, 7], [42, 251, 3], [76, 251, 3], [115, 250.8, 2], [160, 250.6, 0], [206, 250.4, 0], [226, 250.3, 0], [250, 250, 0]] },
  { name: 'The Long Road', from: 'north', to: 'south', colour: 0x12a3bd, points: [[0, 250, -250], [0, 250.3, -226], [4, 250.5, -204], [34, 250.7, -168], [70, 250.8, -130], [92, 251, -86], [93, 251, -52], [86, 251, -22], [76, 251, 3], [69, 251, 30], [68, 251, 56], [60, 251, 86], [46, 250.9, 114], [22, 250.7, 165], [4, 250.5, 204], [0, 250.3, 226], [0, 250, 250]] },
];
const lines = new Map<SkyRoad, Vector3[]>();
/** A road's centre line, a point every 2 m or so. */
export function line(road: SkyRoad): Vector3[] {
  let l = lines.get(road);
  if (!l) { const c = new CatmullRomCurve3(road.points.map((p) => new Vector3(...p)), false, 'centripetal'); lines.set(road, (l = c.getSpacedPoints(Math.round(c.getLength() / 2)))); }
  return l;
}
/** Metres to the nearest road's middle, and the point of the road that is nearest. */
export function nearestRoad(x: number, z: number): { far: number; at: Vector3 } {
  let far = Infinity, at = line(ROADS[0])[0];
  for (const r of ROADS) for (const p of line(r)) { const d = Math.hypot(p.x - x, p.z - z); if (d < far) { far = d; at = p; } }
  return { far, at };
}

/** Metres from a point to the eyes of whoever is nearest on a road. */
export function fromRoads(p: Vector3): number { let far = Infinity; for (const r of ROADS) for (const q of line(r)) far = Math.min(far, Math.hypot(q.x - p.x, q.y + 2 - p.y, q.z - p.z)); return far; }

const FILLER = /^(road|low|high)_\d+$/;
export const isFiller = (d: { id: string }): boolean => FILLER.test(d.id);
/** Open air: no filler reaches into these heights. Islands made by hand stay where they are. */
const GAPS = [[205, 226], [288, 312]] as const;
const reach = (d: IslandDef): [number, number] => [d.y - (d.cliff ?? 0) - (d.depth ?? d.r) * 1.25 - 2, d.y + (d.hill ?? 3) + 15];
/** Metres a filler island's edge keeps from a road, by layer: roads need open sky round them most. */
const CLEAR = { road: 48, low: 0, high: 16, crown: 16 } as const;
const KEEP = 36;

/**
 * Hand-made islands that step aside. Windfall and Eastmarch touch in the full version; the Long Road needs the gap.
 * Four of the heights hang over the crossing there; here the sky above it is open, so you see it from anywhere.
 */
export const MOVED: Record<string, Partial<IslandDef>> = { eastmarch: { x: 147, z: -54 }, orchard1: { x: -184, z: -14 }, orchard2: { x: -172, z: -31 },
  kite_camp: { x: 216, z: 42 }, shrine_ember: { x: 146, z: -168 }, shrine_echo: { x: -112, z: 120 }, highmeadow: { x: -62, z: -62 } };

/** Flat, plain islands that carry the roads over the widest gaps. */
export const WAY_ISLANDS: IslandDef[] = [
  { id: 'way_north', name: 'Halfway North', x: 34, y: 250, z: -168, r: 17, seed: 9101, biome: 'meadow', tier: 'road', hill: .5, rough: .35, depth: 17 },
  { id: 'way_south', name: 'Halfway South', x: 30, y: 250, z: 148, r: 18, seed: 9102, biome: 'orchard', tier: 'road', hill: .5, rough: .35, depth: 18 },
  { id: 'way_east', name: 'Halfway East', x: 143, y: 250, z: 1, r: 14, seed: 9103, biome: 'meadow', tier: 'road', hill: .5, rough: .3, depth: 14 },
];

export function travelLayout(full: ZoneLayout): ZoneLayout {
  if (!travel.on) return full;
  const hand = full.islands.filter((d) => !isFiller(d)).map((d) => levelled({ ...d, ...MOVED[d.id] }));
  const good = full.islands.filter(isFiller).filter((d) => {
    const [lo, hi] = reach(d), { far } = nearestRoad(d.x, d.z);
    return far - d.r > CLEAR[d.tier] && !GAPS.some(([a, b]) => lo < b && hi > a);
  }).sort((a, b) => b.r - a.r).slice(0, KEEP);
  const islands = [...hand, ...WAY_ISLANDS.map((d) => levelled(d)), ...good], kept = new Set(islands.map((d) => d.id));
  // A chain of stones stays when it still joins two islands and doesn't cross a road's air.
  const rocks = full.rocks.filter((r) => r.joins && kept.has(r.joins[0]) && kept.has(r.joins[1]) && (nearestRoad(r.x, r.z).far > 26 || Math.abs(r.y - 250) > 40));
  return { islands, rocks };
}

/** The land under a road is brought level with it, as a chain of flat pads. */
function levelled(d: IslandDef): IslandDef {
  const pads = [...(d.pads ?? [])];
  for (const r of ROADS) {
    let last = -Infinity;
    line(r).forEach((p, i) => {
      const x = p.x - d.x, z = p.z - d.z;
      if (Math.abs(p.y - d.y) > 14 || Math.hypot(x, z) > d.r * 1.35 || i - last < 3) return;
      last = i; pads.push({ x, z, r: WIDTH * .78, h: p.y - d.y - .22 });
    });
  }
  return pads.length === (d.pads?.length ?? 0) ? d : { ...d, pads };
}

interface At { x: number; y: number; z: number }
/** Whether a small bridge from a to b would cut across a sky road at its height. The road replaces it. */
export function crossesRoad(a: At, b: At): boolean {
  if (!travel.on) return false;
  for (let i = 0; i <= 40; i++) {
    const k = i / 40, { far, at } = nearestRoad(a.x + (b.x - a.x) * k, a.z + (b.z - a.z) * k);
    if (far < WIDTH / 2 + 1 && Math.abs(a.y + (b.y - a.y) * k - at.y) < 7) return true;
  }
  return false;
}

/** On the four gate islands, what the room put where the road now runs steps to the side and keeps its order. */
const GATE_ISLANDS = new Set(['westgate', 'northgate', 'southgate', 'eastgate']);
export function aside(island: string, x: number, z: number): [number, number] {
  if (!travel.on || !GATE_ISLANDS.has(island)) return [x, z];
  const { far, at } = nearestRoad(x, z), want = Math.max(far, 10.5 + far * .55);
  if (far < .5) { const along = Math.abs(at.x) > Math.abs(at.z); return along ? [x, z + want] : [x + want, z]; }
  return [at.x + ((x - at.x) / far) * want, at.z + ((z - at.z) / far) * want];
}
/** Small loose things that the room drops anywhere, such as its chests: beside a road, never on it. */
export function besideRoad(x: number, z: number): [number, number] {
  if (!travel.on) return [x, z];
  const { far, at } = nearestRoad(x, z), want = WIDTH / 2 + 2.5; if (far >= want) return [x, z];
  if (far < .5) return ([[want, 0], [0, want], [-want, 0], [0, -want]] as const).map(([a, b]): [number, number] => [x + a, z + b]).reduce((a, b) => (nearestRoad(...b).far > nearestRoad(...a).far + .1 ? b : a));
  return [at.x + ((x - at.x) / far) * want, at.z + ((z - at.z) / far) * want];
}
/** Two places at Anchorhold step off the road, in the island's own metres. */
export const SHIFT = { shrine: [20, 36], camp: [-61, 47] } as const;

/** Metres by which the two winds home from the Heights are gone. Thin lines can't be made coarser: with these two as well, the zone's last group
 * was overfull, and the far shape took over at 32 km instead of 16. */
export const HOME_WINDS_GONE = 3000;
