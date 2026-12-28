// The people of Driftwood as that game has them once the story is over: their own bodies, clothes, places, rounds and
// words, and the eight sailors who go from island to island. Nothing here is made up. What is left out, and why, is printed.
//
// It is always a fair morning in the zone. So nobody lights lamps or runs from a storm, and what they say at night or right
// after a deed of the player's is not said.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BufferAttribute, BufferGeometry, Object3D } from 'three';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { person, readWebp, steps, Walker, wallsOf, writeWebp, type Bone, type Corners, type Form, type Ground, type Leg, type Life, type LifeRecipe, type Look, type Move, type OpenPack, type P3, type Page, type Place, type Step } from '@engine2/sdk/life';
import { DAY, SEA, v3 } from '../shaders/common.ts';
import { deepPalette } from '../src/room/render/palettes.ts';
import { together, type Skin } from './charts.ts';
import { sailing } from './sailors.ts';

/** Their pace on their rounds (rounds.ts), and metres from which the far body is drawn (folk.ts). */
const WALK = 1.35, FAR_FROM = 14;
/** Moments a second, by what they do; what isn't named has 6. */
const FPS: Record<string, number> = { walk: 20, work: 12, cheer: 14, talk: 8, sit_down: 10, stand_up: 10, sail: 6, fish: 5 };
/** Pixels of a skin before its pieces are cut out of it, and those of the picture that holds them all. */
const SKIN = 448, SHEET = 2048;
/** In the order of `look.wgsl`. */
const FACES = ['neutral', 'smile', 'grin', 'stern', 'sad', 'worry'] as const, MARKS: Record<string, number> = { gap: 1, gold: 2, patch: 3 };
/** The face each of them wears (MOOD in render/actors.ts). */
const MOOD: Record<string, (typeof FACES)[number]> = {
  nana: 'smile', pip: 'grin', fitch: 'stern', lumen: 'smile', juno: 'smile', odessa: 'stern', tully: 'grin', marisol: 'smile', barnaby: 'smile', quill: 'stern', wren: 'smile', teo: 'grin', hollis: 'sad', gus: 'grin',
  rook: 'neutral', ines: 'smile', margo: 'smile', mote: 'smile', flicker: 'smile', wick: 'sad', dim: 'worry', brakka: 'stern', dorrit: 'smile', caskie: 'neutral', clover: 'neutral', hob: 'stern', sela: 'stern', minnow: 'neutral', osk: 'grin', tansy: 'grin', pell: 'sad',
};
/** Second places of the same people, for one step of the story each. */
const ONLY_THEN = new Set(['nana_rock', 'nana_strand', 'lumen_wall']);

/**
 * What they say besides their day's chatter: what the game keeps for the night and for the time after its story, wherever it holds by day too.
 * Marin is home on this island, so what is said once she's back is right here. What needs a dark sky, or something one did oneself, stays out.
 */
const ALSO: Readonly<Record<string, readonly string[]>> = {
  nana: ['nana.night1', 'nana_rock.day1', 'nana.mq13_crown'], pip: ['pip.night1', 'pip.mq13_crown'], marin: ['marin.mq13_crown'], fitch: ['fitch.mq05_lamp', 'fitch.mq13_crown'],
  odessa: ['odessa.mq09_gull'], lumen: ['lumen.mq13_crown'], dorrit: ['dorrit.night1'], caskie: ['caskie.night1'], clover: ['clover.night1'], hob: ['hob.night1'], sela: ['sela.night1'], tansy: ['tansy.night1'], pell: ['pell.night1'],
};

const imports = `
export { loadChar, bodyOf } from './src/render/chars/load';
export { CharBody } from './src/render/chars/body';
export { Pose, sample } from './src/render/chars/clips';
export { seatBehind } from './src/render/chars/folk';
export { NPCS } from './src/sim/quests/content/npcs';
export { ROUNDS } from './src/game/life/rounds';
export { WHO, block, hasBlock } from './src/story';
export { LOOKS } from './src/story/looks.gen';
export { Sailors, moorFor, STOPS, stopById } from './src/game/life/sailors';
export { SailorView } from './src/game/life/sailorView';
export { SAILORS } from './src/game/life/people';
export { weaponModel } from './src/render/models/weapons';
export { getTerrain } from './src/world/terrain';`;

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Room = any;

export class Sheet {
  position: number[] = []; normal: number[] = []; uv: number[] = []; bones: number[] = []; weights: number[] = []; colour: number[] = []; stuff: number[] = []; kind: number[] = [];
  get length(): number { return this.kind.length; }
  add(p: ArrayLike<number>, n: ArrayLike<number>, uv: readonly number[], bones: readonly number[], weights: readonly number[], colour: readonly number[], stuff: readonly number[], kind: number): number {
    for (let k = 0; k < 3; k++) { this.position.push(p[k]!); this.normal.push(n[k]!); this.stuff.push(stuff[k]!); }
    for (let k = 0; k < 4; k++) { this.bones.push(bones[k] ?? 0); this.weights.push(weights[k] ?? 0); this.colour.push(colour[k]!); }
    this.uv.push(uv[0]!, uv[1]!); return this.kind.push(kind) - 1;
  }
  done(): Corners { const f = (a: number[]): Float32Array => Float32Array.from(a); return { position: f(this.position), normal: f(this.normal), uv: f(this.uv), bones: Uint8Array.from(this.bones), weights: f(this.weights), colour: f(this.colour), stuff: f(this.stuff), kind: Uint16Array.from(this.kind) }; }
}
/** Something drawn in plain paint, on one bone: its colours are light, and what is over 1 is light of its own. */
export function thing(sheet: Sheet, g: BufferGeometry, at: Matrix4, bone: number): Uint32Array {
  const P = g.getAttribute('position'), N = g.getAttribute('normal'), C = g.getAttribute('color'), p = new Vector3(), n = new Vector3(), out: number[] = [];
  const list = g.index?.array ?? Uint32Array.from({ length: P.count }, (_, i) => i), had = new Map<number, number>();
  for (const v of list) {
    let k = had.get(v);
    if (k === undefined) {
      p.fromBufferAttribute(P as BufferAttribute, v).applyMatrix4(at); n.fromBufferAttribute(N as BufferAttribute, v).transformDirection(at);
      const c = [C.getX(v), C.getY(v), C.getZ(v)], most = Math.max(1, ...c); had.set(v, k = sheet.add(p.toArray(), n.toArray(), [0, 0], [bone], [1], [...c.map((x) => (x / most) ** (1 / 2.2)), 1], [Math.min(1, (most - 1) / 4), 0, 0], 0));
    }
    out.push(k);
  }
  return Uint32Array.from(out);
}

/** One of them, with everything that the game knows of their body. */
export interface Body { id: string; kit: any; body: any; skeleton: number; form: number; look: number; tall: number; bones: Object3D[]; rest: Vector3[]; /** Turns of all bones and the hips' place. */ move(name: string, o?: Record_): number }
export type Stays = (b: Body, pose: string, at: Place, seconds: number, /** They do nothing else. */ only?: boolean, /** Metres to the seat behind them. */ back?: number) => Leg[];
export interface Record_ { /** Metres a second that they go instead of the clip's own. */ pace?: number; key?: string; seconds?: number; /** Where the whole body is, at each part of the round. */ carried?: (part: number) => Matrix4; tool?: boolean }

async function make(room: Room, folder: string, ground: Ground, pack: OpenPack): Promise<Life> {
  const sheet = new Sheet(), skeletons: Bone[][] = [], forms: Form[] = [], looks: Look[] = [], moves: Move[] = [], left: string[] = [], skins: (Skin & { base: number })[] = [], walls = wallsOf(pack), walker = new Walker(ground, walls, { least: SEA - 0.35 }), below = new Walker(ground, walls), terrain = room.getTerrain();
  const faces = new Map<string, string>(Object.entries(room.LOOKS as Record<string, string>).flatMap(([face, ids]) => ids.split(' ').map((id): [string, string] => [id, face])));

  // ---- bodies, and what they do
  /** `add`: things that they carry, on bones of their own or on one of the skeleton's. */
  // Each place of the Deep has a light of its own. Whoever is there has that of where they stand: its number, from 1.
  const deeps: { sun: number[]; ambSky: number[]; ambGround: number[]; rim: number[] }[] = [];
  const litAs = (x: number, z: number): number => {
    const p = deepPalette(x, z), l = { sun: p.sun.toArray(), ambSky: p.sky.toArray(), ambGround: p.ground.toArray(), rim: p.rim.toArray() }, off = (o: typeof l): number => Math.max(...(['sun', 'ambSky', 'ambGround', 'rim'] as const).flatMap((k) => l[k].map((v, i) => Math.abs(v - o[k][i]!))));
    const like = deeps.findIndex((o) => off(o) < 0.03); return like < 0 ? deeps.push(l) : like + 1;
  };
  const bring = async (id: string, deep: number, speaks: number, add?: (b: Body) => Uint32Array[]): Promise<Body> => {
    const kit = await room.loadChar(id, 'phone', id, false), body = new room.CharBody(kit), bones = body.bones as Object3D[], rest = bones.map((b) => new Vector3().setFromMatrixPosition(b.matrixWorld)), f = kit.face, TOOL = bones.length;
    const g = body.mesh.geometry as BufferGeometry, get = (n: string): BufferAttribute => g.getAttribute(n) as BufferAttribute, [P, N, U, J, W, M] = ['position', 'normal', 'uv', 'skinIndex', 'skinWeight', '_mark'].map(get) as BufferAttribute[], base = sheet.length;
    const toward = new Vector3(0, 0.26, 0.97), n = new Vector3(), four = (a: BufferAttribute, v: number): number[] => [a.getX(v), a.getY(v), a.getZ(v), a.getW(v)], uv = new Float32Array(P!.count * 2); let tall = 0;
    for (let v = 0; v < P!.count; v++) {
      const p = [P!.getX(v), P!.getY(v), P!.getZ(v)], mark = four(M!, v), k = Math.max(0, Math.min(1, (p[2]! / f.fit[2] - 0.03) / 0.022)), flat = mark[0]! * k * k * (3 - 2 * k) * 0.86; tall = Math.max(tall, p[1]!);
      // A face takes the light as something nearly flat (`vFaceN` in charMat.ts).
      n.fromBufferAttribute(N!, v).normalize().lerp(toward, flat).normalize(); uv[v * 2] = U!.getX(v); uv[v * 2 + 1] = U!.getY(v);
      sheet.add(p, n.toArray(), [0, 0], four(J!, v), four(W!, v), mark, [0, 0, 0], 1);
    }
    const near = Uint32Array.from(g.index!.array), far = Uint32Array.from((kit.far as BufferAttribute).array); skins.push({ base, uv, lists: [near, far], pixels: readWebp(join(folder, 'public/chars', `${id}.webp`), [SKIN, SKIN]) });
    const up = bones.map((b) => bones.indexOf(b.parent!)), own: Bone[] = bones.map((b, i) => ({ joint: rest[i]!.toArray(), ...(up[i]! >= 0 ? { parent: up[i]! } : {}), ...(b.name === 'head' ? { name: 'head' } : {}) }));
    // What a hand holds only now and then has a bone of its own.
    if (add) own.push({ joint: rest[bones.indexOf(body.bone.handR)]!.toArray(), parent: bones.indexOf(body.bone.handR) });
    const skeleton = skeletons.push(own) - 1, known = new Map<string, number>(), hand = bones.indexOf(body.bone.handR);

    const play = (name: string, o: Record_ = {}): number => {
      const key = o.key ?? name, had = known.get(key); if (had !== undefined) return had;
      const clip = kit.bank.clips.get(name); if (!clip) throw new Error(`${id} has no "${name}"`);
      const pace = clip.speed > 0 ? o.pace ?? clip.speed : 0, one = clip.dur * (pace ? clip.speed / pace : 1), seconds = o.seconds ?? one, turns = Math.max(1, Math.round(seconds / one)), many = Math.max(pace ? 12 : 2, Math.round(seconds * (FPS[name] ?? 6))) + (clip.loop ? 0 : 1), dt = seconds / (clip.loop ? many : many - 1), sub = Math.max(1, Math.round(dt * 60));
      const pose = new room.Pose(kit.bank.bones.length), set = (t: number): void => { room.sample(clip, t / seconds * (clip.loop ? turns * clip.dur : clip.dur), pose); body.setPose(pose); }, S = body.springs;
      // Hair and cloth swing as they do there: in the morning's breeze, and in that of the way that is gone. They need a while to settle.
      body.root.position.set(0, 0, 0); body.root.rotation.set(0, 0, 0); S.wind.set(0.8, 0, 0.5 - pace); set(0); body.root.updateMatrixWorld(true); S.settle();
      const step = (t: number, h: number): void => { set(t); body.root.position.z += pace * h; S.update(h); };
      const before = clip.loop ? Math.max(1, Math.ceil(1.5 / seconds)) * seconds : 0; for (let t = -before; t < -1e-6; t += dt / sub) step(t, dt / sub);
      const soft = clip.loop ? Math.max(1, Math.round(Math.min(0.5, seconds / 3) / dt)) : 0, shots: { q: Quaternion[]; hips: Vector3 }[] = [];
      for (let i = 0; i < many + soft; i++) { set(i * dt); shots.push({ q: bones.map((b) => b.quaternion.clone()), hips: bones[0]!.position.clone() }); for (let k = 1; k <= sub; k++) step(i * dt + k * dt / sub, dt / sub); }
      // A gust never comes twice the same: the last of it goes over into the first.
      for (let i = 0; i < soft; i++) { const w = (i + 1) / (soft + 1), [a, b] = [shots[many + i]!, shots[i]!]; b.q = b.q.map((q, k) => a.q[k]!.clone().slerp(q, w)); b.hips = a.hips.clone().lerp(b.hips, w); }
      const moments = shots.slice(0, many).map(({ q, hips }, i) => {
        const out = new Float32Array(own.length * 12), all: Matrix4[] = [], carried = o.carried?.(i / many) ?? new Matrix4(), one = new Vector3(1, 1, 1);
        bones.forEach((b, k) => { const m = new Matrix4().compose(k ? b.position : hips, q[k]!, one); all.push(up[k]! >= 0 ? m.premultiply(all[up[k]!]!) : m); });
        const put = (k: number, m: Matrix4): void => { const e = m.elements; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) out[k * 12 + r * 4 + c] = e[c * 4 + r]!; };
        const skin = all.map((m, k) => m.clone().premultiply(carried).multiply(new Matrix4().makeTranslation(-rest[k]!.x, -rest[k]!.y, -rest[k]!.z))); skin.forEach((m, k) => put(k, m));
        // A tool that isn't there just now is nothing, in the hand.
        if (add) { const p = rest[hand]!.clone().applyMatrix4(skin[hand]!); put(TOOL, o.tool ? skin[hand]! : new Matrix4().makeScale(0, 0, 0).setPosition(p)); }
        return out;
      });
      const n = moves.push({ name: `${id} ${key}`, seconds, loops: clip.loop, speed: pace, moments, skeleton }) - 1; known.set(key, n); return n;
    };
    const me: Body = { id, kit, body, skeleton, form: forms.length, look: looks.length, tall, bones, rest, move: play };
    body.root.updateMatrixWorld(true); const more = add?.(me) ?? [], whole = (l: Uint32Array): Uint32Array => Uint32Array.from([...l.map((v) => v + base), ...more.flatMap((m) => [...m])]), [a, b] = [whole(near), whole(far)];
    forms.push({ levels: [a, a, a, b], until: [FAR_FROM, FAR_FROM, FAR_FROM], tall, round: 1.6, shade: [40, 70], skeleton });
    const rgb = (c: any): number[] => body.skin[c].value.toArray(), eye = f.eye as number[];
    looks.push([eye, [f.mouth[0], f.mouth[1], f.brow, f.mark ? MARKS[f.mark] ?? 0 : 0], [f.plaster?.[0] ?? 0, f.plaster?.[1] ?? 0, f.plaster ? 1 : 0, f.browW ?? 1], [...f.fit, deep], [...rgb('uIris0'), FACES.indexOf(MOOD[id] ?? 'smile')], [...rgb('uIris1'), speaks], rgb('uLine'), rgb('uBrow')]);
    if (f.mark && !MARKS[f.mark]) left.push(`${id}: the mark "${f.mark}" of the face isn't drawn`);
    return me;
  };

  /** What somebody does at a place for so long, as folk.ts has it: now and then they look about, and they sit down and get up. */
  const stays: Stays = (b, pose, at, seconds, only = false, back = 0) => {
    const has = (n: string): boolean => b.kit.bank.clips.has(n), as = has(pose) ? pose : pose === 'cheer' ? 'talk' : 'idle', once = (n: string): Leg => ({ at, seconds: b.kit.bank.clips.get(n).dur, does: b.move(n), together: true });
    if (as === 'sit') {
      // While they sit down their hips go back onto the seat, and forward again as they get up.
      const seat = { ...at, x: at.x - Math.sin(at.yaw) * back, z: at.z - Math.cos(at.yaw) * back }, sits: Leg = { at: seat, seconds: only ? seconds : Math.max(4, seconds - 4), does: b.move('sit'), stays: true }; if (only) return [sits];
      const over = (n: string, p: Place, q: Place): Leg => (back ? { way: [{ ...p, seconds: b.kit.bank.clips.get(n).dur }, { ...q, seconds: 0 }], does: b.move(n), together: true } : { ...once(n), stays: true });
      return [over('sit_down', at, seat), sits, over('stand_up', seat, at)];
    }
    if (as !== 'idle' || !has('idle_look')) return [{ at, seconds, does: b.move(as) }];
    const out: Leg[] = [], look = b.kit.bank.clips.get('idle_look').dur as number; let rest = seconds;
    for (let i = 0; rest > look + 5; i++) { const s = Math.min(7 + (i % 3) * 2.3, rest - look); out.push({ at, seconds: s, does: b.move('idle') }, once('idle_look')); rest -= s + look; }
    if (rest > 0.5 || !out.length) out.push({ at, seconds: Math.max(1, rest), does: b.move('idle') }); return out;
  };

  // ---- the people who stay on their island
  const actors: Life['actors'] = [], posts: { id: string; at: P3 }[] = [];
  for (const [index, n] of (room.NPCS as any[]).entries()) {
    if (ONLY_THEN.has(n.id)) { left.push(`${n.id}: a second place of ${n.name} for one step of the story`); continue; }
    const id = room.bodyOf(n.look, n.id) as string, deep = n.at[2] === 'deep', feet = deep ? below : walker;
    // On the game's own ground there, or on what is built over it. Where they stand on a deck the game says how high to look.
    const stand = n.raised !== undefined ? feet.land(n.at[0], n.at[1], n.raised + 0.4, 4) : feet.land(n.at[0], n.at[1], (deep ? terrain.lowerAt(n.at[0], n.at[1]) : terrain.upperAt(n.at[0], n.at[1])) + 0.8, 2);
    if (stand === undefined) { left.push(`${n.name}: nothing to stand on at ${n.at[0].toFixed(1)}, ${n.at[1].toFixed(1)}`); continue; }
    const blocks = [...(n.idle as any[][]), ...(ALSO[n.id] ?? []).map((k) => { if (!room.hasBlock(`folk.${k}`)) throw new Error(`nobody says folk.${k}`); return room.block(`folk.${k}`) as any[]; })], said = (n.idle as any[][]).flat().filter((l) => l.who === n.id).map((l) => faces.get(l.id) ?? 'smile'), most = [...new Set(said)].sort((a, b) => said.filter((s) => s === b).length - said.filter((s) => s === a).length)[0] ?? 'smile';
    const b = await bring(id, deep ? litAs(n.at[0], n.at[1]) : 0, Math.max(0, FACES.indexOf(most as 'smile')) || (most === 'neutral' ? 0 : 1)), plan: Leg[] = [], stops = (room.ROUNDS[n.id]?.stops ?? [{ x: n.at[0], z: n.at[1], face: n.yaw, secs: 60, pose: 'idle' }]).map((s: any) => ({ ...s })) as any[];
    const legs = (s: any, at: P3, only: boolean): Leg[] => {
      // With a log behind them, their hips go back onto it.
      const back = s.pose === 'sit' ? seat(s) : 0;
      if (s.pose === 'sit' && !back) { left.push(`${n.name}: sits at "${s.prop}", where nothing is to sit on, so they stand`); return stays(b, 'idle', { x: at[0], y: at[1], z: at[2], yaw: s.face }, s.secs, only); }
      return stays(b, s.pose, { x: at[0], y: at[1], z: at[2], yaw: s.face }, s.secs, only, back);
    };
    const seat = (s: any): number => room.seatBehind((x: number, z: number, y: number) => ground.under(x, z, y, 3) ?? -1e3, s.x, ground.under(s.x, s.z, stand + 1, 3) ?? stand, s.z, s.face) as number;
    const room_ = (at: P3, what: string): P3 => { const p = feet.beside(at); if (!p) throw new Error(`${n.name} has no room at ${what}`); if (p !== at) console.log(`  ${n.name} stands ${(Math.hypot(p[0] - at[0], p[2] - at[2]) * 100).toFixed(0)} cm beside their place at ${what}: "${feet.touch(at[0], at[2], at[1])!.piece}" is there`); return p; };
    const first = room_([stops[0].x, stand, stops[0].z], stops[0].prop ?? 'their post'); posts.push({ id: n.id, at: first });
    /** Where they turn, or a little beside it if something is there now. */
    const clear = (v: readonly [number, number], from: P3): [number, number] => { const h = feet.land(v[0], v[1], from[1] + 1, 3), p = h === undefined ? undefined : feet.beside([v[0], h, v[1]]); return p ? [p[0], p[2]] : [v[0], v[1]]; };
    const go = b.move('walk', { pace: WALK }), found: { s: any; at: P3; way: Step[] }[] = []; let from = first;
    for (const s of stops.slice(1)) {
      const parts: P3[] = []; let at: P3 | undefined = from;
      for (const v of [...(s.via ?? []), [s.x, s.z]] as [number, number][]) { const w: P3[] | undefined = at && (feet.way(at, clear(v, at)) ?? feet.way(at, v)); if (!w) { at = undefined; break; } parts.push(...w); at = w.at(-1); }
      if (at) { const p = room_(at, s.prop); if (p !== at) { const w = feet.way(from, [p[0], p[2]]); at = w?.at(-1); if (w) parts.splice(0, Infinity, ...w); } }
      if (!at) { left.push(`${n.name}: "${s.prop}" can't be walked to in this build of the zone`); continue; }
      found.push({ s, at, way: steps(from, parts, WALK) }); from = at; posts.push({ id: n.id, at });
    }
    let home: Leg | undefined;
    if (found.length === 1) home = { way: found[0]!.way, does: go, back: true };
    else if (found.length) { const w = feet.way(from, [first[0], first[2]]); if (w) home = { way: steps(from, w, WALK), does: go }; else throw new Error(`${n.name}: no way home`); }
    plan.push(...legs(stops[0], first, !found.length)); for (const f of found) { plan.push({ way: f.way, does: go }, ...legs(f.s, f.at, false)); } if (home) plan.push(home);
    // How each block begins comes first: a talk begins with the first page that may be said, and what only follows may always.
    const lines = blocks.flatMap((all, k) => all.map((l, i) => ({ l, k, i, last: i === all.length - 1 }))), order = [...lines.filter((o) => !o.i), ...lines.filter((o) => o.i)], pages = order.map(({ l, k, i, last }): Page => {
      const sound = l.id.replaceAll('.', '_') as string, by = l.who === n.id ? undefined : room.WHO[l.who]?.name as string | undefined; if (!existsSync(join(folder, 'public/voice', `${l.id}.m4a`))) left.push(`${l.id}: no recording`);
      return { says: l.say, sound, ...(by && by !== n.name ? { by } : {}), next: last ? -1 : order.findIndex((o) => o.k === k && o.i === i + 1), ...(!i && blocks.length > 1 ? { when: [['times', '=', k, blocks.length]] } : {}) };
    });
    actors.push(person({ id: n.id, name: n.name, role: n.title, form: b.form, look: b.look, plan, ahead: index * 7.3, talks: b.move('talk'), says: pages, manner: { reach: 3, notices: 7, leaves: 5, eyes: b.tall * 0.88, hint: b.tall + 0.25 } }));
  }

  // ---- and those who sail from one island to the next
  await sailing({ room, sheet, ground, walker, bring, stays, actors, posts, forms, looks, moves, skeletons, left });

  // ---- one picture for all of them. A place in it is kept as a short float, which is finest round 0
  const { picture, uv, used } = together(skins, SHEET); skins.forEach((s, k) => { for (let v = 0; v < s.uv.length / 2; v++) { sheet.uv[(s.base + v) * 2] = uv[k]![v * 2]! * 8 - 4; sheet.uv[(s.base + v) * 2 + 1] = uv[k]![v * 2 + 1]! * 8 - 4; } });
  for (const l of left) console.log(`  left out: ${l}`);
  console.log(`  ${actors.length} actors, ${actors.reduce((n, a) => n + (a.says?.length ?? 0), 0)} lines; the picture is ${picture.width} x ${picture.height}, ${(used * 100).toFixed(0)} in 100 of it used; ${(moves.reduce((n, m) => n + m.moments.length * m.moments[0]!.length * 4, 0) / 1e6).toFixed(1)} MB of moments`);
  const wgsl = readFileSync(new URL('look.wgsl', import.meta.url), 'utf8'), light = (l: Pick<typeof DAY, 'sun' | 'ambSky' | 'ambGround' | 'rim'>, lift: readonly number[], least: number): string => [v3(l.sun), v3(l.ambSky), v3(l.ambGround), v3(l.rim), v3(lift), least.toFixed(2)].join(', ');
  return {
    zone: 'driftwood', skeletons, corners: sheet.done(), forms, looks, moves, actors, picture: new Uint8Array(writeWebp(picture, 86).bytes),
    // Figures in the dark take a warm light of their own (`uCharLift` in sky.ts).
    shading: wgsl.replace('@day', light(DAY, [0, 0, 0], 0)).replace('@deep', deeps.map((l) => `Light(${light(l, [0.27, 0.216, 0.157], 0.35)})`).join(', ')).replace('@many', String(deeps.length)),
    // As theme.css and hud.css have it for a wide screen, in the words of `web/talk.js`.
    box: {
      font: 'ui-rounded, "SF Pro Rounded", system-ui, -apple-system, "Segoe UI", sans-serif', wide: '640 0.92', foot: '0.05', pad: '16 20 14', round: '16', box: '#121834e6', shade: '0.35', edge: '2 solid #fff4d680', side: '2 solid #fff4d680',
      plate: '#ffc83a', plate_edge: '#ffc83a', name: '14 #141a36', role: '12 #141a36bf', text: '15.5 1.25 19 #f6f8ff', more: '#b8c4f0', key: '#34407cd9 #fff4d680 #ffffff', types: '18 0 0',
    },
  };
}

export default { imports, make } satisfies LifeRecipe;
