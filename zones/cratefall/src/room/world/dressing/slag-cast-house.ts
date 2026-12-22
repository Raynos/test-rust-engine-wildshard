import type { Geo } from '../../gfx/geo.ts';
import { T } from '../../gfx/textures.ts';
import { gableRoof, pixelText } from '../props.ts';
import { ASHLAR, CHALK, IRON, OAK, OXIDE, SLATE, VERDIGRIS, sheave, stoneArch } from '../west/millwork.ts';

const iron = { color: IRON, layer: T.METAL, col: 'none' } as const;
const timber = { color: OAK, layer: T.TIMBER, col: 'none' } as const;
const masonry = { color: ASHLAR, layer: T.FREESTONE, uvScale: 0.67, col: true } as const;
type Point = [number, number, number];

/** Inclined charging skip beside the cast house. Both wheelsets sit on the same inclined rails. */
export function chargingSkip(g: Geo) {
  const z = 3.04, run = 8.9, rise = 8.25, foot = 10.35;
  const yAt = (x: number) => 0.35 + (foot - x) * rise / run;
  for (const x of [1.45, 5.60, 9.60]) {
    const h = yAt(x) - 0.18;
    for (const side of [-1, 1]) {
      const pz = z + side * 0.85;
      g.box(0.68, 0.30, 0.68, { at: [x, 0.15, pz], ...masonry });
      g.box(0.28, h - 0.30, 0.28, { at: [x, (h + 0.30) / 2, pz], ...timber, col: true });
    }
    g.box(0.33, 0.29, 2.03, { at: [x, h, z], ...timber });
  }
  for (const side of [-1, 1]) {
    const pz = z + side * 0.85;
    g.beam([foot, 0.29, pz], [1.29, yAt(1.29) - 0.06, pz], 0.24, 0.27, iron);
    g.beam([foot, 0.39, pz], [1.29, yAt(1.29) + 0.04, pz], 0.35, 0.09, { ...iron, color: 0x989a87 });
    g.beam([1.45, 0.32, pz], [5.6, yAt(5.6) - 0.30, pz], 0.15, 0.19, timber);
    g.beam([5.6, 0.32, pz], [1.45, yAt(1.45) - 0.30, pz], 0.15, 0.19, timber);
  }
  const angle = Math.atan2(-rise, run);
  g.push().translate(6.45, yAt(6.45), z).rotateZ(angle);
  const axle = 0.26 + 0.045 + 0.04 * Math.cos(angle);
  for (const x of [-0.65, 0.65]) {
    g.cyl(0.09, 0.09, 1.82, 10, { at: [x, axle, 0], rot: [Math.PI / 2, 0, 0], ...iron });
    for (const side of [-1, 1])
      g.cyl(0.26, 0.26, 0.13, 12, { at: [x, axle, side * 0.85], rot: [Math.PI / 2, 0, 0], ...iron });
  }
  g.box(1.92, 0.22, 1.96, { at: [0, 0.55, 0], ...iron });
  g.cylUp(1.18, 0.82, 1.15, 8, { at: [0, 0.66, 0], color: OXIDE, layer: T.METAL, col: 'none' });
  for (const x of [-0.55, 0, 0.52]) g.ico(0.39, 0, { at: [x, 1.80, x * 0.46], scale: [1.25, 0.71, 0.9], color: 0x49443c, layer: T.ROCK, col: 'none' });
  g.pop();

  for (const side of [-1, 1]) {
    g.box(0.20, 1.46, 0.23, { at: [1.45, 9.21, z + side * 0.88], ...iron });
    g.beam([1.45, 8.57, z + side * 0.88], [0.4, 6.91, -1.9 + side * 0.88], 0.13, 0.14, iron);
  }
  g.cyl(0.13, 0.13, 2.12, 10, { at: [1.45, 9.55, z], rot: [Math.PI / 2, 0, 0], ...iron });
  g.at(1.45, 9.55, z, 0, () => sheave(g, 0.46));
  g.tube([[6.15, yAt(6.45) + 0.91, z], [1.76, 9.85, z], [1.35, 9.96, z], [0.99, 9.6, z], [0.54, 1.0, z]], 0.046, 5, { ...iron, curve: false, div: 5 });
  g.box(0.79, 0.64, 1.1, { at: [0.90, 0.32, z], ...masonry });
  g.cyl(0.36, 0.36, 0.83, 12, { at: [0.90, 1.0, z], rot: [Math.PI / 2, 0, 0], ...iron });
  g.beam([1.45, 8.60, z], [0.4, 6.94, -1.90], 1.75, 0.13, { ...iron, color: OXIDE });
}

/** Refractory arch, iron lintel and raised furnace door around the tap. */
export function tapFront(g: Geo) {
  g.at(-1, 0, -1.62, 0, () => {
    for (const x of [-1.35, 1.35]) {
      g.box(0.58, 1.85, 0.67, { at: [x, 0.925, 0], ...masonry });
      g.box(0.70, 0.21, 0.79, { at: [x, 1.74, 0], ...masonry });
    }
    stoneArch(g, 1.07, 0.81, 1.82, 0.58, 0.66, 11);
    g.box(2.1, 2.4, 0.08, { at: [0, 1.20, 0.08], color: 0x5f3227, layer: T.REDBRICK, col: 'none' });
    g.box(1.88, 0.95, 0.09, { at: [0, 0.825, 0.16], color: 0xff8d32, emit: 1.7, col: 'none' });
    g.box(1.94, 1.05, 0.16, { at: [0, 1.81, 0.16], ...iron });
    for (const x of [-0.83, -0.49, -0.16, 0.16, 0.49, 0.83]) g.box(0.09, 1.45, 0.14, { at: [x, 0.94, 0.26], ...iron });
    for (const x of [-0.64, 0.64]) g.beam([x, 2.23, 0.2], [x, 3.89, 0.2], 0.07, 0.08, iron);
    g.box(2.64, 0.28, 0.51, { at: [0, 3.91, 0], ...timber });
    for (const x of [-0.64, 0.64]) g.at(x, 3.89, 0.23, 0, () => sheave(g, 0.19));
  });
}

/** Quench-water day tank. A high stave tank supplies the trough by gravity through its valve. */
export function quenchTank(g: Geo) {
  for (const x of [-1.15, 1.15]) for (const z of [-0.83, 0.83]) {
    g.box(0.72, 0.39, 0.72, { at: [x, 0.195, z], ...masonry });
    g.box(0.27, 3.41, 0.27, { at: [x, 2.095, z], ...timber, col: true });
  }
  for (const z of [-0.83, 0.83]) {
    g.beam([-1.15, 0.42, z], [1.15, 3.55, z], 0.14, 0.18, timber);
    g.beam([1.15, 0.42, z], [-1.15, 3.55, z], 0.14, 0.18, timber);
    g.box(2.86, 0.29, 0.33, { at: [0, 3.81, z], ...timber });
  }
  g.box(3.16, 0.20, 3.13, { at: [0, 4.05, 0], ...timber });
  g.cylUp(1.48, 1.35, 2.76, 18, { at: [0, 4.15, 0], color: 0x907353, layer: T.TIMBER, col: 'none' });
  for (let i = 0; i < 4; i++) {
    const y = 4.35 + i * 0.78, r = 1.37 + i * 0.039;
    g.cyl(r + 0.022, r + 0.022, 0.14, 18, { at: [0, y, 0], ...iron });
  }
  g.cylUp(0.25, 1.65, 0.69, 18, { at: [0, 6.91, 0], color: VERDIGRIS, layer: T.METAL, col: 'none' });
  g.box(0.74, 0.51, 0.62, { at: [0, 7.72, 0], ...timber });
  g.at(0, 7.97, 0, 0, () => gableRoof(g, 0.87, 0.79, 0.37, { color: SLATE, ov: 0.11, ovG: 0.12 }));
  // Stone race with a low open front so its surface and outlet read from the quest road.
  for (const x of [-1.97, -0.96]) g.box(0.18, 0.62, 2.09, { at: [x, 0.31, 1.06], ...masonry });
  for (const z of [0.10, 2.02]) g.box(0.84, 0.62, 0.18, { at: [-1.465, 0.31, z], ...masonry });
  g.box(0.85, 0.08, 1.76, { at: [-1.465, 0.42, 1.06], color: 0x57706b, layer: T.TILE, col: 'none' });
  const pipe: Point[] = [[-0.88,4.38,1.03],[-1.47,4.38,1.03],[-1.47,0.87,1.03]];
  g.tube(pipe, 0.13, 10, { color: 0x9a7053, layer: T.METAL, curve: false, div: 2, col: 'none' });
  for (const y of [3.35, 1.45, 0.93]) g.cyl(0.19, 0.19, 0.10, 10, { at: [-1.47,y,1.03], ...iron });
  g.cyl(0.065, 0.065, 0.39, 8, { at: [-1.47,1.45,1.21], rot: [Math.PI/2,0,0], ...iron });
  g.at(-1.47, 1.45, 1.42, 0, () => sheave(g, 0.25));
  g.box(2.24, 0.52, 0.15, { at: [0, 3.72, 0.99], color: IRON, layer: T.METAL, col: 'none' });
  g.at(0, 3.72, 1.07, 0, () => pixelText(g, 'QUENCH', 0.054, { color: CHALK }));
}
