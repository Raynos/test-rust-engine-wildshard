// Where nothing may grow: in the ways down into the mines, and on whatever is built on the ground. The room keeps its ferns off those
// places one by one; here ferns and grass are maps with a point every two metres, and what grows is spread between the points.
import { Vector3, type InstancedMesh, type Mesh, type Object3D } from 'three';

/** Metres a side of a spot, half the map, and how many spots are in a row. */
const SPOT = 0.5, HALF = 250, ROW = (2 * HALF) / SPOT;
/** Metres round a built thing, up and down from the land, that count as on it; and square metres from which on it counts: ferns may stand round a post. */
const BELOW = 0.6, ABOVE = 1.2, LEAST = 3;
type Place = (x: number, z: number) => boolean;
/** `built` tells the things by their names; `open` says where the land itself is cut away. */
export function bareGround(scene: Object3D, built: (name: string) => boolean, ground: (x: number, z: number) => number, open: Place): { spots: number; at: Place; near: Place } {
  const on = new Uint8Array(ROW * ROW), a = new Vector3(), b = new Vector3(), c = new Vector3(), spot = (v: number): number => Math.floor((v + HALF) / SPOT);
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    const m = o as Mesh; if (!m.isMesh || (m as InstancedMesh).isInstancedMesh || !built(m.name)) return;
    const p = m.geometry.getAttribute('position'), idx = m.geometry.index;
    for (let t = 0, n = idx ? idx.count : p.count; t < n; t += 3) {
      [a, b, c].forEach((v, k) => v.fromBufferAttribute(p, idx ? idx.getX(t + k) : t + k).applyMatrix4(m.matrixWorld));
      const low = Math.min(a.y, b.y, c.y), high = Math.max(a.y, b.y, c.y), h = ground(a.x, a.z); if (low > h + 8 || high < h - 8) continue;
      const steps = Math.min(400, Math.max(1, Math.ceil(Math.max(a.distanceTo(b), a.distanceTo(c), b.distanceTo(c)) / (SPOT * 0.7))));
      for (let i = 0; i <= steps; i++) for (let j = 0; i + j <= steps; j++) {
        const u = i / steps, v = j / steps, x = a.x + (b.x - a.x) * u + (c.x - a.x) * v, z = a.z + (b.z - a.z) * u + (c.z - a.z) * v, y = a.y + (b.y - a.y) * u + (c.y - a.y) * v, land = ground(x, z);
        if (y > land - BELOW && y < land + ABOVE && Math.abs(x) < HALF && Math.abs(z) < HALF) on[spot(z) * ROW + spot(x)] = 1;
      }
    }
  });
  // Posts, stones and rails stand among the ferns; floors and houses don't.
  const seen = new Uint8Array(on.length);
  for (let s = 0; s < on.length; s++) {
    if (!on[s] || seen[s]) continue;
    const all = [s]; seen[s] = 1;
    for (let k = 0; k < all.length; k++) for (const next of [all[k] - 1, all[k] + 1, all[k] - ROW, all[k] + ROW]) if (on[next] && !seen[next]) { seen[next] = 1; all.push(next); }
    if (all.length * SPOT * SPOT < LEAST) for (const k of all) on[k] = 0;
  }
  for (let j = 0; j < ROW; j++) for (let i = 0; i < ROW; i++) if (open((i + 0.5) * SPOT - HALF, (j + 0.5) * SPOT - HALF)) on[j * ROW + i] = 1;
  const at: Place = (x, z) => Math.abs(x) < HALF && Math.abs(z) < HALF && on[spot(z) * ROW + spot(x)] === 1;
  // A point of the plants' map reaches two metres to each side, so it is bare when any spot in that square is.
  const reach = 2 / SPOT, near: Place = (x, z) => { for (let j = -reach; j < reach; j++) for (let i = -reach; i < reach; i++) if (at(x + (i + 0.5) * SPOT, z + (j + 0.5) * SPOT)) return true; return false; };
  return { spots: on.reduce((n, v) => n + v, 0), at, near };
}
