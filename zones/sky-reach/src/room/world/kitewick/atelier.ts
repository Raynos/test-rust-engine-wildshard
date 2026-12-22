import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import type { Kit } from '../kit.ts';
import { PI, SIDES, V, P, brass, beam, redwood, hemp, stay } from './craft.ts';

const iron: Paint = { color: [0x3f3042, 0x856661], kind: KIND.metal };
const lime: Paint = { color: [0xb48051, 0xf2bd77], grain: true, ao: [0.7, 1] };
const paint = [P.plum, P.red, P.amber, P.green, P.sail];

function spindle(b: MeshBuilder, color: number): void {
  b.cyl(0.116, 0.114, 0.26, 8, { color: [color, color], ao: [0.69, 1], finish: 16 });
  for (const y of [0.006, 0.235]) b.cyl(0.135, 0.135, 0.031, 8, lime, 0, y, 0);
  b.cyl(0.046, 0.046, 0.08, 6, brass, 0, 0.227, 0);
}

/** The repair rule has closely spaced ink ticks, a worn brass end,
 * and two long marks for the centres of the brass shoe plates. */
export function rule(b: MeshBuilder): void {
  b.box(1.59, 0.032, 0.088, lime);
  for (let i = 0; i <= 52; i++) {
    const x = i * 0.03 - 0.78, w = i % 4 === 0 ? 0.013 : 0.006;
    const back = i % 4 === 0 ? -0.026 : 0.003;
    const y = 0.017;
    b.quad(V(x, y, back), V(x, y, 0.044), V(x + w, y, 0.044), V(x + w, y, back), { color: P.oil });
  }
  for (const s of SIDES) {
    b.box(0.052, 0.039, 0.093, brass, s * 0.792, 0, 0);
    b.box(0.023, 0.039, 0.093, { color: P.brick }, s * 0.399, 0, 0);
  }
}

function press(b: MeshBuilder): void {
  b.box(0.28, 0.1, 0.39, iron, 0, 0.781, 0.402);
  for (const s of SIDES) {
    b.box(0.097, 0.235, 0.097, brass, 0.11 * s, 0.81, 0.57);
    b.box(0.148, 0.038, 0.112, iron, 0.11 * s, 0.836, 0.57);
  }
  b.box(0.37, 0.109, 0.1, redwood, 0, 0.952, 0.57);
  b.push().translate(0, 0.833, 0.52).rotateX(PI / 2);
  b.cyl(0.052, 0.084, 0.199, 8, iron);
  b.cyl(0.091, 0.091, 0.051, 8, brass, 0, 0.148, 0);
  b.pop();
  b.push().translate(0, 0.84, 0.748).rotateZ(0.53);
  b.cyl(0.027, 0.027, 0.35, 6, iron, 0, -0.23, 0);
  for (const y of [-0.23, 0.12]) b.blob(0.047, 0.055, 0.047, 0, brass, 0, y, 0);
  b.pop();
}

/** A row of numbered test shoes. The brass strap lines up with the
 * grooves in the moulds and the same marks on the bench rule. */
export function shoe(b: MeshBuilder, order: number): void {
  const ink = order % 2 === 0 ? P.ivory : P.oil;
  for (const s of SIDES) {
    b.box(0.095, 0.168, 0.48, { color: P.oil, finish: 20 }, s * 0.418, -0.004, 0);
    b.box(0.094, 0.198, 0.12, brass, s * 0.418, 0, 0.161);
    b.box(0.16, 0.01, 0.58, { color: ink }, s * 0.765, 0.037, 0);
    for (let j = 0; j < 3; j++) {
      const x = 0.119 - j * 0.118;
      b.tri(V(x + s * 0.137, 0.033, 0), V(x, 0.033, s * 0.131), V(x - s * 0.07, 0.033, 0), { color: ink }, true);
    }
  }
  b.push().translate(0, 0.034, 0).rotateX(PI / 2);
  b.torus(0.194, 0.016, 3, 12, brass);
  b.pop();
  for (let i = 0; i <= order; i++) b.box(0.073, 0.024, 0.025, brass, 0.766, 0.048, 0.061 * (i - order / 2));
}

/** Tam's work area occupies the shade of the west wall, with a wall
 * of shallow drawers and the plans directly above the planing bench. */
function toolWall(k: Kit): void {
  const b = k.b;
  b.push().translate(-3.66, 0, -1.08).rotateY(PI / 2);
  b.boxOn(4.49, 1.02, 0.61, beam, 0, 0, 0.32);
  b.box(4.62, 0.13, 0.78, redwood, 0, 1.066, 0.38);
  for (let i = 0; i < 5; i++) {
    const x = 0.882 * (i - 2);
    for (let j = 0; j < 3; j++) {
      b.box(0.84, 0.28, 0.07, { color: 0x945340, grain: 'z', ao: [0.9, 0.68] }, x, 0.213 + j * 0.314, 0.624);
      b.box(0.196, 0.081, 0.051, brass, x, 0.223 + j * 0.314, 0.685);
    }
  }
  // Concentric sail drafts and two folding dividers.
  b.push().translate(-0.23, 2.07, 0.084).rotateZ(-0.045);
  b.box(1.62, 1.31, 0.036, { color: [P.sail, P.chalk] });
  for (const s of SIDES) {
    b.beam(V(0.702 * s, 0, 0.03), V(0, 0.56, 0.03), 0.019, beam);
    b.beam(V(0.702 * s, 0, 0.03), V(0, -0.56, 0.03), 0.019, beam);
    b.beam(V(s * 0.37, -0.5, 0.03), V(s * 0.37, 0.49, 0.03), 0.009, redwood);
    for (const t of SIDES) b.blob(0.039, 0.039, 0.021, 0, brass, s * 0.707, t * 0.584, 0.041);
  }
  b.box(0.022, 1.17, 0.01, redwood, 0, 0, 0.021);
  b.box(1.47, 0.016, 0.01, redwood, 0, 0, 0.021);
  b.torus(0.282, 0.011, 3, 16, { color: P.red }, 0, 0, 0.024);
  b.pop();
  for (const s of SIDES) {
    const x = s * 1.43;
    b.box(1.08, 0.11, 0.22, redwood, x, 2.44, 0.125);
    b.box(0.088, 0.097, 0.32, brass, x, 2.44, 0.17);
    for (const t of SIDES) b.beam(V(x, 2.43, 0.3), V(x + 0.18 * t, 1.81 + 0.2 * s, 0.3), 0.052, t === s ? iron : brass);
    for (let i = 0; i < 3; i++) {
      b.push().translate(x + 0.263 * (i - 1), 1.131, 0.44).scale(i === 2 ? 0.77 : 1);
      spindle(b, paint[i + s + 1]);
      b.pop();
    }
  }
  b.box(4.82, 0.135, 0.51, redwood, 0, 2.97, 0.21);
  for (let j = 0; j < 4; j++) {
    b.push().translate((j - 2) * 1.05, 3.15, 0.26).rotateZ(-PI / 2);
    b.cyl(0.12, 0.11, 0.99, 7, { color: paint[j], finish: 16 });
    b.cyl(0.124, 0.122, 0.12, 7, hemp, 0, 0.53, 0);
    b.pop();
  }
  b.pop();
  k.solid(-3.33, 0.55, -1.08, 0.36, 0.55, 2.26);
}

export function furnish(k: Kit, z: number): void {
  toolWall(k);
  const b = k.b;
  b.push().translate(0, 0, z);
  b.push().translate(-0.34, 1.005, 0.403).rotateY(-0.034);
  rule(b);
  b.pop();
  b.push().translate(1.387, 0, 0);
  press(b);
  b.pop();
  b.box(3.2, 0.092, 0.62, redwood, 0, 0.27, 0);
  for (const s of SIDES) {
    b.box(1.36, 0.23, 0.53, beam, s * 0.71, 0.62, 0);
    b.box(1.32, 0.18, 0.12, redwood, s * 0.71, 0.62, 0.264);
    b.box(0.25, 0.066, 0.16, brass, s * 0.71, 0.62, 0.285);
    b.box(0.223, 0.089, 0.223, brass, s * 1.55, 0.067, 0.34);
    b.box(0.121, 0.086, 0.39, beam, s * 1.55, 0.061, 0.3);
    b.beam(V(s * 1.55, 0.24, -0.348), V(s * 0.51, 0.81, -0.348), 0.126, redwood);
  }
  b.push().translate(-1.64, 0.985, -0.213).scale(0.78);
  spindle(b, P.brick);
  b.pop();
  b.push().translate(-1.38, 0.985, -0.273).scale(0.59);
  spindle(b, P.green);
  b.pop();
  b.pop();
  // Rope travellers and their sheaves, outside the channel of direct light.
  for (const zz of [-3.65, 1.97]) {
    b.push().translate(3.84, 3.94, zz);
    b.torus(0.154, 0.041, 5, 10, brass);
    b.cyl(0.052, 0.078, 0.269, 6, redwood, 0, 0.08, 0);
    b.cyl(0.022, 0.022, 2.15, 4, hemp, -0.16, -2.13, 0);
    b.blob(0.079, 0.105, 0.079, 0, brass, -0.16, -2.13, 0);
    b.pop();
  }
  // A lamp hangs from the beam over the drawings.
  stay(b, V(-3.4, 4.27, -1.25), V(-1.6, 4.27, -1.25), 0.52, 0.028);
  b.pole(V(-2.5, 3.76, -1.25), V(-2.5, 2.97, -1.25), 0.026, 5, hemp);
  k.lantern(-2.5, 2.844, -1.25, 1.42);
  b.box(7.31, 0.24, 0.22, beam, 0, 4.19, -1.25);
  b.box(7.31, 0.24, 0.22, beam, 0, 4.19, 1.21);
}

/** Full-scale steam-bent blank. The vertical and horizontal curves are
 * independent. A tapering strip of dark heartwood sits under each rail
 * and the two plies show in the rolled nose. */
export function stock(b: MeshBuilder): void {
  const section = [
    [0, 0], [0.82, 0], [0.96, 0.014], [1, 0.031], [1, 0.052], [0.965, 0.064],
    [0.896, 0.069], [0.849, 0.069], [0.711, 0.07], [0.658, 0.072], [0.13, 0.075], [0, 0.075],
  ];
  const rim = [...section, ...section.slice(1, -1).reverse().map(([x, y]) => [-x, y])];
  const plies = [P.oak, P.cedar, P.sail, P.oak, P.cedar, P.amber, P.ivory, P.oil, P.cedar, 0xebb875, 0xfccd87];
  const stations = [
    [-1.216, 0.135, 0.012], [-1.196, 0.121, 0.114], [-1.162, 0.096, 0.164],
    [-1.101, 0.063, 0.219], [-1.01, 0.035, 0.261], [-0.874, 0.012, 0.292],
    [-0.667, 0, 0.319], [-0.36, 0, 0.327], [0.43, 0, 0.326], [0.684, 0, 0.319],
    [0.874, 0.027, 0.298], [1.014, 0.082, 0.268], [1.131, 0.15, 0.221],
    [1.203, 0.192, 0.161], [1.255, 0.211, 0.099], [1.283, 0.216, 0.014],
  ];
  const loops = stations.map(([x, y, radius]) => rim.map(([z, h]) => V(x, y + h, radius * z)));
  for (let i = 1; i < loops.length; i++) {
    const a = loops[i - 1], c = loops[i];
    for (let j = 0; j < a.length; j++) {
      const n = (j + 1) % a.length;
      const p = Math.min(j, a.length - 1 - j);
      b.quad(a[j], c[j], c[n], a[n], p === 6 ? brass : { color: plies[p], grain: 'x', ao: 0.73 + Math.min(4, p) * 0.064 });
    }
  }
  for (const s of SIDES) {
    const loop = loops[s > 0 ? loops.length - 1 : 0];
    for (let j = 1; j < loop.length - 1; j++) b.tri(loop[0], loop[j], loop[j + 1], redwood, true);
  }
  // Peg holes on the shoulders, recessed into the dark trim.
  for (const x of [-0.61, -0.51, 0.49, 0.59]) for (const s of SIDES) {
    b.cyl(0.013, 0.012, 0.005, 6, brass, x, 0.069, s * 0.256);
  }
}

export function blockPlane(b: MeshBuilder): void {
  b.box(0.442, 0.014, 0.152, iron, 0, -0.036, 0);
  b.box(0.424, 0.032, 0.157, redwood, 0, -0.012, 0);
  b.box(0.381, 0.041, 0.143, beam, 0, 0.019, 0);
  for (const s of SIDES) {
    b.box(0.339, 0.027, 0.015, brass, 0, 0.034, s * 0.074);
    b.box(0.09, 0.069, 0.018, iron, 0, 0.057, s * 0.074);
    b.blob(0.017, 0.017, 0.015, 0, brass, 0, 0.055, s * 0.084);
  }
  b.push().translate(-0.137, 0.103, 0).rotateZ(0.25);
  b.torus(0.067, 0.03, 6, 14, redwood);
  b.pop();
  b.box(0.108, 0.057, 0.089, redwood, -0.133, 0.051, 0);
  b.push().translate(0.028, 0.082, 0).rotateZ(-0.36);
  b.box(0.051, 0.141, 0.082, iron);
  b.box(0.059, 0.047, 0.092, brass, 0, 0.01, 0);
  b.pop();
  b.lathe([[0.042, 0], [0.043, 0.02], [0.023, 0.036], [0.049, 0.058], [0.047, 0.083], [0.026, 0.099], [0, 0.1]], 10, redwood, 0.14, 0.034, 0);
  b.cyl(0.038, 0.041, 0.014, 8, brass, 0.14, 0.05, 0);
}
