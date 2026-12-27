// The courier of Signal Dunes, posed by that game's own animator and dressed by its own cloth.
//
//   node packages/sdk/src/cli.ts hero zones/signal-dunes/heroes/courier.ts --room <that game's folder> --also <Sky Reach's folder, for the board>
//
// She has no model file: the game sews her from code when it starts, in the clothes that a new player wears. Her weapons
// stay behind. What the game's shader paints is baked into a picture by courier-look.ts.
import type { BufferAttribute, BufferGeometry, DataTexture, Group, Mesh, Scene, SkinnedMesh, Vector4 } from 'three';
import { type Bone, Matrix4, Object3D, Quaternion, Vector3 } from 'three';
import { fromAfar } from '@engine2/sdk/hero-far';
import { MOST_PAINTS, poseHero, skin, type HeroLevel } from '@engine2/sdk/hero';
import { beyond, blank, clipOf, joinSurfaces, lighter, loop, offBy, Recorder, soften, tallOf, tidy, usedPaints, writeWebp, type Hero, type HeroBone, type HeroClip, type HeroPaint, type HeroRecipe, type HeroSurface, type Joint, type Shot, type Watched } from '@engine2/sdk/hero-kit';
import { grids, lay, painters, type Piece, type Tube } from './courier-look.ts';
import { seen } from './courier-seen.ts';
import { BOARD_IMPORTS, boardBones, boardSurface, offPads, ride, type BoardRoom, type Riding } from '@engine2/sdk/hero-board';

interface Drive { speed: number; mode: string; modeT: number; vy: number; land: number; sprint: number; support?: Vector3; floorOffset?: number }
interface Animator { phase: number; time: number; idleSeed: number; idleScale: number; footL: Vector3; footR: Vector3; pitchL: number; pitchR: number; update(dt: number, d: Drive): void; solveLeg(side: 0 | 1, to: Vector3, pitch: number, bank: number): void }
interface Sheet { mesh: Mesh; cols: number; rows: number }
interface Rig { group: Group; body: { mesh: SkinnedMesh; bones: Record<string, Bone> }; anim: Animator; drive: Drive; cloak: Sheet; scarfA: Sheet; scarfB: Sheet; dress(dt: number, now: number, show: boolean): void }
interface Builder { pos: number[] }
interface Room {
  PlayerRig: new () => Rig;
  CourierCuff: new (forearm: Bone, finish: unknown) => { mesh: Mesh; update(dt: number): void };
  G: { scene: Scene; events: unknown };
  Events: new () => unknown;
  Scene: new () => Scene;
  U: { uWind: { value: Vector4 } };
  MeshBuilder: { prototype: { tube(rings: unknown[], o?: { radial?: number }): void; build(): BufferGeometry } };
  PARENT: Record<string, string | null>;
  makeNoiseTexture(size: number): DataTexture;
  hideGrain(): DataTexture;
  PLAYER_MOTOR_TUNING: { walkSpeed: number; runSpeed: number; sprintSpeed: number; jumpHeight: number; gravityUp: number };
}

const JOINTS: Record<string, Joint> = {
  hips: 'hips', spine: 'spine', chest: 'chest', neck: 'neck', head: 'head',
  armL: 'upper arm left', armR: 'upper arm right', foreL: 'forearm left', foreR: 'forearm right', handL: 'hand left', handR: 'hand right',
  thighL: 'thigh left', thighR: 'thigh right', shinL: 'shin left', shinR: 'shin right', footL: 'foot left', footR: 'foot right',
};
const FACE = /^(jaw|lid|iris|brow)/;
/** What hangs or curls in its own time, not in that of the stride. */
const HANGS = /^(cloak|scarf|drop|lock|tally|knuckle|middle|tip|thumb)/;
const CLOTH = /^(cloak|scarf)/;
/** Where the bones of a sheet of cloth sit: across, and down from the seam, which hangs on a bone of the body. */
const CLOAK = { across: [0.06, 0.35, 0.65, 0.94], down: [0.36, 0.68, 1] }, SCARF_A = { across: [0.5], down: [0.22, 0.46, 0.72, 1] }, SCARF_B = { across: [0.5], down: [0.3, 0.64, 1] };
/** The drawn sheets have so many rows and columns for each thread that the game reckons with. */
const FINER = 2;
/** Metres between the cloak and its lining. */
const THICK = 0.004;
const PICTURE = [1024, 1280] as const, TRIANGLES = [28_000, 8_000], BOARD_TRIANGLES = [6_000, 1_500];
/** For a crowd, as Rook has it. */
const FAR = { body: [1_600, 320], board: [300, 80], paints: [24, 4] } as const;
const SAMPLES = 32, ROUNDS = 4, SOFT = 2, RATE = 1 / 120;

/** Metal, roughness and light of its own, for each thing that the game's shader tells apart. */
const FINISH = [[0, 0.9, 0], [0, 0.62, 0], [0.9, 0.3, 0], [0, 0.62, 0], [0, 0.2, 0], [0, 0.24, 0]] as const;

const recipe: HeroRecipe<Room> = {
  name: 'Courier',
  imports: `
export { PlayerRig } from './src/entities/playerRig';
export { CourierCuff } from './src/render/courierCuff';
export { G } from './src/core/g';
export { Events } from './src/core/events';
export { Scene } from 'three';
export { U } from './src/render/atmosphere';
export { MeshBuilder, PARENT } from './src/entities/humanoidKit';
export { makeNoiseTexture } from './src/render/textures';
export { hideGrain } from './src/entities/garmentWear';
export { PLAYER_MOTOR_TUNING } from './src/entities/playerMotorTuning';`,
  also: BOARD_IMPORTS,

  async make(room, _folder, also): Promise<Hero> {
    const rides = also as BoardRoom, tubes = new Map<BufferGeometry, Tube[]>(), T = room.PLAYER_MOTOR_TUNING;
    // While it sews, note where each tube begins and ends.
    const sewn = new Map<Builder, Tube[]>(), { tube, build } = room.MeshBuilder.prototype;
    room.MeshBuilder.prototype.tube = function (this: Builder & { radialK: number }, rings, o = {}) {
      const first = this.pos.length / 3;
      tube.call(this, rings, o);
      const list = sewn.get(this) ?? [];
      list.push({ first, end: this.pos.length / 3, radial: Math.max(6, Math.round((o.radial ?? 12) * this.radialK)) });
      sewn.set(this, list);
    } as typeof tube;
    room.MeshBuilder.prototype.build = function (this: Builder) { const g = build.call(this); tubes.set(g, sewn.get(this) ?? []); return g; } as typeof build;

    room.G.scene = new room.Scene(); room.G.events = new room.Events();
    const rig = new room.PlayerRig(), { mesh, bones } = rig.body, d = rig.drive, front = new Object3D();
    const cuff = new room.CourierCuff(bones.foreL!, mesh.material);
    // The game's bodies look to -Z.
    front.add(rig.group); rig.group.rotation.y = Math.PI;
    // The gusts of an ordinary afternoon. Without a wind from the side, the scarf whips about while she stands.
    const wind = (side: number): void => { room.U.uWind.value.set(side, 0.45, 0, 0); };
    wind(-1);
    rig.anim.time = rig.anim.idleSeed = 0;
    d.support = new Vector3(0, 1, 0); d.floorOffset = 0;

    // ---- the bones
    const turned = (on: Object3D): Object3D => { const o = new Object3D(); o.rotation.y = Math.PI; on.add(o); return o; };
    const names = mesh.skeleton.bones.map((b) => b.name).filter((n) => n !== 'root');
    const watched: Watched[] = [...names.map((name): Watched => ({ name, joint: JOINTS[name], at: turned(bones[name]!), under: name === 'hips' ? undefined : room.PARENT[name]! })), { name: 'tally', at: turned(cuff.mesh), under: 'foreL' }];
    const sheets = ([['cloak', rig.cloak, CLOAK, 'hips'], ['scarf_a', rig.scarfA, SCARF_A, 'neck'], ['scarf_b', rig.scarfB, SCARF_B, 'neck']] as const).map(([name, sheet, at, under]) => {
      const nodes = at.down.flatMap((down) => at.across.map((across) => { const o = new Object3D(); o.matrixAutoUpdate = o.matrixWorldAutoUpdate = false; return { o, across, down }; })), first = watched.length;
      nodes.forEach(({ o }, i) => watched.push({ name: `${name}${i}`, at: o, under }));
      return { sheet, nodes, first, at, under, wide: (sheet.cols - 1) * FINER + 1, long: (sheet.rows - 1) * FINER + 1 };
    });
    /** Puts the bones of the cloth where the cloth is. */
    const follow = (): void => {
      const x = new Vector3(), y = new Vector3(), z = new Vector3(), p = new Vector3();
      for (const { sheet, nodes, wide, long } of sheets) {
        const at = sheet.mesh.geometry.getAttribute('position') as BufferAttribute, P = (out: Vector3, u: number, v: number): Vector3 => out.fromBufferAttribute(at, Math.max(0, Math.min(long - 1, v)) * wide + Math.max(0, Math.min(wide - 1, u)));
        for (const { o, across, down } of nodes) {
          const u = Math.round(across * (wide - 1)), v = Math.round(down * (long - 1));
          P(x, u + 2, v).sub(P(p, u - 2, v)); P(y, u, v - 2).sub(P(p, u, v + 2)).normalize();
          x.addScaledVector(y, -x.dot(y)).normalize(); z.crossVectors(x, y);
          o.matrixWorld.makeBasis(x, y, z).setPosition(P(p, u, v));
        }
      }
    };
    let now = 0, steps: Steps | undefined;
    /** Goes on for `dt` seconds while travelling at `ahead` and `up`. The animator can stay out of it. */
    const go = (dt: number, ahead = d.speed, up = 0, moves = true): void => {
      front.position.z += ahead * dt; front.position.y += up * dt; now += dt;
      d.modeT += dt;
      if (moves) rig.anim.update(dt, d);
      if (steps) stepRight(rig, steps);
      front.updateMatrixWorld(true);
      const speed = d.speed;
      d.speed = Math.max(speed, ahead);
      rig.dress(dt, now, true);
      d.speed = speed;
      cuff.update(dt);
    };
    const wait = (seconds: number, ahead?: number): void => { for (let i = Math.round(seconds / RATE); i > 0; i--) go(RATE, ahead); };

    // Settled, breathing out, with open eyes: this is the pose at rest.
    rig.anim.idleScale = 0;
    wait(4);
    const open = [bones.lidL!.scale.y, bones.lidR!.scale.y];
    const board = boardBones(rides, watched.length), recorder = new Recorder(front, watched), fixed = (b: HeroBone): Shot[number] => ({ move: b.move, turn: b.turn });
    /** The game shuts an eye by making it flat, which a clip can't. So it sinks behind the skin instead. */
    const blinks = <V>(then: () => V): V => {
      const lids = [bones.lidL!, bones.lidR!], was = lids.map((l) => ({ y: l.scale.y, z: l.position.z }));
      lids.forEach((l, i) => { l.position.z += 0.011 * Math.max(0, Math.min(1, (0.8 - was[i]!.y) / 0.7)); l.scale.y = open[i]!; });
      front.updateMatrixWorld(true);
      try { return then(); } finally { lids.forEach((l, i) => { l.scale.y = was[i]!.y; l.position.z = was[i]!.z; }); }
    };
    const take = (): Shot => { follow(); return [...blinks(() => recorder.take()), ...board.map(fixed)]; };
    front.updateMatrixWorld(true);
    follow();
    // The surface rests in the pose that it was sewn in, looking to +Z. What hangs on `under` was there in this place then.
    const back = front.matrixWorld.clone().invert(), sewnAt = new Map(mesh.skeleton.bones.map((b, i) => [b.name, mesh.skeleton.boneInverses[i]!.clone().invert()])), half = new Matrix4().makeRotationY(Math.PI);
    const bound = (name: string): Matrix4 => half.clone().multiply(sewnAt.get(name)!).multiply(half), sewnFrom = (under: string): Matrix4 => bound(under).multiply(watched.find((w) => w.name === under)!.at.matrixWorld.clone().invert());
    const cuffAt = bound('foreL').multiply(new Matrix4().makeTranslation(-cuff.mesh.position.x, cuff.mesh.position.y, -cuff.mesh.position.z));
    const rest = recorder.rest((b) => ((b.at.parent as Bone | null)?.isBone ? bound(b.name) : b.name === 'tally' ? cuffAt.clone() : sewnFrom(b.under!).multiply(b.at.matrixWorld)).invert());
    rest.push(...board);
    const boneAt = (name: string): number => { const i = rest.findIndex((b) => b.name === name); if (i < 0) throw new Error(`The courier has no bone ${name}`); return i; };

    // ---- the cloth, as it hangs now
    const cloths = sheets.map(({ sheet, first, at, under, wide, long }) => {
      const g = sheet.mesh.geometry, position = g.getAttribute('position') as BufferAttribute, normal = g.getAttribute('normal') as BufferAttribute, colour = g.getAttribute('color') as BufferAttribute, own = g.getAttribute('aRest') as BufferAttribute, uv = g.getAttribute('aSheet') as BufferAttribute;
      const n = position.count, s = blank(n), into = sewnFrom(under), p = new Vector3(), flat = new Float32Array(n * 2), holds = boneAt(under);
      for (let i = 0; i < n; i++) {
        s.position.set(p.fromBufferAttribute(position, i).applyMatrix4(into).toArray(), i * 3);
        s.normal.set(p.fromBufferAttribute(normal, i).transformDirection(into).toArray(), i * 3);
        s.finish.set(FINISH[0], i * 3);
        const u = (i % wide) / (wide - 1), v = Math.floor(i / wide) / (long - 1), between = (list: readonly number[], x: number): [number, number, number] => { const b = list.findIndex((y) => y >= x), hi = b < 0 ? list.length - 1 : b, lo = Math.max(0, b < 0 ? hi : hi - 1); return [lo, hi, hi === lo ? 0 : (x - list[lo]!) / (list[hi]! - list[lo]!)]; };
        const [a, b, side] = between(at.across, u), [c, e, down] = between([0, ...at.down], v), many = at.across.length;
        ([[c, a, (1 - down) * (1 - side)], [c, b, (1 - down) * side], [e, a, down * (1 - side)], [e, b, down * side]] as const).forEach(([row, col, w], k) => { s.bones[i * 4 + k] = w > 0 ? row === 0 ? holds : first + (row - 1) * many + col : 0; s.weights[i * 4 + k] = w; });
        flat.set([own.getX(i), own.getY(i)], i * 2);
      }
      const all = Uint32Array.from(g.index!.array), step = (k: number): Uint32Array => { const out: number[] = []; for (let v = 0; v + k < long; v += k) for (let u = 0; u + k < wide; u += k) { const o = v * wide + u; out.push(o, o + wide * k, o + k, o + k, o + wide * k, o + wide * k + k); } return Uint32Array.from(out); };
      const points = Array.from({ length: n }, (_, i) => ({ rest: [own.getX(i), own.getY(i), own.getZ(i)] as const, colour: [colour.getX(i), colour.getY(i), colour.getZ(i)] as const, kind: 0, sheet: [uv.getX(i), uv.getY(i)] as const }));
      return { surface: s, flat, all, half: step(FINER), points };
    });
    // The lining lies inside, and looks the other way.
    const lining = { ...cloths[0]!, surface: { ...cloths[0]!.surface, position: cloths[0]!.surface.position.map((v, i) => v - cloths[0]!.surface.normal[i]! * THICK), normal: cloths[0]!.surface.normal.map((v) => -v) } };
    const inside = (index: Uint32Array): Uint32Array => index.map((_, i) => index[i - (i % 3) + [0, 2, 1][i % 3]!]!);

    // ---- the movements
    const clips: HeroClip[] = [], add = (shape: Parameters<typeof clipOf>[0], shots: readonly Shot[]): void => { clips.push(clipOf(shape, shots, rest)); };
    const is = (what: RegExp): boolean[] => rest.map((b) => what.test(b.name)), isFace = is(FACE), isHung = is(HANGS), isCloth = is(CLOTH), hangs = (i: number): boolean => isHung[i]!, cloth = (i: number): boolean => isCloth[i]!;
    const calm = (shots: readonly Shot[]): Shot[] => shots.map((s) => s.map((b, i) => (isFace[i] ? fixed(rest[i]!) : b)));

    // Four breaths. Other, slower things run through them, so the end slides over into the beginning.
    rig.anim.idleScale = 1;
    wait(3);
    const breath = (2 * Math.PI) / 1.55, idle = { count: 224, over: 40, seconds: breath * 4 }, before: Shot[] = [], shots: Shot[] = [];
    for (let i = -idle.over; i < idle.count; i++) { (i < 0 ? before : shots).push(take()); for (let k = 0; k < 9; k++) go(idle.seconds / idle.count / 9); }
    add({ name: 'idle', drive: 'time', seconds: idle.seconds, speed: 0, from: 0 }, loop(shots, before));

    const body = bodySurface(mesh, tubes.get(mesh.geometry)!, (name) => boneAt(name)), tally = bodySurface(cuff.mesh, tubes.get(cuff.mesh.geometry)!, () => boneAt('tally'), cuffAt.clone().multiply(half));
    for (const [name, speed] of [['walk', 2], ['jog', 4.2], ['run', T.runSpeed], ['sprint', T.sprintSpeed]] as const) {
      d.speed = speed; d.sprint = name === 'sprint' ? 1 : 0;
      wind(-1);
      wait(3);
      // How long the game takes for a stride, and how far the foot on the ground goes back meanwhile. At a sprint that isn't
      // quite what the ground does there, and she would slide.
      const at = rig.anim.phase, dt0 = 1e-4;
      go(dt0);
      const seconds = dt0 / ((rig.anim.phase - at + 1) % 1), many = Math.ceil(seconds / SAMPLES / RATE), dt = seconds / SAMPLES / many;
      const { stride, leaves } = footWork(rig.anim, d, go, seconds);
      rig.anim.phase = 0;
      steps = trueSteps(rig, stride, leaves, seconds, go);
      const next = (): void => { for (let k = 0; k < many; k++) go(dt); };
      for (let i = Math.ceil(3 / seconds) * SAMPLES - 24; i > 0; i--) next();
      const before: Shot[] = [], shots: Shot[] = [];
      for (let i = -24; i < SAMPLES * ROUNDS; i++) { (i < 0 ? before : shots).push(take()); next(); }
      const off = blinks(() => offBy(mesh, front, body, rest, recorder.take().concat(board.map(fixed))));
      if (off > 0.001) throw new Error(`At a ${name} the recorded body is ${(off * 1000).toFixed(1)} mm away from the game's`);
      const even = soften(loop(calm(shots), before, hangs), cloth, SOFT, true);
      add({ name, drive: 'stride', seconds: stride / speed * ROUNDS, speed, from: 0, strides: ROUNDS, stride, feet: [0, 0.5, leaves, (leaves + 0.5) % 1] }, even);
    }

    steps = undefined;
    // Up, until it rises no more. The game has one jump, and a second one looks the same.
    d.speed = 0; d.sprint = 0;
    const AHEAD = 4, UP = Math.sqrt(2 * T.gravityUp * T.jumpHeight), rise = UP / T.gravityUp, ups = 24, up: Shot[] = [];
    wait(1.5, AHEAD);
    d.mode = 'air'; d.modeT = 0; d.vy = UP;
    for (let i = 0; i <= ups; i++) { up.push(take()); for (let k = 0; k < 4; k++) { d.vy = Math.max(0, UP * (1 - (i + (k + 1) / 4) / ups)); go(rise / ups / 4, AHEAD, d.vy); } }
    // Down: from the top to a full fall. Then only what hangs still moves.
    const falls = 48, drop = 16, DOWN = 12, fall: Shot[] = [], dt = 1.2 / falls;
    d.vy = 0;
    for (let i = 0; i < drop + falls; i++) { fall.push(take()); for (let k = 0; k < 4; k++) { d.vy = -DOWN * Math.min(1, (i + (k + 1) / 4) / drop); go(dt / 4, AHEAD, d.vy); } }
    const both = soften([...calm(up), ...calm(fall)], cloth, SOFT, false), still = both.slice(up.length), lead = still.slice(0, drop);
    add({ name: 'jump', drive: 'rise', seconds: rise, speed: UP }, both.slice(0, up.length));
    add({ name: 'fall', drive: 'fall', seconds: dt * (drop + falls), speed: DOWN, from: drop }, [...lead, ...loop(still.slice(drop), lead.slice(-14))]);

    // Landing goes on top of whatever else the body does, so nothing but the knees may move.
    d.mode = 'ground'; d.vy = 0; d.speed = 0; front.position.y = 0;
    rig.anim.idleScale = 0;
    wait(3, 0);
    const plain = take(), lands: Shot[] = [], beats = 24, long = 0.6;
    d.land = 16;
    for (let i = 0; i <= beats; i++) { lands.push(take()); for (let k = 0; k < 3; k++) go(long / beats / 3, 0); }
    const only = (s: readonly Shot[]): Shot[] => calm(s).map((shot) => shot.map((b, i) => (isHung[i] ? plain[i]! : b)));
    add({ name: 'land', drive: 'time', seconds: long, speed: 0, added: true }, beyond(only(lands), lands.map(() => only([plain])[0]!)));

    // On the board: Rook's stance on her bones, and her own cloth in the wind of the ride.
    const WIND = 13, stance = (how: Riding): Shot => { const s = ride(rides, rest, how, rest.map(fixed)), off = offPads(rides, rest, s); if (off > 0.002) throw new Error(`On the board a foot is ${(off * 1000).toFixed(0)} mm off its pad`); return s; };
    const flies = (how: Riding, count: number, over: number, seconds: number): { shots: Shot[]; before: Shot[] } => {
      const pose = stance(how), before: Shot[] = [], shots: Shot[] = [], steps = Math.ceil(seconds / count / RATE);
      bones.root!.position.set(0, 0, 0); bones.root!.quaternion.identity();
      // Half a turn round Y, there and back: the game's bones look the other way.
      names.forEach((name) => { const { move: m, turn: q } = pose[boneAt(name)]!; bones[name]!.position.set(-m.x, m.y, -m.z); bones[name]!.quaternion.set(-q.x, q.y, -q.z, q.w); });
      const next = (dt: number): void => go(dt, WIND, 0, false);
      for (let i = 0; i < 3 / RATE; i++) next(RATE);
      for (let i = -over; i < count; i++) { const s = take(); (i < 0 ? before : shots).push(pose.map((b, k) => (isHung[k] && (isCloth[k] || rest[k]!.name === 'tally') ? s[k]! : b))); for (let k = 0; k < steps; k++) next(seconds / count / steps); }
      return { shots, before };
    };
    const RIDE = 3.2, straight = flies({}, 128, 24, RIDE), rideOn = soften(loop(straight.shots, straight.before, hangs), cloth, SOFT, true);
    add({ name: 'ride', drive: 'time', seconds: RIDE, speed: 0, from: 0 }, rideOn);
    const middle = middleOf(straight.shots);
    for (const [name, how] of [['ride left', { bank: -1 }], ['ride right', { bank: 1 }], ['ride fast', { speed: 1 }], ['ride low', { low: 1 }]] as const) add({ name, drive: 'time', seconds: 1, speed: 0, added: true }, beyond([middleOf(flies(how, 64, 0, RIDE).shots)], [middle]));

    holdBack(clips, cloth);

    // ---- what is seen of her
    const lined = partLinings(body);
    if (!lined) throw new Error('The courier\'s coat has no lining any more');
    const clip = (name: string): HeroClip => clips.find((c) => c.name === name)!, at = (name: string, samples: readonly number[], more: readonly string[] = []): Matrix4[][] => samples.map((s) => poseHero({ bones: rest }, clip(name), s, more.map(clip)));
    const poses = [...at('idle', [0, 112]), ...at('walk', [0, 8, 16, 24]), ...at('run', [0, 6, 12, 18, 24, 30]), ...at('sprint', [2, 10, 18, 26]), ...at('jump', [4, 24]), ...at('fall', [8, 40]), ...at('ride', [0]), ...['ride left', 'ride right', 'ride fast', 'ride low'].flatMap((n) => at('ride', [40], [n]))];
    const linen = joinSurfaces([...cloths.map((c) => ({ surface: c.surface, index: c.all })), { surface: lining.surface, index: inside(lining.all) }]), skinned = joinSurfaces([body, tally]);
    const worn = joinSurfaces([skinned, linen]), shows = seen(worn.surface, worn.index, poses);

    // ---- its picture
    const paint = painters(room.makeNoiseTexture(256), room.hideGrain()), pieces: Piece[] = [], places: number[][] = [], keep: number[] = [], rings = new Set<number>(), own = joinSurfaces([body, tally]).surface;
    let corner = 0, triangle = 0;
    for (const part of [body, tally]) for (const g of part.pieces) {
      const left: number[] = [];
      for (let t = 0; t < g.corners.length; t += 3) if (shows[triangle + t / 3]) for (let k = 0; k < 3; k++) left.push(g.corners[t + k]!);
      triangle += g.corners.length / 3;
      // Only what is left of the piece gets a place.
      const used = [...new Set(left)], small = new Map(used.map((v, i) => [v, i])), points = used.map((v) => part.points[g.first + v]!);
      const kinds = points.map((q) => Math.round(q.kind)), shines = points.length > 0 && points[0]!.rest[1] > 1.55 && (kinds.includes(4) || kinds.every((k) => k === 2));
      for (const [k, v] of left.entries()) { if (shines && k % 3 === 0) rings.add(keep.length); keep.push(corner + v); }
      if (used.length) { pieces.push({ points, flat: Float32Array.from(used.flatMap((v) => [g.flat[v * 2]!, g.flat[v * 2 + 1]!])), corners: Uint32Array.from(left, (v) => small.get(v)!), fine: worth(points), paint: paint.body }); places.push(used.map((v) => corner + v)); }
      corner += g.from.length;
    }
    const linens = [cloths[0]!, cloths[1]!, cloths[2]!, lining];
    linens.forEach((c, i) => pieces.push({ points: c.points, flat: c.flat, corners: c.all, fine: [1.3, 0.8, 0.8, 0.35][i]!, paint: i === 0 ? paint.cloak : i === 3 ? paint.lining : paint.body }));
    const laid = lay(pieces, ...PICTURE);
    places.forEach((list, i) => list.forEach((v, k) => own.uv.set(laid.uv[i]!.subarray(k * 2, k * 2 + 2), v * 2)));
    linens.forEach((c, i) => { c.surface = { ...c.surface, uv: laid.uv[places.length + i]!, paint: new Uint8Array(c.surface.paint.length).fill(1) }; });
    const paints: HeroPaint[] = [{ name: 'courier', colour: [1, 1, 1] }, { name: 'cloth', colour: [1, 1, 1], cut: true }];

    // ---- lighter
    const plank = boardSurface(rides, watched.length, paints.length, laid.white), clothes = linens.map((c) => c.surface), blanks = new Uint32Array(), whole = joinSurfaces([{ surface: own, index: blanks }, ...clothes.map((surface) => ({ surface, index: blanks })), plank]), starts = clothes.reduce((list, s) => [...list, list.at(-1)! + s.paint.length], [own.paint.length]), levels: HeroLevel[] = [];
    for (const [i, most] of TRIANGLES.entries()) {
      // From near by the cloak has all its folds, and its lining the same ones, or it would come through.
      const sheets = linens.flatMap((c, k) => { const index = i === 0 ? c.all : c.half; return Array.from(k === 3 ? inside(index) : index, (v) => v + starts[k]!); });
      // What is round and right before one's eyes stays so: the goggles and the earrings.
      const fine = i === 0 ? keep.filter((_, k) => rings.has(k - (k % 3))) : [], rest3 = i === 0 ? keep.filter((_, k) => !rings.has(k - (k % 3))) : keep;
      const less = await lighter(own, Uint32Array.from(rest3), rest, most - (sheets.length + fine.length) / 3);
      levels.push({ index: Uint32Array.from([...less.index, ...fine, ...sheets]), error: less.error });
    }
    const boardFrom = starts.at(-1)!, look = (v: number): HeroPaint => plank.paints[plank.surface.paint[v]! - paints.length]!, hues = { ...plank.surface, uv: Float32Array.from({ length: plank.surface.uv.length }, (_, i) => Math.sqrt(look(i >> 1).colour[i & 1]!)) };
    const split = (cut: boolean): Uint32Array => plank.index.filter((_, i) => !!look(plank.index[i - (i % 3)]!).cut === cut), fins = split(true);
    for (const most of BOARD_TRIANGLES) {
      const less = await lighter(hues, split(false), rest, most - fins.length / 3);
      levels.push({ index: Uint32Array.from([...less.index, ...fins], (v) => v + boardFrom), error: less.error, board: true });
    }
    paints.push(...plank.paints);

    // ---- from afar
    const colours = { picture: laid.picture, paints, white: laid.white }, own1 = Math.min(FAR.paints[0], MOST_PAINTS - paints.length - FAR.paints[1]);
    // Nobody sees the lining from there, only its colour in the wrong places.
    const shown = levels[0]!.index.filter((_, i, all) => { const v = all[i - (i % 3)]!; return v < starts[3]! || v >= starts[4]!; });
    const wide = apart(whole.surface, rest), her = await fromAfar(wide.surface, shown, wide.bones, FAR.body, colours, paints.length, own1), its = await fromAfar(whole.surface, levels.find((l) => l.board)!.index, rest, FAR.board, colours, paints.length + her.paints.length, FAR.paints[1]);
    const more = [...her.levels.map((l) => ({ ...l, surface: wide.back(l.surface) })), ...its.levels], every = joinSurfaces([{ surface: whole.surface, index: blanks }, ...more]);
    let after = whole.surface.paint.length;
    const lightest = more.map((l, i) => { const index = l.index.map((v) => v + after); after += l.surface.paint.length; return { index, error: l.error, ...(i >= her.levels.length ? { board: true } : {}) }; });
    const { surface, levels: light } = tidy(every.surface, [...levels.filter((l) => !l.board), ...lightest.filter((l) => !l.board), ...levels.filter((l) => l.board), ...lightest.filter((l) => l.board)]);
    paints.push(...her.paints, ...its.paints);

    return { name: recipe.name, tall: tallOf(body.surface, rest), bones: rest, paints: usedPaints(surface, paints), surface, levels: light, clips, picture: writeWebp(laid.picture, 86) };
  },
};
export default recipe;

interface Sewn { surface: HeroSurface; index: Uint32Array; from: number[]; points: { rest: readonly [number, number, number]; colour: readonly [number, number, number]; kind: number }[]; pieces: { first: number; from: number[]; flat: Float32Array; corners: Uint32Array }[] }
/** A mesh of the game, taken apart into its pieces and looking to +Z. `into` places one that isn't skinned. */
function bodySurface(mesh: Mesh | SkinnedMesh, tubes: readonly Tube[], bone: (name: string) => number, into = new Matrix4().makeRotationY(Math.PI)): Sewn {
  const g = mesh.geometry, get = (name: string): BufferAttribute => g.getAttribute(name) as BufferAttribute, position = get('position'), normal = get('normal'), colour = get('color'), fin = get('aFin'), si = get('skinIndex'), sw = get('skinWeight'), bones = (mesh as SkinnedMesh).skeleton?.bones;
  const parts = grids(g, tubes), from = parts.flatMap((p) => p.from), s = blank(from.length), p = new Vector3(), index: number[] = [];
  let first = 0;
  const pieces = parts.map((part) => { const at = first; first += part.from.length; for (const v of part.corners) index.push(at + v); return { first: at, from: part.from, flat: part.flat, corners: part.corners }; });
  from.forEach((v, i) => {
    s.position.set(p.fromBufferAttribute(position, v).applyMatrix4(into).toArray(), i * 3);
    s.normal.set(p.fromBufferAttribute(normal, v).transformDirection(into).toArray(), i * 3);
    s.finish.set(FINISH[Math.round(fin.getX(v))]!, i * 3);
    if (!bones) { s.bones[i * 4] = bone(''); s.weights[i * 4] = 1; } else for (let k = 0; k < 4; k++) { const w = sw.getComponent(v, k); if (w > 0) { s.bones[i * 4 + k] = bone(bones[si.getComponent(v, k)]!.name); s.weights[i * 4 + k] = w; } }
  });
  return { surface: s, index: Uint32Array.from(index), from, pieces, points: from.map((v) => ({ rest: [position.getX(v), position.getY(v), position.getZ(v)], colour: [colour.getX(v), colour.getY(v), colour.getZ(v)], kind: fin.getX(v) })) };
}

/** The game sews a lining close behind its cloth and shows each from one side only. Here everything has two sides, and with fewer
 *  triangles the one would come through the other. So a lining, a piece just like the one before it but turned round, goes further in. */
function partLinings({ surface: { position, normal }, pieces }: Sewn): number {
  const p = new Vector3(), q = new Vector3(), n = new Vector3(), m = new Vector3();
  return pieces.filter((piece, i) => {
    const cloth = pieces[i - 1];
    if (!cloth || cloth.from.length !== piece.from.length) return false;
    const low = Math.min(...piece.from), lower = Math.min(...cloth.from), twin = new Map(cloth.from.map((v, k) => [v - lower, cloth.first + k]));
    let away = 0, turned = 0;
    piece.from.forEach((v, k) => { const t = twin.get(v - low) ?? cloth.first, o = piece.first + k; away += p.fromArray(position, o * 3).distanceTo(q.fromArray(position, t * 3)); turned += n.fromArray(normal, o * 3).dot(m.fromArray(normal, t * 3)); });
    if (away / piece.from.length > 0.008 || turned / piece.from.length > -0.8) return false;
    piece.from.forEach((_, k) => { const o = (piece.first + k) * 3; p.fromArray(position, o).addScaledVector(n.fromArray(normal, o), 0.004).toArray(position, o); });
    return true;
  }).length;
}

/** How fine a piece is painted: one looks at the eyes first, then at the face, and least at what lies in the dark. */
function worth(points: Sewn['points']): number {
  const kinds = points.map((p) => Math.round(p.kind)), most = (k: number): boolean => kinds.filter((x) => x === k).length > kinds.length / 2, light = Math.max(...points.map((p) => Math.max(...p.colour)));
  return most(5) ? 3 : most(3) && points[0]!.rest[1] > 1.55 ? 1.8 : light < 0.05 ? 0.6 : 1;
}

/** Metres in a stride by the foot that stands, and when it leaves the ground, in parts of a stride. */
function footWork(anim: Animator, d: Drive, go: (dt: number) => void, seconds: number): { stride: number; leaves: number } {
  const FINE = 512, z: number[] = [];
  // Up to the start of a stride.
  while (anim.phase > 1e-6 && anim.phase < 1 - 1e-6) go(Math.min((1 - anim.phase) * seconds, RATE));
  anim.phase = 0;
  for (let i = 0; i < FINE; i++) { go(seconds / FINE); z.push(anim.footL.z); }
  const last = z.indexOf(Math.max(...z)), a = Math.round(last * 0.3), b = Math.round(last * 0.7);
  if (d.speed > 0 && last < 8) throw new Error('A foot never stands');
  return { stride: (z[b]! - z[a]!) / ((b - a) / FINE), leaves: (last + 1) / FINE };
}

/** The same body with its arms and legs held out. At rest her hands hang at her coat, and from afar they would grow onto it. */
function apart(surface: HeroSurface, rest: readonly HeroBone[]): { surface: HeroSurface; bones: HeroBone[]; back(s: HeroSurface): HeroSurface } {
  const out: Partial<Record<Joint, number>> = { 'upper arm left': 0.9, 'upper arm right': -0.9, 'thigh left': 0.12, 'thigh right': -0.12 };
  const moves = poseHero({ bones: rest.map((b) => ({ ...b, turn: new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), (b.joint && out[b.joint]) ?? 0).multiply(b.turn) })) }), still = poseHero({ bones: [...rest] });
  const by = moves.map((m, i) => m.clone().multiply(still[i]!.clone().invert())), held = { ...surface, ...skin(surface, by) };
  return {
    surface: held,
    bones: rest.map((b, i) => ({ ...b, inverse: b.inverse.clone().multiply(by[i]!.clone().invert()) })),
    back(s) {
      const position = new Float32Array(s.position.length), normal = new Float32Array(s.normal.length), p = new Vector3();
      for (let i = 0; i < s.paint.length; i++) {
        const sum = new Array<number>(16).fill(0);
        for (let k = 0; k < 4; k++) by[s.bones[i * 4 + k]!]!.elements.forEach((v, m) => { sum[m]! += v * s.weights[i * 4 + k]!; });
        const m = new Matrix4().fromArray(sum).invert();
        position.set(p.fromArray(s.position, i * 3).applyMatrix4(m).toArray(), i * 3);
        normal.set(p.fromArray(s.normal, i * 3).transformDirection(m).toArray(), i * 3);
      }
      return { ...s, position, normal };
    },
  };
}

/** Two clips may hold a bone of the cloth half a turn apart. Whoever goes from one to the other would then flip it over in one
 *  picture. So none turns further than this from the middle of all it does. */
const FURTHEST = (35 * Math.PI) / 180;
function holdBack(clips: readonly HeroClip[], which: (bone: number) => boolean): void {
  const turns = clips.filter((c) => !c.added).flatMap((c) => c.tracks.flatMap((t) => (t.turn && which(t.bone) ? [{ bone: t.bone, turn: t.turn }] : [])));
  for (const bone of new Set(turns.map((t) => t.bone))) {
    const own = turns.filter((t) => t.bone === bone), all = own.flatMap(({ turn }) => Array.from({ length: turn.length / 4 }, (_, i) => ({ move: new Vector3(), turn: new Quaternion().fromArray(turn, i * 4) })));
    const middle = middleOf(all.map((s) => [s]))[0]!.turn;
    for (const { turn } of own) for (let i = 0; i < turn.length; i += 4) {
      const q = new Quaternion().fromArray(turn, i), far = middle.angleTo(q);
      if (far > FURTHEST) q.copy(middle.clone().slerp(q, FURTHEST / far));
      if (i && q.dot(new Quaternion().fromArray(turn, i - 4)) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      q.toArray(turn, i);
    }
  }
}

/** The pose in the middle of all of them. */
function middleOf(shots: readonly Shot[]): Shot {
  return shots[0]!.map((first, i) => {
    const move = new Vector3(), sum = [0, 0, 0, 0];
    for (const s of shots) { const { move: m, turn: q } = s[i]!, side = q.dot(first.turn) < 0 ? -1 : 1; move.add(m); q.toArray().forEach((v, k) => { sum[k]! += v * side; }); }
    return { move: move.divideScalar(shots.length), turn: new Quaternion().fromArray(sum).normalize() };
  });
}

/** Where to put each foot instead, in metres up and ahead, for so many moments of a stride. */
type Steps = readonly [readonly Shift[], readonly Shift[]];
interface Shift { up: number; ahead: number }
const MOMENTS = 128;

/** Puts the feet where `steps` says, with the game's own legs. */
function stepRight({ anim, body: { bones } }: Rig, steps: Steps): void {
  const level = new Vector3(0, 1, 0).applyQuaternion(bones.root!.quaternion.clone().invert());
  for (const side of [0, 1] as const) {
    const at = ((anim.phase + side / 2) % 1) * MOMENTS, i = Math.floor(at) % MOMENTS, a = steps[side][i]!, b = steps[side][(i + 1) % MOMENTS]!, part = at - Math.floor(at), to = (side ? anim.footR : anim.footL).clone();
    to.y += a.up + (b.up - a.up) * part; to.z -= a.ahead + (b.ahead - a.ahead) * part;
    anim.solveLeg(side, to, (side ? anim.pitchR : anim.pitchL) + Math.atan2(level.z, level.y), -Math.asin(level.x));
  }
}
/** The game leads the ankle evenly over the ground. But she rolls over her toes, so the toes would slide back and float. This
 *  looks at what the soles do and keeps the part that touches in its place. */
function trueSteps(rig: Rig, stride: number, leaves: number, seconds: number, go: (dt: number) => void): Steps {
  const { mesh, bones } = rig.body, g = mesh.geometry, position = g.getAttribute('position') as BufferAttribute, si = g.getAttribute('skinIndex') as BufferAttribute, sw = g.getAttribute('skinWeight') as BufferAttribute, p = new Vector3();
  const soles = ['footL', 'footR'].map((name) => { const bone = mesh.skeleton.bones.indexOf(bones[name]!), all: Vector3[] = []; for (let i = 0; i < position.count; i++) if (si.getX(i) === bone && sw.getX(i) > 0.9 && position.getY(i) < 0.035) all.push(p.fromBufferAttribute(position, i).clone().applyMatrix4(mesh.skeleton.boneInverses[bone]!)); return { bone: bones[name]!, all }; });
  const steps = [0, 1].map(() => Array.from({ length: MOMENTS }, (): Shift => ({ up: 0, ahead: 0 }))) as [Shift[], Shift[]], stands = Math.floor(leaves * MOMENTS), ease = (a: number, b: number, u: number): number => a + (b - a) * u * u * (3 - 2 * u);
  let worst = 0;
  for (let round = 0; round < 5; round++) {
    // One stride, moment by moment, as it is now.
    const seen = soles.map(() => [] as Vector3[][]);
    for (let i = 0; i < MOMENTS; i++) {
      rig.anim.phase = i / MOMENTS;
      stepRight(rig, steps); rig.group.updateMatrixWorld(true);
      const front = rig.group.matrixWorld.clone().invert();
      soles.forEach(({ bone, all }, side) => { const m = front.clone().multiply(bone.matrixWorld); seen[side]![(i + side * MOMENTS / 2) % MOMENTS] = all.map((v) => v.clone().applyMatrix4(m)); });
      go(seconds / MOMENTS);
    }
    worst = 0;
    seen.forEach((at, side) => {
      let slid = 0;
      const now = at.slice(0, stands + 1).map((sole, i) => {
        const low = Math.min(...sole.map((v) => v.y)), touch = sole.map((_, k) => k).filter((k) => sole[k]!.y < low + 0.004);
        // The game's bodies look to -Z: what goes to +Z goes back.
        if (i) slid += touch.reduce((sum, k) => sum + stride / MOMENTS - (sole[k]!.z - at[i - 1]![k]!.z), 0) / touch.length;
        worst = Math.max(worst, Math.abs(low), Math.abs(slid));
        return { up: -low, ahead: -slid };
      });
      const own = steps[side]!;
      now.forEach((s, i) => { own[i]!.up += s.up; own[i]!.ahead += s.ahead; });
      const [first, last] = [own[0]!, own[stands]!];
      for (let i = stands + 1; i < MOMENTS; i++) { const u = (i - stands) / (MOMENTS - stands); own[i] = { up: ease(last.up, first.up, u), ahead: ease(last.ahead, first.ahead, u) }; }
    });
  }
  if (worst > 0.01) throw new Error(`A foot is ${(worst * 1000).toFixed(0)} mm off the ground it stands on`);
  return steps;
}
