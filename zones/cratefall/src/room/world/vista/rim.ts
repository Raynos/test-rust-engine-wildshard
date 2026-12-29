import { TAU } from '../../core/util.ts';
import type { Game } from '../../../cuts/types.ts';
import type { Geo } from '../../gfx/geo.ts';
import { T } from '../../gfx/textures.ts';

// Counterparts to the six working machines down on the floor. Each crown
// has a different negative space and light pattern. All the feet are on
// unreachable ground. They enter the same cells and lens sweep as the wall.
const iron = { color: 0x393c42, layer: T.METAL, uvScale: .18, col: 'none' } as const;
const copper = { ...iron, color: 0xb77139, layer: T.BRASS };
const verdigris = { ...iron, color: 0x396e70 };
const oak = { ...iron, color: 0x89512c, layer: T.TIMBER };
const brick = { ...iron, color: 0x905239, layer: T.BRICK, grad: .62 };
const masonry = { ...brick, color: 0xb5a483, layer: T.FREESTONE };
const glow = { color: 0xffb75b, layer: T.FLAT, emit: 1.7, col: 'none' } as const;
const arc = { ...glow, color: 0x6bdeef };

// Crate Fields. The winding wheel sits astride the dividing ridge. Two
// separate frames carry the axle, and a rope descends to a box of ballast.
function windingGear(g: Geo) {
  for (const s of [-1, 1]) {
    const z = s * 1.8;
    g.box(14, 11.8, 1.5, { ...masonry, at: [0, -4.85, z] });
    g.box(14.3, .63, 1.82, { ...brick, at: [0, .58, z] });
    for (const t of [-1, 1]) {
      g.box(1.4, 12.4, 2.2, { ...brick, at: [t * 5.5, -5.5, z] });
      g.beam([t * 6.2, .6, z], [t * .65, 11.5, z], .88, .92, oak);
      g.box(2.4, 1.1, 2, { ...iron, at: [t * 6.2, 1.2, z] });
    }
    g.box(10, .7, .8, { ...oak, at: [0, 4.7, z] });
    g.box(3, 1.2, 1.2, { ...iron, at: [0, 11, z] });
  }
  g.torus(6.75, .68, 5, 20, { ...copper, at: [0, 11, 0] });
  g.torus(5.92, .25, 4, 20, { ...iron, at: [0, 11, 0] });
  for (let i = 0; i < 5; i++)
    g.box(12.9, .48, .61, { ...oak, at: [0, 11, 0], rot: [0, 0, TAU * i / 10 + .13] });
  g.cyl(1.2, 1.2, 5.5, 10, { ...copper, at: [0, 11, 0], rot: [Math.PI / 2, 0, 0] });
  g.cyl(.64, .64, 5.7, 8, { ...glow, at: [0, 11, 0], rot: [Math.PI / 2, 0, 0] });
  for (const s of [-1, 1]) {
    g.beam([6.8, 11, 0], [6.8, 6.1, s * 1.15], .17, .17, iron);
    g.box(.3, 3.4, 3.1, { ...iron, at: [6.8 + s * 1.28, 4.6, 0] });
  }
  g.box(3, 3, 3, { ...oak, at: [6.8, 4.6, 0], layer: T.PLANKS, color: 0xb47e43 });
}

// Pallet Docks. Successively narrower courses of salt-washed masonry
// under a copper lantern. The eight ribs give the glass a dark cage at noon.
function harbourLight(g: Geo) {
  g.cylUp(5.6, 6.5, 18, 10, { ...masonry, at: [0, -15, 0] });
  g.cylUp(5.65, 5.8, .7, 10, { ...brick, at: [0, 2.4, 0] });
  for (let i = 0; i < 4; i++) {
    const r = 5.2 - .46 * i;
    g.cylUp(r - .46, r, 5, 12, { ...(i % 2 ? brick : masonry), at: [0, 3 + 5 * i, 0] });
    for (const s of [-1, 1])
      g.box(.85, 1.9, 1, { ...iron, at: [0, 5.5 + 5 * i, s * (r - .53)] });
  }
  g.cylUp(5.4, 3.3, 1.8, 12, { ...iron, at: [0, 23, 0] });
  g.cylUp(5.5, 5.5, .5, 12, { ...copper, at: [0, 24.8, 0] });
  g.cylUp(2.1, 2.1, 4.6, 8, { ...glow, at: [0, 25.3, 0] });
  for (let i = 0; i < 8; i++) {
    const a = TAU * i / 8;
    g.box(.36, 5, .36, { ...iron, at: [2.65 * Math.cos(a), 27.6, 2.65 * Math.sin(a)] });
  }
  g.cylUp(.55, 4.1, 3.2, 10, { ...verdigris, at: [0, 29.8, 0] });
  g.cylUp(.1, .35, 4.6, 6, { ...copper, at: [0, 33, 0] });
}

// Plumb Heights. A survey weight hanging in the opening of an ashlar
// arch. Voussoirs run through the whole depth and show from underneath.
function meridian(g: Geo) {
  for (const s of [-1, 1]) {
    const x = 10.2 * s;
    g.cylUp(4.1, 5.7, 31, 7, { ...brick, at: [x, -26, 0] });
    g.box(7.3, 1, 7.3, { ...masonry, at: [x, -2, 0] });
    g.box(1.6, 23, 2, { ...masonry, at: [x, -7, 3.75] });
    g.box(5.4, 10, 6.6, { ...masonry, at: [x, 9.5, 0] });
    for (const y of [5, 14]) g.box(6.8, 1.6, 7.35, { ...brick, at: [x, y, 0] });
  }
  for (let i = -4; i <= 4; i++) {
    const a = i * Math.PI / 9;
    g.box(4.55, i ? 5.2 : 6.8, i ? 6.5 : 7.5, {
      ...(i ? masonry : copper), at: [-10.2 * Math.sin(a), 14 + 10.2 * Math.cos(a), 0], rot: [0, 0, a],
    });
  }
  g.cylUp(.22, .22, 7.3, 5, { ...iron, at: [0, 14, 0] });
  g.cylUp(1.8, 0, 5.9, 8, { ...copper, at: [0, 7.2, 0] });
  g.cylUp(1.8, 1.8, .68, 8, { ...glow, at: [0, 13.1, 0] });
  g.cylUp(.32, 1.8, 1.6, 8, { ...copper, at: [0, 13.78, 0] });
}

// Slagworks. A stepped battery of blast stoves fed by a single high main.
function blastStoves(g: Geo) {
  for (const [x, y] of [[-10, 21], [-2, 32], [6, 26], [13, 15]]) {
    g.cylUp(3.2, 4.4, 23, 9, { ...brick, at: [x, -15, 0] });
    g.cylUp(2, 3.15, y - 8, 9, { ...iron, at: [x, 8, 0] });
    for (const h of [7, y - 3.4, y])
      g.cylUp(h === 7 ? 3.5 : 2.75, h === 7 ? 3.5 : 2.55, 1.2, 9, { ...copper, at: [x, h, 0] });
    g.cylUp(2.18, 2.18, 1, 9, { ...glow, color: 0xff6328, at: [x, y - 1, 0] });
    g.cylUp(1.92, 2.2, .48, 9, { ...iron, at: [x, y + 1.2, 0] });
    g.cylUp(1.62, 1.62, .28, 9, { ...glow, at: [x, y + 1.65, 0] });
    g.beam([x, 12, 0], [x, 9, 4], 1.6, 1.6, iron);
  }
  g.cyl(1.15, 1.15, 26, 8, { ...iron, at: [1.5, 9, 4], rot: [0, 0, Math.PI / 2] });
}

// Rivet Row. A bowstring conveyor bridge. The two arch ribs are tied
// across the top and the hangers carry a continuous gallery below.
function bowstring(g: Geo) {
  for (const s of [-1, 1]) {
    g.box(5, 23, 7, { ...brick, at: [s * 17, .5, 0] });
    g.box(7, 2.2, 8, { ...masonry, at: [s * 17, 10, 0] });
    const z = 3 * s;
    for (let i = -4; i < 4; i++) {
      const h = (j: number) => 25 - 13 * (j / 4) ** 2;
      g.beam([4.4 * i, h(i), z], [4.4 * (i + 1), h(i + 1), z], 1, 1.4, copper);
      if (i !== -4) g.box(.46, h(i) - 12, .46, { ...iron, at: [4.4 * i, 6 + h(i) / 2, z] });
      if (s > 0 && i % 2 === 0) g.box(.8, .9, 6, { ...iron, at: [4.4 * i, h(i), 0] });
    }
    g.box(41, 1.2, .92, { ...copper, at: [0, 11, z] });
    for (const x of [-17, 17]) g.box(1, 1, 1, { ...glow, at: [x, 13, z] });
  }
  g.box(41, 2, 6.2, { ...iron, at: [0, 11.4, 0] });
  g.box(10, 4, 5, { ...verdigris, at: [-6, 14.4, 0] });
  g.box(11, .6, 5.6, { ...iron, at: [-6, 16.6, 0] });
}

// Arc Field. A pair of tapered conductors with cold porcelain collars
// cradle the discharge gap. The tips are separate against the sky.
function fork(g: Geo) {
  g.cylUp(5.4, 6.7, 26, 8, { ...iron, at: [0, -20, 0] });
  g.cylUp(5.8, 6.1, 1, 8, { ...verdigris, at: [0, 3, 0] });
  for (const s of [-1, 1]) {
    const x = s * 8;
    g.beam([s * 2.6, 3, 0], [x, 15, 0], 3.3, 4, verdigris);
    g.cylUp(1.08, 1.95, 14, 8, { ...copper, at: [x, 13, 0] });
    for (let i = 0; i < 4; i++) {
      g.cylUp(3.1, 2.5, 1.2, 8, { ...verdigris, at: [x, 14 + i * 2.5, 0] });
      g.cylUp(2.1, 2.1, .65, 8, { ...arc, at: [x, 15.2 + i * 2.5, 0] });
    }
    g.beam([x, 26, 0], [x * .53, 29, 0], 1.7, 1.7, copper);
    g.ico(1.85, 0, { ...arc, at: [x * .53, 29, 0] });
    g.cylUp(.08, .66, 8, 6, { ...iron, at: [x, 26, 0] });
  }
}

const crowns = [
  [120, -32, -Math.PI / 2, windingGear],
  [48, 246, Math.PI, harbourLight],
  [246, 155, -Math.PI / 2, meridian],
  [246, -44, -Math.PI / 2, blastStoves],
  [182, -244, 0, bowstring],
  [46, -246, 0, fork],
] as const;

export function buildRim(game: Game) {
  for (const [x, z, yaw, make] of crowns) {
    const g = game.chunks.solid(x, z);
    // Keep the load-bearing silhouette together through distance cuts.
    g.at(x, game.terrain.h(x, z), z, yaw, () => g.group(() => make(g)));
  }
}
