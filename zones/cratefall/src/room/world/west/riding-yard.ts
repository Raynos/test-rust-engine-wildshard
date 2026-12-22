import * as THREE from 'three';
import { Rng } from '../../core/util.ts';
import type { Game } from '../../../cuts/types.ts';
import type { Geo } from '../../gfx/geo.ts';
import { T } from '../../gfx/textures.ts';
import { Raw, cloth, gableRoof, hayBale, pixelText, trough } from '../props.ts';
import { dynMesh } from './kitA.ts';
import { HORSE_HOME, trackAt } from './kitB.ts';
import type { TrackPt } from './kitB.ts';
import { ASHLAR, BRASS, CHALK, IRON, OAK, OXIDE, SLATE, VERDIGRIS } from './millwork.ts';

type Ground = (x: number, z: number) => number;
const oak = { color: OAK, layer: T.TIMBER, uvScale: 0.52 };
const metal = { color: IRON, layer: T.METAL };
const stone = { color: ASHLAR, layer: T.BRICK, uvScale: 0.4 };
const brass = { color: BRASS, layer: T.BRASS };

/** Heights in the current builder's local frame, independently sampled for every support. */
function footing(game: Game, g: Geo, datum: number): Ground {
  const point = new THREE.Vector3();
  return (x, z) => {
    g.worldPoint(x, 0, z, point);
    return game.terrain.h(point.x, point.z) - datum;
  };
}

function dressedPost(g: Geo, x: number, z: number, base: number, top: number, size: number) {
  const toe = size * 0.9, cap = size * 1.06;
  g.box(size * 1.74, toe + 0.19, size * 1.74, { at: [x, base + (toe - 0.19) / 2, z], ...stone, bevel: 0.035, col: true });
  g.box(size * 1.83, cap - toe + 0.06, size * 1.83, { at: [x, base + (cap + toe) / 2, z], color: 0xbdb39f, layer: T.ROCK, bevel: 0.027 });
  g.box(size, top - base - cap, size, { at: [x, (top + base + cap) / 2, z], ...oak, col: true });
  g.box(size + 0.06, 0.13, size + 0.06, { at: [x, base + cap + 0.12, z], ...metal });
}

function hitchRail(g: Geo, ground: Ground) {
  const z = 2.46, xs = [-1.95, 0.95, 3.20], foot = xs.map(x => ground(x, z));
  xs.forEach((x, i) => {
    dressedPost(g, x, z, foot[i], foot[i] + 1.35, 0.22);
    g.cyl(0.15, 0.19, 0.09, 8, { at: [x, foot[i] + 1.385, z], ...brass });
  });
  for (let i = 1; i < xs.length; i++) {
    for (const h of [0.54, 1.12]) g.beam([xs[i - 1], foot[i - 1] + h, z], [xs[i], foot[i] + h, z], 0.12, 0.16, { ...oak, col: true });
  }
  for (const x of [-1.25, 0.50]) {
    const y = THREE.MathUtils.lerp(foot[0], foot[1], (x - xs[0]) / (xs[1] - xs[0])) + 1.12;
    g.box(0.13, 0.23, 0.18, { at: [x, y, z], ...metal });
    g.torus(0.12, 0.026, 5, 12, { at: [x, y - 0.07, z - 0.115], ...brass });
  }
}

function looseBox(game: Game) {
  const h = HORSE_HOME, datum = game.terrain.h(h.x, h.z), g = game.chunks.solid(h.x, h.z);
  g.at(h.x, datum, h.z, h.yaw, () => {
    const ground = footing(game, g, datum);
    const left = -7.35, right = -2.10, front = -3.35, back = 4.35, middle = (left + right) / 2, yc = 3.26;
    // The long eave opens toward the waiting horse. The two gable-end bays
    // share a level wall plate while their stone shoes follow the hillside.
    for (const z of [front, 0.50, back]) {
      for (const x of [left, right]) {
        dressedPost(g, x, z, ground(x, z), yc, 0.34);
        const sign = x === left ? 1 : -1;
        g.beam([x, yc - 0.93, z], [x + sign * 0.95, yc - 0.08, z], 0.16, 0.20, oak);
      }
      g.box(right - left + 0.32, 0.26, 0.28, { at: [middle, yc - 0.10, z], ...oak });
      g.beam([middle, yc - 0.01, z], [middle, yc + 1.57, z], 0.19, 0.22, oak);
      for (const x of [left, right]) g.beam([x, yc - 0.05, z], [middle, yc + 1.57, z], 0.18, 0.22, oak);
    }
    for (const x of [left, right]) g.box(0.29, 0.24, back - front + 0.5, { at: [x, yc - 0.09, 0.50], ...oak });
    g.at(middle, yc, 0.50, 0, () => gableRoof(g, right - left, back - front, 1.65, { color: 0x9a6c50, trim: OAK, tiles: true, ov: 0.53, ovG: 0.55 }));
    const roofRun = (right - left) / 2 + 0.53, pitch = 1.65 / ((right - left) / 2);
    for (const side of [-1, 1]) {
      g.colBox(roofRun * Math.hypot(1, pitch), 0.14, back - front + 1.1, { at: [middle + side * roofRun / 2, yc + 1.65 - pitch * roofRun / 2 - 0.05, 0.50], rot: [0, 0, -side * Math.atan(pitch)] });
    }
    // The hayloft occupies the approach bay. Its louvres follow the gable slope.
    g.box(right - left - 0.15, 0.19, 2.25, { at: [middle, yc - 0.06, front + 1.04], ...oak });
    for (let i = 0; i < 5; i++) {
      const dy = 0.18 + i * 0.25, width = (right - left) * (1 - dy / 1.65) - 0.30;
      g.box(width, 0.19, 0.15, { at: [middle, yc + dy, front + 0.05], rot: [-0.25, 0, 0], color: 0x88705a, layer: T.TIMBER });
    }
    const bed = new THREE.Vector3();
    for (const x of [left + 1.3, right - 1.3]) for (const z of [front + 1.0, 0.46, back - 1.0]) {
      g.worldPoint(x, 0, z, bed);
      game.terrain.stories.stamp(bed.x, bed.z, 2.24, { wear: 1, litter: 0.28 }, 81);
    }
    // The back and uphill side form the windbreak. Short boards take up the
    // changing grade, so no daylight shows beneath the rails.
    for (let i = 0; i < 18; i++) {
      const z = front + (i + 0.5) * (back - front) / 18, y = ground(left, z) - 0.10;
      g.box(0.18, 2.35 - y, (back - front) / 18 - 0.012, { at: [left, (2.35 + y) / 2, z], color: i % 5 === 0 ? 0x756150 : OAK, layer: T.TIMBER });
    }
    g.colBox(0.22, 2.8, back - front, { at: [left, 1.22, 0.50] });
    for (let i = 0; i < 12; i++) {
      const x = left + (i + 0.5) * (right - left) / 12, y = ground(x, back) - 0.12;
      g.box((right - left) / 12 - 0.012, 1.95 - y, 0.19, { at: [x, (1.95 + y) / 2, back], ...oak });
    }
    g.colBox(right - left, 2.25, 0.21, { at: [middle, 1.0, back] });
    g.box(right - left, 0.15, 0.25, { at: [middle, 1.92, back], ...oak });
    // Feed in the closed bay and bridles hanging on pegs beside the rack.
    for (const x of [left + 1.0, left + 2.15]) g.at(x, ground(x, back - 1.0) - 0.035, back - 1.0, 0.06, () => hayBale(g));
    g.box(0.18, 0.24, 2.2, { at: [left + 0.12, 1.96, -1.18], ...oak });
    for (const z of [-1.78, -1.08, -0.50]) {
      g.box(0.37, 0.07, 0.07, { at: [left + 0.33, 2.02, z], ...brass });
      g.torus(0.22, 0.031, 5, 16, { at: [left + 0.41, 1.66, z], rot: [0, Math.PI / 2, 0], scale: [0.63, 1.55, 1], color: 0x704a34, layer: T.TIMBER });
    }
    // Rules face the approach from the gable, leaving the horse and lane visible.
    g.at(middle, 1.73, front - 0.18, Math.PI, () => {
      g.box(3.68, 1.27, 0.14, { color: VERDIGRIS, layer: T.TIMBER });
      for (const dx of [-1.70, 1.70]) g.box(0.13, 1.60, 0.20, { at: [dx, 0.14, -0.10], ...oak });
      for (const dy of [-0.60, 0.61]) g.box(3.83, 0.11, 0.20, { at: [0, dy, 0], ...oak });
      ['LAKE CIRCUIT', '12 RINGS - ONE LAP', 'MISS ADDS 3S', 'RIDE THROUGH THE ARCH'].forEach((line, i) => {
        g.at(0, 0.41 - i * 0.269, 0.084, 0, () => pixelText(g, line, i === 0 ? 0.058 : 0.041, { color: CHALK }));
      });
      for (const dx of [-1.70, 1.70]) g.beam([dx, 0.65, -0.08], [dx, yc - 1.73, -0.08], 0.09, 0.10, metal);
    });
    hitchRail(g, ground);
    g.at(-0.15, ground(-0.15, 3.30) - 0.05, 3.30, 0, () => trough(g, 2.1));
  });
}

function startGate(game: Game, p: TrackPt) {
  const datum = game.terrain.h(p.x, p.z), yaw = Math.atan2(p.dx, p.dz);
  const g = game.chunks.solid(p.x, p.z), lg = game.chunks.leaf(p.x, p.z);
  g.at(p.x, datum, p.z, yaw, () => {
    const ground = footing(game, g, datum), half = 4.50, plate = 4.85;
    for (const side of [-1, 1]) {
      const x = side * half;
      for (const z of [-0.50, 0.50]) {
        dressedPost(g, x, z, ground(x, z), plate, 0.48);
        g.beam([x, plate - 1.39, z], [x - side * 1.34, plate - 0.19, z], 0.21, 0.24, oak);
        g.box(0.54, 0.15, 0.54, { at: [x, plate - 1.4, z], ...metal });
      }
      g.box(0.17, 2.06, 0.45, { at: [x - side * 0.26, 2.87, 0], color: OXIDE, layer: T.TIMBER });
    }
    for (const z of [-0.50, 0.50]) g.box(9.85, 0.38, 0.36, { at: [0, plate - 0.12, z], ...oak });
    const board = plate - 0.78;
    for (const x of [-2.35, 2.35]) {
      g.box(0.18, 0.20, 1.29, { at: [x, plate - 0.1, 0], ...oak });
      g.box(0.085, 0.46, 0.11, { at: [x, plate - 0.25, 0], ...metal });
    }
    g.box(5.37, 0.82, 0.18, { at: [0, board, 0], color: VERDIGRIS, layer: T.TIMBER, bevel: 0.048 });
    for (const x of [-2.48, 2.48]) g.box(0.13, 0.91, 0.24, { at: [x, board, 0], ...brass });
    for (const z of [-0.107, 0.107]) g.at(0, board, z, z < 0 ? Math.PI : 0, () => pixelText(g, z < 0 ? 'RIDING COURSE' : 'FINISH', 0.088, { color: CHALK }));
    g.at(0, plate + 0.17, 0, Math.PI / 2, () => gableRoof(g, 1.4, 9.8, 0.56, { color: SLATE, trim: OAK, tiles: true, ov: 0.32, ovG: 0.31 }));
    for (let i = -4; i < 4; i++) {
      const x = i + 0.5;
      g.box(0.975, 0.12, 0.45, { at: [x, ground(x, 0) + 0.027, 0], rot: [0, 0, Math.atan(ground(x + 0.5, 0) - ground(x - 0.5, 0))], color: i % 2 ? ASHLAR : SLATE, layer: T.ROCK, bevel: 0.018 });
    }
    for (const side of [-1, 1]) {
      const x = side * 4.51;
      g.cyl(0.035, 0.065, 1.52, 8, { at: [x, 5.99, 0], ...metal });
      lg.at(p.x + Math.cos(yaw) * x, datum + 6.70, p.z - Math.sin(yaw) * x, yaw + (side < 0 ? Math.PI : 0), () => cloth(lg, 1.14, 0.53, side < 0 ? OXIDE : VERDIGRIS, 'flag', 0.32, CHALK));
    }
  });
}

export function buildFirstGate(game: Game, g: Geo, datum: number, cy: number, radius: number) {
  const ground = footing(game, g, datum);
  for (const side of [-1, 1]) {
    const x = side * (radius + 0.66), base = ground(x, 0);
    dressedPost(g, x, 0, base, cy + 0.33, 0.39);
    g.box(0.75, 0.24, 0.73, { at: [x, cy + 0.34, 0], ...stone, bevel: 0.028 });
    g.beam([x, cy - 0.57, 0], [side * (radius + 0.12), cy, 0], 0.13, 0.18, metal);
    g.beam([x, cy + 0.05, 0], [side * (radius + 0.12), cy + 0.05, 0], 0.13, 0.18, brass);
    g.at(x, cy - 0.30, -0.245, Math.PI, () => {
      g.box(0.43, 0.56, 0.06, { ...metal });
      g.at(0, 0, 0.043, 0, () => pixelText(g, '1', 0.073, { color: CHALK }));
    });
  }
  // A bell cote shares the lake-side pier. Its outer sill and post stand off
  // the running line, leaving the checkpoint plane open to a galloping rider.
  const inner = radius + 0.66, outer = inner + 2.12, centre = (inner + outer) / 2, top = cy + 2.10;
  for (const x of [inner, outer]) {
    const base = ground(x, 0);
    if (x === outer) dressedPost(g, x, 0, base, top, 0.34);
    else g.box(0.34, top - cy - 0.40, 0.34, { at: [x, (top + cy + 0.40) / 2, 0], ...oak });
    g.beam([x, top - 0.80, 0], [centre, top - 0.10, 0], 0.13, 0.18, oak);
  }
  g.box(outer - inner + 0.63, 0.22, 0.39, { at: [centre, top, 0], ...oak });
  g.at(centre, top + 0.13, 0, 0, () => gableRoof(g, 2.76, 1.18, 0.79, { color: SLATE, trim: OAK, ov: 0.19, ovG: 0.17, tiles: true }));
  g.box(0.96, 0.15, 0.22, { at: [centre, top - 0.17, 0], ...metal });
  for (const side of [-1, 1]) g.box(0.12, 0.40, 0.18, { at: [centre + side * 0.38, top - 0.32, 0], ...metal });

}

/** The beam bearings are fixed. A registered first-ring pass swings the yoke about its axle. */
export function lapBell(game: Game, gate: { x: number; y: number; z: number; dx: number; dz: number }, radius: number) {
  const centre = radius + 0.66 + 1.06;
  const bell = dynMesh(g => {
    g.cyl(0.078, 0.078, 0.97, 12, { rot: [0, 0, Math.PI / 2], ...brass });
    g.box(0.60, 0.18, 0.18, { at: [0, -0.04, 0], ...oak });
    g.lathe([[0.02, -0.09], [0.17, -0.14], [0.27, -0.24], [0.31, -0.54], [0.40, -0.75], [0.49, -0.85], [0.49, -0.91], [0.41, -0.90], [0.30, -0.69], [0.16, -0.25]], 24, { ...brass });
    g.cyl(0.042, 0.042, 0.63, 8, { at: [0, -0.52, 0], ...metal });
    g.sphere(0.13, 10, 8, { at: [0, -0.87, 0], ...metal });
  });
  bell.position.set(gate.x + gate.dz * centre, gate.y + 1.65, gate.z - gate.dx * centre);
  bell.rotation.order = 'YXZ'; bell.rotation.y = Math.atan2(gate.dx, gate.dz);
  game.scene.add(bell);
  return bell;
}

function shoreFence(game: Game) {
  // The lake-side rail starts beyond the mount exit. Stone sockets and diagonal
  // stays follow the actual bank. A break at the first gate preserves shore access.
  for (const sequence of [[17, 20, 23, 26, 29], [36, 39, 42]]) {
    let previous: [number, number, number] | undefined;
    for (const s of sequence) {
      const p = trackAt(s), off = 4.48, x = p.x + p.dz * off, z = p.z - p.dx * off, y = game.terrain.h(x, z), g = game.chunks.solid(x, z);
      dressedPost(g, x, z, y, y + 1.25, 0.22);
      if (previous) {
        const [px, py, pz] = previous;
        for (const h of [0.56, 1.06]) g.beam([px, py + h, pz], [x, y + h, z], 0.14, 0.12, { ...oak, col: true });
        if (s === 20 || s === 39) g.beam([px, py + 0.4, pz], [x, y + 1.0, z], 0.11, 0.10, oak);
      }
      previous = [x, y, z];
    }
  }
}

function hoofWear(game: Game) {
  const rng = new Rng(8719), h = HORSE_HOME;
  const points: Array<[number, number, number]> = [];
  // A short path leaves the hitch and joins the course. Feather the edges into
  // the existing terrain and road, sampling each vertex on the slope.
  const end = trackAt(5);
  for (let i = 0; i <= 12; i++) {
    const u = i / 12, x = THREE.MathUtils.lerp(h.x, end.x, u), z = THREE.MathUtils.lerp(h.z, end.z, u);
    points.push([x, z, 0.05 * u + 0.018]);
    if (i % 2 === 0) game.terrain.stories.stamp(x, z, 1.30, { wear: 0.92 }, 39);
  }
  const g = game.chunks.solid(h.x, h.z), raw = new Raw(g, false).mat(0x9b805e, T.DIRT);
  let prev: number[] | undefined;
  for (let i = 0; i < points.length; i++) {
    const [x, z, lift] = points[i], dir = Math.atan2(end.x - h.x, end.z - h.z);
    const width = (0.18 + Math.sin(Math.PI * i / (points.length - 1)) * 0.84) * rng.range(0.87, 1.11);
    const row = [-1, -0.64, 0, 0.64, 1].map(t => {
      const xx = x + Math.cos(dir) * width * t, zz = z - Math.sin(dir) * width * t;
      return raw.v(xx, game.terrain.h(xx, zz) + (Math.abs(t) === 1 ? -0.04 : lift), zz, 0, 1, 0, xx * 0.55, zz * 0.55, 0.89 + 0.09 * Math.abs(t));
    });
    if (prev) for (let j = 0; j < row.length - 1; j++)raw.quad(prev[j], row[j], row[j + 1], prev[j + 1]);
    prev = row;
  }
  // Paired partial shoe impressions skip stretches of firm ground. The road
  // surface rides 5 cm above terrain; the marks follow its local normals.
  const normal = new THREE.Vector3();
  for (let s = 6; s < 44; s += 1.55) {
    if (rng.chance(0.37)) continue;
    const p = trackAt(s), off = 0.48 * Math.sin(s * 0.24);
    for (const side of [-1, 1]) {
      const f = side * 0.22, lat = off + side * 0.23, x = p.x + p.dx * f + p.dz * lat, z = p.z + p.dz * f - p.dx * lat;
      game.terrain.normal(x, z, normal);
      const stamp = new Raw(game.chunks.solid(x, z), false).mat(0x80684d, T.DIRT);
      let old: number[] | undefined;
      for (let k = 0; k <= 9; k++) {
        const a = (k / 9 - 0.5) * 4.75;
        const pair = [0.73, 1].map(r => {
          const lx = 0.105 * r * Math.sin(a), lz = 0.135 * r * Math.cos(a);
          const xx = x + p.dz * lx + p.dx * lz, zz = z - p.dx * lx + p.dz * lz;
          return stamp.v(xx, game.terrain.h(xx, zz) + 0.067, zz, normal.x, normal.y, normal.z, xx * 0.5, zz * 0.5);
        });
        if (old) stamp.quad(old[0], old[1], pair[1], pair[0]);
        old = pair;
      }
    }
  }
}

// Short sedges survive on the verge in tongues that point along the course.
// The blade roots follow the road's feathered edge, including on the lake bank.
function courseVerge(game: Game) {
  const rng = new Rng(5271);
  for (const side of [-1, 1]) {
    for (let s = 9; s <= 42; s += rng.int(3, 5)) {
      const length = rng.int(5, 9);
      for (let i = 0; i < length; i++) {
        const p = trackAt(s + (i - length / 2) * 0.61);
        const fringe = rng.range(2.65, 3.75) + 0.34 * Math.abs(2 * i / length - 1);
        const x = p.x + side * p.dz * fringe + p.dx * rng.range(-0.28, 0.28);
        const z = p.z - side * p.dx * fringe + p.dz * rng.range(-0.28, 0.28);
        const leaf = game.chunks.leaf(x, z);
        const crown = new Raw(leaf, false);
        leaf.group(() => {
          for (let j = 0; j < 18; j++) {
            const a = rng.range(0, Math.PI * 2), sin = Math.sin(a), cos = Math.cos(a);
            const reach = rng.range(0.08, 0.30), height = rng.range(0.08, 0.29);
            const xx = x + cos * reach * 0.26, zz = z + sin * reach * 0.26;
            const base = game.terrain.h(xx, zz) + (fringe < 3.1 ? 0.038 : -0.015);
            const w = rng.range(0.013, 0.031);
            crown.mat(rng.pick([0x807744, 0x777344, 0xb19a5b, 0x8e854a]), T.FLAT);
            const l = crown.v(xx - sin * w, base, zz + cos * w, cos * 0.4, 0.85, sin * 0.4, 0, 0, 0.63);
            const r = crown.v(xx + sin * w, base, zz - cos * w, cos * 0.4, 0.85, sin * 0.4, 1, 0, 0.72);
            const tip = crown.v(xx + cos * reach, base + height, zz + sin * reach, cos * 0.32, 0.9, sin * 0.32, 0.5, 1, 1, 0.13);
            crown.tri(l, r, tip);
            crown.tri(tip, r, l);
          }
        });
        if (i === 1) {
          const g = game.chunks.solid(x, z);
          g.ico(0.20, 1, { at: [x, game.terrain.h(x, z) + 0.045, z], scale: [1.30, 0.51, 0.86], rot: [0.07, rng.range(0, 3), -0.07], color: 0xb1a48a, layer: T.ROCK, flat: true, lump: 0.31 });
        }
      }
    }
  }
}

export function buildRidingYard(game: Game, start: TrackPt) {
  looseBox(game);
  startGate(game, start);
  shoreFence(game);
  hoofWear(game);
  courseVerge(game);
}
