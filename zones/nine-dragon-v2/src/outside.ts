// The city from outside: houses on the wall that closes the cell. From the other zones it was one flat face, 500 m long and up to 200 m high. V2 has no outside, so nothing of its own is
// moved or covered here: these stand past the border, on the city's half of the ring, over the verge and never over the road. Their paints are those of V2's own houses, and their windows too.
import { ROUND } from './edges.ts';
import type { City, Solid } from './room.ts';

type Side = 'north' | 'east' | 'south' | 'west';
const MIDDLE = 250;
/** m: from the border's wall (src/edges.ts, 250.005) outwards. The road's tarmac begins 23 m out, `tools/world/world.ts over` holds that */
export const OUT = { from: 250.02, least: 2.4, most: 10.5 } as const;
/** m: rock below, over the ring's own bank; a house is no lower than `storey` times three */
const FOOT = 17.6, STOREY = 3.1;
/** m: nothing stands so near to a gate's middle, nor lower than this over it */
export const GATE = { wide: 14, over: 48.6 } as const;
/** how high the border's wall is at a place, 0 where the city is open there (the gorge's two ends) */
export function wallAt(side: Side, s: number): number {
  // (the lines at a gate's two edges leave a seam of 0.6 m between them, where the wall goes on over the gate)
  return lineAt(side, s) || Math.min(lineAt(side, s - .7), lineAt(side, s + .7));
}
function lineAt(side: Side, s: number): number {
  let top = 0; for (const [of, ...line] of ROUND) if (of === side) for (let i = 1; i < line.length; i++) { const [a, , ha] = line[i - 1]!, [b, , hb] = line[i]!; if (s >= a && s <= b) top = Math.max(top, ha + (hb - ha) * (b > a ? (s - a) / (b - a) : 0)); }
  return top;
}
/** always the same number from 0 to 1 for the same two */
const odd = (a: number, b: number): number => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
let made: { city: City; list: Solid[] } | undefined;
export function outside(city: City): Solid[] {
  if (process.env.NINE_NO_OUTSIDE) return [];   // (for trials: what the houses cost)
  if (made?.city === city) return made.list; const list: Solid[] = [];
  // V2's own house paints, as often as it uses them
  const houses = city.solids.filter((b) => b.nth !== undefined && b.paint && b.paint.as >= 64 && b.paint.as < 76 && b.hy > 4).map((b) => b.paint!); if (!houses.length) return [];
  for (const [k, side] of (['north', 'east', 'south', 'west'] as const).entries()) {
    const wide = side === 'east' || side === 'west', sign = side === 'east' || side === 'south' ? 1 : -1;
    const put = (a: number, b: number, low: number, high: number, deep: number, paint: Solid['paint']): void => { const mid = sign * (OUT.from + deep / 2), h = deep / 2, w = (b - a) / 2, s = (a + b) / 2; list.push({ x: wide ? mid : s, y: (low + high) / 2 + MIDDLE, z: wide ? s : mid, hx: wide ? h : w, hy: (high - low) / 2, hz: wide ? w : h, paint, out: true } as Solid); };
    for (let s = -249, n = 0; s < 240; n++) {
      const r = (q: number): number => odd(n + k * 97, q), w = Math.min(10 + Math.floor(r(1) * 9), 249 - s), a = s, b = s + w; s = b; if (w < 10) break;
      const wall = Math.min(...[0, .25, .5, .75, 1].map((q) => wallAt(side, a + w * q))); if (wall < 34 || r(2) < .1) continue;   // (a gap now and then: there the rock shows)
      // the foot goes up and down with its neighbours, and half of the houses rise a little over the wall
      let y = FOOT + Math.floor((Math.sin(n * .55 + k) * .5 + .5) * 5 + r(3) * 4) * STOREY; if (wide && a < GATE.wide && b > -GATE.wide) y = Math.max(y, GATE.over);
      const top = wall + (r(4) < .5 ? Math.ceil(r(5) * 3) * STOREY : -.4); let deep: number = OUT.least + 3 + r(6) * (OUT.most - OUT.least - 3), i = 0;
      // what carries the lowest house: a slab, and three brackets out of the rock (whoever comes by the road looks at it from below)
      if (top - y > 3 * STOREY) { const at = houses[Math.floor(r(30) * houses.length)]!, stone = { as: 16, tint: at.tint }; put(a + .02, b - .02, y - .7, y, deep + .5, stone); for (const q of [.12, .5, .88]) put(a + w * q - .45, a + w * q + .45, y - 2.6, y - .7, deep * .7, stone); }
      while (top - y > 3 * STOREY && i < 12) {
        const left = top - y; let high = Math.floor(4 + r(10 + i) * 6) * STOREY; if (left - high < 3 * STOREY) high = left; const paint = houses[Math.floor(r(30 + i) * houses.length)]!, inset = i && r(50 + i) < .4 ? 1.5 : 0;
        put(a + inset, b - inset * (r(70 + i) < .5 ? 0 : 1), y, y + high, deep, { as: paint.as, tint: paint.tint, pitch: 2.9 });
        // a ledge under the next house: its roof where that one steps back
        const out = Math.min(deep + .9, OUT.most + .9); put(a + .02, b - .02, y + high - .5, y + high + .3, out, { as: 16, tint: paint.tint });
        y += high; deep = Math.max(OUT.least, deep - r(90 + i) * 2.6 + (r(110 + i) < .25 ? 2.2 : 0)); deep = Math.min(deep, OUT.most); i++;
      }
    }
  }
  made = { city, list }; return list;
}
