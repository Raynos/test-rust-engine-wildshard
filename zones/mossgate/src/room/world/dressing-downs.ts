// The Barrow Downs: the Tumbledown ruins, the Great Barrow's door, and the
// downs' small stories.
import * as THREE from 'three';
import { mulberry32 } from '../core/math.ts';
import { C, basket, lanternPost, menhir, stoneWall } from '../art/kit.ts';
import type { PropSet } from '../art/kit.ts';
import { COURSES_AT } from '../game/data/population.ts';
import { FLAG_COLS, GREENS, benchSeat, bunting, cairn, flowers, hangingLantern, leafBall, logSeat, lowWall, pennant, rock, seat, walkway } from './dressing-kit.ts';
import type { Ground, V3 } from './dressing-kit.ts';
import { beehives, bellFrame, campRing, forkPost, kiteTree, sheepfold, statueHand, washingLine } from './dressing-props.ts';
import { postById } from './posts.ts';
import type { Heights } from './heights.ts';
import { downsFlag } from './downs-stone.ts';

// ------------------------------------------------------------------ the Great Barrow's door
/** The walk-in trench the lead cuts: from `start`, `len` m along `dir`, `w` wide. */
export const BARROW_TRENCH = { x: -182, z: 174, dx: -Math.SQRT1_2, dz: Math.SQRT1_2, w: 5, len: 10 } as const;

// A single split slab spans the grave. Its bedding breaks out at the two
// exposed ends, leaving a level soffit and a broad face for the central spiral.
function burialLintel(ps: PropSet, y: number): void {
  const vertices: number[] = [], indices: number[] = [];
  // Along the span: width position, face setback, upper arris break, bed height.
  const sections = [[-3.80,0.24,0.30,0.34],[-3.54,0.09,0.24,0.32],[-2.86,0,0.12,0.28],
    [-1.43,0.015,0.09,0.32],[0.69,0,0.11,0.38],[2.26,0.02,0.14,0.45],
    [3.37,0.06,0.31,0.47],[3.80,0.25,0.40,0.42]];
  const corners = 10;
  sections.forEach(([x, setback, chip, bed], i) => {
    const front = -0.905 + setback, back = 0.80 - setback * 0.58;
    const cleft = Math.min(1, Math.abs(x / 3.25) ** 2) * 0.145;
    const ring = [[-0.045, front + 0.19],[-0.045, back - 0.11],[0.12,back],
      [0.91,back],[1.15,back - chip],[1.15,front + chip],[1.15 - chip,front],
      [bed + 0.12, front],[bed + 0.045, front + cleft],[bed,front + 0.04]];
    ring.forEach(([height,z]) => vertices.push(x, y + height, z));
    for (let j = 0; j < corners; j++) {
      const next = (j + 1) % corners, a = i * corners + j, b = i * corners + next;
      if (i) indices.push(a - corners, a, b - corners, b - corners, a, b);
      if (j >= 1 && j < corners - 1) {
        if (!i) indices.push(0, a, b);
        else if (i === sections.length - 1) indices.push(i * corners, b, a);
      }
    }
  });
  const slab = new THREE.BufferGeometry();
  slab.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  slab.setIndex(indices);
  slab.computeVertexNormals();
  ps.stone.add(slab, { color: 0x77756f, colorTop: 0xa79e86, flat: true, megalith: true });
  slab.dispose();
}

export function buildBarrowDoor(ps: PropSet, H: Heights): void {
  const g: Ground = (x, z) => H.h(x, z);
  const r = mulberry32(2323);
  const S = ps.stone, W = ps.wood, Gl = ps.glowG;
  const T = BARROW_TRENCH;
  const nx = -T.dz, nz = T.dx; // across the trench: (-0.707,-0.707) is local -x... keep it right-handed below
  // local frame: +z runs down the trench (south-west), +x across it
  const at = (s: number, t: number): [number, number] => [T.x + T.dx * s + -nx * t, T.z + T.dz * s + -nz * t];
  const ry = Math.atan2(T.dx, T.dz);
  const [dxc, dzc] = at(-0.8, 0);
  const base = Math.min(g(...at(-0.8, -2.6)), g(...at(-0.8, 2.6))) - 0.6;
  const capY = Math.max(g(...at(-0.8, -2.6)), g(...at(-0.8, 2.6))) + 4.5;
  ps.at(dxc, base, dzc, ry, 1, () => {
    // (each is one great stone: no courses)
    const stoneCol = { color: 0x6e6f68, colorTop: 0xa09b8a, lumpy: 0.12, flat: true, speckle: 0.06, megalith: true };
    // two huge uprights; inner faces 2 m from the middle (a clear 4 m opening)
    for (const s of [-1, 1]) {
      const h = capY - base + 0.2;
      S.box(1.3, h, 1.1, [s * 2.65, h / 2, 0, 0, s * 0.03, s * -0.02], { ...stoneCol, seed: 2300 + s });
      ps.box(s * 2.65, h / 2, 0, 0.62, h / 2, 0.5);
      // spiral carvings on the outward faces, faintly glowing
      for (const yy of [1.9 + capY - base - 4.5, 3.4 + capY - base - 4.5]) {
        for (let k = 0; k < 22; k++) {
          const a = k * 0.55, rr = 0.06 + k * 0.016;
          Gl.box(0.07, 0.07, 0.03, [s * 2.65 + Math.cos(a) * rr * s, yy + Math.sin(a) * rr, -0.57, 0, 0, a], { color: 0x3f8a86 });
        }
      }
      // lintel shoulders
      S.box(1.5, 0.4, 1.3, [s * 2.65, capY - base - 0.1, 0], { color: 0x6e6f68, colorTop: 0x8f8d80, lumpy: 0.06, flat: true, megalith: true });
    }
    // the capstone, spanning the trench's mouth
    burialLintel(ps, capY - base);
    ps.box(0, capY - base + 0.55, -0.1, 3.8, 0.6, 0.75);
    // the sod on the capstone: ragged pads of the hill's own deep green, not one bright plank
    for (const [sx, sz, sw, sd, sr] of [[0.3, 0, 4.6, 1.15, 0.03], [-1.7, 0.12, 2.3, 1.35, 0.5], [1.9, -0.1, 2.5, 1.3, -0.4], [0.2, 0.2, 1.8, 1.45, 0.9], [2.9, 0.1, 1.2, 1.0, 0.2], [-2.6, -0.1, 1.1, 0.9, -0.7]] as [number, number, number, number, number][])
      ps.leaf.box(sw, 0.3, sd, [sx, capY - base + 1.24 + r() * 0.05, sz, 0, sr, 0.02], { color: 0x3d7430, colorTop: 0x679b3e, lumpy: 0.16, seed: 2312 + Math.round(sx * 7) });
    for (let k = 0; k < 6; k++) ps.leaf.cone(0.16, 0.5, 4, [-2.2 + k * 0.9, capY - base + 1.35, (r() - 0.5) * 0.8, 0, 0, 0], { color: C.turf, colorTop: 0xb6d660, sway: [0, 0.8] });
    // a big spiral on the capstone's face
    for (let k = 0; k < 40; k++) {
      const a = k * 0.42, rr = 0.05 + k * 0.012;
      Gl.box(0.08, 0.08, 0.03, [Math.cos(a) * rr, capY - base + 0.55 + Math.sin(a) * rr * 0.8, -0.92, 0, 0, a], { color: 0x4a9a94 });
    }
  });
  // The cutting runs level into a hill that climbs steeply both along it and across it, and goes under where it
  // is nine metres deep (UNDER_AT). A row of great uprights lines each lip, every stone standing on its own ground
  // and stepping up with the hill, which hides the ragged edge of the dig from above and faces the cutting's walls
  // from inside; three slabs lie bedded in the slope across its head where it goes under. (Slabs laid level down
  // the lips hung over the uphill one like shelves and were buried to half their width on the downhill one, and
  // the head stones lay 4 m past the head, on open grass.)
  const UNDER_AT = 7.2;
  const slab = { color: 0x6e6f68, colorTop: 0xa09b8a, lumpy: 0.06, flat: true, speckle: 0.06, megalith: true };
  let flags = 0;
  const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _m = new THREE.Matrix4(), _e = new THREE.Euler();
  /** A slab w across and d along the cutting, centred at (s, t), bedded in the slope there. */
  const lay = (s: number, t: number, w: number, d: number): void => {
    const [x, z] = at(s, t);
    const gs = (g(...at(s + d / 2, t)) - g(...at(s - d / 2, t))) / d, gt = (g(...at(s, t + w / 2)) - g(...at(s, t - w / 2))) / w;
    _x.set(-nx, gt, -nz).normalize(); _z.set(T.dx, gs, T.dz).normalize();
    _y.crossVectors(_z, _x).normalize(); _z.crossVectors(_x, _y);
    _e.setFromRotationMatrix(_m.makeBasis(_x, _y, _z), 'YXZ');
    const up = -0.16 + r() * 0.06;
    S.box(w, 0.6, d, [x + _y.x * up, g(x, z) + _y.y * up, z + _y.z * up, _e.x + (r() - 0.5) * 0.03, _e.y + (r() - 0.5) * 0.06, _e.z + (r() - 0.5) * 0.03], { ...slab, seed: 2320 + flags++ });
  };
  for (const side of [-1, 1]) {
    let i = 0;
    // (the downhill row stops short of the Sleeper King's mark at the head, and its last stone is a thin one)
    for (let s = 0.95; s <= (side > 0 ? UNDER_AT + 1.4 : 6); s += 1.52, i++) {
      const len = 1.36 + r() * 0.2, th = side < 0 && s > 5 ? 0.9 + r() * 0 : 1.0 + r() * 0.3, t = side * (2.62 + th / 2);
      const gr = [g(...at(s - len / 2, t - th / 2)), g(...at(s - len / 2, t + th / 2)), g(...at(s + len / 2, t - th / 2)), g(...at(s + len / 2, t + th / 2))];
      const top = Math.max(...gr) + 0.15 + r() * 0.55, bot = Math.min(...gr) - 3.2;
      const [kx, kz] = at(s, t);
      S.box(th, top - bot, len, [kx, (top + bot) / 2, kz, (r() - 0.5) * 0.05, ry + (r() - 0.5) * 0.12, side * -0.03 + (r() - 0.5) * 0.04], { ...slab, lumpy: 0.1, seed: 2360 + i * 2 + side });
      ps.box(kx, (top + bot) / 2, kz, th / 2, (top - bot) / 2, len / 2, ry);
      if (i % 3 === 0) {
        for (let k = 0; k < 14; k++) { const a = k * 0.6, rr = 0.04 + k * 0.014; Gl.box(0.06, 0.02, 0.06, [kx + Math.cos(a) * rr * 0.7, top + 0.03, kz + Math.sin(a) * rr * 0.7, 0, a, 0], { color: 0x3f8a86 }); }
      }
    }
  }
  for (const t of [-2.5, 0, 2.5]) lay(UNDER_AT + 1.0 + (t > 0 ? 1.3 : t < 0 ? -0.3 : 0.8), t, 2.8 + r() * 0.2, 3.6 + r() * 0.3);
  // (and a fourth, smaller, over the last of the cut's own face between them)
  lay(UNDER_AT + 2.9, -1.5, 2.5, 2.4);
  // offerings before the door: bowls, flowers, candles, a little cairn, a bronze blade
  for (const [s, t, kind] of [[-2.4, -1.6, 0], [-2.0, 1.4, 1], [-2.8, 2.6, 2], [-2.6, -2.8, 3], [-3.2, 0.4, 4]] as [number, number, number][]) {
    const [x, z] = at(s, t);
    const y = g(x, z);
    if (kind === 0) { W.lathe([[0, 0], [0.2, 0], [0.25, 0.12], [0.22, 0.14], [0, 0.04]], 8, [x, y, z], { color: 0x8a5a3a }); flowers(ps, x + 0.2, y, z, 2330, 3); }
    else if (kind === 1) { for (let k = 0; k < 3; k++) { W.cyl(0.04, 0.04, 0.2 + k * 0.08, 5, [x + k * 0.15, y, z], { color: 0xf2ead8 }); Gl.ico(0.04, 0, [x + k * 0.15, y + 0.26 + k * 0.08, z], { color: C.glowHot }); } }
    else if (kind === 2) cairn(ps, x, y, z, 0.8, 2331, false);
    else if (kind === 3) { W.box(0.1, 0.06, 1.1, [x, y + 0.05, z, 0, 0.8, 0], { color: 0x6a8a5a }); W.box(0.32, 0.06, 0.08, [x, y + 0.07, z, 0, 0.8, 0], { color: C.brass }); }
    else { basket(ps, x, z, y, 0.8); for (let k = 0; k < 3; k++) ps.leaf.ico(0.08, 0, [x + (k - 1) * 0.1, y + 0.3, z], { color: 0xd8344a }); }
  }
  const [ox, oz] = at(-2.2, 0);
  ps.spot('barrow:door', ox, g(ox, oz), oz, ry + Math.PI);
}

// ------------------------------------------------------------------ the Tumbledown
export function buildTumbledown(ps: PropSet, H: Heights): void {
  const g: Ground = (x, z) => H.h(x, z);
  const r = mulberry32(2424);
  const S = ps.stone, W = ps.wood, L = ps.leaf;
  const c = COURSES_AT.tumbledown!;
  const pts: [number, number][] = [[c.start[0], c.start[1]], ...c.gates.map((q) => [q.x, q.z] as [number, number])];
  const leg = (i: number, t: number) => {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const l = Math.hypot(bx - ax, bz - az);
    const ux = (bx - ax) / l, uz = (bz - az) / l;
    return { x: ax + (bx - ax) * t, z: az + (bz - az) * t, ux, uz, nx: -uz, nz: ux, ry: Math.atan2(ux, uz), l };
  };
  const stone = (seed: number) => ({ color: C.stoneDark, colorTop: r() > 0.5 ? C.stone : C.stoneLight, lumpy: 0.08, flat: true, seed, speckle: 0.05 });

  /** A ragged wall from local (x0,z0) to (x1,z1), heights per stretch; collides. */
  type Frame = { x: number; y: number; z: number; ry: number };
  /** Ground under a local point of a frame, relative to the frame's origin. */
  const lg = (f: Frame, x: number, z: number) => g(f.x + x * Math.cos(f.ry) + z * Math.sin(f.ry), f.z - x * Math.sin(f.ry) + z * Math.cos(f.ry)) - f.y;
  const ruinWall = (f: Frame, x0: number, z0: number, x1: number, z1: number, hs: number[], seed: number) => {
    const n = hs.length;
    const len = Math.hypot(x1 - x0, z1 - z0);
    const wr = -Math.atan2(z1 - z0, x1 - x0);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t, h = hs[i];
      if (h <= 0) continue;
      // follow the slope: each stretch stands on the ground under it, footings sunk well in
      const e = len / n / 2;
      const gl = Math.min(lg(f, x - (x1 - x0) / len * e, z - (z1 - z0) / len * e), lg(f, x + (x1 - x0) / len * e, z + (z1 - z0) / len * e)) - 0.5;
      const top = Math.max(lg(f, x, z), gl + 0.5) + h;
      const rubble = stone(seed + i);
      S.box(len / n + 0.01, top - gl - .12, 0.41, [x, (top + gl) / 2 - .06, z, 0, wr, 0],
        { ...rubble, color: 0x646253, colorTop: 0x858170, plain: true });
      // Split local sandstone shows long beds and occasional short headers.
      // A recessed rubble core is visible in the open joints between courses.
      const masonry = mulberry32(seed * 31 + i);
      const beds = Math.max(2, Math.round((top - gl) / .55));
      const pitch = (top - gl) / beds;
      for (let row = 0; row < beds; row++) {
        const joint = row % 2 === 0 && 2 * e > 1.05 ? (.35 + masonry() * .28) * 2 * e : 2 * e;
        let left = -e;
        for (const right of joint < 2 * e ? [joint - e, e] : [e]) {
          const mid = (left + right) / 2;
          const pale = masonry() < .4;
          downsFlag(S, x + Math.cos(wr) * mid, gl + row * pitch,
            z - Math.sin(wr) * mid, right - left - .016, pitch - .014,
            .51 + masonry() * .09, pale ? 0x807765 : 0x706e61,
            pale ? 0xad9e80 : 0x9b9580, wr + (masonry() - .5) * .065, seed + row + Math.round(left + e));
          left = right;
        }
      }
      S.box(len / n * 0.6, 0.25, 0.6, [x + (r() - 0.5) * 0.3, top - 0.15, z, 0, wr + (r() - 0.5) * 0.3, (r() - 0.5) * 0.2], { color: C.stone, colorTop: C.stoneLight, lumpy: 0.05, flat: true });
      if (r() < .4) L.ico(.4, 1, [x, top + .015, z, 0, wr, 0, 1.28, .18, .72],
        { color: 0x606d47, colorTop: 0x969756, flat: true, lumpy: .065, seed: seed + i });
      ps.box(x, (top + gl) / 2, z, len / n / 2, (top - gl) / 2, 0.28, wr);
    }
  };
  /** A roofless cottage shell the line runs straight through (doors at both ends). */
  const shell = (i: number, t: number, len: number, wid: number, seed: number) => {
    const p = leg(i, t);
    const f: Frame = { x: p.x, y: g(p.x, p.z), z: p.z, ry: p.ry };
    ps.at(p.x, f.y, p.z, p.ry, 1, () => {
      const hx = wid / 2, hz = len / 2, gap = 0.95;
      ruinWall(f, -hx, -hz, -hx, hz, [2.2, 2.8, 1.4, 2.6, 1.8], seed); // side walls (window gaps where they dip)
      ruinWall(f, hx, -hz, hx, hz, [1.6, 2.9, 3.0, 0.9, 2.4], seed + 10);
      ruinWall(f, -hx, -hz, -gap, -hz, [2.4, 2.0], seed + 20); // end walls with doorways on the line
      ruinWall(f, gap, -hz, hx, -hz, [3.4, 1.2], seed + 30);
      ruinWall(f, -hx, hz, -gap, hz, [1.0, 2.6], seed + 40);
      ruinWall(f, gap, hz, hx, hz, [2.2, 3.0], seed + 50);
      // a gable end still standing, a lintel over each door (2.6 m over the threshold)
      S.box(0.55, 1.6, wid * 0.5, [hx, lg(f, hx, hz * 0.2) + 3.4, hz * 0.2, 0, 0, 0], stone(seed + 60));
      for (const e of [-1, 1]) {
        const ly = Math.max(lg(f, -gap, e * hz), lg(f, gap, e * hz), lg(f, 0, e * hz)) + 2.6;
        S.box(gap * 2 + 0.5, 0.35, 0.6, [0, ly, e * hz, 0, 0, (r() - 0.5) * 0.1], { color: C.stone, colorTop: C.stoneLight, lumpy: 0.04, flat: true });
        ps.box(0, ly, e * hz, gap + 0.25, 0.18, 0.3);
      }
      // a fallen roof beam inside, a hearth, rubble and nettles
      W.limb(-hx + 0.3, lg(f, -hx + 0.3, -hz + 0.6) + 0.1, -hz + 0.6, hx - 0.4, lg(f, hx - 0.4, -0.4) + 1.4, -0.4, 0.14, 0.12, 5, { color: 0x4a3626 });
      S.box(1.2, 1.6, 0.6, [-hx + 0.6, lg(f, -hx + 0.6, hz * 0.4) + 0.2, hz * 0.4], { color: 0x5a5850, colorTop: 0x7a7870, lumpy: 0.05 });
      for (let k = 0; k < 5; k++) { const x = (r() > 0.5 ? 1 : -1) * (hx - 0.8 - r() * 0.5), z = (r() - 0.5) * len * 0.8; S.ico(0.25 + r() * 0.2, 0, [x, lg(f, x, z) + 0.1, z], { color: C.stone, flat: true }); }
      for (let k = 0; k < 4; k++) { const x = (r() > 0.5 ? 1 : -1) * (hx - 0.6), z = (r() - 0.5) * len * 0.8; L.cone(0.35, 0.7, 5, [x, lg(f, x, z), z], { color: 0x3f7a2e, colorTop: 0x7db548, sway: [0, 0.5] }); }
    });
  };
  /** An arch over the line. */
  const archOver = (i: number, t: number, seed: number) => {
    const p = leg(i, t);
    const f: Frame = { x: p.x, y: seat(g, p.x, p.z, 2.4), z: p.z, ry: p.ry };
    ps.at(p.x, f.y, p.z, p.ry, 1, () => {
      for (const s of [-1, 1]) { S.box(1.0, 3.6, 1.0, [s * 2.0, 1.5, 0], stone(seed + s)); ps.box(s * 2.0, 1.5, 0, 0.5, 1.8, 0.5); }
      for (let k = 0; k <= 7; k++) {
        const a = (Math.PI * k) / 7;
        S.box(0.7, 0.6, 1.0, [Math.cos(a) * 2.0, 3.3 + Math.sin(a) * 1.2, 0, 0, 0, a - Math.PI / 2], { color: C.stone, colorTop: C.stoneLight, lumpy: 0.06, flat: true, seed: seed + k });
      }
      ps.box(0, 4.0, 0, 2.5, 0.6, 0.5);
      ps.leaf.ico(0.9, 1, [0.6, 4.6, 0, 0, 0, 0, 1.6, 0.5, 0.9], { color: GREENS[0][0], colorTop: GREENS[0][1], lumpy: 0.1, sway: [0.1, 0.2] });
      for (let k = 0; k < 5; k++) ps.leaf.cone(0.25, 1.2 + r(), 4, [-1.4 + k * 0.6, 4.0, 0.3, Math.PI, 0, 0], { color: 0x7db548, colorTop: 0x3f7a2e, sway: [0.8, 0.1] });
      ruinWall(f, -6.5, 0, -2.6, 0, [1.4, 2.2, 0.8], seed + 20);
      ruinWall(f, 2.6, 0, 6.0, 0, [2.6, 1.6, 1.0], seed + 30);
    });
  };

  // leg 0: through the first shell
  shell(0, 0.3, 6.5, 4.8, 2400);
  // leg 1: a broken wall to run along: a rubble stair up, three metres of wall top, jump off
  {
    const p = leg(1, 0.32);
    const y0 = g(p.x, p.z);
    const up = 4.6, top = 1.9, run = 4.0;
    const ax = p.x, az = p.z, bx = p.x + p.ux * up, bz = p.z + p.uz * up;
    const by = Math.max(g(bx, bz), y0) + top;
    walkway(ps, [ax, g(ax, az) + 0.02, az], [bx, by, bz], 0.75, { seed: 2450, plankCol: 0x8a6a48 });
    // under it, a heap of rubble the planks are laid over
    for (let k = 0; k < 4; k++) { const t = (k + 0.5) / 4; rock(ps, ax + (bx - ax) * t + p.nx * 0.2, g(ax, az) + (by - g(ax, az)) * t * 0.5 - 0.3, az + (bz - az) * t + p.nz * 0.2, 0.55 + t * 0.3, 2451 + k, false); }
    const cx = bx + p.ux * run / 2, cz = bz + p.uz * run / 2;
    ps.at(cx, by, cz, p.ry, 1, () => {
      S.box(1.3, top + 1.0, run, [0, -(top + 1.0) / 2 + 0.05, 0], stone(2460));
      for (let k = 0; k < 4; k++) S.box(1.1, 0.2, 0.9, [(r() - 0.5) * 0.1, 0.12, -run / 2 + 0.5 + k * 1.0, 0, (r() - 0.5) * 0.2, 0], { color: C.stone, colorTop: C.stoneLight, lumpy: 0.03, flat: true });
      ps.box(0, -(top + 1.0) / 2 + 0.1, 0, 0.65, (top + 1.0) / 2, run / 2);
    });
    // and the stairs to nowhere beside the line
    const q = leg(1, 0.72);
    const sx = q.x + q.nx * 5.0, sz = q.z + q.nz * 5.0;
    ps.at(sx, g(sx, sz), sz, q.ry + Math.PI / 2, 1, () => {
      for (let k = 0; k < 9; k++) S.box(1.4, 0.4 + k * 0.4, 0.6, [0, (0.4 + k * 0.4) / 2 - 0.2, -2.4 + k * 0.6], stone(2470 + k));
      ps.ramp(0, 0.2, -2.7, 0, 3.4, 2.7, 0.7, 0.6);
      S.box(1.0, 0.6, 0.6, [0.2, 3.8, 2.6, 0.2, 0, 0.3], stone(2480));
      for (let k = 0; k < 9; k++) ps.box(0, (0.4 + k * 0.4) / 2 - 0.2, -2.4 + k * 0.6, 0.7, (0.4 + k * 0.4) / 2, 0.3);
    });
  }
  // leg 2: a low wall to vault, then the arch
  {
    const p = leg(2, 0.25);
    lowWall(ps, p.x - p.nx * 3.5, p.z - p.nz * 3.5, p.x + p.nx * 3.5, p.z + p.nz * 3.5, g, 0.8, 2490);
    archOver(2, 0.62, 2500);
  }
  // leg 3: the second shell
  shell(3, 0.5, 7.0, 5.0, 2550);
  // leg 4: the bell frame beside the line, a low wall across it
  {
    const p = leg(4, 0.2);
    const bx = p.x + p.nx * 5.0, bz = p.z + p.nz * 5.0;
    ps.at(bx, g(bx, bz), bz, p.ry, 1, () => bellFrame(ps, 3.6));
    const q = leg(4, 0.62);
    lowWall(ps, q.x - q.nx * 3.5, q.z - q.nz * 3.5, q.x + q.nx * 3.5, q.z + q.nz * 3.5, g, 0.75, 2600);
  }
  // leg 6: a gable end standing alone beside the line, half a doorway
  {
    const p = leg(6, 0.5);
    const gx = p.x + p.nx * 5.5, gz = p.z + p.nz * 5.5;
    const f: Frame = { x: gx, y: seat(g, gx, gz, 2.5), z: gz, ry: p.ry + Math.PI / 2 };
    ps.at(gx, f.y, gz, f.ry, 1, () => {
      ruinWall(f, -2.6, 0, 2.6, 0, [3.6, 4.6, 4.2, 2.0], 2620);
      for (let k = 0; k < 4; k++) S.box(1.1 - k * 0.25, 0.5, 0.6, [-0.6, 4.6 + k * 0.45, 0], stone(2630 + k));
      ps.glowG.box(0.5, 0.7, 0.04, [0.8, 2.6, 0.29], { color: 0x30343c, colorTop: 0x30343c });
    });
  }
  // leg 7: two low walls to vault in quick succession
  for (const t of [0.35, 0.7]) {
    const p = leg(7, t);
    lowWall(ps, p.x - p.nx * 3.6, p.z - p.nz * 3.6, p.x + p.nx * 3.6, p.z + p.nz * 3.6, g, 0.8, 2650 + Math.round(t * 10));
  }
  // leg 8: the last shell and the finish post
  shell(8, 0.42, 6.0, 4.6, 2700);
  {
    const f = pts[pts.length - 1];
    const p = leg(8, 0.97);
    for (const s of [-1, 1]) pennant(ps, f[0] + p.nx * s * 3.4, g(f[0] + p.nx * s * 3.4, f[1] + p.nz * s * 3.4), f[1] + p.nz * s * 3.4, 3.4, s > 0 ? C.cloth : C.clothGold, p.ry);
    bunting(ps, [f[0] - p.nx * 3.4, g(f[0] - p.nx * 3.4, f[1] - p.nz * 3.4) + 3.1, f[1] - p.nz * 3.4], [f[0] + p.nx * 3.4, g(f[0] + p.nx * 3.4, f[1] + p.nz * 3.4) + 3.1, f[1] + p.nz * 3.4], 2710, 0.4);
  }
  // scattered stones of the old village between, and a village well
  {
    const p = leg(0, 0.2);
    const wx = p.x - p.nx * 6, wz = p.z - p.nz * 6;
    ps.at(wx, g(wx, wz), wz, 0, 1, () => {
      S.cyl(1.1, 1.2, 0.9, 10, [0, -0.1, 0], { color: C.stoneDark, colorTop: C.stoneLight, lumpy: 0.06, flat: true });
      ps.glowG.cyl(0.85, 0.85, 0.02, 10, [0, 0.6, 0], { color: 0x1a2a3a, colorTop: 0x1a2a3a });
      for (const s of [-1, 1]) W.limb(s * 0.9, 0.6, 0, s * 0.9, 2.3, 0, 0.07, 0.06, 4, { color: C.timber });
      W.limb(-1.0, 2.2, 0, 1.0, 2.2, 0, 0.06, 0.06, 4, { color: C.timber });
      W.lathe([[0, 0], [0.18, 0], [0.22, 0.32], [0, 0.32]], 8, [0, 1.5, 0], { color: C.plank, flat: true });
      W.limb(0, 1.82, 0, 0, 2.2, 0, 0.01, 0.01, 3, { color: C.rope });
      ps.cyl(0, 0.5, 0, 1.15, 0.6);
      ps.spot('seat:tumbledown_well', 1.1, 0.8, 0, -Math.PI / 2);
    });
  }
}

// ------------------------------------------------------------------ the downs' small stories
export function buildDownsDressing(ps: PropSet, H: Heights): void {
  const g: Ground = (x, z) => H.h(x, z);
  const put = (x: number, z: number, ry: number, fn: () => void, sink = 0, rad = 0) => ps.at(x, (rad ? seat(g, x, z, rad) : g(x, z)) - sink, z, ry, 1, fn);
  const yaw = (dx: number, dz: number) => Math.atan2(dx, dz);
  const r = mulberry32(2525);
  { const p = postById('downs'); put(p.x, p.z, 0, () => forkPost(ps, p.id)); }
  put(-164, 160, 2.3, () => statueHand(ps, 2502, 'downs_hand'), 0.3);
  // Old Ashby's dig on the barrow's shoulder: a tent, a camp ring, a sieve on trestles, finds on a cloth
  put(-158, 192, yaw(-1, 0.4), () => {
    campRing(ps, 'ashby_dig', 2503);
    ps.at(-3.6, 0, -1.2, 0.3, 1, () => {
      const W = ps.wood;
      for (const e of [-1, 1]) W.limb(0, -0.2, e * 1.2, 0, 1.8, e * 1.2, 0.05, 0.05, 4, { color: C.timber });
      W.limb(0, 1.8, -1.3, 0, 1.8, 1.3, 0.04, 0.04, 4, { color: C.timber });
      for (const s of [-1, 1]) W.box(1.8, 0.04, 2.5, [s * 0.75, 0.95, 0, 0, 0, s * -1.0], { color: 0xd9cba8, colorTop: 0xe8dcc0 });
      ps.box(0, 0.9, 0, 1.3, 0.9, 1.25);
    });
    ps.at(2.8, 0, -2.0, 0.6, 1, () => {
      const W = ps.wood;
      for (const s of [-1, 1]) for (const t of [-1, 1]) W.limb(s * 0.6, -0.2, t * 0.35, s * 0.55, 0.85, t * 0.3, 0.04, 0.04, 4, { color: C.timber });
      W.box(1.3, 0.12, 0.8, [0, 0.9, 0], { color: C.plank });
      W.box(1.0, 0.03, 0.6, [0, 0.97, 0], { color: 0x8a8a7a });
      ps.leaf.box(1.4, 0.02, 1.0, [0.2, 0.02, 1.4], { color: 0xc9493a, flat: true });
      for (let k = 0; k < 5; k++) ps.wood.ico(0.09, 0, [-0.3 + k * 0.2, 0.08, 1.4 + (k % 2) * 0.2], { color: [C.brass, 0x6a8a5a, 0xb0ab98, C.brass, 0x8a5a3a][k] });
      W.limb(-1.0, 0, 1.0, -1.1, 1.2, 0.8, 0.03, 0.03, 4, { color: C.timberLight });
      W.box(0.25, 0.3, 0.04, [-1.0, 0.05, 1.0], { color: 0x9aa0a8 });
      ps.box(0, 0.5, 0, 0.7, 0.5, 0.45);
    });
  }, 0.05, 3.5);
  put(16, 214, 0.2, () => beehives(ps, 4, 2504), 0.05, 2.5);
  sheepfold(ps, g, -11, 214, 3.6, 2505);
  put(-11, 224, 0.4, () => { menhir(ps, 2.6, 2506, 0.08); for (let k = 0; k < 10; k++) { const a = k * 0.63; ps.leaf.ico(0.12, 0, [Math.cos(a) * 0.62, 1.4 + Math.sin(k) * 0.08, Math.sin(a) * 0.42], { color: [0xffffff, 0xffd93b, 0xf58fc0][k % 3] }); } flowers(ps, 0.9, 0, 0.5, 2507, 5); });
  put(-11, 205, 1.2, () => kiteTree(ps, 2508), 0.2);
  put(-155, 160, 0.4, () => {
    // a toppled standing stone with a log seat beside it
    ps.stone.cyl(0.6, 0.9, 4.2, 6, [-2.0, 0.5, 0, 0, 0, -Math.PI / 2 + 0.08, 1, 1, 0.62], { color: C.stoneDark, colorTop: C.stoneLight, lumpy: 0.12, flat: true, seed: 2509 });
    ps.box(0, 0.6, 0, 2.1, 0.6, 0.6);
    logSeat(ps, 0.3, 0, 1.4, 0, 'downs_fallen_stone', 1.5);
  }, 0.1);
  put(-150, 152, 0.6, () => washingLine(ps, 2510));
  stoneWall(ps, -200, 140, -214, 128, g, r, 1.0);
  stoneWall(ps, -217, 125, -226, 112, g, r, 1.0);
  stoneWall(ps, -130, 214, -112, 222, g, r, 0.9);
  // lanterns where the barrow track bends, and the barrow-keepers' bench
  for (const [x, z] of [[-112.5, 160.5], [-152, 175.5]] as [number, number][]) put(x, z, 0.4, () => lanternPost(ps, 2.6, 2511 + x));
  put(-170, 194, yaw(-1, -1), () => benchSeat(ps, 0, 0, 0, 0, 'barrow_keepers'), 0.05, 0.9);
  // molehills on the south slope, and a garland round a lone stone
  put(16, 232, 0, () => { for (let k = 0; k < 9; k++) ps.stone.ico(0.3 + r() * 0.2, 1, [(r() - 0.5) * 7, -0.1, (r() - 0.5) * 7, 0, 0, 0, 1, 0.5, 1], { color: 0x4a3626, colorTop: 0x6a4a36, lumpy: 0.06 }); });
  put(-207, 154, 0, () => { cairn(ps, 0, 0, 0, 1.4, 2512); ps.spot('seat:downs_cairn', 0.9, 0.2, 0.3); });
  put(-120, 232, 0.8, () => { rock(ps, 0, 0.1, 0, 1.1, 2513); pennant(ps, 0.4, 0.8, 0.2, 2.2, C.clothGreen, 0.3, false); });
  void FLAG_COLS; void hangingLantern; void leafBall;
}
