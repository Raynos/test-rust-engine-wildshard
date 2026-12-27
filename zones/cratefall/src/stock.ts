// The room grows every tree, bush and rock anew. The travel version grows a few of each kind and stands them again and again,
// turned and sized, so that each is stored once.
import { Rng } from './room/core/util.ts';
import type { Geo } from './room/gfx/geo.ts';
import { travel } from './travel.ts';

/** Builds one of `many` of a kind at size `s`; in the full version simply one more. `own` is the size at which it is grown. */
export function stock<T>(g: Geo, r: Rng, kind: number, many: number, s: number, make: (r: Rng, s: number) => T, own = 1): T {
  if (!travel.on) return make(r, s);
  const seed = 7001 + kind * 100 + r.int(0, many - 1); g.push().scale(s / own); const made = make(new Rng(seed), own); g.pop(); return made;
}
