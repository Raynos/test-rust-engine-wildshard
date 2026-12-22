import { Vector3 } from 'three';
import { noise2, smoothstep } from '../util/noise.ts';
import type { Island } from './island.ts';
import { cliffPoint } from './scarps.ts';
import type { CliffWork } from './scarps.ts';

/**
 * Build the sod directly over the first row of wall triangles. The upper
 * seam coincides with their rim and the lower ends taper into the rock.
 * A fresh ideal radius here leaves daylight at the bends in the coast.
 */
export function turf(island: Island, wall: CliffWork) {
  const d = island.def, n = wall.segments, start = wall.pos.length / 3;
  const sub = d.r < 6 ? 1 : d.biome === 'orchard' ? 3 : 2;
  const size = n * sub;
  const wet = d.biome === 'forest' || d.biome === 'orchard' || d.biome === 'mushroom';
  const bare = d.biome === 'ruin' || d.biome === 'crag' || d.biome === 'storm';
  const rim = new Vector3(), p = new Vector3();
  for (let i = 0; i < size; i++) {
    const s = i / sub;
    cliffPoint(wall, s, 0, rim);
    const dx = rim.x - d.x, dz = rim.z - d.z;
    const den = Math.hypot(dx, dz) || 1;
    const bed = noise2(dx * .241, dz * .241, d.seed + 41);
    const leaf = noise2(dx * 1.79, dz * 1.79, d.seed + 71);
    const cover = smoothstep(-.91, .57, bed + leaf * .45);
    const thickness = (.067 + .11 * cover) * (bare ? .46 : 1);
    const length = (.319 + .409 * cover + .12 * leaf) * (wet ? 1.21 : bare ? .51 : 1);
    const tint = .48 + .25 * bed + .19 * leaf;
    const drop = Math.max(.01, rim.y - cliffPoint(wall, s, 1, p).y);
    const depth = Math.min(.988, length / drop);
    wall.vertex(dx, rim.y, dz, tint, 1, .931 - .134 * cover, 0, 0, .018);
    cliffPoint(wall, s, depth * .351, p);
    wall.vertex(p.x - d.x + dx / den * thickness, p.y, p.z - d.z + dz / den * thickness,
      tint, .884, .773 - .229 * cover, 0, 0, .319);
    cliffPoint(wall, s, depth, p);
    wall.vertex(p.x - d.x - .035 * dx / den, p.y, p.z - d.z - .035 * dz / den,
      tint, .631, .964, 0, 0, 1);
  }
  for (let i = 0; i < size; i++) {
    const a = start + i * 3, c = start + ((i + 1) % size) * 3;
    for (let j = 0; j < 2; j++) {
      wall.idx.push(a + j, c + j + 1, a + j + 1, a + j, c + j, c + j + 1);
    }
    // The little stones merge into one mesh per region. A second
    // rim there would be drawn directly over the first.
    if (d.r >= 6 && i % sub === 0) {
      const next = start + ((i + sub) % size) * 3;
      wall.distant.push(a, next + 1, a + 1, a, next, next + 1);
    }
  }
}
