// Rolling stock of the Brasscap & Sorrow: a brass-bound 4-4-0, her tender,
// and the cars she drags round the loop. Local frame: +z is forward along
// the track, y is up from the top of the rail, x is to the right.
import * as THREE from 'three';
import { MeshBuilder, shade, type Col, type Ring } from '../../chars/build.ts';
import { hash1 } from '../../core/noise.ts';
import { makeLit } from '../../render/lit.ts';

export type VehicleKind = 'loco' | 'tender' | 'boxcar' | 'flatcar' | 'coach' | 'caboose';

export interface Deck {
  /** Height of the walking surface above the rail. */
  y: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface VehicleModel {
  kind: VehicleKind;
  mesh: THREE.Mesh;
  /** Coupler face to coupler face. */
  length: number;
  /** Solid boxes: centre and half extents. */
  boxes: { c: [number, number, number]; h: [number, number, number] }[];
  /** Where feet can stand, highest first. */
  decks: Deck[];
  /** Where a hop aboard lands. */
  board: [number, number, number];
  /** Parts that turn or slide (drivers and rods); empty for cars. */
  drivers: { mesh: THREE.Mesh; r: number }[];
  rods: THREE.Mesh[];
  /** Crank radius of the rods. */
  crank: number;
  /** Local points of interest. */
  stack?: [number, number, number];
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
    mat = makeLit({ rim: 0.35 });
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
  // tyre and flange
  m.cyl(0, -0.07, 0.07, 0, r, r, 12, IRON_LT, 0.6);
  m.cyl(0, -0.07 * side - 0.02, -0.07 * side + 0.02, 0, r + 0.05, r + 0.05, 12, IRON, 0.3);
  if (spokes) {
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * Math.PI * 2;
      m.rod([0, 0.03, 0], [Math.cos(a) * (r - 0.05), 0.03, Math.sin(a) * (r - 0.05)], 0.05, 0.035, 4, col, 0.2);
    }
    m.cyl(0, -0.02, 0.1, 0, r * 0.22, r * 0.2, 8, col, 0.3);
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
    for (const sx of [-1, 1]) wheel(m, sx * 0.72, r, z + dz, r, IRON);
    m.rod([-0.72, r, z + dz], [0.72, r, z + dz], 0.06, 0.06, 5, IRON, 0.2);
  }
  for (const sx of [-1, 1]) {
    m.box(sx * 0.9, r + 0.06, z, 0.12, 0.3, 2.3, col, 0.1);
    m.box(sx * 0.9, r + 0.28, z, 0.16, 0.14, 0.9, col, 0.1);
  }
  m.box(0, r + 0.3, z, 1.9, 0.2, 0.36, col, 0.1);
}

function coupler(m: MeshBuilder, z: number, dir: number): void {
  m.box(0, 0.84, z + dir * 0.28, 0.2, 0.2, 0.6, IRON, 0.2);
  m.box(0, 0.84, z + dir * 0.6, 0.34, 0.26, 0.14, IRON_LT, 0.3);
}

/** A lantern: body, glowing glass. */
function lantern(m: MeshBuilder, x: number, y: number, z: number, s = 1): void {
  m.box(x, y, z, 0.22 * s, 0.3 * s, 0.22 * s, GLASS_LIT, 0);
  m.box(x, y + 0.19 * s, z, 0.28 * s, 0.07 * s, 0.28 * s, IRON, 0.3);
  m.box(x, y - 0.18 * s, z, 0.26 * s, 0.06 * s, 0.26 * s, IRON, 0.3);
}

function finish(m: MeshBuilder, v: Omit<VehicleModel, 'mesh' | 'drivers' | 'rods' | 'crank'> & Partial<VehicleModel>): VehicleModel {
  const mesh = new THREE.Mesh(m.geometry(), rollingMaterial());
  mesh.frustumCulled = false;
  return { drivers: [], rods: [], crank: 0, ...v, mesh };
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
  for (const dz of [3.55, 4.75]) {
    for (const sx of [-1, 1]) wheel(m, sx * 0.72, 0.38, dz, 0.38, RED);
    m.rod([-0.72, 0.38, dz], [0.72, 0.38, dz], 0.06, 0.06, 5, IRON, 0.2);
  }
  m.box(0, 0.62, 4.15, 1.7, 0.16, 1.9, IRON, 0.1);
  // cylinders and steam chests
  for (const sx of [-1, 1]) {
    tubeZ(m, sx * 1.22, 0.86, [[3.5, 0.36, IRON_LT, 0.5], [4.8, 0.36, IRON_LT, 0.5]], 8);
    tubeZ(m, sx * 1.22, 0.86, [[3.44, 0.39, BRASS, 0.55], [3.5, 0.39, BRASS, 0.55]], 8);
    tubeZ(m, sx * 1.22, 0.86, [[4.8, 0.39, BRASS, 0.55], [4.86, 0.39, BRASS, 0.55]], 8);
    m.box(sx * 1.2, 1.36, 4.15, 0.5, 0.3, 1.0, IRON, 0.3);
    // crosshead guide
    m.box(sx * 1.22, 0.86, 2.9, 0.08, 0.34, 1.2, IRON_LT, 0.6);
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
  m.cyl(0, BY + BR + 0.85, BY + BR + 0.95, 3.0, 0.2, 0.16, 8, BRASS, 0.55);
  // bell on its yoke
  for (const sx of [-1, 1]) m.box(sx * 0.2, BY + BR + 0.3, 2.15, 0.05, 0.62, 0.07, BRASS, 0.55);
  m.box(0, BY + BR + 0.6, 2.15, 0.46, 0.05, 0.07, BRASS, 0.55);
  m.cyl(0, BY + BR + 0.2, BY + BR + 0.52, 2.15, 0.2, 0.08, 8, BRASS, 0.55);
  // whistle
  m.cyl(0.3, BY + BR + 0.1, BY + BR + 0.55, 0.45, 0.05, 0.05, 6, BRASS, 0.55);
  // hand rails
  for (const sx of [-1, 1]) m.rod([sx * 0.98, BY + 0.5, 0.4], [sx * 0.98, BY + 0.5, 4.9], 0.025, 0.025, 4, BRASS, 0.55);
  // ---- headlamp: a great box lamp on a bracket
  m.box(0, BY + BR + 0.16, 5.1, 0.5, 0.08, 0.7, IRON, 0.3);
  m.box(0, BY + BR + 0.6, 5.12, 0.62, 0.78, 0.6, RED_DK, 0.3);
  m.box(0, BY + BR + 1.02, 5.12, 0.7, 0.07, 0.7, BRASS, 0.55);
  m.cyl(0, BY + BR + 1.05, BY + BR + 1.25, 5.12, 0.1, 0.06, 6, BRASS, 0.55);
  m.push().translate(0, BY + BR + 0.6, 5.43).rotate(Math.PI / 2, 0, 0);
  m.cyl(0, -0.02, 0.03, 0, 0.27, 0.27, 10, [7, 5.2, 2.6], 0);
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
  coupler(m, 5.5, 1);
  // flag staffs
  for (const sx of [-1, 1]) m.rod([sx * 1.2, 1.1, 5.4], [sx * 1.2, 1.9, 5.4], 0.02, 0.02, 4, BRASS, 0.55);
  // ---- cab: timber, red and gold, open at the back
  const CZ0 = -2.75;
  const CZ1 = -0.7;
  const cw = 2.86;
  for (const sx of [-1, 1]) {
    // side wall with a window let in
    m.box((sx * cw) / 2, 1.9, (CZ0 + CZ1) / 2, 0.08, 0.9, CZ1 - CZ0, RED, 0.25);
    m.box((sx * cw) / 2, 3.42, (CZ0 + CZ1) / 2, 0.08, 0.36, CZ1 - CZ0, RED, 0.25);
    m.box((sx * cw) / 2, 2.8, CZ0 + 0.16, 0.08, 0.9, 0.32, RED, 0.25);
    m.box((sx * cw) / 2, 2.8, CZ1 - 0.16, 0.08, 0.9, 0.32, RED, 0.25);
    m.box((sx * cw) / 2, 2.8, (CZ0 + CZ1) / 2, 0.08, 0.9, 0.1, RED_DK, 0.25);
    m.box(sx * (cw / 2 + 0.03), 2.33, (CZ0 + CZ1) / 2, 0.05, 0.07, CZ1 - CZ0 - 0.2, BRASS, 0.55);
    m.box(sx * (cw / 2 + 0.03), 3.27, (CZ0 + CZ1) / 2, 0.05, 0.05, CZ1 - CZ0 - 0.2, BRASS, 0.55);
    m.box(sx * (cw / 2 + 0.035), 1.9, (CZ0 + CZ1) / 2, 0.03, 0.42, 1.2, BRASS, 0.55);
    // step
    m.box(sx * 1.25, 0.5, CZ0 + 0.3, 0.4, 0.05, 0.5, IRON, 0.2);
    m.box(sx * 1.25, 0.95, CZ0 + 0.3, 0.4, 0.05, 0.5, IRON, 0.2);
  }
  // front wall round the firebox with two spectacle windows
  m.box(0, 3.3, CZ1, cw, 0.6, 0.08, RED, 0.25);
  for (const sx of [-1, 1]) {
    m.box(sx * 1.2, 2.4, CZ1, 0.46, 1.9, 0.08, RED, 0.25);
    m.box(sx * 1.2, 2.86, CZ1 + 0.05, 0.3, 0.5, 0.03, GLASS_LIT, 0);
  }
  m.box(0, 1.5, (CZ0 + CZ1) / 2, cw, 0.1, CZ1 - CZ0, TIMBER, 0);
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
  // inside: the backhead, a glowing fire door, the levers
  m.box(0, 2.2, CZ1 - 0.14, 1.5, 1.5, 0.2, IRON, 0.4);
  m.box(0, 1.85, CZ1 - 0.26, 0.5, 0.36, 0.06, [5, 2.2, 0.6], 0);
  m.rod([0.5, 2.0, CZ1 - 0.3], [0.62, 2.9, CZ1 - 0.75], 0.03, 0.03, 4, BRASS, 0.55);
  m.rod([-0.5, 1.55, CZ1 - 0.5], [-0.5, 2.5, CZ1 - 0.7], 0.035, 0.035, 4, IRON_LT, 0.6);
  lantern(m, cw / 2 + 0.16, 3.0, CZ0 + 0.1, 0.8);
  coupler(m, CZ0 - 0.1, -1);

  const v = finish(m, {
    kind: 'loco',
    length: 9.8,
    boxes: [
      { c: [0, 2.2, 2.2], h: [1.02, 1.05, 3.0] },
      { c: [0, 0.75, 5.9], h: [1.0, 0.6, 0.8] },
      // the cab is hollow: floor, roof, sides and the front sheet either side of the boiler
      { c: [0, 1.4, -1.9], h: [1.43, 0.15, 1.5] },
      { c: [0, 3.84, -1.9], h: [1.62, 0.12, 1.4] },
      { c: [1.43, 2.5, -1.75], h: [0.06, 1.22, 1.05] },
      { c: [-1.43, 2.5, -1.75], h: [0.06, 1.22, 1.05] },
      { c: [0, 2.6, -0.76], h: [1.43, 1.25, 0.08] },
    ],
    decks: [{ y: 3.95, minX: -1.3, maxX: 1.3, minZ: -3.2, maxZ: -0.5 }],
    // the footplate between cab and tender: the only way in is past the tender's shoulder
    board: [0, 1.6, -3.75],
    stack: [0, BY + BR + 1.75, 4.55],
    lamp: [0, BY + BR + 0.6, 5.5],
    cab: [0, 1.55, -1.7],
  });
  // ---- the drivers: two coupled axles, spoked, turning
  const DR = 0.84;
  for (const z of [0.25, 2.15]) {
    const w = new MeshBuilder();
    for (const sx of [-1, 1]) wheel(w, sx * 0.72, 0, 0, DR, RED, 10);
    w.rod([-0.72, 0, 0], [0.72, 0, 0], 0.08, 0.08, 6, IRON, 0.2);
    // crank pins, quartered left to right
    w.rod([0.84, DR * 0.42, 0], [0.98, DR * 0.42, 0], 0.06, 0.06, 6, IRON_LT, 0.7);
    w.rod([-0.98, 0, DR * 0.42], [-0.84, 0, DR * 0.42], 0.06, 0.06, 6, IRON_LT, 0.7);
    const mesh = new THREE.Mesh(w.geometry(), rollingMaterial());
    mesh.position.set(0, DR, z);
    mesh.frustumCulled = false;
    v.mesh.add(mesh);
    v.drivers.push({ mesh, r: DR });
  }
  // side rods (one each side), and main rods back from the crossheads
  for (const sx of [1, -1]) {
    const r = new MeshBuilder();
    r.box(0, 0, 0.95, 0.07, 0.14, 2.2, IRON_LT, 0.8);
    r.box(0, 0, 0, 0.09, 0.22, 0.22, BRASS, 0.55);
    r.box(0, 0, 1.9, 0.09, 0.22, 0.22, BRASS, 0.55);
    // the main rod reaches forward from the leading crank pin to the crosshead
    r.box(0.07, 0, 2.55, 0.06, 0.12, 1.3, IRON_LT, 0.8);
    const mesh = new THREE.Mesh(r.geometry(), rollingMaterial());
    mesh.position.x = sx * 0.93;
    mesh.frustumCulled = false;
    v.mesh.add(mesh);
    v.rods.push(mesh);
  }
  v.crank = DR * 0.42;
  return v;
}

// ====================================================================== tender

export function buildTender(): VehicleModel {
  const m = new MeshBuilder();
  const L = 6.6;
  truck(m, -1.75);
  truck(m, 1.75);
  m.box(0, 1.0, 0, 2.5, 0.2, L - 0.4, IRON, 0.1);
  // tank: U-shaped water legs round a coal space
  const G: Col = 0x1f2a26;
  for (const sx of [-1, 1]) {
    m.box(sx * 1.05, 1.85, -0.2, 0.7, 1.5, L - 1.0, G, 0.4);
    m.box(sx * 1.05, 2.63, -0.2, 0.78, 0.07, L - 0.9, BRASS, 0.55);
    m.box(sx * 1.41, 1.9, -0.2, 0.03, 0.9, L - 1.8, BRASS, 0.55);
    // flared collar
    m.taper(sx * 1.05, 2.66, -0.2, 0.7, 0.3, L - 1.0, 1.25, 1.02, G, 0.4);
  }
  m.box(0, 1.85, -2.6, 2.8, 1.5, 1.0, G, 0.4);
  m.box(0, 2.63, -2.6, 2.86, 0.07, 1.06, BRASS, 0.55);
  m.cyl(0, 2.66, 2.86, -2.6, 0.3, 0.3, 8, IRON, 0.4); // water hatch
  m.box(0, 1.3, 0.6, 1.4, 0.4, L - 2.4, G, 0.3);
  // coal
  for (let i = 0; i < 16; i++) {
    const a = hash1(i * 3.1);
    const b = hash1(i * 7.7 + 2);
    m.blob((a - 0.5) * 1.2, 1.75 + b * 0.7 - Math.abs(a - 0.5) * 0.5, -1.5 + (i / 16) * 3.6, 0.42, 0.34, 0.46, 5, 2, shade(0x15161a, 0.8 + b * 0.5), 0.35);
  }
  // footplate toward the cab, a tool box, the brake wheel
  m.box(0, 1.52, L / 2 - 0.35, 2.6, 0.08, 0.7, TIMBER, 0);
  m.box(-0.95, 1.8, L / 2 - 0.4, 0.5, 0.45, 0.5, TIMBER, 0);
  coupler(m, L / 2 - 0.2, 1);
  coupler(m, -L / 2 + 0.2, -1);
  lantern(m, 1.3, 2.3, -L / 2 + 0.05, 0.8);
  return finish(m, {
    kind: 'tender',
    length: L,
    boxes: [
      { c: [0, 1.85, -0.5], h: [1.42, 0.9, L / 2 - 0.5] },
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

function brakeWheel(m: MeshBuilder, x: number, y: number, z: number): void {
  m.rod([x, y, z], [x, y + 0.9, z], 0.025, 0.025, 4, IRON, 0.3);
  m.cyl(x, y + 0.88, y + 0.92, z, 0.24, 0.24, 8, IRON_LT, 0.4);
}

function ladder(m: MeshBuilder, x: number, z: number, y0: number, y1: number, facing: number): void {
  for (const dx of [-0.2, 0.2]) m.rod([x + dx, y0, z], [x + dx, y1, z], 0.022, 0.022, 4, IRON, 0.3);
  for (let y = y0 + 0.2; y < y1; y += 0.36) m.rod([x - 0.2, y, z + facing * 0.02], [x + 0.2, y, z + facing * 0.02], 0.02, 0.02, 4, IRON_LT, 0.4);
}

export function buildBoxcar(color: Col = 0x7a2e22, seed = 1): VehicleModel {
  const m = new MeshBuilder();
  const L = 10.6;
  const W = 2.84;
  const Y0 = 1.11;
  const Y1 = 3.68;
  underframe(m, L);
  // sheathed sides: boards of slightly different weather
  const BL = L - 0.7;
  const N = 14;
  for (const sx of [-1, 1]) {
    for (let i = 0; i < N; i++) {
      const z = -BL / 2 + (i + 0.5) * (BL / N);
      const t = 0.84 + 0.3 * hash1(seed * 5.3 + i * 1.7 + sx);
      m.box((sx * W) / 2, (Y0 + Y1) / 2, z, 0.07, Y1 - Y0, BL / N - 0.015, shade(color, t), 0.05);
    }
    // the door, on its rail
    m.box(sx * (W / 2 + 0.05), (Y0 + Y1) / 2 - 0.05, 0.2, 0.06, Y1 - Y0 - 0.2, 2.1, shade(color, 0.72), 0.05);
    m.box(sx * (W / 2 + 0.09), Y1 - 0.08, 0.6, 0.04, 0.07, 4.4, IRON, 0.3);
    m.box(sx * (W / 2 + 0.09), (Y0 + Y1) / 2, -0.7, 0.03, 0.26, 0.08, IRON_LT, 0.4);
    for (const dz of [-0.75, 1.15]) m.box(sx * (W / 2 + 0.085), (Y0 + Y1) / 2 - 0.05, dz, 0.03, Y1 - Y0 - 0.3, 0.07, shade(color, 0.6), 0.05);
    // a pale stripe and the road's initials as blocks
    m.box(sx * (W / 2 + 0.04), Y1 - 0.5, -3.1, 0.02, 0.2, 2.2, 0xd9c9a0, 0);
    m.box(sx * (W / 2 + 0.04), Y1 - 0.5, 3.4, 0.02, 0.2, 1.6, 0xd9c9a0, 0);
  }
  for (const sz of [-1, 1]) {
    m.box(0, (Y0 + Y1) / 2, (sz * BL) / 2, W, Y1 - Y0, 0.07, shade(color, 0.9), 0.05);
    for (const dx of [-0.9, 0, 0.9]) m.box(dx, (Y0 + Y1) / 2, sz * (BL / 2 + 0.04), 0.09, Y1 - Y0, 0.05, shade(color, 0.7), 0.05);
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
  for (let i = 0; i < 12; i++) m.box(0, peak + 0.06, -BL / 2 + (i + 0.5) * (BL / 12), 0.62, 0.05, BL / 12 - 0.03, shade(0x8a6a48, 0.8 + 0.3 * hash1(i * 2.9 + seed)), 0);
  brakeWheel(m, 0.5, peak, BL / 2 - 0.25);
  return finish(m, {
    kind: 'boxcar',
    length: L,
    boxes: [{ c: [0, (Y0 + peak + 0.08) / 2, 0], h: [W / 2 + 0.02, (peak + 0.08 - Y0) / 2, BL / 2] }],
    decks: [{ y: peak + 0.09, minX: -1.25, maxX: 1.25, minZ: -BL / 2, maxZ: BL / 2 }],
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
  for (let i = 0; i < NP; i++) m.box(0, 1.16, -DL / 2 + (i + 0.5) * (DL / NP), W, 0.09, DL / NP - 0.02, shade(0x8a6a48, 0.74 + 0.36 * hash1(seed * 3.3 + i * 1.3)), 0);
  for (const sx of [-1, 1]) {
    m.box((sx * W) / 2, 1.08, 0, 0.1, 0.24, DL, shade(TIMBER, 0.7), 0);
    for (let k = 0; k < 5; k++) m.box(sx * (W / 2 + 0.04), 1.3, -DL / 2 + 0.9 + k * ((DL - 1.8) / 4), 0.1, 0.44, 0.12, IRON, 0.2);
  }
  brakeWheel(m, 0.9, 1.2, DL / 2 - 0.2);
  // freight lashed down: cover in a gunfight
  const boxes: VehicleModel['boxes'] = [{ c: [0, 1.06, 0], h: [W / 2, 0.14, L / 2 + 0.1] }];
  const cargo: [number, number, number, number][] = [
    [-0.55, -3.1, 1.1, 0.2],
    [0.6, -2.2, 0.9, -0.3],
    [-0.4, 1.9, 1.25, 0.1],
    [0.7, 3.2, 0.95, 0.5],
  ];
  for (const [x, z, s, yaw] of cargo) {
    m.push().translate(x, 1.2, z).rotate(0, yaw, 0);
    m.box(0, s / 2, 0, s, s, s, shade(0xa98860, 0.8 + 0.3 * hash1(z + seed)), 0);
    for (const e of [-1, 1]) {
      m.box((e * s) / 2, s / 2, 0, 0.04, s * 1.02, s * 1.02 * 0.12, shade(TIMBER, 0.6), 0);
      m.box(0, s / 2, (e * s) / 2, s * 1.02, s * 0.12, 0.04, shade(TIMBER, 0.6), 0);
    }
    m.pop();
    boxes.push({ c: [x, 1.2 + s / 2, z], h: [s / 2 + 0.05, s / 2, s / 2 + 0.05] });
  }
  for (const [x, z] of [
    [0.75, 0.2],
    [-0.8, -0.4],
    [0.2, -0.9],
  ] as [number, number][]) {
    m.cyl(x, 1.2, 2.1, z, 0.33, 0.33, 9, 0x8a6642, 0);
    m.cyl(x, 1.42, 1.48, z, 0.345, 0.345, 9, IRON, 0.3);
    m.cyl(x, 1.82, 1.88, z, 0.345, 0.345, 9, IRON, 0.3);
    boxes.push({ c: [x, 1.65, z], h: [0.33, 0.45, 0.33] });
  }
  return finish(m, {
    kind: 'flatcar',
    length: L,
    boxes,
    decks: [{ y: 1.21, minX: -1.3, maxX: 1.3, minZ: -DL / 2, maxZ: DL / 2 }],
    board: [0, 1.25, -0.2],
  });
}

export function buildCoach(color: Col = 0x2f4a3a, seed = 1): VehicleModel {
  const m = new MeshBuilder();
  const L = 12.8;
  const W = 2.9;
  const Y0 = 1.11;
  const Y1 = 3.4;
  underframe(m, L);
  const BL = L - 2.6; // body, between the open platforms
  for (const sx of [-1, 1]) {
    m.box((sx * W) / 2, Y0 + 0.5, 0, 0.08, 1.0, BL, color, 0.2);
    m.box((sx * W) / 2, Y1 - 0.2, 0, 0.08, 0.4, BL, color, 0.2);
    m.box(sx * (W / 2 + 0.03), Y0 + 1.02, 0, 0.04, 0.06, BL, BRASS, 0.55);
    m.box(sx * (W / 2 + 0.03), Y1 - 0.4, 0, 0.04, 0.05, BL, BRASS, 0.55);
    m.box(sx * (W / 2 + 0.03), Y0 + 0.5, 0, 0.02, 0.2, BL * 0.62, 0xd9c9a0, 0);
    const NW = 8;
    for (let i = 0; i <= NW; i++) m.box((sx * W) / 2, Y0 + 1.55, -BL / 2 + i * (BL / NW), 0.09, 1.1, 0.22, color, 0.2);
    for (let i = 0; i < NW; i++) {
      const lit = hash1(seed * 9.3 + i * 4.1 + sx) > 0.3;
      m.box(sx * (W / 2 - 0.03), Y0 + 1.55, -BL / 2 + (i + 0.5) * (BL / NW), 0.03, 1.1, BL / NW - 0.22, lit ? GLASS_LIT : GLASS_DARK, lit ? 0 : 0.7);
    }
  }
  for (const sz of [-1, 1]) {
    m.box(0, (Y0 + Y1) / 2, (sz * BL) / 2, W, Y1 - Y0, 0.08, color, 0.2);
    m.box(0, Y0 + 1.0, sz * (BL / 2 + 0.05), 0.8, 1.95, 0.05, shade(TIMBER, 0.8), 0.1);
    m.box(0, Y0 + 1.5, sz * (BL / 2 + 0.08), 0.42, 0.6, 0.03, GLASS_LIT, 0);
    // open platform: deck, railing, steps
    const pz = sz * (BL / 2 + 0.6);
    m.box(0, 1.14, pz, W - 0.2, 0.1, 1.2, shade(0x8a6a48, 0.85), 0);
    for (const sx of [-1, 1]) {
      m.rod([sx * 1.3, 1.2, pz - 0.5], [sx * 1.3, 2.1, pz - 0.5], 0.03, 0.03, 4, BRASS, 0.55);
      m.rod([sx * 1.3, 1.2, pz + sz * 0.55], [sx * 1.3, 2.1, pz + sz * 0.55], 0.03, 0.03, 4, BRASS, 0.55);
      m.rod([sx * 1.3, 2.1, pz + sz * 0.55], [sx * 0.55, 2.1, pz + sz * 0.55], 0.03, 0.03, 4, BRASS, 0.55);
      m.box(sx * 1.45, 0.72, pz, 0.34, 0.05, 0.7, IRON, 0.2);
      m.box(sx * 1.6, 0.36, pz, 0.34, 0.05, 0.7, IRON, 0.2);
    }
  }
  // roof with a clerestory
  const rr: [number, number][] = [
    [-W / 2 - 0.12, Y1 - 0.02],
    [-0.75, Y1 + 0.22],
    [-0.75, Y1 + 0.5],
    [0, Y1 + 0.62],
    [0.75, Y1 + 0.5],
    [0.75, Y1 + 0.22],
    [W / 2 + 0.12, Y1 - 0.02],
  ];
  const RL = L - 0.9;
  for (let i = 0; i < rr.length - 1; i++) {
    const a = rr[i]!;
    const b = rr[i + 1]!;
    const upright = a[0] === b[0];
    m.poly(
      [
        [a[0], a[1], -RL / 2],
        [a[0], a[1], RL / 2],
        [b[0], b[1], RL / 2],
        [b[0], b[1], -RL / 2],
      ],
      upright ? [2.2, 1.3, 0.5] : 0x2c2a2c,
      upright ? 0 : 0.15,
      0,
      true,
    );
  }
  return finish(m, {
    kind: 'coach',
    length: L,
    boxes: [
      { c: [0, (Y0 + Y1 + 0.6) / 2, 0], h: [W / 2 + 0.02, (Y1 + 0.6 - Y0) / 2, BL / 2] },
      { c: [0, 1.06, 0], h: [W / 2 - 0.1, 0.13, L / 2 + 0.1] },
    ],
    decks: [
      { y: Y1 + 0.61, minX: -0.8, maxX: 0.8, minZ: -BL / 2, maxZ: BL / 2 },
      { y: 1.2, minX: -1.3, maxX: 1.3, minZ: BL / 2, maxZ: L / 2 - 0.3 },
      { y: 1.2, minX: -1.3, maxX: 1.3, minZ: -L / 2 + 0.3, maxZ: -BL / 2 },
    ],
    board: [0, 1.24, BL / 2 + 0.6],
  });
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
  const C: Col = 0x9a2d22;
  const N = 9;
  for (const sx of [-1, 1]) {
    for (let i = 0; i < N; i++) {
      const z = -BL / 2 + (i + 0.5) * (BL / N);
      const win = i === 2 || i === 6;
      if (win) {
        m.box((sx * W) / 2, Y0 + 0.5, z, 0.07, 1.0, BL / N - 0.015, C, 0.05);
        m.box((sx * W) / 2, Y1 - 0.25, z, 0.07, 0.5, BL / N - 0.015, C, 0.05);
        m.box(sx * (W / 2 - 0.02), Y0 + 1.35, z, 0.03, 0.72, BL / N - 0.1, GLASS_LIT, 0);
      } else m.box((sx * W) / 2, (Y0 + Y1) / 2, z, 0.07, Y1 - Y0, BL / N - 0.015, shade(C, 0.86 + 0.26 * hash1(i * 2.1 + sx)), 0.05);
    }
    m.box(sx * (W / 2 + 0.03), Y0 + 0.5, 0, 0.02, 0.18, BL * 0.7, 0xd9c9a0, 0);
  }
  for (const sz of [-1, 1]) {
    m.box(0, (Y0 + Y1) / 2, (sz * BL) / 2, W, Y1 - Y0, 0.07, shade(C, 0.9), 0.05);
    m.box(0, Y0 + 1.0, sz * (BL / 2 + 0.04), 0.76, 1.9, 0.05, shade(TIMBER, 0.8), 0.1);
    const pz = sz * (BL / 2 + 0.55);
    m.box(0, 1.14, pz, W - 0.2, 0.1, 1.1, shade(0x8a6a48, 0.85), 0);
    for (const sx of [-1, 1]) {
      m.rod([sx * 1.28, 1.2, pz - 0.45], [sx * 1.28, 2.1, pz - 0.45], 0.03, 0.03, 4, IRON_LT, 0.5);
      m.rod([sx * 1.28, 1.2, pz + sz * 0.5], [sx * 1.28, 2.1, pz + sz * 0.5], 0.03, 0.03, 4, IRON_LT, 0.5);
      m.rod([sx * 1.28, 2.1, pz + sz * 0.5], [sx * 0.5, 2.1, pz + sz * 0.5], 0.03, 0.03, 4, IRON_LT, 0.5);
      m.box(sx * 1.45, 0.72, pz, 0.34, 0.05, 0.6, IRON, 0.2);
    }
    // roof overhang over the platform
    m.box(0, Y1 + 0.08, sz * (BL / 2 + 0.5), W + 0.2, 0.08, 1.1, 0x3a3230, 0.1);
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
      { c: [0, 1.06, 0], h: [W / 2 - 0.1, 0.13, L / 2 + 0.1] },
    ],
    decks: [
      { y: Y1 + 0.14, minX: -1.3, maxX: 1.3, minZ: -BL / 2, maxZ: BL / 2 },
      { y: 1.2, minX: -1.3, maxX: 1.3, minZ: -L / 2 + 0.3, maxZ: -BL / 2 },
      { y: 1.2, minX: -1.3, maxX: 1.3, minZ: BL / 2, maxZ: L / 2 - 0.3 },
    ],
    board: [0, 1.24, -BL / 2 - 0.55],
  });
}
