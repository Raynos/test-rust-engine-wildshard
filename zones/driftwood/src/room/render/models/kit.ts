// Structure kit: a Site collects faceted geometry (one draw call), a simple collision mesh,
// light points and named anchors. Pieces are placed with matrices in world space.

import * as THREE from 'three';
import { Builder, T, mixc } from '../geo.ts';
import type { ColorSpec } from '../geo.ts';
import { glowc } from './flora.ts';
import { hasKit, placeKit, wantFarKit } from '../kit/pieces.ts';
import type { KitPlace } from '../kit/pieces.ts';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export interface LightPoint { x: number; y: number; z: number; color: number; r: number; flicker?: boolean }

export const WOOD = { a: 0xc9a06a, b: 0xa87f52, dark: 0x7a5a3c, pale: 0xe0cfa8, drift: 0xd9c9ae, red: 0xb8483a, teal: 0x3f9a9a, rope: 0xe8dcc0 };
export const STONE = { a: 0xb8b0a8, b: 0x9a9088, dark: 0x6a6460, warm: 0xd9b890, white: 0xf3ede0, deep: 0x4a4a82, deep2: 0x343466, keep: 0x4d5373, keep2: 0x343a5a, palace: 0xd8d0ec, palace2: 0xa8a0d0 };

export interface Flight { foot: THREE.Vector3; top: THREE.Vector3; w: number }

export class Site {
  readonly b: Builder;
  /** collision geometry (boxes mostly) */
  readonly col = new Builder(1);
  readonly lights: LightPoint[] = [];
  readonly anchors: Record<string, THREE.Vector3> = {};
  /** every stair, foot and top in world space (the route graph climbs them; tests hold each foot to the ground) */
  readonly flights: Flight[] = [];
  private hasCol = false;
  /** where each solid box or cylinder sits in `col.pos` ([start, end)): physics builds each as a convex hull */
  private readonly hullRanges: [number, number][] = [];
  /** Blender kit pieces placed here (render/kit/pieces.ts), merged into the mesh at build */
  private readonly kit: KitPlace[] = [];
  /** this site goes over to its far geometry at so many metres (else render/sites.ts FAR_SITE) */
  farAt?: number;
  /** pieces not drawn from far off: what stands indoors, and what is lost at that distance (they cast by proxy) */
  nearOnly?: ReadonlySet<string>;
  /** pieces that always cast from what their code draws (`piece`'s `proxy`, said once for the whole site) */
  proxied?: ReadonlySet<string>;
  /** what the code drew for pieces placed with a shadow proxy: it casts in their place (see `piece`) */
  private readonly shadowB = new Builder(1);

  readonly name: string;
  /** vertex ranges ([start, end)) of the code-built part that wear no painted tile: cloth, skin, gilding */
  readonly bare: [number, number][] = [];
  constructor(name: string, seed = 1) { this.name = name; this.b = new Builder(seed); }

  /** What `draw` lays stays plain colour: the tile rule reads a gold robe as boards (tiles.ts siteTileOf). */
  plain(draw: () => void): this { const a = this.b.pos.length / 3; draw(); this.bare.push([a, this.b.pos.length / 3]); return this; }
  /** ranges that wear a tile of the caller's choosing (tiles.ts TILE), or keep the rule's */
  private readonly worn: [number, number, number][] = [];
  /** What `draw` lays wears `tile` whatever its colour: a teal hull is boards and a red hammock is cloth, where the rule reads any bright slope as a roof. */
  wear(tile: number, draw: () => void): this { const a = this.b.pos.length / 3; draw(); this.worn.push([a, this.b.pos.length / 3, tile]); return this; }
  /** Take the tiles off those ranges; `at`: where the code-built part starts in `g`. */
  untile(g: THREE.BufferGeometry, at = 0): void { for (const n of ['aTile', 'aNose']) { const t = g.getAttribute(n); if (t) for (const [a, b] of this.bare) (t.array as Uint8Array).fill(0, at + a, at + b); if (t) for (const [a, b, k] of this.worn) (t.array as Uint8Array).fill(n === 'aTile' ? 1 + k : 0, at + a, at + b); } }

  /** Solid box: visual + collider. Centre at the matrix origin. */
  box(w: number, h: number, d: number, color: ColorSpec, m: THREE.Matrix4, jitter = 0.06, solid = true): this {
    this.b.box(w, h, d, color, m, { jitter });
    if (solid) this.solid(w, h, d, m);
    return this;
  }
  /** Everything laid so far, set down `dx`, `dz` further on: a site is built where the chart has its island. */
  move(dx: number, dz: number): this {
    if (!dx && !dz) return this;
    for (const b of [this.b, this.col, this.shadowB]) for (let i = 0; i < b.pos.length; i += 3) { b.pos[i] += dx; b.pos[i + 2] += dz; }
    const by = new THREE.Matrix4().makeTranslation(dx, 0, dz);
    for (const k of this.kit) k.m.premultiply(by);
    for (const l of this.lights) { l.x += dx; l.z += dz; }
    for (const p of [...Object.values(this.anchors), ...this.flights.flatMap((f) => [f.foot, f.top])]) { p.x += dx; p.z += dz; }
    return this;
  }
  /** Collider only. */
  solid(w: number, h: number, d: number, m: THREE.Matrix4): this {
    const a = this.col.pos.length;
    this.col.box(w, h, d, 0xffffff, m); this.hasCol = true;
    this.hullRanges.push([a, this.col.pos.length]);
    return this;
  }
  solidCyl(r: number, h: number, m: THREE.Matrix4, seg = 8): this {
    const a = this.col.pos.length;
    this.col.cyl(r, r, h, seg, 0xffffff, m); this.hasCol = true;
    this.hullRanges.push([a, this.col.pos.length]);
    return this;
  }
  /** Collider only, a slab by its corners (x, y, z), in pairs: the foot, the top's front, the top's back, the foot's back. */
  solidSlab(p: readonly (readonly [number, number, number])[]): this {
    const a = this.col.pos.length, v = p.map(([x, y, z]) => V(x, y, z));
    for (const [i, j, k, l] of [[0, 1, 3, 2], [2, 3, 5, 4], [4, 5, 7, 6], [6, 7, 1, 0], [0, 2, 4, 6], [1, 7, 5, 3]]) this.col.quad(v[i], v[j], v[k], v[l], 0xffffff);
    this.hasCol = true;
    this.hullRanges.push([a, this.col.pos.length]);
    return this;
  }
  light(x: number, y: number, z: number, color = 0xffc878, r = 9, flicker = true): this {
    this.lights.push({ x, y, z, color, r, flicker });
    return this;
  }
  anchor(name: string, x: number, y: number, z: number): this { this.anchors[name] = V(x, y, z); return this; }

  /**
   * A Blender kit piece (render/kit/pieces.ts) drawn at `m` in place of what `code` draws: `code` still lays
   * the colliders, lights, anchors and flights, its drawing goes to a builder that is thrown away. Without
   * the kit (`?look=old`, the tests, a failed load) `code` draws as before.
   */
  piece(name: string, m: THREE.Matrix4, code: (s: this) => void, tint?: number, proxy = false): this {
    if (!hasKit(name)) { code(this); return this; }
    const near = this.nearOnly?.has(name) || undefined;
    if (near || this.proxied?.has(name)) proxy = true;
    const self = this as unknown as { b: Builder }, keep = self.b;
    self.b = new Builder(1);
    const drawn = self.b;
    try { code(this); } finally { self.b = keep; }
    // `proxy`: the kit piece does not cast; what the code drew (a few hundred triangles for a pillar or a wall)
    // casts for it. The site stays one mesh: render/sites.ts swaps its draw range for the shadow pass.
    if (proxy && drawn.pos.length) this.shadowB.merge(drawn);
    this.kit.push({ name, m: m.clone(), tint, proxy: proxy || undefined, near });
    return this;
  }

  // ---------------------------------------------------------------- timber
  /** Plank deck, top surface at the matrix origin's y. w along x, d along z. */
  deck(w: number, d: number, m: THREE.Matrix4, color: number = WOOD.a, thick = 0.18): this {
    const n = Math.max(1, Math.round(w / 0.5)), pw = w / n;
    for (let i = 0; i < n; i++) this.b.box(pw - 0.04, thick, d, mixc(color, i % 2 ? 0x000000 : 0xffffff, 0.07 + ((i * 7) % 3) * 0.03), m.clone().multiply(T(-w / 2 + pw * (i + 0.5), -thick / 2, 0)), { jitter: 0.05 });
    return this.solid(w, thick, d, m.clone().multiply(T(0, -thick / 2, 0)));
  }
  post(h: number, r: number, m: THREE.Matrix4, color: number = WOOD.dark, solid = false): this {
    this.b.cyl(r * 0.85, r, h, 5, color, m, { jitter: 0.07 });
    if (solid) this.solidCyl(r, h, m, 5);
    return this;
  }
  /** Beam between two points. */
  beam(a: THREE.Vector3, c: THREE.Vector3, r: number, color: number = WOOD.dark): this {
    this.b.tube([a, c], r, r, 4, color, { jitter: 0.07 });
    return this;
  }
  rope(a: THREE.Vector3, c: THREE.Vector3, sag = 0.3, r = 0.03, color: number = WOOD.rope): this {
    const mid = a.clone().lerp(c, 0.5); mid.y -= sag;
    this.b.tube([a, a.clone().lerp(mid, 0.5).add(V(0, -sag * 0.25, 0)), mid, c.clone().lerp(mid, 0.5).add(V(0, -sag * 0.25, 0)), c], r, r, 3, color);
    return this;
  }
  /** Pier on posts from the matrix origin along +z; deck top at local y = 0, posts down by `drop`. */
  dock(len: number, w: number, m: THREE.Matrix4, drop = 4): this {
    this.deck(w, len, m.clone().multiply(T(0, 0, len / 2)));
    for (let z = 0.6; z < len; z += 3.2) for (const s of [1, -1]) {
      this.post(drop + 0.9, 0.14, m.clone().multiply(T((w / 2 - 0.12) * s, -drop, z)));
      this.b.ico(0.11, 0, WOOD.rope, m.clone().multiply(T((w / 2 - 0.12) * s, 0.92, z)));
    }
    return this;
  }
  /** Rope bridge between two world points (walkable). */
  ropeBridge(a: THREE.Vector3, c: THREE.Vector3, w = 1.6, sag = 0.9): this {
    const L = a.distanceTo(c), n = Math.max(4, Math.round(L / 0.9));
    const dir = c.clone().sub(a), yaw = Math.atan2(dir.x, dir.z);
    const side = V(Math.cos(yaw), 0, -Math.sin(yaw));
    const P = (t: number) => a.clone().lerp(c, t).add(V(0, -Math.sin(t * Math.PI) * sag, 0));
    for (let i = 0; i < n; i++) {
      const p0 = P(i / n), p1 = P((i + 1) / n), mid = p0.clone().lerp(p1, 0.5);
      const pitch = -Math.atan2(p1.y - p0.y, Math.hypot(p1.x - p0.x, p1.z - p0.z));
      const m = T(mid.x, mid.y, mid.z, 0, yaw, 0).multiply(T(0, 0, 0, pitch, 0, 0));
      this.b.box(w, 0.08, (L / n) * 0.8, i % 2 ? WOOD.a : WOOD.b, m, { jitter: 0.06 });
      this.solid(w, 0.12, (L / n) * 1.05, m);
      if (i % 2 === 0) for (const s of [1, -1]) this.b.cyl(0.025, 0.025, 1.0, 3, WOOD.rope, T(mid.x + side.x * (w / 2) * s, mid.y, mid.z + side.z * (w / 2) * s));
    }
    for (const s of [1, -1]) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 8; i++) pts.push(P(i / 8).add(V(side.x * (w / 2) * s, 1.0, side.z * (w / 2) * s)));
      this.b.tube(pts, 0.04, 0.04, 3, WOOD.rope);
      for (const e of [a, c]) this.post(1.5, 0.12, T(e.x + side.x * (w / 2 + 0.1) * s, e.y - 0.2, e.z + side.z * (w / 2 + 0.1) * s));
      // invisible rails
      const midp = a.clone().lerp(c, 0.5);
      this.solid(0.15, 1.4 + sag, L, T(midp.x + side.x * (w / 2 + 0.1) * s, midp.y - sag / 2 + 0.6, midp.z + side.z * (w / 2 + 0.1) * s, 0, yaw, 0));
    }
    return this;
  }
  /**
   * Stairs down from a top edge (x, y, z) to wherever they meet the ground: rising toward `yaw`, at
   * `slope` metres up per metre along. The foot lands on the land (`g`), so the first step is a step.
   */
  stairsDown(w: number, x: number, y: number, z: number, yaw: number, slope: number, g: (x: number, z: number) => number, color: number = STONE.a): this {
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    let run = 0.5;
    for (; run < 40; run += 0.05) if (y - run * slope <= g(x + fx * run, z + fz * run)) break;
    const footY = Math.min(y - run * slope, g(x + fx * run, z + fz * run));
    return this.stairs(w, y - footY, run, T(x + fx * run, footY, z + fz * run, 0, yaw, 0), color);
  }
  /** Visual steps only, rising along +z from the matrix origin (laid on a graded trail, whose land is the floor). */
  steps(w: number, rise: number, run: number, m: THREE.Matrix4, color: number = STONE.a): this {
    const n = Math.max(2, Math.round(rise / 0.3));
    for (let i = 0; i < n; i++) this.b.box(w, rise / n, run / n, mixc(color, 0x000000, (i % 2) * 0.07), m.clone().multiply(T(0, (i + 0.5) * (rise / n), (i + 0.5) * (run / n))), { jitter: 0.05 });
    return this;
  }
  /** Stairs rising along +z from the matrix origin: visual steps and a ramp collider. */
  stairs(w: number, rise: number, run: number, m: THREE.Matrix4, color: number = STONE.a): this {
    this.flights.push({ foot: V(0, 0, 0).applyMatrix4(m), top: V(0, rise, run).applyMatrix4(m), w });
    this.steps(w, rise, run, m, color);
    const ang = Math.atan2(rise, run), L = Math.hypot(rise, run);
    // a flat lip past the top tread: the feet roll off the slope onto a floor, not into a floor's edge
    this.solid(w, 0.2, 0.4, m.clone().multiply(T(0, rise - 0.1, run + 0.2)));
    return this.solid(w, 0.3, L, m.clone().multiply(T(0, rise / 2 - 0.15 * Math.cos(ang), run / 2 + 0.15 * Math.sin(ang), -ang, 0, 0)));
  }
  ladder(h: number, m: THREE.Matrix4): this {
    for (const s of [1, -1]) this.b.box(0.07, h, 0.07, WOOD.dark, m.clone().multiply(T(0.25 * s, h / 2, 0)));
    for (let y = 0.3; y < h; y += 0.4) this.b.box(0.5, 0.05, 0.05, WOOD.b, m.clone().multiply(T(0, y, 0)));
    return this;
  }
  fence(a: THREE.Vector3, c: THREE.Vector3, h = 0.9, solid = true): this {
    const L = a.distanceTo(c), n = Math.max(1, Math.round(L / 1.6));
    for (let i = 0; i <= n; i++) { const p = a.clone().lerp(c, i / n); this.post(h + 0.15, 0.07, T(p.x, p.y, p.z, 0, i, 0), WOOD.b); }
    this.beam(a.clone().add(V(0, h, 0)), c.clone().add(V(0, h, 0)), 0.045, WOOD.a).beam(a.clone().add(V(0, h * 0.5, 0)), c.clone().add(V(0, h * 0.5, 0)), 0.04, WOOD.a);
    if (solid) { const mid = a.clone().lerp(c, 0.5); this.solid(0.15, h + 0.4, L, T(mid.x, mid.y + h / 2, mid.z, 0, Math.atan2(c.x - a.x, c.z - a.z), 0)); }
    return this;
  }

  // ---------------------------------------------------------------- shelter
  /** Hut: w x d footprint centred on the matrix, floor at y = 0, door on +z. */
  hut(w: number, d: number, h: number, m: THREE.Matrix4, o: { wall?: number; roof?: number; trim?: number; thatch?: boolean; door?: boolean; window?: boolean; stilts?: number } = {}): this {
    const wall = o.wall ?? WOOD.pale, roof = o.roof ?? 0xd9a84a, trim = o.trim ?? WOOD.dark;
    if (o.stilts) { for (const sx of [1, -1]) for (const sz of [1, -1]) this.post(o.stilts + 0.2, 0.16, m.clone().multiply(T((w / 2 - 0.2) * sx, -o.stilts, (d / 2 - 0.2) * sz))); this.deck(w + 1.4, d + 1.4, m.clone()); }
    this.box(w, h, d, wall, m.clone().multiply(T(0, h / 2, 0)), 0.05);
    for (const sx of [1, -1]) for (const sz of [1, -1]) this.b.box(0.16, h, 0.16, trim, m.clone().multiply(T((w / 2) * sx, h / 2, (d / 2) * sz)), { jitter: 0.06 });
    this.b.box(w + 0.1, 0.14, d + 0.1, trim, m.clone().multiply(T(0, h, 0)), { jitter: 0.06 });
    // gabled roof (ridge along x)
    const rh = Math.min(w, d) * 0.55, ov = 0.45;
    const A = (x: number, y: number, z: number) => V(x, y, z).applyMatrix4(m);
    for (const s of [1, -1]) {
      const n = o.thatch ? 4 : 5;
      for (let i = 0; i < n; i++) {
        const x0 = -w / 2 - ov + ((w + ov * 2) * i) / n, x1 = -w / 2 - ov + ((w + ov * 2) * (i + 1)) / n;
        const c = mixc(roof, i % 2 ? 0x000000 : 0xffffff, 0.08);
        this.b.quad(A(x0, h + rh, 0), A(x1, h + rh, 0), A(x1, h - 0.15, (d / 2 + ov) * s), A(x0, h - 0.15, (d / 2 + ov) * s), c, true);
      }
    }
    for (const s of [1, -1]) this.b.quad(A((w / 2) * s, h, -d / 2), A((w / 2) * s, h, d / 2), A((w / 2) * s, h + rh, 0), A((w / 2) * s, h + rh, 0), wall, true);
    // the roof is solid too, so the chase camera stops at it instead of ending up inside the thatch
    for (const s of [1, -1]) {
      this.col.quad(A(-w / 2 - ov, h + rh, 0), A(w / 2 + ov, h + rh, 0), A(w / 2 + ov, h - 0.15, (d / 2 + ov) * s), A(-w / 2 - ov, h - 0.15, (d / 2 + ov) * s), 0xffffff, true);
      this.col.quad(A((w / 2) * s, h, -d / 2), A((w / 2) * s, h, d / 2), A((w / 2) * s, h + rh, 0), A((w / 2) * s, h + rh, 0), 0xffffff, true);
    }
    this.hasCol = true;
    this.b.box(w + ov * 2 + 0.2, 0.12, 0.12, trim, m.clone().multiply(T(0, h + rh, 0)));
    if (o.door !== false) { this.b.box(0.95, 1.75, 0.08, 0x3a2a24, m.clone().multiply(T(0, 0.875, d / 2 + 0.02))); this.b.box(1.15, 0.12, 0.14, trim, m.clone().multiply(T(0, 1.8, d / 2 + 0.03))); this.b.ico(0.05, 0, 0xffd24a, m.clone().multiply(T(0.3, 0.9, d / 2 + 0.08))); }
    if (o.window !== false) for (const s of [1, -1]) { this.b.box(0.7, 0.7, 0.08, glowc(0xffd88a, 0.28), m.clone().multiply(T((w / 2 - 0.9) * s, h * 0.58, d / 2 + 0.02))); this.b.box(0.82, 0.08, 0.12, trim, m.clone().multiply(T((w / 2 - 0.9) * s, h * 0.58 - 0.4, d / 2 + 0.04))).box(0.06, 0.7, 0.1, trim, m.clone().multiply(T((w / 2 - 0.9) * s, h * 0.58, d / 2 + 0.04))); }
    return this;
  }
  /** Lean-to / tent: ridge along z, open at +z. */
  tent(w: number, d: number, h: number, m: THREE.Matrix4, color = 0xe8dcc0, stripe = 0xd9584a): this {
    const A = (x: number, y: number, z: number) => V(x, y, z).applyMatrix4(m);
    const n = 4;
    for (let i = 0; i < n; i++) {
      const z0 = -d / 2 + (d * i) / n, z1 = -d / 2 + (d * (i + 1)) / n, c = i % 2 ? stripe : color;
      this.b.quad(A(0, h, z0), A(0, h, z1), A(w / 2, 0, z1), A(w / 2, 0, z0), c, true).quad(A(0, h, z1), A(0, h, z0), A(-w / 2, 0, z0), A(-w / 2, 0, z1), c, true);
    }
    this.b.quad(A(0, h, -d / 2), A(w / 2, 0, -d / 2), A(0, 0, -d / 2), A(-w / 2, 0, -d / 2), mixc(color, 0x000000, 0.12), true);
    this.post(h + 0.25, 0.05, m.clone().multiply(T(0, 0, d / 2)), WOOD.dark).post(h + 0.25, 0.05, m.clone().multiply(T(0, 0, -d / 2)), WOOD.dark);
    this.solid(w * 0.7, h * 0.7, d, m.clone().multiply(T(0, h * 0.35, -0.2)));
    return this;
  }
  /** Sail-cloth awning on four posts. */
  awning(w: number, d: number, h: number, m: THREE.Matrix4, color = 0xe8dcc0, stripe = 0x3f9a9a): this {
    const A = (x: number, y: number, z: number) => V(x, y, z).applyMatrix4(m);
    for (const sx of [1, -1]) for (const sz of [1, -1]) this.post(h + (sz > 0 ? -0.3 : 0.2), 0.07, m.clone().multiply(T((w / 2) * sx, 0, (d / 2) * sz)), WOOD.dark);
    const n = 5;
    for (let i = 0; i < n; i++) { const x0 = -w / 2 - 0.2 + ((w + 0.4) * i) / n, x1 = -w / 2 - 0.2 + ((w + 0.4) * (i + 1)) / n; this.b.quad(A(x0, h + 0.2, -d / 2 - 0.2), A(x1, h + 0.2, -d / 2 - 0.2), A(x1, h - 0.3, d / 2 + 0.3), A(x0, h - 0.3, d / 2 + 0.3), i % 2 ? stripe : color, true); }
    return this;
  }

  // ---------------------------------------------------------------- clutter
  crate(s: number, m: THREE.Matrix4, color: number = WOOD.a): this {
    this.box(s, s, s, color, m.clone().multiply(T(0, s / 2, 0)), 0.07);
    for (const y of [0.08, s - 0.08]) this.b.box(s + 0.05, 0.1, s + 0.05, WOOD.dark, m.clone().multiply(T(0, y, 0)), { jitter: 0.05 });
    return this;
  }
  barrel(m: THREE.Matrix4, color: number = WOOD.b, s = 1): this {
    this.b.lathe([[0.3 * s, 0], [0.38 * s, 0.45 * s], [0.3 * s, 0.9 * s], [0.001, 0.9 * s]], 7, (p) => (Math.abs(p.y - 0.2 * s) < 0.05 * s || Math.abs(p.y - 0.7 * s) < 0.05 * s ? 0x5a6478 : color), m, { jitter: 0.06 });
    return this.solidCyl(0.36 * s, 0.9 * s, m, 6);
  }
  sack(m: THREE.Matrix4, color = 0xd9c9a0): this { this.b.ico(0.32, 1, color, m.clone().multiply(T(0, 0.24, 0, 0, 0, 0, 1, 0.8, 0.85)), { jitter: 0.05, wobble: 0.04 }).cone(0.07, 0.14, 4, color, m.clone().multiply(T(0, 0.46, 0))); return this; }
  /** Campfire: stone ring, logs and a cooking pot. Flames are a VFX at the 'fire' anchor. */
  campfire(m: THREE.Matrix4, pot = true): this {
    for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; this.b.ico(0.17, 0, mixc(STONE.b, STONE.dark, (i % 3) / 3), m.clone().multiply(T(Math.cos(a) * 0.62, 0.06, Math.sin(a) * 0.62, i, i * 2, 0)), { jitter: 0.08 }); }
    for (let i = 0; i < 4; i++) { const a = i * 1.57 + 0.4; this.b.cyl(0.07, 0.08, 0.75, 5, mixc(0x4a3428, 0x2a1c18, i / 4), m.clone().multiply(T(Math.cos(a) * 0.32, 0.05, Math.sin(a) * 0.32, 0, -a, 1.05)), { jitter: 0.08 }); }
    this.b.ico(0.2, 0, glowc(0xff9a3a, 1.2), m.clone().multiply(T(0, 0.12, 0, 0, 0, 0, 1, 0.5, 1)));
    if (pot) {
      for (const s of [1, -1]) this.b.cyl(0.035, 0.04, 1.5, 4, WOOD.dark, m.clone().multiply(T(0.85 * s, 0, 0, 0, 0, 0.12 * s)));
      this.b.cyl(0.03, 0.03, 1.75, 4, WOOD.dark, m.clone().multiply(T(-0.87, 1.4, 0, 0, 0, -Math.PI / 2)));
      this.b.lathe([[0.001, 0], [0.2, 0.02], [0.27, 0.2], [0.24, 0.36], [0.2, 0.36], [0.001, 0.3]], 7, 0x3a3a48, m.clone().multiply(T(0, 0.82, 0)), { jitter: 0.06 }).cyl(0.012, 0.012, 0.25, 3, 0x3a3a48, m.clone().multiply(T(0, 1.15, 0)));
    }
    const p = V(0, 0.3, 0).applyMatrix4(m);
    this.anchors.fire = p;
    this.light(p.x, p.y + 0.5, p.z, 0xff9a4a, 11);
    return this.solidCyl(0.5, 0.4, m, 6);
  }
  lanternPost(m: THREE.Matrix4, h = 2.6, color = 0xffc878): this {
    this.post(h, 0.07, m, WOOD.dark);
    this.b.box(0.5, 0.06, 0.06, WOOD.dark, m.clone().multiply(T(0.2, h - 0.1, 0)));
    this.b.cyl(0.11, 0.09, 0.26, 5, glowc(color, 1.3), m.clone().multiply(T(0.4, h - 0.5, 0)), { jitter: 0.03 }).cone(0.16, 0.12, 5, 0x3a3a48, m.clone().multiply(T(0.4, h - 0.24, 0)));
    const p = V(0.4, h - 0.4, 0).applyMatrix4(m);
    return this.light(p.x, p.y, p.z, color, 8);
  }
  /** Notice board on two posts, facing +z. */
  board(m: THREE.Matrix4, w = 1.8, h = 1.2): this {
    for (const s of [1, -1]) this.post(2.3, 0.08, m.clone().multiply(T((w / 2) * s, 0, 0)), WOOD.dark);
    this.box(w, h, 0.1, WOOD.pale, m.clone().multiply(T(0, 1.55, 0)), 0.05);
    this.b.box(w + 0.3, 0.14, 0.5, WOOD.red, m.clone().multiply(T(0, 2.3, 0.05, 0.25, 0, 0)), { jitter: 0.05 });
    const papers: [number, number, number, number][] = [[-0.55, 1.75, 0xfff4d8, 0.1], [0.05, 1.8, 0xffe8b8, -0.08], [0.55, 1.65, 0xfff4d8, 0.05], [-0.3, 1.25, 0xf0e0c0, -0.12], [0.35, 1.2, 0xfff4d8, 0.1]];
    for (const [x, y, c, r] of papers) { this.b.box(0.38, 0.46, 0.02, c, m.clone().multiply(T(x, y, 0.065, 0, 0, r)), { jitter: 0.02 }); this.b.ico(0.03, 0, 0xd9483a, m.clone().multiply(T(x, y + 0.18, 0.09))); }
    return this;
  }
  sign(m: THREE.Matrix4, color: number = WOOD.pale): this {
    this.post(1.5, 0.06, m, WOOD.dark);
    this.b.box(0.9, 0.34, 0.07, color, m.clone().multiply(T(0.2, 1.3, 0, 0, 0, 0.06)), { jitter: 0.05 }).cone(0.2, 0.24, 3, color, m.clone().multiply(T(0.72, 1.33, 0, 0, 0, -Math.PI / 2 + 0.06), ), { jitter: 0.05 });
    return this;
  }
  /** Fish drying rack / net frame. */
  rack(m: THREE.Matrix4): this {
    for (const s of [1, -1]) this.post(1.7, 0.05, m.clone().multiply(T(1.1 * s, 0, 0, 0, 0, 0.08 * s)), WOOD.dark);
    this.b.cyl(0.035, 0.035, 2.4, 4, WOOD.b, m.clone().multiply(T(-1.2, 1.62, 0, 0, 0, -Math.PI / 2)));
    for (let i = 0; i < 5; i++) this.b.cone(0.09, 0.42, 4, [0xff9a7a, 0xb8c8e0, 0xffd88a][i % 3], m.clone().multiply(T(-0.8 + i * 0.4, 1.12, 0, 0, i, 0, 0.5, 1, 1)), { jitter: 0.06 });
    return this;
  }
  /** Bell on a driftwood frame (tide bells). */
  bell(m: THREE.Matrix4, s = 1): this {
    for (const k of [1, -1]) this.post(2.6 * s, 0.11 * s, m.clone().multiply(T(0.8 * s * k, 0, 0, 0, 0, 0.1 * k)), WOOD.drift);
    this.b.cyl(0.08 * s, 0.08 * s, 2.0 * s, 5, WOOD.drift, m.clone().multiply(T(-1.0 * s, 2.5 * s, 0, 0, 0, -Math.PI / 2)));
    this.b.lathe([[0.001, 0.62], [0.16, 0.6], [0.26, 0.42], [0.3, 0.14], [0.42, 0], [0.36, 0], [0.001, 0.1]], 8, (p) => mixc(0xffd24a, 0xc98a2a, p.y > 0.3 * s ? 0 : 0.5), m.clone().multiply(T(0, 1.72 * s, 0, 0, 0, 0, s, s, s)), { jitter: 0.06 });
    this.b.ico(0.09 * s, 0, 0x7a5a2a, m.clone().multiply(T(0, 1.7 * s, 0)));
    return this.solid(1.4 * s, 2.4 * s, 0.5 * s, m.clone().multiply(T(0, 1.2 * s, 0)));
  }
  /** Treasure chest (closed). */
  chest(m: THREE.Matrix4, gold = false): this {
    const c = gold ? 0xd9a03a : WOOD.b;
    this.box(1.0, 0.5, 0.65, c, m.clone().multiply(T(0, 0.25, 0)), 0.06);
    this.b.cyl(0.33, 0.33, 1.0, 6, mixc(c, 0x000000, 0.12), m.clone().multiply(T(-0.5, 0.5, 0, 0, 0, -Math.PI / 2, 1, 1, 1)), { jitter: 0.06 });
    for (const x of [-0.36, 0.36]) this.b.box(0.1, 0.56, 0.7, 0xffd24a, m.clone().multiply(T(x, 0.3, 0)));
    this.b.box(0.16, 0.2, 0.06, 0xffe07a, m.clone().multiply(T(0, 0.5, 0.34)));
    return this;
  }

  // ---------------------------------------------------------------- masonry
  /** Stone block wall segment between two points on the ground. */
  wall(a: THREE.Vector3, c: THREE.Vector3, h: number, thick = 0.8, color: number = STONE.a, crenel = false): this {
    const L = a.distanceTo(c), yaw = Math.atan2(c.x - a.x, c.z - a.z), mid = a.clone().lerp(c, 0.5);
    const m = T(mid.x, Math.min(a.y, c.y), mid.z, 0, yaw, 0);
    this.box(thick, h, L, (p) => mixc(color, 0x000000, (Math.floor(p.y / 0.7) + Math.floor(p.z / 1.3)) % 2 ? 0.08 : 0), m.clone().multiply(T(0, h / 2, 0)), 0.07);
    if (crenel) for (let z = -L / 2 + 0.5; z < L / 2; z += 1.6) this.b.box(thick + 0.1, 0.6, 0.8, color, m.clone().multiply(T(0, h + 0.3, z)), { jitter: 0.07 });
    return this;
  }
  column(h: number, r: number, m: THREE.Matrix4, color: number = STONE.white, broken = false): this {
    this.b.cyl(r * 1.4, r * 1.5, 0.3, 6, color, m, { jitter: 0.06 }).cyl(r * 0.9, r, h - 0.3, 7, (p) => mixc(color, 0x000000, Math.floor(p.y / 1.2) % 2 ? 0.07 : 0), m.clone().multiply(T(0, 0.3, 0)), { jitter: 0.06 });
    if (!broken) this.b.cyl(r * 1.5, r * 1.1, 0.3, 6, color, m.clone().multiply(T(0, h, 0)), { jitter: 0.06 });
    else this.b.cone(r * 0.9, r * 0.8, 5, color, m.clone().multiply(T(0, h, 0, 0.3, 0, 0.2)), { jitter: 0.08 });
    return this.solidCyl(r * 1.1, h, m, 6);
  }
  arch(w: number, h: number, thick: number, m: THREE.Matrix4, color: number = STONE.a): this {
    for (const s of [1, -1]) this.box(thick, h, thick, color, m.clone().multiply(T((w / 2 + thick / 2) * s, h / 2, 0)), 0.07);
    const n = 7;
    for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * Math.PI; this.b.box(thick * 1.05, (Math.PI * (w / 2 + thick / 2)) / n * 1.05, thick, mixc(color, 0x000000, i % 2 ? 0.08 : 0), m.clone().multiply(T(Math.cos(a) * (w / 2 + thick / 2), h + Math.sin(a) * (w / 2 + thick / 2), 0, 0, 0, a)), { jitter: 0.07 }); }
    this.solid(w + thick * 2, thick, thick, m.clone().multiply(T(0, h + w / 2 + thick / 2, 0)));
    return this;
  }
  /** Round tower: walls solid, flat walkable top at y = h. */
  tower(r: number, h: number, m: THREE.Matrix4, color: number = STONE.white, band: number | null = 0xd9483a, seg = 10): this {
    this.b.lathe([[r * 1.12, 0], [r * 1.0, h * 0.12], [r * 0.82, h]], seg, (p) => (band !== null && Math.floor((p.y / h) * 5) % 2 === 1 ? band : mixc(color, 0x000000, Math.floor(p.y / 1.1) % 2 ? 0.05 : 0)), m, { jitter: 0.05 });
    return this.solidCyl(r * 0.95, h, m, seg);
  }
  /** Cone or dome roof. */
  roofCone(r: number, h: number, m: THREE.Matrix4, color = 0xd9483a, seg = 8): this { this.b.cone(r, h, seg, (p) => mixc(color, 0x000000, Math.floor(p.y / 0.5) % 2 ? 0.08 : 0), m, { jitter: 0.06 }); return this; }
  /** Glowing crystal lamp (Dry Deep, beacons). */
  crystalLamp(m: THREE.Matrix4, color = 0x5ff0ff, s = 1): this {
    this.b.cyl(0.14 * s, 0.2 * s, 1.5 * s, 5, STONE.deep, m, { jitter: 0.07 }).octa(0.28 * s, glowc(color, 1.3), m.clone().multiply(T(0, 1.85 * s, 0, 0, 0.5, 0, 1, 1.5, 1)), { jitter: 0.05 });
    const p = V(0, 1.85 * s, 0).applyMatrix4(m);
    return this.light(p.x, p.y, p.z, color, 10 * s, false);
  }

  /** Finished meshes. */
  build(): { geometry: THREE.BufferGeometry; collision: THREE.BufferGeometry | null; solids: SiteSolids; /** builds the same site for the distance, once the far kit is loaded (render/sites.ts); nothing where it would not save enough to be worth its memory */ far?: () => THREE.BufferGeometry | undefined } {
    const proxied = this.kit.some((k) => k.proxy && hasKit(k.name));
    let base = this.b.build();
    const codeVerts = base.getAttribute('position').count;
    let shadowOnly = 0;
    if (proxied && this.shadowB.pos.length) {
      // [proxy | code]: the proxy in front, so the main pass starts after it and the shadow pass starts with it
      const sh = this.shadowB.build(), both = new THREE.BufferGeometry();
      shadowOnly = sh.getAttribute('position').count;
      for (const name of ['position', 'normal', 'color']) {
        const a = sh.getAttribute(name), c = base.getAttribute(name);
        if (!a || !c) continue;
        const arr = new Float32Array(a.array.length + c.array.length);
        arr.set(a.array as Float32Array); arr.set(c.array as Float32Array, a.array.length);
        both.setAttribute(name, new THREE.BufferAttribute(arr, 3));
      }
      base = both;
    }
    const geometry = placeKit(base, this.kit);
    // the far geometry, built later: the code-built part again ([proxy | code | kit] in `geometry`), then the far kit
    const kit = this.kit;
    const far = wantFarKit() && kit.length ? () => {
      const farBase = new THREE.BufferGeometry();
      for (const name of ['position', 'normal', 'color']) {
        const a = geometry.getAttribute(name);
        if (a) farBase.setAttribute(name, new THREE.BufferAttribute((a.array as Float32Array).slice(shadowOnly * 3, (shadowOnly + codeVerts) * 3), 3));
      }
      const f = placeKit(farBase, kit.filter((k) => !k.near), true), n = f.getAttribute('position').count, main = geometry.getAttribute('position').count - shadowOnly;
      if (main - n >= FAR_WORTH * 3 && n < main * 0.85) return f;
      f.dispose();
      return undefined;
    } : undefined;
    if (proxied) {
      geometry.userData.shadowOnly = shadowOnly;
      geometry.userData.codeVerts = shadowOnly + codeVerts;
      geometry.userData.castTo ??= geometry.getAttribute('position').count;
    }
    return { geometry, collision: this.hasCol ? this.col.build() : null, solids: this.solids(), far };
  }

  /**
   * The colliders the physics builds (docs/SAVES.md): every solid box and cylinder as a convex hull of its own,
   * and the rest of `col` (roof and tread sheets: open surfaces) as one trimesh. A closed volume merged into a
   * trimesh is hollow to Rapier (a point inside it reads as open ground); a hull is solid all through.
   */
  private solids(): SiteSolids {
    const P = this.col.pos, hulls: Float32Array[] = [], sheet: number[] = [];
    let at = 0;
    for (const [a, b] of this.hullRanges) {
      for (let i = at; i < a; i++) sheet.push(P[i]);
      hulls.push(new Float32Array(P.slice(a, b)));
      at = b;
    }
    for (let i = at; i < P.length; i++) sheet.push(P[i]);
    return { hulls, sheets: sheet.length ? new Float32Array(sheet) : null };
  }
}
/** a site's colliders for the physics (Site.solids): convex hulls, and the open sheets as one trimesh */
export interface SiteSolids { hulls: Float32Array[]; sheets: Float32Array | null }
/** a far geometry is kept when it saves at least this many triangles (and 15% of the site) */
const FAR_WORTH = 4000;
