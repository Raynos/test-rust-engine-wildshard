import { KIND, hexRgb } from '../../util/meshBuilder.ts';
import type { Kit } from '../kit.ts';
import { detail } from '../artDistance.ts';
import { P, PI, SIDES, TAU, V, beam, brass, redwood } from './craft.ts';

type BagCut = 'long' | 'pear';
const GORES = 16;
const stations = [-0.946, -0.844, -0.74, -0.71, -0.58, -0.55, -0.52, -0.49, -0.32, -0.16,
  -0.024, 0.024, 0.16, 0.32, 0.49, 0.52, 0.55, 0.58, 0.71, 0.74, 0.844, 0.946];

/** One closed cut of silk. The centre of each gore bellies out under
 * pressure, with its own normal on either side of the recessed seam.
 * Scalloped bands are cuts in the same skin so they never float off it. */
export function envelope(k: Kit, y: number, rx: number, ry: number, rz: number,
  c1: number, c2: number, cut: BagCut): (gore: number, latitude: number) => ReturnType<typeof V> {
  const b = k.b;
  const tall = cut === 'pear';
  const point = (gore: number, t: number, rise = 0) => {
    const d = Math.abs(gore - Math.round(gore));
    const a = gore * TAU / GORES;
    const scallop = (1 - Math.abs(Math.abs(t) - 0.5) / 0.21);
    const lat = (t + Math.sign(t) * d * Math.max(0, scallop) * 0.165) * PI / 2;
    const l = Math.sin(lat);
    const R = Math.cos(lat) * (tall ? 0.975 + l * 0.203 : 1) * (0.959 + 0.041 * Math.sin(PI * d));
    const x = (rx * R + rise) * Math.cos(a);
    return tall ? V(x, y + ry * l, -(rz * R + rise) * Math.sin(a))
      : V(x, y + (ry * R + rise) * Math.sin(a), rz * l);
  };
  const tint = (gore: number, t: number) => {
    if (t > 0.84) return P.plum;
    if (t > 0.74) return tall ? P.gold : P.red;
    if (t > 0.71) return P.ivory;
    if (t > 0.58) return tall ? P.red : P.brick;
    if (t > 0.55) return P.gold;
    if (t > 0.52) return tall ? P.brick : 0x285968;
    if (t > 0.49) return P.ivory;
    if (t < 0.024) return tall ? P.amber : P.sail;
    if (tall) return gore % 2 ? c2 : c1;
    const side = Math.floor(Math.abs(Math.sin((gore + 0.5) * TAU / GORES)) * 4);
    return [P.ivory, c1, P.sail, c2][side];
  };
  // One-sided tangent at a boundary, central along the entire length.
  const vertex = (g: number, t: number, color: number, left: boolean, right: boolean) => {
    const p = point(g, t);
    const side = point(g + (right ? 0 : 0.005), t).sub(point(g - (left ? 0 : 0.005), t));
    const n = side.cross(point(g, t + 0.001).sub(point(g, t - 0.001))).normalize();
    const [r, gr, bl] = hexRgb(color);
    const ao = (left || right ? 0.84 : 1) * (0.93 + 0.07 * n.y);
    b.rawVertex(p.x, p.y, p.z, n.x, n.y, n.z, r, gr, bl, ao, KIND.plain, 0, 0, 0.67, undefined, 16);
  };
  for (const near of [true, false]) {
    const end = detail(b, near ? 'near' : 'beyondNear');
    const n = near ? 6 : 2;
    const rings = near ? stations : stations.filter(t => ![0.024, 0.16, 0.52, 0.55, 0.71].includes(Math.abs(t)));
    for (let gore = 0; gore < GORES; gore++) {
      for (let i = 0; i < rings.length - 1; i++) {
        const a = rings[i], c = rings[i + 1];
        const color = tint(gore, Math.abs((a + c) / 2));
        for (let j = 0; j <= n; j++) {
          const id = b.vertexCount;
          for (const t of [a, c]) vertex(gore + j / n, t, color, j === 0, j === n);
          if (j > 0) {
            b.rawTri(id - 2, id, id - 1);
            b.rawTri(id, id + 1, id - 1);
          }
        }
      }
    }
    end();
  }
  // Slim laid-on tape protects the long seams against chafing.
  const close = detail(b, 'near');
  for (let g = 0; g < GORES; g++) {
    for (const t of stations) {
      const id = b.vertexCount;
      for (const side of SIDES) {
        const p = point(g + side * 0.014, t, 0.018);
        const n = point(g + 0.001, t).sub(point(g - 0.001, t))
          .cross(point(g, t + 0.001).sub(point(g, t - 0.001))).normalize();
        b.rawVertex(p.x, p.y, p.z, n.x, n.y, n.z, 0.88, 0.58, 0.33, 1, KIND.plain, 0, 0, 0.41, undefined, 16);
      }
      if (t !== stations[0]) {
        b.rawTri(id - 2, id - 1, id);
        b.rawTri(id, id - 1, id + 1);
      }
    }
  }
  close();
  for (const s of SIDES) {
    b.push().translate(0, y, 0).rotateX(tall ? (s > 0 ? 0 : PI) : s * PI / 2).translate(0, tall ? ry : rz, 0);
    b.cyl(0.326, 0.56, 0.29, 14, redwood, 0, -0.072, 0);
    b.cyl(0.254, 0.407, 0.184, 12, brass, 0, 0.106, 0);
    const middle = detail(b, 'throughMid');
    b.ring(0.424, 0.06, 5, 14, brass, 0, -0.012, 0);
    b.cyl(0.092, 0.191, 0.148, 10, beam, 0, 0.267, 0);
    b.push().translate(0, 0.388, 0).rotateX(PI * 0.5).ring(0.132, 0.043, 5, 11, brass).pop();
    middle();
    b.pop();
  }
  return point;
}
