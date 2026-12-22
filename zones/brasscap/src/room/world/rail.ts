// The Brasscap & Sorrow Railroad: one loop of iron. Ballast, ties and rail
// along the canyon floor, timber trestles where the river is in the way,
// stone portals where the line goes into the rock.
import { baulk, plate, quad, tbox } from './props/joinery.ts';
import type { MeshBuilder } from '../chars/build.ts';
import { shade } from '../chars/build.ts';
import type { Col } from '../chars/build.ts';
import { hash1 } from '../core/noise.ts';
import type { Dresser } from './dress.ts';
import { BALLAST, RIVER_Y, trackPath } from './layout.ts';
import * as THREE from 'three';
import { telegraphPole } from './props/town.ts';
import type { KeepOut } from './scatter.ts';

export const GAUGE = 1.44;
const TIE = 0.6;
const RAIL_H = 0.14;

export type RailKind = 'grade' | 'tunnel' | 'trestle';

export interface RailSpan {
  kind: RailKind;
  s0: number;
  s1: number;
}

export interface Railroad {
  /** Stretches of the loop by what carries the rail. */
  spans: RailSpan[];
  /** Arc lengths where the line enters or leaves the rock; `out` points into the open. */
  portals: { s: number; out: 1 | -1; x: number; z: number; yaw: number }[];
  kindAt(s: number): RailKind;
}

const P: [number, number, number] = [0, 0, 0];
const T: [number, number, number] = [0, 0, 0];

/** A frame on the track: position, heading and the left-hand normal (n = (-tz, tx)). */
export function trackFrame(s: number): ReturnType<typeof frame> {
  return { ...frame(s) };
}

/** Arc length of the point of the loop nearest (x, z). */
export function nearestTrackS(x: number, z: number): number {
  const path = trackPath();
  let best = 0;
  let bd = Infinity;
  for (let s = 0; s < path.length; s += 0.5) {
    path.at(s, P);
    const d = (P[0] - x) ** 2 + (P[2] - z) ** 2;
    if (d < bd) {
      bd = d;
      best = s;
    }
  }
  return best;
}

function frame(s: number): { x: number; y: number; z: number; tx: number; tz: number; nx: number; nz: number; yaw: number } {
  const path = trackPath();
  path.at(s, P);
  path.tangent(s, T);
  const l = Math.hypot(T[0], T[2]) || 1;
  const tx = T[0] / l;
  const tz = T[2] / l;
  return { x: P[0], y: P[1], z: P[2], tx, tz, nx: -tz, nz: tx, yaw: Math.atan2(tx, tz) };
}

export function buildRailroad(d: Dresser, keep: KeepOut[]): Railroad {
  const path = trackPath();
  const L = path.length;
  const g = d.ground;

  // ---------------------------------------------------------------- survey
  const STEP = 1;
  const n = Math.floor(L / STEP);
  const kinds: RailKind[] = [];
  for (let i = 0; i < n; i++) {
    const f = frame(i * STEP);
    const h = Math.max(g.heightAt(f.x, f.z), g.heightAt(f.x + f.nx * 2, f.z + f.nz * 2), g.heightAt(f.x - f.nx * 2, f.z - f.nz * 2));
    const lo = Math.min(g.heightAt(f.x, f.z), g.heightAt(f.x + f.nx * 1.5, f.z + f.nz * 1.5), g.heightAt(f.x - f.nx * 1.5, f.z - f.nz * 1.5));
    kinds.push(h > f.y + 5 ? 'tunnel' : lo < f.y - 1.3 ? 'trestle' : 'grade');
  }
  // close one-sample gaps and grow trestles a little onto the banks
  for (let pass = 0; pass < 3; pass++) {
    const src = kinds.slice();
    for (let i = 0; i < n; i++) {
      if (src[i] !== 'grade') continue;
      if (src[(i + 1) % n] === 'trestle' || src[(i - 1 + n) % n] === 'trestle') kinds[i] = 'trestle';
    }
  }
  const spans: RailSpan[] = [];
  let start = 0;
  while (kinds[start] === kinds[(start - 1 + n) % n] && start < n) start++;
  for (let k = 0, i = start; k < n; ) {
    const kind = kinds[i % n]!;
    let len = 0;
    while (len < n - k && kinds[(i + len) % n] === kind) len++;
    spans.push({ kind, s0: i * STEP, s1: (i + len) * STEP });
    i += len;
    k += len;
  }
  const kindAt = (s: number): RailKind => kinds[(((Math.floor(s / STEP) % n) + n) % n)]!;

  // ---------------------------------------------------------------- ties
  d.kind(
    'tie',
    (m) => {
      m.box(0, -RAIL_H - 0.075, 0, 2.5, 0.15, 0.22, 0x3b2a20, 0);
      // spikes and plates under the rail
      for (const sx of [-1, 1]) m.box((sx * GAUGE) / 2, -RAIL_H + 0.005, 0, 0.2, 0.02, 0.16, 0x2b2422, 0.3);
    },
    'none',
    false,
    150,
  );
  d.kind(
    'tie_long',
    (m) => {
      m.box(0, -RAIL_H - 0.09, 0, 3.6, 0.18, 0.24, 0x3b2a20, 0);
      for (const sx of [-1, 1]) m.box((sx * GAUGE) / 2, -RAIL_H + 0.005, 0, 0.2, 0.02, 0.16, 0x2b2422, 0.3);
    },
    'none',
    false,
    170,
  );
  const ties = Math.floor(L / TIE);
  for (let i = 0; i < ties; i++) {
    const s = (i + 0.5) * (L / ties);
    const f = frame(s);
    const k = kindAt(s);
    const j = hash1(i * 7.13);
    d.put(k === 'trestle' ? 'tie_long' : 'tie', f.x + f.nx * (j - 0.5) * 0.1, f.y, f.z + f.nz * (j - 0.5) * 0.1, f.yaw + (j - 0.5) * 0.05, 1, 0.8 + 0.4 * hash1(i * 3.7));
  }

  // ---------------------------------------------------------------- rails and ballast, in 12 m pieces
  const PIECE = 12;
  const SUB = 2;
  const pieces = Math.ceil(L / PIECE);
  const railSide: Col = 0x4b3a33;
  const railTop: Col = 0xd6d8e2;
  for (let pi = 0; pi < pieces; pi++) {
    const s0 = pi * PIECE;
    const f0 = frame(s0);
    const m = d.at(f0.x, f0.z, 0, f0.y);
    const rows = Math.round(PIECE / SUB);
    const local = (f: ReturnType<typeof frame>, off: number, y: number): [number, number, number] => [f.x + f.nx * off - f0.x, y + f.y - f0.y, f.z + f.nz * off - f0.z];
    for (const side of [-1, 1]) {
      const body: { p: [number, number, number]; col: Col; gloss: number }[][] = [];
      const top: { p: [number, number, number]; col: Col; gloss: number }[][] = [];
      for (let r = 0; r <= rows; r++) {
        const f = frame(Math.min(L, s0 + r * SUB));
        const c = (side * GAUGE) / 2;
        body.push([
          { p: local(f, c - 0.06, -RAIL_H), col: railSide, gloss: 0.15 },
          { p: local(f, c - 0.035, 0), col: railSide, gloss: 0.15 },
          { p: local(f, c + 0.035, 0), col: railSide, gloss: 0.15 },
          { p: local(f, c + 0.06, -RAIL_H), col: railSide, gloss: 0.15 },
        ]);
        top.push([
          { p: local(f, c + 0.045, 0.004), col: railTop, gloss: 0.85 },
          { p: local(f, c - 0.045, 0.004), col: railTop, gloss: 0.85 },
        ]);
      }
      m.grid(body, false, false);
      m.grid(top, false, false);
    }
    // ballast under grade and tunnel; a trestle carries its ties on timber
    const bal: { p: [number, number, number]; col: Col; gloss: number }[][] = [];
    const flush = () => {
      if (bal.length > 1) m.grid(bal, false, false);
      bal.length = 0;
    };
    for (let r = 0; r <= rows; r++) {
      const s = Math.min(L, s0 + r * SUB);
      const k = kindAt(s);
      if (k === 'trestle' && kindAt(s - SUB) === 'trestle' && kindAt(s + SUB) === 'trestle') {
        flush();
        continue;
      }
      const f = frame(s);
      const v = 0.86 + 0.28 * hash1(Math.floor(s / SUB) * 1.37);
      const stone: Col = k === 'tunnel' ? shade(0x5a4f49, v) : shade(0x67615f, v);
      const edge: Col = k === 'tunnel' ? shade(0x4a403b, v) : shade(0x776b63, v);
      const top = -RAIL_H - 0.05;
      bal.push([
        { p: local(f, -4.3, -BALLAST - 0.35), col: edge, gloss: 0 },
        { p: local(f, -3.0, -BALLAST + 0.02), col: edge, gloss: 0 },
        { p: local(f, -1.75, top), col: stone, gloss: 0 },
        { p: local(f, 1.75, top), col: stone, gloss: 0 },
        { p: local(f, 3.0, -BALLAST + 0.02), col: edge, gloss: 0 },
        { p: local(f, 4.3, -BALLAST - 0.35), col: edge, gloss: 0 },
      ]);
    }
    flush();
    m.pop();
  }

  // ---------------------------------------------------------------- trestles
  for (const sp of spans) if (sp.kind === 'trestle') trestle(d, sp.s0, sp.s1);

  // ---------------------------------------------------------------- portals
  const portals: Railroad['portals'] = [];
  for (let i = 0; i < spans.length; i++) {
    const a = spans[i]!;
    const b = spans[(i + 1) % spans.length]!;
    if ((a.kind === 'tunnel') === (b.kind === 'tunnel')) continue;
    const out: 1 | -1 = b.kind === 'tunnel' ? -1 : 1;
    // stand the stonework where the bore is fully roofed, then step out to daylight
    const s = a.s1 % L;
    const f = frame(s + out * 1.2);
    const yaw = out === 1 ? f.yaw : f.yaw + Math.PI;
    portals.push({ s, out, x: f.x, z: f.z, yaw });
    portal(d, f.x, f.y, f.z, yaw, portals.length);
    keep.push({ x: f.x, z: f.z, r: 9 });
  }

  // ---------------------------------------------------------------- the wire, and a clear right of way
  for (let s = 0; s < L; s += 6) {
    if (kindAt(s) === 'tunnel') continue;
    const f = frame(s);
    keep.push({ x: f.x, z: f.z, r: 5.2 });
  }
  let poleI = 0;
  for (let s = 14; s < L; s += 42) {
    if (kindAt(s) !== 'grade' || kindAt(s - 6) !== 'grade' || kindAt(s + 6) !== 'grade') continue;
    const f = frame(s);
    const side = poleI++ % 2 ? 1 : 1;
    const x = f.x + f.nx * 5.4 * side;
    const z = f.z + f.nz * 5.4 * side;
    const y = g.heightAt(x, z);
    if (y < RIVER_Y + 1.5 || y > f.y + 2) continue;
    d.place(x, z, f.yaw, (m) => telegraphPole(m, 0, 0, 0), y);
    d.post(x, y, z, 0.16, 7);
  }

  // ---------------------------------------------------------------- inside the bore
  // Timber sets hold the roof up, tall enough to clear a body riding the car
  // roofs; every fourth one carries a lantern, so the dark has a rhythm.
  d.kind(
    'tunnel_set',
    (m) => {
      const tim: Col = 0x4a3526;
      for (const sx of [-1, 1]) {
        m.rod([sx * 3.3, -0.45, 0], [sx * 2.55, 6.85, 0], 0.17, 0.15, 5, tim, 0);
        // a knee brace under the cap
        m.rod([sx * 2.7, 5.5, 0], [sx * 1.5, 6.9, 0], 0.09, 0.09, 4, shade(tim, 0.85), 0);
      }
      m.box(0, 7.02, 0, 5.7, 0.34, 0.36, shade(tim, 1.1), 0);
      // lagging boards laid on the caps
      m.box(-1.2, 7.24, 0, 0.9, 0.08, 1.7, shade(tim, 0.75), 0);
      m.box(1.1, 7.24, 0.1, 0.8, 0.08, 1.5, shade(tim, 0.9), 0);
    },
    'none',
    false,
    130,
  );
  d.kind(
    'tunnel_lamp',
    (m) => {
      m.rod([0, 3.9, 0], [-0.7, 3.9, 0], 0.035, 0.035, 4, 0x2b2422, 0.3);
      m.rod([-0.66, 3.9, 0], [-0.66, 3.62, 0], 0.015, 0.015, 3, 0x2b2422, 0.3);
      m.box(-0.66, 3.44, 0, 0.26, 0.34, 0.26, [3.6, 2.1, 0.8], 0);
      m.box(-0.66, 3.64, 0, 0.32, 0.06, 0.32, 0x2b2422, 0.3);
      m.box(-0.66, 3.25, 0, 0.3, 0.05, 0.3, 0x2b2422, 0.3);
    },
    'none',
    false,
    160,
  );
  let setI = 0;
  for (let s = 0; s < L; s += 7) {
    if (kindAt(s) !== 'tunnel' || kindAt(s - 9) !== 'tunnel' || kindAt(s + 9) !== 'tunnel') continue;
    const f = frame(s);
    d.put('tunnel_set', f.x, f.y, f.z, f.yaw, 1, 0.85 + 0.3 * hash1(s * 1.3));
    if (setI++ % 4 === 0) {
      // lamp on alternate walls, hung inboard of the post
      const side = (setI >> 2) % 2 ? 1 : -1;
      const lx = 3.0 * side;
      d.put('tunnel_lamp', f.x + f.nx * lx, f.y, f.z + f.nz * lx, f.yaw + (side > 0 ? 0 : Math.PI));
      const ix = lx - 0.66 * side;
      d.lamps.push({ pos: new THREE.Vector3(f.x + f.nx * ix, f.y + 3.3, f.z + f.nz * ix), color: 0xffa550, radius: 17, flicker: 0.14 });
    }
  }

  return { spans, portals, kindAt };
}

// ====================================================================== trestle

/** A timber trestle from s0 to s1: bents on the river bed, stringers, a plank walk either side. */
function trestle(d: Dresser, s0: number, s1: number): void {
  const g = d.ground;
  const BENT = 4.8;
  const count = Math.max(2, Math.round((s1 - s0) / BENT));
  const step = (s1 - s0) / count;
  const timber: Col = 0x54372a;
  const timberLt: Col = 0x6a4a34;
  const plank: Col = 0x7a573c;
  const capY = -RAIL_H - 0.18 - 0.42; // under ties and stringers
  for (let i = 0; i <= count; i++) {
    const s = s0 + i * step;
    const f = frame(s);
    const m = d.at(f.x, f.z, f.yaw, f.y);
    // ---- the bent: local x across the track, z along it
    const groundAt = (lx: number) => g.heightAt(f.x + f.nx * lx, f.z + f.nz * lx) - f.y;
    const tone = 0.82 + 0.3 * hash1(i * 5.1 + s0);
    tbox(m, 0, capY - 0.19, 0, 5.4, 0.38, 0.42, shade(timber, tone));
    const tops = [-2.1, -0.72, 0.72, 2.1];
    const batter = [-0.2, -0.04, 0.04, 0.2];
    let deepest = 0;
    const feet: [number, number][] = [];
    for (let k = 0; k < 4; k++) {
      // follow the post down until it meets the ground
      let bx = tops[k]!;
      let by = capY - 0.38;
      for (let it = 0; it < 4; it++) {
        const gy = groundAt(bx) - 0.6;
        bx = tops[k]! + batter[k]! * (capY - gy);
        by = gy;
      }
      feet.push([bx, by]);
      deepest = Math.min(deepest, by);
      // a squared post, bleached at the cap and dark where the river wets it, strapped to the cap in iron
      baulk(m, [tops[k]!, capY - 0.38, 0], [bx, by, 0], 0.34, 0.34, shade(k % 2 ? timber : timberLt, tone), { caps: 0, k0: 1.06, k1: 0.6, up: [0, 0, 1] });
      for (const sz of [-1, 1]) plate(m, [tops[k]!, capY - 0.32, sz * 0.212], [0, 0, sz], [1, 0, 0], 0.26, 0.5, 2);
    }
    // sashes and sway braces every storey
    const xAt = (k: number, y: number) => tops[k]! + batter[k]! * (capY - y);
    const STOREY = 3.6;
    for (let y = capY - 1.2, level = 0; y > Math.max(feet[0]![1], feet[3]![1]) + 1.2; y -= STOREY, level++) {
      const w = xAt(3, y) - xAt(0, y);
      tbox(m, 0, y, 0.2, w + 0.5, 0.26, 0.09, shade(timberLt, tone));
      tbox(m, 0, y, -0.2, w + 0.5, 0.26, 0.09, shade(timberLt, tone));
      const y2 = y - STOREY;
      if (y2 > Math.max(feet[0]![1], feet[3]![1]) + 0.4) {
        const a = level % 2 ? 0 : 3;
        const b = 3 - a;
        baulk(m, [xAt(a, y), y, 0.25], [xAt(b, y2), y2, 0.25], 0.18, 0.06, shade(timber, tone * 0.9), { caps: 0, up: [0, 0, 1] });
        baulk(m, [xAt(b, y), y, -0.25], [xAt(a, y2), y2, -0.25], 0.18, 0.06, shade(timber, tone * 0.82), { caps: 0, up: [0, 0, 1] });
      }
    }
    // ---- deck between this bent and the next
    if (i < count) {
      const f1 = frame(s + step);
      const dx = f1.x - f.x;
      const dz = f1.z - f.z;
      // the next bent in this bent's frame
      const lz = dx * f.tx + dz * f.tz;
      const lx = dx * f.nx + dz * f.nz;
      const dyaw = f1.yaw - f.yaw;
      const cs = Math.cos(dyaw);
      const sn = Math.sin(dyaw);
      const far = (ox: number): [number, number] => [lx + ox * cs, lz - ox * sn];
      const beam = (ox: number, y: number, w: number, h: number, col: Col) => {
        const [bx, bz] = far(ox);
        baulk(m, [ox, y, 0], [bx, y, bz], w, h, col, { caps: 0 });
      };
      // stringers under each rail, and the outer ones carrying the walks
      for (const ox of [-GAUGE / 2, GAUGE / 2]) beam(ox, -RAIL_H - 0.18 - 0.21, 0.3, 0.42, shade(timber, tone));
      for (const ox of [-2.25, 2.25]) beam(ox, -RAIL_H - 0.18 - 0.14, 0.24, 0.28, shade(timberLt, tone));
      // longitudinal girts tying the bents together, low down
      for (let y = capY - 1.2 - STOREY; y > deepest + 2.5; y -= STOREY * 2) {
        for (const k of [0, 3]) {
          const ax = xAt(k, y);
          const [bx, bz] = far(ax);
          baulk(m, [ax, y, 0], [bx, y, bz], 0.14, 0.2, shade(timber, tone * 0.92), { caps: 0 });
        }
      }
      // plank walks either side of the ties, a curb at the edge
      for (const sx of [-1, 1]) {
        const a0 = sx * 1.32;
        const a1 = sx * 2.55;
        const [b0x, b0z] = far(a0);
        const [b1x, b1z] = far(a1);
        const y = -RAIL_H - 0.06;
        const NP = 12;
        for (let p = 0; p < NP; p++) {
          const u0 = p / NP + 0.01;
          const u1 = (p + 1) / NP - 0.01;
          const c = shade(plank, 0.78 + 0.34 * hash1(i * 13.7 + p * 3.1 + sx));
          const q = (u: number, ax: number, bx: number, bz: number): [number, number, number] => [ax + (bx - ax) * u, y, bz * u];
          const v0 = q(u0, a0, b0x, b0z);
          const v1 = q(u1, a0, b0x, b0z);
          const v2 = q(u1, a1, b1x, b1z);
          const v3 = q(u0, a1, b1x, b1z);
          // each board shaded across its width (the joints read as lines), dark from underneath
          const lo = shade(c, 0.78);
          const hi = shade(c, 1.07);
          const un = shade(c, 0.42);
          if (sx > 0) quad(m, v0, v1, v2, v3, lo, hi, hi, lo), quad(m, v3, v2, v1, v0, un);
          else quad(m, v3, v2, v1, v0, lo, hi, hi, lo), quad(m, v0, v1, v2, v3, un);
        }
        const [cx, cz] = far(sx * 2.6);
        baulk(m, [sx * 2.6, y + 0.08, 0], [cx, y + 0.08, cz], 0.12, 0.14, shade(timber, tone), { caps: 0 });
      }
      // you can walk it
      const midx = lx / 2;
      const midz = lz / 2;
      d.solid(f.x, f.z, f.yaw + dyaw / 2, f.y, midx, -RAIL_H - 0.2, midz, 2.7, 0.14, Math.hypot(lx, lz) / 2 + 0.05);
    }
    m.pop();
  }
}

// ====================================================================== portal

/** A cut-stone tunnel mouth facing local +z (out into the open). */
function portal(d: Dresser, x: number, y: number, z: number, yaw: number, seed: number): void {
  const stone: Col = 0x8e6f5c;
  const dark: Col = 0x6e5446;
  d.place(
    x,
    z,
    yaw,
    (m: MeshBuilder) => {
      const R = 3.95;
      const springY = 4.3 - BALLAST;
      // piers
      for (const sx of [-1, 1]) {
        for (let k = 0; k < 6; k++) {
          const v = 0.82 + 0.32 * hash1(seed * 9.1 + k * 2.3 + sx);
          m.box(sx * (R + 0.75), -BALLAST - 0.4 + k * 0.82 + 0.41, 0, 1.5 + (k % 2) * 0.16, 0.8, 1.5 + ((k + 1) % 2) * 0.16, shade(k % 2 ? stone : dark, v), 0);
        }
      }
      // the ring
      const N = 11;
      for (let k = 0; k < N; k++) {
        const a = (k + 0.5) / N * Math.PI;
        const cx = Math.cos(a) * (R + 0.55);
        const cy = springY + Math.sin(a) * (R + 0.55);
        const v = 0.84 + 0.3 * hash1(seed * 3.3 + k * 1.9);
        m.push().translate(cx, cy, 0).rotate(0, 0, a - Math.PI / 2);
        const key = k === (N - 1) / 2;
        m.box(0, key ? 0.12 : 0, key ? 0.1 : 0, (Math.PI * (R + 0.55)) / N + 0.04, key ? 1.5 : 1.15, key ? 1.7 : 1.45, shade(key ? 0xb89a78 : k % 2 ? stone : dark, v), 0);
        m.pop();
      }
      // spandrels and a parapet
      for (const sx of [-1, 1]) {
        for (let k = 0; k < 4; k++) {
          const yy = springY + 0.4 + k * 0.95;
          const inner = Math.sqrt(Math.max(0, (R + 1.1) * (R + 1.1) - (yy - springY) * (yy - springY)));
          const w = R + 1.6 - inner;
          if (w < 0.3) continue;
          m.box(sx * (inner + w / 2), yy, -0.1, w, 0.92, 1.1, shade(k % 2 ? dark : stone, 0.86 + 0.24 * hash1(seed + k * 7.7 + sx)), 0);
        }
      }
      m.box(0, springY + R + 1.55, -0.05, 2 * R + 3.4, 0.5, 1.5, shade(stone, 0.95), 0);
      m.box(0, springY + R + 2.0, -0.05, 2 * R + 3.9, 0.34, 1.7, shade(dark, 0.95), 0);
      // a lantern either side of the mouth
      for (const sx of [-1, 1]) {
        m.box(sx * (R + 0.75), 3.3, 0.86, 0.1, 0.1, 0.4, 0x2b2422, 0.3);
        m.box(sx * (R + 0.75), 3.05, 1.02, 0.26, 0.36, 0.26, [3.4, 2.0, 0.75], 0);
        m.box(sx * (R + 0.75), 3.27, 1.02, 0.32, 0.06, 0.32, 0x2b2422, 0.3);
        const p = m.xf(sx * (R + 0.75), 3.05, 1.4);
        d.lamps.push({ pos: p, color: 0xffb060, radius: 13, flicker: 0.12 });
      }
    },
    y,
  );
  d.solid(x, z, yaw, y, -4.7, 2.4, 0, 0.8, 3, 0.8);
  d.solid(x, z, yaw, y, 4.7, 2.4, 0, 0.8, 3, 0.8);
}
