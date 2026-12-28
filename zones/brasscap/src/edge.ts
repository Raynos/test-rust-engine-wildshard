// Where the zone's square cuts through the mesa, the rock is hollow. This closes the cut: a wall of the same rock wherever
// there is rock above the roads round the zone, and one across the mouth of each canyon, up to the banks of those roads.
import { MIDDLE } from '../shaders/common.ts';

/** A road's bank climbs or falls this much at most, so nothing further from 0 is hidden by it (zones/roads/bend.ts). */
export const BANK = 12;
/** Where a wall meets the rock it lies on the rock's own points on the border, so that both are one edge and can't part when detail changes.
 *  The rest of it keeps this far off the border: the cook holds everything on it in place, however far away. The road ring's own cliffs
 *  and lips stand 2 cm in (`IN` in tools/world/src/bank.ts), and two sheets of rock in one plane flicker. */
const TUCK = .05;
/** The gates' half width. The rock has narrow hollows under its ledges that run out through the cut; the wall closes them, but not the tunnel over the south road
 *  and the gap above it: one looks right through that from the north. */
const GATE = 14;
/** Only a hollow whose floor lies lower than this is closed. Further up the rock is whole behind the cut, and a wall there hangs before it like a strap, with sky between. */
const LEDGE = 14;
const TALL = 7, OUT = 1.1, SECTION = 125, WIDE = 6.25;
/** Where the plates under the road end, below the bank's own end at -12. */
const LOW = -12.4;
/** Beside a canyon the road's bank ends a little before the rock begins, and from inside one saw the sky under the road there. These plates close that:
 *  how deep each one goes, and its upper edge as places along the side and heights. That edge stays under the road, or inside the rock. */
const UNDER_ROAD: Partial<Record<Side, [number, [number, number][]][]>> = {};
/** A plate inside the rock, seen from the road, where the rock's upright edge steps back far away and one looked past it. */
const IN_ROCK: typeof UNDER_ROAD = {};
/** The canyon's floor runs out of the zone at the south-east corner. The cut leaves a scrap of it there, 5 m wide and 13 m under the road's bank, with rock on two
 *  sides and the canyon's mouths on the others: whoever slid in never got out on foot. Nothing belongs there, so rock fills it up to the bank. Heights by place, rows
 *  from north to south. The east and south rims lie on the border, on the bank's own points, so there is neither a step nor a slit; the others end inside the rock. */
export const FILLED: { x: readonly number[]; z: readonly number[]; high: readonly (readonly number[])[] } = {
  x: [242.5, 245, 247.5, MIDDLE], z: [242.5, 245, 247.5, MIDDLE],
  high: [[-10.2, -10.4, -10.4, -10.1468], [-10.4, -10.9, -11.4, -BANK], [-10.4, -11.1, -11.7, -BANK], [-10.2377, -11.3245, -BANK, -BANK]],
};
/** One edge of a rock triangle that lies in the cut: along the side, up, and whether the rock is under it. An upright one has both ends at one place along the side, and `under` says nothing. */
export interface Cut { a: [number, number]; b: [number, number]; under: boolean }
export type Side = 'west' | 'east' | 'north' | 'south';
export const SIDES: readonly Side[] = ['west', 'east', 'north', 'south'];
const AXIS = { west: [0, -1], east: [0, 1], north: [2, -1], south: [2, 1] } as const;

const upright = (c: Pick<Cut, 'a' | 'b'>): boolean => Math.abs(c.a[0] - c.b[0]) < 1e-5;
/** Finds the cuts of a clipped shape: `row` holds a place and more for each point. */
export function cutsOf(row: readonly number[], width: number, index: readonly number[], into: Record<Side, Cut[]>): void {
  for (const side of SIDES) {
    const [axis, sign] = AXIS[side], along = 2 - axis, on = (i: number): boolean => Math.abs(row[i * width + axis] - sign * MIDDLE) < 1e-4, at = (i: number): [number, number] => [row[i * width + along], row[i * width + 1]];
    for (let t = 0; t < index.length; t += 3) for (let k = 0; k < 3; k++) {
      const p = index[t + k], q = index[t + (k + 1) % 3], r = index[t + (k + 2) % 3]; if (!on(p) || !on(q) || on(r)) continue;
      const [a, b] = [at(p), at(q)]; if (upright({ a, b })) { into[side].push({ a, b, under: false }); continue; }
      // The way the face looks, up or down, from the turn of its corners.
      const u = [0, 1, 2].map((c) => row[q * width + c] - row[p * width + c]), v = [0, 1, 2].map((c) => row[r * width + c] - row[p * width + c]), ny = u[2] * v[0] - u[0] * v[2];
      into[side].push({ a: a[0] < b[0] ? a : b, b: a[0] < b[0] ? b : a, under: ny > 0 });
    }
  }
}

/** `leaf`: a thin piece that the road ring must not see (convert.ts gives it its name). */
export interface Wall { points: number[]; index: number[]; mouth: boolean; leaf?: true }
const wave = (s: number, y: number): number => .5 + .25 * Math.sin(s * .41 + y * .17 + 1.3) + .15 * Math.sin(s * .13 - y * .31) + .1 * Math.sin(s * 1.1 + y * .73);
interface Band { from: [number, number]; to: [number, number]; open: boolean }

/**
 * The walls of one side, in lengths of 125 m. Each is one joined surface: rows at the same heights all along, and points shared
 * between neighbours, so it has no slits, and far away it can become a few large triangles.
 */
export function walls(side: Side, found: readonly Cut[]): Wall[] {
  const cuts = found.filter((c) => !upright(c)), rises = found.filter((c) => Math.abs(c.a[0] - c.b[0]) < 4e-3);
  const [axis, sign] = AXIS[side], out: Wall[] = [];
  // The sections' own borders always stay: a cut that ends just before one must not take its place, or a slit is left there.
  const grid = Array.from({ length: 81 }, (_, i) => i * WIDE - MIDDLE), ends = cuts.flatMap((c) => [c.a[0], c.b[0]]).map((v) => Math.round(v * 1e4) / 1e4).filter((v) => Math.abs(v - (Math.round((v + MIDDLE) / WIDE) * WIDE - MIDDLE)) > 2e-3);
  const stops = [...new Set([...grid, ...ends])].sort((a, b) => a - b).filter((v, i, l) => !i || v - l[i - 1] > 2e-3);
  // Where the rock itself has a point, the wall takes exactly that one, or the cook takes them for two.
  const own = new Map<string, [number, number][]>(); for (const c of cuts) for (const p of [c.a, c.b]) { const k = String(Math.round(p[0] * 100)); own.set(k, [...(own.get(k) ?? []), p]); }
  const exact = (s: number, y: number): [number, number] => [-1, 0, 1].flatMap((o) => own.get(String(Math.round(s * 100) + o)) ?? []).filter((p) => Math.abs(p[0] - s) < 2.1e-3 && Math.abs(p[1] - y) < .02).sort((p, q) => Math.hypot(p[0] - s, p[1] - y) - Math.hypot(q[0] - s, q[1] - y))[0] ?? [s, y];
  const high = (c: Cut, s: number): number => c.a[1] + (c.b[1] - c.a[1]) * Math.min(1, Math.max(0, (s - c.a[0]) / (c.b[0] - c.a[0])));
  /** The bands of wall between each two neighbouring stops, from the bottom up. */
  const between = (mouth: boolean): { s0: number; s1: number; bands: Band[] }[] => stops.slice(0, -1).map((s0, i) => {
    const s1 = stops[i + 1], mid = (s0 + s1) / 2, here = cuts.filter((c) => c.a[0] < mid && c.b[0] > mid).sort((p, q) => high(p, mid) - high(q, mid)), bands: Band[] = [];
    // Rock lies below the lowest face, and air above the highest; between two faces the upper one says which.
    for (let k = 0; k <= here.length; k++) {
      const low = k ? here[k - 1] : null, top = here[k] ?? null, hollow = !!low && !!top && !top.under && Math.abs(mid) > GATE && high(low, mid) < LEDGE, rock = top ? top.under : false; if (mouth ? rock : !rock && !hollow) continue;
      const under = (s: number): number => (mouth ? (low ? high(low, s) - .1 : -MIDDLE) : Math.max(low ? high(low, s) : -Infinity, -BANK - 1)), over = (s: number): number => (mouth ? Math.min(top ? high(top, s) : Infinity, -BANK) : high(top!, s));
      const from = [under(s0), under(s1)] as [number, number], to = [over(s0), over(s1)] as [number, number]; if (to[0] - from[0] >= .02 || to[1] - from[1] >= .02) bands.push({ from, to, open: mouth ? !top || to[0] === -BANK && to[1] === -BANK : from[0] === -BANK - 1 && from[1] === -BANK - 1 });
    }
    return { s0, s1, bands };
  });
  const lengths = [false, true].map(between);
  // The heights at which the wall lies on the rock at each stop, on either side of it. A hollow may begin at a stop: the strip before it has to bend
  // where the strip after it does, or their one edge is two and there is a slit between them.
  const held = new Map<number, number[]>(), hold = (s: number, y: number): void => { const l = held.get(s) ?? [], h = exact(s, y)[1]; if (h > -BANK - .99 && !l.some((v) => Math.abs(v - h) < 2e-3)) held.set(s, [...l, h].sort((a, b) => a - b)); };
  for (const { s0, s1, bands } of lengths[0]) for (const b of bands) for (const e of [b.from, b.to]) { hold(s0, e[0]); hold(s1, e[1]); }
  // And where only one side has wall, and the rock ends upright there, that wall's end lies on the rock too. Where the rock only comes to a point, the wall's
  // end hangs free and stays off the border: an upright edge on it with no rock beside it parts from the road ring's when detail changes.
  const sides = new Map<number, [number, number][][]>(), note = (s: number, l: [number, number][]): void => { sides.set(s, [...(sides.get(s) ?? []), l]); };
  for (const { s0, s1, bands } of lengths[0]) { note(s0, bands.map((b) => [b.from[0], b.to[0]])); note(s1, bands.map((b) => [b.from[1], b.to[1]])); }
  const rock = (s: number, y: number): boolean => rises.some((c) => Math.abs(c.a[0] - s) < 2.1e-3 && y > Math.min(c.a[1], c.b[1]) - .02 && y < Math.max(c.a[1], c.b[1]) + .02);
  const ending = (s: number, y: number): boolean => rock(s, y) && (sides.get(s) ?? []).some((l) => !l.some(([from, to]) => y > from - .02 && y < to + .02));
  for (const mouth of [false, true]) for (let part = 0; part < (2 * MIDDLE) / SECTION; part++) {
    const w: Wall = { points: [], index: [], mouth }, known = new Map<string, number>(); out.push(w);
    // Rock faces out of the zone, a canyon's mouth into it.
    const flip = (sign > 0) === (axis === 0) !== mouth;
    // It starts at the ground above and swells a little below, so it stands before the plain cliff of the road's own bank.
    const point = (s: number, y: number): number => {
      const key = `${s} ${y.toFixed(2)}`; let j = known.get(key); if (j !== undefined) return j;
      const rests = mouth ? [] : held.get(s) ?? [], meets = rests.some((h) => Math.abs(h - y) < .02) || !mouth && ending(s, y), low = Math.max(-Infinity, ...rests.filter((h) => h < y)), top = Math.min(Infinity, ...rests.filter((h) => h > y));
      const d = sign * (meets ? MIDDLE : MIDDLE - TUCK + (mouth ? 0 : Math.max(0, Math.min(1, (top - y) / 2.5, (y - low) / 2.5)) * (.25 + OUT * wave(s, y))));
      const [a, h] = meets ? exact(s, y) : [s, y];
      known.set(key, (j = w.points.length / 3)); w.points.push(...(axis === 0 ? [d, h, a] : [a, h, d])); return j;
    };
    const face = (a: number, b: number, c: number): void => { if (a !== b && b !== c && c !== a) w.index.push(...(flip ? [a, c, b] : [a, b, c])); };
    /** The points up one stop: its ends, and the rows between them. */
    const column = (s: number, from: number, to: number): [number, number][] => {
      const rests = mouth ? [] : held.get(s) ?? [], ys = [from, ...rests.filter((h) => h > from + .02 && h < to - .02)]; for (let y = (Math.floor(from / TALL) + 1) * TALL; y < to - .3; y += TALL) if (y > from + .3 && !rests.some((h) => Math.abs(h - y) < .3)) ys.push(y); if (to > from) ys.push(to);
      return ys.sort((a, b) => a - b).map((y) => [y, point(s, y)]);
    };
    /** Fills between two stops, from the bottom up. */
    const strip = (l: [number, number][], r: [number, number][]): void => {
      for (let i = 0, k = 0; i + 1 < l.length || k + 1 < r.length;) if (k + 1 < r.length && (i + 1 >= l.length || r[k + 1][0] <= l[i + 1][0])) { face(l[i][1], r[k][1], r[k + 1][1]); k++; } else { face(l[i][1], r[k][1], l[i + 1][1]); i++; }
    };
    for (let bin = 0; bin < SECTION / WIDE; bin++) {
      const b0 = part * SECTION + bin * WIDE - MIDDLE, b1 = b0 + WIDE, at = stops.filter((v) => v > b0 - 1e-6 && v < b1 + 1e-6);
      const strips = lengths[mouth ? 1 : 0].filter((q) => q.s0 > b0 - 1e-6 && q.s1 < b1 + 1e-6);
      const fill = (s0: number, s1: number, a: [number, number], b: [number, number]): void => {
        const [l, r] = [0, 1].map((e) => (b[e] <= a[e] ? null : column(e ? s1 : s0, a[e], b[e])));
        const end = (e: 0 | 1): [number, number][] => [[a[e], point(e ? s1 : s0, a[e])]];
        strip(l ?? end(0), r ?? end(1));
      };
      // Where the wall is one plain piece here, only the rows along the ground follow every bend of it; the rest is wide squares.
      const plain = strips.every((q) => q.bands.length === 1 && q.bands[0].open), all = strips.flatMap((q) => q.bands), lo = -BANK - 1, hi = -BANK;
      const line = !plain ? NaN : mouth ? (Math.floor(Math.max(...all.flatMap((b) => b.from)) / TALL) + 1) * TALL : Math.floor((Math.min(...at.flatMap((s) => held.get(s) ?? [])) - 3) / TALL) * TALL;
      if (plain && (mouth ? line < hi - TALL : line > lo + TALL)) {
        const seam = at.map((s) => point(s, line));
        const [from, to] = mouth ? [line, hi] : [lo, line], l = column(at[0], from, to), r = column(at[at.length - 1], from, to);
        // The row at the seam meets every point of it.
        if (mouth) { strip(l.slice(1), r.slice(1)); const up = r[1][1]; for (let i = 0; i + 1 < seam.length; i++) face(seam[i], seam[i + 1], up); face(seam[0], up, l[1][1]); }
        else { const n = l.length - 2; strip(l.slice(0, n + 1), r.slice(0, n + 1)); const foot = l[n][1]; face(foot, r[n][1], seam[seam.length - 1]); for (let i = seam.length - 1; i > 0; i--) face(foot, seam[i], seam[i - 1]); }
        for (const { s0, s1, bands: [b] } of strips) fill(s0, s1, mouth ? b.from : [line, line], mouth ? [line, line] : b.to);
      } else for (const { s0, s1, bands } of strips) for (const b of bands) fill(s0, s1, b.from, b.to);
    }
  }
  for (const [plates, mouth, tuck] of [[UNDER_ROAD[side], true, .015], [IN_ROCK[side], false, .2]] as const) for (const [low, top] of plates ?? []) {
    const w: Wall = { points: [], index: [], mouth, leaf: true }, d = sign * (MIDDLE - tuck), flip = (sign > 0) === (axis === 0) !== mouth; out.push(w);
    for (const [s, h] of top) for (const y of [low, h]) w.points.push(...(axis === 0 ? [d, y, s] : [s, y, d]));
    for (let i = 0; i + 1 < top.length; i++) { const [a, b, c, e] = [0, 1, 2, 3].map((k) => i * 2 + k); w.index.push(...(flip ? [a, e, c, a, b, e] : [a, c, e, a, e, b])); }
  }
  if (side === 'east') {
    const { x, z, high: rows } = FILLED, w: Wall = { points: [], index: [], mouth: true, leaf: true }, n = x.length; out.push(w);
    z.forEach((b, j) => x.forEach((a, i) => w.points.push(a, rows[j][i], b)));
    for (let j = 0; j + 1 < z.length; j++) for (let i = 0; i + 1 < n; i++) { const a = j * n + i; w.index.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); }
  }
  if (side === 'south') out.push(behindRim(cuts, false), behindRim(cuts, true));
  return out.filter((w) => w.index.length);
}

/** From where to where the south's rim gets strips of rock behind it. It drops by 30 m within a step there, more than once, and in the coarser shapes land and wall end apart from each other.
 *  `ledge`: rock thinner than this, with air under it, is a ledge. */
const STRIP = { from: 180, to: 230, every: .25, out: .1, thick: .06, deep: 3, wide: .3, steep: 1.5, under: .05, ledge: 4 } as const;
/**
 * A strip of rock just outside the south's border, right behind the wall's face, which shows to both sides: whichever of land and wall ends lower in a coarser
 * shape, one looks onto rock there and not into the sky. Where the rim falls steeply it reaches a foot past it to the side, elsewhere it stays under it.
 * One follows the topmost rim, and one (`below`) the rock under the ledges, so that the hollows between them stay open.
 */
export function behindRim(cuts: readonly Cut[], below: boolean): Wall {
  const w: Wall = { points: [], index: [], mouth: false, leaf: true }, n = Math.round((STRIP.to - STRIP.from) / STRIP.every), out = MIDDLE + STRIP.out + (below ? .02 : 0);
  const rim = (s: number): number => {
    const l = cuts.filter((c) => !upright(c) && c.a[0] <= s && c.b[0] >= s).map((c) => ({ y: c.a[1] + (c.b[1] - c.a[1]) * (s - c.a[0]) / (c.b[0] - c.a[0]), under: c.under })).sort((p, q) => q.y - p.y);
    let i = 0; if (below) while (l[i + 2] && l[i].under && !l[i + 1].under && l[i].y - l[i + 1].y < STRIP.ledge) i += 2;
    return l[i]?.y ?? NaN;
  };
  for (let i = 0; i <= n; i++) {
    const s = STRIP.from + i * STRIP.every, near = Array.from({ length: 25 }, (_, k) => rim(s + (k / 12 - 1) * STRIP.wide)).filter(Number.isFinite), top = Math.max(...near), foot = Math.min(...near);
    const high = top - foot > STRIP.steep ? top : rim(s) - STRIP.under, low = foot - STRIP.deep;
    if (!Number.isFinite(high) || !Number.isFinite(low)) throw new Error(`The south's rim has no height at ${s} m`);
    for (const d of [out + STRIP.thick, out]) w.points.push(s, low, d, s, high, d);
    if (!i) continue;
    // The face towards the road, and the one towards the land.
    const a = i * 4 - 4, b = i * 4; w.index.push(a, b, b + 1, a, b + 1, a + 1, a + 2, b + 3, b + 2, a + 2, a + 3, b + 3);
  }
  return w;
}
