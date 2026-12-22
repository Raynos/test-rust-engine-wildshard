import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import type { Kit } from '../kit.ts';
import { detail } from '../artDistance.ts';
import { SIDES, V, brass, hemp, stay } from '../kitewick/craft.ts';
import { ash, chestnut, copper, furnace, iron, russet, sun, tar, teal } from './naval.ts';
import { halfW, sheer } from './body.ts';
import { foreZ } from './forecastle.ts';

const gilt: Paint = { color: [0xcb7731, 0xffec9a], kind: 7 };
const bronze: Paint = { color: [0x8d3f37, 0xe98939], kind: 7 };

/** Transverse sections of the head and recurved beak. Keep the broad
 * cheeks low on either side of the light, as on the main sail. */
function carving(b: MeshBuilder, rows: number[][], face: Paint[]): void {
  const section = [[0, 1], [0.611, 0.886], [0.928, 0.427], [1, -0.027], [0.842, -0.55], [0.518, -0.884], [0, -1]];
  const point = (s: number, index: number, knot: number) => {
    const [z, center, width, height] = rows[index];
    const [x, y] = section[knot];
    return V(s * width * x, center + y * height, z);
  };
  for (const s of SIDES) {
    for (let i = 1; i < rows.length; i++) {
      for (let j = 0; j < 6; j++) {
        const low = point(s, i - 1, j + 1), high = point(s, i - 1, j);
        const nextLow = point(s, i, j + 1), nextHigh = point(s, i, j);
        const dye = face[j];
        b.quad(low, s > 0 ? high : nextLow, nextHigh, s > 0 ? nextLow : high, dye);
      }
    }
  }
}

function gull(k: Kit): void {
  const b = k.b;
  b.beam(V(0, 0.895, 48.827), V(0, 7.486, 57.148), 1.834, chestnut, 2.502);
  carving(b, [
    [49.588, 4.372, 0.003, 0.003], [50.16, 4.517, 1.833, 1.833], [52.841, 6.399, 1.946, 2.977],
    [54.407, 7.309, 2.224, 3.336], [56.977, 8.345, 2.572, 3.064], [58.923, 8.631, 2.416, 2.479],
    [60.07, 8.594, 1.636, 1.771], [60.5, 8.607, 0.06, 0.01],
  ], [gilt, brass, bronze, copper, brass, gilt]);
  carving(b, [
    [58.998, 8.459, 1.558, 0.973], [60.807, 8.532, 1.86, 1.098], [62.772, 8.423, 1.172, 0.71],
    [64.576, 8.041, 0.466, 0.523], [65.248, 7.316, 0.051, 0.048],
  ], [brass, bronze, copper, tar, bronze, brass]);
  for (const s of SIDES) {
    b.push().translate(2.416 * s, 8.913, 58.328).rotateY(s * 1.259).rotateZ(-0.233 * s);
    b.blob(1.173, 0.871, 0.355, 1, tar);
    b.blob(0.693, 0.531, 0.25, 1, sun, 0.119 * s, -0.014, 0.193);
    b.blob(0.291, 0.442, 0.224, 1, iron, 0.009 * s, -0.005, 0.318);
    b.blob(0.111, 0.107, 0.111, 0, furnace, 0.11 * s, 0.194, 0.444);
    b.pop();
    const ridge = V(2.969 * s, 9.541, 58.113), peak = V(1.524 * s, 9.739, 60.166);
    b.tri(V(2.081 * s, 10.214, 56.176), peak, ridge, brass, true);
    b.tri(V(1.871 * s, 10.192, 56.072), ridge, V(2.388 * s, 9.674, 56.743), bronze, true);
    b.tri(peak, V(2.486 * s, 9.237, 59.41), ridge, bronze, true);
    const mid = detail(b, 'throughMid');
    for (let j = 0; j < 3; j++) {
      const knot = V(s * (2.514 - j * 0.181), 8.13 - j * 0.492, 58.724 - j * 0.297);
      const far = V(s * (2.608 - j * 0.191), knot.y + 0.486, 54.871 - j * 0.763);
      b.tri(knot, V(s * (2.587 - j * 0.134), knot.y + 0.054, knot.z - 1.686), far, copper, true);
      b.tri(knot, V(s * (2.415 - j * 0.162), knot.y - 0.426, knot.z - 0.641), far, j === 0 ? gilt : brass, true);
    }
    b.push().translate(s * 1.516, 8.882, 61.268).rotateY(s * 1.266).rotateZ(-0.188 * s)
      .blob(0.316, 0.129, 0.096, 1, tar).pop();
    mid();
    b.beam(V(1.217 * s, 10.731, 56.015), V(2.912 * s, 12.218, 51.541), 0.436, bronze);
    b.tri(V(1.261 * s, 10.474, 56.203), V(2.918 * s, 12.354, 51.027), V(1.634 * s, 8.137, 53.106), gilt, true);
    b.beam(V(0.447 * s, 4.586, 54.576), V(2.355 * s, 6.788, 56.091), 0.483, iron);
  }
  k.lantern(0, 4.733, 57.126, 2.567, 0xffa969);
}

/** Engraved radial feathers sweep from the neck to the cheek rail. */
function feathers(k: Kit, s: number): void {
  const b = k.b;
  for (let j = 0; j < 6; j++) {
    const root = V(s * (2.037 + j * 0.306), 6.747 - j * 0.857, 55.288 - j * 0.892);
    const elbow = V(s * (5.824 + j * 0.697), 7.516 - 1.292 * j, 51.37 - 1.309 * j);
    const point = V(s * (13.784 - j * 0.726), 13.324 - j * 2.469, 40.289 - j * 0.96);
    const down = V(s * 0.222, -1.154, -0.369);
    const aft = root.clone().add(down), heel = elbow.clone().add(down);
    const ridge = elbow.clone().add(V(s * 0.521, -0.589, -0.202));
    const top = j === 0 || j === 5 ? gilt : j % 2 === 1 ? copper : ash;
    const shade = j % 3 === 1 ? teal : bronze;
    b.tri(root, elbow, ridge, top, true);
    b.quad(root, ridge, heel, aft, shade, true);
    b.tri(elbow, point, ridge, top, true);
    b.tri(heel, point, ridge, shade, true);
    const mid = detail(b, 'throughMid');
    b.beam(root, elbow, 0.159, brass);
    b.beam(elbow, point, 0.133, j % 2 ? copper : gilt);
    b.blob(0.19, 0.191, 0.183, 0, j % 2 ? brass : iron, ridge.x, ridge.y, ridge.z);
    mid();
  }
  b.beam(V(2.034 * s, 0, 52.151), V(5.719 * s, 6.897, 51.247), 0.444, russet);
  b.beam(V(5.649 * s, 6.772, 51.364), V(9.177 * s, -0.211, 43.581), 0.317, copper);
  const mid = detail(b, 'throughMid');
  for (const z of [35, 39, 43, 47, 51]) {
    const x = s * halfW(z), h = sheer(z);
    b.beam(V(x, 1.092, z), V(x, h + 0.246, z), 0.342, russet);
    b.beam(V(x, h, z), V(s * halfW(z + 3.751), sheer(z + 3.751), z + 3.751), 0.331, copper);
  }
  stay(b, V(s * 8.205, 23.773, foreZ), V(s * 0.86, 9.893, 54.719), 1.241, 0.071, hemp, 8);
  stay(b, V(s * 8.205, 23.773, foreZ), V(s * 9.408, 0.016, 43.917), 0.786, 0.053, hemp, 7);
  mid();
}

export function prow(k: Kit): void {
  gull(k);
  for (const s of SIDES) feathers(k, s);
}
