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

/** Fills between two lines of points that run the same way, whatever the number of points on each. */
export function zip(sheet: Sheet, a: readonly Spot[], b: readonly Spot[]): void {
  const far = (l: readonly Spot[]): number[] => { let d = 0; const out = l.map((p, i) => (d += i ? Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0)); return out.map((v) => v / d); };
  const u = far(a), v = far(b);
  for (let i = 0, k = 0; i + 1 < a.length || k + 1 < b.length;) if (k + 1 >= b.length || (i + 1 < a.length && u[i + 1] <= v[k + 1])) { sheet.tri(a[i], a[i + 1], b[k]); i++; } else { sheet.tri(a[i], b[k], b[k + 1]); k++; }
}

/** How high a kerb stands over the road, how deep it goes in, and where its texture starts: the asphalt's shader draws stones past this u. */
export const HIGH = 0.16, FOOT = -0.006, STONES = 100;
// The foot stands 6 mm above the road. A buried foot is pitch dark, and the cook keeps every dark edge for kilometres; one
// that stands on the road itself would be joined to it, and never disappear.
/**
 * Kerbs, as closed blocks about 10 m long that stand on the road's edge. The shader draws the stones of a metre and a quarter.
 * A block is a small thing of its own, so far away the cook can let it go. As one strip with the road and the verge its light
 * colour kept both from becoming simple, and as single stones there were 12 triangles for each.
 */
export class Kerb {
  p: number[] = []; uv: number[] = []; i: number[] = [];
  /** One block between two lines: along the road, and along the land beside it. `start` is where its stones are counted from. */
  block(road: readonly Spot[], land: readonly Spot[], start = 0): void {
    const last = road.length - 1; if (land.length !== last + 1) throw new Error('A kerb needs as many points on the land as on the road');
    let along = start; const rows = road.map((r, k) => { if (k) along += Math.hypot(r[0] - road[k - 1][0], r[1] - road[k - 1][1]); const l = land[k]; return { along, at: [[r[0], -FOOT, r[1]], [r[0], HIGH, r[1]], [l[0], HIGH, l[1]], [l[0], -FOOT, l[1]]] }; });
    const [r0, r1, l0] = [road[0], road[1], land[0]], turned = (r1[0] - r0[0]) * (l0[1] - r0[1]) - (r1[1] - r0[1]) * (l0[0] - r0[0]) > 0, across = [0, FOOT + HIGH, FOOT + HIGH + KERB, 2 * (FOOT + HIGH) + KERB, 2 * (FOOT + HIGH + KERB)];
    // Every face has points of its own, so its edges stay sharp.
    const quad = (q: [at: number[], u: number, v: number][]): void => { const n = this.p.length / 3; for (const [at, u, v] of q) { this.p.push(...at); this.uv.push(STONES + u, v); } this.i.push(...(turned ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).map((k) => n + k)); };
    for (let k = 1; k <= last; k++) { const a = rows[k - 1], b = rows[k]; for (let f = 0; f < 4; f++) quad([[a.at[f], across[f], a.along], [a.at[(f + 1) % 4], across[f + 1], a.along], [b.at[(f + 1) % 4], across[f + 1], b.along], [b.at[f], across[f], b.along]]); }
    for (const [row, order] of [[rows[0], [3, 2, 1, 0]], [rows[last], [0, 1, 2, 3]]] as const) quad(order.map((f) => [row.at[f], across[f], row.along]));
  }
  geometry(): BufferGeometry {
    const g = new BufferGeometry(); g.name = 'kerb';
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.p), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2));
    g.setIndex(this.i); g.computeVertexNormals();
    return g;
  }
}

/** A street lamp 8.3 m tall; its arm reaches to +x. */
export function lamp(lit: number): Group {
  const steel = new MeshStandardMaterial({ name: 'lamp steel', color: '#4b5056', roughness: 0.5 }), dark = new MeshStandardMaterial({ name: 'lamp head', color: '#2b2e32', roughness: 0.5 }), glow = new MeshStandardMaterial({ name: 'lamp light', color: '#ffffff', emissive: '#ffd9a0', emissiveIntensity: lit });
  const post = new CylinderGeometry(0.056, 0.085, 6.5, 8, 1, true).translate(0, 4.25, 0), foot = new CylinderGeometry(0.125, 0.13, 1.3, 8).translate(0, 0.35, 0), arm = new TubeGeometry(new CatmullRomCurve3([[0, 7.45, 0], [0.12, 7.95, 0], [0.45, 8.2, 0], [1.4, 8.3, 0]].map((v) => new Vector3(...(v as [number, number, number])))), 7, 0.05, 6), head = new BoxGeometry(0.84, 0.11, 0.3).translate(1.72, 8.31, 0), pane = new BoxGeometry(0.64, 0.03, 0.22).translate(1.75, 8.243, 0);
  const g = new Group(); g.name = 'lamp';
  for (const [name, geometry, material] of [['post', post, steel], ['foot', foot, steel], ['arm', arm, steel], ['head', head, dark], ['pane', pane, glow]] as const) { geometry.name = `lamp ${name}`; const m = new Mesh(geometry, material); m.name = geometry.name; g.add(m); }
  return g;
}
