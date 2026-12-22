import type { MeshBuilder } from '../../util/meshBuilder.ts';
import type { Kit } from '../kit.ts';
import { detail } from '../artDistance.ts';
import { PI, SIDES, TAU, V, brass } from '../kitewick/craft.ts';
import { flame } from '../kitewick/fittings.ts';
import { halfW } from './body.ts';
import { chestnut, copper, furnace, iron, russet, sun, tar, teal } from './naval.ts';

/** A cage of staves surrounds the floating ember. The hot core shows
 * between them at night and through the bell mouth from far below. */
function hearth(b: MeshBuilder, ribs: number, damaged: boolean): void {
  b.lathe([[1.41, -2.486], [2.193, -2.379], [2.443, -1.953], [2.592, -1.292], [2.271, -1.126]], ribs, iron);
  b.lathe([[2.637, 0.979], [2.742, 1.236], [2.276, 1.722], [1.842, 2.526], [0.741, 2.937], [0.052, 3.249]], ribs, { color: [0x883944, 0xc0623e], kind: 7 });
  b.cyl(1.822, 1.599, 3.742, ribs, damaged ? furnace : sun, 0, -2.268, 0);
  b.cyl(2.477, 2.436, 0.214, ribs, copper, 0, -2.174, 0);
  b.cyl(2.832, 2.871, 0.216, ribs, copper, 0, 1.082, 0);
  b.cyl(0.782, 1.233, 0.589, ribs, iron, 0, 2.812, 0);
  for (let j = 0; j < ribs; j++) {
    if (damaged && j === 2) continue;
    b.push().rotateY(j * TAU / ribs);
    b.beam(V(-0.521, -1.549, 2.416), V(0.538, 1.134, 2.687), 0.648, iron, 0.287);
    const closeTrim = detail(b, 'near');
    b.beam(V(0.548, 1.249, 2.701), V(0.228, 2.993, 0.842), 0.183, copper);
    if (j % 2 === 0) {
      b.box(0.35, 0.358, 0.392, brass, 0.482, 1.062, 2.748);
      b.beam(V(-0.538, -1.598, 2.492), V(-0.238, -2.449, 1.743), 0.304, copper);
    }
    closeTrim();
    b.pop();
  }
  const mid = detail(b, 'throughMid');
  b.cyl(2.766, 2.631, 0.177, ribs, brass, 0, -1.427, 0);
  b.cyl(2.057, 2.076, 0.142, ribs, copper, 0, 2.161, 0);
  b.cyl(1.875, 1.614, 0.217, ribs, furnace, 0, -2.519, 0);
  b.cyl(1.496, 1.198, 0.222, ribs, sun, 0, -2.691, 0);
  b.push().translate(0, -2.358, 0).rotateX(PI + 0.329);
  if (!damaged) flame(b, 0, 0, 0, 3.362, 1.189, 0.97);
  const close = detail(b, 'near');
  for (const s of SIDES) flame(b, s * 0.799, 0, 0.077, 1.931 + s * 0.549, 0.621, s * 2.362);
  b.pop();
  close();
  mid();
}

/** Each chamber bears on a double outrigger and a diagonal tie up to
 * the wale. Broad vanes lean back between the outboard crossbeams. */
export function liftChambers(k: Kit): void {
  const b = k.b;
  for (const s of SIDES) {
    for (const [z, scale] of [[-44, 1], [-8, 1.097], [26, 0.885]]) {
      const x = s * (halfW(z) + 4.317);
      const y = z < 0 ? -14.86 : -13.77;
      const damaged = s > 0 && z === -8;
      b.push().translate(x, y, z).scale(scale);
      if (damaged) b.rotateZ(0.206).rotateX(-0.134);
      const cage = detail(b, 'throughMid');
      hearth(b, 10, damaged);
      cage();
      const far = detail(b, 'far');
      b.cyl(2.396, 1.837, 1.278, 8, iron, 0, -2.452, 0);
      b.cyl(2.501, 2.416, 2.557, 8, damaged ? furnace : sun, 0, -1.203, 0);
      b.cyl(0.715, 2.774, 1.77, 8, copper, 0, 1.24, 0);
      for (let j = 0; j < 4; j++) {
        b.push().rotateY(j * PI / 2);
        b.beam(V(-0.477, -1.346, 2.411), V(0.456, 1.332, 2.481), 0.673, iron);
        b.pop();
      }
      if (!damaged) b.cyl(1.239, 0.017, 2.161, 7, furnace, 0, -4.55, 0);
      far();
      b.pop();
      for (const end of SIDES) {
        const tip = V(x - s * 0.872, y + 0.34, z + end * 1.981);
        const braceZ = z + 4.367 * end;
        const toe = V(s * (halfW(braceZ) - 2.032), -14.411, braceZ);
        const cap = V(s * (halfW(braceZ) - 0.111), -6.369, braceZ);
        b.beam(toe, tip, 0.922, tar, 0.644);
        b.beam(cap, tip, 0.651, chestnut, 0.549);
        b.box(0.841, 0.946, 0.921, copper, cap.x, cap.y, cap.z);
        b.box(0.917, 0.689, 1.128, copper, tip.x, tip.y, tip.z);
        const closeTrim = detail(b, 'near');
        b.beam(toe.clone().lerp(tip, 0.649), cap.clone().lerp(tip, 0.466), 0.283, iron);
        b.beam(cap.clone().add(V(0.376 * s, 0, 0)), tip.clone().add(V(0.338 * s, 0, 0)), 0.178, brass);
        closeTrim();
      }
      // Swept wooden fins and a feather of beaten copper.
      for (const end of SIDES) {
        const a = V(x + s * 1.284, y + 1.038, z + end * 1.149);
        const p = V(x + s * 2.832, y + 3.471, z - 3.889 + end * 1.509);
        const q = V(x + s * 2.924, y + 5.239, z - 8.361 + end * 0.063);
        b.beam(a, p, 0.237, end > 0 ? copper : russet);
        b.beam(p, q, 0.196, end > 0 ? brass : tar);
        if (end === 1) {
          const l = a.clone().add(V(0, 0, -2.298));
          const m = p.clone().add(V(0, 0, -3.018));
          b.quad(l, a, p, m, damaged ? tar : teal, true);
          b.tri(m, p, q, russet, true);
        }
      }
    }
  }
}
