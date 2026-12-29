// The wild horses of the Sky Meadow: that game's own herd, set going with nobody near, its body, its steps and its coats. They graze in groups of
// about fourteen, a stallion first, and every fourth is a foal that keeps to its mare. Every group uses the same body and the same movements, so
// another one costs only its ways.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { person, readWebp, type Actor, type Bone, type Form, type Leg, type Look, type Move, type Pixels, type Step } from '@engine2/sdk/life';
// @ts-expect-error three ships no types for it
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';
import type { Sheet } from './body.ts';
import type { Room } from './folk.ts';

/** Which of the groups are here, counted from the one nearest to the horse-master's yurt. There are eleven. */
export const herd = { groups: [0] as number[] };
/** Triangles of coat and of mane and tail: close, in the middle twice, and far. */
const MANY = [{ coat: 4500, hair: 1100 }, { coat: 2150, hair: 700 }, { coat: 1050, hair: 380 }, { coat: 236, hair: 60 }] as const;
/** Horses there, and the seed of their places, coats and wits. */
const HORSES = 161, SEED = 1234;
/** Metres a second that the feet of a grown one and of a foal go, before their size: the pace that game's herd has at grass, and a foal's beside its mare. */
const PACE = 1.4, FOAL = 1.4 * 0.7 / 0.6;
/** Seconds before anything is written down, seconds that are, and how often in a second. */
const SETTLES = 60, LONG = 150, RATE = 10;
/** Shorter ways than this many metres are a shift of weight, and shorter rests than this many seconds none. */
const SHIFTS = 0.4, RESTS = 1.5;
/** A round of the head at grass, in seconds: down, and up for a look. */
const HEAD = 2 * Math.PI / 0.23;
/** What a corner is of, beside the four parts of a person. */
const COAT = 4, HAIR = 5;
/* eslint-disable @typescript-eslint/no-explicit-any */
interface Trace { x: number; z: number; yaw: number }
type Stands = (s: Trace) => { x: number; y: number; z: number; yaw: number };
export interface Herded { actors: Actor[]; said: string[] }

export async function horses(room: Room, folder: string, valley: { ground(x: number, z: number): number; open(x: number, z: number): boolean }, stands: Stands, to: { sheet: Sheet; forms: Form[]; moves: Move[]; looks: Look[]; skeletons: Bone[][]; picture: Pixels; foot: number }): Promise<Herded> {
  const file = (name: string): Buffer => readFileSync(join(folder, 'public/horse', name)), bytes = file('horse.glb'), glb = room.parseHorseGlb(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)) as any;
  room.useHorseFiles([glb]); ['walk', 'trot', 'canter', 'gallop'].forEach((n, i) => room.setGaitSource(i + 1, JSON.parse(file(`${n}.json`).toString('utf8'))));
  const body = new room.HorseBody([glb], null), skeleton = to.skeletons.push(glb.bones.map((b: any): Bone => ({ joint: b.head, ...(b.parent >= 0 ? { parent: b.parent } : {}) }))) - 1;
  const form = await bodyOf(glb, readWebp(join(folder, 'public/horse/horse-m.webp')), skeleton, to), does = movesOf(room, body, skeleton, to.moves);

  // ---- the herd by itself
  // (The land and what stands on it are asked once for every quarter of a metre.)
  const shut = new Map<number, boolean>(), blocked = (x: number, z: number): boolean => { const i = Math.round(x * 4), j = Math.round(z * 4), k = i * 8192 + j; let v = shut.get(k); if (v === undefined) shut.set(k, v = !valley.open(i / 4, j / 4)); return v; };
  const H = new room.Herd(HORSES, { seed: SEED }), world = { time: 0, heightAt: (x: number, z: number) => valley.ground(x, z), blocked, player: { x: 1e4, z: 1e4, speed: 0, mounted: false, concealed: true }, wolves: [], wolfCount: 0 }; H.remove(0);
  const step = (): void => { world.time += 1 / 60; H.update(1 / 60, world); }; for (let k = 0; k < SETTLES * 60; k++) step();
  const groups = new Map<number, number[]>(); for (let i = 1; i < H.n; i++) groups.set(H.band[i], [...(groups.get(H.band[i]) ?? []), i]);
  const yurt = room.getPoi('herd_yurt'), away = (l: number[]): number => l.reduce((s, i) => s + Math.hypot(H.x[i] - yurt.x, H.z[i] - yurt.z), 0) / l.length, order = [...groups.values()].sort((a, b) => away(a) - away(b)), mine = herd.groups.flatMap((g) => order[g]!);
  const begun = Array.from({ length: H.n }, (_, i) => ({ x: H.x[i] as number, z: H.z[i] as number })), traces = new Map<number, Trace[]>(mine.map((i) => [i, []])), note = (): void => { for (const i of mine) traces.get(i)!.push({ x: H.x[i], z: H.z[i], yaw: H.yaw[i] }); };
  note(); for (let k = 1; k <= LONG * 60; k++) { step(); if (k % (60 / RATE) === 0) note(); }
  // A round ends where it began: each goes back to its first place, round the others and by that game's own steering, and stays there.
  for (let k = 1; k <= 60 * 60; k++) {
    for (let i = 1; i < H.n; i++) if (H.mother[i] < 0) { H.tx[i] = begun[i]!.x; H.tz[i] = begun[i]!.z; H.state[i] = Math.hypot(H.x[i] - begun[i]!.x, H.z[i] - begun[i]!.z) < 1.2 ? 0 : 1; H.timer[i] = 99; }
    step(); if (k % (60 / RATE) === 0) note();
  }

  // ---- what each does
  const { plans, whole, met } = apart(mine.map((i) => { const foal = H.role[i] === 2, coat = room.hash2(i, 7, SEED) as number, size = foal ? 0.6 : H.role[i] === 1 ? 1.05 : 0.92 + coat * 0.1; return { i, foal, coat, size, trace: traces.get(i)!, pace: (foal ? FOAL : PACE) * size, walks: foal ? does.trails : does.walks }; }), stands, does.grazes, valley.open);
  const coats = room.HORSE_COATS as { coat: number; points: number; white: number }[];
  const actors = plans.map((p): Actor => {
    const c = coats[Math.min(coats.length - 1, Math.floor(p.coat * coats.length))]!; to.looks.push([[...lit(c.coat), room.whiteMark(c.white, p.coat)], [...lit(c.points), 0]]);
    return person({ id: `horse-${p.i}`, form, look: to.looks.length - 1, size: p.size, plan: p.plan, ahead: p.ahead, talks: does.grazes, manner: { notices: 0, turns: 0.6 } });
  });
  return { actors, said: [`${actors.length} horses of ${H.n - 1}, ${plans.filter((p) => p.foal).length} of them foals; a round of ${whole} s; ${(plans.reduce((n, p) => n + p.begins.length, 0) / plans.length).toFixed(1)} ways each`, `two of them in each other: ${met}`, `the groups from the yurt: ${order.map((l) => `${l.length} at ${away(l).toFixed(0)} m`).join(', ')}`] };
}

interface Horse { size: number; trace: Trace[]; pace: number; walks: number }
/** When each way begins, and where it ends if that isn't home. */
interface Planned { plan: Leg[]; ahead: number; begins: number[]; ends: (Trace | undefined)[]; last: number }
/** So many seconds later than there, and so many metres beside its place. */
interface Other { late: number; x: number; z: number }
const OTHERS: readonly Other[] = [...[-10, -8, -6, -4.5, -3, -2, -1, -0.5, 0.5, 1, 2, 3, 4.5, 6, 8, 10].map((late) => ({ late, x: 0, z: 0 })), ...[0.4, 0.8].flatMap((far) => [0, 1, 2, 3, 4, 5, 6, 7].map((k) => ({ late: 0, x: Math.sin(k * Math.PI / 4) * far, z: Math.cos(k * Math.PI / 4) * far })))];
/**
 * Everybody's plan, with nobody in anybody else. On its trace nobody is, but at one pace each is a little early or late. So some set out a few
 * seconds sooner or later than there, and some graze a step beside their place, until it fits.
 */
function apart<T extends Horse>(all: T[], stands: Stands, grazes: number, open: (x: number, z: number) => boolean): { plans: (T & Planned)[]; whole: number; met: string } {
  const other = all.map((): Other[] => []), make = (a: number): Planned => planOf(all[a]!.trace, all[a]!.pace, stands, grazes, all[a]!.walks, other[a]!), first = all.map((_, a) => make(a)), whole = Math.ceil(Math.max(...first.map((p) => p.last)) + 8);
  const rods = (a: number, p: Planned): number[][] => placesOf(p.plan, p.last, whole).map((q) => [-0.7, -0.35, 0, 0.35, 0.7].flatMap((d) => [q.x + Math.sin(q.yaw) * d * all[a]!.size, q.z + Math.cos(q.yaw) * d * all[a]!.size]));
  const now = first.map((p, a) => ({ p, rods: rods(a, p) })), wide = (a: number, b: number): number => 0.27 * (all[a]!.size + all[b]!.size);
  // Who can meet whom at all: their traces come within a few metres of each other.
  const box = all.map((h) => h.trace.reduce((q, t) => [Math.min(q[0]!, t.x), Math.min(q[1]!, t.z), Math.max(q[2]!, t.x), Math.max(q[3]!, t.z)], [Infinity, Infinity, -Infinity, -Infinity])), near = all.map((_, a) => all.map((_, b) => b).filter((b) => b !== a && box[a]![0]! < box[b]![2]! + 3 && box[b]![0]! < box[a]![2]! + 3 && box[a]![1]! < box[b]![3]! + 3 && box[b]![1]! < box[a]![3]! + 3));
  // How long two are in each other, in fifths of a second, the deeper the worse, and from when on.
  const meet = (p: number[][], q: number[][], w: number): { much: number; times: number; deep: number; from: number } => {
    let much = 0, times = 0, deep = 0, from = -1;
    for (let k = 0; k < p.length; k++) { const a = p[k]!, b = q[k]!, x = a[4]! - b[4]!, z = a[5]! - b[5]!; if (x * x + z * z > 6.5) continue; let near = Infinity; for (let i = 0; i < 10; i += 2) for (let j = 0; j < 10; j += 2) near = Math.min(near, Math.hypot(a[i]! - b[j]!, a[i + 1]! - b[j + 1]!)); const d = w - near; if (d <= 0) continue; if (from < 0) from = k; times++; much += 0.2 + d; deep = Math.max(deep, d); }
    return { much, times, deep, from };
  };
  const pairs = all.map((_, a) => all.map((_, b) => (b > a ? meet(now[a]!.rods, now[b]!.rods, wide(a, b)) : undefined))), of = (a: number, b: number) => pairs[Math.min(a, b)]![Math.max(a, b)]!, stuck = new Set<string>();
  const count = (): string => { const l = pairs.flat().filter((m) => m?.times); return `${(l.reduce((n, m) => n + m!.times, 0) / 5).toFixed(1)} s, ${(100 * Math.max(0, ...l.map((m) => m!.deep))).toFixed(0)} cm at most`; }, before = count(); let moved = 0;
  for (;;) {
    let worst: [number, number] | undefined; for (let a = 0; a < all.length; a++) for (let b = a + 1; b < all.length; b++) if (of(a, b).times && !stuck.has(`${a} ${b}`) && (!worst || of(a, b).much > of(...worst).much)) worst = [a, b]; if (!worst) break;
    const t = of(...worst).from / 5; let best: { a: number; n: number; by: Other; much: number; now: { p: Planned; rods: number[][] } } | undefined;
    for (const a of worst) for (const [n, begins] of now[a]!.p.begins.entries()) {
      // The ways that begin about then, and the one that brought them where they stand, however long ago.
      const next = now[a]!.p.begins[n + 1] ?? Infinity; if ((begins < t - 25 && next < t) || begins > t + 10) continue;
      const was = other[a]![n] ?? { late: 0, x: 0, z: 0 }, had = near[a]!.reduce((s, b) => s + of(a, b).much, 0), end = now[a]!.p.ends[n];
      for (const o of OTHERS) {
        const by = { late: was.late + o.late, x: was.x + o.x, z: was.z + o.z }; if (Math.abs(by.late) > 16 || Math.hypot(by.x, by.z) > 1.3) continue;
        // The last way goes home, and nobody is put into a rock.
        if ((o.x || o.z) && (!end || !open(end.x + o.x, end.z + o.z))) continue;
        other[a]![n] = by; const p = make(a); if (p.last > whole - 1) continue; const r = rods(a, p), much = near[a]!.reduce((s, b) => s + meet(r, now[b]!.rods, wide(a, b)).much, 0) - had; if (much < -0.05 && (!best || much < best.much)) best = { a, n, by, much, now: { p, rods: r } };
      }
      other[a]![n] = was;
    }
    if (!best) { stuck.add(worst.join(' ')); continue; } moved++; const { a } = best; for (const s of [...stuck]) if (s.split(' ').includes(`${a}`)) stuck.delete(s); other[a]![best.n] = best.by; now[a] = best.now; for (const b of near[a]!) { const m = meet(now[a]!.rods, now[b]!.rods, wide(a, b)); pairs[Math.min(a, b)]![Math.max(a, b)] = m; }
  }
  // The last rest and the first are at the same place, so they are one.
  const plans = all.map((h, a) => { const { p } = now[a]!, rest = whole - p.last; (p.plan[0] as { seconds: number }).seconds += rest; return { ...h, ...p, ahead: p.plan.length === 1 ? 0 : rest }; });
  return { plans, whole, met: `${before} in a round; ${count()} after ${moved} went at another time or a step further` };
}
/** Where somebody is five times a second. After the last way they stand where they began. */
function placesOf(plan: readonly Leg[], last: number, whole: number): Trace[] {
  const out: Trace[] = [], long = (l: Leg): number => ('at' in l ? l.seconds : l.way.slice(0, -1).reduce((s, w) => s + w.seconds, 0));
  for (let k = 0; k < whole * 5; k++) {
    let t = k / 5 < last ? k / 5 : 0, l = plan[0]!; for (l of plan) { const n = long(l); if (t < n) break; t -= n; }
    if ('at' in l) { out.push(l.at as Trace); continue; } let i = 0; while (i < l.way.length - 2 && t > l.way[i]!.seconds) t -= l.way[i++]!.seconds; const a = l.way[i]!, b = l.way[i + 1]!, w = Math.min(1, t / a.seconds); out.push({ x: a.x + (b.x - a.x) * w, z: a.z + (b.z - a.z) * w, yaw: a.yaw });
  }
  return out;
}
/** Rests and ways out of where one was. On its ways it has one pace, so that its hoofs stay where they stand, and what it is later there it grazes less. */
function planOf(trace: readonly Trace[], pace: number, stands: Stands, grazes: number, walks: number, other: readonly Other[]): Planned {
  const goes = trace.map((p, k) => { const a = trace[Math.max(0, k - 2)]!, b = trace[Math.min(trace.length - 1, k + 2)]!; return Math.hypot(b.x - a.x, b.z - a.z) * RATE / 4 > 0.25; }), runs: { from: number; to: number }[] = [];
  for (let k = 0; k < goes.length; k++) if (goes[k]) { const l = runs.at(-1); if (l && k - l.to < RESTS * RATE) l.to = k; else runs.push({ from: k, to: k }); }
  const far = (r: { from: number; to: number }): number => { let s = 0; for (let k = r.from + 1; k <= r.to; k++) s += Math.hypot(trace[k]!.x - trace[k - 1]!.x, trace[k]!.z - trace[k - 1]!.z); return s; }, real = runs.filter((r) => far(r) >= SHIFTS);
  const plan: Leg[] = [], begins: number[] = [], ends: (Trace | undefined)[] = []; let here: Trace = trace[0]!, now = 0;
  if (!real.length) return { plan: [{ at: stands(here), seconds: LONG, does: grazes, together: true }], ahead: 0, begins, ends, last: LONG };
  const first = here; real.forEach((r, n) => {
    const home = n === real.length - 1, o = other[n] ?? { late: 0, x: 0, z: 0 }, to = trace[r.to]!, end: Trace = home ? first : { ...to, x: to.x + o.x, z: to.z + o.z }, raw = [here, ...trace.slice(r.from + 1, r.to), end], pts = bent(raw, 0.12), rest = Math.max(n ? RESTS : 0.5, r.from / RATE + o.late - now), way: Step[] = [];
    plan.push({ at: stands(here), seconds: rest, does: grazes, together: true }); now += rest; begins.push(now); ends.push(home ? undefined : end);
    for (let i = 1; i < pts.length; i++) { const a = pts[i - 1]!, b = pts[i]!, long = Math.hypot(b.x - a.x, b.z - a.z); if (long < 0.02) continue; const yaw = Math.atan2(b.x - a.x, b.z - a.z), parts = Math.max(1, Math.round(long / 1.2)); for (let k = 0; k < parts; k++) way.push({ ...stands({ x: a.x + (b.x - a.x) * k / parts, z: a.z + (b.z - a.z) * k / parts, yaw }), seconds: long / parts / pace }); }
    way.push({ ...stands({ ...end, yaw: way.at(-1)!.yaw }), seconds: 0.01 }); plan.push({ way, does: walks }); now += way.slice(0, -1).reduce((s, w) => s + w.seconds, 0); here = { ...end, yaw: way.at(-1)!.yaw };
  });
  // It stands as it came home.
  (plan[0] as { at: { yaw: number } }).at.yaw = here.yaw; return { plan, ahead: 0, begins, ends, last: now };
}
/** The points of a line that it needs, to so many metres. */
function bent(p: readonly Trace[], off: number): Trace[] {
  const a = p[0]!, b = p.at(-1)!, l = Math.hypot(b.x - a.x, b.z - a.z); let most = 0, at = 0;
  for (let k = 1; k < p.length - 1; k++) { const q = p[k]!, t = l ? Math.max(0, Math.min(1, ((q.x - a.x) * (b.x - a.x) + (q.z - a.z) * (b.z - a.z)) / l / l)) : 0, d = Math.hypot(q.x - a.x - (b.x - a.x) * t, q.z - a.z - (b.z - a.z) * t); if (d > most) { most = d; at = k; } }
  return most > off ? [...bent(p.slice(0, at + 1), off).slice(0, -1), ...bent(p.slice(at), off)] : [a, b];
}

/** Its movements: at grass with a look round now and then, and a walk at each of the two paces. */
function movesOf(room: Room, body: any, skeleton: number, moves: Move[]): { grazes: number; walks: number; trails: number } {
  const still = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 }, shot = (): Float32Array => { const out = new Float32Array(body.bones.length * 12); body.root.updateMatrixWorld(true); body.writeSkin(out, 0); return out; }, add = (m: Omit<Move, 'skeleton' | 'loops'>): number => moves.push({ ...m, loops: true, skeleton }) - 1;
  // The head goes to the grass and comes up on that game's own time. Breath, ears and jaw go round four times meanwhile.
  const stands = new room.Gait(body.rig); for (let k = 0; k < 30; k++) stands.step({ ...still, dt: 1 / 60, speed: 0, dist: 0, turn: 0 });
  const MANY = 136, dt = HEAD / MANY / 8; let head = 0.4; const down = (t: number): boolean => Math.sin(2 * Math.PI * t / HEAD - 0.36) > -0.35, grass: Float32Array[] = [];
  for (let k = -MANY * 8; k < MANY * 8; k++) { head += ((down(k * dt) ? -1 : 0.4) - head) * (1 - Math.exp(-2.2 * dt)); if (k < 0 || k % 8) continue; body.poseBones(stands, { ...still, dt: 0, head, clock: k * dt * 4 * room.IDLE_SECS / HEAD }); grass.push(shot()); }
  const walk = (name: string, speed: number): number => {
    const g = new room.Gait(body.rig), STEP = 1 / 480, N = 32, shots: Float32Array[] = []; let z = 0, was = 0, begins = -1, k = 0;
    // Four strides to settle, the last of them in the body too, whose legs remember how they stood. Then one, from where its phase begins anew.
    for (let turns = 0; ; k++) {
      z += speed * STEP; g.step({ dt: STEP, x: 0, y: 0, z, yaw: 0, speed, dist: speed * STEP, turn: 0 }); const now = g.phase - Math.floor(g.phase), anew = now < was - 0.5; was = now; if (anew) turns++;
      if (turns === 5) break; if (anew && turns === 4) { begins = k; shots.length = 0; } if (turns >= 3 && now * N >= shots.length) { body.poseBones(g, { ...still, dt: STEP, z, head: 0.4, clock: 0 }); shots.push(shot()); }
    }
    if (shots.length !== N) throw new Error(`${shots.length} moments of a horse's stride`); return add({ name, seconds: (k - begins) * STEP, speed, moments: shots });
  };
  return { grazes: add({ name: 'horse grazes', seconds: HEAD, speed: 0, moments: grass }), walks: walk('horse walks', PACE), trails: walk('foal walks', FOAL) };
}

/** Its body. The coat's tone, its folds and its dark skin lie on the corners. Only the locks of mane and tail have a picture, for their edges. */
async function bodyOf(glb: any, mask: Pixels, skeleton: number, to: { sheet: Sheet; forms: Form[]; picture: Pixels; foot: number }): Promise<number> {
  const { sheet, picture } = to, W = mask.width, parts: { coat: number[]; hair: number[] } = { coat: [], hair: [] }, at = new Map<number, number>(), index = glb.index.subarray(0, glb.marks.parts.body * 3) as Uint32Array, byte = glb.color instanceof Uint8Array ? 255 : 1;
  const texel = (u: number, v: number, c: number): number => { const x = Math.min(W - 1.001, Math.max(0, u * W - 0.5)), y = Math.min(W - 1.001, Math.max(0, v * W - 0.5)), i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, p = (X: number, Y: number): number => mask.data[(Y * W + X) * 4 + c]! / 255; return (p(i, j) * (1 - a) + p(i + 1, j) * a) * (1 - b) + (p(i, j + 1) * (1 - a) + p(i + 1, j + 1) * a) * b; };
  // Seven locks, upright side by side there, lie on their sides here, five in a row, in what the people leave free at the foot of the picture.
  const locks = [260, 311, 362, 414, 465, 516, 567].map((x) => ({ x: x - 2, y: 823, w: 48, h: 189 })), free = picture.height - to.foot - 1, high = Math.floor(free / 2) - 1, wide = 192; if (high < 24) throw new Error(`Only ${free} rows are left for the horses' manes`);
  const spot = (n: number): [number, number] => [(n % 5) * (wide + 4) + 2, to.foot + 1 + Math.floor(n / 5) * (high + 1)];
  locks.forEach((l, n) => { const [X, Y] = spot(n); for (let y = 0; y < high; y++) for (let x = 0; x < wide; x++) { const u = (l.x + (y + 0.5) / high * l.w) / W, v = (l.y + (x + 0.5) / wide * l.h) / W, o = ((Y + y) * picture.width + X + x) * 4, tone = Math.round(seen(texel(u, v, 0)) * 255); picture.data[o] = tone; picture.data[o + 1] = Math.round(seen(texel(u, v, 1)) * 255); picture.data[o + 2] = tone; picture.data[o + 3] = Math.round(texel(u, v, 3) * 255); } });
  for (const v of index) {
    let n = at.get(v); const kind = glb.color[v * 4 + 3]! / byte, hair = kind > 0.7 && kind < 0.9;
    if (n === undefined) {
      at.set(v, n = sheet.length); const u = glb.uv[v * 2]!, w = glb.uv[v * 2 + 1]!; sheet.kind.push(hair ? HAIR << 1 | 1 : COAT << 1);
      const l = hair ? locks.findIndex((q) => u * W < q.x + q.w + 1) : -1; if (hair && l < 0) throw new Error('a lock of another place');
      if (l >= 0) { const q = locks[l]!, [X, Y] = spot(l); sheet.uv.push((X + (w * W - q.y) / q.h * wide) / picture.width, (Y + (u * W - q.x) / q.w * high) / picture.height); } else sheet.uv.push(0, 0);
      for (let k = 0; k < 3; k++) { sheet.position.push(glb.position[v * 3 + k]!); sheet.normal.push(glb.normal[v * 3 + k]!); } const sum = [0, 1, 2, 3].reduce((s, k) => s + glb.weights[v * 4 + k]!, 0);
      for (let k = 0; k < 4; k++) { sheet.bones.push(glb.joints[v * 4 + k]!); sheet.weights.push(glb.weights[v * 4 + k]! / sum); }
      sheet.own.set(n, { colour: [0, 1, 2, 3].map((k) => glb.color[v * 4 + k]! / byte), stuff: hair ? [0, 1, 0] : [texel(u, w, 0), texel(u, w, 1), texel(u, w, 2)] });
    }
    parts[hair ? 'hair' : 'coat'].push(n);
  }
  const levels: Uint32Array[] = []; let coat = Uint32Array.from(parts.coat), hair = Uint32Array.from(parts.hair);
  for (const [i, m] of MANY.entries()) { coat = await fewer(sheet, coat, m.coat, [2, 1.8, 1.5, 1][i]!, i === 3); hair = await fewer(sheet, hair, m.hair, 1, i === 3); const both = new Uint32Array(coat.length + hair.length); both.set(coat); both.set(hair, coat.length); levels.push(both); }
  return to.forms.push({ levels, until: [6, 14, 34], tall: 2.2, round: 1.7, shade: [70, 110], shadow: 1.5, skeleton }) - 1;
}
/** Fewer triangles over the same corners. `stare`: how much more the head counts. Markings, dark skin and folds stay where they are. */
async function fewer(sheet: Sheet, index: Uint32Array, many: number, stare: number, far: boolean): Promise<Uint32Array<ArrayBuffer>> {
  if (index.length <= many * 3) return Uint32Array.from(index); await MeshoptSimplifier.ready;
  const at = new Map<number, number>(), was: number[] = [], own = Uint32Array.from(index, (v) => { let k = at.get(v); if (k === undefined) { k = was.length; at.set(v, k); was.push(v); } return k; }), A = 9, place = new Float32Array(was.length * 3), more = new Float32Array(was.length * A), HEAD_AT = [0, 1.75, 1.35];
  was.forEach((v, i) => { const P = sheet.position, near = P[v * 3 + 2]! > 1.02 && P[v * 3 + 1]! > 1.25 ? stare : 1, { colour, stuff } = sheet.own.get(v)!; for (let k = 0; k < 3; k++) { place[i * 3 + k] = HEAD_AT[k]! + (P[v * 3 + k]! - HEAD_AT[k]!) * near; more[i * A + k] = sheet.normal[v * 3 + k]!; } more.set([sheet.uv[v * 2]!, sheet.uv[v * 2 + 1]!, colour[1]!, colour[2]!, colour[3]!, stuff[2]!], i * A + 3); });
  const [less] = MeshoptSimplifier.simplifyWithAttributes(own, place, 3, more, A, [0.25, 0.25, 0.25, 1, 1, 0.2, 0.25, 0.6, 0.15], null, many * 3, 1, (far ? ['Permissive', 'Prune'] : ['Permissive']) as never) as [Uint32Array, number];
  return Uint32Array.from(less, (v) => was[v]!);
}
const seen = (v: number): number => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
/** A colour as light. */
const lit = (hex: number): number[] => [16, 8, 0].map((s) => { const c = ((hex >> s) & 255) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
