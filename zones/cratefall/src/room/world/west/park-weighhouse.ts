import * as THREE from 'three';
import type { Game } from '../../../cuts/types.ts';
import type { Geo } from '../../gfx/geo.ts';
import { T } from '../../gfx/textures.ts';
import type { Chunks } from '../chunks.ts';
import { hipRoof, pixelText, wallLantern } from '../props.ts';
import { dynMesh } from './kitA.ts';
import { PARK } from './kitB.ts';

const pi = Math.PI;
const office = { x: -60.48, z: 149.46, floor: 1.145, halfX: 3.54, halfZ: 2.06, plate: 2.83, ridge: 2.78, rise: 1.57, overhang: 0.39 };
const bridge = { x: -50, z: 153.85, width: 3.64, length: 4.85 };
const stone = { color: 0xb0a58d, layer: T.FREESTONE, uvScale: 0.78, col: true };
const oak = { color: 0x938066, layer: T.TIMBER, uvScale: 0.72, col: false };
const iron = { color: 0x536056, layer: T.METAL, col: false };
const brass = { ...iron, color: 0xb19a72, layer: T.BRASS };
const paint = { ...oak, color: 0x77847a };
const hues = [0xb3a791, 0xa29a87, 0xb3aa93, 0xa89e88];

/** The square-set front window projects over two timber knees. Its open
 * lower sash leaves the beam and pointer visible from the weighbridge. */
function officeBay(g: Geo) {
  const w = 1.04;
  const corners: [number, number][] = [[-w - 0.14, 0], [-w + 0.12, 0.41], [w - 0.12, 0.41], [w + 0.14, 0]];
  for (let i = 1; i < corners.length; i++) {
    const [x0, z0] = corners[i - 1], [x1, z1] = corners[i];
    for (const y of [0.91, 2.22, 2.58]) g.beam([x0, y, z0], [x1, y, z1], 0.11, 0.13, paint);
    g.beam([x0, 0.08, z0], [x1, 0.08, z1], 0.12, 0.14, oak);
    const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.20);
    for (let j = 0; j < n; j++) {
      const t = (j + 0.5) / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
      g.box(Math.hypot(x1 - x0, z1 - z0) / n - 0.008, 0.74, 0.08, { ...paint, color: j % 3 ? 0x757f71 : 0x7f897a, at: [x, 0.49, z], rot: [0, -Math.atan2(z1 - z0, x1 - x0), 0] });
    }
  }
  for (const [x,z] of corners) g.box(0.12, 1.73, 0.12, { ...paint, at: [x, 1.74, z], col: true });
  for (const x of [-0.70, 0.70]) {
    g.beam([x, 0.34, 0.018], [x, 0.84, 0.415], 0.12, 0.15, oak);
    g.box(0.08, 0.32, 0.08, { ...paint, at: [x, 2.39, 0.41] });
  }
  g.box(2.30, 0.11, 0.46, { ...oak, at: [0, 0.91, 0.19], col: true });
  g.box(2.48, 0.10, 0.69, { ...iron, at: [0, 2.63, 0.24], rot: [0.15, 0, 0], col: true });
}

function foundation(g: Geo) {
  const { halfX: w, halfZ: d } = office;
  g.box(w * 2 + 0.03, 1.92, d * 2 + 0.03, { ...stone, at: [0, -0.96, 0] });
  for (const side of [-1, 1]) {
    for (let j = 0; j < 5; j++) {
      const y = -0.17 - j * 0.34;
      for (const [length, yaw, x, z] of [[w * 2 + 0.12, 0, 0, side * d], [d * 2, pi / 2, side * w, 0]]) {
        const n = Math.ceil(length / 1.16), unit = length / n;
        g.at(x, y, z, yaw, () => {
          for (let i = 0; i < n + (j % 2); i++) {
            const a = Math.max(-length / 2, -length / 2 + unit * (i - (j % 2) * 0.5));
            const b = Math.min(length / 2, -length / 2 + unit * (i + 1 - (j % 2) * 0.5));
            g.box(b - a - 0.013, 0.326, 0.14, { ...stone, at: [(a + b) / 2, 0, 0], color: hues[(i + j * 3) % 4], col: false, bevel: 0.018 });
          }
        });
      }
    }
  }
  for (let j = 0; j < 17; j++)
    g.box(w * 2 - 0.07, 0.067, d * 2 / 17 - 0.008, { ...oak, at: [0, 0.021, -d + (j + 0.5) * d * 2 / 17], color: j % 3 ? 0x9a866c : 0xa18c70 });
  g.colBox(w * 2, 0.06, d * 2, { at: [0, 0.024, 0] });
}

/** Wall facing local +Z. The lower stonework supports a boarded room with
 * open glazed-light frames, leaving real views through the clerk's workplace. */
function wall(g: Geo, width: number, bays: number, open: boolean) {
  const step = width / bays;
  for(let i = 0; i < bays; i++) {
    const x = -width / 2 + (i + 0.5) * step;
    g.box(step - 0.04, 0.70, 0.21, { ...stone, at: [x, 0.40, 0], color: hues[i % 4] });
    g.box(step, 0.12, 0.27, { ...oak, at: [x, 0.81, 0], col: true });
    if (!open || i === 0) {
      for (let j = 0; j < 8; j++)
        g.box(step - 0.14, 0.229, 0.10, { ...oak, at: [x, 0.97 + j * 0.228, 0], color: j % 3 ? 0xa09076 : 0x998a70, rot: [0.07, 0, 0] });
      g.colBox(step, 1.86, 0.16, { at: [x, 1.74, 0] });
      g.beam([x - step / 2 + 0.09, 0.85, -0.075], [x + step / 2 - 0.09, 2.66, -0.075], 0.11, 0.14, paint);
    } else {
      for (const y of [1.04, 2.28, 2.58])
        g.box(step - 0.075, 0.085, 0.16, { ...paint, at: [x, y, 0] });
      for (const s of [-1, 1]) g.box(0.056, 1.56, 0.088, { ...paint, at: [x + s * step * 0.19, 1.83, 0], col: true });
    }
  }
  for(let j = 0; j <= bays; j++) g.box(0.17, 2.74, 0.19, { ...oak, at: [-width / 2 + j * step, 1.42, 0], col: true });
  g.box(width + 0.18, 0.19, 0.27, { ...paint, at: [0, 2.72, 0], col: true });
}

function roofAndStove(g: Geo) {
  const { halfX: w, halfZ: d, plate, ridge, rise, overhang } = office;
  g.at(0, plate, 0, 0, () => hipRoof(g, w * 2, d * 2, rise, { ridge, ov: overhang, color: 0x946e56, trim: 0x78694f, layer: T.ROOF, uvScale: 0.77 }));
  const eave = plate - overhang * rise / d;
  for (const s of [-1, 1]) {
    for (const t of [-1, 1]) {
      g.beam([s * (w + overhang), eave + 0.026, t * (d + overhang)], [s * ridge / 2, plate + rise + 0.055, 0], 0.14, 0.10, { ...iron, color: 0x848676 });
    }
    for (let j = 0; j <= 10; j++) {
      const x = (j / 10 - 0.5) * w * 2;
      g.beam([x, 2.42, s * (d - 0.01)], [x, eave - 0.08, s * (d + overhang - 0.075)], 0.10, 0.11, oak);
    }
  }
  g.cyl(0.093, 0.097, ridge + 0.13, 10, { ...iron, at: [0, plate + rise + 0.07, 0], rot: [0, 0, pi / 2] });
  g.colBox(w * 2 + 0.70, 0.095, d * 2 + 0.70, { at: [0, eave + 0.024, 0] });
  // A stove flue rises from its own hearth, between two roof members.
  const x = -2.79, z = -1.17;
  g.box(1.12, 0.12, 0.96, { ...stone, at: [x, 0.10, z] });
  g.cyl(0.34, 0.28, 0.69, 12, { ...iron, at: [x, 0.55, z], col: true });
  g.cyl(0.145, 0.15, 1.59, 10, { ...iron, at: [x, 1.65, z], col: true });
  g.box(0.70, 2.35, 0.77, { ...stone, at: [x, 3.60, z], layer: T.BRICK, color: 0xa58b72, uvScale: 0.55 });
  g.box(0.94, 0.17, 1.00, { ...stone, at: [x, 4.78, z], bevel: 0.022 });
  g.cyl(0.21, 0.27, 0.48, 12, { ...iron, at: [x, 5.07, z], color: 0x89735c });
  g.torus(0.197, 0.042, 6, 12, { ...iron, at: [x, 5.30, z], rot: [pi / 2, 0, 0] });
}

function weightsBench(g: Geo) {
  g.box(2.65, 0.13, 0.74, { ...oak, at: [-1.44, 0.89, 1.52], col: true });
  for (const x of [-2.59, -0.29]) for (const z of [1.26, 1.77])
    g.box(0.13, 0.80, 0.14, { ...oak, at: [x, 0.46, z], col: true });
  for (let j = 0; j < 4; j++) {
    const x = -2.30 + j * 0.50, r = 0.19 - j * 0.030, h = r * 1.50;
    g.cyl(r * 0.82, r, h, 8, { ...iron, at: [x, 0.96 + h / 2, 1.51] });
    g.torus(r * 0.47, r * 0.12, 6, 12, { ...brass, at: [x, 0.974 + h, 1.51] });
  }
}

function weighOffice(g: Geo) {
  const { halfX: w, halfZ: d } = office;
  foundation(g);
  g.at(0, 0, d, 0, () => wall(g, w * 2, 4, true));
  g.at(0, 0, -d, pi, () => wall(g, w * 2, 4, true));
  g.at(-w, 0, 0, -pi / 2, () => wall(g, d * 2, 2, false));
  g.at(w, 0, -0.82, pi / 2, () => officeBay(g));
  // Door to the weighbridge opens against the inside of the wall.
  const lower = 0.43, upper = 1.91, door = (lower + upper) / 2;
  for (const z of [-d + 0.05, lower - 0.09, upper + 0.06])
    g.box(0.20, 2.72, 0.18, { ...oak, at: [w, 1.41, z], col: true });
  g.box(0.28, 0.36, 1.70, { ...paint, at: [w, 2.51, door], col: true });
  g.box(0.24, 0.20, d * 2 + 0.11, { ...paint, at: [w, 2.73, 0], col: true });
  g.box(1.32, 2.17, 0.10, { ...oak, at: [w - 0.65, 1.15, upper - 0.015], color: 0x788171, col: true });
  for (const y of [0.46, 1.85]) g.box(1.17, 0.085, 0.045, { ...iron, at: [w - 0.65, y, upper - 0.084] });
  g.box(0.36, 0.12, 1.77, { ...stone, at: [w + 0.10, -0.006, door], bevel: 0.017 });
  for (let j = 0; j < 3; j++) {
    const high = -0.045 - j * 0.125;
    g.box(0.38, 0.71 + high, 1.80, { ...stone, at: [w + 0.38 + j * 0.36, (high - 0.71) / 2, door], bevel: 0.019 });
  }
  g.at(w + 0.13, 2.49, door, pi / 2, () => {
    g.box(1.53, 0.27, 0.08, { ...iron, bevel: 0.029 });
    g.push().translate(0, 0, 0.047); pixelText(g, 'WEIGH OFFICE', 0.026, { color: 0xe1d0a8, depth: 0.010 }); g.pop();
  });
  g.at(w + 0.115, 2.00, 0.34, pi / 2, () => wallLantern(g, 0xe8c99a, 0.62));
  weightsBench(g);
  roofAndStove(g);
}

const beamAt = { x: office.x + 2.94, y: office.floor + 1.49, z: office.z - 0.70 };
function beamBed(g: Geo) {
  g.box(1.45, 0.16, 0.69, { ...stone, at: [0, 0.12, 0], bevel: 0.026 });
  g.cyl(0.13, 0.23, 1.14, 10, { ...iron, at: [0, 0.76, 0], col: true });
  for (const z of [-0.14, 0.14]) {
    g.box(0.23, 0.28, 0.10, { ...iron, at: [0, 1.37, z], bevel: 0.025 });
    g.box(0.12, 0.55, 0.07, { ...brass, at: [0.78, 1.55, z] });
  }
  g.box(0.94, 0.07, 0.34, { ...iron, at: [0.39, 1.31, 0] });
  for (let i = -2; i <= 2; i++)
    g.box(i ? 0.12 : 0.18, 0.019, 0.02, { ...iron, at: [0.78, 1.60 + i * 0.063, 0.185] });
  g.cyl(0.080, 0.083, 0.48, 12, { ...brass, at: [0, 1.49, 0], rot: [pi / 2, 0, 0] });
  g.cyl(0.075, 0.099, 0.53, 10, { ...iron, at: [-0.71, 0.34, -0.004] });
}

export function weighbridgeYard(chunks: Chunks) {
  const g = chunks.solid(office.x, office.z);
  g.at(office.x, office.floor, office.z, 0, () => weighOffice(g));
  g.at(beamAt.x, office.floor, beamAt.z, pi / 2, () => beamBed(g));
  const { x, z, width, length } = bridge, y = PARK.base;
  const p = chunks.solid(x, z);
  p.at(x, y, z, 0, () => {
    p.box(width + 0.43, 0.17, length + 0.46, { ...stone, at: [0, -0.095, 0], color: 0x8c8878, bevel: 0.027 });
    p.box(width, 0.11, length, { ...iron, at: [0, -0.047, 0], col: true });
    const count = 16, pitch = length / count;
    for (let i = 0; i < count; i++) {
      const dz = -length / 2 + (i + 0.5) * pitch;
      p.box(width - 0.091, 0.062, pitch - 0.014, { ...oak, at: [0, -0.008, dz], color: i % 3 ? 0x96816a : 0x8b7964 });
      for (const sx of [-1, 1]) p.cyl(0.031, 0.033, 0.015, 8, { ...iron, at: [sx * (width / 2 - 0.16), 0.030, dz] });
    }
    for (const sx of [-1, 1]) {
      p.box(0.10, 0.068, length + 0.07, { ...iron, at: [sx * width / 2, -0.007, 0] });
      for (const sz of [-1, 1]) p.box(0.35, 0.036, 0.33, { ...brass, at: [sx * (width / 2 - 0.13), 0.025, sz * (length / 2 - 0.14)] });
    }
    for (const sz of [-1, 1]) p.box(width + 0.10, 0.065, 0.082, { ...iron, at: [0, -0.007, sz * length / 2] });
  });
}

export function startWeighbridge(game: Game) {
  // Exact pitched roof contact follows the hip ridge and the four eaves.
  const { x, z, floor, halfX, halfZ, plate, ridge, rise, overhang } = office;
  const w = halfX + overhang, d = halfZ + overhang, low = floor + plate - overhang * rise / halfZ, high = floor + plate + rise;
  game.physics.addTrimesh(new Float32Array([x-w,low,z-d, x+w,low,z-d, x+w,low,z+d, x-w,low,z+d, x-ridge/2,high,z, x+ridge/2,high,z]),
    new Uint32Array([3,2,5, 3,5,4, 1,0,4, 1,4,5, 2,1,5, 0,3,4]));
  const frame = new THREE.Group();
  frame.position.set(beamAt.x, beamAt.y, beamAt.z);
  frame.rotation.y = pi / 2;
  const lever = dynMesh(g => {
    g.beam([-0.81, 0, 0], [0.76, 0.065, 0], 0.093, 0.098, brass);
    for (let i = 0; i < 20; i++)
      g.box(0.012, i % 5 ? 0.038 : 0.060, 0.014, { ...iron, at: [-0.22 + i * 0.041, 0.056, 0.056] });
    g.box(0.24, 0.21, 0.17, { ...iron, at: [0.19, 0.041, 0], bevel: 0.020 });
    g.beam([0.63, 0.068, 0], [0.79, 0.12, 0.105], 0.046, 0.031, { ...iron, color: 0xa56e4e });
  });
  const rod = dynMesh(g => {
    g.cyl(0.033, 0.033, 1.04, 8, { ...iron, at: [0, -0.53, 0] });
    g.torus(0.065, 0.021, 6, 12, brass);
  });
  rod.position.x = -0.71;
  frame.add(lever, rod);
  game.scene.add(frame);
  game.addSystem({ update(dt) {
    const p = game.player, near = !game.interior && p.pos.distanceToSquared(frame.position) < 85 * 85;
    frame.visible = near;
    if (!near) return;
    const loaded = !p.mode && p.grounded && Math.abs(p.pos.y - PARK.base) < 0.20
      && Math.abs(p.pos.x - bridge.x) < bridge.width / 2 && Math.abs(p.pos.z - bridge.z) < bridge.length / 2;
    const target = loaded ? 0.165 : -0.089;
    lever.rotation.z += (target - lever.rotation.z) * (1 - Math.exp(-8 * dt));
    rod.position.y = -0.71 * Math.sin(lever.rotation.z);
  } });
}
