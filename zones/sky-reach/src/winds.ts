// The room's winds for the engine: its rivers of air, updrafts and gust vents, as far as they blow before any story, and the islands without a way on.
import type { Vector3 } from 'three';
import type { Winds } from '@engine2/sdk';
import type { buildRoom } from './build-room.ts';
import { ROAD } from '../shaders/common.ts';

/** The ways that work in the engine. Ferries and skiffs don't carry anybody yet. */
const WORKS = new Set(['rope', 'river', 'vent', 'updraft', 'glow']);
/** Stepping stones lead on if no gap is wider, and no step up higher: metres, for a double jump or the board. */
const GAP = 17, STEP = 5;
/** Metres below an island's top from which its flank is no place to be, unless a way begins or ends there. */
const FLANK = 10;
/** The room lets nobody lower than this above its clouds. */
const DEEP = 1.5;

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
  const off = (kind: 'lost' | 'hard', name: string, d: Round, low: number, high: number, radius: number): void => {
    around({ low, high, radius }, d, (kind === 'lost' ? all : good).filter((g) => g !== d)).forEach((p, i) =>
      to[kind](i ? `${name}-${i}` : name, { at: [d.x, (p.low + p.high) / 2 - ROAD, d.z], radius: p.radius, high: (p.high - p.low) / 2 }));
  };
  const ends = zone.ways.ways.flatMap((w) => [w.from.pos, w.to.pos]);
  for (const { def: d } of world.islands) {
    if (!home.has(d.id)) { const high = Math.max(14, d.r); off('hard', d.id, d, d.y - high, d.y + high, d.r * 1.45); continue; }
    if (!easy.has(d.id)) to.hard(d.id, { at: [d.x, d.y - ROAD, d.z], radius: d.r * 1.45, high: Math.max(14, d.r) });
    const deep = d.r + 10, used = ends.some((p) => p.y < d.y - FLANK && p.y > d.y - FLANK - 2 * deep && Math.hypot(p.x - d.x, p.z - d.z) < d.r * 1.2);
    if (!used) off('lost', `below-${d.id}`, d, d.y - FLANK - 2 * deep, d.y - FLANK, d.r * 1.2);
  }
  world.layout.rocks.forEach((r, i) => {
    const high = r.r * 2 + 3, radius = r.r * 1.4 + 1;
    if (!isWay(r)) off('hard', `stone-${i}`, r, r.y - high, r.y + high, radius);
    else if (!r.joins!.every((j) => easy.has(j))) to.hard(`stone-${i}`, { at: [r.x, r.y - ROAD, r.z], radius, high });
  });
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
