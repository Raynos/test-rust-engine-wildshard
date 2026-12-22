// Dewfall Meadow: the mill and the Millrace, the Archery Green, the Boar Run,
// the meadow's small stories and the quarry road.
import * as THREE from 'three';
import { aside } from '../../travel.ts';
import { mulberry32 } from '../core/math.ts';
import { C, barrel, basket, cottage, crate, fence, hayBale, hewnStone, lanternPost, stoneWall } from '../art/kit.ts';
import type { PropSet } from '../art/kit.ts';
import { COURSES_AT } from '../game/data/population.ts';
import { RAILS } from '../game/data/rigs.ts';
import type { Rail } from '../game/data/rigs.ts';
import { FLAG_COLS, GREENS, benchSeat, bunting, cairn, flowers, hayRick, hedge, leafBall, lowWall, pennant, reeds, rock, seat, strawButt, walkway } from './dressing-kit.ts';
import type { Ground, V3 } from './dressing-kit.ts';
import { beehives, birdTable, blockStack, derrick, fingerPost, forkPost, fishingJetty, hayCart, milestone, scarecrow, toppledCart, trough, washingLine } from './dressing-props.ts';
import { postById } from './posts.ts';
import type { Heights } from './heights.ts';
import { MILLPOND_Y, STREAM, roadDist } from './layout.ts';

// ------------------------------------------------------------------ the Millrace barrel ride
/** Down the race at the water line: the start on the bank, the slipway, the chute over the weir, the ford, the bog pool. */
export const MILLRACE_RAIL: Rail = {
  id: 'millrace_barrel',
  kind: 'barrel',
  label: 'Climb into the barrel',
  speed: 3.6 * 1.6,
  sway: 1.6,
  pts: [
    [134.0, 264.39, 56.0], [127.5, 262.3, 57.0], [121.6, 262.0, 57.8], [123.2, 261.6, 63.6], [124.2, 261.15, 67.4], [124.7, 259.09, 69.4],
    [125.3, 256.33, 71.3], [125.9, 250.8, 75.2], [125.5, 245.58, 79.2], [125.2, 240.29, 83.2], [124.8, 234.87, 87.1], [124.4, 229.33, 91.1],
    [124.1, 224.21, 95.1], [121.5, 222.32, 97.9], [115.1, 222.16, 102.7], [108.7, 221.99, 107.5], [101.5, 221.85, 110.9], [94.2, 221.76, 114.3],
    [88.8, 221.74, 116.7], [86.5, 221.74, 118.8], [88.4, 221.72, 122.3],
    // the ride ends in the ford pool: the bog below belongs to Old Gulper
  ],
};
RAILS.push(MILLRACE_RAIL);

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Point and unit direction on the stream polyline at arc length s. */
function streamAt(s: number): { x: number; z: number; dx: number; dz: number } {
  let acc = 0;
  for (let i = 0; i < STREAM.length - 1; i++) {
    const [ax, az] = STREAM[i], [bx, bz] = STREAM[i + 1];
    const l = Math.hypot(bx - ax, bz - az);
    if (acc + l >= s || i === STREAM.length - 2) {
      const u = Math.min(1, Math.max(0, (s - acc) / l));
      return { x: lerp(ax, bx, u), z: lerp(az, bz, u), dx: (bx - ax) / l, dz: (bz - az) / l };
    }
    acc += l;
  }
  return { x: STREAM[0][0], z: STREAM[0][1], dx: 0, dz: 1 };
}
/** Water line along the rail at a point (nearest rail vertex pair). */
function railY(x: number, z: number): number {
  const p = MILLRACE_RAIL.pts;
  let best = 1e9, y = p[0][1];
  for (let i = 0; i < p.length - 1; i++) {
    const [ax, ay, az] = p[i], [bx, by, bz] = p[i + 1];
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
    const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (d < best) { best = d; y = lerp(ay, by, t); }
  }
  return y;
}

export function buildMill(ps: PropSet, H: Heights): void {
  const g: Ground = (x, z) => H.h(x, z);
  const r = mulberry32(3030);
  const S = ps.stone, W = ps.wood, L = ps.leaf;

  // ---- the mill: a round stone tower mill with sails, and a wheelhouse on the race
  const mx = 134.2, mz = 63.2, my = seat(g, mx, mz, 3.0);
  ps.at(mx, my, mz, 0, 1, () => {
    S.lathe([[3.1, -0.6], [3.0, 0.5], [2.75, 4], [2.45, 7.5], [2.3, 9.4], [0, 9.4]], 12, [0, 0, 0], { color: C.stoneDark, colorTop: C.plaster, lumpy: 0.06, seed: 31, speckle: 0.05 });
    for (let i = 0; i < 3; i++) S.cyl(3.08 - i * 0.28, 3.1 - i * 0.28, 0.22, 12, [0, 1.6 + i * 2.6, 0], { color: C.stone, flat: true });
    // the cap: a thatched boat-shaped hood
    W.cyl(2.6, 2.6, 0.3, 12, [0, 9.3, 0], { color: C.timber, flat: true });
    W.lathe([[2.7, 0], [2.5, 1.0], [1.8, 2.0], [0.8, 2.6], [0, 2.75]], 12, [0, 9.55, 0], { color: 0xb08a4a, colorTop: C.thatch, lumpy: 0.08, seed: 32 });
    W.cone(0.2, 0.7, 6, [0, 12.2, 0], { color: C.timber });
    ps.leaf.ico(0.18, 0, [0, 13.0, 0], { color: C.clothGold });
    // the sails, facing the pond (north): a windshaft, four lattice sails with cloth
    const hub = new THREE.Vector3(0, 10.4, -3.0);
    W.limb(0, 10.3, -1.6, 0, 10.4, -3.1, 0.22, 0.2, 7, { color: C.timber });
    W.cyl(0.42, 0.42, 0.5, 8, [0, hub.y, hub.z - 0.1, Math.PI / 2, 0, 0], { color: C.iron, flat: true });
    for (let k = 0; k < 4; k++) {
      const a = k * (Math.PI / 2) + 0.35;
      const ca = Math.cos(a), sa = Math.sin(a);
      W.limb(hub.x + ca * 0.3, hub.y + sa * 0.3, hub.z - 0.2, hub.x + ca * 7.2, hub.y + sa * 7.2, hub.z - 0.25, 0.12, 0.08, 5, { color: C.timberLight });
      // the cloth, on one side of the stock
      const pa = a + 0.17;
      ps.at(hub.x + Math.cos(pa) * 4.3, hub.y + Math.sin(pa) * 4.3, hub.z - 0.3, 0, 1, () => {
        L.box(5.2, 1.15, 0.04, [0, 0, 0, 0, 0, pa], { color: 0xf2ead8, colorTop: 0xe8dcc0, flat: true, sway: [0.03, 0.06] });
        for (let j = 0; j < 4; j++) W.box(0.05, 1.2, 0.07, [Math.cos(pa) * (-2 + j * 1.3) , Math.sin(pa) * (-2 + j * 1.3), -0.03, 0, 0, pa], { color: C.timber });
      });
    }
    // door, windows, a gallery stair
    W.box(1.1, 1.9, 0.2, [0, 0.95, 2.98], { color: 0x7d4a2a });
    W.cyl(0.55, 0.55, 0.2, 10, [0, 1.9, 2.88, Math.PI / 2, 0, 0], { color: 0x7d4a2a, flat: true });
    for (const [a, y] of [[0.9, 4.6], [-0.6, 6.8], [2.4, 5.2]] as [number, number][]) {
      const rr = 2.72 - (y - 4) * 0.08;
      ps.glowG.box(0.55, 0.7, 0.06, [Math.sin(a) * rr, y, Math.cos(a) * rr, 0, a, 0], { color: C.glowWarm, colorTop: C.glowHot });
      W.box(0.75, 0.9, 0.04, [Math.sin(a) * (rr - 0.03), y, Math.cos(a) * (rr - 0.03), 0, a, 0], { color: C.timber });
    }
    S.box(1.6, 0.18, 0.9, [0, 0.09, 3.4], { color: C.stoneLight, lumpy: 0.03 });
    ps.cyl(0, 4.6, 0, 3.05, 5.2);
    ps.spot('door:mill', 0, 0, 4.2, 0);
    // flour sacks and a cart by the door
    for (let i = 0; i < 4; i++) W.box(0.55, 0.7, 0.4, [2.2 + (i % 2) * 0.5, 0.35 + Math.floor(i / 2) * 0.62, 2.6, 0, 0.3 * i, 0], { color: 0xf0e6d0, colorTop: 0xe0d4b8, lumpy: 0.03 });
    ps.box(2.45, 0.65, 2.6, 0.6, 0.65, 0.35);
  });
  // the wheelhouse, a turf-roofed lean-to on the race side of the tower, and the wheel
  const wa = streamAt(12.6);
  const sx = wa.dz, sz = -wa.dx; // east of the race
  // (narrow, 2 m across the race, and 4.85 m off it, so a shoulder of bank over 1.5 m wide runs between it and
  // the tower: a hero who walks at the Millrace flag and meets the tower's round wall turns along it and down to
  // the flag and the sluice's east end; 3.6 m across it touched the tower and closed that side)
  const whx = wa.x + sx * 4.85, whz = wa.z + sz * 4.85;
  ps.at(whx, seat(g, whx, whz, 1.6), whz, Math.atan2(sx, sz) + Math.PI / 2, 0.85, () => {
    cottage(ps, { w: 2.4, d: 3.6, h: 2.4, rise: 1.6, seed: 33, chimney: true, windows: 1, name: 'millhouse', shutter: C.clothBlue, doorX: 0.2 });
  });
  {
    // the wheel: two rims, spokes and paddles, standing in the race's east edge (static)
    const cx = wa.x + sx * 3.05, cz = wa.z + sz * 3.05;
    const wy = railY(wa.x, wa.z) + 1.9;
    const Rw = 2.5;
    ps.at(cx, wy, cz, Math.atan2(sx, sz), 1, () => {
      // local x = along the race, local z = toward the house
      for (const side of [-0.45, 0.45]) {
        for (let i = 0; i < 16; i++) {
          const a0 = (i / 16) * Math.PI * 2, a1 = ((i + 1) / 16) * Math.PI * 2;
          W.limb(Math.cos(a0) * Rw, Math.sin(a0) * Rw, side, Math.cos(a1) * Rw, Math.sin(a1) * Rw, side, 0.09, 0.09, 4, { color: C.timber });
        }
        for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + 0.2; W.limb(0, 0, side, Math.cos(a) * Rw, Math.sin(a) * Rw, side, 0.07, 0.06, 4, { color: C.timberLight }); }
      }
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2 + 0.1;
        W.box(0.6, 0.08, 1.0, [Math.cos(a) * (Rw + 0.15), Math.sin(a) * (Rw + 0.15), 0, 0, 0, a + Math.PI / 2], { color: C.plank });
      }
      W.cyl(0.32, 0.32, 1.6, 8, [0, 0, -0.8, Math.PI / 2, 0, 0], { color: C.iron, flat: true });
      W.limb(0, 0, 0.8, 0, 0, 2.2, 0.16, 0.16, 6, { color: C.timber });
      // water spilling off the paddles (self-lit faintly, it catches the light)
      for (let i = 0; i < 3; i++) ps.glowG.box(0.5, 1.2 + i * 0.3, 0.04, [-Rw - 0.2 + i * 0.1, -0.8 - i * 0.2, -0.3 + i * 0.3, 0, 0.3, 0.15], { color: 0x6aa6c8, colorTop: 0xcfe8f2 });
      // solid as the wheel stands, a disc along the race with its paddles (a post 1 m round at the hub left a pocket
      // between its rim and the wheelhouse that a hero walking at the flag from the Ford wedged in, waist deep)
      ps.box(0, 0, 0, Rw + 0.15, Rw + 0.15, 0.5);
    });
  }

  // ---- the sluice: a timber gate across the outflow with a plank walk on top
  {
    const zS = 53.2, x0 = 112.6, x1 = 130.5;
    const top = MILLPOND_Y + 1.15;
    walkway(ps, [x0, top, zS], [x1, top, zS], 0.75, { rails: 'wood', railWalls: true, legs: g, seed: 34 });
    // steps down off each end to wherever the bank meets them
    for (const [ex, dir] of [[x0, -1], [x1, 1]] as [number, number][]) {
      let run = 1.2;
      while (run < 6 && Math.abs(g(ex + dir * run, zS) - top) > 0.35 * run + 0.2) run += 0.4;
      const fy = g(ex + dir * run, zS);
      if (Math.abs(fy - top) > 0.15) walkway(ps, [ex + dir * 0.1, top, zS], [ex + dir * run, fy + 0.02, zS], 0.75, { legs: g, seed: 35 + dir });
    }
    for (let i = 0; i < 6; i++) {
      const x = 117 + i * 1.6;
      W.box(1.5, 0.9, 0.12, [x + 0.8, MILLPOND_Y + 0.05 + (i === 2 || i === 3 ? 0.45 : 0), zS + 0.75], { color: 0x5b4028, colorTop: C.plank });
      W.limb(x, g(x, zS + 0.8) - 0.3, zS + 0.8, x, top + 1.4, zS + 0.8, 0.1, 0.09, 5, { color: C.timber });
    }
    // the winding wheel for the gates
    W.cyl(0.45, 0.45, 0.08, 10, [121.8, top + 1.3, zS + 0.8, Math.PI / 2, 0, 0], { color: C.iron, flat: true });
    ps.spot('seat:sluice', 125.5, top + 0.05, zS - 0.3, Math.PI);
  }

  // ---- the barrel stack and slipway at the start
  {
    const [sx0, sz0] = [COURSES_AT.millrace!.start[0], COURSES_AT.millrace!.start[1]];
    const by = seat(g, sx0 + 3.6, sz0 + 2.8, 1.4);
    ps.at(sx0 + 3.6, by, sz0 + 2.8, 0.3, 1, () => {
      for (let i = 0; i < 3; i++) barrel(ps, (i - 1) * 0.82, 0);
      for (let i = 0; i < 2; i++) barrel(ps, (i - 0.5) * 0.82, 0, 0.9);
      barrel(ps, 0, 0, 1.8);
      ps.wood.box(2.8, 0.15, 1.0, [0, -0.05, 0], { color: C.timber });
    });
    ps.at(sx0 - 2.6, g(sx0 - 2.6, sz0 + 2.4), sz0 + 2.4, -0.4, 1, () => { barrel(ps, 0, 0); crate(ps, 0.9, 0.3, 0, 0.6, 0.4); });
    // the slipway: two greased rails down to the water
    const a: V3 = [sx0 - 0.4, g(sx0, sz0) + 0.05, sz0], b: V3 = [127.0, MILLPOND_Y - 0.2, 57.1];
    for (const s of [-0.45, 0.45]) W.limb(a[0], a[1], a[2] + s, b[0], b[1], b[2] + s, 0.08, 0.08, 4, { color: 0x6b4e34 });
    for (let i = 0; i <= 6; i++) { const t = i / 6; W.box(0.25, 0.08, 1.3, [lerp(a[0], b[0], t), lerp(a[1], b[1], t) - 0.1, lerp(a[2], b[2], t)], { color: C.timber }); }
    ps.at(sx0 + 0.8, g(sx0 + 0.8, sz0 + 2.6), sz0 + 2.6, 0, 1, () => pennant(ps, 0, 0, 0, 3.4, C.cloth, -1.5));
    ps.at(sx0 + 0.8, g(sx0 + 0.8, sz0 - 2.6), sz0 - 2.6, 0, 1, () => pennant(ps, 0, 0, 0, 3.4, C.clothGold, -1.5));
  }

  // ---- the race: the weir lip at the top of the chute, stone banks down it, the weir pool
  {
    const lip = streamAt(17.5);
    const lx = lip.dz, lz = -lip.dx;
    const ly = railY(lip.x, lip.z);
    for (let i = -4; i <= 4; i++) {
      const x = lip.x + lx * i * 0.62, z = lip.z + lz * i * 0.62;
      S.box(0.66, 0.6, 0.9, [x, ly - 0.42, z, 0, Math.atan2(lip.dx, lip.dz), 0], { color: C.stoneDark, colorTop: C.stoneLight, lumpy: 0.05, seed: 40 + i });
    }
    // The cheek walls turn water over the sill. Their downstream tails step
    // into the banks; each footing reaches the streambed beneath its own stone.
    const yaw = Math.atan2(lip.dx, lip.dz);
    for (const side of [-1, 1]) {
      const x = lip.x + lx * side * 3.3, z = lip.z + lz * side * 3.3, bed = g(x, z);
      const head = bed + 1.4;
      for (const [run, length, width, drop] of [[0, 1.42, 1.0, 0], [1.09, 0.76, 0.84, 0.48], [1.78, 0.62, 0.68, 0.94]]) {
        const cx = x + lip.dx * run, cz = z + lip.dz * run;
        const top = Math.min(head - drop, g(cx, cz) + 1.4 - 0.48 * run);
        const toe = g(cx + lip.dx * length / 2, cz + lip.dz * length / 2) - 0.38;
        const base = Math.min(toe, g(cx, cz) - 0.3, top - 0.52);
        ps.at(cx, base, cz, yaw, 1, () => {
          const h = top - base;
          // Recessed mortar keeps the wet joints quiet under the coping. The
          // transverse bond returns around the head; the next bed runs along it.
          const body = h - 0.36, courses = Math.max(1, Math.min(4, Math.round(body / 0.43)));
          S.box(width - 0.024, body, length - 0.024, [0, body / 2, 0],
            { color: 0x67716a, colorTop: 0x888979, plain: true });
          for (let row = 0; row < courses; row++) {
            const y = row * body / courses, depth = body / courses - 0.018;
            const across = (row + (side > 0 ? 1 : 0)) % 2 === 0;
            const span = across ? width : length;
            const joint = span * (row % 2 ? 0.42 : 0.56);
            for (const [lo, hi] of [[0, joint], [joint, span]]) {
              const center = (lo + hi - span) / 2, size = hi - lo - 0.018;
              const wet = base + y + depth * 0.45 < ly + 0.12;
              const shade = wet ? 0x58665f : lo === 0 ? 0x78796c : 0x817e70;
              const light = wet ? 0x8b9180 : lo === 0 ? 0xaaa68d : 0xb1a890;
              hewnStone(S, across ? center : 0, y, across ? 0 : center,
                across ? size : width, depth, across ? length : size, shade, light);
            }
          }
          // The broad drip cap keeps the three descending levels legible.
          hewnStone(S, 0, body, 0, width + 0.13, 0.36, length + 0.01,
            run === 0 ? 0x918e80 : 0x858878, run === 0 ? 0xbdb59b : 0xaea68c);
        });
      }
      ps.box(x, bed + 0.6, z, 0.5, 1.0, 0.7, -Math.atan2(lip.dz, lip.dx));
    }
    // white water down the chute (self-lit pale strips, no collider)
    for (let s = 18; s < 46; s += 2.2) {
      const p = streamAt(s);
      const y = railY(p.x, p.z);
      // (a standing curl of foam: a few uneven blots strung across the flow, as the water's own foam is painted;
      // each was one ruled white plank two metres long)
      const cx = p.x + (r() - 0.5) * 0.8, n = 3 + Math.floor(r() * 3), ya = Math.atan2(p.dx, p.dz);
      for (let k = 0; k < n; k++) {
        const o = (k - (n - 1) / 2) * 0.42 + (r() - 0.5) * 0.2, al = (r() - 0.5) * 0.5, rad = 0.14 + r() * 0.2;
        ps.glowG.cyl(rad, rad * 0.8, 0.03, 5 + Math.floor(r() * 3), [cx + p.dz * o + p.dx * al, y + 0.05, p.z - p.dx * o + p.dz * al, 0, ya + r() * 3, 0], { color: 0xb9d9e6, colorTop: 0xe6f4fa });
      }
    }
    // stone-faced banks down the chute
    for (let s = 18; s < 47; s += 1.6) {
      const p = streamAt(s);
      const nx = p.dz, nz = -p.dx;
      for (const side of [-1, 1]) {
        const d = 3.0 + r() * 0.5, x = p.x + nx * side * d, z = p.z + nz * side * d;
        rock(ps, x, g(x, z) - 0.1, z, 0.55 + r() * 0.35, 60 + Math.round(s * 3) + side, false, 0.8);
      }
    }
    // the weir at the foot of the chute: a curved stone sill the water slides over into the pool
    const wf = streamAt(47.2);
    const wy = railY(wf.x, wf.z);
    for (let i = -5; i <= 5; i++) {
      const a = i * 0.13;
      const nx = wf.dz, nz = -wf.dx;
      const x = wf.x + nx * i * 0.6 + wf.dx * Math.cos(a) * 0.3, z = wf.z + nz * i * 0.6 + wf.dz * Math.cos(a) * 0.3;
      S.box(0.62, 0.55, 0.8, [x, wy - 0.35, z, 0, Math.atan2(wf.dx, wf.dz), 0], { color: C.stone, colorTop: C.stoneLight, lumpy: 0.05, seed: 70 + i });
    }
  }
  // rocks to dodge in the race below the weir and above the ford
  for (let s = 52; s < 106; s += 5) {
    const p = streamAt(s);
    const side = Math.round(s / 5) % 2 ? 1 : -1;
    const off = 1.15 + r() * 0.2;
    const x = p.x + p.dz * side * off, z = p.z - p.dx * side * off;
    const y = railY(p.x, p.z);
    if (roadDist(x, z) < 1.2) continue;
    rock(ps, x, y - 0.2, z, 0.45 + r() * 0.12, 90 + s, false, 0.9);
    ps.cyl(x, y, z, 0.42, 0.5);
    reeds(ps, p.x + p.dz * -side * 2.8, g(p.x + p.dz * -side * 2.8, p.z - p.dx * -side * 2.8), p.z - p.dx * -side * 2.8, 0.8, 120 + s);
  }
  // little bridges to duck under
  const bridge = (s: number, clear: number, seed: number) => {
    const p = streamAt(s);
    const nx = p.dz, nz = -p.dx;
    const wy = railY(p.x, p.z);
    const deck = wy + clear;
    const half = 3.4;
    const a: V3 = [p.x - nx * half, deck, p.z - nz * half], b: V3 = [p.x + nx * half, deck, p.z + nz * half];
    walkway(ps, a, b, 0.8, { rails: 'wood', railWalls: true, seed });
    // stone abutments with steps to each bank, up or down
    for (const side of [-1, 1]) {
      const ex = p.x + nx * side * half, ez = p.z + nz * side * half;
      let run = 2.0;
      const bank = (d: number) => g(p.x + nx * side * (half + d), p.z + nz * side * (half + d));
      while (run < 7 && Math.abs(bank(run) - deck) > 0.75 * run) run += 0.5;
      const fx = p.x + nx * side * (half + run), fz = p.z + nz * side * (half + run), fy = bank(run);
      if (Math.abs(deck - fy) > 0.3) walkway(ps, [ex, deck, ez], [fx, fy + 0.02, fz], 0.8, { rails: 'wood', seed: seed + side + 3, legs: g });
      const ab = Math.max(0.8, deck - g(ex, ez) + 0.6);
      S.box(1.6, ab, 1.8, [ex, deck - ab / 2 - 0.12, ez, 0, Math.atan2(nx, nz), 0], { color: C.stoneDark, colorTop: C.stone, lumpy: 0.07, seed: seed + side });
    }
    // braces from the abutments up under the deck, clear of a rider's head
    for (const side of [-1, 1]) W.limb(p.x + nx * side * half, deck - 1.6, p.z + nz * side * half, p.x + nx * side * half * 0.35, deck - 0.2, p.z + nz * side * half * 0.35, 0.08, 0.08, 4, { color: C.timber });
  };
  bridge(31, 5.2, 140);
  bridge(57, 2.2, 150);
  bridge(74, 2.2, 160);
  // reeds and flowers along the lower race and the pond's outflow
  for (let s = 0; s < 150; s += 7) {
    const p = streamAt(s);
    if (s > 15 && s < 48) continue;
    for (const side of [-1, 1]) {
      const d = 3.4 + r() * 1.2, x = p.x + p.dz * side * d, z = p.z - p.dx * side * d;
      if (r() < 0.6) reeds(ps, x, Math.min(g(x, z), railY(p.x, p.z) + 0.2), z, 0.8, 200 + s * 2 + side);
      else flowers(ps, x, g(x, z), z, 210 + s * 2 + side, 4);
    }
  }
}

// ------------------------------------------------------------------ the Archery Green
/** Where the moving targets' rigs stand: wicker birds hang from gibbets, hay wheels roll down chutes. */
export const ARCHERY_MOVING = { birds: [] as { target: V3; post: [number, number]; pivot: V3 }[], wheels: [] as { target: V3; top: [number, number]; bottom: [number, number] }[] };

export function buildArchery(ps: PropSet, H: Heights): void {
  const g: Ground = (x, z) => H.h(x, z);
  const r = mulberry32(4040);
  const W = ps.wood;
  const c = COURSES_AT.archery!;
  const [sx0, sz0] = [c.start[0], c.start[1]];
  const targets = c.targets!;
  const shotLines = targets.map((t) => [sx0, sz0, t[0], t[1]] as [number, number, number, number]);
  const lineDist = (x: number, z: number, skip: number) => {
    let best = 1e9;
    shotLines.forEach(([ax, az, bx, bz], i) => {
      if (i === skip) return;
      const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
      best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
    });
    return best;
  };
  ARCHERY_MOVING.birds.length = 0; ARCHERY_MOVING.wheels.length = 0;
  targets.forEach(([tx, tz, ty, tr, moving], i) => {
    const gy = g(tx, tz);
    const face = Math.atan2(sx0 - tx, sz0 - tz);
    if (!moving) {
      ps.at(tx, gy, tz, face, 1, () => strawButt(ps, ty, tr, 4100 + i));
      return;
    }
    if (ty > 2) {
      // a wicker bird on a string: a tall gibbet post off to the side, its arm over the target
      let best: [number, number] = [tx + 3, tz], bd = -1;
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2, px = tx + Math.cos(a) * 3.2, pz = tz + Math.sin(a) * 3.2;
        const d = lineDist(px, pz, i) - (pz > tz ? 1.5 : 0); // prefer behind the target
        if (d > bd) { bd = d; best = [px, pz]; }
      }
      const [px, pz] = best;
      const py = g(px, pz), top = gy + ty + 2.4;
      W.limb(px, py - 0.4, pz, px, top + 0.3, pz, 0.14, 0.11, 6, { color: C.timber, colorTop: C.timberLight });
      W.limb(px, top, pz, tx, top, tz, 0.08, 0.07, 5, { color: C.timberLight });
      W.limb(px, top - 1.0, pz, lerp(px, tx, 0.4), top, lerp(pz, tz, 0.4), 0.05, 0.05, 4, { color: C.timber });
      W.cyl(0.12, 0.12, 0.2, 6, [tx, top - 0.18, tz], { color: C.iron });
      for (const s of [-1, 1]) W.limb(px, py - 0.2, pz, px + s * 0.8, py - 0.3, pz + 0.6, 0.06, 0.05, 4, { color: C.timber });
      ps.cyl(px, py + (top - py) / 2, pz, 0.16, (top - py) / 2);
      ps.leaf.box(0.5, 0.3, 0.03, [px, top + 0.15, pz, 0, 0, 0], { color: FLAG_COLS[i % FLAG_COLS.length], sway: [0.2, 0.7] });
      ARCHERY_MOVING.birds.push({ target: [tx, gy + ty, tz], post: [px, pz], pivot: [tx, top - 0.3, tz] });
    } else {
      // a hay wheel chute: two log guides running down the slope past the target, a cradle at the top, a bumper at the foot
      const up = 8, down = 6;
      let ux = 0, uz = -1; // uphill is roughly north here; follow the land
      const gx = g(tx + 1, tz) - g(tx - 1, tz), gz = g(tx, tz + 1) - g(tx, tz - 1);
      const gl = Math.hypot(gx, gz); if (gl > 0.05) { ux = gx / gl; uz = gz / gl; }
      const ax = tx + ux * up, az = tz + uz * up, bx = tx - ux * down, bz = tz - uz * down;
      const nx = -uz, nz = ux;
      for (const s of [-1, 1]) {
        const ox = nx * s * 0.75, oz = nz * s * 0.75;
        for (let k = 0; k < 4; k++) {
          const t0 = k / 4, t1 = (k + 1) / 4;
          const x0 = lerp(ax, bx, t0) + ox, z0 = lerp(az, bz, t0) + oz, x1 = lerp(ax, bx, t1) + ox, z1 = lerp(az, bz, t1) + oz;
          W.limb(x0, g(x0, z0) + 0.18, z0, x1, g(x1, z1) + 0.18, z1, 0.13, 0.13, 5, { color: 0x6b4e34 });
        }
        for (let k = 0; k <= 4; k++) { const t = k / 4, x = lerp(ax, bx, t) + ox * 1.2, z = lerp(az, bz, t) + oz * 1.2; W.limb(x, g(x, z) - 0.3, z, x, g(x, z) + 0.35, z, 0.05, 0.05, 4, { color: C.timber }); }
      }
      // the cradle at the top with a spare wheel leaning on it
      const cy = g(ax, az);
      for (const s of [-1, 1]) W.limb(ax + nx * s * 1.0, cy - 0.3, az + nz * s * 1.0, ax + nx * s * 1.0, cy + 2.0, az + nz * s * 1.0, 0.09, 0.08, 5, { color: C.timber });
      W.limb(ax - nx, cy + 1.9, az - nz, ax + nx, cy + 1.9, az + nz, 0.07, 0.07, 4, { color: C.timberLight });
      ps.at(ax + ux * 1.2 + nx * 1.6, g(ax + ux * 1.2 + nx * 1.6, az + uz * 1.2 + nz * 1.6), az + uz * 1.2 + nz * 1.6, Math.atan2(ux, uz), 1, () => {
        W.cyl(0.9, 0.9, 0.5, 12, [-0.25, 0.92, 0, 0, 0, -Math.PI / 2 + 0.25], { color: 0xc49a48, colorTop: 0xe6c768, flat: true });
        W.cyl(0.6, 0.6, 0.52, 12, [-0.26, 0.92, 0, 0, 0, -Math.PI / 2 + 0.25], { color: C.cloth, flat: true });
      });
      // the bumper: straw bales at the foot
      ps.at(bx, g(bx, bz), bz, Math.atan2(nx, nz), 1, () => { hayBale(ps, -0.55, 0, 0, Math.PI / 2); hayBale(ps, 0.55, 0, 0, Math.PI / 2); });
      ARCHERY_MOVING.wheels.push({ target: [tx, gy + ty, tz], top: [ax, az], bottom: [bx, bz] });
    }
  });

  // the shooting line: a chalked kerb, bow racks and a rail
  const lz = sz0 - 1.6;
  for (let x = 65; x < 85; x += 0.9) W.box(0.85, 0.06, 0.16, [x, g(x, lz) + 0.02, lz], { color: 0xf2ead8 });
  for (const x of [64, 86]) {
    ps.at(x, g(x, lz + 0.8), lz + 0.8, 0, 1, () => {
      for (const side of [-1, 1]) {
        W.limb(side * 0.72, -0.25, 0, side * 0.72, 1.42, 0, 0.10, 0.075, 5, { color: C.timber, colorTop: C.timberLight });
      }
      W.box(1.66, 0.14, 0.16, [0, 1.22, 0], { color: C.plankLight });
      W.box(1.56, 0.14, 0.27, [0, 0.12, 0.10], { color: C.timber });
      // Three strung staves rest heel-first on the rail. The horn tips fan out
      // while their grips bear against the upper crosspiece.
      for (let k = 0; k < 3; k++) {
        const x = -0.49 + k * 0.43, lean = (k - 1) * 0.10;
        W.sweep([[x, 0.18, 0.18, 0.024], [x + 0.18, 0.48, 0.17, 0.043],
          [x + 0.30, 1.05, 0.14, 0.054], [x + 0.29 + lean, 1.38, 0.13, 0.042],
          [x + 0.14 + lean, 1.84, 0.10, 0.032], [x + lean, 2.02, 0.08, 0.018]],
          5, { color: 0x875635, colorTop: 0xd5a25a });
        W.limb(x, 0.18, 0.18, x + lean, 2.02, 0.08, 0.014, 0.014, 3, { color: 0xf3dfae });
      }
      basket(ps, 0, 0.5, 0, 0.9);
      for (let k = 0; k < 6; k++) W.limb(-0.08 + k * 0.03, 0.2, 0.5, -0.1 + k * 0.05, 0.8, 0.55, 0.01, 0.01, 3, { color: 0xe8d6a8 });
      ps.box(0, 0.7, 0, 0.8, 0.7, 0.2);
    });
  }
  // pennant poles down both sides of the green and bunting across the line
  const poles: [number, number][] = [[60, -18], [60, -30], [58, -44], [88.5, -19], [92, -32], [95.5, -46]];
  poles.forEach(([x, z], i) => pennant(ps, x, g(x, z), z, 4.6, FLAG_COLS[i % FLAG_COLS.length], i < 3 ? Math.PI : 0));
  bunting(ps, [60, g(60, -18) + 4.3, -18], [88.5, g(88.5, -19) + 4.3, -19], 4201, 1.0);
  bunting(ps, [60, g(60, -18) + 4.3, -18], [60, g(60, -30) + 4.3, -30], 4202, 0.5);
  bunting(ps, [88.5, g(88.5, -19) + 4.3, -19], [92, g(92, -32) + 4.3, -32], 4203, 0.5);
  // the scorer's hut, with a chalk board and a bench
  ps.at(56.5, seat(g, 56.5, -13, 2.4), -13, Math.PI / 2 + 0.25, 1, () => {
    const S = ps.stone;
    S.box(3.0, 0.3, 2.4, [0, 0.0, 0], { color: C.stoneDark, colorTop: C.stone, lumpy: 0.04 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) W.limb(sx * 1.3, 0, sz * 1.0, sx * 1.3, sz > 0 ? 2.3 : 2.7, sz * 1.0, 0.08, 0.07, 4, { color: C.timber });
    W.box(2.8, 1.9, 0.1, [0, 1.15, -1.0], { color: C.plank, colorTop: C.plankLight });
    for (const s of [-1, 1]) W.box(0.1, 1.2, 2.0, [s * 1.3, 0.75, 0], { color: C.plank });
    W.box(3.4, 0.1, 2.9, [0, 2.6, 0, -0.18, 0, 0], { color: 0x8a5a2a, colorTop: C.thatch });
    for (let i = 0; i < 8; i++) W.box(0.45, 0.06, 0.5, [-1.5 + i * 0.43, 2.48, 1.5, 0.4, 0, 0], { color: i % 2 ? C.cloth : 0xf2ead8 });
    W.box(1.6, 1.0, 0.06, [0, 1.6, -0.92], { color: 0x2f3a30 }); // the chalk board
    for (let k = 0; k < 4; k++) W.box(0.9 - k * 0.12, 0.04, 0.02, [-0.2, 1.9 - k * 0.2, -0.88], { color: 0xe8e8e0 });
    W.box(2.4, 0.08, 0.6, [0, 0.95, 0.65], { color: C.plankLight }); // counter
    ps.box(0, 1.3, -0.2, 1.4, 1.3, 1.0);
    ps.at(0.2, 0.15, 2.3, Math.PI, 1, () => benchSeat(ps, 0, 0, 0, 0, 'archery_scorer'));
    ps.spot('archery:scorer', 0, 0.15, 0.4, 0);
  });
  // a target cart with spare boss and arrows by the hut
  ps.at(55, g(55, -21.5), -21.5, 0.4, 1, () => { crate(ps, 0, 0, 0, 0.7, 0.2); crate(ps, 0.8, 0.1, 0, 0.55, 0.6); barrel(ps, -0.9, 0.2); });
  void r;
}

// ------------------------------------------------------------------ the Boar Run
export function buildBoarRun(ps: PropSet, H: Heights): void {
  const g: Ground = (x, z) => H.h(x, z);
  const r = mulberry32(5050);
  const W = ps.wood;
  const c = COURSES_AT.boarrun!;
  const gates = c.gates;
  const n = gates.length;
  const dirAt = (i: number): [number, number] => {
    const p = gates[(i - 1 + n) % n], q = gates[(i + 1) % n];
    const l = Math.hypot(q.x - p.x, q.z - p.z);
    return [(q.x - p.x) / l, (q.z - p.z) / l];
  };
  // pennant poles flanking every gate
  gates.forEach((q, i) => {
    const [dx, dz] = dirAt(i);
    const nx = -dz, nz = dx;
    for (const s of [-1, 1]) {
      const [x, z] = aside(q.x + nx * s * (q.r + 0.6), q.z + nz * s * (q.r + 0.6));   // travel
      pennant(ps, x, g(x, z), z, 3.6, i % 2 ? C.cloth : C.clothGold, Math.atan2(nx * s, nz * s) - Math.PI / 2);
    }
  });
  // the start arch, astride the line behind the start and behind the lens of a rider at the mark,
  // so the run opens on the first gates and not on its crossbeam (CRITIC-R1 D10)
  {
    const [sx0, sz0, f] = c.start;
    const dx = Math.sin(f), dz = Math.cos(f);
    const ax = sx0 - dx * 9, az = sz0 - dz * 9;
    const nx = -dz, nz = dx;
    const half = 3.0;
    ps.at(ax, g(ax, az), az, Math.atan2(nx, nz) - Math.PI / 2, 1, () => {
      // local x across the line
      for (const s of [-1, 1]) {
        W.limb(s * half, -0.4, 0, s * half, 4.6, 0, 0.22, 0.18, 6, { color: C.timber, colorTop: C.timberLight });
        ps.leaf.ico(0.6, 1, [s * half, 4.7, 0], { color: GREENS[1][0], colorTop: GREENS[1][1], lumpy: 0.08 });
        ps.cyl(s * half, 2.2, 0, 0.25, 2.4);
      }
      W.box(half * 2 + 0.8, 0.3, 0.3, [0, 4.3, 0], { color: C.timber });
      W.box(half * 1.6, 0.8, 0.08, [0, 3.65, 0.1], { color: C.clothGold, colorTop: 0xf3cf68 });
      // a carved boar's head over the middle
      const oak = { color: 0x63402e, colorTop: 0xa4784e, flat: true };
      W.ico(0.76, 1, [0, 4.86, 0.03, 0, 0, 0, 1.14, 0.82, 0.88], oak);
      W.sweep([[0, 4.88, 0.28, 0.52], [0, 4.72, 0.65, 0.41], [0, 4.70, 1.0, 0.29]],
        7, { color: 0x754d34, colorTop: 0xa77b55 });
      for (const side of [-1, 1]) {
        W.cone(0.25, 0.60, 4, [side * 0.46, 5.18, -0.05, -0.22, 0.58, -side * 0.43], oak);
        W.sweep([[side * 0.31, 4.62, 0.64, 0.145], [side * 0.53, 4.55, 0.76, 0.125],
          [side * 0.72, 4.67, 0.78, 0.086], [side * 0.77, 4.88, 0.73, 0.015]],
          5, { color: 0xbd9158, colorTop: 0xf3d79e });
      }
      bunting(ps, [-half, 4.1, 0.05], [half, 4.1, 0.05], 5101, 0.5);
    });
  }
  // obstacles across the legs: low walls to jump and hedges to burst through
  const across = (i: number, t: number, w: number, kind: 'wall' | 'hedge') => {
    const p = gates[i], q = gates[(i + 1) % n];
    const x = lerp(p.x, q.x, t), z = lerp(p.z, q.z, t);
    const l = Math.hypot(q.x - p.x, q.z - p.z);
    const nx = -(q.z - p.z) / l, nz = (q.x - p.x) / l;
    if (kind === 'wall') {
      lowWall(ps, x - nx * w, z - nz * w, x + nx * w, z + nz * w, g, 0.85, 5200 + i);
    } else {
      // the leafy burst-through: no collider in the gap; solid hedge either side
      hedge(ps, x - nx * w, z - nz * w, x + nx * w, z + nz * w, g, 1.4, 5300 + i, false, 0.3);
      hedge(ps, x - nx * (w + 5), z - nz * (w + 5), x - nx * (w + 0.4), z - nz * (w + 0.4), g, 1.6, 5400 + i, true, 0.2);
      hedge(ps, x + nx * (w + 0.4), z + nz * (w + 0.4), x + nx * (w + 5), z + nz * (w + 5), g, 1.6, 5500 + i, true, 0.2);
    }
  };
  across(0, 0.5, 4.2, 'wall');
  across(1, 0.5, 3.6, 'hedge');
  across(3, 0.5, 4.2, 'wall');
  across(4, 0.5, 3.6, 'hedge');
  across(5, 0.45, 4.2, 'wall');
  across(7, 0.5, 3.6, 'hedge');
  across(8, 0.5, 4.2, 'wall');
  // hay ricks inside the far bend (leaving the coffer's nook clear) and round the paddock
  const ricks: [number, number, number][] = [[47.5, 162.5, 1], [41, 157, 0.85], [46, 155, 0.8], [38, 151, 0.9], [-4, 172, 0.9], [20, 186, 0.8]];
  ricks.forEach(([x, z, s], i) => hayRick(ps, x, g(x, z), z, s, 5600 + i));
  hayBale(ps, 24, 166, g(24, 166) - 0.05, 0.4); // a bale to jump from (there is a dewdrop over it)
  hayBale(ps, 25.3, 166.6, g(25.3, 166.6) - 0.05, 1.2);
  // the lap board and a bench for the watching drovers
  ps.at(-1.5, g(-1.5, 99), 99, 0.6, 1, () => {
    for (const s of [-1, 1]) W.limb(s * 0.8, -0.3, 0, s * 0.8, 2.3, 0, 0.07, 0.06, 4, { color: C.timber });
    W.box(1.9, 1.1, 0.08, [0, 1.6, 0], { color: 0x2f3a30 });
    for (let k = 0; k < 3; k++) W.box(1.2, 0.05, 0.02, [0, 1.85 - k * 0.25, 0.05], { color: 0xe8e8e0 });
    W.box(2.1, 0.1, 0.2, [0, 2.2, 0], { color: C.timber });
    ps.box(0, 1.1, 0, 1.0, 1.2, 0.15);
  });
  benchSeat(ps, 1.5, g(1.5, 96.5), 96.5, 0.6, 'boarrun_bench');
  // a fenced pen by the start where the loaner boar waits
  fence(ps, -8, 108, -8, 116, g);
  fence(ps, -8, 116, -1.5, 118.5, g);
  ps.at(-4.5, g(-4.5, 111), 111, 0.2, 1, () => { W.box(1.6, 0.5, 0.6, [0, 0.25, 0], { color: C.plank }); ps.box(0, 0.25, 0, 0.8, 0.25, 0.3); });
  void r;
}

// ------------------------------------------------------------------ the meadow and the quarry road
export function buildMeadowDressing(ps: PropSet, H: Heights): void {
  const g: Ground = (x, z) => H.h(x, z);
  const put = (x: number, z: number, ry: number, fn: () => void, sink = 0, rad = 0) => ps.at(x, (rad ? seat(g, x, z, rad) : g(x, z)) - sink, z, ry, 1, fn);
  const yaw = (dx: number, dz: number) => Math.atan2(dx, dz);
  const r = mulberry32(6060);
  // signposts at the junctions
  for (const id of ['east_quarry', 'mill_lane', 'south_fork', 'north_fork', 'ford']) { const p = postById(id); put(p.x, p.z, 0, () => forkPost(ps, id)); }
  // Paired edge stones mark each side of the meadow landing. The lower
  // stones slope into the water and leave the middle of the ford open.
  for (const [x, z, width, depth, height, turn] of [
    [82,120.25,0.64,0.43,1.03,-0.52], [83.2,121.1,0.60,0.37,0.63,-0.76],
    [86.5,114.5,0.63,0.42,1.03,-0.60], [87.9,114.65,0.57,0.39,0.73,-0.83],
  ]) {
    put(x, z, turn, () => ps.stone.loft([
      [-0.72,width*0.84,depth*0.90,0,0], [0.04,width,depth,0,0],
      [height*0.78,width*0.91,depth*0.86,0.04,0], [height,width*0.65,depth*0.63,0.09,0.03],
    ], 6, {color:0x454e49,colorTop:0xa49e83,plain:true,flat:true}));
  }
  // farm things
  put(64, 15, 2.6, () => hayCart(ps, 605), 0.05, 1.4);
  put(26, 69, 0.3, () => beehives(ps, 3, 606), 0.05, 1.5);
  put(52, 79, -0.5, () => scarecrow(ps, 607));
  put(142.5, 9.5, 0.1, () => washingLine(ps, 608), 0.05);
  put(16, -84, 1.1, () => toppledCart(ps, 609), 0.1, 1.6);
  put(-2, 62, 0.4, () => birdTable(ps, 610));
  put(88, 17, -0.2, () => trough(ps, 'meadow_trough'), 0.05, 1.1);
  put(16.5, 89, 0.2, () => milestone(ps, 611));
  // a picnic left on the hill above the lane
  put(43, 70, 0.7, () => {
    ps.leaf.box(1.8, 0.03, 1.4, [0, 0.03, 0], { color: 0xe8e0d0, flat: true });
    for (let i = 0; i < 4; i++) ps.leaf.box(1.8, 0.035, 0.12, [0, 0.035, -0.5 + i * 0.33], { color: C.cloth, flat: true });
    basket(ps, 0.4, 0.2, 0.02, 1.0);
    for (let i = 0; i < 3; i++) ps.leaf.ico(0.1, 0, [-0.4 + i * 0.2, 0.12, -0.2], { color: [0xd8344a, 0x6fae3e, 0xd8344a][i] });
    ps.wood.lathe([[0, 0], [0.09, 0], [0.1, 0.2], [0.05, 0.3], [0, 0.3]], 7, [-0.5, 0.03, 0.3], { color: 0x6aa04a });
    ps.spot('seat:meadow_picnic', 0, 0.05, 0.6, Math.PI);
  });
  // a fishing jetty off the mill pond's west bank
  {
    const x0 = 97.5, z0 = 33;
    put(x0, z0, Math.PI / 2 - 0.1, () => fishingJetty(ps, 5.5, MILLPOND_Y + 0.55 - g(x0, z0), (z) => g(x0 + z, z0) - g(x0, z0) - 0.4, 'millpond_jetty'));
  }
  // the old hedge line that dead-ends by the quarry fence (a coffer hides at its end)
  hedge(ps, 128, -21, 143.4, -30.8, g, 1.7, 612, true, 0.25);
  fence(ps, 150, -38, 158, -24, g);
  // a field wall with a stile along the north road
  stoneWall(ps, 22, -54, 24, -72, g, r, 1.1);
  stoneWall(ps, 24, -75, 26, -92, g, r, 1.1);
  put(24, -73.5, yaw(2, -18) + Math.PI / 2, () => {
    for (let i = 0; i < 3; i++) ps.wood.box(0.9, 0.08, 0.3, [0, 0.35 + i * 0.35, (i - 1) * 0.3], { color: C.plankLight });
    for (const s of [-1, 1]) ps.wood.limb(s * 0.5, -0.2, 0, s * 0.5, 1.6, 0, 0.06, 0.05, 4, { color: C.timber });
  });
  // a lantern post by the mill lane's end and a little cairn of field stones
  put(126.5, 16.5, 0.3, () => lanternPost(ps, 2.6, 613));
  put(108, -20, 0, () => cairn(ps, 0, 0, 0, 1.3, 614));
  put(70, 97, 0.2, () => { leafBall(ps, 0, 0.6, 0, 1.1, GREENS[2], 615, 0.7); flowers(ps, 1.2, 0, 0.4, 616, 6); }, 0.1);
}

export function buildQuarryRoadDressing(ps: PropSet, H: Heights): void {
  const g: Ground = (x, z) => H.h(x, z);
  const put = (x: number, z: number, ry: number, fn: () => void, sink = 0, rad = 0) => ps.at(x, (rad ? seat(g, x, z, rad) : g(x, z)) - sink, z, ry, 1, fn);
  const yaw = (dx: number, dz: number) => Math.atan2(dx, dz);
  const r = mulberry32(7070);
  put(124, -74, 0.2, () => derrick(ps), 0.1);
  put(119, -71, 0.4, () => blockStack(ps, 701), 0.1, 1.9);
  put(97, -56, 1.2, () => blockStack(ps, 702), 0.1, 1.9);
  put(97.5, -74, -0.4, () => {
    // the quarrymen's tea hut: a lean-to with a brazier-kettle and a bench
    const W = ps.wood;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) W.limb(sx * 1.4, -0.3, sz * 1.0, sx * 1.4, sz > 0 ? 2.1 : 2.6, sz * 1.0, 0.08, 0.07, 4, { color: C.timber });
    W.box(3.2, 0.1, 2.6, [0, 2.4, 0, 0.2, 0, 0], { color: 0x6a6f74, colorTop: 0x8a8f94 });
    W.box(2.8, 1.6, 0.08, [0, 0.9, -1.0], { color: C.plank });
    benchSeat(ps, 0, 0, -0.5, 0, 'quarry_tea');
    W.lathe([[0, 0], [0.2, 0], [0.24, 0.22], [0.12, 0.34], [0, 0.34]], 8, [1.0, 0.6, 0.6], { color: 0x2d2f35, flat: true });
    W.box(0.6, 0.6, 0.6, [1.0, 0.3, 0.6], { color: C.stoneDark });
    ps.box(0, 1.2, -0.9, 1.5, 1.2, 0.2);
  }, 0.1, 1.6);
  put(106, -84, 0.3, () => {
    // a stone-cart, wheels chocked, a load of setts
    const W = ps.wood;
    W.box(2.2, 0.14, 1.4, [0, 0.75, 0], { color: C.timberLight });
    for (const s of [-1, 1]) W.cyl(0.5, 0.5, 0.12, 10, [0, 0.5, s * 0.76, Math.PI / 2, 0, 0], { color: C.timber, flat: true });
    for (let i = 0; i < 8; i++) ps.stone.box(0.4, 0.3, 0.4, [-0.75 + (i % 4) * 0.5, 0.97 + Math.floor(i / 4) * 0.3, -0.25 + (i % 2) * 0.5], { color: 0xa8a290, colorTop: 0xc8c2ae, flat: true });
    for (const s of [-1, 1]) W.limb(1.1, 0.7, s * 0.4, 2.5, 0.25, s * 0.35, 0.05, 0.04, 4, { color: C.timber });
    ps.box(0, 0.8, 0, 1.2, 0.8, 0.8);
  }, 0.05, 1.3);
  put(115, -56, 0.2, () => milestone(ps, 703));
  put(106, -47, -0.3, () => cairn(ps, 0, 0, 0, 1.6, 704));
  put(115.5, -47, 0.1, () => {
    // a broken millstone on its edge and a whetstone
    ps.stone.cyl(1.1, 1.1, 0.35, 12, [0, 1.0, 0, Math.PI / 2, 0.3, 0], { color: 0xa8a290, colorTop: 0xc8c2ae, lumpy: 0.03 });
    ps.stone.cyl(0.25, 0.25, 0.37, 8, [0, 1.0, 0, Math.PI / 2, 0.3, 0], { color: 0x5a5850 });
    ps.box(0, 1.0, 0, 1.0, 1.0, 0.3, 0.3);
  }, 0.1);
  put(128, -88, 0.6, () => fingerPost(ps, [yaw(-0.6, 1), yaw(0.6, -0.8)], 705));
  { const p = postById('quarry_ramp'); put(p.x, p.z, 0, () => forkPost(ps, p.id)); }
  put(92, -32, 0.5, () => { crate(ps, 0, 0, 0, 0.7, 0.2); crate(ps, 0.2, 0.1, 0.7, 0.55, 0.6); }, 0.05, 0.6);
  put(99, -16, 0.3, () => { for (let i = 0; i < 3; i++) ps.stone.box(1.2, 0.5, 0.7, [0, 0.25 + i * 0.5, 0, 0, i * 0.2, 0], { color: 0xa8a290, colorTop: 0xc8c2ae, flat: true }); ps.box(0, 0.75, 0, 0.7, 0.75, 0.6); ps.spot('seat:quarry_blocks', 0, 1.5, 0); }, 0.1, 0.8);
  put(111, -62, 1.0, () => { for (let i = 0; i < 5; i++) ps.stone.ico(0.35 + r() * 0.2, 0, [(r() - 0.5) * 1.4, 0.2, (r() - 0.5) * 1.4], { color: 0xa8a290, colorTop: 0xc8c2ae, flat: true }); ps.wood.limb(0, -0.1, 0.8, 0.4, 1.1, 0.9, 0.04, 0.03, 4, { color: C.timberLight }); ps.wood.box(0.12, 0.3, 0.05, [0.42, 1.2, 0.9], { color: 0x9aa0a8 }); });
}
