import type { Geo } from '../gfx/geo.ts';
import { T } from '../gfx/textures.ts';
import { Raw } from './props.ts';

const blackIron = 0x47473f, bronze = 0xb09868, walnut = 0x806953;
const rivet = { color: bronze, layer: T.BRASS, col: 'none' } as const;
const iron = { color: blackIron, layer: T.METAL, col: 'none' } as const;
export const chestHinge = { y: 0.68, z: -0.43 } as const;

/** The ends of the hinge are fastened to the body. Its middle knuckle travels with the lid. */
export function chestBody(g: Geo, rare = false) {
  const panel = { color: rare ? 0x788780 : walnut, layer: T.PLANKS, uvScale: 0.58, col: 'none' } as const;
  g.box(1.31, 0.115, 0.87, { ...iron, at: [0, 0.09, 0] });
  for (const end of [-1, 1]) {
    g.box(0.15, 0.085, 0.84, { ...iron, at: [end * 0.51, 0.045, 0] });
    g.box(0.060, 0.53, 0.73, { ...panel, at: [end * 0.612, 0.40, 0] });
    g.box(1.29, 0.53, 0.065, { ...panel, at: [0, 0.40, end * 0.397] });
    g.box(1.31, 0.043, 0.078, { ...iron, at: [0, 0.652, end * 0.398] });
    g.box(0.078, 0.043, 0.73, { ...iron, at: [end * 0.614, 0.652, 0] });
    // Drop handles swing between two sockets in the end board.
    for (const z of [-0.15, 0.15]) g.cyl(0.045, 0.045, 0.095, 8,
      { ...rivet, at: [end * 0.65, 0.48, z], rot: [0, 0, Math.PI / 2] });
    g.tube([[end * 0.685, 0.48, -0.15], [end * 0.709, 0.375, -0.148], [end * 0.71, 0.345, -0.090],
      [end * 0.71, 0.345, 0.090], [end * 0.709, 0.375, 0.148], [end * 0.685, 0.48, 0.15]],
    0.017, 6, { ...iron, div: 16 });
    for (const sx of [-0.43, 0.43]) {
      g.box(0.075, 0.50, 0.030, { ...iron, at: [sx, 0.384, end * 0.439] });
      for (const y of [0.18, 0.58]) g.cyl(0.020, 0.020, 0.020, 8,
        { ...rivet, at: [sx, y, end * 0.457], rot: [Math.PI / 2, 0, 0] });
    }
    const x = end * 0.43;
    for (const offset of [-0.062, 0.062]) g.cyl(0.038, 0.038, 0.053, 10,
      { ...iron, at: [x + offset, chestHinge.y, chestHinge.z], rot: [0, 0, Math.PI / 2] });
  }
  g.box(1.16, 0.045, 0.73, { at: [0, 0.165, 0], color: rare ? 0x675248 : 0x706452, layer: T.CANVAS, col: 'none' });
  g.box(0.206, 0.18, 0.035, { ...iron, at: [0, 0.55, 0.444] });
  g.cyl(0.033, 0.033, 0.052, 8, { ...rivet, at: [0, 0.526, 0.474], rot: [Math.PI / 2, 0, 0] });
}

/** Staved camber over two shaped end boards. All hardware is in hinge space. */
export function chestLid(g: Geo, rare = false) {
  const paint = rare ? 0x82968e : 0x957a60;
  const cheek = new Raw(g).mat(paint, T.PLANKS);
  const rise = (z: number) => 0.053 + 0.175 * Math.sin(Math.PI * z / 0.86);
  const staves = 8;
  for (let i = 0; i < staves; i++) {
    const z0 = 0.86 * i / staves, z1 = 0.86 * (i + 1) / staves;
    const y0 = rise(z0), y1 = rise(z1), y = (y0 + y1) / 2, z = (z0 + z1) / 2;
    const pitch = -Math.atan2(y1 - y0, z1 - z0), span = Math.hypot(z1 - z0, y1 - y0);
    g.box(1.31, 0.042, span - 0.001, { at: [0, y, z], rot: [pitch, 0, 0],
      color: paint, layer: T.PLANKS, uvScale: 0.58, col: 'none' });
    for (const x of [-0.43, 0.43]) {
      g.box(0.081, 0.018, span + 0.006, { ...iron, at: [x, y + Math.cos(pitch) * 0.028, z + Math.sin(pitch) * 0.028],
        rot: [pitch, 0, 0], color: rare ? bronze : blackIron, layer: rare ? T.BRASS : T.METAL });
    }
    for (const end of [-1, 1]) {
      // Flush outer and recessed inner faces stay visible when the box opens.
      for (const face of [1, -1]) {
        const x = end * (face === 1 ? 0.645 : 0.606);
        const a = end * face > 0 ? z0 : z1, b = end * face > 0 ? z1 : z0;
        cheek.flatQuad([x, 0.004, a], [x, rise(a) - 0.016, a], [x, rise(b) - 0.016, b], [x, 0.004, b], 0.58);
      }
    }
  }
  for (const side of [-1, 1]) {
    const x = side * 0.43;
    g.cyl(0.033, 0.033, 0.062, 10, { ...rivet, at: [x, 0, 0], rot: [0, 0, Math.PI / 2] });
    g.box(0.062, 0.074, 0.027, { ...iron, at: [x, 0.032, 0] });
    g.box(0.046, 0.035, 0.86, { ...iron, at: [side * 0.624, 0.014, 0.43] });
  }
  g.box(1.30, 0.062, 0.037, { ...iron, at: [0, 0.032, 0.858] });
  g.box(1.30, 0.053, 0.034, { ...iron, at: [0, 0.033, 0.014] });
  g.box(0.098, 0.17, 0.028, { ...rivet, at: [0, -0.033, 0.888] });
  if (rare) {
    // The surveyor's compass is an inlaid brass rose on the front stave.
    g.push().translate(0, rise(0.72) + 0.03, 0.72).rotateX(0.49);
    const rose = new Raw(g).mat(bronze, T.BRASS);
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4, r = i % 2 ? 0.059 : 0.105;
      const point = (angle: number, radius: number) => rose.v(radius * Math.cos(angle), 0, radius * Math.sin(angle), 0, 1, 0, 0, 0);
      rose.tri(point(a, r), point(a - Math.PI / 8, 0.027), point(a + Math.PI / 8, 0.027));
    }
    g.pop();
  }
}
