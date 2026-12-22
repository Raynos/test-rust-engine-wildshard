// Beacon Ridge: Hob's Crag, the Thistledown Drift's leap and ribbon hoops, the
// shepherd's shelter under the High Beacon, and the ridge's small stories.
import { BufferGeometry, Color, Float32BufferAttribute } from 'three';
import { mulberry32 } from '../core/math.ts';
import { C, menhir } from '../art/kit.ts';
import type { PropSet } from '../art/kit.ts';
import { fieldBoulder } from './field-boulder.ts';
import { COURSES_AT } from '../game/data/population.ts';
import { ZIPLINES } from '../game/data/rigs.ts';
import type { ZipLine } from '../game/data/rigs.ts';
import { FLAG_COLS, GREENS, benchSeat, bunting, cairn, flowers, hangingLantern, leafBall, logSeat, pennant, rock, ribbonHoop, splashFloats, seat, walkway } from './dressing-kit.ts';
import type { Ground, V3 } from './dressing-kit.ts';
import { cairnGarden, forkPost, shepherdHut, sheepfold, trough } from './dressing-props.ts';
import { postById } from './posts.ts';
import type { Heights } from './heights.ts';
import { P, POND_Y, TARN_Y, roadDist } from './layout.ts';

// ------------------------------------------------------------------ Hob's Crag
/** The climbing ropes up the crag's faces, ledge to ledge. */
export const CRAG_ROPES: ZipLine[] = [
  { id: 'crag_rope_east_face', a: [-48, 298.1, -98], b: [-54, 315.5, -112], speed: 6, twoWay: false, label: 'Climb the rope' },
  { id: 'crag_rope_south_face', a: [-60, 327.4, -126], b: [-74, 334.9, -124], speed: 6, twoWay: false, label: 'Climb the rope' },
];
ZIPLINES.push(...CRAG_ROPES);

/** The zig-zag goat path between the second and third ledges. */
export const CRAG_GOAT_PATH: [number, number][] = [[-54, -112], [-53, -122.5], [-58.5, -121.5], [-55.5, -126.8], [-60, -126]];
export const HOB_BENCH: [number, number, number] = [-73, -108.5, 0.55];

export function buildCrag(ps: PropSet, H: Heights): void {
  const g: Ground = (x, z) => H.h(x, z);
  const r = mulberry32(1212);
  const W = ps.wood, S = ps.stone;
  const c = COURSES_AT.crag!;
  // ledges at the first four gates: a timber platform pinned to the rock, struts down the face
  c.gates.slice(0, 4).forEach((q, i) => {
    const top = g(q.x, q.z) + 0.2;
    const gx = g(q.x + 1, q.z) - g(q.x - 1, q.z), gz = g(q.x, q.z + 1) - g(q.x, q.z - 1);
    const gl = Math.hypot(gx, gz) || 1;
    const dx = -gx / gl, dz = -gz / gl; // downhill
    const cx = q.x + dx * 0.8, cz = q.z + dz * 0.8;
    const ry = Math.atan2(dx, dz);
    ps.at(cx, top, cz, ry, 1, () => {
      for (let k = 0; k < 7; k++) W.box(2.8, 0.1, 0.38, [0, -0.05, -1.2 + k * 0.4], { color: k % 2 ? C.plank : C.plankLight });
      for (const s of [-1, 1]) W.box(0.16, 0.2, 2.8, [s * 1.3, -0.16, 0], { color: C.timber });
      // a rope rail on the drop side
      for (const s of [-1, 1]) W.limb(s * 1.3, -0.1, 1.3, s * 1.3, 1.0, 1.3, 0.06, 0.05, 4, { color: C.timber });
      W.limb(-1.3, 0.95, 1.3, 1.3, 0.95, 1.3, 0.03, 0.03, 3, { color: C.rope });
      ps.box(0, -0.15, 0, 1.4, 0.15, 1.4);
    });
    // struts from the outer edge down to the slope
    for (const s of [-1, 1]) {
      const ex = cx + dx * 1.3 - dz * s * 1.2, ez = cz + dz * 1.3 + dx * s * 1.2;
      const fx = ex - dx * 1.6, fz = ez - dz * 1.6;
      const fy = g(fx + dx * 0.4, fz + dz * 0.4);
      if (top - fy > 0.4) W.limb(ex, top - 0.2, ez, fx + dx * 0.4, fy - 0.3, fz + dz * 0.4, 0.09, 0.09, 5, { color: C.timber });
    }
    // root holds: knuckles of root and stone scattered round the ledge
    for (let k = 0; k < 4; k++) {
      const a = r() * Math.PI * 2, d = 2.2 + r() * 1.5;
      const x = q.x + Math.cos(a) * d, z = q.z + Math.sin(a) * d;
      W.limb(x, g(x, z) - 0.2, z, x + Math.cos(a) * 0.8, g(x, z) + 0.35, z + Math.sin(a) * 0.8, 0.18, 0.1, 5, { color: 0x5c4630, colorTop: 0x7d6447 });
    }
    // a flag on a pole at every ledge
    const px = cx - dz * 1.5, pz = cz + dx * 1.5;
    pennant(ps, px, g(px, pz), pz, 2.6, FLAG_COLS[i], ry, false);
  });
  // the ropes: a thick climbing rope from ledge to ledge, knotted, pinned with iron rings
  for (const rope of CRAG_ROPES) {
    const [ax, ay, az] = rope.a, [bx, by, bz] = rope.b;
    W.limb(ax, ay - 0.9, az, bx, by + 0.6, bz, 0.06, 0.06, 5, { color: C.rope });
    const n = Math.round(Math.hypot(bx - ax, by - ay, bz - az) / 1.2);
    for (let k = 1; k < n; k++) { const t = k / n; W.ico(0.11, 0, [ax + (bx - ax) * t, ay - 0.9 + (by + 1.5 - ay) * t, az + (bz - az) * t], { color: 0xa88a56 }); }
    for (const [x, y, z] of [[ax, ay - 0.9, az], [bx, by + 0.6, bz]] as V3[]) {
      W.cyl(0.14, 0.14, 0.05, 8, [x, y, z, Math.PI / 2, 0, 0], { color: C.iron });
      W.limb(x, y - 0.2, z, x, y + 0.2, z, 0.06, 0.06, 4, { color: C.iron });
    }
  }
  // the goat path: plank steps pegged into the slope, zig-zagging between the second and third ledges
  for (let i = 0; i < CRAG_GOAT_PATH.length - 1; i++) {
    const [ax, az] = CRAG_GOAT_PATH[i], [bx, bz] = CRAG_GOAT_PATH[i + 1];
    walkway(ps, [ax, g(ax, az) + 0.2, az], [bx, g(bx, bz) + 0.2, bz], 0.6, { legs: g, seed: 1300 + i, plankCol: 0x8a6a48 });
    if (i > 0) ps.stone.cyl(1.1, 1.3, 0.5, 8, [ax, g(ax, az) - 0.3, az], { color: C.stoneDark, colorTop: C.stone, lumpy: 0.05, flat: true });
  }
  // Hob's bench and the cairn garden on top
  {
    const [bx, bz, by] = HOB_BENCH;
    benchSeat(ps, bx, g(bx, bz), bz, by, 'hobs_bench');
    const W2 = ps.wood;
    // his walking stick and a hat on the bench end, a little telescope on a tripod
    W2.limb(bx + 0.9, g(bx, bz), bz - 0.3, bx + 1.0, g(bx, bz) + 1.3, bz - 0.25, 0.03, 0.03, 4, { color: 0x6b4e34 });
    for (let k = 0; k < 3; k++) { const a = k * 2.1; W2.limb(bx - 1.6, g(bx - 1.6, bz + 0.6) + 1.2, bz + 0.6, bx - 1.6 + Math.cos(a) * 0.4, g(bx - 1.6, bz + 0.6) - 0.1, bz + 0.6 + Math.sin(a) * 0.4, 0.025, 0.025, 3, { color: C.timber }); }
    W2.cyl(0.06, 0.08, 0.7, 7, [bx - 1.6, g(bx - 1.6, bz + 0.6) + 1.2, bz + 0.6, 1.2, by, 0], { color: C.brass });
    pennant(ps, bx + 1.8, g(bx + 1.8, bz - 1.2), bz - 1.2, 3.4, C.clothGreen, 1.5);
    hangingLantern(ps, bx + 1.8 - 0.05, g(bx + 1.8, bz - 1.2) + 2.6, bz - 1.2 + 0.4, 0.3, true);
    W2.limb(bx + 1.8, g(bx + 1.8, bz - 1.2) + 2.6, bz - 1.2, bx + 1.8, g(bx + 1.8, bz - 1.2) + 2.6, bz - 0.8, 0.03, 0.03, 3, { color: C.iron });
  }
  const line = [c.gates[3], c.gates[4]];
  cairnGarden(ps, g, -71, -116.5, 5.2, 11, 1400, (x, z) => {
    const [p, q] = line;
    const dx = q.x - p.x, dz = q.z - p.z, l2 = dx * dx + dz * dz;
    const t = Math.max(0, Math.min(1, ((x - p.x) * dx + (z - p.z) * dz) / l2));
    return Math.hypot(x - p.x - dx * t, z - p.z - dz * t) < 2.4 || Math.hypot(x + 78, z + 114) < 2 || Math.hypot(x - HOB_BENCH[0], z - HOB_BENCH[1]) < 2.2 || Math.hypot(x + 69, z + 112) < 1.5;
  });
  ps.spot('crag:vista', -69, g(-69, -112), -112, 0.55);
  // A short exposed lip seats the brazier on the steep face. A smaller
  // fracture runs out below it. Both taper into the grade on the uphill side.
  for (const [cx, cz, width, depth, exposure, seed] of [
    [-57, -95.8, 2.45, 1.18, 1.05, 1455],
    [-55.8, -93.6, 1.35, 0.68, 0.47, 1454],
  ]) {
    const gx = g(cx + 0.5, cz) - g(cx - 0.5, cz), gz = g(cx, cz + 0.5) - g(cx, cz - 0.5);
    const slope = Math.hypot(gx, gz) || 1, ux = gx / slope, uz = gz / slope;
    const stone = fieldBoulder(seed, true), points = stone.getAttribute('position');
    const level = g(cx, cz) - 0.38;
    for (let k = 0; k < points.count; k++) {
      const across = points.getX(k) * width, uphill = points.getZ(k) * depth;
      const x = cx + uz * across + ux * uphill, z = cz - ux * across + uz * uphill;
      const grade = g(x, z), layer = points.getY(k);
      const y = layer < -0.4 ? grade - 0.42 : Math.min(grade + exposure, level + layer * exposure + 0.64 * uphill);
      points.setXYZ(k, x, y, z);
    }
    stone.computeVertexNormals();
    S.add(stone, { painted: true, megalith: true, color: 0xe1d9cb });
    stone.dispose();
  }
}

// ------------------------------------------------------------------ the Thistledown Drift
export function buildDrift(ps: PropSet, H: Heights): void {
  const g: Ground = (x, z) => H.h(x, z);
  const W = ps.wood, L = ps.leaf;
  const c = COURSES_AT.drift!;
  const [sx0, sz0, f] = c.start;
  const dx = Math.sin(f), dz = Math.cos(f);
  // the leap: a plank deck jutting out over the drop, flags at its corners
  {
    const top = g(sx0, sz0) + 0.3;
    const a: V3 = [sx0 + dx * 5.2, top, sz0 + dz * 5.2], b: V3 = [sx0 + dx * 11.2, top, sz0 + dz * 11.2];
    walkway(ps, a, b, 1.4, { legs: g, seed: 1500 });
    // a little ramp up onto it from the trail
    walkway(ps, [sx0 + dx * 3.4, g(sx0 + dx * 3.4, sz0 + dz * 3.4) + 0.02, sz0 + dz * 3.4], [a[0] + dx * 0.2, top, a[2] + dz * 0.2], 1.4, { seed: 1501 });
    const nx = -dz, nz = dx;
    for (const s of [-1, 1]) for (const t of [5.4, 11.0]) {
      const x = sx0 + dx * t + nx * s * 1.55, z = sz0 + dz * t + nz * s * 1.55;
      pennant(ps, x, top, z, t > 6 ? 4.2 : 3.2, t > 6 ? C.cloth : C.clothGold, Math.atan2(-dx, -dz) + Math.PI / 2, true);
      if (t > 6) W.limb(x, g(x, z) - 0.3, z, x, top, z, 0.08, 0.08, 4, { color: C.timber });
    }
    bunting(ps, [sx0 + dx * 5.4 + nx * 1.55, top + 2.9, sz0 + dz * 5.4 + nz * 1.55], [sx0 + dx * 11 + nx * 1.55, top + 3.9, sz0 + dz * 11 + nz * 1.55], 1502, 0.4);
    bunting(ps, [sx0 + dx * 5.4 - nx * 1.55, top + 2.9, sz0 + dz * 5.4 - nz * 1.55], [sx0 + dx * 11 - nx * 1.55, top + 3.9, sz0 + dz * 11 - nz * 1.55], 1503, 0.4);
    // a rack of thistledown heads beside the deck's root
    const rx = sx0 + dx * 3.5 + nx * 3.6, rz = sz0 + dz * 3.5 + nz * 3.6, ry = g(rx, rz);
    for (const s of [-1, 1]) W.limb(rx + nx * s * 1.1, ry - 0.3, rz + nz * s * 1.1, rx + nx * s * 1.1, ry + 1.9, rz + nz * s * 1.1, 0.07, 0.06, 4, { color: C.timber });
    W.limb(rx - nx * 1.2, ry + 1.85, rz - nz * 1.2, rx + nx * 1.2, ry + 1.85, rz + nz * 1.2, 0.05, 0.05, 4, { color: C.timberLight });
    for (let k = 0; k < 3; k++) {
      const x = rx + nx * (k - 1) * 0.7, z = rz + nz * (k - 1) * 0.7;
      W.limb(x, ry, z, x, ry + 2.3, z, 0.03, 0.025, 4, { color: 0x6f8a3a });
      // a seed head is a clock of down: a small core and a ball of fine spokes, each tipped with a tuft that holds a
      // little light, so in the ridge's shade it is still white and not a grey stone on a stick
      const hy = ry + 2.55;
      L.ico(0.16, 0, [x, hy, z], { color: 0xcfc6a8 });
      for (let j = 0; j < 30; j++) {
        const v = 1 - (2 * (j + 0.5)) / 30, rad = Math.sqrt(1 - v * v), a = j * 2.39996 + k;
        const ux = Math.cos(a) * rad, uz = Math.sin(a) * rad;
        L.limb(x + ux * 0.14, hy + v * 0.14, z + uz * 0.14, x + ux * 0.5, hy + v * 0.5, z + uz * 0.5, 0.012, 0.008, 3, { color: 0xe9e3d0, glow: 0.3, sway: [0.2, 0.4] });
        L.ico(0.085, 0, [x + ux * 0.54, hy + v * 0.54, z + uz * 0.54], { color: 0xffffff, glow: 0.42, sway: [0.2, 0.4] });
      }
      L.cone(0.14, 0.3, 6, [x, ry + 2.0, z], { color: 0x8a6ab0 });
    }
    ps.cyl(rx, ry + 1.0, rz, 1.2, 1.0);
    ps.spot('drift:leap', sx0 + dx * 10.6, top, sz0 + dz * 10.6, f);
  }
  // a ribbon hoop for every gate, floating at its height
  const pts: [number, number][] = [[sx0, sz0], ...c.gates.map((q) => [q.x, q.z] as [number, number])];
  c.gates.forEach((q, i) => {
    if (q.y <= 0.01) {
      // The race controller lights its full landing gate during a run.
      splashFloats(ps, q.x, POND_Y + 0.03, q.z, Math.min(q.r, 5.6));
      return;
    }
    const [px, pz] = pts[i], [nx, nz] = pts[Math.min(pts.length - 1, i + 2)];
    const ry = Math.atan2(nx - px, nz - pz);
    ribbonHoop(ps, q.x, g(q.x, q.z) + q.y, q.z, ry, q.r, 1600 + i);
  });
}

// ------------------------------------------------------------------ the shepherd's shelter under the High Beacon
export function buildRidgeShelter(ps: PropSet, H: Heights): void {
  const g: Ground = (x, z) => H.h(x, z);
  const r = mulberry32(1717);
  const S = ps.stone, W = ps.wood, L = ps.leaf;
  const sx = -180.5, sz = -199.5;
  const sy = seat(g, sx, sz, 2.8);
  // a round dry-stone shelter, open to the south-east, half roofed with turf over timbers
  ps.at(sx, sy, sz, 0.7, 1, () => {
    const n = 14, R = 2.6;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      if (i === 0 || i === 1) continue; // the doorway faces local +x/+z
      for (let k = 0; k < 3; k++) S.box(1.25, 0.55, 0.75, [Math.cos(a) * R, 0.25 + k * 0.52, Math.sin(a) * R, 0, -a + Math.PI / 2 + (r() - 0.5) * 0.15, 0], { color: C.stoneDark, colorTop: k === 2 ? C.stoneLight : C.stone, lumpy: 0.08, seed: 1700 + i * 3 + k, speckle: 0.06 });
      ps.box(Math.cos(a) * R, 0.8, Math.sin(a) * R, 0.6, 0.85, 0.4, -a + Math.PI / 2);
    }
    // The open edge is carried on a beam spanning two opposite wall stones.
    // The windward rafters bear directly on the curved back of the enclosure.
    const roofY = (x: number) => 2.40 + 0.25 * x;
    for (const side of [-1, 1]) {
      W.limb(0.23, 1.46, side * 2.52, 0.23, 2.25, side * 2.46, 0.14, 0.12, 6, { color: C.timber, colorTop: C.timberLight });
      W.limb(0.23, 1.71, side * 2.46, 0.23, 2.23, side * 1.89, 0.095, 0.083, 5, { color: C.timber });
    }
    W.limb(0.23, 2.25, -2.59, 0.23, 2.25, 2.59, 0.17, 0.145, 6, { color: C.timber, colorTop: C.timberLight });
    for (const z of [-2.05, -1.29, -0.48, 0.38, 1.22, 2.02]) {
      const heel = -Math.sqrt(R * R - z * z) - 0.15;
      W.limb(heel, roofY(heel), z, 0.52, roofY(0.52), z, 0.13, 0.105, 6, { color: C.timber, colorTop: C.timberLight });
    }
    // A cut sod edge exposes the peat below the crown. Its back follows the
    // wall in plan, tapering around the two ends instead of cantilevering past it.
    const edge = [[0.43,-2.38],[-0.76,-2.43],[-1.58,-2.16],[-2.30,-1.66],[-2.72,-0.96],
      [-2.83,-0.13],[-2.70,0.91],[-2.32,1.65],[-1.62,2.17],[-0.63,2.43],
      [0.40,2.37],[0.45,1.55],[0.31,0.89],[0.47,0.26],[0.42,-0.62],[0.49,-1.45]];
    const positions: number[] = [], colors: number[] = [];
    const face = (a: V3, b: V3, c: V3, tone: number) => {
      positions.push(...a, ...b, ...c);
      const col = new Color(tone);
      for (let i = 0; i < 3; i++) colors.push(col.r, col.g, col.b);
    };
    const center: V3 = [-1.0, roofY(-1) + 0.45, 0];
    const root: V3[] = [], sod: V3[] = [], turf: V3[] = [];
    edge.forEach(([x,z], i) => {
      const y = roofY(x);
      root.push([x, y + 0.065, z]);
      sod.push([x, y + 0.23 + 0.045 * Math.sin(i * 2.22), z]);
      turf.push([x * 0.96 - 0.02, y + 0.31 + 0.025 * Math.sin(i * 1.8), z * 0.97]);
    });
    for (let i = 0; i < edge.length; i++) {
      const j = (i + 1) % edge.length;
      face(root[i], root[j], sod[i], 0x766347); face(sod[i], root[j], sod[j], 0x746046);
      face(sod[i], sod[j], turf[i], 0x73814a); face(turf[i], sod[j], turf[j], 0x818f50);
      face(center, turf[i], turf[j], i % 4 === 0 ? 0x95a65d : 0x8d9f58);
      face([-1, roofY(-1) + 0.065, 0], root[j], root[i], 0x5a4c39);
    }
    const skin = new BufferGeometry();
    skin.setAttribute('position', new Float32BufferAttribute(positions, 3));
    skin.setAttribute('color', new Float32BufferAttribute(colors, 3));
    skin.computeVertexNormals();
    L.add(skin, { painted: true, plain: true });
    skin.dispose();
    logSeat(ps, -1.4, 0, 0, Math.PI / 2, 'ridge_shelter', 1.6);
    S.cyl(0.5, 0.55, 0.15, 7, [0.6, 0, -0.6], { color: C.coal });
    W.lathe([[0, 0], [0.2, 0], [0.24, 0.2], [0.14, 0.3], [0, 0.3]], 8, [0.6, 0.15, -0.6], { color: 0x2d2f35, flat: true });
    // windblown flags on a line from the roof to a pole
    W.limb(4.6, -0.3, 2.2, 4.4, 3.6, 2.1, 0.07, 0.06, 4, { color: C.timber });
    ps.cyl(4.6, 1.6, 2.2, 0.1, 1.8);
  });
  bunting(ps, [sx - 1.5, sy + 2.6, sz + 1.0], [sx + 4.6 * Math.cos(0.7) + 2.2 * Math.sin(0.7), sy + 3.4, sz - 4.6 * Math.sin(0.7) + 2.2 * Math.cos(0.7)], 1718, 0.2);
  // the cairn by the trail and a view bench looking down over the whole zone
  cairn(ps, -184.8, g(-184.8, -197.2), -197.2, 2.2, 1719);
  pennant(ps, -184.8, g(-184.8, -197.2) + 1.9, -197.2, 1.6, C.clothBlue, 1.0, false);
  benchSeat(ps, -176.5, g(-176.5, -203), -203, Math.atan2(176.5, 203), 'ridge_view');
  flowers(ps, -175.2, g(-175.2, -204), -204, 1720, 5);
  // a windblown thorn, bent east, with rags tied in it
  {
    const x = -186.5, z = -203.5, y = g(x, z);
    W.limb(x, y - 0.3, z, x + 1.2, y + 2.0, z + 0.4, 0.28, 0.16, 6, { color: 0x4b3b2c });
    W.limb(x + 1.2, y + 2.0, z + 0.4, x + 2.8, y + 2.6, z + 0.8, 0.15, 0.08, 5, { color: 0x5f4b37 });
    leafBall(ps, x + 2.4, y + 2.9, z + 0.7, 1.4, GREENS[4], 1721, 0.55, 0.3);
    leafBall(ps, x + 3.4, y + 2.6, z + 0.9, 0.9, GREENS[2], 1722, 0.55, 0.3);
    for (let k = 0; k < 4; k++) L.box(0.08, 0.5, 0.02, [x + 1.4 + k * 0.4, y + 2.1, z + 0.5, 0, 0, 0.3], { color: FLAG_COLS[k], sway: [0.2, 0.9] });
    ps.cyl(x + 0.4, y + 1.0, z + 0.15, 0.3, 1.1);
  }
}

// ------------------------------------------------------------------ the ridge's small stories
export function buildRidgeDressing(ps: PropSet, H: Heights): void {
  // Glacial scree gathers along three stretches of the tarn. Find the actual
  // waterline on each bearing so wet stones step down into the shallows.
  const scree = mulberry32(41029);
  for (const [start, extent, count] of [[1.05,0.82,19],[2.44,1.16,27],[4.24,0.74,13]]) {
    for (let i=0;i<count;i++) {
      const a=start+extent*i/count, dx=Math.cos(a), dz=Math.sin(a);
      let radius=21;
      while(radius>6 && H.h(P.tarn[0]+dx*radius,P.tarn[1]+dz*radius)>TARN_Y) radius-=0.25;
      radius+=scree()*2.5-1.36;
      const x=P.tarn[0]+dx*radius,z=P.tarn[1]+dz*radius, y=H.h(x,z);
      if (roadDist(x,z)<2.8) continue;
      const size=0.44+scree()**2*1.8;
      ps.stone.ico(1,0,[x,y+0.07,z,0.10+scree()*0.25,0.60+scree()*0.22,0.12,size*1.42,size*0.52,size*0.84],
        {color:0x526879,colorTop:i%4?0x9d9990:0xb8ac92,flat:true,lumpy:0.11,seed:i});
      if (i%4===0 && y>TARN_Y-0.3) ps.leaf.ico(1,0,[x,y+size*0.44,z,0.10,0.74,0.1,size*0.82,size*0.13,size*0.43],
        {color:0x5b6842,colorTop:0x9ca456});
    }
  }

  const g: Ground = (x, z) => H.h(x, z);
  const put = (x: number, z: number, ry: number, fn: () => void, sink = 0, rad = 0) => ps.at(x, (rad ? seat(g, x, z, rad) : g(x, z)) - sink, z, ry, 1, fn);
  const yaw = (dx: number, dz: number) => Math.atan2(dx, dz);
  const r = mulberry32(1818);
  // waymark cairns along the trail, each with a little pole
  for (const [x, z, h] of [[-56, -194, 1.8], [-92, -198, 2.0], [-137, -175, 1.6], [-162, -188.5, 2.1]] as [number, number, number][]) {
    put(x, z, 0, () => { cairn(ps, 0, 0, 0, h, Math.round(x * z)); ps.wood.limb(0, h - 0.4, 0, 0.05, h + 1.0, 0, 0.03, 0.03, 3, { color: C.timber }); ps.leaf.box(0.3, 0.15, 0.02, [0.17, h + 0.85, 0], { color: C.cloth, sway: [0.2, 0.8] }); });
  }
  put(-20, -173, yaw(-1, 0.2), () => shepherdHut(ps, 'ridge_hut'), 0.1, 2.0);
  put(-13, -163, 0.3, () => trough(ps, 'ridge_trough'), 0.1, 1.1);
  sheepfold(ps, g, -66, -198, 3.4, 1819);
  put(-146, -192, 0.8, () => {
    // a fallen beacon basket, rusted, half in the heather
    ps.wood.lathe([[0.0, 0], [0.8, 0.05], [1.4, 0.4], [1.6, 1.0], [1.5, 1.05], [1.2, 0.6], [0.0, 0.4]], 10, [0, 0.6, 0, 1.3, 0, 0.2], { color: 0x5a3a2a, colorTop: 0x7a5038, flat: true });
    for (let i = 0; i < 3; i++) ps.wood.limb(-1.5 + i * 0.4, 0, 1.2, -0.4 + i * 0.6, 0.3, 2.6, 0.1, 0.08, 4, { color: 0x4a3a30 });
    ps.box(0, 0.7, 0, 1.4, 0.7, 1.0);
  }, 0.2);
  // a wishing thorn on the saddle with rags tied in it
  put(-47, -191, 0, () => {
    ps.wood.limb(0, -0.3, 0, 0.8, 1.8, 0.2, 0.25, 0.15, 6, { color: 0x4b3b2c });
    leafBall(ps, 1.6, 2.4, 0.4, 1.4, GREENS[4], 1820, 0.6, 0.3);
    for (let k = 0; k < 6; k++) ps.leaf.box(0.08, 0.45, 0.02, [0.6 + k * 0.25, 1.9 + (k % 2) * 0.3, 0.3, 0, k, 0.3], { color: FLAG_COLS[k % FLAG_COLS.length], sway: [0.2, 0.9] });
    ps.cyl(0.3, 1.0, 0.1, 0.3, 1.1);
  }, 0.1);
  put(-2, -200, yaw(2, 200), () => benchSeat(ps, 0, 0, 0, 0, 'ridge_north_view'), 0.05, 0.9);
  put(-29, -155, 0.4, () => { menhir(ps, 2.0, 1821, 0.2); flowers(ps, 1.0, 0, 0.6, 1822, 4); });
  { const p = postById('ridge'); put(p.x, p.z, 0, () => forkPost(ps, p.id)); }
  // a lost walking stick and a cap, and a camp ring on the shoulder
  put(-74, -200, 0.2, () => { rock(ps, 0, 0.1, 0, 0.8, 1824); ps.wood.limb(0.7, 0, 0.3, 0.9, 1.3, 0.2, 0.03, 0.03, 4, { color: 0x6b4e34 }); ps.wood.cyl(0.25, 0.25, 0.1, 9, [-0.3, 0.75, 0.1], { color: 0x3f6f5a }); ps.spot('seat:ridge_rock', 0, 0.7, 0); });
  put(-65, -173, 0, () => { for (let i = 0; i < 3; i++) logSeat(ps, Math.cos(i * 2.1) * 2.0, 0, Math.sin(i * 2.1) * 2.0, -i * 2.1 + Math.PI / 2, `ridge_camp${i}`, 1.3); ps.wood.cyl(0.5, 0.55, 0.06, 8, [0, 0, 0], { color: C.coal }); for (let i = 0; i < 8; i++) rock(ps, Math.cos(i * 0.8) * 0.7, 0.05, Math.sin(i * 0.8) * 0.7, 0.18, 1830 + i, false); }, 0.05, 2.0);
  void r;
}
