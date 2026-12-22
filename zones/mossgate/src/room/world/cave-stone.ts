// The floor under each settlement has a history of its own. Flags occupy the
// market ring and the barrow route; shelves of unworked slate break up the
// natural halls. Both are shallow render geometry on the actual walk surface.
import * as THREE from 'three';
import type { PropSet } from '../art/kit.ts';
import { hash2, vnoise } from '../core/math.ts';
import type { Heights } from './heights.ts';
import type { Room, UnderZone } from './under.ts';

type Point = [number, number];
const rock: Record<UnderZone, number[]> = {
  roothalls: [0x63634b, 0x817753, 0x735c48, 0x657154],
  market: [0xa78068, 0xc29a72, 0x8e7164, 0xaa8468, 0xc5ac87, 0xb39b79],
  drowned: [0x506d67, 0x687b72, 0x536a71, 0x748779],
  glowworm: [0x515c80, 0x546c81, 0x666584, 0x56628b],
  barrowroads: [0x898171, 0xa59980, 0x8f8774, 0x777b72],
  deep: [0x626777, 0x73788a, 0x667386, 0x666474],
  coldhearth: [0x666e87, 0x838698, 0x727b93, 0x696b86],
};

function site(i: number, j: number): Point {
  return [i + 0.2 + 0.6 * hash2(i, j, 43), j + 0.2 + 0.6 * hash2(i, j, 89)];
}

// Voronoi half-planes give adjacent stones a common joint without a square grid.
function jointPolygon(i: number, j: number, center: Point): Point[] {
  let polygon: Point[] = [
    [center[0] - 1.4, center[1] - 1.4],
    [center[0] + 1.4, center[1] - 1.4],
    [center[0] + 1.4, center[1] + 1.4],
    [center[0] - 1.4, center[1] + 1.4],
  ];
  for (let dj = -1; dj <= 1; dj++)
    for (let di = -1; di <= 1; di++) {
      if (di === 0 && dj === 0) continue;
      const [x, z] = site(i + di, j + dj);
      const nx = x - center[0],
        nz = z - center[1];
      const offset = (x + center[0]) * nx * 0.5 + (z + center[1]) * nz * 0.5;
      const next: Point[] = [];
      for (let k = 0; k < polygon.length; k++) {
        const a = polygon[k],
          b = polygon[(k + 1) % polygon.length];
        const da = a[0] * nx + a[1] * nz - offset,
          db = b[0] * nx + b[1] * nz - offset;
        if (da <= 0) next.push(a);
        const crossesJoint = (da <= 0) !== (db <= 0);
        if (crossesJoint) {
          const t = da / (da - db);
          next.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
        }
      }
      polygon = next;
    }
  return polygon;
}

export function caveFlagstones(ps: PropSet, H: Heights, room: Room): void {
  if (room.pit) return;
  const stone = rock[room.zone];
  const batches = stone.map(() => ({ position: [] as number[], index: [] as number[] }));
  const span = room.zone === 'coldhearth' ? 3.7 : room.zone === 'market' ? 1.78 : 3.05;
  const rz = room.rz ?? room.r;
  const built =
    room.zone === 'market' || room.zone === 'coldhearth' || room.zone === 'barrowroads' || room.zone === 'deep';
  const radius = Math.ceil(room.r / span),
    depth = Math.ceil(rz / span);
  for (let j = -depth; j < depth; j++)
    for (let i = -radius; i < radius; i++) {
      const center = site(i, j),
        x = room.x + center[0] * span,
        z = room.z + center[1] * span;
      const radiusFraction = Math.hypot((x - room.x) / room.r, (z - room.z) / rz);
      if (radiusFraction > 0.91 || !H.caveOpen(x, z)) continue;
      const floor = H.floorAt(x, z);
      if (
        H.ceilAt(x, z) - floor < 3 ||
        Math.abs(H.floorAt(x + 1, z) - floor) + Math.abs(H.floorAt(x, z + 1) - floor) > 0.57
      )
        continue;
      const drift = vnoise(x * 0.075, z * 0.075, 764);
      if (!built && drift < 0.6) continue;
      if (room.zone === 'coldhearth' && radiusFraction < 0.235) continue;
      if (room.zone === 'market' && radiusFraction > 0.72 && drift < 0.67) continue;
      const cut = hash2(i, j, 187);
      const scale = built ? 0.96 : 0.68 + 0.24 * drift;
      // The aisle follows the fronts of the six shops, with a worn approach
      // from the root lift. Reuse each existing flag and its floor samples.
      let paletteIndex = Math.floor(cut * stone.length);
      if (room.zone === 'market') {
        const radius = Math.hypot(x + 52, z - 14);
        const liftApproach = x > -45 && x < -34 && Math.abs(z - (5.5 - (x + 36.5) * 0.5)) < 1.7;
        const aisle = Math.abs(radius - 10.4) < 1.65 + 0.35 * drift || liftApproach;
        paletteIndex = aisle ? 4 + Math.floor(cut * 2) : Math.floor(cut * 4);
      }
      const batch = batches[paletteIndex];
      const polygon = jointPolygon(i, j, center);
      const start = batch.position.length / 3,
        n = polygon.length;
      batch.position.push(x, floor + 0.045, z);
      for (let ring = 0; ring < 2; ring++)
        for (const p of polygon) {
          const taper = scale * (ring === 0 ? 0.955 : 1);
          const px = x + (p[0] - center[0]) * span * taper,
            pz = z + (p[1] - center[1]) * span * taper;
          batch.position.push(px, H.floorAt(px, pz) + (ring === 0 ? 0.044 : -0.012), pz);
        }
      for (let k = 0; k < n; k++) {
        const a = start + 1 + k,
          b = start + 1 + ((k + 1) % n);
        batch.index.push(start, b, a, a, b, b + n, a, b + n, a + n);
      }
    }
  batches.forEach((b, i) => {
    if (!b.index.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(b.position, 3));
    geo.setIndex(b.index);
    geo.computeVertexNormals();
    ps.stone.add(geo, { color: stone[i], plain: true });
    geo.dispose();
  });
}

/** Stone curtains sit against the high room shell. Passage mouths stay open. */
export function caveEaves(
  ps: PropSet,
  H: Heights,
  room: Room,
  passageDistance: (x: number, z: number) => number,
): void {
  if (room.pit || room.head < 14) return;
  const count = Math.min(24, Math.floor(room.r * 0.58));
  const palette = rock[room.zone];
  for (let k = 0; k < count; k++) {
    const random = hash2(k, room.x, 553),
      a = ((k + random * 0.55) * Math.PI * 2) / count;
    const x = room.x + 0.82 * room.r * Math.cos(a),
      z = room.z + 0.82 * (room.rz ?? room.r) * Math.sin(a);
    if (!H.caveOpen(x, z) || passageDistance(x, z) < 1.45) continue;
    const floor = H.floorAt(x, z),
      ceiling = H.ceilAt(x, z),
      height = ceiling - floor;
    if (height < 9) continue;
    const drop = Math.min(height * 0.35, 2.4 + random * 7.6);
    ps.at(x, ceiling + 0.2, z, -a, 1, () => {
      // A broken broad lip merging into the wall above a family of tapered teeth.
      ps.stone.ico(1, 0, [0, 0.3, 0, 0.14, a, 0.19, 2.8 + random * 2.1, 1.9, 1.7], {
        color: palette[k % 4],
        flat: true,
        plain: true,
      });
      for (let t = 0; t < 3; t++) {
        const len = drop * (t === 1 ? 1 : 0.28 + 0.38 * hash2(k, t, 816));
        ps.stone.sweep(
          [
            [t * 1.1 - 1.1, 0.5, 0, 0.72 + len * 0.12],
            [t * 1.1 - 1.1, -len * 0.38, 0.14, 0.52 + len * 0.055],
            [t * 1.1 - 0.89, -len * 0.77, 0.23, 0.25],
            [t * 1.1 - 0.71, -len, 0.11, 0.036],
          ],
          5,
          { color: palette[(k + t + 1) % 4], colorTop: palette[k % 4], flat: true, plain: true },
          0.74,
        );
      }
    });
  }
}
