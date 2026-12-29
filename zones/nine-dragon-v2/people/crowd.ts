// The market's crowd as that game has it (its src/night/life.ts and loud.ts): who stands, sits and buys where, what they hold and do, and who goes
// along which ring. The same sixteen bodies for all of them, each person in clothes dyed for them alone, and all of it the game's own. Nobody here says a word.
// There everybody gives way to everybody. Here all follow the clock: so the rings go round whoever stands in them (`clears`), and streams.ts sets
// their beginnings so that two never meet.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MeshoptSimplifier } from 'meshoptimizer';
import { Quaternion, Vector3 } from 'three';
import { person, type Actor, type Bone, type Form, type Ground, type Look, type Move, type Step } from '@engine2/sdk/life';
import type { Lit, V3 } from './light.ts';
import { sets, stool, stoolAt, type Stool } from './seats.ts';
import { CLOTH, clamp, DYED, HAIR, HELD, LOCK, OVER, PAINTED, root, SCALE, thing, type Room, type Rows, type Sheet } from './sheet.ts';
import { at, BEAT, nearest, streams, type P2 } from './streams.ts';

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Who walks in the streets round the market, by the game's own plan of each street: those of its people whose whole way has a floor here, too, and
 * nothing in it. Computers only */
const STREETS: readonly (readonly [street: string, who: readonly string[]])[] = [
  ['riverside', ['to-the-shops', 'carries-fish']],
  ['river-bank', ['bars']],
  ['hum-street', ['fetches', 'shopper', 'brings-a-set']],
  ['low-road-east', ['gathers']],
  ['low-road', ['walks-home', 'pole']],
  ['sparrow-town', ['kegs', 'planks']],
  ['lantern-terrace', ['porter', 'sea-walk', 'lane']],
  ['drowned-market', ['ring-round', 'ring-back']],
  ['kite-makers', ['paper', 'cane', 'lip']],
  ['temple-street', ['brings-coils', 'along-the-rail']],
  ['first-station', ['round', 'stores-1']],
];
export const crowdImports = `
export { STREAMS, FLOWS, SELLERS, BUYERS, DINERS, PLAYERS, SINGERS, AUDIENCE, LOOKERS, OUTSIDE, TABLES, BENCHES, VIEWS, MIDDLE, ROUND } from './src/night/life';
export { QUEUES, ABOVE, RING } from './src/night/loud';
export { nightDye } from './src/crowd/wardrobe';
export { hash2 } from './src/core/rng';
export { planOf } from './src/zone/people';
export { people as HUM_STREET } from './src/districts/hum-street/people';${STREETS.map(([name], i) => `
export { people as STREET_${i} } from './src/districts/${name}/people';`).join('')}`;

/** Where the light that falls on those who walk stands in the picture (look.wgsl has the same numbers): one dot a metre, three by two tiles for +x -x +y / -y +z -z */
export const FIELD = { x: -40, z: 54, wide: 96, deep: 96, up: 1.2, most: 20, at: { x: 1024, y: 1024 } } as const;
export interface Into { sheet: Sheet; forms: Form[]; looks: Look[]; moves: Move[]; skeletons: Bone[][]; actors: Actor[]; bones: any; things: any; roster: any[]; light: (p: V3, n: V3) => Lit; /** that light and what the game gives everybody beside it: keepers.ts */ fill: (lit: Lit, p: V3, n: V3, gives: number) => V3; /** a face into the picture; where it stands there, from 0 to 1 */ face: (data: ArrayLike<number>) => { x: number; y: number; wide: number; high: number }; field: (tile: number, x: number, z: number, light: ArrayLike<number>) => void }
interface Stays { x: number; z: number; y?: number; face: number; pose: string; holds?: string[]; seat?: number; robe?: string; child?: boolean }
interface Someone { id: string; seed: number; look: string; pose: string | null; holds: string[]; seat?: number; /** on phones: the stool they sit on, which goes with them */ on?: Stool; robe?: string; lane?: number; stands?: Stays; ahead: number; /** on the bridge: which body, and what they do one after the other. `lit`: where their light is taken, for they walk outside the picture of it */ goes?: { slot: number; pace: number; legs: Goes[]; lit: Spot[] } }
type Spot = { x: number; y: number; z: number; face: number };
type Goes = { at: Spot; seconds: number } | { way: Spot[] };
type RGB = readonly number[];
/** what is read here of that game's plan of a street (its src/zone/people.ts, `planOf`) */
interface Plan { plan: { residents: { id: string; voice: string; seed: number; pace: number; stops: { spot: Spot; secs: number }[]; walks: { pts: Float32Array; length: number }[] }[] }; own: Map<string, { way: { pose: string | null; holds: readonly string[] } }> }

const SIX: V3[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
/** what somebody's own thing is coloured like, if it has no colour of its own: the game's src/crowd/view.ts */
const WORN = [0.02, 0.02, 0.022];
/** The game gives people a little light beside the lamps' (its src/look/light/light.ts, `gives` and YIELDS): how much of it at a place, for where strong lamps stand near it gives way; and how much of the light there is not the lamps' */
const YIELDS = [4, 16] as const;
export const shows = (lit: readonly Lit[]): [number, number] => { const mean = (of: (l: Lit) => number): number => lit.reduce((s, l) => s + of(l), 0) / lit.length, t = Math.min(1, Math.max(0, (mean((l) => l.near) - YIELDS[0]) / (YIELDS[1] - YIELDS[0]))); return [1 - t * t * (3 - 2 * t), 1 - mean((l) => l.share || 0)]; };
/** On phones all who do the same thing share one body, each in their own clothes: so all the crowd has room on their card */
const PHONES = process.env.PHONES === '1', SHARE = Number(process.env.SHARE ?? 25);
/** A bone that stays where the feet are */
const STILL = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0] as const, loadOf = (p: { holds: readonly string[]; on?: string }): string => [...p.holds, ...(p.on ? [p.on] : [])].join('+');
/** The tables that the phones' city leaves out, by their number in the game's list */
const BARE: readonly number[] = (process.env.BARE ?? '').split(',').filter(Boolean).map(Number);
/** m from the middle of whoever stands that a ring keeps, and from what is solid */
const BESIDE = 0.74, WALL = 0.42;
/** The crowd's bodies are lighter than the cooks', as in the game: the nearest have its middle one, and by this distance in metres each has the next. The last two are made of so many triangles, and of what somebody holds stays this share */
const THIN = process.env.CROWD_IS === 'thin', UNTIL = THIN ? [4.5, 7.5, 13] as const : [6, 11, 20] as const, FEW = [1400, 520] as const, LOADS = [1, 0.7, 0.3, 0.1] as const;

/** Where two of the game's rings lie on one another or in a row of buyers, people there walk round each other all the time. Here that side of the
 * ring lies so many metres farther on: by the ring's number, the z on which side of it, and how far */
const ASIDE: Readonly<Record<number, { z: number; below: boolean; by: number }>> = { 4: { z: 133, below: true, by: 1 }, 11: { z: 128, below: true, by: -1.7 }, 7: { z: 70.1, below: true, by: -1.1 } };
/** And the shorter of the two rings along the square turns round before the tables in the east, inside the longer one: both cross each other there five times. So many go on it for that */
const SHORT: Readonly<Record<number, { from: number; to: number; count: number }>> = { 6: { from: -34.8, to: 14, count: 11 } };

/** Hum Street's own people on the Gauge's bridge, before its gate: two at the rail by the tea cart, one who points at the crates, and the carter. Whoever holds the gate there is an enemy, and isn't here */
const ON_BRIDGE = ['over-1', 'over-2', 'loads', 'carter'] as const;

/** a shape with so large a share of its triangles, on corners of its own */
function simpler(list: Uint32Array, pos: Float32Array, tint: Float32Array, share: number, /** small parts may go whole */ prunes = true): Uint32Array {
  // The game's things have three corners for every triangle: those that are the same are joined first, or nothing hangs together
  const first = new Map<string, number>(), same = Uint32Array.from(list, (v) => { const key = [0, 1, 2].map((k) => pos[v * 3 + k]!.toFixed(4)).concat([0, 1, 2].map((k) => tint[v * 3 + k]!.toFixed(2))).join(), had = first.get(key); if (had !== undefined) return had; first.set(key, v); return v; });
  return MeshoptSimplifier.simplifyWithAttributes(same, pos, 3, tint, 3, [0.4, 0.4, 0.4], null, Math.ceil(list.length * share / 3) * 3, prunes ? 0.35 : 1, prunes ? ['Permissive', 'Prune'] : ['Permissive'])[0];
}

/** Triangles of a phone's body near by and far off, with what it carries: format/src/life/lite.rs. A load that is too much for that lost its thin parts there, a porter's pole and ropes first. So whoever carries one of these has a plainer body, and the load what is left */
const HEAVY: readonly string[] = ['pole', 'crate', 'pack', 'sack'], THIN_PARTS: readonly string[] = ['pole', 'crate'], ROOM = { body: [940, 200], load: [470, 95] } as const;
/** a load of so many triangles at the most, whose long parts of few triangles stay whole: pole, ropes, slats, the baskets' sides */
function carried(list: Uint32Array, pos: Float32Array, tint: Float32Array, most: number): Uint32Array {
  const names = new Map<string, number>(), at = Array.from(list, (v) => { const key = [0, 1, 2].map((k) => pos[v * 3 + k]!.toFixed(4)).join(), had = names.get(key); if (had !== undefined) return had; names.set(key, names.size); return names.size - 1; }), up = Array.from({ length: names.size }, (_, k) => k), top = (k: number): number => { while (up[k] !== k) k = up[k] = up[up[k]!]!; return k; };
  for (let i = 0; i < at.length; i += 3) for (const j of [1, 2]) up[top(at[i + j]!)] = top(at[i]!);
  const parts = new Map<number, number[]>(); for (let i = 0; i < at.length; i += 3) { const k = top(at[i]!), l = parts.get(k); if (l) l.push(i); else parts.set(k, [i]); }
  const long = (l: number[]): number => Math.max(...[0, 1, 2].map((k) => { const v = l.flatMap((i) => [0, 1, 2].map((j) => pos[list[i + j]! * 3 + k]!)); return Math.max(...v) - Math.min(...v); }));
  const of = (l: number[]): number[] => l.flatMap((i) => [list[i]!, list[i + 1]!, list[i + 2]!]), out: number[] = [], all = [...parts.values()].map((l) => ({ l, long: long(l) })).sort((a, b) => b.long / b.l.length - a.long / a.l.length), goods: typeof all = [];
  for (const p of all) if (p.long > 0.2 && out.length / 3 + p.l.length <= most * 0.7) out.push(...of(p.l)); else goods.push(p);
  // What lies in it, the largest first: each piece of few triangles, as long as there is room.
  for (const p of goods.sort((a, b) => b.long - a.long)) { const few = p.l.length > 10 ? simpler(Uint32Array.from(of(p.l)), pos, tint, 10 / p.l.length, false) : of(p.l); if ((out.length + few.length) / 3 <= most) out.push(...few); }
  return Uint32Array.from(out);
}

/** A ring that goes round whoever stands in it: a line as if of rubber, pushed out of everybody's place */
function clears(ring: readonly P2[], stand: readonly Stays[], ground: Ground, floor: number): P2[] {
  const long = ring.reduce((s, a, i) => { const b = ring[(i + 1) % ring.length]!; return s + Math.hypot(b[0] - a[0], b[1] - a[1]); }, 0), n = Math.round(long / 0.35), closed = [...ring, ring[0]!], line = Array.from({ length: n }, (_, k) => at({ line: closed, long }, k / n)), now = line.map((p) => [...p] as [number, number]);
  const solid = (x: number, z: number): boolean => { const y = ground.under(x, z, floor + 1.7, 3); return y === undefined || y > floor + 0.3; };
  for (let round = 0; round < 260; round++) {
    const last = now.map((p) => [...p] as [number, number]), calm = round > 200 ? 0.5 : 1;
    now.forEach((p, k) => {
      const a = last[(k + n - 1) % n]!, b = last[(k + 1) % n]!, home = line[k]!; for (const c of [0, 1] as const) p[c] += ((a[c] + b[c]) / 2 - p[c]) * 0.3 + (home[c] - p[c]) * 0.02;
      for (const s of stand) { const dx = p[0] - s.x, dz = p[1] - s.z, d = Math.hypot(dx, dz) || 1e-3; if (d < BESIDE) { p[0] += dx / d * (BESIDE - d) * 0.6 * calm; p[1] += dz / d * (BESIDE - d) * 0.6 * calm; } }
      if (round % 4 === 0) for (let e = 0; e < 8; e++) { const u = e / 8 * Math.PI * 2, x = Math.sin(u) * WALL, z = Math.cos(u) * WALL; if (solid(p[0] + x, p[1] + z)) { p[0] -= x * 0.2; p[1] -= z * 0.2; } }
    });
  }
  return now;
}

export async function crowd(room: Room, folder: string, ground: Ground, voices: readonly string[], robeOf: (name: string) => number[], into: Into, /** only who stands and which ring goes in here */ here: (x: number, z: number) => boolean): Promise<void> {
  const floor: number = room.LIES.y - 250, { hash2, nightDye } = room, dyed = (h: number): RGB => new room.Color(h).toArray();
  // (a quarter of the market is in bright cloth: src/night/people.ts, `LIT`)
  const source = readFileSync(join(folder, 'src/night/people.ts'), 'utf8'), lit = [.../\nconst LIT = \((.*?)\]\s*as const\)/s.exec(source)![1]!.matchAll(/\[(0x[0-9a-f]+), (0x[0-9a-f]+)\]/g)].map((m) => ({ coat: dyed(Number(m[1])), trim: dyed(Number(m[2])), legs: dyed(0x2b2320) })); if (lit.length !== 6) throw new Error(`${lit.length} bright cloths`);
  const dyeOf = (s: Someone): { coat: RGB; trim: RGB; legs: RGB } => { if (s.goes) return nightDye(s.seed); if (s.robe) { const [coat, trim, legs] = robeOf(s.robe).map(dyed) as [RGB, RGB, RGB]; return { coat, trim, legs }; } const k = hash2(s.seed, 181); return k < 0.25 ? lit[Math.floor(k / 0.25 * lit.length)]! : nightDye(s.seed); };

  let missed = 0; const yOf = (x: number, z: number, wanted: number): number => { const y = ground.under(x, z, wanted + 0.35, 0.8); if (y === undefined || Math.abs(y - wanted) > 0.25) { missed++; return wanted; } return y; };

  // ---- who there is
  const lists: Record<string, readonly Stays[]> = { sells: room.SELLERS, buys: room.BUYERS, dines: room.DINERS, plays: room.PLAYERS, sings: room.SINGERS, hears: room.AUDIENCE, looks: room.LOOKERS, outside: room.OUTSIDE, queues: room.QUEUES, above: room.ABOVE, ring: room.RING }, everybody = Object.values(lists).flat().filter((s) => !(s.y! > 0.8)).concat(room.COOKS);
  const lookOf = (i: number, child?: boolean): string => (child ? 'child' : room.lookOf(voices[(i * 5 + 2) % voices.length])), people: Someone[] = [];
  for (const [id, list] of Object.entries(lists)) list.forEach((s, i) => { if (!here(s.x, s.z)) return; const seed = 1600 + i * 19 + id.length * 7; people.push({ id: `${id}-${i}`, seed, look: lookOf(i, s.child), pose: s.pose, holds: s.holds ?? [], seat: s.seat, robe: s.robe, stands: s, ahead: hash2(seed, 7) * 40, ...(PHONES && s.seat && (id === 'dines' || id === 'plays') ? { on: id === 'plays' ? 'red stool' as const : stoolAt(room.TABLES, s.x, s.z) } : {}) }); });
  const rings = (room.STREAMS as { ring: P2[]; count: number; carts?: boolean }[]).map((s, n) => ({ ...s, n })).filter((s) => !s.carts && s.ring.every(([x, z]) => here(x, z)));
  const lines = rings.map((r) => clears(r.ring.filter(([x]) => !SHORT[r.n] || x < SHORT[r.n]!.to).map(([x, z]): P2 => { const o = ASIDE[r.n]; return o && z < o.z === o.below ? [x, z + o.by] : [Math.max(x, SHORT[r.n]?.from ?? -1e3), z]; }), everybody, ground, floor)), { lanes, room: free } = streams(rings.map((r, i) => ({ ring: lines[i]!, count: SHORT[r.n]?.count ?? r.count })));
  const flows = room.FLOWS as { pose: string | null; holds: string[] }[], before = (n: number): number => (room.STREAMS as { count: number }[]).slice(0, n).reduce((s, r) => s + r.count, 0);
  lanes.forEach((l, n) => {
    const from = before(rings[n]!.n), off = l.line.flatMap((p) => everybody.map((s) => [Math.hypot(p[0] - s.x, p[1] - s.z), s] as const)).reduce((a, b) => (b[0] < a[0] ? b : a));
    console.log(`  ring ${rings[n]!.n}: ${l.count} people in ${l.beats} beats, ${l.long.toFixed(1)} m at ${(l.long / l.beats / BEAT).toFixed(2)} m/s; ${off[0].toFixed(2)} m to whoever stands nearest (${off[1].x.toFixed(1)}, ${off[1].z.toFixed(1)}); by itself ${nearest([l], [0]).d.toFixed(2)}`);
    for (let k = 0; k < l.count; k++) { const i = from + k, f = flows[i]!; if (f.pose === 'cart') continue; people.push({ id: `roams-${i}`, seed: 1600 + i * 19 + 35, look: lookOf(i), pose: f.pose, holds: [...f.holds], lane: n, ahead: l.ahead + Math.floor(k * l.beats / l.count) * BEAT }); }
  });
  lanes.forEach((a, i) => { for (let j = i + 1; j < lanes.length; j++) { const two = nearest([a, lanes[j]!], [a.ahead, lanes[j]!.ahead]); if (two.d < BESIDE) console.log(`  rings ${rings[i]!.n} and ${rings[j]!.n}: ${two.d.toFixed(2)} m between two at ${two.who.split(' at ')[1]}`); } });
  // A thinner crowd leaves out whom one misses least: every third who walks, and every second of those who only stand about
  if (THIN) { const nth = new Map<string, number>(), stay = people.filter((p) => { const kind = p.id.slice(0, p.id.lastIndexOf('-')), n = nth.get(kind) ?? 0; nth.set(kind, n + 1); return kind === 'roams' ? n % 3 !== 2 : !['hears', 'looks', 'outside', 'above', 'queues'].includes(kind) || n % 2 === 0; }); console.log(`  thinner: ${stay.length} of ${people.length} people; before that ${[...nth].map(([k, n]) => `${k} ${n}`).join(', ')}`); people.length = 0; people.push(...stay); }
  // Those on the bridge come out of the game's own plan of that street: what they wear, how fast they go and how long they stay hangs on their place in its whole list
  const bridge = (room.planOf(room.HUM_STREET, 'hum-street', { rain: true }) as Plan), taken = new Set<number>(), DOWN: number = room.LIES.y - floor;
  type Resident = Plan['plan']['residents'][number];
  const spot = (p: { x: number; y: number; z: number }, face: number): Spot => ({ x: p.x, y: yOf(p.x, p.z, p.y - DOWN), z: p.z, face });
  const legsOf = (r: Resident): { legs: Goes[]; lit: Spot[] } => {
    const legs = r.stops.flatMap((s, k): Goes[] => { const w = r.walks[k]?.pts, stays: Goes = { at: spot(s.spot, s.spot.face), seconds: Math.min(s.secs, 60) }; if (!w) return [stays]; const pts = Array.from({ length: w.length / 4 }, (_, i) => ({ x: w[i * 4]!, y: w[i * 4 + 1]!, z: w[i * 4 + 2]! })); return [stays, { way: pts.map((p, i) => { const a = pts[Math.min(i, pts.length - 2)]!, b = pts[Math.min(i + 1, pts.length - 1)]!; return spot(p, Math.atan2(b.x - a.x, b.z - a.z)); }) }]; });
    return { legs, lit: legs.flatMap((l) => ('at' in l ? [l.at] : l.way.slice(1, -1))) };
  };
  const dayOf = (r: Resident): number => r.stops.reduce((s, q) => s + q.secs, 0) + r.walks.reduce((s, w) => s + w.length / r.pace, 0);
  for (const id of ON_BRIDGE) {
    const r = bridge.plan.residents.find((q) => q.id === `hum-street/${id}`), hands = bridge.own.get(`hum-street/${id}`)?.way; if (!r || !hands) throw new Error(`Hum Street has no '${id}' any more`); if (!here(r.stops[0]!.spot.x, r.stops[0]!.spot.z)) continue;
    // (there too each gets the first of their kind that is left. The first ones of these kinds wear in the streets what they wear in the market)
    const look: string = room.lookOf(r.voice), slot = into.roster.findIndex((o, n) => o.look === look && !taken.has(n)); if (slot < 0) throw new Error(`Nobody looks like '${look}'`); taken.add(slot);
    people.push({ id: `hum-street-${id}`, seed: r.seed, look, pose: hands.pose, holds: [...hands.holds], ahead: hash2(r.seed, 3) * (r.walks.length ? dayOf(r) : 40), goes: { slot, pace: r.walks.length ? r.pace : 0, ...legsOf(r) } });
  }
  // And so do those who walk in the streets round it. They take a body that is there anyway, wherever one of their kind already holds the same
  const strolls = new Set<Someone>(); if (!PHONES) STREETS.forEach(([street, who], i) => {
    const plan = room.planOf(room[`STREET_${i}`], street, { rain: true }) as Plan;
    for (const id of who) {
      const r = plan.plan.residents.find((q) => q.id === `${street}/${id}`), hands = plan.own.get(`${street}/${id}`)?.way; if (!r || !hands || !r.walks.length) throw new Error(`Nobody called '${id}' walks in ${street} any more`);
      const p: Someone = { id: `${street}-${id}`, seed: r.seed, look: room.lookOf(r.voice), pose: hands.pose, holds: [...hands.holds], ahead: hash2(r.seed, 3) * dayOf(r), goes: { slot: -1, pace: r.pace, ...legsOf(r) } }; strolls.add(p); people.push(p);
    }
  });
  if (lanes.length) console.log(`  on all rings two middles are ${free.d.toFixed(2)} m apart at the least (${free.who})`);

  // On phones all of them are there too, but few bodies do what they do: of all who stand, sit or walk in one way only the most frequent looks stay, and the others take one of those. Their clothes stay their own.
  if (PHONES) {
    const ways = new Map<string, Someone[]>(); for (const p of people) { if (p.goes || p.look === 'child') continue; const key = `${p.pose} ${loadOf(p)} ${p.seat ?? ''} ${p.lane ?? ''}`, l = ways.get(key); if (l) l.push(p); else ways.set(key, [p]); }
    for (const l of ways.values()) { const n = new Map<string, number>(); for (const p of l) n.set(p.look, (n.get(p.look) ?? 0) + 1); const stay = [...n].sort((a, b) => b[1] - a[1]).slice(0, Math.ceil(l.length / SHARE)).map(([k]) => k); let k = 0; for (const p of l) if (!stay.includes(p.look)) p.look = stay[k++ % stay.length]!; }
  }

  // ---- which body each gets. A movement belongs to a body, so whatever few of them do, one body does
  const kinds = new Map<string, Someone[]>(); for (const p of people) { if (p.goes) continue; const key = `${p.look} ${p.pose} ${loadOf(p)} ${p.seat ?? ''} ${p.lane ?? ''}`, l = kinds.get(key); if (l) l.push(p); else kinds.set(key, [p]); }
  const slots = new Map<Someone, number>(); let turn = 0; for (const p of people) if (p.goes && !strolls.has(p)) slots.set(p, p.goes.slot);
  for (const group of kinds.values()) { const own = into.roster.flatMap((o, n) => (o.look === group[0]!.look ? [n] : [])), most = PHONES ? 1 : Math.min(own.length, Math.ceil(group.length / 3)); if (!own.length) throw new Error(`Nobody looks like '${group[0]!.look}'`); group.forEach((p, k) => slots.set(p, own[(turn + k % most) % own.length]!)); turn++; }

  for (const p of strolls) {
    const own = into.roster.flatMap((o, n) => (o.look === p.look ? [n] : [])), there = [...slots].filter(([, s]) => own.includes(s)); if (!own.length) throw new Error(`Nobody looks like '${p.look}'`);
    slots.set(p, (there.find(([q]) => loadOf(q) === loadOf(p)) ?? there[0])?.[1] ?? own[0]!);
  }

  // ---- bodies
  const { sheet } = into; interface Cast { body: any; tall: number; own: number; forms: Map<string, number>; moves: Map<string, number> } const casts = new Map<number, Cast>(); let bytes = 0;
  const cast = async (slot: number): Promise<Cast> => {
    const had = casts.get(slot); if (had) return had; const cut = await room.cutWhole(into.roster[slot]), c = cut.body, body = new room.Body(into.roster[slot], cut, into.bones, slot, new room.Texture(), new room.MeshBasicMaterial()), colours = Float32Array.from(c.col as Float32Array), part = new Uint8Array(c.mat.length), face = into.face(cut.face.data);
    // What is dyed keeps how much it takes of the three dyes instead of a colour (`DYED` in `kind`)
    for (let i = 0; i < c.dye.length; i += 4) { part[c.dye[i]] = 1; colours.set(c.dye.subarray(i + 1, i + 4), c.dye[i] * 4); }
    const known = new Map<string, number>(), corner = (v: number, kind: number, card: number): number => {
      const key = `${v} ${kind} ${card}`, was = known.get(key); if (was !== undefined) return was; const mat = (kind >> 1) & 15, over = kind >> 8, [u1, v1] = [c.uv1[v * 2]!, c.uv1[v * 2 + 1]!];
      const uv = mat === PAINTED ? [face.x + u1 * face.wide, face.y + (1 - v1) * face.high] : [c.uv[v * 2]! * 1.55, c.uv[v * 2 + 1]! * 1.55], stuff = kind & LOCK ? [clamp(u1 - card), clamp(v1), clamp(card / 128)] : [mat <= CLOTH ? clamp(u1 < 0 ? 1 : u1 / 0.12) : 0, over && part[v] ? root(colours[v * 4 + over - 1]!) : 0, over && part[v] ? 1 : 0];
      const n = sheet.add(c.pos.subarray(v * 3, v * 3 + 3), c.nrm.subarray(v * 3, v * 3 + 3), uv, c.bones.subarray(v * 4, v * 4 + 4), c.weights.subarray(v * 4, v * 4 + 4), [...[0, 1, 2].map((k) => (over && part[v] ? 0 : root(colours[v * 4 + k]!))), clamp(colours[v * 4 + 3]!)], stuff, kind); known.set(key, n); return n;
    };
    const list = (idx: Uint32Array): number[] => { const out: number[] = []; for (let t = 0; t < idx.length; t += 3) {
      const v = [idx[t]!, idx[t + 1]!, idx[t + 2]!], two = <T>(m: T[]): T => (m[0] === m[1] || m[0] === m[2] ? m[0]! : m[1]!), mat = two(v.map((k) => Math.round(c.mat[k]!))), dyed = v.filter((k) => part[k]), much = [0, 1, 2].map((k) => dyed.reduce((s, o) => s + colours[o * 4 + k]!, 0)), dye = dyed.length === 3 ? DYED : dyed.length ? OVER * (1 + much.indexOf(Math.max(...much))) : 0, card = mat === HAIR && Math.min(...v.map((k) => c.uv1[k * 2]!)) > 0.5, first = card ? Math.floor(Math.min(...v.map((k) => c.uv1[k * 2]!)) + 1e-4) : 0;
      out.push(...v.map((k) => corner(k, (mat << 1) | (mat <= CLOTH || mat === PAINTED ? 1 : 0) | (card ? LOCK : 0) | dye, first)));
    } return out; };
    // (whoever is far off is made of few triangles: they keep to where the colours meet)
    const tints = Float32Array.from({ length: c.pos.length }, (_, k) => root(colours[Math.floor(k / 3) * 4 + k % 3]!)), fewer = (n: number): Uint32Array => MeshoptSimplifier.simplifyWithAttributes(c.small, c.pos, 3, tints, 3, [0.6, 0.6, 0.6], null, n * 3, 0.25, ['Permissive', 'Prune'])[0], few = FEW.map(fewer);
    const made: Cast = { body, tall: body.rig.m.H + body.rig.m.sole, own: body.rig.names.length, forms: new Map(), moves: new Map() }; casts.set(slot, made);
    // All its forms at once: a list reaches over 65,536 corners at the most, so what somebody holds stands beside their body.
    const levels = [c.far, c.small, ...few].map(list), plain = PHONES ? ROOM.body.map((n) => list(fewer(n))) : [], { rig } = body, loose = new Map<string, number[][]>();
    for (const [p, s] of slots) { const load = loadOf(p); if (s !== slot || made.forms.has(load)) continue;
      const skeleton = into.skeletons.push([...Array.from({ length: made.own }, (_, b): Bone => ({ joint: rig.restPos[b].toArray(), ...(rig.parent[b] >= 0 ? { parent: rig.parent[b] } : {}), ...(rig.names[b] === 'head' ? { name: 'head' } : {}) })), ...p.holds.map((): Bone => ({ joint: [0, 0, 0], parent: rig.id.handR })), ...(p.on ? [{ joint: [0, 0, 0] }] : [])]) - 1, under = p.on ? stool(sheet, made.own + p.holds.length, p.on) : [], loads = LOADS.map((_, l) => [...p.holds.flatMap((t, k) => held(loose, t, made.own + k)[l]!), ...under]);
      made.forms.set(load, into.forms.push({ levels: levels.map((l, k) => Uint32Array.from([...(k > 1 && plain.length && p.holds.some((t) => HEAVY.includes(t)) ? plain[k - 2]! : l), ...loads[k]!])), until: UNTIL, tall: 0, round: 0, shade: [40, 55], skeleton }) - 1); }
    return made;
  };
  /** what they hold, in its own metres, hanging on a bone of its own */
  const held = (loose: Map<string, number[][]>, name: string, bone: number): number[][] => {
    const key = `${name} ${bone}`, had = loose.get(key); if (had) return had; const { position: p, normal: n, aCol, aHow } = into.things.kinds[thing(into.things, name)].geo.attributes, out: number[] = [];
    for (let v = 0; v < p.count; v++) out.push(sheet.add([p.getX(v), p.getY(v), p.getZ(v)], [n.getX(v), n.getY(v), n.getZ(v)], [0, 0], [bone, 0, 0, 0], [1, 0, 0, 0], [aCol.getX(v), aCol.getY(v), aCol.getZ(v)].map((k, c) => root(aCol.getW(v) ? k * WORN[c]! : k)).concat(1), [aHow.getX(v), 0, 0], HELD)); 
    // (the simpler shapes take the same corners: only those of one place and one colour are one before that)
    const pos = Float32Array.from(p.array as ArrayLike<number>), tint = Float32Array.from({ length: p.count * 3 }, (_, k) => [aCol.getX(Math.floor(k / 3)), aCol.getY(Math.floor(k / 3)), aCol.getZ(Math.floor(k / 3))][k % 3]!), all = Uint32Array.from({ length: p.count }, (_, k) => k), shapes = LOADS.map((share, l) => (share === 1 ? all : PHONES && l > 1 && THIN_PARTS.includes(name) ? carried(all, pos, tint, ROOM.load[l - 2]!) : simpler(all, pos, tint, PHONES && l === 3 && HEAVY.includes(name) ? Math.min(share, ROOM.load[1] * 3 / all.length) : share)));
    const sets = shapes.map((l) => Array.from(l, (v) => out[v]!)); loose.set(key, sets); return sets;
  };
  const q0 = new Quaternion(), shift = new Vector3();
  const paceOf = (p: Someone): number => (p.lane === undefined ? 0 : lanes[p.lane]!.long / lanes[p.lane]!.beats / BEAT);
  const film = (c: Cast, p: Someone, slot: number, pace: number): { moments: Float32Array[]; seconds: number; tall: number; round: number } => {
    const { body, own } = c, { rig, doll } = body;
    body.give(p.id, p.seat ? 'sit' : null, nightDye(1)); body.pose = p.pose; body.st.seat = p.seat; body.st.vel = { x: 0, y: 0, z: pace }; body.st.pos = { x: 0, y: 0, z: 0 };
    const step = (dt: number): void => { body.st.pos.z += pace * dt; body.update(dt, null); }, hold = (): { q: Quaternion[]; hips: Vector3 } => ({ q: doll.q.map((q: Quaternion) => new Quaternion(q.x, q.y, q.z, q.w)), hips: new Vector3(doll.hips.x, doll.hips.y, doll.hips.z) }), far = (a: ReturnType<typeof hold>, b: ReturnType<typeof hold>): number => a.q.reduce((s, q, k) => s + 1 - Math.abs(q.dot(b.q[k]!)), 0) + a.hips.distanceTo(b.hips);
    for (let k = 0; k < 240 + slot * 37; k++) step(1 / 60);
    // Whoever walks is filmed for two double steps, however long those are; all others for some seconds, and brought back to how they began.
    let seconds = 6, rate = 10, soft = 9;
    if (pace) { const all = Array.from({ length: 200 }, () => { step(1 / 60); return hold(); }); let best = 0, least = Infinity; for (let f = 50; f < 100; f++) { const d = far(all[0]!, all[f]!) + far(all[20]!, all[20 + f]!) + far(all[40]!, all[40 + f]!); if (d < least) { least = d; best = f; } } seconds = best / 60 * 2; rate = 15; soft = 4; }
    const frames = Math.round(seconds * rate), dt = seconds / frames, shots: ReturnType<typeof hold>[] = [];
    // (a sudden gesture where the round begins again would be cut in two: then they are filmed once more, a little later)
    for (let again = 0; again < 5; again++) { shots.length = 0; for (let f = 0; f < frames + soft; f++) { shots.push(hold()); for (let k = 0; k < 6; k++) step(dt / 6); } const steps = shots.slice(1, frames).map((q, k) => far(shots[k]!, q)); if (far(shots[frames - 1]!, shots[frames]!) <= Math.max(...steps) * 1.1) break; for (let k = 0; k < 80; k++) step(1 / 60); }
    for (let f = 0; f < soft; f++) { const u = (f + 1) / (soft + 1), k = u * u * (3 - 2 * u), from = shots[frames + f]!, to = shots[f]!; to.q.forEach((q, b) => q.copy(from.q[b]!.clone().slerp(q, k))); to.hips.copy(from.hips.clone().lerp(to.hips, k)); }
    let tall = 0, round = 0; const ends = [rig.id.head, rig.id.handL, rig.id.handR, rig.id.footL, rig.id.footR] as number[], moments = shots.slice(0, frames).map((s) => {
      doll.q.forEach((q: any, b: number) => q.copy(s.q[b]!)); doll.hips.copy(s.hips); doll.stale(); doll.solve(); const o = new Float32Array((own + p.holds.length + (p.on ? 1 : 0)) * 12); if (p.on) o.set(STILL, (own + p.holds.length) * 12);
      for (let b = 0; b < own; b++) { q0.copy(doll.wq[b]).multiply(new Quaternion().copy(rig.restQ[b]).invert()); shift.copy(rig.restPos[b]).applyQuaternion(q0).negate().add(doll.wp[b]); const { x, y, z, w } = q0; o.set([1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), shift.x, 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), shift.y, 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y), shift.z], b * 12); }
      into.things.begin(); for (const t of p.holds) into.things.held(t, doll, 0, 0, 0, 0, c.tall, WORN); p.holds.forEach((t, k) => o.set((into.things.kinds[thing(into.things, t)].data as Float32Array).subarray(0, 12), (own + k) * 12));
      for (const b of ends) { round = Math.max(round, Math.hypot(doll.wp[b].x, doll.wp[b].z)); tall = Math.max(tall, doll.wp[b].y); } return o;
    });
    return { moments, seconds, tall, round };
  };
  /** m from what is held to its hand's bone at the most: a pole is long */
  const reachOf = (t: string): number => { const p = into.things.kinds[thing(into.things, t)].geo.attributes.position; let m = 0; for (let v = 0; v < p.count; v++) m = Math.max(m, Math.hypot(p.getX(v), p.getY(v), p.getZ(v))); return m; };

  // ---- everybody
  const helped: number[] = [], along: [number, number][] = [], alongOf = (lane: number): [number, number] => along[lane] ??= ((l) => shows(Array.from({ length: 12 }, (_, k) => at(l, k / 12)).flatMap(([x, z]) => SIX.map((n) => into.light([x + n[0] * 0.18, floor + FIELD.up, z + n[2] * 0.18], n)))))(lanes[lane]!);
  const used = new Set<string>();
  const ways = lanes.map((l) => { const pace = l.long / l.beats / BEAT, n = Math.ceil(l.long / 0.35), pts = Array.from({ length: n + 1 }, (_, k) => at(l, k === n ? 0 : k / n)).map(([x, z]) => ({ x, z, y: yOf(x, z, floor) })), keep = [0]; for (let k = 1; k < n; k++) { const a = pts[keep.at(-1)!]!, b = pts[k + 1]!, long = Math.hypot(b.x - a.x, b.z - a.z) || 1; if (long > 3 || pts.slice(keep.at(-1)! + 1, k + 1).some((m) => Math.abs((m.x - a.x) * (b.z - a.z) - (m.z - a.z) * (b.x - a.x)) / long > 0.02 || Math.abs(m.y - a.y) > 0.03)) keep.push(k); } keep.push(n); const step = l.long / n / pace; return keep.map((k, i): Step => { const a = pts[k]!, b = pts[keep[i + 1] ?? k]!, c = i + 1 < keep.length ? [b.x - a.x, b.z - a.z] : [pts[keep[1]!]!.x - pts[0]!.x, pts[keep[1]!]!.z - pts[0]!.z]; return { ...a, yaw: Math.atan2(c[0]!, c[1]!), seconds: i + 1 < keep.length ? (keep[i + 1]! - k) * step : 0 }; }); });
  /** the movement for what they do, at the pace they go */
  const moveOf = (c: Cast, p: Someone, slot: number, pace: number): number => {
    const load = loadOf(p), doing = `${p.pose} ${load} ${p.seat ?? ''} ${p.lane ?? ''}${p.goes ? ` ${pace.toFixed(3)}` : ''}`, had = c.moves.get(doing); if (had !== undefined) return had;
    const f = film(c, p, slot, pace), { rig } = c.body, name = `${into.roster[slot].key} ${doing}`; bytes += f.moments.length;
    const form = into.forms[c.forms.get(load)!]!, more = Math.max(0, ...p.holds.map(reachOf)); form.tall = Math.max(form.tall, f.tall + 0.35, rig.m.H + 0.12); form.round = Math.max(form.round, f.round + Math.max(0.3, more));
    const does = into.moves.push({ name, seconds: f.seconds, loops: true, speed: pace, moments: f.moments, skeleton: form.skeleton! }) - 1; c.moves.set(doing, does); return does;
  };
  /** the light at somebody's hips and face, from six sides each */
  const litAt = (x: number, y: number, z: number, ups: readonly number[]): { light: V3[]; dark: [number, number] } => { const lit = ups.flatMap((up) => SIX.map((n) => into.light([x + n[0] * 0.18, y + up + n[1] * 0.1, z + n[2] * 0.18], n))), dark = shows(lit); return { dark, light: lit.map((l, k) => { const n = SIX[k % 6]!; return into.fill(l, [x + n[0] * 0.18, y + ups[Math.floor(k / 6)]! + n[1] * 0.1, z + n[2] * 0.18], n, dark[0]); }) }; };
  for (const p of people) {
    const slot = slots.get(p)!, c = await cast(slot), load = loadOf(p), does = moveOf(c, p, slot, paceOf(p));
    used.add(`${slot} ${load}`); const dye = dyeOf(p), form = c.forms.get(load)!; let light: (readonly number[])[], plan: Actor['plan'], dark: readonly [number, number];
    if (p.stands) {
      const s = p.stands, y = s.seat || s.y ? floor + (s.y ?? 0) : yOf(s.x, s.z, floor), ups = s.seat ? [0.55, 1.15] : [0.8, 1.5]; ({ light, dark } = litAt(s.x, y, s.z, ups)); helped.push(dark[0]); plan = [{ at: { x: s.x, y, z: s.z, yaw: s.face }, seconds: 60, does, stays: true }];
    } else if (p.goes) {
      // (a short way: they keep the mean of the light at its places)
      const { legs, lit, pace } = p.goes, all = lit.map((q) => litAt(q.x, q.y, q.z, [0.8, 1.5])), mean = (of: (l: (typeof all)[number]) => number): number => all.reduce((s, l) => s + of(l), 0) / all.length, walks = pace ? moveOf(c, p, slot, pace) : does; light = all[0]!.light.map((_, k) => [0, 1, 2].map((a) => mean((l) => l.light[k]![a]!))); dark = [mean((l) => l.dark[0]), mean((l) => l.dark[1])]; helped.push(dark[0]);
      const put = ({ x, y, z, face }: Spot): Step => ({ x, y, z, yaw: face, seconds: 0 }); plan = legs.map((l) => ('at' in l ? { at: put(l.at), seconds: l.seconds, does, ...(pace ? {} : { stays: true as const }) } : { way: l.way.map((q, i) => { const n = l.way[i + 1]; return { ...put(q), seconds: n ? Math.hypot(n.x - q.x, n.z - q.z) / pace : 0 }; }), does: walks }));
      console.log(`  ${p.id}: ${into.roster[slot].key}, ${p.pose}${load && ` with ${load}`}, at ${legs.map((l) => ('at' in l ? `${l.at.x.toFixed(2)} ${l.at.y.toFixed(3)} ${l.at.z.toFixed(2)}` : `${l.way.length} points`)).join(' > ')}; light ${light.map((l) => Math.max(...l).toFixed(2)).join(' ')}`);
    } else { light = Array.from({ length: 12 }, () => [0, 0, 0]); dark = alongOf(p.lane!); plan = [{ way: ways[p.lane!]!, does }]; }
    const more = [...dye.coat, ...dye.trim, ...dye.legs, p.stands || p.goes ? 0 : 1, ...dark]; into.actors.push(person({ id: p.id, form, look: into.looks.push(light.map((l, k) => [l[0]!, l[1]!, l[2]!, more[k]!])) - 1, plan, ahead: p.ahead, talks: does }));
  }
  // What stands by itself is written like somebody who never moves, has no name and takes no notice of anybody
  if (PHONES) {
    const forms = new Map<string, { form: number; does: number }>(), all = sets(room as Parameters<typeof sets>[0], BARE).filter((s) => here(s.at[0], s.at[2]));
    for (const s of all) {
      let made = forms.get(s.form); if (!made) { const skeleton = into.skeletons.push([{ joint: [0, 0, 0] }]) - 1, list = Uint32Array.from(s.make(sheet)), form = into.forms.push({ levels: [list, list, list, list], until: UNTIL, tall: s.tall, round: s.round, shade: [40, 55], skeleton }) - 1; made = { form, does: into.moves.push({ name: s.form, seconds: 1, loops: true, speed: 0, moments: [Float32Array.from(STILL)], skeleton }) - 1 }; forms.set(s.form, made); }
      const [x, y, z] = [s.at[0], floor + s.at[1], s.at[2]], { light } = litAt(x, y, z, [s.tall * 0.6, s.tall + 0.2]); into.actors.push(person({ id: s.id, form: made.form, look: into.looks.push(light.map((l) => [l[0]!, l[1]!, l[2]!, 0])) - 1, plan: [{ at: { x, y, z, yaw: 0 }, seconds: 60, does: made.does, stays: true }], talks: made.does }));
    }
    console.log(`  beside them ${all.length} benches, drums and tables in ${forms.size} shapes`);
  }
  console.log(`  what dark cloth is given beside its light: ${(helped.reduce((s, h) => s + h, 0) / helped.length).toFixed(2)} on average where they stand, ${along.map((a) => a?.[0].toFixed(2)).filter(Boolean).join(' ')} on the rings`);
  if (missed) console.log(`  ${missed} places have no floor where the game's is, and take the game's`);

  // ---- the light along the rings: at every metre near one of them, and what lies farther off takes its neighbour's
  if (lanes.length) {
    const { x: X, z: Z, wide, deep, up } = FIELD, near = new Uint8Array(wide * deep), values = SIX.map(() => new Float32Array(wide * deep * 3)); let brightest = 0;
    for (const l of lanes) for (let k = 0; k < l.long * 2; k++) { const [x, z] = at(l, k / (l.long * 2)); for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const a = Math.floor(x - X) + i, b = Math.floor(z - Z) + j; if (a >= 0 && b >= 0 && a < wide && b < deep) near[b * wide + a] = 1; } }
    near.forEach((is, k) => { if (!is) return; const x = X + k % wide + 0.5, z = Z + Math.floor(k / wide) + 0.5; const p = SIX.map((n): V3 => [x + n[0] * 0.18, floor + up, z + n[2] * 0.18]), lit = SIX.map((n, t) => into.light(p[t]!, n)), [gives] = shows(lit); SIX.forEach((n, t) => { const light = into.fill(lit[t]!, p[t]!, n, gives); values[t]!.set(light, k * 3); brightest = Math.max(brightest, ...light); }); });
    for (let round = 0; round < 6; round++) { const was = near.slice(); was.forEach((is, k) => { if (is) return; const x = k % wide, z = Math.floor(k / wide), by = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([i, j]) => [x + i!, z + j!] as const).filter(([i, j]) => i >= 0 && j >= 0 && i < wide && j < deep && was[j * wide + i]).map(([i, j]) => j * wide + i); if (!by.length) return; near[k] = 1; for (const v of values) for (let c = 0; c < 3; c++) v[k * 3 + c] = by.reduce((s, b) => s + v[b * 3 + c]!, 0) / by.length; }); }
    values.forEach((v, t) => { for (let k = 0; k < wide * deep; k++) into.field(t, k % wide, Math.floor(k / wide), v.subarray(k * 3, k * 3 + 3)); }); console.log(`  the light on whoever walks: ${brightest.toFixed(2)} at the brightest, of ${FIELD.most}`);
  }
  console.log(`  the crowd: ${people.length} people (${people.filter((p) => p.lane !== undefined || p.goes?.pace).length} walk), ${casts.size} bodies, ${used.size} with what they hold, ${[...casts.values()].reduce((s, c) => s + c.moves.size, 0)} movements of ${bytes} moments`);
}
