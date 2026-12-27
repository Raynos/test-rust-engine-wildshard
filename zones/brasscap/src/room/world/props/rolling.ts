// Rolling stock of the Brasscap & Sorrow: a brass-bound 4-4-0, her tender,
// and the cars she drags round the loop. Local frame: +z is forward along
// the track, y is up from the top of the rail, x is to the right.
import * as THREE from 'three';
import { MeshBuilder, shade } from '../../chars/build.ts';
import type { Col, Ring } from '../../chars/build.ts';
import { hash1 } from '../../core/noise.ts';
import { makeLit } from '../../render/lit.ts';
import { coachBody, furnishCoach } from './rolling-coach.ts';
import { plank, strip } from './rolling-finish.ts';
import { movingParts } from './rolling-batch.ts';
import { cabInterior } from './rolling-cab.ts';
import { brakeWheel, coupler, drawGear, markAxle, markDoor } from './rolling-motion.ts';
import type { BrakeWheel } from './rolling-motion.ts';

export type VehicleKind = 'loco' | 'tender' | 'boxcar' | 'flatcar' | 'coach' | 'caboose';

export interface Deck {
  /** Height of the walking surface above the rail. */
  y: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** How the surface falls away from the middle, where it does: [metres out, height over `y`], from the middle outward. */
  falls?: readonly (readonly [number, number])[];
}

/** Height of a deck's surface over its `y`, `x` metres out from the middle: 0, or less down the pitch of a roof. */
export function pitchAt(d: { falls?: Deck['falls'] }, x: number): number {
  const f = d.falls;
  if (!f) return 0;
  const a = Math.abs(x);
  for (let i = 1; i < f.length; i++) {
    const [x0, y0] = f[i - 1]!, [x1, y1] = f[i]!;
    if (a <= x1) return a <= x0 ? y0 : y0 + ((y1 - y0) * (a - x0)) / (x1 - x0);
  }
  return f[f.length - 1]![1];
}

export interface VehicleModel {
  kind: VehicleKind;
  mesh: THREE.Mesh;
  /** Coupler face to coupler face. */
  length: number;
  /** Solid boxes: centre and half extents. */
  boxes: { c: [number, number, number]; h: [number, number, number] }[];
  /** Solid roofs that are not flat: half the outline from the middle out (x, y), its underside, and its middle and half its length along the car. */
  roofs?: { half: readonly (readonly [number, number])[]; y0: number; z?: number; hz: number }[];
  /** Where feet can stand, highest first. */
  decks: Deck[];
  /** Where a hop aboard lands. */
  board: [number, number, number];
  /** Parts that turn or slide (drivers and rods); empty for cars. */
  drivers: { mesh: THREE.Object3D; r: number }[];
  rods: THREE.Object3D[];
  gear?: () => void;
  running: ReturnType<typeof drawGear>;
  /** Rotate about local Y. The rim socket follows it without an extra draw. */
  brakeWheel?: BrakeWheel;
  fittings?: ReturnType<typeof cabInterior>;
  coach?: ReturnType<typeof furnishCoach>;
  /** Crank radius of the rods. */
  crank: number;
  /** Local points of interest. */
  stack?: [number, number, number];
  whistle?: [number, number, number];
  lamp?: [number, number, number];
  cab?: [number, number, number];
}

const IRON: Col = 0x23272d;
const IRON_LT: Col = 0x3a3f47;
const BRASS: Col = 0xb8893a;
const RED: Col = 0x8a2a20;
const RED_DK: Col = 0x5e1c17;
const TIMBER: Col = 0x6a4a32;
const GLASS_LIT: Col = [3.2, 1.9, 0.7];
const GLASS_DARK: Col = 0x222a33;

let mat: THREE.ShaderMaterial | null = null;
export function rollingMaterial(): THREE.ShaderMaterial {
  if (!mat) {
    mat = makeLit({ rim: 0.35, lens: true });
    mat.uniforms.uTint!.value.setScalar(0.82);
  }
  return mat;
}

/** A round section lofted along z. */
function tubeZ(m: MeshBuilder, x: number, y: number, pts: [z: number, r: number, col?: Col, gloss?: number][], sides = 10, capStart = true, capEnd = true): void {
  m.push().rotate(Math.PI / 2, 0, 0);
  const rings: Ring[] = pts.map(([z, r, col, gloss]) => ({ p: [x, z, -y], rx: r, rz: r, col, gloss }));
  m.loft(rings, sides, capStart, capEnd, Math.PI / sides);
  m.pop();
}

/** A wheel on the x axis: tyre, web, hub. */
function wheel(m: MeshBuilder, x: number, y: number, z: number, r: number, col: Col, spokes = 0): void {
  const side = Math.sign(x) || 1;
  m.push().translate(x, y, z).rotate(0, 0, -Math.PI / 2);
  // The spoked wheels have an open web. A solid disc would hide the crank.
  if (spokes) {
    for (let i = 0; i < 16; i++) {
      m.push().rotate(0, Math.PI * i / 8, 0);
      m.box(r - 0.043, 0, 0, 0.086, 0.137, 0.315, IRON_LT, 0.63);
      m.box(r - 0.096, side * 0.024, 0, 0.038, 0.135, 0.301, col, 0.32);
      m.pop();
    }
  } else {
    m.cyl(0, -0.07, 0.07, 0, r, r, 10, IRON_LT, 0.6);
    m.cyl(0, -0.07 * side - 0.02, -0.07 * side + 0.02, 0, r + 0.05, r + 0.05, 10, IRON, 0.3);
  }
  if (spokes) {
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * Math.PI * 2;
      m.rod([0, 0.03, 0], [Math.cos(a) * (r - 0.05), 0.03, Math.sin(a) * (r - 0.05)], 0.05, 0.035, 4, col, 0.2);
    }
    m.cyl(0, -0.102, 0.102, 0, r * 0.22, r * 0.2, 8, col, 0.3);
    m.cyl(0, side * 0.109 - 0.017, side * 0.109 + 0.017, 0, 0.102, 0.102, 8, BRASS, 0.6);
    // counterweight
    m.push().rotate(0, 2.2, 0);
    m.box(r * 0.62, 0.03, 0, r * 0.34, 0.09, r * 0.9, col, 0.2);
    m.pop();
  } else {
    m.cyl(0, -0.03, 0.09, 0, r * 0.82, r * 0.3, 10, col, 0.2);
  }
  m.pop();
}

/** A four-wheel truck under a car. */
function truck(m: MeshBuilder, z: number, r = 0.42, col: Col = IRON): void {
  for (const dz of [-0.82, 0.82]) {
    const start = m.count;
    for (const sx of [-1, 1]) {
      wheel(m, sx * 0.72, r, z + dz, r, IRON);
      m.box(sx * 0.804, r + 0.23, z + dz, 0.028, 0.114, 0.061, 0xa88861, 0.38);
    }
    markAxle(m, start, z + dz, r);
    m.rod([-0.72, r, z + dz], [0.72, r, z + dz], 0.06, 0.06, 5, IRON, 0.2);
  }
  for (const sx of [-1, 1]) {
    m.box(sx * 0.9, r + 0.06, z, 0.12, 0.3, 2.3, col, 0.1);
    m.box(sx * 0.9, r + 0.28, z, 0.16, 0.14, 0.9, col, 0.1);
  }
  m.box(0, r + 0.3, z, 1.9, 0.2, 0.36, col, 0.1);
}

/** A lantern: body, glowing glass. */
function lantern(m: MeshBuilder, x: number, y: number, z: number, s = 1): void {
  m.box(x, y, z, 0.22 * s, 0.3 * s, 0.22 * s, GLASS_LIT, 0);
  m.box(x, y + 0.19 * s, z, 0.28 * s, 0.07 * s, 0.28 * s, IRON, 0.3);
  m.box(x, y - 0.18 * s, z, 0.26 * s, 0.06 * s, 0.26 * s, IRON, 0.3);
}

function finish(m: MeshBuilder, v: Omit<VehicleModel, 'mesh' | 'drivers' | 'rods' | 'crank' | 'running'> & Partial<VehicleModel>): VehicleModel {
  const mesh = new THREE.Mesh(m.geometry(), rollingMaterial());
  mesh.frustumCulled = false;
  if (v.brakeWheel) mesh.add(v.brakeWheel);
  return { drivers: [], rods: [], crank: 0, ...v, mesh, running: drawGear(m, mesh.geometry) };
}

// ====================================================================== locomotive

export function buildLoco(): VehicleModel {
  const m = new MeshBuilder();
  const BY = 2.3; // boiler centre
  const BR = 0.92;
  // ---- frame and running gear that does not move
  m.box(0, 1.02, 1.3, 1.5, 0.22, 8.6, IRON, 0.1);
  for (const sx of [-1, 1]) m.box(sx * 1.2, 1.5, 1.6, 0.5, 0.07, 5.6, IRON_LT, 0.3); // running boards
  // leading truck
  const pilotAxles = [3.55, 4.75];
  m.box(0, 0.62, 4.15, 1.7, 0.16, 1.9, IRON, 0.1);
  // cylinders and steam chests
  for (const sx of [-1, 1]) {
    tubeZ(m, sx * 1.22, 0.86, [[3.5, 0.36, IRON_LT, 0.5], [4.8, 0.36, IRON_LT, 0.5]], 8);
    tubeZ(m, sx * 1.22, 0.86, [[3.44, 0.39, BRASS, 0.55], [3.5, 0.39, BRASS, 0.55]], 8);
    tubeZ(m, sx * 1.22, 0.86, [[4.8, 0.39, BRASS, 0.55], [4.86, 0.39, BRASS, 0.55]], 8);
    m.box(sx * 1.2, 1.36, 4.15, 0.5, 0.3, 1.0, IRON, 0.3);
    // crosshead guide
    for (const y of [0.699, 1.021]) m.box(sx * 1.121, y, 2.92, 0.114, 0.053, 1.25, IRON_LT, 0.6);
    m.cyl(sx * 1.45, 0.57, 0.83, 4.3, 0.06, 0.042, 6, BRASS, 0.62);
  }
  // ---- boiler: firebox, barrel, smokebox, with brass bands
  tubeZ(
    m,
    0,
    BY,
    [
      [-0.7, BR + 0.1, IRON, 0.5],
      [0.3, BR + 0.1, IRON, 0.5],
      [0.5, BR, IRON, 0.55],
      [4.0, BR, IRON, 0.55],
      [4.05, BR + 0.06, 0x16191d, 0.3],
      [5.05, BR + 0.06, 0x16191d, 0.3],
    ],
    12,
  );
  for (const bz of [0.55, 1.5, 2.45, 3.4]) tubeZ(m, 0, BY, [[bz - 0.04, BR + 0.022, BRASS, 0.55], [bz + 0.04, BR + 0.022, BRASS, 0.55]], 12, false, false);
  // smokebox door
  tubeZ(m, 0, BY, [[5.05, BR * 0.84, 0x1c2025, 0.4], [5.16, BR * 0.6, 0x1c2025, 0.4]], 12);
  tubeZ(m, 0, BY, [[5.16, 0.1, BRASS, 0.55], [5.24, 0.07, BRASS, 0.55]], 6);
  // firebox sides down to the frame
  m.box(0, 1.6, -0.2, 1.7, 1.0, 1.1, IRON, 0.3);
  // ---- stack: straight pipe, then the diamond
  m.cyl(0, BY + BR - 0.05, BY + BR + 0.75, 4.55, 0.26, 0.24, 10, 0x16191d, 0.3);
  m.cyl(0, BY + BR + 0.75, BY + BR + 1.3, 4.55, 0.25, 0.62, 10, 0x16191d, 0.3);
  m.cyl(0, BY + BR + 1.3, BY + BR + 1.62, 4.55, 0.62, 0.42, 10, 0x16191d, 0.3);
  m.cyl(0, BY + BR + 1.62, BY + BR + 1.7, 4.55, 0.46, 0.46, 10, BRASS, 0.55);
  m.cyl(0, BY + BR - 0.06, BY + BR + 0.06, 4.55, 0.36, 0.3, 10, BRASS, 0.55);
  // ---- domes and bell
  const dome = (z: number, r: number, h: number, col: Col, gl: number) => {
    m.cyl(0, BY + BR - 0.1, BY + BR + h, z, r, r, 10, col, gl);
    m.cyl(0, BY + BR + h, BY + BR + h + r * 0.55, z, r, r * 0.45, 10, col, gl);
    m.cyl(0, BY + BR - 0.12, BY + BR + 0.02, z, r + 0.07, r + 0.03, 10, col, gl);
  };
  dome(1.2, 0.4, 0.5, BRASS, 0.55);
  dome(3.0, 0.3, 0.3, IRON, 0.5);
  m.cyl(0, BY + BR + 0.44, BY + BR + 0.85, 3, 0.135, 0.107, 8, IRON_LT, 0.5);
  m.cyl(0, BY + BR + 0.85, BY + BR + 0.95, 3.0, 0.2, 0.16, 8, BRASS, 0.55);
  // bell on its yoke
  for (const sx of [-1, 1]) m.box(sx * 0.2, BY + BR + 0.3, 2.15, 0.05, 0.62, 0.07, BRASS, 0.55);
  m.box(0, BY + BR + 0.6, 2.15, 0.46, 0.05, 0.07, BRASS, 0.55);
  m.cyl(0, BY + BR + 0.2, BY + BR + 0.52, 2.15, 0.2, 0.08, 8, BRASS, 0.55);
  // whistle
  m.cyl(0.3, BY + BR - 0.13, BY + BR + 0.55, 0.45, 0.05, 0.05, 6, BRASS, 0.55);
  // hand rails
  for (const sx of [-1, 1]) m.rod([sx * 0.98, BY + 0.5, 0.4], [sx * 0.98, BY + 0.5, 4.9], 0.025, 0.025, 4, BRASS, 0.55);
  // ---- headlamp: a great box lamp on a bracket
  m.box(0, BY + BR + 0.16, 5.1, 0.5, 0.08, 0.7, IRON, 0.3);
  m.box(0, BY + BR + 0.6, 5.12, 0.62, 0.78, 0.6, RED_DK, 0.3);
  m.box(0, BY + BR + 1.02, 5.12, 0.7, 0.07, 0.7, BRASS, 0.55);
  m.cyl(0, BY + BR + 1.05, BY + BR + 1.25, 5.12, 0.1, 0.06, 6, BRASS, 0.55);
  m.push().translate(0, BY + BR + 0.6, 5.43).rotate(Math.PI / 2, 0, 0);
  m.cyl(0, 0.046, 0.071, 0, 0.27, 0.27, 12, [7, 5.2, 2.6], 0);
  m.cyl(0, -0.03, 0.045, 0, 0.31, 0.31, 10, BRASS, 0.55);
  m.pop();
  // ---- pilot (cowcatcher)
  m.box(0, 0.98, 5.42, 2.6, 0.26, 0.3, RED, 0.2);
  const NB = 9;
  for (let i = 0; i < NB; i++) {
    const u = (i / (NB - 1)) * 2 - 1;
    m.rod([u * 1.25, 0.9, 5.5], [u * 0.16, 0.16, 6.75 - Math.abs(u) * 0.15], 0.05, 0.05, 4, RED, 0.2);
  }
  m.rod([-1.25, 0.9, 5.5], [0, 0.14, 6.78], 0.07, 0.07, 4, RED_DK, 0.2);
  m.rod([1.25, 0.9, 5.5], [0, 0.14, 6.78], 0.07, 0.07, 4, RED_DK, 0.2);
  m.rod([-1.3, 0.2, 5.6], [0, 0.14, 6.8], 0.06, 0.06, 4, RED_DK, 0.2);
  m.rod([1.3, 0.2, 5.6], [0, 0.14, 6.8], 0.06, 0.06, 4, RED_DK, 0.2);
  coupler(m, 5.5, 1, 0.6);
  // flag staffs
  for (const sx of [-1, 1]) m.rod([sx * 1.2, 1.1, 5.4], [sx * 1.2, 1.9, 5.4], 0.02, 0.02, 4, BRASS, 0.55);
  // ---- cab: pine green and dark oak, open at the back
  const cabPaint = 0x1b322b;
  const CZ0 = -2.75;
  const CZ1 = -0.7;
  const cw = 2.86;
  for (const sx of [-1, 1]) {
    // side wall with a window let in
    m.box((sx * cw) / 2, 1.9, (CZ0 + CZ1) / 2, 0.08, 0.9, CZ1 - CZ0, cabPaint, 0.18);
    m.box((sx * cw) / 2, 3.42, (CZ0 + CZ1) / 2, 0.08, 0.36, CZ1 - CZ0, cabPaint, 0.18);
    m.box((sx * cw) / 2, 2.8, CZ0 + 0.16, 0.08, 0.9, 0.32, cabPaint, 0.18);
    m.box((sx * cw) / 2, 2.8, CZ1 - 0.16, 0.08, 0.9, 0.32, cabPaint, 0.18);
    m.box((sx * cw) / 2, 2.8, (CZ0 + CZ1) / 2, 0.08, 0.9, 0.1, 0x372b21, 0.25);
    m.box(sx * (cw / 2 + 0.03), 2.33, (CZ0 + CZ1) / 2, 0.05, 0.07, CZ1 - CZ0 - 0.2, BRASS, 0.55);
    m.box(sx * (cw / 2 + 0.03), 3.27, (CZ0 + CZ1) / 2, 0.05, 0.05, CZ1 - CZ0 - 0.2, BRASS, 0.55);
    m.box(sx * (cw / 2 + 0.035), 1.9, (CZ0 + CZ1) / 2, 0.03, 0.42, 1.2, BRASS, 0.55);
    // step
    m.box(sx * 1.25, 0.5, CZ0 + 0.3, 0.4, 0.05, 0.5, IRON, 0.2);
    m.box(sx * 1.25, 0.95, CZ0 + 0.3, 0.4, 0.05, 0.5, IRON, 0.2);
  }
  // front wall round the firebox with two spectacle windows
  m.box(0, 3.3, CZ1, cw, 0.6, 0.08, cabPaint, 0.18);
  for (const sx of [-1, 1]) {
    m.box(sx * 1.2, 2.4, CZ1, 0.46, 1.9, 0.08, cabPaint, 0.18);
    m.box(sx * 1.2, 2.86, CZ1 + 0.05, 0.3, 0.5, 0.03, GLASS_LIT, 0);
  }
  m.box(0, 1.474, (CZ0 + CZ1) / 2, cw, 0.048, CZ1 - CZ0, 0x211d21);
  for (let i = -5; i <= 5; i++) m.box(i * 0.256, 1.523, (CZ0 + CZ1) / 2, 0.248, 0.054, CZ1 - CZ0, shade(0x493a34, 0.66 + hash1(i + 11) * 0.53));
  // roof: three planes with an overhang, a ventilator on top
  const rz0 = CZ0 - 0.55;
  const rz1 = CZ1 + 0.25;
  const roof: [number, number][] = [
    [-1.62, 3.56],
    [-0.9, 3.84],
    [0, 3.93],
    [0.9, 3.84],
    [1.62, 3.56],
  ];
  for (let i = 0; i < roof.length - 1; i++) {
    const a = roof[i]!;
    const b = roof[i + 1]!;
    m.poly(
      [
        [a[0], a[1], rz0],
        [a[0], a[1], rz1],
        [b[0], b[1], rz1],
        [b[0], b[1], rz0],
      ],
      0x2c2422,
      0.1,
      0,
      true,
    );
  }
  m.box(0, 3.98, (rz0 + rz1) / 2, 0.8, 0.1, 1.0, IRON, 0.2);
  // Arched ceiling ribs and painted waist moulding around the cab.
  for (const z of [-2.73, -1.74, -0.76]) for (const s of [-1, 1]) {
    m.rod([0, 3.886, z], [s * 0.9, 3.804, z], 0.054, 0.054, 5, TIMBER);
    m.rod([s * 0.9, 3.804, z], [s * 1.424, 3.56, z], 0.054, 0.054, 5, TIMBER);
  }
  for (const s of [-1, 1]) {
    m.box(s * 1.473, 1.9, -1.725, 0.02, 0.35, 1.12, RED_DK);
    m.box(s * 1.454, 3.492, -1.725, 0.082, 0.055, 2.04, BRASS, 0.5);
  }
  lantern(m, cw / 2 + 0.16, 3.0, CZ0 + 0.1, 0.8);
  coupler(m, CZ0 - 0.1, -1, 0.75);

  const v = finish(m, {
    kind: 'loco',
    length: 9.8,
    boxes: [
      { c: [0, 1.775, 2.1], h: [0.95, 0.625, 2.9] },
      { c: [0, 0.75, 5.9], h: [1.0, 0.6, 0.8] },
      // the cab is hollow: floor, roof, sides and the front sheet either side of the boiler
      { c: [0, 1.4, -1.9], h: [1.43, 0.15, 1.5] },
      { c: [1.43, 2.5, -1.75], h: [0.06, 1.22, 1.05] },
      { c: [-1.43, 2.5, -1.75], h: [0.06, 1.22, 1.05] },
      { c: [0, 2.6, -0.76], h: [1.43, 1.25, 0.08] },
    ],
    // (as round as the boiler and as pitched as the cab's roof are drawn)
    roofs: [
      { half: [[0, 3.22], [0.45, 3.08], [0.75, 2.82], [0.95, 2.4]], y0: 2.3, z: 2.1, hz: 2.9 },
      { half: [[0, 3.94], [0.92, 3.84], [1.55, 3.6]], y0: 3.52, z: -1.9, hz: 1.4 },
    ],
    decks: [{ y: 3.95, minX: -1.3, maxX: 1.3, minZ: -3.2, maxZ: -0.5, falls: [[0, 0], [0.92, -0.1], [1.55, -0.34]] }],
    // the footplate between cab and tender: the only way in is past the tender's shoulder
    board: [0, 1.6, -3.75],
    stack: [0, BY + BR + 1.75, 4.55],
    whistle: [0.3, BY + BR + 0.55, 0.45],
    lamp: [0, BY + BR + 0.6, 5.5],
    cab: [0, 1.55, -1.7],
  });
  // ---- the drivers: two coupled axles, spoked, turning
  const DR = 0.84;
  const parts: { shape: MeshBuilder; node: THREE.Object3D }[] = [];
  for (const z of [0.25, 2.15]) {
    const w = new MeshBuilder();
    for (const sx of [-1, 1]) wheel(w, sx * 0.72, 0, 0, DR, RED, 10);
    w.rod([-0.72, 0, 0], [0.72, 0, 0], 0.08, 0.08, 6, IRON, 0.2);
    // crank pins, quartered left to right
    w.rod([0.84, DR * 0.42, 0], [0.98, DR * 0.42, 0], 0.06, 0.06, 6, IRON_LT, 0.7);
    w.rod([-0.98, 0, DR * 0.42], [-0.84, 0, DR * 0.42], 0.06, 0.06, 6, IRON_LT, 0.7);
    const mesh = new THREE.Object3D();
    mesh.position.set(0, DR, z);
    parts.push({ shape: w, node: mesh });
    v.drivers.push({ mesh, r: DR });
  }
  v.fittings = cabInterior(rollingMaterial());
  v.mesh.add(v.fittings.face);
  for (const z of pilotAxles) {
    const shape = new MeshBuilder();
    for (const s of [-1, 1]) {
      wheel(shape, s * 0.72, 0, 0, 0.38, RED);
      shape.box(s * 0.81, 0.116, 0, 0.033, 0.16, 0.065, BRASS);
    }
    shape.rod([-0.72, 0, 0], [0.72, 0, 0], 0.06, 0.06, 5, IRON);
    const node = new THREE.Object3D();
    node.position.set(0, 0.38, z);
    parts.push({ shape, node });
  }
  const pistons: { link: THREE.Object3D; slider: THREE.Object3D }[] = [];
  const reach = 0.967;
  for (const sx of [1, -1]) {
    const r = new MeshBuilder();
    r.box(0, 0, 0.95, 0.07, 0.14, 2.2, IRON_LT, 0.8);
    r.box(0, 0, 0, 0.09, 0.22, 0.22, BRASS, 0.55);
    r.box(0, 0, 1.9, 0.09, 0.22, 0.22, BRASS, 0.55);
    const link = new THREE.Object3D();
    const slider = new THREE.Object3D();
    const arm = new MeshBuilder().box(0, 0, reach / 2, 0.076, 0.104, reach, 0x988a76, 0.69);
    arm.box(0, 0, 0, 0.118, 0.158, 0.18, BRASS, 0.55);
    const piston = new MeshBuilder().box(0, 0, 0, 0.236, 0.221, 0.242, IRON_LT, 0.54);
    piston.box(0, 0, 0.477, 0.073, 0.081, 0.946, 0xbba69a, 0.71);
    parts.push({ shape: arm, node: link }, { shape: piston, node: slider });
    pistons.push({ link, slider });
    const mesh = new THREE.Object3D();
    mesh.position.x = sx * 0.93;
    parts.push({ shape: r, node: mesh });
    v.rods.push(mesh);
  }
  const gear = movingParts(parts, rollingMaterial());
  gear.mesh.name = 'Running gear';
  for (const { link, slider } of pistons) gear.mesh.add(link, slider);
  v.mesh.add(gear.mesh);
  v.gear = () => {
    for (let i = 2; i < 4; i++) parts[i].node.rotation.x = v.drivers[0].mesh.rotation.x * DR / 0.38;
    for (let i = 0; i < 2; i++) {
      const pin = v.rods[i].position;
      const { link, slider } = pistons[i];
      // A fixed-length rod pivots at the leading pin. Its other end is
      // constrained to the cylinder axis, not carried round with the pin.
      const angle = Math.asin((pin.y - 0.86) / reach);
      const sign = i ? -1 : 1;
      link.position.set(sign * 1.023, pin.y, pin.z + 1.9);
      link.rotation.x = angle;
      slider.position.set(sign * 1.12, 0.86, link.position.z + Math.cos(angle) * reach);
    }
    gear.pose();
  };
  v.crank = DR * 0.42;
  v.rods[0].position.set(0.93, DR + v.crank, 0.25);
  v.rods[1].position.set(-0.93, DR, 0.25 + v.crank);
  v.gear();
  return v;
}

// ====================================================================== tender

export function buildTender(): VehicleModel {
  const m = new MeshBuilder();
  const L = 6.6;
  truck(m, -1.75);
  truck(m, 1.75);
  m.box(0, 1.0, 0, 2.5, 0.2, L - 0.4, IRON, 0.1);
  // The plates form the edge of the fighting deck. Keep the coal up
  // against the soles at y=2.75. Leave the footplate into the cab open.
  const G: Col = 0x31413f;
  const bronze = 0x936b40;
  for (const sx of [-1, 1]) {
    m.box(sx * 1.05, 1.85, -0.2, 0.7, 1.5, L - 1.0, G, 0.4);
    m.box(sx * 1.05, 2.63, -0.2, 0.78, 0.07, L - 0.9, bronze, 0.55);
    for (const edge of [-1, 1]) {
      m.box(sx * 1.411, 1.9 + edge * 0.51, -0.2, 0.028, 0.049, 4.93, bronze, 0.61);
      m.box(sx * 1.411, 1.9, -0.2 + edge * 2.45, 0.028, 1.05, 0.043, bronze, 0.61);
      m.push().translate(sx * 1.432, 1.9 + edge * 0.648, 0).rotate(0, 0, -sx * Math.PI / 2);
      for (let k = 0; k < 9; k++) strip(m, 0, 0, -2.8 + k * 0.65, 0.055, 0.055, 0x948067, IRON, 0.58);
      m.pop();
    }
    m.push().translate(sx * 1.422, 1.9, -0.2).rotate(Math.PI / 4, 0, 0);
    m.box(0, 0, 0, 0.038, 0.58, 0.58, bronze, 0.64);
    m.box(sx * 0.016, 0, 0, 0.033, 0.43, 0.43, RED_DK).pop();
    m.taper(sx * 1.05, 2.66, -0.2, 0.7, 0.17, L - 1.0, 1.25, 1.02, IRON, 0.4);
    m.box(sx * 1.453, 2.744, -0.2, 0.063, 0.086, 5.71, bronze, 0.62);
    m.box(sx * 0.704, 2.709, -0.2, 0.052, 0.089, 5.7, IRON_LT, 0.44);
    for (let i = 0; i < 7; i++) {
      const z = -2.63 + i * 0.81;
      const plate = shade(0x4b4a4c, 0.77 + 0.4 * hash1(i * 3.7 + sx));
      strip(m, sx * 1.079, 2.747, z, 0.677, 0.793, shade(plate, 1 - sx * 0.45), shade(plate, 1 + sx * 0.45), 0.34);
      for (const x of [0.794, 1.352]) strip(m, sx * x, 2.749, z - 0.316, 0.05, 0.05, 0xb8a078, 0x564e44, 0.55);
    }
  }
  m.box(0, 1.85, -2.6, 2.8, 1.5, 1.0, G, 0.4);
  m.box(0, 2.66, -2.6, 1.42, 0.16, 1.06, IRON_LT, 0.46);
  m.cyl(0, 2.74, 2.775, -2.6, 0.365, 0.35, 12, bronze, 0.53);
  m.cyl(0, 2.775, 2.806, -2.6, 0.308, 0.287, 12, IRON, 0.5);
  m.box(0, 2.838, -2.6, 0.238, 0.043, 0.053, bronze, 0.5);
  for (const s of [-1, 1]) {
    m.box(s * 0.097, 2.814, -2.6, 0.046, 0.046, 0.05, bronze, 0.48);
    m.box(s * 0.116, 2.777, -2.91, 0.105, 0.059, 0.144, 0x625341, 0.5);
  }
  m.box(0, 1.3, 0.6, 1.4, 0.4, L - 2.4, G, 0.3);
  m.box(0, 2.095, 0, 1.48, 1.19, 4.21, 0x25222b, 0.16);
  // Broken anthracite. A handful of facets catch sky light across
  // their fracture, the bedding underneath shows in the seams.
  for (let j = 0; j < 15; j++) for (let i = 0; i < 5; i++) {
    const k = j * 5 + i;
    const x = (i - 2) * 0.271 + (hash1(k) - 0.5) * 0.103;
    const z = (j - 7) * 0.273 + (hash1(k + 21) - 0.5) * 0.125;
    const stone = shade(0x43414d, 0.54 + 0.81 * hash1(k + 37));
    const top = m.vert(x + 0.039, 2.72 + hash1(k + 67) * 0.071, z, shade(stone, 1.53), 0.51);
    for (let n = 0; n < 6; n++) {
      const a = n * Math.PI / 3 + k;
      const r = 0.133 + hash1(k * 6 + n) * 0.112;
      m.vert(x + Math.cos(a) * r, 2.681, z + Math.sin(a) * r, shade(stone, n === 3 ? 1.9 : 0.43), 0.38);
      m.tri(top, top + 1 + (n + 1) % 6, top + 1 + n);
    }
  }
  // footplate toward the cab, a tool box, the brake wheel
  m.box(0, 1.52, L / 2 - 0.35, 2.6, 0.08, 0.7, TIMBER, 0);
  m.box(-0.95, 1.8, L / 2 - 0.4, 0.5, 0.45, 0.5, TIMBER, 0);
  coupler(m, L / 2 - 0.2, 1, 0.35);
  coupler(m, -L / 2 + 0.2, -1, 0.35);
  lantern(m, 1.3, 2.3, -L / 2 + 0.05, 0.8);
  return finish(m, {
    kind: 'tender',
    length: L,
    boxes: [
      { c: [0, 1.85, -0.425], h: [1.42, 0.9, L / 2 - 0.575] },
      // the footplate that reaches across to the cab
      { c: [0, 1.3, L / 2 - 0.35], h: [1.3, 0.26, 0.5] },
    ],
    decks: [{ y: 2.75, minX: -1.3, maxX: 1.3, minZ: -L / 2 + 0.2, maxZ: L / 2 - 1.2 }],
    board: [0, 2.8, 0],
  });
}

// ====================================================================== cars

function underframe(m: MeshBuilder, L: number): void {
  truck(m, -L / 2 + 2.0);
  truck(m, L / 2 - 2.0);
  m.box(0, 1.0, 0, 2.7, 0.22, L - 0.5, shade(TIMBER, 0.55), 0);
  for (const sx of [-1, 1]) {
    // truss rods and queen posts
    m.rod([sx * 0.9, 0.95, -L / 2 + 2.6], [sx * 0.9, 0.5, -1.2], 0.025, 0.025, 4, IRON, 0.3);
    m.rod([sx * 0.9, 0.5, -1.2], [sx * 0.9, 0.5, 1.2], 0.025, 0.025, 4, IRON, 0.3);
    m.rod([sx * 0.9, 0.5, 1.2], [sx * 0.9, 0.95, L / 2 - 2.6], 0.025, 0.025, 4, IRON, 0.3);
    m.box(sx * 0.9, 0.7, -1.2, 0.07, 0.42, 0.07, IRON, 0.2);
    m.box(sx * 0.9, 0.7, 1.2, 0.07, 0.42, 0.07, IRON, 0.2);
  }
  coupler(m, L / 2 - 0.25, 1);
  coupler(m, -L / 2 + 0.25, -1);
}

function ladder(m: MeshBuilder, x: number, z: number, y0: number, y1: number, facing: number, brass = false): void {
  for (const dx of [-0.2, 0.2]) {
    if (brass) m.box(x + dx, (y0 + y1) / 2, z, 0.055, y1 - y0, 0.056, 0xc38d44, 0.6);
    else m.rod([x + dx, y0, z], [x + dx, y1, z], 0.022, 0.022, 4, IRON, 0.3);
  }
  for (let y = y0 + 0.2; y < y1; y += 0.36) m.rod([x - 0.2, y, z + facing * 0.02], [x + 0.2, y, z + facing * 0.02], 0.02, 0.02, 4, IRON_LT, 0.4);
}

export function buildBoxcar(color: Col = 0x7a2e22, seed = 1, panels?: MeshBuilder): VehicleModel {
  const m = new MeshBuilder();
  const L = 10.6;
  const W = 2.84;
  const Y0 = 1.11;
  const Y1 = 3.68;
  underframe(m, L);
  // sheathed sides: boards of slightly different weather
  const BL = L - 0.7;
  const N = 26;
  if (panels) m.merge(panels);
  else for (const sx of [-1, 1]) {
    for (let i = 0; i < N; i++) {
      // The platform side has a real cut through the sheathing. The
      // two boards at the jambs stop at the edges of the sliding leaf.
      if (sx > 0 && i >= 11 && i <= 15) continue;
      const a = sx > 0 && i === 16 ? 1.25 : -BL / 2 + i * (BL / N);
      const b = sx > 0 && i === 10 ? -0.85 : -BL / 2 + (i + 1) * (BL / N);
      const t = 0.84 + 0.3 * hash1(seed * 5.3 + i * 1.7 + sx);
      m.box((sx * W) / 2, (Y0 + Y1) / 2, (a + b) / 2, 0.07, Y1 - Y0, b - a - 0.015, shade(color, t), 0.05);
    }
    // the door, on its rail
    m.box(sx * (W / 2 + 0.09), Y1 - 0.08, 0.6, 0.04, 0.07, 4.4, IRON, 0.3);
    const leaf = m.count;
    m.box(sx * (W / 2 + 0.05), (Y0 + Y1) / 2 - 0.05, 0.2, 0.06, Y1 - Y0 - 0.2, 2.1, shade(color, 0.72), 0.05);
    m.box(sx * (W / 2 + 0.09), (Y0 + Y1) / 2, -0.7, 0.03, 0.26, 0.08, IRON_LT, 0.4);
    for (const dz of [-0.75, 1.15]) m.box(sx * (W / 2 + 0.085), (Y0 + Y1) / 2 - 0.05, dz, 0.03, Y1 - Y0 - 0.3, 0.07, shade(color, 0.6), 0.05);
    // Diagonal door battens, roller hangers and a black hasp.
    m.push().translate(sx * 1.528, 2.35, 0.2).rotate(0.7, 0, 0);
    m.box(0, 0, 0, 0.04, 2.81, 0.116, shade(color, 1.47)).pop();
    for (const z of [-0.63, 1.03]) {
      m.box(sx * 1.544, 3.45, z, 0.05, 0.285, 0.1, IRON);
      m.rod([sx * 1.52, 3.61, z], [sx * 1.589, 3.61, z], 0.08, 0.08, 6, IRON_LT, 0.52);
    }
    m.box(sx * 1.56, 2.35, -0.824, 0.055, 0.073, 0.483, IRON);
    m.box(sx * 1.58, 2.272, -0.966, 0.033, 0.152, 0.099, BRASS, 0.46);
    if (sx > 0) {
      markDoor(m, leaf, new THREE.Matrix4().makeTranslation(0.1, 0, 2.35));
      m.box(1.42, 3.57, 0.2, 0.09, 0.08, 2.1, shade(color, 0.55));
      m.box(0, 1.14, 0.2, 2.91, 0.06, 2.1, TIMBER);
    }
    for (const z of [-4.89, -3.05, -1.19, 1.53, 3.21, 4.89]) {
      m.box(sx * 1.477, 2.392, z, 0.085, 2.54, 0.128, shade(color, 0.59));
      for (const y of [1.29, 3.5]) m.box(sx * 1.518, y, z, 0.043, 0.288, 0.146, IRON, 0.36);
    }
    for (const y of [1.18, 3.64]) m.box(sx * 1.46, y, 0, 0.133, 0.11, BL + 0.1, shade(color, 0.46));
    m.box(sx * 1.47, 2.9, -3.959, 0.04, 0.6, 1.39, 0xe2be83);
    m.box(sx * 1.493, 2.9, -3.959, 0.02, 0.47, 1.26, color);
    m.push().translate(sx * 1.508, 2.9, -3.959).rotate(Math.PI / 4, 0, 0);
    m.box(0, 0, 0, 0.022, 0.275, 0.275, 0xf4c975).pop();
  }
  for (const sz of [-1, 1]) {
    // The tender fight looks straight back at this end wall. Let the
    // upright battens cast a dark edge over a field of weathered planks.
    const end = shade(color, seed === 1 ? 0.47 : 0.64);
    const face = sz * (BL / 2 + 0.04);
    m.box(0, (Y0 + Y1) / 2, sz * BL / 2, W, Y1 - Y0, 0.07, shade(end, 0.36));
    m.push().translate(0, (Y0 + Y1) / 2, face).rotate(sz * Math.PI / 2, 0, 0);
    for (let j = 0; j < 10; j++) {
      const board = shade(end, 0.8 + 0.42 * hash1(seed * 17 + j));
      strip(m, (j - 4.5) * W / 10, 0, 0, W / 10 - 0.012, Y1 - Y0, shade(board, 0.7), board);
    }
    m.pop();
    m.poly([[-sz * W / 2, Y1, face], [sz * W / 2, Y1, face], [0, Y1 + 0.3, face]], shade(end, 0.63));
    for (const dx of [-0.9, 0, 0.9]) m.box(dx, (Y0 + Y1) / 2, face, 0.09, Y1 - Y0, 0.05, shade(end, 0.61), 0.05);
    m.box(0, Y1 - 0.061, face, W, 0.122, 0.068, shade(end, 0.44), 0.16);
  }
  ladder(m, W / 2 - 0.45, BL / 2 + 0.09, 1.0, Y1 + 0.3, 1);
  ladder(m, -W / 2 + 0.45, -BL / 2 - 0.09, 1.0, Y1 + 0.3, -1);
  // roof: a shallow pitch, and the running board down the middle
  const peak = Y1 + 0.3;
  const rr: [number, number][] = [
    [-W / 2 - 0.1, Y1 - 0.02],
    [0, peak],
    [W / 2 + 0.1, Y1 - 0.02],
  ];
  for (let i = 0; i < 2; i++) {
    const a = rr[i]!;
    const b = rr[i + 1]!;
    m.poly(
      [
        [a[0], a[1], -BL / 2 - 0.12],
        [a[0], a[1], BL / 2 + 0.12],
        [b[0], b[1], BL / 2 + 0.12],
        [b[0], b[1], -BL / 2 - 0.12],
      ],
      0x3a3230,
      0.1,
      0,
      true,
    );
  }
  // Tin sheets overlap across the crown. Each standing seam turns up
  // into the light and leaves a worn line on the downhill side.
  for (const side of [-1, 1]) {
    m.push().translate(side * 0.78, peak - 0.15, 0).rotate(0, 0, -side * 0.208);
    for (let i = 0; i < 12; i++) {
      const z = (i - 5.5) * (BL / 12);
      const tin = shade(0x494653, 0.86 + hash1(i + seed + side / 2) * 0.24);
      strip(m, 0, 0.019, z, 1.52, BL / 12 - 0.007, shade(tin, 1 - side * 0.32), shade(tin, 1 + side * 0.32), 0.27);
      m.push().translate(0, 0.023, z + 0.398).rotate(0, Math.PI / 2, 0);
      strip(m, 0, 0.003, 0, 0.061, 1.52, IRON, 0x29262d, 0.25);
      strip(m, -0.011, 0.008, 0, 0.016, 1.52, 0x615d62, 0x82796c, 0.51);
      m.pop();
    }
    m.pop();
    m.box(side * 0.298, peak + 0.058, 0, 0.04, 0.056, BL, 0x896239, 0.5);
  }
  m.box(0, peak + 0.053, 0, 0.57, 0.058, BL, 0x37282a);
  for (let i = 0; i < 12; i++) {
    const z = (i - 5.5) * BL / 12;
    m.push().translate(0, peak + 0.088, z);
    plank(m, 0.569, BL / 12 - 0.014, i * 2.9 + seed, 0x77533c);
    for (const sx of [-1, 1]) {
      strip(m, sx * 0.216, 0.003, -0.29, 0.057, 0.057, 0x453635, 0x2b2423, 0.32);
      strip(m, sx * 0.216, 0.005, -0.29, 0.029, 0.03, 0xb0996a, 0x685639, 0.58);
    }
    m.pop();
  }
  // End-mounted instead of a mast in the middle of the jump.
  const brake = brakeWheel(m, -1.01, 2.548, BL / 2 + 0.349);
  return finish(m, {
    kind: 'boxcar',
    brakeWheel: brake,
    length: L,
    // (the roof is as solid as it is drawn: a flat lid at the height of the walk held boots up on the air over its eaves)
    boxes: [{ c: [0, (Y0 + Y1) / 2, 0], h: [W / 2 + 0.02, (Y1 - Y0) / 2, BL / 2] }],
    roofs: [{ half: [[0.29, peak + 0.08], [W / 2 + 0.02, Y1 + 0.03]], y0: Y1 - 0.2, hz: BL / 2 }],
    decks: [{ y: peak + 0.09, minX: -1.25, maxX: 1.25, minZ: -BL / 2, maxZ: BL / 2, falls: [[0.29, 0], [W / 2 + 0.02, Y1 - peak - 0.06]] }],
    board: [0, peak + 0.12, 0],
  });
}

export function buildFlatcar(seed = 1): VehicleModel {
  const m = new MeshBuilder();
  const L = 10.6;
  const W = 2.84;
  underframe(m, L);
  const NP = 22;
  const DL = L - 0.6;
  m.box(0, 1.155, 0, W, 0.077, DL, 0x3b2c2a);
  // the end sills, out to where boots find a footing between the cars
  for (const e of [-1, 1]) m.box(0, 1.125, e * (DL / 2 + 0.18), W - 0.1, 0.14, 0.36, shade(TIMBER, 0.8), 0);
  for (let i = 0; i < NP; i++) {
    m.push().translate(0, 1.204, -DL / 2 + (i + 0.5) * DL / NP).rotate(0, Math.PI / 2, 0);
    plank(m, DL / NP - 0.013, W, seed * 3.3 + i * 1.3, 0x805d42);
    for (const end of [-1, 1]) strip(m, 0, 0.004, end * 1.257, 0.051, 0.051, IRON, IRON_LT, 0.44);
    m.pop();
  }
  for (const sx of [-1, 1]) {
    m.box((sx * W) / 2, 1.08, 0, 0.1, 0.24, DL, shade(TIMBER, 0.7), 0);
    for (let k = 0; k < 5; k++) m.box(sx * (W / 2 + 0.04), 1.3, -DL / 2 + 0.9 + k * ((DL - 1.8) / 4), 0.1, 0.44, 0.12, IRON, 0.2);
  }
  const brake = brakeWheel(m, 0.9, 1.2, DL / 2 - 0.2);
  // freight lashed down: cover in a gunfight
  const boxes: VehicleModel['boxes'] = [{ c: [0, 1.06, 0], h: [W / 2, 0.14, L / 2 + 0.1] }];
  // Low packing cases and half barrels. A short tap must clear each
  // from a standstill, even against the face of the next piece.
  const cargo: [number, number, number, number, number][] = [
    [-0.55, -3.1, 1.1, 0.2, 0.61],
    [0.6, -2.2, 0.9, -0.3, 0.53],
    [-0.4, 1.9, 1.25, 0.1, 0.64],
    [0.7, 3.2, 0.95, 0.5, 0.54],
  ];
  for (const [x, z, s, yaw, h] of cargo) {
    m.push().translate(x, 1.2, z).rotate(0, yaw, 0).scale(1, h / s, 1);
    const wood = shade(0x956e4b, 0.82 + 0.28 * hash1(z + seed));
    m.box(0, s / 2, 0, s, s, s, wood);
    // Saw cuts across both exposed ends and lid. The steel bindings
    // sit over the boards, each with a rubbed edge.
    for (const d of [-1, 1]) {
      strip(m, d * s / 6, s + 0.004, 0, 0.012, s, TIMBER, 0x452f25);
      m.push().translate(0, s / 2, d * (s / 2 + 0.003)).rotate(d * Math.PI / 2, 0, 0);
      for (const e of [-1, 1]) strip(m, e * s / 6, 0, 0, 0.014, s, TIMBER, 0x452f25);
      m.pop();
    }
    for (const e of [-1, 1]) {
      m.push().translate(0, s + 0.011, e * s * 0.33).rotate(0, Math.PI / 2, 0);
      strip(m, 0, 0, 0, 0.073, s, IRON, 0x5b5147, 0.48);
      strip(m, 0.03, 0.003, 0, 0.011, s, 0x947e62, 0x75604d, 0.5);
      m.pop();
      for (const d of [-1, 1]) {
        m.box(e * s * 0.5, s / 2, d * s * 0.33, 0.024, s, 0.068, IRON_LT, 0.44);
        m.box(0, s * (0.5 + d * 0.437), e * s * 0.5, s, s * 0.11, 0.033, TIMBER);
      }
      m.push().translate(0, s / 2, e * (s * 0.5 + 0.019)).rotate(0, 0, e * 0.76);
      m.box(0, 0, 0, 1.26 * s, 0.09 * s, 0.019, TIMBER).pop();
    }
    m.pop();
    boxes.push({ c: [x, 1.2 + h / 2, z], h: [s / 2 + 0.05, h / 2, s / 2 + 0.05] });
  }
  for (const [x, z] of [
    [0.75, 0.2],
    [-0.8, -0.4],
    [0.2, -0.9],
  ] as [number, number][]) {
    m.cyl(x, 1.2, 1.77, z, 0.33, 0.33, 8, 0x735039);
    // The staves close the hoops. No cap discs inside the barrel.
    for (const y of [1.29, 1.62]) {
      m.loft([{ p: [x, y, z], rx: 0.339, rz: 0.339, col: IRON },
        { p: [x, y + 0.059, z], rx: 0.339, rz: 0.339, col: 0x514947, gloss: 0.43 }], 8, false, false);
    }
    for (let i = -1; i <= 1; i++) strip(m, x + i * 0.141, 1.773, z, 0.014, i ? 0.495 : 0.608, 0x31262b, TIMBER);
    m.loft([{ p: [x + 0.086, 1.771, z + 0.093], rx: 0.046, rz: 0.046, col: TIMBER },
      { p: [x + 0.086, 1.788, z + 0.093], rx: 0.039, rz: 0.039, col: 0xa48059 }], 5, false);
    // (a square as wide as the round of it had corners in the air)
    boxes.push({ c: [x, 1.485, z], h: [0.28, 0.285, 0.28] });
  }
  return finish(m, {
    kind: 'flatcar',
    brakeWheel: brake,
    length: L,
    boxes,
    decks: [{ y: 1.21, minX: -1.3, maxX: 1.3, minZ: -DL / 2, maxZ: DL / 2 }],
    board: [0, 1.25, -0.2],
  });
}

export function buildCoach(color: Col = 0x2f4a3a, seed = 1, home = false): VehicleModel {
  const m = new MeshBuilder();
  const L = 12.8;
  const W = 2.9;
  const Y0 = 1.11;
  const Y1 = 3.4;
  underframe(m, L);
  const BL = L - 2.6;
  coachBody(m, color, seed, home);
  const v = finish(m, {
    kind: 'coach',
    length: L,
    boxes: [
      // (the raised middle of the roof ends at its brass rail, and the eaves lie a step below)
      { c: [0, (Y0 + Y1 + 0.6) / 2, 0], h: [1.02, (Y1 + 0.6 - Y0) / 2, BL / 2] },
      { c: [0, (Y0 + Y1 + 0.13) / 2, 0], h: [W / 2 + 0.02, (Y1 + 0.13 - Y0) / 2, BL / 2] },
      { c: [0, 1.06, 0], h: [W / 2 - 0.1, 0.13, L / 2] },
    ],
    decks: [
      { y: Y1 + 0.61, minX: -0.9, maxX: 0.9, minZ: -BL / 2, maxZ: BL / 2 },
      { y: 1.2, minX: -1.3, maxX: 1.3, minZ: BL / 2, maxZ: L / 2 - 0.3 },
      { y: 1.2, minX: -1.3, maxX: 1.3, minZ: -L / 2 + 0.3, maxZ: -BL / 2 },
    ],
    board: [0, 1.24, BL / 2 + 0.6],
  });
  if (!home) v.coach = furnishCoach(v.mesh, rollingMaterial());
  return v;
}

export function buildCaboose(): VehicleModel {
  const m = new MeshBuilder();
  const L = 8.6;
  const W = 2.8;
  const Y0 = 1.11;
  const Y1 = 3.3;
  truck(m, -L / 2 + 1.9);
  truck(m, L / 2 - 1.9);
  m.box(0, 1.0, 0, 2.7, 0.22, L - 0.5, shade(TIMBER, 0.55), 0);
  coupler(m, L / 2 - 0.25, 1);
  coupler(m, -L / 2 + 0.25, -1);
  const BL = L - 2.4;
  const C: Col = 0xa73322;
  const N = 17;
  for (const sx of [-1, 1]) {
    for (let i = 0; i < N; i++) {
      const z = -BL / 2 + (i + 0.5) * (BL / N);
      const win = i === 3 || i === 4 || i === 12 || i === 13;
      if (win) {
        m.box((sx * W) / 2, Y0 + 0.5, z, 0.07, 1.0, BL / N - 0.015, C, 0.05);
        m.box((sx * W) / 2, Y1 - 0.25, z, 0.07, 0.5, BL / N - 0.015, C, 0.05);
        m.box(sx * (W / 2 - 0.02), Y0 + 1.35, z, 0.03, 0.72, BL / N - 0.1, GLASS_LIT, 0);
      } else m.box((sx * W) / 2, (Y0 + Y1) / 2, z, 0.07, Y1 - Y0, BL / N - 0.015, shade(C, 0.86 + 0.26 * hash1(i * 2.1 + sx)), 0.05);
    }
    for (const e of [-1, 1]) {
      const z = e * 4.5 * BL / N;
      m.box(sx * 1.411, 2.46, z, 0.06, 0.69, 0.65, [2.05, 1.03, 0.38]);
      for (const d of [-1, 1]) {
        m.box(sx * 1.459, 2.46, z + d * 0.357, 0.087, 0.8, 0.082, RED_DK);
        m.box(sx * 1.467, 2.46 + d * 0.389, z, 0.113, 0.077, 0.846, 0x58251a);
      }
      m.box(sx * 1.455, 2.534, z, 0.035, 0.045, 0.665, RED_DK);
      m.box(sx * 1.422, 2.21, e * 3.03, 0.119, 2.21, 0.16, RED_DK);
    }
    for (const y of [1.19, 3.23]) m.box(sx * 1.443, y, 0, 0.082, 0.124, BL, RED_DK);
    // Brass side grabs and a ladder from each platform, outside the cupola.
    ladder(m, sx * 0.95, sx * 3.28, 1.17, 3.42, sx, true);
    m.box(sx * 0.965, 3.914, 0.2, 0.06, 0.497, 0.082, RED_DK);
    m.box(sx * 0.965, 3.914, sx * 0.962 + 0.2, 0.068, 0.821, 0.081, RED_DK);
    m.box(0, 3.914, sx * 0.962 + 0.2, 0.078, 0.482, 0.069, RED_DK);
    m.box(sx * 1.46, 3.367, 0, 0.126, 0.138, 8.35, IRON);
    for (let i = 0; i < 6; i++) {
      const z = (i - 2.5) * 1.19;
      strip(m, sx * 1.18, 3.435, z, 0.572, 0.049, IRON, IRON_LT, 0.25);
      strip(m, sx * 1.18, 3.437, z + 0.017, 0.572, 0.013, 0x7f736a, IRON_LT, 0.5);
    }
  }
  // Standing room in front of the cupola. End the planks at the actual
  // takeoff edge, well short of the thinner canopy over the platform.
  for (const s of [-1, 1]) {
    const z = 2.135;
    for (let i = 0; i < 3; i++) {
      m.push().translate(s * (0.147 + 0.289 * i), 3.437, z);
      plank(m, 0.281, 1.907, i * 1.732 + s, 0x76553c);
      for (const end of [-1, 1]) strip(m, 0, 0.003, end * 0.824, 0.044, 0.044, IRON, IRON_LT, 0.4);
      m.pop();
    }
    m.box(s * 0.868, 3.428, z, 0.043, 0.025, 1.918, 0x976d3a, 0.48);
  }
  for (const sz of [-1, 1]) {
    if (sz < 0) m.box(0, (Y0 + Y1) / 2, -BL / 2, W, Y1 - Y0, 0.07, shade(C, 0.9), 0.05);
    else {
      for (const sx of [-1, 1]) m.box(sx * 0.89, (Y0 + Y1) / 2, BL / 2, 1.02, Y1 - Y0, 0.07, shade(C, 0.9), 0.05);
      m.box(0, 3.18, BL / 2, 0.76, 0.24, 0.07, RED_DK);
    }
    const leaf = m.count;
    m.box(0, Y0 + 1.0, sz * (BL / 2 + 0.04), 0.76, 1.9, 0.05, shade(TIMBER, 0.8), 0.1);
    if (sz > 0) {
      // Swing in against the left jamb, clear of the ladder and step.
      m.box(0.29, 2.12, 3.19, 0.07, 0.11, 0.06, BRASS, 0.46);
      markDoor(m, leaf, new THREE.Matrix4().makeTranslation(-0.38, 0, 3.14)
        .multiply(new THREE.Matrix4().makeRotationY(1.48)).multiply(new THREE.Matrix4().makeTranslation(0.38, 0, -3.14)));
    }
    const pz = sz * (BL / 2 + 0.55);
    m.box(0, 1.14, pz, W - 0.2, 0.1, 1.1, shade(0x8a6a48, 0.85), 0);
    for (const sx of [-1, 1]) {
      m.rod([sx * 1.28, 1.2, pz - 0.45], [sx * 1.28, 2.1, pz - 0.45], 0.03, 0.03, 4, IRON_LT, 0.5);
      m.rod([sx * 1.28, 1.2, pz + sz * 0.5], [sx * 1.28, 2.1, pz + sz * 0.5], 0.03, 0.03, 4, IRON_LT, 0.5);
      m.rod([sx * 1.28, 2.1, pz + sz * 0.5], [sx * 0.5, 2.1, pz + sz * 0.5], 0.03, 0.03, 4, IRON_LT, 0.5);
      m.box(sx * 1.45, 0.72, pz, 0.34, 0.05, 0.6, IRON, 0.2);
    }
    // roof overhang over the platform
    m.box(0, Y1 + 0.08, sz * (BL / 2 + 0.5), W + 0.2, 0.08, 1.1, IRON, 0.1);
    for (let i = -2; i <= 2; i++) {
      const x = i * 0.56;
      strip(m, x, 3.423, sz * 3.646, 0.546, 0.971, 0x514855, 0x322e36, 0.31);
      strip(m, x, 3.426, sz * 4.033, 0.055, 0.055, 0x897050, IRON, 0.54);
    }
    strip(m, 0, 3.434, sz * 3.156, 2.8, 0.066, 0x93734f, 0x665546, 0.49);
  }
  m.box(0, Y1 + 0.08, 0, W + 0.24, 0.1, BL + 0.1, 0x3a3230, 0.1);
  // cupola
  m.box(0, Y1 + 0.55, 0.2, 1.9, 0.85, 1.9, C, 0.05);
  for (const sx of [-1, 1]) m.box(sx * 0.96, Y1 + 0.62, 0.2, 0.03, 0.42, 1.3, GLASS_LIT, 0);
  for (const sz of [-1, 1]) m.box(0, Y1 + 0.62, 0.2 + sz * 0.96, 1.3, 0.42, 0.03, GLASS_LIT, 0);
  m.box(0, Y1 + 1.02, 0.2, 2.2, 0.09, 2.2, 0x3a3230, 0.1);
  // stove pipe, marker lamps at the back
  m.cyl(-0.8, Y1 + 0.1, Y1 + 0.9, -1.6, 0.09, 0.09, 6, IRON, 0.3);
  m.cyl(-0.8, Y1 + 0.9, Y1 + 1.0, -1.6, 0.14, 0.14, 6, IRON, 0.3);
  for (const sx of [-1, 1]) {
    m.box(sx * (W / 2 + 0.12), 2.7, -BL / 2 - 0.05, 0.2, 0.26, 0.2, [5, 0.6, 0.3], 0);
    m.box(sx * (W / 2 + 0.12), 2.86, -BL / 2 - 0.05, 0.24, 0.06, 0.24, IRON, 0.3);
  }
  return finish(m, {
    kind: 'caboose',
    length: L,
    boxes: [
      { c: [0, (Y0 + Y1 + 0.2) / 2, 0], h: [W / 2 + 0.02, (Y1 + 0.2 - Y0) / 2, BL / 2] },
      { c: [0, Y1 + 0.6, 0.2], h: [0.98, 0.5, 0.98] },
      { c: [0, 1.06, 0], h: [W / 2 - 0.1, 0.13, L / 2] },
    ],
    decks: [
      { y: Y1 + 0.14, minX: -1.3, maxX: 1.3, minZ: -BL / 2, maxZ: BL / 2 },
      { y: 1.2, minX: -1.3, maxX: 1.3, minZ: -L / 2 + 0.3, maxZ: -BL / 2 },
      { y: 1.2, minX: -1.3, maxX: 1.3, minZ: BL / 2, maxZ: L / 2 - 0.3 },
    ],
    board: [0, 1.24, -BL / 2 - 0.55],
  });
}
