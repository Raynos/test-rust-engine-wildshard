// The room's winds for the engine: its rivers of air, updrafts and gust vents, as far as they blow before any story, and the islands without a way on.
import type { Vector3 } from 'three';
import type { Winds } from '@engine2/sdk';
import type { buildRoom } from './build-room.ts';
import { ROAD } from '../shaders/common.ts';
import { HOLLOWS } from './hollows.ts';
import { fewer } from './joined.ts';

/** The ways that work in the engine. Ferries and skiffs don't carry anybody yet. */
const WORKS = new Set(['rope', 'river', 'vent', 'updraft', 'glow']);
/** Stepping stones lead on if no gap is wider, and no step up higher: metres, for a double jump or the board. */
const GAP = 17, STEP = 5;
/** Metres below an island's top from which its flank is no place to be, unless a way begins or ends there. */
const FLANK = 10;
/** Under a road island it is no place to be from here on down: the top of its rock is full of hollows there, and some have no way out. Metres below its top, and
 * how wide, in its own widths. */
const SHADE = 6.5, WIDE = 1.2;
/** Where a hollow lies higher or farther out. */
const SHADES: Record<string, { from?: number; wide?: number }> = { road_0: { wide: 1.25 }, road_1: { wide: 1.25 }, road_3: { from: 5.8 }, road_4: { wide: 1.25 }, road_7: { wide: 1.25 }, road_8: { from: 5.8 }, road_11: { wide: 1.25 }, road_29: { from: 4.8 } };
/** Road islands that only stones lead away from have no such mark by themselves. These are the large ones and three small ones with a hollow. */
const SHADED = new Set(['road_0', 'road_1', 'road_2', 'road_3', 'road_6', 'road_10', 'road_11', 'road_19', 'road_26', 'road_29']);
/** The ditch under the bridge at each gate, where our ring goes on from the zone's square: metres out and how wide, in drums that keep below the bridge and out
 * of the square. It ends under the road, so whoever falls in is put back. Under the road they reach higher, to just below the barred bridge at -4.2: a board that
 * bumps against the end rises over the first one's top. */
const DITCH = { drums: [[258.4, 8.2, -9.1, 3.9], [268, 3.9, -8.7, 4.3], [272.5, 3.9, -8.7, 4.3], [277, 3.9, -8.7, 4.3], [281, 3.9, -8.7, 4.3]] } as const;
/** Under the square's outer rim at each gate a board may come to rest on a beam or a ledge that nothing leads away from. Metres out, to the side and how wide, in
 * drums that end below the way through the gate and below the bridge's deck. */
const RIM = { drums: [[250, 0, 9], [249, -11, 6], [249, 11, 6]], y: -8.6, high: 5.5 } as const;
/** Ledges at the gates, under the square's rim and on the bank, from which three or fewer of eight directions lead out: x, y, z and how wide. The last
 * three are hollows at a stone and just under road_11 and road_22, from which at most three of 32 ways lead out. */
const NOOKS = { high: 0.9, at: [
  [25.5, -4, 269.4, 1.3], [-248.9, -9.9, -3.6, 0.8], [-247.8, -9.5, -2, 0.9], [-247.9, -8.6, 2.5, 1.1], [-247.5, -8, 0.9, 0.8],
  [-246.2, -9.6, -2, 0.8], [-245.9, -9, 6, 0.8], [249.9, -6.3, -10.9, 0.8], [250.2, -6.8, -6.8, 1.5], [266.2, -2, -12, 1.1],
  [116.9, 96.2, 183, 0.9], [-206.5, 13.7, 125, 0.8], [98.6, 6.9, -219.4, 0.9],
] } as const;
/** The ledges on Anchorhold's flank towards the square. Whoever runs on over the square's far edge comes down there, and from most of them nothing leads up.
 * No mark of the island's own is there, since a recovery wind begins under it. x, z and how wide, in drums that end 3 m below the island's edge and keep off that wind. */
const FALLS = { at: [[-19, 20, 12], [-31, 38, 14], [-11, 9, 9.5]], y: -19.5, high: 14 } as const;
/** The ledges on Kitewick's flank, the island of the square: whoever goes over its edge on the board comes to rest there, down to 86 m below the square. The island's own
 * mark is missing, since ways begin and end on Fisher Cove below it. In one drum that ends above that island. */
const FLANK_OF_THE_SQUARE = { at: [-110, -55.5, 20], radius: 60, high: 45.5 } as const;
/** The rim under Sunken Belfry's edge, where people who miss the rope bridge at the south gate come to rest. It ends level with the lowest edge of the island's
 * top, where the wind up begins, and above the island's own mark. */
const RIM_OF_THE_BELFRY = { at: [106, -161.3, 106], radius: 45.5, high: 4.9 } as const;
/** Anchorhold's flank further down, as far as the lower end of its keel, and the wall of its shaft towards the east. Whoever runs off the ledges above comes to rest there.
 * The drums keep 17.6 m off the island's middle, since the Rootvault's floors, winds and cage lie inside, up to 17.1 m from it, and 1 m off every ledge in the shaft's
 * wall from which people get back onto a gallery. They end above the wind that leads out of the Rootvault. x, y, z, how wide and how high. */
const KEEL = [
  [-8, -66.45, 30, 20.2, 34.55], [11.5, -69.1, 16.5, 15.2, 37.2], [26.5, -66.45, 84, 18.5, 34.55], [-11, -66.45, 60, 18.6, 34.55],
  [29.5, -60.2, 22.5, 4.6, 28.3], [56.5, -66.45, 51, 5.9, 34.55], [62.5, -66.45, 34.5, 14.2, 34.55], [47.5, -87.25, 70.5, 10.7, 21.25],
  [4, -72.15, 36, 7.4, 34.15], [2.5, -38.45, 22.5, 17.1, 6.55], [-2, -52.45, 70.5, 20.1, 20.55],
] as const;
/** A pocket on the flank of road_14, a small island east of Thornlea, 3 m below its top. Whoever comes to rest there has it as their last good place, so the island's own
 * mark would put them back into it. */
const POCKET = { at: [143.6, -11.6, 120.7], radius: 2.2, high: 2.4 } as const;
/** The room lets nobody lower than this above its clouds. */
const DEEP = 1.5;
/** Hard ground with a rope way over it, in drums: how wide, and how high over the island's middle. The planks from Eastwatch to Eastgate hang 3.1 m over
 * road_7's edge and 4.6 m and more nearer in. A drum up to them would tell everybody who goes by the winds that the way itself is no ground to be on. */
const WAY_OVER: Record<string, [number, number][]> = { road_7: [[21.75, 2.6], [12, 4]] };

export function winds(to: Winds, { flows, zone, world, solids }: ReturnType<typeof buildRoom>): void {
  const at = (p: Vector3): [number, number, number] => [p.x, p.y - ROAD, p.z];
  for (const r of flows.rivers) if (r.active)
    to.stream(r.id, { along: r.pts.map(at), radius: r.radius, speed: r.speed, lets: r.exitSpeed, fades: r.exitFade, rank: (r.draft ? 1 : 0) - (r.secondaryMouth ? .5 : 0) });
  // The run up to Galespine goes through the rock of its edge for most of a second.
  if (flows.rivers.some((r) => r.active && r.id === 'spine_run')) to.dark('spine_run', { at: [188, 151.5, -194.2], top: 172, radius: 5 });
  for (const u of flows.updrafts) if (u.active) {
    const way = zone.ways.ways.find((w) => w.kind === 'updraft' && Math.hypot(w.from.pos.x - u.x, w.from.pos.z - u.z) < 1), on = world.islands.find((i) => i.def.id === way?.to.place);
    // Where the way there ends is in the middle of the air. The landing is on the island: a quarter in from its edge, and out of the column.
    const far = on ? Math.hypot(on.def.x - u.x, on.def.z - u.z) : 0, away = on && way?.from.place !== way?.to.place ? inward(u, on.def, Math.max(u.radius + 6, far - on.def.r * .75)) : undefined;
    to.lift(u.id, { at: [u.x, u.y0 - ROAD, u.z], top: u.y1 - ROAD, radius: u.radius, speed: u.speed, ...(away ? { lands: [away.x, Math.min(u.y1 - 1, on!.def.y + 8) - ROAD, away.z] } : {}) });
  }
  for (const v of (zone as unknown as { vents: { pos: Vector3; to: Vector3; h: number; dur: number; open?: () => boolean; bend?: Vector3 }[] }).vents) {
    const way = zone.ways.ways.find((w) => w.kind === 'vent' && w.from.pos.distanceTo(v.pos) < .1);
    if (way && !way.open() || way?.from.place === 'mossback') continue;      // the whale carries that one about
    to.blast(way?.id ?? `vent-${v.pos.toArray().map(Math.round).join('-')}`, { from: at(v.pos), to: at(v.to), high: v.h, seconds: v.dur, ...(v.bend ? { round: at(v.bend) } : {}) });
  }
  // From these one gets on to the next zone, or goes round for ever between the islands high up.
  const roads = [...world.islands.filter((i) => i.def.tier === 'road' && /gate$/.test(i.def.id)).map((i) => i.def.id), 'anchorhold', 'heights_dock'];
  const chains = stones(world.layout), ways = [...zone.ways.ways.filter((w) => WORKS.has(w.kind) && w.open()).map((w) => ({ a: w.from.place, b: w.to.place, oneWay: !!w.oneWay })), ...chains];
  // Whoever falls to an island that only the stones lead away from is put back as well: they are hard jumps.
  const home = leadHome(roads, ways), easy = leadHome(roads, ways.slice(0, ways.length - chains.length));
  const leads = new Set(chains.filter((c) => home.has(c.a) && home.has(c.b)).map((c) => `${c.a} ${c.b}`));
  const isWay = (r: { joins?: [string, string] }): boolean => { const [a, b] = r.joins ?? []; return leads.has(`${a} ${b}`) || leads.has(`${b} ${a}`); };
  const all = [...world.islands.map((i) => i.def), ...world.layout.rocks], good = [...world.islands.map((i) => i.def).filter((d) => home.has(d.id)), ...world.layout.rocks.filter(isWay)];
  // Ground without a way on, but never where it would reach over ground where people may stay. A fall there is undone. Whoever
  // glides to an island or a stone may stay, for they can glide on, but nobody stays on an island's flank.
  const marks = fewer(to);
  const off = (kind: 'lost' | 'hard', name: string, d: Round, low: number, high: number, radius: number): void => {
    around({ low, high, radius }, d, (kind === 'lost' ? all : good).filter((g) => g !== d)).forEach((p, i) =>
      marks[kind](i ? `${name}-${i}` : name, { at: [d.x, (p.low + p.high) / 2 - ROAD, d.z], radius: p.radius, high: (p.high - p.low) / 2 }));
  };
  const ends = zone.ways.ways.flatMap((w) => [w.from.pos, w.to.pos]);
  const below = (d: Round & { id: string }): void => {
    const deep = d.r + 10, { from = /^road_\d+$/.test(d.id) ? SHADE : FLANK, wide = WIDE } = SHADES[d.id] ?? {};
    off('lost', `below-${d.id}`, d, d.y - FLANK - 2 * deep, d.y - from, d.r * wide);
  };
  for (const { def: d } of world.islands) {
    if (SHADED.has(d.id)) below(d);
    if (!home.has(d.id)) { const high = Math.max(14, d.r); off('hard', d.id, d, d.y - high, d.y + high, d.r * 1.45); continue; }
    if (!easy.has(d.id)) {
      const high = Math.max(14, d.r), under = WAY_OVER[d.id];
      if (!under) marks.hard(d.id, { at: [d.x, d.y - ROAD, d.z], radius: d.r * 1.45, high });
      else under.forEach(([radius, top], i) => marks.hard(i ? `${d.id}-${i}` : d.id, { at: [d.x, d.y - ROAD + (top - high) / 2, d.z], radius, high: (top + high) / 2 }));
    }
    const deep = d.r + 10, used = ends.some((p) => p.y < d.y - FLANK && p.y > d.y - FLANK - 2 * deep && Math.hypot(p.x - d.x, p.z - d.z) < d.r * 1.2);
    if (!used && !SHADED.has(d.id)) below(d);
  }
  world.layout.rocks.forEach((r, i) => {
    const high = r.r * 2 + 3, radius = r.r * 1.4 + 1;
    if (!isWay(r)) off('hard', `stone-${i}`, r, r.y - high, r.y + high, radius);
    else if (!r.joins!.every((j) => easy.has(j))) marks.hard(`stone-${i}`, { at: [r.x, r.y - ROAD, r.z], radius, high });
  });
  for (const [name, x, z] of [['north', 0, -1], ['south', 0, 1], ['east', 1, 0], ['west', -1, 0]] as const) {
    DITCH.drums.forEach(([out, radius, y, high], i) => marks.lost(i ? `ditch-${name}-${i}` : `ditch-${name}`, { at: [x * out, y, z * out], radius, high }));
    RIM.drums.forEach(([out, side, radius], i) => marks.lost(`under-${name}-${i}`, { at: [x * out + z * side, RIM.y, z * out + x * side], radius, high: RIM.high }));
  }
  marks.lost('below-kitewick', { at: [...FLANK_OF_THE_SQUARE.at], radius: FLANK_OF_THE_SQUARE.radius, high: FLANK_OF_THE_SQUARE.high });
  marks.lost('rim-sunken_belfry', { at: [...RIM_OF_THE_BELFRY.at], radius: RIM_OF_THE_BELFRY.radius, high: RIM_OF_THE_BELFRY.high });
  FALLS.at.forEach(([x, z, radius], i) => marks.lost(`fall-${i}`, { at: [x, FALLS.y, z], radius, high: FALLS.high }));
  KEEL.forEach(([x, y, z, radius, high], i) => marks.lost(`keel-${i}`, { at: [x, y, z], radius, high }));
  marks.lost('pocket-road_14', { at: [...POCKET.at], radius: POCKET.radius, high: POCKET.high });
  NOOKS.at.forEach(([x, y, z, radius], i) => marks.lost(`nook-${i}`, { at: [x, y, z], radius, high: NOOKS.high }));
  HOLLOWS.at.forEach((at, i) => marks.lost(`hollow-${i}`, { at: [...at], radius: HOLLOWS.radius, high: HOLLOWS.high }));
  marks.done();
  to.deep(solids.cloudY + DEEP - ROAD);
}

interface Round { x: number; y: number; z: number; r: number }
interface Part { low: number; high: number; radius: number }
/** Metres from the middle of good ground down and up in which people stand on it. */
const UNDER = 5, OVER = 15;
/** A drum round `at` in parts, so that it keeps off all the good ground: beside that it is narrower, or has a gap. */
function around(all: Part, at: Round, good: Round[]): Part[] {
  let parts = [all];
  for (const g of good) {
    const free = Math.hypot(g.x - at.x, g.z - at.z) - g.r * 1.15 - 1, low = g.y - UNDER, high = g.y + OVER;
    parts = parts.flatMap((p) => p.radius <= free || p.high <= low || p.low >= high ? [p] : [
      { ...p, low: Math.max(p.low, high) }, { low: Math.max(p.low, low), high: Math.min(p.high, high), radius: free }, { ...p, high: Math.min(p.high, low) },
    ].filter((q) => q.high - q.low > 1 && q.radius > 3));
  }
  return parts;
}

/** Every island from which these ways lead to one of `to`. */
function leadHome(to: string[], ways: { a: string | null | undefined; b: string | null | undefined; oneWay: boolean }[]): Set<string> {
  const home = new Set(to);
  for (let grown = true; grown;) {
    grown = false;
    for (const { a, b, oneWay } of ways) {
      if (!a || !b) continue;
      if (home.has(b) && !home.has(a)) { home.add(a); grown = true; }
      if (!oneWay && home.has(a) && !home.has(b)) { home.add(b); grown = true; }
    }
  }
  return home;
}

function inward(from: { x: number; z: number }, on: { x: number; z: number }, by: number): { x: number; z: number } {
  const x = on.x - from.x, z = on.z - from.z, far = Math.hypot(x, z) || 1;
  return { x: from.x + x / far * by, z: from.z + z / far * by };
}

/** The chains of stepping stones that one can go along, each way for itself. */
function stones(layout: { islands: { id: string; x: number; y: number; z: number; r: number }[]; rocks: { x: number; y: number; z: number; r: number; joins?: [string, string] }[] }): { a: string; b: string; oneWay: boolean }[] {
  const out: { a: string; b: string; oneWay: boolean }[] = [], byName = new Map(layout.islands.map((i) => [i.id, i])), chains = new Map<string, typeof layout.rocks>();
  for (const r of layout.rocks) if (r.joins) chains.set(r.joins.join(' '), [...(chains.get(r.joins.join(' ')) ?? []), r]);
  for (const l of chains.values()) {
    const [a, b] = l[0]!.joins!, from = byName.get(a), to = byName.get(b); if (!from || !to) continue;
    const far = (r: { x: number; z: number }): number => Math.hypot(r.x - from.x, r.z - from.z), line = [from, ...[...l].sort((p, q) => far(p) - far(q)), to];
    const steps = line.slice(1).map((q, i) => { const p = line[i]!; return { gap: Math.hypot(p.x - q.x, p.z - q.z) - p.r - q.r, up: q.y - p.y }; });
    if (steps.some((s) => s.gap > GAP)) continue;
    if (steps.every((s) => s.up < STEP)) out.push({ a, b, oneWay: true });
    if (steps.every((s) => -s.up < STEP)) out.push({ a: b, b: a, oneWay: true });
  }
  return out;
}
