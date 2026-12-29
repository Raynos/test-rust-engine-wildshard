// The unseen walls over the rails of the Heartwood. The drawn rails hold, but who leaned on one for a few seconds slid along it, climbed on top
// and dropped down behind it, up to 26 m, or came round its end. The room's physics has a thin wall over each rail, up to 1.3 m over the floor.
// A wall holds from its front only, so its faces look at the floor beside it: at a drop to the one side that has some, at a stair's mouth to both.
import { BufferAttribute, BufferGeometry, Mesh, MeshBasicMaterial } from 'three';
import { solid } from '@engine2/sdk';
import type { Physics, Solid } from './cuts/solids.ts';

/** How far beside a wall its floor is looked for, and how far over and under the wall's foot: metres. The wood goes on for 0.4 m behind a rail. */
const BESIDE = 0.9, OVER = 1.2, UNDER = 1.4, CELL = 2;

/** The room's `addRibbon`: pairs of points, one straight over the other. */
const isWall = (s: Solid): boolean => s.kind === 'mesh' && s.verts.length >= 12 && s.verts.length % 6 === 0 && s.index.length === (s.verts.length / 6 - 1) * 6
  && Array.from({ length: s.verts.length / 6 }, (_, i) => i * 6).every((o) => s.verts[o] === s.verts[o + 3] && s.verts[o + 2] === s.verts[o + 5] && s.verts[o + 4] > s.verts[o + 1]);

/** Whether there is floor at a place, between two heights. */
function floorOf(solids: readonly Solid[]): (x: number, z: number, low: number, high: number) => boolean {
  const cells = new Map<string, number[][]>();
  for (const { verts: v, index } of solids) for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t] * 3, index[t + 1] * 3, index[t + 2] * 3], ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2], wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; if (ny < 0.6 * Math.hypot(nx, ny, nz)) continue;
    const xs = [v[a], v[b], v[c]], zs = [v[a + 2], v[b + 2], v[c + 2]], one = [v[a], v[a + 1], v[a + 2], ux, uz, wx, wz, nx / ny, nz / ny];
    for (let i = Math.floor(Math.min(...xs) / CELL); i <= Math.floor(Math.max(...xs) / CELL); i++) for (let k = Math.floor(Math.min(...zs) / CELL); k <= Math.floor(Math.max(...zs) / CELL); k++) {
      const key = `${i},${k}`, list = cells.get(key); if (list) list.push(one); else cells.set(key, [one]);
    }
  }
  return (x, z, low, high) => (cells.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? []).some(([ax, ay, az, ux, uz, wx, wz, sx, sz]) => {
    const px = x - ax, pz = z - az, d = ux * wz - uz * wx, p = (px * wz - pz * wx) / d, q = (ux * pz - uz * px) / d, y = ay - sx * px - sz * pz;
    return p >= 0 && q >= 0 && p + q <= 1 && y >= low && y <= high;
  });
}

/** One hidden mesh of all the walls that a builder gave this physics, and how many walls and metres that is. */
export function rails(physics: Physics, name: string): { mesh: Mesh; walls: number; metres: number; both: number } {
  const walls = physics.solids.filter(isWall), floor = floorOf(physics.solids.filter((s) => s.kind === 'mesh' && !isWall(s))), pos: number[] = [], index: number[] = []; let metres = 0, both = 0;
  for (const { verts: v } of walls) for (let o = 0; o + 6 < v.length; o += 6) {
    const dx = v[o + 6] - v[o], dz = v[o + 8] - v[o + 2], long = Math.hypot(dx, dz); if (long < 1e-4) continue;
    const x = (v[o] + v[o + 6]) / 2, y = (v[o + 1] + v[o + 7]) / 2, z = (v[o + 2] + v[o + 8]) / 2, at = pos.length / 3; metres += long;
    const [left, right] = [1, -1].map((s) => floor(x + s * (dz / long) * BESIDE, z - s * (dx / long) * BESIDE, y - UNDER, y + OVER));
    pos.push(...v.subarray(o, o + 12));
    if (left || !right) index.push(at, at + 1, at + 2, at + 1, at + 3, at + 2);
    if (right || !left) index.push(at, at + 2, at + 1, at + 1, at + 2, at + 3);
    if (left === right) both += long;
  }
  if (!walls.length) throw new Error(`the room gave no walls over the rails of ${name}`);
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setIndex(index);
  const mesh = solid(new Mesh(g, new MeshBasicMaterial({ name: 'unseen' })), { surface: 'wood', onFoot: true }); mesh.name = `rails of ${name}`; mesh.visible = false;
  return { mesh, walls: walls.length, metres, both };
}
