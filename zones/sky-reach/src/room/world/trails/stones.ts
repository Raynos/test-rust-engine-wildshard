import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder } from '../../util/meshBuilder.ts';
import type { Rng } from '../../util/rng.ts';
import { V } from '../kitewick/craft.ts';
import type { Ground } from './contact.ts';

const stone = [0xefc791, 0xe5b880, 0xe4c19e, 0xd3a687, 0xc99e89, 0xffdca7, 0xe8be96, 0xc5afa4];
const brick = [0xb76f50, 0xd68254, 0xbd825e, 0xc66948];

/** Six hand-split faces per flagstone. Keep larger chips at opposite
 * corners. Drop the skirt deep enough to sink into a changing slope. */
export function flagstone(b: MeshBuilder, ground: Ground, rng: Rng, x: number, z: number,
  yaw: number, width: number, length: number, fired = false) {
  const w = width / 2, d = length / 2, ca = Math.cos(yaw), sa = Math.sin(yaw);
  const top = rng.range(.037, .063);
  const dye = rng.pick(fired ? brick : stone);
  const face = { color: dye, kind: KIND.rock, jitter: .048 };
  const flank = { ...face, ao: [.39, .88] as [number, number] };
  const points = [[-.97, -.87], [-1, rng.range(.067, .78)], [rng.range(-.81, -.33), .97],
    [.96, .98], [1, rng.range(-.76, -.17)], [rng.range(.32, .79), -.94]];
  const outer = [], rim = [];
  for (const [u, v] of points) {
    const px = w * (u + rng.gauss() * .072), pz = d * (v + rng.gauss() * .091);
    const dx = ca * px + sa * pz, dz = ca * pz - sa * px;
    const y = ground(x + dx, z + dz);
    if (y === null) return;
    outer.push(V(x + dx, y - .026, z + dz));
    rim.push(V(x + dx * .848, y + top + rng.range(-.009, .009), z + dz * .787));
  }
  b.quad(rim[0], rim[1], rim[2], rim[3], face);
  b.quad(rim[3], rim[4], rim[5], rim[0], face);
  for (let j = 0; j < 6; j++) {
    const next = (j + 1) % 6;
    b.quad(outer[j], outer[next], rim[next], rim[j], flank);
  }
}

// First course lies at the threshold. The bearing points inland.
type Apron = [x: number, z: number, yaw: number, columns: number, rows: number];
const entry: Record<string, Apron[]> = {
  westgate: [
    [-18.51, 0, 1.57, 9, 9], [-6.94, -5.71, .1, 7, 7],
    [-8.51, 4.09, 3.1, 5, 3], [20.19, 1.85, -1.64, 6, 6],
  ],
  orchard1: [[-5.99, -.33, 1.51, 5, 4], [4.82, 2.22, -1.71, 5, 5], [.25, 6.5, -3.1, 5, 3]],
  orchard2: [[-.26, -6.52, .041, 5, 5], [5.54, -.51, -1.5, 5, 5]],
  kitewick: [
    [-46, -10.88, 1.37, 6, 5], [-52, 4.71, 1.64, 6, 4],
    [-38.84, 0, -1.62, 11, 10], [38.9, 0, 1.52, 11, 10],
    [44.27, -3.14, .36, 6, 5], [51.42, 3, -1.5, 8, 5], [-9.21, 20.61, 2.79, 5, 5],
  ],
  millstone: [[-26.08, 12.7, 2, 6, 5], [-3.72, 1.94, .38, 7, 5], [1.41, -5, -.3, 6, 4]],
  goatfell: [[30.6, -14.9, -1.11, 5, 5], [8.53, 3.44, 2.16, 5, 5]],
};

export function pavement(b: MeshBuilder, ground: Ground, rng: Rng, id: string) {
  for (const [x, z, yaw, cols, rows] of entry[id]) {
    const ca = Math.cos(yaw), sa = Math.sin(yaw);
    for (let i = 0; i < rows; i++) {
      const wear = i / rows;
      for (let j = 0; j < cols; j++) {
        if (i > 1 && rng.chance(wear * wear * .685)) continue;
        const u = j - (cols - 1) / 2;
        const dx = u * .446 + (i % 2 ? .118 : -.118) + rng.gauss() * .037;
        const dz = i * .287 + rng.gauss() * .031 - dx * dx * .071;
        const chipped = .986 - rng.next() * .276 * wear;
        flagstone(b, ground, rng, x + ca * dx + sa * dz, z + ca * dz - sa * dx,
          yaw + rng.gauss() * .17 + dx * .126, .428 * chipped, .276 * chipped,
          i === 1 || (j === 0 || j === cols - 1) && i % 2 === 1);
      }
    }
  }
}
