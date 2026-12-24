// The quarry's firs are three crossed squares with a fir in the picture. Past the reach of the zone's shaders the engine draws no
// pictures, and the squares stood there as dark slabs. So each fir also has its squares cut along the tree in the picture: near by
// both show the same, and from 120 m on only the cut one is left.
import { BufferAttribute, BufferGeometry } from 'three';

/** Up the tree: height, left edge, right edge, in parts of the square. The first is the crooked pine on the left of the picture, the second the fir on its right. */
const EDGES = [
  [[0.007, 0.368, 0.495], [0.219, 0.344, 0.432], [0.409, 0.027, 0.485], [0.424, 0.074, 0.605], [0.683, 0.106, 0.952], [0.761, 0.259, 0.905], [0.979, 0.252, 0.444]],
  [[0.079, 0.424, 0.47], [0.122, 0.07, 0.933], [0.175, 0.149, 0.907], [0.359, 0.061, 0.894], [0.659, 0.246, 0.743], [0.807, 0.324, 0.628], [0.978, 0.493, 0.493]],
];
/** When the whole squares have gone. */
export const SQUARES = { thin: 95, gone: 120 };

/** Squares of four points (foot left, foot right, top right, top left) cut along the tree in their picture. */
export function trimmed(g: BufferGeometry): BufferGeometry {
  const uv = g.getAttribute('uv'), squares = uv.count / 4, out = new BufferGeometry(), index: number[] = []; if (!Number.isInteger(squares)) throw new Error('firs: these are not squares');
  const edge = EDGES[+(uv.getX(1) > 0.75)], n = edge.length * 2;
  for (const [name, a] of Object.entries(g.attributes)) {
    const v = new Float32Array(squares * n * a.itemSize);
    for (let s = 0; s < squares; s++) edge.forEach(([y, l, r], i) => [l, r].forEach((x, side) => { for (let k = 0; k < a.itemSize; k++) {
      const [p, q, t, u] = [0, 1, 2, 3].map((c) => a.getComponent(s * 4 + c, k)); v[((s * n) + i * 2 + side) * a.itemSize + k] = (p + (q - p) * x) * (1 - y) + (u + (t - u) * x) * y;
    } }));
    out.setAttribute(name, new BufferAttribute(v, a.itemSize));
  }
  for (let s = 0; s < squares; s++) for (let i = 0; i + 1 < edge.length; i++) { const a = s * n + i * 2; index.push(a, a + 1, a + 3, a, a + 3, a + 2); }
  out.setIndex(new BufferAttribute(Uint32Array.from(index), 1)); return out;
}
