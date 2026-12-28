// The beds of the country's rock, one table for everything that shows them:
// the shape of every wall (density.ts carves a ledge where a soft bed has worn
// back and a lip where a hard one stands over it), its colour (terrain.ts and
// props/nature.ts paint from the same rows) and the far mesas (far.ts).
// Pure data and pure functions: no three.js here, the bake reads it in Node.
//
// A height in the table is a height in the rock (`bedOf` takes the dip off a
// world height first): the beds are not level, they roll a few metres across
// the zone, so no ledge runs dead straight along a wall.

export interface Bed {
  /** Foot of the bed, metres; its top is the next one's foot. */
  y: number;
  /**
   * How far the face runs out for each metre down through it: a hard bed stands
   * all but upright, a soft one wears back into a ledge with scree on it.
   */
  run: number;
  /** Metres it stands proud of the face at its brow (+) or is worn in under the bed above (-). */
  lip: number;
  /** Its colour, sRGB: the rock's own, as dull as it is in shade under a white sky. The low sun makes the orange. */
  c: number;
}

const HARD = 0.05;

export const BEDS: Bed[] = [
  { y: 0, run: 0.3, lip: 0, c: 0x46302f },
  { y: 18, run: 0.42, lip: 0, c: 0x5f3b31 },
  { y: 40, run: HARD, lip: 0.5, c: 0x6e4032 },
  { y: 61, run: 1.3, lip: -0.9, c: 0x613629 },
  { y: 64, run: HARD, lip: 0.8, c: 0x774533 },
  { y: 84, run: 1.4, lip: -1.0, c: 0x663b2d },
  { y: 90, run: HARD, lip: 0.7, c: 0x7e482f },
  // the pale bed under the bench
  { y: 109, run: 0.5, lip: -0.6, c: 0x8a5a40 },
  { y: 112, run: HARD, lip: 1.1, c: 0x824a33 },
  { y: 123, run: 0.95, lip: -0.7, c: 0x6d4130 },
  { y: 131, run: HARD, lip: 0.9, c: 0x864e37 },
  { y: 167, run: 2.3, lip: -1.3, c: 0x6c4030 },
  { y: 172, run: HARD, lip: 1.0, c: 0x8b523a },
  { y: 205, run: 2.1, lip: -1.3, c: 0x71442f },
  { y: 210, run: HARD, lip: 1.0, c: 0x8f563c },
  // the cap of the mesas stands out over a dark soft bed
  { y: 236, run: 0.1, lip: -2.0, c: 0x66392c },
  { y: 240.5, run: HARD, lip: 1.5, c: 0x966045 },
  { y: 249, run: 0.8, lip: 0, c: 0x7c4b38 },
  { y: 262, run: HARD, lip: 0.7, c: 0x84492f },
  // one thin pale bed on a ledge: the broken line that ties every butte and needle to the next
  // (its white is painted by the rock's material in lenses, `SEAMS`: here is the sandstone between them)
  { y: 285, run: 1.3, lip: 0.2, c: 0x96603f },
  { y: 288.5, run: HARD, lip: 0.9, c: 0x8a5038 },
  { y: 311, run: 1.6, lip: -1.1, c: 0x6d4030 },
  { y: 315, run: HARD, lip: 1.0, c: 0x8f563e },
  { y: 338, run: 2.3, lip: -1.3, c: 0x714433 },
  { y: 346, run: HARD, lip: 1.0, c: 0x935840 },
  { y: 365, run: HARD, lip: 1.8, c: 0x9d674b },
  { y: 372, run: 1.1, lip: -0.9, c: 0x6e4032 },
  { y: 382, run: HARD, lip: 0.9, c: 0x8c5238 },
  { y: 404, run: 2.0, lip: -1.2, c: 0x6b3f2f },
  { y: 409, run: HARD, lip: 1.0, c: 0x90563c },
  { y: 429, run: HARD, lip: 1.6, c: 0x9a644a },
  { y: 436, run: 1.4, lip: -0.9, c: 0x704132 },
  { y: 444, run: HARD, lip: 0.9, c: 0x8b5037 },
  { y: 470, run: 1.4, lip: -0.9, c: 0x6a3c2e },
  { y: 474, run: HARD, lip: 1.0, c: 0x8f543d },
];

/** The pale beds: middle and greatest thickness, metres. They swell and pinch out along a wall, so none is a stripe. */
export const SEAMS = [
  { y: 286.8, t: 4.6 },
  { y: 110.5, t: 3.6 },
];

/** Top of the table. */
export const BEDS_TOP = 512;

/** How far the beds have rolled at a place: take it off a world height to get the height in the rock. */
export function dip(x: number, z: number): number {
  return 1.9 * Math.sin(0.042 * x + 0.024 * z) + 1.15 * Math.sin(0.055 * z - 0.028 * x);
}

/** The index of the bed at a height in the rock. */
export function bedAt(h: number): number {
  let lo = 0;
  let hi = BEDS.length - 1;
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    if (BEDS[m]!.y <= h) lo = m;
    else hi = m - 1;
  }
  return lo;
}

export const bedTop = (i: number): number => (i + 1 < BEDS.length ? BEDS[i + 1]!.y : BEDS_TOP);
export const isHard = (i: number): boolean => BEDS[i]!.run <= HARD;

/**
 * The rock's courses: each hard bed is laid in lengths of five to eleven metres,
 * and the joints that break its face run from one parting to the next, not up
 * the whole cliff. The foot of each course, ascending, and the bed it is in.
 */
export const COURSES: { y: number; bed: number }[] = [];
{
  let k = 0;
  for (let i = 0; i < BEDS.length; i++) {
    const a = BEDS[i]!.y;
    const b = bedTop(i);
    if (!isHard(i)) {
      COURSES.push({ y: a, bed: i });
      continue;
    }
    // (by a fixed walk through a few lengths, so no two cliffs are laid alike)
    const LEN = [9, 6.5, 11, 5.5, 8, 12.5, 7];
    let y = a;
    while (y < b) {
      COURSES.push({ y, bed: i });
      const left = b - y;
      const l = LEN[k++ % LEN.length]!;
      y = left - l < 4.5 ? b : y + l;
    }
  }
}
