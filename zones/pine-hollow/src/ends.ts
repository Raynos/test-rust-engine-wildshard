// Things that leave at the same metres share a list of copies in the cook, up to eight, wherever in the zone they stand. A phone asks for a list by the ball round all of it, and inside that ball it always
// has it: two bundles of posts, listed with some from the town's other end, were loaded at the watermill 100 m below (29 December, a third of all it asks for there). So neighbours get metres of their own.
import { InstancedMesh, Vector3, type Mesh, type Object3D } from 'three';
import { far } from '@engine2/sdk';
import { marksOf } from '../../../packages/sdk/src/author.ts';

/** Metres between the ends of two neighbourhoods. Nobody sees it, and the cook puts things into one list only if their ends are the same to the last digit. */
export const APART = 0.02;
export interface Ball { x: number; y: number; z: number; r: number }
const join = (a: Ball, b: Ball): Ball => {
  const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z); if (d + b.r <= a.r) return a; if (d + a.r <= b.r) return b;
  const r = (d + a.r + b.r) / 2, t = (r - a.r) / d; return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t, r };
};
/** Neighbourhoods of eight at most, whose ball is no wider than `wide` metres, or 1.3 times the widest thing in it. */
export function neighbourhoods(balls: readonly Ball[], wide: number): number[][] {
  const left = new Set(balls.map((_, i) => i).sort((a, b) => balls[b].r - balls[a].r || a - b)), out: number[][] = [];
  for (const i of [...left]) {
    if (!left.delete(i)) continue;
    const one = [i], limit = Math.max(wide, 1.3 * balls[i].r); let ball = balls[i];
    while (one.length < 8) {
      let best = -1, next = ball; for (const k of left) { const j = join(ball, balls[k]); if (j.r <= limit && (best < 0 || j.r < next.r)) { best = k; next = j; } }
      if (best < 0) break;
      one.push(best); left.delete(best); ball = next;
    }
    out.push(one);
  }
  return out;
}
/** Gives every neighbourhood of the single things of this name an end of its own, and no neighbourhood reaches from one `room` into another. Copies of one shape stay as they are. */
export function neighbours(scene: Object3D, names: RegExp, wide = 60, room: (x: number, y: number, z: number) => string = () => ''): number {
  scene.updateMatrixWorld(true); const same = new Map<string, Mesh[]>(), uses = new Map<object, number>();
  scene.traverse((o) => { const m = o as Mesh; if (m.isMesh) uses.set(m.geometry, (uses.get(m.geometry) ?? 0) + 1); });
  scene.traverse((o) => {
    const m = o as Mesh, leaving = marksOf(m).leaving; if (!m.isMesh || (m as unknown as InstancedMesh).isInstancedMesh || !leaving?.gone || leaving.starts !== undefined || uses.get(m.geometry) !== 1 || !names.test(m.name)) return;
    const key = [leaving.gone, leaving.thin, leaving.loads, leaving.rounder].join(); same.set(key, [...(same.get(key) ?? []), m]);
  });
  let count = 0; const at = new Vector3();
  for (const list of same.values()) {
    const balls = list.map((m): Ball => { if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere(); const s = m.geometry.boundingSphere!; at.copy(s.center).applyMatrix4(m.matrixWorld); return { x: at.x, y: at.y, z: at.z, r: s.radius * m.matrixWorld.getMaxScaleOnAxis() }; });
    const rooms = new Map<string, number[]>(); balls.forEach((b, i) => { const r = room(b.x, b.y, b.z); rooms.set(r, [...(rooms.get(r) ?? []), i]); });
    [...rooms.values()].flatMap((own) => neighbourhoods(own.map((i) => balls[i]), wide).map((one) => one.map((i) => own[i]))).forEach((one, i) => { count++; for (const k of one) { const l = marksOf(list[k]).leaving!; far(list[k], 'none', { ...l, gone: l.gone! + i * APART, ...(l.loads === undefined ? {} : { loads: l.loads + i * APART }) }); } });
  }
  return count;
}
