// Silhouettes for the draw beyond ten metres, and for display racks.
// Dimensions and axes match the working guns, including the dropped stocks.
import type { WeaponClass } from '../../cuts/types.ts';
import type { Col, MeshBuilder } from './build.ts';
import { shade } from './build.ts';

export function ironFar(m: MeshBuilder, cls: WeaponClass, wood: Col, steel: Col, trim: Col) {
  const bright = shade(steel, 1.7);
  if (cls === 'revolvers') {
    m.push().translate(0, -0.012, -0.012).rotate(0.29, 0, 0);
    m.taper(0, -0.04, 0, 0.032, 0.08, 0.046, 0.89, 0.88, wood, 0.25);
    m.box(0, -0.08, 0.01, 0.036, 0.011, 0.05, trim, 0.61);
    m.pop();
    m.box(0, 0.025, 0.031, 0.028, 0.061, 0.101, steel, 0.6);
    m.rod([0, 0.026, 0.006], [0, 0.026, 0.071], 0.027, 0.027, 6, bright, 0.58);
    m.rod([0, 0.04, 0.075], [0, 0.04, 0.28], 0.013, 0.011, 5, steel, 0.6);
    m.box(0, 0.058, 0.262, 0.006, 0.014, 0.016, trim, 0.75);
    m.box(0, -0.017, 0.04, 0.009, 0.007, 0.066, trim, 0.67);
    m.box(0, -0.009, 0.071, 0.009, 0.02, 0.007, trim, 0.67);
    m.rod([0, 0.047, -0.018], [0, 0.079, -0.042], 0.008, 0.005, 4, bright, 0.5);
  } else if (cls === 'lever' || cls === 'coachgun' || cls === 'buffalo') {
    const coach = cls === 'coachgun', lever = cls === 'lever';
    const end = coach ? 0.61 : lever ? 0.83 : 1.01;
    const butt = coach ? -0.3 : lever ? -0.34 : -0.36;
    const y = coach ? 0.03 : lever ? 0.034 : 0.036;
    m.push().rotate(Math.PI / 2, 0, 0);
    m.loft([
      { p: [0, butt, 0.068], rx: 0.027, rz: 0.071, col: wood },
      { p: [0, -0.15, 0.037], rx: 0.023, rz: 0.054, col: wood },
      { p: [0, -0.056, 0.023], rx: 0.019, rz: 0.027, col: wood },
      { p: [0, 0.04, 0], rx: 0.019, rz: 0.028, col: wood },
    ], 5);
    m.pop();
    m.box(0, -0.066, butt, 0.04, 0.129, 0.011, trim, 0.54);
    m.box(0, 0.022, 0.09, coach ? 0.052 : 0.038, 0.069, 0.15, lever ? trim : bright, 0.62);
    m.rod([0, 0.003, 0.15], [0, 0.003, end * 0.55], 0.026, 0.021, 5, wood, 0.24);
    if (coach) {
      for (const x of [-0.014, 0.014]) m.rod([x, y, 0.15], [x, y, end], 0.0145, 0.014, 6, steel, 0.7);
    } else {
      m.rod([0, y, 0.15], [0, y, end], 0.018, 0.013, 6, steel, 0.7);
      if (lever) m.rod([0, 0.007, 0.4], [0, 0.007, 0.8], 0.01, 0.009, 5, steel, 0.67);
      else m.box(0, 0.057, -0.066, 0.01, 0.014, 0.12, steel, 0.52);
    }
    m.box(0, y + 0.018, end - 0.022, 0.008, 0.016, 0.013, trim, 0.65);
    m.box(0, -0.029, 0.062, 0.01, 0.01, 0.098, steel, 0.46);
    m.box(0, -0.019, 0.111, 0.01, 0.028, 0.008, steel, 0.46);
    m.box(0, 0.057, 0.052, 0.013, 0.023, 0.009, steel, 0.51);
    m.box(0, 0.024, 0.098, coach ? 0.054 : 0.041, 0.014, 0.042, lever ? steel : trim, 0.56);
  } else if (cls === 'crank') {
    m.push().rotate(Math.PI / 2, 0, 0);
    m.loft([
      { p: [0, -0.3, 0.068], rx: 0.027, rz: 0.071, col: wood },
      { p: [0, -0.15, 0.037], rx: 0.023, rz: 0.054, col: wood },
      { p: [0, 0.03, 0.002], rx: 0.019, rz: 0.028, col: wood },
    ], 5);
    m.pop();
    m.box(0, -0.066, -0.3, 0.04, 0.129, 0.011, trim, 0.54);
    m.rod([0, 0.036, 0.012], [0, 0.036, 0.18], 0.043, 0.043, 6, shade(trim, 0.63), 0.62);
    // the cluster as one bright bar in its two bands: with the barrels cut apart on
    // a dark core it went black at ten metres, and the change showed
    m.rod([0, 0.036, 0.18], [0, 0.036, 0.525], 0.035, 0.034, 6, shade(steel, 3.6), 0.7);
    for (const [z, d] of [[0.425, 0.03], [0.492, 0.016]] as const) m.rod([0, 0.036, z], [0, 0.036, z + d], 0.044, 0.044, 6, trim, 0.62);
    m.rod([-0.022, 0.08, 0.078], [-0.022, 0.1095, 0.078], 0.053, 0.051, 8, shade(trim, 0.36), 0.5);
    m.box(0, -0.018, 0.085, 0.012, 0.03, 0.1, steel, 0.46);
    m.rod([0.045, 0.03, 0.07], [0.12, -0.012, 0.07], 0.013, 0.012, 4, wood, 0.2);
  } else if (cls === 'knife' || cls === 'sabre') {
    const end = cls === 'knife' ? 0.345 : 0.93;
    m.rod([0, 0, -0.065], [0, 0, 0.062], 0.017, 0.016, 5, wood, 0.16);
    m.box(0, 0, 0.06, 0.027, 0.119, 0.018, trim, 0.57);
    m.poly([[0, -0.029, 0.061], [0, -0.012, end * 0.86], [0, 0.036, end], [0, 0.026, 0.061]], bright, 0.7, 0, true);
  } else if (cls === 'pick' || cls === 'maul' || cls === 'hatchet') {
    const end = cls === 'pick' ? 0.66 : cls === 'maul' ? 0.75 : 0.342;
    m.rod([0, 0, cls === 'hatchet' ? -0.1 : -0.36], [0, 0, end], 0.018, 0.015, 5, wood, 0.16);
    if (cls === 'pick') {
      for (const s of [-1, 1]) m.rod([0, 0, end], [0, 0.32 * s, 0.59], 0.028, 0.004, 4, bright, 0.55);
    } else m.box(0, cls === 'hatchet' ? 0.036 : 0, end, 0.078, 0.21, 0.098, bright, 0.57);
  } else if (cls === 'lariat') {
    for (let i = 0; i < 10; i++) {
      const a = i * Math.PI / 5, b = a + Math.PI / 5;
      m.rod([0, 0.16 * (Math.cos(a) - 1), 0.16 * Math.sin(a)], [0, 0.16 * (Math.cos(b) - 1), 0.16 * Math.sin(b)], 0.019, 0.019, 4, 0xbd8a54, 0.12);
    }
  } else {
    for (const x of [-0.018, 0, 0.018]) {
      const y = x === 0 ? 0.017 : -0.01;
      m.rod([x, y, -0.1], [x, y, 0.1], 0.018, 0.018, 5, 0xa22e21, 0.14);
    }
    m.box(0, 0, 0, 0.073, 0.06, 0.026, 0xbd8a54, 0.06);
    m.rod([0, 0.017, 0.1], [0, 0.05, 0.15], 0.005, 0.004, 4, steel, 0);
  }
}

/** Stock for Fitch's existing room batch. Same silhouettes as the
 * guns carried by people in the street. No separate draws or colliders. */
export function rackGun(m: MeshBuilder, x: number, y: number, z: number, seed: number) {
  const k = seed % 3, cls = (['lever', 'coachgun', 'buffalo'] as const)[k];
  const scale = 1.16 / [1.17, 0.91, 1.37][k];
  const centre = [0.245, 0.155, 0.325][k];
  m.push().translate(x, y, z).rotate(0, Math.PI / 2, 0).scale(scale).translate(0, 0, -centre);
  ironFar(m, cls, seed % 2 ? 0x4a2818 : 0x3d271f, seed % 4 ? 0x39384a : 0x625e63, seed % 5 ? 0xcc9b52 : 0xb6bbc1);
  // In grip space the butt drops 68 mm at the heel and 37 at the
  // comb. Seat the rear peg halfway between, and the front under wood.
  const butt = [-0.34, -0.30, -0.36][k];
  for (const [along, bottom] of [[(butt - 0.15) / 2, -0.112], [k === 1 ? 0.252 : 0.35, -0.019]]) {
    const h = bottom - 0.009;
    m.rod([0.064, h, along], [-0.049, h, along], 0.012, 0.012, 6, 0x896341, 0.22);
    m.rod([-0.049, h, along], [-0.049, h + 0.034, along], 0.012, 0.009, 6, 0xbb8951, 0.39);
  }
  m.pop();
}

export function trayGun(m: MeshBuilder, x: number, y: number, z: number, yaw: number) {
  m.push().translate(x, y + 0.007, z).rotate(0, yaw + Math.PI / 2, Math.PI / 2).scale(0.71);
  ironFar(m, 'revolvers', 0x4a2818, 0x49495a, 0xd8a44b);
  m.pop();
}
