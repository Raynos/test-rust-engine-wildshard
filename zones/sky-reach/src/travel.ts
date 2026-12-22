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
  { name: 'The Sunward Road', from: 'west', to: 'east', colour: 0xe8b83a, points: [[-250, 250, 0], [-206, 250.6, 2], [0, 251, 0], [206, 250.6, 2], [250, 250, 0]] },
  { name: 'The Long Road', from: 'north', to: 'south', colour: 0x2aa8b8, points: [[0, 250, -250], [0, 250.6, -200], [0, 251, 0], [0, 250.6, 200], [0, 250, 250]] },
];
const lines = new Map<SkyRoad, Vector3[]>();
/** A road's centre line, a point every 2 m or so. */
export function line(road: SkyRoad): Vector3[] {
  let l = lines.get(road);
  if (!l) { const c = new CatmullRomCurve3(road.points.map((p) => new Vector3(...p)), false, 'centripetal'); lines.set(road, (l = c.getSpacedPoints(Math.round(c.getLength() / 2)))); }
  return l;
}
/** Metres to the nearest road's middle, and that road's height there. */
export function nearestRoad(x: number, z: number): { far: number; y: number } {
  let far = Infinity, y = 250;
  for (const r of ROADS) for (const p of line(r)) { const d = Math.hypot(p.x - x, p.z - z); if (d < far) { far = d; y = p.y; } }
  return { far, y };
}

const FILLER = /^(road|low|high)_\d+$/;
export const isFiller = (d: { id: string }): boolean => FILLER.test(d.id);
/** Open air: no filler reaches into these heights. Islands made by hand stay where they are. */
const GAPS = [[205, 226], [288, 312]] as const;
const reach = (d: IslandDef): [number, number] => [d.y - (d.cliff ?? 0) - (d.depth ?? d.r) * 1.25 - 2, d.y + (d.hill ?? 3) + 15];
/** Metres a filler island's edge keeps from a road, by layer: roads need open sky round them most. */
const CLEAR = { road: 48, low: 0, high: 16, crown: 16 } as const;
const KEEP = 43;

/** Flat, plain islands that carry the roads over the widest gaps. */
export const WAY_ISLANDS: IslandDef[] = [];

export function travelLayout(full: ZoneLayout): ZoneLayout {
  if (!travel.on) return full;
  const hand = full.islands.filter((d) => !isFiller(d)).map((d) => levelled(d));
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
