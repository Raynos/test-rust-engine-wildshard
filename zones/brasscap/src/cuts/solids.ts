// Cut: the physics engine. The world only registers solids, so this keeps them as plain lists. No Rapier.
import type { Quaternion, Vector3 } from 'three';

const groups = (member: number, filter: number): number => ((member & 0xffff) << 16) | (filter & 0xffff);
/** Rock and props; platforms; thin guards that stop a body and never a camera; crowns only the camera keeps out of. */
export const GROUPS_WORLD = groups(1, 0xffff), GROUPS_PLATFORM = groups(2, 0xffff), GROUPS_RAIL = groups(16, 4), GROUPS_LENS = groups(32, 0xffff);

export interface Solid { group: number; verts: number[]; index: number[] }
const BOX = [0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3];

export class Physics {
  readonly solids: Solid[] = [];
  addBox(c: Vector3, h: Vector3, q?: Quaternion, group = GROUPS_WORLD): Solid {
    const v: number[] = [], p = c.clone();
    for (let i = 0; i < 8; i++) { p.set(i & 4 ? h.x : -h.x, i & 2 ? h.y : -h.y, i & 1 ? h.z : -h.z); if (q) p.applyQuaternion(q); v.push(c.x + p.x, c.y + p.y, c.z + p.z); }
    const s = { group, verts: v, index: BOX }; this.solids.push(s); return s;
  }
  addCylinder(c: Vector3, half: number, r: number, group = GROUPS_WORLD): Solid {
    const n = r > 1 ? 12 : 8, R = r / Math.cos(Math.PI / n), v: number[] = [], ix: number[] = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, j = (i + 1) % n; v.push(c.x + Math.cos(a) * R, c.y + half, c.z + Math.sin(a) * R, c.x + Math.cos(a) * R, c.y - half, c.z + Math.sin(a) * R);
      ix.push(i * 2, j * 2, i * 2 + 1, j * 2, j * 2 + 1, i * 2 + 1); if (i > 1) ix.push(0, i * 2, i * 2 - 2, 1, i * 2 - 1, i * 2 + 1);
    }
    const s = { group, verts: v, index: ix }; this.solids.push(s); return s;
  }
}
