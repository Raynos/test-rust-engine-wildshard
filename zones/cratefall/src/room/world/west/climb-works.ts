import type { Geo } from '../../gfx/geo.ts';
import { T } from '../../gfx/textures.ts';
import { pixelText } from '../props.ts';
import { ASHLAR, BRASS, CHALK, IRON, OAK, SLATE, VERDIGRIS, sheave, stoneArch } from './millwork.ts';

type Point = [number, number, number];
const timber = { color: OAK, layer: T.TIMBER, uvScale: 0.52 };
const iron = { color: IRON, layer: T.METAL };
const bronze = { color: BRASS, layer: T.BRASS };
const stone = { color: ASHLAR, layer: T.BRICK, uvScale: 0.38 };
export function landing(g: Geo, w: number, sides: ('n' | 's' | 'w')[]) {
  const count = Math.ceil(w / 0.47), span = w / count;
  for (let i = 0; i < count; i++) g.box(w, 0.20, span - 0.012, { at: [0, -0.10, -w / 2 + (i + 0.5) * span], ...timber });
  g.colBox(w, 0.30, w, { at: [0, -0.15, 0] });
  for (const side of [-1, 1]) {
    g.box(w + 0.04, 0.29, 0.22, { at: [0, -0.28, side * (w / 2 - 0.10)], ...timber });
    g.box(0.22, 0.27, w, { at: [side * (w / 2 - 0.1), -0.28, 0], ...timber });
  }
  for (const side of sides) {
    const west = side === 'w';
    landingRail(g, w, west ? [-w / 2 + 0.06, 0, 0] : [0, 0, (side === 's' ? 1 : -1) * (w / 2 - 0.06)], west ? Math.PI / 2 : 0);
  }
}

export function landingRail(g: Geo, len: number, at: Point, yaw: number) {
  g.at(...at, yaw, () => {
    const n = Math.max(1, Math.round(len / 1.9));
    for (let i = 0; i <= n; i++) {
      const x = -len / 2 + i * len / n;
      g.box(0.13, 1.10, 0.15, { at: [x, 0.54, 0], ...timber });
      g.box(0.16, 0.15, 0.18, { at: [x, 0.10, 0], ...iron });
    }
    g.box(len + 0.10, 0.12, 0.18, { at: [0, 1.06, 0], ...timber, bevel: 0.022 });
    g.box(len, 0.07, 0.065, { at: [0, 0.52, -0.042], ...iron });
    g.colBox(len, 1.65, 0.12, { at: [0, 0.825, 0] });
  });
}

export function accessLadder(g: Geo, h: number, solid = false) {
  if (solid) g.colBox(0.9, h, 0.10, { at: [0, h / 2, 0.06] });
  for (const s of [-1, 1]) {
    g.box(0.115, h + 0.75, 0.15, { at: [s * 0.34, (h + 0.75) / 2, 0.14], ...timber, bevel: 0.016 });
    for (let y = 0.54; y < h; y += 1.9) {
      g.box(0.18, 0.20, 0.065, { at: [s * 0.34, y, -0.08], ...iron });
      g.box(0.09, 0.08, 0.34, { at: [s * 0.34, y, 0.045], ...iron });
    }
    g.box(0.14, 0.19, 0.17, { at: [s * 0.34, h + 0.61, 0.14], ...bronze });
  }
  for (let y = 0.34; y < h; y += 0.34) g.cyl(0.046, 0.046, 0.77, 9, { at: [0, y, 0.14], rot: [0, 0, Math.PI / 2], color: 0xa6977e, layer: T.METAL });
}

export function windingTower(g: Geo, half: number, h: number) {
  const w = 2 * half;
  g.box(w - 0.12, h - 0.18, w - 0.12, { at: [0, (h - 0.18) / 2, 0], ...stone, col: true });
  for (const side of [-1, 1]) {
    for (const axis of [0, Math.PI / 2]) g.at(0, 0, 0, axis, () => {
      const z = side * (half - 0.035);
      for (const x of [-half + 0.40, half - 0.40]) {
        g.box(0.69, h - 0.28, 0.30, { at: [x, (h - 0.28) / 2, z], ...stone });
        g.box(0.81, 0.24, 0.44, { at: [x, 1.03, z], color: ASHLAR, layer: T.ROCK });
      }
      g.at(0, 0, z, side < 0 ? Math.PI : 0, () => {
        g.box(3.42, 4.57, 0.13, { at: [0, 3.24, 0.09], ...timber });
        for (let i = 0; i < 9; i++) g.box(0.29, 4.27, 0.14, { at: [(i - 4) * 0.37, 3.21, 0.15], color: i % 3 === 0 ? 0x665648 : OAK, layer: T.TIMBER });
        for (const x of [-1.23, 1.23]) g.box(0.095, 4.22, 0.08, { at: [x, 3.22, 0.25], ...iron });
        g.at(0, 0, 0.15, 0, () => stoneArch(g, 1.70, 1.20, 4.58, 0.32, 0.39));
        g.box(3.88, 0.28, 0.45, { at: [0, 0.94, 0.13], ...stone });
      });
    });
  }
  for (const x of [-2.66, 2.66]) for (const z of [-2.66, 2.66]) {
    g.box(0.43, 1.97, 0.44, { at: [x, h - 1.19, z], ...timber });
    g.box(0.52, 0.16, 0.53, { at: [x, h - 1.52, z], ...iron });
  }
}

export function nestFrame(g: Geo, h: number, ladderX: number) {
  // The ladder-side bent and the far bent bear directly on the landing.
  for (const x of [-1.38, ladderX - 0.30]) for (const z of [-0.59, 0.59]) {
    g.box(0.39, 0.19, 0.44, { at: [x, 0.095, z], ...iron });
    g.box(0.25, h - 0.19, 0.28, { at: [x, (h + 0.19) / 2, z], ...timber, col: true });
    g.beam([x, h - 1.26, z], [x - Math.sign(x) * 0.52, h - 0.32, z + Math.sign(z) * 1.27], 0.15, 0.20, timber);
  }
  for (const z of [-0.59, 0.59]) {
    g.beam([-1.38, 0.30, z], [ladderX - 0.30, h - 0.54, z], 0.14, 0.19, timber);
    g.box(3.84, 0.24, 0.30, { at: [0.25, h - 0.30, z], ...timber });
  }
  for (let y = 0.54; y < h; y += 1.9) g.box(0.34, 0.14, 1.46, { at: [ladderX - 0.23, y, 0], ...timber });
}

export function ropeAnchor(g: Geo) {
  for (const side of [-1, 1]) {
    const x = side * 0.96;
    g.box(0.33, 0.16, 0.43, { at: [x, 0.08, 0], ...iron });
    g.box(0.23, 1.38, 0.29, { at: [x, 0.75, 0], ...timber });
    for (const y of [0.22, 1.02]) g.box(0.27, 0.12, 0.33, { at: [x, y, 0], ...iron });
    g.cyl(0.085, 0.085, 0.42, 10, { at: [x, 1.03, 0], rot: [0, 0, Math.PI / 2], ...bronze });
    for (let j = 0; j < 3; j++) g.torus(0.171, 0.033, 6, 12, { at: [x, 0.94 + j * 0.065, 0], rot: [Math.PI / 2, 0, 0], scale: [0.95, 1.03, 1], color: 0xb39d79, layer: T.CANVAS });
  }
}

/** Bearings on the crossbeam support the counterweighted quarry winding wheel. */
export function wallHead(g: Geo, width: number) {
  const half = width / 2 - 0.45;
  for (const side of [-1, 1]) {
    g.box(0.21, 2.94, 0.27, { at: [side * half, 1.38, -0.16], ...timber });
    g.box(0.43, 0.18, 0.44, { at: [side * half, 0.09, -0.16], ...iron });
    g.beam([side * half, 1.92, -0.16], [side * (half - 0.70), 2.64, -0.16], 0.15, 0.16, timber);
  }
  g.box(width - 0.39, 0.28, 0.39, { at: [0, 2.73, -0.16], ...timber });
  g.box(3.32, 0.56, 0.13, { at: [0, 2.52, 0.09], color: VERDIGRIS, layer: T.TIMBER });
  g.at(0, 2.52, 0.17, 0, () => pixelText(g, 'SCRAMBLE WALL', 0.057, { color: CHALK }));
  g.box(0.24, 0.84, 0.25, { at: [half, 2.99, -0.16], ...iron });
  g.at(half, 3.25, -0.02, 0, () => sheave(g, 0.49));
  for (const s of [-1, 1]) g.box(0.035, 2.17, 0.035, { at: [half + s * 0.445, 2.17, -0.02], color: 0x917d5f, layer: T.CANVAS });
  g.box(1.15, 0.20, 0.36, { at: [half, 1.09, -0.02], ...timber });
  g.box(0.31, 0.52, 0.32, { at: [half + 0.445, 0.79, -0.02], color: SLATE, layer: T.ROCK });
}

export function yardBoard(g: Geo) {
  // Low masonry shoe, upright stiles and a capped weatherboard facing the path.
  for (const side of [-1, 1]) {
    const x = side * 2.13;
    g.box(0.62, 0.58, 0.68, { at: [x, 0.25, 0], ...stone, bevel: 0.03, col: true });
    g.box(0.31, 2.47, 0.33, { at: [x, 1.76, 0], ...timber, col: true });
    g.box(0.36, 0.14, 0.38, { at: [x, 0.69, 0], ...iron });
  }
  g.box(4.13, 1.48, 0.17, { at: [0, 1.78, 0], color: 0x404b45, layer: T.TIMBER, col: true });
  g.box(4.72, 0.20, 0.53, { at: [0, 2.57, 0], ...timber });
  g.box(4.83, 0.09, 0.60, { at: [0, 2.70, 0], color: SLATE, layer: T.ROOF });
  const labels = ['SUMMIT CLIMB', 'WALL - BRIDGE - LADDER', 'RING THE SUMMIT BELL', 'JUMP TO LET GO'];
  labels.forEach((line, i) => g.at(0, 2.24 - i * 0.32, 0.10, 0, () => pixelText(g, line, i === 0 ? 0.082 : 0.046, { color: CHALK, emit: 0.22 })));
  for (const x of [-1.93, 1.93]) for (const y of [1.13, 2.39]) g.cyl(0.049, 0.052, 0.074, 8, { at: [x, y, 0.109], rot: [Math.PI / 2, 0, 0], ...bronze });
}
