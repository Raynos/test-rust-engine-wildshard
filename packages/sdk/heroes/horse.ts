// The horse of Nalati, a mount for every hero: `out/heroes/horse.wshero`. A hero file like the others, so the same
// player moves it: it stands, walks, trots, canters, gallops, jumps, falls and lands. Five bones without a skin say where
// a rider sits, treads and holds the reins (SEATS below). Whoever makes another mount gives it the same five.
//
//   node packages/sdk/src/cli.ts hero horse --room <Nalati's folder>
//
// The game made its body and its bones itself, in Blender. Its steps are fitted from "Horse" by Quaternius (CC0): https://poly.pizza/m/qvTrSG9pZF
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Object3D, SkinnedMesh } from 'three';
import { Matrix4, Object3D as Place, Quaternion, Triangle, Vector3 } from 'three';
import { fromAfar } from '../src/hero-far.ts';
import { blank, clipOf, joinSurfaces, offBy, readWebp, Recorder, tallOf, tidy, usedPaints, writeWebp, beyond, type Hero, type HeroClip, type HeroPaint, type HeroRecipe, type HeroSurface, type Shot, type Watched } from '../src/hero-kit.ts';
import type { HeroLevel } from '../src/hero.ts';
import type { Pixels } from '../src/png.ts';
import { clamp, mix, root, smooth } from '../src/hero-cloth.ts';

interface Glb { bones: { name: string; parent: number }[]; position: Float32Array; normal: Float32Array; color: Float32Array; joints: Uint8Array; weights: Float32Array; uv?: Float32Array; index: Uint32Array; marks: { seat: number[]; pommel: number[]; stirrup: number[]; parts: { body: number; tack: number; reins: number } } }
interface Foot { down: boolean }
interface Gait { phase: number; ridePhase: number; number: number; stride: number; trunk: { bounce: number }; feet: Foot[]; step(how: object): void }
interface Body {
  root: Object3D; mesh: SkinnedMesh; bones: Object3D[]; rig: object; phase: number; gait: number;
  setTack(on: boolean): void; poseBones(gait: Gait, how: object): void; seat(at: Vector3, turn: Quaternion): void;
  bonePos(name: string, out: Vector3): Vector3;
}
interface Room {
  HorseBody: new (files: Glb[], engine: null, coat: object) => Body;
  Gait: new (rig: object) => Gait;
  setGaitSource(gait: number, source: unknown): void;
  parseHorseGlb(file: ArrayBuffer): Glb;
  whiteMark(white: number, seed: number): number;
  Color: new (hex: number) => { r: number; g: number; b: number };
}

/** The coat that the game's own horse has: a dark bay with a blaze and socks. */
const COAT = { coat: 0x4d2614, points: 0x120d0b, white: 0.9 }, SEED = 0.37, WHITE = [0.9, 0.88, 0.84] as const;
/** Its gaits: name, the game's own speed, and samples in a stride. */
const GAITS = [['walk', 1.9, 48], ['trot', 4.4, 40], ['canter', 8.6, 40], ['gallop', 14.8, 40]] as const;
/** What a rider needs. They hang on the back, and no skin hangs on them. */
export const SEATS = ['seat', 'stirrup left', 'stirrup right', 'rein left', 'rein right'] as const;
/** Mane, forelock and tail stream in the wind of his speed. The game moves each corner; here a second bone beside each of these does. */
const STREAMS = ['neck1', 'neck2', 'neck3', 'neck4', 'h_head', 'tail4', 'tail5', 'tail6'];
/** Metres a second off the ground, and when the fall's loop begins. */
const UP = 6.4, DOWN = 9, PULL = 17, AHEAD = 8.6;
const CROWD = 300;
const PLAIN = [0.225, 0.9] as const;
const SIZE = 1024;

const recipe: HeroRecipe<Room> = {
  name: 'Horse',
  imports: `
export { HorseBody, whiteMark } from './src/actors/horse-body';
export { Gait, setGaitSource } from './src/actors/gait';
export { parseHorseGlb } from './src/actors/horse-glb';
export { Color } from 'three';`,

  async make(room, folder): Promise<Hero> {
    const at = (name: string): string => join(folder, 'public', 'horse', name), files = ['horse', 'horse-mid', 'horse-far'].map((n) => { const b = readFileSync(at(`${n}.glb`)); return room.parseHorseGlb(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer); });
    ['walk', 'trot', 'canter', 'gallop'].forEach((n, i) => { room.setGaitSource(i + 1, JSON.parse(readFileSync(at(`${n}.json`), 'utf8'))); });
    const near = files[0]!;

    // ---- the bones: the game's own, one beside each that carries long hair, and the rider's five
    const appear = (): { body: Body; gait: Gait } => { const body = new room.HorseBody(files, null, COAT); body.setTack(true); return { body, gait: new room.Gait(body.rig) }; };
    const names = near.bones.map((b) => b.name), many = names.length, free = freedom(files), streams = STREAMS.map((of) => ({ of, bone: names.indexOf(of), late: free.middle(names.indexOf(of)) }));
    const rein = reinPlaces(near);
    const watch = (body: Body, extra: Place[]): Watched[] => [
      ...near.bones.map((b, i) => ({ name: b.name, ...(b.parent >= 0 ? { under: names[b.parent]! } : {}), at: body.bones[i]! })),
      ...streams.map((s, i) => ({ name: `${s.of} stream`, under: s.of, at: extra[i]! })),
      ...SEATS.map((name, i) => ({ name, under: 'spine3', at: extra[streams.length + i]! })),
    ];
    const extras = (): Place[] => Array.from({ length: streams.length + SEATS.length }, () => { const p = new Place(); p.matrixAutoUpdate = false; p.matrixWorldAutoUpdate = false; return p; });
    /** Puts the added bones where the horse is now. `wind`: where the tips of the hair are blown, from him. */
    const follow = (body: Body, extra: Place[], wind: (late: Vector3) => Vector3): void => {
      body.root.updateMatrixWorld(true);
      const back = new Matrix4().extractRotation(body.root.matrixWorld), pos = new Vector3(), turn = new Quaternion(), bone = (n: string): Matrix4 => body.bones[names.indexOf(n)]!.matrixWorld;
      streams.forEach((s, i) => { extra[i]!.matrixWorld.copy(bone(s.of)).premultiply(new Matrix4().makeTranslation(wind(s.late).applyMatrix4(back))); });
      body.seat(pos, turn);
      const S = streams.length, [x, y, z] = near.marks.stirrup as [number, number, number], rest = (n: string): Vector3 => new Vector3().setFromMatrixPosition(inverses[names.indexOf(n)]!.clone().invert()), hang = (n: string, p: Vector3): Matrix4 => bone(n).clone().multiply(new Matrix4().makeTranslation(p.clone().sub(rest(n))));
      extra[S]!.matrixWorld.compose(pos, turn, new Vector3(1, 1, 1));
      for (const [k, side] of [[1, 1], [2, -1]] as const) extra[S + k]!.matrixWorld.copy(hang('spine3', new Vector3(x * side, y - TREAD, z)));
      for (const [k, side] of [[3, 1], [4, -1]] as const) extra[S + k]!.matrixWorld.copy(bone('spine4')).setPosition(rein(side, (n) => bone(n).clone().multiply(inverses[names.indexOf(n)]!)));
    };
    const model = appear(), inverses = model.body.mesh.skeleton.boneInverses.map((m) => new Matrix4().fromArray(m.elements)), calm = (): Vector3 => new Vector3();
    // At rest the game's bones are all unturned, as they come.
    const own = extras();
    follow(model.body, own, calm);
    const rest = new Recorder(model.body.root, watch(model.body, own)).rest((b) => { const i = names.indexOf(b.name.replace(/ stream$/, '')); return i >= 0 ? inverses[i]!.clone() : b.at.matrixWorld.clone().invert(); });

    // ---- the skin: the game's three bodies as they are, and one more for a crowd
    const paints: HeroPaint[] = [{ name: 'hide', colour: [1, 1, 1] }, { name: 'long hair', colour: [1, 1, 1], cut: true }], plain: [number, number, number][] = [];
    const paintOf = (c: readonly number[]): number => {
      let i = plain.findIndex((p) => p.every((v, k) => Math.abs(Math.sqrt(v) - Math.sqrt(c[k]!)) < 0.05));
      if (i < 0) { i = plain.length; plain.push([c[0]!, c[1]!, c[2]!]); paints.push({ name: `tack ${i + 1}`, colour: plain[i]! }); }
      return i + 2;
    };
    const relief = readWebp(at('horse-n.webp'), [SIZE, SIZE]), skins = files.map((f) => ({ surface: surfaceFrom(f, paintOf, relief, streams, hideOf(room)), index: f.index }));
    const picture = paintHide(room, files, readWebp(at('horse-m.webp'), [SIZE, SIZE]));
    const from = [0, ...skins.map((s) => s.surface.paint.length)].map(((sum) => (n: number) => (sum += n))(0)), whole = joinSurfaces(skins);
    const levels: HeroLevel[] = skins.map((s, i) => ({ index: s.index.map((v) => v + from[i]!), error: i ? apart(skins[0]!, s) : 0 }));
    const afar = await fromAfar(skins[0]!.surface, skins[0]!.index, rest, [CROWD], { picture, paints, white: PLAIN }, paints.length, 14), crowd = afar.levels[0]!;
    paints.push(...afar.paints);
    levels.push({ index: crowd.index.map((v) => v + whole.surface.paint.length), error: Math.max(crowd.error, levels.at(-1)!.error * 1.5) });
    const { surface, levels: light } = tidy(joinSurfaces([whole, crowd]).surface, levels);

    // ---- the movements
    let worst = 0;
    const same = { surface: skins[0]!.surface, from: Array.from({ length: near.position.length / 3 }, (_, i) => i) }, still = hideOnly(near, same);
    const check = (body: Body, shot: Shot): void => { const ribs = body.bones[names.indexOf('ribs')]!; ribs.scale.set(1, 1, 1); worst = Math.max(worst, offBy(body.mesh, body.root, still, rest, shot)); };
    /** The wind in his hair, as the game has it on a calm day. `beat`: turns of the hair's own flutter, whole ones in a loop. */
    const blows = (speed: number, lift: number, beat: number) => (late: Vector3): Vector3 => {
      const size = 0.018 + Math.min(0.05, speed * 0.0032), wave = (k: number, y: number): number => Math.sin(beat * k + y);
      return new Vector3(size * wave(1, late.z * 9 + late.y * 5), lift + Math.min(0.06, speed * 0.0036) + 0.35 * size * wave(1, late.y * 8 + 1), 0.5 * size * wave(1, late.z * 6 + 2) - Math.min(0.27, speed * 0.0165));
    };
    const clips: HeroClip[] = [], add = (shape: Parameters<typeof clipOf>[0], shots: readonly Shot[]): void => { clips.push(clipOf(shape, shots, rest)); };

    // He stands: his ears turn, his weight shifts, once he looks up, once he is at the flies.
    {
      const seconds = 12.8, count = 256, { body, gait } = appear(), extra = extras(), recorder = new Recorder(body.root, watch(body, extra)), shots: Shot[] = [];
      for (let i = -60; i < count; i++) {
        const t = ((i + count) % count) * (seconds / count), u = t / seconds, how = { dt: seconds / count, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, speed: 0 };
        gait.step({ ...how, dist: 0, turn: 0 });
        body.poseBones(gait, { ...how, clock: t, head: 0.35 + 0.3 * smooth(0.12, 0.2, u) * (1 - smooth(0.38, 0.5, u)) - 0.14 * Math.sin(Math.PI * u) ** 2, idle: { shift: 1.6 * Math.sin(Math.PI * u) ** 2, swish: smooth(0.52, 0.6, u) * (1 - smooth(0.86, 0.96, u)) } });
        if (i < 0) continue;
        follow(body, extra, blows(0, 0, 2 * Math.PI * Math.round(seconds * 0.8) * u));
        shots.push(recorder.take());
        if (i % 32 === 0) check(body, shots.at(-1)!);
      }
      add({ name: 'idle', drive: 'time', seconds, speed: 0, from: 0 }, shots);
    }

    let before: Shot[] | undefined;
    for (const [name, speed, samples] of GAITS) {
      const { shots, seconds, stride, feet } = stridesOf(appear(), speed, samples);
      // Between two gaits the player mixes them, so each begins where it looks most like the one before it. The walk begins as the left fore foot comes down.
      const turned = (by: number): Shot[] => shots.map((_, i) => shots[(i + by) % samples]!), legs = names.flatMap((n, i) => (/^(scapula|humerus|radius|cannon|hip|femur|tibia)/.test(n) ? [i] : []));
      const unlike = (by: number): number => { let sum = 0; for (let i = 0; i < samples; i++) { const o = before![Math.round((i / samples) * before!.length) % before!.length]!; for (const b of legs) sum += o[b]!.turn.angleTo(shots[(i + by) % samples]![b]!.turn) ** 2; } return sum; };
      const by = before ? Array.from({ length: samples }, (_, i) => i).reduce((best, i) => (unlike(i) < unlike(best) ? i : best), 0) : Math.round(feet[0]! * samples) % samples, part = (v: number): number => +(((v - by / samples) % 1) + 1).toFixed(4) % 1;
      before = turned(by);
      add({ name, drive: 'stride', seconds, speed, from: 0, strides: 1, stride, feet: [part(feet[0]!), part(feet[1]!), part(feet[4]!), part(feet[5]!)] }, before);
      console.log(`  ${name}: a stride of ${stride.toFixed(2)} m in ${seconds.toFixed(3)} s, hooves down at ${feet.slice(0, 4).map((v) => part(v).toFixed(2)).join(' ')}`);
    }

    /** One stride at this speed, once he is well in it. `feet`: when each comes down, then when each lifts. */
    function stridesOf({ body, gait }: { body: Body; gait: Gait }, speed: number, samples: number): { shots: Shot[]; seconds: number; stride: number; feet: number[] } {
      const place = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, speed };
      gait.step({ ...place, dt: 1e-6, dist: 0, turn: 0 });
      const seconds = gait.stride / speed, stride = gait.stride, fine = Math.max(4, Math.ceil(seconds / samples * 300)), dt = seconds / samples / fine, extra = extras(), recorder = new Recorder(body.root, watch(body, extra)), shots: Shot[] = [], feet = new Array<number>(8).fill(0), was = [true, true, true, true], turns = Math.max(1, Math.round(seconds * 5.3 / (2 * Math.PI)));
      let mean = 0, lift = 0;
      for (let i = 1 - 10 * samples * fine; i <= samples * fine; i++) {
        const how = { ...place, dt, z: speed * dt * i };
        gait.step({ ...how, dist: speed * dt, turn: 0 });
        body.poseBones(gait, { ...how, head: speed > 8 ? 0.2 : 0.35, clock: 0 });
        mean += (gait.trunk.bounce - mean) * Math.min(1, dt * 3);
        lift += (-(gait.trunk.bounce - mean) * 1.2 - lift) * Math.min(1, dt * 5);
        gait.feet.forEach((f, k) => { if (f.down !== was[k]) { was[k] = f.down; if (i > 0) feet[f.down ? k : k + 4] = (i / fine / samples) % 1; } });
        if (i <= 0 || i % fine) continue;
        // The last shot is the first of the loop: at a whole stride, that is at none.
        follow(body, extra, blows(speed, lift, (2 * Math.PI * turns * i) / fine / samples));
        shots.push(recorder.take());
        if (shots.length % 8 === 0) check(body, shots.at(-1)!);
      }
      return { shots: [shots.at(-1)!, ...shots.slice(0, -1)], seconds, stride, feet };
    }

    // Off the ground out of a canter, up until he rises no more, and down.
    {
      const { body, gait } = appear(), extra = extras(), recorder = new Recorder(body.root, watch(body, extra)), ups = 20, falls = 20, loops = 16, jump: Shot[] = [], fall: Shot[] = [], dt = 1 / 240;
      const soles = Array.from({ length: near.position.length / 3 }, (_, v) => v).filter((v) => near.position[v * 3 + 1]! < 0.012).map((v) => ({ bone: near.joints[v * 4]!, at: new Vector3().fromArray(near.position, v * 3).applyMatrix4(inverses[near.joints[v * 4]!]!) }));
      let z = 0;
      const place = { x: 0, y: 0, yaw: 0, pitch: 0, speed: AHEAD };
      for (let i = 0; i < 2000; i++) { z += AHEAD * dt; gait.step({ ...place, z, dt, dist: AHEAD * dt, turn: 0 }); body.poseBones(gait, { ...place, z, dt, head: 0.35, clock: 0 }); if (i > 1000 && Math.abs(((gait.phase % 1) + 1) % 1 - LEAPS) < AHEAD * dt / gait.stride) break; }
      const inAir = (up: number, k: number): Shot => {
        for (let i = 0; i < 4; i++) { gait.step({ ...place, z, y: 1, dt, dist: 0, turn: 0, air: true }); body.poseBones(gait, { ...place, z, y: 1, dt, head: 0.35, clock: 0 }); }
        leap(body, names, up / UP, soles);
        follow(body, extra, blows(AHEAD, clamp(-up * 0.012, -0.06, 0.1), (2 * Math.PI * k) / loops));
        return recorder.take();
      };
      for (let i = 0; i <= ups; i++) jump.push(inAir(UP * (1 - i / ups), i));
      for (let i = 0; i < falls; i++) fall.push(inAir(-DOWN * (i / falls), ups + i));
      for (let i = 0; i < loops; i++) fall.push(inAir(-DOWN, ups + falls + i));
      add({ name: 'jump', drive: 'rise', seconds: UP / PULL, speed: UP }, jump);
      add({ name: 'fall', drive: 'fall', seconds: (falls + loops) / 30, speed: DOWN, from: falls }, fall);
    }

    // Landing goes on top of what he does: his back sinks over his legs, and his head nods.
    {
      const beats = 20, lasts = 0.5, sink = (deep: number): Shot[] => {
        const { body, gait } = appear(), extra = extras(), recorder = new Recorder(body.root, watch(body, extra)), shots: Shot[] = [], how = { dt: lasts / beats, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, speed: 0 };
        for (let i = -40; i <= beats; i++) {
          const u = Math.max(0, i / beats), give = deep * Math.sin(Math.PI * Math.sqrt(u)) * (1 - u);
          gait.step({ ...how, dist: 0, turn: 0 });
          gait.trunk.bounce -= 0.16 * give;
          body.poseBones(gait, { ...how, clock: 0, head: 0.35 - 0.5 * give });
          if (i >= 0) { follow(body, extra, () => new Vector3(0, 0.08 * give, 0)); shots.push(recorder.take()); }
        }
        return shots;
      };
      add({ name: 'land', drive: 'time', seconds: lasts, speed: 0, added: true }, beyond(sink(1), sink(0)));
    }

    console.log(`  the recorded body is ${(worst * 1000).toFixed(1)} mm from the game's at most, long hair and breath aside; the crowd's body has ${crowd.index.length / 3} triangles`);
    if (worst > 0.002) throw new Error('That is too far');
    return { name: recipe.name, tall: tallOf(whole.surface, rest), bones: rest, paints: usedPaints(surface, paints), surface, levels: light, clips, picture: writeWebp(picture, 92) };
  },
};
export default recipe;

/** From the middle of a stirrup's iron down to its tread. */
const TREAD = 0.054;
/** The part of a canter's stride in which he leaves the ground. */
const LEAPS = 0;

/** His legs in the air: the fore feet folded under him as he goes up and reaching as he comes down, the hind feet trailing. `up`: 1 leaving the ground, 0 at the top, -1 and less falling. */
function leap(body: Body, names: readonly string[], up: number, soles: readonly { bone: number; at: Vector3 }[]): void {
  const bone = (n: string): Object3D => body.bones[names.indexOf(n)]!, rise = smooth(-0.1, 1, up), down = smooth(0.1, 1.2, -up), top = 1 - rise - down, turn = (n: string, r: number, t: number, d: number): void => { bone(n).rotation.x = r * rise + t * top + d * down; };
  // Nose up by the hind feet, level, then nose down a little: the whole body about its middle.
  bone('root').rotation.set(-(0.3 * rise - 0.02 * top - 0.16 * down), 0, 0);
  for (const [side, late] of [['L', 0], ['R', 0.12]] as const) {
    turn(`scapula_${side}`, -0.25, -0.35 + late, -0.3 + late);
    turn(`humerus_${side}`, -0.75 + late, -0.75, -0.35);
    turn(`radius_${side}`, 0.25, 0.2, 0.25 - late);
    turn(`cannon_f_${side}`, 1.35, 1.45 - late, 0.3 + late);
    turn(`pastern_f_${side}`, 0.6, 0.7, 0.25);
    turn(`hip_${side}`, 0.12, 0.1, -0.1);
    turn(`femur_${side}`, 0.45 - late, 0.35, -0.3 + late);
    turn(`tibia_${side}`, -0.25, 0.1, 0.25);
    turn(`cannon_h_${side}`, 0.1, -0.55 + late, -0.35);
    turn(`pastern_h_${side}`, 0.45, 0.6, 0.3);
    turn(`hoof_f_${side}`, 0.2, 0.2, 0);
    turn(`hoof_h_${side}`, 0.2, 0.2, 0);
  }
  body.root.updateMatrixWorld(true);
  // Nose up, his hind hooves would be in the ground as he leaves it.
  const low = Math.min(...soles.map((s) => s.at.clone().applyMatrix4(body.bones[s.bone]!.matrixWorld).y)) - body.root.position.y;
  if (low < 0) { bone('root').position.y -= low; body.root.updateMatrixWorld(true); }
}

/** How free the long hair hangs at each corner, and the middle of the hair on each bone. */
function freedom(files: readonly Glb[]): { middle(bone: number): Vector3 } {
  const g = files[0]!;
  return { middle(bone) { const sum = new Vector3(); let n = 0; for (let v = 0; v < g.position.length / 3; v++) if (isHair(g, v) && g.joints[v * 4] === bone) { sum.add(new Vector3().fromArray(g.position, v * 3)); n++; } return n ? sum.divideScalar(n) : sum; } };
}
const isHair = (g: Glb, v: number): boolean => g.color[v * 4 + 3]! >= 0.7 && g.color[v * 4 + 3]! < 0.9;

/** Where a hand takes the rein: a point on the strap, ahead of the pommel, wherever the strap is. `side`: 1 his left, -1 his right. */
function reinPlaces(g: Glb): (side: number, moved: (bone: string) => Matrix4) => Vector3 {
  const { body, tack } = g.marks.parts, P = (v: number): Vector3 => new Vector3().fromArray(g.position, v * 3), to = new Vector3(), hold = [1, -1].map((side) => {
    const want = new Vector3(0.09 * side, g.marks.pommel[1]! + 0.06, g.marks.pommel[2]! + 0.16);
    let best = { least: Infinity, corners: [0, 0, 0], parts: new Vector3() };
    for (let t = (body + tack) * 3; t < g.index.length; t += 3) {
      const corners = [g.index[t]!, g.index[t + 1]!, g.index[t + 2]!], one = new Triangle(P(corners[0]!), P(corners[1]!), P(corners[2]!)), least = one.closestPointToPoint(want, to).distanceTo(want);
      if (least < best.least) best = { least, corners, parts: one.getBarycoord(to, new Vector3())! };
    }
    return best;
  });
  return (side, moved) => {
    const { corners, parts } = hold[side > 0 ? 0 : 1]!, out = new Vector3();
    corners.forEach((v, i) => { for (let k = 0; k < 4; k++) { const w = g.weights[v * 4 + k]!; if (w > 0) out.addScaledVector(P(v).applyMatrix4(moved(g.bones[g.joints[v * 4 + k]!]!.name)), w * parts.getComponent(i)); } });
    return out;
  };
}

/** One of the game's bodies as a surface: its colours as paints, the sculpted relief in its normals, and the free hair on its second bones. */
function surfaceFrom(g: Glb, paintOf: (c: readonly number[]) => number, relief: Pixels, streams: readonly { of: string; bone: number }[], hide: (mask: readonly number[], tone: number) => number[]): HeroSurface {
  const n = g.position.length / 3, s = blank(n), along = new Float32Array(n * 3), across = new Float32Array(n * 3), P = (v: number): Vector3 => new Vector3().fromArray(g.position, v * 3), uv = g.uv!;
  for (let t = 0; t < g.index.length; t += 3) {
    const [a, b, c] = [g.index[t]!, g.index[t + 1]!, g.index[t + 2]!], e = P(b).sub(P(a)), f = P(c).sub(P(a)), u1 = uv[b * 2]! - uv[a * 2]!, v1 = uv[b * 2 + 1]! - uv[a * 2 + 1]!, u2 = uv[c * 2]! - uv[a * 2]!, v2 = uv[c * 2 + 1]! - uv[a * 2 + 1]!, d = Math.sign(u1 * v2 - u2 * v1);
    if (!d) continue;
    const tu = e.clone().multiplyScalar(v2 * d).addScaledVector(f, -v1 * d), tv = f.clone().multiplyScalar(u1 * d).addScaledVector(e, -u2 * d);
    for (const v of [a, b, c]) for (let k = 0; k < 3; k++) { along[v * 3 + k]! += tu.getComponent(k); across[v * 3 + k]! += tv.getComponent(k); }
  }
  for (let v = 0; v < n; v++) {
    const kind = g.color[v * 4 + 3]!, normal = new Vector3().fromArray(g.normal, v * 3).normalize(), tu = new Vector3().fromArray(along, v * 3), tv = new Vector3().fromArray(across, v * 3), hair = isHair(g, v);
    if (kind >= 0.9 && tu.lengthSq() > 0 && tv.lengthSq() > 0) {
      const x = clamp(Math.round(uv[v * 2]! * SIZE), 1, SIZE - 2), y = clamp(Math.round(uv[v * 2 + 1]! * SIZE), 1, SIZE - 2), t = [0, 0, 0];
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) for (let k = 0; k < 3; k++) t[k]! += (relief.data[((y + j) * SIZE + x + i) * 4 + k]! / 127.5 - 1) / 9;
      normal.multiplyScalar(t[2]!).addScaledVector(tu.normalize(), t[0]!).addScaledVector(tv.normalize(), -t[1]!).normalize();
    }
    // The game lights long hair as one soft mass, not lock by lock.
    if (hair) normal.set(normal.x * 0.75, normal.y * 0.5 + (Math.abs(normal.y) * 0.6 + 0.55) * 0.5, normal.z * 0.75).normalize();
    s.position.set(g.position.subarray(v * 3, v * 3 + 3), v * 3);
    s.normal.set(normal.toArray(), v * 3);
    // The rims of his eyes are hide, but have no place in the picture.
    const bare = kind >= 0.9 && Math.hypot(uv[v * 2]! - PLAIN[0], uv[v * 2 + 1]! - PLAIN[1]) < 0.01, colour = [g.color[v * 4]!, g.color[v * 4 + 1]!, g.color[v * 4 + 2]!];
    s.uv.set(kind < 0.7 || bare ? PLAIN : [uv[v * 2]!, uv[v * 2 + 1]!], v * 2);
    s.finish.set([0, kind >= 0.9 ? 0.8 : hair ? 0.9 : kind > 0.5 ? 0.42 : kind > 0.35 ? 0.2 : kind > 0.25 ? 0.4 : kind > 0.05 ? 0.48 : 0.8, 0], v * 3);
    s.paint[v] = kind < 0.7 ? paintOf(colour) : bare ? paintOf(hide(colour, 0.5)) : hair ? 1 : 0;
    const list = [0, 1, 2, 3].map((k) => ({ bone: g.joints[v * 4 + k]!, w: g.weights[v * 4 + k]! })).filter((o) => o.w > 0).sort((a, b) => b.w - a.w), blown = hair ? g.color[v * 4]! ** 2 : 0;
    if (blown > 0.02) {
      // The stream bone beside the bone that carries most of it, or beside the next one up the neck or down the tail.
      const own = streams.findIndex((o) => list.some((l) => l.bone === o.bone && l.w >= 0.2)), to = own >= 0 ? streams.findIndex((o) => o.bone === (list.find((l) => streams.some((x) => x.bone === l.bone && l.w >= 0.2))!.bone)) : nearestStream(g, streams, list[0]!.bone);
      if (to >= 0) { list.length = Math.min(3, list.length); const sum = list.reduce((a, l) => a + l.w, 0); for (const l of list) l.w *= (1 - blown) / sum; list.push({ bone: g.bones.length + to, w: blown }); }
    }
    const all = list.reduce((a, l) => a + l.w, 0);
    list.forEach((l, k) => { s.bones[v * 4 + k] = l.bone; s.weights[v * 4 + k] = l.w / all; });
  }
  return s;
}
/** Hair on another bone of the tail or the neck's root goes with the nearest stream of its own kind; ears and shoulders have none. */
const nearestStream = (g: Glb, streams: readonly { of: string }[], bone: number): number => { const n = g.bones[bone]!.name; return streams.findIndex((s) => s.of === (/^tail/.test(n) ? 'tail4' : /^spine5|^scapula/.test(n) ? 'neck1' : /^head/.test(n) ? 'h_head' : '')); };

/** Without the long hair, whose corners go their own way here. */
function hideOnly(g: Glb, same: { surface: HeroSurface; from: number[] }): { surface: HeroSurface; from: number[] } {
  const keep = same.from.filter((v) => !isHair(g, v)), s = blank(keep.length);
  keep.forEach((v, i) => { for (const [k, wide] of [['position', 3], ['normal', 3], ['uv', 2], ['bones', 4], ['weights', 4], ['finish', 3], ['paint', 1]] as const) s[k].set(same.surface[k].subarray(v * wide, (v + 1) * wide), i * wide); });
  return { surface: s, from: keep };
}

/** Metres that nineteen corners in twenty of the near body lie from this one at most. */
function apart(near: { surface: HeroSurface; index: Uint32Array }, other: { surface: HeroSurface; index: Uint32Array }): number {
  const P = (v: number): Vector3 => new Vector3().fromArray(other.surface.position, v * 3), all = Array.from({ length: other.index.length / 3 }, (_, t) => new Triangle(P(other.index[t * 3]!), P(other.index[t * 3 + 1]!), P(other.index[t * 3 + 2]!))), p = new Vector3(), to = new Vector3(), list: number[] = [];
  for (let v = 0; v < near.surface.paint.length; v += 7) { p.fromArray(near.surface.position, v * 3); list.push(Math.sqrt(all.reduce((m, t) => Math.min(m, t.closestPointToPoint(p, to).distanceToSquared(p)), Infinity))); }
  return list.sort((a, b) => a - b)[Math.floor(list.length * 0.95)]!;
}

/** The hide's colour under a mask of coat, points and white. `tone`: the picture's red, a half in the middle. */
function hideOf(room: Room): (mask: readonly number[], tone: number) => number[] {
  const three = (hex: number): number[] => { const c = new room.Color(hex); return [c.r, c.g, c.b]; }, coat = three(COAT.coat), points = three(COAT.points), mark = room.whiteMark(COAT.white, SEED);
  return (mask, tone) => { const white = mask[2]! > 0.001 ? smooth(mark - 0.025, mark + 0.025, mask[2]!) : 0; return [0, 1, 2].map((k) => mix(coat[k]! * mask[0]! + points[k]! * mask[1]!, WHITE[k]!, white) * (0.542 + 1.1 * tone)); };
}

/** The hide's and the hair's colours, as the game's shader mixes them out of the coat, the points, the white and its picture. */
function paintHide(room: Room, files: readonly Glb[], skin: Pixels): Pixels {
  const S = SIZE, out = new Uint8Array(S * S * 4), done = new Uint8Array(S * S), three = (hex: number): number[] => { const c = new room.Color(hex); return [c.r, c.g, c.b]; }, coat = three(COAT.coat), points = three(COAT.points), hide = hideOf(room);
  // The near body first; the others only where it has nothing.
  for (const g of files) {
    const before = done.slice(), uv = g.uv!;
    for (let t = 0; t < g.index.length; t += 3) {
      const v = [g.index[t]!, g.index[t + 1]!, g.index[t + 2]!], kind = g.color[v[0]! * 4 + 3]!;
      if (kind < 0.7) continue;
      const hair = kind < 0.9, x = v.map((c) => uv[c * 2]! * S - 0.5), y = v.map((c) => uv[c * 2 + 1]! * S - 0.5), area = (x[1]! - x[0]!) * (y[2]! - y[0]!) - (x[2]! - x[0]!) * (y[1]! - y[0]!);
      if (Math.abs(area) < 1e-9) continue;
      for (let j = Math.max(0, Math.floor(Math.min(...y))); j <= Math.min(S - 1, Math.ceil(Math.max(...y))); j++) for (let i = Math.max(0, Math.floor(Math.min(...x))); i <= Math.min(S - 1, Math.ceil(Math.max(...x))); i++) {
        const b = ((i - x[0]!) * (y[2]! - y[0]!) - (x[2]! - x[0]!) * (j - y[0]!)) / area, c = ((x[1]! - x[0]!) * (j - y[0]!) - (i - x[0]!) * (y[1]! - y[0]!)) / area, a = 1 - b - c, o = j * S + i;
        if (a < -0.02 || b < -0.02 || c < -0.02 || before[o]) continue;
        const mask = [0, 1, 2].map((k) => clamp(g.color[v[0]! * 4 + k]! * a + g.color[v[1]! * 4 + k]! * b + g.color[v[2]! * 4 + k]! * c)), [r, shade, dark, strand] = [0, 1, 2, 3].map((k) => skin.data[o * 4 + k]! / 255) as [number, number, number, number], fur = hide(mask, r);
        for (let k = 0; k < 3; k++) {
          let colour = hair ? points[k]! : fur[k]!;
          if (hair) colour = colour * (0.6 + 1.4 * r) + [0.05, 0.026, 0.014][k]! * r * r;
          else colour = mix(colour, points[k]! * 0.55, dark);
          out[o * 4 + k] = root(colour * mix(1, shade, 0.85));
        }
        out[o * 4 + 3] = hair ? Math.round(255 * strand) : 255;
        done[o] = 1;
      }
    }
  }
  // Colour runs on past the edges, for the smaller pictures that are made of this one.
  for (let ring = 0; ring < 12; ring++) {
    const was = done.slice();
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const o = j * S + i; if (was[o]) continue;
      const near = [o - 1, o + 1, o - S, o + S].filter((p, k) => (k === 0 ? i > 0 : k === 1 ? i < S - 1 : k === 2 ? j > 0 : j < S - 1) && was[p]);
      if (!near.length) continue;
      for (let k = 0; k < 4; k++) out[o * 4 + k] = Math.round(near.reduce((sum, p) => sum + out[p * 4 + k]!, 0) / near.length);
      done[o] = 1;
    }
  }
  // What has a colour of its own takes it from its paint, over white.
  for (let j = Math.floor(S * 0.875); j < S * 0.925; j++) for (let i = Math.floor(S * 0.215); i < S * 0.235; i++) out.fill(255, (j * S + i) * 4, (j * S + i) * 4 + 4);
  for (let o = 0; o < S * S; o++) if (!done[o] && !out[o * 4 + 3]) out.set([root(coat[0]! * 0.8), root(coat[1]! * 0.8), root(coat[2]! * 0.8), 255], o * 4);
  return { width: S, height: S, data: out } as Pixels;
}
