// Procedural tree models: bark tubes + bough cards cut from the baked foliage atlas.
import * as THREE from 'three';
import { mulberry32, lerp, noise2 } from '../core/noise.ts';

export class Geo {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; wind: number[] = []; idx: number[] = [];
  outline: number[] = [];
  get count(): number { return this.pos.length / 3; }
  v(p: THREE.Vector3, n: THREE.Vector3, u: number, v: number, r: number, g: number, b: number, w: number): number {
    this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.uv.push(u, v); this.col.push(r, g, b); this.wind.push(w);
    this.outline.push(p.x, p.y, p.z);
    return this.count - 1;
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.uv), 2));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.col), 3));
    g.setAttribute('aWind', new THREE.BufferAttribute(new Float32Array(this.wind), 1));
    g.setAttribute('outline', new THREE.BufferAttribute(new Float32Array(this.outline), 3));
    g.setIndex(this.count > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.idx), 1) : new THREE.BufferAttribute(new Uint16Array(this.idx), 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

const UP = new THREE.Vector3(0, 1, 0);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _n = new THREE.Vector3(), _p = new THREE.Vector3();

export interface TubeOpts {
  segs: number; uRep: number; vScale: number;
  /** radius multiplier by (angle, t along path) — buttresses, knots */
  shape?: (ang: number, i: number, y: number) => number;
  color?: (i: number, y: number, out: number[]) => void;
  windBase?: number; windTip?: number; cap?: boolean;
}
/** Sweeps a tube along `pts` with per-point radius. */
export function tube(g: Geo, pts: THREE.Vector3[], radii: number[], o: TubeOpts): void {
  const n = pts.length, s = o.segs;
  const start = g.count;
  let vAcc = 0;
  const col = [1, 1, 1];
  // stable frame: project a reference axis onto each ring plane
  const ref = new THREE.Vector3(1, 0, 0);
  const t0 = _a.subVectors(pts[1], pts[0]).normalize();
  if (Math.abs(t0.dot(ref)) > 0.9) ref.set(0, 0, 1);
  for (let i = 0; i < n; i++) {
    const tan = _a.subVectors(pts[Math.min(i + 1, n - 1)], pts[Math.max(i - 1, 0)]).normalize();
    const bx = _b.copy(ref).addScaledVector(tan, -ref.dot(tan)).normalize();
    const bz = _c.crossVectors(tan, bx).normalize();
    if (i > 0) vAcc += pts[i].distanceTo(pts[i - 1]);
    o.color?.(i, pts[i].y, col);
    const w = lerp(o.windBase ?? 0, o.windTip ?? 0, i / (n - 1));
    for (let k = 0; k <= s; k++) {
      const ang = (k / s) * Math.PI * 2;
      const rr = radii[i] * (o.shape ? o.shape(ang, i, pts[i].y) : 1);
      _n.copy(bx).multiplyScalar(Math.cos(ang)).addScaledVector(bz, Math.sin(ang));
      _p.copy(pts[i]).addScaledVector(_n, rr);
      g.v(_p, _n, (k / s) * o.uRep, vAcc * o.vScale, col[0], col[1], col[2], w);
    }
  }
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < s; k++) {
    const a = start + i * (s + 1) + k, b = a + 1, c = a + s + 1, d = c + 1;
    g.idx.push(a, b, c, b, d, c);
  }
  if (o.cap) {
    const tip = g.v(pts[n - 1], _a.subVectors(pts[n - 1], pts[n - 2]).normalize(), 0.5, vAcc * o.vScale, col[0] * 0.8, col[1] * 0.8, col[2] * 0.8, o.windTip ?? 0);
    const base = start + (n - 1) * (s + 1);
    for (let k = 0; k < s; k++) g.idx.push(base + k, base + k + 1, tip);
  }
}

/** Atlas cells [u0, v0, w, h] with the bough base at v0. */
export const CELL = {
  spruce: [0.004, 0.504, 0.492, 0.492], pine: [0.504, 0.504, 0.492, 0.492],
  birch: [0.004, 0.004, 0.492, 0.492],
  /** drapes: [u0, vTop, uWidth, vHeight] — branch runs along +u at the top edge, twigs hang toward -v */
  drapeA: [0.502, 0.492, 0.496, 0.236], drapeB: [0.502, 0.242, 0.496, 0.236],
} as const;

export interface DrapeOpts { cell: readonly number[]; len: number; drop: number; bend?: number; segs?: number; nrm: THREE.Vector3; tint: number[]; ao0: number; ao1: number; wind?: number; wind0?: number }
/** A hanging curtain of twigs: the top edge follows the branch from `base` along `dir`, the card hangs along `down`. */
export function drape(g: Geo, base: THREE.Vector3, dir: THREE.Vector3, down: THREE.Vector3, o: DrapeOpts): void {
  const segs = o.segs ?? 2, bend = o.bend ?? 0;
  const start = g.count;
  const [u0, vTop, cw, ch] = o.cell;
  for (let j = 0; j <= segs; j++) {
    const t = j / segs;
    _a.copy(base).addScaledVector(dir, o.len * t);
    _a.y -= bend * o.len * t * t;
    const ao = lerp(o.ao0, o.ao1, Math.sqrt(t));
    const w = lerp(o.wind0 ?? 0, o.wind ?? 1, t);
    const drop = o.drop * (1 - 0.35 * t);
    _b.copy(_a).addScaledVector(down, drop);
    g.v(_a, o.nrm, u0 + cw * t, vTop, o.tint[0] * ao, o.tint[1] * ao, o.tint[2] * ao, w * 0.7);
    g.v(_b, o.nrm, u0 + cw * t, vTop - ch, o.tint[0] * ao * 0.82, o.tint[1] * ao * 0.82, o.tint[2] * ao * 0.82, w * 1.3 + 0.25);
  }
  for (let j = 0; j < segs; j++) { const a = start + j * 2; g.idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
}

export interface CardOpts {
  cell: readonly number[]; len: number; width: number; bend?: number; segs?: number;
  nrm: THREE.Vector3; tint: number[]; ao0: number; ao1: number; wind?: number; vCrop?: number; curl?: number;
  flat?: boolean;
  /** wind at the base (a spray growing from a limb that itself sways); default 0 */
  wind0?: number;
}
/** A bent foliage card growing from `base` along `dir`, spread along `side`. */
export function card(g: Geo, base: THREE.Vector3, dir: THREE.Vector3, side: THREE.Vector3, o: CardOpts): void {
  // On the 12 m leader only, a shoulder keeps the whole alpha silhouette
  // inside the live card while keeping the tip's shader move below 2 m.
  const leader = dir === UP, giant = leader && o.len > 8;
  const segs = giant ? 2 : o.segs ?? 2, bend = o.bend ?? 0, crop = o.vCrop ?? 0;
  const start = g.count;
  const [u0, v0, cw, ch] = o.cell;
  // Twist small sprays at their free end. From below this breaks the
  // straight bottom edge while the stem remains attached to the branch.
  const twist = !o.flat && o.len < 4 && (o.cell === CELL.birch || o.cell === CELL.spruce)
    ? .39 * Math.sin(base.x * 5.3 + base.y * 2.1 + base.z + dir.x * 4.8) : 0;
  for (let j = 0; j <= segs; j++) {
    const t = j / segs;
    const ao = lerp(o.ao0, o.ao1, giant ? t : Math.sqrt(t));
    const w = lerp(o.wind0 ?? 0, o.wind ?? 1, t);
    const vv = v0 + ch * lerp(crop, 1, t);
    // slight cupping: edges droop relative to the spine
    const cup = o.flat ? 0 : (o.curl ?? 0.08) * o.width;
    const across = twist && t ? _d.copy(side).applyAxisAngle(dir, twist * t) : side;
    // (ours: three points across on flat cards too, a shoulder on a giant's leader, and beside each point its place on the outline of the picture)
    for (let k = 0; k < 3; k++) {
      const sideAt = (k - 1) * (giant && t === 1 ? 0.38 : 1);
      _b.copy(base).addScaledVector(dir, o.len * t).addScaledVector(across, sideAt * o.width * 0.5);
      _b.y -= bend * o.len * t * t + Math.abs(sideAt) * cup;
      _c.copy(o.nrm).addScaledVector(across, sideAt * 0.45).normalize();
      const i = g.v(_b, _c, u0 + cw * (0.5 + sideAt * 0.5), vv, o.tint[0] * ao, o.tint[1] * ao, o.tint[2] * ao, w * (k === 1 ? 0.8 : 1.15));
      // The baked outline, measured on boughs.webp at the room's 0.42 cut.
      // Both pine sprays use the upper 73% of the same round clump.
      let row = t, width = t === 0 ? 1 : t < 1 ? 0.9 : segs === 1 ? 0.44 : 0.14;
      if (o.cell === CELL.pine) {
        row = k === 1 ? (j ? 0.95 : 0.04) : (j ? 0.68 : 0.30);
        width = j ? 0.66 : 0.62;
      } else if (leader && t === 1) {
        if (!giant && k !== 1) row = 0.67;
        width = giant ? 0.055 : 0.77;
      }
      const x = (k - 1) * width;
      _a.copy(base).addScaledVector(dir, o.len * row).addScaledVector(across, x * o.width * 0.5);
      _a.y -= bend * o.len * row * row + Math.abs(x) * cup;
      _a.toArray(g.outline, i * 3);
    }
  }
  const stride = 3;
  for (let j = 0; j < segs; j++) for (let k = 0; k < stride - 1; k++) {
    const a = start + j * stride + k, b = a + 1, c = a + stride, d = c + 1;
    g.idx.push(a, b, c, b, d, c);
  }
}

export interface TreeModel { bark: THREE.BufferGeometry; leaf: THREE.BufferGeometry; height: number; radius: number }
const rot = (v: THREE.Vector3, axis: THREE.Vector3, a: number) => v.applyAxisAngle(axis, a);

/** Root flares on mature conifers. The last segment plunges under a sloping forest floor. */
function flares(g: Geo, seed: number): void {
  const rnd = mulberry32(seed + 992);
  for (let i = 0; i < 4; i++) {
    const az = (i + rnd() * 0.6) * 1.571, reach = 0.94 + rnd() * 0.76, hook = rnd() - 0.5;
    const p = (r: number, y: number, twist: number) => new THREE.Vector3(r * Math.sin(az + twist), y, r * Math.cos(az + twist));
    tube(g, [p(0.31, 0.86, 0), p(0.64, 0.26, 0.05), p(reach, -0.06, hook), p(reach + 0.32, -1.12, hook)],
      [0.2, 0.235, 0.114, 0.028], { segs: 4, uRep: 1, vScale: 0.7, color: (_, y, c) => {
        const shade = 0.35 + Math.max(y, 0) * 0.34;
        c[0] = shade * 0.89; c[1] = shade; c[2] = shade * 0.75;
      } });
  }
}

export function buildSpruce(seed: number, lod: number): TreeModel {
  const rnd = mulberry32(seed);
  const H = 30, R = 0.46;
  const bark = new Geo(), leaf = new Geo();
  // Mid-distance trunks share one mesh per species. Keep this centreline
  // through both detail levels. Every tree has its own rotation and size.
  const axis = mulberry32(34);
  const lean = (axis() - 0.5) * 1.2, leanZ = (axis() - 0.5) * 1.2;
  rnd(); rnd(); // preserve the authored crown sequence
  const center = (y: number, out: THREE.Vector3) => { const t = y / H; return out.set(lean * t * t, y, leanZ * t * t); };
  const rad = (y: number) => (R * Math.pow(Math.max(0, 1 - y / H), 0.85) + 0.025) * (1 + (y < 1.6 ? 0.75 * Math.pow(1 - Math.max(y, 0) / 1.6, 2) : 0));
  const ys = lod === 0 ? [-0.8, 0, 0.4, 0.9, 1.6, 3.5, 7, 11, 15, 19, 23, 26.5, 29, 30] : [-0.8, 0.3, 1.6, 8, 16, 24, 30];
  tube(bark, ys.map((y) => center(y, new THREE.Vector3())), ys.map(rad), {
    segs: lod === 0 ? 9 : 5, uRep: 2, vScale: 1 / 1.5, cap: true, windTip: 1,
    shape: (a, _i, y) => (y < 1.2 ? 1 + 0.13 * Math.sin(a * 4 + (lod ? 34 : seed)) * (1 - Math.max(y, 0) / 1.2) : 1),
    color: (_i, y, c) => { const d = 0.72 + 0.28 * Math.min(1, y / 6); c[0] = d; c[1] = d * 0.98; c[2] = d * 0.94; },
  });
  const crown0 = H * (0.2 + rnd() * 0.12);
  const tint = [0.5 + rnd() * 0.06, 0.6 + rnd() * 0.06, 0.44];
  const base = new THREE.Vector3(), radial = new THREE.Vector3(), tang = new THREE.Vector3(), dir = new THREE.Vector3(), side = new THREE.Vector3(), nrm = new THREE.Vector3();
  if (lod === 0) {
    flares(bark, seed);
    // dead stubs below the crown
    for (let i = 0; i < 9; i++) {
      const y = lerp(2.5, crown0, rnd()), az = rnd() * 6.283, L = 0.15 + rnd() ** 2 * 1.45;
      center(y, base); radial.set(Math.sin(az), -0.15 - rnd() * 0.25, Math.cos(az)).normalize();
      const p0 = base.clone().addScaledVector(radial, rad(y) * 0.6), p1 = base.clone().addScaledVector(radial, rad(y) + L);
      const mid = p0.clone().lerp(p1, 0.58);
      mid.y += Math.sin(i*7.32)*L*.13;
      tube(bark, [p0, mid, p1], [0.07, 0.034, 0.013], { segs: 3, uRep: 1, vScale: 0.5, color: (_i, _y, c) => { c[0] = 0.55; c[1] = 0.52; c[2] = 0.5; } });
      if (L>.8) tube(bark,[mid,mid.clone().addScaledVector(radial,.28).add(new THREE.Vector3(.11,.21,-.05))],[.024,.007],{segs:3,uRep:1,vScale:.5});
    }
  }
  const spacing = lod === 0 ? 1.046 : 2.04;
  const down = new THREE.Vector3();
  const tan = new THREE.Vector3(), org = new THREE.Vector3(), sd = new THREE.Vector3(), q0 = new THREE.Vector3(), q1 = new THREE.Vector3();
  // A bough as it grows, never one flat card: a thin limb that sags and lifts again at its tip; sprays of
  // twigs in pairs along it, each rolled and drooped its own way; a spray at the tip; and curtains of twigs
  // hanging under the limb. Dark at the trunk, light at the tips.
  const bough = (L: number, bend: number, shade: number, tn: number[], k: number): void => {
    const P = (u: number, out: THREE.Vector3): THREE.Vector3 => { out.copy(base).addScaledVector(dir, L * u); out.y += L * bend * (-1.5 * u * u + 0.9 * u * u * u * u); return out; };
    const T = (u: number): THREE.Vector3 => tan.copy(P(Math.min(1, u + 0.06), q1)).sub(P(Math.max(0, u - 0.06), q0)).normalize();
    const pairs = lod === 0 ? (L > 3.2 ? 5 : L > 2 ? 4 : L > 1.3 ? 3 : 2) : 2;
    for (let i = 0; i < pairs; i++) {
      const u = 0.14 + 0.72 * ((i + 0.3 + 0.4 * rnd()) / pairs);
      for (let sgn = -1; sgn <= 1; sgn += 2) {
        P(u + (rnd() - 0.5) * 0.04, org); T(u);
        const a = 0.82 + rnd() * 0.36, len = Math.max(0.45, L * lerp(0.5, 0.26, u) * (0.85 + rnd() * 0.3) * (lod === 0 ? 1 : 1.3));
        down.copy(tan).multiplyScalar(Math.cos(a)).addScaledVector(tang, sgn * Math.sin(a)); down.y -= 0.16 + rnd() * 0.22; down.normalize();
        sd.crossVectors(down, UP); if (sd.lengthSq() < 0.01) sd.copy(radial); sd.normalize(); rot(sd, down, (rnd() - 0.5) * 0.9 - sgn * 0.22);
        nrm.copy(UP).multiplyScalar(0.8).addScaledVector(radial, 0.5).addScaledVector(tang, sgn * 0.3).normalize();
        card(leaf, org, down, sd, { cell: CELL.spruce, len, width: len * 0.8, bend: 0.22, segs: 1, nrm, tint: tn, ao0: shade * lerp(0.36, 0.84, u), ao1: shade * lerp(0.84, 1.24, u), wind0: u * 0.8, wind: u + 0.3, curl: 0.14 });
      }
    }
    // the tip
    P(0.78, org); T(0.9); sd.crossVectors(tan, UP).normalize(); rot(sd, tan, (rnd() - 0.5) * 0.5);
    nrm.copy(UP).multiplyScalar(0.8).addScaledVector(radial, 0.6).normalize();
    card(leaf, org, tan, sd, { cell: CELL.spruce, len: L * 0.36 + 0.25, width: L * 0.3 + 0.2, bend: 0.1, segs: 1, nrm, tint: tn, ao0: shade * 0.8, ao1: shade * 1.08, wind0: 0.7, wind: 1.25, curl: 0.12 });
    // curtains under the limb (seen from the side)
    const hangs = lod === 0 ? 2 : 1;
    for (let h = 0; h < hangs; h++) {
      const u0 = hangs === 2 ? (h === 0 ? 0.1 : 0.5) : 0.14, u1 = hangs === 2 ? (h === 0 ? 0.6 : 0.98) : 0.96;
      P(u0, org); P(u1, q1); tan.copy(q1).sub(org); const len = tan.length(); tan.multiplyScalar(1 / len);
      down.set(tang.x * (rnd() - 0.5) * 0.5, -1, tang.z * (rnd() - 0.5) * 0.5).normalize();
      nrm.copy(radial).multiplyScalar(0.55).addScaledVector(UP, 0.45).addScaledVector(tang, (k + h) % 2 ? 0.5 : -0.5).normalize();
      drape(leaf, org, tan, down, { cell: (k + h) % 2 ? CELL.drapeA : CELL.drapeB, len, drop: L * lerp(0.3, 0.2, u0) + 0.2, bend: 0, segs: lod === 0 ? 2 : 1, nrm, tint: tn, ao0: shade * lerp(0.22, 0.4, u0), ao1: shade * lerp(0.4, 0.62, u1), wind0: u0 * 0.8, wind: u1 });
    }
    // the limb itself
    if (lod === 0 && L > 1.5) {
      const r0 = Math.min(0.055, 0.012 * L + 0.012);
      tube(bark, [P(0, new THREE.Vector3()), P(0.35, new THREE.Vector3()), P(0.7, new THREE.Vector3()), P(0.97, new THREE.Vector3())], [r0, r0 * 0.62, r0 * 0.36, 0.006], { segs: 3, uRep: 1, vScale: 0.5, windBase: 0, windTip: 0.9, color: (_i, _y, c) => { c[0] = 0.5; c[1] = 0.46; c[2] = 0.42; } });
    }
  };
  let wo = rnd() * 6.283;
  for (let y = crown0; y < H - 1.6; y += spacing * (0.66 + rnd() * 0.69)) {
    const t = (y - crown0) / (H - crown0);
    const count = lod === 0 ? (t < 0.7 ? 5 : 4) : 3;
    wo += 0.7 + rnd();
    for (let k = 0; k < count; k++) {
      const az = wo + (k / count) * 6.283 + (rnd() - 0.5) * 0.6;
      const exposure = 0.95 + (1 - t) * 0.23 * Math.sin(az + seed + t * 3);
      const L = lerp(5.4, 1.0, Math.pow(t, 0.8)) * exposure * (0.71 + rnd() * 0.6) * (lod === 0 ? 1 : 1.15);
      const el = lerp(-0.25, 0.42, t) + (rnd() - 0.5) * 0.49;
      radial.set(Math.sin(az), 0, Math.cos(az));
      tang.crossVectors(UP, radial);
      dir.copy(radial).multiplyScalar(Math.cos(el)).addScaledVector(UP, Math.sin(el));
      center(y + Math.sin(az * 3 + y) * 0.32, base).addScaledVector(radial, rad(y) * 0.3);
      const shade = lerp(0.42, 1.0, Math.pow(t, 0.8)) * (0.85 + rnd() * 0.3);
      const tn = [tint[0] * (0.9 + rnd() * 0.2), tint[1] * (0.9 + rnd() * 0.2), tint[2]];
      const bend = 0.14 + 0.2 * (1 - t);
      bough(L, bend, shade, tn, k);
    }
  }
  // leader
  for (let k = 0; k < 2; k++) {
    center(H - 3.4, base);
    side.set(Math.cos(k * 1.57 + seed), 0, Math.sin(k * 1.57 + seed));
    nrm.crossVectors(side, UP).normalize().addScaledVector(UP, 0.5).normalize();
    card(leaf, base, UP, side, { cell: CELL.spruce, len: 4.2, width: 2.4, segs: 1, nrm, tint, ao0: 0.8, ao1: 1.05, wind: 1.2 });
  }
  return { bark: bark.build(), leaf: leaf.build(), height: H, radius: R };
}

export function buildPine(seed: number, lod: number): TreeModel {
  const rnd = mulberry32(seed);
  const H = 27, R = 0.4;
  const bark = new Geo(), leaf = new Geo();
  if (lod === 0) flares(bark, seed);
  // Between the two crown centres so neither reaches past the lens volume.
  const sx = 0.31, sz = 0.17, ph = 0.6;
  rnd(); rnd(); rnd();
  const center = (y: number, out: THREE.Vector3) => { const t = y / H; return out.set(sx * t * t + Math.sin(t * 4 + ph) * 0.35 * t, y, sz * t * t + Math.cos(t * 3.3 + ph) * 0.35 * t); };
  const rad = (y: number) => (R * (1 - 0.74 * Math.min(1, y / H)) + 0.02) * (1 + (y < 1.4 ? 0.6 * Math.pow(1 - Math.max(y, 0) / 1.4, 2) : 0));
  const ys = lod === 0 ? [-0.8, 0, 0.4, 0.9, 1.5, 3.5, 7, 11, 15, 18.5, 21.5, 24, 26, 27] : [-0.8, 0.3, 1.5, 8, 15, 21, 27];
  const barkCol = (_i: number, y: number, c: number[]) => {
    const t = Math.min(1, Math.max(0, (y - H * 0.34) / (H * 0.22)));
    c[0] = lerp(0.78, 1.5, t); c[1] = lerp(0.74, 0.86, t); c[2] = lerp(0.72, 0.5, t);
  };
  tube(bark, ys.map((y) => center(y, new THREE.Vector3())), ys.map(rad), {
    segs: lod === 0 ? 9 : 5, uRep: 2, vScale: 1 / 1.3, cap: true, windTip: 1, color: barkCol,
    shape: (a, _i, y) => (y < 1.1 ? 1 + 0.12 * Math.sin(a * 3 + (lod ? 3 : seed)) * (1 - Math.max(y, 0) / 1.1) : 1),
  });
  const crown0 = H * (0.56 + rnd() * 0.08);
  const tint = [0.56, 0.64 + rnd() * 0.05, 0.42];
  const base = new THREE.Vector3(), radial = new THREE.Vector3(), tang = new THREE.Vector3(), dir = new THREE.Vector3(), side = new THREE.Vector3(), nrm = new THREE.Vector3(), tip = new THREE.Vector3();
  const d = new THREE.Vector3(), b2 = new THREE.Vector3(), q = new THREE.Vector3();
  const limbCol = (_j: number, _y: number, c: number[]) => { c[0] = 1.35; c[1] = 0.84; c[2] = 0.52; };
  // A mass of needles on the end of a limb or a side twig: one card lying near flat, which is what is seen
  // from under the tree, and upright cards crossed through it, which is what is seen from the side.
  const puff = (c: THREE.Vector3, out: THREE.Vector3, size: number, shade: number, ups: number, w0: number): void => {
    d.set(out.x, 0.16 + rnd() * 0.12, out.z).normalize();
    side.crossVectors(d, UP).normalize(); rot(side, d, (rnd() - 0.5) * 0.5);
    nrm.set(out.x * 0.35, 1, out.z * 0.35).normalize();
    b2.copy(c).addScaledVector(d, -size * 0.5);
    card(leaf, b2, d, side, { cell: CELL.pine, flat: lod!==0, len: size, width: size * 1.1, segs: 1, bend: 0.12, nrm, tint, ao0: 0.5 * shade, ao1: 0.88 * shade, wind0: w0, wind: w0 + 0.45, vCrop: 0.27, curl: 0.1 });
    const a0 = rnd() * Math.PI;
    for (let k = 0; k < ups; k++) {
      const an = a0 + (k / ups) * Math.PI + (rnd() - 0.5) * 0.4;
      side.set(Math.cos(an), 0, Math.sin(an));
      d.set(out.x * 0.4 + (rnd() - 0.5) * 0.3, 1, out.z * 0.4 + (rnd() - 0.5) * 0.3).normalize();
      nrm.crossVectors(side, d).normalize(); if (nrm.dot(out) < 0) nrm.negate();
      nrm.addScaledVector(UP, 0.7).normalize();
      b2.copy(c).addScaledVector(d, -size * 0.36);
      card(leaf, b2, d, side, { cell: CELL.pine, flat: lod!==0, len: size * 0.92, width: size * 1.08, segs: 1, bend: 0.03, nrm, tint, ao0: 0.48 * shade, ao1: 1.1 * shade, wind0: w0, wind: w0 + 0.55, vCrop: 0.27, curl: 0.02 });
    }
  };
  const limbs = lod === 0 ? 13 : 6;
  for (let i = 0; i < limbs; i++) {
    // Six splayed scaffold limbs hold the needle masses through the detail
    // swap. Their endpoints agree across variants sharing the same trunk.
    const scaffold = lod!==0 || (i<12 && !(i&1));
    const j = lod!==0 ? i*2 : i;
    const t = (i + rnd() * 0.8) / limbs;
    const y = scaffold ? H*(.572+j*.03) : lerp(crown0, H - 1.6, t);
    const az = scaffold ? j*2.4+.36*Math.sin(j*1.91) : i*2.4+rnd()*.8;
    const L = scaffold ? 5.85-j*.29+.48*Math.sin(j*3.7) : lerp(6.,2.2,t)*(.75+rnd()*.5);
    const el = scaffold ? .14+j*.055 : lerp(.05,.72,t)+rnd()*.2;
    radial.set(Math.sin(az), 0, Math.cos(az));
    tang.crossVectors(UP, radial);
    dir.copy(radial).multiplyScalar(Math.cos(el)).addScaledVector(UP, Math.sin(el));
    center(y, base);
    const p0 = base.clone(), p1 = base.clone().addScaledVector(dir, L * 0.5).add(new THREE.Vector3(0, -L * 0.05, 0));
    tip.copy(base).addScaledVector(dir, L).add(new THREE.Vector3(0, L * 0.14, 0));
    const branch = {segs:lod===0 ? 4:3,uRep:1,vScale:.6,color:limbCol,windBase:0,windTip:.9};
    if (lod === 0) tube(bark, [p0, p1, tip.clone()], [rad(y) * 0.5, rad(y) * 0.3, 0.03], branch);
    else tube(bark,[p0,tip.clone()],[rad(y)*.56,.036],branch);
    const shade = lerp(0.6, 1.0, t) * (0.9 + rnd() * 0.2);
    if (lod !== 0) {
      puff(tip, radial, (3.9 + rnd() * 1.2), shade, 1, 0.7);
      if (L > 3.6) puff(q.copy(p1).addScaledVector(tang, (rnd() - 0.5) * 1.9).add(new THREE.Vector3(0, 0.43, 0)), radial, 3.6 + rnd(), shade * 0.85, 1, 0.5);
      continue;
    }
    puff(tip, radial, 2.9 + rnd() * 0.9, shade, 2, 0.7);
    // side twigs off the outer half of the limb, each to a mass of its own
    const twigs = L > 4.4 ? 4 : L > 3 ? 3 : 2;
    for (let k = 0; k < twigs; k++) {
      const u = lerp(0.42, 0.86, (k + rnd() * 0.6) / twigs), sgn = k % 2 ? 1 : -1;
      b2.copy(p1).lerp(tip, (u - 0.5) * 2); if (u < 0.5) b2.copy(p0).lerp(p1, u * 2);
      const from = b2.clone();
      q.copy(from).addScaledVector(tang, sgn * (0.8 + rnd() * 1.1)).addScaledVector(radial, 0.2 + rnd() * 0.5); q.y += 0.35 + rnd() * 0.5;
      tube(bark, [from, q.clone()], [0.035, 0.012], { segs: 3, uRep: 1, vScale: 0.5, color: limbCol, windBase: 0.5, windTip: 0.8 });
      d.copy(radial).addScaledVector(tang, sgn * 0.6).normalize();
      puff(q.clone(), d.clone(), 2.3 + rnd() * 0.9, shade * lerp(0.74, 0.98, u), 1 + (k & 1), 0.55);
    }
  }
  center(H - 0.9, base);
  radial.set(Math.sin(ph), 0, Math.cos(ph));
  puff(base, radial, lod === 0 ? 3.2 : 4.4, 1.05, lod === 0 ? 2 : 1, 0.9);
  if (lod === 0) for (let i = 0; i < 5; i++) {
    const y = lerp(H * 0.12, crown0, rnd()), az = rnd() * 6.283, L = 0.2 + rnd() ** 2 * 1.5;
    center(y, base); radial.set(Math.sin(az), -0.1 + rnd() * 0.3, Math.cos(az)).normalize();
    const mid = base.clone().addScaledVector(radial,rad(y)+L*.54);
    mid.y -= L*.09;
    tube(bark, [base.clone(),mid,base.clone().addScaledVector(radial,rad(y)+L)], [.089,.039,.017], {segs:3,uRep:1,vScale:.5,color:limbCol});
  }
  return { bark: bark.build(), leaf: leaf.build(), height: H, radius: R };
}

export function buildBirch(seed: number, lod: number): TreeModel {
  const rnd = mulberry32(seed);
  const H = 15, R = 0.17;
  const bark = new Geo(), leaf = new Geo();
  const axis = mulberry32(65);
  const sx = (axis() - 0.5) * 3.2, sz = (axis() - 0.5) * 3.2;
  rnd(); rnd();
  const center = (y: number, out: THREE.Vector3) => { const t = y / H; return out.set(sx * t * t, y, sz * t * t); };
  const rad = (y: number) => R * (1 - 0.86 * Math.min(1, y / H)) + 0.012 + (y < 0.6 ? 0.07 * (1 - Math.max(y, 0) / 0.6) : 0);
  const ys = lod === 0 ? [-0.6, 0, 0.6, 2, 4, 6.5, 9, 11.5, 13.5, 15] : [-0.6, 0.6, 5, 10, 15];
  tube(bark, ys.map((y) => center(y, new THREE.Vector3())), ys.map(rad), { segs: lod === 0 ? 7 : 4, uRep: 1, vScale: 1 / 1.6, cap: true, windTip: 1 });
  const tint = [0.74, 0.8, 0.62 + rnd() * 0.08];   // (cooler: with blue at 0.5 the crown was lime beside the firs)
  const base = new THREE.Vector3(), radial = new THREE.Vector3(), dir = new THREE.Vector3(), side = new THREE.Vector3(), nrm = new THREE.Vector3(), tip = new THREE.Vector3();
  const down = new THREE.Vector3(), at = new THREE.Vector3();
  // Birch sprays fan out of the branch, with only the outer tips turning down.
  const spray = (c: THREE.Vector3, lean: THREE.Vector3, size: number, shade: number, n: number, w0: number): void => {
    for (let k = 0; k < n; k++) {
      const a = ((k + rnd()) / n - 0.5) * 2.6;
      down.copy(lean).applyAxisAngle(UP, a);
      down.y = (k === 0 ? 0.42 : -0.18) - rnd() * 1.09;
      down.normalize();
      side.crossVectors(down, UP).normalize();
      rot(side, down, (rnd() - 0.5) * 2.84);
      nrm.copy(lean).multiplyScalar(0.44).addScaledVector(UP, 0.86).addScaledVector(side, 0.23).normalize();
      card(leaf, c, down, side, { cell: CELL.birch, len: size * (0.68 + rnd() * 0.53), width: size * (0.58 + rnd() * 0.45), segs: 1, bend: 0.17, nrm, tint, ao0: 0.62 * shade, ao1: shade, wind0: w0, wind: w0 + 0.98, curl: 0.14 });
    }
  };
  const n = lod === 0 ? 14 : 7;
  for (let i = 0; i < n; i++) {
    const t = (i + rnd() * 0.7) / n;
    const y = lerp(H * 0.36, H - 0.8, t), az = i * 2.4 + rnd();
    const L = lerp(3.7, 1.23, t) * (0.66 + rnd() * 0.58), el = lerp(0.48, 1.05, t) + rnd() * 0.37;
    radial.set(Math.sin(az), 0, Math.cos(az));
    dir.copy(radial).multiplyScalar(Math.cos(el)).addScaledVector(UP, Math.sin(el));
    center(y, base);
    tip.copy(base).addScaledVector(dir, L).addScaledVector(radial, L * 0.25); tip.y -= L * 0.12;   // the limb climbs, then arches out
    const mid = base.clone().addScaledVector(dir, L * 0.6);
    if (lod === 0) tube(bark, [base.clone(), mid.clone(), tip.clone()], [rad(y) * 0.5, 0.03, 0.01], { segs: 4, uRep: 1, vScale: 0.6, color: (_j, _y, c) => { c[0] = 0.5; c[1] = 0.42; c[2] = 0.36; }, windBase: 0.6, windTip: 1 });
    const shade = lerp(0.72, 1.02, t) * (0.92 + rnd() * 0.16);
    if (lod !== 0) {
      side.crossVectors(UP, dir).normalize();
      nrm.copy(radial).addScaledVector(UP, 0.8).normalize();
      card(leaf, base, dir, side, { cell: CELL.birch, len: L * 1.38, width: 2.1, segs: 1, nrm, tint, ao0: 0.52 * shade, ao1: shade, wind: 1 });
      spray(mid, radial, 2.22 + rnd(), shade, 2, 0.5);
      continue;
    }
    spray(tip, radial, 1.23 + rnd() * 0.86, shade, 4, 0.5);
    const hangs = L > 3 ? 3 : L > 1.8 ? 2 : 1;
    for (let k = 0; k < hangs; k++) {
      const u = lerp(0.3, 0.85, (k + rnd() * 0.7) / hangs);
      if (u < 0.6) at.copy(base).lerp(mid, u / 0.6); else at.copy(mid).lerp(tip, (u - 0.6) / 0.4);
      spray(at, radial, 1.34 + rnd() * 0.95, shade * lerp(0.8, 0.98, u), 4, 0.3 * u);
    }
  }
  // the top of the crown: a few sprays standing up before they tip over
  for (let k = 0; k < (lod === 0 ? 3 : 1); k++) {
    center(H - 1.6 - k * 0.5, base);
    const an = k * 2.1 + seed; radial.set(Math.sin(an), 0, Math.cos(an));
    side.set(Math.cos(an), 0, -Math.sin(an));
    dir.set(radial.x * 0.35, 1, radial.z * 0.35).normalize();
    nrm.copy(radial).addScaledVector(UP, 0.8).normalize();
    card(leaf, base, dir, side, { cell: CELL.birch, len: lod === 0 ? 2.3 : 3.2, width: lod === 0 ? 2.1 : 2.9, segs: 1, bend: 0.1, nrm, tint, ao0: 0.7, ao1: 1.04, wind0: 0.6, wind: 1.6, curl: 0.03 });
  }
  return { bark: bark.build(), leaf: leaf.build(), height: H, radius: R };
}

/** Colossal fir that carries the elven realm. Built at true scale (height ~165 m). */
/** World-space pockets the inner giants grow no limbs into (Silverbough's decks and bridges). `cyl` zones are flat-ended. */
export const GIANT_CLEAR: { a: [number, number, number]; b: [number, number, number]; r: number; cyl?: boolean }[] = [];

/** `skip` (model space) drops whole limbs that would grow through something built in the crown. */
/** A giant's lower trunk as a collision mesh, in the model's own space (scale x and z by the tree's
 *  radius over 4.6, y by its height over 165, turn by its rot): the flare and buttress lobes exactly as
 *  buildGiant draws them, from under the ground to `top` metres. A plain cylinder here let the hunter
 *  and the camera walk metres into the drawn bark. Keep the numbers in step with buildGiant below. */
export function giantShell(seed: number, top = 24): { vertices: Float32Array; indices: Uint32Array } {
  const rnd = mulberry32(seed), H = 165, R = 4.6;
  const sx = (rnd() - 0.5) * 9, sz = (rnd() - 0.5) * 9, lob = rnd() * 6.28;
  const rad = (y: number) => R * (1 - 0.8 * Math.pow(Math.min(1, Math.max(0, y) / H), 1.15)) * (1 + (y < 16 ? 0.85 * Math.pow(1 - Math.max(y, 0) / 16, 2.3) : 0));
  const ys = [-4, -1, 0.5, 2, 4, 7, 11, 16, 24, 36].filter((y) => y <= top);
  const g = new Geo();
  tube(g, ys.map((y) => { const t = Math.max(0, y / H); return new THREE.Vector3(sx * t * t, y, sz * t * t); }), ys.map(rad), {
    segs: 22, uRep: 1, vScale: 1,
    shape: (a, _i, y) => { const f = y < 18 ? Math.pow(1 - Math.max(y, 0) / 18, 1.6) : 0; return 1 + f * (0.3 * Math.sin(a * 5 + lob) + 0.16 * Math.sin(a * 9 + lob * 2)) + 0.03 * Math.sin(a * 7 + y * 0.2); },
  });
  return { vertices: new Float32Array(g.pos), indices: new Uint32Array(g.idx) };
}

export function buildGiant(seed: number, skip?: (p: THREE.Vector3) => boolean): TreeModel {
  const rnd = mulberry32(seed);
  const junkBark = new Geo(), junkLeaf = new Geo();
  const H = 165, R = 4.6;
  const bark = new Geo(), leaf = new Geo();
  const sx = (rnd() - 0.5) * 9, sz = (rnd() - 0.5) * 9;
  const center = (y: number, out: THREE.Vector3) => { const t = Math.max(0, y / H); return out.set(sx * t * t, y, sz * t * t); };
  const rad = (y: number) => R * (1 - 0.8 * Math.pow(Math.min(1, Math.max(0, y) / H), 1.15)) * (1 + (y < 16 ? 0.85 * Math.pow(1 - Math.max(y, 0) / 16, 2.3) : 0));
  const ys = [-4, -1, 0.5, 2, 4, 7, 11, 16, 24, 36, 50, 66, 82, 98, 114, 130, 144, 156, 165];
  const lob = rnd() * 6.28;
  tube(bark, ys.map((y) => center(y, new THREE.Vector3())), ys.map(rad), {
    segs: 22, uRep: 6, vScale: 1 / 5.2, cap: true,
    shape: (a, _i, y) => { const f = y < 18 ? Math.pow(1 - Math.max(y, 0) / 18, 1.6) : 0; return 1 + f * (0.3 * Math.sin(a * 5 + lob) + 0.16 * Math.sin(a * 9 + lob * 2)) + 0.03 * Math.sin(a * 7 + y * 0.2); },
    color: (_i, y, c) => { const m = 0.62 + 0.38 * Math.min(1, Math.max(0, y) / 30); c[0] = m; c[1] = m; c[2] = m * 0.96; },
  });
  const tint = [0.46, 0.57, 0.42];
  const base = new THREE.Vector3(), radial = new THREE.Vector3(), tang = new THREE.Vector3(), dir = new THREE.Vector3(), side = new THREE.Vector3(), nrm = new THREE.Vector3();
  const limbs = 40;
  for (let i = 0; i < limbs; i++) {
    const t = (i + rnd()) / limbs;
    const y = lerp(H * 0.5, H - 4, Math.pow(t, 0.9)), az = i * 2.399 + rnd() * 0.5;
    const L = lerp(26, 5, Math.pow(t, 0.85)) * (0.8 + rnd() * 0.4);
    radial.set(Math.sin(az), 0, Math.cos(az)); tang.crossVectors(UP, radial);
    center(y, base);
    const r0 = rad(y);
    const pts: THREE.Vector3[] = [], rr: number[] = [];
    const sag = lerp(0.2, -0.12, t);
    for (let k = 0; k <= 4; k++) {
      const u = k / 4;
      pts.push(base.clone().addScaledVector(radial, r0 * 0.5 + L * u).add(new THREE.Vector3(0, -sag * L * Math.sin(u * 2.2) + L * 0.1 * u * u, 0)));
      rr.push(lerp(Math.min(0.9, r0 * 0.42), 0.08, Math.pow(u, 0.7)));
    }
    const drop = !!skip && pts.some(skip); const lb = drop ? junkBark : bark, ll = drop ? junkLeaf : leaf;
    tube(lb, pts, rr, { segs: 6, uRep: 1, vScale: 1 / 3, windBase: 0, windTip: 0.6, color: (_j, _y, c) => { c[0] = 0.78; c[1] = 0.76; c[2] = 0.72; } });
    const shade = lerp(0.55, 1.0, t);
    const steps = Math.max(2, Math.round(L / 3.4));
    for (let k = 1; k <= steps; k++) {
      const u = 0.25 + 0.75 * (k / steps);
      const f = u * 4, i0 = Math.min(3, Math.floor(f));
      const p = pts[i0].clone().lerp(pts[i0 + 1], f - i0);
      const cl = lerp(7.5, 4.2, u) * (0.85 + rnd() * 0.3);
      for (const sgn of [-1, 1]) {
        dir.copy(tang).multiplyScalar(sgn * 0.82).addScaledVector(radial, 0.55).normalize();
        side.crossVectors(UP, dir).normalize(); rot(side, dir, (rnd() - 0.5) * 0.7);
        nrm.copy(UP).multiplyScalar(0.75).addScaledVector(dir, 0.5).normalize();
        card(ll, p, dir, side, { cell: CELL.spruce, len: cl, width: cl * 0.85, bend: 0.3, segs: 2, nrm, tint, ao0: 0.4 * shade, ao1: shade, wind: 0.6 });
        side.crossVectors(dir, new THREE.Vector3().crossVectors(UP, dir)).normalize();
        const p2 = p.clone(); p2.y -= cl * 0.1;
        nrm.copy(radial).multiplyScalar(0.6).addScaledVector(UP, 0.5).addScaledVector(tang, sgn * 0.4).normalize();
        card(ll, p2, dir, side, { cell: CELL.spruce, len: cl * 0.95, width: cl * 0.7, bend: 0.34, segs: 2, nrm, tint, ao0: 0.36 * shade, ao1: shade * 0.9, wind: 0.6 });
      }
    }
    dir.copy(radial).addScaledVector(UP, 0.1).normalize(); side.copy(tang);
    nrm.copy(UP).multiplyScalar(0.8).addScaledVector(radial, 0.6).normalize();
    card(ll, pts[4].clone().addScaledVector(radial, -2), dir, side, { cell: CELL.spruce, len: 6.5, width: 5.4, bend: 0.2, segs: 2, nrm, tint, ao0: 0.6 * shade, ao1: shade, wind: 0.7 });
  }
  for (let k = 0; k < 3; k++) {
    center(H - 9, base);
    side.set(Math.cos(k * 1.05 + seed), 0, Math.sin(k * 1.05 + seed));
    nrm.crossVectors(side, UP).normalize().addScaledVector(UP, 0.5).normalize();
    card(leaf, base, UP, side, { cell: CELL.spruce, len: 12, width: 8, segs: 1, nrm, tint, ao0: 0.8, ao1: 1.05, wind: 0.8 });
  }
  // a few broken limbs and moss sprays on the long bare trunk
  for (let i = 0; i < 9; i++) {
    const y = lerp(20, H * 0.5, rnd()), az = rnd() * 6.283, L = 2 + rnd() * 5;
    center(y, base); radial.set(Math.sin(az), -0.1 + rnd() * 0.3, Math.cos(az)).normalize();
    const p0 = base.clone().addScaledVector(radial, rad(y) * 0.7), p1 = base.clone().addScaledVector(radial, rad(y) + L);
    tube(bark, [p0, p1], [0.35, 0.06], { segs: 5, uRep: 1, vScale: 0.3, color: (_i, _y, c) => { c[0] = 0.6; c[1] = 0.58; c[2] = 0.55; } });
    if (rnd() < 0.6) {
      tang.crossVectors(UP, radial).normalize();
      nrm.copy(UP).multiplyScalar(0.7).addScaledVector(radial, 0.7).normalize();
      card(leaf, p1.clone().addScaledVector(radial, -1), radial, tang, { cell: CELL.spruce, len: 4.5, width: 3.6, bend: 0.3, segs: 2, nrm, tint, ao0: 0.4, ao1: 0.8, wind: 0.6 });
    }
  }
  void noise2;
  return { bark: bark.build(), leaf: leaf.build(), height: H, radius: R };
}
