import * as THREE from 'three';

/**
 * The yard's sign lettering: one family of drawn capitals, a condensed grotesque with round bowls
 * and flat-cut strokes, the kind a foundry casts in brass or a signwriter cuts from a stencil.
 * Every word on a wall, a board or a plate in the zone is set in it (docs/LOOK.md, "Words").
 *
 * A letter is a handful of strokes, straight or curved, of one weight. Each letter is built once as
 * a small solid (front, back and walls) one unit tall and one unit deep, and `props.ts` places it.
 * Nothing here is a font file: the outlines are the numbers below.
 */

/** half the stroke weight, in cap heights */
const H = 0.085;
/** centre lines of the top and bottom bars */
const T = 1 - H, B = H;

/** `l`: straight stroke x1 y1 x2 y2. `a`: curved stroke cx cy rx ry from-degrees to-degrees (counter-clockwise). */
type Stroke = ['l', number, number, number, number] | ['a', number, number, number, number, number, number];
interface Glyph { w: number; s: Stroke[] }

const stem: Stroke = ['l', H, 0, H, 1];
const P_: Stroke[] = [stem, ['l', 0, T, 0.4, T], ['l', 0, 0.47, 0.4, 0.47], ['a', 0.4, 0.6925, 0.215, 0.2225, -90, 90]];
const O_: Stroke = ['a', 0.44, 0.5, 0.355, 0.415, 0, 360];

const GLYPHS: Record<string, Glyph> = {
  A: { w: 0.84, s: [['l', 0.1, 0, 0.42, 1], ['l', 0.74, 0, 0.42, 1], ['l', 0.22, 0.3, 0.62, 0.3]] },
  B: { w: 0.72, s: [stem, ['l', 0, T, 0.4, T], ['l', 0, 0.52, 0.42, 0.52], ['l', 0, B, 0.42, B], ['a', 0.4, 0.7175, 0.2, 0.1975, -90, 90], ['a', 0.42, 0.3025, 0.215, 0.2175, -90, 90]] },
  C: { w: 0.78, s: [['a', 0.44, 0.5, 0.355, 0.415, 40, 320]] },
  D: { w: 0.8, s: [stem, ['l', 0, T, 0.36, T], ['l', 0, B, 0.36, B], ['a', 0.36, 0.5, 0.355, 0.415, -90, 90]] },
  E: { w: 0.64, s: [stem, ['l', 0, T, 0.64, T], ['l', 0, 0.5, 0.54, 0.5], ['l', 0, B, 0.64, B]] },
  F: { w: 0.62, s: [stem, ['l', 0, T, 0.62, T], ['l', 0, 0.5, 0.52, 0.5]] },
  G: { w: 0.84, s: [['a', 0.44, 0.5, 0.355, 0.415, 38, 322], ['l', 0.755, 0.2, 0.755, 0.5], ['l', 0.46, 0.46, 0.84, 0.46]] },
  H: { w: 0.78, s: [stem, ['l', 0.78 - H, 0, 0.78 - H, 1], ['l', 0, 0.5, 0.78, 0.5]] },
  I: { w: 0.17, s: [stem] },
  J: { w: 0.56, s: [['l', 0.56 - H, 0.3, 0.56 - H, 1], ['a', 0.28, 0.3, 0.195, 0.215, 180, 360]] },
  K: { w: 0.75, s: [stem, ['l', 0.64, 1, 0.17, 0.42], ['l', 0.3, 0.56, 0.64, 0]] },
  L: { w: 0.6, s: [stem, ['l', 0, B, 0.6, B]] },
  M: { w: 0.98, s: [stem, ['l', 0.98 - H, 0, 0.98 - H, 1], ['l', 0.13, 1, 0.49, 0.2], ['l', 0.85, 1, 0.49, 0.2]] },
  N: { w: 0.8, s: [stem, ['l', 0.8 - H, 0, 0.8 - H, 1], ['l', 0.11, 1, 0.69, 0]] },
  O: { w: 0.88, s: [O_] },
  P: { w: 0.7, s: P_ },
  Q: { w: 0.88, s: [O_, ['l', 0.52, 0.26, 0.78, -0.04]] },
  R: { w: 0.73, s: [...P_, ['l', 0.38, 0.47, 0.63, 0]] },
  S: { w: 0.68, s: [['a', 0.34, 0.7075, 0.255, 0.2075, 25, 270], ['a', 0.34, 0.2925, 0.255, 0.2075, -155, 90]] },
  T: { w: 0.7, s: [['l', 0, T, 0.7, T], ['l', 0.35, 0, 0.35, 1]] },
  U: { w: 0.78, s: [['l', H, 0.36, H, 1], ['l', 0.78 - H, 0.36, 0.78 - H, 1], ['a', 0.39, 0.36, 0.305, 0.275, 180, 360]] },
  V: { w: 0.8, s: [['l', 0.1, 1, 0.4, 0], ['l', 0.7, 1, 0.4, 0]] },
  W: { w: 1.12, s: [['l', 0.1, 1, 0.31, 0], ['l', 0.31, 0, 0.56, 0.85], ['l', 0.56, 0.85, 0.81, 0], ['l', 0.81, 0, 1.02, 1]] },
  X: { w: 0.76, s: [['l', 0.11, 1, 0.65, 0], ['l', 0.65, 1, 0.11, 0]] },
  Y: { w: 0.76, s: [['l', 0.1, 1, 0.38, 0.46], ['l', 0.66, 1, 0.38, 0.46], ['l', 0.38, 0, 0.38, 0.5]] },
  Z: { w: 0.7, s: [['l', 0, T, 0.7, T], ['l', 0, B, 0.7, B], ['l', 0.59, 0.83, 0.11, 0.17]] },
  '0': { w: 0.7, s: [['a', 0.35, 0.5, 0.265, 0.415, 0, 360]] },
  '1': { w: 0.47, s: [['l', 0.3, 0, 0.3, 1], ['l', 0.1, 0.75, 0.255, T]] },
  '2': { w: 0.7, s: [['a', 0.35, 0.69, 0.265, 0.225, -35, 165], ['l', 0.56, 0.57, 0.1, 0.14], ['l', 0, B, 0.7, B]] },
  '3': { w: 0.68, s: [['a', 0.33, 0.7075, 0.24, 0.2075, -90, 150], ['a', 0.33, 0.2925, 0.265, 0.2075, -150, 90]] },
  '4': { w: 0.74, s: [['l', 0.54, 0, 0.54, 1], ['l', 0.5, 1, 0.1, 0.36], ['l', 0, 0.31, 0.74, 0.31]] },
  '5': { w: 0.68, s: [['l', 0.05, T, 0.62, T], ['l', 0.135, 0.5, 0.135, 1], ['a', 0.33, 0.31, 0.265, 0.225, -150, 125]] },
  '6': { w: 0.7, s: [['a', 0.35, 0.3, 0.265, 0.215, 0, 360], ['a', 0.435, 0.5, 0.35, 0.415, 65, 180], ['l', H, 0.3, H, 0.5]] },
  '7': { w: 0.68, s: [['l', 0, T, 0.68, T], ['l', 0.585, 0.86, 0.23, 0]] },
  '8': { w: 0.7, s: [['a', 0.35, 0.715, 0.225, 0.2, 0, 360], ['a', 0.35, 0.2975, 0.265, 0.2125, 0, 360]] },
  '9': { w: 0.7, s: [['a', 0.35, 0.7, 0.265, 0.215, 0, 360], ['a', 0.265, 0.5, 0.35, 0.415, 245, 360], ['l', 0.7 - H, 0.5, 0.7 - H, 0.7]] },
  ' ': { w: 0.3, s: [] },
  '!': { w: 0.17, s: [['l', H, 0.32, H, 1], ['l', H, 0, H, 0.17]] },
  '.': { w: 0.17, s: [['l', H, 0, H, 0.17]] },
  ',': { w: 0.17, s: [['l', H, -0.12, H, 0.17]] },
  ':': { w: 0.17, s: [['l', H, 0, H, 0.17], ['l', H, 0.5, H, 0.67]] },
  "'": { w: 0.17, s: [['l', H, 0.72, H, 1]] },
  '-': { w: 0.44, s: [['l', 0, 0.48, 0.44, 0.48]] },
  '+': { w: 0.52, s: [['l', 0, 0.48, 0.52, 0.48], ['l', 0.26, 0.22, 0.26, 0.74]] },
  '/': { w: 0.5, s: [['l', 0.09, 0, 0.41, 1]] },
  '>': { w: 0.56, s: [['l', 0.03, 0.86, 0.53, 0.5], ['l', 0.53, 0.5, 0.03, 0.14]] },
  '<': { w: 0.56, s: [['l', 0.53, 0.86, 0.03, 0.5], ['l', 0.03, 0.5, 0.53, 0.14]] },
};

/** space between letters, in cap heights */
export const TRACK = 0.13;

class Solid {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; idx: number[] = [];
  private v(x: number, y: number, z: number, nx: number, ny: number, nz: number) {
    this.pos.push(x, y, z); this.nor.push(nx, ny, nz); this.uv.push(x, y);
    return this.pos.length / 3 - 1;
  }
  /** a flat face in the plane z, counter-clockwise from the front */
  face(pts: number[][], z: number) {
    const n = z > 0 ? 1 : -1, i0 = pts.map((p) => this.v(p[0], p[1], z, 0, 0, n));
    for (let i = 1; i < pts.length - 1; i++) {
      if (n > 0) this.idx.push(i0[0], i0[i], i0[i + 1]); else this.idx.push(i0[0], i0[i + 1], i0[i]);
    }
  }
  /** a wall from p to q, its normals np and nq pointing out of the letter */
  wall(p: number[], q: number[], np: number[], nq: number[]) {
    const a = this.v(p[0], p[1], -0.5, np[0], np[1], 0), b = this.v(q[0], q[1], -0.5, nq[0], nq[1], 0);
    const c = this.v(q[0], q[1], 0.5, nq[0], nq[1], 0), d = this.v(p[0], p[1], 0.5, np[0], np[1], 0);
    const out = (q[1] - p[1]) * (np[0] + nq[0]) - (q[0] - p[0]) * (np[1] + nq[1]) >= 0;
    if (out) this.idx.push(a, b, c, a, c, d); else this.idx.push(a, c, b, a, d, c);
  }
  line(x1: number, y1: number, x2: number, y2: number) {
    const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy);
    let pts: number[][];
    if (Math.abs(dy) >= Math.abs(dx)) {
      const hw = H * len / Math.abs(dy);
      pts = [[x1 - hw, y1], [x1 + hw, y1], [x2 + hw, y2], [x2 - hw, y2]];
    } else {
      const hv = H * len / Math.abs(dx);
      pts = [[x1, y1 - hv], [x1, y1 + hv], [x2, y2 + hv], [x2, y2 - hv]];
    }
    let area = 0;
    for (let i = 0; i < 4; i++) { const p = pts[i], q = pts[(i + 1) % 4]; area += p[0] * q[1] - q[0] * p[1]; }
    if (area < 0) pts.reverse();
    this.face(pts, 0.5); this.face(pts, -0.5);
    for (let i = 0; i < 4; i++) {
      const p = pts[i], q = pts[(i + 1) % 4], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      const n = [(q[1] - p[1]) / l, -(q[0] - p[0]) / l];
      this.wall(p, q, n, n);
    }
  }
  arc(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number) {
    const span = a1 - a0, full = span >= 359.9, n = Math.max(3, Math.ceil(span / 20));
    const O: number[][] = [], I: number[][] = [], N: number[][] = [];
    for (let i = 0; i <= n; i++) {
      const a = (a0 + span * i / n) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
      O.push([cx + (rx + H) * c, cy + (ry + H) * s]); I.push([cx + (rx - H) * c, cy + (ry - H) * s]);
      const l = Math.hypot(c / rx, s / ry);
      N.push([c / rx / l, s / ry / l]);
    }
    for (let i = 0; i < n; i++) {
      const q = [O[i], O[i + 1], I[i + 1], I[i]];
      this.face(q, 0.5); this.face(q, -0.5);
      this.wall(O[i], O[i + 1], N[i], N[i + 1]);
      this.wall(I[i], I[i + 1], [-N[i][0], -N[i][1]], [-N[i + 1][0], -N[i + 1][1]]);
    }
    if (!full) {
      // flat ends, facing back along the curve at its start and on along it at its end
      const t0 = [N[0][1], -N[0][0]], t1 = [-N[n][1], N[n][0]];
      this.wall(O[0], I[0], t0, t0); this.wall(O[n], I[n], t1, t1);
    }
  }
}

const built = new Map<string, { geo: THREE.BufferGeometry | null; w: number } | null>();

/**
 * The solid for one character: one unit tall on the baseline y = 0, one unit deep and centred in z,
 * its left edge at x = 0. `w` is its width. Null when the family has no such character.
 */
export function letter(ch: string): { geo: THREE.BufferGeometry | null; w: number } | null {
  let hit = built.get(ch);
  if (hit !== undefined) return hit;
  const g = GLYPHS[ch];
  if (!g) hit = null;
  else if (!g.s.length) hit = { geo: null, w: g.w };
  else {
    const s = new Solid();
    for (const k of g.s) { if (k[0] === 'l') s.line(k[1], k[2], k[3], k[4]); else s.arc(k[1], k[2], k[3], k[4], k[5], k[6]); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(s.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(s.nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(s.uv, 2));
    geo.setIndex(s.idx);
    hit = { geo, w: g.w };
  }
  built.set(ch, hit);
  return hit;
}
