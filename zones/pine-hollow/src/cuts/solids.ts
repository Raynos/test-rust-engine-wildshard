// Cut: the physics engine. While it builds, the world only adds solids, so this keeps them as plain triangles. No Rapier.
import { Quaternion, Vector3 } from 'three';
import { ConvexHull } from 'three/addons/math/ConvexHull.js';

export const Layer = { World: 1, Enemy: 2, Player: 4, Trigger: 8, Prop: 16, Ward: 32 } as const;
export type Layer = number;
export interface Quat { x: number; y: number; z: number; w: number }
export interface Solid { kind: 'mesh' | 'box' | 'cylinder' | 'hull'; label: string; tag: unknown; layer: number; verts: Float32Array; index: Uint32Array; on: boolean; moves: boolean; half?: [number, number, number] }

const CUBE = new Uint32Array([0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3]);
const q = new Quaternion(), v = new Vector3();

export class Physics {
  readonly solids: Solid[] = [];
  readonly labels = new Map<number, string>(); label = '';
  readonly uprights: { x: number; y: number; z: number; hh: number; r: number; handle: number; label: string }[] = [];
  readonly noStand = new Set<number>(); readonly volumes = new Set<number>();
  readonly shells: { handle: number; inside(x: number, y: number, z: number): boolean }[] = [];
  ground: unknown = null;
  /** Doors: what opens and shuts is set down here by the room after it is added. */
  readonly moving = { add: (h: number): void => { this.solids[h].moves = true; } };

  #add(kind: Solid['kind'], verts: Float32Array, index: Uint32Array, tag: unknown, layer: number): number {
    this.solids.push({ kind, label: this.label, tag, layer, verts, index, on: true, moves: false });
    if (this.label) this.labels.set(this.solids.length - 1, this.label);
    return this.solids.length - 1;
  }
  addTrimesh(verts: Float32Array, index: Uint32Array, tag?: unknown, layer: number = Layer.World): number { return this.#add('mesh', verts, index, tag, layer); }
  addBox(x: number, y: number, z: number, hx: number, hy: number, hz: number, turn?: Quat, tag?: unknown, layer: number = Layer.World): number {
    const h = this.#add('box', new Float32Array(24), CUBE, tag, layer);
    this.solids[h].half = [hx, hy, hz]; this.moveCollider(h, x, y, z, turn);
    return h;
  }
  addCylinder(x: number, y: number, z: number, half: number, r: number, tag?: unknown, layer: number = Layer.World, _fades = true): number {
    const n = r > 3 ? 24 : r > 0.8 ? 12 : 8, R = r / Math.cos(Math.PI / n), out = new Float32Array(n * 6), index: number[] = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, j = (i + 1) % n;
      out.set([x + Math.cos(a) * R, y + half, z + Math.sin(a) * R, x + Math.cos(a) * R, y - half, z + Math.sin(a) * R], i * 6);
      index.push(i * 2, j * 2, i * 2 + 1, j * 2, j * 2 + 1, i * 2 + 1); if (i > 1) index.push(0, i * 2, i * 2 - 2, 1, i * 2 - 1, i * 2 + 1);
    }
    const h = this.#add('cylinder', out, new Uint32Array(index), tag, layer);
    this.uprights.push({ x, y, z, hh: half, r, handle: h, label: this.label });
    return h;
  }
  /** -1 when the points are flat or too few, as in the room. */
  addHull(points: Float32Array, tag?: unknown, layer: number = Layer.World): number {
    const list = Array.from({ length: points.length / 3 }, (_, i) => new Vector3().fromArray(points, i * 3));
    if (list.length < 4) return -1;
    const verts: number[] = [];
    for (const f of new ConvexHull().setFromPoints(list).faces) {
      const first = f.edge!;
      for (let e = first.next!; e.next !== first; e = e.next!) for (const c of [first, e, e.next!]) { const p = c.head().point; verts.push(p.x, p.y, p.z); }
    }
    if (!verts.length) return -1;
    return this.#add('hull', new Float32Array(verts), Uint32Array.from({ length: verts.length / 3 }, (_, i) => i), tag, layer);
  }
  setEnabled(h: number, on: boolean): void { this.solids[h].on = on; }
  /** A door sets its own leaf in place as it is built; only boxes move. */
  moveCollider(h: number, x: number, y: number, z: number, turn?: Quat): void {
    const s = this.solids[h]; if (!s.half) throw new Error(`the room moved a ${s.kind} (${s.label}) while it was being built; only boxes can move`);
    const [hx, hy, hz] = s.half; if (turn) q.set(turn.x, turn.y, turn.z, turn.w); else q.identity();
    for (let i = 0; i < 8; i++) v.set(i & 4 ? hx : -hx, i & 2 ? hy : -hy, i & 1 ? hz : -hz).applyQuaternion(q).add({ x, y, z }).toArray(s.verts, i * 3);
  }
  isMesh(h: number): boolean { return this.solids[h].kind === 'mesh'; }
  tagOf(h: number): unknown { return this.solids[h].tag; }
  raycast(..._: unknown[]): never { throw new Error('the room asked its physics for a ray while it was being built'); }
  sphereCast(..._: unknown[]): never { return this.raycast(); }
  capsuleCast(..._: unknown[]): never { return this.raycast(); }
  overlapSphere(..._: unknown[]): never { return this.raycast(); }
}
