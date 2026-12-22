import type { Game } from '../../../cuts/types.ts';
import type { Geo } from '../../gfx/geo.ts';
import { T } from '../../gfx/textures.ts';
import { PADS } from '../layout.ts';
import { barrel, bench, crate, hayBale, ladderProp, sack, workbench } from '../props.ts';

/**
 * What each course keeps out the back: the stores a yard needs and a player never has to use.
 *
 *   Weapon Range, north edge   spare target butts on a rack, a bale wall, barrels of practice arrows
 *   Weapon Range, east edge    the fletcher's bench, crated stock and sacks along the wall
 *   Climb Yard, at the cliff   crash mats, rope coils, a ladder against the rock, a chalk barrel, a bench
 *   Grapple Course, north edge cable drums, spare rings on a post, crates
 *
 * All of it stands on the back edge of its pad, off every line a player runs, shoots or swings. The
 * heavy pieces (crates, bales, drums, mats) are solid; the small ones are not.
 */
const N = { col: 'none' } as const;
const STRAW = 0xcaa85a, RED = 0xa8402e, CREAM = 0xe6dcc4, OAK = 0x9a7446, IRON = 0x3d4248, ROPE = 0xc2a878, CANVAS = 0x4f6672;

/** A straw target butt, its face toward +z. */
function butt(g: Geo, r = 0.62) {
  g.cyl(r, r, 0.26, 16, { at: [0, r, 0], rot: [Math.PI / 2, 0, 0], color: STRAW, layer: T.STRAW, ...N });
  for (const [k, color] of [[0.78, RED], [0.54, CREAM], [0.3, RED], [0.1, 0xd9b441]] as const)
    g.cyl(r * k, r * k, 0.012, 16, { at: [0, r, 0.131 + (1 - k) * 0.012], rot: [Math.PI / 2, 0, 0], color, layer: T.FLAT, ...N });
}

/** A barrel with a sheaf of practice arrows standing in it. */
function arrowBarrel(g: Geo, x: number, z: number, seed: number) {
  barrel(g, 0.85, { x, z, col: false });
  for (let i = 0; i < 9; i++) {
    const a = seed + i * 2.4, d = 0.07 + (i % 3) * 0.06;
    g.cyl(0.011, 0.011, 0.78, 5, { at: [x + Math.cos(a) * d, 1.2, z + Math.sin(a) * d], rot: [Math.sin(a) * 0.1, 0, Math.cos(a) * 0.1], color: 0xd3bf96, layer: T.TIMBER, ...N });
    g.box(0.05, 0.11, 0.004, { at: [x + Math.cos(a) * d * 1.08, 1.53, z + Math.sin(a) * d * 1.08], rot: [0, a, 0], color: i % 2 ? RED : CREAM, layer: T.FLAT, ...N });
  }
}

/** A coil of rope lying flat. */
function coil(g: Geo, x: number, y: number, z: number, R = 0.34) {
  for (let i = 0; i < 3; i++) g.torus(R - i * 0.012, 0.045, 6, 16, { at: [x, y + 0.05 + i * 0.085, z], rot: [Math.PI / 2, 0, 0], color: ROPE, layer: T.STRAW, ...N });
}

/** A wooden cable drum standing on its rim, axle along x. */
function drum(g: Geo, x: number, y: number, z: number, ry: number, R = 0.8) {
  g.at(x, y, z, ry, () => {
    for (const s of [-1, 1]) g.cyl(R, R, 0.07, 18, { at: [s * 0.36, R, 0], rot: [0, 0, Math.PI / 2], color: OAK, layer: T.PLANKS, ...N });
    g.cyl(R * 0.62, R * 0.62, 0.66, 14, { at: [0, R, 0], rot: [0, 0, Math.PI / 2], color: 0x2f3336, layer: T.METAL, ...N });
    g.cyl(0.07, 0.07, 0.86, 8, { at: [0, R, 0], rot: [0, 0, Math.PI / 2], color: IRON, layer: T.METAL, ...N });
    g.colBox(0.8, R * 2, R * 1.7, { at: [0, R, 0] });
  });
}

export function build(game: Game) {
  const h = (x: number, z: number) => game.terrain.h(x, z);
  const put = (x: number, z: number, ry: number, f: (g: Geo) => void) => { const g = game.chunks.solid(x, z); g.at(x, h(x, z), z, ry, () => f(g)); };

  // ---- Weapon Range, north edge
  const R = PADS.range, zn = R.z0 + 2.6;
  put(-82, zn, 0, (g) => {
    // the rack: two posts and a rail, three butts leaning on it, one on the ground beside
    for (const s of [-1, 1]) g.box(0.12, 1.5, 0.12, { at: [s * 1.7, 0.75, -0.3], color: OAK, layer: T.TIMBER, ...N });
    g.box(3.6, 0.1, 0.1, { at: [0, 1.1, -0.3], color: OAK, layer: T.TIMBER, ...N });
    for (const [x, tilt] of [[-1.1, -0.2], [0.05, -0.24], [1.15, -0.18]] as const) g.at(x, 0, 0.02, 0, () => { g.rotateX(tilt); butt(g); });
    g.at(2.6, 0.13, 0.5, 0.4, () => { g.rotateX(-Math.PI / 2); butt(g, 0.55); });
  });
  put(-64, zn - 0.2, 0, (g) => {
    for (let i = 0; i < 5; i++) hayBale(g, { x: (i - 2) * 1.32, z: 0, ry: (i % 2) * 0.05 });
    for (let i = 0; i < 3; i++) hayBale(g, { x: (i - 1) * 1.36 + 0.3, y: 0.62, z: 0.03, ry: 0.04 - i * 0.03 });
    hayBale(g, { x: 3.9, z: 0.9, ry: 0.9 });
  });
  put(-73, zn + 0.3, 0, (g) => { arrowBarrel(g, 0, 0, 0.3); arrowBarrel(g, 0.95, 0.35, 1.9); sack(g, 0.9, { x: -0.9, z: 0.2 }); });

  // ---- Weapon Range, east edge: the fletcher's corner
  const xe = R.x1 - 2.4;
  put(xe, -96, -Math.PI / 2, (g) => {
    workbench(g, 2.4);
    // shafts laid out on the bench, a glue pot, a bundle of feathers
    for (let i = 0; i < 6; i++) g.cyl(0.011, 0.011, 0.8, 5, { at: [-0.5 + i * 0.05, 0.97, 0.02 * i - 0.1], rot: [Math.PI / 2, 0, 0.05 * i], color: 0xd3bf96, layer: T.TIMBER, ...N });
    g.cyl(0.07, 0.06, 0.12, 8, { at: [0.55, 1.01, -0.1], color: IRON, layer: T.METAL, ...N });
    g.box(0.2, 0.05, 0.14, { at: [0.2, 0.975, 0.16], color: CREAM, layer: T.FLAT, ...N });
  });
  put(xe + 0.3, -103, 0.2, (g) => {
    crate(g, 1.1, { x: 0, z: 0 }); crate(g, 1.1, { x: 0.1, y: 1.1, z: 0.05, ry: 0.3, alt: true, col: false }); crate(g, 0.9, { x: -0.2, z: 1.25, ry: -0.2, alt: true });
    barrel(g, 0.9, { x: -0.1, z: -1.2, col: false });
    sack(g, 1, { x: -1.0, z: 0.3 }); sack(g, 0.85, { x: -1.15, z: -0.3 });
  });
  put(xe + 0.2, -88, -Math.PI / 2, (g) => bench(g, 2.2));

  // ---- Climb Yard: at the foot of the rock, wherever the ground stops being walkable
  const C = PADS.climb;
  for (const [z, kind] of [[-84, 0], [-70, 1], [-56, 2]] as const) {
    // walk west from the pad until the ground has risen half a metre: that is the rock's foot
    let x = C.x0 + 30;
    const floor = h(x, z);
    while (x > C.x0 - 6 && h(x - 0.5, z) < floor + 0.5) x -= 0.5;
    x += 1.8;
    if (kind === 0) put(x, z, Math.PI / 2, (g) => {
      // crash mats, stacked a little out of square, one leaning on the stack
      for (let i = 0; i < 3; i++) g.box(2.2, 0.26, 1.5, { at: [0.05 * i, 0.13 + i * 0.27, 0.04 * i], rot: [0, 0.05 * (i - 1), 0], color: i === 1 ? 0x5c7582 : CANVAS, layer: T.FLAT, bevel: 0.04, ...N });
      g.box(2.2, 0.26, 1.5, { at: [0, 0.78, -1.02], rot: [1.25, 0, 0], color: CANVAS, layer: T.FLAT, bevel: 0.04, ...N });
      g.colBox(2.3, 0.82, 1.6, { at: [0, 0.41, 0] });
      coil(g, 1.9, 0, 0.3); coil(g, 2.15, 0, -0.5, 0.28);
    });
    if (kind === 1) put(x, z, Math.PI / 2, (g) => {
      g.at(0, 0, -0.9, 0, () => ladderProp(g, 4.2));
      barrel(g, 0.8, { x: 1.3, z: -0.2, color: 0xd9d4c8, col: false });      // chalk
      g.cyl(0.3, 0.3, 0.03, 12, { at: [1.3, 0.8, -0.2], color: 0xf0ede4, layer: T.FLAT, ...N });
      coil(g, -1.2, 0, 0.1); sack(g, 0.9, { x: -1.9, z: -0.3, color: 0xd9d4c8 });
    });
    if (kind === 2) put(x, z, Math.PI / 2, (g) => {
      bench(g, 2.2);
      crate(g, 0.9, { x: 1.9, z: -0.1, ry: 0.2 });
      coil(g, 1.9, 0.9, -0.1, 0.3);
    });
  }

  // ---- Grapple Course, north edge
  const G = PADS.grapple, zg = G.z0 + 2.2;
  drum(game.chunks.solid(-67, zg), -67, h(-67, zg), zg, 0.25);
  drum(game.chunks.solid(-65.2, zg), -65.2, h(-65.2, zg + 0.4), zg + 0.4, 0.1, 0.62);
  put(-54, zg, 0, (g) => {
    // a post with spare rings hung on its pegs
    g.box(0.14, 2.3, 0.14, { at: [0, 1.15, 0], color: OAK, layer: T.TIMBER, ...N });
    for (const [y, R2] of [[1.9, 0.42], [1.25, 0.36]] as const) {
      g.cyl(0.03, 0.03, 0.36, 6, { at: [0, y + R2, 0.16], rot: [Math.PI / 2, 0, 0], color: IRON, layer: T.METAL, ...N });
      g.torus(R2, 0.035, 6, 18, { at: [0, y, 0.2], color: 0x8fb8d8, layer: T.METAL, ...N });
    }
    crate(g, 1, { x: 1.5, z: -0.1, ry: 0.15 }); crate(g, 0.8, { x: 1.45, y: 1, z: -0.1, ry: -0.2, alt: true, col: false });
    coil(g, -1.2, 0, 0.2);
  });
}
