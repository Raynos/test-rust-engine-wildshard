import type { Rng } from '../core/util.ts';
import type { Geo } from '../gfx/geo.ts';
import { T } from '../gfx/textures.ts';
import { lancetPoint, pointedArch } from './civic-stone.ts';
import { face, lanternBody, pixelText, Raw, slab, wallLantern } from './props.ts';

type Point = [number, number, number];
const stone = { color: 0xb9b09d, layer: T.FREESTONE, uvScale: .72, col: false };
const oak = { color: 0x796146, layer: T.TIMBER, uvScale: .62, col: false };
const iron = { color: 0x4b4c43, layer: T.METAL, uvScale: .70, col: false };
const brass = { color: 0xae9666, layer: T.BRASS, uvScale: .78, col: false };
const beds = [0xafa690, 0xb8ad98, 0xb0a893, 0xbeb39b, 0xb3a992, 0xbab39e];
const deck = .90, spring = 4.18, cornice = 7.75;

/** Fill the wall just outside an arch, leaving its curved soffit exposed
 * through the full depth. Each slice terminates on the same springing curve. */
function spandrel(g: Geo, half: number, y: number, rise: number, limit: number, depth: number) {
  for (const side of [-1, 1]) {
    for (let i = 0; i < 9; i++) {
      const [a, lo] = lancetPoint(half, rise, i / 9);
      const [b, hi] = lancetPoint(half, rise, (i + 1) / 9);
      const pts: Point[] = [[side * a, y + lo, depth / 2], [side * b, y + hi, depth / 2],
        [side * b, limit, depth / 2], [side * a, limit, depth / 2]];
      if (side > 0) pts.reverse();
      slab(g, pts, [0, 0, -depth], stone, stone);
    }
  }
}

function pier(g: Geo, x: number, index: number) {
  g.at(x, 0, -.60, 0, () => {
    g.box(1.08, .24, 1.06, { ...stone, at: [0, deck + .12, 0], bevel: .036, col: true });
    const courses = [
      [1.14, 1.30, .55, .47], [1.30, 1.78, .47, .434], [1.78, 2.36, .435, .425],
      [2.36, 2.86, .425, .416], [2.86, 3.48, .416, .410], [3.48, 3.84, .410, .427],
      [3.84, 3.96, .437, .493], [3.96, 4.12, .493, .55],
    ];
    const raw = new Raw(g);
    for (const [i, [bottom, top, rb, rt]] of courses.entries()) {
      raw.mat(beds[(i + index * 2) % beds.length], T.FREESTONE);
      // An individual face is laid out in metres; cylinder-polar UVs stretch
      // a whole scan from the plinth to the capital on narrow columns.
      for (let j = 0; j < 8; j++) {
        const a = (j + .5) * Math.PI / 4, b = a + Math.PI / 4;
        const vertex = (angle: number, r: number, y: number): Point => [Math.sin(angle) * r, y, Math.cos(angle) * r];
        face(raw, [vertex(a, rb, bottom), vertex(b, rb, bottom), vertex(b, rt, top - .008), vertex(a, rt, top - .008)],
          .85, 1, i * .41 + j * .33, index * .57 + i * .16);
      }
      g.cyl(rt - .014, rb - .014, top - bottom, 8,
        { ...stone, at: [0, (bottom + top) / 2, 0], rot: [0, Math.PI / 8, 0], color: 0x837e6d });
    }
    g.colCyl(.435, 2.98, { at: [0, 2.62, 0] });
    g.box(1.08, .15, 1.04, { ...stone, at: [0, spring - .04, 0], bevel: .025, col: true });
  });
}

function arcade(g: Geo) {
  for (const [i, x] of [-5.30, -1.95, 1.95, 5.30].entries()) pier(g, x, i);
  for (const [x, half, rise, band, bay] of [[-3.625, 1.25, 1.72, .33, 1.675], [0, 1.53, 2.24, .40, 1.95], [3.625, 1.25, 1.72, .33, 1.675]]) {
    g.at(x, 0, -.60, 0, () => {
      pointedArch(g, half, spring, rise, band, .81, x === 0 ? 8 : 6, true);
      spandrel(g, half + band - .023, spring, rise + band * 1.14 - .027, cornice, .65);
      const strip = bay - (half + band - .023);
      for (const side of [-1, 1]) g.box(strip, cornice - spring, .65,
        { ...stone, at: [side * (bay - strip / 2), (cornice + spring) / 2, 0] });
    });
  }
  // The ends turn back onto the main wall. The beams carry the slate aisle
  // between the front arcade and the masonry over the recessed doors.
  for (const side of [-1, 1]) {
    g.box(.76, 3.59, .82, { ...stone, at: [side * 5.67, 5.96, -.60] });
    g.box(.74, 1.16, 1.80, { ...stone, at: [side * 5.43, 7.17, -1.51] });
  }
  for (const x of [-5.40, -3.71, -1.96, 0, 1.96, 3.71, 5.40]) {
    g.box(.235, .28, 2.63, { ...oak, at: [x, 7.51, -1.36] });
  }
  g.box(13.34, .19, 2.96, { ...oak, at: [0, 7.81, -1.18] });
  g.box(13.40, .44, 2.92, { ...stone, at: [0, 8.06, -1.18], bevel: .035 });
  g.box(13.65, .16, 2.97, { ...stone, at: [0, 8.35, -1.17], bevel: .028 });
  g.box(5.79, .69, .13, { ...iron, at: [0, 7.71, -.09], color: 0x45524c, bevel: .034 });
  for (const side of [-1, 1]) g.box(5.70, .036, .075,
    { ...brass, at: [0, 7.71 + side * .296, -.014] });
  g.at(0, 7.70, -.005, 0, () => pixelText(g, 'QUEST HALL', .096, { color: 0xe0c996, depth: .025 }));
}

/** Stone surrounds return into the jamb. Clear glass and the door fanlight
 * sit back behind the front arris, with actual shadow on three sides. */
function aperture(g: Geo, half: number, sill: number, y: number, rise: number, door: boolean, lit: boolean) {
  const band = door ? .24 : .135, depth = door ? .46 : .31;
  const glassZ = -.78, stoneZ = -.19;
  const pane = { color: lit ? 0x889693 : 0x536869, layer: T.TILE, emit: lit ? -.67 : -.12, col: false };
  const rim = { ...iron, color: 0x535348 };
  g.at(0, 0, stoneZ, 0, () => {
    pointedArch(g, half, y, rise, band, depth, door ? 7 : 5);
    spandrel(g, half + band - .017, y, rise + band * 1.14 - .018, y + rise + band * 1.14, depth * .69);
  });
  for (const side of [-1, 1]) {
    const rows = door ? 7 : 5, height = (y - sill) / rows;
    for (let i = 0; i < rows; i++) g.box(band + .07, height - .009, depth + .16, {
      ...stone, at: [side * (half + band / 2 + .035), sill + (i + .5) * height, stoneZ - .075],
      color: beds[(i + (side > 0 ? 2 : 4)) % beds.length], bevel: .012,
    });
  }
  const raw = new Raw(g).mat(pane.color, pane.layer, pane.emit);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 8; i++) {
      const [x1, y1] = lancetPoint(half, rise, i / 8), [x2, y2] = lancetPoint(half, rise, (i + 1) / 8);
      const tri: Point[] = [[0, y, glassZ], [side * x1, y + y1, glassZ], [side * x2, y + y2, glassZ]];
      if (side < 0) tri.reverse();
      const colours = door ? [0x85918a, 0x74898b, 0x9c997c] : [0x869996, 0x788f8c, 0x9a9f8c];
      raw.mat(lit ? colours[Math.floor(i / 3)] : pane.color, pane.layer, pane.emit);
      face(raw, tri, .7);
      if (i % 3 === 1) g.beam([0, y, glassZ + .03], [side * x2, y + y2, glassZ + .03], .039, .042, rim);
    }
  }
  g.box(half * 2 + .02, .085, .10, { ...rim, at: [0, y, glassZ + .033] });
  if (door) {
    const woods = [0x796047, 0x6f5a44, 0x846b50, 0x79634b, 0x715d49];
    for (const side of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        g.box(half / 5 - .009, y - sill - .018, .14, { ...oak, at: [side * (i + .5) * half / 5, (y + sill) / 2, glassZ + .01],
          color: woods[(i + (side > 0 ? 3 : 0)) % woods.length], bevel: .011, col: true });
      }
      for (const height of [sill + .53, y - .50]) {
        g.box(half * .83, .10, .042, { ...iron, at: [side * half * .57, height, glassZ + .10] });
        for (const f of [.27, .53, .84]) g.cyl(.025, .025, .035, 8, {
          ...brass, at: [side * half * f, height, glassZ + .133], rot: [Math.PI / 2, 0, 0],
        });
      }
      g.box(.17, .27, .058, { ...iron, at: [side * .20, sill + 1.28, glassZ + .115], bevel: .02 });
      g.torus(.105, .022, 6, 14, { ...brass, at: [side * .20, sill + 1.22, glassZ + .163] });
    }
  } else {
    g.box(half * 2 + .025, y - sill, .055, { ...pane, at: [0, (y + sill) / 2, glassZ] });
    g.box(.064, y + rise - sill, .083, { ...rim, at: [0, (y + rise + sill) / 2, glassZ + .05] });
    for (const f of [.34, .65]) g.box(half * 2, .044, .09, { ...rim, at: [0, sill + f * (y - sill), glassZ + .053] });
  }
  g.box(2 * (half + band + .10), .14, depth + .17,
    { ...stone, at: [0, sill - .058, stoneZ + .015], bevel: .023 });
}

function frontWall(g: Geo) {
  // The metre-deep back wall is also the stop behind the oak doors.
  g.box(11.08, 7.44, 7.14, { ...stone, at: [0, 4.62, -7.02], col: true });
  const bays = [[-3.625, .54, 1.89, 4.07, .86, .135], [0, 1.11, deck, 3.90, 1.41, .24], [3.625, .54, 1.89, 4.07, .86, .135]];
  let left = -6.25;
  for (const [x, half, sill, y, rise, band] of bays) {
    const width = half + band, a = x - width, b = x + width;
    g.box(a - left, 7.44, 1.47, { ...stone, at: [(left + a) / 2, 4.62, -2.74], layer: T.BRICK, uvScale: .50, col: true });
    const head = y + rise + band * 1.14;
    g.box(width * 2, 8.34 - head, 1.47, { ...stone, at: [x, (head + 8.34) / 2, -2.74], layer: T.BRICK, uvScale: .50, col: true });
    if (sill > deck) g.box(width * 2, sill - deck, 1.47, { ...stone, at: [x, (sill + deck) / 2, -2.74], col: true });
    g.at(x, 0, -1.87, 0, () => aperture(g, half, sill, y, rise, x === 0, true));
    left = b;
  }
  g.box(6.25 - left, 7.44, 1.47, { ...stone, at: [(6.25 + left) / 2, 4.62, -2.74], layer: T.BRICK, uvScale: .50, col: true });
}

function aisles(g: Geo, rng: Rng) {
  for (const side of [-1, 1]) g.at(side * 6.25, 0, -6.30, side * Math.PI / 2, () => {
    // Positive local x points towards the rear of the east aisle.
    const bays = [-4.2, -6.4, -8.6].map(z => ({ x: side * (-6.30 - z), lit: rng.chance(.8) }));
    const y = 4.74, sill = 2.34, rise = .82, half = .47, span = half + .135, head = y + rise + .135 * 1.14;
    g.box(8.6, sill - deck, .72, { ...stone, at: [0, (sill + deck) / 2, -.35], layer: T.BRICK, uvScale: .50, col: true });
    g.box(8.6, 8.34 - head, .72, { ...stone, at: [0, (head + 8.34) / 2, -.35], layer: T.BRICK, uvScale: .50, col: true });
    let left = -4.30;
    for (const { x, lit } of bays.sort((a, b) => a.x - b.x)) {
      const a = x - span;
      g.box(a - left, head - sill, .72, { ...stone, at: [(left + a) / 2, (head + sill) / 2, -.35], layer: T.BRICK, uvScale: .50, col: true });
      g.at(x, 0, .09, 0, () => aperture(g, half, sill, y, rise, false, lit));
      left = x + span;
    }
    g.box(4.30 - left, head - sill, .72, { ...stone, at: [(left + 4.30) / 2, (head + sill) / 2, -.35], layer: T.BRICK, uvScale: .50, col: true });
    g.box(8.74, .19, .84, { ...stone, at: [0, 1.40, -.30], bevel: .035 });
    for (const x of [-4.08, 4.08]) {
      for (let i = 0; i < 12; i++) g.box(i % 2 ? .72 : .53, .594, .79, {
        ...stone, at: [x, 1.20 + i * .61, -.30], color: beds[(i + 3) % beds.length], bevel: .015,
      });
    }
  });
}

function stair(g: Geo, lamps: Point[]) {
  g.box(13.20, 1.90, 11.4, { ...stone, at: [0, -.05, -5.50], layer: T.BRICK, uvScale: .53, col: true });
  const run = .32, rise = .18;
  for (let row = 0; row < 5; row++) {
    const h = (5 - row) * rise;
    const cuts = row % 2 ? [-3.5, -2.61, -.77, .96, 2.69, 3.5] : [-3.5, -1.69, .08, 1.77, 3.5];
    for (let i = 1; i < cuts.length; i++) {
      const a = cuts[i - 1], b = cuts[i];
      g.box(b - a - .01, h, run + .012, { ...stone, at: [(a + b) / 2, h / 2, .20 + (row + .5) * run],
        color: beds[(row + i * 3) % beds.length], bevel: .015 });
    }
  }
  const theta = Math.atan2(deck, run * 5);
  g.colBox(7, .30, Math.hypot(deck, run * 5), {
    at: [0, deck / 2 - .15 * Math.cos(theta), .20 + 2 * run - .15 * Math.sin(theta)], rot: [theta, 0, 0],
  });
  for (const side of [-1, 1]) {
    const x = side * 3.82;
    for (const [i, h] of [1.50, 1.32, 1.09, .89].entries()) {
      const z = .24 + i * .48;
      g.box(.62, h, .49, { ...stone, at: [x, h / 2, z], color: beds[i], col: true });
      g.box(.72, .12, .51, { ...stone, at: [x, h + .04, z], bevel: .024, col: true });
    }
    g.cylUp(.075, .135, 1.29, 8, { ...iron, at: [x, .99, 1.68] });
    g.box(.36, .08, .36, { ...iron, at: [x, 2.30, 1.68], bevel: .018 });
    lanternBody(g, x, 2.85, 1.68, 0xffcf9d, 1.3);
    lamps.push([x, 2.56, 1.68]);
  }
}

/** A sloped register on the stair cheek keeps the quest sign below the
 * engineer's shoulder when the player turns to speak to her. */
function register(g: Geo) {
  g.at(5.65, 0, 1.00, -.22, () => {
    g.box(.84, .16, .49, { ...stone, at: [0, .08, 0], bevel: .035, col: true });
    for (const side of [-1, 1]) {
      g.box(.09, .97, .11, { ...iron, at: [side * .31, .63, 0], col: true });
      g.beam([side * .31, .86, .025], [side * .31, 1.05, .22], .072, .07, iron);
    }
    g.push().translate(0, 1.19, .03).rotateX(-.62);
    g.box(1.20, .71, .10, { ...oak, bevel: .029, col: true });
    g.box(1.09, .29, .025, { ...iron, at: [0, .16, .061], color: 0x485650, bevel: .012 });
    g.at(0, .16, .079, 0, () => pixelText(g, 'QUESTS', .040, { color: 0xe0c89c, depth: .012 }));
    for (const side of [-1, 1]) {
      g.box(.40, .24, .014, { at: [side * .248, -.142, .060], color: 0xc9b58f, layer: T.CANVAS, col: false });
      g.box(.16, .027, .027, { ...brass, at: [side * .248, -.036, .084] });
      for (const [i, w] of [.25, .30, .18].entries()) g.box(w, .012, .011,
        { ...iron, at: [side * .248 - (.30 - w) / 2, -.11 - i * .043, .075] });
    }
    g.pop();
  });
}

export function civicPorch(g: Geo, rng: Rng) {
  const lamps: Point[] = [];
  stair(g, lamps);
  frontWall(g);
  aisles(g, rng);
  arcade(g);
  register(g);
  for (const side of [-1, 1]) {
    const x = side * 2.31;
    g.at(x, 3.54, -1.99, 0, () => {
      const [dx, dy, dz] = wallLantern(g, 0xffcc8c, .96);
      lamps.push([x + dx, 3.54 + dy, -1.99 + dz]);
    });
  }
  return lamps;
}
