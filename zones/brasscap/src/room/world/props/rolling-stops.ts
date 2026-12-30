import { laySiding } from './railway-siding.ts';
import { shade } from '../../chars/build.ts';
import type { MeshBuilder } from '../../chars/build.ts';
import type { Dresser } from '../dress.ts';
import { trackFrame } from '../rail.ts';
import { UNDERHALT_Y } from '../mines.ts';
import { POINTS } from '../underhalt-points.ts';
import { made } from './town.ts';
import { past } from '../../../cuts/soft.ts';

const iron = 0x373234, red = 0xb42e1c, brass = 0xc18742, wood = 0x804628;
const sides = [-1, 1];

function water(m: MeshBuilder) {
  m.box(0, 0.083, 0, 0.82, 0.166, 0.82, 0x665446);
  m.cyl(0, 0.16, 0.7, 0, 0.33, 0.201, 8, iron, 0.38);
  m.cyl(0, 0.65, 3.49, 0, 0.146, 0.124, 8, iron, 0.52);
  for (const y of [0.42, 0.7, 2.85, 3.23, 3.45]) m.cyl(0, y, y + 0.082, 0, 0.211, 0.204, 8, brass, 0.54);
  // Stowed over the freight deck, clear of the train and the station sign.
  m.rod([0, 3.11, 0], [0, 3.11, 2.66], 0.139, 0.122, 8, iron, 0.5);
  m.rod([0, 3.11, 2.61], [0, 2.92, 2.81], 0.13, 0.136, 8, brass, 0.61);
  m.cyl(0, 2.24, 2.95, 2.81, 0.186, 0.119, 8, iron);
  m.rod([0, 3.47, 0], [0, 3.2, 1.96], 0.022, 0.022, 4, brass);
  for (const z of [0.38, 1.99, 2.52]) m.rod([0, 3.11, z], [0, 3.11, z + 0.074], 0.164, 0.164, 8, brass, 0.5);
  m.rod([0.14, 1.03, 0], [0.14, 0.883, 0.7], 0.021, 0.021, 4, brass);
  for (let i = 0; i < 19; i++) m.box(0.14, 0.94 + 0.111 * i, 0.7, i % 2 ? 0.046 : 0.019, 0.116, i % 2 ? 0.019 : 0.046, brass, 0.48);
}

/** The platform signal's place at the Halt: its arm comes down when the line is open (places/halt-stages.ts). */
const HALT_SIGNAL = { x: 4.05, z: 9.8 } as const;
export function haltArm(d: Dresser, s: number, clear: boolean): void {
  const f = trackFrame(s + HALT_SIGNAL.z);
  d.place(f.x, f.z, f.yaw, (m) => {
    m.push().translate(-HALT_SIGNAL.x, 1.15 + 3.636, 0.148);
    signalArm(m, clear);
    m.pop();
  }, f.y);
}
function signalArm(m: MeshBuilder, clear: boolean): void {
  m.push().rotate(0, 0, clear ? -Math.PI / 4 : Math.PI / 6);
  m.box(0.804, 0, 0, 1.75, 0.249, 0.064, red);
  m.box(1.346, 0, 0, 0.19, 0.258, 0.074, 0xffefd3);
  m.rod([0, 0, -0.17], [0, 0, 0.15], 0.14, 0.14, 10, clear ? [0.4, 5, 1.6] : [3.3, 0.23, 0.07]);
  m.pop();
}
function signal(m: MeshBuilder, hinges?: Dresser['hinges']) {
  m.cyl(0, 0, 0.49, 0, 0.28, 0.177, 8, iron);
  m.cyl(0, 0.4, 4.16, 0, 0.11, 0.075, 7, 0xeee0b5);
  for (const x of sides) m.box(x * 0.185, 1.965, -0.18, 0.033, 3.58, 0.034, iron);
  for (let i = 0; i < 12; i++) m.box(0, 0.31 + i * 0.289, -0.18, 0.398, 0.025, 0.041, iron);
  m.push().translate(0, 3.636, 0.148);
  const arm = () => {
    m.box(0.804, 0, 0, 1.75, 0.249, 0.064, red);
    m.box(1.346, 0, 0, 0.19, 0.258, 0.074, 0xffefd3);
  };
  const glass = (color: [number, number, number]) => m.rod([0, 0, -0.17], [0, 0, 0.15], 0.14, 0.14, 10, color);
  const danger = () => glass([3.3, 0.23, 0.07]);
  if (hinges) {
    // The yard and platform signals share a command, each on its own pin.
    hinges.part(POINTS.signal, m, { turn: { at: [0, 0, 0], axis: [0, 0, 1], angle: -Math.PI / 4 } }, arm);
    hinges.part(POINTS.signal, m, { to: 0.5 }, danger);
    hinges.part(POINTS.signal, m, { from: 0.5 }, () => glass([0.4, 5, 1.6]));
  }
  m.rod([0, 0, -0.15], [0, 0, 0.133], 0.241, 0.241, 10, iron);
  m.pop();
  m.cyl(0, 4.13, 4.354, 0, 0.125, 0.025, 7, brass, 0.47);
}

function points(m: MeshBuilder) {
  m.box(0, 0.069, 0, 1.04, 0.136, 0.47, iron);
  m.taper(0, 0.133, 0, 0.65, 0.48, 0.349, 0.32, 0.83, iron);
  m.cyl(0, 0.6, 1.45, 0, 0.037, 0.037, 6, iron);
  m.rod([0, 1.42, -0.046], [0, 1.42, 0.046], 0.238, 0.238, 12, red);
  m.rod([0, 0.398, -0.21], [0.56, 1.036, -0.21], 0.046, 0.029, 6, iron);
  m.rod([0.5, 0.966, -0.21], [0.66, 1.15, -0.21], 0.065, 0.043, 6, brass, 0.49);
  m.rod([0, 0.398, -0.261], [0, 0.398, 0.215], 0.099, 0.099, 7, brass, 0.51);
}

function mail(m: MeshBuilder) {
  m.box(0, 1.35, 0, 0.147, 2.7, 0.171, wood);
  m.box(0.48, 2.61, 0, 1.33, 0.159, 0.171, wood);
  m.rod([0, 1.98, 0], [0.563, 2.568, 0], 0.061, 0.061, 4, wood);
  for (const y of [0.32, 2.07, 2.62]) m.box(0, y, 0, 0.175, 0.126, 0.183, iron);
  m.box(0, 0.172, 0, 0.25, 0.344, 0.25, iron);
  m.cyl(0.95, 2.262, 2.56, 0, 0.021, 0.024, 5, iron);
  for (const s of sides) m.rod([0.95, 2.3, 0], [0.95 + s * 0.141, 2.031, 0], 0.024, 0.024, 5, 0x5c3421);
  m.loft([ [1.31, 0.23], [1.42, 0.307], [1.85, 0.218], [2.026, 0.104], [2.087, 0.162] ].map(([y, r]) => ({
    p: [0.95, y, 0], rx: r, rz: r * 0.71, col: 0xc38a50,
  })), 8);
  m.box(0.95, 1.994, 0, 0.298, 0.064, 0.192, 0x4d2923);
}

function cart(m: MeshBuilder) {
  for (const s of sides) {
    m.box(s * 0.416, 0.51, 0, 0.11, 0.141, 2.33, wood);
    m.box(s * 0.427, 1.016, -1.064, 0.065, 0.883, 0.066, iron);
    for (const z of [-0.742, 0.742]) {
      m.push().translate(s * 0.503, 0.282, z);
      m.rod([-0.094, 0, 0], [0.094, 0, 0], 0.069, 0.069, 6, iron);
      for (let i = 0; i < 10; i++) {
        m.push().rotate(Math.PI * i / 5, 0, 0);
        m.box(0, 0.257, 0, 0.084, 0.044, 0.179, iron);
        if (i % 2) m.box(0, 0.139, 0, 0.044, 0.235, 0.029, wood);
        m.pop();
      }
      m.pop();
    }
  }
  m.box(0, 1.449, -1.064, 1.02, 0.076, 0.082, iron);
  for (let i = -4; i <= 4; i++) m.box(0, 0.62, i * 0.249, 1.15, 0.092, 0.239, shade(wood, 1 + i * 0.075));
  for (const [z, y] of [[-0.5, 0.897], [0.424, 0.897], [-0.42, 1.36]]) {
    m.box(0, y, z, 0.831, 0.462, 0.872, 0xb17440);
    for (const s of sides) m.box(0, y, z + s * 0.312, 0.848, 0.483, 0.046, 0x56372b);
  }
}

/** Knee braces and strapped scarf joints on the existing platform fascia. */
function edge(m: MeshBuilder, length: number, halt: boolean) {
  for (const s of sides) {
    // At the Halt the knees run from the platform's own curved bents.
    if (!halt) m.rod([0.3, -1.24, 0], [0.3, -0.24, s * 1.06], 0.093, 0.093, 4, 0x785236);
    m.box(-0.024, -0.198, s * (length / 2 - 0.21), 0.04, 0.29, 0.105, iron);
    for (const y of [-0.12, -0.27]) m.box(-0.047, y, s * (length / 2 - 0.21), 0.028, 0.042, 0.042, brass);
  }
  if (halt) m.box(0.075, -0.22, 0, 0.14, 0.27, length - 0.03, 0x916747);
  m.box(-0.022, -0.051, 0, 0.052, 0.08, length - 0.03, 0xd3b891);
  m.box(0.123, -0.36, 0, 0.176, 0.058, length - 0.03, 0x522e20);
}

/** Both painted sign faces sit 8 cm either side of this unlettered board. */
function nameBoard(m: MeshBuilder) {
  m.box(0, 2.05, 0, 3.33, 0.8, 0.142, 0xe4d2ab);
  for (const s of sides) {
    m.box(s * 1.658, 2.05, 0, 0.089, 0.806, 0.189, wood);
    m.box(0, 2.05 + s * 0.41, 0, 3.52, 0.088, 0.218, wood);
    m.box(s * 1.5, 0.19, 0, 0.196, 0.38, 0.197, iron);
    m.taper(s * 1.5, 2.5, 0, 0.19, 0.184, 0.19, 0.16, 0.16, brass);
    m.rod([s * 1.5, 1.24, 0], [s * 1.1, 1.62, 0], 0.05, 0.05, 4, wood);
  }
}

function haltFittings(d: Dresser, s: number) {
  const f = trackFrame(s);
  // Dress Town's existing poles, working lanterns and tank in their own frames.
  d.place(f.x, f.z, f.yaw, m => {
    for (const z of [-15.2, 15.2]) {
      nameBoard(m.push().translate(-4.2, 1.15, z));
      m.pop();
    }
    for (const z of [-13, -4.2, 6.6, 14.5]) {
      m.push().translate(-6.1, 1.15, z);
      m.taper(0, 0, 0, 0.394, 0.344, 0.394, 0.65, 0.65, iron);
      for (const y of [0.31, 0.73, 2.635, 3.024]) m.box(0, y, 0, 0.254, 0.066, 0.254, brass, 0.46);
      m.cyl(0, 3.23, 3.419, 0, 0.069, 0.015, 5, brass);
      m.pop();
    }
  }, f.y);
  const x = f.x - 7.2 * Math.cos(f.yaw) + 27 * Math.sin(f.yaw);
  const z = f.z + 7.2 * Math.sin(f.yaw) + 27 * Math.cos(f.yaw);
  d.place(x, z, 0.3, m => {
    // Sleeve over the square delivery chute, flanged outlet and pull handle.
    m.rod([1.2, 8.5, 0.9], [2.7, 7, 2], 0.208, 0.173, 8, iron, 0.42);
    m.cyl(2.7, 6.526, 7.072, 2, 0.194, 0.161, 8, iron, 0.53);
    for (const y of [6.51, 6.896]) m.cyl(2.7, y, y + 0.062, 2, 0.22, 0.22, 8, brass, 0.5);
    m.box(2.66, 4.9, 1.98, 0.34, 0.067, 0.067, brass);
  });
}

/** The front 1.6 m of each platform stays clear for boarding. */
export function stationEquipment(d: Dresser, s: number, side: -1 | 1) {
  if (side < 0) {
    haltFittings(d, s);
    laySiding(d);
  }
  const stand = (build: (m: MeshBuilder) => void, x: number, z: number, yaw = 0, radius = 0, height = 0, floor?: number) => {
    const f = trackFrame(s + z);
    const y = floor ?? f.y + 1.15;
    d.place(f.x, f.z, f.yaw, m => {
      m.push().translate(side * x, y - f.y, 0).rotate(0, yaw, 0);
      // (the cart and the mail are models; the plain shapes stand in when the pack does not come)
      const piece = build === cart ? 'baggage_cart' : build === mail ? 'mail_crane' : null;
      if (side > 0 && build === signal) d.far(88, () => signal(m, d.hinges));
      else if (!piece || !made(m, piece, 0, 0, 0, 0)) d.far(88, () => build(m), 'railway equipment');
      m.pop();
    }, f.y);
    if (build === cart) d.solid(f.x, f.z, f.yaw, y, side * x, 0.72, 0, 0.54, 0.72, 1.09);
    if (radius) d.post(f.x + side * x * Math.cos(f.yaw), y, f.z - side * x * Math.sin(f.yaw), radius, height);
  };
  const length = side < 0 ? 4.4 : 3.75, half = side < 0 ? 3 : 1.5;
  // (ours: the room only draws this trim, 7 cm out over the platform's own solid edge. Solid, it caught whoever rode past on the loco)
  for (let i = -half; i <= half; i++) stand(m => past(m, () => edge(m, length, side < 0)), 1.88, i * length, side < 0 ? Math.PI : 0);
  if (side < 0) {
    // Beyond Sam and Sato, clear of the approach from the hitching rail.
    stand(signal, HALT_SIGNAL.x, HALT_SIGNAL.z, 0, 0.18, 4.16);
    stand(mail, 5.72, 9.97, -Math.PI / 2, 0.12, 2.7);
    stand(cart, 4.04, 11.61);
    stand(points, 3.86, 13.66, 0, 0.24, 1.55);
  } else {
    // Freight to the west, away from the stair landings and the people
    // at the coach steps. The cave floor climbs at the end of the deck,
    // so park the cart on the level ground beside the ore incline.
    stand(signal, 3.6, -7, Math.PI, 0.18, 4.16);
    stand(mail, 5.83, -3.4, -Math.PI / 2, 0.12, 2.7);
    stand(points, 5.14, -7.21, 0, 0.24, 1.55);
    stand(water, 4.06, -4.7, Math.PI / 2, 0.24, 3.48);
    stand(cart, 11.9, -9.25, 0, 0, 0, UNDERHALT_Y);
  }
}
