import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import type { Kit } from '../kit.ts';
import { detail } from '../artDistance.ts';
import { beam, brass, P, PI, panel, redwood, SIDES, V } from './craft.ts';
import { ashlar, foundation, limestone, voussoirs, wash } from './masonry.ts';

const glow: Paint = { color: [0xb3522b, 0xffec97], kind: KIND.glow, emissive: 1.3, ao: [0.56, 1] };

/** The solar mark appears on the road in stone and on the sail in
 * red stitchwork. Half of the spokes are short at each scale. */
export function mark(b: MeshBuilder, x: number, y: number, z: number, size: number, color: number): void {
  b.push().translate(x, y, z).scale(size);
  b.push().rotateX(PI / 2);
  b.cyl(0.64, 0.78, 0.16, 16, beam);
  b.cyl(0.55, 0.59, 0.048, 16, { color }, 0, 0.15, 0);
  b.cyl(0.235, 0.361, 0.123, 16, brass, 0, 0.199, 0);
  b.pop();
  const rim = detail(b, 'near');
  b.torus(0.67, 0.064, 5, 20, brass, 0, 0, 0.145);
  b.torus(0.294, 0.018, 4, 16, { color: P.ivory }, 0, 0, 0.287);
  for (let j = 0; j < 16; j++) {
    b.push().rotateZ(j * PI / 8);
    b.tri(V(-0.115, 0.308, 0.26), V(0.115, 0.308, 0.26), V(0, j % 2 ? 0.468 : 0.61, 0.224), brass);
    if (!(j % 2)) b.blob(0.059, 0.063, 0.056, 0, brass, 0, 0.687, 0.202);
    b.pop();
  }
  rim();
  b.pop();
}

function column(k: Kit, x: number, height: number, color: number): void {
  const b = k.b;
  b.push().translate(x, 0, 0);
  b.boxOn(2.81, 2.27, 3.16, foundation, 0, -1.89, 0);
  b.boxOn(2.91, 0.28, 3.24, wash, 0, 0.344, 0);
  b.boxOn(2.63, 0.24, 3.01, limestone, 0, 0.61, 0);
  b.push().translate(0, 0.79, 0);
  ashlar(b, 2.49, height - 0.73, 2.72, x < 0 ? 390 : 391, 8);
  b.pop();
  b.boxOn(2.89, 0.32, 2.94, foundation, 0, height - 0.26, 0);
  b.boxOn(3.12, 0.26, 3.29, limestone, 0, height + 0.06, 0);
  b.boxOn(3.09, 0.128, 3.31, brass, 0, height + 0.27, 0);
  const frame = detail(b, 'throughMid');
  for (const s of SIDES) {
    b.push().rotateY(s === 1 ? 0 : PI);
    b.box(1.12, 3.69, 0.17, foundation, 0, 3.172, 1.36);
    b.box(0.86, 3.57, 0.19, beam, 0, 3.172, 1.398);
    b.box(0.63, 2.52, 0.206, glow, 0, 3.143, 1.407);
    b.box(0.08, 2.54, 0.09, brass, 0, 3.143, 1.521);
    for (const t of SIDES) {
      b.box(1.37, 0.253, 0.39, limestone, 0, 3.143 + t * 1.754, 1.423);
      b.box(0.64, 0.085, 0.11, redwood, 0, 3.143 + t * 0.523, 1.536);
      b.boxOn(0.141, 5.31, 0.18, foundation, t * 1.069, 0.89, 1.37);
    }
    b.pop();
  }
  for (const s of SIDES) {
    b.push().rotateY(PI / 2 * s);
    for (const t of SIDES) {
      b.beam(V(t * 0.77, 4.98, 1.29), V(t * 0.77, 5.67, 1.75), 0.11, redwood);
      b.beam(V(t * 0.77, 5.59, 1.23), V(t * 0.77, 5.63, 1.83), 0.11, beam);
    }
    b.box(1.97, 0.092, 0.11, brass, 0, 5.63, 1.702);
    b.pop();
    k.cloth.push().translate(x, 0, 0).rotateY(s * PI / 2);
    // Curl the batten at the base. Only the lower half moves in a gust.
    const edge = (j: number, v: number) => {
      const u = j / 10;
      return V(1.464 * (u - 0.5), 5.63 - 3.01 * v - 0.48 * v ** 5 * (1 - Math.abs(2 * u - 1)),
        1.707 + (0.033 + 0.019 * v) * Math.cos(PI * u * 8) + 0.14 * Math.sin(PI * v));
    };
    for (let i = 0; i < 10; i++) for (let j = 0; j < 6; j++) {
      const a = j / 6, c = (j + 1) / 6;
      const stripe = i === 0 || i === 9 || j === 5;
      const star = Math.abs(i - 4.5) * 0.7 + Math.abs(j - 2) < 1.73;
      panel(k.cloth, edge(i, a), edge(i, c), edge(i + 1, c), edge(i + 1, a),
        stripe ? P.amber : star ? P.ivory : color, a * 0.26, c * 0.26, 0.46);
    }
    k.cloth.pop();
  }
  frame();
  b.pop();
  k.solid(x, 2.89, 0, 1.26, 3.89, 1.37, 'stone');
  k.solid(x, 0.04, 0, 1.42, 0.585, 1.61, 'stone');
}

function watch(k: Kit, side: number, color: number, tall: boolean): void {
  // An octagonal lantern and an open walk under a sloping copper hat.
  const b = k.b, x = side * 5.046;
  const h = tall ? 3.23 : 2.29;
  b.push().translate(x, 6.7, 0).rotateY(PI / 8);
  b.cyl(1.663, 1.477, 0.51, 8, redwood);
  b.cyl(1.77, 1.819, 0.141, 8, brass, 0, 0.478, 0);
  b.cyl(1.576, 1.637, 0.65, 8, { color }, 0, 0.57, 0);
  b.cyl(1.314, 1.356, h - 1.17, 8, glow, 0, 1.192, 0);
  b.cyl(1.82, 1.47, 0.27, 8, beam, 0, h - 0.082, 0);
  b.cyl(2.04, 2.08, 0.121, 8, brass, 0, h + 0.156, 0);
  const peak = tall ? 2.95 : 1.78;
  b.lathe([[0.001, h + 0.216], [2.13, h + 0.216], [2.13, h + 0.344], [1.239, h + 0.76], [0.704, h + 1.28],
    [0.223, h + peak], [0.001, h + peak]], 8, { color: [0x53324d, color], ao: [0.81, 1] });
  const glazing = detail(b, 'throughMid');
  for (let i = 0; i < 8; i++) {
    b.push().rotateY(i * PI / 4);
    b.box(0.142, h - 0.58, 0.209, redwood, 0, h / 2 + 0.324, 1.429);
    b.beam(V(0, h - 0.72, 1.41), V(0, h + 0.29, 2.06), 0.13, beam);
    b.beam(V(0, h + 0.352, 2.15), V(0, h + 0.78, 1.245), 0.093, brass);
    b.beam(V(0, h + 0.78, 1.245), V(0, h + 1.32, 0.717), 0.086, brass);
    b.beam(V(0, h + 1.32, 0.717), V(0, h + peak, 0.223), 0.079, brass);
    b.push().rotateY(PI / 8);
    b.box(0.064, h - 1.07, 0.161, beam, 0, h / 2 + 0.56, 1.229);
    b.box(1.18, 0.083, 0.167, beam, 0, h - 0.52, 1.237);
    b.pop();
    b.pop();
  }
  glazing();
  b.cyl(0.11, 0.23, 1.1, 8, beam, 0, h + peak - 0.04, 0);
  b.blob(0.27, 0.31, 0.27, 0, brass, 0, h + peak + 0.91, 0);
  b.pop();
  k.solid(x, 6.7 + h / 2, 0, 1.29, h / 2, 1.37);
  k.solid(x, 6.7 + h + 0.49, 0, 1.51, 0.31, 1.51);
  k.light(x, 6.7 + h - 0.58, 0, 2.5);
}

export function gatehouse(k: Kit, color: number, right = false): void {
  const b = k.b;
  for (const s of SIDES) {
    column(k, s * 4.29, 6.32, color);
    watch(k, s, color, right ? s === 1 : s === -1);
  }
  voussoirs(b, 2.969, 1.934, 1.055, 2.21, 6.694, 17, wash, limestone);
  const ring = detail(b, 'throughMid');
  voussoirs(b, 3.77, 2.76, 0.255, 2.55, 6.694, 17, limestone);
  voussoirs(b, 2.916, 1.897, 0.208, 2.47, 6.694, 17, foundation);
  ring();
  for (const s of SIDES) {
    b.push().rotateY(s === 1 ? 0 : PI);
    mark(b, 0, 9.203, 1.26, 1.52, P.red);
    b.pop();
  }
}
