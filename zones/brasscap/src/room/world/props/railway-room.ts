import * as THREE from 'three';
import { shade } from '../../chars/build.ts';
import type { MeshBuilder } from '../../chars/build.ts';
import type { Physics } from '../../../cuts/types.ts';

const sides = [-1, 1];
const plank = 0x734b31;
const frame = 0x422e26;
const brass = 0xcc974d;
const gold = 0xf4c06a;
const bulb: [number, number, number] = [6, 3.2, 0.82];
const red = 0x92262a;
const feet = 1.19;
const steps = 8;
const run = 0.34;
const rise = 0.213;

/** The same tread centres for wood and boots. */
function stairs(step: (y: number, z: number) => void) {
  for (const s of sides) for (let i = 0; i < steps; i++)
    step(feet - i * rise, s * (6.25 + (i + 0.5) * run));
}

export function fitRoom(m: MeshBuilder, stage: number) {
  for (const s of sides) {
    for (const e of sides) {
      m.box(e * 1.32, 2.245, s * 6.205, 0.097, 2.15, 0.097, frame);
      for (const y of [2.16, 3.22]) m.box(e * 1.32, y, s * 6.205, 0.14, 0.104, 0.14, brass);
      m.rod([e * 1.32, 2.95, s * 6.205], [e * 1.32, 3.32, s * 5.785], 0.051, 0.051, 4, frame);
      m.rod([e * 0.56, 0.958, s * 6.24], [e * 0.56, -0.68, s * 8.97], 0.093, 0.093, 4, frame);
    }
  }
  stairs((y, z) => m.box(0, y - 0.051, z, 1.28, 0.1, run - 0.012, plank));
  // Tongue-and-groove oak below the glass, with reflected amber at the
  // lamp end. The oil lamp lights the other side of the narrow aisle too.
  for (const s of sides) {
    for (let i = 0; i < 44; i++) {
      const z = (i - 21.5) * 0.228;
      const pool = stage ? Math.max(0, 1 - Math.abs(z + 4.48) / 2, stage >= 2 ? 1 - Math.abs(z - 2.06) / 2 : 0) : 0;
      const gain = (stage ? 1.17 : 0.83) + 0.11 * Math.sin(i * 79.6) + 0.58 * pool;
      m.box(s * 1.323, 1.573, z, 0.038, 0.72, 0.218, shade(0x805736, gain));
    }
    for (const y of [1.242, 1.914]) m.box(s * 1.291, y, 0, 0.057, 0.087, 10.065, 0x5a3b28);
  }
  furnishings(m, stage);
}

function oilLamp(m: MeshBuilder, x: number, y: number, z: number) {
  m.cyl(x, y, y + 0.09, z, 0.089, 0.063, 7, frame);
  m.cyl(x, y + 0.09, y + 0.14, z, 0.068, 0.098, 7, brass, 0.43);
  m.cyl(x, y + 0.14, y + 0.3, z, 0.077, 0.04, 7, bulb);
  m.cyl(x, y + 0.3, y + 0.343, z, 0.051, 0.037, 7, frame);
}

function trunk(m: MeshBuilder, x: number, z: number) {
  m.box(x, 1.387, z, 0.564, 0.378, 0.661, 0x56332a);
  m.box(x, 1.584, z, 0.588, 0.065, 0.681, plank);
  for (const s of sides) m.box(x, 1.412, z + s * 0.234, 0.603, 0.421, 0.046, brass, 0.38);
  m.box(x - 0.298, 1.493, z, 0.058, 0.117, 0.124, gold, 0.52);
}

function bunk(m: MeshBuilder) {
  const z = -3.85;
  for (const s of sides) {
    for (const e of sides) m.box(0.965 + s * 0.292, 1.372, z + e * 0.94, 0.077, 0.364, 0.084, frame);
    m.box(0.966 + s * 0.316, 1.431, z, 0.059, 0.155, 2.046, plank);
  }
  m.box(0.975, 1.537, z, 0.683, 0.136, 1.992, 0xd0b99a);
  m.taper(0.98, 1.598, z - 0.67, 0.604, 0.152, 0.448, 0.8, 0.71, 0xede0ba);
  m.box(0.981, 1.599, z + 0.238, 0.712, 0.104, 1.465, red);
  m.box(0.637, 1.496, z + 0.238, 0.048, 0.235, 1.465, 0x72202a);
  for (const d of [-0.39, -0.32, 0.753, 0.81]) {
    m.box(0.975, 1.652, z + d, 0.715, 0.011, 0.036, 0xe3b276);
    m.box(0.61, 1.521, z + d, 0.013, 0.263, 0.036, 0xc48d51);
  }
  trunk(m, 0.972, -2.435);
  m.box(1.123, 1.965, -4.486, 0.416, 0.077, 0.459, plank);
  oilLamp(m, 1.088, 2.004, -4.486);
}

function workshop(m: MeshBuilder) {
  for (const e of sides) {
    for (const s of sides) m.box(0.977 + 0.259 * e, 1.579, 3.306 + 1.24 * s, 0.093, 0.794, 0.118, frame);
    m.box(0.983 + e * 0.169, 2.001, 3.306, 0.33, 0.105, 2.866, shade(plank, 1.54 + e * 0.18));
  }
  m.box(0.703, 1.909, 3.306, 0.1, 0.103, 2.72, plank);
  trunk(m, 0.987, 3.819);
  m.box(1, 1.407, 2.777, 0.48, 0.414, 0.91, plank);
  for (const z of [2.465, 3.086]) m.box(1, 1.408, z, 0.521, 0.446, 0.081, frame);
  // Pegboard sits inside the frame. Removing it reveals the original glass.
  m.box(1.238, 2.604, 3.41, 0.082, 0.982, 2.464, 0x4d342b);
  for (const s of sides) m.box(1.184, 2.605 + 0.48 * s, 3.41, 0.055, 0.064, 2.505, plank);
  for (const z of [2.56, 2.88, 3.21]) {
    m.box(1.131, 2.684, z, 0.057, 0.5, 0.051, 0xbd803e);
    m.box(1.131, 2.926, z, 0.092, 0.104, z === 3.21 ? 0.302 : 0.224, 0xb7aa90, 0.42);
    m.box(1.093, 2.511, z, 0.046, 0.183, 0.062, 0x80312a);
  }
  for (let i = 0; i < 5; i++) {
    const z = 3.456 + i * 0.213;
    m.box(1.129, 2.422, z, 0.056, 0.288 + 0.036 * i, 0.042, 0x969299, 0.55);
    for (const e of sides) m.box(1.127, 2.589 + 0.018 * i, z + e * 0.047, 0.053, 0.082, 0.042, 0xc1b6a2, 0.54);
  }
  m.push().translate(1.134, 2.9, 3.981).rotate(0.13, 0, 0);
  m.box(0, 0, 0, 0.049, 0.135, 0.831, 0xaaa39b, 0.47);
  for (let i = 0; i < 9; i++) {
    m.push().translate(0, -0.074, -0.321 + i * 0.086).rotate(Math.PI / 4, 0, 0);
    m.box(0, 0, 0, 0.038, 0.054, 0.054, 0xb7aa90, 0.46).pop();
  }
  m.box(0, 0, -0.42, 0.081, 0.202, 0.122, brass).pop();
  oilLamp(m, 0.846, 2.054, 2.064);
}

function parlour(m: MeshBuilder) {
  const olive = 0x525124;
  m.box(0.974, 1.498, -0.15, 0.721, 0.209, 1.942, 0x38341f);
  for (const e of sides) {
    for (const s of sides) m.box(0.974 + e * 0.252, 1.303, -0.15 + s * 0.814, 0.084, 0.221, 0.094, frame);
    m.taper(0.926, 1.584, -0.15 + 0.419 * e, 0.655, 0.128, 0.822, 0.897, 0.952, 0x66632e);
    m.box(0.974, 1.693, -0.15 + e * 0.916, 0.701, 0.367, 0.145, olive);
    m.rod([0.616, 1.851, -0.15 + e * 0.916], [1.242, 1.851, -0.15 + e * 0.916], 0.116, 0.092, 7, 0x666831);
  }
  m.taper(1.205, 1.606, -0.15, 0.224, 0.591, 1.953, 0.74, 0.938, olive);
  for (let i = 0; i < 7; i++) {
    m.push().translate(1.096, 1.985, -0.909 + i * 0.249).rotate(Math.PI / 4, 0, 0);
    m.box(0, 0, 0, 0.049, 0.166, 0.166, 0x656534);
    m.box(-0.03, 0, 0, 0.021, 0.036, 0.036, brass).pop();
  }
  // A low Persian runner and the side table, set fully out of the aisle.
  m.box(-0.119, 1.199, -0.22, 1.574, 0.018, 3.281, red);
  for (const s of sides) {
    m.box(-0.119 + 0.71 * s, 1.211, -0.22, 0.044, 0.008, 3.165, gold);
    m.box(-0.119, 1.211, -0.22 + s * 1.564, 1.432, 0.008, 0.038, gold);
  }
  for (let i = -1; i <= 1; i++) {
    m.push().translate(-0.119, 1.216, -0.22 + i * 0.918).rotate(0, Math.PI / 4, 0);
    for (const [size, col] of [[0.593, gold], [0.478, 0x562232], [0.22, 0xdfaa5a]])
      m.box(0, (0.6 - size) * 0.02, 0, size, 0.007, size, col);
    m.pop();
  }
  for (const [y, r, h] of [[1.19, 0.193, 0.061], [1.251, 0.065, 0.511], [1.762, 0.314, 0.062]])
    m.cyl(-1.037, y, y + h, 0.395, r, r, 10, plank);
  for (let i = 0; i < 3; i++) {
    m.push().translate(-1.065, 1.863 + 0.071 * i, 0.399).rotate(0, i * 0.28, 0);
    m.box(0, 0, 0, 0.222, 0.066, 0.303, [red, 0x224b49, frame][i]);
    m.box(0.007, 0, 0, 0.216, 0.041, 0.289, 0xe4c899).pop();
  }
}

function home(m: MeshBuilder) {
  for (const z of [-2.79, 0, 2.79]) {
    m.cyl(0.446, 3.609, 3.82, z, 0.022, 0.022, 5, frame);
    m.cyl(0.446, 3.491, 3.64, z, 0.217, 0.069, 9, brass, 0.41);
    m.cyl(0.446, 3.406, 3.494, z, 0.118, 0.174, 9, [3.36, 1.89, 0.558]);
  }
  m.box(1.218, 2.642, -0.15, 0.089, 0.904, 1.672, brass, 0.51);
  m.box(1.162, 2.642, -0.15, 0.033, 0.814, 1.584, frame);
  m.box(1.139, 2.642, -0.15, 0.021, 0.732, 1.488, 0xe18b64);
  m.rod([1.127, 2.701, 0.125], [1.117, 2.701, 0.125], 0.126, 0.126, 10, 0xffe39b);
  for (const [z, y, w, h, col] of [[-0.15, 2.403, 1.486, 0.251, 0x864050], [-0.58, 2.56, 0.42, 0.253, 0x9e4e4a],
    [-0.312, 2.57, 0.116, 0.163, 0x87404b], [0.369, 2.541, 0.378, 0.123, 0xa04f4d], [-0.15, 2.348, 1.483, 0.136, 0x472c42]])
    m.box(1.1 - 0.1 * (2.6 - y), y, z, 0.011, h, w, col);
}

function furnishings(m: MeshBuilder, stage: number) {
  if (stage >= 1) bunk(m);
  if (stage >= 2) workshop(m);
  if (stage >= 3) parlour(m);
  if (stage >= 4) home(m);
}

type Location = { x: number; y: number; z: number; yaw: number };

/** Built before saved feet are placed. The parked car is absent while it
 * travels, including its steps and the solids of its furniture. */
export function roomSolids(ph: Physics, f: Location) {
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), f.yaw);
  const origin = new THREE.Vector3(f.x, f.y, f.z);
  const parts: { box: ReturnType<Physics['addBox']>; stage: number }[] = [];
  function solid(x: number, y: number, z: number, w: number, h: number, l: number, stage = 0) {
    const box = ph.addBox(new THREE.Vector3(x, y, z).applyQuaternion(q).add(origin), new THREE.Vector3(w / 2, h / 2, l / 2), q);
    parts.push({ box, stage });
  }
  solid(0, 0.29, 0, 2.72, 1.8, 12.52);
  solid(0, 3.477, 0, 3.05, 0.28, 10.2);
  solid(0, 3.802, 0, 1.65, 0.416, 10.2);
  for (const s of sides) {
    solid(s * 1.412, 2.24, 0, 0.17, 2.22, 10.2);
    solid(0, 3.349, s * 5.72, 2.97, 0.16, 1.24);
    for (const e of sides) {
      solid(e * 1.031, 2.24, s * 5.055, 0.86, 2.2, 0.121);
      solid(e * 0.989, 1.665, s * 6.211, 0.763, 0.95, 0.085);
    }
  }
  stairs((y, z) => solid(0, y - 0.296, z, 1.28, 0.592, run + 0.008));
  solid(0.974, 1.449, -3.475, 0.739, 0.52, 2.86, 1);
  solid(0.989, 1.62, 3.306, 0.692, 0.86, 2.866, 2);
  solid(0.961, 1.62, -0.15, 0.72, 0.86, 2.04, 3);
  solid(-1.059, 1.52, 0.393, 0.524, 0.66, 0.65, 3);
  let shown = -2;
  return (stage: number) => {
    if (stage === shown) return;
    shown = stage;
    for (const part of parts) part.box.setEnabled(stage >= part.stage);
  };
}
