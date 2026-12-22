// The giant tree's sprays are cards of 5 to 38 m with a picture of a fir bough on them. From 240 m on (nearer on a small screen) the
// engine draws only painted points, and a card without its picture is a sheet of green paper. So each card is cut along the outline of
// the bough in its picture: near by nothing changes, and far away it is still a bough with twigs.
import { BufferAttribute, BufferGeometry } from 'three';

/** Going round the bough in boughs.webp (`CELL.spruce`, in 512ths, from its top left): tips of the big twigs and the gaps between. */
const EDGE: [x: number, y: number][] = [
  [100, 512], [0, 422], [0, 342], [72, 340], [28, 250], [100, 258], [86, 176], [168, 62],
  [290, 0], [368, 40], [400, 160], [352, 224], [442, 242], [418, 330], [512, 376], [470, 505],
];
/** From side to side up the bough, so that a bent card stays bent. */
const TRIS = (() => {
  const out: number[] = [], n = EDGE.length; let l = 0, r = n - 1;
  while (l + 1 < r) { const up = (i: number): number => EDGE[i][1]; if (up(l + 1) >= up(r - 1) || r - 1 === l + 1) { out.push(l, r, l + 1); l++; } else { out.push(l, r, r - 1); r--; } }
  return out;
})();
/** Triangles of one bough. */
export const FROND = TRIS.length / 3;

/** Cards of three rows of three points, as the room's `card` makes them, turned into boughs. */
export function fronds(g: BufferGeometry): BufferGeometry {
  const names = Object.keys(g.attributes).filter((n) => n !== 'outline'), n = g.getAttribute('position').count / 9, m = EDGE.length, out = new BufferGeometry(); if (!Number.isInteger(n)) throw new Error('these are not cards of nine points');
  const at = EDGE.map(([x, y]) => [x / 512 * 2, (1 - y / 512) * 2]);
  for (const name of names) {
    const a = g.getAttribute(name) as BufferAttribute, size = a.itemSize, v = new Float32Array(n * m * size);
    for (let c = 0; c < n; c++) for (let i = 0; i < m; i++) for (let k = 0; k < size; k++) {
      const [x, y] = at[i], q = Math.min(1, Math.floor(x)), row = (j: number): number => { const p = (s: number): number => a.getComponent(c * 9 + j * 3 + s, k); return p(q) + (p(q + 1) - p(q)) * (x - q); };
      const [r0, r1, r2] = [row(0), row(1), row(2)];
      // A card's bend is a parabola through its rows; everything else runs straight from row to row.
      v[(c * m + i) * size + k] = name === 'position' ? r0 + (r1 - r0) * y + (r2 - 2 * r1 + r0) * y * (y - 1) / 2 : y < 1 ? r0 + (r1 - r0) * y : r1 + (r2 - r1) * (y - 1);
    }
    out.setAttribute(name, new BufferAttribute(v, size));
  }
  const index: number[] = []; for (let c = 0; c < n; c++) for (const i of TRIS) index.push(c * m + i); out.setIndex(index); out.name = g.name; return out;
}
