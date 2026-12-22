// Worn landing flags follow the old banks down to the raft water. The cave
// floor remains the walking surface, including the gaps between the flags.
import * as THREE from 'three';
import type { PropSet } from '../art/kit.ts';
import { mulberry32 } from '../core/math.ts';
import type { Heights } from './heights.ts';

export function drownedLandings(ps: PropSet, H: Heights, water: number): void {
  const dice = mulberry32(9126);
  const wet = new THREE.Color(0x365b58),
    tide = new THREE.Color(0x839788);
  const dry = new THREE.Color(0xb0a48a),
    pigment = new THREE.Color();
  const pos: number[] = [],
    colors: number[] = [];
  // Each segment follows the surveyed bank, from the Steps launch to the
  // near shoulder of the throat and the quieter south rim of the Flooded Hall.
  const banks = [
    [120, 175.1, 129, 168.2, -1],
    [132, 162.2, 141, 159.9, -1],
    [154, 161.2, 166, 168.6, -1],
    [183, 172.1, 192, 177.5, 1],
  ];
  for (const [x0, z0, x1, z1, side] of banks) {
    const length = Math.hypot(x1 - x0, z1 - z0),
      dx = (x1 - x0) / length,
      dz = (z1 - z0) / length;
    const nx = -dz * side,
      nz = dx * side;
    for (let row = 0; row < 3; row++) {
      let along = row % 2 ? 0.7 : 0.0;
      while (along < length - 0.8) {
        const width = Math.min(1.25 + dice() * 1.12, length - along);
        const depth = 0.98 + 0.2 * dice(),
          lip = 0.045 + 0.03 * dice();
        const edge = (row - 1) * 1.19;
        const corners = [
          [0, 0.19],
          [0.17, 0],
          [width - 0.15, 0],
          [width, 0.19],
          [width - 0.04, depth - 0.15],
          [width - 0.25, depth],
          [0.12, depth],
        ];
        const ring = corners.map(([u, v]) => {
          const x = x0 + dx * (along + u) + nx * (edge + v),
            z = z0 + dz * (along + u) + nz * (edge + v);
          return [x, H.floorAt(x, z) + lip, z];
        });
        const cx = ring.reduce((a, p) => a + p[0], 0) / ring.length,
          cz = ring.reduce((a, p) => a + p[2], 0) / ring.length;
        const center = [cx, H.floorAt(cx, cz) + lip + 0.021, cz];
        const variation = 0.84 + 0.22 * dice();
        const vertex = (p: number[], face: number): void => {
          const height = p[1] - water;
          pigment
            .copy(wet)
            .lerp(tide, THREE.MathUtils.smoothstep(height, -0.12, 0.16))
            .lerp(dry, THREE.MathUtils.smoothstep(height, 0.16, 0.49))
            .multiplyScalar(variation * face);
          pos.push(...p);
          colors.push(pigment.r, pigment.g, pigment.b);
        };
        for (let i = 0; i < ring.length; i++) {
          const a = ring[i],
            b = ring[(i + 1) % ring.length];
          // Orient each top toward the sky on both sides of the channel.
          const p = side < 0 ? a : b,
            q = side < 0 ? b : a;
          vertex(center, 1);
          vertex(p, 1);
          vertex(q, 1);
          const lower = [p[0], p[1] - 0.18, p[2]],
            next = [q[0], q[1] - 0.18, q[2]];
          vertex(p, 0.77);
          vertex(lower, 0.68);
          vertex(q, 0.77);
          vertex(q, 0.77);
          vertex(lower, 0.68);
          vertex(next, 0.68);
        }
        along += width + 0.055;
      }
    }
    for (const [along, scale] of [
      [0.1, 0.68],
      [0.22, 0.52],
      [0.87, 0.78],
    ]) {
      const x = x0 + (x1 - x0) * along - nx * 0.95,
        z = z0 + (z1 - z0) * along - nz * 0.95;
      const y = H.floorAt(x, z) - 0.12;
      // Folded blades emerge from a shared crown. The seed head sits on a
      // continuous stalk so it stays attached in silhouette at the waterline.
      for (let blade = 0; blade < 5; blade++) {
        const yaw = blade * 2.4 + along * 3,
          reach = scale * (0.35 + 0.07 * blade);
        const bx = Math.cos(yaw) * reach,
          bz = Math.sin(yaw) * reach;
        const h = scale * (1.05 + 0.13 * (blade % 3));
        ps.leaf.sweep(
          [
            [x, y, z, 0.065],
            [x + bx * 0.35, y + h * 0.7, z + bz * 0.35, 0.079],
            [x + bx, y + h, z + bz, 0.009],
          ],
          3,
          { color: 0x536e62, colorTop: 0x92a78b },
        );
      }
      ps.leaf.limb(x, y, z, x + 0.09, y + scale * 1.72, z + 0.06, 0.037, 0.027, 4, {
        color: 0x66785d,
        colorTop: 0x99a489,
      });
      ps.leaf.limb(
        x + 0.075,
        y + scale * 1.44,
        z + 0.05,
        x + 0.092,
        y + scale * 1.73,
        z + 0.061,
        0.056,
        0.043,
        5,
        { color: 0x756547, colorTop: 0xa1976f },
      );
    }
  }
  const flags = new THREE.BufferGeometry();
  flags.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  flags.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  flags.computeVertexNormals();
  ps.stone.add(flags, { painted: true, plain: true });
}
