// Dressing for the Tin Hand's existing defensive line. Keep a separate
// noise stream so a new chip can never shift a stake, gate or lantern.
import { mixCol, shade } from '../../chars/build.ts';
import type { Col, MeshBuilder } from '../../chars/build.ts';
import { Rng, hash1 } from '../../core/noise.ts';
import type { Dresser } from '../dress.ts';
import { campWays, onWay } from '../roads.ts';
import type { CampYard } from '../roads.ts';
import { quad, slab } from '../props/joinery.ts';
import type { V3 } from '../props/joinery.ts';

type Point = [number, number];
const cord = 0x9e7049;
const bark = 0x54342c;
const split = 0xa57449;

/** The same hexagonal footprint, hewn shoulders and six unequal facets.
 * No caps inside the log. Each instance turns a different face outwards. */
export function hewn(m: MeshBuilder, spike = false): void {
  m.grainPush(1);
  const n = spike ? 5 : 6,
    radius = spike ? 0.075 : 0.21;
  const ring = (i: number, top: boolean): V3 => {
    const a = (i * Math.PI * 2) / n;
    const r = top ? (spike ? 0.06 : 0.17) : radius;
    const y = top ? (spike ? 1.5 : 3) + (hash1(i * 47) - 0.5) * (spike ? 0.12 : 0.32) : spike ? -0.5 : -0.7;
    return [Math.cos(a) * r, y, Math.sin(a) * r];
  };
  const tip: V3 = spike ? [0.008, 1.95, 0] : [0.028, 3.6, -0.013];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const a = ring(i, false),
      b = ring(i, true),
      c = ring(j, true),
      d = ring(j, false);
    const wood = mixCol(0x432d39, 0x674134, [0.2, 0.88, 0.31, 0.07, 0.73, 0.45][i]);
    quad(m, a, b, c, d, shade(wood, 0.47), wood, shade(wood, 0.88), shade(wood, 0.42));
    const cut = shade(0x986340, 0.66 + hash1(i * 91) * 0.59);
    m.poly([b, tip, c], cut);
    if (!spike) {
      const line = (t: number, f: number): V3 => [
        (a[0] + (d[0] - a[0]) * f) * (1.016 - t * 0.19),
        -0.7 + t * 3.6,
        (a[2] + (d[2] - a[2]) * f) * (1.016 - t * 0.19),
      ];
      m.poly([line(0.32, 0.17), line(0.87, 0.22), line(0.95, 0.29)], shade(wood, 1.38));
    }
  }
  m.grainPop();
}

/** Broad tilted ledges, then chips broken off the same bedding plane. */
function stone(m: MeshBuilder, x: number, y: number, z: number, w: number, h: number, depth: number, tilt: number, col: Col) {
  const a: V3 = [-0.55, -0.36, 0.24],
    b: V3 = [0.22, -0.52, 0.48],
    c: V3 = [0.51, -0.12, 0.29];
  const d: V3 = [0.31, 0.43, 0.16],
    e: V3 = [-0.32, 0.21, 0.42],
    f: V3 = [-0.47, 0.37, -0.31];
  const g: V3 = [0.35, 0.52, -0.42],
    k: V3 = [0.21, -0.55, -0.48],
    l: V3 = [-0.52, -0.39, -0.21];
  m.push().translate(x, y, z).rotate(0, 0, tilt).scale(w, h, depth);
  m.poly([a, b, e], shade(col, 0.72));
  m.poly([b, c, d, e], col);
  m.poly([e, d, g, f], shade(col, 1.43));
  m.poly([a, e, f, l], shade(col, 0.82));
  m.poly([c, k, g, d], shade(col, 0.64));
  m.poly([b, k, c], shade(col, 0.54));
  m.poly([l, f, g, k], shade(col, 0.84));
  m.poly([a, l, k, b], shade(col, 0.52));
  m.pop();
}

function scrub(m: MeshBuilder, x: number, y: number, z: number, rng: Rng, sage: boolean) {
  for (let i = 0; i < 11; i++) {
    const a = i * 2.4;
    const h = rng.range(0.21, 0.44),
      w = sage ? 0.076 : 0.04;
    const r = (0.51 - h) * 1.3,
      u = Math.cos(a),
      v = Math.sin(a);
    const col = rng.pick(sage ? [0x848052, 0x6f7554, 0x7e735b] : [0xa99751, 0x81834b, 0x788453]);
    const foot: V3 = [x, y - 0.07, z],
      tip: V3 = [x + u * r, y + h, z + v * r];
    const left: V3 = [x + u * r * 0.42 - v * w, y + h * 0.56, z + v * r * 0.42 + u * w];
    const right: V3 = [x + u * r * 0.42 + v * w, y + h * 0.56, z + v * r * 0.42 - u * w];
    const seam: V3 = [x + u * r * 0.34, y + h * 0.56, z + v * r * 0.34];
    m.poly([foot, left, tip, seam], col, 0, 0, true);
    m.poly([foot, seam, tip, right], shade(col, 0.63), 0, 0, true);
  }
}

/** Braces stop on the last log before each opening. Local z is out.
 * Stay at the wall, behind the projecting pikes. */
export function bankRun(d: Dresser, run: Point[], seed: number) {
  const rng = new Rng(seed * 971 + Math.floor(run[0][0] * 100));
  for (let i = 0; i < run.length - 1; i += 6) {
    const a = run[i],
      b = run[Math.min(i + 6, run.length - 1)];
    const x = (a[0] + b[0]) / 2,
      z = (a[1] + b[1]) / 2;
    const yaw = Math.atan2(b[1] - a[1], a[0] - b[0]);
    const w = Math.hypot(b[0] - a[0], b[1] - a[1]),
      r = w / 2;
    const base = d.ground.heightAt(x, z);
    const height = (u: number, v: number) =>
      d.ground.heightAt(x + u * Math.cos(yaw) + v * Math.sin(yaw), z - u * Math.sin(yaw) + v * Math.cos(yaw)) - base;
    d.place(
      x,
      z,
      yaw,
      (m) => {
        // An earth lip, folded down into the terrain at its ragged edge.
        const lip: V3[] = [],
          foot: V3[] = [];
        for (let j = 0; j <= 5; j++) {
          const u = (j / 5 - 0.5) * (w + 0.18),
            v = rng.range(0.48, 0.79);
          lip.push([u, height(u, 0) + rng.range(0.21, 0.29), 0.08]);
          foot.push([u, height(u, v) - 0.076, v]);
          if (j) quad(m, foot[j - 1], foot[j], lip[j], lip[j - 1], 0x904c39, 0x824632, 0x5c3532, 0x522e2c);
        }
        for (let j = 0; j < 5; j++) {
          const u = rng.range(-r, r),
            v = rng.range(0.28, 0.67);
          stone(
            m,
            u,
            height(u, v) + 0.055,
            v,
            rng.range(0.14, 0.4),
            rng.range(0.12, 0.27),
            0.29,
            rng.range(-0.28, 0.48),
            rng.pick([0x784137, 0x98523d, 0x6a3732]),
          );
        }
        if (w > 1.4 && rng.chance(0.68)) {
          scrub(m, -0.19, height(-0.19, 0.59) + 0.05, 0.59, rng, false);
          scrub(m, 0.13, height(0.13, 0.56) + 0.05, 0.56, rng, true);
        }
        m.grainPush(1, 1, 0, 0);
        for (const y of [0.58, 2.21]) {
          slab(m, 0, y, 0.272, w + 0.086, 0.15, 0.186, y > 1 ? 0x724735 : 0x57382c);
          slab(m, 0, y + 0.055, 0.367, w, 0.012, 0.004, 0x946443, 'Z');
          for (let u = -r + 0.19; u < r; u += 0.4) slab(m, u, y, 0.368, 0.035, 0.036, 0.012, 0x30262a, 'ZY');
        }
        m.grainPop();
        // Straps pass behind the log. The crossing ends bind the top rail.
        for (const s of [-1, 1]) {
          for (const dy of [-0.024, 0.023]) {
            m.rod([r - 0.16, 2.21 + 0.112 * s + dy, 0.39], [r + 0.16, 2.21 - 0.112 * s + dy, 0.39], 0.016, 0.016, 4, cord);
          }
          for (const edge of [-1, 1]) {
            const h = 2.21 + edge * 0.115;
            m.rod([r + s * 0.16, h, 0.39], [r + s * 0.21, h, -0.11], 0.017, 0.017, 4, cord);
          }
          m.rod([r - 0.16, 2.21 + 0.13 * s, 0.385], [r + 0.16, 2.21 + 0.13 * s, 0.385], 0.017, 0.017, 4, cord);
        }
      },
      base,
    );
  }
}

/** On the cliff shoulders, outside the yard and away from the railway. */
export function scree(d: Dresser, x: number, z: number, yaw: number, seed: number) {
  const rng = new Rng(seed);
  d.place(x, z, yaw, (m, y) => {
    m.grainPush(2);
    for (let i = 0; i < 48; i++) {
      const u = rng.range(-4.6, 4.6),
        v = rng.range(-0.5, 1.3);
      const h = d.ground.heightAt(x + u * Math.cos(yaw) + v * Math.sin(yaw), z - u * Math.sin(yaw) + v * Math.cos(yaw)) - y;
      if (Math.abs(h) > 5) continue;
      const w = i < 11 ? rng.range(1.4, 3.0) : rng.range(0.27, 0.92);
      const thick = w * rng.range(0.36, 0.6);
      const bank = Math.max(0, 1 - Math.abs(u) * 0.18);
      const lift = seed === 11 && i < 11 ? bank * 1.78 : -0.14;
      if (seed !== 11 && i < 11) stone(m, u, h - 0.73, v, w * 1.1, 1.85, w * 0.83, 0.28, 0x81443c);
      if (lift > 0) stone(m, u, h + lift * 0.22 - 0.25, v, w * 1.34, lift * 2.2 + 0.86, w, 0.21, 0x703c35);
      m.push()
        .translate(u, h + lift, v)
        .rotate(0, rng.range(-0.33, 0.33), 0);
      stone(m, 0, 0, 0, w, thick, w * 0.72, rng.range(0.27, 0.64), rng.pick([0x88483e, 0xa35b48, 0x8d4e46, 0x713a39]));
      m.pop();
    }
    m.grainPop();
  });
}

/** Chopping block and the last armful of kindling, tucked into the bank. */
export function woodpile(d: Dresser, x: number, z: number, yaw: number) {
  const rng = new Rng(503);
  d.place(x, z, yaw, (m) => {
    m.cyl(0, -0.13, 0.36, 0, 0.29, 0.207, 9, bark);
    m.cyl(0, 0.355, 0.45, 0, 0.208, 0.195, 9, 0x68402e);
    m.cyl(0, 0.45, 0.453, 0, 0.19, 0.19, 9, split);
    m.cyl(0.014, 0.453, 0.455, 0, 0.132, 0.132, 9, 0x98603e);
    m.cyl(0.016, 0.455, 0.456, 0, 0.106, 0.106, 9, 0xc59258);
    for (let i = 0; i < 7; i++) {
      m.push().rotate(0, i * 0.89, 0);
      m.poly(
        [
          [-0.068, 0, 0.36],
          [0, 0.33, 0.18],
          [0.063, 0, 0.35],
        ],
        0x66392a,
        0,
        0,
        true,
      );
      m.pop();
    }
    for (let row = 0; row < 3; row++)
      for (let i = 0; i < 3 - row; i++) {
        const u = -1 + i * 0.219 + row * 0.11,
          h = 0.105 + row * 0.189;
        const end = 0.39 + rng.range(-0.07, 0.07);
        m.rod([u, h, -0.29], [u, h, end], 0.11, 0.104, 6, bark);
        m.rod([u, h, end], [u, h, end + 0.015], 0.092, 0.092, 6, shade(split, rng.range(0.85, 1.42)));
        m.poly(
          [
            [u - 0.085, h - 0.04, end + 0.016],
            [u + 0.075, h + 0.044, end + 0.016],
            [u - 0.064, h - 0.015, end + 0.016],
          ],
          bark,
          0,
          0,
          true,
        );
      }
    for (let i = 0; i < 2; i++) {
      m.push()
        .translate(-0.65, i ? 0.64 : 0.065, i ? 0 : 0.73)
        .rotate(0, i ? 0.32 : 1.28, 0);
      slab(m, 0, 0, 0, 0.17, 0.11, 0.55, split);
      slab(m, 0, -0.042, 0, 0.18, 0.047, 0.553, bark);
      m.pop();
    }
    for (let i = 0; i < 31; i++) {
      const a = rng.range(-1.7, 1.7),
        r = rng.range(0.3, 0.7);
      m.push()
        .translate(Math.sin(a) * r, 0.016, Math.cos(a) * r)
        .rotate(0, i * 2.4, 0);
      m.poly(
        [
          [-0.02, 0, 0],
          [0.01, 0.006, 0.11],
          [0.03, 0.002, 0.02],
        ],
        rng.pick([split, 0xf3c88a, 0xb8814c]),
        0,
        0,
        true,
      );
      m.pop();
    }
  });
}

export function towerRoll(m: MeshBuilder, width: number) {
  m.push().translate(-0.59, 0.25, width - 0.21);
  m.rod([-0.39, 0, 0], [0.39, 0, 0], 0.158, 0.158, 10, 0xc4955e);
  for (const s of [-1, 1]) {
    m.rod([s * 0.2, 0, 0], [s * 0.26, 0, 0], 0.169, 0.169, 10, 0x593125);
    for (let i = 0; i < 4; i++) {
      const x = s * (0.39 + 0.004 * i),
        r = 0.14 - 0.031 * i;
      m.rod([x, 0, 0], [x + s * 0.004, 0, 0], r, r, 9, i % 2 ? 0xd2a870 : 0x714436);
    }
  }
  m.pop();
}

/** The whole stack is solid to 1.4 m. Give the waist-high shipping
 * chest a continuous battered lid and a pale canvas wrap that reads
 * from the yard as well as the gate. No loose prop pokes above cover. */
export function freightChest(m: MeshBuilder) {
  m.push().translate(0.1, 0.8, 0.04);
  m.grainPush(1, 1, 0, 0);
  for (let i = 0; i < 3; i++) {
    const col = [0x74503d, 0x926042, 0x754b38][i];
    slab(m, 0, 0.09 + i * 0.17, 0, 2.31, 0.169, 0.77, col, 'xXzZ');
  }
  slab(m, 0, 0.555, 0, 2.38, 0.087, 0.84, 0x8c6548);
  for (const z of [-1, 1]) {
    slab(m, 0, 0.58, z * 0.423, 2.32, 0.016, 0.008, 0xb79060);
    for (const x of [-1.06, -0.51, 0.51, 1.06]) {
      slab(m, x, 0.27, z * 0.39, 0.07, 0.52, 0.025, 0x383138);
      for (const h of [0.07, 0.46]) slab(m, x, h, z * 0.408, 0.027, 0.027, 0.012, 0xaf8858);
    }
  }
  m.grainPop();
  // One patch of sun-bleached cloth folded over the rim. Raised
  // edges catch the low sun at both ends of the yard.
  slab(m, -0.17, 0.607, 0, 0.53, 0.016, 0.86, 0x927454);
  for (const z of [-1, 1]) {
    const end = z * 0.431;
    m.poly(
      [
        [-0.435, 0.613, end],
        [0.095, 0.613, end],
        [0.084, 0.32, end],
        [-0.2, 0.27, end + z * 0.023],
        [-0.445, 0.305, end],
      ],
      0x9c7853,
      0,
      0,
      true,
    );
    slab(m, -0.32, 0.468, z * 0.453, 0.037, 0.299, 0.005, 0x6f322a);
  }
  m.pop();
}

/** Stones kicked to either side of the ways between the gate, the tents and the fire. The ways themselves
 * are painted into the ground (roads.ts, `campWays`): nothing lies on it. */
export function yardPaths(d: Dresser, yard: CampYard) {
  for (const w of campWays(yard)) {
    const rng = new Rng(w.seed);
    const [x, z] = onWay(yard, w, 0);
    d.place(x, z, 0, (m, y) => {
      m.grainPush(2);
      const count = Math.ceil(w.length / 0.44);
      for (let i = 3; i < count - 1; i += 3) {
        const t = (w.length * i) / count + rng.range(-0.3, 0.3);
        const [px, pz] = onWay(yard, w, t, w.width * (i % 2 ? 1 : -1) * rng.range(0.55, 1.05));
        stone(m, px - x, d.ground.heightAt(px, pz) - y - 0.012, pz - z, rng.range(0.06, 0.16), 0.074, 0.092, 0.2, rng.pick([0x7d5a4c, 0x8f6a58, 0x9c7a66]));
      }
      m.grainPop();
    });
  }
}
