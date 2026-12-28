// The Lazy K yard. Coordinates on the flat between the gate and the barn.
import { Rng } from '../../core/noise.ts';
import type { Dresser } from '../dress.ts';
import { BARN_PATH } from '../roads.ts';
import { lariat } from './bell-front.ts';
import { fall, skirt } from './scree.ts';
import { turned } from './furniture.ts';
import type { MeshBuilder, Col } from '../../chars/build.ts';
import { baulk, quad, wire } from '../props/joinery.ts';
import type { V3 } from '../props/joinery.ts';

function hoofprints(d: Dresser): void {
  const r = new Rng(1701);
  let length = 0, at = 2.2;
  const pts = BARN_PATH.pts;
  for (let i = 1; i < pts.length; i++) {
    const [x, z] = pts[i - 1]!, [tx, tz] = pts[i]!;
    const dx = tx - x, dz = tz - z;
    const run = Math.hypot(dx, dz);
    d.place(x, z, Math.atan2(dx, dz), m => {
      for (; at < length + run; at += 0.73 + 0.28 * r.next()) {
        if (r.next() < 0.28) continue;
        const cross = Math.sin(at * 0.81) * 0.23 + r.range(-0.07, 0.07);
        for (const side of [-1, 1]) {
          const stride = side * 0.16;
          m.push().translate(cross + stride, 0.018, at - length + stride).rotate(0, r.range(-0.22, 0.22), 0);
          for (const hoof of [-1, 1]) {
            const u = 0.041 * hoof;
            m.poly([[u - 0.029, 0, -0.05], [u - 0.03, 0, 0.035], [u * 0.68, 0, 0.087], [u + 0.03, 0, 0.025], [u + 0.027, 0, -0.05]], r.next() > 0.5 ? 0x73422e : 0x884d33);
          }
          m.pop();
        }
      }
    });
    length += run;
  }
}

// Fresh wood where the axe clipped the head of the post.
export function ranchPost(m: MeshBuilder, x: number, y: number, z: number): void {
  baulk(m, [x, y - 0.039, z], [x, y + 0.013, z], 0.174, 0.164, 0xfac578, { caps: 2, arris: true });
}

// A strip of broken heartwood below the worn upper edge. The bevel and
// the grain follow both the fall of the ground and each timber's own lean.
export function ranchRail(m: MeshBuilder, a: V3, b: V3, col: Col): void {
  const dx = b[0] - a[0], dz = b[2] - a[2];
  const length = Math.hypot(dx, dz), rise = b[1] - a[1];
  m.push().translate(...a).rotate(0, Math.atan2(-dz, dx), 0);
  baulk(m, [0, 0, 0], [length, rise, 0], 0.094, 0.112, col, { arris: true });
  m.grainPush(1, length, rise, 0);
  for (const side of [-1, 1]) {
    const at = (t: number, h: number, z = 0.049): V3 => [length * t, h + rise * t, z * side];
    m.poly([at(0, 0.035), at(1, 0.035), at(1, 0.058, 0.032), at(0, 0.058, 0.032)], 0xffc974, 0, 0, true);
    const r = new Rng(Math.floor(a[1] * 1000 + b[0] * 23));
    for (let i = 0; i < 4; i++) {
      const start = r.next() * 0.62, end = start + r.range(0.12, 0.36);
      const y = i * 0.016 - 0.029;
      m.poly([at(start, y), at(start + 0.1, y + 0.008), at(end, y + 0.002)], i % 2 ? 0x352032 : 0xb88751, 0, 0, true);
    }
  }
  m.grainPop();
  m.pop();
}

function hitch(d: Dresser): void {
  // The travel marker is set three metres west and south of the landmark.
  d.place(427, 253, 5 * Math.PI / 4, m => {
    // Keep the brass travel plate clear between the two worn lengths.
    m.grainPush(1, 1, 0, 0);
    for (const [a, b] of [[-1.22, -0.12], [0.12, 1.21]] as const) {
      quad(m, [a, 0.993, 0.079], [b, 0.993, 0.079], [b, 1.033, 0.048], [a, 1.033, 0.048], 0xab6436, 0xc29157, 0xffcc7c, 0xffbf65);
      m.poly([[a, 0.964, 0.078], [b, 0.972, 0.078], [a + 0.29, 0.979, 0.079]], 0x774531, 0, 0, true);
    }
    m.grainPop();
    m.push().translate(0.61, 1.05, 0);
    lariat(m);
    m.pop();
    const r = new Rng(4382);
    for (const end of [-1, 1]) {
      m.blob(end * 1.3, -0.016, 0, 0.58, 0.093, 0.34, 9, 2, 0x955e2e);
      for (let i = 0; i < 57; i++) {
        const x = end * 1.3 + r.range(-0.53, 0.53), z = r.range(-0.28, 0.28);
        const a = r.next() * Math.PI, len = r.range(0.08, 0.22);
        m.push().translate(x, 0.031 + r.next() * 0.026, z).rotate(0, a, 0.16);
        m.poly([[-len, 0, 0], [0, 0, 0.024], [len, 0.024, 0], [0, 0, -0.013]], i % 3 ? 0xd6973f : 0xffcf67, 0, 0, true);
        m.pop();
      }
    }
  });
}

function pail(d: Dresser): void {
  // Beside the trough's north end, just beyond the rim.
  d.place(430.34, 255.94, 0.25, m => {
    m.blob(0, -0.022, 0, 0.44, 0.059, 0.36, 9, 2, 0x414d60);
    m.blob(-0.34, -0.012, 0.08, 0.19, 0.036, 0.11, 7, 2, 0x586371);
    turned(m, [[0.17, 0.02], [0.2, 0.34]], 9, 0x806658);
    for (const y of [0.07, 0.3]) turned(m, [[0.173 + y * 0.1, y], [0.176 + y * 0.1, y + 0.032]], 9, 0x352632);
    m.cyl(0, 0.3, 0.31, 0, 0.18, 0.18, 9, 0x49727a, 0.9);
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 8, b = (i + 1) * Math.PI / 8;
      wire(m, [0.206 * Math.cos(a), 0.29 + 0.23 * Math.sin(a), 0], [0.206 * Math.cos(b), 0.29 + 0.23 * Math.sin(b), 0], 0.012, 0x251d2a);
    }
  });
}

export function ranchYard(d: Dresser): void {
  d.far(44, () => { hoofprints(d); hitch(d); pail(d); });
  // The low shoulder of the Anvil, outside the wagon's turning space.
  fall(d, [
    [438.96, 265.8, 250.97, -1.08, 0.69],
    [438.1, 269.1, 250.81, 1.24, 0.56, true],
    [437.37, 272.2, 250.74, 0.57, 0.63],
  ]);
  skirt(d, 436.88, 271.3, 1.77, 8, 251);
  const y = d.ground.heightAt(437.08, 266.5);
  d.put('mesquite_a', 437.08, y - 0.12, 266.5, -0.5, 1.06, [0.29, 0.43, 0.42]);
  d.put('juniper_b', 437.83, d.ground.heightAt(437.83, 267.4) - 0.12, 267.4, 1.7, 1.13, [0.56, 0.68, 0.63]);
  d.packs.place('pear_1', 437.35, 264.94, 0.8, undefined, 1.39, { solid: false });
}
