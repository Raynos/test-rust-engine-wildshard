// Everybody's day. The room plans it itself: this hands its planner the zone's own ground to walk on, and writes down what it
// says. There chance sends them off, some at a time; here all see the same, so everybody of a place goes round in the same
// time, and begins where they keep out of each other's way.
import { steps, yawTo, type Leg, type P3, type Place, type Walker } from '@engine2/sdk/life';
import type { Room } from './bodies.ts';
import { PACE, SWEEPS, type Act, type Stage } from './moves.ts';
import { HOMES } from './places.ts';

type P2 = [number, number];
/** Metres of room that the room's planner wants on both sides of somebody. */
const NEED = 0.35;
/** Seconds: the mean of the time that somebody is at home, and how long each of the two things they do there takes. */
const HOME = 16, TURN = 9;
/** Metres from the middle of a bench to where one stands before it, and seconds to sit down. */
const BEFORE = 0.6, SITS = 1.1;
/** A seat that the room names for nobody, though somebody sits there: a bench of the ring round the great trunk. Where one looks, too. */
const round = (a: number, r: number): P2 => [Math.sin(a) * r, Math.cos(a) * r], SEATS: Record<string, { seat: P2; to: P2 }> = { songkeeper: { seat: round(0.155, 13.75), to: round(0.155, 20) } };
/** People who aren't in a place's own plan do what their list says, and carry nothing while they stand. */
interface Post { x: number; z: number; task: string; dur: [number, number]; act?: string; fx?: number; fz?: number; seat?: P2; carry?: boolean; sweep?: boolean }
interface Day { id: string; posts: Post[]; idles?: [string, string]; group?: string }
export interface Who { id: string; name: string; loc: string; people: string }

/** The ground as the room's planner asks for it: it knows no heights, so they are kept here. */
class Paths {
  readonly #feet: Walker; readonly #floor: (x: number, z: number) => number; readonly #at = new Map<string, number>();
  constructor(feet: Walker, floor: (x: number, z: number) => number) { this.#feet = feet; this.#floor = floor; }
  #key(x: number, z: number): string { return `${x.toFixed(2)},${z.toFixed(2)}`; }
  knows(p: P3): void { this.#at.set(this.#key(p[0], p[2]), p[1]); }
  on(x: number, z: number): P3 | undefined { const y = this.#at.get(this.#key(x, z)) ?? this.#feet.land(x, z, this.#floor(x, z) + 1.3, 2.6); return y === undefined ? undefined : [x, y, z]; }
  /** Whoever is asked for lives here. */
  home: P3 | undefined;
  /** The nearest place with room that one gets to from home, and home from: on what stands there, or on the floor beside it. */
  nearest(x: number, z: number, _ = NEED, most = 2): P2 | null {
    const floor = this.#floor(x, z), high = this.on(x, z), low = this.#feet.land(x, z, floor + 0.3, 1.6), home = this.home;
    for (const p of [high, low === undefined ? undefined : [x, low, z] as P3]) {
      const q = p && this.#feet.beside(p, most); if (!q) continue;
      if (home && Math.hypot(home[0] - q[0], home[2] - q[2]) > 0.05 && !(this.#feet.way(home, [q[0], q[2]])?.every((s, i, all) => i < all.length - 1 || Math.abs(s[1] - q[1]) < 0.3) && this.#feet.way(q, [home[0], home[2]]))) continue;
      this.knows(q); return [q[0], q[2]];
    }
    return null;
  }
  way(a: P2, b: P2): P3[] | undefined { const from = this.on(...a), w = from && this.#feet.way(from, b); if (w) this.knows([b[0], w.at(-1)![1], b[1]]); return w; }
  /** Only what one can also come back from: there are ledges that one steps down and not up. */
  path(ax: number, az: number, bx: number, bz: number): P2[] | null { const w = this.way([ax, az], [bx, bz]); return w && this.way([bx, bz], [ax, az]) ? [[ax, az], ...w.map((p): P2 => [p[0], p[2]])] : null; }
  fits(x: number, z: number): boolean { const p = this.on(x, z); return !!p && !this.#feet.touch(x, z, p[1]); }
  line(ax: number, az: number, bx: number, bz: number): boolean { const p = this.on(ax, az); return !!p && !!this.#feet.straight(p, [bx, bz]); }
  known(): boolean { return true; }
  cover(): null { return null; }
  /** Whether one sees from here to there at the height of a belt. */
  sees(a: P3, x: number, z: number): boolean {
    const b = this.on(x, z); if (!b || Math.abs(b[1] - a[1]) >= 1.2) return false; const n = Math.ceil(Math.hypot(x - a[0], z - a[2]) / 0.2);
    for (let i = 1; i <= n; i++) { const k = i / n, y = a[1] + (b[1] - a[1]) * k + 0.8; if (this.#feet.walls.touch(a[0] + (x - a[0]) * k, a[2] + (z - a[2]) * k, y - 0.05, y + 0.05, 0.05)) return false; }
    return true;
  }
}

/** The days of all of `folk`, in the order in which the room plans them: whoever comes later keeps clear of those before. */
export function days(room: Room, folk: readonly Who[], feet: Walker, left: string[]): { day: Day; paths: Paths; home: P3 }[] {
  const out: { day: Day; paths: Paths; home: P3 }[] = [], groups = new Map<string, Who[]>();
  const wood = new Set(['lodge', 'cabin', 'camp1', 'mill', 'sawmill', 'old_bridge', 'liftbase']), hubs = Object.values(room.HUBS) as any[];
  for (const n of folk) { const k = wood.has(n.loc) ? 'forest' : n.loc, g = groups.get(k); if (g) g.push(n); else groups.set(k, [n]); }
  for (const [key, all] of groups) {
    const ys = all.map((n) => HOMES[n.id]![1]).sort((a, b) => a - b), floor = ys[ys.length >> 1]!, paths = new Paths(feet, key === 'forest' ? room.groundHeight : () => floor), taken: { x: number; z: number }[] = [], hub = hubs.find((h) => all.some((n) => n.loc === h.loc));
    const homes = all.map((n) => { const [x, y, z] = HOMES[n.id]!, on = feet.land(x, z, y + 0.6, 1.8); if (on === undefined) throw new Error(`${n.name}: nothing to stand on at home`); const p: P3 = [x, on, z]; paths.knows(p); return p; });
    all.forEach((n, i) => {
      const [x, y, z] = paths.home = homes[i]!, plan = hub?.plans.find((p: any) => p.id === n.id); let day = plan ? room.planned(hub, plan, { ref: n.id, pos: { x, z } }, paths) as Day | null : null;
      if (n.id === 'tanner') { const t = room.TACK_STAND; paths.knows([t.x, feet.land(t.x, t.z, room.groundHeight(t.x, t.z) + 1.3, 2.6)!, t.z]); day = { id: n.id, posts: [{ x: t.x, z: t.z, task: 'tack', dur: [60, 60], act: 'tack', fx: t.x + Math.sin(t.yaw), fz: t.z + Math.cos(t.yaw) }] }; }
      if (plan && day) for (const s of plan.loop) if (!day.posts.some((p) => p.task === s.spot)) left.push(`${n.name}: no way to "${s.spot}" in this build of the zone`);
      if (!day) {
        const avoid = [...homes.map(([hx, , hz]) => ({ x: hx, z: hz })), ...taken].filter((q) => q.x !== x || q.z !== z), acts = [0, 1, 2].map((k) => room.duty(n.id, k) as string).filter((a) => a !== 'carry');
        const r = room.roundsFor(n.id, { x, z }, 1, (px: number, pz: number) => paths.sees([x, y, z], px, pz), avoid, paths, key !== 'forest') as Day; day = r; r.idles = [acts[0]!, acts[1] ?? 'stand']; r.posts.forEach((p, k) => { if (k) p.act = room.duty(n.id, k); });
      }
      if (!day.group) taken.push(...day.posts.slice(1)); out.push({ day, paths, home: paths.on(day.posts[0]!.x, day.posts[0]!.z)! });
    });
  }
  return out;
}

const place = (p: readonly number[], yaw: number): Place => ({ x: p[0]!, y: p[1]!, z: p[2]!, yaw });
/** Metres before and after a step in which the body goes up or down it, one foot below and one above; and how far a straight line may be off that. */
const REACHES = 0.15, TRUE = 0.015, FINE = 0.05;
/** The same way with the ground's own heights: a straight line between two of its points cuts through the stairs and the ledges under it. */
export function level(feet: Walker, from: P3, way: readonly P3[]): P3[] {
  const fine: { p: P3; turn: boolean }[] = [{ p: from, turn: true }]; let y = from[1];
  way.forEach((b) => {
    const a = fine.at(-1)!.p, n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / FINE));
    for (let i = 1; i <= n; i++) { const x = a[0] + (b[0] - a[0]) * i / n, z = a[2] + (b[2] - a[2]) * i / n, last = i === n; y = last ? b[1] : feet.floor(x, z, y) ?? y; fine.push({ p: [x, y, z], turn: last }); }
  });
  // As far to the one side as to the other, so that both ends stay where they are.
  const R = Math.round(REACHES / FINE), soft = fine.map((o, i): P3 => { const k = Math.min(R, i, fine.length - 1 - i); let sum = 0; for (let j = i - k; j <= i + k; j++) sum += fine[j]!.p[1]; return [o.p[0], sum / (2 * k + 1), o.p[2]]; });
  const out: P3[] = [], thin = (a: number, b: number): void => { let worst = -1, off = TRUE; for (let i = a + 1; i < b; i++) { const e = Math.abs(soft[i]![1] - soft[a]![1] - (soft[b]![1] - soft[a]![1]) * (i - a) / (b - a)); if (e > off) { off = e; worst = i; } } if (worst >= 0) { thin(a, worst); thin(worst, b); } else out.push(soft[b]!); };
  let a = 0; fine.forEach((o, i) => { if (i && o.turn) { thin(a, i); a = i; } }); return out;
}
/** A day as legs. `long`: the time at home is made so much longer that the whole takes this. */
export function legsOf(o: { day: Day; paths: Paths; home: P3 }, n: Who, stage: Stage, feet: Walker, ground: { under(x: number, z: number, from: number, drop: number): number | undefined }, left: string[], long = 0): Leg[] {
  const { day, paths, home } = o, out: Leg[] = [], posts = day.posts; let at = home;
  /** What can't be done here: nobody sits on air, and whoever only stands there carries nothing about. */
  const can = (act: string, other: string): Act => (act === 'sit' || act === 'carry' ? (other === 'sit' || other === 'carry' ? 'stand' : other as Act) : act as Act);
  const open = (p: P3, yaw: number): number => [0, Math.PI, Math.PI / 2, -Math.PI / 2].map((d) => yaw + d).find((y) => ![0.5, 0.8, 1.1].some((r) => { const x = p[0] + Math.sin(y) * r, z = p[2] + Math.cos(y) * r; return feet.touch(x, z, p[1]); })) ?? yaw;
  /** To a bench and onto it, and up again: legs, and the place where they end. */
  const sits = (p: P3, seat: P2, to: P2, seconds: number): Leg[] | undefined => {
    // A row of benches has gaps: then the nearest seat within a step.
    const high = (q: P2): number => (ground.under(q[0], q[1], p[1] + 0.8, 0.9) ?? -1e9) - p[1], sat = (q: P2): boolean => { const h = high(q); return h > 0.22 && h < 0.65; };
    if (!sat(seat)) seat = [0.2, 0.4, 0.6, 0.8].flatMap((r) => Array.from({ length: 12 }, (_, k): P2 => [seat[0] + Math.sin(k * Math.PI / 6) * r, seat[1] + Math.cos(k * Math.PI / 6) * r])).find((q) => sat(q) && Math.hypot(q[0] - p[0], q[1] - p[2]) < 2.5) ?? seat;
    const yaw = Math.atan2(to[0] - seat[0], to[1] - seat[1]), top = p[1] + high(seat); if (!sat(seat)) { left.push(`${n.name}: nothing to sit on at ${seat.map((v) => v.toFixed(1)).join(', ')}`); return undefined; }
    const d: P2 = [seat[0] + Math.sin(yaw) * BEFORE, seat[1] + Math.cos(yaw) * BEFORE], near = Math.hypot(d[0] - p[0], d[1] - p[2]) < 0.25, there = near ? [] : paths.way([p[0], p[2]], d); if (!there) return undefined;
    const stand: P3 = near ? p : there.at(-1)!, on = place([seat[0] + Math.sin(yaw) * 0.12, p[1] + Math.max(-0.1, Math.min(0.15, top - p[1] - 0.42)), seat[1] + Math.cos(yaw) * 0.12], yaw), does = stage.move('bank'), before = place(stand, yaw);
    const go: Leg[] = near ? [] : [{ way: steps(p, level(feet, p, there), PACE), does: stage.move('walk') }], back: Leg[] = near ? [] : [{ way: steps(p, level(feet, p, there), PACE), does: stage.move('walk'), back: true }];
    return [...go, { way: [{ ...before, seconds: SITS }, { ...on, seconds: 0 }], does, stays: true }, { at: on, seconds, does, stays: true }, { way: [{ ...on, seconds: SITS }, { ...before, seconds: 0 }], does, stays: true }, ...back];
  };
  const goes = (to: Post, carries: boolean): void => {
    const w = paths.way([at[0], at[2]], [to.x, to.z]); if (!w) throw new Error(`${n.name}: no way to "${to.task}"`); const sweep = !!to.sweep;
    if (w.length) out.push({ way: steps(at, level(feet, at, w), sweep ? SWEEPS : PACE), does: stage.move(sweep ? 'sweeps' : carries ? 'carries' : 'walk') }); at = w.at(-1) ?? at;
  };
  const arrives = (): number => { const l = out.at(-1); return l && 'way' in l ? l.way.at(-1)!.yaw : 0; };
  posts.slice(1).forEach((p, i) => {
    goes(p, !!posts[i]!.carry); const s = (p.dur[0] + p.dur[1]) / 2, act = p.act ?? 'stand', looks = p.fx !== undefined && Math.hypot(p.fx - p.x, p.fz! - p.z) > 0.2, yaw = looks ? Math.atan2(p.fx! - at[0], p.fz! - at[2]) : open(at, arrives());
    const sat = act === 'sit' && p.seat ? sits(at, p.seat, [p.fx!, p.fz!], s) : undefined; if (sat) { out.push(...sat); return; }
    out.push({ at: place(at, yaw), seconds: s, does: stage.move(can(act, day.idles?.[0] ?? 'stand')) });
  });
  if (posts.length > 1) goes(posts[0]!, !!posts.at(-1)!.carry);
  // At home, by turns the two things that they do there.
  const gone = out.reduce((s, l) => s + ('way' in l ? l.way.slice(0, -1).reduce((k, q) => k + q.seconds, 0) : l.seconds), 0), first = posts[0]!, yaw = first.fx !== undefined ? yawTo(at, [first.fx, 0, first.fz!]) : posts.length > 1 ? open(at, arrives()) : open(at, 0), rest = Math.max(HOME, long - gone), [a, b] = day.idles ?? [first.act ?? 'stand', first.act ?? 'stand'];
  const chair = SEATS[n.id], turns = a === b ? 1 : Math.max(2, Math.round(rest / TURN / 2) * 2), stay: Leg[] = [];
  for (let k = 0; k < turns; k++) {
    const act = k & 1 ? b : a, other = k & 1 ? a : b, each = rest / turns, sat = act === 'sit' && chair ? sits(at, chair.seat, chair.to, 1) : undefined;
    if (sat) { const used = sat.reduce((s, l) => s + ('way' in l ? l.way.slice(0, -1).reduce((m, q) => m + q.seconds, 0) : 0), 0); for (const l of sat) if ('at' in l) l.seconds = Math.max(3, each - used); stay.push(...sat); }
    else stay.push({ at: place(at, yaw), seconds: each, does: stage.move(can(act, other)) });
  }
  return [...stay, ...out];
}

export const lasts = (l: Leg): number => ('way' in l ? l.way.slice(0, -1).reduce((k, q) => k + q.seconds, 0) : l.seconds);
/** Where somebody is `t` seconds into their round. */
export function whereAt(plan: readonly Leg[], t: number): P3 {
  t %= plan.reduce((k, l) => k + lasts(l), 0);
  for (const l of plan) {
    const s = lasts(l); if (t > s) { t -= s; continue; } if ('at' in l) return [l.at.x, l.at.y, l.at.z]; let u = l.back ? s - t : t;
    for (let i = 0; i + 1 < l.way.length; i++) { const p = l.way[i]!, q = l.way[i + 1]!; if (u > p.seconds) { u -= p.seconds; continue; } const k = u / p.seconds; return [p.x + (q.x - p.x) * k, p.y + (q.y - p.y) * k, p.z + (q.z - p.z) * k]; }
    const e = l.way.at(-1)!; return [e.x, e.y, e.z];
  }
  const l = plan[0]!; return 'at' in l ? [l.at.x, l.at.y, l.at.z] : [l.way[0]!.x, l.way[0]!.y, l.way[0]!.z];
}
/** So far into their rounds, in seconds, that they come nearest to each other as seldom as can be. All rounds last `long`. */
export function apart(plans: readonly (readonly Leg[])[], long: number): { ahead: number[]; near: { a: number; b: number; metres: number; seconds: number }[] } {
  const N = 240, dt = long / N, tracks = plans.map((p) => Array.from({ length: N }, (_, i) => whereAt(p, i * dt))), ahead: number[] = [], CLOSE = 0.7;
  const cost = (a: number, sa: number, b: number, sb: number): number => { let c = 0; for (let i = 0; i < N; i++) { const p = tracks[a]![(i + sa) % N]!, q = tracks[b]![(i + sb) % N]!, d = Math.hypot(p[0] - q[0], p[2] - q[2]); if (d < CLOSE && Math.abs(p[1] - q[1]) < 1.5) c += (CLOSE - d) ** 2; } return c; };
  plans.forEach((_, a) => { let best = 0, least = Infinity; for (let k = 0; k < N; k += 2) { const s = (k + a * 37) % N; let c = 0; for (let b = 0; b < a; b++) c += cost(a, s, b, ahead[b]!); if (c < least - 1e-9) { least = c; best = s; } } ahead.push(best); });
  // Whoever still gets in somebody's way is moved again, now that all are there.
  for (let round = 0; round < 3; round++) plans.forEach((_, a) => { let best = ahead[a]!, least = Infinity; for (let s = 0; s < N; s++) { let c = 0; for (let b = 0; b < plans.length; b++) if (b !== a) c += cost(a, s, b, ahead[b]!); if (c < least - 1e-9 || (s === ahead[a] && c <= least)) { least = c; best = s; } } ahead[a] = best; });
  const near: { a: number; b: number; metres: number; seconds: number }[] = [];
  plans.forEach((_, a) => { for (let b = 0; b < a; b++) { let least = Infinity, n = 0; for (let i = 0; i < N; i++) { const p = tracks[a]![(i + ahead[a]!) % N]!, q = tracks[b]![(i + ahead[b]!) % N]!, d = Math.hypot(p[0] - q[0], p[2] - q[2]); if (Math.abs(p[1] - q[1]) > 1.5) continue; least = Math.min(least, d); if (d < 0.45) n++; } if (n) near.push({ a, b, metres: least, seconds: n * dt }); } });
  return { ahead: ahead.map((s) => s * dt), near };
}
