import type { Group, InstancedBufferGeometry, Mesh } from 'three';
import { buildGrass, grassFade, grassLod } from '../../render/grass.ts';
import type { GrassTuft } from '../../render/grass.ts';
import { noise2, smoothstep } from '../../util/noise.ts';
import { Rng } from '../../util/rng.ts';
import { V } from '../growth.ts';
import { BIOME_PAL } from '../island.ts';
import type { World } from '../world.ts';

export const spine = (z: number) => .78 * Math.sin((z - 2) * .27);
const { hypot, min, max } = Math;

function track(x: number, z: number, x0: number, z0: number, dx: number, dz: number): number {
  const u = x - x0, v = z - z0;
  const t = min(1, max(0, (u * dx + v * dz) / (dx * dx + dz * dz)));
  return hypot(u - t * dx, v - t * dz);
}

/** The old line of stones has since grown two footpaths and a shorter
 * sweep from the hung kites to the hawks. Distances are to the edges
 * of the bare ground, so shade, tufts and stems can use the same mask. */
export function clearing(x: number, z: number): number {
  return min(
    Math.abs(x - spine(z)) - 1.18,
    track(x, z, 0, -33.6, 0, 8.1) - 2.01,
    hypot(x, z - 4) - 3.02,
    hypot(x, z - 17) - 2.71,
    hypot(x + 9, z + 5) - 2.547,
    hypot(x - 7.5, z + 9) - 2.273,
    hypot(x - 2, z + 8) - .924,
    // A winding way to the paper birds. The direct line from the
    // Great Updraft touches the corner of the shrine.
    track(x, z, -6.35, 12.09, 2.90, -11.34) - 1.12,
    track(x, z, -3.45, .75, 6.65, -2.25) - 1.06,
    track(x, z, -4.89, 7.32, 8.47, -.13) - .891,
    track(x, z, 3.58, 7.19, -.38, -8.69) - .921,
    track(x, z, -7.213, -3.65, 7.5, 3.93) - .722,
    track(x, z, .24, -3.94, 6.173, -3.3) - .568,
    track(x, z, 1.64, -.44, 5.61, -3.47) - .681
  );
}

/** A lawn seeded in Mossback's frame. Gusts, shadows and the bending
 * around a rider's boots stay in world space. */
export function plantMeadow(world: World, node: Group, height: (x: number, z: number) => number): void {
  const r = new Rng(728431);
  const tufts: GrassTuft[] = [];
  const stride = .436;
  for (let u = -24; u < 24; u += stride) for (let v = -34; v < 30; v += stride) {
    const x = u + r.next() * stride, z = v + r.next() * stride;
    const radial = (x / 24) ** 2 + ((z + 2) / 32) ** 2;
    if (radial > .934) continue;
    const moss = noise2(.281 * x, .281 * z, 51);
    const finch = noise2(1.138 * x, 1.138 * z, 849);
    const edge = clearing(x, z) + .223 * finch;
    if (edge < -.134 || r.next() < .09 - .29 * moss) continue;
    const wear = smoothstep(-.151, .793, edge);
    const scale = (.174 + .272 * wear) * (1 + .38 * moss + .211 * finch) * r.range(.693, 1.23);
    const slope = Math.sqrt(1 - radial);
    tufts.push({
      x, y: height(x, z) - .059 - .035 * (1 - slope), z, scale, rot: r.range(0, Math.PI * 2),
      tint: .57 + .381 * moss + .292 * finch + r.range(-.137, .107),
      nx: x * 5 / (24 * 24 * slope), nz: (z + 2) * 5 / (32 * 32 * slope),
    });
  }
  const lawn = buildGrass(tufts, { ...BIOME_PAL.meadow, grass: 0x548f39, grass2: 0xbac850 }, true);
  if (!lawn) return;
  lawn.name = 'Mossback • meadow of the bells';
  node.add(lawn);
  const at = V();
  world.onView.push((camera) => {
    node.worldToLocal(at.copy(camera));
    const far = grassFade.value.y;
    lawn.visible = at.lengthSq() < (far + 38) ** 2;
    if (!lawn.visible) return;
    for (const cell of lawn.children as Mesh<InstancedBufferGeometry>[]) {
      const geo = cell.geometry;
      const sphere = geo.boundingSphere!;
      cell.visible = at.distanceTo(sphere.center) < far + sphere.radius;
      geo.instanceCount = max(1, Math.round(geo.userData.tufts * grassLod.density));
    }
  });
}
