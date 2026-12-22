import * as THREE from 'three';
import { mulberry32 } from '../../core/math.ts';
import { POOL } from '../zone.ts';
import { S } from './kit.ts';
import type { Area, Batch } from './kit.ts';

type Point = [number, number, number];

// Keep a short-lived copy of the cap triangles while seating the market.
// Feet elsewhere use the same grade as before. A jar can span two different stones.
export class MarketPaving {
  private faces: { x: number; z: number; cap: Point[] }[] = [];

  private readonly grade: Pick<Area, 'h'>;
  constructor(grade: Pick<Area, 'h'>, b: Batch) { this.grade = grade;
    const rng = mulberry32(0x1a57a7e);
    const wear = mulberry32(0xceba4);
    const colors = [0x996241, 0xa76d4c, 0xa56d51, 0xb1805e, 0xa88369, 0xb9845b, 0x987261, 0xae795d];
    for (let startZ = 27.1; startZ < 38; ) {
      const courseDepth = .418 + rng() * .186;
      const z = startZ + courseDepth * .5;
      let startX = -15.85 + .56 * rng();
      startZ += courseDepth;
      while (startX < -2.55) {
        const stride = .37 + rng() * .39;
        const x = startX + stride * .5;
        startX += stride;
        const apron = Math.hypot((x + 9.3) / 6.7, (z - 32.1) / 5.35);
        if (apron + .23 * rng() > 1.23 || Math.hypot(x - POOL.x, z - POOL.z) < 11.15) continue;
        const y = grade.h(x, z);
        const edge = Math.max(0, apron - .76) * .094;
        const h = .023 + .009 * rng() - edge;
        const w = stride * .5 - .005 - rng() * .006, d = courseDepth * .5 - .005 - rng() * .005;
        const cut = .018 + .069 * rng();
        const flat = [[-w, -d + cut], [-w + cut * .64, -d], [w - cut * .86, -d], [w, -d + cut * .9],
          [w, d - cut * .4], [w - cut * .5, d], [-w + cut, d], [-w, d - cut * .7]];
        const corners = flat.map(([u, v]) => [x + u + (rng() - .5) * .014, z + v + (rng() - .5) * .016]);
        if (Math.max(...corners.map(([px, pz]) => Math.abs(grade.h(px, pz) - y))) > .14) continue;
        const centre: Point = [x, y + h + .003, z];
        const cap: Point[] = [centre], rim: Point[] = [], low: Point[] = [];
        for (const [px, pz] of corners) {
          const round = .005 + wear() ** 2 * .022;
          const qx = px + (x - px) * round / w, qz = pz + (z - pz) * round / d;
          cap.push([qx, grade.h(qx, qz) + h - .005 * wear(), qz]);
          rim.push([px, grade.h(px, pz) + h - round * .65, pz]);
          low.push([px + (px - x) * .017, grade.h(px, pz) + h - .046, pz + (pz - z) * .017]);
        }
        this.faces.push({ x, z, cap });
        const points = [...cap, ...rim, ...rim, ...low];
        // A few old tile stamps survive along the dry end of the square.
        const stamp = Math.sin(x * 4.3 + z * 16.7) > .71 ? 1028.5 : 1026.5;
        const tone: number[] = [], uv: number[] = [], index: number[] = [];
        for (const [k, [px, , pz]] of points.entries()) {
          const t = k === 0 ? 1.02 : k <= 8 ? .86 + .2 * wear() :
            k <= 16 ? .48 + .41 * wear() : k <= 24 ? .33 : .16;
          tone.push(t, t * (.89 + t * .11), t * (.79 + t * .21));
          uv.push(stamp + .5 * (px - x) / w, .5 + .5 * (pz - z) / d);
        }
        for (let i = 0; i < 8; i++) {
          const a = 1 + i, c = 1 + (i + 1) % 8;
          index.push(0, c, a, a, c, a + 8, c, c + 8, a + 8, a + 16, c + 16, a + 24, c + 16, c + 24, a + 24);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(tone, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setIndex(index);
        g.computeVertexNormals();
        b.add(g, null, { surf: S.STONE, color: colors[Math.floor(rng() * colors.length)], ground: null });
        g.dispose();
      }
    }
  }

  h(x: number, z: number) {
    const clay = this.grade.h(x, z);
    for (const stone of this.faces) {
      const dx = x - stone.x, dz = z - stone.z;
      if (Math.abs(dx) > .4 || Math.abs(dz) > .32) continue;
      const [cx, cy, cz] = stone.cap[0];
      for (let i = 1; i <= 8; i++) {
        const a = stone.cap[i], b = stone.cap[1 + i % 8];
        const ax = a[0] - cx, az = a[2] - cz, bx = b[0] - cx, bz = b[2] - cz;
        const det = ax * bz - bx * az;
        const u = (dx * bz - dz * bx) / det, v = (ax * dz - az * dx) / det;
        if (u >= 0 && v >= 0 && u + v <= 1) return Math.max(clay, cy + (a[1] - cy) * u + (b[1] - cy) * v);
      }
    }
    return clay;
  }
}
