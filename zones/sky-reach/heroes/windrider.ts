// The windrider from Sky Reach, posed by that game's own animator, on that game's first hoverboard.
//
//   node packages/sdk/src/cli.ts hero zones/sky-reach/heroes/windrider.ts --room <Sky Reach's folder>
//
// They are what a player sees there from the start: `HERO_LOOK` in the outfit `road`. The game builds them out of code,
// so there is no model and no picture to copy. The cape on two of its bones belongs to a coat that is bought later.
import type { BufferAttribute, DataTexture, Object3D as Thing, SkinnedMesh, Vector3 as Vector } from 'three';
import { Euler, Matrix4, Object3D, Quaternion, Vector3 } from 'three';
import type { HeroLevel } from '@engine2/sdk/hero';
import { poseHero, skin } from '@engine2/sdk/hero';
import { fromAfar } from '@engine2/sdk/hero-far';
import { beyond, blank, clipOf, joinSurfaces, lighter, loop, offBy, Recorder, soften, tallOf, tidy, usedPaints, writeWebp } from '@engine2/sdk/hero-kit';
import type { Hero, HeroBone, HeroClip, HeroPaint, HeroRecipe, Joint, Shot, Watched } from '@engine2/sdk/hero-kit';
import { BOARD_IMPORTS, boardBones, boardSurface, offPads, type BoardRoom } from '@engine2/sdk/hero-board';
import { finishOf, paint, pieces } from './windrider-paint.ts';
import { lookAt } from './windrider-seen.ts';

interface Foot { down: boolean; ankle: Vector; sole: Quaternion }
interface Gait {
  feet: [Foot, Foot]; phase: number; impulse: number;
  track(dt: number, at: Vector, yaw: number, up: number, stands: boolean, deck: null, plane: Vector, floor: object): void;
}
interface Rig { root: Thing; mesh: SkinnedMesh; bones: Thing[]; bone(name: string): Thing; rest(name: string): Vector }
interface Anim { speed: number; grounded: boolean; vy: number; mode: 'foot' | 'board'; lean: number; pitch: number; wind: number; stride: number }
interface Humanoid { rig: Rig; anim: Anim; time: number; setDetail(close: boolean, outfit: string): void; update(dt: number, gait: Gait): void }
interface Room extends BoardRoom {
  Humanoid: new (look: object, time: number) => Humanoid;
  HERO_LOOK: object;
  GroundGait: new () => Gait;
  plantBoots(rig: Rig, part: number, scale: number): void;
  detailPlate(): DataTexture;
}

const JOINTS: Record<string, Joint> = {
  hips: 'hips', spine: 'spine', chest: 'chest', head: 'head',
  armL: 'upper arm left', armR: 'upper arm right', foreL: 'forearm left', foreR: 'forearm right', handL: 'hand left', handR: 'hand right',
  legL: 'thigh left', legR: 'thigh right', shinL: 'shin left', shinR: 'shin right', footL: 'foot left', footR: 'foot right',
};
const CLOTH = /^(sc\d|hair)$/, FACE = /^(lid|iris|brow|jaw|smile)/;
/** Not among their bones: the game's root turns all of them, the cape isn't worn, and lids and eyes get bones of ours. */
const LEFT_OUT = /^(root|cp\d|lid[LR]|iris[LR])$/;
/** The game shuts an eye by making it flat, and a hero's bones keep their size. So each point of a lid hangs between two bones
 *  that meet in the middle, one from this far above and one from as far below. Both eyes do the same at the same time. */
const LID = 0.03, EYES = 1.611;

const PICTURE = [1024, 1280] as const;
/** Triangles near and from 20 m, and for a crowd from some 15 m and 60 m. The board has its own. */
const TRIANGLES = [28_000, 8_000], BOARD_TRIANGLES = [6_000, 1_500];
/** Metres by which the lining of their coat goes deeper. Then of the triangles: eyes, goggles, face, the tails of their coat with their lining, and the last has what is left. */
const DEEPER = 0.004, TAILS = 3, SHARES = [[2_600, 1_900, 2_600, 2_300, 0], [500, 420, 700, 700, 0]] as const;
const FAR = { body: [1_600, 320], board: [300, 80], paints: [18, 4] } as const;
/** Metres a second: they run at 6.3 and sprint at 8.8. */
const STRIDES = [['walk', 2], ['jog', 4.2], ['run', 6.3], ['sprint', 8.8]] as const;
const SAMPLES = 32, ROUNDS = 4, OVER = 24;
/** Of the game's player.ts: how fast a jump begins and what pulls them down. The board's speed is its boost's. */
const UP = 9.8, PULL = 29, DOWN = 12, RIDES = 14.5;
const LEVEL = new Vector3(0, 1, 0);

const recipe: HeroRecipe<Room> = {
  name: 'Windrider',
  imports: `
export { Humanoid, HERO_LOOK } from './src/entities/humanoid';
export { GroundGait } from './src/entities/movement/gait';
export { plantBoots } from './src/entities/board/stance';
export { detailPlate } from './src/render/detail';${BOARD_IMPORTS}`,

  async make(room): Promise<Hero> {
    const rider = new room.Humanoid(room.HERO_LOOK, 0), gait = new room.GroundGait(), { rig, anim } = rider, { root, mesh } = rig;
    rider.setDetail(true, 'road');
    // Flat ground at 0 for their feet.
    const floor = { lastHandle: -1, cast: (from: Vector, _way: Vector, most: number, _but: unknown, normal: Vector): number => { normal.set(0, 1, 0); return from.y >= 0 && from.y <= most ? from.y : -1; } };
    // The game rolls a boot over a point 3 cm behind its tip, so at a push the tip goes 1 cm into the ground. Here the boot stays above it.
    const boots = (['footL', 'footR'] as const).map((name) => {
      const g = mesh.geometry, at = g.getAttribute('position'), on = g.getAttribute('skinIndex'), part = g.getAttribute('skinWeight'), bone = rig.bones.indexOf(rig.bone(name)), rest = new Vector3().setFromMatrixPosition(mesh.skeleton.boneInverses[bone]!), out: Vector3[] = [];
      for (let v = 0; v < at.count; v++) if (on.getX(v) === bone && part.getX(v) > 0.99 && at.getY(v) < 0.04) out.push(new Vector3(at.getX(v), at.getY(v), at.getZ(v)).add(rest));
      return out;
    });
    const above = (): void => gait.feet.forEach((f, k) => { const low = boots[k]!.reduce((least, p) => Math.min(least, spot.copy(p).applyQuaternion(f.sole).y), Infinity) + f.ankle.y; if (low < 0) f.ankle.y -= low; }), spot = new Vector3();
    /** Goes on for `dt` seconds while travelling at `ahead` and `up`, so that the scarf feels the air. */
    const go = (dt: number, ahead = anim.speed, up = 0): void => {
      root.position.z += ahead * dt; root.position.y += up * dt;
      anim.vy = up;
      gait.track(dt, root.position, 0, up, anim.grounded && anim.mode === 'foot', null, LEVEL, floor);
      if (anim.grounded && anim.mode === 'foot') above();
      rider.update(dt, gait);
      eyes();
    };
    const wait = (seconds: number, ahead?: number, up?: number): void => { for (let i = Math.round(seconds * 120); i > 0; i--) go(1 / 120, ahead, up); };
    const windAt = (speed: number): number => 0.35 + Math.min(1, speed / 40) * 1.5;

    // ---- the bones
    const own = (): Object3D => { const o = new Object3D(); o.matrixAutoUpdate = o.matrixWorldAutoUpdate = false; return o; }, lids = { up: own(), low: own(), irisUp: own(), irisLow: own() }, head = rig.bone('head');
    const eyes = (): void => {
      root.updateWorldMatrix(true, true);
      const lid = rig.bone('lidL'), iris = rig.bone('irisL'), open = lid.scale.y, down = lid.position.y - rig.rest('lidL').y, x = iris.position.x - rig.rest('irisL').x, y = open * (iris.position.y - rig.rest('irisL').y), shut = LID * (1 - open);
      for (const [o, dx, dy] of [[lids.up, 0, down - shut], [lids.low, 0, down + shut], [lids.irisUp, x, down + y - shut], [lids.irisLow, x, down + y + shut]] as const) o.matrixWorld.makeTranslation(dx, EYES - 1.47 + dy, 0).premultiply(head.matrixWorld);
    };
    const watched: Watched[] = [
      ...rig.bones.filter((b) => !LEFT_OUT.test(b.name)).map((b): Watched => ({ name: b.name, joint: JOINTS[b.name], at: b, under: b.name === 'hips' ? undefined : b.parent!.name })),
      ...([['lid up', lids.up], ['lid low', lids.low], ['iris up', lids.irisUp], ['iris low', lids.irisLow]] as const).map(([name, at]): Watched => ({ name, at, under: 'head' })),
    ];
    const board = boardBones(room, watched.length), recorder = new Recorder(root, watched), take = (): Shot => [...recorder.take(), ...board.map((b) => ({ move: b.move, turn: b.turn }))];

    // Settled, with open eyes that look ahead: this is the pose at rest.
    anim.wind = windAt(0);
    wait(3);
    while (rig.bone('lidL').scale.y < 0.9999 || Math.abs(rig.bone('irisL').position.x - rig.rest('irisL').x) > 0.0004) go(1 / 120);
    const inverse = mesh.skeleton.boneInverses, names = rig.bones.map((b) => b.name);
    const rest = recorder.rest((b) => { const i = rig.bones.indexOf(b.at); return i < 0 ? new Matrix4().makeTranslation(0, -EYES, 0) : inverse[i]!.clone().multiply(mesh.bindMatrix); });
    rest.push(...board);
    const isFace = rest.map((b) => FACE.test(b.name)), isCloth = rest.map((b) => CLOTH.test(b.name)), number = (name: string): number => { const i = rest.findIndex((b) => b.name === name); if (i < 0) throw new Error(`The windrider hangs on ${name}, which isn't there`); return i; };

    // ---- all of the surface, corner by corner as the game has it
    const g = mesh.geometry, get = (name: string): BufferAttribute => g.getAttribute(name) as BufferAttribute, position = get('position'), normal = get('normal'), mat = get('aMat'), si = get('skinIndex'), sw = get('skinWeight'), index = Uint32Array.from(g.index!.array), many = position.count, whole = blank(many);
    const lid = new Map([['lidL', ['lid up', 'lid low']], ['lidR', ['lid up', 'lid low']], ['irisL', ['iris up', 'iris low']], ['irisR', ['iris up', 'iris low']]] as const);
    for (let v = 0; v < many; v++) {
      whole.position.set([position.getX(v), position.getY(v), position.getZ(v)], v * 3);
      whole.normal.set(new Vector3().fromBufferAttribute(normal, v).normalize().toArray(), v * 3);
      const kind = Math.round(mat.getX(v) * 255);
      whole.finish.set(finishOf(kind, (kind & 31) === 29 ? 0 : mat.getZ(v)), v * 3);
      let k = 0;
      for (let i = 0; i < 4; i++) {
        const w = sw.getComponent(v, i), name = names[si.getComponent(v, i)]!, two = lid.get(name as 'lidL');
        if (w <= 0) continue;
        const high = (position.getY(v) - EYES) / LID;
        if (two && Math.abs(high) > 1) throw new Error('A lid is larger than its two bones');
        for (const [bone, part] of two ? [[two[0], w * (1 + high) / 2], [two[1], w * (1 - high) / 2]] as const : [[name, w] as const]) { whole.bones[v * 4 + k] = number(bone); whole.weights[v * 4 + k++] = part; }
      }
    }
    const all = { surface: whole, from: Array.from({ length: many }, (_, v) => v) };

    // ---- the movements
    const clips: HeroClip[] = [], add = (shape: Parameters<typeof clipOf>[0], shots: readonly Shot[]): HeroClip => { const clip = clipOf(shape, shots, rest); clips.push(clip); return clip; };
    /** A blink in a loop of a second would be a tic, so only the idle clip has a face that moves. */
    const calm = (shots: Shot[]): Shot[] => shots.map((s) => s.map((b, i) => (isFace[i] ? { move: rest[i]!.move, turn: rest[i]!.turn } : b)));
    const near = (name: string): void => { const off = offBy(mesh, root, all, rest, take()); if (off > 0.001) throw new Error(`${name}: the recorded body is ${(off * 1000).toFixed(1)} mm away from the game's`); };

    // Four breaths. Slower sways run through them, so the end slides over into the beginning.
    const breath = (2 * Math.PI) / 1.7, idle = { count: 288, over: 36, seconds: breath * 4 }, before: Shot[] = [], shots: Shot[] = [];
    let shut = 0;
    for (let i = -idle.over; i < idle.count; i++) { (i < 0 ? before : shots).push(take()); if (rig.bone('lidL').scale.y < 0.5 && !shut++) near('With eyes shut'); for (let k = 0; k < 6; k++) go(idle.seconds / idle.count / 6); }
    if (!shut) throw new Error('The windrider never blinks');
    near('Standing');
    add({ name: 'idle', drive: 'time', seconds: idle.seconds, speed: 0, from: 0 }, loop(shots, before));

    for (const [name, speed] of STRIDES) {
      // As the game's gait.ts counts its steps.
      const stride = speed / ((2.1 + 0.42 * speed) / 2), seconds = stride / speed, steps = Math.ceil(seconds / SAMPLES * 240), dt = seconds / SAMPLES / steps;
      Object.assign(anim, { speed, wind: windAt(speed), stride: name === 'sprint' ? 1.12 : 1 });
      const next = (): void => { for (let k = 0; k < steps; k++) go(dt); };
      rider.time = 0;
      wait(1);
      gait.phase = 1 - 1e-9;
      for (let i = Math.ceil(2 / seconds) * SAMPLES - OVER; i > 0; i--) next();
      const before: Shot[] = [], shots: Shot[] = [];
      for (let i = -OVER; i < SAMPLES * ROUNDS; i++) { (i < 0 ? before : shots).push(take()); next(); }
      near(`At a ${name}`);
      const lifts = [0, 0];
      for (let i = 0, was = gait.feet.map((f) => f.down); i < 256; i++) { go(seconds / 256); gait.feet.forEach((f, k) => { if (was[k] && !f.down) lifts[k] = (i + 1) / 256; was[k] = f.down; }); }
      add({ name, drive: 'stride', seconds: seconds * ROUNDS, speed, from: 0, strides: ROUNDS, stride, feet: [0, 0.5, lifts[0]!, lifts[1]!] }, loop(calm(shots), before));
    }

    // Up: from the push until they rise no more. The second jump in the air is the same again, as it is in the game.
    const settle = (): void => { root.position.y = 0; Object.assign(anim, { speed: 0, grounded: true, mode: 'foot', lean: 0, pitch: 0, wind: windAt(0), stride: 1 }); rider.time = 0; wait(3); };
    settle();
    rider.time = 0;      // Their cloth waves by their clock times the wind: late on it, a change of wind whips it round.
    const AHEAD = 4, PUSHED = 0.05, rise = UP / PULL, ups = 24, up: Shot[] = [];
    Object.assign(anim, { grounded: false, wind: windAt(Math.hypot(AHEAD, UP / 2)) });
    wait(PUSHED, AHEAD, UP);
    for (let i = 0; i <= ups; i++) { up.push(take()); for (let k = 0; k < 4; k++) go(rise / ups / 4, AHEAD, Math.max(0, UP - PULL * (i + (k + 1) / 4) * (rise / ups))); }

    // Down: from the top to a full fall. There their arms and legs beat the air, twice in a loop.
    const beat = (2 * Math.PI / 8) * 2, falls = 72, drop = 20, fall: Shot[] = [], dt = beat / falls;
    anim.wind = windAt(Math.hypot(AHEAD, DOWN));
    for (let i = 0; i < drop + falls; i++) { fall.push(take()); for (let k = 0; k < 4; k++) go(dt / 4, AHEAD, -DOWN * Math.min(1, (i + (k + 1) / 4) / drop)); }
    // The fall goes on where the jump ends, so the cloth is evened out across both.
    const both2 = soften([...calm(up), ...calm(fall)], (i) => isCloth[i]!, 6, false), still = both2.slice(up.length), lead = still.slice(0, drop);
    add({ name: 'jump', drive: 'rise', seconds: rise, speed: UP }, both2.slice(0, up.length));
    add({ name: 'fall', drive: 'fall', seconds: dt * (drop + falls), speed: DOWN, from: drop }, [...lead, ...loop(still.slice(drop), lead.slice(-14))]);

    // Landing goes on top of whatever else the body does. Time stands still, so nothing but the knees moves.
    settle();
    const plain = take(), now = rider.time, lands: Shot[] = [], beats = 24, long = 0.6;
    const legs = rest.map((b) => /^(hips|leg|shin|foot)/.test(b.name)), only = (s: Shot[]): Shot[] => s.map((shot) => shot.map((b, i) => (legs[i] ? b : plain[i]!)));
    gait.impulse = (DOWN - 2) * 0.29;
    for (let i = 0; i <= beats; i++) { lands.push(take()); for (let k = 0; k < 4; k++) { rider.time = now - long / beats / 4; go(long / beats / 4); } }
    lands[0] = lands[beats] = plain;
    add({ name: 'land', drive: 'time', seconds: long, speed: 0, added: true }, beyond(only(lands), lands.map(() => plain)));

    // On the board, by the game's own stance. A curve, speed and bent knees go on top.
    settle();
    const SWAY = 2.86, sways = 144;
    /** Rides so until `at` on their own clock. */
    const rideTo = (at: number, how: Partial<Anim>): void => { Object.assign(anim, { speed: 0, grounded: true, mode: 'board', lean: 0, pitch: 0, wind: 0.38 }, how); rider.time = at - 2; wait(2, RIDES); };
    /** The game puts their feet at 0, and the board under them. Here the board is at 0. */
    const aboard = (deeper = 0): Shot => {
      if (deeper) {
        const turn = (name: string, x: number, z = 0): void => { rig.bone(name).quaternion.multiply(new Quaternion().setFromEuler(new Euler(x, 0, z, 'YXZ'))); };
        rig.bone('hips').position.y -= 0.17 * deeper;
        for (const [name, x, z] of [['hips', 0.12, 0], ['spine', 0.16, 0], ['chest', 0.1, 0], ['head', -0.2, 0], ['armL', 0, 0.15], ['armR', 0, -0.15]] as const) turn(name, x * deeper, z * deeper);
        room.plantBoots(rig, 1, 1);
      }
      const s = take();
      s[0]!.move.y += room.DECK_TOP;
      const off = offPads(room, rest, s);
      if (off > 0.003) throw new Error(`On the board a foot is ${(off * 1000).toFixed(1)} mm off its pad`);
      return s;
    };
    const START = 4, first: Shot[] = [], sway: Shot[] = [];
    rideTo(START - OVER * SWAY / sways, {});
    for (let i = -OVER; i < sways; i++) { (i < 0 ? first : sway).push(aboard()); for (let k = 0; k < 4; k++) go(SWAY / sways / 4, RIDES); }
    add({ name: 'ride', drive: 'time', seconds: SWAY, speed: 0, from: 0 }, loop(calm(sway), first));
    rideTo(START, {});
    const [plainly] = calm([aboard()]);
    for (const [name, how, deeper] of [['ride left', { lean: -1 }, 0], ['ride right', { lean: 1 }, 0], ['ride fast', { wind: 1.5 }, 0], ['ride low', {}, 1]] as const) {
      rideTo(START, how);
      const [on] = calm([aboard(deeper)]);
      add({ name, drive: 'time', seconds: 1, speed: 0, added: true }, beyond([on!.map((b, i) => (isCloth[i] ? plainly![i]! : b))], [plainly!]));
    }

    // The lining of their coat lies 4 mm under it, which is less than the coat loses with its triangles. So it goes as much deeper.
    const parts = pieces(g), linings = parts.filter((p) => p.kind === 16 && p.wide === 29 && p.corners.length === 29 * 8 && names[si.getX(p.corners[0]!)]!.startsWith('leg'));
    if (linings.length !== 2) throw new Error(`Their coat has ${linings.length} linings, not 2`);
    for (const v of linings.flatMap((p) => p.corners)) {
      const x = whole.position[v * 3]!, z = whole.position[v * 3 + 2]!, middle = Math.sign(x) * 0.09, long = Math.hypot(x - middle, z + 0.04);
      whole.position[v * 3]! -= (x - middle) / long * DEEPER; whole.position[v * 3 + 2]! -= (z + 0.04) / long * DEEPER;
    }

    // ---- what anybody sees of them, from all round and in every movement
    const clip = (name: string): HeroClip => clips.find((c) => c.name === name)!, places = [...[0, 6, 12, 18, 24, 30].flatMap((s) => [['run', s], ['sprint', s + 2]] as const), ['walk', 4], ['walk', 20], ['idle', 0], ['jump', 12], ['fall', 20], ['fall', 44]] as (readonly [string, number])[];
    const poses = [...places.map(([name, s]) => poseHero({ bones: rest }, clip(name), s)), ...['ride left', 'ride right', 'ride fast', 'ride low'].map((name) => poseHero({ bones: rest }, clip('ride'), 0, [clip(name)]))].map((bones) => skin(whole, bones).position);
    const seen = lookAt(index, poses, 48), touched = new Uint8Array(many);
    // Hair is a third of them. So what is looked at most, and what lies close on something else, has a share of its own.
    const share = parts.map((p) => {
      const v = index[p.triangles[0]!]!, name = names[si.getX(v)]!, kind = Math.round(mat.getX(v) * 255);
      return /^(lid|iris|brow)/.test(name) ? 0 : name === 'head' && (kind === 224 || kind === 23) ? 1 : name === 'head' && (kind === 17 || kind === 21) ? 2 : name.startsWith('leg') && kind === 16 ? TAILS : 4;
    });
    // With what lies next to it, so that no edge comes out from under anything.
    for (let t = 0; t < index.length / 3; t++) if (seen.often[t]! > 1) for (let k = 0; k < 3; k++) touched[index[t * 3 + k]!] = 1;
    const shown = (at: number): boolean => touched[index[at]!] === 1 || touched[index[at + 1]!] === 1 || touched[index[at + 2]!] === 1;

    // ---- the surface with its picture
    const painted = paint(g, parts, room.detailPlate(), shown, PICTURE), n = painted.from.length, surface = blank(n), out = Uint32Array.from(painted.index);
    // The game draws both sides of everything. Here only what is seen from both sides is `cut`, as cloth is.
    const sides = parts.map((p) => { let front = 0, back = 0; for (const t of p.triangles) { front += seen.front[t / 3]!; back += seen.back[t / 3]!; } return { both: Math.min(front, back) > 0.02 * (front + back), flip: back > front }; });
    painted.from.forEach((v, i) => {
      for (const [k, wide] of [['position', 3], ['normal', 3], ['bones', 4], ['weights', 4], ['finish', 3]] as const) surface[k].set(whole[k].subarray(v * wide, (v + 1) * wide), i * wide);
      surface.uv.set([painted.uv[i * 2]!, painted.uv[i * 2 + 1]!], i * 2);
      const side = sides[painted.piece[i]!]!;
      surface.paint[i] = side.both ? 1 : 0;
      if (side.flip && !side.both) for (let k = 0; k < 3; k++) surface.normal[i * 3 + k]! *= -1;
    });
    for (let t = 0; t < out.length; t += 3) { const side = sides[painted.piece[out[t]!]!]!; if (side.flip && !side.both) [out[t + 1], out[t + 2]] = [out[t + 2]!, out[t + 1]!]; }
    console.log(`  of ${index.length / 3} triangles ${out.length / 3} are ever seen, on ${n} corners; a point of their picture covers ${(painted.fine * 1000).toFixed(2)} mm`);

    // ---- lighter and lighter
    const paints: HeroPaint[] = [{ name: 'windrider', colour: [1, 1, 1] }, { name: 'windrider cloth', colour: [1, 1, 1], cut: true }], own2 = paints.length, plank = boardSurface(room, watched.length, own2, painted.white), both = joinSurfaces([{ surface, index: out }, plank]), levels: HeroLevel[] = [];
    paints.push(...plank.paints);
    const groups = SHARES[0].map((_, s) => out.filter((_, i) => share[painted.piece[out[i - (i % 3)]!]!] === s));
    for (const [i, most] of TRIANGLES.entries()) {
      const own: HeroLevel[] = [], shares = SHARES[i]!;
      for (const [s, part] of shares.entries()) own.push(await lighter(surface, groups[s]!, rest, s < shares.length - 1 ? part : most - own.reduce((sum, l) => sum + l.index.length / 3, 0)));
      console.log(`  ${most}: ${own.map((l, s) => `${groups[s]!.length / 3} > ${l.index.length / 3} (${(l.error * 1000).toFixed(1)} mm)`).join(', ')}`);
      levels.push({ index: Uint32Array.from(own.flatMap((l) => [...l.index])), error: Math.max(...own.map((l) => l.error)) });
    }
    // As rook.ts does it: colours stand in for places in the picture, and the cloth on its fins stays as it is.
    const hue = (v: number): HeroPaint => plank.paints[plank.surface.paint[v]! - own2]!, hues = { ...plank.surface, uv: Float32Array.from({ length: plank.surface.uv.length }, (_, i) => Math.sqrt(hue(i >> 1).colour[i & 1]!)) };
    const split = (cut: boolean): Uint32Array => plank.index.filter((_, i) => !!hue(plank.index[i - (i % 3)]!).cut === cut), fins = split(true);
    for (const most of BOARD_TRIANGLES) { const less = await lighter(hues, split(false), rest, most - fins.length / 3); levels.push({ index: Uint32Array.from([...less.index, ...fins], (v) => v + n), error: less.error, board: true }); }

    const colours = { picture: painted.picture, paints, white: painted.white };
    const body = await fromAfar(both.surface, levels[0]!.index, rest, FAR.body, colours, paints.length, FAR.paints[0]), its = await fromAfar(both.surface, levels.find((l) => l.board)!.index, rest, FAR.board, colours, paints.length + body.paints.length, FAR.paints[1]);
    const more = [...body.levels, ...its.levels], every = joinSurfaces([{ surface: both.surface, index: new Uint32Array() }, ...more]);
    let after = both.surface.paint.length;
    const lightest = more.map((l, i): HeroLevel => { const index = l.index.map((v) => v + after); after += l.surface.paint.length; return { index, error: l.error, ...(i >= body.levels.length ? { board: true } : {}) }; });
    const done = tidy(every.surface, [...levels.filter((l) => !l.board), ...lightest.filter((l) => !l.board), ...levels.filter((l) => l.board), ...lightest.filter((l) => l.board)]);
    paints.push(...body.paints, ...its.paints);
    return { name: recipe.name, tall: tallOf(surface, rest), bones: rest, paints: usedPaints(done.surface, paints), surface: done.surface, levels: done.levels, clips, picture: writeWebp(painted.picture, 88) };
  },
};
export default recipe;
