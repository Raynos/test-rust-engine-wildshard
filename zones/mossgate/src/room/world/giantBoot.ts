// The planted Hollowstone boot is cut in one piece with its sole. The long
// planes run from heel to toe, then turn under a short, chipped toe cap.
import * as THREE from 'three';
import type { PropSet } from '../art/kit.ts';
import { mulberry32 } from '../core/math.ts';

type Ground = (x: number, z: number) => number;

export function plantedBoot(ps: PropSet, ground: Ground): void {
  const sections = [
    // Distance forward, half-breadth, instep height and relief of a carved strap.
    [-2.9, 5.35, 7.8], [-1.5, 6.36, 8.7], [3.1, 6.56, 10.35],
    [7.5, 6.66, 10.55], [8.55, 6.59, 10.16], [8.73, 6.57, 10.09, .46],
    [9.42, 6.52, 9.80, .56], [9.60, 6.51, 9.73, -.09],
    [10.58, 6.42, 9.23], [10.79, 6.41, 9.09, .44],
    [11.43, 6.39, 8.61, .53], [11.63, 6.38, 8.46, -.08], [12.8, 6.34, 7.54],
    [13.25, 6.21, 7.07], [13.47, 6.39, 7.25], [15.78, 6.29, 6.10],
    [17.45, 5.70, 5.27], [18.05, 4.72, 4.88],
  ];
  const positions: number[] = [], colors: number[] = [], faces: number[] = [];
  const pigment = new THREE.Color(), iron = new THREE.Color(0xbd9776);
  const breadth = 15;
  for (const [s, [z, width, height, strap = 0]] of sections.entries()) {
    // The underside, sole bevel, recessed welt, quarter and crown share
    // their edges. The toe joint turns down the sides with the same cut.
    const profile = [
      [1, 0, 0x746e65], [1.02, .62, 0x8f8472], [1.025, 1.11, 0xb0a28a],
      [.973, 1.34, 0x827668], [.988, 1.62, 0xae9c81],
      [1, height * .59, 0xb2a58b], [.90, height * .84, 0xc8b799],
      [.56, height - .15, 0xd2c4a8],
    ];
    for (let j = 0; j < breadth; j++) {
      const k = Math.min(j, breadth - 1 - j);
      const [ratio, lift, hue] = profile[k];
      const across = j === 7 ? 0 : (j < 7 ? -1 : 1) * ratio;
      const rise = Math.max(0, (k - 3) / 4);
      const x = 16 + across * (width + strap * rise);
      const turn = Math.max(0, 1 - Math.abs(z - 13.3) / 3.1);
      const instep = Math.max(0, Math.min(1, z - 7.5, 12.8 - z));
      const pz = z - turn * across * across * .82 + instep * across * .82;
      const y = k === 0 ? Math.min(-.30, ground(x, pz) - .28) : lift + strap * rise;
      positions.push(x, y, pz);
      const stain = Math.max(0, 1 - Math.abs(z + 1.15 * lift + 1.1 * across - 17) / 3.7);
      pigment.setHex(hue).lerp(iron, stain * .62);
      if (k >= 4 && (strap < 0 || z === 13.25)) pigment.multiplyScalar(.83);
      if (strap > 0) pigment.lerp(iron, rise * .38);
      colors.push(pigment.r, pigment.g, pigment.b);
      if (!s || !j) continue;
      const b = s * breadth + j, a = b - breadth;
      faces.push(a - 1, b - 1, a, a, b - 1, b);
    }
  }
  // End faces join the sole and welt across the full width of the toe.
  for (const s of [0, sections.length - 1]) {
    const base = s * breadth;
    for (let j = 0; j < 7; j++) {
      const l = base + j, r = base + breadth - 1 - j;
      if (s === 0) {
        faces.push(l, l+1, r);
        if (j < 6) faces.push(r, l+1, r-1);
      } else {
        faces.push(l, r, l+1);
        if (j < 6) faces.push(r, r-1, l+1);
      }
    }
  }
  const shell = new THREE.BufferGeometry();
  shell.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  shell.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  shell.setIndex(faces);
  ps.stone.add(shell, { painted: true, flat: true, megalith: true });
  shell.dispose();

  // The ankle enters an octagonal cuff, with a sloping lower return.
  ps.stone.push().move(16, 0, 7.5);
  ps.stone.loft([[8.35, 5.82, 5.24, 0, 0], [9.10, 6.76, 6.14, 0, .10],
    [9.46, 7.18, 6.40, 0, .13], [11.92, 7.01, 6.29, 0, .20],
    [12.39, 6.64, 5.97, 0, .27]], 10, { color: 0xa39780, colorTop: 0xd2c6a8, flat: true, megalith: true });
  ps.stone.pop();
}

export function yardOffcut(ps: PropSet, ground: Ground, x: number, z: number, width: number,
  depth: number, yaw: number, seed: number): void {
  const rand = mulberry32(4603 + seed);
  const outline = [[-.5, -.39], [-.28 + rand() * .18, -.5], [.45, -.46],
    [.5, .21 + rand() * .15], [.21 + rand() * .15, .5], [-.49, .43]];
  const pos: number[] = [], faces: number[] = [];
  for (const [i, [u, v]] of outline.entries()) {
    const dx = u * width, dz = v * depth;
    const px = x + dx * Math.cos(yaw) + dz * Math.sin(yaw);
    const pz = z - dx * Math.sin(yaw) + dz * Math.cos(yaw);
    const floor = ground(px, pz);
    pos.push(px, floor - .18, pz, px, floor + .035 + .115 * (u + .5), pz);
    const a = i * 2, b = ((i + 1) % outline.length) * 2;
    faces.push(a, a+1, b, b, a+1, b+1);
    if (i > 0 && i + 1 < outline.length) faces.push(1, b+1, a+1);
  }
  const chip = new THREE.BufferGeometry();
  chip.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  chip.setIndex(faces);
  ps.stone.add(chip, { color: 0x867d6c, colorTop: seed % 4 === 0 ? 0xb0a085 : 0xa49c88, flat: true, megalith: true });
  chip.dispose();
}
