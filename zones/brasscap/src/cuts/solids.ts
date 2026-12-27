// Cut: the physics engine. The world only registers solids, so this keeps them as plain lists. No Rapier.
import { Vector3, type Quaternion } from 'three';
import { ConvexHull } from 'three/addons/math/ConvexHull.js';

const groups = (member: number, filter: number): number => ((member & 0xffff) << 16) | (filter & 0xffff);
/** Rock and props; platforms; thin guards that stop a body and never a camera; crowns only the camera keeps out of. */
export const GROUPS_WORLD = groups(1, 0xffff), GROUPS_PLATFORM = groups(2, 0xffff), GROUPS_RAIL = groups(16, 4), GROUPS_LENS = groups(32, 0xffff);
/** A fence with a fall past it: solid to everybody. */
export const GROUPS_GUARD_FENCE = groups(1 | 16, 0xffff);

export interface Solid { group: number; verts: number[]; index: number[] }
const BOX = [0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3];

export class Physics {
  readonly solids: Solid[] = [];
  addBox(c: Vector3, h: Vector3, q?: Quaternion, group = GROUPS_WORLD): Solid {
    const v: number[] = [], p = c.clone();
    for (let i = 0; i < 8; i++) { p.set(i & 4 ? h.x : -h.x, i & 2 ? h.y : -h.y, i & 1 ? h.z : -h.z); if (q) p.applyQuaternion(q); v.push(c.x + p.x, c.y + p.y, c.z + p.z); }
    const s = { group, verts: v, index: BOX }; this.solids.push(s); return s;
  }
  /** The skin round some points: a roof's, or a guard's on a slope. */
  addHull(at: Vector3, points: Float32Array, q?: Quaternion, group = GROUPS_WORLD): Solid {
    const all: Vector3[] = [], v: number[] = [], ix: number[] = [], known = new Map<Vector3, number>();
    for (let i = 0; i < points.length; i += 3) { const p = new Vector3().fromArray(points, i); if (q) p.applyQuaternion(q); all.push(p.add(at)); }
    const put = (p: Vector3): number => { let i = known.get(p); if (i === undefined) { known.set(p, (i = v.length / 3)); v.push(p.x, p.y, p.z); } return i; };
    for (const f of new ConvexHull().setFromPoints(all).faces) { const first = f.edge; let e = first.next; while (e.next !== first) { ix.push(put(first.head().point), put(e.head().point), put(e.next.head().point)); e = e.next; } }
    const s = { group, verts: v, index: ix }; this.solids.push(s); return s;
  }
  addTrimesh(verts: Float32Array, index: Uint32Array, group = GROUPS_WORLD): Solid { const s = { group, verts: Array.from(verts), index: Array.from(index) }; this.solids.push(s); return s; }
  /** Takes one away again: what a house was solid as before it had a room in it. */
  drop(s: unknown): void { const i = this.solids.indexOf(s as Solid); if (i >= 0) this.solids.splice(i, 1); }
  addCylinder(c: Vector3, half: number, r: number, group = GROUPS_WORLD): Solid {
    const n = r > 1 ? 12 : 8, R = r / Math.cos(Math.PI / n), v: number[] = [], ix: number[] = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, j = (i + 1) % n; v.push(c.x + Math.cos(a) * R, c.y + half, c.z + Math.sin(a) * R, c.x + Math.cos(a) * R, c.y - half, c.z + Math.sin(a) * R);
      ix.push(i * 2, j * 2, i * 2 + 1, j * 2, j * 2 + 1, i * 2 + 1); if (i > 1) ix.push(0, i * 2, i * 2 - 2, 1, i * 2 - 1, i * 2 + 1);
    }
    const s = { group, verts: v, index: ix }; this.solids.push(s); return s;
  }
}
