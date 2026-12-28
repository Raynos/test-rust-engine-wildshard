// What thirty years with nobody to mend it leave of a frame house: lapped
// boards sprung off their nails and gone in runs, sashes with half their panes,
// rafters showing through the shakes, a porch that somebody propped up and left.
//
// Everything is drawn in the building's own frame (its front on z = 0, facing
// +z) and nothing here is solid: Perdition's `ruin()` lays the solids from its
// spec, so what the wind has taken off the look never opens a wall.
import { mixCol, shade } from '../../chars/build.ts';
import type { Col, MeshBuilder } from '../../chars/build.ts';
import { hash1, noise2 } from '../../core/noise.ts';
import type { Rng } from '../../core/noise.ts';
import { baulk, pane, quad, slab } from '../props/joinery.ts';
import type { V3 } from '../props/joinery.ts';
import { casing, spans } from './facade.ts';
import type { Hole as Opening, Near } from './facade.ts';

/** A hole in a wall: from a to b along it, from y0 to y1 up it. */
export interface Hole {
  a: number;
  b: number;
  y0: number;
  y1: number;
}

/** The corpse-light that burns in Perdition's windows. */
export const GHOST: Col = [0.55, 1.7, 1.05];
const GREY: Col = 0x8d8576;
const DUST: Col = 0x8a4a30;
const TIMBER: Col = 0x5c4a3a;
const INK: Col = 0x15110f;
const GLASS: Col = 0x26303a;
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** A face of four corners in order round it, turned whichever way looks along `out`. */
function side(m: MeshBuilder, p: readonly [V3, V3, V3, V3], out: V3, lo: Col, hi: Col = lo, gloss = 0): void {
  const [a, b, c] = p;
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
  const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const;
  const n = (u[1] * v[2] - u[2] * v[1]) * out[0] + (u[2] * v[0] - u[0] * v[2]) * out[1] + (u[0] * v[1] - u[1] * v[0]) * out[2];
  if (n >= 0) quad(m, p[0], p[1], p[2], p[3], lo, lo, hi, hi, gloss);
  else quad(m, p[1], p[0], p[3], p[2], lo, lo, hi, hi, gloss);
}

const UP: V3 = [0, 1, 0];
const DOWN: V3 = [0, -1, 0];

// ------------------------------------------------------------------ boards

export interface LapOpt {
  /** Chance that a length of board is gone, or snapped off short. */
  miss?: number;
  /** Where the wall stops, along it. */
  top?: (u: number) => number;
  /** Where `top` steps or turns: no board crosses one of these up there. */
  breaks?: number[];
  /** How far the head of the wall is broken down, at most. */
  ragged?: number;
  holes?: Hole[];
  /** Spans where the wall is down to its lowest boards. */
  gaps?: [number, number][];
}

const LAP = 0.2;

/** Lapped boards along local x, their backs to z = 0, cut round `holes`; grey, silvered, stained red at the foot. */
export function lapped(m: MeshBuilder, rng: Rng, u0: number, u1: number, y0: number, y1: number, col: Col, o: LapOpt, near: Near): void {
  const { holes = [], gaps = [], breaks = [], miss = 0, ragged = 0 } = o;
  const topAt = o.top ?? ((): number => y1);
  let peak = y1;
  for (let i = 0; i <= 24; i++) peak = Math.max(peak, topAt(lerp(u0, u1, i / 24)));
  const rows = Math.ceil((peak - y0) / LAP);
  // how far down the wall's head is broken, along it: it goes in bites, not board by board
  const bite = rng.next() * 40;
  const headAt = (u: number): number => topAt(u) - ragged * Math.max(0, noise2(u * 0.55 + bite, bite) * 1.5 - 0.35);

  /** One length of board from p to q, its head no higher than the wall's. */
  const board = (p: number, q: number, ya: number, yb: number, c: Col, drop: number, spring: number, jag: number): void => {
    const e = 1e-3;
    if (yb > Math.min(topAt(p + e), topAt(q - e)) - 1e-6) {
      const cut = breaks.find((b) => b > p + 0.01 && b < q - 0.01);
      if (cut !== undefined) {
        board(p, cut, ya, yb, c, drop * 0.5, spring, 0);
        board(cut, q, ya, yb, c, drop, spring, jag);
        return;
      }
    }
    // clipped to the line of the roof
    const [ta, tb] = [topAt(p + e), topAt(q - e)];
    const at = [p, q];
    if (Math.abs(tb - ta) > 1e-4)
      for (const y of [ya, yb]) {
        const t = (y - ta) / (tb - ta);
        if (t > 0.001 && t < 0.999) at.push(lerp(p, q, t));
      }
    at.sort((a, b) => a - b);
    const lo = shade(c, 1.04);
    const hi = shade(c, 0.74);
    for (let i = 0; i < at.length - 1; i++) {
      const [a, b] = [at[i]!, at[i + 1]!];
      const [ha, hb] = [a, b].map((u) => Math.min(yb, lerp(ta, tb, (u - p) / (q - p)))) as [number, number];
      if (Math.max(ha, hb) < ya + 0.012) continue;
      const [da, db] = [a, b].map((u) => drop * ((u - p) / (q - p))) as [number, number];
      const [za, zb] = [a, b].map((u) => 0.034 + spring * ((u - p) / (q - p))) as [number, number];
      const j = i === at.length - 2 ? jag : 0;
      quad(m, [a, ya - da, za], [b, ya - db, zb], [b + j, hb - db, 0.01 + spring * 0.6 * (i === at.length - 2 ? 1 : 0)], [a, ha - da, 0.01], lo, lo, hi, hi);
      side(m, [[b, ya, -0.004], [a, ya, -0.004], [a, ha, -0.004], [b + j, hb, -0.004]], [0, 0, -1], shade(c, 0.46), shade(c, 0.38));
      // the butt of the board, and the shadow it throws on the one below it
      near(48, () => {
        side(m, [[a, ya - da, 0], [b, ya - db, 0], [b, ya - db, zb], [a, ya - da, za]], DOWN, shade(c, 0.3), shade(c, 0.44));
        if (j) side(m, [[b, ya - db, 0], [b, ya - db, zb], [b + j, hb - db, 0.012], [b + j, hb - db, 0]], [1, 0, 0], shade(mixCol(c, 0xc9a878, 0.4), 0.9));
      });
    }
  };

  m.grainPush(1, 1, 0, 0);
  let open: [number, number][] = [];
  for (let r = 0; r < rows; r++) {
    const ya = y0 + r * LAP;
    const yb = ya + LAP;
    const cut: [number, number][] = [];
    for (const h of holes) if (h.y0 < yb - 0.02 && h.y1 > ya + 0.02) cut.push([h.a, h.b]);
    // (what is left in a breach is under a boot's height: a body walks through it)
    for (const g of gaps) if (ya - y0 > 0.1) cut.push([g[0] - rng.next() * 0.35, g[1] + rng.next() * 0.35]);
    // the foot of the wall has the red of the street splashed up it
    const wet = Math.max(0, 1 - (ya - y0) / 1.3);
    const tone = (): Col => {
      const k = rng.next();
      const c = mixCol(mixCol(col, GREY, rng.next() * 0.5), DUST, 0.36 * wet * wet);
      return shade(c, (k < 0.1 ? 0.6 : k > 0.92 ? 1.2 : 0.78 + rng.next() * 0.3) * (1 - 0.14 * wet));
    };
    const now: [number, number][] = [];
    for (const [a0, b0] of spans(u0, u1, cut)) {
      let a = a0;
      let len = 0.9 + rng.next() * 2.4;
      while (a < b0 - 0.02) {
        let b = Math.min(b0, a + len);
        if (b0 - b < 0.45) b = b0;
        len = 1.9 + rng.next() * 1.7;
        const c = tone();
        const [k, k2, k3] = [rng.next(), rng.next(), rng.next()];
        const gone = ragged > 0 && headAt((a + b) / 2) < ya + LAP * 0.4;
        // (never two courses gone one over the other within a man's height: that is a hole he would try to climb
        // through, and the wall is solid there)
        const over = ya - y0 < 2.4 && open.some(([p, q]) => p < b - 0.02 && q > a + 0.02);
        if (gone && k2 < 0.8) {
          // (the head of the wall, broken down)
        } else if (r > 0 && k < miss * 0.5 && !over) {
          // gone, with its nails
          now.push([a, b]);
        } else if (r > 0 && k < miss && !over) {
          const q = lerp(a, b, 0.25 + 0.5 * k2);
          board(a, q, ya, yb, c, 0, 0, (k3 - 0.5) * 0.3);
          now.push([q, b]);
        } else if (r > 1 && k > 0.95 && b - a > 0.8) board(a, b, ya, yb, c, 0.05 + 0.16 * k2, 0.02 + 0.05 * k3, 0);
        else board(a, b, ya, yb, c, 0, 0, 0);
        a = b;
      }
    }
    open = now;
    // the part of this course above or below a hole that stops halfway up it
    for (const h of holes) {
      if (h.y0 > ya + 0.02 && h.y0 < yb - 0.02) board(h.a, h.b, ya, h.y0, tone(), 0, 0, 0);
      if (h.y1 > ya + 0.02 && h.y1 < yb - 0.02) board(h.a, h.b, h.y1, yb, tone(), 0, 0, 0);
    }
  }
  m.grainPop();
  // the frame the boards were nailed to
  near(44, () => {
    const n = Math.max(2, Math.round((u1 - u0) / 0.8));
    m.grainPush(1, 0, 1, 0);
    for (let i = 1; i < n; i++) {
      const u = lerp(u0, u1, i / n);
      if (gaps.some((g) => u > g[0] - 0.1 && u < g[1] + 0.1)) continue;
      const c = shade(TIMBER, 0.62 + 0.2 * hash1(i * 7.3 + u0));
      const hs = holes.filter((h) => u > h.a - 0.04 && u < h.b + 0.04).map((h): [number, number] => [h.y0, h.y1]);
      const head = Math.min(topAt(u - 0.04), topAt(u + 0.04)) - 0.05;
      if (head > y0 + 0.1) for (const [a, b] of spans(y0, head, hs)) slab(m, u, (a + b) / 2, -0.055, 0.07, b - a, 0.1, c, 'xXzZ');
    }
    m.grainPop();
  });
}

// ------------------------------------------------------------------ windows and doors

export type WinKind = 'open' | 'boards' | 'shutter' | 'glass' | 'glow';

const openingOf = (x: number, y: number, w: number, h: number): Opening => ({ x0: x - w / 2, x1: x + w / 2, y0: y - h / 2, y1: y + h / 2 });

/** A board nailed across from one side to the other, hammered on by eye. */
function across(m: MeshBuilder, x: number, y: number, z: number, len: number, wide: number, tilt: number, c: Col): void {
  m.push().translate(x, y, z).rotate(0, 0, tilt);
  m.grainPush(1, 1, 0, 0);
  slab(m, 0, 0, 0, len, wide, 0.034, c, 'xXyYZz');
  m.grainPop();
  m.pop();
}

/** A window and what is left in it. */
export function oldWindow(m: MeshBuilder, rng: Rng, x: number, y: number, w: number, h: number, kind: WinKind, trim: Col, near: Near): void {
  const o = openingOf(x, y, w, h);
  const glow = kind === 'glow';
  casing(m, o, shade(mixCol(trim, GREY, 0.35), 0.9), -0.1, glow ? mixCol(shade(trim, 0.3), [0.2, 0.7, 0.42], 0.5) : shade(trim, 0.26), 'sawn', true);
  const { x0, x1, y0, y1 } = o;
  const bar = shade(trim, glow ? 0.3 : 0.62);
  if (glow) {
    // the light itself, a hand behind the glass: strongest low down in the middle, where it would stand on a table
    const at: V3 = [x, lerp(y0, y1, 0.42), -0.3];
    const rim = [[x0 - 0.05, y0 - 0.05, -0.2], [x1 + 0.05, y0 - 0.05, -0.2], [x1 + 0.05, y1 + 0.05, -0.2], [x0 - 0.05, y1 + 0.05, -0.2]] as V3[];
    const mid = m.vert(at[0], at[1], at[2], [0.75, 2.1, 1.35], 0);
    const ring = rim.map((p, i) => m.vert(p[0], p[1], p[2], shade(GHOST, i < 2 ? 0.34 : 0.16), 0));
    for (let i = 0; i < 4; i++) m.tri(mid, ring[i]!, ring[(i + 1) % 4]!);
  }
  if (kind === 'glass' || glow || kind === 'open' || kind === 'shutter') {
    const cols = w > 1.15 ? 3 : 2;
    const rows = h > 1.6 ? 6 : 4;
    const f = 0.05;
    const broken = kind === 'glass' ? 0.24 : glow ? 0.3 : 0.82;
    // (in an empty window the lower sash is out altogether, and the upper hangs by a corner)
    const from = kind === 'open' || kind === 'shutter' ? rows / 2 : 0;
    const hang = from ? (rng.next() - 0.5) * 0.12 : 0;
    m.push().translate(x, y1, 0).rotate(0, 0, hang).translate(-x, -y1, 0);
    m.grainPush(1, 0, 1, 0);
    const [ya, yb] = [lerp(y0, y1, from / rows), y1];
    for (const [a, b] of [[x0, x0 + f], [x1 - f, x1]] as const) pane(m, a, b, ya, yb, -0.05, bar);
    for (let r = from; r <= rows; r += rows / 2) pane(m, x0 + f, x1 - f, lerp(y0, y1, r / rows) - (r === rows ? f : r ? f / 2 : 0), lerp(y0, y1, r / rows) + (r === rows ? 0 : r ? f / 2 : f), -0.045, bar, shade(bar, 1.3));
    near(60, () => {
      for (let c = 1; c < cols; c++) pane(m, lerp(x0, x1, c / cols) - 0.012, lerp(x0, x1, c / cols) + 0.012, ya + f, yb - f, -0.052, bar);
      for (let r = from + 1; r < rows; r++) if (r !== rows / 2) pane(m, x0 + f, x1 - f, lerp(y0, y1, r / rows) - 0.012, lerp(y0, y1, r / rows) + 0.012, -0.054, bar);
    });
    m.grainPop();
    for (let r = from; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const k = rng.next();
        const [a, b] = [lerp(x0, x1, c / cols), lerp(x0, x1, (c + 1) / cols)];
        const [p, q] = [lerp(y0, y1, r / rows), lerp(y0, y1, (r + 1) / rows)];
        // the light through thirty years of dust: it lies in the corners of every pane
        const near0 = 1 - Math.hypot((a + b) / 2 - x, ((p + q) / 2 - lerp(y0, y1, 0.42)) * 0.8) / Math.hypot(w, h);
        const lit = shade(GHOST, (0.3 + 0.62 * near0 * near0) * (0.86 + 0.28 * rng.next()));
        const tint: Col = glow ? lit : shade(GLASS, 0.8 + 0.5 * rng.next());
        const foot: Col = glow ? shade(lit, 0.62) : mixCol(tint, DUST, 0.3);
        if (k > broken) pane(m, a, b, p, q, -0.075, foot, tint, glow ? 0 : 0.8);
        else if (k > broken * 0.45) {
          // what the stone left, in the corner it did not hit
          const left = rng.next() < 0.5;
          const [u, v] = left ? [a, b] : [b, a];
          m.poly([[u, p, -0.075], [lerp(u, v, 0.7), p, -0.075], [lerp(u, v, 0.34), lerp(p, q, 0.4), -0.075], [u, lerp(p, q, 0.86), -0.075]], tint, glow ? 0 : 0.8, 0, true);
        }
      }
    m.pop();
  }
  if (glow && rng.next() < 0.6) across(m, x + 0.04, lerp(y0, y1, 0.72), 0.085, w + 0.42, 0.17, 0.14 + 0.16 * rng.next(), shade(GREY, 0.72));
  if (kind === 'boards') {
    pane(m, x0, x1, y0, y1, -0.09, INK);
    const n = h > 1.6 ? 5 : 4;
    for (let i = 0; i < n; i++) {
      if (i === n - 2 && rng.next() < 0.5) continue;
      across(m, x + rng.range(-0.06, 0.06), y0 + (h * (i + 0.5)) / n, 0.082 + (i % 2) * 0.012, w + 0.32 + rng.range(0, 0.16), (h / n) * 0.72, rng.range(-0.11, 0.11), shade(GREY, 0.66 + rng.next() * 0.42));
    }
  } else if (kind === 'shutter') {
    // one leaf left, hanging by its top hinge
    const s = rng.chance(0.5) ? -1 : 1;
    const lw = w / 2;
    m.push().translate(x + s * (w / 2 + 0.02), y1, 0.07).rotate(0, 0, s * rng.range(0.1, 0.26)).translate(s * (lw / 2 + 0.03), -h, 0);
    const c = shade(trim, 0.86);
    m.grainPush(1, 0, 1, 0);
    for (const t of [-1, 1]) slab(m, t * (lw / 2 - 0.035), h / 2, 0.02, 0.07, h, 0.045, c, 'xXyYZz');
    m.grainPop();
    m.grainPush(1, 1, 0, 0);
    for (const v of [0.04, h * 0.5, h - 0.04]) slab(m, 0, v, 0.02, lw - 0.14, 0.09, 0.04, c, 'yYZz');
    const n = Math.round(h / 0.1);
    for (let i = 0; i < n; i++) {
      if (hash1(i * 3.1 + x) < 0.16) continue;
      const v = 0.08 + ((h - 0.16) * i) / n;
      const v1 = v + (h - 0.16) / n;
      quad(m, [-lw / 2 + 0.07, v, 0.036], [lw / 2 - 0.07, v, 0.036], [lw / 2 - 0.07, v1, 0.01], [-lw / 2 + 0.07, v1, 0.01], shade(c, 1.05), shade(c, 1.05), shade(c, 0.4), shade(c, 0.4));
    }
    m.grainPop();
    m.pop();
  }
}

/** A door's leaf: stiles and rails with sunk panels, hung from x = 0, its face to +z. */
export function oldLeaf(m: MeshBuilder, w: number, h: number, col: Col): void {
  const s = 0.11;
  m.grainPush(1, 0, 1, 0);
  for (const x of [s / 2, w - s / 2]) slab(m, x, h / 2, 0, s, h, 0.05, col, 'xXyYzZ');
  for (const [a, b] of [[0.2, 0.42], [0.52, 0.94]] as const) {
    // each panel is shaded from its head down: the rail over it keeps the light off
    pane(m, s, w - s, h * a, h * b, 0.006, shade(col, 0.86), shade(col, 0.56));
    side(m, [[s, h * a, -0.006], [w - s, h * a, -0.006], [w - s, h * b, -0.006], [s, h * b, -0.006]], [0, 0, -1], shade(col, 0.6), shade(col, 0.4));
  }
  m.grainPop();
  m.grainPush(1, 1, 0, 0);
  for (const [a, b] of [[0, 0.2], [0.42, 0.52], [0.94, 1]] as const) slab(m, w / 2, (h * (a + b)) / 2, 0, w - 2 * s, h * (b - a), 0.046, shade(col, 0.94), 'yYzZ');
  m.grainPop();
  m.blob(w - 0.06, h * 0.47, 0.045, 0.026, 0.026, 0.026, 6, 3, 0x6b5a34, 0.4);
}

// ------------------------------------------------------------------ roofs

export interface RoofLeft {
  w: number;
  d: number;
  h: number;
  ridge: number;
  /** A false front stands at this end: no overhang there. */
  front: boolean;
  /** Cover left on each slope (0..1) and the share of rafters still up. */
  l: number;
  r: number;
  rafters: number;
  col: Col;
  gloss: number;
  seed: number;
  /** The rooms are walked in: fallen timber lies in them, from this floor up. */
  floor?: number;
}

/** Rafters, laths, and what shakes the wind has left on them. */
export function oldRoof(m: MeshBuilder, rng: Rng, s: RoofLeft, near: Near): void {
  const { w, d, h, ridge } = s;
  const nr = Math.max(2, Math.round((d - 0.5) / 0.95));
  const zk = (k: number): number => -0.25 - ((d - 0.5) * k) / nr;
  const ex = w / 2 + 0.34;
  const ey = h - 0.1 - (0.34 * (ridge - h)) / (w / 2);
  /** On the slope `sx`: u from the eave (0) to the ridge (1), `lift` off the rafters. */
  const on = (sx: number, u: number, z: number, lift: number): V3 => [sx * ex * (1 - u), lerp(ey, ridge, u) + lift, z];
  for (let k = 0; k <= nr; k++) {
    const up: boolean[] = [];
    for (const sx of [-1, 1]) {
      const stands = k === 0 || k === nr || (sx < 0 ? s.l : s.r) > 0.75 || rng.chance(s.rafters);
      up.push(stands);
      const c = shade(TIMBER, 0.72 + rng.next() * 0.4);
      const [a, b] = [on(sx, -0.02, zk(k), -0.05), on(sx, 1, zk(k), -0.05)];
      if (stands) baulk(m, a, b, 0.09, 0.17, c, { seed: k + sx, caps: 1 });
      else if (rng.chance(0.6)) {
        // snapped: a stub at the plate, the rest fallen inside
        baulk(m, a, on(sx, 0.3 + 0.2 * rng.next(), zk(k), -0.1), 0.09, 0.17, c, { seed: k + sx, caps: 3 });
        if (s.floor !== undefined) baulk(m, [sx * w * 0.12, s.floor + 0.08, zk(k) + rng.range(-0.5, 0.5)], [sx * (w / 2 - 0.14), h * rng.range(0.35, 0.8), zk(k) + rng.range(-0.3, 0.3)], 0.09, 0.16, shade(c, 0.9), { seed: k + 5 * sx });
      }
    }
    if (up[0] && up[1] && k % 2 === 1) baulk(m, [-w * 0.24, lerp(h, ridge, 0.55), zk(k) + 0.08], [w * 0.24, lerp(h, ridge, 0.55), zk(k) + 0.08], 0.05, 0.14, shade(TIMBER, 0.8), { seed: k });
  }
  baulk(m, [0, ridge + 0.02, -0.1], [0, ridge + 0.02, -d + 0.1], 0.07, 0.2, shade(TIMBER, 0.8), { seed: s.seed });
  // ---- the cover, in patches a rafter's bay long
  const C = 5;
  const tin = s.gloss > 0;
  const sd = s.seed * 3.7;
  const shake = shade(s.col, tin ? 1 : 0.8);
  for (const sx of [-1, 1]) {
    const cov = sx < 0 ? s.l : s.r;
    if (cov <= 0) continue;
    const si = sx < 0 ? 0 : 1;
    for (let k = 0; k < nr; k++) {
      const za = k === 0 ? (s.front ? -0.14 : 0.3) : zk(k);
      const zb = k === nr - 1 ? -d - 0.3 : zk(k + 1);
      for (let c = 0; c < C; c++) {
        const n = 0.5 + 0.55 * noise2(k * 0.55 + sd + si * 17.3, c * 0.66 + sd * 1.3) + (hash1(k * 31 + c * 7 + si * 131 + s.seed * 977) - 0.5) * 0.26;
        const [u0, u1] = [c / C, (c + 1) / C];
        if (cov < 1 && n > cov + 0.26) continue;
        const tone = shade(shake, 0.74 + 0.4 * hash1(k * 13 + c * 5 + si * 71));
        if (cov < 1 && n > cov) {
          // bare laths, one of them slipped
          m.grainPush(1, 0, 0, 1);
          for (let i = 0; i < 2; i++) {
            const g = hash1(k * 17 + c * 29 + i * 5 + si);
            if (g < 0.2) continue;
            const u = lerp(u0, u1, 0.25 + i * 0.5);
            const slip = g > 0.85 ? 0.07 : 0;
            const z1 = g > 0.6 && g < 0.8 ? lerp(za, zb, 0.55) : zb;
            const L = shade(TIMBER, 0.9 + 0.5 * g);
            side(m, [on(sx, u - 0.035, za, 0.05), on(sx, u + 0.035, za, 0.05), on(sx, u + 0.035 - slip, z1, 0.05), on(sx, u - 0.035 - slip, z1, 0.05)], UP, L);
            side(m, [on(sx, u - 0.035, za, 0.03), on(sx, u + 0.035, za, 0.03), on(sx, u + 0.035 - slip, z1, 0.03), on(sx, u - 0.035 - slip, z1, 0.03)], DOWN, shade(L, 0.5));
          }
          m.grainPop();
          continue;
        }
        side(m, [on(sx, u0, za, 0.03), on(sx, u1, za, 0.03), on(sx, u1, zb, 0.03), on(sx, u0, zb, 0.03)], DOWN, shade(tone, 0.4));
        if (tin) {
          const lift = 0.05 + (hash1(k * 7 + c * 3) > 0.8 ? 0.1 : 0);
          side(m, [on(sx, u0 - 0.02, za, lift + 0.03), on(sx, u0 - 0.02, zb, 0.06), on(sx, u1, zb, 0.05), on(sx, u1, za, 0.05)], UP, shade(tone, 0.86), tone, s.gloss);
          continue;
        }
        // two courses of shakes, each strip split its own length and curled a little at the butt
        m.grainPush(1, sx * ex, -(ridge - ey), 0);
        for (let r = 0; r < 2; r++) {
          const [p, q] = [lerp(u0, u1, r / 2), lerp(u0, u1, (r + 1) / 2) + 0.03];
          for (let i = 0; i < 3; i++) {
            const g = hash1(k * 41 + c * 11 + r * 5 + i * 3 + si * 61);
            if (g < 0.05 + 0.2 * (1 - cov)) continue;
            const [z0, z1] = [lerp(za, zb, i / 3) - 0.008, lerp(za, zb, (i + 1) / 3) + 0.008];
            const u = p - 0.02 * hash1(g * 91);
            const curl = 0.075 + (g > 0.9 ? 0.06 : 0);
            const t = shade(tone, 0.84 + 0.34 * hash1(g * 57));
            side(m, [on(sx, u, z0, curl), on(sx, u, z1, curl), on(sx, Math.min(1, q), z1, 0.04), on(sx, Math.min(1, q), z0, 0.04)], UP, shade(t, 1.06), shade(t, 0.8));
            near(50, () => side(m, [on(sx, u, z0, curl - 0.04), on(sx, u, z1, curl - 0.04), on(sx, u, z1, curl), on(sx, u, z0, curl)], [sx, 0, 0], shade(t, 0.4), shade(t, 0.55)));
          }
        }
        m.grainPop();
      }
    }
  }
}

// ------------------------------------------------------------------ the porch

/** The boardwalk: sprung boards and gaps over the dark. `D` is how far it stands out, `fl` how high. */
export function oldDeck(m: MeshBuilder, rng: Rng, w: number, D: number, fl: number, miss: number): void {
  const n = Math.round((w + 1) / 0.27);
  const bw = (w + 1) / n;
  m.grainPush(1, 0, 0, 1);
  pane(m, -w / 2 - 0.43, w / 2 + 0.43, -0.95, fl - 0.1, D - 0.16, shade(INK, 1.2), shade(TIMBER, 0.34));
  for (const s of [-1, 1]) slab(m, s * (w / 2 + 0.4), fl / 2 - 0.55, D / 2 - 0.08, 0.06, fl + 0.9, D - 0.16, shade(TIMBER, 0.4), s < 0 ? 'x' : 'X');
  side(m, [[-w / 2 - 0.43, fl - 0.12, 0], [w / 2 + 0.43, fl - 0.12, 0], [w / 2 + 0.43, fl - 0.12, D - 0.16], [-w / 2 - 0.43, fl - 0.12, D - 0.16]], UP, INK);
  for (let i = 0; i < n; i++) {
    const k = rng.next();
    const x0 = -w / 2 - 0.5 + bw * i + 0.008;
    const x1 = x0 + bw - 0.016;
    const c = shade(mixCol(GREY, DUST, 0.12 + 0.2 * rng.next()), 0.7 + rng.next() * 0.4);
    if (k < miss) continue;
    // (a board that has let go of its nails lifts at the street end; a snapped one stops short)
    const lift = k > 0.93 ? 0.04 + 0.08 * rng.next() : (rng.next() - 0.5) * 0.012;
    const z = k < miss * 1.6 ? D * (0.4 + 0.3 * rng.next()) : D + rng.range(-0.14, 0.06);
    const t = shade(c, 0.6);
    quad(m, [x0, fl, 0], [x0, fl + lift, z], [x1, fl + lift, z], [x1, fl, 0], shade(c, 0.72), c, c, shade(c, 0.72));
    quad(m, [x0, fl + lift - 0.05, z], [x1, fl + lift - 0.05, z], [x1, fl + lift, z], [x0, fl + lift, z], shade(t, 0.7), shade(t, 0.7), t, t);
    if (i === 0) quad(m, [x0, fl - 0.05, 0], [x0, fl - 0.05 + lift, z], [x0, fl + lift, z], [x0, fl, 0], t);
    if (i === n - 1) quad(m, [x1, fl - 0.05 + lift, z], [x1, fl - 0.05, 0], [x1, fl, 0], [x1, fl + lift, z], t);
  }
  m.grainPop();
}

export interface PorchLeft {
  w: number;
  depth: number;
  /** The deck's height, the beam's, and the wall's where the porch roof meets it. */
  fl: number;
  y: number;
  /** How much of its roof (or of the gallery's floor) is left. */
  cover: number;
  lean: number;
  /** The post at this end is down, and its corner of the roof with it. */
  drop: -1 | 0 | 1;
  balcony: boolean;
  /** Where a gallery's own roof would meet the wall. */
  upper?: number;
  trim: Col;
  seed: number;
}

/** Boards from a sagging beam (a to b) back to the wall (a1 to b1), some gone, their ends uneven. */
function decking(m: MeshBuilder, a: V3, b: V3, b1: V3, a1: V3, cover: number, seed: number): void {
  const n = Math.max(3, Math.round(Math.abs(b[0] - a[0]) / 0.24));
  const at = (p: V3, q: V3, t: number): V3 => [lerp(p[0], q[0], t), lerp(p[1], q[1], t), lerp(p[2], q[2], t)];
  m.grainPush(1, 0, 0, 1);
  for (let i = 0; i < n; i++) {
    const g = hash1(seed * 31 + i * 7);
    const keep = 0.5 + 0.55 * noise2(i * 0.42 + seed * 3.1, seed * 1.7) + (g - 0.5) * 0.3;
    if (keep > cover + 0.12) continue;
    const [t0, t1] = [i / n + 0.004, (i + 1) / n - 0.004];
    const [e0, e1] = [at(a, b, t0), at(a, b, t1)];
    const [w0, w1] = [at(a1, b1, t0), at(a1, b1, t1)];
    // from the wall out: past the beam by a hand, or stopping where it broke
    const run = keep > cover - 0.05 ? 0.45 + 0.4 * g : 1.1 + 0.08 * (g - 0.5);
    const [o0, o1] = [at(w0, e0, run), at(w1, e1, run + (run < 1 ? 0.08 * (g - 0.5) : 0))];
    const k = 0.05 + 0.03 * (i % 2);
    const lift = (p: V3, y: number): V3 => [p[0], p[1] + y, p[2]];
    const c = shade(mixCol(0x62564c, GREY, 0.5 * hash1(seed + i * 3.3)), 0.72 + 0.4 * hash1(seed * 3 + i * 11));
    side(m, [lift(o0, k + 0.03), lift(o1, k + 0.03), lift(w1, k + 0.03), lift(w0, k + 0.03)], UP, c, shade(c, 0.86));
    side(m, [lift(o0, k), lift(o1, k), lift(w1, k), lift(w0, k)], DOWN, shade(c, 0.42));
    side(m, [lift(o0, k), lift(o1, k), lift(o1, k + 0.03), lift(o0, k + 0.03)], [0, 0, 1], shade(c, 0.6), shade(c, 0.9));
  }
  m.grainPop();
}

/** Leaning posts, a sagging beam, boards in tatters, and the timbers somebody set to hold it up. */
export function oldPorch(m: MeshBuilder, rng: Rng, s: PorchLeft, near: Near): void {
  const { w, depth: D, fl, y: py, lean, trim } = s;
  const n = Math.max(2, Math.round(w / 2.6));
  const feet = Array.from({ length: n + 1 }, (_, i) => -w / 2 + 0.12 + ((w - 0.24) * i) / n);
  const tops = feet.map((x, i): V3 => ((s.drop === -1 && i === 0) || (s.drop === 1 && i === n) ? [x, fl + 0.24, D + 0.22] : [x + rng.range(-1, 1) * lean * 3, py - rng.next() * lean, D - 0.16 + rng.range(-0.4, 1) * lean * 2.4]));
  const down = (i: number): boolean => tops[i]![1] < py - 0.6;
  const post = shade(mixCol(trim, GREY, 0.4), 0.86);
  feet.forEach((x, i) => {
    const c = shade(post, 0.86 + rng.next() * 0.28);
    if (down(i)) {
      const s0 = i === 0 ? 1 : -1;
      baulk(m, [x + s0 * 0.3, fl + 0.08, D - 0.5], [x + s0 * 2.6, fl + 0.1, D - 0.12], 0.14, 0.14, c, { seed: i, arris: true });
    } else {
      baulk(m, [x, fl - 0.04, D - 0.16], tops[i]!, 0.15, 0.15, c, { seed: i + s.seed, arris: true, caps: 0, k0: 0.66, k1: 1.06 });
      // the plinth it stood on, kicked half off
      slab(m, x, fl + 0.1, D - 0.16, 0.22, 0.2, 0.22, shade(c, 0.8), 'xXYzZ');
    }
  });
  for (let i = 0; i < n; i++) baulk(m, tops[i]!, tops[i + 1]!, 0.13, 0.2, shade(post, 0.92), { seed: i + 20, arris: true, caps: (i === 0 ? 1 : 0) + (i === n - 1 ? 2 : 0) });
  // ---- the props: great raking baulks, a cleat where they bear, a tie across a pair of them
  const bays = Array.from({ length: n + 1 }, (_, i) => i).filter((i) => !down(i));
  const props = lean >= 0.06 ? bays.filter((i) => hash1(s.seed * 13 + i * 5) > 0.42).slice(0, 2) : [];
  for (const i of props) {
    const t = tops[i]!;
    const k = feet[i]! > 0 ? -1 : 1;
    const foot: V3 = [Math.max(-w / 2 - 0.3, Math.min(w / 2 + 0.3, feet[i]! + k * 1.25)), fl + 0.02, D - 0.2];
    const c = shade(TIMBER, 1.0 + 0.24 * rng.next());
    baulk(m, foot, [t[0] + k * 0.12, t[1] - 0.02, t[2] + 0.02], 0.17, 0.19, c, { seed: i + 40, arris: true, caps: 0, k0: 0.8 });
    slab(m, foot[0], fl + 0.05, D - 0.2, 0.5, 0.09, 0.3, shade(c, 0.8), 'xXYzZ');
    const [q, r] = [0.42, 0.42];
    baulk(m, [lerp(foot[0], t[0], q), lerp(fl, t[1], q), D - 0.08], [lerp(feet[i]!, t[0], r) - k * 0.16, lerp(fl, t[1], r) - 0.05, D - 0.06], 0.05, 0.15, shade(c, 0.9), { seed: i + 60 });
  }
  // ---- joists back to the wall, and what is left on them
  const yb = s.balcony ? py + 0.02 : py + 0.72;
  const wallAt = (x: number): V3 => [x, yb, 0.04];
  feet.forEach((x, i) => baulk(m, [tops[i]![0], tops[i]![1] + 0.08, tops[i]![2] + 0.1], [x, yb, 0.04], 0.09, 0.13, shade(post, 0.76), { seed: i + 80, caps: 1 }));
  for (let i = 0; i < n; i++) {
    const [a, b] = [tops[i]!, tops[i + 1]!];
    decking(m, [a[0], a[1] + 0.09, a[2] + 0.12], [b[0], b[1] + 0.09, b[2] + 0.12], wallAt(feet[i + 1]!), wallAt(feet[i]!), s.balcony ? Math.max(0.8, s.cover) : s.cover, s.seed * 5 + i);
  }
  if (!s.balcony) return;
  // ---- the gallery: its rail, its posts, and a roof of its own the sky comes through
  const gy = py + 0.16;
  const up = s.upper ?? py + 3;
  const heads = feet.map((x, i): V3 => [x + rng.range(-1, 1) * lean * 2.2, up - 0.5 - rng.next() * lean * 2.4 - (i === n ? 0.18 : 0), D - 0.16 + rng.range(-0.3, 1) * lean * 2]);
  const stands = feet.map((_, i) => i === 0 || i === n || hash1(s.seed * 7 + i * 3) > 0.2);
  feet.forEach((x, i) => {
    if (stands[i]) baulk(m, [x, gy - 0.1, D - 0.14], heads[i]!, 0.12, 0.12, shade(post, 0.9 + rng.next() * 0.2), { seed: i + 100, caps: 2, arris: true });
    else baulk(m, [x, gy - 0.1, D - 0.14], [x + 0.06, gy + 0.9 + 0.5 * rng.next(), D - 0.1], 0.12, 0.12, post, { seed: i + 100, caps: 2 });
  });
  for (let i = 0; i < n; i++) {
    const [xa, xb] = [feet[i]!, feet[i + 1]!];
    if (hash1(s.seed * 19 + i * 11) > 0.16) {
      const sag = rng.range(0, 0.16);
      const rail = (y: number, t: number): number => y - sag * t;
      baulk(m, [xa, rail(gy + 0.98, 0), D - 0.14], [xb, rail(gy + 0.98, 1), D - 0.14], 0.1, 0.07, post, { seed: i + 120, caps: 0 });
      baulk(m, [xa, rail(gy + 0.16, 0), D - 0.14], [xb, rail(gy + 0.16, 1), D - 0.14], 0.06, 0.07, shade(post, 0.9), { seed: i + 130, caps: 0 });
      const nb = Math.max(3, Math.round((xb - xa) / 0.2));
      near(66, () => {
        m.grainPush(1, 0, 1, 0);
        for (let k = 1; k < nb; k++) {
          if (hash1(s.seed * 23 + i * 31 + k * 5) < 0.14) continue;
          const t = k / nb;
          slab(m, lerp(xa, xb, t), rail(gy + 0.57, t), D - 0.14, 0.045, 0.78, 0.045, shade(post, 0.8 + 0.3 * hash1(k * 7 + i)), 'xXzZ');
        }
        m.grainPop();
      });
    }
    if (!stands[i] || !stands[i + 1]) continue;
    const [a, b] = [heads[i]!, heads[i + 1]!];
    baulk(m, a, b, 0.11, 0.16, shade(post, 0.92), { seed: i + 140 });
    baulk(m, [a[0], a[1] + 0.06, a[2] + 0.2], [xa, up, 0.04], 0.07, 0.11, shade(post, 0.76), { seed: i + 150, caps: 1 });
    decking(m, [a[0], a[1] + 0.08, a[2] + 0.18], [b[0], b[1] + 0.08, b[2] + 0.18], [xb, up, 0.04], [xa, up, 0.04], s.cover * 0.9, s.seed * 9 + i);
  }
}

// ------------------------------------------------------------------ sand

/** A mound of blown sand: steep on the lee side, run out thin on the other. */
export function mound(m: MeshBuilder, x: number, y: number, z: number, rx: number, rz: number, h: number, yaw: number, col: Col): void {
  const N = 11;
  m.push().translate(x, y, z).rotate(0, yaw, 0);
  const crest = 0.22;
  const rings = ([[0.34, 0.86], [0.68, 0.36], [1, -0.12]] as const).map(([r, k], j) =>
    Array.from({ length: N }, (_, i) => {
      const a = (i / N) * Math.PI * 2;
      const g = 0.9 + 0.2 * hash1(i * 5 + j * 13 + Math.round(x * 7 + z * 3));
      return m.vert(Math.cos(a) * rx * r * g + crest * rx * (1 - r), h * k, Math.sin(a) * rz * r * g, shade(col, j === 0 ? 1.02 : j === 1 ? 0.94 : 0.86), 0);
    }),
  );
  const mid = m.vert(crest * rx, h, 0, shade(col, 1.06), 0);
  for (let i = 0; i < N; i++) {
    const n = (i + 1) % N;
    m.tri(mid, rings[0]![n]!, rings[0]![i]!);
    for (let j = 0; j < 2; j++) m.tri(rings[j]![i]!, rings[j]![n]!, rings[j + 1]![n]!).tri(rings[j]![i]!, rings[j + 1]![n]!, rings[j + 1]![i]!);
  }
  m.pop();
}
