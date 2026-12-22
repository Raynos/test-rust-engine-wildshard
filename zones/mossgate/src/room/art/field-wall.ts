import * as THREE from 'three';
import { mulberry32 } from '../core/math.ts';
import type { Rng } from '../core/math.ts';
import type { Geo } from './geo.ts';

const fieldstonePalette = [
  [0x66665e, 0xaba691], [0x777160, 0xb7ad95], [0x737779, 0xa7aba2],
  [0x827869, 0xbcaf97], [0x777564, 0xaea88c], [0x746c63, 0xab9c89],
];

// Stone split along its bedding. A broad face survives on each side, while
// chipped corners and a tilted crown catch a different value from the joint.
function fieldstone(stone: Geo, x: number, bottom: number, z: number,
  width: number, height: number, depth: number, r: Rng, moss = false): void {
  const left = 0.08 + r() * 0.15, right = 0.06 + r() * 0.12;
  const footprint = [
    [-0.5, 0.26], [-0.5 + left, 0.49], [0.5 - right, 0.48], [0.5, 0.22],
    [0.48, -0.34], [0.5 - right, -0.5], [-0.5 + left, -0.48], [-0.49, -0.2],
  ];
  const tilt = (r() - 0.5) * 0.27;
  const pts: number[] = [], indices: number[] = [];
  for (let i = 0; i < footprint.length; i++) {
    const [u, v] = footprint[i];
    const y = height * (0.96 + u * tilt + (r() - 0.5) * 0.09);
    const inset = 0.80 + r() * 0.10;
    pts.push(u * width * 0.93, 0, v * depth * 0.94);
    pts.push(u * width, y * (0.74 + r() * 0.12), v * depth);
    pts.push((u * inset + tilt * 0.13) * width, y, v * depth * inset);
    const a = i * 3, b = ((i + 1) % footprint.length) * 3;
    indices.push(a, b, a + 1, b, b + 1, a + 1, a + 1, b + 1, a + 2, b + 1, b + 2, a + 2);
    if (i > 0 && i < footprint.length - 1) indices.push(0, b, a, 2, a + 2, b + 2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  geometry.setIndex(indices);
  const [base, top] = fieldstonePalette[Math.floor(r() * fieldstonePalette.length)];
  stone.push().move(x, bottom, z).rot(0, (r() - 0.5) * 0.08, 0);
  stone.add(geometry, { color: base, colorTop: moss ? 0x9b9b76 : top, plain: true, flat: true });
  stone.pop();
}

/** Two interlocked lifts, topped with edge-set coping. The narrow core is
 * visible in the joints where light cannot reach between the stones. */
export function dryStoneBay(stone: Geo, width: number, height: number, depth: number, seed: number): void {
  const r = mulberry32(seed);
  const split = 0.33 + r() * 0.24;
  stone.box(width + 0.035, height * 0.89, depth * 0.66, [0, height * 0.39 - 0.09, 0],
    { color: 0x525357, colorTop: 0x686758, plain: true });
  const low = height * (0.36 + 0.07 * r());
  for (const [start, end] of [[0, split], [split, 1]]) {
    fieldstone(stone, width * ((start + end) * 0.5 - 0.5), -0.16, (r() - 0.5) * 0.06,
      width * (end - start) - 0.018, low + 0.16, depth * 1.06, r);
  }
  const top = height * (0.74 + 0.06 * r());
  fieldstone(stone, 0, low - 0.035, 0, width - 0.027, top - low + 0.04, depth * 0.96, r);
  // Some stretches are tied by a long through-stone. Flat packers
  // beside it and a few narrow, upright slips break the coping rhythm.
  const count = Math.max(1, Math.round(width / (0.48 + r() * 0.54)));
  const weights = Array.from({ length: count }, () => 0.54 + r() * 1.15);
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let from = -width / 2;
  for (let i = 1; i <= count; i++) {
    const to = i === count ? width / 2 : from + width * weights[i - 1] / total;
    fieldstone(stone, (from + to) * 0.5, top - 0.035, (r() - 0.5) * 0.06,
      to - from - 0.025, height - top + 0.07 + r() * 0.13, depth * (1.01 + r() * 0.10), r, r() < 0.14);
    from = to;
  }
}
