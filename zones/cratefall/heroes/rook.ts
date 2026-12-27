// Rook from Cratefall, posed by that game's own animator.
//
//   node packages/sdk/src/cli.ts hero zones/cratefall/heroes/rook.ts --room <that game's folder> --also <Sky Reach's folder, for the board>
import { join } from 'node:path';
import type { BufferAttribute, Group, Mesh, SkinnedMesh } from 'three';
import { Bone, Color, Matrix4, Object3D, Vector3 } from 'three';
import type { HeroLevel } from '@engine2/sdk/hero';
import type { Hero, HeroBone, HeroClip, HeroPaint, HeroRecipe, Joint, Shot, Watched } from '@engine2/sdk/hero-kit';
import { fromAfar } from '@engine2/sdk/hero-far';
import { BOARD_IMPORTS, boardBones, boardSurface, offPads, ride, type BoardRoom, type Riding } from '@engine2/sdk/hero-board';
import { beyond, blank, clipOf, joinSurfaces, lighter, loop, offBy, readWebp, Recorder, soften, surfaceOf, tallOf, tidyBehind, writeWebp } from '@engine2/sdk/hero-kit';

interface Motion { time: number; locomotion: 'ground' | 'air'; speed: number; moveZ: number; vy: number; landT: number; jumpT: number; [more: string]: unknown }
interface Gait { phase: number; out: { footPos: Vector3[] }; lastLoco: string }
interface Ribbon { spec: { n: number }; mesh: Mesh; loc: Vector3[]; update(...all: unknown[]): void }
interface Room {
  makeHumanoid(look: object): { root: Group; anim: Gait; lids: number; update(dt: number, pose: Motion): void };
  HERO_LOOK: { accent: number };
  loadModels(names: string[]): Promise<void>;
  SLOTS: readonly string[];
  Ribbon: { prototype: Ribbon };
  cycleLength(speed: number): number;
  SK: { ankle: number };
}

const JOINTS: Record<string, Joint> = {
  hips: 'hips', spine: 'spine', chest: 'chest', head: 'head',
  armU_L: 'upper arm left', armU_R: 'upper arm right', armF_L: 'forearm left', armF_R: 'forearm right', hand_L: 'hand left', hand_R: 'hand right',
  thigh_L: 'thigh left', thigh_R: 'thigh right', shin_L: 'shin left', shin_R: 'shin right', foot_L: 'foot left', foot_R: 'foot right',
};
/** Armour that Rook starts without. */
const UNWORN = /^(opt_|servo)/;
const FACE = /^(brow|cheek|corner|ear|eye|jaw|lid|nose)/;
/** Every second ring of the scarf is a bone. */
const RINGS = 2;
/** The free corner of the picture, where the scarf's cloth goes: left, top, width and height as parts of the whole. */
const CLOTH = [0.505, 0.012, 0.485, 0.17] as const;
const PICTURE = [1024, 1280] as const, TRIANGLES = [28_000, 8_000];
/** A white spot in the same free corner, for what has paint and no pattern: left, top, width and height in pixels. */
const WHITE = [600, 0, 40, 10] as const;
const BOARD_TRIANGLES = [6_000, 1_500];
/** For a crowd, from some 15 m and from some 60 m on: him and the board as one closed skin (`hero-far.ts`), and how many paints of its own each gets:
 *  a page takes 64, he has 56, and none of those may change its number. */
const FAR = { body: [1_600, 320], board: [300, 80], paints: [6, 2] } as const;
/** Speeds over the ground: slow enough to only walk, half way to a run, a run and a sprint. */
const STRIDES = [['walk', 2], ['jog', 4.2], ['run', 6.6], ['sprint', 9.8]] as const;
const SAMPLES = 32, ROUNDS = 4;
/** The hem whips round within a sample. So often its turns are evened out with those before and after. */
const SOFT = 6;

const recipe: HeroRecipe<Room> = {
  name: 'Rook',
  imports: `
export { makeHumanoid } from './src/entities/humanoid/rig';
export { HERO_LOOK } from './src/entities/humanoid/looks';
export { loadModels, SLOTS } from './src/gfx/models';
export { Ribbon } from './src/entities/humanoid/ribbon';
export { cycleLength, SK } from './src/entities/humanoid/anim';`,

  also: BOARD_IMPORTS,

  async make(room, folder, also): Promise<Hero> {
    const rides = also as BoardRoom;
    await room.loadModels(['rook']);
    let ribbon: Ribbon | undefined;
    const update = room.Ribbon.prototype.update;
    room.Ribbon.prototype.update = function (this: Ribbon, ...all) { ribbon = this; update.apply(this, all); };

    const rig = room.makeHumanoid(room.HERO_LOOK), root = rig.root;
    let mesh!: SkinnedMesh;
    root.traverse((o) => { if ((o as SkinnedMesh).isSkinnedMesh) mesh = o as SkinnedMesh; });
    const pose: Motion = {
      time: 0, locomotion: 'ground', speed: 0, moveX: 0, moveZ: 0, vy: 0, landT: 9, jumpT: 9, settleT: 9, weapon: 'none', drawn: false,
      action: null, actionT: 0, aimPitch: 0, lean: 0, rollT: 0, lookYaw: 0, lookPitch: 0, climbPhase: 0,
    };
    /** Goes on for `dt` seconds while travelling at `ahead` and `up`, so that the scarf feels the air. */
    const go = (dt: number, ahead = pose.speed, up = 0): void => {
      root.position.z += ahead * dt; root.position.y += up * dt;
      pose.time += dt; pose.landT += dt; pose.jumpT += dt;
      rig.update(dt, pose);
    };
    const wait = (seconds: number, ahead?: number): void => { for (let i = Math.round(seconds * 120); i > 0; i--) go(1 / 120, ahead); };

    // Settled, with open eyes: this is the pose at rest.
    wait(4);
    while (rig.lids > 0) wait(0.1);

    // The scarf hangs in rings. Each second one is a bone, and those between follow both neighbours. The hem folds
    // right back on itself at times, so the last rings follow the bone before them.
    const cloth = ribbon!, rings = cloth.spec.n + 1, wide = cloth.mesh.geometry.getAttribute('position').count / rings;
    const scarf = Array.from({ length: Math.floor((rings - 1) / RINGS) }, () => { const o = new Object3D(); o.matrixAutoUpdate = o.matrixWorldAutoUpdate = false; return o; });
    const follow = (): void => {
      const at = cloth.mesh.geometry.getAttribute('position') as BufferAttribute, x = new Vector3(), y = new Vector3(), z = new Vector3();
      scarf.forEach((o, i) => {
        const r = i * RINGS;
        y.copy(cloth.loc[Math.min(rings - 1, r + 1)]!).sub(cloth.loc[Math.max(0, r - 1)]!).normalize();
        x.fromBufferAttribute(at, r * wide + wide / 2 - 1).sub(z.fromBufferAttribute(at, r * wide)).addScaledVector(y, -x.dot(y)).normalize();
        z.crossVectors(x, y);
        o.matrixWorld.makeBasis(x, y, z).setPosition(cloth.loc[r]!).premultiply(cloth.mesh.parent!.matrixWorld);
      });
    };

    const worn = mesh.skeleton.bones.filter((b) => b.name !== 'root' && !UNWORN.test(b.name));
    const watched: Watched[] = [
      ...worn.map((b): Watched => ({ name: b.name, joint: JOINTS[b.name], at: b, under: b.name === 'hips' ? undefined : b.name.startsWith('thigh') ? 'hips' : (b.parent as Bone).name })),
      ...scarf.map((at, i): Watched => ({ name: `scarf_${i}`, at, under: i ? `scarf_${i - 1}` : 'chest' })),
    ];
    const board = boardBones(rides, watched.length), recorder = new Recorder(root, watched), fixed = (b: HeroBone): Shot[number] => ({ move: b.move, turn: b.turn }), take = (): Shot => { follow(); return [...recorder.take(), ...board.map(fixed)]; };
    root.updateWorldMatrix(true, true);
    follow();
    const back = root.matrixWorld.clone().invert();
    const rest = recorder.rest((b) => {
      const i = mesh.skeleton.bones.indexOf(b.at as Bone);
      return i < 0 ? new Matrix4().multiplyMatrices(back, b.at.matrixWorld).invert() : mesh.skeleton.boneInverses[i]!.clone().multiply(mesh.bindMatrix);
    });
    rest.push(...board);

    // ---- the surface
    const g = mesh.geometry, slot = g.getAttribute('aSlot'), mre = g.getAttribute('aMRE'), si = g.getAttribute('skinIndex'), bones = mesh.skeleton.bones, SCARF = room.SLOTS.length;
    const body = surfaceOf(mesh, {
      // 64 and up is a stand-in for afar.
      keep: (v) => slot.getX(v) < 63.5 && !UNWORN.test(bones[si.getX(v)]!.name),
      bone: (name) => { const i = rest.findIndex((b) => b.name === name); if (i < 0) throw new Error(`The body hangs on ${name}, which isn't worn`); return i; },
      paint: (v) => Math.round(slot.getX(v)) % 32,
      finish: (v) => [mre.getX(v), mre.getY(v), mre.getZ(v)],
    });
    const strip = cloth.mesh.geometry, n = rings * wide, scarfMesh = { surface: blank(n), index: Uint32Array.from(strip.index!.array) };
    scarfMesh.surface.position.set(strip.getAttribute('position').array); scarfMesh.surface.normal.set(strip.getAttribute('normal').array);
    const cut = strip.getAttribute('uv1'), first = rest.findIndex((b) => b.name === 'scarf_0');
    for (let i = 0; i < n; i++) {
      const r = Math.floor(i / wide), low = Math.min(Math.floor(r / RINGS), scarf.length - 1), part = low < scarf.length - 1 ? r / RINGS - low : 0;
      scarfMesh.surface.uv.set([CLOTH[0] + (1 - cut.getY(i)) * CLOTH[2], CLOTH[1] + cut.getX(i) * CLOTH[3]], i * 2);
      scarfMesh.surface.bones.set([first + low, first + Math.min(low + 1, scarf.length - 1)], i * 4);
      scarfMesh.surface.weights.set([1 - part, part], i * 4);
      scarfMesh.surface.finish.set([0, 0.92, 0], i * 3);
      scarfMesh.surface.paint[i] = SCARF + (i % wide >= wide / 2 ? 1 : 0);
    }

    // Only the body gets lighter: the scarf has few triangles, and bends.
    const plank = boardSurface(rides, watched.length, room.SLOTS.length + 2, [(WHITE[0] + WHITE[2] / 2) / PICTURE[0], (WHITE[1] + WHITE[3] / 2) / PICTURE[1]]);
    const whole = joinSurfaces([body, scarfMesh, plank]), ownCorners = body.surface.paint.length, scarfIndex = scarfMesh.index.map((v) => v + ownCorners), levels: HeroLevel[] = [];
    for (const most of TRIANGLES) {
      const less = await lighter(body.surface, body.index, rest, most - scarfIndex.length / 3);
      levels.push({ index: Uint32Array.from([...less.index, ...scarfIndex]), error: less.error });
    }
    // Its colours stand in for a place in a picture, so that corners don't slide from one colour into another.
    const hues = { ...plank.surface, uv: Float32Array.from({ length: plank.surface.uv.length }, (_, i) => Math.sqrt(plank.paints[plank.surface.paint[i >> 1]! - room.SLOTS.length - 2]!.colour[i & 1]!)) };
    // The cloth on its fins has holes if it gets lighter.
    const split = (cut: boolean): Uint32Array => plank.index.filter((_, i) => !!plank.paints[plank.surface.paint[plank.index[i - (i % 3)]!]! - room.SLOTS.length - 2]!.cut === cut), fins = split(true);
    for (const most of BOARD_TRIANGLES) {
      const less = await lighter(hues, split(false), rest, most - fins.length / 3);
      levels.push({ index: Uint32Array.from([...less.index, ...fins], (v) => v + ownCorners + n), error: less.error, board: true });
    }

    // ---- the colours
    const paint = (mesh.material as unknown as { palette: { value: Float32Array } }).palette.value;
    const paints: HeroPaint[] = room.SLOTS.map((name, i) => ({ name, colour: [paint[i * 3]!, paint[i * 3 + 1]!, paint[i * 3 + 2]!], cut: name === 'hair' }));
    // As ribbon.ts dyes it, on linen that keeps 0.6 of the light. Its back is darker.
    const dye = new Color(room.HERO_LOOK.accent).lerp(new Color(0xc8a58b), 0.11);
    for (const [name, k] of [['scarf', 0.6], ['scarf back', 0.6 * 0.83]] as const) paints.push({ name, colour: [dye.r * k, dye.g * k, dye.b * k], cut: true });
    paints.push(...plank.paints);

    const all = readWebp(join(folder, 'public/models/rook.webp'), PICTURE), [left, top, w, h] = CLOTH.map((v, i) => Math.round(v * PICTURE[i % 2]!)) as [number, number, number, number];
    const pattern = readWebp(join(folder, 'public/tex/rook-neckcloth.webp'), [h, w]);
    // On its side: along the picture runs the scarf's length, from the neck to the hem.
    for (let y = -4; y < h + 4; y++) for (let x = -4; x < w + 4; x++) {
      const u = Math.max(0, Math.min(w - 1, x)), v = Math.max(0, Math.min(h - 1, y)), from = (u * h + v) * 4, to = ((top + y) * all.width + left + x) * 4, tone = (0.82 + 0.18 * (u / w)) ** (1 / 2.2);
      for (let k = 0; k < 3; k++) all.data[to + k] = Math.round(pattern.data[from + k]! * tone);
      all.data[to + 3] = pattern.data[from + 3]!;
    }

    for (let y = WHITE[1]; y < WHITE[1] + WHITE[3]; y++) for (let x = WHITE[0]; x < WHITE[0] + WHITE[2]; x++) all.data.fill(255, (y * all.width + x) * 4, (y * all.width + x) * 4 + 4);

    // ---- from afar
    const colours = { picture: all, paints, white: [(WHITE[0] + WHITE[2] / 2) / PICTURE[0], (WHITE[1] + WHITE[3] / 2) / PICTURE[1]], reuse: true } as const;
    const him = await fromAfar(whole.surface, levels[0]!.index, rest, FAR.body, colours, paints.length, FAR.paints[0]), its = await fromAfar(whole.surface, levels.find((l) => l.board)!.index, rest, FAR.board, colours, paints.length + him.paints.length, FAR.paints[1]);
    const more = [...him.levels, ...its.levels], every = joinSurfaces([{ surface: whole.surface, index: new Uint32Array() }, ...more]);
    let after = whole.surface.paint.length;
    const lightest = more.map((l, i) => { const index = l.index.map((v) => v + after); after += l.surface.paint.length; return { index, error: l.error, ...(i >= him.levels.length ? { board: true } : {}) }; });
    const { surface, levels: light } = tidyBehind(every.surface, levels, lightest);
    paints.push(...him.paints, ...its.paints);

    // ---- the movements
    const clips: HeroClip[] = [], add = (shape: Parameters<typeof clipOf>[0], shots: readonly Shot[]): void => { clips.push(clipOf(shape, shots, rest)); };
    const isFace = rest.map((b) => FACE.test(b.name)), isCloth = rest.map((b) => b.name.startsWith('scarf')), hangs = (i: number): boolean => isCloth[i]!;
    /** A blink in a loop of two seconds would be a tic, so only the idle clip has a face that moves. */
    const calm = (shots: Shot[]): Shot[] => shots.map((s) => s.map((b, i) => (isFace[i] ? { move: rest[i]!.move, turn: rest[i]!.turn } : b)));

    // Four breaths. A slower sway runs through them, so the end slides over into the beginning.
    const breath = (2 * Math.PI) / 1.7, idle = { count: 224, over: 30, seconds: breath * 4 }, before: Shot[] = [], shots: Shot[] = [];
    for (let i = -idle.over; i < idle.count; i++) { (i < 0 ? before : shots).push(take()); for (let k = 0; k < 8; k++) go(idle.seconds / idle.count / 8); }
    add({ name: 'idle', drive: 'time', seconds: idle.seconds, speed: 0, from: 0 }, loop(shots, before));

    let fastest!: { shots: Shot[]; seconds: number };
    for (const [name, speed] of STRIDES) {
      const stride = room.cycleLength(speed), seconds = stride / speed, steps = Math.ceil(seconds / SAMPLES * 120), dt = seconds / SAMPLES / steps;
      pose.speed = speed; pose.moveZ = 1; rig.anim.phase = 0;
      const next = (): void => { for (let k = 0; k < steps; k++) go(dt); };
      for (let i = Math.ceil(3 / seconds) * SAMPLES - 24; i > 0; i--) next();
      const before: Shot[] = [], shots: Shot[] = [];
      for (let i = -24; i < SAMPLES * ROUNDS; i++) { (i < 0 ? before : shots).push(take()); next(); }
      const off = offBy(mesh, root, body, rest, take());
      if (off > 0.001) throw new Error(`At a ${name} the recorded body is ${(off * 1000).toFixed(1)} mm away from the game's`);
      const even = soften(loop(calm(shots), before, hangs), hangs, SOFT, true);
      const left = lastDown(rig, room, go, seconds, 0), right = lastDown(rig, room, go, seconds, 1);
      add({ name, drive: 'stride', seconds: seconds * ROUNDS, speed, from: 0, strides: ROUNDS, stride, feet: [0, 0.5, left, right] }, even);
      if (name === 'sprint') fastest = { shots: even, seconds: seconds * ROUNDS };
    }

    // The game brakes the scarf against the whole fall, but only against part of the way ahead. So it stood straight up over
    // his head from the top of every jump to the ground, like a board. It feels a quarter of the rise and the fall.
    const FELT = 0.25;
    // Up: the crouch and the push while the feet are still taken to be down, then the stretch, until it rises no more.
    pose.speed = 0; pose.moveZ = 0;
    const AHEAD = 4, UP = 9.4, PULL = 23, rise = UP / PULL, ups = 24, up: Shot[] = [];
    wait(1.5, AHEAD);
    pose.jumpT = 0; pose.vy = UP;
    for (let i = 0; i <= ups; i++) {
      up.push(take());
      for (let k = 0; k < 4; k++) { const t = (i + (k + 1) / 4) * (rise / ups); pose.vy = Math.max(0, UP - PULL * t); pose.locomotion = t < 0.08 ? 'ground' : 'air'; go(rise / ups / 4, AHEAD, pose.vy * FELT); }
    }

    // Down: from the top to a full fall, and then the arms beat the air twice, over and over.
    const beat = (2 * Math.PI / 11) * 2, falls = 48, drop = 16, DOWN = 12, fall: Shot[] = [], dt = beat / falls;
    pose.vy = 0;
    for (let i = 0; i < drop + falls; i++) {
      fall.push(take());
      for (let k = 0; k < 4; k++) { pose.vy = -DOWN * Math.min(1, (i + (k + 1) / 4) / drop); go(dt / 4, AHEAD, pose.vy * FELT); }
    }
    // The fall goes on where the jump ends, so the cloth is evened out across both.
    const both = soften([...calm(up), ...calm(fall)], hangs, SOFT, false), still = both.slice(up.length), lead = still.slice(0, drop);
    add({ name: 'jump', drive: 'rise', seconds: rise, speed: UP }, both.slice(0, up.length));
    add({ name: 'fall', drive: 'fall', seconds: dt * (drop + falls), speed: DOWN, from: drop }, [...lead, ...loop(still.slice(drop), lead.slice(-12), hangs)]);

    // Landing goes on top of whatever else the body does. Time stands still, so nothing but the knees moves.
    pose.locomotion = 'ground'; pose.vy = 0; pose.jumpT = 9; pose.landT = 9;
    wait(2);
    const plain = take(), now = pose.time, lands: Shot[] = [], beats = 24, long = 0.6;
    for (let i = 0; i <= beats; i++) { pose.landT = (i / beats) * long; pose.time = now; rig.update(0, pose); lands.push(take()); }
    const only = (s: Shot[]): Shot[] => calm(s).map((shot) => shot.map((b, i) => (isCloth[i] ? plain[i]! : b)));
    add({ name: 'land', drive: 'time', seconds: long, speed: 0, added: true }, beyond(only(lands), lands.map(() => only([plain])[0]!)));

    // On the board. Only the scarf moves by itself. A curve, speed and bent knees go on top.
    const scarfAt = fastest.shots, rideAs = (how: Riding, k = 0): Shot => { const s = ride(rides, rest, how, scarfAt[k]!), off = offPads(rides, rest, s); if (off > 0.002) throw new Error(`On the board a foot is ${(off * 1000).toFixed(0)} mm off its pad`); return s; };
    add({ name: 'ride', drive: 'time', seconds: fastest.seconds, speed: 0, from: 0 }, scarfAt.map((_, k) => rideAs({}, k)));
    for (const [name, how] of [['ride left', { bank: -1 }], ['ride right', { bank: 1 }], ['ride fast', { speed: 1 }], ['ride low', { low: 1 }]] as const) {
      const plainly = rideAs({}), on = rideAs(how).map((b, i) => (isCloth[i] ? plainly[i]! : b));
      add({ name, drive: 'time', seconds: 1, speed: 0, added: true }, beyond([on], [plainly]));
    }

    return { name: recipe.name, tall: tallOf(body.surface, rest), bones: rest, paints, surface, levels: light, clips, picture: writeWebp(all, 90) };
  },
};
export default recipe;

/**
 * When a foot leaves the ground, in parts of a stride from when the left one comes down. The animator holds a foot
 * that is down at the height of the ankle.
 */
function lastDown(rig: { anim: Gait }, room: Room, go: (dt: number) => void, seconds: number, foot: 0 | 1): number {
  const FINE = 256, start = foot * FINE / 2;
  rig.anim.phase = 0;
  for (let i = 0; i < start + FINE; i++) {
    go(seconds / FINE);
    if (i > start && rig.anim.out.footPos[foot]!.y > room.SK.ankle + 1e-4) return ((i + 1) % FINE) / FINE;
  }
  throw new Error('A foot never leaves the ground');
}
