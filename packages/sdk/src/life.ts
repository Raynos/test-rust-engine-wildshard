// Whatever lives in a zone, in one file beside the zone's own: `.wslife`. The engine knows bodies, movements, places,
// offers and talks, and nothing of who anybody is. So a person is only a template here, as a dog or a door could be.
// `docs/life-format.md` describes the file, `crates/format/src/life.rs` reads it, and `cook life` writes and checks it.

import { pack, zip } from './life-pack.ts';

export const LEVELS = 4, LOOK = 12;
/** Nothing, where a number is expected. */
const NONE = 0xffffffff;

/** All corners of all bodies, each only once. */
export interface Corners {
  position: Float32Array; normal: Float32Array;
  /** Only read where bit 0 of `kind` is set. */
  uv: Float32Array;
  bones: Uint8Array; weights: Float32Array;
  /** Four numbers from 0 to 1, then three: what they are is up to the zone's shading. */
  colour: Float32Array; stuff: Float32Array;
  /** Bit 0: it has a place in the picture. The other 14 are the zone's. A triangle's corners have the same. */
  kind: Uint16Array;
}
export interface Bone { parent?: number; joint: readonly number[]; /** Only for a bone that the engine's layers ask for, such as `head`. */ name?: string }
export interface Form {
  /** Triangles by the numbers of all corners, the finest first. Fewer than four are filled up with the last. */
  levels: Uint32Array[];
  /** Metres up to which each level but the last is wanted, as one sees with the usual lens. */
  until: readonly [number, number, number];
  /** Metres from the ground to the top, and those round its middle that it never leaves. */
  tall: number; round: number;
  /** Metres at which the shade under it begins to go, and at which it is gone. */
  shade?: readonly [number, number];
  /** The sun's shadow gets room as for a person so many times larger, 1.3 m to each side of a place 1 m over the feet. Only for a beast, which reaches farther. */
  shadow?: number;
  skeleton?: number;
}
/** Up to twelve times four numbers for the zone's shading. */
export type Look = readonly (readonly number[])[];
export interface Move {
  name: string; seconds: number; loops: boolean;
  /** Metres a second that the feet go. */
  speed: number;
  /** Every bone at each moment, three rows of four for each, from the resting surface to where it is. */
  moments: Float32Array[]; skeleton?: number;
}
/** Metres of the zone, and where one looks there, in radians: 0 is +z, and a quarter turn is +x. `zone.view` and `zone.spawn` count from -z. */
export interface Place { x: number; y: number; z: number; yaw: number }
/** A point of a way. `yaw` is where one looks from here to the next one, and `seconds` how long that takes. */
export interface Step extends Place { seconds: number }
/** One after another, and then from the first again. */
export type Leg = { does: number; /** The movement begins with the leg, for those who do something together. */ together?: boolean; /** They sit, say, and turn only to whoever speaks to them. */ stays?: boolean } & (
  | { at: Place; seconds: number; /** Behind a door: nobody sees them. */ hidden?: boolean }
  | { /** The last step's seconds don't count. */ way: Step[]; /** From its end to its beginning. */ back?: boolean });

export type Condition = readonly [fact: 'hour' | 'times' | (string & {}), is: '=' | '!=' | '<' | '>', value: number, /** Compares only what is left of the fact after so many: ['times', '=', 1, 3] is every third time. */ of?: number];
export interface Answer { says: string; /** The page that it leads to, counted from 0. None: the talk is over. */ next?: number; when?: Condition[] }
export interface Page {
  says: string;
  /** Who says it, if it isn't the one whom the talk is with: the player, say. */
  by?: string;
  /** The name of its recording. None: nobody has spoken it. */
  sound?: string;
  /** A movement of its own. */
  does?: number;
  /** The page after it. Left out, it is the one that follows here; -1 is the end. */
  next?: number;
  answers?: Answer[]; when?: Condition[];
}
/** How somebody takes notice of a player. Metres, and 0 of them is never. */
export interface Manner {
  /** The word on the key. */
  word: string;
  /** How near one has to be for it; so near they turn to one; and so far away a talk is over. */
  reach: number; notices: number; leaves: number;
  /** How fast they turn to a player, in parts of what is left a second; seconds of a turn into the next leg. */
  ease: number; turns: number;
  /** Who was held up goes so much faster than the clock: 0.35 is a third more. */
  hurries: number;
  /** Metres over the soles that one looks at, and at which the word stands. */
  eyes: number; hint: number;
}
export interface Actor {
  id: string; name?: string; role?: string;
  form: number; look: number; size?: number;
  plan: Leg[];
  /** So far into the round at the world's beginning, in seconds. */
  ahead?: number;
  manner: Manner;
  says?: Page[];
  /** What they do while they talk. */
  talks: number;
}
export interface Life {
  zone: string;
  skeletons: Bone[][];
  corners: Corners; forms: Form[]; looks: Look[]; moves: Move[]; actors: Actor[];
  /** The zone's own shading of its bodies, in WGSL: `fn body_look(b: BodyIn) -> BodyOut`. */
  shading: string;
  /** One WebP for all of them. Without one, a small white one is written: a page always reads a picture. */
  picture?: Uint8Array;
  /** The look of talking there, in the words of `web/talk.js`. */
  box?: Record<string, string>;
}

/** Somebody one can meet: turns to whoever comes near, talks, and catches up with the day afterwards. */
export const PERSON: Manner = { word: 'Talk', reach: 2.6, notices: 6, leaves: 4.5, ease: 5, turns: 0.45, hurries: 0.35, eyes: 1.6, hint: 2 };
/** Who has no name takes no notice of anybody. */
export function person(p: Omit<Actor, 'manner'> & { manner?: Partial<Manner> }): Actor {
  return { ...p, manner: { ...PERSON, ...(p.name ? {} : { notices: 0 }), ...p.manner } };
}

// ---- whatever goes round must end where it began

/** Metres between two legs that count as the same place, and how much faster than its usual pace somebody may go for a step. */
const MEETS = 0.1, SPRINTS = 3;
const middle = (a: number[]): number => [...a].sort((x, y) => x - y)[a.length >> 1] ?? 0;
const between = (a: Place, b: Place): number => Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
/** Where a round jumps, one sentence for each. */
export function jumpsOf(a: Actor, moves: readonly Move[]): string[] {
  const who = a.name || a.id, out: string[] = [], doing = (g: Leg): string => `"${moves[g.does]?.name}"`;
  const ends = (g: Leg): readonly [Place, Place] => { if ('at' in g) return [g.at, g.at]; const e = [g.way[0]!, g.way.at(-1)!] as const; return g.back ? [e[1], e[0]] : e; };
  a.plan.forEach((g, i) => {
    const next = a.plan[(i + 1) % a.plan.length]!, seen = !('hidden' in g && g.hidden) && !('hidden' in next && next.hidden), off = between(ends(g)[1], ends(next)[0]);
    if (seen && off > MEETS) out.push(`${who}: ${doing(g)} ends ${off.toFixed(2)} m from where ${doing(next)} begins`);
    if (!('way' in g)) return;
    const steps = g.way.slice(0, -1).map((s, k) => between(s, g.way[k + 1]!) / s.seconds), usual = Math.max(middle(steps), 0.2), k = steps.findIndex((v) => v > usual * SPRINTS);
    if (k >= 0) out.push(`${who}: ${doing(g)} goes ${steps[k]!.toFixed(1)} m/s from step ${k + 1} to ${k + 2} of ${g.way.length}, and ${usual.toFixed(1)} otherwise`);
  });
  return out;
}
/** Whether a movement that goes round has its last moment beside its first: a bone goes and turns no further there than twice its longest step. */
export function jumpOf(m: Move): string | undefined {
  const n = m.moments.length; if (!m.loops || n < 3) return undefined;
  const step = (a: Float32Array, b: Float32Array): number => { let most = 0; for (let i = 0; i < a.length; i++) most = Math.max(most, Math.abs(a[i]! - b[i]!)); return most; };
  let usual = 0; for (let i = 1; i < n; i++) usual = Math.max(usual, step(m.moments[i - 1]!, m.moments[i]!));
  const seam = step(m.moments[n - 1]!, m.moments[0]!); return seam > usual * 2 + 0.02 ? `"${m.name}": from its last moment to its first a bone goes ${seam.toFixed(2)}, and ${usual.toFixed(2)} at most otherwise` : undefined;
}

/** Records of one kind, one after another. A letter for each number: `u` a whole one, `f` any. */
class Table {
  readonly #kinds: string; #parts: Uint8Array[] = []; count = 0;
  constructor(kinds: string) { this.#kinds = kinds; }
  add(...row: number[]): number {
    if (row.length !== this.#kinds.length) throw new Error(`${row.length} numbers for ${this.#kinds.length}`);
    const v = new DataView(new ArrayBuffer(row.length * 4)); row.forEach((n, i) => { if (!Number.isFinite(n)) throw new Error(`A number is none, the ${i + 1}th of ${this.#kinds}`); this.#kinds[i] === 'f' ? v.setFloat32(i * 4, n, true) : v.setUint32(i * 4, n, true); });
    this.#parts.push(new Uint8Array(v.buffer)); return this.count++;
  }
  get bytes(): Uint8Array { return joined(this.#parts); }
}
const joined = (all: readonly Uint8Array[]): Uint8Array => { const b = new Uint8Array(all.reduce((k, a) => k + a.length, 0)); let at = 0; for (const a of all) { b.set(a, at); at += a.length; } return b; };
/** A fact's or a bone's number: FNV-1a of its name, as `life::named` in the format has it. */
export const named = (s: string): number => [...new TextEncoder().encode(s)].reduce((h, b) => Math.imul(h ^ b, 0x01000193) >>> 0, 0x811c9dc5);
const IS = ['=', '!=', '<', '>'];

/** A WebP of 4 x 4 white pixels. */
export const WHITE = 'UklGRh4AAABXRUJQVlA4TBEAAAAvA8AAAAfQ//73v/+BiOh/AAA=';
/** What `cook life` makes the file from: its chunks, one after another. */
export function writeLife(l: Life, say = (_: string): void => {}): Uint8Array {
  const jumps = [...l.moves.flatMap((m) => jumpOf(m) ?? []), ...l.actors.flatMap((a) => jumpsOf(a, l.moves))];
  if (jumps.length) throw new Error(`What goes round must end where it began:\n  ${jumps.join('\n  ')}`);
  const strings: Uint8Array[] = [], had = new Map<string, [number, number]>(); let long = 0;
  const word = (s = ''): [number, number] => { let w = had.get(s); if (!w) { const b = new TextEncoder().encode(s); w = [long, b.length]; had.set(s, w); strings.push(b); long += b.length; } return w; };
  const t = {
    SKEL: new Table('uuuu'), BONE: new Table('fffuuu'), FORM: new Table('uuuuuffffffffuuu'), LOOK: new Table('f'.repeat(LOOK * 4)), MOVE: new Table('uuuuuffuuu'), SPOT: new Table('ffffuuuu'), WAYS: new Table('uuuu'), WAYP: new Table('fffff'),
    PLAN: new Table('uuufuu'), ACTR: new Table('uuuuuuuufuufuuuuuuuu'), MANN: new Table('uuffffffffuu'), TALK: new Table('uuuu'), PAGE: new Table('uuuuuuuuuuuu'), ANSW: new Table('uuuuuu'), COND: new Table('uufu'),
  };
  const at = (what: string, n: number | undefined, all: number): number => { if (n === undefined) return NONE; if (!Number.isInteger(n) || n < 0 || n >= all) throw new Error(`${what} is number ${n}, and there are ${all}`); return n; };

  let bones = 0;
  for (const s of l.skeletons) { t.SKEL.add(bones, s.length, 0, 0); s.forEach((b, i) => { if (b.parent !== undefined && !(b.parent < i)) throw new Error(`Bone ${i} comes before its parent`); t.BONE.add(b.joint[0]!, b.joint[1]!, b.joint[2]!, b.parent ?? NONE, b.name ? named(b.name) : 0, 0); }); bones += s.length; }
  const body = pack(l.corners, l.forms, LEVELS, l.moves.map((m) => ({ ...m, bones: l.skeletons[m.skeleton ?? 0]!.length }))); say(body.said);
  for (const f of l.forms) t.FORM.add(at('A skeleton', f.skeleton ?? 0, l.skeletons.length), ...Array.from({ length: LEVELS }, (_, k) => body.lists.get(f.levels[Math.min(k, f.levels.length - 1)]!)!), ...f.until, f.tall, f.round, ...(f.shade ?? [0, 0]), f.shadow ?? 0, 0, 0, 0);
  for (const k of l.looks) { if (k.length > LOOK || k.some((v) => v.length > 4)) throw new Error(`A look has ${LOOK} times four numbers at most`); t.LOOK.add(...Array.from({ length: LOOK * 4 }, (_, i) => k[i >> 2]?.[i & 3] ?? 0)); }
  for (const m of l.moves) t.MOVE.add(...word(m.name), m.skeleton ?? 0, m.moments.length, m.loops ? 1 : 0, m.seconds, m.speed, 0, 0, 0);

  // The same place, way, manner and condition only once.
  const once = <T>(make: (v: T) => number): ((key: string, v: T) => number) => { const known = new Map<string, number>(); return (key, v) => { let n = known.get(key); if (n === undefined) known.set(key, n = make(v)); return n; }; };
  const spot = once((p: Place) => t.SPOT.add(p.x, p.y, p.z, p.yaw, NONE, 1, 0, 0));
  const way = once((steps: Step[]) => {
    const all = steps.slice(0, -1).reduce((k, s) => k + s.seconds, 0), first = t.WAYP.count; let gone = 0;
    if (steps.length < 2 || !steps.slice(0, -1).every((s) => s.seconds > 0)) throw new Error('A way has two steps at least, and each takes time');
    steps.forEach((s, i) => { t.WAYP.add(s.x, s.y, s.z, s.yaw, i === steps.length - 1 ? 1 : gone / all); gone += s.seconds; });
    return t.WAYS.add(first, steps.length, NONE, 0);
  });
  const manner = once((m: Manner) => t.MANN.add(...word(m.word), m.reach, m.notices, m.leaves, m.ease, m.turns, m.hurries, m.eyes, m.hint, 0, 0));
  const when = (c: Condition[] = []): [number, number] => { const first = t.COND.count; for (const [fact, is, value, of = 0] of c) t.COND.add(named(fact), IS.indexOf(is), value, of); return [first, c.length]; };

  for (const a of l.actors) {
    const what = a.name || a.id, first = t.PLAN.count; if (!a.plan.length) throw new Error(`${what} is nowhere`);
    for (const g of a.plan) {
      const does = at(`What ${what} does`, g.does, l.moves.length), flags = (g.together ? 4 : 0) | (g.stays ? 8 : 0);
      if ('way' in g) t.PLAN.add(way(JSON.stringify(g.way), g.way), 1, does, g.way.slice(0, -1).reduce((k, s) => k + s.seconds, 0), flags | (g.back ? 2 : 0), 0);
      else t.PLAN.add(spot(JSON.stringify(g.at), g.at), 0, does, g.seconds, flags | (g.hidden ? 1 : 0), 0);
    }
    let talk = NONE;
    if (a.says?.length) {
      const page = t.PAGE.count, many = a.says.length, next = (n: number | undefined, i: number): number => (n === undefined ? (i + 1 < many ? i + 1 : NONE) : n === -1 ? NONE : at(`A page of ${what}`, n, many));
      a.says.forEach((p, i) => {
        const answers = t.ANSW.count; for (const o of p.answers ?? []) t.ANSW.add(...word(o.says), o.next === undefined ? NONE : next(o.next, i), ...when(o.when), 0);
        t.PAGE.add(...word(p.says), ...word(p.sound), at('A movement', p.does, l.moves.length), next(p.next, i), answers, p.answers?.length ?? 0, ...when(p.when), ...word(p.by));
      });
      talk = t.TALK.add(page, many, 0, 0);
    }
    t.ACTR.add(...word(a.id), ...word(a.name), ...word(a.role), at('A form', a.form, l.forms.length), at('A look', a.look, l.looks.length), a.size ?? 1, first, a.plan.length, a.ahead ?? 0, manner(JSON.stringify(a.manner), a.manner), talk, at('A movement', a.talks, l.moves.length), 0, 0, 0, 0, 0);
  }

  const utf = (s: string): Uint8Array => new TextEncoder().encode(s), box = Object.entries(l.box ?? {}).map(([k, v]) => `${k}\t${v}\n`).join('');
  const picture = l.picture ?? Buffer.from(WHITE, 'base64');
  const parts: [string, number, Uint8Array, boolean][] = [
    ...Object.entries(t).map(([tag, { count, bytes }]): [string, number, Uint8Array, boolean] => [tag, count, zip(bytes), true]),
    ['WORD', long, zip(joined(strings)), true], ['THEM', utf(box).length, zip(utf(box)), true], ['WGSL', utf(l.shading).length, utf(l.shading), false], ['BODY', body.long, body.bytes, true], ['PICT', picture.length, picture, false],
  ];
  const kept = parts.filter(([, count]) => count > 0);
  say(kept.map(([tag, count, b]) => `${tag} ${count} in ${(b.length / 1000).toFixed(1)} kB`).join(', '));
  return joined(kept.flatMap(([tag, count, b, packed]) => { const h = new DataView(new ArrayBuffer(16)); [...tag].forEach((c, i) => h.setUint8(i, c.charCodeAt(0))); h.setUint32(4, count, true); h.setUint32(8, packed ? 1 : 0, true); h.setUint32(12, b.length, true); return [new Uint8Array(h.buffer), b]; }));
}
