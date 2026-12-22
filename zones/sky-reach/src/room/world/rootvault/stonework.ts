import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import type { Rng } from '../../util/rng.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { PI, SIDES, V } from '../kitewick/craft.ts';
import { voussoirs } from '../kitewick/masonry.ts';
import { basalt, brass, chalk, cool, gold, jade, stone } from './palette.ts';

const alabaster: Paint = { color: [0x956f74, 0xf4d4b2], kind: KIND.rock, ao: [0.72, 1], jitter: 0.043 };
const ash: Paint = { color: [0x755669, 0xcdab9e], kind: KIND.rock, ao: [0.67, 0.98], jitter: 0.034 };

/** The compass rose in the approach runs through the inside faces too.
 * The ray tips rise to a fold so that half the gold catches the sun. */
export function lodestar(b: MeshBuilder, r: number, center: Paint = cool): void {
  b.push().scale(r);
  b.pole(V(0,0,-0.09), V(0,0,0.045), 0.84, 8, jade, 0.78);
  b.torus(0.7, 0.054, 4, 12, gold, 0, 0, 0.056);
  for (let i = 0; i < 8; i++) {
    b.push().rotateZ(i * PI / 4);
    const tip = V(0, i % 2 ? 0.55 : 1, 0.081);
    const fold = V(0, 0.31, 0.235);
    const root = V(0, 0.08, 0.092);
    for (const s of SIDES) {
      const hip = V(s * 0.113, 0.289, 0.08);
      b.tri(hip, s < 0 ? fold : tip, s < 0 ? tip : fold, s < 0 ? gold : brass);
      b.tri(hip, s < 0 ? root : fold, s < 0 ? fold : root, brass);
    }
    b.pop();
  }
  b.blob(0.224, 0.224, 0.199, 0, center, 0, 0, 0.16);
  b.pop();
}

/** The slender bright seam returns on the two broken ends even if the
 * gilded leaf around it is gone. */
function jamb(b: MeshBuilder, h: number, side: number, broken: boolean): void {
  b.boxOn(0.936, h + 0.31, 0.936, ash, 0, -0.345, 0);
  b.boxOn(1.176, 0.662, 1.176, stone, 0, -0.412, 0);
  if (!broken) b.boxOn(1.237, 0.293, 1.204, chalk, 0, h - 0.293, 0);
  const mid = detail(b, 'throughMid');
  b.box(1.124, 0.177, 1.124, alabaster, 0, 0.334, 0);
  b.box(1.079, 0.086, 1.079, jade, 0, 0.476, 0);
  if (!broken) {
    b.box(1.129, 0.214, 1.129, ash, 0, h - 0.46, 0);
    b.box(1.224, 0.055, 1.224, gold, 0, h - 0.338, 0);
    b.box(1.034, 0.124, 1.034, jade, 0, h - 0.63, 0);
  } else {
    b.push().translate(-0.184, h - 0.04, -0.19).rotateX(-0.16).rotateZ(0.31);
    b.blob(0.404, 0.319, 0.413, 0, ash);
    b.pop();
    b.boxOn(0.092, 0.284, 0.09, gold, 0.23, h - 0.041, 0.276);
  }
  const top = broken ? h - 0.054 : h - 0.712;
  b.box(0.062, top - 0.5, 0.161, jade, -0.508 * side, top/2 + 0.25, 0);
  b.box(0.021, top - 0.572, 0.052, cool, -0.546 * side, top/2 + 0.279, 0);
  mid();
  const near = detail(b, 'near');
  const n = Math.max(2, Math.round((top - 0.52) / 0.714));
  const step = (top - 0.52) / n;
  for (let i = 0; i < n; i++) {
    b.push().translate(0, 0.52 + step * i, 0).rotateY(0.014 * Math.sin(i * 39 + h) * side);
    b.boxOn(0.989, step - 0.012, 0.984, (i + side + 1) % 4 === 2 ? ash : alabaster);
    b.pop();
  }
  for (const s of SIDES) {
    b.push().rotateY(s < 0 ? PI : 0);
    for (const edge of SIDES) {
      b.box(0.083, top - 0.521, 0.075, chalk, edge*0.38, top/2+0.256, 0.488);
      for (const y of [0.581, top - 0.078]) b.box(0.113, 0.124, 0.085, gold, edge*0.38, y, 0.503);
    }
    if (h > 2.9) {
      const y = Math.min(top - 0.479, 0.975 + top * 0.366);
      b.box(0.094, y - 0.485, 0.046, jade, 0, (y + 0.516)/2, 0.504);
      b.box(0.041, y - 0.485, 0.016, brass, 0, (y + 0.516)/2, 0.531);
      b.push().translate(0, y, 0.532);
      lodestar(b, 0.353);
      b.pop();
      for (let i = 1; i < 5 && y + i * 0.21 + 0.38 < top; i++) {
        b.push().translate(0, y + 0.259 + i*0.21, 0.505).rotateZ(PI/4);
        b.box(0.155 - i*0.021, 0.155 - i*0.021, 0.041, i === 1 ? cool : jade);
        b.pop();
      }
    }
    b.pop();
  }
  near();
}

export function archway(k: Kit, rng: Rng, h: number, w: number, whole: boolean): void {
  const b = k.b;
  const right = whole ? h : h * rng.range(0.45, 0.75);
  const n = 11, count = whole ? n : rng.int(2, 4) + 1;
  for (const side of SIDES) {
    const height = side < 0 ? h : right;
    b.push().translate(side*w/2, 0, 0);
    jamb(b, height, side, !whole && side > 0);
    b.pop();
    k.solid(side*w/2, height/2, 0, 0.5, height/2, 0.5, 'stone');
  }
  const rx = w / 2 - 0.471, ry = w * 0.42 - 0.393;
  voussoirs(b, rx, ry, 0.951, 0.926, h, n, alabaster, jade, count);
  const mid = detail(b, 'throughMid');
  voussoirs(b, rx + 0.954, ry + 0.954, 0.143, 1.058, h, n, stone, gold, count);
  if (whole) {
    for (const side of SIDES) {
      b.push().translate(0, h + ry + 0.499, 0.629*side).rotateY(side < 0 ? PI : 0);
      lodestar(b, 0.498);
      b.pop();
    }
  }
  mid();
  const near = detail(b, 'near');
  voussoirs(b, rx + 0.084, ry + 0.084, 0.114, 1.039, h, n, jade, gold, count);
  voussoirs(b, rx + 0.215, ry + 0.215, 0.037, 1.034, h, n, brass, gold, count);
  for (let i = 0; i < count; i++) if (i !== 5) {
    const a = (0.5 - (i + 0.5) / n) * PI;
    b.push().translate(-(rx + 0.593)*Math.sin(a), h + (ry + 0.593)*Math.cos(a), 0).rotateZ(a + PI/4);
    b.box(0.301, 0.301, 1.068, ash);
    b.box(0.194, 0.194, 1.102, i % 2 ? jade : gold);
    b.pop();
  }
  near();
}

/** Found in the meadows, the Mossback ruins and the drowned cloister. */
export function oldColumn(k: Kit, rng: Rng, h: number, fallen: boolean): void {
  const b = k.b;
  const cap = !fallen && rng.chance(0.6);
  b.push();
  if (fallen) {
    // Twist around the shaft. A rotation across it would leave the stone
    // lying diagonally across its horizontal collision box.
    b.translate(0, 0.45, 0).rotateZ(PI/2 - 0.047).rotateY(rng.range(0, 3)).translate(0, -h/2, 0);
    k.solid(0, 0.4, 0, h/2, 0.45, 0.5, 'stone');
  } else {
    b.cyl(0.713, 0.799, 0.523, 8, stone, 0, -0.316, 0);
    if (cap) b.cyl(0.76, 0.596, 0.344, 8, basalt, 0, h, 0);
    k.solid(0, h/2, 0, 0.5, h/2 + 0.2, 0.5, 'stone');
  }
  b.cyl(0.453, 0.485, h, 8, ash);
  const mid = detail(b, 'throughMid');
  if (!fallen) {
    b.cyl(0.701, 0.739, 0.114, 8, alabaster, 0, 0.197);
    b.cyl(0.537, 0.691, 0.163, 8, jade, 0, 0.301);
    if (cap) b.cyl(0.764, 0.804, 0.116, 8, chalk, 0, h + 0.301);
  }
  const y = h * 0.62;
  b.cyl(0.561, 0.561, 0.215, 8, jade, 0, y - 0.107);
  b.cyl(0.569, 0.569, 0.048, 8, fallen ? gold : cool, 0, y - 0.024, 0, true);
  mid();
  const near = detail(b, 'near');
  const count = Math.max(2, Math.round(h / 0.608));
  const step = h / count;
  for (let i = 0; i < count; i++) {
    const r = 0.531 - i*0.034/count;
    b.push().translate(0, step * i, 0).rotateY(0.063 * Math.sin(i + h));
    b.cyl(r, r + 0.02, step - 0.013, 8, i % 4 === 2 ? ash : alabaster);
    b.pop();
  }
  for (const sign of SIDES) b.cyl(0.579, 0.579, 0.033, 8, brass, 0, y + sign*0.079 - 0.017);
  for (let i = 0; i < 8; i++) {
    b.push().rotateY(i * PI / 4 + PI / 8);
    const long = y - 0.67;
    b.box(0.046, long, 0.049, chalk, 0, long/2 + 0.511, 0.485);
    b.push().translate(0, y, 0.537).rotateZ(PI/4);
    b.box(0.196, 0.196, 0.066, gold);
    b.box(0.127, 0.127, 0.076, i % 2 || fallen ? jade : cool);
    b.pop().pop();
  }
  if (cap) b.ring(0.562, 0.062, 4, 8, gold, 0, h - 0.024);
  else {
    b.blob(0.318, 0.147, 0.388, 0, chalk, -0.13, h - 0.016, 0);
    b.cyl(0.059, 0.085, 0.131, 5, jade, 0.173, h - 0.017, 0);
  }
  near();
  b.pop();
}
