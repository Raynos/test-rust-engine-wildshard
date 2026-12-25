// What the room's game sets up to be shot at (play/worldviews.ts): the camp's straw butts, and the marks of the long lane,
// a round of felt on a pole under a long red pennant. They stand here as still things.
import { CylinderGeometry, IcosahedronGeometry, type BufferGeometry, type Color } from 'three';
import { MeshBuilder, col } from './room/gfx/materials.ts';
import { BUTTS, BUTT_Y, LANE, LANE_MARKS } from './room/play/placements.ts';
import { travel } from './travel.ts';

export interface Target { x: number; z: number; yaw: number }
/** Height of a target's middle over the ground, the radius of its edge, and how far a butt's stand reaches before and behind it. */
export const MIDDLE = BUTT_Y, EDGE = .63, STAND = { front: .2, back: .77 };
export const butts: readonly Target[] = BUTTS;
/** The lane's marks, 14 m apart. The room's first three stand where the wide roads cross, so here one of them stands before the crossing and one at the lane's far end. */
export const marks = (): readonly Target[] => (travel.on
  ? [-10, 42, 56, 70, 84, 98].map((s) => { const ux = Math.sin(LANE.yaw), uz = Math.cos(LANE.yaw); return { x: LANE.x + ux * s - uz * 9, z: LANE.z + uz * s + ux * 9, yaw: LANE_MARKS[0].yaw }; })
  : LANE_MARKS);

function pole(b: MeshBuilder, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r: number, c: Color, sides = 6): void {
  const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, long = Math.hypot(dx, dy, dz);
  b.push().translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2).rotate(Math.acos(dy / long), Math.atan2(dx, dz), 0).add(new CylinderGeometry(r * .85, r, long, sides), c).pop();
}
/** Rings painted on a face that looks to +z, from the outside in. */
function rings(b: MeshBuilder, radii: readonly number[], colours: readonly Color[], z: number): void {
  const N = 24;
  colours.forEach((c, i) => {
    for (let j = 0; j < N; j++) {
      const [o0, o1, i1, i0] = [[j, i], [j + 1, i], [j + 1, i + 1], [j, i + 1]].map(([k, q]) => b.vert(Math.cos(k / N * Math.PI * 2) * radii[q], Math.sin(k / N * Math.PI * 2) * radii[q], z, 0, 0, 1, c));
      b.quad(o0, o1, i1, i0);
    }
  });
}
/** A straw round on a tripod. The middle of its face is the origin. */
export function butt(): BufferGeometry {
  const b = new MeshBuilder(), wood = col(0x5a3f28);
  b.push().rotate(Math.PI / 2, 0, 0).add(new CylinderGeometry(EDGE, EDGE, .3, 22), (p, _n, out) => out.set(0xc8a45c).multiplyScalar(.82 + .18 * Math.sin(p.x * 31 + p.y * 17))).pop();
  rings(b, [.6, .47, .34, .21, .09, 0], [0xe8e2d0, 0x2a2622, 0x3f6fa8, 0xb53a2c, 0xe6b83a].map((c) => col(c)), .156);
  pole(b, -.5, -MIDDLE, .18, -.2, .58, -.14, .035, wood); pole(b, .5, -MIDDLE, .18, .2, .58, -.14, .035, wood);
  pole(b, 0, -MIDDLE, -.75, 0, .6, -.14, .035, wood); pole(b, -.36, -.36, -.16, .36, -.36, -.16, .028, wood);
  return b.build();
}
/** A mark of the lane: white felt with a red ring and a dark eye, two tassels, and the pennant at the pole's head. */
export function mark(): BufferGeometry {
  const b = new MeshBuilder(), felt = col(0xe9e3d2), red = col(0xb5301f), wood = col(0x5a3f28);
  b.push().rotate(Math.PI / 2, 0, 0).add(new CylinderGeometry(EDGE, EDGE, .1, 22), (p, _n, out) => out.copy(red).multiplyScalar(.85 + .15 * Math.sin(p.x * 23 + p.y * 19))).pop();
  rings(b, [.57, .4, .27, .12, 0], [felt, red, felt, col(0x2a2420)], .056);
  pole(b, 0, -MIDDLE, -.09, 0, 2.5, -.09, .045, wood); pole(b, -.5, .05, -.08, .5, .05, -.08, .028, wood);
  b.push().translate(0, 2.52, -.09).scale(.07, .09, .07).add(new IcosahedronGeometry(1, 0), col(0xd09a3c), [0, .35]).pop();
  for (const s of [-1, 1]) {      // the pennant, seen from both sides
    const [a, c, m0, m1] = [[.04, 2.44], [.04, 2], [.62, 2.26], [.62, 2.02]].map(([x, y]) => b.vert(x, y, -.09, 0, 0, s, red)), tip = b.vert(1.25, 1.96, -.09, 0, 0, s, col(0xe6b83a));
    if (s > 0) { b.quad(c, m1, m0, a); b.tri(m1, tip, m0); } else { b.quad(a, m0, m1, c); b.tri(m0, tip, m1); }
  }
  for (const x of [-.3, .3]) { pole(b, x, -.56, 0, x, -.86, .02, .012, red, 4); b.push().translate(x, -.9, .02).scale(.045, .08, .045).add(new IcosahedronGeometry(1, 0), red).pop(); }
  return b.build();
}
