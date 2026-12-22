import { hexRgb, KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder } from '../../util/meshBuilder.ts';
import { PI, V } from '../kitewick/craft.ts';
import { gold, insignia, patchwork, pitch, wine } from './insignia.ts';
import type { Point, Scrap } from './insignia.ts';

export type Shape = 'main' | 'aft' | 'fore';
export interface Cut {
  shape: Shape;
  half: number;
  drop: number;
  port: number;
  starboard: number;
}

/** Notches measured from the foot of the sewn panel, left to right.
 * The lower yard comes in under the clew of the mainsail. */
const heels = {
  main: [0.03, 0.081, 0.008, 0.018, 0, 0.112, 0.025, 0.172, 0.159, 0.033, 0.006, 0.064, 0.006, 0.019, 0, 0.035, 0.012, 0.019, 0, 0.076, 0.013, 0.007, 0.016, 0.135, 0.061, 0.001, 0.018, 0.009, 0.206, 0.362, 0.061, 0.008, 0.035],
  aft: [0.39, 0.36, 0.249, 0.108, 0.127, 0, 0.164, 0.062, 0.006, 0.064, 0.027, 0.027, 0, 0.034, 0.031, 0.019, 0.158, 0.078, 0.013, 0.003, 0.016, 0.113, 0.041, 0.075, 0],
  fore: [0.017, 0.117, 0.01, 0.204, 0.111, 0, 0.027, 0.09, 0.004, 0.049, 0.086, 0.142, 0.308, 0.014, 0.086, 0.031, 0.009, 0.015, 0.063, 0.041, 0.016],
};

const damask = [0xd33329, 0xd93529, 0xcf2b2f, 0xe33d23, 0xec4830, 0xe64529, 0xd1372e, 0xcb2d2c];
const fore = [0xde5936, 0xe35227, 0xe25331, 0xf66529];

/** Each pattern is cut flat, then tied to a grid of points on the
 * yard. Negative dye means the sailmaker left the hole as it was. */
function pattern(shape: Shape): Scrap[] {
  const patches: Scrap[] = shape === 'main' ? insignia().map(part => ({
    dye: part.dye, edge: part.edge.map(([x, y]): Point => [x * 0.817, 0.446 - 0.844 * y]),
  })) : [];
  const cut = (dye: number, ...edge: Point[]) => { patches.push({ dye, edge }); };
  for (const s of [-1, 1]) {
    if (shape !== 'main') {
      const t = shape === 'aft' ? 0.527 : 0.266;
      for (let i = 0; i < 3; i++) {
        const d = t - 0.108 + i * 0.117;
        cut(i === 0 ? pitch : gold, [s * 0.023, d], [s * 0.837, d - 0.261], [s * 0.239, d + 0.037], [s * 0.069, d + 0.064]);
      }
      cut(pitch, [s * 0.174, t + 0.19], [0, t + 0.151], [0, t + 0.371]);
    }
    cut(wine, [s * 0.964, 0], [s, 0], [s, 0.993], [s * 0.964, 0.923]);
    cut(gold, [s * 0.932, 0], [s * 0.947, 0], [s * 0.947, 0.864], [s * 0.932, 0.761]);
  }
  if (shape === 'main') {
    cut(-1, [0.736, 0.643], [0.879, 0.433], [0.81, 0.608], [0.784, 0.625]);
    cut(-1, [0.856, 0.438], [1.1, 0.274], [1.1, 0.491], [0.804, 0.584]);
    cut(-1, [-0.797, 0.565], [-0.757, 0.58], [-0.736, 0.658], [-0.809, 0.612]);
    cut(-1, [-0.772, 0.602], [-0.657, 0.708], [-0.773, 0.629]);
    cut(-1, [-0.947, 0.223], [-1.01, 0.313], [-1.01, 0.176]);
  } else if (shape === 'aft') {
    cut(-1, [-1.1, 0.361], [-0.704, 0.495], [-1.1, 0.531]);
    cut(-1, [-0.992, 0.489], [-0.703, 0.526], [-0.641, 0.693], [-0.778, 0.639]);
    cut(-1, [-0.722, 0.517], [-0.459, 0.651], [-0.696, 0.587]);
    cut(-1, [0.671, 0.714], [0.758, 0.689], [0.826, 0.651], [0.771, 0.741]);
  }
  return patches;
}

function clothPoint(cut: Cut, u: number, v: number, slit: number) {
  const { shape, half, drop, starboard, port } = cut;
  const end = u < 0 ? port : starboard;
  const t = v - slit * Math.pow(v, 2.47);
  const edge = Math.abs(u);
  const arch = Math.sin(t * PI);
  const fold = Math.sin((u * 13.73 + t * 0.91) * PI) * (0.092 + t * 0.25);
  const full = Math.sin(t * PI * 0.812);
  const bulge = shape === 'fore' ? 2.673 : shape === 'aft' ? 3.921 : 5.394;
  const scallop = 1 - (shape === 'fore' ? 0.384 : 0.183) * t * (1 - u * u);
  const p = V(u * half * (1 - arch * 0.075 + t * end), -drop * t * scallop,
    0.042 + full * bulge * (1 - u * u * 0.827) + t * fold + arch * 0.47);
  return { p, weight: t * t * (0.259 + 0.456 * edge), ao: 0.852 + 0.138 * arch + 0.094 * fold };
}

type Node = ReturnType<typeof clothPoint>;

/** Interpolate in the three supporting corners. A crest line that
 * crosses a seam then meets it at exactly the same point on both
 * gores, including along the diagonal in a folded quad. */
export function sail(b: MeshBuilder, cut: Cut): number {
  // A frayed leech parts on the last pull. Keep expendable stitches
  // together at the end of the index buffer for an in-place release.
  const loose: number[] = [];
  const { shape } = cut;
  const tail = heels[shape];
  const n = tail.length - 1;
  const split = patchwork(pattern(shape));
  const lines = shape === 'fore'
    ? [0, 0.054, 0.084, 0.19, 0.362, 0.551, 0.733, 0.894, 0.962, 1]
    : [0, 0.031, 0.046, 0.142, 0.228, 0.337, 0.464, 0.574, 0.683, 0.781, 0.862, 0.911, 0.926, 0.966, 1];
  const cols = Array.from({ length: n + 1 }, (_, i) => 2 * i / n - 1);
  const field = cols.map((u, i) => lines.map(v => clothPoint(cut, u, v, tail[i])));
  function fill(edge: Point[], dye: number, a: Node, c: Node, d: Node) {
    const [pu, pv] = edge[0];
    const u = (pu + edge[1][0] + edge[2][0]) / 3;
    const v = (pv + edge[1][1] + edge[2][1]) / 3;
    const torn = shape === 'main'
      ? v > 0.653 + 0.528 * (u + 1) && u < -0.673 + (v - 0.714) * 0.559
        || u > 0.816 && v > 0.421 + 0.17 * Math.sin(24.189 * u)
        || u > 0.371 && u < 0.527 && v > 0.859 + 0.057 * Math.cos(39 * u)
      : shape === 'aft' && (u < -0.739 && v > 0.346 || v > 0.857 - 0.369 * u && u > 0.29 * (1.087 - v));
    const ax = edge[1][0] - pu, ay = edge[1][1] - pv;
    const bx = edge[2][0] - pu, by = edge[2][1] - pv;
    const det = ax * by - ay * bx;
    const norm = c.p.clone().sub(a.p).cross(d.p.clone().sub(a.p)).transformDirection(b.m);
    for (const piece of split({ dye, edge })) {
      if (piece.dye < 0) continue;
      const [r, g, blue] = hexRgb(piece.dye);
      const start = b.vertexCount;
      for (const [u, v] of piece.edge) {
        const q = ((u - pu) * by - (v - pv) * bx) / det;
        const s = (ax * (v - pv) - ay * (u - pu)) / det;
        const t = 1 - q - s;
        const p = a.p.clone().multiplyScalar(t).addScaledVector(c.p, q).addScaledVector(d.p, s).applyMatrix4(b.m);
        const weight = t * a.weight + q * c.weight + s * d.weight;
        const ao = t * a.ao + q * c.ao + s * d.ao;
        b.rawVertex(p.x, p.y, p.z, norm.x, norm.y, norm.z, r, g, blue, ao, KIND.plain, weight, 0, 0.774, undefined, 16);
      }
      for (let i = start + 2; i < b.vertexCount; i++) {
        if (torn) loose.push(start, i - 1, i);
        else b.rawTri(start, i - 1, i);
      }
    }
  }
  const dyes = shape === 'fore' ? fore : damask;
  for (let i = 0; i < n; i++) {
    const u = cols[i], x = cols[i + 1];
    for (let j = 0; j < lines.length - 1; j++) {
      const v = lines[j], y = lines[j + 1];
      const dye = j === 0 || j === lines.length - 2 ? pitch
        : j === 1 || j === lines.length - 4 ? gold
        : j === lines.length - 3 ? wine : dyes[i % dyes.length];
      fill([[u, v], [u, y], [x, y]], dye, field[i][j], field[i][j + 1], field[i + 1][j + 1]);
      fill([[u, v], [x, y], [x, v]], dye, field[i][j], field[i + 1][j + 1], field[i + 1][j]);
    }
  }
  for (let i = 0; i < loose.length; i += 3) b.rawTri(loose[i], loose[i + 1], loose[i + 2]);
  return loose.length;
}
