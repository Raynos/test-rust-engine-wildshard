// The people of Brasscap as that game has them once everybody has come home: their own bodies, clothes, work, places
// and words. Nothing here is made up. What is left out, and why, is printed.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Group, Mesh, Object3D, SkinnedMesh } from 'three';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { person, readWebp, writeWebp, type Bone, type Corners, type Ground, type Leg, type Life, type LifeRecipe, type Move, type Page, type Pixels, type Place, type Step } from '@engine2/sdk/life';
import { SKY } from '../shaders/common.ts';
import { GUESTS, KEEPERS, POSTS } from './posts.ts';
import { ROOMS } from './rooms.ts';

const STAGE = 4, REST_GRIP = 0.28, WORK_GRIP = 0.72, FPS = 8, WALK = 1.45;
/** How each of the street's looks walks there: `WALKS` in townlife.ts. */
const GAITS: Record<string, string> = { townsman_a: 'old', townswoman_a: 'brisk', townsman_b: 'heavy', miner: 'tired' };
/** Said by somebody who sells, bets or pays in that game. Nobody does here, and each of them has more to say. */
const NOT_HERE = ['Pelts, scrap, teeth.', 'Bring me what they drop.', 'Round the rim and back.', 'Still got my coin?'];
/** From that game's metres to the zone's. */
export const HERE = { x: -250, y: -250, z: -250 } as const;
/** The skeleton's own bones, and three for what somebody holds: two that work moves, and one that stands still. */
const BONES = 31, TOOL = 28, EXTRA = 29, ROOT = 30, HAT = 27, HEAD = 4;

const imports = `
export { Folk } from './src/chars/folk/folk';
export { unpack } from './src/chars/folk/file';
export { Gang, Foe } from './src/chars/folk/foe';
export { dyeOn, DYES } from './src/chars/folk/mats';
export { dressed } from './src/chars/folk/town';
export { HumanAnim, clipDuration } from './src/chars/humanAnim';
export { bodyOf } from './src/chars/folk/cast';
export { NPCS, idleOf } from './src/game/data/npcs';
export { NPC_LOOKS } from './src/game/rpg/looks';
export { npcSpot, npcPlace, GONE } from './src/game/rpg/logic';
export { roundFor, DOORS, streetPath, doorOpens, pickDoor, TOWNSFOLK_LOOKS, TOWNSFOLK_OUT, DRIFTERS, lineFor } from './src/game/rpg/townlife-logic';
export { ROADS } from './src/world/roads';
export { lookFor } from './src/chars/looks';
export { DANCE, PARTS, partsAt, standAt, wayLength, PLACE_Y } from './src/game/data/town-people';
export { trades, tempo } from './src/chars/handWork';
export { occupation } from './src/chars/townWork';
export { clothes } from './src/story/passengers';
export { ROSTER } from './src/story/roster';
export { WALK_HOME } from './src/game/rpg/townlife';
export { homeTalk, ownTalk, SMALL_TALK, HOME_TALK, GROWN_TALK } from './src/story/small-talk';
export { VOICED } from './src/story/voices';
export { POIS } from './src/world/pois';
export { inHand } from './src/game/rpg/in-hand';
export { TELLERS, DOOR_TALK } from './src/story/door-talk';
export { STAFF_MARKS } from './src/chars/shopWorkers';
export { Texture, MeshBasicMaterial } from 'three';`;

/* eslint-disable @typescript-eslint/no-explicit-any */
type Room = any;

// ---- how that game has them, before they become the engine's five things at the end of this file

/** How a corner is coloured: `look.wgsl` reads it. Bit 0 says that it has a place in the picture. */
const KIND = { cloth: 0, skin: 1, eye: 3, hair: 5 } as const, DYES = 7;
/** Triangles by the numbers of all corners, the finest first. */
interface Shape { levels: Uint32Array[] }
/** Left, top, width and height, as parts of the picture. */
type Tile = readonly [number, number, number, number];
interface Figure {
  shape: number; tall: number; dyes: number[][];
  skin?: Tile;
  /** Middles of both eyes, and their size. */
  eyes?: { at: readonly (readonly number[])[]; radius: number; iris: readonly number[]; ring: readonly number[] };
  hair?: { root: readonly number[]; tip: readonly number[] };
}
/** `walks`: 1 on the way to the next one, 2 behind a door, where nobody sees them. */
interface Stop { x: number; y: number; z: number; yaw: number; seconds: number; move: number; walks: number; /** The movement begins with the way. */ together?: boolean }
/** Something that somebody says, and the name of its recording. Empty: nobody has spoken it. */
interface Line { says: string; sound: string }
interface Person { id: string; name: string; role: string; figure: number; stops: Stop[]; ahead: number; talks: number; lines: Line[]; /** What they say, where it isn't one line after another. */ pages?: Page[] }

class Sheet {
  position: number[] = []; normal: number[] = []; uv: number[] = []; bones: number[] = []; weights: number[] = [];
  colour: number[] = []; stuff: number[] = []; kind: number[] = []; dye: number[] = []; weave: number[] = [];
  get length(): number { return this.kind.length; }
  done(): Corners {
    const f = (a: number[]): Float32Array => Float32Array.from(a), u = (a: number[]): Uint8Array => Uint8Array.from(a);
    return { position: f(this.position), normal: f(this.normal), uv: f(this.uv), bones: u(this.bones), weights: f(this.weights), colour: f(this.colour), stuff: f(this.stuff), kind: Uint16Array.from(this.kind, (k, i) => k | this.dye[i]! << 3 | this.weave[i]! << 6) };
  }
}

/** Only the corners that somebody uses, counted from `base`. */
function put(sheet: Sheet, base: number, geometry: any, lists: ArrayLike<number>[], kind: number, more: { bone?: number; at?: Matrix4; dyed?: boolean } = {}): Uint32Array[] {
  if (!geometry.getAttribute('normal')) geometry.computeVertexNormals?.();
  const get = (n: string): any => geometry.getAttribute(n), P = get('position'), N = get('normal'), U = get('uv'), C = get('color'), S = get('stuff'), I = get('skinIndex'), W = get('skinWeight'), part = get('part'), lock = get('lock');
  const at = new Map<number, number>(), p = new Vector3(), n = new Vector3();
  const corner = (v: number): number => {
    let k = at.get(v); if (k !== undefined) return k;
    k = sheet.length - base; at.set(v, k);
    p.fromBufferAttribute(P, v); n.fromBufferAttribute(N, v);
    if (more.at) { p.applyMatrix4(more.at); n.transformDirection(more.at); }
    sheet.position.push(p.x, p.y, p.z); sheet.normal.push(...n.normalize().toArray());
    if (more.bone !== undefined || !I) { sheet.bones.push(more.bone ?? ROOT, 0, 0, 0); sheet.weights.push(1, 0, 0, 0); }
    else for (let c = 0; c < 4; c++) { sheet.bones.push(I.getComponent(v, c)); sheet.weights.push(W.getComponent(v, c)); }
    let own = kind, dye = 0, weave = 0, uv = [0, 0], colour = [1, 1, 1, 1], stuff = [0, 0.8, 0];
    if (kind === KIND.skin) {
      const id = Math.round(part.getX(v) * 255);
      own = id === 1 || id === 2 ? KIND.eye : KIND.skin;
      uv = [U.getX(v) * 2, U.getY(v) * 2];
      // Skin: how much sky, and whether it is the painted hair over the skull. An eye: which one.
      colour = [part.getW(v), id === 2 ? 1 : 0, id > 2 ? 1 : 0, part.getY(v)]; stuff = [0, 0.55, 0];
    } else if (kind === KIND.hair) {
      uv = [U.getX(v) * 8, U.getY(v) * 8]; colour = [lock.getX(v), lock.getY(v), lock.getW(v), lock.getZ(v)]; stuff = [0, 0.62, 0];
    } else {
      colour = C ? [C.getX(v), C.getY(v), C.getZ(v), C.itemSize > 3 ? C.getW(v) : 1] : colour;
      if (S) { const tag = Math.round(S.getX(v) * 255); dye = more.dyed ? Math.floor((tag + 0.5) / 8) : 0; weave = more.dyed ? tag - dye * 8 : tag; stuff = [S.getZ(v), S.getY(v), S.getW(v)]; uv = U ? [U.getX(v) * 64, U.getY(v) * 64] : uv; }
      // A thing that is carried has the paint of the zone's own things: its colours are light, and alpha is roughness.
      else { colour = [...colour.slice(0, 3).map((c) => Math.min(1, c) ** (1 / 2.2)), 1]; stuff = [0, 0.75, 0]; }
    }
    if (weave > 7) weave = 7;
    sheet.uv.push(uv[0]!, uv[1]!); sheet.colour.push(...colour); sheet.stuff.push(...stuff); sheet.kind.push(own); sheet.dye.push(dye); sheet.weave.push(weave);
    return k;
  };
  return lists.map((l) => Uint32Array.from(l, corner));
}
const join2 = (...a: Uint32Array[]): Uint32Array => Uint32Array.from(a.flatMap((l) => [...l]));
const all = (g: any): ArrayLike<number> => g.index?.array ?? Uint32Array.from({ length: g.getAttribute('position').count }, (_, i) => i);
/** Meshes below here, each where it is from `root`. */
function things(of: Object3D, root: Object3D): { mesh: Mesh; at: Matrix4 }[] {
  root.updateWorldMatrix(true, true); const back = root.matrixWorld.clone().invert(), out: { mesh: Mesh; at: Matrix4 }[] = [];
  of.traverse((o) => { if ((o as Mesh).isMesh && !(o as SkinnedMesh).isSkinnedMesh) out.push({ mesh: o as Mesh, at: back.clone().multiply(o.matrixWorld) }); });
  return out;
}

async function make(room: Room, folder: string, ground: Ground): Promise<Life> {
  // Every line has a number there, and its recording is named by it. One without a number has no recording.
  const spoken = [...room.SMALL_TALK, ...room.HOME_TALK, ...room.GROWN_TALK, ...room.DOOR_TALK] as string[][], voiced = (says: string): Line => {
    const sound = spoken.filter((s) => s[3] === says).map((s) => s[0]!.replace('.', '_')).find((n) => room.VOICED[n]?.text === says) ?? '';
    return { says, sound };
  };
  const file = (n: string): ArrayBuffer => { const b = readFileSync(join(folder, 'public/people', n)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
  const sheet = new Sheet(), shapes: Shape[] = [], figures: Figure[] = [], moves: Move[] = [], people: Person[] = [], skins: Pixels[] = [], left: string[] = [];
  const paint = new room.MeshBasicMaterial(), skeleton: Bone[] = [];

  // ---- movements: every bone at each moment, as the game's own animator puts it
  const known = new Map<string, number>();
  interface Doer { h: any; anim: any }
  const moment = ({ h }: Doer, tool?: any): Float32Array => {
    const out = new Float32Array(BONES * 12), m = new Matrix4(), root = h.root as Group;
    root.updateWorldMatrix(true, true); const back = root.matrixWorld.clone().invert();
    const set = (i: number, v: Matrix4): void => { const e = v.elements; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) out[i * 12 + r * 4 + c] = e[c * 4 + r]!; };
    for (let i = 0; i < 28; i++) set(i, m.copy(back).multiply(h.rig.bones[i === HAT ? HEAD : i].matrixWorld).multiply(h.rig.skeleton.boneInverses[i === HAT ? HEAD : i]));
    // Whoever doesn't work has put it away: it is a speck in the hand, and what stood beside them one on the ground.
    const away = new Matrix4().makeScale(1e-3, 1e-3, 1e-3);
    set(TOOL, tool ? m.copy(back).multiply(tool.tool.matrixWorld) : m.copy(back).multiply(h.rig.bones[10].matrixWorld).multiply(away)); set(EXTRA, tool ? m.copy(back).multiply(tool.extra.matrixWorld) : away); set(ROOT, m.identity());
    return out;
  };
  /** Between two moments: every bone turns about its own joint, and the joint stays where its parent has it. */
  const between = ({ h }: Doer, a: Float32Array, b: Float32Array, w: number): Float32Array => {
    const out = new Float32Array(a.length), done: Matrix4[] = [], bones = h.rig.bones as Object3D[], { boneInverses } = h.rig.skeleton;
    const get = (of: Float32Array, i: number): Matrix4 => { const e = of.subarray(i * 12, i * 12 + 12); return new Matrix4().set(e[0]!, e[1]!, e[2]!, e[3]!, e[4]!, e[5]!, e[6]!, e[7]!, e[8]!, e[9]!, e[10]!, e[11]!, 0, 0, 0, 1); };
    const parentOf = (i: number): number => (i === TOOL ? 10 : i >= 28 ? -1 : i === HAT ? HEAD : bones.indexOf(bones[i]!.parent!));
    const blend = (i: number): Matrix4 => {
      if (done[i]) return done[i]!; if (i === HAT) return (done[i] = blend(HEAD));
      const p = parentOf(i), joint = i < 28 ? new Vector3().setFromMatrixPosition(boneInverses[i].clone().invert()) : new Vector3(), [A, B] = [get(a, i), get(b, i)], turn = [new Quaternion(), new Quaternion()] as const, size = [new Vector3(), new Vector3()] as const, none = new Vector3();
      A.decompose(none, turn[0], size[0]); B.decompose(none, turn[1], size[1]);
      const from = (m: Matrix4, all: Float32Array): Vector3 => { const v = joint.clone().applyMatrix4(m); return p < 0 ? v : v.applyMatrix4(get(all, p).invert()); };
      const at = from(A, a).lerp(from(B, b), w); if (p >= 0) at.applyMatrix4(blend(p));
      const m = new Matrix4().compose(none.set(0, 0, 0), turn[0].slerp(turn[1], w), size[0].lerp(size[1], w)); return (done[i] = m.setPosition(at.sub(joint.clone().applyMatrix4(m))));
    };
    for (let i = 0; i < BONES; i++) { const e = blend(i).elements; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) out[i * 12 + r * 4 + c] = e[c * 4 + r]!; }
    return out;
  };
  interface Going { x: number; z: number; yaw: number; speed: number; slant: number }
  const go = ({ h, anim }: Doer, g: Going): void => { h.root.position.set(g.x, 0, g.z); h.root.rotation.y = g.yaw; anim.speed = g.speed; anim.moveAngle = g.slant; };
  /** How far the clock of the steps went from one moment to the next. */
  const since = (was: number, now: number): number => (((now - was) % 1) + 1) % 1;
  /** One round of something, once it has settled in. Where its end doesn't meet its beginning, the last part goes over into it. */
  const record = (key: string, d: Doer, seconds: number, loops: boolean, begin: () => void, o: { speed?: number; settle?: number; soft?: number; angle?: number; tool?: boolean; /** Where they are and how they go, `t` seconds in: their pace changes. */ goes?: (t: number) => Going; /** Times as many steps as the animator takes by itself. */ steps?: number } = {}): number => {
    const had = known.get(key); if (had !== undefined) return had;
    const { anim } = d, many = Math.max(2, Math.round(seconds * (o.speed ? 16 : FPS))), dt = seconds / many, sub = Math.max(1, Math.round(dt * 60)), shots: Float32Array[] = [];
    anim.stopAll(); anim.setJob(null); anim.speed = o.speed ?? 0; anim.moveAngle = o.angle ?? 0; begin();
    const settle = o.settle ?? 1.5, step = dt / sub, goes = (t: number): void => { if (o.goes) go(d, o.goes(t)); const was = anim.phase; anim.update(o.goes ? step : 1 / 60); if (o.steps) anim.phase = (anim.phase + since(was, anim.phase) * (o.steps - 1) + 1) % 1; };
    if (o.goes) for (let i = Math.ceil(settle / step); i > 0; i--) goes(-i * step); else for (let t = 0; t < settle; t += 1 / 60) goes(t);
    const soft = loops ? Math.round((o.soft ?? 0.5) / dt) : 0;
    for (let i = 0; i < many + soft; i++) { shots.push(moment(d, o.tool ? anim.work : undefined)); for (let k = 0; k < sub; k++) if (o.goes) goes((i * sub + k) * step); else anim.update(step); }
    if (o.goes) go(d, { x: 0, z: 0, yaw: 0, speed: 0, slant: 0 });
    for (let i = 0; i < soft; i++) { shots[i] = between(d, shots[many + i]!, shots[i]!, (i + 1) / (soft + 1)); }
    shots.length = many;
    moves.push({ name: key, seconds, loops, speed: o.speed ?? 0, moments: shots }); known.set(key, moves.length - 1);
    return moves.length - 1;
  };
  /** A way straight ahead: the animator counts the steps by the ground that goes by, and by how large the body is. */
  const ahead = (speed: number, angle: number) => (t: number): Going => ({ x: Math.sin(angle) * speed * t, z: Math.cos(angle) * speed * t, yaw: 0, speed, slant: angle });
  const strideOf = (d: Doer, speed: number, angle = 0): number => {
    // The time of one whole stride at this pace, by the animator's own count.
    const { anim } = d, way = ahead(speed, angle); anim.stopAll(); anim.setJob(null); let gone = 0;
    for (let i = 0; i < 360; i++) { const was = anim.phase; go(d, way(i / 60)); anim.update(1 / 60); if (i >= 120) gone += since(was, anim.phase); }
    return 4 / Math.max(gone, 1e-3);
  };
  /** `tall`: whoever is smaller takes more steps for the same way. */
  const walk = (name: string, d: Doer, speed: number, tall: number, carry?: string, angle = 0): number => {
    const key = tall === 1 ? name : `${name} at ${tall.toFixed(2)}`, had = d.h.root.scale.clone(); d.h.root.scale.setScalar(tall);
    const move = known.get(key) ?? record(key, d, strideOf(d, speed, angle), true, () => { if (carry) d.anim.play(carry); }, { speed, angle, settle: 2, soft: 0.12, goes: ahead(speed, angle) });
    d.h.root.scale.copy(had); return move;
  };

  /**
   * How far the hips are turned against the chest, at each of `n` moments of a round. There they follow the feet up to 0.9, and
   * from 2.0 on they count from behind: they turn right round from one picture to the next, and the hands with them. Here
   * that takes 0.2 seconds, the short way.
   */
  const turned = (n: number, dt: number, slant: (i: number) => number): number[] => {
    const out = new Array<number>(n).fill(0), most = (1.8 / 0.2) * dt; let now = 0;
    for (let i = 0; i < 3 * n; i++) { const a = slant(i % n) - Math.round(slant(i % n) / (2 * Math.PI)) * 2 * Math.PI, to = Math.min(0.9, Math.max(-0.9, Math.abs(a) > 2 ? a - Math.sign(a) * Math.PI : a)); now += Math.min(most, Math.max(-most, to - now)); out[i % n] = now; }
    return out;
  };
  /**
   * The dance as the room moves it: each pair goes round the middle while the two turn round each other, so the pace of the
   * feet and their way change all the time, and come again after `seconds`. The room counts a dancer's steps by the way they
   * really go, and that isn't a whole number: here the clock of the steps goes a little faster or slower, so that it is. How
   * long a step is follows from it, and a foot that is down stays where it is.
   */
  const dance = (key: string, d: Doer, seconds: number, tall: number, where: (t: number) => Going): number => {
    // As finely as `record` goes through it.
    const { anim } = d, many = Math.round(seconds * 16), n = many * Math.max(1, Math.round((seconds / many) * 60)), had = d.h.root.scale.clone(), hips = turned(n, seconds / n, (i) => where((i * seconds) / n).slant);
    const goes = (t: number): Going => ({ ...where(t), slant: hips[((Math.round((t / seconds) * n) % n) + n) % n]! });
    d.h.root.scale.setScalar(tall); let steps = 1;
    // Where the clock stands still, since they hardly move, depends on the steps before: so it is counted again.
    for (let again = 0; again < 5; again++) {
      anim.stopAll(); anim.setJob(null); anim.play('dance'); let gone = 0;
      for (let i = -2 * n; i < n; i++) { const was = anim.phase; go(d, goes((i * seconds) / n)); anim.update(seconds / n); anim.phase = (anim.phase + since(was, anim.phase) * (steps - 1) + 1) % 1; if (i >= 0) gone += since(was, anim.phase); }
      steps *= Math.max(1, Math.round(gone)) / gone;
    }
    if (Math.abs(steps - 1) > 0.08) left.push(`${key}: it takes ${steps.toFixed(2)} times as many steps as in the room`);
    const move = record(key, d, seconds, true, () => { anim.play('dance'); }, { speed: 0.9, settle: seconds * 2, soft: 0.12, goes, steps }); d.h.root.scale.copy(had); return move;
  };

  /** Where each bone turns in the resting body, and what it hangs on. */
  const joints = ({ h }: Doer): Bone[] => {
    const bones = h.rig.bones as Object3D[], { boneInverses } = h.rig.skeleton, at = (i: number): number[] => new Vector3().setFromMatrixPosition(boneInverses[i].clone().invert()).toArray();
    return Array.from({ length: BONES }, (_, i): Bone => { if (i >= 28) return { joint: [0, 0, 0] }; if (i === HAT) return { joint: at(HEAD), parent: HEAD }; const up = bones.indexOf(bones[i]!.parent!); return { joint: at(i), ...(up >= 0 ? { parent: up } : {}), ...(i === HEAD ? { name: 'head' } : {}) }; });
  };

  // ---- places: on whatever is solid there in the zone
  const floor = (x: number, y: number, z: number, up = 1.6, drop = 4): number | undefined => ground.under(x + HERE.x, z + HERE.z, y + HERE.y + up, up + drop);
  const stop = (x: number, y: number, z: number, yaw: number, seconds: number, move: number, walks = 0): Stop => ({ x: x + HERE.x, y, z: z + HERE.z, yaw, seconds, move, walks });
  /** A way, cut into steps so that the feet keep to the ground. None if there is nothing to walk on. */
  const along = (a: { x: number; z: number }, b: { x: number; z: number }, y: number, move: number, speed: number): Stop[] | undefined => {
    const long = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(long / 0.8)), out: Stop[] = []; let high = y;
    for (let i = 0; i < n; i++) { const x = a.x + (b.x - a.x) * i / n, z = a.z + (b.z - a.z) * i / n, h = floor(x, high - HERE.y, z, 0.7, 1.4); if (h === undefined) return undefined; high = h; out.push(stop(x, h, z, Math.atan2(b.x - a.x, b.z - a.z), long / n / speed, move, 1)); }
    return out;
  };

  /** How high the end of a way is, from its last step. */
  const ends = (way: Stop[], to: { x: number; z: number }): number | undefined => floor(to.x, way.at(-1)!.y - HERE.y, to.z, 0.7, 1.4);

  // ---- the people with a body of their own
  const poi = new Map(room.POIS.map((p: any) => [p.id, p])), state = (): string => 'done', placeOf = (n: any): string => room.npcPlace(n, undefined, state);
  const picture = new Map<string, number>(), shapeOf = new Map<string, number>();
  for (const [index, n] of (room.NPCS as any[]).entries()) {
    const place = placeOf(n);
    if (place === room.GONE) { left.push(`${n.name}: dead or gone at this point of the story`); continue; }
    const sharing = room.NPCS.filter((o: any) => placeOf(o) === place).map((o: any) => o.id), spot = room.npcSpot(n, place, (id: string) => poi.get(id), sharing);
    if (!spot) { left.push(`${n.name}: the game has no place for them`); continue; }
    const base = spot.y ?? 250, stand = floor(spot.x, base, spot.z, 2.4, 9);
    if (stand === undefined) { left.push(`${n.name}: nothing to stand on at ${spot.x.toFixed(1)}, ${spot.z.toFixed(1)} in this build of the zone`); continue; }
    const id = room.bodyOf(n.look), look = room.NPC_LOOKS[n.look], own = { ...await room.unpack(file(`${id}.bin`)), base: id, astc: false, color: new room.Texture(), detail: new room.Texture(), locks: new room.Texture() }, { info } = own;
    const h = new room.Folk(own, { look, seed: 101 + index * 17 }), anim = new room.HumanAnim(h), d = { h, anim };
    anim.seed = index * 3.7 + 1; anim.loose = 1;
    const job = room.trades[n.id], round = room.roundFor(n.id, spot), grip = job ? WORK_GRIP : REST_GRIP;
    for (const s of h.softs.mid) s.set({ ...info.rest, gripL: grip, gripR: grip }, [0, 0], 0);

    if (!skeleton.length) skeleton.push(...joints(d));
    // Movements first: the tools are there only once they work.
    const idle = record(`${n.id} idle`, d, 6, true, () => {}), talks = record(`${n.id} talk`, d, 4, true, () => anim.play('talk', { exclusive: false })), walks = walk(`${n.id} walk`, d, WALK, look?.height ?? 1);
    const tools: { mesh: Mesh; at: Matrix4; bone: number }[] = [];
    let works = idle;
    if (job) {
      works = record(`${n.id} ${job}`, d, Math.min(6, 1 / (room.tempo[job] ?? 0.5) * 2), true, () => anim.setJob(job, true), { tool: true });
      const w = anim.work ?? (anim.setJob(job, true), anim.work);
      for (const [bone, o] of [[TOOL, w.tool], [EXTRA, w.extra]] as const) for (const t of things(o, o)) tools.push({ ...t, bone });
      anim.setJob(null);
    }

    let shape = shapeOf.get(id);
    if (shape === undefined) {
      const at = sheet.length, mid: Uint32Array[] = [];
      for (const m of h.levels.mid as SkinnedMesh[]) mid.push(...put(sheet, at, m.geometry, [all(m.geometry)], m.name.endsWith('.flesh') ? KIND.skin : m.name.endsWith('.hair') ? KIND.hair : KIND.cloth));
      const far = (h.levels.far as SkinnedMesh[]).flatMap((m) => put(sheet, at, m.geometry, [all(m.geometry)], KIND.cloth));
      for (const t of tools) mid.push(...put(sheet, at, t.mesh.geometry, [all(t.mesh.geometry)], KIND.cloth, { bone: t.bone, at: t.at }));
      const near = join2(...mid).map((v) => v + at); shape = shapes.push({ levels: [near, near, join2(...far).map((v) => v + at)] }) - 1; shapeOf.set(id, shape);
      picture.set(id, skins.push(readWebp(join(folder, 'public/people', `${id}-color.webp`), [256, 256])) - 1);
    }
    const figure = figures.push({ shape, tall: look?.height ?? 1, dyes: [], skin: [picture.get(id)!, 0, 0, 0], eyes: { at: info.eyes, radius: info.radius, iris: info.look.iris, ring: info.look.ring }, hair: { root: info.look.hairRoot, tip: info.look.hairTip } }) - 1;
    // The round as the game has it: at its first place they do their work, and what each other place asks for there.
    const stops: Stop[] = []; let from = round[0], high = stand, short = 0;
    const does = (s: any, first: boolean): number => (job && (first || s.act === 'work' || s.act === 'interact') ? works : s.act === 'lean' ? record(`${n.id} lean`, d, 4, true, () => anim.play('lean', { exclusive: false })) : s.act === 'talk' ? talks : idle);
    stops.push(stop(from.x, stand, from.z, from.yaw, (from.dwell[0] + from.dwell[1]) / 2, does(from, true)));
    for (const s of round.slice(1)) {
      const way = along(from, s, high, walks, WALK), y = way && ends(way, s), home = y !== undefined && along(s, round[0], y, walks, WALK);
      if (!way || !home || y === undefined) { short++; continue; }
      stops.push(...way, stop(s.x, y, s.z, s.yaw, (s.dwell[0] + s.dwell[1]) / 2, does(s, false))); from = s; high = y;
    }
    if (from !== round[0]) stops.push(...along(from, round[0], high, walks, WALK)!);
    if (short) left.push(`${n.name}: ${short} of ${round.length} places of the round can't be walked to in this build of the zone`);
    people.push({ id: n.id, name: n.name, role: n.role ?? n.title ?? '', figure, stops, ahead: index * 7.3, talks, lines: (room.idleOf(n, () => true) as string[]).filter((l) => !NOT_HERE.some((no) => l.startsWith(no))).map(voiced) });
  }

  // ---- the street: everybody dressed from one wardrobe
  const gang = await room.Gang.bring(file('town.gang')), wardrobe = sheet.length;
  const pools = (['mid', 'far'] as const).map((l) => ({ l, geometry: gang.pools[l] }));
  const base: Record<string, number> = {};
  for (const { l, geometry } of pools) {
    base[l] = sheet.length; const g = { index: null, getAttribute: (n: string) => geometry.at[n] };
    put(sheet, sheet.length, g, [Uint32Array.from({ length: geometry.at.position.count }, (_, i) => i)], KIND.cloth, { dyed: true });
  }
  void wardrobe;
  const outfits = new Map<string, number>(), standard = new Map<string, Doer>();
  const extra = new Map<string, { at: number; list: Uint32Array }>();
  const wearing = (look: any, seed: number, wish: object, held?: { key: string; mesh: Mesh; bone: number; at: Matrix4 }[]): { figure: number; d: Doer; skirt: string; tall: number } => {
    const spec = room.dressed(gang.info, look, seed, wish), foe = new room.Foe(gang, 'town', look, seed, spec), g = gang.geometry(spec), key = `${spec.body} ${spec.wears.join()} ${held?.map((h) => h.key).join() ?? ''}`;
    let shape = outfits.get(key);
    if (shape === undefined) {
      const cut = (l: 'mid' | 'far', i: 0 | 1): Uint32Array => { const [from, n] = g[l].userData.cuts[i], a = g[l].index.array; return Uint32Array.from({ length: n }, (_, k) => a[from + k] + base[l]!); };
      const things2 = (held ?? []).map((h) => { let e = extra.get(h.key); if (!e) { e = { at: sheet.length, list: put(sheet, 0, h.mesh.geometry, [all(h.mesh.geometry)], KIND.cloth, { bone: h.bone, at: h.at })[0]! }; extra.set(h.key, e); } return e.list; });
      const lists = [cut('mid', 0), cut('mid', 1), cut('far', 0), cut('far', 1)].map((l) => join2(l, ...things2));
      shape = shapes.push({ levels: lists }) - 1; outfits.set(key, shape);
    }
    // The dyes as this very person has them: `Foe` makes no two quite the same.
    const dyes = room.DYES.map((n: string) => foe.material.uniforms[`dye_${n}`].value.toArray()) as number[][];
    if (dyes.length !== DYES) throw new Error('The wardrobe has other dyes than the file');
    const figure = figures.push({ shape, tall: look.height ?? 1, dyes }) - 1, skirt = foe.parts.skirt ? 'skirt' : 'trousers';
    if (!standard.has(skirt)) { const anim = new room.HumanAnim(foe); anim.seed = 3; anim.loose = 1; anim.walk = 'regular'; standard.set(skirt, { h: foe, anim }); }
    return { figure, d: standard.get(skirt)!, skirt, tall: look.height ?? 1 };
  };
  const bought = (name?: string): any => name && room.ROSTER.find((r: any) => r.name === name);
  const shared = (skirt: string, d: Doer, act: string | undefined): number => (act ? record(`${skirt} ${act}`, d, Math.max(2, Math.min(6, room.clipDuration(act) || 3)), true, () => d.anim.play(act, act === 'wave' ? { exclusive: false } : {})) : record(`${skirt} idle`, d, 6, true, () => {}));
  const inHands = (load: string, d?: any): { key: string; mesh: Mesh; bone: number; at: Matrix4 } => { const mesh = room.inHand(load, paint) as Mesh; mesh.updateMatrixWorld(true); void d; return { key: load, mesh, bone: ROOT, at: new Matrix4() }; };

  for (const [i, p] of (room.partsAt(STAGE) as any[]).entries()) {
    const who = bought(p.who), plain = who ? room.clothes(who) : room.lookFor(p.look), wears = who || p.wears === undefined ? {} : plain.female ? { coatCol: p.wears } : { shirt: p.wears };
    const small = p.child ? { height: p.child, bulk: 0.92, beard: false, moustache: false, hat: 'none' } : {}, look = { ...plain, ...wears, ...small, lean: true }, seed = who?.lamp ?? 1201 + room.PARTS.indexOf(p) * 37;
    const held = p.load ? [inHands(p.load)] : [];
    if (p.act === 'fiddle') {
      // The bow is in the right hand: from there to the resting body.
      const foe = new room.Foe(gang, 'town', look, seed, room.dressed(gang.info, look, seed, {})); foe.root.scale.setScalar(1); foe.root.updateWorldMatrix(true, true);
      const hand = foe.rig.bones[10], at = hand.matrixWorld.clone().multiply(foe.sockets.handR.matrix).premultiply(new Matrix4()); held.push(inHands('fiddle'), { ...inHands('bow'), key: 'bow', bone: 10, at });
    }
    const { figure, d, skirt, tall } = wearing(look, seed, { vary: !p.child && !who }, held);
    const y = p.y ?? room.PLACE_Y[p.place ?? 'street'], idle = shared(skirt, d, undefined), talks = shared(skirt, d, 'talk'), name = p.who ?? room.ownTalk(p.id, STAGE)?.name ?? '';
    const said = room.ownTalk(p.id, STAGE)?.text ?? (p.who && room.homeTalk(p.who)?.text), lines = said ? [voiced(said)] : [], stops: Stop[] = [];
    const none = (why: string): void => { left.push(`${name || p.id} (${p.place ?? 'street'}): ${why}`); };
    if (p.way) {
      const pace = p.pace ?? 1.3, full = p.load === 'board' ? 'shoulder' : 'carry', way = p.way as { x: number; z: number }[], go = walk(`${skirt} walk ${pace}`, d, pace, tall), loaded = p.load ? walk(`${skirt} ${full} ${pace}`, d, pace, tall, full) : go;
      let high = floor(way[0]!.x, y, way[0]!.z, p.y ? 1.6 : 3, 6); if (high === undefined) { none('nothing to walk on'); continue; }
      const path = p.round ? [...way, way[0]!] : [...way, ...way.slice(0, -1).reverse()]; let bad = false;
      for (let k = 1; k < path.length && !bad; k++) { const back = !p.round && k >= way.length, steps = along(path[k - 1]!, path[k]!, high!, back && p.load !== 'trunk' ? go : loaded, pace); if (!steps) { bad = true; break; } stops.push(...steps); high = ends(steps, path[k]!) ?? steps.at(-1)!.y; if (!p.round && (k === way.length - 1 || k === path.length - 1)) stops.push(stop(path[k]!.x, high!, path[k]!.z, steps.at(-1)!.yaw, 2.2, idle)); }
      if (bad) { none('the way leaves the ground in this build of the zone'); continue; }
    } else if (p.dance) {
      // Twice round the middle they turn 9.05 times round each other there. Here it is 9 times, half a hundredth slower, so that the end meets the beginning.
      // Everything is written down for four times round: their steps fit into two sevenths of that much better than into one.
      const { round, turn } = room.DANCE, T = 4 * 2 * Math.PI / round, n = 480, spins = 18 * 2 * Math.PI / T, { pair, side, wide } = p.dance, close = room.standAt({ ...p, dance: { ...p.dance, wide: 0 } }, 0), near = Math.hypot(close.x - p.at.x, close.z - p.at.z);
      const move = dance(`${skirt} dance ${pair} ${side}`, d, T / 7, tall, (t) => {
        const a = t * round + pair * 2 * Math.PI, b = t * spins + side * Math.PI + pair, x = wide * round * Math.cos(a) + near * spins * Math.cos(b), z = -wide * round * Math.sin(a) - near * spins * Math.sin(b);
        return { x: wide * Math.sin(a) + near * Math.sin(b), z: wide * Math.cos(a) + near * Math.cos(b), yaw: b + Math.PI, speed: Math.hypot(x, z), slant: Math.atan2(x, z) - b - Math.PI };
      });
      for (let k = 0; k < n; k++) {
        const t = k * T / n, s = room.standAt(p, t), a = t * round + p.dance.pair * 2 * Math.PI, back = 18 * 2 * Math.PI * k / n - turn * t, [c, sn] = [Math.cos(back), Math.sin(back)];
        const mid = { x: p.at.x + p.dance.wide * Math.sin(a), z: p.at.z + p.dance.wide * Math.cos(a) }, dx = s.x - mid.x, dz = s.z - mid.z, x = mid.x + c * dx + sn * dz, z = mid.z - sn * dx + c * dz, h = floor(x, y, z, 3, 6);
        if (h === undefined) { stops.length = 0; break; } stops.push({ ...stop(x, h, z, s.yaw + back, T / n, move, 1), together: true });
      }
      if (!stops.length) { none('nothing to dance on'); continue; }
    } else {
      const h = floor(p.at.x, y, p.at.z, p.y ? 1.6 : 3, 6); if (h === undefined) { none('nothing to stand on in this build of the zone'); continue; }
      // The room puts crates under some. Without them they would stand in the air.
      if (p.up && Math.abs((floor(p.at.x, h - HERE.y + p.up, p.at.z, 0.2, 0.4) ?? -1e9) - h - p.up) > 0.1) { none(`what they stand on there, ${p.up} m high, isn't in this build of the zone`); continue; }
      stops.push(stop(p.at.x, h + (p.up ?? 0), p.at.z, p.yaw ?? 0, 60, shared(skirt, d, p.act)));
    }
    const round = stops.reduce((s, o) => s + o.seconds, 0);
    people.push({ id: p.id, name, role: '', figure, stops, ahead: p.way || p.dance ? (p.phase ?? 0) * round : i * 1.7, talks, lines });
  }

  // ---- those who came home and have no place of their own go from door to door, a few of them at a time
  const styled = (skirt: string, d: Doer, look: string, pace: number, tall: number): number => { const style = GAITS[look] ?? 'regular'; d.anim.walk = style; const move = walk(`${skirt} walk ${style} ${pace.toFixed(2)}`, d, pace, tall); d.anim.walk = 'regular'; return move; };
  /** Numbers that are the same in every build. */
  const dice = (seed: number) => (): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const doors = (room.DOORS as any[]).filter((d) => room.doorOpens(d, STAGE)), homes = room.WALK_HOME as string[];
  for (const [i, name] of homes.entries()) {
    const kind = room.TOWNSFOLK_LOOKS[i % room.TOWNSFOLK_LOOKS.length] as string, who = bought(name), { figure, d, skirt, tall } = wearing(room.clothes(who), who.lamp ?? 401 + i * 23, { vary: false });
    // Three paces for all of them, so that they share their steps.
    const pace = WALK * [0.88, 1, 1.12][i % 3]!, move = styled(skirt, d, kind, pace, tall), idle = shared(skirt, d, undefined), rand = dice(77 + i * 131), stops: Stop[] = []; let at = i % doors.length, bad = false;
    const first = at, inside = (from: any, high: number, seconds: number): Stop => stop(from.x, high, from.z, from.yaw, seconds, idle, 2);
    for (let k = 0; k < 5 && !bad; k++) {
      const to = k === 4 ? first : room.pickDoor(doors, at, rand); if (to === at) break;
      const path = room.streetPath(doors[at], doors[to]) as { x: number; z: number }[], begins = floor(path[0]!.x, 0, path[0]!.z, 3 - HERE.y, 6 - HERE.y); if (begins === undefined) { bad = true; break; }
      let high = begins; const out: Stop[] = [];
      for (let j = 1; j < path.length && !bad; j++) { const steps = along(path[j - 1]!, path[j]!, high, move, pace); if (!steps) { bad = true; break; } out.push(...steps); high = ends(steps, path[j]!) ?? steps.at(-1)!.y; }
      const gone = out.reduce((n, o) => n + o.seconds, 0);
      // As long inside as leaves no more in the street than there.
      stops.push(inside(doors[at], begins, gone * Math.max(0.15, homes.length / room.TOWNSFOLK_OUT - 1) + 4 + 8 * rand()), stop(path[0]!.x, begins, path[0]!.z, doors[at].yaw, 0.6, idle), ...out, stop(path.at(-1)!.x, high, path.at(-1)!.z, out.at(-1)?.yaw ?? 0, 0.5, idle)); at = to;
    }
    if (bad || !stops.length) { left.push(`${name} (door to door): the way leaves the ground in this build of the zone`); continue; }
    people.push({ id: `home-${i + 1}`, name, role: '', figure, stops, ahead: rand() * stops.reduce((n, o) => n + o.seconds, 0), talks: shared(skirt, d, 'talk'), lines: [voiced(room.homeTalk(name).text)] });
  }

  // ---- and those on the roads outside the town
  const EDGE = 246, inZone = (road: { x: number; z: number }[]): { x: number; z: number }[] => {
    const isIn = (p: { x: number; z: number }): boolean => Math.abs(p.x + HERE.x) <= EDGE && Math.abs(p.z + HERE.z) <= EDGE; if (road.every(isIn)) return road;
    const out: { x: number; z: number }[] = [];
    road.forEach((b, i) => {
      const a = road[i - 1];
      if (a && isIn(a) !== isIn(b)) { let [lo, hi] = isIn(a) ? [a, b] : [b, a]; for (let k = 0; k < 24; k++) { const m = { x: (lo.x + hi.x) / 2, z: (lo.z + hi.z) / 2 }; if (isIn(m)) lo = m; else hi = m; } out.push(lo); }
      if (isIn(b)) out.push(b);
    });
    return out;
  };
  for (const [i, def] of (room.DRIFTERS as any[]).entries()) {
    if (def.ride) { left.push(`${def.name} (rides): there are no horses yet`); continue; }
    const { figure, d, skirt, tall } = wearing(room.lookFor(def.look), 701 + i * 41, { vary: true }), move = styled(skirt, d, def.look, def.speed, tall), idle = shared(skirt, d, undefined), road = room.lineFor(def, room.ROADS) as { x: number; z: number }[];
    // That game's land goes on past our zone's edge. They turn round where ours ends.
    const line = inZone(road); if (line.length < 2) { left.push(`${def.name} (on the road): the road is outside the zone`); continue; }
    if (line !== road) left.push(`${def.name} is here, but turns round at the zone's edge`);
    const path = [...line, ...line.slice(0, -1).reverse()], stops: Stop[] = []; let high = floor(path[0]!.x, 0, path[0]!.z, 40 - HERE.y, 80 - HERE.y), bad = high === undefined; if (bad) left.push(`${def.name} (on the road): nothing to walk on where the road begins`);
    for (let k = 1; k < path.length && !bad; k++) { const steps = along(path[k - 1]!, path[k]!, high!, move, def.speed); if (!steps) { bad = true; left.push(`${def.name} (on the road): the way leaves the ground at ${path[k - 1]!.x.toFixed(0)}, ${path[k - 1]!.z.toFixed(0)} in this build of the zone`); break; } stops.push(...steps); high = ends(steps, path[k]!) ?? steps.at(-1)!.y; }
    if (bad) continue;
    people.push({ id: def.id, name: def.name, role: def.role, figure, stops, ahead: def.phase * stops.reduce((n, o) => n + o.seconds, 0), talks: shared(skirt, d, 'talk'), lines: (def.idle as string[]).map(voiced) });
  }

  // ---- whoever is at a post: the crew of the shops and the street, the three keepers, and their guests
  const TOWN: Readonly<Record<string, string>> = { 'saloon-bar': 'saloon', 'sheriff-floor': 'sheriff', 'guns-bench': 'guns', 'store-stock': 'store', 'telegraph-bench': 'telegraph' };
  /** The first time two of their lines, then one more each time, round and round: that game's `speak` (src/game/data/doors.ts). */
  const teller = (house: string): Pick<Person, 'name' | 'lines' | 'pages'> => {
    const { name, at } = room.TELLERS[house], lines = (at[STAGE] as [string, string][]).map(([, says]) => voiced(says)), n = lines.length;
    if (n < 2) return { name, lines };
    return { name, lines, pages: [{ ...lines[0]!, when: [['times', '=', 0]], next: n + 1 }, ...lines.map((_, r): Page => ({ ...lines[(r + 1) % n]!, when: [['times', '=', r, n]], next: -1 })), { ...lines[1]!, next: -1 }] };
  };
  const post = (id: string, [x, y, z, yaw]: readonly number[], who: { figure: number }, does: number, says: Pick<Person, 'name' | 'lines' | 'pages'>, i: number): void => {
    const h = floor(x!, y!, z!, 0.4, 0.4); if (h === undefined || Math.abs(h - HERE.y - y!) > 0.05) { left.push(`${says.name || id}: the floor of their post isn't in this build of the zone`); return; }
    people.push({ id, role: '', figure: who.figure, stops: [stop(x!, h, z!, yaw!, 60, does)], ahead: i * 1.7, talks: does, ...says });
  };
  /** What each job wears there: src/chars/shopWorkers.ts, `clothes`. And its strokes in a second: src/chars/townWork.ts, `pose`. */
  const WEARS: Readonly<Record<string, string>> = { wipe: 'townswoman_a', cards: 'townsman_b', hammer: 'miner', saw: 'townsman_a', smoke: 'townsman_b', pump: 'townsman_a', crate: 'townsman_a', paper: 'townswoman_b', sweep: 'townsman_a' };
  const RATE: Readonly<Record<string, number>> = { hammer: 1.2, smoke: 0.21, paper: 0.26 };
  for (const [i, [id, job, x, y, z, yaw, top]] of POSTS.entries()) {
    if (job === 'horse') { left.push(`${id}: they brush a horse, and that one isn't in this build of the zone`); continue; }
    const look = room.lookFor(WEARS[job]), worn = job === 'sweep' ? { ...look, shirt: 0x588599, coat: 'none', hair: 0x242323 } : job === 'crate' ? { ...look, shirt: 0x9a4935, hat: 'none', hair: 0xc1a177 } : look, seed = 813 + 31 * room.STAFF_MARKS.indexOf(id);
    const spot = { id, job, position: new Vector3(), facing: 0, surfaceHeight: top, clearance: 1 }, rate = RATE[job] ?? 0.64, wish = { vary: job !== 'sweep' && job !== 'crate' };
    // Dressed once with nothing, to see what this job has in its hands; and then with it.
    const foe = new room.Foe(gang, 'town', worn, seed, room.dressed(gang.info, worn, seed, wish)), before = new room.HumanAnim(foe), held: { key: string; mesh: Mesh; bone: number; at: Matrix4 }[] = []; before.workAt(spot);
    for (const [bone, o] of [[TOOL, before.work.tool], [EXTRA, before.work.extra]] as const) for (const [k, { mesh, at }] of things(o, o).entries()) held.push({ key: `${job} ${bone} ${k}`, mesh, bone, at });
    const who = wearing(worn, seed, wish, held), { anim, h } = who.d; figures[who.figure]!.tall = 1;
    const does = record(`${who.skirt} at ${id}`, who.d, Math.max(1, Math.round(4.6 * rate)) / rate, true, () => anim.workAt(spot), { tool: true }); anim.setJob(null); h.root.position.set(0, 0, 0); h.root.rotation.y = 0;
    post(TOWN[id] ? `keeper-${TOWN[id]}` : id, [x, y, z, yaw], who, does, TOWN[id] ? teller(TOWN[id]!) : { name: '', lines: [] }, i);
  }
  // (src/game/extras/rooms.ts, `KEEPERS`)
  const OWNERS: Readonly<Record<string, { look: object; seed: number }>> = {
    hotel: { look: { ...room.lookFor('pruitt'), hat: 'none', hair: 0x6a3a26, shirt: 0xe0d2bb, coatCol: 0x5c2f3a, coatTrim: 0xe0d2bb, gunbelt: false }, seed: 131 },
    bank: { look: { ...room.lookFor('wicks'), hat: 'none', hair: 0x8a8580, specs: true, shirt: 0xe6dcc8, coatCol: 0x39485a }, seed: 57 },
    assay: { look: { ...room.lookFor('townswoman_a'), skin: 0x8a5634, hair: 0x1c1512, hairStyle: 'bun', specs: true, coatCol: 0x41666a, coatTrim: 0xd8ccb4 }, seed: 88 },
  };
  for (const [i, [house, act, ...at]] of KEEPERS.entries()) { const o = OWNERS[house]!, who = wearing(o.look, o.seed, {}); post(`keeper-${house}`, at as number[], who, shared(who.skirt, who.d, act), teller(house), 30 + i); }
  const COMPANY = ['townsman_a', 'townswoman_a', 'miner', 'townswoman_b', 'townsman_b'];
  for (const [i, [id, act, ...at]] of GUESTS.entries()) {
    const who = wearing(room.lookFor(COMPANY[i % COMPANY.length]), 301 + i * 17, { vary: true }), { anim } = who.d;
    const does = act.startsWith('sit') ? record(`${who.skirt} ${act} on a chair`, who.d, Math.max(2, Math.min(6, room.clipDuration(act) || 3)), true, () => { anim.seat = { y: 0.4725, z: 0 }; anim.play(act); }) : shared(who.skirt, who.d, act); anim.seat = null;
    post(id, at as number[], who, does, { name: '', lines: [] }, 40 + i);
  }
  // Out of the game's story, what makes sense to whoever never played it.
  const TOLD: Readonly<Record<string, readonly string[]>> = { mags: ['27_02', '27_20'], wicks: ['30_01', '21_20'], pruitt: ['26_01'], fitch: ['41_01'], pim: ['34_01'], jubal: ['6_21'] };
  for (const [id, more] of Object.entries(TOLD)) { const p = people.find((o) => o.id === id); if (!p) throw new Error(`${id} isn't in the town`); for (const sound of more) { const text = room.VOICED[sound]?.text as string | undefined; if (!text) throw new Error(`${sound} was never recorded`); p.lines.push({ says: text, sound }); } }
  // What two of them say about their own homecoming is recorded too, and their other line comes first there: here each has both in turn.
  for (const [id, name] of [['wen', 'Wen Li'], ['bread', 'Sofia Petrakis']] as const) {
    const p = people.find((o) => o.id === id), more = p && voiced(room.homeTalk(name).text); if (!p || !more) continue; const own = p.lines;
    p.lines = [...own, more]; p.pages = [{ ...own[0]!, when: [['times', '=', 0, 2]], next: own.length > 1 ? 2 : -1 }, { ...more, next: -1 }, ...own.slice(1).map((l, k): Page => ({ ...l, next: k + 3 < own.length + 1 ? k + 3 : -1 }))];
  }

  const lines = people.flatMap((p) => p.lines), mute = people.filter((p) => !p.lines.length);
  for (const l of left) console.log(`  left out: ${l}`);
  console.log(`  ${lines.length} lines, ${lines.filter((l) => l.sound).length} of them spoken; without a voice: ${lines.filter((l) => !l.sound).map((l) => l.says).join(' | ')}`);
  console.log(`  without a line of their own: ${mute.map((p) => p.name || p.id).join(', ')}`);
  const laid = sheetOf(readWebp(join(folder, 'public/people/locks.webp'), [1024, 512]), skins);
  return asLife({ skeleton, corners: sheet.done(), shapes, figures: figures.map((f) => (f.skin ? { ...f, skin: laid.skins[f.skin[0]]! } : f)), moves, people, picture: new Uint8Array(writeWebp(laid.sheet, 88).bytes), locks: laid.locks });
}

/** Lays pictures into one: the locks of hair, twice as wide as high, and squares beside and below them. */
function sheetOf(locks: Pixels, skins: Pixels[]): { sheet: Pixels; locks: Tile; skins: Tile[] } {
  const [W, H] = [2048, 1024], sheet = { data: new Uint8Array(W * H * 4), width: W, height: H }, side = 256, spots: [number, number][] = [];
  for (let y = 0; y < H; y += side) for (let x = y < 512 ? 1024 : 0; x < W; x += side) spots.push([x, y]);
  if (skins.length > spots.length) throw new Error(`${skins.length} pictures of skin, and there is room for ${spots.length}`);
  const lay = (p: Pixels, x: number, y: number): Tile => { for (let j = 0; j < p.height; j++) sheet.data.set(p.data.subarray(j * p.width * 4, (j + 1) * p.width * 4), ((y + j) * W + x) * 4); return [x / W, y / H, p.width / W, p.height / H]; };
  return { sheet, locks: lay(locks, 0, 0), skins: skins.map((p, i) => lay(p, ...spots[i]!)) };
}

// ---- the same as bodies, movements, places and talks

export interface Had { skeleton: Bone[]; corners: Corners; shapes: Shape[]; figures: Figure[]; moves: Move[]; people: Person[]; picture: Uint8Array; locks: Tile }
/** One stop after another, those of a way in one. */
function plan(stops: Stop[]): Leg[] {
  const place = ({ x, y, z, yaw }: Stop): Place => ({ x, y, z, yaw }), out: Leg[] = [];
  for (let i = 0; i < stops.length; i++) {
    const s = stops[i]!;
    if (s.walks !== 1) { out.push({ at: place(s), seconds: s.seconds, does: s.move, hidden: s.walks === 2 }); continue; }
    const way: Step[] = [{ ...place(s), seconds: s.seconds }];
    while (stops[i + 1]?.walks === 1 && stops[i + 1]!.move === s.move) { const n = stops[++i]!; way.push({ ...place(n), seconds: n.seconds }); }
    way.push({ ...place(stops[(i + 1) % stops.length]!), seconds: 0 }); out.push({ way, does: s.move, together: s.together });
  }
  return out;
}
/** The rooms and their lamps, written into the shading. A lamp is as bright as in ../src/light.ts, `lampLight`, which paints the walls round it. */
function roomed(text: string): string {
  const n = (v: number): string => { const s = String(+v.toPrecision(5)); return /[.e]/.test(s) ? s : `${s}.0`; }, v3 = (v: readonly number[]): string => `vec3f(${v.map(n).join(', ')})`, lamps = ROOMS.flatMap((r) => r.lamps);
  const linear = (hex: number): number[] => [16, 8, 0].map((s) => { const c = ((hex >> s) & 255) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  let first = 0;
  const rooms = ROOMS.map((r) => `Indoors(${v3(r.mid)}, ${v3(r.half)}, ${v3(r.front)}, vec2f(${r.fill.map(n).join(', ')}), ${first}u, ${first += r.lamps.length}u)`);
  const shed = lamps.map((l) => { const k = 0.44 * (l.radius / 3) ** 2 * 2.2 * l.intensity * (1 - l.flicker * 0.5) * 2.4 * (Math.max(l.radius, 2) / 2) ** -0.4; return `Lamp(${v3(l.at)}, ${n(l.radius)}, ${v3(linear(l.color).map((c) => c * k))})`; });
  return text.replaceAll('@rooms_many', String(rooms.length)).replace('@rooms', rooms.join(', ')).replace('@lamps_many', String(shed.length)).replace('@lamps', shed.join(', ')).replace('@ground', SKY.ground.map(n).join(', '));
}
export function asLife(h: Had): Life {
  return {
    zone: 'brasscap', skeletons: [h.skeleton], corners: h.corners, moves: h.moves, picture: h.picture,
    shading: roomed(readFileSync(new URL('look.wgsl', import.meta.url), 'utf8')),
    // Those with a body of their own have a near one and a far one, those from the wardrobe four.
    forms: h.shapes.map(({ levels }) => ({ levels: levels.length === 3 ? [levels[0]!, levels[0]!, levels[2]!] : levels, until: levels.length === 3 ? [14, 14, 14] as const : [4.5, 9, 17] as const, tall: 1.75, round: 1.6, shade: [70, 110] as const })),
    // As `look.wgsl` reads them: the dyes, or the hair at its roots and tips, the iris and the ring round it; both eyes; the skin and the locks in the picture.
    looks: h.figures.map((f) => [
      [f.eyes?.radius ?? 0],
      ...Array.from({ length: DYES }, (_, k) => (f.hair && f.eyes ? [f.hair.root, f.hair.tip, f.eyes.iris, f.eyes.ring][k] : f.dyes[k]) ?? [1, 1, 1]),
      f.eyes?.at[0] ?? [], f.eyes?.at[1] ?? [], f.skin ?? [], h.locks,
    ]),
    actors: h.people.map((p) => person({ id: p.id, name: p.name, role: p.role, form: h.figures[p.figure]!.shape, look: p.figure, size: h.figures[p.figure]!.tall, plan: plan(p.stops), ahead: p.ahead, talks: p.talks, says: p.pages ?? p.lines.map((l): Page => ({ says: l.says, sound: l.sound })) })),
    // As `talk.css`, `signs.css` and `panels.css` there have it for a wide screen, in the words of `web/talk.js`.
    box: {
      font: 'Georgia, serif', wide: '880 0.81', foot: '0.05', pad: '20 24 14', round: '4', box: '#43251b #170e0b', shade: '0.6', edge: '3 double #b88949', side: '1 solid #edc574',
      plate: '#6f241b', plate_edge: '#edc574', name: '17 #ffe3a3', role: '15 #ffe5b6', text: '19 1.6 24 #fff2d7', more: '#ffe4a6', key: '#24150f #b88b4c #ffedbc', types: '22 90 200',
    },
  };
}

export default { imports, make } satisfies LifeRecipe;
