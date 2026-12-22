import type { BufferGeometry } from 'three';
import { Geo } from '../art/geo.ts';
import { mulberry32 } from '../core/math.ts';
import { foldedLeaf, leafShelf } from './crown.ts';

/** Hazel grows from a single stool. Its outer rods arch under the leaf fans. */
export function hazelStool(close: boolean): BufferGeometry {
  const g = new Geo();
  const random = mulberry32(0x7539);
  const blade = foldedLeaf(close);
  const bark = { color: 0x3f4036, colorTop: 0x777353 };
  for (let stem = 0; stem < 7; stem++) {
    const angle = stem * 2.4 + random() * 0.65;
    const reach = 0.55 + random() * 1.19, height = 1.58 + random() * 1.05;
    const x = Math.cos(angle) * reach, z = Math.sin(angle) * reach;
    g.sweep([
      [x * 0.04, -0.18, z * 0.04, 0.10],
      [x * 0.21, height * 0.56, z * 0.21, 0.076],
      [x * 0.65, height * 0.90, z * 0.65, 0.054],
      [x, height, z, 0.02],
    ], close ? 5 : 3, bark);
    const radius = 0.92 + random() * 0.54;
    // Leaves run down the arch and break into sprays at its edges.
    g.push().move(x * 0.73, height * 0.53, z * 0.73)
      .rot(0, -angle, 0.23).scale(radius * 0.97, height * 0.53, radius * 0.69);
    g.ico(1, close ? 1 : 0, [0, 0, 0], {
      color: 0x183e38, colorTop: 0x51774a, speckle: 0.09, lumpy: 0.16, seed: stem, sway: [0.07, 0.31],
    });
    g.pop();
    leafShelf(g, x * 1.06, height * 0.56, z * 1.06, radius * 0.86, 0.91,
      angle + 0.7, stem + 2, 0x193e38, 0x588150, false);
    leafShelf(g, x, height * 0.91, z, radius, 0.92, angle, stem, 0x173f3b, 0x5b8247, close);
    for (let shoot = 0; shoot < (close ? 3 : 2); shoot++) {
      const bearing = angle + (shoot - 1) * 0.78;
      const tipX = x + Math.cos(bearing) * radius * 0.65;
      const tipZ = z + Math.sin(bearing) * radius * 0.65;
      const tipY = height * 0.92 + radius * (0.30 - shoot * 0.12);
      for (const spread of [-0.59, 0.56]) {
        const size = radius * (close ? 0.53 : 0.42);
        g.push().move(tipX, tipY, tipZ).rot(0.14, -bearing + spread, -0.25).scale(size, size, size * 1.24);
        g.add(blade, { color: 0x325a3c, colorTop: 0x72984c, sway: [0.25, 0.58] });
        g.pop();
      }
    }
    if (close) {
      const endX = x * 0.47 + z * 0.4, endZ = z * 0.47 - x * 0.4;
      g.limb(x * 0.21, height * 0.55, z * 0.21, endX, height * 0.76, endZ, 0.047, 0.014, 4, bark);
      leafShelf(g, endX, height * 0.77, endZ, radius * 0.59, 0.64, angle + 1, stem + 3, 0x204a40, 0x71944f, false);
    }
  }
  return g.build();
}
