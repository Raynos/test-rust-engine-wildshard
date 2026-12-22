import { Vector3 } from 'three';
import { Rng } from '../../core/util.ts';
import type { Geo } from '../../gfx/geo.ts';
import { T } from '../../gfx/textures.ts';
import type { Ctx } from '../dressing/kit.ts';
import { ROAD_SAMPLES } from '../layout.ts';
import { Raw, gableRoof, pixelText, toWorld } from '../props.ts';
import { ASHLAR, CHALK, IRON, OAK, SLATE, stoneArch } from './millwork.ts';

type Point = [number, number, number];
const origin = [-157, -35.8] as const, yaw = -2.22;
const timber = { color: OAK, layer: T.TIMBER, uvScale: .50 };
const metal = { color: IRON, layer: T.METAL };
const lime = { color: ASHLAR, layer: T.BRICK, uvScale: .84 };
const dressed = { color: 0xbfb69e, layer: T.FREESTONE, uvScale: .39 };
const grit = [0xa79b80, 0xada187, 0x99907b, 0xb2a58d];

function world(x: number, z: number) { return toWorld(...origin, yaw, x, z); }

/** Keep the original scattered fence outside the pull-in. The adjoining
 * pasture sections retain their positions and the main trail stays open. */
export function crossesCarterBay(x: number, z: number) {
  const dx = x - origin[0], dz = z - origin[1];
  const across = dx * Math.cos(yaw) - dz * Math.sin(yaw);
  const along = dx * Math.sin(yaw) + dz * Math.cos(yaw);
  return across > 2.3 && across < 10.5 && Math.abs(along) < 8.2;
}

function roadbed(c: Ctx) {
  const branch = ROAD_SAMPLES.find(points => points[0][0] === -125 && points.at(-1)?.[0] === -190)!;
  // The paved West Road already owns the first metres through its kerb.
  const route = branch.slice(branch.findIndex(([, z]) => z < -4.8));
  const vertices: number[] = [], normals: number[] = [], indices: number[] = [];
  const normal = new Vector3();
  // Cambered centre and broken outer lips, with two polished wheel hollows.
  const offsets = [-1.66, -1.28, -.96, -.72, -.49, 0, .48, .70, .98, 1.32, 1.71];
  const rise = [-.078, .037, .079, .035, .087, .118, .090, .034, .074, .036, -.078];
  const stones = new Rng(6235);
  let distance = 0;
  for (let i = 0; i < route.length; i++) {
    const [x, z] = route[i], prev = route[Math.max(0, i - 1)], next = route[Math.min(route.length - 1, i + 1)];
    const dx = next[0] - prev[0], dz = next[1] - prev[1], len = Math.hypot(dx, dz);
    distance += Math.hypot(x - prev[0], z - prev[1]);
    const fade = Math.min(1, distance / 6, (route.length - 1 - i) / 5);
    const depth = fade * (.79 + .21 * Math.sin(distance * .18 + .5 * Math.sin(distance * .26)));
    for (let k = 0; k < offsets.length; k++) {
      const verge = k === 0 || k === offsets.length - 1;
      const off = offsets[k] + Math.sin(distance * (verge ? .58 : .16) + k) * (verge ? .28 : .065);
      const wx = x + off * dz / len, wz = z - off * dx / len;
      vertices.push(wx, c.h(wx, wz) + .040 + rise[k] * depth, wz);
      const left = Math.max(0, k - 1), right = Math.min(k + 1, rise.length - 1);
      const slope = verge ? 0 : (rise[right] - rise[left]) / (offsets[right] - offsets[left]) * depth;
      c.game.terrain.normal(wx, wz, normal);
      normal.set(normal.x - slope * dz / len, normal.y, normal.z + slope * dx / len).normalize();
      normals.push(normal.x, normal.y, normal.z);
    }
    if (i === 0) continue;
    const geo = c.game.chunks.solid(x, z), r = new Raw(geo, false);
    const rows: number[][] = [];
    for (const row of [i - 1, i]) {
      const ids: number[] = [];
      for (let k = 0; k < offsets.length; k++) {
        const v = (row * offsets.length + k) * 3, groove = k === 3 || k === 7;
        const wx = vertices[v], wz = vertices[v + 2];
        r.mat(groove ? 0xa18b70 : 0xb6a081, T.DIRT);
        ids.push(r.v(wx, vertices[v + 1], wz, normals[v], normals[v + 1], normals[v + 2], wx * .37, wz * .37));
      }
      rows.push(ids);
    }
    for (let k = 0; k < offsets.length - 1; k++) {
      r.quad(rows[0][k], rows[1][k], rows[1][k + 1], rows[0][k + 1]);
      const a = (i - 1) * offsets.length + k, b = i * offsets.length + k;
      indices.push(a, b, b + 1, a, b + 1, a + 1);
    }
    // Loose chips collect above the wheel hollows in short, irregular pockets.
    if (i % 11 < 4 && i > 6 && i < route.length - 5) {
      const side = stones.sign(), count = stones.int(2, 5);
      for (let chip = 0; chip < count; chip++) {
        const offset = side * stones.range(.87, 1.25), along = stones.range(-.30, .30);
        const wx = x + (offset * dz + along * dx) / len, wz = z + (-offset * dx + along * dz) / len;
        const size = stones.range(.035, .105);
        geo.ico(size, 0, { at: [wx, c.h(wx, wz) + .098, wz], scale: [1.35, .33, .92], rot: [0, stones.range(0, 4), 0], color: stones.pick(grit), layer: T.ROCK, flat: true });
      }
    }
  }
  c.game.physics.addTrimesh(new Float32Array(vertices), new Uint32Array(indices));

  // Transverse courses of worn pitched stone take the turn off the paved
  // road and the last pull into the yard. Each crown meets the running grade.
  const rng = new Rng(4617);
  for (const [first, count] of [[1, 5], [route.length - 13, 4]]) {
    for (let row = 0; row < count; row++) {
      const i = first + row, [x, z] = route[i], p = route[i + 1], bearing = Math.atan2(p[0] - x, p[1] - z);
      let l = -1.27;
      while (l < 1.26) {
        const width = Math.min(1.27 - l, rng.range(.42, .97)), off = l + width / 2;
        const [xx, zz] = toWorld(x, z, bearing, off, 0);
        const ground = c.h(xx, zz), top = ground + .135 + .05 * (1 - Math.abs(off) / 1.3);
        const g = c.game.chunks.solid(xx, zz);
        g.at(xx, top, zz, bearing, () => g.box(width - .018, .106, rng.range(.56, .70), { at: [0, -.053, 0], color: rng.pick(grit), layer: T.FREESTONE, uvScale: .56, bevel: .025, col: true }));
        l += width;
      }
    }
  }
}

/** Mud-splashed lower courses on the returns, dressed coping above. Each
 * wall is founded independently on the local height at its ends. */
function fieldWall(g: Geo, ground: (x: number, z: number) => number, x: number, z0: number, z1: number, rng: Rng) {
  let z = z0;
  while (z < z1 - .06) {
    const length = Math.min(z1 - z, rng.range(.78, 1.49)), mid = z + length / 2, foot = ground(x, mid) - .11;
    const high = .68 + .10 * Math.sin(mid * .57);
    g.box(.75, high, length - .018, { at: [x, foot + high / 2, mid], ...lime, bevel: .022, col: true });
    const caps = Math.max(1, Math.round(length / .53));
    for (let j = 0; j < caps; j++) {
      const size = length / caps;
      g.box(.79, .20, size - .025, { at: [x, foot + high + .067, z + (j + .5) * size], rot: [rng.range(-.12, .12), 0, 0], color: rng.pick(grit), layer: T.ROCK, bevel: .044 });
    }
    z += length;
  }
}

/** A stone dray left on chocks with the two shafts dropped onto their prop. */
function stoneDray(g: Geo, ground: (x: number, z: number) => number) {
  const x = 6.15, z = -6.12, radius = .62, half = .91;
  const left = ground(x - half, z), right = ground(x + half, z);
  g.at(x, (left + right) / 2 + radius, z, 0, () => {
    g.push().rotateZ(Math.atan2(right - left, half * 2));
    g.cyl(.083, .083, 2.10, 10, { rot: [0, 0, Math.PI / 2], ...metal });
    for (const s of [-1, 1]) {
      g.push().translate(s * half, 0, 0).rotateY(Math.PI / 2);
      g.torus(.57, .058, 5, 16, { ...timber });
      g.torus(.605, .023, 5, 20, { ...metal });
      for (let j = 0; j < 5; j++) g.box(1.12, .062, .077, { rot: [0, 0, j * Math.PI / 5], ...timber });
      g.cyl(.124, .147, .27, 10, { rot: [Math.PI / 2, 0, 0], color: 0x8d765e, layer: T.ENDGRAIN });
      g.pop();
      g.beam([s * .53, .09, -1.15], [s * .64, -.22, 2.56], .11, .15, timber);
      g.box(.17, .25, .27, { at: [s * .53, .08, 0], ...metal });
    }
    for (let k = 0; k < 7; k++) g.box(1.56, .12, .31, { at: [0, .18, -1.02 + k * .33], ...timber });
    for (const zz of [-.68, .63]) g.box(1.40, .13, .15, { at: [0, .30, zz], ...timber });
    g.box(1.19, .39, 1.71, { at: [-.04, .55, -.04], rot: [0, .032, 0], ...dressed, bevel: .055, col: true });
    for (const zz of [-.64, .58]) {
      for (const s of [-1, 1]) g.beam([s * .74, .15, zz], [s * .61, .74, zz], .028, .031, metal);
      g.box(1.24, .035, .045, { at: [-.014, .759, zz], ...metal });
    }
    g.colBox(2, 1.20, 2.24, { at: [0, -.02, 0] });
    g.pop();
  });
  for (const s of [-1, 1]) {
    const wx = x + s * half, wz = z + .40;
    g.box(.27, .19, .25, { at: [wx, ground(wx, wz) + .085, wz], rot: [.30, 0, 0], ...timber });
  }
  const prop = ground(x, z + 2.09);
  g.box(1.63, .15, .19, { at: [x, prop + .45, z + 2.09], ...timber });
  for (const s of [-1, 1]) g.box(.13, .49, .14, { at: [x + s * .53, prop + .19, z + 2.09], ...timber });
}

function cartersShelter(c: Ctx) {
  const g = c.game.chunks.solid(...origin), datum = c.h(...world(6, 0));
  const ground = (x: number, z: number) => c.h(...world(x, z)) - datum;
  const floor = Math.max(...[4.45, 8.55].flatMap(x => [-3.4, 3.4].map(z => ground(x, z)))) + .13;
  const rng = new Rng(6072);
  c.paintRect(...world(5, .05), 3.55, 4.8, yaw, { grass: 0, dirt: .48, gravel: .75 });
  c.paintRect(...world(6.2, -6.2), 1.44, 2.24, yaw, { grass: .03, dirt: .70 });
  c.reserve(...world(7, 0), 4.1);
  g.at(origin[0], datum, origin[1], yaw, () => {
    // Threshold stones continue into the covered room. A single level bed
    // supports every flag, including the worn joints under the bench.
    g.box(4.73, .37, 7.24, { at: [6.72, floor - .21, 0], ...lime });
    g.colBox(4.73, .39, 7.24, { at: [6.72, floor - .195, 0] });
    for (let row = 0; row < 7; row++) {
      let x = 4.36;
      while (x < 9.06) {
        const w = Math.min(rng.range(.84, 1.61), 9.08 - x);
        g.box(w - .009, .10, 1.019, { at: [x + w / 2, floor - .05, (row - 3) * 1.03], color: rng.pick(grit), layer: T.FREESTONE, uvScale: .65, bevel: .013 });
        x += w;
      }
    }
    const walls = floor + 2.65, eave = walls + .19;
    // Back wall split around an actual daylight opening, with stone reveals.
    for (const [a, b] of [[-3.57, -.66], [.96, 3.57]]) g.box(.44, 2.65, b - a, { at: [8.82, floor + 1.325, (a + b) / 2], ...lime, col: true });
    g.box(.44, 1.05, 1.62, { at: [8.82, floor + .525, .15], ...lime, col: true });
    g.box(.48, .45, 1.62, { at: [8.82, walls - .225, .15], ...lime, col: true });
    g.box(.66, .16, 1.89, { at: [8.79, floor + 1.08, .15], ...dressed });
    g.box(.57, .24, 2.01, { at: [8.79, walls - .34, .15], ...dressed, bevel: .025 });
    for (const z of [-.72, 1.02]) for (let j = 0; j < 3; j++)
      g.box(.52, .32, .24 + (j % 2) * .12, { at: [8.79, floor + 1.31 + j * .33, z], ...dressed, bevel: .012 });
    for (const z of [-3.39, 3.39]) {
      // The gable meeting the town approach has a low shoulder at the open bay.
      g.box(3.04, 2.64, .37, { at: [7.36, floor + 1.32, z], ...lime, col: true });
      g.box(1.36, .82, .51, { at: [5.18, floor + .41, z], ...lime, col: true });
      g.box(1.50, .17, .58, { at: [5.17, floor + .87, z], ...dressed, bevel: .026 });
      g.box(.31, 1.85, .32, { at: [4.66, floor + 1.86, z], ...timber, col: true });
      g.box(.35, .14, .36, { at: [4.66, floor + 1.10, z], ...metal });
      for (let j = 0; j < 5; j++) g.box(.55, .28, .49, { at: [5.96 + (j % 2) * .11, floor + 1.18 + j * .30, z], ...dressed });
      const ridge = 6.74;
      g.beam([4.52, eave, z], [ridge, eave + 1.40, z], .16, .19, timber);
      g.beam([ridge, eave + 1.40, z], [8.96, eave, z], .16, .19, timber);
      g.box(4.57, .20, .25, { at: [ridge, eave, z], ...timber });
      g.beam([4.72, walls - .65, z], [5.48, eave, z], .16, .18, timber);
      for (let j = -4; j <= 4; j++) {
        const x = ridge + j * .43, h = 1.37 - Math.abs(j * .43) * .63;
        g.box(.42, h, .095, { at: [x, eave + h / 2, z], ...timber });
      }
    }
    for (const x of [4.63, 8.83]) g.box(.28, .25, 7.28, { at: [x, walls + .06, 0], ...timber });
    for (const z of [-1.70, 0, 1.70]) {
      for (const s of [-1, 1]) g.beam([6.74 + s * 2.23, eave, z], [6.74, eave + 1.41, z], .12, .16, timber);
    }
    g.at(6.74, eave + .06, 0, 0, () => gableRoof(g, 4.45, 7.28, 1.44, { color: SLATE, trim: OAK, ov: .41, ovG: .36, tiles: true }));
    for (const side of [-1, 1]) g.colBox(2.65 * 1.19, .15, 8, { at: [6.74 + side * 1.325, eave + .64, 0], rot: [0, 0, -side * .574] });
    // A hearth and its chimney share the gable, leaving both the bench and door clear.
    g.at(7.4, floor, -3.28, 0, () => {
      g.box(1.39, 2.63, .80, { at: [0, 1.31, -.34], ...lime, col: true });
      for (let i = 0; i < 3; i++) g.box(1.38 - i * .16, .24, .81 - i * .04, { at: [0, 2.71 + i * .22, -.34], ...dressed });
      g.box(.89, 1.48, .68, { at: [0, 4.01, -.34], ...lime });
      g.box(1.04, .15, .81, { at: [0, 4.78, -.34], ...dressed });
      g.cylUp(.26, .32, .49, 10, { at: [0, 4.85, -.34], color: 0xa87d64, layer: T.ROCK, open: true });
      g.torus(.259, .045, 6, 10, { at: [0, 5.32, -.34], rot: [Math.PI / 2, 0, 0], color: 0xa87d64, layer: T.ROCK });
      g.cyl(.245, .22, .035, 10, { at: [0, 5.16, -.34], color: 0x484541, layer: T.ROCK });
      g.at(0, 0, .17, 0, () => stoneArch(g, .45, .36, .52, .19, .38, 9));
      g.box(.90, .68, .06, { at: [0, .34, .035], color: 0x514b42, layer: T.ROCK });
      g.box(1.48, .11, .80, { at: [0, .052, .31], ...dressed, col: true });
    });
    for (const z of [1.05, 2.61]) g.box(.37, .46, .27, { at: [8.28, floor + .23, z], ...lime, col: true });
    g.box(.59, .14, 2.32, { at: [8.25, floor + .50, 1.84], ...timber, col: true, bevel: .026 });
    // The reins and trace chains hang from the peg rail beside the fire.
    g.box(.12, .16, 1.55, { at: [8.54, floor + 1.71, -1.72], ...timber });
    for (const z of [-2.20, -1.75, -1.23]) {
      g.box(.25, .06, .07, { at: [8.41, floor + 1.73, z], ...metal });
      g.at(8.34, floor + 1.39, z, -Math.PI / 2, () =>
        g.torus(.25, .024, 5, 16, { scale: [.59, 1.42, 1], color: 0x79634c, layer: T.TIMBER }));
    }
    // Worn curb ends turn out around the hauling bay, with continuous access on the road side.
    stoneDray(g, ground);
    fieldWall(g, ground, 8.84, -10.45, -3.56, rng);
    fieldWall(g, ground, 8.84, 3.57, 11.30, rng);
    for (const z of [-4.75, 4.62]) {
      const x = 3.97, base = ground(x, z);
      g.cylUp(.25, .39, .67, 7, { at: [x, base - .10, z], color: 0xa7a18f, layer: T.ROCK, col: true });
      g.torus(.10, .021, 5, 12, { at: [x - .21, base + .37, z], rot: [0, Math.PI / 2, 0], ...metal });
    }
    g.at(5.54, eave - .26, -3.61, Math.PI, () => {
      for (const x of [-.78, .78]) g.box(.065, .29, .07, { at: [x, .25, 0], ...metal });
      g.box(2.1, .42, .11, { color: OAK, layer: T.TIMBER });
      g.at(0, 0, .064, 0, () => pixelText(g, 'CARTERS REST', .039, { color: CHALK, emit: .12 }));
    });
    // Fan the cart apron out from the wheel track; the ramp shares its mesh with physics.
    const r = new Raw(g), start = g.pos.length / 3, first = g.idx.length;
    for (let j = -4; j <= 3; j++) {
      const row = (n: number): Point[] => {
        const z = n * .89;
        const spread = n / 4;
        const x = 1.14 + .15 * Math.cos(n * 1.2), outer = z + spread * 2.1;
        return [[x, ground(x, outer) + .109, outer], [2.97, ground(2.97, z + spread * .97) + .077, z + spread * .97], [4.40, floor, z]];
      };
      const a = row(j), b = row(j + 1);
      for (let k = 0; k < 2; k++) r.mat(k ? 0xaa967a : 0xb49d7e, T.DIRT).flatQuad(a[k], b[k], b[k + 1], a[k + 1], .61);
    }
    c.game.physics.addTrimesh(new Float32Array(g.pos.slice(start * 3)), new Uint32Array(g.idx.slice(first).map(i => i - start)));
  });
}

function forkStone(c: Ctx) {
  const x = -127.5, z = -8.55, ground = c.h(x, z), g = c.game.chunks.solid(x, z);
  c.paint(x, z, .84, { grass: .06, gravel: .58 });
  g.at(x, ground, z, 1.05, () => {
    g.box(1.22, .32, .80, { at: [0, .10, 0], ...lime, bevel: .053, col: true });
    g.box(.99, 1.23, .56, { at: [0, .85, 0], ...dressed, bevel: .046, col: true });
    // A chamfered stone saddle and a bronze climbing dog identify this fork
    // even when the traveller is too far away to read the cut lettering.
    g.prism(1.02, .32, .61, { at: [0, 1.455, 0], ...dressed });
    for (const side of [-1, 1]) g.colBox(.60, .055, .61, { at: [side * .255, 1.592, 0], rot: [0, 0, -side * .560] });
    for (const side of [-1, 1]) g.box(.048, .06, .17, { at: [side * .15, 1.23, .305], ...metal });
    g.cyl(.038, .038, .35, 9, { at: [0, 1.23, .386], rot: [0, 0, Math.PI / 2], color: 0x9d8766, layer: T.BRASS });
    for (const [word, y] of [['CLIMB', .91], ['YARD', .59]] as const)
      g.at(0, y, .294, 0, () => pixelText(g, word, .045, { color: 0x463e33, depth: .013 }));
  });
}

export function buildClimbCartway(c: Ctx) {
  forkStone(c);
  roadbed(c);
  cartersShelter(c);
}
