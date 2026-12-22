// The ways into the hollow of the giant tree. In the room its two doors and its sap lifts carried people off by a fade; here the root
// door and the Crown Gate stand open, and where only a lift of sap went, from the heart chamber to the rings under the crown, a stair winds up.
import { groundHeight } from './room/world/layout.ts';
import { HEART } from './room/world/heartpine.ts';
import type { SdfScene } from './room/world/sdf.ts';
import type { CaveChunk } from './room/world/cavemesh.ts';
import type { Side } from './ways.ts';

type P3 = [number, number, number];
type C2 = [number, number];
/** What this needs of the room's plan of the hollow. */
export interface HeartPlan { gy: number; ax: (y: number) => C2; F0: number; Fc: number; A0: number; doorTh: number; hall: { c: C2; r: number }; chamber: { c: C2; r: number; ry: number }; tower: { c: C2 } }
interface Wood { wood: number; bark: number; floor: number }
interface Dressing { rail(pts: P3[], h?: number): void; root(pts: P3[], r: number | number[], wobble?: number): void; lantern(top: P3, drop: number, lamp?: boolean): void }

/** The root door stands this far from the middle, and the Crown Gate at this turn from south, at this height. */
const ROOT_R = 27.6, GATE = { turn: 0.44, y: 166 };
const mixed = (a: number, b: number, t: number): number => a + (b - a) * Math.min(1, Math.max(0, t));

interface Door { /** The middle of its sill, and which way is out. */ x: number; y: number; z: number; ox: number; oz: number; half: number; high: number; /** Metres in front of that middle where the wood ends. */ end: number }
let root: Door | null = null, gate: Door | null = null;
/** Both doors, from outside. The root door's turn is the room's own search for the widest gap between two roots. */
function doors(p: HeartPlan): [Door, Door] {
  if (!root || !gate) {
    const ox = Math.cos(p.doorTh), oz = Math.sin(p.doorTh), x = ox * ROOT_R, z = oz * ROOT_R;
    root = { x, z, y: groundHeight(x + ox * 2, z + oz * 2), ox, oz, half: 2.3, high: 6.6, end: -1.2 };
    const gx = Math.sin(GATE.turn), gz = Math.cos(GATE.turn), h = GATE.y + 2 - groundHeight(0, 0), [cx, cz] = HEART.axis(h), r = HEART.radius(h);
    gate = { x: cx + gx * r, z: cz + gz * r, y: GATE.y, ox: gx, oz: gz, half: 1.5, high: 4.9, end: 0.6 };
  }
  return [root, gate];
}

/** The stair: round the chamber's wall, up a wide shaft in the trunk, and by a narrow turn through the floor of the rings. */
function stair(p: HeartPlan): { line: P3[]; inner: P3[]; wide: number; narrow: number } {
  const top = p.A0 - p.Fc, wide = 12.5, narrow = top - 13, wall = (h: number): number => p.chamber.r * Math.sqrt(Math.max(0, 1 - ((h - 4) / p.chamber.ry) ** 2));
  const middle = (h: number): C2 => { const s = p.ax(p.Fc + 32), a = mixed(0, 1, (h - 9) / 6), b = mixed(0, 1, (h - narrow + 4) / 5), at = (i: 0 | 1): number => mixed(mixed(p.chamber.c[i], s[i], a), p.tower.c[i], b); return [at(0), at(1)]; };
  const radius = (h: number): number => (h < wide + 4 ? Math.max(3.9, Math.min(9.6, wall(h) - 3)) : mixed(3.9, 1.55, (h - narrow + 5) / 5));
  const walk = (slope: number): { line: P3[]; inner: P3[]; turn: number } => {
    const line: P3[] = [], inner: P3[] = []; let turn = (15 * Math.PI) / 180, h = 0;
    for (;;) {
      const [cx, cz] = middle(h), r = radius(h), c = Math.cos(turn), s = Math.sin(turn), y = p.Fc + h;
      line.push([cx + c * r, y, cz + s * r]); if (r > 2.6) inner.push([cx + c * (r - 1.2), y, cz + s * (r - 1.2)]);
      if (h >= top) return { line, inner, turn };
      const step = Math.min(r < 2.6 ? 0.7 : 1.1, (top - h) / slope || 1); h = Math.min(top, h + step * slope); turn += step / r;
    }
  };
  // It has to come out on the free side of the floor above, at about 210 degrees and clear of the fungus under the first landing: the slope is set so that it does.
  let best = walk(0.44), far = 9; for (let slope = 0.4; slope < 0.48; slope += 0.0005) { const w = walk(slope), off = Math.abs((((w.turn * 180) / Math.PI - 210 + 540) % 360) - 180); if (off < far) { far = off; best = w; } }
  const [x, y, z] = best.line.at(-1)!, [cx, cz] = p.tower.c, l = Math.hypot(x - cx, z - cz); best.line.push([cx + ((x - cx) / l) * 3.9, y, cz + ((z - cz) / l) * 3.9]);
  return { line: best.line, inner: best.inner, wide, narrow };
}

/** Carves them into the room's own wood. */
export function carveHeart(s: SdfScene, p: HeartPlan, m: Wood): void {
  const [low, high] = doors(p), at = (d: Door, out: number, y: number): P3 => [d.x + d.ox * out, y, d.z + d.oz * out];
  s.tunnel([at(low, 10 - ROOT_R, p.F0 + 1.4), at(low, -4, low.y + 1.45), at(low, 1.5, low.y + 1.45)], 2.5, { floor: 1.4, mat: m.wood, noise: 0.25 });
  const c = p.ax(p.A0); s.tunnel([[c[0] + high.ox * 4, p.A0 + 1.2, c[1] + high.oz * 4], at(high, 2, high.y + 1.2)], 1.9, { floor: 1.2, mat: m.wood, noise: 0.1 });
  const { line, wide, narrow } = stair(p), shaft = p.ax(p.Fc + 32), y = p.Fc;
  s.shaft(shaft[0], shaft[1], y + wide, y + narrow + 1, 5.6, { mat: m.wood, noise: 0.6 });
  s.tunnel(line.filter((q, i) => i % 3 === 0 && q[1] > y + 6 && q[1] < y + wide + 8).map((q) => [q[0], q[1] + 1.7, q[2]] as P3), 2.3, { floor: 1.7, mat: m.wood, noise: 0.2 });
  s.tunnel(line.filter((q, i) => i % 2 === 0 && q[1] > y + narrow - 5 && q[1] < y + narrow + 5).map((q) => [q[0], q[1] + 1.6, q[2]] as P3), 2.1, { floor: 1.6, mat: m.wood, noise: 0.1 });
  s.shaft(p.tower.c[0], p.tower.c[1], y + narrow + 1, p.A0 + 2, 2.8, { mat: m.wood, noise: 0 });
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], thin = a[1] > y + narrow - 1, k = 0.35 / (Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1);
    // Each piece reaches a little into the next, so that no slit is left on the outside of the turn.
    s.ramp([a[0] - (b[0] - a[0]) * k, a[1] - (b[1] - a[1]) * k, a[2] - (b[2] - a[2]) * k], [b[0] + (b[0] - a[0]) * k, b[1] + (b[1] - a[1]) * k, b[2] + (b[2] - a[2]) * k], thin ? 2.4 : 2.8, { thick: thin ? 0.7 : 1.1, mat: m.floor, noise: 0 });
  }
  s.pillar(p.tower.c[0], p.tower.c[1], y + narrow - 1, p.A0 + 0.9, 0.55, 0.45, { mat: m.bark, noise: 0 });
}

/** Rails on the open side, and drops of sap to see by. */
export function dressHeart(to: Dressing, p: HeartPlan): void {
  const { inner, line, narrow } = stair(p); to.rail(inner.slice(2));
  for (let i = 8; i < inner.length - 3; i += 14) {
    const [x, y, z] = inner[i], [lx, , lz] = line[i], ux = (x - lx) / 1.2, uz = (z - lz) / 1.2;
    to.root([[x, y + 1, z], [x, y + 2.4, z], [x + ux * 0.5, y + 3.2, z + uz * 0.5]], [0.12, 0.09, 0.06], 0.05); to.lantern([x + ux * 0.55, y + 3.2, z + uz * 0.55], 0.8);
  }
  const [cx, cz] = p.tower.c; for (let i = inner.length + 4; i < line.length - 3; i += 9) { const [x, y, z] = line[i], l = Math.hypot(x - cx, z - cz); if (y > p.Fc + narrow) to.lantern([cx + ((x - cx) / l) * 2.3, y + 2.9, cz + ((z - cz) / l) * 2.3], 0.5); }
  const [low] = doors(p); for (const out of [-7, -13]) to.lantern([low.x + low.ox * out - low.oz * 1.5, p.F0 + 3.7, low.z + low.oz * out + low.ox * 1.5], 0.7);
}

/** The lines one walks along: in at the root door, up from the chamber to the rings, and out of the Crown Gate. */
export function heartWays(p: HeartPlan): { id: string; pts: P3[] }[] {
  const [low, high] = doors(p), at = (d: Door, out: number, y: number): P3 => [d.x + d.ox * out, y, d.z + d.oz * out], c = p.ax(p.A0), { line } = stair(p);
  return [
    { id: 'root_door', pts: [at(low, 8, groundHeight(low.x + low.ox * 8, low.z + low.oz * 8)), at(low, 3, low.y), at(low, -4, low.y), at(low, 11 - ROOT_R, p.F0), at(low, 9 - ROOT_R, p.F0)] },
    { id: 'chamber_foot', pts: [[p.chamber.c[0] + 9 * Math.cos(5.24), p.Fc, p.chamber.c[1] + 9 * Math.sin(5.24)], [p.chamber.c[0] + 7.8, p.Fc, p.chamber.c[1] - 3.5], line[0]] },
    { id: 'heart_stair', pts: line },
    { id: 'crown_gate', pts: [line.at(-1)!, [c[0] - 4, p.A0, c[1] + 1], [c[0] - 2.8, p.A0, c[1] + 3.2], [c[0] + 0.4, p.A0, c[1] + 4.3], [c[0] + high.ox * 4.4, p.A0, c[1] + high.oz * 4.4], at(high, -1, high.y), at(high, 3.4, high.y)] },
  ];
}

/** The wood of the hollow ends at the two doors; what lies past them is dropped, and the last points are drawn back onto the line. */
export function openHeart(chunk: CaveChunk, p: HeartPlan): void {
  const q = chunk.positions, far = new Uint8Array(q.length / 3), back: (() => void)[] = [];
  for (const d of doors(p)) for (let i = 0; i < far.length; i++) {
    const x = q[i * 3], y = q[i * 3 + 1], z = q[i * 3 + 2], out = (x - d.x) * d.ox + (z - d.z) * d.oz - d.end, aside = Math.abs((x - d.x) * d.oz - (z - d.z) * d.ox);
    if (out > 0 && aside < 6 && Math.abs(y - d.y) < 9) { far[i] = 1; back.push(() => { q[i * 3] = x - out * d.ox; q[i * 3 + 2] = z - out * d.oz; }); }
  }
  if (!back.length) return;
  const keep: number[] = []; for (let t = 0; t < chunk.indices.length; t += 3) if (!(far[chunk.indices[t]] && far[chunk.indices[t + 1]] && far[chunk.indices[t + 2]])) keep.push(chunk.indices[t], chunk.indices[t + 1], chunk.indices[t + 2]);
  for (const f of back) f(); chunk.indices = Uint32Array.from(keep);
}

/** Where the bark and the roots are open for them. */
export function barkHoles(p: HeartPlan): Side[][] {
  return doors(p).map((d, i) => {
    const out = (x: number, z: number): number => (x - d.x) * d.ox + (z - d.z) * d.oz, aside = (x: number, z: number): number => (x - d.x) * d.oz - (z - d.z) * d.ox, deep = i ? 6 : 17, wide = d.half + (i ? 0.1 : 0.2);
    return [(x, z) => wide - aside(x, z), (x, z) => wide + aside(x, z), (x, z) => 1.2 - out(x, z), (x, z) => out(x, z) + deep, (_x, _z, y) => y - d.y + 0.6, (_x, _z, y) => d.y + d.high - 0.4 - y] as Side[];
  });
}
