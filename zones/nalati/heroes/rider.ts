// The rider from Nalati, on foot, moved by that game's own animator, and on Sky Reach's hoverboard.
//
//   node packages/sdk/src/cli.ts hero zones/nalati/heroes/rider.ts --room <Nalati's folder> --also <Sky Reach's folder, for the board>
//
// He is what a player sees there every day: `public/bodies/rider.glb`, in the blue quilted coat that he starts in. That
// game's team built him in Blender with scripts of their own, without any model from elsewhere.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BufferGeometry, Object3D, SkinnedMesh } from 'three';
import { Quaternion, Vector3 } from 'three';
import { poseHero, type HeroLevel } from '@engine2/sdk/hero';
import type { Hero, HeroBone, HeroClip, HeroPaint, HeroRecipe, Joint, Shot, Watched } from '@engine2/sdk/hero-kit';
import { fromAfar } from '@engine2/sdk/hero-far';
import { beyond, clipOf, joinSurfaces, lighter, loop, offBy, readWebp, Recorder, surfaceOf, tallOf, tidy, usedPaints, writeWebp } from '@engine2/sdk/hero-kit';
import type { Pixels } from '@engine2/sdk/png';
import { bounce, jointOf, reach, Sole, step, type Gait } from '@engine2/sdk/hero-walk';
import { BOARD_IMPORTS, boardBones, boardSurface, offPads, places, ride, type BoardRoom, type Riding } from '@engine2/sdk/hero-board';

interface Figure {
  root: Object3D; mesh: SkinnedMesh; bones: Object3D[];
  s: { grounded: boolean; vy: number; crouch: number };
  anim: { phase: number };
  pose(o: { dt: number; x: number; y: number; z: number; yaw: number }): void;
}
interface Room {
  parseBody(bytes: ArrayBuffer): { glb: { groups?: { name: string }[] } };
  Figure: new (file: object, engine: null, coat: undefined, seed: number) => Figure;
}

const JOINTS: Record<string, Joint> = {
  hips: 'hips', spine: 'spine', chest: 'chest', neck: 'neck', head: 'head',
  armL: 'upper arm left', armR: 'upper arm right', foreL: 'forearm left', foreR: 'forearm right', handL: 'hand left', handR: 'hand right',
  thighL: 'thigh left', thighR: 'thigh right', shinL: 'shin left', shinR: 'shin right', footL: 'foot left', footR: 'foot right',
};
const FACE = /^(jaw|lid|eye|brow|corner)/, FINGER = /^(fing|thumb|idx|mid|rng|pnk)/;
/** The clear shell over each eye adds a glint and nothing else: it is left out. */
const KINDS = ['cloth', 'skin', 'hair', 'eye'] as const, SHELL = 'wet';
type Kind = (typeof KINDS)[number];

const PICTURE = [1024, 1536] as const;
/** Pieces of his maps and where they go in the one picture: left, top, width and height as parts of a map, then the
 *  pixels of a whole map, and left and top in the picture. A corner belongs to the first piece that it lies in. */
const PIECES: readonly { kind: Kind; from: readonly [number, number, number, number]; size: number; to: readonly [number, number] }[] = [
  { kind: 'cloth', from: [0, 0, 0.94, 1], size: 820, to: [0, 0] },
  { kind: 'skin', from: [0.921, 0, 0.079, 0.05], size: 1024, to: [940, 440] },
  { kind: 'skin', from: [0, 0, 0.921, 0.416], size: 920, to: [0, 822] },
  { kind: 'skin', from: [0, 0.416, 0.33, 0.224], size: 740, to: [776, 0] },
  { kind: 'eye', from: [0, 0, 0.84, 1], size: 256, to: [776, 170] },
  { kind: 'hair', from: [0, 0, 0.1235, 0.3725], size: 614, to: [560, 1208] },
  { kind: 'hair', from: [0.1235, 0, 0.2565, 0.3725], size: 614, to: [640, 1208] },
  { kind: 'hair', from: [0, 0.3725, 0.875, 0.2985], size: 614, to: [0, 1208] },
  { kind: 'hair', from: [0, 0.671, 0.94, 0.329], size: 460, to: [0, 1394] },
];
/** Loose hairs of the fur on his hat, and his lashes: too fine for afar. By the height in the hair's map where they begin. */
const FINE = 0.8;
/** A white spot for what has paint and no pattern: left, top, width and height in pixels. */
const WHITE = [980, 4, 40, 12] as const;
/** How much of a map's own shade is painted in: the engine has no shade of that size. The game holds his eyes back too. */
const SHADE: Record<Kind, number> = { cloth: 0.8, skin: 0.75, hair: 0, eye: 0.55 }, RELIEF: Record<Kind, number> = { cloth: 0.6, skin: 0.35, hair: 0.3, eye: 0 };

/** In the shade skin stays red, by its blood: so much of the shade red, green and blue get. */
const BLOOD = [0.62, 0.95, 1] as const;

const TRIANGLES = [28_000, 8_000], BOARD_TRIANGLES = [6_000, 1_500];
/** For a crowd, from some 15 m and from some 60 m on, as `hero-far.ts` makes them, and how many paints each gets. */
const FAR = { body: [1_600, 320], board: [300, 80], paints: [14, 4] } as const;
/** He runs at 5.9 metres a second and sprints at 7.8. The strides are as long as the game's, but there his legs swing by
 *  a sine, and his feet glide. Here they come down and stay where they are. */
const GAITS: readonly Gait[] = [
  { name: 'walk', speed: 2, stride: 1.45, down: 0.56, lift: 0.08, sink: 0.036, bob: 0.012, apart: 0.09, heel: 0.2, toes: 0.65, kick: 0.6, ahead: -0.08 },
  { name: 'jog', speed: 4, stride: 2.425, down: 0.32, lift: 0.15, sink: 0.055, bob: -0.02, apart: 0.085, heel: 0.12, toes: 0.8, kick: 0.95, ahead: -0.1 },
  { name: 'run', speed: 5.9, stride: 3.4, down: 0.23, lift: 0.23, sink: 0.06, bob: -0.025, apart: 0.075, heel: 0.08, toes: 0.95, kick: 1.25, ahead: -0.11 },
  { name: 'sprint', speed: 7.8, stride: 3.4, down: 0.215, lift: 0.29, sink: 0.066, bob: -0.028, apart: 0.07, heel: 0.06, toes: 1, kick: 1.4, ahead: -0.12 },
];
const SAMPLES = 32, ROUNDS = 4, OVER = 24;
/** Of the game's player.ts: how fast a jump begins, and what pulls him down. */
const UP = 7.2, PULL = 22, DOWN = 12;
/** Where his trousers are in the cloth's map (left, top, right, bottom), and by how many metres they get thinner under the skirts. */
const TROUSERS = [0.172, 0, 0.418, 0.304] as const, THINNER = 0.02;
/** The game's skirts go so far along with the thighs, and here a little further with one that comes up in front, but not so far that his seat shows behind. */
const SKIRT = 0.6, SKIRT_AHEAD = 0.67;

const recipe: HeroRecipe<Room> = {
  name: 'Rider',
  imports: `
export { parseBody } from './src/actors/skin-body';
export { Figure } from './src/actors/figure';`,

  also: BOARD_IMPORTS,

  async make(room, folder, also): Promise<Hero> {
    const rides = also as BoardRoom, bytes = readFileSync(join(folder, 'public/bodies/rider.glb'));
    const him = new room.Figure(room.parseBody(new Uint8Array(bytes).buffer), null, undefined, 0.3), { root, mesh, s, anim } = him, at = new Vector3();
    /** Goes on for `dt` seconds at `ahead` and `up` metres a second. He finds his gait by how far he gets. */
    const go = (dt: number, ahead = 0, up = 0): void => { at.z += ahead * dt; at.y += up * dt; him.pose({ dt, x: at.x, y: at.y, z: at.z, yaw: 0 }); };
    const wait = (seconds: number, ahead?: number, up?: number): void => { for (let i = Math.round(seconds * 120); i > 0; i--) go(1 / 120, ahead, up); };

    // At rest he stands straight, as he was built, with loose fingers.
    wait(1);
    for (const b of him.bones) if (!FINGER.test(b.name)) b.quaternion.identity();
    const bones = mesh.skeleton.bones, worn = bones.filter((b) => b.name !== 'root'), board = boardBones(rides, worn.length);
    const recorder = new Recorder(root, worn.map((b): Watched => ({ name: b.name, joint: JOINTS[b.name], at: b, under: b.name === 'hips' ? undefined : b.parent!.name })));
    const rest = recorder.rest((b) => mesh.skeleton.boneInverses[bones.findIndex((o) => o.name === b.name)]!.clone().multiply(mesh.bindMatrix));
    rest.push(...board);
    const take = (): Shot => [...recorder.take(), ...board.map((b) => ({ move: b.move, turn: b.turn }))], bone = (name: string): number => { const i = rest.findIndex((b) => b.name === name); if (i < 0) throw new Error(`He has no bone ${name}`); return i; };

    // ---- the picture
    const picture: Pixels = { width: PICTURE[0], height: PICTURE[1], data: new Uint8Array(PICTURE[0] * PICTURE[1] * 4) }, rough = new Map<Kind, Pixels>(), maps = join(folder, 'public/bodies/rider');
    for (const kind of KINDS) rough.set(kind, readWebp(join(maps, `${kind}_orm.webp`), [128, 128]));
    for (const { kind, from, size, to } of PIECES) paste(picture, kind, maps, from, size, to);
    for (let y = WHITE[1]; y < WHITE[1] + WHITE[3]; y++) picture.data.fill(255, (y * PICTURE[0] + WHITE[0]) * 4, (y * PICTURE[0] + WHITE[0] + WHITE[2]) * 4);
    const white = [(WHITE[0] + WHITE[2] / 2) / PICTURE[0], (WHITE[1] + WHITE[3] / 2) / PICTURE[1]] as const;

    // ---- the surface
    const g = mesh.geometry as BufferGeometry, uv = g.getAttribute('uv'), names = (mesh.material as unknown as { name: string }[]).map((m) => m.name), kinds: string[] = [];
    for (const part of g.groups) for (let i = part.start; i < part.start + part.count; i++) kinds[g.index!.getX(i)] = names[part.materialIndex!]!;
    const kind = (v: number): Kind => kinds[v] as Kind;
    const body = surfaceOf(mesh, {
      keep: (v) => kinds[v] !== SHELL,
      bone,
      paint: (v) => KINDS.indexOf(kind(v)),
      finish: (v) => { const p = rough.get(kind(v))!, x = Math.min(127, Math.floor(uv.getX(v) * 128)), y = Math.min(127, Math.floor(uv.getY(v) * 128)); return [0, kind(v) === 'eye' ? 0.3 : p.data[(y * 128 + x) * 4 + 1]! / 255, 0]; },
    });
    const game = { from: body.from, surface: { ...body.surface, position: body.surface.position.slice() } };
    // His trousers come through the skirts at the hips, in the game too. Under there they are a little thinner.
    body.from.forEach((v, i) => {
      if (kind(v) !== 'cloth' || uv.getX(v) < TROUSERS[0] || uv.getX(v) > TROUSERS[2] || uv.getY(v) > TROUSERS[3]) return;
      const t = Math.max(0, Math.min(1, (body.surface.position[i * 3 + 1]! - 0.6) / 0.15)), thinner = THINNER * t * t * (3 - 2 * t);
      for (const k of [0, 2]) body.surface.position[i * 3 + k]! -= body.surface.normal[i * 3 + k]! * thinner;
    });
    const fine = body.from.map((v) => kind(v) === 'hair' && uv.getY(v) > FINE);
    for (let i = 0; i < body.index.length; i += 3) {
      // All three corners in one piece, or a triangle would run across the picture.
      const corners = [0, 1, 2].map((k) => body.index[i + k]!), [a, b, c] = corners.map((v) => pieceOf(kind(body.from[v]!), uv.getX(body.from[v]!), uv.getY(body.from[v]!)));
      if (a !== b || b !== c) throw new Error(`A triangle of his ${kind(body.from[corners[0]!]!)} lies in two pieces of the picture`);
    }
    body.from.forEach((v, i) => {
      const { from, size, to } = PIECES[pieceOf(kind(v), uv.getX(v), uv.getY(v))]!;
      body.surface.uv.set([(to[0] + uv.getX(v) * size - Math.round(from[0] * size)) / PICTURE[0], (to[1] + uv.getY(v) * size - Math.round(from[1] * size)) / PICTURE[1]], i * 2);
    });

    const paints: HeroPaint[] = KINDS.map((name) => ({ name, colour: [1, 1, 1], cut: name === 'cloth' || name === 'hair' })), first = paints.length;
    const plank = boardSurface(rides, worn.length, first, white), whole = joinSurfaces([body, plank]), own = body.surface.paint.length, levels: HeroLevel[] = [];
    paints.push(...plank.paints);
    // From some way off the loose hairs of the fur are left out, so that the rest keeps its triangles.
    const plain = body.index.filter((_, i) => !fine[body.index[i - (i % 3)]!]);
    for (const [i, most] of TRIANGLES.entries()) levels.push(await lighter(body.surface, i ? plain : body.index, rest, most));
    // Its colours stand in for a place in a picture, so that corners don't slide from one colour into another.
    const hues = { ...plank.surface, uv: Float32Array.from({ length: plank.surface.uv.length }, (_, i) => Math.sqrt(plank.paints[plank.surface.paint[i >> 1]! - first]!.colour[i & 1]!)) };
    // The cloth on its fins has holes if it gets lighter.
    const split = (cut: boolean): Uint32Array => plank.index.filter((_, i) => !!plank.paints[plank.surface.paint[plank.index[i - (i % 3)]!]! - first]!.cut === cut), fins = split(true);
    for (const most of BOARD_TRIANGLES) {
      const less = await lighter(hues, split(false), rest, most - fins.length / 3);
      levels.push({ index: Uint32Array.from([...less.index, ...fins], (v) => v + own), error: less.error, board: true });
    }

    // ---- from afar
    const wide = rest.map((b) => ({ move: b.move.clone(), turn: b.turn.clone() })), colours = { picture, paints, white };
    for (const [name, way] of [['armL', 1], ['armR', -1]] as const) wide[bone(name)]!.turn.setFromAxisAngle(new Vector3(0, 0, 1), way * 0.7);
    const spread = poseHero({ bones: rest }, clipOf({ name: '', drive: 'time', seconds: 1, speed: 0 }, [wide], rest));
    const far = await fromAfar(whole.surface, plain, rest, FAR.body, colours, paints.length, FAR.paints[0], spread), its = await fromAfar(whole.surface, levels.find((l) => l.board)!.index, rest, FAR.board, colours, paints.length + far.paints.length, FAR.paints[1]);
    const more = [...far.levels, ...its.levels], every = joinSurfaces([{ surface: whole.surface, index: new Uint32Array() }, ...more]);
    let after = whole.surface.paint.length;
    const lightest = more.map((l, i): HeroLevel => { const index = l.index.map((v) => v + after); after += l.surface.paint.length; return { index, error: l.error, ...(i >= far.levels.length ? { board: true } : {}) }; });
    const { surface, levels: light } = tidy(every.surface, [...levels.filter((l) => !l.board), ...lightest.filter((l) => !l.board), ...levels.filter((l) => l.board), ...lightest.filter((l) => l.board)]);
    paints.push(...far.paints, ...its.paints);

    // ---- the movements
    const clips: HeroClip[] = [], add = (shape: Parameters<typeof clipOf>[0], shots: readonly Shot[]): void => { clips.push(clipOf(shape, shots, rest)); };
    const isFace = rest.map((b) => FACE.test(b.name)), hangs = (i: number): boolean => rest[i]!.name.startsWith('braid');
    /** A blink in a loop of two seconds would be a tic, so only the idle clip has a face that moves. */
    const calm = (shots: Shot[]): Shot[] => shots.map((shot) => shot.map((b, i) => (isFace[i] ? { move: rest[i]!.move, turn: rest[i]!.turn } : b)));

    // Four breaths. Slower sways run through them, so the end slides over into the beginning.
    const idle = { count: 224, over: 30, seconds: ((2 * Math.PI) / 1.4) * 4 }, before: Shot[] = [], shots: Shot[] = [];
    wait(3);
    for (let i = -idle.over; i < idle.count; i++) { (i < 0 ? before : shots).push(take()); for (let k = 0; k < 10; k++) go(idle.seconds / idle.count / 10); }
    add({ name: 'idle', drive: 'time', seconds: idle.seconds, speed: 0, from: 0 }, loop(shots, before));

    let fastest!: { shots: Shot[]; seconds: number };
    const skirts = [['skirtL', 'thighL'], ['skirtR', 'thighR']].map(([a, b]) => [bone(a!), bone(b!)] as const);
    const hips = bone('hips'), ankle = jointOf(rest, 'foot left'), high = places(rest, rest)[ankle]!.at;
    const shoe = body.from.flatMap((_, i) => (body.surface.bones[i * 4] === ankle && body.surface.weights[i * 4]! > 0.99 ? [new Vector3().fromArray(body.surface.position, i * 3).sub(high)] : [])), sole = new Sole(shoe, high.y);
    const walks = (gait: Gait, shot: Shot, u: number): Shot => {
      shot[hips]!.move.y = rest[hips]!.move.y + bounce(gait, u);
      for (const [side, v] of [['left', u], ['right', u + 0.5]] as const) {
        const off = reach(rest, shot, side, step(gait, sole, side, v));
        if (v - Math.floor(v) <= gait.down && off > 0.002) throw new Error(`At a ${gait.name} the ${side} foot stands ${(off * 1000).toFixed(0)} mm off its place`);
      }
      // A thigh that points ahead has turned by less than nothing about X.
      for (const [skirt, thigh] of skirts) { const { turn } = shot[thigh]!; shot[skirt]!.turn.copy(new Quaternion().slerp(turn, SKIRT + (SKIRT_AHEAD - SKIRT) * Math.max(0, Math.min(1, -turn.x / 0.2)))); }
      return shot;
    };
    for (const gait of GAITS) {
      const { name, speed } = gait;
      wait(3, speed);
      const was = anim.phase;
      wait(1, speed);
      const seconds = 1 / (anim.phase - was), steps = Math.ceil((seconds / SAMPLES) * 240), dt = seconds / SAMPLES / steps, next = (): void => { for (let k = 0; k < steps; k++) go(dt, speed); };
      if (Math.abs(seconds * speed - gait.stride) > 0.01) throw new Error(`The game's stride at a ${name} is ${(seconds * speed).toFixed(3)} m`);
      // A stride begins when the left foot comes down. In the middle of its time on the ground it is under him, as the
      // game has it a quarter of a stride after it was furthest ahead: so the arms and the skirts go with these legs.
      const down = furthest(him, (part) => go(part * seconds, speed)) + 0.25 - gait.down / 2;
      anim.phase = Math.ceil(anim.phase) + down - OVER / SAMPLES;
      wait(0, speed);
      const before: Shot[] = [], shots: Shot[] = [];
      for (let i = -OVER - SAMPLES; i < SAMPLES * ROUNDS; i++) { if (i >= -OVER) (i < 0 ? before : shots).push(walks(gait, take(), i / SAMPLES)); next(); if (i === -OVER - 1) anim.phase = Math.ceil(anim.phase) + down - OVER / SAMPLES; }
      const off = offBy(mesh, root, game, rest, take());
      if (off > 0.001) throw new Error(`At a ${name} the recorded body is ${(off * 1000).toFixed(1)} mm away from the game's`);
      const even = loop(calm(shots), before, hangs);
      add({ name, drive: 'stride', seconds: seconds * ROUNDS, speed, from: 0, strides: ROUNDS, stride: speed * seconds, feet: [0, 0.5, gait.down, 0.5 + gait.down] }, even);
      if (name === 'sprint') fastest = { shots: even, seconds: seconds * ROUNDS };
    }

    // Up, until he rises no more.
    const AHEAD = 4, rise = UP / PULL, ups = 24, up: Shot[] = [], FINE_STEPS = 4;
    wait(1.5, AHEAD);
    s.grounded = false; s.vy = UP;
    for (let i = 0; i <= ups; i++) {
      up.push(take());
      for (let k = 0; k < FINE_STEPS; k++) { s.vy = Math.max(0, UP - PULL * (i + (k + 1) / FINE_STEPS) * (rise / ups)); go(rise / ups / FINE_STEPS, AHEAD, s.vy); }
    }
    // Down: from the top to a full fall, and then on and on. Only his braid still moves there.
    const falls = 48, drop = 16, dt = (2 * Math.PI) / 2.1 / falls, fall: Shot[] = [];
    for (let i = 0; i < drop + falls; i++) {
      fall.push(take());
      for (let k = 0; k < 6; k++) { s.vy = -DOWN * Math.min(1, (i + (k + 1) / 6) / drop); go(dt / 6, AHEAD, s.vy); }
    }
    const still = calm(fall), lead = still.slice(0, drop);
    add({ name: 'jump', drive: 'rise', seconds: rise, speed: UP }, calm(up));
    add({ name: 'fall', drive: 'fall', seconds: dt * (drop + falls), speed: DOWN, from: drop }, [...lead, ...loop(still.slice(drop), lead.slice(-12), hangs)]);

    // The game has no clip for landing. His knees give as in its crouch, a third of the way down, on top of all else.
    s.grounded = true; s.vy = 0;
    wait(3);
    const upright = calm([take()])[0]!, lands: Shot[] = [], beats = 24, long = 0.5;
    for (let i = 0; i <= beats; i++) {
      const t = i / beats;
      s.crouch = 0.36 * (t < 0.22 ? Math.sin((t / 0.22) * (Math.PI / 2)) : 0.5 + 0.5 * Math.cos(((t - 0.22) / 0.78) * Math.PI));
      // So long that the animator is there.
      wait(0.5);
      lands.push(calm([take()])[0]!.map((b, k) => (/^(hips|spine|head|thigh|shin|foot|skirt)/.test(rest[k]!.name) ? b : upright[k]!)));
    }
    s.crouch = 0;
    // The breath and the slow turn of the head go on meanwhile, and don't belong to it.
    const drift = (k: number): Shot => lands[0]!.map((b, i) => { const o = lands[beats]![i]!, t = k / beats; return { move: b.move.clone().lerp(o.move, t), turn: b.turn.clone().slerp(o.turn, t) }; });
    add({ name: 'land', drive: 'time', seconds: long, speed: 0, added: true }, beyond(lands, lands.map((_, k) => drift(k))));

    // On the board. The skirts go along with the thighs, and the braid streams as it does at a sprint.
    const head = bone('head'), braid = bone('braid1');
    const rideAs = (how: Riding, k = 0): Shot => {
      const shot = ride(rides, rest, how, fastest.shots[k]!), off = offPads(rides, rest, shot), wind = places(rest, fastest.shots[k]!);
      if (off > 0.002) throw new Error(`On the board a foot is ${(off * 1000).toFixed(0)} mm off its pad`);
      for (const [skirt, thigh] of skirts) shot[skirt]!.turn.copy(new Quaternion().slerp(shot[thigh]!.turn, SKIRT));
      rest.forEach((b, i) => { if (hangs(i)) shot[i]!.turn.copy(i === braid ? places(rest, shot)[head]!.turn.clone().invert().multiply(wind[i]!.turn) : fastest.shots[k]![i]!.turn); });
      return shot;
    };
    add({ name: 'ride', drive: 'time', seconds: fastest.seconds, speed: 0, from: 0 }, fastest.shots.map((_, k) => rideAs({}, k)));
    for (const [name, how] of [['ride left', { bank: -1 }], ['ride right', { bank: 1 }], ['ride fast', { speed: 1 }], ['ride low', { low: 1 }]] as const) add({ name, drive: 'time', seconds: 1, speed: 0, added: true }, beyond([rideAs(how)], [rideAs({})]));

    return { name: recipe.name, tall: tallOf(body.surface, rest), bones: rest, paints: usedPaints(surface, paints), surface, levels: light, clips, picture: writeWebp(picture, 90) };
  },
};
export default recipe;

/** Which piece of the picture a corner lies in. */
function pieceOf(kind: Kind, x: number, y: number): number {
  const i = PIECES.findIndex(({ kind: k, from: [left, top, w, h] }) => k === kind && x >= left && y >= top && x <= left + w && y <= top + h);
  if (i < 0) throw new Error(`Nothing of his ${kind} at ${x.toFixed(3)}, ${y.toFixed(3)} is in the picture`);
  return i;
}

/** Puts a piece of a map into the picture, with the shade and the relief that the game reads from two more maps. */
function paste(picture: Pixels, kind: Kind, maps: string, [left, top, w, h]: readonly [number, number, number, number], size: number, to: readonly [number, number]): void {
  const [base, orm, normal] = ['base', 'orm', 'normal'].map((name) => readWebp(join(maps, `${kind}_${name}.webp`), [size, size])) as [Pixels, Pixels, Pixels];
  const x0 = Math.round(left * size), y0 = Math.round(top * size), wide = Math.min(size - x0, Math.round(w * size)), high = Math.min(size - y0, Math.round(h * size));
  for (let y = 0; y < high; y++) for (let x = 0; x < wide; x++) {
    const from = ((y0 + y) * size + x0 + x) * 4, out = ((to[1] + y) * picture.width + to[0] + x) * 4;
    // Across the slope of the relief less light falls. The eye sees roots of light, and so are the pixels.
    const nx = normal.data[from]! / 127.5 - 1, ny = normal.data[from + 1]! / 127.5 - 1, flat = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
    for (let k = 0; k < 3; k++) {
      const tone = (1 - SHADE[kind] * (kind === 'skin' ? BLOOD[k]! : 1) * (1 - orm.data[from]! / 255)) * (1 - RELIEF[kind] * (1 - flat));
      picture.data[out + k] = Math.round(base.data[from + k]! * tone ** (1 / 2.2));
    }
    picture.data[out + 3] = kind === 'hair' ? base.data[from + 3]! : 255;
  }
  // What is clear has the colour of the hair beside it, for whoever mixes pixels or looks from afar.
  if (kind !== 'hair') return;
  const sum = [0, 0, 0, 0], spots = Array.from({ length: wide * high }, (_, i) => ((to[1] + Math.floor(i / wide)) * picture.width + to[0] + (i % wide)) * 4);
  for (const i of spots) if (picture.data[i + 3]! > 200) { for (let k = 0; k < 3; k++) sum[k]! += picture.data[i + k]!; sum[3]!++; }
  for (const i of spots) if (picture.data[i + 3]! < 60) for (let k = 0; k < 3; k++) picture.data[i + k] = Math.round(sum[k]! / sum[3]!);
}

/** When the left foot is furthest ahead, as a part of the game's own stride. */
function furthest(him: Figure, go: (part: number) => void): number {
  const FINE = 256, foot = him.bones.find((b) => b.name === 'footL')!, ahead: number[] = [];
  him.anim.phase = Math.ceil(him.anim.phase);
  for (let i = -FINE; i < FINE; i++) {
    if (i >= 0) ahead.push(new Vector3().setFromMatrixPosition(foot.matrixWorld).z - him.root.position.z);
    go(1 / FINE);
  }
  return ahead.indexOf(Math.max(...ahead)) / FINE;
}
