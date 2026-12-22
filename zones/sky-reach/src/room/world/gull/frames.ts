import type { MeshBuilder } from '../../util/meshBuilder.ts';
import type { Kit } from '../kit.ts';
import { detail } from '../artDistance.ts';
import { PI, SIDES, V, brass, hemp, stay } from '../kitewick/craft.ts';
import { ash, chestnut, copper, furnace, iron, russet, sun, tar, teal } from './naval.ts';
import { ROW, shutPort } from './battery.ts';
import { floor } from './deck.ts';

/** The run of the gunwale. Long oak caps surround a series of boards
 * laid clinker-fashion between uprights. The inside face is -side. */
function bulwark(b: MeshBuilder, side: number, length: number): void {
  b.box(0.486, 1.19, length, tar, 0, 0.542, 0);
  b.box(0.718, 0.142, length + 0.021, russet, 0, 1.087, 0);
  const mid = detail(b, 'throughMid');
  b.box(0.641, 0.077, length, copper, 0, 0.985, 0);
  b.box(0.371, 0.227, length, chestnut, -side * 0.203, 0.116, 0);
  for (let i = 0; i < 3; i++) {
    b.box(0.51 + i * 0.036, 0.221, length - 0.015, i === 1 ? chestnut : teal, 0, 0.357 + i * 0.238, 0);
  }
  const count = Math.ceil(length / 2.743);
  for (let j = 0; j <= count; j++) {
    const z = (j / count - 0.5) * (length - 0.266);
    b.box(0.751, 1.237, 0.234, (j % 4 === 2) ? chestnut : tar, 0, 0.537, z);
    const close = detail(b, 'near');
    b.box(0.753, 0.106, 0.297, copper, 0, 1.129, z);
    b.box(0.382, 0.116, 0.289, iron, -side * 0.221, 0.353, z);
    close();
  }
  mid();
}

export function rails(k: Kit, halfW: (z: number) => number, z0: number, z1: number, y: number): void {
  for (const s of SIDES) {
    const x0 = s * (halfW(z0) - 0.35);
    const x1 = s * (halfW(z1) - 0.35);
    const length = Math.hypot(x1 - x0, z1 - z0);
    const yaw = Math.atan2(x1 - x0, z1 - z0);
    const x = (x0 + x1) / 2, z = (z0 + z1) / 2;
    k.walk.push().translate(x, y, z).rotateY(yaw);
    k.walk.box(0.5, 1.15 - y, length, { color: 0 }, 0, (1.15 - y) / 2, 0);
    k.walk.pop();
    k.b.push().translate(x, 0, z).rotateY(yaw);
    bulwark(k.b, s, length);
    if (y < 0) {
      k.b.box(0.5, -y, length, chestnut, 0, y / 2, 0);
      const near = detail(k.b, 'near');
      const n = Math.round(-y / 0.454);
      for (let j = 0; j < n; j++) {
        const h = -y / n;
        k.b.box(0.07, h - 0.027, length - 0.045, (j % 4 < 2) ? chestnut : tar, -0.259 * s, -(j + 0.5) * h, 0);
      }
      near();
    }
    k.b.pop();
  }
}

/** Split gabled coaming over a pair of gridded mica panes. The
 * glazing is amber below and smoky at the head. Local +Z faces in. */
function light(b: MeshBuilder): void {
  b.box(2.704, 2.716, 0.198, tar, 0, 0, 0.069);
  b.box(2.343, 2.132, 0.088, sun, 0, -0.163, 0.171);
  b.tri(V(-1.156, 0.873, 0.218), V(1.156, 0.873, 0.218), V(0, 1.459, 0.218), furnace);
  b.box(2.852, 0.172, 0.411, copper, 0, -1.306, 0.199);
  b.box(2.623, 0.107, 0.214, iron, 0, 0.84, 0.203);
  b.box(0.146, 2.582, 0.152, iron, 0, 0.06, 0.245);
  for (const s of SIDES) {
    b.beam(V(s * 1.436, 0.827, 0.225), V(0, 1.542, 0.225), 0.175, copper, 0.244);
    b.box(0.177, 2.282, 0.271, russet, s * 1.197, -0.171, 0.186);
  }
  const close = detail(b, 'near');
  b.box(2.315, 0.068, 0.119, iron, 0, -0.194, 0.234);
  for (const s of SIDES) {
    b.box(0.053, 2.081, 0.088, iron, s * 0.578, -0.213, 0.227);
    b.box(0.287, 0.107, 0.406, brass, s * 1.194, 0.671, 0.143);
    b.push().translate(s * 0.586, 0.772, 0.271).rotateZ(PI / 4).box(0.376, 0.376, 0.129, iron).pop();
    b.push().translate(s * 0.586, 0.772, 0.359).rotateZ(PI / 4).box(0.216, 0.216, 0.092, brass).pop();
  }
  close();
}

function knee(k: Kit, s: number, z: number, height: number, outer: number, inner: number, lamp: boolean): void {
  const b = k.b;
  const left = s * inner, right = s * outer;
  b.box(0.382, height - 0.451, 0.468, tar, right, -height / 2 - 0.233, z);
  b.box(outer - inner + 0.148, 0.374, 0.418, chestnut, (left + right) / 2, -0.541, z);
  const elbow = V(left * 0.354 + right * 0.646, -1.568, z);
  b.beam(V(right, -3.468, z), elbow, 0.354, chestnut, 0.411);
  b.beam(elbow, V(left, -0.528, z), 0.301, russet, 0.421);
  b.box(0.402, 0.403, 0.452, copper, elbow.x, elbow.y, z);
  b.box(0.424, 0.099, 0.501, copper, right, -3.316, z);
  if (lamp) k.lantern(left - s * 0.145, -1.293, z, 1.482);
  const close = detail(b, 'near');
  b.box(0.386, 0.128, 0.502, iron, left, -0.626, z);
  b.beam(V(right, -2.063, z), V(elbow.x - s * 0.317, -0.526, z), 0.167, russet, 0.162);
  b.box(0.523, 0.336, 0.536, iron, right, -height + 0.173, z);
  b.box(0.432, 0.064, 0.502, copper, right, -height + 0.377, z);
  if (lamp) b.box(0.041, 0.421, 0.043, iron, left - s * 0.145, -0.814, z);
  close();
}

function gallery(k: Kit, s: number): void {
  floor(k, s < 0 ? -9.5 : 6.4, s < 0 ? -6.4 : 9.5, -24, -8, 0, false, 0.4);
  floor(k, s < 0 ? -13 : 6.4, s < 0 ? -6.4 : 13, -32.5, -24, 0, false, 0.4);
  floor(k, s < 0 ? -13 : 10, s < 0 ? -10 : 13, -62, -32.5, 0, false, 0.4);
  const b = k.b;
  const closeTrim = detail(b, 'near');
  b.box(0.239, 0.434, 24.5, chestnut, s * 6.451, -0.177, -20.25);
  b.box(0.269, 0.074, 24.5, copper, s * 6.452, -0.348, -20.25);
  b.box(0.311, 0.558, 29.5, chestnut, s * 10.12, -0.192, -47.25);
  b.box(0.342, 0.092, 29.5, copper, s * 10.12, -0.411, -47.25);
  b.box(0.446, 0.359, 31.45, tar, s * 12.654, -5.935, -46.21);
  b.box(0.478, 0.092, 31.45, copper, s * 12.643, -5.751, -46.21);
  for (let i = 0; i <= 6; i++) {
    const z = -61.515 + i * 4.829;
    knee(k, s, z, 11, 12.641, 10.12, i % 2 === 1);
    if (i === 6) continue;
    b.push().translate(s * 12.687, -7.842, z + 2.414).rotateY(-s * PI / 2);
    light(b);
    b.pop();
    // Closely set upper trusses suggest the shape of the curved hull.
    for (const t of SIDES) {
      const at = z + 2.414;
      b.beam(V(s * 12.524, -5.634, at + t * 2.419), V(s * 12.524, -2.197, at), 0.231, russet, 0.196);
    }
    if (i % 2 === 1) {
      b.push().translate(s * 12.378, -3.881, z + 2.414).rotateY(-s * PI / 2).rotateZ(PI / 4)
        .box(1.371, 1.371, 0.152, tar).box(1.291, 1.291, 0.183, copper).box(1.102, 1.102, 0.214, teal)
        .box(0.637, 0.637, 0.369, brass).pop();
    }
  }
  const beams = [-23.521, -19.25, -14.75, -10.25, -8.817];
  for (let i = 0; i < beams.length; i++) {
    knee(k, s, beams[i], 5.5, 9.07, 6.451, i % 2 === 1);
    if (i >= 3) continue;
    b.push().translate(s * 9.116, -2.679, ROW[i + 1]).rotateY(-s * PI / 2).scale(0.842);
    light(b);
    b.pop();
  }
  for (const z of ROW) {
    const aft = z === -26;
    b.push().translate(s * (aft ? 10.192 : 9.095), -4.632, z).rotateY(-s * PI / 2 + (aft ? -0.54 * s : 0));
    shutPort(b, false);
    b.pop();
  }
  for (const z of [-25.2, -28.94]) knee(k, s, z, 5.5, z > -26 ? 9.868 : 11.917, 6.451, true);
  // Keep both gaps aligned to the cut-outs in the hatch shoulders.
  const x = s * 10.1;
  for (const [start, end] of [[-62, -50], [-46, -36]]) {
    const midZ = (start + end) / 2;
    b.box(0.175, 0.132, end - start, russet, x, 1.0, midZ);
    for (let z = start; z <= end; z += 2) {
      b.box(0.16, 1.0, 0.16, tar, x, 0.5, z);
      b.box(0.231, 0.12, 0.209, copper, x, 1.023, z);
      const close = detail(b, 'near');
      if (z < end) stay(b, V(x, 0.728, z), V(x, 0.728, z + 2), 0.144, 0.047, hemp, 3);
      close();
    }
    k.walk.box(0.2, 1.0, end - start, { color: 0 }, x, 0.5, midZ);
  }
  closeTrim();
}

/** High tie beams and the traverse across the mouth of the hold.
 * Nothing projects below the beams over the two descending stairs. */
export function galleries(k: Kit): void {
  for (const s of SIDES) gallery(k, s);
  floor(k, -6.4, 6.4, -32.5, -30, 0, false, 0.4);
  const b = k.b;
  const mid = detail(b, 'throughMid');
  b.box(12.8, 0.12, 0.14, russet, 0, 1.0, -32.5);
  for (let x = -6; x <= 6; x += 2) {
    b.box(0.147, 1.0, 0.156, tar, x, 0.5, -32.5);
    b.box(0.212, 0.133, 0.191, copper, x, 1.021, -32.5);
  }
  k.walk.box(12.8, 1.0, 0.2, { color: 0 }, 0, 0.5, -32.5);
  for (const z of [-13.5, -18, -27, -32.356]) {
    b.box(12.8, 0.471, 0.527, chestnut, 0, -0.269, z);
    b.box(12.785, 0.052, 0.569, copper, 0, -0.421, z);
    b.box(5.86, 0.044, 0.531, ash, 0, -0.022, z);
    if (z > -32) k.walk.box(12.8, 0.5, 0.55, { color: 0 }, 0, -0.25, z);
    for (const s of SIDES) {
      for (const x of [3.035, 5.916]) {
        b.box(0.329, 0.537, 0.61, iron, s * x, -0.255, z);
        b.box(0.172, 0.568, 0.629, copper, s * x, -0.258, z);
      }
    }
  }
  for (const s of SIDES) {
    b.box(0.4, 0.4, 9.08, tar, s * 3, -0.25, -22.5);
    b.box(0.209, 0.077, 9.07, russet, s * 3, -0.044, -22.5);
    b.box(0.421, 0.549, 0.411, iron, s * 4.5, -0.309, -32);
    const near = detail(b, 'near');
    for (let i = 0; i < 9; i++) {
      b.push().translate(s * 4.5, -0.659 - i * 0.354, -32).rotateY((i % 2) * PI / 2).scale(1, 1.661, 1)
        .torus(0.134, 0.042, 4, 7, i % 3 === 2 ? copper : iron).pop();
    }
    b.push().translate(s * 4.5, -4.01, -32).rotateZ(PI / 2).torus(0.298, 0.066, 5, 11, copper, 0, 0, 0, 1.68 * PI).pop();
    near();
  }
  mid();
}
