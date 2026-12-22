// A fractured lintel marks the upper shrine and a round-headed niche marks the lower.
import * as THREE from 'three';
import { hewnStone } from '../art/kit.ts';
import type { PropSet } from '../art/kit.ts';

type Point = [number, number];

function slab(
  ps: PropSet,
  profile: Point[],
  front: number,
  depth: number,
  color: number,
  top: number,
): void {
  const face = new THREE.Shape();
  face.moveTo(...profile[0]);
  for (const [x, y] of profile.slice(1)) face.lineTo(x, y);
  face.closePath();
  const geo = new THREE.ExtrudeGeometry(face, {
    depth,
    bevelEnabled: true,
    bevelSize: 0.025,
    bevelThickness: 0.024,
    bevelSegments: 1,
  });
  geo.translate(0, 0, front - depth);
  ps.stone.add(geo, { color, colorTop: top, plain: true, flat: true });
}

export function landingShrine(ps: PropSet, upper: boolean): void {
  const stone = ps.stone,
    shade = upper ? 0x585763 : 0x625951,
    light = upper ? 0xa5a1a1 : 0xb9ab92;
  // The candle shelf maintains the original height, front of the inscribed slab.
  hewnStone(stone, 0, -0.23, 0.7, 5.62, 0.43, 2.6, shade, light);
  for (const side of [-1, 1]) {
    hewnStone(stone, side * 2.38, -0.22, -0.08, 1.13, 0.52, 1.33, shade, light);
    const height = upper && side === 1 ? 2.22 : 3.54;
    hewnStone(stone, side * 2.42, 0.26, -0.11, 0.72, height, 1.01, shade, light);
    hewnStone(stone, side * 2.42, height + 0.18, -0.1, 0.92, 0.26, 1.18, shade, light);
  }
  if (upper) {
    slab(
      ps,
      [
        [-2.2, -0.2],
        [2.2, -0.2],
        [2.2, 3.94],
        [1.68, 4.18],
        [1.56, 4.47],
        [0.92, 4.5],
        [0.83, 4.84],
        [0.19, 4.87],
        [-0.03, 5.13],
        [-2.2, 5.13],
      ],
      0.13,
      0.9,
      shade,
      light,
    );
    hewnStone(stone, -1.46, 5.05, -0.3, 2.48, 0.38, 1.24, shade, light);
    hewnStone(stone, -2.4, 3.88, -0.13, 0.66, 1.25, 0.89, shade, light);
    return;
  }
  const arc = (i: number, r: number): Point => [
    r * Math.cos((Math.PI * i) / 11),
    4.06 + r * 0.64 * Math.sin((Math.PI * i) / 11),
  ];
  const top = Array.from({ length: 12 }, (_, i) => arc(i, 2.24));
  slab(ps, [[-2.24, -0.2], [2.24, -0.2], ...top], 0.13, 0.9, shade, light);
  for (let i = 0; i < 11; i++) {
    const left = i + 0.035,
      right = i + 0.965,
      key = i === 5;
    slab(
      ps,
      [arc(left, 2.18), arc(left, key ? 2.75 : 2.63), arc(right, key ? 2.75 : 2.63), arc(right, 2.18)],
      key ? 0.36 : 0.26,
      0.96,
      i % 3 === 1 ? 0x726659 : shade,
      light,
    );
  }
  // A continuous dark lip lets the small candle flames read at the turn.
  hewnStone(stone, 0, 0.07, 1.77, 4.94, 0.12, 0.27, 0x514a48, 0x938475);
}
