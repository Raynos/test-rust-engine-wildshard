// The easy-to-cross version's two roads. They are laid into the room's own survey before anything is built, so that dunes, props
// and the look of the ground all follow them. In the full version none of this is on and the room is as it was.
import { Road } from '@engine2/sdk';
import type { TerrainData } from './room/world/height.ts';
import { ARCHES, MASSIFS, ZONE_HALF } from './room/world/zone.ts';

type Spot = readonly [number, number];
export const WIDTH = 12;
const HALF = WIDTH / 2, STEP = 6;
/** Round the town by its north and east, and west of the broken caravan. */
const NORTH_SOUTH: Spot[] = [[0, -250], [0, -236], [-9, -212], [-24, -165], [-27, -118], [-15, -78], [12, -53], [36, -33], [51, -4], [53, 26], [40, 62], [20, 98], [14, 140], [8, 172], [-6, 196], [-13, 214], [-6, 234], [0, 242], [0, 250]];
const WEST_EAST: Spot[] = [[-250, 0], [-236, 0], [-208, 7], [-165, 20], [-122, 14], [-88, 2], [-66, -22], [-40, -44], [-8, -53], [20, -47], [46, -33], [72, -10], [102, 2], [124, -2], [143, -10.5], [156, -10.5], [166, -7.2], [177, -4.5], [192, -2], [222, -2], [240, 0], [250, 0]];
/** The canyon is a little narrower than the road, so its walls stand back by these metres to the south. */
const BACK: Record<string, number> = { butte_gate_n: -5.5, butte_gate_s: 5, butte_e: -6.5, mesa_kestrel: 5, mesa_narrows_w: 6 };

export const wide = {
  on: false, roads: [] as Road[],
  /** How far what hangs on the canyon's two walls moves with them. */
  north: 0, south: 0,
  /** Metres from the middle of a road, as the room counts them for its narrow ones. */
  distance(x: number, z: number): number { return this.roads.reduce((d, r) => Math.min(d, (r.at(x, z)?.far ?? Infinity) - HALF + 2.2), Infinity); },
  /** The nearest place beside the roads for something `r` metres round. */
  aside(x: number, z: number, r: number): [number, number] {
    for (let k = 0; k < 60; k++) {
      let near = Infinity, by: [number, number] = [0, 0];
      for (const road of this.roads) { const s = road.at(x, z); if (s && s.far < near) { const m = road.place(s.along), l = Math.max(0.01, Math.hypot(x - m.x, z - m.z)); near = s.far; by = [(x - m.x) / l, (z - m.z) / l]; } }
      if (near >= HALF + r) break; x += by[0] * 0.4; z += by[1] * 0.4;
    }
    return [x, z];
  },
};

/** Call before the room is built. Moves the canyon's walls apart; the big shapes stay. */
export function widen(): void {
  if (wide.on) return; wide.on = true; wide.north = BACK.butte_gate_n; wide.south = BACK.butte_gate_s;
  for (const m of MASSIFS) m.z += BACK[m.id] ?? 0;
  const gate = ARCHES.find((a) => a.id === 'red_gate')!; gate.az += wide.north; gate.bz += wide.south;
}

const smooth = (t: number): number => { const v = Math.min(1, Math.max(0, t)); return v * v * (3 - 2 * v); };
/** A road that follows the land it finds, evened out, level at both gates and never steeper than 8 degrees. */
function lay(name: string, line: readonly Spot[], land: (x: number, z: number) => number, meet?: Road): Road {
  const flat = new Road(name, { width: WIDTH, points: line.map(([x, z]) => [x, 0, z] as const) }), n = Math.round(flat.length / STEP), at = Array.from({ length: n + 1 }, (_, i) => flat.length * i / n);
  let y = at.map((s) => [-5, 0, 5].reduce((sum, side) => { const p = flat.place(s, side); return sum + land(Math.max(-250, Math.min(250, p.x)), Math.max(-250, Math.min(250, p.z))) / 3; }, 0));
  for (let pass = 0; pass < 10; pass++) y = y.map((v, i) => (y[Math.max(0, i - 1)] + 2 * v + y[Math.min(n, i + 1)]) / 4);
  // Where the two cross they are one height.
  let cross = -1, need = 0;
  if (meet) { let best = Infinity; at.forEach((s, i) => { const p = flat.place(s), o = meet.at(p.x, p.z); if (o && o.far < best) { best = o.far; cross = i; need = o.y; } }); const off = need - y[cross]; y = y.map((v, i) => v + off * smooth(1 - Math.max(0, Math.abs(i - cross) * STEP - 15) / 50)); }
  y = y.map((v, i) => v * smooth((Math.min(at[i], flat.length - at[i]) - 10) / 45));
  const most = STEP * Math.tan(8 * Math.PI / 180), held = (i: number): boolean => Math.min(at[i], flat.length - at[i]) < 11 || (cross >= 0 && Math.abs(i - cross) * STEP < 12);
  for (let pass = 0; pass < 200; pass++) for (let i = 1; i <= n; i++) { const d = y[i] - y[i - 1], over = Math.abs(d) - most; if (over <= 0) continue; const s = Math.sign(d) * over; if (held(i)) { if (!held(i - 1)) y[i - 1] += s; } else if (held(i - 1)) y[i] -= s; else { y[i] -= s / 2; y[i - 1] += s / 2; } }
  return new Road(name, { width: WIDTH, verge: 2, slope: 14, points: at.map((s, i) => { const p = flat.place(s); return [p.x, y[i], p.z] as const; }) });
}

/** Lays both roads into the survey: the heights, and the map that says where the room paints a road. */
export function regrade(t: TerrainData): void {
  if (!wide.on) return;
  const land = (x: number, z: number): number => t.heightAt(x, z), ns = lay('Salt and Pilgrim Road', NORTH_SOUTH, land); wide.roads = [ns, lay('Bone and Red Road', WEST_EAST, land, ns)];
  const N = Math.sqrt(t.heights.length), cell = 2 * ZONE_HALF / (N - 1);
  for (let iz = 0; iz < N; iz++) for (let ix = 0; ix < N; ix++) {
    const x = ix * cell - ZONE_HALF, z = iz * cell - ZONE_HALF, i = iz * N + ix; let sum = 0, most = 0, y = 0, far = Infinity;
    for (const r of wide.roads) { const s = r.at(x, z); if (!s) continue; const w = r.hold(s); far = Math.min(far, s.far); sum += w; y += w * s.y; most = Math.max(most, w); }
    if (most > 0) t.heights[i] += (y / sum - t.heights[i]) * most;
    if (far === Infinity) continue;
    // Two cart ways side by side, each like the room's one.
    const as = far < HALF ? Math.min(2.3, Math.abs(far - HALF / 2)) : 3.2 + far - HALF, red = Math.max(0, 1 - as / 10) * 255;
    t.splatB[i * 4] = far < HALF ? red : Math.max(red, t.splatB[i * 4]); t.splatB[i * 4 + 1] *= 1 - most; t.splatB[i * 4 + 2] *= 1 - most;
  }
}
