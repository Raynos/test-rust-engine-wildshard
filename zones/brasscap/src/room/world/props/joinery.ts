// What built things are made of, as cheaply as it can be drawn: faces that
// carry their own tone (so a board, a strap or a course of stone costs two
// triangles, not a box), sawn timber, plank decks, ironwork. Everything here
// goes into whatever MeshBuilder it is handed: no meshes, no materials.
import * as THREE from 'three';
import { mixCol, shade } from '../../chars/build.ts';
import type { MeshBuilder, Col } from '../../chars/build.ts';
import { hash1 } from '../../core/noise.ts';
import type { Rng } from '../../core/noise.ts';

export type V3 = [number, number, number];

export const IRON_DARK = 0x2e2a28;
export const IRON_RUST = 0x5a3a2a;

/**
 * One quad a-b-c-d, counter-clockwise seen from its face, a colour to each
 * corner (b takes a's, c takes b's, d takes a's when left out: so `lo, lo, hi`
 * shades a face from its a-b edge to its c-d edge).
 */
export function quad(m: MeshBuilder, a: V3, b: V3, c: V3, d: V3, ca: Col, cb: Col = ca, cc: Col = cb, cd: Col = ca, gloss = 0): void {
  const i0 = m.vert(a[0], a[1], a[2], ca, gloss);
  const i1 = m.vert(b[0], b[1], b[2], cb, gloss);
  const i2 = m.vert(c[0], c[1], c[2], cc, gloss);
  const i3 = m.vert(d[0], d[1], d[2], cd, gloss);
  m.tri(i0, i1, i2);
  m.tri(i0, i2, i3);
}

/** A rectangle on the plane z, facing +z, shaded from its foot (`lo`) to its head (`hi`). */
export function pane(m: MeshBuilder, x0: number, x1: number, y0: number, y1: number, z: number, lo: Col, hi: Col = lo, gloss = 0): void {
  quad(m, [x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], lo, lo, hi, hi, gloss);
}

/** How a face of a `slab` takes the sky: the top a little light, the underside in its own shade. */
const TONE: Record<string, number> = { Y: 1.1, y: 0.6, x: 0.86, X: 0.9, z: 0.94, Z: 1 };

/**
 * A box centred on (x, y, z) of which only the faces named are drawn
 * (`x X y Y z Z`, lower case the negative side), each with its own vertices and
 * its own tone: a sill needs no back, a plank on a deck no underside.
 */
export function slab(m: MeshBuilder, x: number, y: number, z: number, w: number, h: number, d: number, col: Col, faces = 'xXyYzZ', gloss = 0, flat = false): void {
  const a = x - w / 2;
  const b = x + w / 2;
  const c = y - h / 2;
  const e = y + h / 2;
  const f = z - d / 2;
  const g = z + d / 2;
  for (const k of faces) {
    const t = flat ? col : shade(col, TONE[k] ?? 1);
    if (k === 'Z') quad(m, [a, c, g], [b, c, g], [b, e, g], [a, e, g], t, t, t, t, gloss);
    else if (k === 'z') quad(m, [a, c, f], [a, e, f], [b, e, f], [b, c, f], t, t, t, t, gloss);
    else if (k === 'X') quad(m, [b, c, f], [b, e, f], [b, e, g], [b, c, g], t, t, t, t, gloss);
    else if (k === 'x') quad(m, [a, c, f], [a, c, g], [a, e, g], [a, e, f], t, t, t, t, gloss);
    else if (k === 'Y') quad(m, [a, e, f], [a, e, g], [b, e, g], [b, e, f], t, t, t, t, gloss);
    else if (k === 'y') quad(m, [a, c, f], [b, c, f], [b, c, g], [a, c, g], t, t, t, t, gloss);
  }
}

/** A thin three-sided wire or rod from a to b, with no ends: bails, hooks, chains, guy ropes. */
export function wire(m: MeshBuilder, a: V3, b: V3, r: number, col: Col, gloss = 0, colB: Col = col): void {
  let dx = b[0] - a[0];
  let dy = b[1] - a[1];
  let dz = b[2] - a[2];
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-5) return;
  dx /= len;
  dy /= len;
  dz /= len;
  // any vector off the axis, then two perpendiculars
  let ux = Math.abs(dy) < 0.9 ? 0 : 1;
  let uy = Math.abs(dy) < 0.9 ? 1 : 0;
  let uz = 0;
  let vx = dy * uz - dz * uy;
  let vy = dz * ux - dx * uz;
  let vz = dx * uy - dy * ux;
  const vl = Math.hypot(vx, vy, vz);
  vx /= vl;
  vy /= vl;
  vz /= vl;
  ux = vy * dz - vz * dy;
  uy = vz * dx - vx * dz;
  uz = vx * dy - vy * dx;
  const i: number[] = [];
  for (const [p, c] of [
    [a, col],
    [b, colB],
  ] as const) {
    for (let k = 0; k < 3; k++) {
      const an = (k / 3) * Math.PI * 2;
      const cs = Math.cos(an) * r;
      const sn = Math.sin(an) * r;
      i.push(m.vert(p[0] + ux * cs + vx * sn, p[1] + uy * cs + vy * sn, p[2] + uz * cs + vz * sn, c, gloss));
    }
  }
  for (let k = 0; k < 3; k++) {
    const n = (k + 1) % 3;
    m.tri(i[k]!, i[k + 3]!, i[n]!);
    m.tri(i[n]!, i[k + 3]!, i[n + 3]!);
  }
}

/** A steady pick in 0..1 from a place in a builder: the same thing built in the same spot always comes out the same. */
export function pickAt(x: number, y: number, z: number, salt = 0): number {
  return hash1(Math.round((x * 12.9898 + y * 78.233 + z * 37.719 + salt * 4.1414) * 1000));
}

// ------------------------------------------------------------------ timber

const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const hsh = (seed: number, k: number): number => hash1(Math.round(seed * 131.7 + k * 977.3 + 17));

/** Fresh-sawn end grain of a timber of this colour: paler, a little yellow. */
export const endGrain = (col: Col): [number, number, number] => mixCol(shade(col, 1.12), 0xc9a878, 0.34);

export interface PlankOpts {
  /** Board width (the run is divided into whole boards near this). */
  bw?: number;
  /** The gap between boards. */
  gap?: number;
  /** Thickness: how far the dark behind the gaps sits back, and the depth of ends and edges when those are drawn. */
  th?: number;
  /** Boards run this much (metres) past either end of v, each differently: sawn by eye. */
  uneven?: number;
  /** End grain drawn at the start (1) and the end (2) of the boards, or both (3). */
  ends?: number;
  /** The outer edges of the first and last board drawn too. */
  edges?: boolean;
  /** No dark sheet behind the gaps (something else is behind them). */
  open?: boolean;
  /** A dark underside (decks seen from below). */
  under?: boolean;
  /** Tone at the start and end of each board's length (weather, trodden dust). */
  k0?: number;
  k1?: number;
  gloss?: number;
}

/**
 * Boards laid side by side over the rectangle o, o+u, o+u+v, o+v: across u,
 * running along v, facing u x v. Each board is two triangles of its own tone
 * (most near `col`, the odd one new and pale or old and dark), with the dark
 * of the gap between it and the next; one more quad is the dark behind.
 */
function planks_(m: MeshBuilder, o: V3, u: V3, v: V3, col: Col, seed = 1, opts: PlankOpts = {}): void {
  const ul = Math.hypot(u[0], u[1], u[2]);
  const vl = Math.hypot(v[0], v[1], v[2]);
  if (ul < 1e-4 || vl < 1e-4) return;
  const n = Math.max(1, Math.round(ul / (opts.bw ?? 0.2)));
  const N = norm(cross(u, v));
  const th = opts.th ?? 0.03;
  const gap = Math.min(0.4, (opts.gap ?? 0.016) / (ul / n)) / n;
  const gl = opts.gloss ?? 0;
  const k0 = opts.k0 ?? 0.94;
  const k1 = opts.k1 ?? 1.04;
  const un = (opts.uneven ?? 0) / vl;
  const P = (t: number, w: number, lift = 0): V3 => [o[0] + u[0] * t + v[0] * w + N[0] * lift, o[1] + u[1] * t + v[1] * w + N[1] * lift, o[2] + u[2] * t + v[2] * w + N[2] * lift];
  if (!opts.open) {
    const dk = shade(col, 0.26);
    quad(m, P(0, 0, -Math.min(th, 0.02)), P(1, 0, -Math.min(th, 0.02)), P(1, 1, -Math.min(th, 0.02)), P(0, 1, -Math.min(th, 0.02)), dk, dk, dk, dk, gl);
  }
  if (opts.under) {
    const dk = shade(col, 0.42);
    quad(m, P(0, 0, -th), P(0, 1, -th), P(1, 1, -th), P(1, 0, -th), dk, dk, shade(dk, 0.8), shade(dk, 0.8), gl);
  }
  const ends = opts.ends ?? 0;
  for (let i = 0; i < n; i++) {
    const t0 = i / n + gap / 2;
    const t1 = (i + 1) / n - gap / 2;
    const r = hsh(seed, i);
    const r2 = hsh(seed, i + 0.37);
    const c = r > 0.92 ? mixCol(col, 0xc2ae8e, 0.42) : r < 0.07 ? shade(col, 0.7) : shade(col, 0.86 + 0.28 * r2);
    const w0 = un ? -un * hsh(seed, i + 0.61) : 0;
    const w1 = un ? 1 + un * hsh(seed, i + 0.83) : 1;
    const a = P(t0, w0);
    const b = P(t1, w0);
    const cc = P(t1, w1);
    const d = P(t0, w1);
    const ca = shade(c, k0);
    const cb = shade(c, k1);
    quad(m, a, b, cc, d, ca, ca, cb, cb, gl);
    if (ends) {
      const eg = shade(endGrain(c), 0.86);
      if (ends & 1) quad(m, P(t0, w0, -th), P(t1, w0, -th), b, a, shade(eg, 0.7), shade(eg, 0.7), eg, eg, gl);
      if (ends & 2) quad(m, d, cc, P(t1, w1, -th), P(t0, w1, -th), eg, eg, shade(eg, 0.7), shade(eg, 0.7), gl);
    }
    if (opts.edges) {
      const sd = shade(c, 0.78);
      if (i === 0) quad(m, P(t0, w0, -th), a, d, P(t0, w1, -th), sd, sd, sd, sd, gl);
      if (i === n - 1) quad(m, b, P(t1, w0, -th), P(t1, w1, -th), cc, sd, sd, sd, sd, gl);
    }
  }
}

export interface BaulkOpts {
  seed?: number;
  /** End grain at a (1), at b (2), both (3, the default), neither (0). */
  caps?: number;
  /** A worn, paler arris: the four edges chamfered (big members seen close). */
  arris?: boolean;
  /** Which way the timber's h runs (default up; for an upright, +z). */
  up?: V3;
  /** Tone at a and at b (a post stained dark at its foot, bleached at its head). */
  k0?: number;
  k1?: number;
  gloss?: number;
}

/** The section frame of a member from a to b: its axis d, its width's direction s and its depth's direction t. */
function frameOf(a: V3, b: V3, up?: V3): { d: V3; s: V3; t: V3; len: number } {
  const dd: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const len = Math.hypot(dd[0], dd[1], dd[2]);
  const d = norm(dd);
  let h: V3 = up ?? [0, 1, 0];
  if (Math.abs(d[0] * h[0] + d[1] * h[1] + d[2] * h[2]) > 0.96) h = Math.abs(d[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0];
  const s = norm(cross(d, h));
  const t = cross(s, d);
  return { d, s, t, len };
}

/**
 * A sawn timber from a to b, `w` wide and `h` deep: four faces each with its
 * own tone (the top takes the sky, the underside sits in its own shade),
 * shaded along its length, pale end grain on the cut ends. Twelve triangles,
 * as a box is; with `arris` the edges are worn pale (twenty-eight).
 */
function baulk_(m: MeshBuilder, a: V3, b: V3, w: number, h: number, col: Col, o: BaulkOpts = {}): void {
  const { s, t, len } = frameOf(a, b, o.up);
  if (len < 1e-4) return;
  const seed = o.seed ?? Math.round((a[0] + b[1]) * 7.3 + (a[2] + b[0]) * 3.1 + len * 11);
  const j = 0.92 + 0.16 * hsh(seed, 1);
  const k0 = (o.k0 ?? 0.96) * j;
  const k1 = (o.k1 ?? 1.04) * j;
  const gl = o.gloss ?? 0;
  const caps = o.caps ?? 3;
  const hw = w / 2;
  const hh = h / 2;
  const at = (p: V3, x: number, y: number): V3 => [p[0] + s[0] * x + t[0] * y, p[1] + s[1] * x + t[1] * y, p[2] + s[2] * x + t[2] * y];
  // a face's tone from how much sky it sees
  const tone = (n: V3, k: number): number => 0.88 + 0.2 * Math.max(0, n[1]) - 0.26 * Math.max(0, -n[1]) + 0.07 * (hsh(seed, k) - 0.5);
  const face = (x0: number, y0: number, x1: number, y1: number, n: V3, k: number, c: Col = col) => {
    const tn = tone(n, k);
    const c0 = shade(c, k0 * tn);
    const c1 = shade(c, k1 * tn);
    quad(m, at(a, x0, y0), at(a, x1, y1), at(b, x1, y1), at(b, x0, y0), c0, c0, c1, c1, gl);
  };
  const ns: V3 = [-s[0], -s[1], -s[2]];
  const nt: V3 = [-t[0], -t[1], -t[2]];
  if (!o.arris) {
    face(-hw, hh, hw, hh, t, 2);
    face(hw, hh, hw, -hh, s, 3);
    face(hw, -hh, -hw, -hh, nt, 4);
    face(-hw, -hh, -hw, hh, ns, 5);
    const eg = endGrain(col);
    if (caps & 1) quad(m, at(a, -hw, -hh), at(a, hw, -hh), at(a, hw, hh), at(a, -hw, hh), shade(eg, k0 * 0.8), shade(eg, k0 * 0.8), shade(eg, k0), shade(eg, k0), gl);
    if (caps & 2) quad(m, at(b, -hw, -hh), at(b, -hw, hh), at(b, hw, hh), at(b, hw, -hh), shade(eg, k1 * 0.8), shade(eg, k1), shade(eg, k1), shade(eg, k1 * 0.8), gl);
    return;
  }
  const c = Math.min(w, h) * 0.16;
  const worn = mixCol(shade(col, 1.18), 0xc8ac84, 0.3);
  const d2 = (p: V3, q: V3): V3 => norm([p[0] + q[0], p[1] + q[1], p[2] + q[2]]);
  face(-hw + c, hh, hw - c, hh, t, 2);
  face(hw - c, hh, hw, hh - c, d2(s, t), 6, worn);
  face(hw, hh - c, hw, -hh + c, s, 3);
  face(hw, -hh + c, hw - c, -hh, d2(s, nt), 7, worn);
  face(hw - c, -hh, -hw + c, -hh, nt, 4);
  face(-hw + c, -hh, -hw, -hh + c, d2(ns, nt), 8, worn);
  face(-hw, -hh + c, -hw, hh - c, ns, 5);
  face(-hw, hh - c, -hw + c, hh, d2(ns, t), 9, worn);
  const eg = endGrain(col);
  const ring: [number, number][] = [
    [-hw + c, -hh],
    [hw - c, -hh],
    [hw, -hh + c],
    [hw, hh - c],
    [hw - c, hh],
    [-hw + c, hh],
    [-hw, hh - c],
    [-hw, -hh + c],
  ];
  for (const [end, bit, k] of [
    [a, 1, k0],
    [b, 2, k1],
  ] as const) {
    if (!(caps & bit)) continue;
    const ids = ring.map(([x, y]) => {
      const p = at(end, x, y);
      return m.vert(p[0], p[1], p[2], shade(eg, k * (0.84 + (0.16 * (y + hh)) / h)), gl);
    });
    for (let i = 1; i < 7; i++) {
      if (bit === 1) m.tri(ids[0]!, ids[i]!, ids[i + 1]!);
      else m.tri(ids[0]!, ids[i + 1]!, ids[i]!);
    }
  }
}

/**
 * An iron plate bolted flat on a face: centred on c, facing n, `w` along u and
 * `h` across it, with up to four bolt heads that catch the light.
 */
export function plate(m: MeshBuilder, c: V3, n: V3, u: V3, w: number, h: number, bolts = 4, col: Col = IRON_DARK): void {
  const N = norm(n);
  const U = norm(u);
  const V = cross(N, U);
  const P = (x: number, y: number, lift: number): V3 => [c[0] + U[0] * x + V[0] * y + N[0] * lift, c[1] + U[1] * x + V[1] * y + N[1] * lift, c[2] + U[2] * x + V[2] * y + N[2] * lift];
  const rust = mixCol(col, IRON_RUST, 0.45);
  quad(m, P(-w / 2, -h / 2, 0.014), P(w / 2, -h / 2, 0.014), P(w / 2, h / 2, 0.014), P(-w / 2, h / 2, 0.014), rust, col, col, rust, 0.35);
  if (!bolts) return;
  const b = Math.min(w, h) * 0.13;
  const hi = mixCol(col, 0x8a8480, 0.55);
  const spots: [number, number][] = bolts === 1 ? [[0, 0]] : bolts === 2 ? [[-w * 0.3, 0], [w * 0.3, 0]] : [[-w * 0.3, -h * 0.3], [w * 0.3, -h * 0.3], [w * 0.3, h * 0.3], [-w * 0.3, h * 0.3]];
  for (const [x, y] of spots) quad(m, P(x - b, y - b, 0.03), P(x + b, y - b, 0.03), P(x + b, y + b, 0.03), P(x - b, y + b, 0.03), col, hi, hi, hi, 0.5);
}

/** An iron strap round a timber from a to b (section w by h) at `at` along it (0..1), `band` wide. */
export function strap(m: MeshBuilder, a: V3, b: V3, w: number, h: number, at: number, band = 0.07, col: Col = IRON_DARK, up?: V3): void {
  const { d, s, t } = frameOf(a, b, up);
  const hw = w / 2 + 0.012;
  const hh = h / 2 + 0.012;
  const c: V3 = [a[0] + (b[0] - a[0]) * at, a[1] + (b[1] - a[1]) * at, a[2] + (b[2] - a[2]) * at];
  const P = (x: number, y: number, z: number): V3 => [c[0] + s[0] * x + t[0] * y + d[0] * z, c[1] + s[1] * x + t[1] * y + d[1] * z, c[2] + s[2] * x + t[2] * y + d[2] * z];
  const z0 = -band / 2;
  const z1 = band / 2;
  const rust = mixCol(col, IRON_RUST, 0.4);
  const ring: [number, number][] = [
    [-hw, hh],
    [hw, hh],
    [hw, -hh],
    [-hw, -hh],
  ];
  for (let i = 0; i < 4; i++) {
    const p = ring[i]!;
    const q = ring[(i + 1) % 4]!;
    quad(m, P(p[0], p[1], z0), P(q[0], q[1], z0), P(q[0], q[1], z1), P(p[0], p[1], z1), col, rust, rust, col, 0.35);
  }
}

/** Two timbers crossed in an X over the rectangle from corner p to corner q (given as its four corners), bolted where they cross. */
export function xBrace(m: MeshBuilder, p0: V3, p1: V3, p2: V3, p3: V3, w: number, h: number, col: Col, seed = 1, up?: V3): void {
  baulk(m, p0, p2, w, h, col, { seed, caps: 0, up });
  baulk(m, p1, p3, w, h, shade(col, 0.92), { seed: seed + 5, caps: 0, up });
}

export interface StaveOpts {
  /** Rings between foot and head as [height 0..1, radius]: a barrel's bilge. */
  mid?: [number, number][];
  /** Turn of the first stave, in staves. */
  phase?: number;
  k0?: number;
  k1?: number;
  gloss?: number;
  /** Faces turned inward (the inside of a tub). */
  inside?: boolean;
}

/**
 * Staves round the y axis from (y0, r0) to (y1, r1), `n` of them, each with
 * its own tone and its own vertices, so the joint between two staves is a
 * line. Coopered things: barrels, tubs, buckets, tanks.
 */
function staves_(m: MeshBuilder, x: number, z: number, y0: number, y1: number, r0: number, r1: number, n: number, col: Col, seed = 1, o: StaveOpts = {}): void {
  const rings: [number, number][] = [[0, r0], ...(o.mid ?? []), [1, r1]];
  const k0 = o.k0 ?? 0.8;
  const k1 = o.k1 ?? 1.06;
  const ph = o.phase ?? 0;
  const gl = o.gloss ?? 0;
  for (let i = 0; i < n; i++) {
    const a0 = ((i + ph) / n) * Math.PI * 2;
    const a1 = ((i + 1 + ph) / n) * Math.PI * 2;
    const r = hsh(seed, i);
    const c = r > 0.9 ? mixCol(col, 0xc2ae8e, 0.35) : r < 0.1 ? shade(col, 0.74) : shade(col, 0.86 + 0.26 * hsh(seed, i + 0.5));
    let pa = -1;
    let pb = -1;
    for (const [f, rr] of rings) {
      const y = y0 + (y1 - y0) * f;
      const cc = shade(c, k0 + (k1 - k0) * f);
      // shaded across its width, so the joint with the next stave is a line and not only a change of tone
      const ia = m.vert(x + Math.cos(a0) * rr, y, z + Math.sin(a0) * rr, shade(cc, 0.76), gl);
      const ib = m.vert(x + Math.cos(a1) * rr, y, z + Math.sin(a1) * rr, shade(cc, 1.06), gl);
      if (pa >= 0) {
        if (o.inside) m.tri(pa, pb, ia).tri(pb, ib, ia);
        else m.tri(pa, ia, pb).tri(pb, ia, ib);
      }
      pa = ia;
      pb = ib;
    }
  }
}

/** An iron hoop round the y axis at height y: a band `w` deep standing a little proud of radius r. */
export function hoop(m: MeshBuilder, x: number, z: number, y: number, r: number, n: number, w = 0.05, col: Col = IRON_DARK, phase = 0): void {
  const R = r + 0.008;
  const rust = mixCol(col, IRON_RUST, 0.5);
  for (let i = 0; i < n; i++) {
    const a0 = ((i + phase) / n) * Math.PI * 2;
    const a1 = ((i + 1 + phase) / n) * Math.PI * 2;
    const c = i % 3 === 0 ? rust : col;
    quad(
      m,
      [x + Math.cos(a0) * R, y - w / 2, z + Math.sin(a0) * R],
      [x + Math.cos(a0) * R, y + w / 2, z + Math.sin(a0) * R],
      [x + Math.cos(a1) * R, y + w / 2, z + Math.sin(a1) * R],
      [x + Math.cos(a1) * R, y - w / 2, z + Math.sin(a1) * R],
      c,
      c,
      c,
      c,
      0.4,
    );
  }
}

/** A rope or chain through points: short lengths of wire, each a touch lighter or darker than the last. */
export function rope(m: MeshBuilder, pts: V3[], r: number, col: Col, gloss = 0): void {
  for (let i = 0; i < pts.length - 1; i++) wire(m, pts[i]!, pts[i + 1]!, r, shade(col, i % 2 ? 0.88 : 1.06), gloss);
}

/** Tone of a timber's faces by the way they look: [axis][toward minus, toward plus]. The top takes the sky, the underside is in its own shade. */
const FACE_TONE: [number, number][] = [
  [0.84, 0.9],
  [0.62, 1.07],
  [0.8, 0.95],
];

/**
 * A box that is a piece of wood (same arguments and triangle count as
 * `m.box`): each face its own tone, shaded along the grain, pale sawn end
 * grain on the two ends of a long member; a board (thin, narrow, long) is
 * shaded across its width instead, so boards laid side by side show their
 * joints as lines. Anything with gloss is not wood and is drawn as a plain box.
 */
function tbox_(m: MeshBuilder, x: number, y: number, z: number, w: number, h: number, d: number, col: Col, gloss = 0): void {
  if (gloss > 0) {
    m.box(x, y, z, w, h, d, col, gloss);
    return;
  }
  const hf = [w / 2, h / 2, d / 2];
  const L = w >= h && w >= d ? 0 : d >= h ? 2 : 1;
  let T = w <= h && w <= d ? 0 : h <= d ? 1 : 2;
  if (T === L) T = (L + 1) % 3;
  const W = 3 - L - T;
  const len = 2 * hf[L]!;
  const th = 2 * hf[T]!;
  const wd = 2 * hf[W]!;
  const board = th < 0.13 && wd >= 2.2 * th && wd <= 0.5 && len > wd * 1.5;
  const long = len >= 2.5 * Math.max(th, wd);
  const base = shade(col, 0.92 + 0.16 * pickAt(x, y, z, len));
  const eg = shade(endGrain(base), 0.9);
  const c = [x, y, z];
  for (let i = 0; i < 3; i++) {
    for (const s of [-1, 1]) {
      const j = s > 0 ? (i + 1) % 3 : (i + 2) % 3;
      const k = s > 0 ? (i + 2) % 3 : (i + 1) % 3;
      const tn = FACE_TONE[i]![s > 0 ? 1 : 0]!;
      const isEnd = long && i === L;
      const at = (sj: number, sk: number): V3 => {
        const p: V3 = [c[0]!, c[1]!, c[2]!];
        p[i] = p[i]! + s * hf[i]!;
        p[j] = p[j]! + sj * hf[j]!;
        p[k] = p[k]! + sk * hf[k]!;
        return p;
      };
      const g = (sj: number, sk: number): Col => {
        if (isEnd) return shade(eg, tn);
        if (board && i === T) return shade(base, tn * ((j === W ? sj : sk) < 0 ? 0.78 : 1.07));
        const sl = j === L ? sj : k === L ? sk : 0;
        const lo = L === 1 ? 0.84 : 0.93;
        return shade(base, tn * (sl < 0 ? lo : sl > 0 ? 1.06 : 1));
      };
      quad(m, at(-1, -1), at(1, -1), at(1, 1), at(-1, 1), g(-1, -1), g(1, -1), g(1, 1), g(-1, 1));
    }
  }
}

/**
 * A wooden member where a rod used to be (radius r0 at a, r1 at b): a sawn
 * square of the same weight, its faces toned and its ends cut, the arris worn
 * on the big ones. Never more triangles than the capped rod it stands in for.
 */
export function trod(m: MeshBuilder, a: V3, b: V3, r0: number, r1: number, col: Col): void {
  const w = (r0 + r1) * 0.86;
  baulk(m, a, b, w, w, col, { arris: w >= 0.3, k0: r0 > r1 * 1.1 ? 0.8 : 0.96, k1: r1 > r0 * 1.1 ? 0.8 : 1.05 });
}

/** A squared timber from a to b (w across, h up) in the builder's frame; with gloss it is iron and stays a plain box. */
export function beam(m: MeshBuilder, a: V3, b: V3, w: number, h: number, col: Col, gloss = 0): void {
  if (gloss <= 0) {
    baulk(m, a, b, w, h, col);
    return;
  }
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const dz = b[2] - a[2];
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-4) return;
  m.push()
    .translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2)
    .rotate(-Math.atan2(dy, Math.hypot(dx, dz)), Math.atan2(dx, dz), 0);
  m.box(0, 0, 0, w, h, len, col, gloss);
  m.pop();
}

// ------------------------------------------------------------------ roofs

export const TIN_ROOF = 0x7f8388;
export const SHINGLE = 0x775a41; // weathered cedar: darker and a roof in shade went black from above

const _e = new THREE.Vector3();
const _s = new THREE.Vector3();
const _n = new THREE.Vector3();
const _a0 = new THREE.Vector3();
const _a1 = new THREE.Vector3();
const _p = new THREE.Vector3();

/**
 * One plane of a roof, in the builder's local frame. `o` is a lower corner,
 * `e` runs the length of the eave and `s` up the slope to the ridge (both
 * full-length); the outside is the side e x s points to. Wooden roofs are laid
 * in courses of split shingles, each a little proud of the one above it; tin
 * is in long sheets with a standing seam between them.
 */
export function roofPlane(
  m: MeshBuilder,
  o: [number, number, number],
  e: [number, number, number],
  s: [number, number, number],
  col: Col,
  rng: Rng,
  tin = false,
  underside = false,
): void {
  _e.set(e[0], e[1], e[2]);
  _s.set(s[0], s[1], s[2]);
  _n.crossVectors(_e, _s).normalize();
  const len = _e.length();
  const run = _s.length();
  const gloss = tin ? 0.5 : 0;
  // A shingle is split timber and its grain runs down the slope: the material draws that on each
  // one, which is what breaks a course of yard-wide shakes into the narrow shingles of a real roof.
  // And a third darker: in the sun the roofs stood at 175,110,72 where their painting has 91,55,56.
  if (!tin) {
    col = shade(col, 0.66);
    m.grainPush(1, s[0], s[1], s[2]);
  }
  const v = (base: THREE.Vector3, t: number, lift: number, c: Col) => {
    _p.copy(base).addScaledVector(_e, t).addScaledVector(_n, lift);
    return m.vert(_p.x, _p.y, _p.z, c, gloss);
  };
  const nc = tin ? Math.max(1, Math.round(run / 2.4)) : Math.max(2, Math.round(run / 0.5));
  for (let c = 0; c < nc; c++) {
    _a0.set(o[0], o[1], o[2]).addScaledVector(_s, c / nc);
    // (a shake runs on up under the next course, which may have been laid a little high)
    _a1.set(o[0], o[1], o[2]).addScaledVector(_s, Math.min(nc, c + (tin ? 1 : 1.14)) / nc);
    const sw = tin ? 0.66 : 1.3;
    if (tin) {
      // the butts of the course: one dark line along its lower edge
      const dk = shade(col, 0.42);
      const r0 = v(_a0, 0, 0, dk);
      const r1 = v(_a0, 1, 0, dk);
      const r2 = v(_a0, 1, tin ? 0.012 : 0.045, dk);
      const r3 = v(_a0, 0, tin ? 0.012 : 0.045, dk);
      m.tri(r0, r1, r2);
      m.tri(r0, r2, r3);
    }
    let t = tin ? 0 : -rng.next() * sw;
    while (t < len - 0.01) {
      const ta = Math.max(0, t);
      let tb = t + (tin ? sw : sw * (0.7 + rng.next() * 0.6));
      if (tb > len - 0.12) tb = len;
      t = tb;
      const a = ta / len;
      const b = tb / len;
      const odd = rng.next();
      const cc = tin
        ? odd < 0.12
          ? mixCol(col, 0x8a4a2a, 0.45) // a sheet gone to rust
          : shade(col, 0.86 + rng.next() * 0.26)
        : odd > 0.93
          ? mixCol(col, 0xa89880, 0.2) // split fresh, not yet weathered (pale enough to see close, not a white square from the rim)
          : odd < 0.07
            ? shade(col, 0.62)
            : shade(col, 0.8 + rng.next() * 0.34);
      const th = tin ? 0.012 : 0.045;
      if (!tin) {
        // no two shakes were laid to the same line, and their butts are what the eye follows along a roof
        const slip = c === 0 ? -rng.next() * 0.04 : (rng.next() - 0.5) * 0.24 - (rng.next() > 0.93 ? 0.14 : 0);
        _a0.set(o[0], o[1], o[2]).addScaledVector(_s, (c + slip) / nc);
        const dk = shade(cc, 0.5);
        const r0 = v(_a0, a, -0.012, dk);
        const r1 = v(_a0, b, -0.012, dk);
        const r2 = v(_a0, b, 0.045, dk);
        const r3 = v(_a0, a, 0.045, dk);
        m.tri(r0, r1, r2);
        m.tri(r0, r2, r3);
      }
      const lo = v(_a0, a, th, cc);
      const lo1 = v(_a0, b, th, cc);
      const hi1 = v(_a1, b, 0, shade(cc, tin ? 0.94 : 0.78));
      const hi = v(_a1, a, 0, shade(cc, tin ? 0.94 : 0.78));
      m.tri(lo, lo1, hi1);
      m.tri(lo, hi1, hi);
      if (tin && tb < len) {
        // a standing seam: a small ridge where two sheets meet
        const sc = shade(col, 0.9);
        const k = 0.035 / len;
        const b0 = v(_a0, b - k, 0.012, sc);
        const t0 = v(_a0, b, 0.05, shade(sc, 1.12));
        const c0 = v(_a0, b + k, 0.012, shade(sc, 0.7));
        const b1 = v(_a1, b - k, 0, sc);
        const t1 = v(_a1, b, 0.038, shade(sc, 1.12));
        const c1 = v(_a1, b + k, 0, shade(sc, 0.7));
        m.tri(b0, t0, t1);
        m.tri(b0, t1, b1);
        m.tri(t0, c0, c1);
        m.tri(t0, c1, t1);
      }
    }
  }
  if (underside) {
    _a0.set(o[0], o[1], o[2]);
    _a1.copy(_a0).add(_s);
    const dk = shade(col, 0.5);
    const u0 = v(_a0, 0, -0.01, dk);
    const u1 = v(_a0, 1, -0.01, dk);
    const u2 = v(_a1, 1, -0.01, shade(dk, 0.8));
    const u3 = v(_a1, 0, -0.01, shade(dk, 0.8));
    m.tri(u0, u2, u1);
    m.tri(u0, u3, u2);
  }
  if (!tin) m.grainPop();
}

// ------------------------------------------------------------------ masonry

/**
 * A box that is a block of stone, adobe or plastered wall (same arguments and
 * triangle count as `m.box`): the top takes the light, the underside is dark,
 * each upright face has its own tone and is darker toward its foot, where
 * the damp and the dust are.
 */
function mbox_(m: MeshBuilder, x: number, y: number, z: number, w: number, h: number, d: number, col: Col, gloss = 0): void {
  const hf = [w / 2, h / 2, d / 2];
  const base = shade(col, 0.94 + 0.12 * pickAt(x, y, z, w + d));
  const foot = h > 1.6 ? 0.74 : 0.8;
  const c = [x, y, z];
  for (let i = 0; i < 3; i++) {
    for (const s of [-1, 1]) {
      const j = s > 0 ? (i + 1) % 3 : (i + 2) % 3;
      const k = s > 0 ? (i + 2) % 3 : (i + 1) % 3;
      const tn = i === 1 ? (s > 0 ? 1.1 : 0.58) : FACE_TONE[i]![s > 0 ? 1 : 0]! + 0.05;
      const at = (sj: number, sk: number): V3 => {
        const p: V3 = [c[0]!, c[1]!, c[2]!];
        p[i] = p[i]! + s * hf[i]!;
        p[j] = p[j]! + sj * hf[j]!;
        p[k] = p[k]! + sk * hf[k]!;
        return p;
      };
      const g = (sj: number, sk: number): Col => {
        const sy = i === 1 ? 0 : j === 1 ? sj : sk;
        return shade(base, tn * (sy < 0 ? foot : sy > 0 ? 1.05 : 1));
      };
      quad(m, at(-1, -1), at(1, -1), at(1, 1), at(-1, 1), g(-1, -1), g(1, -1), g(1, 1), g(-1, 1), gloss);
    }
  }
}

export interface PlasterOpts {
  plaster: Col;
  /** The adobe brick (or stone) under the plaster. */
  brick: Col;
  /** What has soaked into the foot of the wall (default a red earth). */
  stain?: Col;
  seed?: number;
  /** The top of this face is the wall's broken crest: the plaster has let go below it. */
  crest?: boolean;
  /** How much plaster has fallen, 0 (a kept wall) to 1 (a ruin). */
  bare?: number;
  /** Course height of the brick. */
  course?: number;
  /** How far the plaster stands off the brick. */
  proud?: number;
  /** How high the stain climbs. */
  stainH?: number;
}

/**
 * One face of a plastered wall over x0..x1, y0..y1 at depth z, facing +z
 * (s = 1) or -z (s = -1): a skin of plaster stained at its foot, cracked here
 * and there, fallen away under a broken crest and in patches to show the
 * courses of brick behind, each course lit along its top and dark in its joint.
 */
function plasterFace_(m: MeshBuilder, x0: number, x1: number, y0: number, y1: number, z: number, s: 1 | -1, o: PlasterOpts): void {
  if (y1 - y0 < 0.04 || x1 - x0 < 0.04) return;
  const seed = o.seed ?? 1;
  const n = Math.max(1, Math.round((x1 - x0) / 0.42));
  const cw = (x1 - x0) / n;
  const proud = o.proud ?? 0.035;
  const ch = o.course ?? 0.2;
  const bare = o.bare ?? 0.4;
  const stain = o.stain ?? 0x7a3c28;
  const zp = z + s * proud;
  const q = (xa: number, xb: number, ya: number, yb: number, zz: number, lo: Col, hi: Col): void => {
    if (yb - ya < 0.01) return;
    if (s > 0) quad(m, [xa, ya, zz], [xb, ya, zz], [xb, yb, zz], [xa, yb, zz], lo, lo, hi, hi);
    else quad(m, [xb, ya, zz], [xa, ya, zz], [xa, yb, zz], [xb, yb, zz], lo, lo, hi, hi);
  };
  // the edge of the plaster where it stops: seen from above (up) or from below
  const lip = (xa: number, xb: number, y: number, up: boolean, col: Col): void => {
    if (up === s > 0) quad(m, [xa, y, zp], [xb, y, zp], [xb, y, z], [xa, y, z], col);
    else quad(m, [xb, y, zp], [xa, y, zp], [xa, y, z], [xb, y, z], col);
  };
  for (let i = 0; i < n; i++) {
    const xa = x0 + i * cw;
    const xb = xa + cw;
    const key = Math.round(xa * 9.7) + seed * 57 + (s > 0 ? 0 : 331);
    const r = (k: number): number => hash1(key * 13 + k * 101);
    // a patch is shared by a few strips side by side, so it reads as one fall of plaster
    const pk = Math.floor((xa + seed * 3.3) / 1.3) + seed * 91 + (s > 0 ? 0 : 17);
    const rp = (k: number): number => hash1(pk * 29 + k * 211);
    const tone = 0.97 + 0.06 * Math.sin(xa * 0.9 + seed * 1.7) + 0.03 * (r(1) - 0.5);
    const P = shade(o.plaster, tone);
    const pTop = Math.max(y0, o.crest ? y1 - bare * (0.15 + 1.6 * r(2) * r(2)) : y1);
    let ha = pTop;
    let hb = pTop;
    if (rp(1) < bare * 0.9 && pTop - y0 > 1.7) {
      const yc = y0 + 0.9 + rp(2) * (pTop - y0 - 1.5);
      const hh = 0.18 + 0.4 * rp(3) * (0.5 + r(3));
      ha = Math.max(y0 + 0.5, yc - hh);
      hb = Math.min(pTop - 0.15, yc + hh);
      if (hb - ha < 0.12) ha = hb = pTop;
    }
    const brick = (ya: number, yb: number): void => {
      for (let c = Math.floor(ya / ch + 1e-6); c * ch < yb - 0.01; c++) {
        const a = Math.max(ya, c * ch);
        const b = Math.min(yb, (c + 1) * ch);
        const rb = hash1(key * 7 + c * 53 + (c % 2) * 17);
        const bk = rb > 0.9 ? shade(mixCol(o.brick, stain, 0.3), 0.9) : shade(o.brick, 0.84 + 0.16 * rb);
        q(xa, xb, a, b, z, shade(bk, 0.66), shade(bk, 1.0));
      }
    };
    const skin = (ya: number, yb: number, foot: boolean): void => {
      let a = ya;
      if (foot) {
        const yS = Math.min(yb, ya + (o.stainH ?? 1.0) * (0.75 + 0.5 * r(6)));
        q(xa, xb, ya, yS, zp, shade(mixCol(P, stain, 0.74), 0.78), mixCol(P, stain, 0.08));
        a = yS;
      }
      q(xa, xb, a, yb, zp, shade(P, 0.97), shade(P, 1.07));
      // a crack up the plaster
      if (yb - a > 1.1 && r(7) > 0.6) {
        const dk = shade(P, 0.5);
        const px = [xa + cw * (0.2 + 0.6 * r(8)), xa + cw * (0.2 + 0.6 * r(9)), xa + cw * (0.2 + 0.6 * r(10))];
        const py = [a + 0.15, a + (yb - a) * (0.35 + 0.3 * r(11)), yb - 0.12];
        const zc = zp + s * 0.004;
        for (let k = 0; k < 2; k++) {
          const w = 0.022;
          if (s > 0) quad(m, [px[k]! - w, py[k]!, zc], [px[k]! + w, py[k]!, zc], [px[k + 1]! + w, py[k + 1]!, zc], [px[k + 1]! - w, py[k + 1]!, zc], dk);
          else quad(m, [px[k]! + w, py[k]!, zc], [px[k]! - w, py[k]!, zc], [px[k + 1]! - w, py[k + 1]!, zc], [px[k + 1]! + w, py[k + 1]!, zc], dk);
        }
      }
    };
    skin(y0, ha, true);
    if (hb > ha) {
      lip(xa, xb, ha, true, shade(P, 1.12));
      brick(ha, hb);
      lip(xa, xb, hb, false, shade(P, 0.5));
      skin(hb, pTop, false);
    }
    if (pTop < y1 - 0.01) {
      if (pTop > y0 + 0.01) lip(xa, xb, pTop, true, shade(P, 1.12));
      brick(pTop, y1);
    }
  }
}

export { add as addV };

export { mixCol, shade };

// ------------------------------------------------------------------ what it is made of
// Each of these lays its own vertices, so each says what they are for the surface the material
// draws on them (see `built` in src/base/mat.ts): timber with its grain along the piece, or masonry.

/** Boards side by side over the parallelogram o, o+u, o+v, each running along v. */
export function planks(m: MeshBuilder, o: V3, u: V3, v: V3, col: Col, seed = 1, opts: PlankOpts = {}): void {
  m.grainPush(1, v[0], v[1], v[2]);
  planks_(m, o, u, v, col, seed, opts);
  m.grainPop();
}

/** A sawn timber from a to b, w across and h up. */
export function baulk(m: MeshBuilder, a: V3, b: V3, w: number, h: number, col: Col, o: BaulkOpts = {}): void {
  m.grainPush(1, b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  baulk_(m, a, b, w, h, col, o);
  m.grainPop();
}

/** A ring of upright staves (a barrel, a tank, a tub). */
export function staves(m: MeshBuilder, x: number, z: number, y0: number, y1: number, r0: number, r1: number, n: number, col: Col, seed = 1, o: StaveOpts = {}): void {
  m.grainPush(1, 0, 1, 0);
  staves_(m, x, z, y0, y1, r0, r1, n, col, seed, o);
  m.grainPop();
}

/** A box that is a piece of timber (with gloss it is iron and has no grain). */
export function tbox(m: MeshBuilder, x: number, y: number, z: number, w: number, h: number, d: number, col: Col, gloss = 0): void {
  if (gloss > 0) {
    tbox_(m, x, y, z, w, h, d, col, gloss);
    return;
  }
  const L = w >= h && w >= d ? 0 : d >= h ? 2 : 1;
  m.grainPush(1, L === 0 ? 1 : 0, L === 1 ? 1 : 0, L === 2 ? 1 : 0);
  tbox_(m, x, y, z, w, h, d, col, gloss);
  m.grainPop();
}

/** A box that is a block of stone, adobe or plastered wall. */
export function mbox(m: MeshBuilder, x: number, y: number, z: number, w: number, h: number, d: number, col: Col, gloss = 0): void {
  m.grainPush(2);
  mbox_(m, x, y, z, w, h, d, col, gloss);
  m.grainPop();
}

/** One face of a plastered wall. */
export function plasterFace(m: MeshBuilder, x0: number, x1: number, y0: number, y1: number, z: number, s: 1 | -1, o: PlasterOpts): void {
  m.grainPush(2);
  plasterFace_(m, x0, x1, y0, y1, z, s, o);
  m.grainPop();
}

// ------------------------------------------------------------------ the lathe

/** A flat many-sided face, counter-clockwise seen from its front, a colour to each corner. */
export function face(m: MeshBuilder, pts: V3[], cols: Col[] | Col): void {
  const one = !Array.isArray(cols) || typeof cols[0] === 'number';
  const ids = pts.map((p, i) => m.vert(p[0], p[1], p[2], one ? (cols as Col) : (cols as Col[])[i]!, 0));
  for (let i = 1; i < ids.length - 1; i++) m.tri(ids[0]!, ids[i]!, ids[i + 1]!);
}

/** One ring of a turned piece: radius, height, and its colour where it is not the piece's. */
export type Turn = readonly [r: number, y: number, col?: Col];

/** A piece off the lathe: rings from the foot up, `n` sides, closed at the top and (for its shadow) the bottom. `inward`: seen from inside, a shade. */
export function turned(m: MeshBuilder, rings: readonly Turn[], n: number, col: Col, gloss = 0, inward = false, lids = 3): void {
  const P = (k: number, i: number): V3 => {
    const a = (k / n) * Math.PI * 2;
    return [Math.sin(a) * rings[i]![0], rings[i]![1], Math.cos(a) * rings[i]![0]];
  };
  const c = (i: number, k: number): Col => shade(rings[i]![2] ?? col, k);
  for (let i = 0; i < rings.length - 1; i++)
    for (let k = 0; k < n; k++) {
      if (inward) quad(m, P(k + 1, i), P(k, i), P(k, i + 1), P(k + 1, i + 1), c(i, 1), c(i, 1), c(i + 1, 1), c(i + 1, 1), gloss);
      else quad(m, P(k, i), P(k + 1, i), P(k + 1, i + 1), P(k, i + 1), c(i, 1), c(i, 1), c(i + 1, 1), c(i + 1, 1), gloss);
    }
  if (inward) return;
  const last = rings.length - 1;
  const idx = Array.from({ length: n }, (_, k) => k);
  if (lids & 1 && rings[last]![0] > 0.004) face(m, idx.map((k) => P(k, last)), c(last, 1.04));
  if (lids & 2 && rings[0]![0] > 0.004) face(m, idx.map((k) => P(-k, 0)), c(0, 0.6));
}
