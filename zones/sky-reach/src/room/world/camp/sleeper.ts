/** The yellow porter's tent and the plum smuggler's both pack down
 * into three hoops of split cane, a bed and a tightly rolled fly. */
import type { MeshBuilder } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { brass, PI, SIDES, TAU, V } from '../kitewick/craft.ts';
import { lantern } from '../kitewick/fittings.ts';
import { bone, cord, hide, honey, ink, iron, oak, peg, plain, sew, wine } from './thread.ts';

const { sin, cos } = Math;

function berth(b: MeshBuilder, carpet: number, trim: number): void {
  b.box(2.64, .22, 2.773, oak, 0, .041, -.069);
  b.box(1.95, .172, .831, plain(trim), -.164, .258, .923);
  b.blob(.934, .217, .468, 1, plain(carpet), -.172, .309, .913);
  const mid = detail(b, 'throughMid');
  b.blob(.333, .162, .357, 1, plain(bone), -.844, .403, .951);
  b.pole(V(-.399, .44, 1.191), V(.406, .44, 1.191), .139, 9, plain(carpet));
  for (const d of SIDES) {
    b.pole(V(d * .218, .44, 1.191), V(d * .305, .44, 1.191), .149, 9, hide);
    b.box(.068, .067, .031, brass, d * .26, .44, 1.343);
  }
  const near = detail(b, 'near');
  b.push().translate(.175, .547, .893).rotateY(-.243);
  b.box(.303, .034, .232, hide);
  b.box(.289, .063, .211, plain(bone), 0, .037, 0);
  b.box(.306, .011, .228, plain(trim), 0, .074, 0);
  b.pop();
  for (const x of [-.286, .033]) {
    b.push().translate(x, .122, 1.539).rotateY(.212);
    b.blob(.117, .114, .178, 1, hide);
    b.cyl(.088, .092, .219, 7, hide, 0, .031, -.065);
    b.cyl(.103, .092, .037, 7, oak, 0, .211, -.065);
    b.cyl(.075, .08, .009, 7, iron, 0, .242, -.065);
    b.box(.122, .046, .071, cord, 0, .114, .023);
    b.pop();
  }
  near();
  mid();
}

function opening(b: MeshBuilder, c: MeshBuilder, front: boolean, a: number, tint: number): void {
  const z = front ? 1.344 : -1.556;
  // The opening is narrower at the crown. Pull the right half up onto
  // the bow and leave the other side almost closed on windy nights.
  for (const d of SIDES) {
    const fabric = (u: number, t: number) => {
      const arc = PI * .543 * t;
      const height = 2.302 * cos(arc) + .043;
      const middle = Math.min(1, t * 2.31);
      const drape = sin(PI * Math.min(1, t * 1.24)) * .367;
      const edge = 1.669 * sin(arc) + .011;
      const extent = (d < 0 ? .491 : .193) * middle + drape;
      const slit = front ? Math.min(extent, edge * .671) : 0;
      return V(d * (slit + (edge - slit) * u), height,
        z + .123 * sin(PI * t) + .034 * sin(TAU * u * 3));
    };
    sew(c, 10, 9, fabric, front ? a : tint, .041, .58);
    const mid = detail(c, 'throughMid');
    if (front) sew(c, 2, 9, (u, t) => {
      const p = fabric(u * .08, t);
      p.z += .027;
      return p;
    }, bone, .01);
    mid();
    if (front) {
      const loop = fabric(0, .611);
      b.box(.337, .079, .062, hide, loop.x + .103 * d, loop.y, loop.z + .063);
      b.torus(.053, .014, 4, 8, brass, loop.x, loop.y, loop.z + .086);
    }
  }
}

/** Each view through a side flap shows its frame and the color of the
 * blanket. A second layer is pinned above it to keep off the rain. */
function fly(b: MeshBuilder, c: MeshBuilder, dye: number, light: number, bias: number): void {
  const at = (u: number, t: number, h = 0) => {
    const a = (u - .5) * PI * 1.086;
    const ribs = sin(t * 2.032 * PI) ** 2;
    const r = 1.71 - .078 * ribs + .022 * sin(PI * 10 * u + .82) * ribs + h;
    const sag = -.114 * ribs + .022 * cos(8 * PI * u);
    return V(sin(a) * r, .034 + (2.329 + sag + h) * cos(a), -1.763 + 3.597 * t + .416 * cos(a) * t ** 5);
  };
  const cuts = [0, .088, .238, .766, .913, 1];
  for (let i = 0; i < cuts.length - 1; i++) {
    const low = cuts[i], width = cuts[i + 1] - low;
    sew(c, 20, i === 2 ? 7 : 2, (u, t) => at(u, low + width * t), i % 2 ? light : dye, .035, .884);
  }
  const bows = detail(b, 'near');
  for (const t of [0, .5, 1]) {
    for (let i = 0; i < 16; i++) b.pole(at(i / 16, t), at((i + 1) / 16, t), .034, 5, oak);
  }
  bows();
  for (const side of SIDES) {
    const sidePoint = (u: number, t: number, h = 0) => at(side < 0 ? 1 - u : u, t, h);
    const cuff = detail(c, 'throughMid');
    sew(c, 14, 2, (u, v) => sidePoint(.086 + v * .068, u, .026), bias);
    sew(c, 14, 1, (u, v) => sidePoint(.145 + v * .019, u, .037), honey);
    // Almond eye on a circular cut of contrasting linen.
    for (const [width, offset, tint] of [[1, .032, bias], [.86, .057, bone], [.58, .082, dye]]) {
      sew(c, 5, 9, (u, v) => {
        const d = .013 + sin(PI * v) ** 1.43;
        return sidePoint(.265 + width * (u - .5) * .15 * d, .5 + width * (v - .5) * .335, offset);
      }, tint, .012, .994);
    }
    cuff();
    const mid = detail(b, 'near');
    for (const t of [.063, .513, .932]) {
      const eye = sidePoint(.154, t, .04);
      peg(b, V(-side * 2.217, 0, eye.z + (.5 - t) * -.767), eye);
      const close = detail(b, 'near');
      b.push().translate(eye.x, eye.y, eye.z).rotateY(PI / 2);
      b.torus(.065, .017, 4, 10, brass);
      b.pop();
      close();
    }
    mid();
  }
  // Stitched band over the leading hoop. The wind can lift each tab
  // independently clear of its bead.
  const near = detail(c, 'near');
  for (let i = 0; i < 16; i++) {
    const start = .135 + .73 * i / 16;
    const here = (u: number, t: number) => {
      const p = at(start + u * .73 / 16, 1);
      p.z += t * .054;
      p.y -= t * (.108 + .129 * sin(PI * u));
      return p;
    };
    sew(c, 4, 2, here, i % 4 ? bias : honey, .106, 1, true);
  }
  near();
  const lash = detail(b, 'near');
  for (let i = 0; i < 16; i++) {
    for (const t of [.095, .922]) {
      b.pole(at(i / 16, t, .026), at((i + 1) / 16, t, .026), .014, 4, cord);
    }
  }
  lash();
}

/** Amber light at the entrance, a bed at knee height and boots hung
 * out to dry. The old sleeper collision box still bounds the bed. */
export function sleeper(k: Kit, dye: number, s: number, porter: boolean): void {
  const { b, cloth: c } = k;
  const bias = porter ? ink : wine;
  const accent = porter ? 0x497d75 : 0x48506a;
  fly(b, c, dye, porter ? bone : 0xec9651, bias);
  opening(b, c, false, bias, accent);
  opening(b, c, true, dye, bias);
  berth(b, porter ? 0xbb4145 : 0xc5764a, accent);
  b.pole(V(0, 2.32, .21), V(0, 2.32, 2.4), .044, 5, oak);
  b.cyl(.018, .018, .211, 5, cord, 0, 2.134, 2.34);
  lantern(b, 0, 1.944, 2.34, .658, 0xffbd55);
  k.light(0, 1.938 * s, 2.34 * s, .851 * s, 0xffb358);
  k.solid(0, 1.1 * s, 0, 1.32 * s, 1.1 * s, 1.6 * s, 'cloth');
}
