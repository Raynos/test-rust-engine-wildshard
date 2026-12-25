// Flint, worn flag fragments and tufts exposed along the shoulders of the cart tracks.
import { HALF_ROAD, wideRoad } from '../../travel.ts';
import * as THREE from 'three';
import { fbm, mulberry32 } from '../core/math.ts';
import { toon } from '../render/toon.ts';
import { waterAt } from '../render/water.ts';
import type { Heights } from './heights.ts';
import { HALF, zoneAt } from './layout.ts';
import { MASK_N } from './maps.ts';
import type { Maps } from './maps.ts';

interface VergeBatch {
  position: number[];
  color: number[];
  indices: number[];
  distantIndices: number[];
}

const supportDirections = [
  [0, 0], [1, 0], [-1, 0], [0, 1], [0, -1],
  [0.72, 0.72], [-0.72, 0.72], [0.72, -0.72], [-0.72, -0.72],
];

export function roadVerge(heights: Heights, maps: Pick<Maps, 'mask'>): THREE.Group {
  const group = new THREE.Group();
  group.name = 'road-verges';
  const batches = new Map<number, VergeBatch>();
  const dice = mulberry32(99126);
  const tint = new THREE.Color();
  const material = toon({ vertexColors: true, flat: true });
  const step = 1.48;
  const texel = HALF * 2 / MASK_N;
  const coverage = (x: number, z: number) => {
    const col = Math.floor((x + HALF) / texel), row = Math.floor((z + HALF) / texel);
    return maps.mask[(row * MASK_N + col) * 4] / 255;
  };
  // Every throw of the dice comes after all those before it: a cell cut later still takes its throws, or every stone in the land would lie elsewhere.
  const cut = (x: number, z: number) => heights.isHole(x, z) && !heights.isLate(x, z);
  function supportsPatch(x: number, z: number, radius: number) {
    const floor = heights.h(x, z);
    for (const [dx, dz] of supportDirections) {
      const px = x + dx * radius, pz = z + dz * radius;
      if (cut(px, pz) || Number.isFinite(waterAt(heights, px, pz))) return false;
      if (Math.abs(heights.h(px, pz) - floor) > radius * 0.6) return false;
    }
    return true;
  }
  function vertex(batch: VergeBatch, x: number, y: number, z: number, paint: number, value: number) {
    tint.setHex(paint, THREE.SRGBColorSpace).multiplyScalar(value);
    batch.color.push(tint.r, tint.g, tint.b);
    return batch.position.push(x, y, z) / 3 - 1;
  }
  /** Makes something, and takes it back if it would hang over a cell cut later. */
  function lands(batch: VergeBatch, x: number, z: number, make: () => void): boolean {
    const [points, first] = [batch.position.length, batch.indices.length];
    make();
    const over = supportDirections.some(([dx, dz]) => heights.isLate(x + dx! * .5, z + dz! * .5));
    if (over) { batch.position.length = batch.color.length = points; batch.indices.length = first; }
    return !over;
  }
  function flint(batch: VergeBatch, x: number, z: number, size: number, turn: number, paint: number) {
    const top = 0.025 + size * (0.15 + dice() * 0.15);
    const peak = vertex(batch, x, heights.h(x, z) + top, z, paint, 1.10);
    const scaleZ = 0.48 + dice() * 0.34, ca = Math.cos(turn), sa = Math.sin(turn);
    const sides = 5 + Math.floor(dice() * 2);
    for (let i = 0; i < sides; i++) {
      const a = (i + dice() * 0.32) * Math.PI * 2 / sides;
      const dx = Math.cos(a) * size, dz = Math.sin(a) * size * scaleZ;
      const wx = ca * dx - sa * dz, wz = sa * dx + ca * dz;
      const lx = x + wx * 0.71, lz = z + wz * 0.71;
      vertex(batch, lx, heights.h(lx, lz) + top * (0.52 + dice() * 0.26), lz, paint, 0.76 + dice() * 0.36);
      vertex(batch, x + wx, heights.h(x + wx, z + wz) - 0.032, z + wz, paint, 0.49);
    }
    for (let i = 0; i < sides; i++) {
      const edge = peak + 1 + 2 * i, next = peak + 1 + 2 * ((i + 1) % sides);
      batch.indices.push(peak, next, edge, edge, next, next + 1, edge, next + 1, edge + 1);
    }
  }
  function sedge(batch: VergeBatch, x: number, z: number, paint: number) {
    for (let i = 0; i < 7; i++) {
      const bearing = i * 2.4 + dice() * 0.6, dx = Math.cos(bearing), dz = Math.sin(bearing);
      const run = 0.13 + dice() * 0.28, rise = 0.11 + dice() * 0.21, w = 0.025 + dice() * 0.032;
      const blade = (along: number, across: number, lift: number, value: number) => {
        const px = x + dx * along + dz * across, pz = z + dz * along - dx * across;
        return vertex(batch, px, heights.h(px, pz) + lift, pz, paint, value);
      };
      const root = blade(0, w, -0.025, 0.38);
      blade(0, -w, -0.025, 0.44);
      blade(run * 0.52, 0, rise * 0.84, 0.85);
      blade(run, 0, rise, 1.13);
      batch.indices.push(root, root + 1, root + 2, root + 1, root + 3, root + 2);
      batch.indices.push(root + 2, root + 1, root, root + 2, root + 3, root + 1);
    }
  }

  for (let iz = -HALF + 2; iz < HALF - 2; iz += step) for (let ix = -HALF + 2; ix < HALF - 2; ix += step) {
    const x = ix + dice() * step, z = iz + dice() * step;
    const road = coverage(x, z);
    if (road < 0.15) continue;
    // The red channel includes village and fire circles as well as roads.
    // Its gradient keeps the outcrops along edges and off the open quarry floor.
    const gx = coverage(x + texel, z) - coverage(x - texel, z);
    const gz = coverage(x, z + texel) - coverage(x, z - texel);
    const gradient = Math.hypot(gx, gz);
    const shoulder = gradient > 0.24 && road < 0.985;
    // Exposed stone occasionally continues into the worn bed, among much
    // longer stretches of earth. The yard and open quarry use their own paving.
    if (!shoulder && (road < 0.90 || dice() > 0.09 || Math.hypot(x, z) < 25)) continue;
    if (heights.slope(x, z) > 0.66 || cut(x, z)) continue;
    if (Number.isFinite(waterAt(heights, x, z)) || fbm(x * 0.095, z * 0.095, 2, 282) < -0.28) continue;
    const tile = Math.floor((x + HALF) / 50) + 10 * Math.floor((z + HALF) / 50);
    let batch = batches.get(tile);
    if (!batch) {
      batch = { position: [], color: [], indices: [], distantIndices: [] };
      batches.set(tile, batch);
    }
    const tangent = Math.atan2(gx, -gz);
    const ux = Math.cos(tangent), uz = Math.sin(tangent);
    const country = zoneAt(x, z);
    const stone = country === 'downs' ? 0xb7ae95 : country === 'quarry' || country === 'ridge' ? 0x8f8990 : 0x847672;
    const count = shoulder ? 3 + Math.floor(dice() * 5) : 1 + Math.floor(dice() * 3);
    // The vegetation hides a stone set outside the actual worn edge. Push
    // the deposit into the compacted soil along the sampled road gradient.
    const inset = shoulder ? 0.28 + dice() * 0.72 : 0;
    const shift = inset / Math.max(gradient, 0.01);
    const cx = x + gx * shift, cz = z + gz * shift;
    for (let j = 0; j < count; j++) {
      const along = (dice() - 0.5) * 1.6, across = (dice() - 0.5) * 0.67;
      const px = cx + along * ux - across * uz;
      const pz = cz + along * uz + across * ux;
      const size = (j === 0 ? 0.28 : 0.10) + dice() * (j === 0 ? 0.29 : 0.20);
      if (!supportsPatch(px, pz, size + 0.65) || wideRoad(px, pz).d < HALF_ROAD - .4) continue;   // travel: no loose stones on the wide roads
      const first = batch.indices.length;
      // Ochre sandstone and pale flint break up the cooler local aggregate.
      const ore = dice();
      const paint = ore > 0.83 ? 0xb2a78b : ore < 0.21 ? 0x86705a : stone;
      if (lands(batch, px, pz, () => flint(batch, px, pz, size, tangent + (dice() - 0.5) * 1.85, paint)) && size > 0.37) batch.distantIndices.push(...batch.indices.slice(first));
    }
    if (road < 0.78 && dice() < 0.74 && supportsPatch(x, z, 0.94)) {
      lands(batch, x, z, () => sedge(batch, x, z, country === 'bog' ? 0x718252 : 0x819650));
    }
  }
  for (const batch of batches.values()) {
    if (!batch.indices.length) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(batch.position, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(batch.color, 3));
    geo.setIndex(batch.indices);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    const centre = geo.boundingSphere!.center.clone();
    geo.translate(-centre.x, -centre.y, -centre.z);
    const levels = new THREE.LOD();
    levels.position.copy(centre);
    const detailed = new THREE.Mesh(geo, material);
    levels.addLevel(detailed, 0);
    // Keep only the embedded slabs once individual pebbles drop below a pixel.
    // The far draw shares the actual positions, normals and pigments.
    const distant = new THREE.BufferGeometry();
    distant.setAttribute('position', geo.attributes.position);
    distant.setAttribute('color', geo.attributes.color);
    distant.setAttribute('normal', geo.attributes.normal);
    distant.setIndex(batch.distantIndices);
    distant.boundingSphere = geo.boundingSphere;
    levels.addLevel(new THREE.Mesh(distant, material), 92, 0.13);
    levels.addLevel(new THREE.Object3D(), 240, 0.10);
    group.add(levels);
  }
  return group;
}
