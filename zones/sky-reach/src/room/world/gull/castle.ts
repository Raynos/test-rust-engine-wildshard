import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { P, PI, SIDES, TAU, V, brass, hemp, panel, stay } from '../kitewick/craft.ts';
import { caption } from '../kitewick/lettering.ts';
import { chestnut, copper, furnace, iron, russet, sun, tar, teal } from './naval.ts';
import { floor } from './deck.ts';
import { pilotHouse } from './pilot.ts';

const plum: Paint = { color: [0x462139, 0x8d3a43], grain: true };
const lead: Paint = { color: [0x173847, 0x315f69], kind: 7 };
const tile: Paint = { color: [0x274f65, 0x51988c], kind: 7 };
const indigo: Paint = { color: [0x211931, 0x343455], grain: true };
const red: Paint = { color: [0xb2261c, 0xf1552f], kind: 7 };

/** The pilothouse and the lower deck share one pattern of windows.
 * The first course faces out over the trail of cinders behind her. */
function windowBay(b: MeshBuilder, x: number, y: number, scale: number): void {
  b.push().translate(x, y, 0).scale(scale);
  b.box(1.839, 2.857, 0.184, tar, 0, 0, 0.074);
  b.box(1.488, 2.38, 0.137, sun, 0, -0.062, 0.134);
  b.box(2.032, 0.181, 0.377, copper, 0, -1.371, 0.139);
  const closeTrim = detail(b, 'near');
  b.box(0.087, 2.519, 0.169, iron, 0, -0.047, 0.193);
  b.box(1.587, 0.091, 0.168, iron, 0, 0.52, 0.194);
  b.box(1.594, 0.068, 0.139, iron, 0, -0.379, 0.198);
  for (const s of SIDES) {
    b.beam(V(s * 0.987, 1.161, 0.194), V(0, 1.67, 0.194), 0.159, brass, 0.232);
    b.box(0.119, 2.611, 0.239, chestnut, s * 0.789, -0.012, 0.139);
  }
  const near = detail(b, 'near');
  b.push().translate(0, 0.541, 0.267).rotateZ(PI / 4)
    .box(0.396, 0.396, 0.08, iron)
    .box(0.231, 0.231, 0.107, furnace).pop();
  near();
  closeTrim();
  b.pop();
}

function transom(k: Kit): void {
  const b = k.b;
  b.box(22, 15, 10, plum, 0, -3.5, -67);
  k.walk.box(22, 15, 10, { color: 0 }, 0, -3.5, -67);
  b.push().translate(0, -11, -72).rotateY(PI);
  b.box(21.633, 6.823, 0.413, teal, 0, 5.113, 0.099);
  b.box(22.319, 0.688, 0.874, tar, 0, 2.033, 0.312);
  b.box(22.417, 0.139, 0.962, brass, 0, 2.377, 0.33);
  b.box(22.541, 0.467, 0.972, chestnut, 0, 8.591, 0.392);
  b.box(22.588, 0.169, 0.988, copper, 0, 8.815, 0.412);
  b.push().translate(0, 0, 0.342);
  for (let i = -3; i <= 3; i++) windowBay(b, i * 2.511, 5.476 + i * i * 0.043, 1.163);
  b.pop();
  for (const s of SIDES) {
    b.box(0.782, 15.64, 0.978, tar, s * 10.681, 7.63, 0.364);
    b.box(0.277, 14.93, 0.382, copper, s * 10.691, 7.723, 0.827);
    b.beam(V(s * 10.71, 0.119, 0.363), V(s * 3.811, -4.419, -0.11), 0.636, tar);
    b.beam(V(s * 10.31, 0.144, 0.452), V(s * 3.811, -4.419, 0.13), 0.287, copper);
    const closeTrim = detail(b, 'near');
    for (let j = 0; j < 4; j++) {
      const x = (1.241 + 2.522 * j) * s;
      b.box(0.334, 8.543, 0.585, chestnut, x, 4.55, 0.426);
      b.box(0.431, 0.341, 0.779, copper, x, 2.589, 0.432);
      b.beam(V(x, 0.201, 0.674), V(x * 0.621, -3.527, -0.011), 0.344, russet);
    }
    closeTrim();
  }
  b.box(21.338, 4.618, 0.374, chestnut, 0, 11.469, 0.183);
  b.box(17.615, 3.462, 0.891, indigo, 0, 11.6, 0.381);
  for (const s of SIDES) {
    b.box(17.901, 0.266, 0.929, copper, 0, 11.6 + 1.617 * s, 0.406);
    b.box(0.643, 3.62, 1.134, copper, 8.794 * s, 11.6, 0.478);
    b.push().translate(8.753 * s, 11.6, 0.858).rotateZ(PI / 4)
      .box(1.718, 1.718, 0.482, brass).box(1.249, 1.249, 0.533, tar).box(0.611, 0.611, 0.58, furnace).pop();
  }
  const mid = detail(b, 'throughMid');
  b.push().translate(0, 11.617, 0.938);
  caption(b, 'CINDER GULL', 1.677, 14.831, { color: P.ivory }, true);
  b.pop();
  for (let j = -6; j <= 6; j++) {
    b.box(0.213, 1.389, 0.217, tar, j * 1.43, 14.192, 0.283);
    b.beam(V(j * 1.43, 13.644, 0.213), V(j * 1.43, 14.946, 0.969), 0.226, russet);
  }
  mid();
  b.pop();
}

function broadside(k: Kit, s: number): void {
  const b = k.b;
  b.push().translate(s * 11, -11, -67).rotateY(PI * s / 2);
  b.box(9.84, 9.907, 0.374, teal, 0, 9.318, 0.107);
  b.box(10.15, 0.417, 0.566, tar, 0, 6.873, 0.213);
  for (const y of [2.311, 7.289, 13.491]) b.box(10.335, 0.191, 0.669, copper, 0, y, 0.239);
  b.push().translate(0, 0, 0.312);
  for (let j = -1; j <= 1; j++) windowBay(b, j * 2.647, 10.415, 1.163);
  b.pop();
  for (const t of SIDES) {
    const x = 4.473 * t;
    b.box(0.821, 15.767, 0.864, tar, x, 7.211, 0.331);
    b.box(0.297, 14.874, 0.277, copper, x, 7.387, 0.739);
    b.box(1.14, 0.518, 1.26, copper, x, 13.468, 0.364);
    b.beam(V(x, 6.673, 0.343), V(0, 2.81, 0.346), 0.454, iron);
    b.beam(V(x, 2.582, 0.362), V(0, 6.737, 0.362), 0.314, russet);
  }
  b.push().translate(0, 4.616, 0.377).rotateZ(PI / 4)
    .box(2.671, 2.671, 0.617, tar).box(2.325, 2.325, 0.691, copper)
    .box(1.851, 1.851, 0.757, teal).box(0.914, 0.914, 0.813, brass).pop();
  b.pop();
}

function awning(b: MeshBuilder): void {
  // Round the ridge over the clock. Flare the ends of the last course
  // like a gull lifting its wing and turn back the copper at the hips.
  const slope = [[0, 15.281], [1.236, 13.644], [2.574, 12.424], [3.669, 11.653], [4.977, 11.194]];
  for (const s of SIDES) {
    function p(j: number, x: number) {
      const [z, y] = slope[j];
      const turn = Math.max(0, Math.abs(x) - 7.517) / 2.701;
      return V(x, y + 0.682 * turn * turn, -67.2 + z * s);
    }
    for (let j = 0; j < 4; j++) {
      const xs = [-10.191, -8.819, -7.484, 7.484, 8.819, 10.191];
      for (let i = 0; i < 5; i++) {
        const x = xs[i], x1 = xs[i + 1];
        b.quad(p(j, x), p(j + 1, x), p(j + 1, x1), p(j, x1), i === 0 || i === 4 ? red : tile, true);
        b.beam(p(j + 1, x), p(j + 1, x1), j === 3 ? 0.291 : 0.149, j === 3 ? brass : lead);
        if (j === 3) {
          const y = V(0, -0.613, 0);
          b.quad(p(4, x), p(4, x1), p(4, x1).add(y), p(4, x).add(y), lead, true);
        }
      }
      const closeTrim = detail(b, 'near');
      for (let i = -10; i <= 10; i++) b.beam(p(j, i), p(j + 1, i), i % 5 === 0 ? 0.192 : 0.074, i % 5 ? lead : copper);
      closeTrim();
      for (const t of SIDES) {
        b.tri(p(j, t * 8.913), p(j + 1, t * 8.913), V(t * 8.913, 10.817, -67.2), chestnut, true);
      }
    }
    b.beam(V(s * 7.614, 15.397, -67.2), V(s * 10.197, 15.964, -67.2), 0.327, brass);
    b.beam(V(s * 9.283, 15.823, -67.2), V(s * 10.523, 17.192, -67.2), 0.392, copper);
    b.box(9.172, 0.406, 0.442, tar, 0, 11.031, -67.2 + 4.237 * s);
    for (let i = -4; i <= 4; i++) {
      b.beam(V(i * 2.016, 10.116, -67.2 + 3.697 * s), V(i * 2.016, 11.072, -67.2 + 4.874 * s), 0.222, tar);
    }
  }
  b.box(15.314, 0.363, 0.471, brass, 0, 15.388, -67.2);
  // The smoke emitter is centred on (6,16.14,-67).
  b.cyl(1.129, 1.366, 3.386, 10, iron, 6, 11.014, -67);
  b.cyl(1.523, 1.229, 1.364, 10, copper, 6, 13.648, -67);
  b.cyl(1.163, 1.313, 0.411, 10, tar, 6, 14.641, -67);
  b.cyl(1.434, 1.371, 1.012, 10, iron, 6, 15.026, -67);
  b.cyl(1.479, 1.486, 0.129, 10, copper, 6, 15.947, -67);
  b.cyl(1.074, 1.09, 0.131, 10, furnace, 6, 15.982, -67);
}

function quarters(k: Kit): void {
  const b = k.b;
  b.box(18, 6.6, 7.4, plum, 0, 7.8, -67.2);
  k.walk.box(18, 6.6, 7.4, { color: 0 }, 0, 7.8, -67.2);
  for (const s of SIDES) {
    b.push().translate(0, 4.5, -67.2 + s * 3.7).rotateY(s < 0 ? PI : 0);
    for (let j = -3; j <= 3; j++) {
      if (j === 0 && s > 0) continue;
      windowBay(b, j * 2.414, 3.34, 1);
    }
    for (const y of [0.356, 1.6, 5.398, 6.374]) b.box(18.046, 0.274, 0.357, y < 4 ? chestnut : tar, 0, y, 0.077);
    b.pop();
    b.push().translate(s * 9, 4.5, -67.2).rotateY(s * PI / 2);
    for (let j = -1; j <= 1; j++) windowBay(b, j * 2.122, 3.285, 0.947);
    for (const t of SIDES) {
      b.box(0.37, 6.774, 0.452, chestnut, t * 3.517, 3.366, 0.072);
      b.box(0.439, 0.293, 0.517, brass, t * 3.517, 1.461, 0.076);
      b.beam(V(t * 3.513, 5.878, 0.077), V(0, 8.974, 0.091), 0.284, tar);
    }
    b.pop();
    b.box(0.213, 3.681, 0.289, chestnut, s * 0.993, 6.296, -63.399);
    k.lantern(1.236 * s, 7.091, -63.206, 1.377);
  }
  b.box(1.961, 3.813, 0.165, indigo, 0, 6.399, -63.362);
  for (let i = -3; i <= 3; i++) b.box(0.235, 2.987, 0.116, chestnut, i * 0.24, 6.079, -63.237);
  b.box(2.174, 0.188, 0.334, copper, 0, 7.598, -63.236);
  b.box(1.747, 0.686, 0.216, teal, 0, 8.018, -63.29);
  b.push().translate(0, 8.026, -63.161);
  caption(b, 'GULL', 0.281, 1.334);
  b.pop();
}

function spire(k: Kit, s: number): void {
  const b = k.b;
  const x = s * 10.637, z = -71.893;
  b.push().translate(x, 4.491, z);
  b.cyl(0.671, 0.918, 3.383, 8, tar);
  b.cyl(1.411, 0.749, 0.81, 8, copper, 0, 3.317, 0);
  b.cyl(1.196, 1.213, 2.593, 8, sun, 0, 4.123, 0);
  b.cyl(1.607, 1.696, 0.343, 8, copper, 0, 6.601, 0);
  b.cyl(0.736, 1.692, 1.041, 8, tile, 0, 6.903, 0);
  b.cone(0.851, 2.204, 8, lead, 0, 7.826, 0);
  b.blob(0.239, 0.49, 0.24, 1, brass, 0, 10.065, 0);
  for (let j = 0; j < 8; j++) b.push().rotateY(TAU * j / 8).box(0.149, 2.762, 0.196, iron, 0, 5.324, 1.211).pop();
  b.cyl(1.321, 1.357, 0.154, 8, copper, 0, 5.391, 0);
  b.pop();
  k.light(x, 9.5, z, 3.21);
}

function rail(b: MeshBuilder, length: number): void {
  const n = Math.ceil(length / 1.417);
  b.box(length, 0.147, 0.142, copper, 0, 1.124, 0);
  b.box(length, 0.228, 0.271, chestnut, 0, 0.114, 0);
  const closeTrim = detail(b, 'near');
  for (let j = 0; j <= n; j++) {
    const x = length * (j / n - 0.5);
    b.box(0.141, 1.109, 0.165, tar, x, 0.562, 0);
    b.box(0.162, 0.08, 0.183, brass, x, 1.037, 0);
    if (j < n) b.beam(V(x, 0.193, 0), V(x + length / n, 1.122, 0), 0.093, teal);
  }
  closeTrim();
}

function flags(k: Kit): void {
  k.b.cyl(0.086, 0.269, 6.519, 8, tar, -5.816, 15.171, -67.2);
  k.b.blob(0.224, 0.412, 0.221, 0, brass, -5.816, 21.687, -67.2);
  stay(k.b, V(-5.816, 20.613, -67.2), V(-10.637, 14.111, -71.893), 0.636, 0.051, hemp, 7);
  const p = (v: number, i: number) => {
    const u = i / 14;
    return V(-5.816 + u * (2.741 + Math.sin(u * 8.672)), 21.455 - 3.221 * v - 0.881 * u + Math.sin(11 * u) * u * 0.276,
      -67.2 - u * (10.592 - 1.968 * Math.sin(v * PI)));
  };
  for (let j = 0; j < 6; j++) for (let i = 0; i < 14; i++) {
    const t = j / 6, t1 = (j + 1) / 6;
    panel(k.cloth, p(t, i), p(t, i + 1), p(t1, i + 1), p(t1, i),
      i < 1 ? P.gold : j === 0 || j === 5 ? P.soot : P.red, i / 15, (i + 1) / 15);
  }
}

export function sternCastle(k: Kit): void {
  const b = k.b;
  transom(k);
  floor(k, -11.736, 11.736, -72.78, -61.313, 4.5, false, 0.591);
  for (const s of SIDES) {
    broadside(k, s);
    spire(k, s);
    b.push().translate(s * 11.611, 4.5, -67.05).rotateY(PI / 2);
    rail(b, 11.181);
    b.pop();
    b.push().translate(6.742 * s, 4.5, -61.521);
    rail(b, 9.577);
    b.pop();
  }
  b.push().translate(0, 4.5, -72.702);
  rail(b, 20.791);
  b.pop();
  quarters(k);
  awning(b);
  flags(k);
  pilotHouse(k);
}
