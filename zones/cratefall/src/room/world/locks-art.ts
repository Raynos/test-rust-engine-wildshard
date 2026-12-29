import type { Geo } from '../gfx/geo.ts';
import { T } from '../gfx/textures.ts';
import { pixelText } from './props.ts';

// Culvert Nine's fittings share a cast rim, a nine-spoked intake and enamel nameplates.
// Everything here dresses an existing surface. Local +Z is the working face.
const iron = { color: 0x283941, layer: T.METAL, col: 'none' } as const;
const brass = { color: 0xd6a45e, layer: T.BRASS, col: 'none' } as const;
const cream = { color: 0xffe3aa, emit: 0.42 };
const enamel = 0x13595d, oxide = 0x993e2e;
const half = Math.PI / 2;

export function plaque(g: Geo, text: string, width: number, height: number, color = enamel) {
  g.box(width, height, 0.1, { ...brass, at: [0, 0, 0.04], bevel: 0.035 });
  g.box(width - 0.1, height - 0.1, 0.04, { ...iron, color, at: [0, 0, 0.1] });
  for (const x of [-1, 1]) g.box(0.05, height * 0.42, 0.02, { ...brass, at: [x * (width / 2 - 0.13), 0, 0.13] });
  g.push().translate(0, 0, 0.122);
  pixelText(g, text, Math.min(height * 0.12, (width - 0.48) / (text.length * 4.2)), { ...cream, depth: 0.018 });
  g.pop();
}

/** A barred turbine port. Light through the slots picks out the hub and swept vanes. */
export function intake(g: Geo, radius: number, light: number) {
  g.push().scale(radius);
  g.cyl(1, 1, 0.09, 28, { ...iron, rot: [half, 0, 0], at: [0, 0, 0.04] });
  g.cyl(0.85, 0.85, 0.02, 28, { color: light, emit: 0.68, rot: [half, 0, 0], at: [0, 0, 0.09], col: 'none' });
  g.torus(0.89, 0.052, 5, 28, { ...brass, at: [0, 0, 0.13] });
  for (let i = 0; i < 9; i++) {
    g.push().rotateZ(i * Math.PI * 2 / 9);
    g.beam([-0.11, 0.14, 0.13], [0.18, 0.86, 0.13], 0.12, 0.06, iron);
    g.box(0.06, 0.06, 0.04, { ...brass, at: [0, 0.955, 0.1] });
    g.pop();
  }
  g.cyl(0.21, 0.29, 0.14, 10, { ...iron, rot: [half, 0, 0], at: [0, 0, 0.18] });
  g.cyl(0.11, 0.11, 0.06, 6, { ...brass, rot: [half, 0, 0], at: [0, 0, 0.27] });
  g.pop();
}

export function landing(g: Geo) {
  // From the foot of the culvert the stair is on the viewer's right.
  g.at(-3.5, 0, 116, Math.PI, () => {
    for (const y of [0.28, 3.78]) g.box(10.9, 0.36, 0.16, { ...iron, at: [0, y, 0.07] });
    for (const x of [-5, -1.2, 4.9]) {
      g.box(0.34, 4, 0.18, { ...iron, at: [x, 2, 0.08] });
      for (const y of [0.56, 3.47]) g.box(0.42, 0.12, 0.22, { ...brass, at: [x, y, 0.1] });
    }
    g.at(-3.1, 2, 0, 0, () => intake(g, 1.58, 0x57c3bc));
    g.at(1.38, 2.2, 0, 0, () => plaque(g, 'LOCK 9', 4.1, 1.36));
    g.box(1.26, 0.16, 0.05, { ...cream, at: [3.82, 2.2, 0.04], col: 'none' });
    for (const s of [-1, 1]) {
      g.beam([3.89, 2.2 + s * 0.48, 0.04], [4.4, 2.2, 0.04], 0.17, 0.06, { ...cream, col: 'none' });
      g.box(5.4, 0.11, 0.08, { ...brass, at: [1.8, 2.2 + s * 1.02, 0.04] });
    }
  });
  // Drain runs and brass nosings continue the turn even below the portrait crop.
  for (const x of [-8.75, 0.85]) g.box(0.33, 0.018, 13.45, { ...iron, layer: T.GRATE, at: [x, 0.009, 109.25] });
  for (const x of [-13.68, -9.32]) for (let i = 0; i < 16; i++)
    g.box(0.42, 0.044, 0.14, { ...brass, emit: 0.18, at: [x, 0.25 * (i + 1), 108.06 + 0.5 * i] });
}

/** The needle in Locks travels between the two end stops only as the water moves. */
export const dial = { x: 7.98, y: 5.75, z: 125, sweep: 1.22 };
export function headGauge(g: Geo) {
  g.at(dial.x, dial.y, dial.z, -half, () => {
    g.cyl(2.38, 2.38, 0.26, 36, { ...iron, rot: [half, 0, 0], at: [0, 0, 0.1] });
    g.torus(2.22, 0.1, 6, 36, { ...brass, at: [0, 0, 0.25] });
    for (let i = -8; i <= 8; i++) {
      const major = i % 4 === 0;
      g.push().rotateZ(i * dial.sweep / 8);
      g.box(major ? 0.13 : 0.06, major ? 0.42 : 0.22, 0.04, { ...cream, at: [0, 1.87, 0.26], col: 'none' });
      g.pop();
    }
    for (const s of [-1, 1]) {
      g.at(s * 1.4, -0.08, 0.25, 0, () => pixelText(g, s < 0 ? 'LOW' : 'HIGH', 0.064, cream));
      g.at(s * 4.36, -0.64, 0, 0, () => plaque(g, s < 0 ? 'DRAIN' : 'FILL', 2.96, 0.93, s < 0 ? oxide : enamel));
      g.cyl(0.23, 0.23, 14, 10, { ...iron, color: 0x956343, at: [s * 5.94, 1.2, 0.14] });
      for (const y of [-2.3, 1.5, 5.8]) g.cyl(0.32, 0.32, 0.18, 10, { ...brass, at: [s * 5.94, y, 0.14] });
    }
    g.at(0, -1.15, 0.25, 0, () => pixelText(g, 'LOCK 9', 0.096, cream));
  });
}

export function switchHall(g: Geo) {
  g.at(42, 6, 140, -half, () => {
    for (const s of [-1, 1]) {
      g.at(7.25 * s, 1.6, 0, 0, () => intake(g, 2.88, 0x75d6be));
      g.box(0.5, 9.7, 0.3, { ...iron, at: [s * 3.45, 2.15, 0.15] });
      g.box(0.16, 6.4, 0.08, { ...brass, at: [s * 3.45, 1.65, 0.33] });
      for (const y of [4.9, 5.6]) g.box(14, 0.28, 0.32, { ...iron, color: 0x9c6742, at: [s * 7, y, 0.42] });
      for (const y of [-1.6, 1.65, 2.65]) g.cyl(1.54, 1.54, 0.14, 14, { ...brass, at: [s * 14, y, 2.2] });
    }
    g.at(0, 3.2, 0.3, 0, () => plaque(g, 'LIVE WATER', 6.3, 1.55, oxide));
    for (let i = -1; i <= 1; i++) {
      const x = 1.6 * i;
      g.cyl(0.09, 0.09, 2.42, 8, { ...brass, at: [x, -0.36, 0.97] });
      for (let j = 0; j < 5; j++) g.cyl(0.29, 0.36, 0.24, 10, { ...iron, color: 0xbdc6b3, at: [x, -1.16 + 0.4 * j, 0.98] });
    }
  });
  // Roof trusses tie the pumping plant to its return pipes. Keep the fight volume clear.
  for (const z of [121, 133, 147, 159]) {
    g.box(28, 0.66, 0.32, { ...iron, at: [28, 12.5, z] });
    for (const s of [-1, 1]) {
      g.box(0.22, 9.6, 0.64, { ...iron, at: [28 + s * 13.9, 8.2, z] });
      g.beam([28 + s * 13.94, 10, z], [28 + s * 10, 12.5, z], 0.28, 0.32, iron);
    }
  }
  g.at(28, 8.83, 162, Math.PI, () => plaque(g, 'GRAVING DOCK', 7.4, 1.35));
  for (const s of [-1, 1]) {
    g.box(0.45, 5, 0.32, { ...iron, at: [28 + s * 1.96, 5.92, 161.86] });
    g.box(0.16, 3.68, 0.12, { ...brass, at: [28 + s * 1.96, 5.92, 161.66] });
  }
  // The pump returns dip into the flooded wall behind the northern grates.
  g.at(28, 7.04, 118, 0, () => {
    plaque(g, 'BILGE', 5.2, 1.48);
    for (const s of [-1, 1]) {
      for (let i = 0; i < 2; i++) {
        const x = s * (4.55 + 1.24 * i), y = 2.1 + i;
        g.tube([[14 * s, y, 0.32], [x + s, y, 0.32], [x, y - 0.98, 0.32], [x, -4.04, 0.32]],
          0.3, 8, { ...iron, color: 0x94714f, curve: false });
        for (const h of [-2.6, 0.64]) g.cyl(0.39, 0.39, 0.17, 10, { ...brass, at: [x, h, 0.32] });
      }
    }
  });
}

export function caisson(g: Geo) {
  // Matching guide channels continue down into the flooded end. The replacement
  // leaf descends between them, just in front of the damaged centre of the gate.
  g.at(28, 0, 214, Math.PI, () => {
    for (const s of [-1, 1]) {
      // High spillway arches, barred down to the waterline.
      g.at(13.75 * s, 9.3, 0, 0, () => {
        g.cyl(2.86, 2.86, 0.12, 24, { ...iron, rot: [half, 0, 0], at: [0, 0, 0.04] });
        g.box(5.72, 7.3, 0.16, { ...iron, at: [0, -3.65, 0.04] });
        for (let i = -6; i <= 6; i++) {
          const a = i * Math.PI / 13;
          g.push().rotateZ(a);
          g.box(0.71, i === 0 ? 1.2 : 0.78, 0.67, { ...iron, at: [0, 3.03, 0.27], color: i === 0 ? 0xd4ac74 : 0x9a9482, layer: T.FREESTONE, bevel: 0.045 });
          g.pop();
        }
        for (const d of [-1, 1]) g.box(0.78, 7.48, 0.64, { ...iron, at: [d * 3.02, -3.74, 0.26], color: 0x9a9482, layer: T.FREESTONE, grad: 0.42 });
        for (let i = -4; i <= 4; i++) {
          const x = i * 0.56, h = 7 + Math.sqrt(6.56 - x * x);
          g.box(0.37, h, 0.06, { ...iron, at: [x, h / 2 - 7, 0.16], color: 0x66c2c8, emit: 0.36, grad: 0.18 });
        }
        for (const y of [0, -3.42]) g.box(5.5, 0.22, 0.24, { ...iron, at: [0, y, 0.25] });
      });
      g.box(0.77, 15.4, 1.3, { ...iron, at: [s * 4.62, 8.1, 1.87] });
      g.box(0.17, 13, 0.16, { ...brass, emit: 0.25, at: [s * 4.62, 8.7, 2.56] });
      for (const y of [3.5, 10.2, 15]) g.box(1, 0.48, 2, { ...iron, color: oxide, at: [s * 4.62, y, 1.75] });
      for (const y of [5.3, 8.42]) g.beam([s * 8, y, 0.76], [s * 5, y + 1.7, 0.76], 0.28, 0.34, brass);
    }
    g.box(10.8, 1, 2.24, { ...iron, at: [0, 15.68, 1.73] });
    g.at(0, 15.66, 2.85, 0, () => plaque(g, 'GRAVING DOCK', 9.6, 1.28));
    // Split seams behind the mite.
    for (const s of [-1, 1]) {
      g.beam([s * 0.8, 3.1, 1.01], [s * 2.35, 5.3, 1.01], 0.31, 0.16, { ...iron, color: 0x76def0, emit: 0.44 });
      g.beam([s * 2.35, 5.3, 1.01], [s * 1.7, 6.5, 1.01], 0.31, 0.16, { ...iron, color: 0x76def0, emit: 0.44 });
    }
  });
}

export function replacement(g: Geo) {
  g.box(8.64, 6.6, 0.46, { ...iron, color: 0xb54529, layer: T.PLATE, grad: 0.55, emit: 0.25 });
  for (const s of [-1, 1]) {
    g.box(8.7, 0.44, 0.8, { ...iron, at: [0, s * 3, 0] });
    g.box(8.4, 0.12, 0.05, { ...brass, at: [0, s * 3, 0.42] });
    for (const d of [-1, 1]) g.beam([s * 4.24, d * 2.8, 0.3], [0, 0, 0.3], 0.34, 0.22, { ...brass, emit: 0.32 });
  }
  g.cyl(1.55, 1.55, 0.36, 24, { ...iron, rot: [half, 0, 0], at: [0, 0, 0.48] });
  g.torus(1.39, 0.08, 6, 24, { ...brass, at: [0, 0, 0.68] });
  g.at(0, 0, 0.68, 0, () => pixelText(g, '9', 0.39, cream));
}
