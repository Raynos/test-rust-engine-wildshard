import type { MeshBuilder } from '../../util/meshBuilder.ts';
import type { Kit } from '../kit.ts';
import { detail } from '../artDistance.ts';
import { P, PI, SIDES, TAU, V, brass, hemp, panel, stay } from '../kitewick/craft.ts';
import { chestnut, copper, furnace, iron, tar, teal } from './naval.ts';
import type { russet } from './naval.ts';

function nest(b: MeshBuilder): void {
  b.cyl(1.927, 1.19, 0.511, 10, tar, 0, -0.217, 0);
  b.cyl(2.075, 1.917, 1.013, 10, teal, 0, 0.271, 0, true);
  b.cyl(2.12, 2.114, 0.141, 10, copper, 0, 1.271, 0, true);
  const mid = detail(b, 'throughMid');
  for (let j = 0; j < 10; j++) {
    b.push().rotateY(j * TAU / 10);
    b.beam(V(0, -0.024, 1.454), V(0, 1.431, 2.151), 0.134, chestnut);
    b.beam(V(0, -1.612, 0.401), V(0, 0.287, 1.799), 0.167, tar);
    b.box(0.178, 0.177, 0.198, brass, 0, 1.389, 2.139);
    b.pop();
  }
  b.cyl(1.993, 1.983, 0.089, 10, copper, 0, 0.417, 0, true);
  mid();
}

function fittings(b: MeshBuilder): void {
  b.cyl(0.788, 1.016, 0.616, 9, tar);
  b.cyl(0.823, 0.853, 0.206, 9, copper, 0, 0.543, 0);
  for (let j = 0; j < 9; j++) {
    b.push().rotateY(j * TAU / 9);
    b.beam(V(0, 0.051, 0.963), V(0, 1.221, 0.584), 0.201, chestnut, 0.137);
    b.box(0.174, 0.173, 0.251, iron, 0, 0.159, 0.927);
    b.pop();
  }
  b.cyl(0.716, 0.748, 0.158, 9, iron, 0, 1.121, 0);
  for (let j = 0; j < 5; j++) b.ring(0.606, 0.054, 4, 10, hemp, 0, 1.443 + j * 0.108, 0);
}

function mast(k: Kit, z: number, y: number, h: number): void {
  const b = k.b;
  b.cyl(0.342, 0.603, h, 9, chestnut, 0, y, z);
  b.cone(0.463, 1.214, 6, brass, 0, y + h, z);
  k.solid(0, y + 2.5, z, 0.55, 2.6, 0.55);
  b.push().translate(0, y, z);
  const near = detail(b, 'near');
  fittings(b);
  for (let i = 1; i <= 10; i++) {
    const r = 0.611 - i * 0.024;
    const t = i * h / 10.63;
    b.cyl(r + 0.074, r + 0.091, 0.285, 9, iron, 0, t - 0.073, 0);
    b.cyl(r + 0.094, r + 0.103, 0.083, 9, copper, 0, t + 0.053, 0);
  }
  near();
  const ny = y + h * 0.62;
  b.push().translate(0, ny - y, -0.997);
  nest(b);
  b.pop();
  b.box(1.531, 0.142, 0.141, iron, 0.387, h - 0.617, 0);
  b.pop();
  k.lantern(1.064, y + h - 1.27, z, 1.624);
  for (const s of SIDES) {
    const head = V(s * 1.319, ny, z - 1.716);
    const foot = (j: number) => V(s * 9.369, 1.218, z - 3.411 + j * 1.983);
    for (let j = 0; j < 4; j++) b.beam(foot(j), head, 0.094, hemp);
    const mid = detail(b, 'throughMid');
    for (let i = 1; i < 22; i++) {
      const t = i / 23;
      b.beam(foot(0).lerp(head, t), foot(3).lerp(head, t), 0.053, i % 5 === 0 ? tar : hemp);
    }
    const close = detail(b, 'near');
    for (let j = 0; j < 4; j++) {
      const p = foot(j);
      b.box(0.225, 0.292, 0.262, iron, p.x, p.y, p.z);
      b.blob(0.125, 0.157, 0.131, 0, copper, p.x - s * 0.092, p.y + 0.237, p.z);
    }
    close();
    mid();
  }
}

/** A staysail with a torn tail takes the wind across the ship. The
 * lower point is kept high above the hold vent’s arc, even at full lift. */
function staysail(k: Kit, from: number, to: number, peak: number, foot: number, depth: number, tack: number): void {
  const b = k.b, cloth = k.cloth;
  const a = V(0, peak, from), c = V(0, foot, to);
  stay(b, a, c, 1.093, 0.086, hemp, 10);
  const p = (u: number, v: number) => {
    const span = 0.046 + 0.884 * u;
    const rise = (1 - span) * peak + span * foot - 4.372 * span * (1 - span);
    const flap = Math.sin(PI * u);
    const corner = tack > 0 ? 0.313 : 0.219;
    const edge = u < corner ? u / corner : (1 - u) / (1 - corner);
    const cut = depth * edge * (0.769 + 0.231 * edge);
    const tuck = 0.652 * Math.sin(3.211 + u * 34.433) * Math.pow(v, 5) * flap;
    const heel = (from * (1 - span) + to * span) + v * 0.454 * flap;
    return V(tack * (flap * Math.sin(v * 2.421) * 3.672 + v * flap * 0.395 * Math.sin(34 * u)), rise - cut * v + tuck, heel);
  };
  for (let i = 0; i < 32; i++) {
    const u = i / 32, w = (i + 1) / 32;
    for (let j = 0; j < 9; j++) {
      if (j > 6 && (i === 15 || i === 20 && tack < 0)) continue;
      const v = j / 9, t = (j + 1) / 9;
      const dye = j === 0 ? P.soot : j === 7 ? P.soot : j === 8 ? P.gold
        : (i === 2 || i === 4) && j > 1 ? P.ivory
        : (i === 13 || i === 14) && j === 4 ? P.gold
        : (i === 11 || i === 16) && j === 4 ? P.gold
        : i % 4 === 1 ? 0xe2402a : i % 4 === 3 ? 0xe04e2c : 0xd1352a;
      panel(cloth, p(u, v), p(u, t), p(w, t), p(w, v), dye, v * 0.234, t * 0.234, 0.635);
    }
  }
  const clew = p(tack > 0 ? 10 / 32 : 7 / 32, 1);
  stay(b, V(0, peak - depth - 9, from), clew, 0.204, 0.061, hemp, 4);
  stay(b, clew, V(tack * 9.21, 1.117, from - 1.875), 0.264, 0.049, hemp, 4);
  b.blob(0.207, 0.261, 0.179, 0, brass, clew.x, clew.y, clew.z);
}

export function spars(k: Kit): void {
  mast(k, 6, 0, 38.431);
  mast(k, -22.5, -5.5, 35.841);
  staysail(k, 6, -22.5, 38.09, 29.359, 15.331, -1);
  staysail(k, -22.5, -64.459, 29.814, 15.511, 10.843, 1);
  k.b.cyl(0.237, 0.483, 4.027, 9, iron, 0, 11.182, -64.459);
  for (const s of SIDES) {
    k.b.beam(V(2.46 * s, 11.926, -64.374), V(0, 15.313, -64.459), 0.218, copper);
    stay(k.b, V(s * 8.217, 25.926, 31.569), V(0, 37.936, 6), 1.148, 0.077, hemp, 7);
    stay(k.b, V(s * 10.588, 13.548, -71.886), V(0, 28.689, -22.5), 1.548, 0.067, hemp, 8);
  }
  k.b.cyl(0.291, 0.356, 0.536, 8, furnace, 0, 15.047, -64.459);
}
