// The worn steps laid down every stair under the hills, and how far a body
// standing on one must be lifted to be drawn on its top. The floor you walk is
// the ramp under the steps (so nothing judders), which left boots and robe hems
// sunk up to 0.3 m into each tread (CRITIC-R1 A4, fourth pass: "robed bodies on
// the Stair still merged around their feet"). The steps are built from this
// list and the lift is read from it, so the two cannot drift apart.

export interface StairRun { pts: number[][]; w: number; stairs?: boolean }
export interface Tread { x: number; z: number; top: number; yaw: number; wide: number; long: number; i: number }

const RISE = 0.42, CELL = 6;

/** Every tread of every stair: its centre, the height of its top face, and its footprint. */
export function stairTreads(floorAt: (x: number, z: number) => number, runs: readonly StairRun[]): Tread[] {
  const out: Tread[] = [];
  for (const T of runs) {
    if (!T.stairs) continue;
    for (let q = 0; q < T.pts.length - 1; q++) {
      const a = T.pts[q], b = T.pts[q + 1];
      const run = Math.hypot(b[0] - a[0], b[1] - a[1]), drop = a[2] - b[2];
      if (!(Math.abs(drop) / run >= 0.2)) continue;
      const n = Math.max(1, Math.round(Math.abs(drop) / RISE)), yaw = Math.atan2(b[0] - a[0], b[1] - a[1]), tread = run / n;
      for (let i = 0; i < n; i++) {
        const u = (i + 0.5) / n, x = a[0] + (b[0] - a[0]) * u, z = a[1] + (b[1] - a[1]) * u;
        out.push({ x, z, top: floorAt(x, z) + 0.11, yaw, wide: T.w * 1.5 * (0.94 + ((i * 7) % 5) * 0.03), long: tread * 1.12, i });
      }
    }
  }
  return out;
}

export class TreadIndex {
  private cells = new Map<number, Tread[]>();
  readonly treads: Tread[];
  constructor(treads: Tread[]) { this.treads = treads;
    for (const t of treads) {
      const r = Math.hypot(t.wide, t.long) / 2;
      for (let cx = Math.floor((t.x - r) / CELL); cx <= Math.floor((t.x + r) / CELL); cx++) {
        for (let cz = Math.floor((t.z - r) / CELL); cz <= Math.floor((t.z + r) / CELL); cz++) {
          const k = cx * 4096 + cz; let c = this.cells.get(k);
          if (!c) this.cells.set(k, (c = []));
          c.push(t);
        }
      }
    }
  }
  /** How far above `floor` (the ramp at x,z) the top of the tread under that point is; 0 off the steps. */
  lift(x: number, z: number, floor: number): number {
    const c = this.cells.get(Math.floor(x / CELL) * 4096 + Math.floor(z / CELL));
    if (!c) return 0;
    let best = 0;
    for (const t of c) {
      const dx = x - t.x, dz = z - t.z, s = Math.sin(t.yaw), k = Math.cos(t.yaw);
      if (Math.abs(dx * s + dz * k) > t.long / 2 || Math.abs(dx * k - dz * s) > t.wide / 2) continue;
      const up = t.top - floor;
      if (up > best && up < 0.6) best = up;
    }
    return best;
  }
}
