// How far off small things are gone. The room's own rules: a piece is seen as far off as `SHOWS` times its width, where it is half a pixel wide on 1080 lines (its src/look/far/hand-over.ts), and the
// small goods of the rooms that stand open are gone 20 m off (its src/zone/rooms/open/near.ts). Nothing here goes sooner than there.
export const SHOWS = 1700;
/** it starts to get thin at this part of the way */
const FROM = .78;
/** m: what is wider than the last of these stays as long as its block */
export const NARROW = [{ wide: .05 }, { wide: .08 }] as const;
/** For a block that reaches `reach` metres from its middle, with things up to `wide` metres wide: by its middle it goes, and the nearest of it is no nearer than the room allows */
export const goneFor = (wide: number) => (reach: number): { thin: number; gone: number } => ({ thin: wide * SHOWS * FROM + reach, gone: wide * SHOWS + reach });
/** m: by where a copy is gone that is `wide` metres wide in all, if it is thin enough to go before its district does */
export const thinGoes = (wide: number): number | undefined => { const n = NARROW.find((q) => wide < q.wide); return n && Math.ceil(n.wide * SHOWS); };
/** m: from here on the plain city stands in for a district, whole (`comes` in shaders/common.ts says when) */
export const STOOD_IN = 138;
/** For a block that reaches `reach` metres from its middle: it begins to go when the nearest of it is that far off, and at the latest as the largest block does */
export const blockGoes = (reach: number, last: readonly [number, number]): { thin: number; gone: number } => { const thin = Math.min(last[0], Math.ceil(STOOD_IN + reach)); return { thin, gone: Math.min(last[1], Math.ceil(thin / .8)) }; };
/** `size`: what is longer isn't small. They come and go thing by thing: what is shorter than `alone` metres goes with a larger thing up to `with` metres away. (The room has them gone at 20 m. `wshard check` asks for 30 m past what one may still stand at) */
export const GOODS = { size: 1.2, alone: .6, with: .6, thin: 44, gone: 56 } as const;
/** m: nothing that is a copy or a real house front begins to go nearer than the first, or is gone nearer than the second. The room changes both at 8 to 20 m. At 19 m a balcony is some
 *  280 pixels large in a picture 2,234 high, and it grew out of its wall in sight; at 56 m it is a third of that. The price, counted in the finished pack: of the house fronts up to 7,800 copies with 0.9 million triangles stand that near to
 *  one of eight places, and 9,700 with 0.3 million of the small goods, before what is hidden is left out */
export const NEAR = [44, 56] as const;
