// The things of the room's game that ride, hang or swing: the lift cages, the ore cart, the handcar, the zipline trolleys
// and the mission's door (src/game at the pinned commit). Copied: the modelling, word for word. Left behind: how they are ridden.
import type { BufferGeometry } from 'three';
import { MeshBuilder, shade, type Col } from './room/chars/build.ts';
import { hash1 } from './room/core/noise.ts';
import { GAUGE } from './room/world/rail.ts';

const IRON: Col = 0x2f2c2a;
/** The cage's half width and height. */
export const CAGE_HW = 1.2, CAGE_H = 2.5;

/** A lift's cage: a plank floor, four posts, a roof frame, rails on the blind sides. Its origin is the floor. `open` is the side without its chain: -1 north, 1 south, 0 both. */
export function cage(x: number, open: number, rope: number): BufferGeometry {
  const HW = CAGE_HW, H = CAGE_H, TIMBER: Col = 0x5a4130, PLANK: Col = 0x8a6a48, def = { x };
  const m = new MeshBuilder();
  for (let k = 0; k < 8; k++) m.box(-HW + (k + 0.5) * 0.3, -0.05, 0, 0.28, 0.1, 2 * HW, shade(PLANK, 0.78 + 0.3 * hash1(k * 3.3 + def.x)), 0);
  m.box(0, -0.17, 0, 2 * HW + 0.1, 0.14, 2 * HW + 0.1, IRON, 0.3);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) m.box(sx * (HW - 0.06), H / 2, sz * (HW - 0.06), 0.12, H, 0.12, IRON, 0.35);
    // side rails and a cross of flat bar
    m.box(sx * (HW - 0.06), 1.05, 0, 0.06, 0.08, 2 * HW, IRON, 0.35);
    m.box(sx * (HW - 0.06), 0.5, 0, 0.05, 0.06, 2 * HW, IRON, 0.35);
    m.rod([sx * (HW - 0.06), 0.1, -HW + 0.1], [sx * (HW - 0.06), 1.0, HW - 0.1], 0.02, 0.02, 4, IRON, 0.35);
    m.rod([sx * (HW - 0.06), 1.0, -HW + 0.1], [sx * (HW - 0.06), 0.1, HW - 0.1], 0.02, 0.02, 4, IRON, 0.35);
    // shoes that run on the guides
    m.box(sx * (HW + 0.1), H - 0.1, 0, 0.16, 0.2, 0.24, IRON, 0.4);
    m.box(sx * (HW + 0.1), 0.1, 0, 0.16, 0.2, 0.24, IRON, 0.4);
  }
  // roof: a frame, a tin bonnet, the bridle the rope takes
  m.box(0, H + 0.05, 0, 2 * HW + 0.1, 0.1, 2 * HW + 0.1, TIMBER, 0);
  m.taper(0, H + 0.1, 0, 2 * HW + 0.3, 0.42, 2 * HW + 0.3, 0.25, 0.25, 0x7f8388, 0.4);
  m.cyl(0, H + 0.5, H + 0.9, 0, 0.07, 0.07, 6, IRON, 0.4);
  // a lantern under the bonnet, and the two levers: brass up on the west post, red down on the east
  m.box(0.95, H - 0.3, -0.95, 0.12, 0.2, 0.12, [4.2, 2.3, 0.7], 0);
  m.box(0.95, H - 0.17, -0.95, 0.18, 0.05, 0.18, IRON, 0.3);
  m.box(0.95, H - 0.43, -0.95, 0.16, 0.04, 0.16, IRON, 0.3);
  m.rod([-0.92, 0, 0.2], [-1.0, 1.25, 0.32], 0.03, 0.03, 4, IRON, 0.3);
  m.blob(-1.0, 1.3, 0.32, 0.075, 0.075, 0.075, 5, 3, 0xb8893a, 0.5);
  m.rod([0.92, 0, 0.2], [1.0, 1.25, 0.08], 0.03, 0.03, 4, IRON, 0.3);
  m.blob(1.0, 1.3, 0.08, 0.075, 0.075, 0.075, 5, 3, 0xb53a2a, 0.3);
  for (const sz of [-1, 1]) if (open !== 0 && sz !== open) {
    m.box(0, 1.0, sz * (HW - 0.06), 2 * HW - 0.2, 0.06, 0.05, 0xb53a2a, 0.2);
    m.box(0, 0.55, sz * (HW - 0.06), 2 * HW - 0.2, 0.04, 0.04, IRON, 0.3);
  }
  // the rope, from the bridle to the sheave
  m.cyl(0, H + 0.9, H + 0.9 + rope, 0, 0.035, 0.035, 5, 0x8a7a5a, 0);
  return m.geometry();
}
/** The red chain round a landing while the cage is away. */
export function chain(): BufferGeometry {
  const HW = CAGE_HW, c = new MeshBuilder();
  for (const s of [-1, 1]) {
    c.box(0, 0.95, s * (HW + 0.22), 2 * HW + 0.5, 0.05, 0.05, 0xb53a2a, 0.2);
    c.box(s * (HW + 0.22), 0.95, 0, 0.05, 0.05, 2 * HW + 0.5, 0xb53a2a, 0.2);
    for (const t of [-1, 1]) c.box(s * (HW + 0.22), 0.5, t * (HW + 0.22), 0.07, 1.0, 0.07, IRON, 0.3);
  }
  return c.geometry();
}

/** The ore cart's tub and one of its wheels. */
export function cart(): { tub: BufferGeometry; wheel: BufferGeometry } {
  const RUST: Col = 0x6e4534;
  const TIM: Col = 0x4a3526;
  const m = new MeshBuilder();
  for (const sz of [-1, 1]) m.box(0, 0.2, sz * 0.48, 0.74, 0.06, 0.06, IRON, 0.4);
  m.box(0, 0.36, 0, 0.7, 0.1, 1.5, TIM, 0);
  m.taper(0, 0.41, 0, 0.8, 0.74, 1.34, 1.22, 1.14, RUST, 0.25);
  // plate seams, a riveted band and the lip
  for (const sz of [-1, 1]) m.box(0, 1.15, sz * 0.76, 1.0, 0.07, 0.07, IRON, 0.4);
  for (const sx of [-1, 1]) m.box(sx * 0.49, 1.15, 0, 0.07, 0.07, 1.56, IRON, 0.4);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) m.rod([sx * 0.4, 0.42, sz * 0.66], [sx * 0.49, 1.15, sz * 0.76], 0.028, 0.028, 4, IRON, 0.4);
  m.box(0, 0.78, 0.71, 0.9, 0.05, 0.03, shade(RUST, 0.7), 0.3);
  m.box(0, 0.78, -0.71, 0.9, 0.05, 0.03, shade(RUST, 0.7), 0.3);
  // couplings fore and aft
  for (const sz of [-1, 1]) {
    m.box(0, 0.36, sz * 0.86, 0.12, 0.08, 0.24, IRON, 0.4);
    m.blob(0, 0.36, sz * 1.0, 0.07, 0.07, 0.07, 5, 3, IRON, 0.4);
  }
  // the brake: a long lever on the right, a shoe on the rear wheel
  m.rod([0.56, 0.3, -0.5], [0.66, 1.42, -0.2], 0.028, 0.022, 5, IRON, 0.35);
  m.blob(0.66, 1.46, -0.2, 0.05, 0.06, 0.05, 5, 3, 0xb53a2a, 0.3);
  m.box(0.4, 0.22, -0.26, 0.08, 0.16, 0.08, IRON, 0.3);
  // a lantern on a staff at the nose
  m.rod([-0.42, 1.1, 0.78], [-0.42, 1.78, 0.86], 0.022, 0.018, 4, IRON, 0.35);
  m.rod([-0.42, 1.78, 0.86], [-0.42, 1.74, 1.02], 0.016, 0.016, 4, IRON, 0.35);
  m.box(-0.42, 1.58, 1.02, 0.13, 0.19, 0.13, [6.5, 3.4, 1.0], 0);
  m.box(-0.42, 1.7, 1.02, 0.18, 0.04, 0.18, IRON, 0.3);
  m.box(-0.42, 1.47, 1.02, 0.16, 0.03, 0.16, IRON, 0.3);
  // a handful of ore nobody shovelled out
  m.blob(0.18, 0.5, 0.42, 0.14, 0.09, 0.16, 5, 2, 0x6a5a52, 0);
  m.blob(-0.2, 0.49, -0.44, 0.12, 0.08, 0.12, 5, 2, 0x9a9aa8, 0.4);
  const w = new MeshBuilder();
  w.push().rotate(0, 0, Math.PI / 2);
  w.cyl(0, -0.035, 0.035, 0, 0.2, 0.2, 10, IRON, 0.5);
  w.cyl(0, -0.05, -0.035, 0, 0.235, 0.235, 10, IRON, 0.5); // the flange
  w.cyl(0, -0.06, 0.06, 0, 0.06, 0.06, 6, 0x5a544e, 0.5);
  w.pop();
  // spokes proud of the face so the turning reads
  w.box(0.04, 0, 0, 0.012, 0.34, 0.05, 0x8a8078, 0.5);
  w.box(0.04, 0, 0, 0.012, 0.05, 0.34, 0x8a8078, 0.5);
  return { tub: m.geometry(), wheel: w.geometry() };
}

/** The section men's handcar, the beam they pump, one of its wheels, and the set-off beside the line. */
export function handcar(): { car: BufferGeometry; beam: BufferGeometry; wheel: BufferGeometry; setOff: BufferGeometry } {
  const DECK = 0.62, PIVOT = 1.42, BEAM = 0.66, WHEEL_R = 0.27, HC = { setOff: 2.9 }, TIM: Col = 0x6a4a30, RED: Col = 0x8a2a1c, BRASS: Col = 0xb08a3a;
  const m = new MeshBuilder();
  const half = GAUGE / 2;
  // frame: two sills, two headstocks, axle boxes
  for (const sx of [-1, 1]) m.box(sx * 0.52, 0.44, 0, 0.12, 0.16, 2.5, shade(TIM, 0.7), 0);
  for (const sz of [-1, 1]) m.box(0, 0.44, sz * 1.2, 1.3, 0.16, 0.12, shade(TIM, 0.7), 0);
  for (const sz of [-1, 1]) for (const sx of [-1, 1]) m.box(sx * half * 0.9, 0.32, sz * 0.74, 0.1, 0.2, 0.22, IRON, 0.4);
  for (const sz of [-1, 1]) m.rod([-half, WHEEL_R, sz * 0.74], [half, WHEEL_R, sz * 0.74], 0.035, 0.035, 5, IRON, 0.4);
  // deck: planks with gaps, a red toe board fore and aft
  for (let i = 0; i < 6; i++) m.box(-0.625 + i * 0.25, DECK - 0.04, 0, 0.235, 0.08, 2.5, shade(TIM, 0.92 + (i % 3) * 0.07), 0);
  for (const sz of [-1, 1]) m.box(0, DECK + 0.04, sz * 1.22, 1.48, 0.1, 0.07, RED, 0.2);
  // the A-frame the beam rocks on, braced
  for (const sx of [-1, 1]) {
    m.rod([sx * 0.2, DECK, 0.3], [sx * 0.1, PIVOT + 0.04, 0], 0.05, 0.04, 5, RED, 0.25);
    m.rod([sx * 0.2, DECK, -0.3], [sx * 0.1, PIVOT + 0.04, 0], 0.05, 0.04, 5, RED, 0.25);
    m.box(sx * 0.16, DECK + 0.36, 0, 0.04, 0.05, 0.42, IRON, 0.4);
  }
  m.rod([-0.16, PIVOT, 0], [0.16, PIVOT, 0], 0.035, 0.035, 6, IRON, 0.5);
  // the gear case and the big spur wheel under the deck
  m.box(0.3, DECK + 0.14, 0.36, 0.16, 0.28, 0.4, IRON, 0.4);
  m.push().translate(0.3, 0.42, 0.74).rotate(0, 0, Math.PI / 2);
  m.cyl(0, -0.03, 0.03, 0, 0.2, 0.2, 10, 0x4a443e, 0.5);
  m.pop();
  // a brake lever on the right, with a red grip
  m.rod([0.66, 0.4, -0.6], [0.72, 1.32, -0.44], 0.026, 0.02, 5, IRON, 0.35);
  m.blob(0.72, 1.36, -0.44, 0.045, 0.06, 0.045, 5, 3, RED, 0.3);
  // a lantern on a staff at the nose
  m.rod([-0.6, DECK, 1.12], [-0.6, DECK + 0.86, 1.16], 0.022, 0.018, 4, IRON, 0.35);
  m.box(-0.6, DECK + 0.98, 1.16, 0.13, 0.19, 0.13, [6.5, 3.4, 1.0], 0);
  m.box(-0.6, DECK + 1.1, 1.16, 0.18, 0.04, 0.18, IRON, 0.3);
  m.box(-0.6, DECK + 0.87, 1.16, 0.16, 0.03, 0.16, IRON, 0.3);
  // what a section man carries: a spike maul, a tin pail, a coil of wire
  m.rod([0.3, DECK + 0.04, 0.5], [0.62, DECK + 0.07, 1.1], 0.022, 0.022, 5, shade(TIM, 1.2), 0);
  m.box(0.64, DECK + 0.08, 1.12, 0.07, 0.07, 0.2, IRON, 0.4);
  m.cyl(-0.42, DECK, DECK + 0.2, 0.86, 0.1, 0.12, 7, 0x8e9499, 0.5);
  const b = new MeshBuilder();
  b.box(0, 0, 0, 0.1, 0.12, BEAM * 2 + 0.16, shade(TIM, 1.1), 0);
  b.box(0, 0, 0, 0.14, 0.16, 0.2, IRON, 0.4);
  for (const sz of [-1, 1]) {
    b.rod([-0.46, 0.02, sz * BEAM], [0.46, 0.02, sz * BEAM], 0.03, 0.03, 6, shade(TIM, 1.3), 0.1);
    b.box(0, 0, sz * BEAM, 0.16, 0.14, 0.08, IRON, 0.4);
  }
  // the rod down to the crank
  b.rod([0.3, -0.04, 0.34], [0.3, -0.62, 0.36], 0.022, 0.022, 4, IRON, 0.45);
  for (const sx of [-1, 1]) b.blob(sx * 0.47, 0.02, -BEAM, 0.042, 0.042, 0.042, 6, 3, BRASS, 0.6);
  const w = new MeshBuilder();
  w.push().rotate(0, 0, Math.PI / 2);
  w.cyl(0, -0.03, 0.03, 0, WHEEL_R, WHEEL_R, 10, IRON, 0.5);
  w.cyl(0, -0.045, -0.03, 0, WHEEL_R + 0.035, WHEEL_R + 0.035, 10, IRON, 0.5);
  w.pop();
  w.box(0.035, 0, 0, 0.012, WHEEL_R * 1.7, 0.05, 0x8a8078, 0.5);
  w.box(0.035, 0, 0, 0.012, 0.05, WHEEL_R * 1.7, 0x8a8078, 0.5);
  
  const so = new MeshBuilder();
  for (let i = -2; i <= 2; i++) so.box(0, 0.05, i * 0.78, 2.1, 0.1, 0.2, 0x3b2a20, 0);
  for (const sx of [-1, 1]) so.box(sx * half, 0.13, 0, 0.07, 0.07, 3.7, 0x4a4541, 0.5);
  for (const sx of [-1, 1]) so.box(sx * half, 0.2, 1.9, 0.16, 0.22, 0.12, 0x3b2a20, 0);
  // planks from the set-off across to the line, to run her over on
  for (const sz of [-0.74, 0.74]) so.box(-HC.setOff / 2, 0.06, sz, HC.setOff - 0.5, 0.06, 0.26, shade(TIM, 0.8), 0);
  so.box(1.5, 0.3, -1.1, 0.6, 0.5, 1.0, shade(RED, 0.8), 0.1);
  so.box(1.5, 0.57, -1.1, 0.66, 0.05, 1.06, IRON, 0.3);
  so.rod([1.5, 0, 1.2], [1.5, 2.2, 1.2], 0.05, 0.04, 5, 0x3b2a20, 0);
  so.rod([1.5, 2.15, 1.2], [1.1, 2.15, 1.2], 0.02, 0.02, 4, IRON, 0.3);
  so.box(1.1, 1.98, 1.2, 0.14, 0.2, 0.14, [6.5, 3.4, 1.0], 0);
  so.box(1.1, 2.1, 1.2, 0.2, 0.04, 0.2, IRON, 0.3);
  return { car: m.geometry(), beam: b.geometry(), wheel: w.geometry(), setOff: so.geometry() };
}

/** The trolley: two sheaves in an iron cheek, a hanger, a bar worn bright by hands. Origin on the cable, +z down the wire. */
export function trolley(): BufferGeometry {
  const IRON = 0x2c2a2a, WOOD = 0x7a5230, ZIP = { bar: 0.55 };
  const m = new MeshBuilder();
  for (const z of [-0.16, 0.16]) {
    m.push().translate(0, 0.07, z).rotate(0, 0, Math.PI / 2);
    m.cyl(0, -0.03, 0.03, 0, 0.085, 0.085, 10, IRON, 0.5);
    m.pop();
  }
  for (const x of [-0.045, 0.045]) m.box(x, 0.02, 0, 0.012, 0.2, 0.5, IRON, 0.4);
  m.box(0, -0.1, 0, 0.1, 0.05, 0.12, IRON, 0.4);
  m.rod([0, -0.1, 0], [0, -ZIP.bar + 0.03, 0], 0.018, 0.018, 5, IRON, 0.4);
  // the bar, across the wire, leather-wrapped at the grips
  m.rod([-0.34, -ZIP.bar, 0], [0.34, -ZIP.bar, 0], 0.024, 0.024, 6, WOOD, 0);
  for (const x of [-0.22, 0.22]) m.rod([x - 0.07, -ZIP.bar, 0], [x + 0.07, -ZIP.bar, 0], 0.03, 0.03, 6, 0x3a2a1e, 0);
  return m.geometry();
}

/** One leaf of the mission's door, hinged on local x = 0, hanging toward +x; the east face is local +z. */
export const DOOR = { x: 122, y: 264.9, z: 237.92, half: 1.25, height: 3.2 } as const;
export function doorLeaf(): BufferGeometry {
  const IRON: Col = 0x242120;
  const OAK: Col = 0x3d2a1e;
  const D = DOOR;
  const m = new MeshBuilder();
  const w = D.half;
  const h = D.height;
  for (let i = 0; i < 5; i++) m.box((i + 0.5) * (w / 5), h / 2, 0, w / 5 - 0.012, h, 0.11, shade(OAK, 0.86 + 0.07 * ((i * 7) % 4)), 0);
  for (const y of [0.32, h * 0.5, h - 0.34]) {
    m.box(w / 2, y, 0, w, 0.13, 0.16, IRON, 0.4);
    for (let i = 0; i < 5; i++) for (const s of [-1, 1]) m.blob((i + 0.5) * (w / 5), y, s * 0.085, 0.03, 0.03, 0.02, 4, 2, 0x55504c, 0.5);
  }
  m.rod([0.05, 0.4, 0.07], [w - 0.06, h * 0.5 - 0.1, 0.07], 0.022, 0.022, 4, IRON, 0.4);
  // the ring and the lock plate, at the meeting edge
  m.box(w - 0.2, 1.25, 0.075, 0.22, 0.34, 0.04, IRON, 0.5);
  m.blob(w - 0.2, 1.2, 0.1, 0.022, 0.035, 0.012, 4, 2, 0x0c0a0a, 0);
  for (let i = 0; i < 8; i++) {
    const a0 = (i / 8) * Math.PI * 2;
    const a1 = ((i + 1) / 8) * Math.PI * 2;
    m.rod([w - 0.42 + Math.cos(a0) * 0.1, 1.42 + Math.sin(a0) * 0.1, 0.09], [w - 0.42 + Math.cos(a1) * 0.1, 1.42 + Math.sin(a1) * 0.1, 0.09], 0.014, 0.014, 4, 0x6a5a40, 0.6);
  }
  return m.geometry();
}
