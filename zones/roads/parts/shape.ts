// The shapes of the road kit. The measures are the trailer's (shard-showcase@65485a9eae81, hub/modules/roads/layout.js):
// 62.5 m between two squares, 15 m of asphalt, a roundabout where four meet, a turn-in 8 m wide at the middle of each side.
import { BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, TubeGeometry, CatmullRomCurve3, Vector3 } from 'three';
import { FLAT, GAP, SIDE } from '../bend.ts';

export const ROAD = 7.5, TURN = 4, RING = 15.5, ISLAND = 6, KERB = 0.28, LAMP_AT = ROAD + 1.1;
/** Rows of the verge, in metres from the middle of the road. Strip and roundabout share them, so their seams meet point to point. */
export const ACROSS = [ROAD + KERB, FLAT, 12.5, 15, 17.5, 20, 22.5, 25, 27.5, 29.5, GAP] as const;
export type Spot = readonly [number, number];
type Lift = (x: number, z: number) => number;

/** A little unevenness that is gone at the road, at the border and at the seams, so nothing gapes. */
export const uneven: Lift = (x, z) => {
  const u = Math.min(1, Math.max(0, (Math.abs(x) - FLAT) / 6)) * Math.min(1, Math.max(0, (GAP - Math.abs(x)) / 5)), v = Math.min(1, Math.max(0, (SIDE - Math.abs(z)) / 8)) * Math.min(1, Math.max(0, (Math.abs(z) - TURN - 1) / 4));
  return 0.16 * u * v * (Math.sin(x * 0.83 + z * 0.31) + Math.sin(z * 0.57 - x * 0.41) * 0.8 + Math.sin(z * 0.17) * 0.6);
};

/** Triangles on the ground, facing up, whatever order their corners come in. UVs are metres: across, and along. */
export class Sheet {
  p: number[] = []; i: number[] = []; #at = new Map<string, number>(); #lift: Lift;
  constructor(lift: Lift = () => 0) { this.#lift = lift; }
  #v([x, z]: Spot): number {
    const key = `${Math.round(x * 1e4)},${Math.round(z * 1e4)}`;
    let i = this.#at.get(key);
    if (i === undefined) { i = this.p.push(x, this.#lift(x, z), z) / 3 - 1; this.#at.set(key, i); }
    return i;
  }
  tri(a: Spot, b: Spot, c: Spot): void {
    const area = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]);
    if (Math.abs(area) < 1e-7) return;
    const t = [this.#v(a), this.#v(b), this.#v(c)];
    if (new Set(t).size === 3) this.i.push(...(area > 0 ? t : [t[0], t[2], t[1]]));
  }
  /** Any outline without dents. */
  fan(points: readonly Spot[]): void { for (let k = 2; k < points.length; k++) this.tri(points[0], points[k - 1], points[k]); }
  grid(xs: readonly number[], zs: readonly number[], cut?: (corners: Spot[]) => Spot[]): void {
    for (let i = 1; i < xs.length; i++) for (let j = 1; j < zs.length; j++) { const cell: Spot[] = [[xs[i - 1], zs[j - 1]], [xs[i], zs[j - 1]], [xs[i], zs[j]], [xs[i - 1], zs[j]]]; this.fan(cut ? cut(cell) : cell); }
  }
  geometry(name: string): BufferGeometry {
    const g = new BufferGeometry(), n = this.p.length / 3; g.name = name;
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.p), 3));
    g.setAttribute('uv', new BufferAttribute(Float32Array.from({ length: n * 2 }, (_, k) => this.p[Math.floor(k / 2) * 3 + (k % 2) * 2]), 2));
    g.setIndex(this.i); g.computeVertexNormals();
    return g;
  }
}
export const steps = (from: number, to: number, size: number): number[] => { const n = Math.max(1, Math.round((to - from) / size)); return Array.from({ length: n + 1 }, (_, k) => from + ((to - from) * k) / n); };
/** Keeps the part of an outline outside a circle, with the cut points on the circle itself. */
export const outside = (radius: number) => (corners: Spot[]): Spot[] => {
  const out: Spot[] = [];
  corners.forEach((a, k) => {
    const b = corners[(k + 1) % corners.length], ra = Math.hypot(...a) - radius, rb = Math.hypot(...b) - radius;
    if (ra >= 0) out.push(a);
    if (ra * rb < 0) { let lo = 0, hi = 1; for (let i = 0; i < 40; i++) { const t = (lo + hi) / 2, r = Math.hypot(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t) - radius; if (r * ra > 0) lo = t; else hi = t; } out.push([a[0] + (b[0] - a[0]) * lo, a[1] + (b[1] - a[1]) * lo]); }
  });
  return out;
};

/** A kerb stone a metre and a quarter long, lying along z. */
export function kerbStone(): BufferGeometry { const g = new BoxGeometry(0.26, 0.22, 1.235).translate(0, 0.05, 0); g.name = 'kerb'; return g; }
export interface Stone { x: number; z: number; turn: number; long: number }
/** Kerb stones along a line of points. */
export function stonesAlong(points: readonly Spot[]): Stone[] {
  const out: Stone[] = [];
  for (let k = 1; k < points.length; k++) {
    const [a, b] = [points[k - 1], points[k]], long = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(long / 1.25)), turn = Math.atan2(b[0] - a[0], b[1] - a[1]);
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; out.push({ x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, turn, long: long / n / 1.25 }); }
  }
  return out;
}

/** A street lamp 8.3 m tall; its arm reaches to +x. */
export function lamp(lit: number): Group {
  const steel = new MeshStandardMaterial({ name: 'lamp steel', color: '#4b5056', roughness: 0.5 }), dark = new MeshStandardMaterial({ name: 'lamp head', color: '#2b2e32', roughness: 0.5 }), glow = new MeshStandardMaterial({ name: 'lamp light', color: '#ffffff', emissive: '#ffd9a0', emissiveIntensity: lit });
  const post = new CylinderGeometry(0.056, 0.085, 6.5, 8, 1, true).translate(0, 4.25, 0), foot = new CylinderGeometry(0.125, 0.13, 1.3, 8).translate(0, 0.35, 0), arm = new TubeGeometry(new CatmullRomCurve3([[0, 7.45, 0], [0.12, 7.95, 0], [0.45, 8.2, 0], [1.4, 8.3, 0]].map((v) => new Vector3(...(v as [number, number, number])))), 7, 0.05, 6), head = new BoxGeometry(0.84, 0.11, 0.3).translate(1.72, 8.31, 0), pane = new BoxGeometry(0.64, 0.03, 0.22).translate(1.75, 8.243, 0);
  const g = new Group(); g.name = 'lamp';
  for (const [name, geometry, material] of [['post', post, steel], ['foot', foot, steel], ['arm', arm, steel], ['head', head, dark], ['pane', pane, glow]] as const) { geometry.name = `lamp ${name}`; const m = new Mesh(geometry, material); m.name = geometry.name; g.add(m); }
  return g;
}
