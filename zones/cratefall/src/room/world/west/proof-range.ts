// Native fixtures for the west quarry proof yard. The target pivot is local (0,0,0),
// its face looks along +Z, and the downstroke parks it on the bed behind the axle.
import * as THREE from 'three';
import { dynMesh } from './kitA.ts';
import type { Geo } from '../../gfx/geo.ts';
import { T } from '../../gfx/textures.ts';
import { gableRoof, pixelText } from '../props.ts';
import { ASHLAR, BRASS, CHALK, IRON, OAK, OXIDE, SLATE, VERDIGRIS, sheave, stoneArch } from './millwork.ts';

const stone = { color: ASHLAR, layer: T.FREESTONE, uvScale: 0.62 };
const oak = { color: OAK, layer: T.TIMBER, uvScale: 0.75 };
const iron = { color: IRON, layer: T.METAL };
const bronze = { color: BRASS, layer: T.BRASS };

// The steps rise toward -Z. Each diminishing course bonds across the risers,
// with separate projecting limestone treads and a continuous handrail on the outside.
function quarryStair(g: Geo, steps: number, rise: number, going: number, width: number, railSide: number) {
  const back = -(steps - 0.5) * going;
  for (let row = 0; row < steps; row++) {
    const front = (0.5 - row) * going;
    const span = front - back;
    const joints = Math.ceil(span / 1.23);
    for (let joint = 0; joint < joints; joint++) {
      const length = span / joints;
      g.box(width, rise - 0.014, length - 0.014, {
        at: [0, rise * (row + 0.5) - 0.09, back + length * (joint + 0.5)],
        color: (row + joint) % 3 === 0 ? 0xa49c8a : 0xb1a894, layer: T.BRICK, uvScale: 0.41, bevel: 0.018,
      });
    }
    // The concealed core supplies a single level contact across each tread.
    const h = (row + 1) * rise;
    g.box(width - 0.04, h + 0.10, going + 0.008, { at: [0, (h - 0.12) / 2, -row * going], ...stone, col: true });
    g.box(width + 0.09, 0.105, going + 0.065, { at: [0, h - 0.055, -row * going], color: 0xbab2a0, layer: T.ROCK, uvScale: 0.52, bevel: 0.022 });
  }
  const side = railSide * (width / 2 + 0.035), run = (steps - 1) * going, lift = (steps - 1) * rise;
  for (const row of [0, Math.floor(steps / 2), steps - 1]) {
    const base = (row + 1) * rise;
    g.box(0.21, 0.54, 0.23, { at: [side, base + 0.19, -row * going], ...stone, bevel: 0.03 });
    g.box(0.11, 0.56, 0.12, { at: [side, base + 0.60, -row * going], ...iron });
    g.box(0.18, 0.09, 0.18, { at: [side, base + 0.85, -row * going], ...bronze });
  }
  g.box(0.12, 0.11, Math.hypot(run, lift) + 0.19, {
    at: [side, rise + lift / 2 + 0.87, -run / 2], rot: [Math.atan2(lift, run), 0, 0], ...oak, bevel: 0.025,
  });
}

export function firingGallery(g: Geo) {
  const span = 4.5, halfWidth = 2.25, pitch = 0.46, plate = 3.18;
  g.box(5.05, 0.16, 18.8, { at: [0, 0.04, 0], ...stone, col: true });
  for (let bay = 0; bay <= 4; bay++) {
    const z = (2 - bay) * span;
    for (const side of [-1, 1]) {
      const x = side * halfWidth;
      g.box(0.75, 0.16, 0.75, { at: [x, 0.18, z], color: 0x999383, layer: T.ROCK, bevel: 0.022, col: true });
      g.box(0.63, 0.36, 0.64, { at: [x, 0.43, z], color: ASHLAR, layer: T.BRICK, uvScale: 0.44, bevel: 0.018, col: true });
      g.box(0.56, 0.18, 0.56, { at: [x, 0.65, z], ...stone });
      g.box(0.34, plate - 0.72, 0.36, { at: [x, (plate + 0.72) / 2, z], ...oak, col: true });
      g.box(0.39, 0.17, 0.41, { at: [x, 0.81, z], ...iron });
      g.box(0.19, 1.12, 0.19, { at: [x - side * 0.39, 2.67, z], rot: [0, 0, -side * 0.72], ...oak });
    }
    g.box(4.85, 0.24, 0.29, { at: [0, plate - 0.12, z], ...oak });
    g.box(0.17, 1.06, 0.18, { at: [0, plate + 0.48, z], ...oak });
    for (const s of [-1, 1]) {
      g.box(Math.hypot(halfWidth, halfWidth * pitch), 0.17, 0.23, { at: [s * halfWidth / 2, plate + halfWidth * pitch / 2 - 0.11, z], rot: [0, 0, -s * Math.atan(pitch)], ...oak });
    }
  }
  // Sloping contact planes follow the slate faces. They meet along the ridge under the roof cog.
  for (const side of [-1, 1]) {
    const run = 2.73;
    g.box(run * Math.hypot(1, pitch), 0.12, 19.4, { at: [side * run / 2, plate + (halfWidth - run / 2) * pitch - 0.08, 0], rot: [0, 0, -side * Math.atan(pitch)], ...oak, col: true });
    g.box(0.31, 0.27, 19.35, { at: [side * halfWidth, plate - 0.10, 0], ...oak });
  }
  g.at(0, plate, 0, 0, () => gableRoof(g, 4.5, 18.8, halfWidth * pitch, { color: SLATE, trim: OAK, tiles: true, ov: 0.48, ovG: 0.30 }));
  for (let lane = 0; lane < 4; lane++) {
    const z = (1.5 - lane) * span;
    // Each bench sits between two posts. The rear aisle stays open for all four bays.
    for (const dz of [-1.4, 1.4]) {
      g.box(0.66, 0.83, 0.33, { at: [-2.08, 0.53, z + dz], ...stone, col: true });
    }
    g.box(0.88, 0.15, 3.75, { at: [-2.08, 1.02, z], ...oak, col: true });
    g.box(0.66, 0.045, 1.55, { at: [-2.08, 1.115, z], color: VERDIGRIS, layer: T.CANVAS });
    g.box(0.14, 0.53, 0.95, { at: [-2.25, 2.77, z], ...iron });
    for (const dz of [-0.34, 0.34]) g.box(0.07, 0.27, 0.06, { at: [-2.25, 3.03, z + dz], ...bronze });
    g.at(-2.17, 2.77, z, Math.PI / 2, () => pixelText(g, String(lane + 1), 0.071, { color: CHALK }));
    // The tally books sit beyond the padded rests.
    if (lane === 0 || lane === 2) g.at(-2.02, 1.095, z + 1.27, 0.17, () => {
      g.box(0.39, 0.048, 0.52, { at: [0, 0.024, 0], color: OXIDE, layer: T.CANVAS });
      g.box(0.36, 0.039, 0.48, { at: [0, 0.063, 0], color: CHALK, layer: T.FLAT });
      for (const dz of [-0.15, -0.09, 0.01, 0.07, 0.13]) g.box(0.23, 0.006, 0.013, { at: [-0.02, 0.084, dz], ...oak });
    });
    // A knee wall on the hillside edge leaves both gable entrances clear.
    g.box(0.32, 0.86, 4, { at: [2.25, 0.51, z], ...stone, col: true });
    g.box(0.43, 0.10, 4.04, { at: [2.25, 0.99, z], ...oak });
  }
  // The stone loading stair meets the south eave. It stands beside the entrance.
  g.at(1.94, 0, 13.28, 0, () => quarryStair(g, 7, 0.43, 0.56, 1.16, 1));
  g.at(0, 3.11, 9.33, 0, () => {
    g.box(3.75, 0.57, 0.15, { ...oak });
    for (const x of [-1.7, 1.7]) g.box(0.13, 0.63, 0.19, { at: [x, 0, 0], ...bronze });
    g.at(0, 0, 0.09, 0, () => pixelText(g, 'PROOF HALL', 0.069, { color: CHALK }));
  });
}

// In local coordinates the lanes approach the wall from +Z. The south access stair
// meets the coping beside the retained cog position at x = -10.5.
export function proofButts(g: Geo) {
  g.box(21.8, 3.8, 1.24, { at: [0, 1.85, 0], ...stone, col: true });
  g.box(21.9, 0.29, 1.48, { at: [0, 3.89, 0], ...stone, col: true });
  for (let bay = 0; bay < 4; bay++) {
    const x = (bay - 1.5) * 4.5;
    g.box(4.05, 2.92, 0.25, { at: [x, 1.69, 0.65], ...oak });
    // Long split timbers span the recess. Short repairs break a few courses.
    for (let row = 0; row < 8; row++) {
      const y = 0.42 + row * 0.34, tint = [0x88775d, 0x8c795f, 0x89755a][(row + bay) % 3];
      const joint = (row + bay) % 3 === 0 ? 0.64 - bay * 0.38 : 2;
      g.box(joint + 1.99, 0.32, 0.16, { at: [x + (joint - 2) / 2, y, 0.78], color: tint, layer: T.TIMBER, bevel: 0.012 });
      if (joint < 2) g.box(1.99 - joint, 0.32, 0.16, { at: [x + (joint + 2) / 2, y, 0.78], color: tint, layer: T.TIMBER, bevel: 0.012 });
    }
    for (const side of [-1, 1]) {
      g.box(0.13, 2.58, 0.07, { at: [x + side * 1.47, 1.62, 0.88], ...iron });
      for (const y of [0.55, 1.60, 2.67]) g.cyl(0.059, 0.063, 0.058, 6, { at: [x + side * 1.47, y, 0.93], rot: [Math.PI / 2, 0, 0], ...bronze });
    }
    g.at(x, 0, 0.80, 0, () => stoneArch(g, 1.88, 1.28, 2.05, 0.30, 0.42));
    g.box(3.85, 0.24, 0.37, { at: [x, 0.25, 0.78], ...iron });
  }
  for (const x of [-9, -4.5, 0, 4.5, 9]) {
    g.box(0.70, 3.82, 1.62, { at: [x, 1.88, 0.19], ...stone, col: true });
    g.box(0.91, 0.28, 1.86, { at: [x, 3.90, 0.19], ...stone });
  }
  // Freestanding upper trestle and the exposed return sheaves crown the two middle bays.
  for (const x of [-4.5, 0, 4.5]) {
    g.box(0.38, 2.36, 0.48, { at: [x, 5.20, 0], ...oak, col: true });
    for (const side of [-1, 1]) {
      g.box(0.17, 1.50, 0.20, { at: [x + side * 0.45, 5.81, 0], rot: [0, 0, -side * 0.65], ...oak });
    }
  }
  g.box(10.65, 0.33, 0.55, { at: [0, 6.39, 0], ...oak });
  g.box(10.88, 0.12, 0.76, { at: [0, 6.61, 0], color: VERDIGRIS, layer: T.METAL });
  for (const x of [-2.25, 2.25]) {
    // A continuous loop passes over the head wheel and around the return idler.
    g.box(0.30, 0.88, 0.23, { at: [x, 5.96, 0], ...iron });
    g.cyl(0.13, 0.16, 1.32, 12, { at: [x, 5.61, 0.64], rot: [Math.PI / 2, 0, 0], ...iron });
    g.cyl(0.12, 0.15, 0.57, 12, { at: [x, 2.58, 1.00], rot: [Math.PI / 2, 0, 0], ...iron });
    for (const side of [-1, 1]) g.box(0.048, 3.03, 0.048, { at: [x + side * 0.63, 4.095, 1.2], ...iron });
  }
  g.at(-10.35, 0, 5.36, 0, () => quarryStair(g, 10, 0.40, 0.51, 1.28, -1));
}

// Each pair of lanes shares a mechanical hit signal. The ochre paddle and cast
// counterweight ride opposite sides of the loop and return under gravity.
export function witnessSignal(scene: THREE.Scene, x: number, y: number, z: number) {
  const mount = new THREE.Group();
  mount.position.set(x, y, z);
  mount.rotation.y = Math.PI / 2;
  const wheel = dynMesh(g => sheave(g, 0.68));
  wheel.position.y = 5.61;
  const idler = wheel.clone();
  idler.position.y = 2.58;
  const paddle = dynMesh(g => {
    g.box(1.06, 1.25, 0.10, { color: 0xb28348, layer: T.TIMBER, bevel: 0.044 });
    for (const dy of [-0.53, 0.53]) g.box(1.08, 0.11, 0.13, { at: [0, dy, 0], ...iron });
    for (const side of [-1, 1]) g.box(0.48, 0.13, 0.038, { at: [side * 0.17, 0, 0.063], rot: [0, 0, -side * 0.63], color: CHALK });
  });
  paddle.position.set(-0.63, 3.85, 0.055);
  const weight = dynMesh(g => {
    g.cyl(0.19, 0.23, 0.71, 8, { ...iron });
    g.cyl(0.21, 0.21, 0.09, 8, { at: [0, 0.27, 0], ...bronze });
  });
  weight.position.set(0.63, 4.95, 0.055);
  mount.add(wheel, paddle, weight, idler);
  scene.add(mount);
  let hold = 0, lift = 0;
  return {
    strike() { hold = 0.78; },
    update(dt: number) {
      if (!hold && !lift) return;
      hold = Math.max(0, hold - dt);
      lift = hold ? Math.min(0.94, lift + 3.4 * dt) : Math.max(0, lift - 1.8 * dt);
      paddle.position.y = 3.85 + lift;
      weight.position.y = 4.95 - lift;
      wheel.rotation.z = idler.rotation.z = -lift / 0.63;
    },
  };
}

export function distancePost(g: Geo, meters: number) {
  g.box(0.48, 0.42, 0.55, { at: [0, 0.17, 0], ...stone, col: true });
  g.box(0.21, 1.29, 0.27, { at: [0, 1.01, 0], ...oak, col: true });
  g.box(0.15, 0.80, 1.28, { at: [0, 1.85, 0], ...oak });
  g.box(0.18, 0.63, 1.12, { at: [0.025, 1.85, 0], ...iron });
  g.box(0.35, 0.12, 1.45, { at: [0, 2.28, 0], ...bronze });
  g.at(0.13, 1.85, 0, Math.PI / 2, () => pixelText(g, meters + 'M', 0.074, { color: CHALK }));
}

export function targetBed(g: Geo) {
  for (const x of [-0.43, 0.43]) {
    g.box(0.18, 0.14, 2.37, { at: [x, 0.02, -0.91], ...oak });
    g.box(0.23, 0.29, 0.46, { at: [x, 0.10, 0], ...iron });
  }
  g.box(1.02, 0.12, 0.33, { at: [0, 0.015, -1.61], ...oak });
  g.cyl(0.105, 0.105, 1.12, 12, { at: [0, 0.12, 0], rot: [0, 0, Math.PI / 2], ...bronze });
}

// The axle stays at the pop target's pivot height. The side frames sit outside
// its folded footprint, with the four wheel treads tangent to the rails at y=.075.
export function targetCarriage(g: Geo) {
  for (const x of [-0.74, 0.74]) {
    g.box(0.13, 0.13, 2.48, { at: [x, 0.24, -1.00], ...iron });
    for (const z of [0, -1.60]) {
      g.cyl(0.105, 0.105, 0.14, 12, { at: [x, 0.18, z], rot: [Math.PI / 2, 0, 0], ...bronze });
    }
  }
  g.box(1.52, 0.09, 0.13, { at: [0, 0.20, -2.17], ...oak });
  g.cyl(0.085, 0.085, 1.64, 12, { at: [0, 0.12, 0], rot: [0, 0, Math.PI / 2], ...iron });
}

export function proofTarget(g: Geo, bot: boolean) {
  g.cyl(0.14, 0.14, 0.43, 12, { rot: [0, 0, Math.PI / 2], ...iron });
  for (const side of [-1, 1]) {
    g.box(0.11, 1.45, 0.10, { at: [side * 0.17, 0.73, -0.04], rot: [0, 0, -side * 0.11], ...oak });
  }
  const disk = (r: number, y: number, z: number, thickness: number, color: number, layer: number) =>
    g.cyl(r, r, thickness, 24, { at: [0, y, z], rot: [Math.PI / 2, 0, 0], color, layer });
  if (bot) {
    g.box(0.91, 0.79, 0.16, { at: [0, 1.40, 0], ...oak, bevel: 0.06 });
    g.box(0.54, 0.38, 0.14, { at: [0, 1.98, 0], color: OXIDE, layer: T.METAL, bevel: 0.05 });
    g.box(0.30, 0.07, 0.05, { at: [0, 1.99, 0.08], ...bronze });
    for (const side of [-1, 1]) {
      g.box(0.22, 0.53, 0.13, { at: [side * 0.52, 1.43, 0], rot: [0, 0, side * 0.28], ...iron });
    }
  }
  const y = bot ? 1.45 : 1.5, radius = bot ? 0.34 : 0.62;
  disk(radius, y, 0.025, 0.15, IRON, T.METAL);
  disk(radius * 0.92, y, 0.108, 0.045, CHALK, T.TIMBER);
  disk(radius * 0.69, y, 0.14, 0.032, OXIDE, T.TIMBER);
  disk(radius * 0.43, y, 0.163, 0.022, CHALK, T.TIMBER);
  disk(radius * 0.21, y, 0.181, 0.02, IRON, T.METAL);
}
