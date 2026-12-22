import { BufferAttribute, BufferGeometry } from 'three';
import { ROW, shutPort } from './battery.ts';
import type { Kit } from '../kit.ts';
import { detail } from '../artDistance.ts';
import { PI, SIDES, V, brass } from '../kitewick/craft.ts';
import { chestnut, copper, furnace, iron, russet, sun, tar, teal } from './naval.ts';

/** Hull half-width along the ship (bow at +z). */
const HW_Z = [-72, -62, -30, -24, 30, 42, 54];
const HW_W = [8, 13.4, 13.4, 9.8, 9.8, 6, 0.6];
export function halfW(zz: number): number {
  let i = 0;
  while (i < HW_Z.length - 2 && zz > HW_Z[i + 1]) i++;
  const t = Math.min(1, Math.max(0, (zz - HW_Z[i]) / (HW_Z[i + 1] - HW_Z[i])));
  return HW_W[i] + (HW_W[i + 1] - HW_W[i]) * t;
}
/** Top of the hull's side (the gunwale) along the ship. */
export function sheer(zz: number): number {
  const lift = zz > 30 ? ((zz - 30) / 24) ** 2 * 5 : 0;
  // she rises a little toward the stern castle, like every galleon should
  const aft = zz < -30 ? ((-30 - zz) / 42) ** 2 * 2.2 : 0;
  return 1.25 + lift + aft;
}
function hullLoft(rings: number, seg: number): BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= rings; i++) {
    const zz = -72 + (126 * i) / rings;
    const w = halfW(zz);
    const top = sheer(zz);
    const t = (zz + 72) / 126;
    // keel line: deep amidships, sweeping up to the prow
    const keel = -21 + Math.max(0, t - 0.62) ** 2 * 90 + Math.max(0, 0.12 - t) ** 2 * 300;
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * Math.PI;
      const sx = -Math.cos(a);
      const sy = Math.sin(a);
      // a full round belly with a little tumblehome near the rail
      const bulge = 1 + 0.1 * Math.sin(a) * (1 - Math.abs(sx));
      pos.push(sx * w * bulge * (0.9 + 0.1 * Math.abs(sx)), top - (top - keel) * Math.pow(sy, 0.75), zz);
    }
  }
  const row = seg + 1;
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < seg; j++) {
      const a = i * row + j;
      idx.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
    }
  }
  // stern plate
  const n0 = pos.length / 3;
  pos.push(0, sheer(-72) - 3, -72.2);
  for (let j = 0; j < seg; j++) idx.push(n0, j + 1, j);
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const stations = [-72, -67, -62, -57, -52, -47, -42, -37, -32, -30, -27, -24, -19, -14, -9, -4, 1, 6, 11, 16, 21, 26, 30, 34, 38, 42, 45, 48, 51, 54];
const cuts = [0, 0.018, 0.049, 0.064, 0.09, 0.162, 0.19, 0.214, 0.25, 0.314, 0.393, 0.457, 0.52, 0.558, 0.584, 0.64, 0.694, 0.747, 0.792, 0.839, 0.883, 0.92, 0.966, 1];
const paints = [copper, chestnut, tar, copper, teal, iron, copper, tar, chestnut, chestnut, russet, chestnut, tar, copper, iron, tar, iron, chestnut, tar, iron, copper, iron, tar];

function keel(z: number) {
  const t = (z + 72) / 126;
  return -21 + Math.max(0, t - 0.62) ** 2 * 90 + Math.max(0, 0.12 - t) ** 2 * 300;
}

/** Stations run stern to bow. The first six strakes keep a straight
 * tumblehome over the lights. Roll underneath as the deck narrows. */
function line(s: number, t: number, z: number, relief = 0) {
  const w = halfW(z), y = sheer(z);
  const angle = t * PI / 2;
  const a = Math.max(0, t - 0.21) / 0.79;
  const scale = Math.cos(PI * a * 0.5) * (1 + 0.013 * Math.sin(PI * 6 * t));
  const radius = w * scale + 0.109 * (1 - t) + relief;
  return V(s * radius, y + (keel(z) - y) * Math.pow(Math.sin(angle), 0.774), z);
}

function planking(k: Kit): void {
  const b = k.b;
  for (const s of SIDES) {
    for (let j = 0; j < cuts.length - 1; j++) {
      const up = cuts[j], down = cuts[j + 1];
      for (let i = 0; i < stations.length - 1; i++) {
        const z0 = stations[i], z1 = stations[i + 1];
        const upper = (z: number) => line(s, up, z);
        const lower = (z: number) => line(s, down, z);
        const scorched = s > 0 && z0 >= -19 && z1 <= 1 && j >= 7 && j < 12 && (i * 3 + j * 5) % 8 < 5;
        const dented = !scorched && j > 8 && (i * 3 + j * 5) % 9 === 2;
        const paint = scorched ? tar : dented ? chestnut : paints[j];
        b.quad(upper(z0), s > 0 ? upper(z1) : lower(z0), lower(z1), s > 0 ? lower(z0) : upper(z1),
          { ...paint, grain: paint.grain && 'z' });
      }
    }
    for (const t of [0.057, 0.194, 0.56]) {
      const mid = detail(b, 'throughMid');
      for (let i = 0; i < stations.length - 1; i++) {
        const z0 = stations[i], z1 = stations[i + 1];
        const rail = (z: number) => line(s, t, z, 0.091);
        if (s > 0 && t > 0.5 && z0 > -19 && z1 < -4) continue;
        b.beam(rail(z0), rail(z1), t < 0.1 ? 0.367 : 0.283, t > 0.4 ? copper : russet, t > 0.4 ? 0.374 : 0.441);
      }
      mid();
    }

    // Tie the upper cheeks into the curve at the bow and carry the
    // projecting corners of the forecastle on a pair of outer brackets.
    const p = V(9.425 * s, -0.411, 43.844);
    b.beam(V(9.43 * s, -0.44, 29.96), p, 0.675, tar, 0.559);
    b.beam(V(9.43 * s, -0.685, 29.96), V(p.x, -0.671, p.z), 0.311, copper);
    b.beam(p, V(s * 4.914, -0.537, 43.919), 0.513, chestnut);
    for (const z of [34, 37, 40, 43.656]) {
      b.beam(V(s * 9.392, -0.631, z), line(s, 0.247, z, -0.161), 0.439, russet);
      b.beam(V(s * 9.443, -0.441, z), line(s, 0.139, z, -0.091), 0.319, iron);
    }
    // The rounded belly terminates in a bevelled stem.
    for (const z of [-72, 54]) {
      const out = z > 0 ? 1 : -1;
      const knot = V(0, sheer(z) - (z > 0 ? 1 : 4), z + out * 0.173);
      for (let j = 0; j < cuts.length - 1; j++) {
        const a = line(s, cuts[j], z), c = line(s, cuts[j + 1], z);
        b.tri(knot, out === s ? c : a, out === s ? a : c, paints[j]);
      }
    }
  }
}

/** Reinforced bands pass under the copper belly. Brace the cut ends
 * with shims and doubled bolts where the port quarter has buckled. */
function ribs(k: Kit): void {
  const b = k.b;
  const t = [0.016, 0.219, 0.468, 0.643, 0.794, 0.919, 1];
  for (const s of SIDES) {
    for (const z of [-62, -52, -42, -32, -24, -14, -4, 6, 16, 26, 34, 42, 48]) {
      const broken = s > 0 && (z === -14 || z === -4);
      for (let i = 0; i < t.length - 1; i++) {
        const low = line(s, t[i + 1], z, 0.123), high = line(s, t[i], z, 0.123);
        if (i === 1 && broken) {
          b.beam(high, high.clone().lerp(low, 0.489).add(V(s * 0.493, 0, 0.291)), 0.427, tar);
          continue;
        }
        b.beam(high, low, i === 0 ? 0.529 : 0.4, i === 0 ? chestnut : iron, 0.624);
        if (i === 2 || i === 0) b.box(0.717, 0.447, 0.716, copper, high.x, high.y, z);
        const near = detail(b, 'near');
        if (i === 0) b.box(0.117, 0.247, 0.271, brass, high.x + s * 0.365, high.y, z);
        if (i === 1 || i === 2) b.beam(high.clone().add(V(0.217 * s, 0, 0)), low.clone().add(V(0.217 * s, 0, 0)), 0.149, copper);
        near();
      }
    }
  }
}

function ports(k: Kit): void {
  const b = k.b;
  for (const s of SIDES) {
    for (const z of [-59.666, -54.895, -50.048, -45.225, -40.356, -35.549, -21.5, -17, -12.5, -7.837, -1.6, 2.354, 8.42, 12.552, 18.711, 22.54, 28]) {
      const p = line(s, z >= -22 && z < -11 ? 0.069 : 0.124, z, 0.134);
      const ruined = s > 0 && z > -16 && z < -1;
      b.push().translate(p.x, p.y, z).rotateY(s * PI / 2);
      b.box(2.711, 2.281, 0.299, tar);
      b.box(2.321, 1.719, 0.061, ruined ? iron : sun, 0, 0, 0.162);
      const closeTrim = detail(b, 'near');
      b.box(0.166, 1.899, 0.19, iron, 0, 0, 0.196);
      b.box(2.422, 0.121, 0.211, copper, 0, 0.227, 0.178);
      b.box(2.914, 0.261, 0.547, copper, 0, 1.009, 0.097);
      b.box(2.884, 0.167, 0.45, russet, 0, -0.949, 0.102);
      if (ruined) {
        b.beam(V(-1.161, -0.64, 0.32), V(1.109, 0.64, 0.32), 0.292, chestnut);
        b.beam(V(-0.456, -0.803, 0.361), V(1.256, 0.139, 0.361), 0.237, russet);
      }
      closeTrim();
      b.pop();
    }

    const near = detail(b, 'near');
    for (const z of ROW) {
      const wide = z === -26;
      b.push().translate(s * (wide ? 13.354 : 9.974), -4.621, z).rotateY(s * PI / 2);
      shutPort(b, true);
      b.pop();
    }
    near();

    // A shallow hull bay supports each widening of the waist, where
    // the timber-and-iron gallery overhangs the deck below it.
    b.box(0.296, 5.891, 6.317, chestnut, s * 12.966, -2.979, -27.015);
    b.box(3.676, 5.861, 0.36, tar, s * 11.291, -2.974, -24.067);
    b.box(3.573, 0.366, 6.281, iron, s * 11.317, -5.792, -27.037);
    b.box(0.557, 0.438, 6.513, copper, s * 13.026, -0.331, -27.009);
    b.box(0.557, 0.438, 6.513, copper, s * 13.026, -5.811, -27.009);
    for (const t of SIDES) {
      const z = -27 + t * 1.337;
      // The forward light stops at the lintel of the last gunport.
      const lift = t > 0 ? 0.376 : 0;
      b.box(0.163, 3.441 - lift * 2, 1.813, iron, s * 13.158, -3.073 + lift, z);
      b.box(0.202, 2.934 - lift * 2, 1.472, furnace, s * 13.172, -3.026 + lift, z);
      b.box(0.267, 2.976 - lift * 2, 0.164, tar, s * 13.192, -3.004 + lift, z);
      b.beam(V(s * 13.097, -5.923, z), line(s, 0.372, z), 0.449, russet);
      const closeTrim = detail(b, 'near');
      for (let i = t > 0 ? -1 : -2; i <= 2; i++) b.box(0.291, 0.161, 1.653, iron, s * 13.203, -3.142 + i * 0.538, z);
      closeTrim();
    }
  }
}

function fin(k: Kit): void {
  const b = k.b;
  const toe = (z: number) => {
    const v = Math.max(0, (z + 34) / 87);
    return keel(z) - 0.673 - (1 - v) * 3.131 - 2.136 * Math.sin(v * PI);
  };
  for (const s of SIDES) {
    for (let i = 0; i < stations.length - 1; i++) {
      const x = 0.472 * s;
      const a = stations[i], c = stations[i + 1];
      const p = V(x, toe(a), a), q = V(x, toe(c), c);
      const high = V(x, keel(a) + 0.173, a), end = V(x, keel(c) + 0.173, c);
      b.quad(p, high, end, q, i % 4 ? tar : chestnut, true);
      b.quad(p, q, V(0, q.y, c), V(0, p.y, a), iron, true);
      b.beam(p, q, 0.352, copper, 0.371);
      const mid = detail(b, 'throughMid');
      if (i % 3 === 1) b.beam(high, p, 0.357, iron, 0.543);
      b.beam(high.clone().lerp(p, 0.507), end.clone().lerp(q, 0.507), 0.142, furnace);
      mid();
    }
  }
}

export function body(k: Kit): void {
  k.walk.reset().add(hullLoft(12, 6), { color: 0 });
  const mid = detail(k.b, 'throughMid');
  planking(k);
  ribs(k);
  ports(k);
  fin(k);
  mid();
  const far = detail(k.b, 'far');
  distantHull(k);
  far();
}

/** Beyond 200 m retain the raised sheer, copper belt, two cutbacks
 * in the waist, window rhythm and iron keel. */
function distantHull(k: Kit): void {
  const b = k.b;
  const z = [-72, -62, -47, -32, -30, -24, -14, 0, 17, 30, 38, 42, 48, 54];
  const cut = [0, 0.043, 0.076, 0.186, 0.217, 0.461, 0.561, 0.606, 0.803, 1];
  const paint = [chestnut, copper, teal, russet, chestnut, tar, copper, iron, tar];
  for (const s of SIDES) {
    for (let i = 0; i + 1 < z.length; i++) {
      for (let j = 0; j + 1 < cut.length; j++) {
        const up = line(s, cut[j], z[i]), end = line(s, cut[j], z[i + 1]);
        const low = line(s, cut[j + 1], z[i]), toe = line(s, cut[j + 1], z[i + 1]);
        b.quad(up, s > 0 ? end : low, toe, s > 0 ? low : end, paint[j]);
      }
      if (z[i] > -72 && z[i + 1] <= 42) {
        const a = line(s, 1, z[i]), c = line(s, 1, z[i + 1]);
        b.quad(a, c, c.clone().add(V(0, -3.48, 0)), a.clone().add(V(0, -3.48, 0)), tar, true);
      }
    }
    for (const end of [-72, 54]) {
      const a = V(0, 0, end);
      for (let j = 0; j + 1 < cut.length; j++) b.tri(a, line(s, cut[j], end), line(s, cut[j + 1], end), chestnut, true);
    }
    for (let j = 0; j < 17; j++) {
      const zz = -59.5 + 5.39 * j;
      if (s > 0 && zz > -16 && zz < -1) continue;
      const p = line(s, 0.123, zz, 0.267);
      b.box(0.156, 1.514, 2.065, sun, p.x, p.y, zz);
    }
  }
}
