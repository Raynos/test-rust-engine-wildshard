// What a seed becomes, before anything is built. The first nine seeds are nine different lands, and every 81
// seeds in a row hold every pair of choices at least once: nine lands and nine features with three levels each.
import { Rng } from './core.ts';

export const LANDS = ['plain', 'islands', 'canyon', 'forest', 'city', 'dunes', 'mountains', 'stacked', 'seacaves'] as const;
export type Land = (typeof LANDS)[number];
export const TIERS = ['light', 'middling', 'heavy'] as const;
export type Tier = (typeof TIERS)[number];
/** Each feature's three levels, in words. */
export const FEATURES = {
  water: ['none', 'river or lake', 'sea'],
  movers: ['none', 'a few', 'many'],
  spaces: ['one', '2 or 3', '4 to 9'],
  overhang: ['none', 'rock past the edge', 'piers past the edge'],
  edges: ['low', 'high on one side', 'high all round'],
  grass: ['none', 'thin', 'thick'],
  pictures: ['none', 'some', 'many'],
  shaders: ['few', 'some', 'many'],
  light: ['day', 'low sun', 'night or mist'],
} as const;
export type Feature = keyof typeof FEATURES;
export type Level = 0 | 1 | 2;
export interface Plan extends Record<Feature, Level> { seed: number; land: Land; tier: Tier }

/**
 * A seed's place in its block of 81 is four digits in base 3. A feature is a sum of those digits, times these numbers,
 * modulo 3. No two rows are multiples of each other and none uses only the first two digits, which pick the land, so
 * any two features (or a feature and the land) take every pair of values equally often.
 */
const ROWS: Record<Feature, readonly [number, number, number, number]> = {
  water: [1, 1, 1, 0], movers: [1, 2, 0, 1], spaces: [0, 1, 1, 1], overhang: [1, 0, 1, 2], edges: [2, 1, 0, 1],
  grass: [0, 1, 1, 2], pictures: [1, 0, 2, 2], shaders: [1, 1, 0, 1], light: [0, 1, 0, 1],
};
/** Of 81: 57 light, 20 middling and 4 heavy, which is 70, 25 and 5 in a hundred. */
const HEAVY = 4, MIDDLING = 20;

export function planOf(seed: number, force: Partial<Plan> = {}): Plan {
  if (!Number.isInteger(seed) || seed < 1) throw new Error(`the seed is ${seed}: give a whole number from 1`);
  const n = (seed - 1) % 81, block = (seed - 1 - n) / 81, d = [n % 3, Math.floor(n / 3) % 3, Math.floor(n / 9) % 3, Math.floor(n / 27)], shift = new Rng(block, 'block');
  const levels = Object.fromEntries((Object.keys(ROWS) as Feature[]).map((k) => [k, (ROWS[k].reduce((s, v, i) => s + v * d[i], 0) + (block ? shift.int(0, 2) : k === 'water' ? 1 : 0)) % 3])) as Record<Feature, Level>;
  const rank = new Rng(block, 'sizes').shuffle(Array.from({ length: 81 }, (_, i) => i))[n], tier: Tier = rank < HEAVY ? 'heavy' : rank < HEAVY + MIDDLING ? 'middling' : 'light';
  return { seed, land: LANDS[d[0] + 3 * d[1]], tier, ...levels, ...force };
}

/** Pairs of choices that these plans never show together. */
export function missingPairs(plans: readonly Plan[]): string[] {
  const names = ['land', ...Object.keys(ROWS)] as ('land' | Feature)[], values = (k: 'land' | Feature): readonly (string | number)[] => (k === 'land' ? LANDS : [0, 1, 2]), out: string[] = [];
  names.forEach((a, i) => { for (const b of names.slice(i + 1)) {
    const seen = new Set(plans.map((p) => `${p[a]}/${p[b]}`));
    for (const x of values(a)) for (const y of values(b)) if (!seen.has(`${x}/${y}`)) out.push(`${a} ${x} with ${b} ${y}`);
  } });
  return out;
}
