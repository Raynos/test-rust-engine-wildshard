// The rooms inside the forest floor's buildings, laid out from data. Every piece of furniture is built
// by one named function in PIECES, so a "bed" or a "hearth" is restyled everywhere at once; ROOMS says
// which pieces stand where in each building (src/world/plan.ts). The look (materials, dressing, light
// mood) is for a later dressing pass: these are the shapes, the places and the colliders.
//
// Piece frame: the piece's own +z faces into the room (its back against a wall at -z); `yaw` turns it
// in the site's frame (0: back to the north wall, PI: back to the south, -PI/2: back to the east wall,
// PI/2: back to the west). Positions in a room plan are (u, v) from the building's middle, on a floor.
import type { Kit, MatId } from './kit.ts';
import { building } from './plan.ts';
import type { BuildingDef } from './plan.ts';
import { barrel, crate } from './sites.ts';

export interface PieceOpts { w?: number; d?: number; len?: number; top?: number; n?: number; s?: number; mat?: MatId; lit?: boolean }
type Piece = (k: Kit, x: number, y: number, z: number, yaw: number, o: PieceOpts) => void;

let seed = 5150; const rnd = (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
/** A frame at (x, z) turned by yaw: its local (a, b) to the site frame. */
const frame = (x: number, z: number, yaw: number) => { const c = Math.cos(yaw), s = Math.sin(yaw); return (a: number, b: number): [number, number] => [x + a * c + b * s, z - a * s + b * c]; };

/** Every piece of furniture, by name. */
export const PIECES: Record<string, Piece> = {
  /** a plank bed 2 m along x, 1 m deep: frame, straw mattress, a hide blanket, a bolster */
  bed: (k, x, y, z, yaw) => {
    const P = frame(x, z, yaw);
    k.box('dark', x, y + 0.22, z, 2.0, 0.16, 1.0, { yaw, solid: false });
    for (const [a, b] of [[-0.95, -0.45], [0.95, -0.45], [-0.95, 0.45], [0.95, 0.45]]) { const q = P(a, b); k.box('dark', q[0], y + 0.2, q[1], 0.09, 0.4, 0.09, { yaw, solid: false }); }
    { const q = P(-0.95, -0.45), r = P(-0.95, 0.45); k.box('dark', (q[0] + r[0]) / 2, y + 0.55, (q[1] + r[1]) / 2, 0.08, 0.5, 1.0, { yaw, solid: false }); }
    k.box('canvas', x, y + 0.36, z, 1.9, 0.14, 0.9, { yaw, solid: false });
    { const q = P(0.25, 0); k.box('hide', q[0], y + 0.45, q[1], 1.3, 0.05, 0.96, { yaw, solid: false }); }
    { const q = P(-0.72, 0); k.box('canvas', q[0], y + 0.5, q[1], 0.3, 0.14, 0.7, { yaw, solid: false }); }
    k.collider(x, y + 0.3, z, 2.0, 0.6, 1.0, 'wood', yaw);
  },
  /** two beds one over the other, with posts and a ladder at the foot */
  bunk: (k, x, y, z, yaw) => {
    const P = frame(x, z, yaw);
    for (const h of [0, 1.15]) {
      k.box('dark', x, y + 0.3 + h, z, 2.0, 0.12, 0.95, { yaw, solid: false });
      k.box('canvas', x, y + 0.42 + h, z, 1.9, 0.12, 0.85, { yaw, solid: false });
      { const q = P(0.2, 0); k.box(h ? 'hide' : 'canvas', q[0], y + 0.5 + h, q[1], 1.2, 0.04, 0.9, { yaw, solid: false }); }
    }
    for (const [a, b] of [[-0.98, -0.45], [0.98, -0.45], [-0.98, 0.45], [0.98, 0.45]]) { const q = P(a, b); k.box('dark', q[0], y + 0.95, q[1], 0.09, 1.9, 0.09, { yaw, solid: false }); }
    for (let i = 0; i < 4; i++) { const q = P(0.98, 0.5); k.box('old', q[0], y + 0.35 + i * 0.35, q[1], 0.06, 0.05, 0.4, { yaw, solid: false }); }
    k.collider(x, y + 0.95, z, 2.0, 1.9, 0.95, 'wood', yaw);
  },
  /** a plank table, w along x, d deep */
  table: (k, x, y, z, yaw, o) => {
    const w = o.w ?? 1.6, d = o.d ?? 0.9, P = frame(x, z, yaw);
    k.box('planks', x, y + 0.76, z, w, 0.06, d, { yaw, solid: false });
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const q = P(a * (w / 2 - 0.1), b * (d / 2 - 0.1)); k.box('dark', q[0], y + 0.37, q[1], 0.08, 0.74, 0.08, { yaw, solid: false }); }
    { const q = P(0, 0); k.box('dark', q[0], y + 0.66, q[1], w - 0.24, 0.1, d - 0.24, { yaw, solid: false }); }
    k.collider(x, y + 0.4, z, w, 0.8, d, 'wood', yaw);
    // a table somebody eats and works at: mugs, a trencher with a loaf, a folded blanket, a knife
    if (w >= 1.5) {
      const top = y + 0.79, n = 2 + ((rnd() * 3) | 0);
      for (let i = 0; i < n; i++) {
        const q = P((rnd() - 0.5) * (w - 0.6), (rnd() - 0.5) * (d - 0.36)), mm: MatId = i % 2 ? 'bronze' : 'old';
        k.log(mm, q[0], top, q[1], q[0], top + 0.11, q[1], 0.04, { seg: 8, r2: 0.036 });
        k.box(mm, q[0] + 0.05, top + 0.06, q[1], 0.03, 0.06, 0.014, { yaw: rnd() * 3, solid: false });
      }
      { const q = P(w * 0.24, d * 0.1); k.log('plate', q[0], top, q[1], q[0], top + 0.014, q[1], 0.14, { seg: 12 }); k.box('hide', q[0], top + 0.06, q[1], 0.2, 0.09, 0.12, { yaw: yaw + 0.5, solid: false });
        k.box('plate', q[0] + 0.2, top + 0.006, q[1] + 0.05, 0.18, 0.006, 0.022, { yaw: yaw + 1.1, solid: false }); }
      { const q = P(-w * 0.32, -d * 0.08); k.box('hide', q[0], top + 0.035, q[1], 0.44, 0.07, 0.32, { yaw: yaw + 0.25, solid: false }); k.box('canvas', q[0], top + 0.095, q[1], 0.4, 0.05, 0.28, { yaw: yaw + 0.25, solid: false }); }
      { const q = P(w * 0.02, -d * 0.2); k.log('old', q[0], top, q[1], q[0], top + 0.05, q[1], 0.11, { seg: 10, r2: 0.13 }); }
    }
  },
  /** a plank bench, len along x */
  bench: (k, x, y, z, yaw, o) => {
    const len = o.len ?? 1.6, P = frame(x, z, yaw);
    k.box('old', x, y + 0.44, z, len, 0.06, 0.34, { yaw, solid: false });
    for (const a of [-1, 1]) { const q = P(a * (len / 2 - 0.15), 0); k.box('dark', q[0], y + 0.21, q[1], 0.07, 0.42, 0.3, { yaw, solid: false }); }
    k.collider(x, y + 0.23, z, len, 0.46, 0.34, 'wood', yaw);
  },
  stool: (k, x, y, z) => { k.log('old', x, y + 0.44, z, x, y + 0.5, z, 0.2, { seg: 9 }); for (let i = 0; i < 3; i++) { const a = i * 2.094; k.log('dark', x + Math.cos(a) * 0.14, y, z + Math.sin(a) * 0.14, x + Math.cos(a) * 0.08, y + 0.45, z + Math.sin(a) * 0.08, 0.025, { seg: 4 }); } },
  /** a stone fireplace with its back to a wall: a firebox, a mantel, a breast up to `top`, a live fire */
  hearth: (k, x, y, z, yaw, o) => {
    const w = o.w ?? 2.0, top = o.top ?? 2.7, P = frame(x, z, yaw);
    for (const a of [-1, 1]) { const q = P(a * (w / 2 - 0.2), 0); k.box('stone', q[0], y + 0.55, q[1], 0.4, 1.1, 0.8, { yaw }); }
    { const q = P(0, -0.25); k.box('stone', q[0], y + 0.55, q[1], w - 0.8, 1.1, 0.3, { yaw }); }
    { const q = P(0, 0.05); k.box('stone', q[0], y + 1.25, q[1], w, 0.3, 0.9, { yaw }); k.box('dark', q[0], y + 1.43, q[1] , w + 0.2, 0.08, 1.0, { yaw, solid: false }); }
    { const q = P(0, -0.1); k.box('stone', q[0], (y + 1.4 + y + top) / 2, q[1], w * 0.7, top - 1.4, 0.6, { yaw }); }
    { const q = P(0, 0.55); k.box('stone', q[0], y + 0.04, q[1], w + 0.3, 0.08, 0.5, { yaw, solid: false }); }
    { const q = P(0, 0); k.box('ember', q[0], y + 0.06, q[1], w - 0.9, 0.06, 0.5, { yaw, solid: false }); for (const a of [-0.25, 0.25]) { const r = P(a, 0); k.log('bark', r[0], y + 0.12, r[1] - 0.2, r[0] + 0.05, y + 0.18, r[1] + 0.2, 0.07, { seg: 6 }); }
      const wq = k.world(q[0], y + 0.3, q[1]); k.fires.push({ x: wq.x, y: wq.y, z: wq.z, size: 0.45 }); k.lamp(P(0, 0.6)[0], y + 0.6, P(0, 0.6)[1], 0xff8a3a, 14, 8, 0.35); }
    // split wood stacked beside it, a pot on its hook, a poker leaning on the stone
    for (let i = 0; i < 7; i++) { const row = i < 4 ? 0 : 1, q = P(w / 2 + 0.3 + (rnd() - 0.5) * 0.04, -0.1 + (i - (row ? 5.5 : 1.5)) * 0.15); k.log('bark', q[0] - 0.02, y + 0.08 + row * 0.14, q[1], q[0] + 0.02, y + 0.08 + row * 0.14, q[1], 0.07, { seg: 6 }); }
    { const a = P(w / 2 + 0.12, -0.1), b = P(w / 2 + 0.48, -0.1); k.log('bark', a[0], y + 0.08, a[1], b[0], y + 0.08, b[1], 0.07, { seg: 6 }); }
    { const q = P(0, 0.05); k.log('plate', q[0], y + 0.5, q[1], q[0], y + 0.72, q[1], 0.14, { seg: 10, r2: 0.16 }); k.log('dark', q[0], y + 0.72, q[1], q[0], y + 1.08, q[1], 0.012, { seg: 4 }); }
    { const q = P(-w / 2 - 0.12, 0.42); k.log('rust', q[0], y, q[1], q[0] + 0.04, y + 0.9, q[1] - 0.14, 0.012, { seg: 4 }); }
  },
  /** an iron stove with a pipe up to `top` */
  stove: (k, x, y, z, yaw, o) => {
    const top = o.top ?? 2.7;
    k.box('rust', x, y + 0.45, z, 0.8, 0.7, 0.6, { yaw }); k.box('plate', x, y + 0.82, z, 0.86, 0.05, 0.66, { yaw, solid: false });
    k.box('ember', ...((): [number, number, number] => { const q = frame(x, z, yaw)(0, 0.31); return [q[0], y + 0.4, q[1]]; })(), 0.4, 0.2, 0.02, { yaw, solid: false });
    k.log('rust', x, y + 0.85, z, x, y + top, z, 0.09, { seg: 8 });
    k.lamp(x, y + 0.6, z, 0xff8a3a, 5, 5, 0.3);
  },
  /** a serving counter, len along x, waist high */
  counter: (k, x, y, z, yaw, o) => {
    const len = o.len ?? 2.4;
    k.box('planks', x, y + 0.48, z, len, 0.96, 0.56, { yaw }); k.box('old', x, y + 1.0, z, len + 0.1, 0.07, 0.68, { yaw, solid: false });
    const P = frame(x, z, yaw); for (let i = 0; i < 3; i++) { const q = P(-len / 2 + 0.4 + i * 0.5, -0.05); k.box(i % 2 ? 'rust' : 'canvas', q[0], y + 1.12, q[1], 0.22, 0.18, 0.22, { yaw: yaw + i, solid: false }); }
  },
  /** a shelf unit against a wall: three boards of jars, boxes and bundles */
  shelf: (k, x, y, z, yaw, o) => {
    const len = o.len ?? 1.4, P = frame(x, z, yaw);
    for (const a of [-1, 1]) { const q = P(a * len / 2, 0); k.box('dark', q[0], y + 0.95, q[1], 0.06, 1.9, 0.38, { yaw, solid: false }); }
    for (let i = 0; i < 4; i++) {
      k.box('old', x, y + 0.1 + i * 0.58, z, len, 0.04, 0.36, { yaw, solid: false });
      if (i < 3) for (let j = 0; j < 4; j++) { if (rnd() < 0.25) continue; const q = P(-len / 2 + 0.22 + j * (len - 0.44) / 3, 0); const m: MatId = (['canvas', 'rust', 'hide', 'pale'] as MatId[])[(rnd() * 4) | 0]; k.box(m, q[0], y + 0.24 + i * 0.58, q[1], 0.18 + rnd() * 0.1, 0.2 + rnd() * 0.12, 0.2, { yaw: yaw + rnd() * 0.4, solid: false }); }
    }
    k.collider(x, y + 0.95, z, len, 1.9, 0.38, 'wood', yaw);
  },
  /** a strong chest with iron bands */
  chest: (k, x, y, z, yaw) => {
    const P = frame(x, z, yaw);
    k.box('old', x, y + 0.26, z, 0.9, 0.52, 0.52, { yaw }); k.box('dark', x, y + 0.55, z, 0.94, 0.08, 0.56, { yaw, solid: false });
    for (const a of [-0.3, 0.3]) { const q = P(a, 0); k.box('rust', q[0], y + 0.3, q[1], 0.06, 0.6, 0.57, { yaw, solid: false }); }
    { const q = P(0, 0.27); k.box('bronze', q[0], y + 0.42, q[1], 0.1, 0.12, 0.03, { yaw, solid: false }); }
  },
  crate: (k, x, y, z, yaw, o) => crate(k, x, y, z, o.s ?? 0.6, yaw),
  barrel: (k, x, y, z, _yaw, o) => barrel(k, x, y, z, o.s ?? 0.9),
  /** a hide rug, w by d */
  rug: (k, x, y, z, yaw, o) => { k.box('hide', x, y + 0.012, z, o.w ?? 2.0, 0.02, o.d ?? 1.3, { yaw, solid: false }); },
  /** a lantern standing on whatever is at height `top` (a table), lit */
  lamp: (k, x, y, z, _yaw, o) => { k.lantern(x, y + (o.top ?? 0.79) + 0.12, z, { intensity: 8, dist: 7, size: 0.13 }); },
  /** a wall rack at shoulder height: antlers, a spare bow, coiled rope */
  rack: (k, x, y, z, yaw, o) => {
    const len = o.len ?? 1.4, P = frame(x, z, yaw);
    k.box('dark', x, y + 1.55, z, len, 0.12, 0.06, { yaw, solid: false });
    for (let i = 0; i < 3; i++) { const a = -len / 2 + 0.25 + i * (len - 0.5) / 2, q = P(a, 0.05); k.log('pale', q[0], y + 1.62, q[1], q[0], y + 1.85, q[1] + 0.05, 0.02, { seg: 4, r2: 0.01 }); }
    { const q = P(-len * 0.2, 0.06); k.log('dark', q[0] - 0.3, y + 1.1, q[1], q[0] + 0.3, y + 1.5, q[1], 0.02, { seg: 4 }); }
    { const q = P(len * 0.3, 0.07); k.log('rope', q[0], y + 1.2, q[1], q[0], y + 1.45, q[1], 0.11, { seg: 8, r2: 0.12 }); }
  },
  /** sacks of grain or flour, `n` of them, heaped */
  sacks: (k, x, y, z, yaw, o) => {
    const n = o.n ?? 5, P = frame(x, z, yaw);
    for (let i = 0; i < n; i++) { const q = P(-0.6 + (i % 3) * 0.6, (rnd() - 0.5) * 0.1); k.box('canvas', q[0], y + 0.2 + Math.floor(i / 3) * 0.36, q[1], 0.56, 0.38, 0.42, { yaw: yaw + (rnd() - 0.5) * 0.5, solid: false }); }
    k.collider(x, y + 0.36, z, 1.8, 0.72, 0.5, 'wood', yaw);
  },
  /** the mill's stones in their vat, the hopper over them and the crown gear on the spindle */
  millstones: (k, x, y, z, _yaw, o) => {
    const top = o.top ?? 2.7;
    k.log('old', x, y, z, x, y + 0.75, z, 0.85, { seg: 16, solid: true }); k.log('dark', x, y + 0.75, z, x, y + 0.8, z, 0.9, { seg: 16 });
    k.log('stone', x, y + 0.8, z, x, y + 1.0, z, 0.7, { seg: 14 });
    k.log('old', x, y + 1.2, z, x, y + 1.65, z, 0.22, { seg: 4, r2: 0.48 });
    k.log('dark', x, y + 1.0, z, x, y + top, z, 0.07, { seg: 6 });
    k.log('dark', x, y + 1.85, z, x, y + 1.95, z, 0.62, { seg: 16 });
    for (let i = 0; i < 12; i++) { const a = i * 0.5236; k.box('old', x + Math.cos(a) * 0.62, y + 1.99, z + Math.sin(a) * 0.62, 0.07, 0.1, 0.07, { solid: false }); }
  },
  /** the gear on the wheel's axle, standing up inside the river wall */
  gear: (k, x, y0, z, _yaw, o) => { const y = y0 + (o.top ?? 1.78); k.log('dark', x - 0.08, y, z, x + 0.08, y, z, 0.62, { seg: 16 }); k.log('rust', x - 0.2, y, z, x + 0.9, y, z, 0.13, { seg: 8 }); for (let i = 0; i < 12; i++) { const a = i * 0.5236; k.box('old', x - 0.14, y + Math.cos(a) * 0.62, z + Math.sin(a) * 0.62, 0.1, 0.07, 0.07, { solid: false }); } },
  /** the engine house's boiler, lying along z, its flue up into the stack */
  boiler: (k, x, y, z, _yaw, o) => {
    const len = o.len ?? 2.0;
    k.log('rust', x, y + 0.7, z - len / 2, x, y + 0.7, z + len / 2, 0.5, { seg: 14, solid: true });
    for (const t of [-0.4, 0, 0.4]) k.log('plate', x, y + 0.7, z + t * len, x, y + 0.7, z + t * len + 0.05, 0.53, { seg: 14 });
    k.box('stone', x, y + 0.1, z, 0.9, 0.2, len, { solid: false });
    k.box('ember', x, y + 0.55, z - len / 2 - 0.01, 0.3, 0.2, 0.02, { solid: false });
    k.log('rust', x, y + 1.15, z + len / 2 - 0.2, x, y + (o.top ?? 2.6), z + len / 2 - 0.2, 0.18, { seg: 9 });
    k.lamp(x, y + 0.6, z - len / 2 - 0.4, 0xff8a3a, 4, 5, 0.3);
  },
  /** a writing desk with a ledger, an inkpot and a candle */
  desk: (k, x, y, z, yaw, o) => {
    PIECES.table(k, x, y, z, yaw, { w: o.w ?? 1.2, d: 0.7 });
    const P = frame(x, z, yaw);
    { const q = P(-0.15, 0); k.box('dark', q[0], y + 0.81, q[1], 0.42, 0.04, 0.3, { yaw: yaw + 0.1, solid: false }); k.box('pale', q[0], y + 0.835, q[1], 0.38, 0.01, 0.27, { yaw: yaw + 0.1, solid: false }); }
    { const q = P(0.35, -0.15); k.log('black', q[0], y + 0.79, q[1], q[0], y + 0.86, q[1], 0.035, { seg: 6 }); }
    { const q = P(-0.45, -0.2); k.log('pale', q[0], y + 0.79, q[1], q[0], y + 0.92, q[1], 0.02, { seg: 5 }); k.lamp(q[0], y + 0.98, q[1], 0xffb060, 2.5, 4, 0.2); }
  },
  /** a sawyer's workbench: a vice, a saw on the wall behind */
  workbench: (k, x, y, z, yaw, o) => {
    PIECES.table(k, x, y, z, yaw, { w: o.w ?? 1.8, d: 0.7 });
    const P = frame(x, z, yaw);
    { const q = P(0.7, 0.2); k.box('rust', q[0], y + 0.86, q[1], 0.16, 0.14, 0.2, { yaw, solid: false }); }
    { const q = P(-0.2, -0.3); k.box('plate', q[0], y + 1.45, q[1], 1.1, 0.22, 0.01, { yaw, solid: false }); k.box('dark', q[0] - 0.55 * Math.cos(yaw), y + 1.45, q[1] + 0.55 * Math.sin(yaw), 0.1, 0.12, 0.04, { yaw, solid: false }); }
  },
  /** a sheet of paper lying on whatever is at height `top` */
  note: (k, x, y, z, yaw, o) => { k.box('pale', x, y + (o.top ?? 0.79) + 0.005, z, 0.21, 0.008, 0.29, { yaw: yaw + 0.3, solid: false }); },
};

/** One piece in a room: what, where (u, v from the building's middle), turned how, on which floor. */
export interface Placed { piece: string; u: number; v: number; yaw?: number; o?: PieceOpts; storey?: number }
const N = 0, S = Math.PI, E = -Math.PI / 2, W = Math.PI / 2; // back to the north / south / east / west wall

/** The room plans. The four hubs get a full plan, every other building a plain room. */
export const ROOMS: Record<string, Placed[]> = {
  // Hollow Lodge: the hall (hearth, long table, a counter and stores) and, through a partition, a bunk room under a loft
  lodge: [
    { piece: 'hearth', u: 0, v: -6.87, yaw: N, o: { w: 2.2, top: 3.3 } },
    { piece: 'rug', u: 0, v: -5.6, o: { w: 2.6, d: 1.4 } },
    { piece: 'bench', u: -1.6, v: -5.6, yaw: W, o: { len: 1.4 } }, { piece: 'bench', u: 1.6, v: -5.6, yaw: E, o: { len: 1.4 } },
    { piece: 'table', u: 0.5, v: -2.6, yaw: W, o: { w: 3.2, d: 1.0 } },
    { piece: 'bench', u: -0.55, v: -2.6, yaw: W, o: { len: 3.0 } }, { piece: 'bench', u: 1.55, v: -2.6, yaw: E, o: { len: 3.0 } },
    { piece: 'lamp', u: 0.5, v: -2.0 }, { piece: 'note', u: 0.6, v: -3.4 },
    { piece: 'table', u: 3.4, v: -5.0, yaw: E, o: { w: 1.1, d: 0.8 } }, { piece: 'stool', u: 3.4, v: -6.0 }, { piece: 'stool', u: 3.4, v: -4.0 },
    { piece: 'counter', u: -3.75, v: -4.6, yaw: W, o: { len: 2.6 } }, { piece: 'shelf', u: -4.35, v: -4.6, yaw: W, o: { len: 2.2 } },
    { piece: 'barrel', u: -4.0, v: -6.6 }, { piece: 'crate', u: -4.05, v: -2.7, o: { s: 0.6 } },
    { piece: 'rack', u: 4.53, v: 2.0, yaw: E, o: { len: 1.6 } }, { piece: 'rack', u: -1.0, v: -7.27, yaw: N, o: { len: 1.2 } },
    { piece: 'shelf', u: 4.35, v: -2.3, yaw: E, o: { len: 1.2 } },
    // the partition (v = 3.3, a doorway at u = 1.5) and the loft over the back room: built by `lodgeBack`
    { piece: 'bunk', u: 3.4, v: 6.7, yaw: S }, { piece: 'bunk', u: 0.6, v: 6.7, yaw: S }, { piece: 'bunk', u: -3.4, v: 6.7, yaw: S },
    { piece: 'chest', u: 3.4, v: 5.7, yaw: S }, { piece: 'chest', u: -3.4, v: 5.7, yaw: S },
    { piece: 'stool', u: -1.6, v: 4.4 }, { piece: 'shelf', u: -4.35, v: 4.6, yaw: W, o: { len: 1.2 } },
    { piece: 'crate', u: 3.6, v: 4.3, o: { s: 0.7 }, storey: 1 }, { piece: 'crate', u: 3.3, v: 5.4, o: { s: 0.6 }, storey: 1 }, { piece: 'sacks', u: -2.2, v: 6.7, yaw: S, storey: 1 },
    { piece: 'bed', u: 0.6, v: 6.6, yaw: S, storey: 1 },
  ],
  // the ranger's cabin: a bed, a table by the door, the hearth, a chest, the ranger's things on the walls
  cabin: [
    { piece: 'bed', u: -1.85, v: -1.95, yaw: W }, { piece: 'chest', u: -2.0, v: -0.45, yaw: W },
    { piece: 'table', u: 0.2, v: -2.3, yaw: N, o: { w: 1.2, d: 0.8 } }, { piece: 'stool', u: -0.25, v: -1.55 }, { piece: 'stool', u: 0.75, v: -1.55 },
    { piece: 'lamp', u: 0.55, v: -2.5 },
    { piece: 'hearth', u: 0, v: 2.62, yaw: S, o: { w: 1.7, top: 2.7 } }, { piece: 'rug', u: -0.3, v: 1.35, o: { w: 1.8, d: 1.1 } },
    { piece: 'bench', u: -1.75, v: 1.3, yaw: W, o: { len: 1.1 } },
    { piece: 'shelf', u: 1.75, v: 2.84, yaw: S, o: { len: 1.1 } },
    { piece: 'rack', u: 0, v: -3.02, yaw: N, o: { len: 1.6 } },
    { piece: 'barrel', u: 2.05, v: 1.15, o: { s: 0.75 } },
  ],
  // Alder Watermill: the grinding floor below (stones, the axle gear, sacks, the meal counter), the miller's room above
  mill: [
    { piece: 'millstones', u: 1.3, v: 0, o: { top: 2.85 } }, { piece: 'gear', u: 2.45, v: 0, o: { top: 1.78 } },
    { piece: 'sacks', u: -0.3, v: -2.9, yaw: N, o: { n: 6 } }, { piece: 'sacks', u: 1.6, v: -2.9, yaw: N, o: { n: 4 } },
    { piece: 'counter', u: 2.42, v: 2.0, yaw: E, o: { len: 1.8 } }, { piece: 'note', u: 2.45, v: 1.6, o: { top: 1.03 } },
    { piece: 'barrel', u: -0.8, v: 0.9, o: { s: 0.8 } }, { piece: 'crate', u: 2.3, v: -1.9, o: { s: 0.55 } },
    { piece: 'bed', u: 2.3, v: -2.3, yaw: E, storey: 1 }, { piece: 'chest', u: 2.5, v: -0.7, yaw: E, storey: 1 },
    { piece: 'hearth', u: -1.6, v: -3.25, yaw: N, o: { w: 1.6, top: 2.3 }, storey: 1 },
    { piece: 'table', u: 0.9, v: 1.7, yaw: N, o: { w: 1.3, d: 0.8 }, storey: 1 }, { piece: 'stool', u: 0.4, v: 2.4, storey: 1 }, { piece: 'stool', u: 1.4, v: 2.4, storey: 1 },
    { piece: 'lamp', u: 1.2, v: 1.6, storey: 1 },
    { piece: 'shelf', u: -2.1, v: 3.32, yaw: S, o: { len: 1.0 }, storey: 1 }, { piece: 'rug', u: 0.6, v: -1.4, o: { w: 1.6, d: 1.2 }, storey: 1 },
  ],
  // the sawmill's foreman: bunks for the crew, a stove, the ledger desk, the tools
  foreman: [
    { piece: 'bunk', u: -1.85, v: 1.6, yaw: W }, { piece: 'stove', u: 0, v: -2.4, yaw: N, o: { top: 2.7 } },
    { piece: 'desk', u: 1.85, v: -1.8, yaw: E, o: { w: 1.2 } }, { piece: 'stool', u: 1.2, v: -1.8 }, { piece: 'note', u: 1.95, v: -1.55 },
    { piece: 'shelf', u: 1.6, v: 2.64, yaw: S, o: { len: 1.2 } }, { piece: 'workbench', u: -1.95, v: -1.3, yaw: W, o: { w: 1.6 } },
    { piece: 'barrel', u: -0.6, v: 2.4, o: { s: 0.8 } }, { piece: 'crate', u: 0.35, v: 2.45, o: { s: 0.6 } },
    { piece: 'rug', u: 0, v: 0.2, o: { w: 1.4, d: 1.8 } },
  ],
  // plain: a bench, a table with a lamp, a crate (and the boiler it was built round)
  engine: [
    { piece: 'boiler', u: 0.75, v: 0, o: { len: 2.0, top: 3.1 } },
    { piece: 'bench', u: -0.55, v: -1.5, yaw: N, o: { len: 1.1 } },
    { piece: 'table', u: -0.6, v: 1.45, yaw: S, o: { w: 0.9, d: 0.6 } }, { piece: 'lamp', u: -0.6, v: 1.45 },
    { piece: 'crate', u: 0.85, v: 1.5, o: { s: 0.55 } },
  ],
};

/** Things worth finding indoors: a collectible (src/game/data/collectibles.ts) anchored on a piece. */
export const FINDS: Record<string, { id: string; u: number; v: number; top: number; storey?: number }[]> = {
  lodge: [{ id: 'col:nt_lodge', u: 0.6, v: -3.4, top: 0.79 }],
  cabin: [{ id: 'col:jn_1', u: -0.1, v: -2.3, top: 0.79 }],
  mill: [{ id: 'col:nt_mill', u: 2.45, v: 1.6, top: 1.03 }],
  foreman: [{ id: 'col:nt_saw', u: 1.95, v: -1.55, top: 0.79 }],
};

/** The lodge's back room: a log partition with a doorway and its own door, and a loft over it reached by
 *  a stair up the west wall. */
function lodgeBack(k: Kit, b: BuildingDef, fy: number): void {
  const r = 0.16, hx = b.w / 2 - b.wall / 2, cx = b.lx, cz = b.lz, pv = cz + 3.3, loft = fy + 2.55;
  // partition: logs up to the loft, a doorway at u = 1.5
  k.logWall(cx - hx, pv, cx + hx, pv, fy, 2.55, r, [[hx + 1.5 - 0.6, hx + 1.5 + 0.6, 0, 2.1]], 'logs');
  k.hinge('back', cx + 1.5, fy, pv, 0, 1.2, 2.1, { wall: r * 2, ward: false });
  // the loft: a deck over the back room, joists, a rail along its edge with a gap for the stair
  k.box('planks', cx, loft - 0.06, cz + (3.3 + 7.32) / 2 + 0.08, b.w - b.wall, 0.12, 7.32 - 3.3 - 0.16);
  for (const u of [-3, -1, 1, 3]) k.beam('dark', cx + u, loft - 0.2, pv + 0.15, cx + u, loft - 0.2, cz + 7.3, 0.14, 0.16);
  k.fence('old', [[cx - 3.3, loft, pv + 0.22], [cx + hx, loft, pv + 0.22]], 0.95);
  k.stairs('planks', cx - 3.9, fy, cz - 1.2, cx - 3.9, loft, pv + 0.16, 1.0, { rail: false });
  k.fence('old', [[cx - 3.36, fy + 0.0, cz - 1.2], [cx - 3.36, loft, pv + 0.1]], 0.95, { solid: false });
  // lamps for the back room and the loft
  k.lantern(cx, loft - 0.42, cz + 5.3, { intensity: 5, dist: 7 });
  k.lantern(cx, loft + 1.8, cz + 5.3, { intensity: 4, dist: 6 });
}

/** Lay out every room of a building into its site's kit (the shell is already built). */
export function furnish(k: Kit, id: string): void {
  const b = building(id), floors = b.storeys.map((s) => s.y);
  if (id === 'lodge') { lodgeBack(k, b, floors[0]); floors.push(floors[0] + 2.55); }
  const l0 = k.lamps.length;
  for (const p of ROOMS[id] ?? []) {
    const fn = PIECES[p.piece]; if (!fn) throw new Error('no piece ' + p.piece);
    fn(k, b.lx + p.u, floors[p.storey ?? 0], b.lz + p.v, p.yaw ?? 0, p.o ?? {});
  }
  for (let i = l0; i < k.lamps.length; i++) k.lamps[i].room = true;
  for (const f of FINDS[id] ?? []) k.anchor(f.id, b.lx + f.u, b.lz + f.v, floors[f.storey ?? 0] + f.top + 0.02);
}
