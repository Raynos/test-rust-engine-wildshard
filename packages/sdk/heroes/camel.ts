// The riding camel of Signal Dunes, a mount for every hero: `out/heroes/camel.wshero`. It stands, walks, paces at two
// speeds, gallops, jumps, falls and lands, and has the horse's five bones that say where a rider sits, treads and holds on.
//
//   node packages/sdk/src/cli.ts hero camel --room <Signal Dunes' folder>
//
// The game makes its body, its tack and its steps in code. Nothing here comes from anybody else.
import type { BufferGeometry, SkinnedMesh } from 'three';
import { Matrix4, Object3D, Vector3 } from 'three';
import { beyond, blank, clipOf, joinSurfaces, lighter, loop, offBy, Recorder, tallOf, tidy, usedPaints, writeWebp, type Hero, type HeroClip, type HeroPaint, type HeroRecipe, type HeroSurface, type Shot, type Watched } from '../src/hero-kit.ts';
import type { HeroLevel } from '../src/hero.ts';
import type { Pixels } from '../src/png.ts';
import { camelPaint, FINISH, type Noise } from './camel-paint.ts';
import { layFlat, type Cloth } from '../src/hero-cloth.ts';
import { SEATS } from './horse.ts';

interface Pad { x: number; y: number; z: number; contact: boolean; pitch: number; roll: number; yaw: number; lift: number }
interface Steps { phase: number; run: number; pads: Pad[]; advance(dt: number, how: object, ground: object, size: number, strides: object): void }
interface Pose { speed: number; action: string; actionT: number; steps?: object | undefined; power: number; mounted?: boolean; pitch: number; bank: number }
interface Camel { root: Object3D; body: Object3D; mesh: SkinnedMesh; bones: Object3D[]; pose: Pose; model: { points: Record<string, [number, [number, number, number]]> }; update(dt: number): void }
interface Room {
  makeCamel(how: object): Camel;
  Hoofbeats: new () => Steps;
  QB: Record<string, number>;
  CAMEL_TUNING: { walkSpeed: number; roadTrot: number; trotSpeed: number; gallopSpeed: number; jumpVel: number; gravity: number };
  makeNoiseTexture(size: number): { image: { data: Uint8Array } };
  hash(n: number): number;
}

/** The player's own camel, Patience. */
const SEED = 7001;
const SIZE = 1024;
/** The corner of the picture that stays white, for what has a colour of its own. */
const WHITE = 20;
const SAMPLES = 40, CROWD = 700;
/** In the game's own place, where it looks along -Z: the tread of a stirrup, where the reins leave the horn, and where a hand holds them. */
const TREAD = [0.405, 1.392, -0.19] as const, HORN = [0.028, 2.14, -0.472] as const, HOLD = [0.075, 2.3, -0.27] as const;
/** The game counts a leap in parts of so many seconds, and in a long fall the legs wait here. */
const LEAP = 0.9, WAITS = 0.7, DOWN = 9;
const LEATHER = [0.0685, 0.0284, 0.013] as const;
const ground = { heightAt: (): number => 0 }, turned = new Matrix4().makeRotationY(Math.PI);

const recipe: HeroRecipe<Room> = {
  name: 'Camel',
  imports: `
export { makeCamel } from './src/render/creatures/camel';
export { Hoofbeats } from './src/mounts/hoofbeats';
export { QB } from './src/render/creatures/quad';
export { CAMEL_TUNING } from './src/mounts/camel';
export { makeNoiseTexture } from './src/render/textures';
export { hash } from './src/render/creatures/beastKit';`,

  async make(room): Promise<Hero> {
    const T = room.CAMEL_TUNING, size = 0.97 + 0.06 * room.hash(SEED * 5.3), make1 = (): Camel => room.makeCamel({ seed: SEED, saddled: true, scale: 1 / size });
    const model = make1(), many = model.bones.length, names = model.bones.map((b, i) => Object.entries(room.QB).find(([, v]) => v === i)?.[0] ?? (b.name || `bone ${i}`));
    const parents = model.bones.map((b) => model.bones.indexOf(b.parent!)), trunk = room.QB['body']!, back = model.mesh.skeleton.boneInverses.map((m) => new Matrix4().fromArray(m.elements));
    const watch = (camel: Camel, extra: Object3D[]): Watched[] => [...camel.bones.map((at, i) => ({ name: names[i]!, ...(parents[i]! >= 0 ? { under: names[parents[i]!]! } : {}), at })), ...SEATS.map((name, i) => ({ name, under: names[trunk]!, at: extra[i]! }))];
    /** One camel that looks along +Z. */
    const appear = () => {
      const camel = make1(), root = new Object3D(), extra = SEATS.map(() => { const p = new Object3D(); p.matrixAutoUpdate = false; p.matrixWorldAutoUpdate = false; return p; });
      camel.root.rotation.y = Math.PI; root.add(camel.root); camel.pose.mounted = true;
      return { camel, root, extra, steps: new room.Hoofbeats(), recorder: new Recorder(root, watch(camel, extra)), way: 0 };
    };
    type One = ReturnType<typeof appear>;
    // Saddle, stirrups and reins lie on the back and move with it, as the game holds its own rider.
    const crown = new Vector3().fromArray(model.model.points['saddle']![1]).applyMatrix4(back[trunk]!.clone().invert());
    const places = [crown, ...[-1, 1].map((s) => new Vector3(TREAD[0] * s, TREAD[1], TREAD[2])), ...[-1, 1].map((s) => new Vector3(HOLD[0] * s, HOLD[1], HOLD[2]))];
    const follow = (one: One): void => { one.root.updateMatrixWorld(true); const at = one.camel.bones[trunk]!.matrixWorld.clone().multiply(back[trunk]!); one.extra.forEach((e, i) => { e.matrixWorld.copy(at).multiply(new Matrix4().makeTranslation(places[i]!)).multiply(turned); }); };
    const calm = appear();
    follow(calm);
    const rest = calm.recorder.rest((b) => { const i = names.indexOf(b.name); return i >= 0 ? back[i]!.clone().multiply(turned) : b.at.matrixWorld.clone().invert(); });

    // ---- the skin
    const noise: Noise = { data: room.makeNoiseTexture(256).image.data, size: 256 }, { index: cloth, corner, uv, picture } = laidOut(model.mesh, noise, room.QB['head']!);
    const paints: HeroPaint[] = [{ name: 'camel', colour: [1, 1, 1] }, { name: 'reins', colour: LEATHER }], own = skinOf(model.mesh, corner, uv), near = joinSurfaces([{ surface: own, index: cloth }, strands(trunk)]);
    const levels: HeroLevel[] = [{ index: near.index, error: 0 }, await lighter(near.surface, near.index, rest, 5000, true), await lighter(near.surface, near.index, rest, 1100, true), await lighter(near.surface, near.index, rest, CROWD, true)];
    const { surface, levels: light } = tidy(near.surface, levels);

    // ---- the movements
    let worst = 0;
    const same = { surface: own, from: corner }, clips: HeroClip[] = [], add = (shape: Parameters<typeof clipOf>[0], shots: readonly Shot[]): void => { clips.push(clipOf(shape, shots, rest)); };
    const shoot = (one: One, look = false): Shot => { follow(one); const shot = one.recorder.take(); if (look) worst = Math.max(worst, offBy(one.camel.mesh, one.root, same, rest, shot)); return shot; };
    /** A moment on flat ground at this speed. `sinks`: metres that the back goes down over standing feet. */
    const go = (one: One, dt: number, speed: number, sinks = 0): void => {
      one.way -= speed * dt;
      one.steps.advance(dt, { pos: { x: 0, y: 0, z: one.way }, yaw: 0, yawRate: 0, moveYaw: 0, speed, external: false }, ground, 1, T);
      const p = one.camel.pose;
      p.speed = speed; p.action = 'idle'; p.actionT = 0; p.power = 0;
      p.steps = { phase: one.steps.phase, run: one.steps.run, pads: one.steps.pads.map((q) => ({ ...q, y: q.y + sinks })) };
      one.camel.update(dt);
      one.camel.root.position.y = -sinks;
    };

    {
      const seconds = 14.76, count = 288, blend = 24, one = appear(), shots: Shot[] = [], dt = seconds / count / 4;
      for (let i = 0; i < 400; i++) go(one, dt, 0);
      for (let i = 0; i < count + blend; i++) { for (let k = 0; k < 4; k++) go(one, dt, 0); shots.push(shoot(one, i % 48 === 0)); }
      add({ name: 'idle', drive: 'time', seconds, speed: 0, from: 0 }, loop(shots.slice(blend), shots.slice(0, blend)));
    }

    for (const [name, speed] of [['walk', T.walkSpeed], ['pace', T.roadTrot], ['fast pace', T.trotSpeed], ['gallop', T.gallopSpeed]] as const) {
      const one = appear(), fine = 8, blend = 10, shots: Shot[] = [], feet = new Array<number>(8).fill(0);
      for (let i = 0; i < 2400; i++) go(one, 1 / 240, speed);
      const was = one.steps.phase;
      go(one, 1e-3, speed);
      const seconds = 1e-3 / ((one.steps.phase - was + 1) % 1), dt = seconds / SAMPLES / fine;
      // On to the beginning of a stride, and then two of them. The first one's end is what the second one's end goes over into.
      go(one, (1 - one.steps.phase) * seconds, speed);
      let down = one.steps.pads.map((p) => p.contact);
      for (let i = 1; i <= SAMPLES * 2 * fine; i++) {
        go(one, dt, speed);
        one.steps.pads.forEach((p, k) => { if (p.contact !== down[k]) feet[p.contact ? k : k + 4] = (i / fine / SAMPLES) % 1; });
        down = one.steps.pads.map((p) => p.contact);
        if (i % fine === 0) shots.push(shoot(one, i % (fine * 8) === 0));
      }
      add({ name, drive: 'stride', seconds, speed, from: 0, strides: 1, stride: speed * seconds, feet: [feet[0]!, feet[1]!, feet[4]!, feet[5]!] }, loop(shots.slice(SAMPLES - 1, SAMPLES * 2 - 1), shots.slice(SAMPLES - 1 - blend, SAMPLES - 1)));
      console.log(`  ${name}: a stride of ${(speed * seconds).toFixed(2)} m in ${seconds.toFixed(3)} s, feet down at ${feet.slice(0, 4).map((v) => v.toFixed(2)).join(' ')}`);
    }

    // Off the ground out of a fast pace, as the game's own leap goes, up until it rises no more, and down.
    {
      const one = appear(), dt = 1 / 240, jump: Shot[] = [], fall: Shot[] = [], ups = 16, falls = 20, p = one.camel.pose, top = T.jumpVel / T.gravity, low = DOWN / T.gravity;
      for (let i = 0; i < 1200 || one.steps.phase > 0.02; i++) go(one, dt, T.trotSpeed);
      p.steps = undefined;
      const air = (seconds: number, at: number): void => { for (let k = 0; k < 4; k++) { p.speed = T.trotSpeed; p.action = 'leap'; p.actionT = Math.min(WAITS, at / LEAP); one.camel.update(seconds / 4); } };
      for (let i = 0; i <= ups; i++) { if (i) air(top / ups, (top * i) / ups); jump.push(shoot(one)); }
      for (let i = 0; i <= falls; i++) { if (i) air(low / falls, top + (low * i) / falls); fall.push(shoot(one)); }
      add({ name: 'jump', drive: 'rise', seconds: top, speed: T.jumpVel }, jump);
      add({ name: 'fall', drive: 'fall', seconds: low, speed: DOWN, from: falls }, fall);
    }

    // Landing goes on top of what it does: the back sinks over the legs.
    {
      const beats = 20, lasts = 0.55, sink = (deep: number): Shot[] => {
        const one = appear(), shots: Shot[] = [];
        for (let i = 0; i < 200; i++) go(one, 1 / 60, 0);
        for (let i = 0; i <= beats; i++) { const u = i / beats; go(one, lasts / beats, 0, 0.2 * deep * Math.sin(Math.PI * Math.sqrt(u)) * (1 - u)); shots.push(shoot(one)); }
        return shots;
      };
      add({ name: 'land', drive: 'time', seconds: lasts, speed: 0, added: true }, beyond(sink(1), sink(0)));
    }

    console.log(`  ${many} bones and five for the rider; the recorded body is ${(worst * 1000).toFixed(1)} mm from the game's at most; ${light.map((l) => l.index.length / 3).join(', ')} triangles; Patience is ${size.toFixed(3)} of this size`);
    if (worst > 0.003) throw new Error('That is too far');
    return { name: recipe.name, tall: tallOf(near.surface, rest), bones: rest, paints: usedPaints(surface, paints), surface, levels: light, clips, picture: writeWebp(picture, 90) };
  },
};
export default recipe;

/** The game's body cut into flat pieces and painted. `corner`: the game's for each of ours. */
function laidOut(mesh: SkinnedMesh, noise: Noise, head: number): { index: Uint32Array; corner: number[]; uv: Float32Array; picture: Pixels } {
  const g = mesh.geometry as BufferGeometry, get = (name: string) => g.getAttribute(name), index = Uint32Array.from(g.index!.array), position = Float32Array.from(get('position').array), n = position.length / 3, count = index.length / 3, si = get('skinIndex'), colour = get('color'), finish = get('finish'), weft = get('weft');
  const picture: Pixels = { data: new Uint8Array(SIZE * SIZE * 4).fill(255), width: SIZE, height: SIZE }, by = camelPaint(noise), c = [0, 0, 0], at = [0, 0, 0], across = [0, 0];
  const paint = (t: number, part: readonly [number, number, number]): readonly [number, number, number] => {
    const three = [0, 1, 2].map((k) => index[t * 3 + k]!), sum = (f: (v: number) => number): number => three.reduce((s, v, k) => s + f(v) * part[k]!, 0);
    for (let k = 0; k < 3; k++) { c[k] = sum((v) => colour.getComponent(v, k)); at[k] = sum((v) => position[v * 3 + k]!); }
    for (let k = 0; k < 2; k++) across[k] = sum((v) => weft.getComponent(v, k));
    by(c, Math.round(finish.getX(three[0]!)), across, at[0]!, at[1]!, at[2]!);
    return [c[0]!, c[1]!, c[2]!];
  };
  const cloth: Cloth = { position, index, flat: new Float32Array(n * 2), sort: Uint8Array.from({ length: count }, (_, t) => (si.getX(index[t * 3]!) === head ? 1 : 0)), sorts: [{ fine: -1, box: true, paint }, { fine: -1.7, box: true, paint }] };
  const laid = layFlat(cloth, picture, [[0, 0, WHITE, WHITE]]);
  console.log(`  ${count} triangles in ${laid.pieces} pieces, ${laid.fine.toFixed(0)} pixels a metre`);
  return { index: laid.index, corner: laid.from, uv: laid.uv, picture };
}

/** The game's body as a surface, looking along +Z. */
function skinOf(mesh: SkinnedMesh, corner: readonly number[], uv: Float32Array): HeroSurface {
  const g = mesh.geometry as BufferGeometry, get = (name: string) => g.getAttribute(name), position = get('position'), normal = get('normal'), si = get('skinIndex'), sw = get('skinWeight'), finish = get('finish'), s = blank(corner.length);
  s.uv.set(uv);
  corner.forEach((v, i) => {
    s.position.set([-position.getX(v), position.getY(v), -position.getZ(v)], i * 3);
    s.normal.set(new Vector3(-normal.getX(v), normal.getY(v), -normal.getZ(v)).normalize().toArray(), i * 3);
    s.finish.set([...FINISH[Math.round(finish.getX(v))]!, 0], i * 3);
    const all = [0, 1, 2, 3].reduce((sum, k) => sum + sw.getComponent(v, k), 0);
    for (let k = 0; k < 4; k++) { const w = sw.getComponent(v, k); if (w > 0) { s.bones[i * 4 + k] = si.getComponent(v, k); s.weights[i * 4 + k] = w / all; } }
  });
  return s;
}

/** The loose ends of the reins, from the horn to where a hand holds them. In the game they go to wherever the hands are. */
function strands(bone: number): { surface: HeroSurface; index: Uint32Array } {
  const long = 8, round = 6, s = blank(2 * (long + 1) * round), index: number[] = [];
  [-1, 1].forEach((side, k) => {
    const a = new Vector3(-HORN[0] * side, HORN[1], -HORN[2]), b = new Vector3(-HOLD[0] * side, HOLD[1], -HOLD[2]), way = b.clone().sub(a).normalize(), out = new Vector3(0, 1, 0).cross(way).normalize(), up = way.clone().cross(out);
    for (let i = 0; i <= long; i++) for (let j = 0; j < round; j++) {
      const v = (k * (long + 1) + i) * round + j, t = i / long, u = (j / round) * 2 * Math.PI, p = a.clone().lerp(b, t);
      p.y -= 4 * t * (1 - t) * 0.025;
      s.position.set(p.addScaledVector(out, 0.008 * Math.cos(u)).addScaledVector(up, 0.012 * Math.sin(u)).toArray(), v * 3);
      s.normal.set(out.clone().multiplyScalar(Math.cos(u)).addScaledVector(up, Math.sin(u)).toArray(), v * 3);
      s.uv.set([WHITE / 2 / SIZE, WHITE / 2 / SIZE], v * 2);
      s.finish.set([...FINISH[1]!, 0], v * 3);
      s.bones[v * 4] = bone; s.weights[v * 4] = 1; s.paint[v] = 1;
      if (i) { const w = v - j + ((j + 1) % round); index.push(v - round, w - round, v, w - round, w, v); }
    }
  });
  return { surface: s, index: Uint32Array.from(index) };
}
