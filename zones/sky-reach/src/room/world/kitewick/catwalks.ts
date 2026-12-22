import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import { P, PI, SIDES, V, beam, brass, hemp, redwood } from './craft.ts';

const fogGlass: Paint = { color: [0xff8a3a, 0xffe7ab], kind: KIND.glow, emissive: 1.54 };
const claret: Paint = { color: [P.plum, P.red], grain: 'y' };

/** Doors to the two windlasses. A low copper sill shields the valve
 * from spray and a short folding ladder sits outside the coaming. */
function hatch(b: MeshBuilder): void {
  b.box(6.88, .22, 2.31, beam, 0, -2.41, 16.6);
  b.box(5.28, 1.92, .65, beam, 0, -1.46, 15.76);
  b.box(6.95, .134, .2, brass, 0, -2.36, 17.73);
  b.box(5.82, .24, .97, redwood, 0, -.69, 16.09);
  for (const s of SIDES) {
    b.box(.98, 1.61, .123, claret, .52 * s, -1.54, 16.12);
    b.box(1.19, .64, .13, fogGlass, 1.78 * s, -1.35, 16.133);
    b.box(.16, 1.82, .22, redwood, 1.1 * s, -1.47, 16.15);
    b.box(.18, 2.22, .19, redwood, 3.31 * s, -1.42, 17.51);
    b.beam(V(2.52 * s,-2.4,16.48), V(4.24 * s,-.43,14.68), .234, redwood);
  }
  const close = detail(b, 'throughMid');
  for (const s of SIDES) {
    b.box(2.43, .122, .18, beam, 2.13 * s, -1.52, 17.55);
    b.box(.16, .94, .15, beam, .98 * s, -1.97, 17.56);
    b.box(.19, .105, .17, brass, .98 * s, -1.5, 17.56);
    for (let i = 0; i < 4; i++) {
      b.box(.074, .83, .08, redwood, s * (1.42 + .478 * i), -1.97, 17.55);
    }
    b.box(.114, 2.17, .118, beam, s * .426, -1.29, 17.89);
    b.box(.137, .19, .168, brass, s * .426, -.275, 17.87);
  }
  for (let i = 0; i < 7; i++) b.box(.96, .081, .125, brass, 0, -.436 - i * .298, 17.927);
  close();
  const joinery = detail(b, 'near');
  for (const s of SIDES) {
    for (let i = -1; i <= 1; i++) b.box(.053, .68, .093, redwood, s * 1.78 + .29 * i, -1.35, 16.217);
    b.box(1.23, .05, .098, redwood, s * 1.78, -1.28, 16.21);
    b.box(1.49, .107, .342, redwood, s * 1.78, -1.692, 16.167);
    b.box(.17, .41, .072, beam, .16 * s, -1.48, 16.195);
    b.blob(.069, .082, .073, 0, brass, .16 * s, -1.48, 16.236);
    b.box(.263, .062, 1.89, brass, s * 3.14, -2.52, 16.61);
    for (let i = 0; i < 2; i++) {
      b.box(.82, .094, .05, beam, s * .55, -1 - .927 * i, 16.188);
      b.box(.176, .12, .16, brass, s * .919, -1 - .927 * i, 16.235);
    }
  }
  for (let i = 0; i < 8; i++) {
    b.box(6.41, .081, .224, redwood, 0, -2.533, 15.719 + i * .259);
  }
  joinery();
}

/** Lash the loaded line drums against the lee rail. A repair cage
 * follows the underside of each boarding lip back toward the village. */
function lineDrums(b: MeshBuilder): void {
  for (const d of SIDES) {
    b.push().translate(21.88, -1.114, d * 1.573);
    b.pole(V(-1, 0, 0), V(1, 0, 0), .376, 8, hemp);
    b.pole(V(-1.41, 0, 0), V(1.41, 0, 0), .149, 6, brass);
    for (const s of SIDES) {
      b.pole(V(.88 * s,0,0), V(1.046 * s,0,0), .552, 9, claret);
      b.box(.16, .94, .218, beam, 1.174 * s, .253, 0);
      b.beam(V(1.176 * s,-.211,0), V(1.49 * s,.84,.981 * d), .14, redwood);
    }
    b.box(3.17, .13, .14, beam, 0, -.559, .684 * d);
    const close = detail(b, 'near');
    for (let i = -2; i <= 2; i++) {
      b.pole(V(.33 * i - .049, 0, 0), V(.33 * i + .049, 0, 0), .419, 8, { color: P.oak });
    }
    for (let i = 0; i < 7; i++) {
      const x = -1.492 + i * .426;
      b.beam(V(x, -.566, .712 * d), V(x + .35,.796,.893 * d), .045, hemp);
      b.beam(V(x + .35,-.566,.712 * d), V(x,.796,.893 * d), .045, hemp);
    }
    close();
    b.pop();
  }
}

export function catwalks(b: MeshBuilder): void {
  for (const s of SIDES) {
    b.push().rotateY(s === 1 ? 0 : PI);
    // Inset the aft hatch one bay. On the mail descent this end
    // has to climb over the last stone tooth of the home island.
    b.push().translate(0, 0, s < 0 ? -1.54 : 0);
    hatch(b);
    b.pop();
    const middle = detail(b, 'throughMid');
    lineDrums(b);
    middle();
    b.pop();
  }
}
