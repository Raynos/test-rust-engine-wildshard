import type { Group } from 'three';
import { Rng } from '../../util/rng.ts';
import { Kit } from '../kit.ts';
import { sunrise } from './sunrise.ts';
import { lineKnot } from './lashing.ts';
import { detail } from '../artDistance.ts';
import { P, PI, SIDES, TAU, V, bake, beam, bell, boards, brass, hemp, redwood, stay } from './craft.ts';
import type { Pose } from './craft.ts';

/** Athwartship boards share a saw-cut with the support right below.
 * The main street is one box so a boost down the street sees no joins. */
export function lattice(k: Kit): void {
  const b = k.b;
  const floor = (x: number, z: number, w: number, d: number, seed: number) => {
    b.push().translate(x, 0, z);
    const slats = detail(b, 'near');
    boards(b, w, d, seed, z === 0);
    slats();
    const distant = detail(b, 'beyondNear');
    b.box(w, 0.16, d, { color: z === 0 ? 0xd09c76 : 0xc98960, grain: 'x' }, 0, -0.08, 0);
    distant();
    k.solid(x, -0.14, z, w / 2, 0.14, d / 2);
    b.pop();
  };
  floor(0, 0, 50, 6, 2718);
  for (const s of SIDES) {
    floor(0, s * 7.5, 38, 9, 1132 + s);
    floor(0, s * 13.5, 22, 3, 1250 + s);
    floor(0, s * 16.5, 8, 3, 3462 + s);
    for (const [x, z, w] of [[0, 17.8, 8.5], [7.5, 14.8, 7], [-7.5, 14.8, 7],
      [15, 11.8, 8.3], [-15, 11.8, 8.3], [22, 2.84, 6.4], [-22, 2.84, 6.4]]) {
      b.box(w, 0.52, 0.36, beam, x, -0.37, z * s);
      b.box(w + 0.14, 0.12, 0.4, brass, x, -0.23, z * s);
    }
    // The keel is a pair of vaulted trusses. Keep the spaces between
    // cross ties open for the view back through the square.
    for (const [z, reach] of [[1, 25], [5, 19], [10.4, 19], [13.8, 11]]) {
      b.box(reach * 2 + 0.18, 0.35, 0.36, redwood, 0, -0.33, z * s);
      const truss = detail(b, 'throughMid');
      const n = Math.ceil(reach / 3.6);
      let last = V(-reach, -0.52, z * s);
      for (let j = -n; j < n; j++) {
        const x = reach * (j + 1) / n;
        const y = -0.52 - (1 - (x / reach) ** 2) * (1.82 - z * 0.081);
        const point = V(x, y, z * s);
        const apex = V((last.x + x) / 2, -0.32, z * s);
        b.beam(last, point, 0.21, beam);
        b.beam(last, apex, 0.14, redwood).beam(apex, point, 0.14, redwood);
        if (j % 2 === 0) b.box(0.31, 0.35, 0.32, brass, x, y, z * s);
        last = point;
      }
      truss();
    }
    for (const [x, reach] of [[1.4, 18], [3.65, 18], [7.5, 15], [10.8, 15], [14.5, 12], [18.8, 12], [24.8, 3]]) {
      b.box(0.34, 0.58, reach * 2 + 0.15, beam, s * x, -0.44, 0);
    }
    b.beam(V(0, -2.4, 0), V(s * 25, -0.6, 0), 0.46, redwood);
    b.beam(V(0, -2.4, 0), V(0, -0.6, s * 18), 0.46, redwood);
    for (const d of SIDES) {
      // Canted outriggers carry the big reefing eyes.
      const tip = V(s * 18.55, -0.3, d * 11.5);
      b.pole(V(0, -2.3, 0), tip, 0.28, 7, redwood, 0.19);
      const lines = detail(b, 'throughMid');
      stay(b, V(0, -2.52, 0), tip, 0.45, 0.095);
      b.ring(0.7, 0.13, 6, 14, brass, tip.x, -0.98, tip.z);
      b.box(0.34, 1, 0.38, beam, tip.x, -0.66, tip.z);
      lines();
      const eyes = detail(b, 'throughMid');
      // Hopping rings on the four corners of the plaza.
      const x = s * 3.28, z = d * 2.4;
      b.cyl(0.59, 0.61, 0.032, 16, beam, x, 0, z);
      b.ring(0.44, 0.074, 5, 18, brass, x, 0.055, z);
      b.box(0.45, 0.13, 0.23, redwood, x, 0.084, z + d * 0.43);
      b.cyl(0.055, 0.066, 0.044, 6, brass, x, 0.145, z + d * 0.43);
      eyes();
    }
    // Dry-brush trim on the runners at the boarding lip.
    for (const sign of SIDES) {
      b.box(16, 0.021, 0.17, { color: P.sail }, s * 16.9, 0.006, sign * 2.52);
      for (let i = 0; i < 5; i++) {
        const x = s * (16 + i * 1.75);
        b.beam(V(x, 0.02, sign * 2.27), V(x + s * 0.56, 0.02, sign * 1.59), 0.13, { color: P.ivory }, 0.03);
      }
    }
  }
  b.lathe([[0.01, -2.86], [0.49, -2.72], [0.9, -2.28], [1.65, -2.1], [1.9, -1.96], [1.9, -1.77], [1.4, -1.61], [1.2, -0.15]], 16, beam);
  const bands = detail(b, 'throughMid');
  b.ring(1.89, 0.1, 5, 22, brass, 0, -1.82, 0);
  b.ring(0.7, 0.1, 5, 16, brass, 0, -2.46, 0);
  bands();
}

/** At Tam's west wall, hang the very same slope on the support and on
 * the steps. The ramp is narrow enough that the full main street stays clear. */
export function roofRun(k: Kit): void {
  sunrise(k.b);
  const b = k.b, x = -20.35;
  // The stair hangs outside the deck edge. Carry each foot back to
  // the hull and bind the three housings with one outer stringer.
  b.box(0.298, 0.263, 6.753, beam, x - 1.12, -0.552, -8.63);
  const rise = 4.8, run = 8, angle = Math.atan2(rise, run);
  const length = Math.hypot(run, rise);
  b.push().translate(x, rise / 2, -5.45).rotateX(angle);
  boards(b, 2.7, length, 635, true, 0.31);
  for (const s of SIDES) b.box(0.21, 0.36, length, beam, s * 1.2, -0.21, 0);
  b.pop();
  k.solids.push({
    x, y: rise / 2 - Math.cos(angle) * 0.12, z: -5.45 - Math.sin(angle) * 0.12,
    hx: 1.35, hy: 0.12, hz: length / 2, yaw: 0, pitch: angle, surface: 'wood',
  });
  b.push().translate(x, rise, -10.725);
  boards(b, 2.7, 2.55, 636, true, 0.31);
  b.pop();
  k.solid(x, rise - 0.135, -10.725, 1.35, 0.135, 1.275);
  for (const z of [-5.45, -9.45, -11.8]) {
    const h = z > -9 ? rise / 2 : rise;
    b.box(0.521, 0.214, 0.475, brass, x - 1.12, -0.562, z);
    b.box(2.927, 0.296, 0.244, beam, -20.161, -0.482, z);
    b.boxOn(0.35, h + 0.5, 0.34, redwood, x - 1.12, -0.65, z);
    b.boxOn(0.4, 0.23, 0.4, brass, x - 1.12, h - 0.63, z);
    b.beam(V(-18.8, -0.44, z), V(x - 1.12, h - 0.26, z), 0.25, beam);
  }
}

/** Water is a separate shallow bowl. Counter-rotate it against the deck so
 * it piles up by one lip when the town banks. */
export function fountain(parent: Group, k: Kit, deck = parent): Pose {
  const b = k.b;
  b.cyl(2.28, 2.34, 0.11, 32, beam);
  b.cyl(2.08, 2.18, 0.11, 32, { color: P.cedar }, 0, 0.11, 0);
  b.lathe([[1.36, 0.21], [1.49, 0.3], [1.75, 0.69], [1.81, 0.75], [1.8, 0.81],
    [1.65, 0.84], [1.49, 0.63], [1.45, 0.3], [0.01, 0.28]], 32, { color: [P.oak, P.chalk], ao: [0.7, 1] });
  b.ring(1.74, 0.055, 5, 32, brass, 0, 0.77, 0);
  b.ring(1.54, 0.062, 5, 32, brass, 0, 0.34, 0);
  k.solid(0, 0.39, 0, 1.35, 0.39, 1.35, 'wood', PI / 4);
  for (let i = 0; i < 16; i++) {
    b.push().rotateY(i * TAU / 16);
    b.beam(V(0, 0.27, 1.55), V(0, 0.7, 1.78), 0.075, brass);
    b.box(0.25, 0.035, 0.15, brass, 0, 0.23, 1.9);
    b.pop();
  }
  b.lathe([[0.68, 0.25], [0.37, 0.96], [0.29, 1.04], [0.23, 1.36], [0.71, 1.53], [0.83, 1.73], [0.82, 1.81], [0.01, 1.79]], 18, brass);
  k.solid(0, 1.22, 0, 0.43, 0.56, 0.43);
  b.cyl(0.76, 0.78, 0.045, 18, { color: 0x88caba, kind: 5 }, 0, 1.81, 0);
  const knot = detail(b, 'near');
  b.push().translate(0, 0.561, 1.777).rotateX(0.46).scale(0.93);
  lineKnot(b);
  b.pop();
  knot();
  const water = new Kit();
  water.b.cyl(1.54, 1.36, 0.23, 32, { color: [0x4f8080, 0x8ac6bd], kind: 5, sss: 0.25 }, 0, -0.23, 0);
  const rng = new Rng(1191);
  for (let i = 0; i < 8; i++) {
    b.push().rotateY(i * TAU / 8);
    const p = (t: number) => V(0, 1.835 - 1.3 * t * t, 0.76 + 0.56 * t);
    for (let j = 0; j < 5; j++) b.pole(p(j / 5), p((j + 1) / 5), 0.038, 4, { color: 0xb6dfcc, sss: 0.55, sway: 0.04 });
    b.pop();
    water.b.push().rotateY(i * TAU / 8);
    water.b.ring(0.15, 0.024, 3, 10, { color: 0xd8efdb }, 0, 0.015, 1.3);
    for (let j = 0; j < 5; j++) water.b.blob(0.025, 0.046, 0.022, 0, { color: 0xeef8cd, sway: 0.15 }, rng.range(-0.18, 0.18), rng.range(0.04, 0.17), 1.3);
    water.b.pop();
  }
  const bowl = bake(parent, water, 'Fountain • tide', false);
  bowl.position.y = 0.62;
  return (t, f) => {
    bowl.rotation.z = -Math.max(-0.09, Math.min(0.09, deck.rotation.z)) + 0.01 * Math.sin(2.7 * t);
    bowl.rotation.x = -Math.max(-0.055, Math.min(0.055, deck.rotation.x)) + f * 0.024 * Math.sin(4.1 * t);
  };
}

/** Slim fairleads alongside the two boarding lips. Each of four lines
 * runs over a brass roller at 2.85 m and back to the paired drums. */
export function fairleads(k: Kit): void {
  const b = k.at(0, 0, 0).b;
  for (const s of SIDES) for (const d of SIDES) {
    b.push().translate(s * 24.39, 0, d * 2.76);
    b.boxOn(0.28, 3.15, 0.3, beam, 0, -0.22, 0);
    b.beam(V(-1.43 * s, -0.29, 0), V(0, 2.53, 0), 0.15, redwood);
    const mechanism = detail(b, 'throughMid');
    b.boxOn(0.37, 0.5, 0.41, redwood, 0, 0.02, 0);
    for (const y of [0.44, 2.41, 2.59]) b.boxOn(0.35, 0.088, 0.33, brass, 0, y, 0);
    b.push().translate(0, 2.85, 0).rotateX(PI / 2);
    b.cyl(0.26, 0.27, 0.39, 8, redwood, 0, -0.195, 0);
    b.cyl(0.13, 0.13, 0.44, 8, brass, 0, -0.22, 0);
    b.pop();
    b.push().translate(-0.96 * s, 0.55, 0).rotateX(PI / 2);
    b.cyl(0.27, 0.27, 0.3, 9, hemp, 0, -0.15, 0);
    for (const q of SIDES) b.cyl(0.34, 0.34, 0.09, 8, { color: P.brick }, 0, q * 0.15 - 0.045, 0);
    b.pop();
    b.beam(V(-0.71 * s, 0.48, 0), V(0.21 * s, 2.84, 0), 0.071, hemp);
    b.boxOn(0.25, 0.56, 0.18, beam, -0.96 * s, 0, d * 0.25);
    mechanism();
    b.pop();
  }
  for (const s of SIDES) {
    b.beam(V(1.94 * s, -0.47, 17.47), V(0, 3.48, 17.47), 0.22, beam);
    b.beam(V(1.91 * s, -0.47, 15.26), V(0.55 * s, 2.42, 17.47), 0.16, redwood);
  }
  b.box(1.47, 0.26, 0.34, redwood, 0, 2.68, 17.47);
  const fitting = detail(b, 'throughMid');
  b.torus(0.36, 0.13, 5, 12, brass, 0, 3.31, 17.47);
  bell(b, 0, 1.81, 17.47, 1.1);
  fitting();
  const knot = detail(b, 'near');
  b.push().translate(0, 2.697, 17.265);
  lineKnot(b);
  b.pop();
  knot();
}
