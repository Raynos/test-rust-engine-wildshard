// The colours that lamp light has in this zone. A face keeps one of them and how strong it is there: three numbers per corner would make the file larger.
type C = readonly [number, number, number];

/** Taken from the light of all lamps on every triangle of what people built, as the 56 that come nearest to all of it, one after another along the shortest way through them: far off the cook
 *  joins corners of different faces, and what lies between two numbers is then a colour between two colours. The room has orange, cream, red, blue and
 *  green lamps, and most faces see several. With one orange for all, and one blue round the lode, a grey crate under a cream lamp was orange. */
const SEEN: readonly C[] = [
  [1, .07, .03], [1, .19, .03], [1, .26, .09], [1, .35, .05], [1, .38, .08], [1, .43, .13], [1, .36, .17], [1, .45, .2],
  [1, .5, .24], [1, .55, .29], [1, .5, .33], [1, .46, .3], [1, .32, .29], [1, .29, .44], [1, .49, .42], [1, .55, .52],
  [1, .49, .59], [1, .59, .63], [1, .65, .75], [1, .73, .86], [.97, .78, 1], [.87, .7, 1], [.73, .65, 1], [.61, .59, 1],
  [.6, .67, 1], [.68, .84, 1], [.67, 1, 1], [.67, 1, .81], [.76, 1, .84], [.97, 1, .87], [.89, .91, 1], [1, .94, 1],
  [1, .87, .87], [1, .8, .76], [1, .75, .65], [1, .7, .56], [1, .68, .45], [1, .61, .38], [1, .94, .5], [.81, 1, .56],
  [.6, 1, .58], [.47, 1, .58], [.39, 1, .71], [.27, 1, .65], [.13, 1, .44], [.17, .86, 1], [.31, .84, 1], [.43, .92, 1],
  [.45, .76, 1], [.5, .6, 1], [.41, .54, 1], [.37, .6, 1], [.29, .58, 1], [.33, .48, 1], [.16, .36, 1], [.35, .25, 1],
];
const lum = (c: ArrayLike<number>): number => c[0] * .2126 + c[1] * .7152 + c[2] * .0722;
/** All equally bright to the eye, so that a light's strength is a number of its own. */
export const HUES: readonly C[] = SEEN.map((c) => c.map((v) => v / lum(c)) as unknown as C);
/** How strong light is. */
export const strength = lum;
const off = (light: readonly number[], hue: number): number => { const k = lum(light); return Math.max(...HUES[hue].map((h, c) => Math.abs(h * k - light[c]))); };
/** The colour for a triangle in this light: one that a neighbour has already, if nobody could tell, and else the nearest. */
export function hueOf(light: readonly number[], near: Iterable<number>): number {
  let best = 0, least = Infinity; for (const h of near) { const d = off(light, h); if (d < least) { least = d; best = h; } }
  if (least <= .008 + .025 * Math.max(...light)) return best;
  for (let h = 0; h < HUES.length; h++) { const d = off(light, h); if (d < least) { least = d; best = h; } } return best;
}
