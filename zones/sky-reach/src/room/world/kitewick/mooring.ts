import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import { KITEWICK_HOME } from '../kitewickRoutes.ts';
import type { Zone } from '../zone.ts';
import { PI, SIDES, TAU, V, beam, brass, redwood, hemp, ease } from './craft.ts';
import { foundation, limestone, wash } from './masonry.ts';

const blackIron: Paint = { color: [0x272237, 0x614655], kind: KIND.metal };
const greenCopper: Paint = { color: [0x143d4b, 0x57a394], kind: KIND.metal };
const copper: Paint = { color: [0x7e3436, 0xcf6e42], kind: KIND.metal };
const amber: Paint = { color: [0xff7633, 0xffec89], kind: KIND.glow, emissive: 1.75 };
const eyeHeight = KITEWICK_HOME.y - 1.1;

function footing(b: MeshBuilder, h: number): void {
  // The stone collar is narrow enough for the two red fins to fold beside it.
  const length = h - 1.27;
  b.cyl(1.504, 1.806, 0.826, 10, foundation, 0, -0.451, 0);
  b.cyl(0.992, 1.382, length + 0.024, 10, wash, 0, 0.373, 0);
  b.cyl(1.095, 1.022, 0.314, 10, blackIron, 0, h - 0.962, 0);
  const mid = detail(b, 'throughMid');
  b.cyl(1.44, 1.553, 0.179, 10, limestone, 0, 0.365, 0);
  b.cyl(1.08, 1.037, 0.203, 10, foundation, 0, h - 1.151, 0);
  // Dressed rings stepped at the bed joints. Tie the outer staves
  // into one course before the copper brake goes on top.
  for (let i = 0; i < 3; i++) {
    const radius = 1.422 - i * 0.13;
    b.cyl(radius - 0.131, radius, length / 3 - 0.049, 10, i === 1 ? limestone : wash, 0, 0.409 + (length * i) / 3, 0);
  }
  const brace = (s: number) => V(s * 0.764, h - 0.487, 0.361);
  for (const s of SIDES) {
    const foot = V(s * 1.151, 0.49, 0.76);
    b.pole(foot, brace(s), 0.092, 6, blackIron);
    b.box(0.317, 0.276, 0.324, greenCopper, foot.x, 0.52, foot.z);
    b.blob(0.121, 0.081, 0.113, 0, brass, foot.x, 0.671, foot.z);
  }
  for (let i = 0; i < 6; i++) {
    const phi = (i * TAU) / 6 + PI / 6;
    b.push().rotateY(phi);
    b.beam(V(0, 0.45, 1.408), V(0, h - 0.81, 0.99), 0.138, redwood, 0.173);
    b.box(0.217, 0.223, 0.192, blackIron, 0, 0.587, 1.396);
    b.pop();
  }
  mid();
  const near = detail(b, 'near');
  for (let i = 0; i < 10; i++) {
    const phi = (TAU * (i + 0.5)) / 10;
    b.push().rotateY(phi);
    b.box(0.139, 0.239, 0.121, greenCopper, 0, h - 1.039, 1.031);
    b.blob(0.064, 0.066, 0.048, 0, brass, 0, h - 1.029, 1.107);
    b.pop();
  }
  near();
}

/** The windward face carries the overspeed pawl. On the inside is
 * a locked handwheel and an amber telltale under a projecting lip. */
function brake(b: MeshBuilder, h: number): void {
  b.cyl(1.213, 1.122, 0.186, 10, greenCopper, 0, h - 0.722, 0);
  for (const s of SIDES) {
    b.box(0.373, 0.827, 1.267, beam, s * 0.97, h - 0.216, 0);
    b.box(0.436, 0.194, 1.372, brass, s * 0.97, h + 0.094, 0);
    b.box(0.433, 0.331, 1.313, copper, s * 0.971, h - 0.286, 0);
    b.pole(V(s * 0.862, h - 0.294, 0), V(s * 1.252, h - 0.294, 0), 0.253, 8, blackIron);
  }
  const mid = detail(b, 'throughMid');
  b.cyl(0.611, 0.672, 0.359, 10, blackIron, 0, h - 0.556, 0);
  b.cyl(0.645, 0.583, 0.112, 10, copper, 0, h - 0.268, 0);
  for (const s of SIDES) {
    b.pole(V(s * 1.245, h - 0.294, 0), V(s * 1.33, h - 0.294, 0), 0.172, 6, brass);
    for (const t of SIDES)
      b.pole(V(s * 0.973, h - 0.289, 0.643 * t), V(s * 0.973, h - 0.289, 0.719 * t), 0.104, 6, blackIron);
  }
  b.box(0.63, 0.556, 0.244, blackIron, 0, h - 1.066, -1.094);
  b.box(0.531, 0.263, 0.092, amber, 0, h - 1.089, -1.201);
  b.box(0.863, 0.116, 0.452, greenCopper, 0, h - 0.826, -1.123);
  for (const s of SIDES) b.box(0.047, 0.336, 0.127, brass, 0.132 * s, h - 1.077, -1.208);
  mid();
  const near = detail(b, 'near');
  const y = 0.421 + (h - 1.45) * 0.405;
  b.pole(V(0, y, -1.055), V(0, y, -1.51), 0.161, 7, blackIron);
  b.push()
    .translate(0, y, -1.454)
    .rotateX(PI / 2);
  b.ring(0.38, 0.057, 4, 12, greenCopper);
  b.cyl(0.128, 0.14, 0.184, 8, brass, 0, -0.09, 0);
  for (let i = 0; i < 6; i++) {
    b.push().rotateY((TAU * i) / 6);
    b.box(0.066, 0.075, 0.432, brass, 0, 0, 0.27);
    b.box(0.093, 0.104, 0.142, copper, 0, 0, 0.419);
    b.pop();
  }
  b.pop();
  b.box(0.396, 0.708, 0.19, blackIron, 0, y + 0.142, 1.158);
  b.push()
    .translate(0, y + 0.196, 1.294)
    .rotateZ(0.178);
  b.box(0.093, 0.606, 0.137, brass);
  b.box(0.394, 0.143, 0.173, copper, 0, 0.326, 0);
  b.blob(0.093, 0.084, 0.067, 0, greenCopper, 0, -0.253, 0.067);
  b.pop();
  near();
}

/** Socket under the chime. The rope crosses three drums and the
 * bell mouth settles above the throat when the deck comes home. */
function socket(b: MeshBuilder): void {
  b.cyl(1.478, 1.771, 0.583, 14, foundation, 0, -0.311, 0);
  b.cyl(1.406, 1.51, 0.112, 14, blackIron, 0, 0.271, 0);
  b.cyl(0.719, 0.836, 0.74, 12, redwood, 0, 0.375, 0);
  b.ring(0.737, 0.117, 5, 16, brass, 0, 1.157, 0);
  const mid = detail(b, 'throughMid');
  b.cyl(0.934, 0.853, 0.22, 12, greenCopper, 0, 0.361, 0);
  b.cyl(0.802, 0.712, 0.157, 12, copper, 0, 0.916, 0);
  b.cyl(0.569, 0.528, 0.055, 12, blackIron, 0, 1.112, 0);
  b.cyl(0.341, 0.387, 0.025, 12, amber, 0, 1.167, 0);
  for (let i = 0; i < 12; i++) {
    b.push().rotateY((i * TAU) / 12);
    b.box(0.206, 0.161, 0.466, i % 3 === 0 ? brass : greenCopper, 0, 0.417, 1.189);
    if (i % 3 === 0) b.box(0.133, 0.162, 0.15, amber, 0, 0.452, 1.31);
    b.pop();
  }
  mid();
  const near = detail(b, 'near');
  for (let i = 0; i < 3; i++) b.ring(0.785 - 0.019 * i, 0.059, 4, 12, hemp, 0, 0.634 + 0.106 * i, 0);
  for (let i = 0; i < 12; i++) {
    b.push().rotateY((i * TAU) / 12);
    b.box(0.117, 0.097, 0.187, greenCopper, 0, 1.21, 0.733);
    b.cyl(0.058, 0.078, 0.056, 6, brass, 0, 0.494, 1.104);
    b.pop();
  }
  near();
}

/** Four shoes stay on the island beneath the brass eyes of the town.
 * The four pins share a stroke and a single draw call. */
export function cradle(z: Zone): void {
  const shoe = (s: number, t: number) => ({ x: s * 18.55, depth: t * 11.5, yaw: Math.atan2(s, t) });
  for (const s of SIDES)
    for (const t of SIDES) {
      const { x, depth, yaw } = shoe(s, t);
      const g = z.pt('kitewick', x, depth);
      const k = z.kit('kitewick').at(g.x, g.y, g.z, yaw);
      const h = eyeHeight - g.y;
      footing(k.b, h);
      brake(k.b, h);
      k.solid(0, h / 2, 0, 1.05, h / 2, 1.05, 'stone');
    }
  const k = z.put('kitewick', 0, 0, 0);
  socket(k.b);
  k.solid(0, 0.68, 0, 0.74, 0.68, 0.74);

  const pins = z.piece(({ b }) => {
    for (const s of SIDES)
      for (const t of SIDES) {
        const { x, depth, yaw } = shoe(s, t);
        b.push().translate(x, 0, depth).rotateY(yaw);
        b.cyl(0.363, 0.399, 0.587, 10, greenCopper, 0, -0.348, 0);
        b.cyl(0.339, 0.418, 0.104, 10, brass, 0, 0.175, 0);
        b.cyl(0.371, 0.379, 0.108, 10, amber, 0, 0.063, 0);
        b.pop();
      }
  }, false);
  pins.name = 'Wharf • four spring bolts';
  pins.position.set(KITEWICK_HOME.x, eyeHeight, KITEWICK_HOME.z);
  z.h.world.onView.push((eye) => {
    pins.visible = pins.position.distanceToSquared(eye) < 126 * 126;
  });
  z.ticks.push(() => {
    const town = z.kitewick;
    if (!town) return;
    const separation = town.node.position.distanceToSquared(KITEWICK_HOME);
    const open = Math.max(ease(0.016, 0.19, separation), ease(0.22, 0.58, town.state.unfurl));
    pins.position.y = eyeHeight - 0.404 * open;
  });
}
