// Enterable building shells: a plinth that reaches the ground everywhere, a plank floor, walls with a
// doorway and glazed windows, a hinged door, a roof lined with boards under open rafters, colliders for
// all of it (gable ends included, so the camera never slips out between the wall top and the roof) and
// a lamp. Built from the plan (src/world/plan.ts); the rooms inside are src/world/rooms.ts.
import type { Kit, MatId } from './kit.ts';
import { groundHeight } from './layout.ts';
import { WALL_YAW } from './plan.ts';
import type { BuildingDef, Wall } from './plan.ts';

/** Window and door openings in a wall, [from, to, y0, y1] measured along it and up from its foot. */
type Opening = [number, number, number, number];

/** Lowest ground (site frame, relative to the kit) under a w by d rectangle centred at (cx, cz). */
export function lowestGround(k: Kit, cx: number, cz: number, w: number, d: number): number {
  let lo = Infinity;
  for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) { const p = k.world(cx - w / 2 + (w * i) / 4, 0, cz - d / 2 + (d * j) / 4); lo = Math.min(lo, groundHeight(p.x, p.z) - k.y); }
  return lo;
}

/** A stone plinth under a w by d rectangle with its top at `top`, reaching 0.4 m into the ground at its
 *  lowest point, so no corner of a building ever floats on a slope. Returns its foot. */
export function plinth(k: Kit, cx: number, cz: number, w: number, d: number, top: number, mat: MatId = 'stone'): number {
  const foot = Math.min(top - 0.3, lowestGround(k, cx, cz, w, d) - 0.4);
  k.box(mat, cx, (top + foot) / 2, cz, w, top - foot, d);
  return foot;
}

/** A glazed window: frame and mullions, a pane of glass you can see through, and a collider in the
 *  opening (nothing walks, flies or sees through a window). `yaw` is the wall's outward normal. */
export function glazed(k: Kit, x: number, y: number, z: number, w: number, h: number, yaw: number, depth: number): void {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  k.box('glass', x, y, z, w, h, 0.02, { yaw, solid: false });
  for (const e of [-1, 1]) {
    k.box('dark', x + c * e * w / 2, y, z - s * e * w / 2, 0.09, h + 0.16, depth, { yaw, solid: false });
    k.box('dark', x, y + e * h / 2, z, w + 0.16, 0.09, depth, { yaw, solid: false });
  }
  k.box('dark', x, y, z, 0.045, h, 0.07, { yaw, solid: false }); k.box('dark', x, y, z, w, 0.045, 0.07, { yaw, solid: false });
  // the sill inside
  k.box('old', x - s * (depth / 2 + 0.02), y - h / 2 - 0.04, z - c * (depth / 2 + 0.02), w + 0.2, 0.05, 0.14, { yaw, solid: false });
  k.collider(x, y, z, w, h, Math.max(0.2, depth), 'wood', yaw);
  // daylight through it: a cool pool on the floor and the reveal inside, against the lamps' warm (baked, no live light)
  k.lamp(x - s * 0.9, y - 0.25, z - c * 0.9, 0xbcd2e8, 5 + 4 * w * h, 6.5, 0, true); k.lamps[k.lamps.length - 1].only = true;   // (twenty of the surface's lamps are windows: in the pool they took live lights from real lamps)
}

/** Stone (or block) wall from (ax, az) to (bx, bz), `t` thick, with openings: one solid box per span. */
export function stoneWall(k: Kit, ax: number, az: number, bx: number, bz: number, y0: number, h: number, t: number, openings: Opening[] = [], mat: MatId = 'blocks'): void {
  const len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len, yaw = Math.atan2(ux, uz);
  const cuts = [0, len, ...openings.flatMap((o) => [o[0], o[1]])].sort((p, q) => p - q);
  for (let i = 0; i + 1 < cuts.length; i++) {
    const s = cuts[i], e = cuts[i + 1]; if (e - s < 0.02) continue;
    const op = openings.find((o) => o[0] <= s + 0.01 && o[1] >= e - 0.01);
    const parts: [number, number][] = op ? [[0, op[2]], [op[3], h]] : [[0, h]];
    for (const [ya, yb] of parts) if (yb - ya > 0.02) { const m = (s + e) / 2; k.box(mat, ax + ux * m, y0 + (ya + yb) / 2, az + uz * m, t, yb - ya, e - s, { yaw }); }
  }
}

export interface ShellOpts {
  /** window offsets per wall: z on e/w walls, x on n/s walls (from the building's centre) */
  windows?: Partial<Record<Wall, number[]>>;
  chimney?: 'n' | 's' | null;
  roof?: MatId; wall?: MatId; over?: number;
  /** the door's id, unique within the site */
  door?: string;
  /** a lamp hung from the middle tie beam (default on) */
  lamp?: boolean;
}

/** A log building from its plan: returns the floor height (site frame). */
export function logShell(k: Kit, b: BuildingDef, o: ShellOpts = {}): number {
  const st = b.storeys[0], fy = st.y, h = st.h, r = b.wall / 2, hx = b.w / 2, hz = b.d / 2, cx = b.lx, cz = b.lz, rise = b.rise, wallMat = o.wall ?? 'logs';
  const foot = plinth(k, cx, cz, b.w + 0.5, b.d + 0.5, fy - 0.1);
  k.box('planks', cx, fy - 0.05, cz, b.w - 0.1, 0.1, b.d - 0.1);
  // the four walls: n/s courses sit half a log up, so the corners interleave
  const lift = r * 0.9;
  const win = (list: number[] | undefined, half: number, dy: number): Opening[] => (list ?? []).map((p) => [p + half - 0.6, p + half + 0.6, 1.05 - dy, 2.05 - dy]);
  const ops: Record<Wall, Opening[]> = { e: win(o.windows?.e, hz, 0), w: win(o.windows?.w, hz, 0), n: win(o.windows?.n, hx, lift), s: win(o.windows?.s, hx, lift) };
  const dw = b.door.wall, along = b.door.at + (dw === 'e' || dw === 'w' ? hz : hx), dy = dw === 'n' || dw === 's' ? lift : 0;
  ops[dw].push([along - 0.62, along + 0.62, 0, 2.1 - dy]);
  k.logWall(cx + hx, cz - hz, cx + hx, cz + hz, fy, h, r, ops.e, wallMat);
  k.logWall(cx - hx, cz - hz, cx - hx, cz + hz, fy, h, r, ops.w, wallMat);
  k.logWall(cx - hx, cz - hz, cx + hx, cz - hz, fy + lift, h - lift, r, ops.n, wallMat);
  k.logWall(cx - hx, cz + hz, cx + hx, cz + hz, fy + lift, h - lift, r, ops.s, wallMat);
  // a squared sill under each n/s wall fills the half log of air below its first course
  for (const sd of [-1, 1]) {
    const wl: Wall = sd < 0 ? 'n' : 's', spans: [number, number][] = wl === dw ? [[-hx, b.door.at - 0.62], [b.door.at + 0.62, hx]] : [[-hx, hx]];
    for (const [a0, a1] of spans) if (a1 - a0 > 0.05) k.box('dark', cx + (a0 + a1) / 2, fy + lift / 2 - 0.02, cz + sd * hz, a1 - a0, lift + 0.04, r * 1.7);
  }
  // skirting boards along the inside of the walls, where the round bottom course meets the floor
  for (const wl of ['e', 'w', 'n', 's'] as Wall[]) {
    const ew = wl === 'e' || wl === 'w', sd = wl === 'e' || wl === 's' ? 1 : -1, half = (ew ? b.d : b.w) / 2 - r;
    // spans along the wall (from its middle), less the doorway
    const spans: [number, number][] = wl === dw ? [[-half, b.door.at - 0.66], [b.door.at + 0.66, half]] : [[-half, half]];
    for (const [a0, a1] of spans) if (a1 - a0 > 0.05) {
      const m = (a0 + a1) / 2, off = sd * ((ew ? hx : hz) - r - 0.02);
      if (ew) k.box('dark', cx + off, fy + 0.07, cz + m, 0.05, 0.14, a1 - a0, { solid: false }); else k.box('dark', cx + m, fy + 0.07, cz + off, a1 - a0, 0.14, 0.05, { solid: false });
    }
  }
  // windows
  for (const wl of ['e', 'w', 'n', 's'] as Wall[]) for (const p of o.windows?.[wl] ?? []) {
    const x = wl === 'e' ? cx + hx : wl === 'w' ? cx - hx : cx + p, z = wl === 'n' ? cz - hz : wl === 's' ? cz + hz : cz + p;
    glazed(k, x, fy + 1.55, z, 1.2, 1.0, WALL_YAW[wl], b.wall);
  }
  // the door: a hinged leaf in the opening, trimmed outside and in
  {
    const yaw = WALL_YAW[dw], nx = Math.sin(yaw), nz = Math.cos(yaw), ux = Math.cos(yaw), uz = -Math.sin(yaw);
    const x = dw === 'e' ? cx + hx : dw === 'w' ? cx - hx : cx + b.door.at, z = dw === 'n' ? cz - hz : dw === 's' ? cz + hz : cz + b.door.at;
    k.hinge(o.door ?? 'door', x, fy, z, yaw, 1.24, 2.1, { wall: b.wall });
    for (const side of [1, -1]) {
      const fx = x + nx * side * (r + 0.02), fz = z + nz * side * (r + 0.02);
      k.box('old', fx, fy + 2.2, fz, 1.6, 0.16, 0.1, { yaw, solid: false });
      for (const e of [-1, 1]) k.box('old', fx + ux * e * 0.7, fy + 1.05, fz + uz * e * 0.7, 0.14, 2.2, 0.1, { yaw, solid: false });
    }
    // a threshold board
    k.box('old', x, fy + 0.02, z, 1.3, 0.04, b.wall + 0.1, { yaw, solid: false });
  }
  // roof: slates on solid slopes, boards under them, the gable ends closed (drawn and solid)
  k.gable(cx, fy + h, cz, b.w, b.d, rise, { mat: o.roof ?? 'roof', gableMat: 'planks', over: o.over ?? 0.7 });
  lining(k, cx, fy + h, cz, b.w, b.w - b.wall, b.d - b.wall, rise);
  for (const s of [-1, 1]) {
    const zz = cz + s * hz;
    k.hull([[cx - hx, fy + h - 0.05, zz - r], [cx + hx, fy + h - 0.05, zz - r], [cx, fy + h + rise, zz - r], [cx - hx, fy + h - 0.05, zz + r], [cx + hx, fy + h - 0.05, zz + r], [cx, fy + h + rise, zz + r]]);
    // the inside face of the gable end, boarded
    k.tri('planks', [[cx - hx + r, fy + h, zz - s * r], [cx + hx - r, fy + h, zz - s * r], [cx, fy + h + rise - 0.1, zz - s * r]]);
    // barge boards
    k.beam('dark', cx - hx - 0.5, fy + h - 0.05, cz + s * (hz + 0.55), cx, fy + h + rise * 1.12, cz + s * (hz + 0.55), 0.12, 0.2);
    k.beam('dark', cx + hx + 0.5, fy + h - 0.05, cz + s * (hz + 0.55), cx, fy + h + rise * 1.12, cz + s * (hz + 0.55), 0.12, 0.2);
  }
  // open rafters: tie beams across, a ridge beam along
  const n = Math.max(1, Math.round(b.d / 2.6));
  for (let i = 0; i <= n; i++) { const z = cz - hz + r + ((b.d - b.wall) * i) / n; k.beam('dark', cx - hx + r, fy + h - 0.1, z, cx + hx - r, fy + h - 0.1, z, 0.15, 0.2); }
  k.beam('dark', cx, fy + h + rise - 0.32, cz - hz + r, cx, fy + h + rise - 0.32, cz + hz - r, 0.16, 0.2);
  if (o.chimney) {
    const s = o.chimney === 'n' ? -1 : 1, top = fy + h + rise + 1.1;
    k.box('stone', cx, (foot + top) / 2, cz + s * (hz + 0.35), 1.5, top - foot, 1.0);
    k.box('stone', cx, top + 0.1, cz + s * (hz + 0.35), 1.75, 0.22, 1.25, { solid: false });
    k.smoke(cx, top + 0.5, cz + s * (hz + 0.35), 1);
  }
  if (o.lamp !== false) { const z = cz - hz + r + ((b.d - b.wall) * Math.round(n / 2)) / n; k.log('black', cx, fy + h - 0.1, z, cx, fy + h - 0.55, z, 0.012, { seg: 4 }); k.lantern(cx, fy + h - 0.68, z, { intensity: 6, dist: Math.max(7, b.d * 0.7) }); }
  return fy;
}

/** Boards under both slopes of a gable (a roof `w` wide rising `rise`) over a room `wi` by `d` inside:
 *  the ceiling seen from inside. */
export function lining(k: Kit, cx: number, y: number, cz: number, w: number, wi: number, d: number, rise: number): void {
  const hi = wi / 2, slope = Math.atan2(rise, w / 2), run = hi / Math.cos(slope);
  for (const s of [-1, 1]) k.box('planks', cx + s * hi / 2, y + rise * (1 - hi / w) - 0.09, cz, run, 0.04, d, { roll: -s * slope, solid: false });
}
