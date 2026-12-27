// The castaway from Driftwood, posed by that game's own clips, with its springs for hair, scarf, rope and pack.
//
//   node packages/sdk/src/cli.ts hero zones/driftwood/heroes/castaway.ts --room <that game's folder> --also <Sky Reach's folder, for the board>
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Bone, BufferAttribute, Color, Group, SkinnedMesh } from 'three';
import { Quaternion, Vector3 } from 'three';
import type { HeroLevel } from '@engine2/sdk/hero';
import type { Hero, HeroBone, HeroClip, HeroPaint, HeroRecipe, HeroSurface, Joint, Shot, Watched } from '@engine2/sdk/hero-kit';
import { fromAfar } from '@engine2/sdk/hero-far';
import { beyond, blank, clipOf, joinSurfaces, lighter, loop, offBy, readWebp, Recorder, soften, surfaceOf, tallOf, tidy, usedPaints, writeWebp } from '@engine2/sdk/hero-kit';
import { paint, PICTURE, WHITE, type Face } from './castaway-paint.ts';
import { Tails } from './castaway-scarf.ts';
import { BOARD_IMPORTS, boardBones, boardSurface, offPads, ride, type BoardRoom, type Riding } from '@engine2/sdk/hero-board';

type Four = [number, number, number, number];
interface GamePose { q: Float32Array; p: Float32Array }
interface GameClip { name: string; dur: number; speed: number }
interface Bank { bones: { name: string }[]; clips: Map<string, GameClip> }
interface Body {
  root: Group; bones: Bone[]; bone: Record<string, Bone>; mesh: SkinnedMesh; animN: number;
  skin: Record<string, { value: never }>;
  springs: { wind: Vector3; water: number; update(dt: number): void };
  setPose(p: GamePose): void;
}
interface Room {
  CharBody: new (kit: object) => Body;
  clipBank(glb: ArrayBuffer): Bank;
  Pose: new (bones: number) => GamePose;
  sample(clip: GameClip, t: number, out: GamePose): void;
  blendPose(to: GamePose, from: GamePose, part: number, mask?: Float32Array): void;
  HERO_FACE: { fit: [number, number, number] };
  GLTFLoader: new () => { parseAsync(bytes: ArrayBuffer, path: string): Promise<object> };
}

const JOINTS: Record<string, Joint> = {
  hips: 'hips', spine: 'spine', chest: 'chest', head: 'head',
  armL: 'upper arm left', armR: 'upper arm right', foreL: 'forearm left', foreR: 'forearm right', handL: 'hand left', handR: 'hand right',
  legL: 'thigh left', legR: 'thigh right', shinL: 'shin left', shinR: 'shin right', footL: 'foot left', footR: 'foot right',
};
/** What no clip moves: the game hangs it on springs. */
const CLOTH = /^(hair|scarf|rope|pouch|pack)/;
/** The body, and the shell round it that draws the ink line. */
const TRIANGLES = [[21_000, 15_000], [7_000, 3_000]] as const, BOARD_TRIANGLES = [6_000, 1_500];
/** For a crowd, as Rook has them: so many triangles and paints. */
const FAR = { body: [1_600, 320], board: [300, 80], paints: [13, 4] } as const;
/** Metres: the game's line is two pixels wide, and never more than 7 mm. This is it from some 4 m. */
const LINE = 0.006;
const INK = [0.17, 0.095, 0.1] as const;
/** The bedroll on the pack, at rest: one end of its middle line, and half its thickness with the straps, in metres. */
const ROLL = { end: new Vector3(0.134, 1.325, -0.1425), thick: 0.051 };
/** The scarf's tails whip round within a sample at times. So often their turns are evened out with those before and after. */
const SOFT = 3;
/** The game's own gaits, each with the part of a stride for which a foot is down (its clips_hero.py). The left one comes down at 0, the right one at a half. */
const STRIDES = [['walk', 0.6], ['jog', 0.4], ['run', 0.27], ['sprint', 0.21]] as const;
const SAMPLES = 32, ROUNDS = 4;
/** The game's jumps: metres a second at the start, and what pulls (its player.ts). */
const PULL = 28, UP = Math.sqrt(2 * PULL * 1.6), AGAIN = Math.sqrt(2 * PULL * 1.2), DOWN = 12;
/** Steps in which the springs go on, at most: as in the game. */
const TICK = 1 / 60;

const smooth = (a: number, b: number, v: number): number => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

const recipe: HeroRecipe<Room> = {
  name: 'Castaway',
  // The game notes its look on the page as it loads.
  imports: `
import 'data:text/javascript,document.documentElement = { dataset: {} };';
export { CharBody } from './src/render/chars/body';
export { clipBank, Pose, sample, blendPose } from './src/render/chars/clips';
export { HERO_FACE } from './src/render/chars/charMat';
export { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';`,

  also: BOARD_IMPORTS,

  async make(room, folder, also): Promise<Hero> {
    const rides = also as BoardRoom, file = (name: string): string => join(folder, 'public/chars', name), read = (name: string): ArrayBuffer => Uint8Array.from(readFileSync(file(name))).buffer;
    const bank = room.clipBank(read('hero.clips.glb')), body = new room.CharBody({ body: await new room.GLTFLoader().parseAsync(read('hero.glb'), ''), bank, map: null, face: room.HERO_FACE, far: null });
    const { root, mesh } = body, B = body.bone as Record<string, Bone>;

    // ---- how it moves
    const now = new room.Pose(body.animN), other = new room.Pose(body.animN), speed = new Vector3();
    const clip = (name: string): GameClip => { const c = bank.clips.get(name); if (!c) throw new Error(`The game has no clip '${name}'`); return c; };
    const show = (name: string, t: number): void => { room.sample(clip(name), t, now); body.setPose(now); };
    /** As in the game: the air of the way it goes, and a light wind. */
    const go = (dt: number): void => { root.position.addScaledVector(speed, dt); body.springs.wind.copy(speed).negate(); body.springs.wind.z += 0.9; body.springs.update(dt); root.updateMatrixWorld(true); deep = tails.settle(dt); };
    /** `count` shots of what `at` shows in `seconds`, once the springs have settled, and the 24 before those. */
    const film = (at: (t: number) => void, seconds: number, count: number, settle = 3): { shots: Shot[]; before: Shot[] } => {
      const dt = seconds / count, steps = Math.ceil(dt / TICK - 1e-6), shots: Shot[] = [], before: Shot[] = [];
      for (let i = -Math.max(24, Math.ceil(settle / dt)); i < count; i++) {
        for (let k = 1; k <= steps; k++) { at((i - 1 + k / steps) * dt); go(dt / steps); }
        if (i >= -24) (i < 0 ? before : shots).push(take());
      }
      return { shots, before };
    };

    const get = (name: string): BufferAttribute => { const a = mesh.geometry.getAttribute(name) as BufferAttribute | undefined; if (!a) throw new Error(`The body has no ${name}`); return a; }, marks = get('_mark'), hulls = get('_hull');
    const pack = new Vector3().setFromMatrixPosition(mesh.skeleton.boneInverses[body.bones.indexOf(B.pack!)]!.clone().invert()), tails = new Tails(mesh, [['scarfA1', 'scarfA2', 'scarfA3'], ['scarfB1', 'scarfB2', 'scarfB3']], { bone: B.pack!, ends: [ROLL.end.clone().sub(pack), ROLL.end.clone().setX(-ROLL.end.x).sub(pack)], thick: ROLL.thick });
    let deep = 0, deepest = 0;

    // The body has a bone for each part of the scarf already.
    const watched = body.bones.map((at): Watched => ({ name: at.name, joint: JOINTS[at.name], at, under: at === body.bones[0] ? undefined : (at.parent as Bone).name })), recorder = new Recorder(root, watched);
    const board = boardBones(rides, watched.length), take = (): Shot => { deepest = Math.max(deepest, deep); return [...recorder.take(), ...board.map((b) => ({ move: b.move, turn: b.turn }))]; };
    const bones = (): HeroBone[] => [...recorder.rest((b) => mesh.skeleton.boneInverses[body.bones.indexOf(b.at as Bone)]!.clone().multiply(mesh.bindMatrix)), ...board];
    // Straight, with the arms down: Sky Reach's angles start from there.
    for (const b of body.bones) b.quaternion.identity();
    for (const [name, side] of [['armL', -1], ['armR', 1]] as const) B[name]!.quaternion.setFromAxisAngle(new Vector3(0, 0, 1), side * 0.61);
    const straight = bones();
    film(() => show('idle', 0), 1 / 30, 1);
    const rest = bones(), isCloth = rest.map((b) => CLOTH.test(b.name)), hangs = (i: number): boolean => isCloth[i]!, isScarf = (i: number): boolean => rest[i]!.name.startsWith('scarf');
    /** A loop of what was filmed, with a calm scarf. */
    const looped = ({ shots, before }: { shots: Shot[]; before: Shot[] }): Shot[] => soften(loop(shots, before, hangs), isScarf, SOFT, true);

    // ---- the surface
    const plainly = surfaceOf(mesh, {
      keep: () => true, bone: (name) => rest.findIndex((b) => b.name === name), paint: () => 0,
      finish: (v) => (marks.getW(v) > 0.5 && marks.getY(v) < 0.5 ? [0.4, 0.38, 0] : [0, marks.getY(v) > 0.5 ? 0.62 : marks.getZ(v) > 0.5 ? 0.75 : 0.9, 0]),
    }), [chinDrawn, chin, size] = room.HERO_FACE.fit, corners = plainly.from.length;
    const place = Float32Array.from(plainly.surface.position, (v, i) => (i % 3 === 1 ? (v - chin) / size + chinDrawn : v / size)), mark = Float32Array.from(plainly.from.flatMap((v) => [0, 1, 2, 3].map((k) => marks.getComponent(v, k))));

    const four = (name: string): Four => (body.skin[name]!.value as unknown as Vector3 & { toArray(): Four }).toArray() as unknown as Four, hue = (name: string): [number, number, number] => (body.skin[name]!.value as Color).toArray() as [number, number, number];
    const face: Face = {
      lids: four('uF0'), gaze: four('uF1'), brows: four('uF2'), mouth: four('uF3'), teeth: four('uF4'), eye: four('uPEye'), mouthAt: four('uPMouth'), plaster: (body.skin.uPPlaster!.value as Vector3).toArray(),
      iris: [hue('uIris0'), hue('uIris1')], line: hue('uLine'), brow: hue('uBrow'), browWide: body.skin.uBrowW!.value as number,
    };
    const painted = paint(readWebp(file('hero.webp')), plainly.surface, plainly.index, { place, mark }, face), him = { surface: pick(plainly.surface, painted.from), index: painted.index };
    him.surface.uv.set(painted.uv);
    // The face takes the light as if it were flat, so that no shadow line crosses the nose.
    painted.from.forEach((v, i) => {
      const n = new Vector3().fromArray(him.surface.normal, i * 3), flat = 0.86 * mark[v * 4]! * smooth(0.03, 0.052, place[v * 3 + 2]!);
      n.lerp(new Vector3(0, 0.26, 0.97), flat).normalize().toArray(him.surface.normal, i * 3);
    });

    // The ink line is the body once more, a little thicker and turned inside out: only its far side is seen.
    const shell = { surface: pick(plainly.surface, plainly.from.map((_, i) => i)), index: new Uint32Array() }, thick = plainly.from.map((v) => hulls.getW(v)), inked: number[] = [];
    for (let i = 0; i < corners; i++) {
      const v = plainly.from[i]!, n = new Vector3(hulls.getX(v), hulls.getY(v), hulls.getZ(v)).normalize(), p = new Vector3().fromArray(shell.surface.position, i * 3);
      p.addScaledVector(n, thick[i]! * LINE).toArray(shell.surface.position, i * 3); n.negate().toArray(shell.surface.normal, i * 3);
      shell.surface.uv[i * 2 + 1]! *= PICTURE[0] / PICTURE[1]; shell.surface.finish.set([0, 1, 0], i * 3); shell.surface.paint[i] = 1;
    }
    for (let t = 0; t < plainly.index.length; t += 3) { const [a, b, c] = plainly.index.subarray(t, t + 3) as unknown as [number, number, number]; if (Math.max(thick[a]!, thick[b]!, thick[c]!) > 0.02) inked.push(a, c, b); }
    shell.index = Uint32Array.from(inked);

    const paints: HeroPaint[] = [{ name: 'painted', colour: [1, 1, 1], cut: false }, { name: 'ink', colour: INK, outline: true }], plank = boardSurface(rides, watched.length, paints.length, WHITE);
    const whole = joinSurfaces([him, shell, plank]), shellAt = him.surface.paint.length, plankAt = shellAt + corners, own = paints.length, levels: HeroLevel[] = [];
    // Bare arms and legs have few triangles as it is, and with less of them they break where they bend. Close by that goes
    // for all of the shell, but for the hair and what is woven finely: the shirt and the shorts.
    const many = pieces(plainly.index, corners), limb = (v: number): boolean => mark[v * 4 + 2]! > 0.5 && mark[v * 4]! < 0.01 && many[v]! > 200, coarse = (v: number): boolean => mark[v * 4 + 1]! < 0.5 && many[v]! < 1000;
    const thin = async (s: HeroSurface, index: Uint32Array, most: number, stays: (corner: number) => boolean, line: boolean): Promise<HeroLevel> => {
      const part = (kept: boolean): Uint32Array => index.filter((_, i) => stays(index[i - (i % 3)]!) === kept), whole = part(true), less = await lighter(s, part(false), rest, most - whole.length / 3, line);
      return { index: Uint32Array.from([...whole, ...less.index]), error: less.error };
    };
    for (const [near, [most, line]] of [[true, TRIANGLES[0]], [false, TRIANGLES[1]]] as const) {
      const less = await thin(him.surface, him.index, most, (v) => limb(painted.from[v]!), false), round = await thin(shell.surface, shell.index, line, near ? coarse : limb, true);
      levels.push({ index: Uint32Array.from([...less.index, ...round.index.map((v) => v + shellAt)]), error: Math.max(less.error, round.error) });
    }
    // As for Rook: the board's colours stand in for a place in the picture, and the cloth on its fins stays whole.
    const look = (corner: number): HeroPaint => plank.paints[plank.surface.paint[corner]! - own]!, hues = { ...plank.surface, uv: Float32Array.from({ length: plank.surface.uv.length }, (_, i) => Math.sqrt(look(i >> 1).colour[i & 1]!)) };
    const split = (cut: boolean): Uint32Array => plank.index.filter((_, i) => !!look(plank.index[i - (i % 3)]!).cut === cut), fins = split(true);
    for (const most of BOARD_TRIANGLES) {
      const less = await lighter(hues, split(false), rest, most - fins.length / 3);
      levels.push({ index: Uint32Array.from([...less.index, ...fins], (v) => v + plankAt), error: less.error, board: true });
    }
    paints.push(...plank.paints);

    // ---- from afar
    const colours = { picture: painted.picture, paints, white: WHITE }, small = await fromAfar(whole.surface, him.index, rest, FAR.body, colours, paints.length, FAR.paints[0]), its = await fromAfar(whole.surface, levels.find((l) => l.board)!.index, rest, FAR.board, colours, paints.length + small.paints.length, FAR.paints[1]);
    const more = [...small.levels, ...its.levels], every = joinSurfaces([{ surface: whole.surface, index: new Uint32Array() }, ...more]);
    let after = whole.surface.paint.length;
    const lightest = more.map((l, i): HeroLevel => { const index = l.index.map((v) => v + after); after += l.surface.paint.length; return { index, error: l.error, ...(i >= small.levels.length ? { board: true } : {}) }; }), ofBoard = (board: boolean): HeroLevel[] => [...levels, ...lightest].filter((l) => !!l.board === board);
    const { surface, levels: light } = tidy(every.surface, [...ofBoard(false), ...ofBoard(true)]);
    paints.push(...small.paints, ...its.paints);

    // ---- the movements
    const clips: HeroClip[] = [], add = (shape: Parameters<typeof clipOf>[0], shots: readonly Shot[]): void => { clips.push(clipOf(shape, shots, rest)); };
    const check = (what: string): void => { const off = offBy(mesh, root, plainly, rest, take()); if (off > 0.001) throw new Error(`At ${what} the recorded body is ${(off * 1000).toFixed(1)} mm away from the game's`); };

    // Four breaths, and a look to both sides in the third. The game waits longer for that, and has other ways to pass the time.
    const breath = clip('idle').dur, looks = clip('idle_look').dur, from = breath * 2 - 0.8, idle = film((t) => {
      const u = ((t % (breath * 4)) + breath * 4) % (breath * 4) - from, part = smooth(0, 0.3, u) * (1 - smooth(looks - 0.3, looks, u));
      room.sample(clip('idle'), t, now);
      if (part > 0) { room.sample(clip('idle_look'), u, other); room.blendPose(now, other, part); }
      body.setPose(now);
    }, breath * 4, 192, 4);
    check('rest');
    add({ name: 'idle', drive: 'time', seconds: breath * 4, speed: 0, from: 0 }, looped(idle));

    // The game's clips have 30 shots a second. Between them a foot on the ground slides and sinks by up to 5 cm, and the
    // game puts it right as it plays. So it is put right here: by how much a foot has to move at each sample of a stride,
    // from when it should come down, for its sole to lie on the ground and to go back as fast as the ground does.
    const grip = (s: 'L' | 'R', pose: (sample: number) => void, ground: number, down: number): { s: 'L' | 'R'; by: Vector3[]; down: number; up: number } => {
      const foot = [`foot${s}`, `toe${s}`].map((n) => rest.findIndex((b) => b.name === n)), g = plainly.surface;
      const sole = plainly.from.flatMap((v, i) => (g.position[i * 3 + 1]! < 0.012 && [0, 1, 2, 3].every((k) => !g.weights[i * 4 + k] || foot.includes(g.bones[i * 4 + k]!)) ? [v] : []));
      const shots = Array.from({ length: SAMPLES + 1 }, (_, i) => { pose(i); root.updateMatrixWorld(true); return sole.map((v) => mesh.getVertexPosition(v, new Vector3()).applyMatrix4(mesh.matrixWorld).sub(root.position)); }), lows = shots.map((p) => Math.min(...p.map((v) => v.y)));
      const on = lows.map((low, i) => i < SAMPLES && i <= down * SAMPLES && low < 0.008), first = on.indexOf(true), last = on.lastIndexOf(true), by = Array.from({ length: SAMPLES }, () => new Vector3()), all = new Vector3();
      for (let i = first; i < last; i++) {
        const touch = shots[i]!.flatMap((p, k) => (p.y < lows[i]! + 0.004 ? [k] : [])), slid = touch.reduce((sum, k) => sum.add(shots[i + 1]![k]!).sub(shots[i]![k]!), new Vector3()).divideScalar(touch.length);
        by[i + 1]!.set(by[i]!.x - slid.x, 0, by[i]!.z - slid.z - ground); all.add(by[i + 1]!);
      }
      all.divideScalar(last - first + 1);
      for (let i = first; i <= last; i++) { by[i]!.sub(all); by[i]!.y = -lows[i]!; }
      // In the air it slides over into what the game does, and never goes below the ground.
      const ease = 7, off = SAMPLES - 1 - last + first;
      for (let k = 1; k <= off; k++) { const p = by[(last + k) % SAMPLES]!; p.copy(by[last]!).multiplyScalar(1 - smooth(0, ease, k)).addScaledVector(by[first]!, smooth(off + 1 - ease, off + 1, k)); p.y = Math.max(p.y, -lows[(last + k) % SAMPLES]!); }
      return { s, by, down: first, up: last };
    };
    for (const [name, down] of STRIDES) {
      const { dur, speed: fast } = clip(name);
      const steps = (['L', 'R'] as const).map((s, k) => grip(s, (i) => show(name, (i / SAMPLES + k / 2) * dur), fast * dur / SAMPLES, down));
      speed.set(0, 0, fast);
      const stride = film((t) => {
        show(name, t); root.updateMatrixWorld(true);
        for (const [k, { s, by }] of steps.entries()) {
          const at = (((t / dur - k / 2) % 1) + 1) % 1 * SAMPLES, i = Math.floor(at) % SAMPLES, foot = B[`foot${s}`]!;
          stand(B[`leg${s}`]!, B[`shin${s}`]!, foot, foot.getWorldPosition(new Vector3()).add(by[i]!.clone().lerp(by[(i + 1) % SAMPLES]!, at - Math.floor(at))), foot.getWorldQuaternion(new Quaternion()));
        }
      }, dur * ROUNDS, SAMPLES * ROUNDS);
      check(`a ${name}`);
      add({ name, drive: 'stride', seconds: dur * ROUNDS, speed: fast, from: 0, strides: ROUNDS, stride: fast * dur, feet: [steps[0]!.down / SAMPLES, 0.5 + steps[1]!.down / SAMPLES, steps[0]!.up / SAMPLES, (0.5 + steps[1]!.up / SAMPLES) % 1] }, looped(stride));
    }

    // Up from a slow walk's speed, until it rises no more, and then down to a full fall. The fall's own clip goes round twice.
    const AHEAD = 4, rise = UP / PULL, ups = 24, lead = 16, falls = 48, tick = clip('fall').dur * 2 / falls, up: Shot[] = [], fall: Shot[] = [];
    speed.set(0, 0, AHEAD);
    film(() => show('jump', 0.02), 1 / 30, 1);
    const on = (dt: number): void => { for (let k = 0; k < 2; k++) go(dt / 2); };
    for (let i = 0; i <= ups; i++) { const t = (i / ups) * rise; speed.y = UP - PULL * t; show('jump', t + 0.02); on(i ? rise / ups : 1e-6); up.push(take()); }
    for (let i = 0; i < lead + falls; i++) {
      speed.y = -DOWN * Math.min(1, i / lead);
      room.sample(clip('jump'), rise + 0.02 + i * tick, now); room.sample(clip('fall'), (i - lead) * tick, other); room.blendPose(now, other, smooth(0, lead, i));
      body.setPose(now); on(tick); fall.push(take());
    }
    check('a fall');
    add({ name: 'jump', drive: 'rise', seconds: rise, speed: UP }, soften(up, isScarf, SOFT, false));
    const drop = soften(fall, isScarf, SOFT, false).slice(0, lead);
    add({ name: 'fall', drive: 'fall', seconds: tick * (lead + falls), speed: DOWN, from: lead }, [...drop, ...looped({ shots: fall.slice(lead), before: fall.slice(lead - 12, lead) })]);

    // The second jump is a somersault. It is over when it rises no more, or the hero would hang there upside down.
    const flip = clip('djump').dur, turns = 32, over: Shot[] = [];
    speed.set(0, 0, AHEAD);
    film(() => show('djump', 0), 1 / 30, 1);
    for (let i = 0; i <= turns; i++) { speed.y = AGAIN * (1 - i / turns); show('djump', (i / turns) * flip); on(i ? flip / turns : 1e-6); over.push(take()); }
    add({ name: 'second jump', drive: 'rise', seconds: flip, speed: AGAIN }, soften(over, isScarf, SOFT, false));

    // Landing goes on top of whatever else the body does. So the feet stay where they are, and the knees give; the arms do half of what they do in the game.
    speed.set(0, 0, 0);
    film(() => show('idle', 0), 1 / 30, 1);
    const plain = take(), feet = (['L', 'R'] as const).map((s) => ({ s, at: B[`foot${s}`]!.getWorldPosition(new Vector3()), turn: B[`foot${s}`]!.getWorldQuaternion(new Quaternion()) })), beats = 26, long = 0.52, lands: Shot[] = [];
    const parts = Float32Array.from(bank.bones, (b) => (/^(clav|arm|fore|twist|hand|thumb|index|fingers)/.test(b.name) ? 0.5 : 1));
    for (let i = 0; i <= beats; i++) {
      const t = (i / beats) * long;
      room.sample(clip('idle'), 0, now); room.sample(clip('land'), t, other); room.blendPose(now, other, smooth(0, 0.05, t) * (1 - smooth(0.3, long, t)), parts);
      body.setPose(now); root.updateMatrixWorld(true);
      for (const f of feet) stand(B[`leg${f.s}`]!, B[`shin${f.s}`]!, B[`foot${f.s}`]!, f.at, f.turn);
      lands.push(take().map((b, k) => (isCloth[k] ? plain[k]! : b)));
    }
    add({ name: 'land', drive: 'time', seconds: long, speed: 0, added: true }, beyond(lands, lands.map(() => plain)));

    // On the board. Only what hangs moves by itself. A curve, speed and bent knees go on top.
    const upright: Shot = straight.map((b) => ({ move: b.move, turn: b.turn })), rideAs = (how: Riding): Shot => { const s = ride(rides, straight, how, upright), off = offPads(rides, straight, s); if (off > 0.002) throw new Error(`On the board a foot is ${(off * 1000).toFixed(0)} mm off its pad`); return s; };
    const stance = rideAs({}), pose = (shot: Shot, which: (bone: number) => boolean): void => body.bones.forEach((b, i) => { if (which(i)) { b.quaternion.copy(shot[i]!.turn); b.position.copy(shot[i]!.move); } }), sits = (): void => pose(stance, (i) => !isCloth[i]);
    speed.set(0, 0, 9.5);
    const blown = film(sits, 2.4, 80);
    const riding = looped(blown);
    add({ name: 'ride', drive: 'time', seconds: 2.4, speed: 0, from: 0 }, riding);
    // The pack leans along with the rider, so the scarf has to find its place on the bedroll anew.
    const calm = stance.map((b, i) => (isScarf(i) ? riding[0]![i]! : b)), leans = (how: Riding): Shot => {
      const shot = rideAs(how);
      pose(shot, (i) => !isCloth[i]); pose(riding[0]!, hangs); root.updateMatrixWorld(true); deep = tails.settle(Infinity);
      const laid = take();
      return shot.map((b, i) => (isScarf(i) ? laid[i]! : b));
    };
    for (const [name, how] of [['ride left', { bank: -1 }], ['ride right', { bank: 1 }], ['ride fast', { speed: 1 }], ['ride low', { low: 1 }]] as const) add({ name, drive: 'time', seconds: 1, speed: 0, added: true }, beyond([leans(how)], [calm]));
    for (const b of body.bones.slice(1)) b.position.copy(straight[body.bones.indexOf(b)]!.move);

    // At the top of the water and under it, each on the way and at rest, and through the air with the arms out.
    for (const [name, its, ahead, sinks, wet, rounds, count] of [['swim', 'crawl', 4.2, 0, 0, 2, 56], ['dive', 'breast', 5, 0, 1, 2, 72], ['tread', 'tread', 0, 0, 0, 2, 40], ['hover', 'hover', 0, 0, 1, 2, 40], ['glide', 'glide', 10, 9, 0, 2, 60]] as const) {
      speed.set(0, -sinks, ahead); body.springs.water = wet;
      const seconds = clip(its).dur * rounds, filmed = film((t) => show(its, t), seconds, count);
      check(`a ${name}`);
      add({ name, drive: 'time', seconds, speed: ahead, from: 0 }, looped(filmed));
    }

    if (deepest > 0.002) throw new Error(`The scarf lies ${(deepest * 1000).toFixed(0)} mm deep in the bedroll`);
    return { name: recipe.name, tall: tallOf(him.surface, rest), bones: rest, paints: usedPaints(surface, paints), surface, levels: light, clips, picture: writeWebp(painted.picture, 90) };
  },
};
export default recipe;

/** These corners of a surface, by number. */
function pick(s: HeroSurface, corners: readonly number[]): HeroSurface {
  const out = blank(corners.length);
  corners.forEach((v, i) => { for (const [k, wide] of [['position', 3], ['normal', 3], ['uv', 2], ['bones', 4], ['weights', 4], ['finish', 3], ['paint', 1]] as const) out[k].set(s[k].subarray(v * wide, (v + 1) * wide), i * wide); });
  return out;
}

/** For each corner, how many triangles there are in the piece that it belongs to. */
function pieces(index: Uint32Array, corners: number): number[] {
  const up = Array.from({ length: corners }, (_, i) => i), root = (i: number): number => { while (up[i] !== i) { up[i] = up[up[i]!]!; i = up[i]!; } return i; }, many = new Array<number>(corners).fill(0);
  for (let t = 0; t < index.length; t += 3) for (let k = 1; k < 3; k++) up[root(index[t + k]!)] = root(index[t]!);
  for (let t = 0; t < index.length; t += 3) many[root(index[t]!)]!++;
  return many.map((_, i) => many[root(i)]!);
}

/** Bends a leg until its foot is at `to` and turned as `sole`. The knee keeps to its side. */
function stand(thigh: Bone, shin: Bone, foot: Bone, to: Vector3, sole: Quaternion): void {
  const place = (b: Bone): Vector3 => { b.updateWorldMatrix(true, false); return new Vector3().setFromMatrixPosition(b.matrixWorld); }, hip = place(thigh), knee = place(shin), ankle = place(foot), a = hip.distanceTo(knee), c = knee.distanceTo(ankle);
  const way = to.clone().sub(hip), far = Math.min(way.length(), (a + c) * 0.9999), was = ankle.clone().sub(hip).normalize(), side = knee.clone().sub(hip);
  way.normalize(); side.addScaledVector(was, -side.dot(was)); side.addScaledVector(way, -side.dot(way)).normalize();
  const along = (far * far + a * a - c * c) / (2 * far), bent = hip.clone().addScaledVector(way, along).addScaledVector(side, Math.sqrt(Math.max(0, a * a - along * along)));
  const aim = (b: Bone, is: Vector3, should: Vector3): void => { const above = b.parent!.getWorldQuaternion(new Quaternion()), all = b.getWorldQuaternion(new Quaternion()).premultiply(new Quaternion().setFromUnitVectors(is.normalize(), should.normalize())); b.quaternion.copy(above.invert().multiply(all)); };
  aim(thigh, knee.sub(hip), bent.clone().sub(hip));
  const middle = place(shin);
  aim(shin, place(foot).sub(middle), to.clone().sub(middle));
  foot.quaternion.copy(shin.getWorldQuaternion(new Quaternion()).invert().multiply(sole));
}
