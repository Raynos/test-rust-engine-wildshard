// What stands on the line where the road ring meets a zone's own land: a cliff where the verge can't climb far enough,
// and a lip that closes the slit between the two.
//
// The verge takes its height from the land's edge, smoothed and never too steep, so the two miss each other by up to half
// a metre, and even where they touch, two meshes that only touch let the sky through. The lip runs
// from the verge's edge up past the land or down below it, then 1 m in under the land.
//
// Each side is one joined strip that shares every point with the verge. The cook keeps the line at 250 m whole at every
// step, and no point on it may leave it. So the verge's edge alone lies on the line; all the rest stands 2 cm further in.
import { SIDE, VOID } from '../../../zones/roads/bend.ts';
import type { Column, Flank, Upright } from './flank.ts';
import type { Side } from './solid.ts';

/** How far the lip reaches in under the land, and how far below it stays: at the border, and at its inner line. */
export const REACH = 1, UNDER = 0.25, DEEP = 0.45, IN = 0.02;
/** Where it goes up past the land it dives again within this, too steeply to lie in the land's own plane. */
const STEEP = 0.35;
/** It goes up no more than this. What is further off is a rock overhead, or a pit that the zone has walls for. */
const UP = 1.5, DOWN = 12;
/** More points stand where the land's edge isn't straight between two of the verge's. */
const HALVES = 2, STRAIGHT = 0.02;
/** The road's own end. Nothing may stand up here. */
export const GATE = 5;
/** What stands out from the reading beside it by more than this is a post or a pit, not the land's edge. */
export const SPIKE = 20;
/** At a gate the floor is short: decks and boards have undersides of their own. */
const SHORT = 0.3;
/** A cliff has a row for so many metres, and no more rows than this. One this tall bulges in full, a lower one less, and always out
 * over the verge: inside the border it would come through the land's own slope. */
const ROW = 1.5, ROWS = 8, BULGE = 4;

/** A cliff that stands back behind a rock leans out to the land's edge over its last metres. */
export const LEAN = 1.5;

/** Where a zone has no land at its edge, the rock under the road hangs free. It has this many rows, ends unevenly, in tongues and points round `VOID`,
 * and draws back under the road by so many metres on its way down. Its ledges jut out over the rock below them, wavy along the wall; what is under
 * one leans out again so steeply that whoever falls past lands on none. */
const LEDGES = [4, 10.5, 18, 26.5, 36, 46.5, 58], LEDGE = 1.1, BACK = 9, FREE_ROWS = LEDGES.length * 2 + 1;
/** Under a gate the wall of such a side goes on, this far out from the border: behind the gate's island, which is cut off right on the line, and behind its sill.
 * It does so where rock hangs free on both sides of the gate, no further apart than `WIDE`, and from `CLEAR` metres off the gate's middle at the least: the sill is 9.6 wide to either side. */
const OUT = 0.25, WIDE = 60, CLEAR = 12, SILL = 9.6;
const cusp = (v: number): number => 1 - Math.abs(Math.sin(v));
/** How much further down than `VOID` it hangs at a place. Nothing at the corners, where two sides share an upright. */
export const hang = (side: Side, s: number): number => {
  const a = { north: 0.4, east: 1.7, south: 2.9, west: 4.3 }[side];
  return Math.min(1, (SIDE - Math.abs(s)) / 14) * (24 * cusp(s * 0.043 + a) ** 1.6 + 11 * cusp(s * 0.157 + a * 2.3) ** 2 + 3 * Math.sin(s * 0.71 + a) - 13);
};
/** Near a corner two sides share an upright: there the wall is plain. */
const calm = (s: number): number => Math.min(1, (SIDE - Math.abs(s)) / 14);
/** How far down row `k` lies, of 1, on rock that hangs `tall` metres: rows go in pairs, a ledge's edge and the hollow right below it. Ledges run
 * on level past the foot's points and end at it, as layers do. */
const layer = (s: number, k: number, tall: number): number => {
  const even = k / FREE_ROWS, n = Math.floor((k - 1) / 2); if (k <= 0 || k >= FREE_ROWS) return even;
  const down = LEDGES[n] + 1.7 * Math.sin(s * 0.047 + n * 0.7) + 0.7 * Math.sin(s * 0.19 + n * 0.5) + ((k - 1) % 2) * 1.5;
  return even + (Math.min(down, tall - (FREE_ROWS - k) * 0.3) / tall - even) * calm(s);
};
/** How far row `k` stands back under the road, `t` of the way down. */
const under = (s: number, k: number, t: number, tall: number): number => {
  const n = Math.floor((k - 1) / 2), ledge = k > 0 && k < FREE_ROWS ? ((k - 1) % 2 ? 1 : -1) * LEDGE * (0.4 + 0.6 * Math.abs(Math.sin(s * 0.083 + n * 1.9))) * Math.min(1, Math.max(0, (tall - LEDGES[n] - 3) / 5)) : 0, y = t * tall / 60;
  return calm(s) * Math.max(0, Math.min(1, y * 8) * (BACK * y ** 1.4 + 1.2 + 0.7 * Math.abs(Math.sin(s * 0.41 + n))) + ledge);
};

/** Where the land crosses the verge between two places along a side, each with the heights of verge and land; null if it doesn't, or so near to one of them that it is that one. */
export function crossing(a: readonly [number, number, number], b: readonly [number, number, number]): number | null {
  const da = a[2] - a[1], db = b[2] - b[1]; if (da * db >= 0) return null;
  const s = a[0] + (b[0] - a[0]) * da / (da - db); return s - a[0] > 2e-3 && b[0] - s > 2e-3 ? s : null;
}

export interface Sheet { pos: number[]; uv: number[]; tris: number[] }
export interface Bank { stops: number[]; cliff: Sheet; lip: Sheet; /** The cliff's faces that look out to the road: walls stand on these alone. */ road: number[]; /** What gave its tall part a shape. */ flank?: Flank }

/** What the bank has to know of a zone. */
export interface Beside {
  /** The top of the land at a place in the zone. */
  ground: (x: number, z: number) => number | null;
  /** The height a cliff ends at, how far in from the border it stands, and how tall its part is that leans out to the land's edge; null where there is none. */
  cliff: (along: number) => { top: number; back: number; neck?: number } | null;
  /** Whether the zone has a wall of its own at a place on its border, seen from the road. */
  wall: (along: number, y: number) => boolean;
  /** Where the zone's own wall takes over below a place on its border, if it has one that faces the zone. */
  below: (along: number, y: number, most: number) => number | null;
  /** Its cliffs are flat, for stones will stand on them. */
  flat?: boolean;
  /** Its tall cliffs stand out over the bank in a shape of their own: flank.ts. Given all points along the side, it has a column for each that takes part. */
  shape?: (ups: Upright[]) => Flank;
  /** Behind such a shape the line itself is closed as well, by a plain sheet: the land there is open. */
  shell?: boolean;
}

/**
 * `edge` is the ring's own edge: places along the side and their heights, in order. The third number is the height of a point
 * that the land has there as well, on its own edge; `joined` says whether the land runs straight from one of those to the next.
 */
export function bankFor(side: Side, edge: readonly (readonly [number, number, (number | null)?])[], { ground, cliff, wall, below, flat, shape, shell }: Beside, joined: (a: readonly [number, number], b: readonly [number, number]) => boolean = () => false): Bank {
  const wide = side === 'west' || side === 'east', sign = side === 'west' || side === 'north' ? -1 : 1, held = (v: number): number => Math.max(0.02 - SIDE, Math.min(SIDE - 0.02, v));
  // A side stops just short of the corner, or its end would lie on the other side's line. What stands out over the verge goes on past the
  // corner by as much, to where the other side's cliff stands: there the two share their last upright, or a slit would stay open between them.
  const place = (along: number, inwards: number): [number, number] => { const d = SIDE - inwards, end = SIDE - (inwards > 0 ? IN : inwards), a = Math.abs(along) > SIDE - 1e-3 ? Math.sign(along) * end : Math.max(-end, Math.min(end, along)); return wide ? [sign * d, a] : [a, sign * d]; };
  const land = (along: number, inwards: number): number | null => { const [x, z] = place(held(along), Math.max(0.02, inwards)); return ground(x, z); };

  // The edge's points, and more where the land bends or crosses the ring.
  const stops: { s: number; ring: number; top: number; back: number; own: boolean; body: number; neck?: number; /** It hangs free. */ free?: boolean; /** The verge crosses the land here. */ crossing?: boolean }[] = [], stop = (s: number, ring: number, shared: number | null = null): void => {
    if (shared !== null) { const c = cliff(s), b = c?.back ?? 0, neck = c?.neck ?? LEAN; stops.push({ s, ring, top: shared, back: 0, own: true, body: b > IN && Math.abs(shared - ring) > neck ? b : 0, neck }); return; } // A reading is the middle one of five, and a cliff has to end at the land's very edge.
    const c = cliff(s), own = c && land(s, 0); if (c && own === null && Math.abs(c.top - VOID) < 1e-3) { stops.push({ s, ring, top: VOID - hang(side, s), back: c.back, own: false, body: 0, free: c.back <= IN }); return; } if (c && own !== null && Math.abs(own - c.top) < SPIKE && (own - ring) * (c.top - ring) > 0) c.top = own;
    stops.push({ s, ring, ...(c && Math.abs(c.top - ring) > 1e-3 ? c : { top: ring, back: 0 }), own: false, body: 0 }); };
  const span = (a: readonly [number, number, (number | null)?], b: readonly [number, number, (number | null)?], more: number): void => {
    if (a[2] != null && b[2] != null && joined([a[0], a[2]], [b[0], b[2]])) { stop(...b); return; }
    const ya = land(a[0], 0), yb = land(b[0], 0), at = (t: number): [number, number, null?] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const bent = b[0] - a[0] > 0.6 && [0.25, 0.5, 0.75].some((t) => { const y = land(at(t)[0], 0); return y !== null && ya !== null && yb !== null && Math.abs(y - (ya + (yb - ya) * t)) > STRAIGHT; });
    if (more && bent) { span(a, at(0.5), more - 1); span(at(0.5), b, more - 1); } else stop(...b);
  };
  if (edge.length) stop(...edge[0]);
  for (let i = 1; i < edge.length; i++) span(edge[i - 1], edge[i], HALVES);
  // Where the land goes from over the verge to under it between two stops, the cliff has a point right there: a sheet from the one's top to the other's foot would close neither side.
  for (let i = stops.length - 1; i > 0; i--) { const a = stops[i - 1], b = stops[i], s = crossing([a.s, a.ring, a.top], [b.s, b.ring, b.top]); if (s !== null) { const y = a.ring + (b.ring - a.ring) * (s - a.s) / (b.s - a.s); stops.splice(i, 0, { s, ring: y, top: y, back: 0, own: false, body: 0, crossing: true }); } }

  /** Between a stop and the one before, the bank ends in the land's own edge, so there's no slit to close. */
  const shut = (i: number): boolean => i > 0 && stops[i - 1].own && stops[i].own && joined([stops[i - 1].s, stops[i - 1].top], [stops[i].s, stops[i].top]);
  /** The lowest land between the neighbours of a stop, from the border to the inner line. */
  const lowest = (i: number): number | null => {
    const from = stops[Math.max(0, i - 1)].s, to = stops[Math.min(stops.length - 1, i + 1)].s; let low: number | null = null;
    for (let s = from; s <= to + 1e-6; s += 0.3125) for (let d = 0; d <= REACH; d += 0.25) { const y = land(s, d); if (y !== null && (low === null || y < low)) low = y; }
    return low;
  };
  const empty = (): Sheet => ({ pos: [], uv: [], tris: [] }), out: Bank = { stops: stops.map((s) => s.s), cliff: empty(), lip: empty(), road: [] };
  const point = (to: Sheet, along: number, inwards: number, y: number, uv: [number, number]): number => { const [x, z] = place(along, inwards); to.uv.push(...uv); return to.pos.push(x, y, z) / 3 - 1; };
  // Which way round a face goes depends on the side: up, into the zone, or out to the road.
  const face = (to: Sheet, a: number, b: number, c: number, towards: 'up' | 'in' | 'out'): void => {
    if (a === b || b === c || c === a) return;
    const p = to.pos, u = [0, 1, 2].map((k) => p[b * 3 + k] - p[a * 3 + k]), v = [0, 1, 2].map((k) => p[c * 3 + k] - p[a * 3 + k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    if (Math.hypot(...n) < 1e-6) return;
    // The step at the verge's height, where a cliff stands back, looks to neither side: it's seen from above.
    const facing = towards === 'up' || (to === out.cliff && Math.abs(n[1]) > 0.999 * Math.hypot(...n)) ? n[1] : n[wide ? 0 : 2] * sign * (towards === 'in' ? -1 : 1);
    to.tris.push(a, ...(facing > 0 ? [b, c] : [c, b]));
  };

  // A cliff runs on to the next reading, past where the zone's own wall begins. There it just ends, and doesn't come down to
  // the verge through that wall.
  const ends = (i: number): boolean => i > 0 && [[i - 1, i], [i, i - 1]].some(([a, b]) => Math.abs(stops[a].top - stops[a].ring) > UP && !stops[b].own && !stops[b].crossing && Math.abs(stops[b].top - stops[b].ring) < 1e-6);

  // Cliffs: up or down from the verge, with as many rows as they are tall, filled between columns of unlike length.
  // At a corner a cliff steps out over the verge within a hand's breadth, and in again at its top: the other side's has other rows, and would step out elsewhere.
  const steps = (s: number, rows: number, tall: number): number[] => { const even = Array.from({ length: rows + 1 }, (_, k) => k / rows), hand = 0.1 / tall; return Math.abs(s) > SIDE - 1e-3 && hand < 0.5 / rows ? [0, hand, ...even.slice(1, -1), 1 - hand, 1] : even; };
  let last: number[] | null = null;
  // The last free stop before the gate and the first one after it: between them the wall goes on by itself.
  const before = stops.findLastIndex((v) => v.free && v.s < -CLEAR), after = stops.findIndex((v) => v.free && v.s > CLEAR), gate = before >= 0 && after > before + 1 && stops[after].s - stops[before].s <= WIDE, uprights = new Map<number, number[]>();
  // A low bank that stands further in there would reach it by a shelf right on the sill. With the wall in front nobody sees behind it, so it stands at the border.
  if (gate) for (const v of stops) if (!v.own && v.back > IN && v.top < v.ring && Math.abs(v.s) < SILL) v.back = IN;
  // A face looks to where it's seen from: out to the road where the land stands over the verge, and into the zone where it lies under it.
  const fill = (a: number[], b: number[], towards: 'in' | 'out'): void => {
    const from = out.cliff.tris.length;
    for (let i = 0, k = 0; i + 1 < a.length || k + 1 < b.length;) if (k + 1 >= b.length || (i + 1 < a.length && (i + 1) * (b.length - 1) <= (k + 1) * (a.length - 1))) { face(out.cliff, a[i], a[i + 1], b[k], towards); i++; } else { face(out.cliff, a[i], b[k + 1], b[k], towards); k++; }
    if (towards === 'out') for (const i of out.cliff.tris.slice(from)) out.road.push(i);
  };
  // A tall face with a shape has rows that go on from one column to the next, whatever their heights: they are joined row by row. Rows that fall together are one point.
  const flank = shape?.(stops.map((v) => ({ s: v.s, ring: v.ring, top: v.top, plain: !v.free && v.top > v.ring }))); if (flank) out.flank = flank;
  const quilt = (a: number[], b: number[]): void => { const way = wide === (sign > 0), one = (p: number, q: number, r: number): void => { if (p !== q && q !== r && r !== p) out.cliff.tris.push(...(way ? [p, r, q] : [p, q, r])); }; for (let k = 0; k + 1 < a.length; k++) { one(a[k], b[k], b[k + 1]); one(a[k], b[k + 1], a[k + 1]); } };
  // Round a corner its columns fan out past the side's end, up to the corner's own, which lies on the diagonal. `place` would lay them all there.
  const shapedPoint = ([along, , y]: Column[number], inwards: number, uv: [number, number], corner: boolean): number => { if (corner) return point(out.cliff, along < 0 ? -SIDE : SIDE, inwards, y, uv); const d = sign * (SIDE - inwards); out.cliff.uv.push(...uv); return out.cliff.pos.push(...(wide ? [d, y, along] : [along, y, d])) / 3 - 1; };
  let shapedLast: number[] | null = null;
  stops.forEach(({ s, ring, top, back, body, neck: leaning = LEAN, free }, i) => {
    const own = flank?.column(i) ?? null;
    if (own) {
      const known = new Map<Column[number], number>(), rows = own.map((p) => { let n = known.get(p); if (n === undefined) known.set(p, (n = shapedPoint(p, p === own[own.length - 1] ? back : -p[1], [s, (p[2] - ring) / (top - ring)], Math.abs(s) > SIDE - 1e-3))); return n; });
      if (shapedLast) quilt(shapedLast, rows); else if (last && !ends(i)) fill(last, [...new Set(rows)], 'out');
      last = [...new Set(rows)]; shapedLast = rows; return;
    }
    shapedLast = null;
    const stands = (k: number): boolean => k >= 0 && k < stops.length && Math.abs(stops[k].top - stops[k].ring) > 1e-6, here = stands(i);
    if (!here && !stands(i - 1) && !stands(i + 1)) { last = null; return; }
    const tall = Math.abs(top - ring), rows = Math.max(1, stops[i].own ? 2 : 1, Math.min(free ? FREE_ROWS : ROWS, Math.round(tall / ROW)));
    // Behind a wall of the zone's own it stands straight, on a ledge of its own depth.
    // It leans out at the top where the land's own edge is on the line, and ends in that edge's point.
    const neck = top - Math.sign(top - ring) * leaning, column = here && body ? [point(out.cliff, s, 0, ring, [s, 0]), ...Array.from({ length: rows }, (_, k) => point(out.cliff, s, body, ring + (neck - ring) * k / (rows - 1), [s, k / rows])), point(out.cliff, s, 0, top, [s, 1])] : here ? [...(back > IN ? [point(out.cliff, s, 0, ring, [s, 0])] : []), ...steps(s, rows, tall).map((t, k, all) => {
      if (free) { const at = all.length === FREE_ROWS + 1 ? k : 0, down = at === k ? layer(s, k, tall) : t; return point(out.cliff, s, (k === 0 ? 0 : Math.abs(s) > SIDE - 1e-3 && k < all.length - 1 ? -IN : back) - under(s, at, down, tall), ring + (top - ring) * down, [s, down]); }
      const rough = flat || back > IN ? 0 : Math.sin(Math.PI * t) * Math.min(1, (SIDE - Math.abs(s)) / 5) * Math.min(1, tall / BULGE);
      return point(out.cliff, s, (back > IN || k === all.length - 1 ? back : k ? -IN : 0) - rough * Math.abs(0.7 * Math.sin(s * 0.9 + t * 9) + 0.5 * Math.sin(s * 0.37 - t * 17)), ring + (top - ring) * t, [s, t]);
    })] : [point(out.cliff, s, 0, ring, [s, 0])];
    // Beside the gate's island the free wall would run out to a point, right in the plane where the island is cut.
    if (last && !ends(i) && !(gate && i > before && i <= after && (free || stops[i - 1].free))) fill(last, column, top - ring + stops[i - 1].top - stops[i - 1].ring < 0 ? 'in' : 'out');
    if (gate && (i === before || i === after)) uprights.set(i, column);
    last = column;
  });
  // With points of its own, so that the shape in front stays one closed sheet with the rim it had.
  if (shell && flank) for (let i = 1; i < stops.length; i++) {
    if ((!flank.column(i) && !flank.column(i - 1)) || ends(i)) continue;
    const [a, b, c, d] = [i - 1, i].flatMap((k) => { const { s, ring, top, back } = stops[k]; return [point(out.cliff, s, 0, ring, [s, 0]), point(out.cliff, s, back, top, [s, 1])]; });
    face(out.cliff, a, c, b, 'out'); face(out.cliff, c, d, b, 'out');
  }
  if (gate) for (let i = before + 1, from = uprights.get(before)!; i <= after; i++) {
    const { s, ring } = stops[i], tall = ring - VOID + hang(side, s), to = i === after ? uprights.get(after)! : Array.from({ length: FREE_ROWS + 1 }, (_, k) => { const down = layer(s, k, tall); return point(out.cliff, s, -OUT - under(s, k, down, tall), ring - 0.02 - (tall - 0.02) * down, [s, down]); });
    fill(from, to, 'in'); from = to;
  }

  // The verge's texture runs across the road and along it, from the middle of the road.
  const on = (along: number, inwards: number, y: number): number => point(out.lip, along, inwards, y, [-sign * (31.25 + inwards), wide ? along : -along]);
  interface Row { up: boolean; ring: number; turn: number; deep: number }
  const row = (i: number, { s, top, back } = stops[i]): Row | null => {
    const low = lowest(i), own = land(s, 0);
    if (low === null || own === null) return null;
    const up = Math.abs(s) > GATE && own > top && own <= top + UP && !wall(s, (own + top) / 2), foot = Math.max(Math.min(top, low) - UNDER, top - DOWN), taken = up ? [] : [i - 1, i, i + 1].flatMap((k) => (stops[k] ? below(stops[k].s, top - 0.05, top - foot) ?? [] : [])), closed = taken.length ? Math.max(...taken) : null;
    // Where the zone's own wall takes over, or the land is too far down to hide it, there is no floor.
    const turn = on(s, back + IN, up ? own + STRAIGHT : closed === null ? foot : closed - 0.05), hides = closed === null && low - UNDER >= top - DOWN;
    return { up, ring: on(s, back, top), turn, deep: up ? on(s, back + STEEP, Math.min(foot, low - UNDER) - DEEP) : hides ? on(s, back + (Math.abs(s) <= GATE + 1 ? SHORT : REACH), Math.min(foot, low - UNDER) + UNDER - DEEP) : turn };
  }, rows = stops.map((_, i) => row(i));
  for (let i = 1; i < rows.length; i++) {
    // Where a cliff that goes down ends beside a wall of the zone's own, that wall may begin lower than the verge: the lip goes on down to it from the verge itself.
    const over = (k: number): Row | null => (stops[k].top < stops[k].ring ? row(k, { ...stops[k], top: stops[k].ring, back: 0 }) : rows[k]), end = ends(i), a = end ? over(i - 1) : rows[i - 1], b = end ? over(i) : rows[i];
    if (!a || !b || (end && a === rows[i - 1] && b === rows[i]) || shut(i)) continue;
    face(out.lip, a.ring, b.ring, a.turn, a.up ? 'out' : 'in'); face(out.lip, b.ring, b.turn, a.turn, b.up ? 'out' : 'in');
    face(out.lip, a.turn, b.turn, a.deep, 'up'); face(out.lip, b.turn, b.deep, a.deep, 'up');
  }
  return out;
}
