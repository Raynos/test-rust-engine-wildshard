// The buildings of the forest floor as data: where each stands, how big it is, where its door is, and
// the rooms inside it. Pure (no three.js), so the scatter, the sun shafts, the maps, the game ("is the
// hunter indoors?") and the placement audit (tests/placement.test.mjs) all read the same plan the
// sites build from (src/world/sites.ts, sites2.ts, src/world/rooms.ts).
//
// Site frame: a site's kit stands at its place's centre on the ground, turned by SITE_YAW (three.js,
// about +y): site-local (x, z) is world (x cos + z sin, -x sin + z cos) from the centre.
import { groundHeight, poi } from './layout.ts';

export type Wall = 'e' | 'w' | 'n' | 's';
/** Outward normal of a wall, as a yaw (direction (sin, cos)) in the building's frame. */
export const WALL_YAW: Record<Wall, number> = { e: Math.PI / 2, w: -Math.PI / 2, n: Math.PI, s: 0 };

/** One floor of a building: its height above the site's ground, and the clear height to the wall top. */
export interface Storey { y: number; h: number }
export interface BuildingDef {
  id: string; name: string; site: string;
  /** 'hub': a full room plan; 'plain': a bed or bench, a table, a lamp, a crate */
  kind: 'hub' | 'plain';
  /** centre in the site's frame; w across x, d along z (the ridge runs along z) */
  lx: number; lz: number; w: number; d: number;
  /** the floors, lowest first; the last is under the roof */
  storeys: Storey[];
  /** the roof's rise over the top wall plate */
  rise: number;
  /** the one door to the outside: its wall, and its offset along that wall (z on e/w, x on n/s) */
  door: { wall: Wall; at: number };
  /** wall thickness (a log course's diameter) */
  wall: number;
}

/** The yaw each site's kit is turned by. */
export const SITE_YAW: Record<string, number> = { lodge: -0.9, cabin: 2.6, mill: -0.435, sawmill: 0.35 };

export const BUILDINGS: BuildingDef[] = [
  { id: 'lodge', name: 'Hollow Lodge', site: 'lodge', kind: 'hub', lx: -3, lz: 0, w: 9.5, d: 15, storeys: [{ y: 0.7, h: 3.3 }], rise: 3.6, door: { wall: 'e', at: 0 }, wall: 0.36 },
  { id: 'cabin', name: "Ranger's Cabin", site: 'cabin', kind: 'hub', lx: 0, lz: 0, w: 5.2, d: 6.4, storeys: [{ y: 0.45, h: 2.7 }], rise: 2.0, door: { wall: 'e', at: -0.6 }, wall: 0.32 },
  { id: 'mill', name: 'Alder Watermill', site: 'mill', kind: 'hub', lx: 0, lz: 0, w: 6.4, d: 7.4, storeys: [{ y: 0.35, h: 2.5 }, { y: 3.0, h: 2.3 }], rise: 2.5, door: { wall: 's', at: 0.6 }, wall: 0.45 },
  { id: 'foreman', name: "Foreman's Cabin", site: 'sawmill', kind: 'hub', lx: -13, lz: -8, w: 5, d: 6, storeys: [{ y: 0.5, h: 2.7 }], rise: 1.9, door: { wall: 'e', at: 0.5 }, wall: 0.32 },
  { id: 'engine', name: 'Engine House', site: 'sawmill', kind: 'plain', lx: -7.3, lz: 5.6, w: 2.8, d: 4, storeys: [{ y: 0.3, h: 2.3 }], rise: 1.1, door: { wall: 'w', at: 0.4 }, wall: 0.28 },
];
export const building = (id: string): BuildingDef => { const b = BUILDINGS.find((q) => q.id === id); if (!b) throw new Error('building ' + id); return b; };

/** A building in world space: centre, yaw, half extents, the ground its site stands on, its floors. */
export interface Footprint { b: BuildingDef; x: number; z: number; yaw: number; hw: number; hd: number; ground: number; floors: number[]; top: number }
let FP: Footprint[] | null = null;
export function footprints(): Footprint[] {
  if (FP) return FP;
  FP = BUILDINGS.map((b) => {
    const p = poi(b.site), yaw = SITE_YAW[b.site] ?? 0, c = Math.cos(yaw), s = Math.sin(yaw), g = groundHeight(p.x, p.z);
    const last = b.storeys[b.storeys.length - 1];
    return { b, x: p.x + b.lx * c + b.lz * s, z: p.z - b.lx * s + b.lz * c, yaw, hw: b.w / 2, hd: b.d / 2, ground: g, floors: b.storeys.map((q) => g + q.y), top: g + last.y + last.h + b.rise };
  });
  return FP;
}

/** World point to a footprint's own frame (u across, v along). */
export function toLocal(f: Footprint, x: number, z: number): { u: number; v: number } {
  const dx = x - f.x, dz = z - f.z, c = Math.cos(f.yaw), s = Math.sin(f.yaw);
  return { u: dx * c - dz * s, v: dx * s + dz * c };
}
/** A footprint's own frame to world. */
export function toWorld(f: Footprint, u: number, v: number): { x: number; z: number } {
  const c = Math.cos(f.yaw), s = Math.sin(f.yaw);
  return { x: f.x + u * c + v * s, z: f.z - u * s + v * c };
}

/** The door of a building: the middle of its doorway on the floor (world), and its outward direction. */
export function doorOf(f: Footprint): { x: number; y: number; z: number; nx: number; nz: number } {
  const { wall, at } = f.b.door, u = wall === 'e' ? f.hw : wall === 'w' ? -f.hw : at, v = wall === 'n' ? -f.hd : wall === 's' ? f.hd : at;
  const p = toWorld(f, u, v), a = f.yaw + WALL_YAW[wall];
  return { x: p.x, y: f.floors[0], z: p.z, nx: Math.sin(a), nz: Math.cos(a) };
}

/** The building whose walls stand within `pad` metres of (x, z) (pad < 0: well inside), or null. */
export function buildingAt(x: number, z: number, pad = 0): Footprint | null {
  for (const f of footprints()) { const q = toLocal(f, x, z); if (Math.abs(q.u) < f.hw + pad && Math.abs(q.v) < f.hd + pad) return f; }
  return null;
}

/** The room the point (x, y, z) is in: inside the walls, between a floor and the ridge. */
export function roomAt(x: number, y: number, z: number): { f: Footprint; storey: number } | null {
  for (const f of footprints()) {
    const q = toLocal(f, x, z), t = f.b.wall / 2;
    if (Math.abs(q.u) > f.hw - t || Math.abs(q.v) > f.hd - t) continue;
    if (y < f.floors[0] - 0.3 || y > f.top) continue;
    let s = 0; for (let i = 0; i < f.floors.length; i++) if (y >= f.floors[i] - 0.3) s = i;
    return { f, storey: s };
  }
  return null;
}

/** Floored places with no walls (an open shed): in the site's frame, centre and half sizes. Not buildings, but
 *  nothing grows through their boards. */
const DECKS: { site: string; lx: number; lz: number; hw: number; hd: number }[] = [{ site: 'sawmill', lx: 0, lz: 0, hw: 3.8, hd: 8.9 }];

/** Ground that scattered things (grass, ferns, rocks, sun shafts, trees) keep off: a building with a
 *  margin, and the first two metres out of its door. */
export function keepOut(x: number, z: number, pad = 0.4): boolean {
  if (buildingAt(x, z, pad)) return true;
  for (const f of footprints()) {
    const d = doorOf(f), ox = x - d.x, oz = z - d.z, out = ox * d.nx + oz * d.nz, side = Math.abs(ox * d.nz - oz * d.nx);
    if (out > -0.2 && out < 2.2 && side < 1.0 + pad) return true;
  }
  return false;
}

/** Where nothing grows: keepOut, and the boards of an open shed (people still stand and work there, so
 *  this is for plants only, not for placing posts or spawns). */
export function noGrowth(x: number, z: number, pad = 0.4): boolean {
  if (keepOut(x, z, pad)) return true;
  for (const d of DECKS) {
    const q = poi(d.site), yaw = SITE_YAW[d.site] ?? 0, c = Math.cos(yaw), sn = Math.sin(yaw), dx = x - q.x, dz = z - q.z;
    if (Math.abs(dx * c - dz * sn - d.lx) < d.hw + pad * 0.5 && Math.abs(dx * sn + dz * c - d.lz) < d.hd + pad * 0.5) return true;
  }
  return false;
}

/** Where the hunter is, for whoever wants to know (audio, weather, the maps): set by main.ts. */
export const HERE: { room: { f: Footprint; storey: number } | null } = { room: null };
