// The steep galleries of the mine have a floor of coarse rock: some facets are steeper than anybody can walk, though the way as a whole isn't.
// So an unseen floor follows the rock there as a smooth slope, about a hand above its middle height.
import { BufferAttribute, BufferGeometry, Matrix4, Mesh, Vector3, type Object3D } from 'three';
import { solid, type Zone } from '@engine2/sdk';
import { galleryPath } from './room/world/mines.ts';

/** The galleries, where the zone's middle lies in the room, half the floor's width, how far apart its rows are, and over how many metres it is smoothed. */
const STEEP = ['winze_1', 'winze_3', 'sump_winze', 'lode_way', 'back_door', 'drain'], MIDDLE = 250, HALF = 1.4, ROW = 1, SMOOTH = 2.5, OVER = 0.08;
const CELL = 2, cell = (x: number, z: number): number => Math.floor(x / CELL) * 65536 + Math.floor(z / CELL);

/** The rock's height by place: the highest under a point, from a step over it down to 3 m below. */
function heights(rock: readonly Mesh[], wanted: ReadonlySet<number>): (x: number, y: number, z: number) => number | null {
  const grid = new Map<number, number[][]>(), v = new Vector3(), m = new Matrix4();
  for (const mesh of rock) {
    m.identity(); for (let o: Object3D | null = mesh; o; o = o.parent) { if (o.matrixAutoUpdate) o.updateMatrix(); m.premultiply(o.matrix); }
    const p = mesh.geometry.getAttribute('position'), i = mesh.geometry.index, n = i ? i.count : p.count;
    for (let t = 0; t < n; t += 3) {
      const T: number[] = [];
      for (let k = 0; k < 3; k++) { v.fromBufferAttribute(p, i ? i.getX(t + k) : t + k).applyMatrix4(m); T.push(v.x, v.y, v.z); }
      const last = [0, 2].map((k) => Math.floor(Math.max(T[k], T[k + 3], T[k + 6]) / CELL));
      for (let a = Math.floor(Math.min(T[0], T[3], T[6]) / CELL); a <= last[0]; a++) for (let b = Math.floor(Math.min(T[2], T[5], T[8]) / CELL); b <= last[1]; b++) {
        const k = a * 65536 + b; if (!wanted.has(k)) continue;
        const list = grid.get(k); if (list) list.push(T); else grid.set(k, [T]);
      }
    }
  }
  return (x, y, z) => {
    let best: number | null = null;
    for (const T of grid.get(cell(x, z)) ?? []) {
      const d = (T[3] - T[0]) * (T[8] - T[2]) - (T[6] - T[0]) * (T[5] - T[2]); if (!d) continue;
      const u = ((x - T[0]) * (T[8] - T[2]) - (T[6] - T[0]) * (z - T[2])) / d, w = ((T[3] - T[0]) * (z - T[2]) - (x - T[0]) * (T[5] - T[2])) / d; if (u < 0 || w < 0 || u + w > 1) continue;
      const h = T[1] + (T[4] - T[1]) * u + (T[7] - T[1]) * w; if (h < y + 1.2 && h > y - 3 && (best === null || h > best)) best = h;
    }
    return best;
  };
}

export function winzes(zone: Zone, rock: readonly Mesh[]): string[] {
  const told: string[] = [], SPOTS = [-1.2, -0.8, -0.4, 0, 0.4, 0.8, 1.2];
  const ways = STEEP.map((id) => {
    const path = galleryPath(id), n = Math.ceil(path.length / ROW);
    return { id, at: Array.from({ length: n + 1 }, (_, r) => {
      const s = Math.min(path.length - 1e-3, path.length * r / n); let k = path.cum.findIndex((c) => c > s); if (k < 1) k = path.pts.length - 1;
      const a = path.pts[k - 1], b = path.pts[k], f = (s - path.cum[k - 1]) / (path.cum[k] - path.cum[k - 1]), l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
      return { s, mid: a.map((q, c) => q + (b[c] - q) * f - MIDDLE), side: [-(b[2] - a[2]) / l, (b[0] - a[0]) / l] };
    }) };
  });
  const wanted = new Set(ways.flatMap((g) => g.at.flatMap(({ mid, side }) => SPOTS.map((w) => cell(mid[0] + side[0] * w, mid[2] + side[1] * w))))), rockAt = heights(rock, wanted);
  for (const { id, at } of ways) {
    // how far the rock is over the path: the middle one of a row's readings, then smoothed along the way
    const off = at.map(({ mid, side }) => {
      const all = SPOTS.map((w) => rockAt(mid[0] + side[0] * w, mid[1], mid[2] + side[1] * w)).filter((h) => h !== null).map((h) => h - mid[1]).sort((a, b) => a - b);
      const half = all[all.length >> 1]; return all.length && Math.abs(half) < 1 ? half : null;     // (further off it is another ledge, outside the drain's mouth)
    });
    if (off.filter((o) => o === null).length > at.length / 4) throw new Error(`brasscap: ${id} has no rock under it`);
    const pos: number[] = [], index: number[] = [], high: number[] = [];
    at.forEach(({ s, mid, side }, r) => {
      let sum = 0, weight = 0;
      at.forEach((b, q) => { const o = off[q], w = Math.exp(-(((b.s - s) / SMOOTH) ** 2)); if (o !== null && w > .01) { sum += o * w; weight += w; } });
      high.push(mid[1] + (weight ? sum / weight : 0) + OVER);
      for (const w of [-HALF, HALF]) pos.push(mid[0] + side[0] * w, high[r], mid[2] + side[1] * w);
      // (it faces up: `side` points to the right of the way)
      if (r) { const a = (r - 1) * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    });
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3)); g.setIndex(index); g.computeVertexNormals();
    if (g.getAttribute('normal').getY(0) < 0) throw new Error(`brasscap: the floor of ${id} faces down`);
    const steep = Math.max(...at.slice(1).map((b, r) => Math.atan(Math.abs(high[r + 1] - high[r]) / Math.hypot(b.mid[0] - at[r].mid[0], b.mid[2] - at[r].mid[2])) * 180 / Math.PI));
    const mesh = solid(new Mesh(g), { surface: 'stone', always: true }); mesh.name = `solid floor of ${id}`; mesh.visible = false; zone.add(mesh);
    told.push(`${id}: ${index.length / 3} triangles, ${steep.toFixed(0)} degrees at most`);
  }
  return told;
}
