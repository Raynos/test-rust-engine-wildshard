import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import type { Zone, ZoneCtx } from '../zone.ts';
import { PI, SIDES, TAU, V, beam, brass, redwood } from './craft.ts';
import type { P } from './craft.ts';
import { caption } from './lettering.ts';

const marine: Paint = { color: [0x264452, 0x497783], grain: true };
const pine: Paint = { color: [0x663c40, 0xad6547], grain: true };
const paper: Paint = { color: [0xe29852, 0xffe6ac] };
const ivory: Paint = { color: 0xfff3d6 };
const ink: Paint = { color: 0x623146 };
const seal: Paint = { color: 0xbd392c };
const labels = ['MANIFEST', 'DISTRESS', 'MISSING', 'SECURED', 'MENDED'];
const colors = [0x384467, 0xb52e24, 0x9e3649, 0x33654b, 0x456490];
const faceOf = { waiting: 0, at_risk: 1, lost: 2, saved: 3, repaired: 4 };

function drum(b: MeshBuilder): void {
  const apothem = 0.174;
  const height = apothem * 2 * Math.tan(PI / labels.length);
  b.pole(V(-0.841, 0, 0), V(0.841, 0, 0), 0.043, 8, brass);
  for (let j = 0; j < labels.length; j++) {
    b.push().rotateX(j * TAU / labels.length);
    b.box(1.434, height, 0.018, { color: colors[j] }, 0, 0, apothem - 0.009);
    b.box(1.462, 0.016, 0.018, brass, 0, height / 2, apothem - 0.009);
    const close = detail(b, 'near');
    b.push().translate(0, 0, apothem + 0.005);
    caption(b, labels[j], 0.151, 1.23, ivory);
    b.pop();
    close();
    b.pop();
  }
  for (const s of SIDES) b.pole(V(s * 0.713, 0, 0), V(s * 0.757, 0, 0), 0.217, 10, brass);
}

function manifest(b: MeshBuilder): void {
  b.push().translate(-0.398, 1.12, 0.103).rotateZ(-0.058);
  b.box(0.629, 0.688, 0.016, paper);
  const close = detail(b, 'near');
  b.box(0.574, 0.023, 0.011, ink, 0, 0.165, 0.008);
  b.push().translate(0, 0.24, 0.013);
  caption(b, 'CARGO', 0.083, 0.479, ink);
  b.pop();
  for (let j = 0; j < 6; j++) {
    const w = 0.155 + 0.034 * ((j * 3) % 5);
    b.box(w, 0.014, 0.008, ink, -0.248 + w / 2, 0.102 - j * 0.064, 0.012);
    b.box(0.059, 0.014, 0.008, ink, 0.2, 0.102 - j * 0.064, 0.012);
  }
  b.push().translate(0.212, -0.227, 0.031).rotateX(PI / 2).cyl(0.073, 0.067, 0.017, 9, seal).pop();
  b.torus(0.041, 0.011, 4, 8, brass, 0.212, -0.227, 0.033);
  close();
  b.pop();
  b.push().translate(0.351, 1.123, 0.102).rotateZ(0.082);
  b.box(0.693, 0.606, 0.016, paper);
  b.push().translate(0, -0.211, 0.018);
  caption(b, 'EASTGATE', 0.057, 0.571, ink);
  b.pop();
  // Corwin’s striped balloon and the little hull suspended under it.
  b.push().translate(0, 0.116, 0.021).scale(1, 0.595, 1).rotateX(PI / 2)
    .cyl(0.241, 0.241, 0.011, 16, seal).pop();
  b.push().translate(0, 0.116, 0.032).scale(0.606, 0.595, 1).rotateX(PI / 2)
    .cyl(0.241, 0.241, 0.011, 14, ivory).pop();
  b.push().translate(0, 0.116, 0.046).scale(0.272, 0.595, 1).rotateX(PI / 2)
    .cyl(0.241, 0.241, 0.011, 12, seal).pop();
  b.quad(V(-0.161, -0.061, 0.038), V(-0.104, -0.132, 0.038), V(0.092, -0.132, 0.038), V(0.183, -0.041, 0.038), ink);
  for (const s of SIDES) b.box(0.012, 0.091, 0.008, ink, s * 0.099, -0.039, 0.019);
  b.pop();
}

/** Fixed to the pier beside the last pair of bollards. Leave the
 * centre aisle and both east and west approaches clear. */
export function dispatchBoard(z: Zone, x: number, y: number, depth: number): void {
  const k = z.kit('kitewick').at(x - 2.5, y, depth + 1.817, PI);
  const b = k.b;
  b.box(1.716, 1.741, 0.134, beam, 0, 1.503, -0.127);
  for (let j = 0; j < 5; j++) b.box(1.684, 0.171, 0.161, pine, 0, 0.773 + j * 0.181, 0);
  b.box(1.837, 0.078, 0.278, brass, 0, 0.675, 0.016);
  b.box(1.643, 0.396, 0.347, marine, 0, 2.216, 0.114);
  b.push().translate(0, 2.229, 0.293);
  caption(b, 'DISPATCH', 0.167, 1.341);
  b.pop();
  // A hood shields the other faces of the rotating drum. Its brass
  // lip clears the circumscribed radius even at the corners of a turn.
  for (const s of SIDES) {
    b.box(1.649, 0.067, 0.383, beam, 0, 1.809 + 0.254 * s, 0.237);
    b.box(1.643, 0.145, 0.079, marine, 0, 1.809 + 0.192 * s, 0.413);
    b.box(1.672, 0.024, 0.091, brass, 0, 1.809 + 0.138 * s, 0.421);
    b.box(0.084, 0.527, 0.451, pine, s * 0.792, 1.809, 0.212);
  }
  const trim = detail(b, 'throughMid');
  manifest(b);
  for (const s of SIDES) {
    const xp = s * 0.836;
    const all = detail(b, 'always');
    b.box(0.147, 2.761, 0.188, redwood, xp, 1.259, 0);
    all();
    b.box(0.193, 0.166, 0.243, marine, xp, 0.084, 0);
    b.box(0.191, 0.046, 0.236, brass, xp, 0.191, 0);
    b.box(0.136, 0.213, 0.354, marine, xp, 1.809, 0.159);
    b.pole(V(xp, 1.809, 0.194), V(xp + s * 0.127, 1.809, 0.194), 0.061, 8, brass);
    b.push().translate(0, 2.523, s * 0.157).rotateX(s * 0.414)
      .box(2.047, 0.092, 0.397, marine).box(2.09, 0.091, 0.041, brass, 0, -0.027, s * 0.196).pop();
    b.blob(0.031, 0.031, 0.029, 0, brass, s * 0.375, 1.371, 0.139);
  }
  b.box(2.164, 0.064, 0.07, brass, 0, 2.622, 0);

  trim();
  k.solid(0, 1.19, 0.019, 0.9, 1.19, 0.144);
  const roller = z.piece(({ b }) => drum(b));
  roller.name = 'Wharf dispatch • cargo';
  roller.position.copy(k.world(0, 1.809, 0.193));
  roller.rotation.set(0, PI, 0, 'YXZ');
  function turn(dt: number, { rpg }: ZoneCtx) {
    const target = -faceOf[rpg.ferry.status as keyof typeof faceOf] * TAU / labels.length;
    roller.rotation.x = !dt ? target : roller.rotation.x + Math.max(-7 * dt, Math.min(7 * dt, target - roller.rotation.x));
  }
  z.onBind.push(ctx => turn(0, ctx));
  z.ticks.push(turn);
}
