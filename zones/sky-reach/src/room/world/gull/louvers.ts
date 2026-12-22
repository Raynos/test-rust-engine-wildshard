import type { Kit } from '../kit.ts';
import { detail } from '../artDistance.ts';
import { PI, SIDES, V, brass } from '../kitewick/craft.ts';
import { ash, chestnut, copper, furnace, iron, russet, tar } from './naval.ts';

const span = 5.634;
const depth = 20.36;
const crown = 4.114;
const center = -46.58;
export const pivot = (s: number) => V(s * span, crown, center);

export function shutter(k: Kit, s: number): void {
  const b = k.b;
  k.walk.box(span - 0.081, 0.381, depth, { color: 0 }, -s * span / 2, -0.021, 0);
  for (const x of [0, span - 0.182]) {
    b.box(0.291, 0.481, depth, tar, -s * x, 0, 0);
    b.box(0.327, 0.067, depth, copper, -s * x, -0.233, 0);
  }
  for (const t of SIDES) b.box(span, 0.428, 0.31, iron, -s * span / 2, 0, t * (depth / 2 - 0.147));
  // Each louver is canted towards the prow. A line of daylight between
  // slats stays visible from below even while the shutters are down.
  const mid = detail(b, 'throughMid');
  const n = 29;
  for (let i = 0; i < n; i++) {
    const z = (i - (n - 1) / 2) * ((depth - 0.63) / n);
    b.push().translate(-s * span / 2, 0, z).rotateX(-0.249);
    b.box(span - 0.371, 0.16, 0.641, i % 3 === 0 ? chestnut : tar);
    b.box(span - 0.414, 0.117, 0.047, i % 4 === 0 ? copper : russet, 0, -0.039, 0.293);
    b.pop();
  }
  for (let i = -2; i <= 2; i++) {
    b.box(span, 0.553, 0.201, iron, -s * span / 2, 0, 4.07 * i);
    for (const x of [0.51, span - 0.52]) b.box(0.219, 0.588, 0.281, copper, -s * x, 0, 4.07 * i);
  }
  mid();
  const far = detail(b, 'far');
  b.box(span - 0.227, 0.26, depth - 0.37, chestnut, -s * span / 2, 0, 0);
  far();
  // The knuckles rotate around the same centre line as the collision.
  for (let i = -2; i <= 2; i++) {
    const z = 4.092 * i;
    b.pole(V(0, 0, z - 0.481), V(0, 0, z + 0.481), 0.358, 9, copper);
    b.pole(V(0, 0, z - 0.149), V(0, 0, z + 0.149), 0.397, 9, iron);
  }
}

function shoulder(k: Kit, s: number, from: number, to: number, cut: number): void {
  const b = k.b;
  const inner = span + 0.13, outer = cut ? 8.171 : 9.87;
  const y = 0.328 + (9.87 - outer) * 0.91;
  const slope = Math.atan2(crown - y, outer - inner);
  const len = Math.hypot(outer - inner, crown - y);
  const long = to - from;
  for (const mesh of [b, k.walk]) {
    mesh.push().translate(s * (inner + outer) / 2, (y + crown) / 2, (from + to) / 2).rotateZ(-s * slope);
    mesh.box(len, 0.338, long, tar, 0, -0.147, 0);
    mesh.pop();
  }
  b.push().translate(s * (inner + outer) / 2, (y + crown) / 2, (from + to) / 2).rotateZ(-s * slope);
  b.box(0.239, 0.158, long, copper, s * (len / 2 - 0.109), 0.046, 0);
  const mid = detail(b, 'throughMid');
  for (let i = 0; i < 6; i++) {
    b.box(len / 6 - 0.022, 0.107, long, i % 2 ? chestnut : russet, (i - 2.5) * len / 6, 0.038, 0);
  }
  for (let i = 0; i <= Math.floor(long / 2.081); i++) {
    const z = long * (i / Math.floor(long / 2.081) - 0.5);
    b.box(len, 0.064, 0.139, iron, 0, 0.121, z);
    b.box(len, 0.217, 0.261, chestnut, 0, -0.342, z);
  }
  mid();
  b.pop();
}

/** Keep both original balcony gaps open for a drop into the hold. */
export function hatchFrame(k: Kit): void {
  const b = k.b;
  for (const s of SIDES) {
    shoulder(k, s, -61.91, -50, 0);
    shoulder(k, s, -50, -46, 1);
    shoulder(k, s, -46, -36, 0);
    const x = s * span;
    b.pole(V(x, crown, -59), V(x, crown, -35.98), 0.241, 11, iron);
    for (const z of [-61.6, -56.97, -52.35, -45.58, -41.13, -36.09]) {
      const mid = detail(b, 'throughMid');
      const low = V(9.723 * s, -0.381, z), high = V(5.541 * s, crown - 0.395, z);
      const knot = V(8.477 * s, 2.103, z);
      b.beam(low, high, 0.348, tar);
      b.beam(low, knot, 0.415, chestnut);
      b.beam(knot, high, 0.36, russet);
      b.beam(V(9.818 * s, -0.15, z), V(6.925 * s, 0.464, z), 0.236, tar);
      b.beam(V(6.925 * s, 0.464, z), high, 0.247, chestnut);
      b.box(0.41, 0.411, 0.478, copper, 6.925 * s, 0.464, z);
      b.box(0.624, 0.511, 0.474, iron, high.x, high.y, z);
      b.box(0.483, 0.441, 0.513, copper, knot.x, knot.y, z);
      const near = detail(b, 'near');
      b.cyl(0.107, 0.128, 0.333, 7, brass, high.x, high.y - 0.439, high.z);
      b.box(0.36, 0.096, 0.336, furnace, high.x, high.y - 0.422, high.z);
      near();
      mid();
    }
  }
  const cap = 5.229;
  for (const z of [-57.143, -36.018]) {
    b.box(11.554, 0.639, 0.53, chestnut, 0, crown - 0.182, z);
    b.box(11.771, 0.077, 0.599, copper, 0, crown - 0.408, z);
    k.walk.box(11.554, 0.639, 0.53, { color: 0 }, 0, crown - 0.182, z);
    for (const s of SIDES) {
      b.beam(V(0, cap, z), V(s * span, crown, z), 0.191, russet);
      b.beam(V(s * 2.13, cap - 0.39, z), V(s * 2.14, crown, z), 0.137, iron);
      b.beam(V(s * 5.87, crown - 2.229, z), V(s * 3.219, crown - 0.249, z), 0.192, iron);
    }
    b.push().translate(0, crown + 0.305, z).rotateZ(PI / 4).box(0.73, 0.73, 0.611, brass)
      .box(0.462, 0.462, 0.641, ash).pop();
  }
  // The after bay meets the high wall behind the forge.
  b.box(11.463, 0.487, 4.728, chestnut, 0, crown - 0.179, -59.53);
  k.walk.box(11.463, 0.487, 4.728, { color: 0 }, 0, crown - 0.179, -59.53);
}
