// Hand-placed landmarks out in the hills: the four gates, the beacon towers,
// every brazier, the standing stones.
import * as THREE from 'three';
import { mulberry32 } from '../core/math.ts';
import { C, PropSet, beaconTower, brazier, menhir, oldGate, signPost } from '../art/kit.ts';
import { FIRES } from '../data/roster.ts';
import type { FireId } from '../data/roster.ts';
import { FIRE_XZ } from './fires.ts';
import type { Heights } from './heights.ts';
import { downsFlag } from './downs-stone.ts';
import { P, roadDist } from './layout.ts';

/** A stone of the Thornring: a tall tapered slab with flat faces in and out (+z looks at the fire), cut with its ring's sign, capped with moss and bound at the foot with dead briar. */
function ringStone(ps: PropSet, h: number, seed: number, k: number, sign: number): void {
  const r = mulberry32(seed * 7 + 3), w = h * (0.19 + r() * 0.04), S = ps.stone, W = ps.wood;
  S.cyl(w * 0.7, w, h, 6, [0, -0.3, 0, 0, Math.PI / 2, 0, 0.62, 1, 1], { color: C.stoneDark, colorTop: C.stoneLight, lumpy: 0.03, flat: true, seed, speckle: 0.05, megalith: true });
  ps.cyl(0, h / 2, 0, w * 0.8, h / 2);
  const rad = (y: number) => w * (1 - 0.3 * ((y + 0.3) / h)), face = (y: number) => rad(y) * 0.537;
  // the sign: three rings one inside another, and under them a tally for the first, second or third ring
  const gy = h * 0.62, hw = rad(gy) * 0.5;
  for (let q = 0; q < 3; q++) {
    const rr = hw * (0.3 + q * 0.28);
    ps.glowG.lathe([[rr - 0.03, -0.012], [rr + 0.03, -0.012], [rr + 0.03, 0.012], [rr - 0.03, 0.012], [rr - 0.03, -0.012]], 12, [0, gy, face(gy) + 0.045, Math.PI / 2, 0, 0], { color: sign });
  }
  for (let j = 0; j <= k; j++) { const y = gy - hw - 0.3 - j * 0.17; ps.glowG.box(hw * 0.9, 0.055, 0.02, [0, y, face(y) + 0.04], { color: sign }); }
  // last year's briar still has hold of the foot
  for (const s of [-1, 1]) {
    if (r() < 0.25) continue;
    const y1 = 0.7 + r() * 0.6, y2 = 1.4 + r() * 0.9, d = rad(0) * 0.6;
    W.limb(s * w * 1.25, -0.1, d * 0.4, s * w * 0.5, y1, d + 0.12, 0.09, 0.07, 5, { color: 0x3a2a22, colorTop: 0x5c3d2a });
    W.limb(s * w * 0.5, y1, d + 0.12, -s * w * 0.75, y2, d * 0.62, 0.07, 0.03, 5, { color: 0x5c3d2a, colorTop: 0x7a4a34 });
    for (let q = 0; q < 3; q++) {
      const u = 0.25 + q * 0.3;
      W.cone(0.045, 0.32, 4, [s * w * (1.25 - 0.75 * u), -0.1 + (y1 + 0.1) * u, d * 0.4 + (d * 0.6 + 0.12) * u + 0.05, 0.9 + r() * 0.8, r() * 6.28, 0], { color: 0x3a2a22, colorTop: 0xc0503a });
    }
  }
  if (r() < 0.7) ps.leaf.ico(w * 0.55, 1, [(r() - 0.5) * w * 0.8, h - 0.42, 0, 0, r() * 6, 0, 1.3, 0.4, 0.8], { color: 0x4d7a36, colorTop: 0x8cb850, lumpy: 0.2, seed });
}

/** Two dipping joints split the wick stone while its broad east and west
 * faces remain flush with the carved tallies and its crown bears the cup. */
function wickStone(ps: PropSet): void {
  const positions: number[] = [], indices: number[] = [], colors: number[] = [];
  const pigment = new THREE.Color(), lichen = new THREE.Color(0x94965c);
  const beds = [[-.30, 0, 0], [.88, .19, 0], [.93, .19, -.105], [.99, .19, .014],
    [2.08, -.13, 0], [2.12, -.13, -.072], [2.17, -.13, .009], [3.01, 0, 0], [3.10, 0, -.055]];
  for (const [row, [level, dip, lip]] of beds.entries()) {
    for (let j = 0; j < 6; j++) {
      const a = j * Math.PI / 3, x = Math.sin(a), z = Math.cos(a);
      const y = level + dip * (z + .48 * x);
      const r = 1 - .38 * (y + .3) / 3.4 + lip;
      positions.push(x * r, y, z * r * .66);
      // Crustose lichen stains the sheltered cheek and fades into the
      // weathered face above the joint; the chipped recess stays bare.
      pigment.setHex(y > 2.1 ? 0xb2a789 : 0x9a927e);
      const cover = Math.max(0, z * .74 - x * .31) * Math.max(0, 1 - Math.abs(y - 1.1) / 1.6);
      pigment.lerp(lichen, lip < 0 ? 0 : cover).multiplyScalar(lip < -.06 ? .70 : 1);
      colors.push(pigment.r, pigment.g, pigment.b);
      if (row === 0) continue;
      const lo = (row - 1) * 6, next = (j + 1) % 6;
      indices.push(lo + j, lo + next, lo + j + 6, lo + next, lo + next + 6, lo + j + 6);
    }
  }
  const crown = positions.length / 3 - 6;
  for (let j = 1; j < 5; j++) indices.push(crown, crown + j, crown + j + 1);
  const mesh = new THREE.BufferGeometry();
  mesh.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  mesh.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  mesh.setIndex(indices);
  ps.stone.add(mesh, { painted: true, megalith: true, flat: true });
  mesh.dispose();
}

export function buildLandmarks(H: Heights): PropSet {
  const ps = new PropSet();
  const r = mulberry32(909);
  const put = (x: number, z: number, ry: number, s: number, fn: () => void) => ps.at(x, H.h(x, z), z, ry, s, fn);

  // the four old gates, each facing in toward the Hollow
  put(P.gate_north[0], P.gate_north[1], 0, 1, () => oldGate(ps, 1));
  put(P.gate_south[0], P.gate_south[1], Math.PI, 1, () => oldGate(ps, 2));
  put(P.gate_east[0], P.gate_east[1], Math.PI / 2, 1, () => oldGate(ps, 3));
  put(P.gate_west[0], P.gate_west[1], -Math.PI / 2, 1, () => oldGate(ps, 4));

  // a tall standing stone on the crest where the Ford path tops out of the gorge, beside the path: from the ford
  // below it marks the way up toward the mill
  put(119, 69.4, 0.4, 1, () => menhir(ps, 3.4, 917, 0.05));
  // and a fingerpost on the outside of the bend just below it, where the path leaves the line to the Millrace flag
  // and turns down to the sluice walk: a pale board facing whoever climbs from the Ford, a dark arrow on it pointing
  // the way the path goes (to their left), so the turn reads from the bowl and no one walks on at the mill wall
  put(118.2, 70.75, -0.63, 1, () => {
    const h = 2.8, y = h - 0.45, z = 0.12, tip = -0.3, ink = { color: 0x3a2a1c, colorTop: 0x3a2a1c };
    signPost(ps, 0xe8d6a8, h);
    ps.wood.box(0.62, 0.1, 0.03, [tip + 0.33, y, z], ink);
    ps.wood.box(0.34, 0.1, 0.03, [tip + 0.11, y + 0.11, z, 0, 0, Math.PI / 4], ink);
    ps.wood.box(0.34, 0.1, 0.03, [tip + 0.11, y - 0.11, z, 0, 0, -Math.PI / 4], ink);
  });

  // fires out in the hills (the Hollow builds its own three)
  for (const key in FIRE_XZ) {
    const id = key as FireId;
    if (id.startsWith('hollow_')) continue;
    const [x, z] = FIRE_XZ[id]!;
    const def = FIRES[id];
    if (def.kind === 'beacon') {
      const h = id === 'beacon_ridge' ? 34 : 26;
      put(x, z, Math.atan2(-x, -z), 1, () => beaconTower(ps, id, h, x | 0));
    } else if (id === 'downs_ninewicks') {
      // nine little braziers in a ring: lit in one sweep of the staff
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        const fx = x + Math.cos(a) * 8.5, fz = z + Math.sin(a) * 8.5;
        put(fx, fz, a, 0.8, () => brazier(ps, `ninewick${i}`));
        for (let j = 0; j < 5; j++) {
          const angle = a + j * Math.PI * 2 / 5;
          const sx = fx + Math.cos(angle) * 0.96, sz = fz + Math.sin(angle) * 0.96;
          // Split flags make a low collar around each iron bowl. The cropped
          // ends and gaps let grass grow between the five pieces of its kerb.
          downsFlag(ps.stone, sx, H.h(sx, sz) - .12, sz, 1.02 + .12 * Math.sin(i + j),
            .34 + .08 * Math.cos(i * 2 + j), .48 + .06 * Math.sin(j), 0x726f60, 0xaa9d82,
            Math.PI / 2 - angle, i * 5 + j);
        }
      }
      put(x, z, 0, 1, () => {
        const S = ps.stone, W = ps.wood;
        // the wick stone: a tall six-sided tooth of the downs, squared off enough to carve
        wickStone(ps);
        ps.cyl(0, 1.7, 0, 0.85, 1.7);
        // nine tallies cut up each narrow face, one for every wick, still holding a little of the old light
        for (const side of [1, -1]) for (let i = 0; i < 9; i++) {
          const y = 0.5 + i * 0.25, rr = (1.0 - 0.38 * ((y + 0.3) / 3.4)) * 0.866;
          S.box(0.07, 0.055, 0.34 - i * 0.012, [side * (rr + 0.005), y, 0, 0, 0, side * 0.097], { color: 0xffc46a, glow: 0.55 });
        }
        // an iron cup let into the wick stone's crown: the tenth flame stands in it
        W.lathe([[0, 2.98], [0.3, 3.02], [0.5, 3.24], [0.56, 3.46], [0.5, 3.48], [0.4, 3.28], [0, 3.22]], 8, [0, 0, 0], { color: 0x2d2f35, colorTop: 0x55585f, flat: true });
        for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.4; W.limb(Math.cos(a) * 0.5, 3.26, Math.sin(a) * 0.5, Math.cos(a) * 0.34, 2.5, Math.sin(a) * 0.24, 0.04, 0.03, 4, { color: 0x2d2f35 }); }
        // a kerb of nine set stones round its foot, one for each wick, and the stubs of old candles between them
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * 6.2832 + 0.2, c = Math.cos(a), n = Math.sin(a);
          downsFlag(S, c * 1.70, -.12, n * 1.70, .94 + .10 * Math.cos(i), .32 + (i % 3) * .045,
            .51, 0x777260, 0xb5a788, Math.PI / 2 - a, i);
          const b = a + 0.35, r2 = 1.5 + (i % 2) * 0.28, hh = 0.14 + (i % 3) * 0.07;
          W.cyl(0.055, 0.07, hh, 6, [Math.cos(b) * r2, 0.02, Math.sin(b) * r2], { color: 0xd9cfae, colorTop: 0xf1ead0 });
          W.cyl(0.01, 0.01, 0.05, 3, [Math.cos(b) * r2, 0.02 + hh, Math.sin(b) * r2], { color: 0x2a241c });
        }
        ps.spot(`fire:${id}`, 0, 3.4, 0);
      });
    } else if (id === 'thornring') {
      put(x, z, 0, 1.5, () => brazier(ps, id));
    } else {
      put(x, z, r() * 6.28, 1.15, () => brazier(ps, id));
    }
  }

  // the Thornring: three rings of standing stones on the downs, every stone cut with its ring's sign on the face that looks at the fire
  {
    const [cx, cz] = P.thornring, SIGN = [0xffc66e, 0xff8aa0, 0xbfe8ff];
    const rings: [number, number, number, number][] = [[11, 9, 4.0, 0], [18.5, 13, 5.2, 0.4], [26.5, 17, 6.4, 1.016]];
    rings.forEach(([rad, n, h0, ph], k) => {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + ph, tall = k === 2 && i === 10; // the tallest stands due north, where the song-stone leans
        const h = tall ? h0 * 1.3 : h0 * (0.85 + r() * 0.3);
        const sx = cx + Math.cos(a) * rad, sz = cz + Math.sin(a) * rad, ry = Math.atan2(-Math.cos(a), -Math.sin(a)) + (tall ? 0 : (r() - 0.5) * 0.24);
        // where the downs track runs through the rings, its stones have fallen and been carted off
        if (roadDist(sx, sz) < 1.4) continue;
        put(sx, sz, ry, 1, () => ringStone(ps, h, k * 40 + i, k, SIGN[k]));
      }
      // a kerb of small set stones joins each ring up between its standing stones
      const m = Math.round((Math.PI * 2 * rad) / 1.5), gap = (Math.PI * 2) / n;
      for (let j = 0; j < m; j++) {
        const a = (j / m) * Math.PI * 2 + ph, u = (a - ph) / gap;
        if (Math.abs(u - Math.round(u)) * gap * rad < 1.7) continue;
        put(cx + Math.cos(a) * rad, cz + Math.sin(a) * rad, r() * 6.28, 1, () => ps.stone.ico(0.3 + r() * 0.12, 0, [0, 0.03, 0, 0, 0, 0, 1.25, 0.5, 0.85], { color: 0x6f7069, colorTop: 0xa9a892, lumpy: 0.1, flat: true, seed: 700 + k * 200 + j }));
      }
    });
    // the heart is paved: two rounds of worn setts about the brazier, a few still holding the fire's colour
    put(cx, cz, 0, 1, () => {
      for (const [R, n] of [[2.5, 11], [3.7, 16]] as const) for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + R, warm = (i * 7 + n) % 5 === 0;
        // (in the plain paint: the stone paint mosses whatever faces up, and a sett is all top, so the paving was
        // a ring of grass-green tiles)
        const tone = [0x8d8a7c, 0xa39f8c, 0x7c7b70, 0x97927f][(i * 3 + n) % 4];
        ps.wood.box(0.72 + r() * 0.3, 0.14, 1.0 + r() * 0.16, [Math.cos(a) * R, 0, Math.sin(a) * R, 0, Math.PI / 2 - a + (r() - 0.5) * 0.12, 0], warm ? { color: 0xe9a868, colorTop: 0xf2b872, plain: true, flat: true } : { color: tone, colorTop: tone, lumpy: 0.03, flat: true, plain: true, seed: 660 + i });
      }
    });
  }
  // lone stones and little rows on the downs and the ridge
  const stones: [number, number, number][] = [
    [-88, 178, 3.6], [-92, 184, 2.4], [-150, 128, 4.2], [-200, 150, 3.0], [-206, 156, 2.2], [-44, 196, 2.8], [-128, 206, 3.4], [-170, 232, 2.6],
    [-34, 116, 2.4], [-96, -128, 3.0], [-140, -160, 2.6], [-180, -150, 3.8], [40, -150, 2.6], [-232, 190, 3.2], [-160, 60, 2.8], [-120, 124, 2.2],
  ];
  stones.forEach(([x, z, h], i) => put(x, z, r() * 6.28, 1, () => menhir(ps, h, 300 + i, 0.14)));
  return ps;
}
