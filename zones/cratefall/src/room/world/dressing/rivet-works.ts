import { Rng } from '../../core/util.ts';
import type { Geo } from '../../gfx/geo.ts';
import { T } from '../../gfx/textures.ts';
import { ASHLAR, BRASS, CHALK, IRON, OAK, OXIDE, VERDIGRIS, sheave } from '../west/millwork.ts';
import { Raw, pixelText } from '../props.ts';

const casting = { color: VERDIGRIS, layer: T.METAL, uvScale: 0.56, col: 'none' } as const;
const iron = { color: IRON, layer: T.METAL, uvScale: 0.65, col: 'none' } as const;
const stone = { color: ASHLAR, layer: T.FREESTONE, uvScale: 0.48, col: true } as const;
const brass = { color: BRASS, layer: T.BRASS, col: 'none' } as const;
const faceZ: [number, number, number] = [Math.PI / 2, 0, 0];

/** A fly press with a fixed buck below the tool and an eccentric connecting rod above it.
 * The work enters the throat from the right. The flywheel and crank share a shaft along Z. */
export function rivetPress(g: Geo) {
  g.box(2.16, 0.28, 1.26, { at: [0, 0.14, 0], ...stone });
  g.box(1.96, 0.16, 1.07, { at: [0, 0.36, 0], ...iron, bevel: 0.04 });
  g.box(1.39, 0.49, 0.85, { at: [-0.08, 0.685, 0], ...casting, bevel: 0.1 });
  g.beam([-0.61, 0.48, 0], [-0.72, 2.9, 0], 0.66, 0.59, { ...casting, bevel: 0.07 });
  g.beam([-0.74, 2.68, 0], [-0.34, 3.04, 0], 0.63, 0.62, casting);
  g.box(1.24, 0.56, 0.66, { at: [0.09, 2.99, 0], ...casting, bevel: 0.10 });
  g.box(0.48, 0.72, 0.56, { at: [0.53, 2.66, 0], ...casting, bevel: 0.06 });
  for (const z of [-0.32, 0.32]) {
    g.beam([-0.75, 0.88, z], [-0.77, 2.69, z], 0.08, 0.09, { ...casting, color: 0x829285 });
    g.box(0.35, 0.55, 0.065, { at: [0.53, 2.66, z], ...iron, bevel: 0.03 });
    for (const x of [0.42, 0.64]) for (const y of [2.48, 2.84])
      g.cyl(0.048, 0.048, 0.04, 6, { at: [x, y, z * 1.12], rot: faceZ, ...brass });
  }
  g.colBox(0.68, 2.42, 0.67, { at: [-0.62, 1.65, 0] });
  g.colBox(1.39, 0.68, 0.85, { at: [-0.08, 0.62, 0] });

  g.cylUp(0.20, 0.32, 0.36, 10, { at: [0.51, 0.93, 0], ...iron });
  g.box(0.67, 0.11, 0.59, { at: [0.51, 1.345, 0], ...iron });
  g.box(1.03, 0.065, 0.44, { at: [0.66, 1.432, 0], color: OXIDE, layer: T.PLATE, col: 'none' });
  for (const x of [0.81, 1.04]) g.cylUp(0.055, 0.076, 0.034, 8, { at: [x, 1.465, 0], ...brass });
  g.cylUp(0.13, 0.085, 0.20, 10, { at: [0.51, 1.54, 0], ...iron });
  g.cylUp(0.15, 0.15, 0.78, 12, { at: [0.51, 1.74, 0], ...brass });
  g.cyl(0.13, 0.13, 1.52, 12, { at: [-0.53, 2.93, 0], rot: faceZ, ...iron });
  g.at(-0.53, 2.93, 0.62, 0, () => sheave(g, 0.85));
  g.cyl(0.39, 0.39, 0.13, 12, { at: [-0.53, 2.93, -0.47], rot: faceZ, ...casting });
  g.beam([-0.28, 3.07, -0.57], [0.51, 2.13, -0.57], 0.12, 0.09, brass);
  g.cyl(0.072, 0.072, 0.64, 8, { at: [0.51, 2.13, -0.29], rot: faceZ, ...iron });
  for (const x of [-0.81, 0.81]) for (const z of [-0.43, 0.43])
    g.cylUp(0.08, 0.08, 0.06, 6, { at: [x, 0.44, z], ...brass });
}

/** Separate batches of long headed blanks on a timber spill rack. */
export function rivetStock(g: Geo) {
  for (const x of [-0.74, 0.74]) {
    g.box(0.23, 0.24, 1.17, { at: [x, 0.12, 0], color: OAK, layer: T.TIMBER, col: 'none' });
    for (const z of [-0.55, 0.55]) g.box(0.14, 0.61, 0.11, { at: [x, 0.355, z], ...iron });
  }
  for (let tier = 0; tier < 2; tier++) for (let i = 0; i < 4 - tier; i++) {
    const z = (i - 1.5 + tier * 0.5) * 0.22, y = 0.35 + tier * 0.19;
    g.cyl(0.11, 0.11, 2.0, 10, { at: [0, y, z], rot: [0, 0, Math.PI / 2], ...iron });
    const side = (i + tier) % 2 ? 1 : -1;
    g.cyl(0.15, 0.15, 0.09, 10, { at: [side * 1.04, y, z], rot: [0, 0, Math.PI / 2], ...casting });
  }
  g.colBox(2.08, 0.63, 1.16, { at: [0, 0.315, 0] });
}

/** Shelter over the fitters' ledger. Two timber brackets cantilever the eave over the bench. */
export function benchShelter(g: Geo) {
  for (const x of [-1.52, 1.52]) {
    g.box(0.48, 0.35, 0.48, { at: [x, 0.175, -0.66], ...stone });
    g.box(0.18, 2.36, 0.18, { at: [x, 1.53, -0.66], color: OAK, layer: T.TIMBER, col: true });
    g.beam([x, 1.7, -0.66], [x, 2.53, 0.61], 0.11, 0.16, iron);
    g.beam([x, 2.75, -0.94], [x, 2.48, 0.91], 0.16, 0.16, iron);
  }
  g.box(3.5, 0.09, 1.95, { at: [0, 2.70, -0.02], rot: [0.145, 0, 0], color: VERDIGRIS, layer: T.ROOF, col: 'none' });
  g.box(3.24, 0.31, 0.13, { at: [0, 2.41, 0.88], color: OAK, layer: T.TIMBER, col: 'none' });
  g.at(0, 2.40, 0.952, 0, () => pixelText(g, 'FITTERS', 0.035, { color: CHALK }));
}

/** Built-up columns on dressed stone shoes. The web and both flanges meet the cap plate. */
export function runwayColumn(g: Geo, height: number) {
  g.box(0.94, 0.20, 0.94, { at: [0, 0.10, 0], ...stone });
  g.cylUp(0.48, 0.53, 0.82, 4, { at: [0, 0.2, 0], rot: [0, Math.PI / 4, 0], ...stone });
  g.box(0.86, 0.14, 0.86, { at: [0, 1.09, 0], ...stone });
  g.box(0.72, 0.14, 0.72, { at: [0, 1.23, 0], ...iron });
  const shaft = height - 1.3;
  g.box(0.21, shaft, 0.45, { at: [0, 1.3 + shaft / 2, 0], color: OXIDE, layer: T.METAL, col: true });
  for (const z of [-0.21, 0.21])
    g.box(0.53, shaft, 0.09, { at: [0, 1.3 + shaft / 2, z], color: OXIDE, layer: T.METAL, col: 'none' });
  for (const y of [1.48, 4.0, height - 0.22]) {
    g.box(0.58, 0.32, 0.55, { at: [0, y, 0], ...iron });
    for (const x of [-0.17, 0.17]) for (const z of [-0.29, 0.29])
      g.cyl(0.052, 0.052, 0.06, 6, { at: [x, y, z], rot: faceZ, ...brass });
  }
  g.box(0.86, 0.14, 0.68, { at: [0, height - 0.07, 0], ...iron });
}

/** A pair of north-light bays over the end machines. The middle hoists stay open to the sky. */
export function pressRoof(g: Geo, width: number, sign: boolean) {
  const eave = 9.68, ridge = 11.72;
  const steel = { ...iron, color: 0x715746 };
  for (const x of [-width / 2, width / 2]) {
    for (const z of [-3, 3]) {
      g.box(0.30, 1.25, 0.30, { at: [x, 9.305, z], ...steel });
      g.beam([x, 8.88, z], [x, eave, z * 0.61], 0.15, 0.17, steel);
    }
    g.beam([x, eave, -3.13], [x, eave, 3.13], 0.25, 0.23, steel);
    g.beam([x, eave, -3.13], [x, ridge, -1.58], 0.20, 0.20, iron);
    g.beam([x, ridge, -1.58], [x, eave, 3.13], 0.20, 0.20, iron);
    g.beam([x, eave, -1.58], [x, ridge, -1.58], 0.13, 0.13, steel);
    g.beam([x, eave, 0.30], [x, ridge - 0.52, -0.4], 0.12, 0.12, steel);
  }
  // Each straight sheet has a standing seam over its neighbour. The steep north face admits light.
  g.beam([0, ridge + 0.12, -1.58], [0, eave - 0.02, 3.43], width + 0.55, 0.14,
    { color: 0x717f73, layer: T.ROOF, uvScale: 0.48, col: 'none' });
  for (let i = 0; i <= 6; i++) {
    const x = (i / 6 - 0.5) * width;
    g.beam([x, ridge + 0.22, -1.6], [x, eave + 0.07, 3.43], 0.06, 0.09, iron);
    g.beam([x, ridge + 0.06, -1.58], [x, eave - 0.03, -3.18], 0.08, 0.10, iron);
  }
  for (const [z,y] of [[-3.12,eave], [-2.37,(eave + ridge)/2], [-1.58,ridge], [3.27,eave]])
    g.box(width + 0.46, 0.14, 0.16, { at: [0,y,z], ...iron });
  if (sign) {
    // Enamel fascia hung on the end truss, facing the incoming siding.
    g.at(width / 2, eave - 0.13, 0, Math.PI / 2, () => {
      g.box(5.75, 0.79, 0.16, { color: BRASS, layer: T.BRASS, col: 'none' });
      g.box(5.62, 0.67, 0.05, { at: [0, 0, 0.094], ...casting });
      g.at(0, 0, 0.125, 0, () => pixelText(g, 'RIVET WORKS', 0.076, { color: CHALK }));
    });
  }
}

/** The near bay finishes joint plates. A receiver and shutoff feed the adjacent air tools. */
export function finishingBay(g: Geo) {
  g.at(8.88, 0, -0.27, 0.62, () => { g.push().scale(1.63); rivetPress(g); g.pop(); });
  g.at(9.12, 0, 2.65, 0, () => rivetStock(g));
  g.at(10.36, 0, -2.10, 0, () => {
    for (const x of [-0.74, 0.74]) {
      g.box(0.33, 0.22, 0.96, { at: [x, 0.11, 0], ...stone });
      g.box(0.26, 0.55, 0.66, { at: [x, 0.495, 0], ...iron });
    }
    const axle: [number, number, number] = [0, 0, Math.PI / 2];
    g.cyl(0.48, 0.48, 1.74, 14, { at: [0, 1.10, 0], rot: axle, ...casting });
    for (const s of [-1, 1]) {
      g.sphere(0.48, 12, 8, { at: [s * 0.87, 1.1, 0], scale: [0.44, 1, 1], ...casting });
      g.cyl(0.50, 0.50, 0.09, 14, { at: [s * 0.72, 1.10, 0], rot: axle, ...iron });
    }
    g.cylUp(0.09, 0.09, 0.26, 8, { at: [0.18, 1.56, 0], ...brass });
    g.cyl(0.20, 0.20, 0.11, 12, { at: [0.18, 1.98, 0], rot: faceZ, ...brass });
    g.cyl(0.157, 0.157, 0.03, 12, { at: [0.18, 1.98, 0.06], rot: faceZ, color: CHALK, col: 'none' });
    g.box(0.024, 0.13, 0.016, { at: [0.21, 2.02, 0.084], rot: [0, 0, -0.7], ...iron });
    g.colBox(2.08, 1.44, 0.94, { at: [0, 0.86, 0] });
  });
}

/** Plate wagon, wheel treads on rail centres 1.44 m apart. The origin is on the railheads. */
export function plateWagon(g: Geo) {
  const axle: [number, number, number] = [Math.PI / 2, 0, 0];
  for (const x of [-2.1, 2.1]) {
    g.cyl(0.085, 0.085, 1.88, 10, { at: [x, 0.36, 0], rot: axle, ...iron });
    for (const s of [-1, 1]) {
      g.cyl(0.36, 0.36, 0.14, 16, { at: [x, 0.36, s * 0.72], rot: axle, ...iron });
      g.cyl(0.391, 0.391, 0.04, 16, { at: [x, 0.36, s * 0.636], rot: axle, ...iron });
      g.cyl(0.13, 0.13, 0.22, 10, { at: [x, 0.36, s * 0.82], rot: axle, ...brass });
      g.box(0.30, 0.47, 0.15, { at: [x, 0.56, s * 0.91], ...casting });
    }
  }
  for (const z of [-0.91, 0.91]) g.box(6.58, 0.23, 0.18, { at: [0, 0.74, z], ...iron });
  g.box(6.72, 0.16, 2.18, { at: [0, 0.92, 0], color: OAK, layer: T.PLANKS, col: true });
  for (const x of [-2.19, 2.19]) g.box(0.28, 0.17, 2.04, { at: [x, 1.085, 0], color: OAK, layer: T.TIMBER, col: 'none' });
  // Alternating plate edges and two bindings held at the underside of the bolsters.
  for (let i = 0; i < 5; i++) g.box(5.92 - 0.06 * i, 0.093, 1.83 - i * 0.02, {
    at: [0.026 * (i % 2), 1.2165 + i * 0.093, 0], color: i % 2 ? 0x727b76 : OXIDE, layer: T.METAL, col: 'none',
  });
  for (const x of [-2.19, 2.19]) {
    g.box(0.12, 0.035, 1.90, { at: [x, 1.6525, 0], ...iron });
    for (const z of [-0.94, 0.94]) g.box(0.12, 0.65, 0.035, { at: [x, 1.325, z], ...iron });
  }
  g.colBox(5.92, 0.64, 1.83, { at: [0, 1.32, 0] });
  g.colBox(6.55, 0.84, 1.92, { at: [0, 0.42, 0] });
}

/** Worn granite setts around the grade crossing. The two grooves leave room for the wheel flanges. */
export function crossingSetts(g: Geo, ground: (t: number, z: number) => number, head: (t: number) => number) {
  const rng = new Rng(525), raw = new Raw(g);
  const palette = [0x897d70, 0x766e63, 0x79766d, 0x949183, 0x706b64, 0x9b8d78];
  const surface = (x: number, z: number) => {
    const blend = Math.min(1, Math.max(0, (Math.abs(z) - 0.80) / 1.0));
    const lift = 0.065 - 0.045 * Math.max(0, Math.min(1, Math.abs(z) - 3.2));
    return (head(x) - 0.024) * (1 - blend) + (ground(x, z) + lift) * blend;
  };
  type Point = [number, number, number];
  for (const [z0, z1, rows] of [[-4.7, -0.83, 8], [-0.61, 0.61, 3], [0.83, 5.10, 9]]) {
    for (let row = 0; row < rows; row++) {
      const lo = z0 + (z1 - z0) * row / rows, hi = z0 + (z1 - z0) * (row + 1) / rows;
      const edge = row === 0 || row === rows - 1;
      const start = 5.8 + rng.range(0, edge ? 1.25 : 0.53), end = 17.75 - rng.range(0, edge ? 1.20 : 0.60);
      for (let x = start; x < end;) {
        const next = Math.min(x + rng.range(0.43, 0.80), end);
        if (next - x < 0.18) break;
        const a = x + 0.009, b = next - 0.009, c = lo + 0.009, d = hi - 0.009;
        const crown = rng.range(-0.006, 0.007);
        const chip = rng.range(0.014, 0.075);
        const points: Point[] = [[a,d - chip], [a + chip,d], [b,d], [b,c], [a,c]].map(([t,z]) => [t, surface(t,z) + crown, z]);
        raw.mat(rng.pick(palette), T.FREESTONE);
        raw.flatTri(points[0], points[1], points[2], 0.88);
        raw.flatQuad(points[0], points[2], points[3], points[4], 0.88);
        for (let k = 0; k < points.length; k++) {
          const u = points[k], v = points[(k + 1) % points.length];
          raw.flatQuad([u[0], u[1] - 0.065, u[2]], [v[0], v[1] - 0.065, v[2]], v, u, 0.88, 0.70);
        }
        x = next;
      }
    }
    // One shallow collision surface per paving span supports the soles across the stone joints.
    for (let x = 6.5; x < 17; x += 1.5) {
      const mid = x + 0.75, z = (z0 + z1) / 2, y = surface(mid, z);
      const dx = (surface(x + 1.5, z) - surface(x, z)) / 1.5;
      const dz = (surface(mid, z1) - surface(mid, z0)) / (z1 - z0);
      g.colBox(1.51, 0.095, z1 - z0, { at: [mid, y - 0.048, z], rot: [-Math.atan(dz), 0, Math.atan(dx)] });
    }
  }
}

/** A bolted splice sample on two sleepers, beside the haul road. */
export function spliceSample(g: Geo) {
  for (const x of [-0.82, 0.82]) {
    g.box(0.28, 0.22, 0.68, { at: [x, 0.06, 0], color: OAK, layer: T.TIMBER, col: 'none' });
    g.box(0.21, 0.28, 0.36, { at: [x, 0.25, 0], ...iron });
  }
  g.box(2.49, 0.65, 0.19, { at: [0, 0.57, 0], color: OXIDE, layer: T.METAL, col: true });
  for (const z of [-0.105, 0.105]) {
    g.box(0.63, 0.56, 0.05, { at: [0, 0.57, z], ...casting });
    for (const x of [-0.21, 0.21]) for (const y of [0.39, 0.57, 0.75])
      g.cyl(0.054, 0.068, 0.045, 8, { at: [x, y, z * 1.37], rot: faceZ, ...brass });
  }
  g.box(2.54, 0.10, 0.27, { at: [0, 0.94, 0], ...iron });
}

/** Replaceable iron witness plates at the edge of the calibration camps. Both feet
 * and their backstays sit on the same sill, with the bolt heads on the shooting face. */
export function proofShield(g: Geo, r: Rng, width: number, height: number) {
  const dark = { ...iron, color: 0x555951 };
  for (const side of [-1, 1]) {
    const x = side * width * 0.30;
    g.box(0.53, 0.23, 1.48, { at: [x, 0.115, -0.34], ...stone });
    g.box(0.24, height - 0.23, 0.21, { at: [x, (height + 0.23) / 2, -0.16], ...iron });
    g.beam([x, 0.23, -0.94], [x, height * 0.68, -0.16], 0.15, 0.17, dark);
    g.box(width / 2 - 0.022, height - 0.27, 0.17, { at: [side * width / 4, (height + 0.27) / 2, 0], ...dark, col: true });
  }
  g.box(width, 0.16, 0.24, { at: [0, height - 0.08, 0], ...iron });
  for (const x of [-width * 0.30, 0, width * 0.30]) {
    g.box(0.19, height - 0.31, 0.05, { at: [x, (height + 0.27) / 2, 0.107], ...casting });
    for (let k = 0; k < 4; k++) g.cyl(0.06, 0.073, 0.052, 8, { at: [x, 0.46 + k * (height - 0.78) / 3, 0.145], rot: faceZ, ...brass });
  }
  for (const side of [-1, 1]) {
    const x = side * width * 0.16, y = height * r.range(0.51, 0.69), radius = side < 0 ? 0.43 : 0.28;
    g.cyl(radius, radius, 0.065, 16, { at: [x,y,0.13], rot: faceZ, color: side < 0 ? OXIDE : BRASS, layer: T.METAL, col: 'none' });
    g.torus(radius * 0.75, 0.019, 4, 16, { at: [x, y, 0.17], ...brass });
    for (const [dx,dy] of [[-0.22,0.17],[0.12,0.06],[0.26,-0.30]])
      g.cyl(0.032, 0.032, 0.008, 6, { at: [x + dx * radius, y + dy * radius, 0.167], rot: faceZ, color: 0x332f2a, col: 'none' });
  }
}
