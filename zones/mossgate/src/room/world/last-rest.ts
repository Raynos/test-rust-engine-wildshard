import * as THREE from 'three';
import type { PropSet } from '../art/kit.ts';
import type { Heights } from './heights.ts';

/** The last fire before Old Hush: a socket of cold stone and four hammered
 * bronze ribs lifting the small iron bowl clear of its bed of ashes. */
export function lastRestStand(ps: PropSet, heights: Heights): void {
  const stone = ps.stone, metal = ps.wood;
  // The broken ash kerb sits low enough to run the staff up to the flame.
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4 + 0.04, b = (i + 1) * Math.PI / 4 - 0.025;
    const outer = [1.76, 1.68, 1.48, 1.82, 1.72, 1.57, 1.77, 1.68][i];
    const outline = new THREE.Shape();
    const points = [[a, 0.67], [a, outer - 0.18], [a + 0.09, outer], [b - 0.12, outer + 0.03],
      [b, outer - 0.27], [b, 0.73]];
    points.forEach(([angle, radius], n) => {
      const x = Math.cos(angle) * radius, y = Math.sin(angle) * radius;
      if (n === 0) outline.moveTo(x, y);
      else outline.lineTo(x, y);
    });
    outline.closePath();
    const slab = new THREE.ExtrudeGeometry(outline, { depth: 0.19, bevelEnabled: true,
      bevelSegments: 1, bevelThickness: 0.035, bevelSize: 0.045, steps: 1 });
    slab.rotateX(-Math.PI / 2);
    slab.translate(0, -0.16 + 0.015 * (i % 3), 0);
    const vertices = slab.getAttribute('position');
    for (let v = 0; v < vertices.count; v++) {
      const world = ps.world(vertices.getX(v), 0, vertices.getZ(v));
      vertices.setY(v, vertices.getY(v) + heights.floorAt(world.x, world.z) - world.y);
    }
    slab.computeVertexNormals();
    stone.add(slab, { color: i % 3 ? 0x555568 : 0x636371, colorTop: 0x9994a3, flat: true });
    slab.dispose();
  }

  stone.lathe([[0.56, 0.06], [0.64, 0.13], [0.65, 0.23], [0.46, 0.31],
    [0.40, 0.54], [0.45, 0.59]], 8, [0, 0, 0], { color: 0x484352, colorTop: 0x7c7783, flat: true });
  const bronze = { color: 0x694b3c, colorTop: 0xb68e60, flat: true };
  for (let i = 0; i < 4; i++) {
    const angle = i * Math.PI / 2 + 0.24;
    metal.push().rot(0, angle, 0);
    metal.sweep([[0.4, 0.22, 0, 0.14], [0.52, 0.39, 0, 0.15], [0.34, 0.67, 0, 0.10],
      [0.39, 0.94, 0, 0.10], [0.58, 1.18, 0, 0.11], [0.66, 1.40, 0, 0.07],
      [0.63, 1.51, 0, 0.018]], 5, bronze, 0.77);
    metal.pop();
  }
  metal.lathe([[0.46, 0.95], [0.56, 1.02], [0.57, 1.10], [0.49, 1.11]],
    12, [0, 0, 0], bronze);
}
