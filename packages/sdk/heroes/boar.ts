// The riding boar of Mossgate, a mount for every hero: `out/heroes/boar.wshero`. He stands, walks, trots, gallops,
// charges, leaps, falls and lands, and has the horse's five bones that say where a rider sits, treads and holds on.
//
//   node packages/sdk/src/cli.ts hero boar --room <Mossgate's folder>
//
// The game makes his body and his movements in code. Nothing here comes from anybody else. Trunk, head, ears and tail
// move as they do there. The game's legs are stiff and swing over the ground, so his steps are made here: each leg
// gets a knee and a foot, and a trotter stays where it comes down.
import type { Bone, BufferGeometry, Group, SkinnedMesh } from 'three';
import { Color, Matrix4, Object3D, Quaternion, Vector3 } from 'three';
import { beyond, blank, clipOf, joinSurfaces, lighter, loop, offBy, Recorder, tallOf, tidy, usedPaints, writeWebp, type Hero, type HeroBone, type HeroClip, type HeroPaint, type HeroRecipe, type HeroSurface, type Shot, type Watched } from '../src/hero-kit.ts';
import type { HeroLevel } from '../src/hero.ts';
import type { Pixels } from '../src/png.ts';
import { furPaint, type Brush } from './boar-paint.ts';
import { layFlat, mix, smooth, type Cloth } from '../src/hero-cloth.ts';
import { SEATS } from './horse.ts';

interface Boar { group: Group; rig: { mesh: SkinnedMesh; bones: Bone[] }; anim: { time: number; phase: number; speed: number; air: number; vy: number }; update(dt: number): void }
interface Room extends Brush { Boar: new (saddled: boolean, seed: number) => Boar }

const SIZE = 1024, WHITE = 20, SAMPLES = 64;
/** Body (trotters are left whole up to the third) and ink of each level, and metres that the ink stands off: the game's own grows with the distance. */
const LEVELS = [[9000, 9000, 0.011], [1700, 1200, 0.017], [900, 500, 0.028], [600, 0, 0]] as const;
const INKED = 0x2b2118, GLOWS = 0.6;
/** So many of its corners come right after the bare boar's: five bands of the blanket. */
const BLANKET = 130;
/** The game's own: turns of a leg for each metre, how fast its pose follows, his leap, and what pulls him down. */
const TURNS = 2.3, FOLLOWS = 16, LEAP = 10.8, PULL = [24, 31] as const, DOWN = 9;
/** At this time of the game's clock his ears are still, and his tail is in the middle. */
const CALM = (4 * Math.PI) / 7;

/** Legs in the game's order. Bones of each, from the top; the last is what a trotter hangs on. */
const LEGS = [['fl', 'chest', 'fore left', 1, 0.34], ['fr', 'chest', 'fore right', -1, 0.34], ['bl', 'hips', 'hind left', 1, -0.46], ['br', 'hips', 'hind right', -1, -0.46]] as const;
const APART = 0.25, HIP = 0.7, KNEE = 0.27, ANKLE = 0.085, TOE = 0.12;
/** `feet`: when each comes down, as a part of the stride; `down`: for how long; `lift`: metres. */
const GAITS = [
  { name: 'walk', speed: 2, stride: 1.15, down: 0.62, lift: 0.04, feet: [0, 0.5, 0.68, 0.18] },
  { name: 'trot', speed: 5.5, stride: 1.9, down: 0.4, lift: 0.065, feet: [0, 0.5, 0.5, 0] },
  { name: 'gallop', speed: 12.5, stride: 3.2, down: 0.26, lift: 0.09, feet: [0, 0.086, 0.642, 0.723] },
  { name: 'charge', speed: 16.5, stride: 3.9, down: 0.215, lift: 0.1, feet: [0, 0.086, 0.642, 0.723] },
] as const;
/** The rider: on the saddle, feet on his flanks, hands in the mane. The game has neither stirrups nor reins. */
const SEAT = [0, 1.32, -0.09] as const, TREAD = [0.5, 0.72, 0.16] as const, HOLD = [0.09, 1.39, 0.3] as const;

interface Foot { toe: Vector3; pitch: number }

const recipe: HeroRecipe<Room> = {
  name: 'Boar',
  imports: `
export { Boar } from './src/art/mounts';
export { vnoise } from './src/core/math';`,

  async make(room): Promise<Hero> {
    const model = new room.Boar(true, 3), mesh = model.rig.mesh, g = mesh.geometry as BufferGeometry, get = (name: string) => g.getAttribute(name), position = get('position'), count = position.count, si = get('skinIndex'), sw = get('skinWeight');
    model.group.updateMatrixWorld(true);
    const trunk = model.rig.bones.slice(0, 6).map((b) => ({ name: b.name, under: (b.parent as Bone).isBone ? b.parent!.name : undefined, at: new Vector3().setFromMatrixPosition(b.matrixWorld) }));
    // The shoulders come through the blanket there. It lies a little wider here.
    const bare = new room.Boar(false, 3).rig.mesh.geometry.getAttribute('position').count, isCloth = (v: number): boolean => v >= bare && v < bare + BLANKET;
    for (let v = bare; v < bare + BLANKET; v++) { const wider = mix(1.02, 1.075, smooth(0, 0.17, position.getZ(v))); position.setXY(v, position.getX(v) * wider, 0.802 + (position.getY(v) - 0.802) * wider); }
    let under = Infinity;
    for (let v = 0; v < count; v++) under = Math.min(under, position.getY(v));

    // ---- the bones: none is turned at rest
    const knees = LEGS.map(([, , , side, z]) => new Vector3(APART * side, KNEE, z + (z < 0 ? -0.05 : 0.02))), hips = LEGS.map(([, , , side, z]) => new Vector3(APART * side, HIP, z)), ankles = LEGS.map(([, , , side, z]) => new Vector3(APART * side, ANKLE, z + 0.01));
    const places: { name: string; under?: string | undefined; at: Vector3 }[] = [...trunk, ...LEGS.flatMap(([leg, on, foot], i) => [{ name: leg, under: on, at: hips[i]! }, { name: `${leg} low`, under: leg, at: knees[i]! }, { name: foot, under: `${leg} low`, at: ankles[i]! }]),
      ...SEATS.map((name, i) => { const s = i % 2 ? 1 : -1; return { name, under: i > 2 ? 'chest' : 'hips', at: i ? new Vector3((i > 2 ? HOLD : TREAD)[0] * s, (i > 2 ? HOLD : TREAD)[1], (i > 2 ? HOLD : TREAD)[2]) : new Vector3(...SEAT) }; })];
    const names = places.map((p) => p.name), bone = (name: string): number => names.indexOf(name), at0 = (name: string): Vector3 => places[bone(name)]!.at, away = (p: Vector3): Matrix4 => new Matrix4().makeTranslation(-p.x, -p.y, -p.z);
    interface One { boar: Boar; root: Object3D; own: Object3D[]; recorder: Recorder }
    const appear = (): One => {
      const boar = new room.Boar(true, 3), root = new Object3D(), own = places.map((p) => { const o = new Object3D(); o.matrixAutoUpdate = false; o.matrixWorldAutoUpdate = false; o.matrixWorld.makeTranslation(p.at.x, p.at.y, p.at.z); return o; });
      root.add(boar.group); boar.anim.time = CALM;
      return { boar, root, own, recorder: new Recorder(root, places.map((p, i): Watched => ({ name: p.name, ...(p.under ? { under: p.under } : {}), at: own[i]! }))) };
    };
    const rest: HeroBone[] = appear().recorder.rest((b) => away(at0(b.name)));

    // ---- the skin: the game's, but its legs bend at the knee and over the trotter
    const hung = Array.from({ length: count }, (_, v): [number, number][] => {
      const y = position.getY(v), leg = LEGS[si.getX(v) - 6];
      if (!leg) return [0, 1, 2, 3].map((k): [number, number] => [si.getComponent(v, k), sw.getComponent(v, k)]).filter(([, w]) => w > 1e-3);
      const [top, on, foot] = leg;
      return y > 0.4 ? [[bone(on), 0.65], [bone(top), 0.35]] : y > 0.2 ? [[bone(top), 0.5], [bone(`${top} low`), 0.5]] : [[bone(foot), 1]];
    });
    const weigh = (s: HeroSurface, i: number, v: number): void => hung[v]!.forEach(([b, w], k) => { s.bones[i * 4 + k] = b; s.weights[i * 4 + k] = w; });
    const { index: cloth, corner, uv, picture, glows } = laidOut(mesh, room), body = blank(corner.length), normal = get('normal'), swell = get('aSmooth'), white = [WHITE / 2 / SIZE, WHITE / 2 / SIZE] as const;
    body.uv.set(uv);
    corner.forEach((v, i) => { body.position.set([position.getX(v), position.getY(v), position.getZ(v)], i * 3); body.normal.set(new Vector3().fromBufferAttribute(normal, v).normalize().toArray(), i * 3); body.finish.set([0, 0.95, glows(v) ? GLOWS : 0], i * 3); body.paint[i] = isCloth(v) ? 2 : 0; weigh(body, i, v); });
    // The ink: one closed skin a little further out, turned inside out.
    const known = new Map<string, number>(), first: number[] = [], to = Array.from({ length: count }, (_, v) => {
      const key = [0, 1, 2].map((k) => Math.round(position.getComponent(v, k) * 2e4)).join() + hung[v]!.map(([b, w]) => `${b}:${w.toFixed(2)}`).join();
      let n = known.get(key);
      if (n === undefined) { known.set(key, n = first.length); first.push(v); }
      return n;
    }), hull: number[] = [];
    for (let t = 0; t < g.index!.count; t += 3) { const [p, q, r] = [0, 1, 2].map((k) => to[g.index!.getX(t + k)]!) as [number, number, number]; if (p !== q && q !== r && r !== p) hull.push(p, r, q); }
    const ink = (wide: number): HeroSurface => {
      const s = blank(first.length), out = new Vector3();
      first.forEach((v, i) => { out.fromBufferAttribute(swell, v).normalize(); s.position.set([position.getX(v) + out.x * wide, Math.max(position.getY(v) + out.y * wide, under), position.getZ(v) + out.z * wide], i * 3); s.normal.set([-out.x, -out.y, -out.z], i * 3); s.uv.set(white, i * 2); s.finish.set([0, 1, 0], i * 3); s.paint[i] = 1; weigh(s, i, v); });
      return s;
    };
    const parts: { surface: HeroSurface; index: Uint32Array }[] = [{ surface: body, index: new Uint32Array() }], levels: HeroLevel[] = [];
    let next = body.paint.length;
    const isTrotter = (_: number, i: number): boolean => { const t = i - (i % 3); return [0, 1, 2].every((k) => position.getY(corner[cloth[t + k]!]!) < 0.2); }, trotter = [...cloth].filter(isTrotter), others = cloth.filter((v, i) => !isTrotter(v, i));
    for (const [i, [most, lines, wide]] of LEVELS.entries()) {
      const whole = i > 0 && i < 3 ? trotter : [], less = await lighter(body, whole.length ? others : cloth, rest, most, i > 0), drawn = ink(wide), round = lines ? (await lighter(drawn, Uint32Array.from(hull), rest, lines, i > 0)).index : new Uint32Array(), by = next;
      if (lines) { parts.push({ surface: drawn, index: round }); next += first.length; }
      levels.push({ index: Uint32Array.from([...less.index, ...whole, ...round.map((v) => v + by)]), error: less.error });
    }
    const dark = new Color(INKED), paints: HeroPaint[] = [{ name: 'boar', colour: [1, 1, 1] }, { name: 'ink', colour: [dark.r, dark.g, dark.b], outline: true }, { name: 'blanket', colour: [1, 1, 1], cut: true }], { surface, levels: light } = tidy(joinSurfaces(parts).surface, levels);

    // ---- how he stands
    const X = new Vector3(1, 0, 0), ONE = new Vector3(1, 1, 1), DOWNHILL = new Vector3(0, ANKLE, -TOE);
    const home = LEGS.map((_, i): Foot => ({ toe: ankles[i]!.clone().sub(DOWNHILL), pitch: 0 }));
    /** Puts all bones where the game has the trunk now, `lower` metres down, and the feet there. Without feet the legs are the game's too. */
    const follow = (one: One, feet: readonly Foot[] | undefined, lower = 0): void => {
      one.root.updateMatrixWorld(true);
      const drop = new Matrix4().makeTranslation(0, -under - lower, 0), has = one.boar.rig.bones.map((b) => drop.clone().multiply(b.matrixWorld)), moved = has.map((m, i) => m.clone().multiply(away(i < 6 ? trunk[i]!.at : new Vector3(APART * LEGS[i - 6]![3], 0.52, LEGS[i - 6]![4])))), set = (name: string, m: Matrix4): void => { one.own[bone(name)]!.matrixWorld.copy(m); };
      trunk.forEach((b, i) => set(b.name, has[i]!));
      LEGS.forEach(([leg, on, foot], i) => {
        if (!feet) { for (const name of [leg, `${leg} low`, foot]) set(name, moved[i + 6]!.clone().multiply(away(at0(name).clone().negate()))); return; }
        const f = feet[i]!, turn = new Quaternion().setFromAxisAngle(X, f.pitch), hip = hips[i]!.clone().applyMatrix4(moved[bone(on)]!), ankle = DOWNHILL.clone().applyQuaternion(turn).add(f.toe), upper = hips[i]!.distanceTo(knees[i]!), low = knees[i]!.distanceTo(ankles[i]!), way = ankle.clone().sub(hip);
        ankle.y -= under; way.y -= under;
        // Where the leg is too short, its top comes down inside the trunk.
        const far = Math.min(way.length(), (upper + low) * 0.997);
        way.normalize(); hip.copy(ankle).addScaledVector(way, -far);
        const along = (upper * upper - low * low + far * far) / (2 * far), out = new Vector3(0, 0, i < 2 ? 1 : -1).addScaledVector(way, -(i < 2 ? way.z : -way.z)).normalize(), knee = hip.clone().addScaledVector(way, along).addScaledVector(out, Math.sqrt(Math.max(0, upper * upper - along * along)));
        const from = (a: Vector3, b: Vector3, p: Vector3, q: Vector3): Quaternion => new Quaternion().setFromUnitVectors(b.clone().sub(a).normalize(), q.clone().sub(p).normalize());
        set(leg, new Matrix4().compose(hip, from(hips[i]!, knees[i]!, hip, knee), ONE)); set(`${leg} low`, new Matrix4().compose(knee, from(knees[i]!, ankles[i]!, knee, ankle), ONE)); set(foot, new Matrix4().compose(ankle, turn, ONE));
      });
      // The saddle lies between both halves of the back. The mane is on the front one.
      const half = [moved[0]!, moved[1]!].map((m) => new Quaternion().setFromRotationMatrix(m)) as [Quaternion, Quaternion], level = half[0].clone().slerp(half[1], 0.5);
      for (const [i, name] of SEATS.entries()) { const p = at0(name), a = p.clone().applyMatrix4(moved[0]!), b = p.clone().applyMatrix4(moved[1]!); set(name, i > 2 ? new Matrix4().compose(b, half[1], ONE) : new Matrix4().compose(a.lerp(b, 0.5), level, ONE)); }
    };
    /** Where a foot is at this part of its own stride, which begins as it comes down. */
    const step = (gait: (typeof GAITS)[number], i: number, part: number): Foot => {
      const t = ((part % 1) + 1) % 1, long = gait.stride * gait.down, middle = home[i]!.toe, toe = middle.clone(), rolls = 0.5;
      if (t < gait.down) { const u = t / gait.down; toe.z += long * (0.5 - u); return { toe, pitch: rolls * smooth(0.6, 1, u) ** 1.5 }; }
      // It leaves the ground, and comes back to it, as fast as the ground goes by.
      const u = (t - gait.down) / (1 - gait.down), goes = gait.stride * (1 - gait.down), off = smooth(0, 0.2, u), on = smooth(0.84, 1, u), path = long * (u * u * (3 - 2 * u) - 0.5);
      toe.z += mix(mix(-long / 2 - goes * u, path, off), long / 2 + goes * (1 - u), on); toe.y += gait.lift * Math.sin(Math.PI * u ** 0.9);
      return { toe, pitch: (rolls + 0.35 * Math.sin(Math.PI * Math.min(1, u * 1.6))) * (1 - smooth(0.3, 0.85, u)) };
    };

    // ---- the movements
    let worst = 0;
    const same = { surface: body, from: corner }, ribs = trunkOnly(same, hung), clips: HeroClip[] = [], add = (shape: Parameters<typeof clipOf>[0], shots: readonly Shot[]): void => { clips.push(clipOf(shape, shots, rest)); };
    const shoot = (one: One, feet: readonly Foot[] | undefined, lower = 0, look = false): Shot => { follow(one, feet, lower); const shot = one.recorder.take(); if (look) { one.boar.group.position.y = -under; worst = Math.max(worst, offBy(one.boar.rig.mesh, one.root, ribs, rest, shot)); one.boar.group.position.y = 0; } return shot; };

    {
      // In this time his tail, his breath and his head come round nearly together.
      const seconds = 15.26, count = 256, blend = 24, one = appear(), shots: Shot[] = [], dt = seconds / count / 4;
      for (let i = 0; i < 240; i++) one.boar.update(1 / 60);
      for (let i = 0; i < count + blend; i++) { for (let k = 0; k < 4; k++) one.boar.update(dt); shots.push(shoot(one, home, 0, i % 48 === 0)); }
      add({ name: 'idle', drive: 'time', seconds, speed: 0, from: 0 }, loop(shots.slice(blend), shots.slice(0, blend)));
    }

    for (const gait of GAITS) {
      const one = appear(), a = one.boar.anim, seconds = gait.stride / gait.speed, fine = 8, dt = seconds / SAMPLES / fine, shots: Shot[] = [], late = Math.atan((2 * Math.PI) / seconds / FOLLOWS);
      a.speed = gait.speed;
      for (let i = -Math.ceil(1.5 / seconds) * SAMPLES * fine; i <= SAMPLES * fine; i++) {
        const part = i / SAMPLES / fine, own = Math.PI + late + 2 * Math.PI * (part - gait.down / 2);
        // The game's own leg is in the middle of its step here, and its tail wags once in a stride.
        a.phase = own - gait.speed * dt * TURNS; a.time = CALM + 0.2 * Math.sin(own) - dt;
        one.boar.update(dt);
        if (i >= 0 && i < SAMPLES * fine && i % fine === 0) shots.push(shoot(one, gait.feet.map((from, k) => step(gait, k, part - from)), 0, i % (fine * 8) === 0));
      }
      const up = (k: 0 | 1): number => (gait.feet[k] + gait.down) % 1;
      add({ name: gait.name, drive: 'stride', seconds, speed: gait.speed, from: 0, strides: 1, stride: gait.stride, feet: [gait.feet[0], gait.feet[1], up(0), up(1)] }, shots);
      console.log(`  ${gait.name}: a stride of ${gait.stride.toFixed(2)} m in ${seconds.toFixed(3)} s`);
    }

    // The game's leap out of a gallop, up until it rises no more, and down.
    {
      const one = appear(), a = one.boar.anim, dt = 1 / 240, ups = 16, falls = 20, jump: Shot[] = [], fall: Shot[] = [], top = LEAP / PULL[0], low = DOWN / PULL[1];
      a.speed = GAITS[2].speed;
      for (let i = 0; i < 480; i++) { a.time = CALM; a.phase = 2 * Math.PI; one.boar.update(dt); }
      const air = (seconds: number, at: number): void => { for (let k = 0; k < 8; k++) { a.time = CALM; a.phase = 2 * Math.PI - a.speed * (seconds / 8) * TURNS; a.air += (1 - a.air) * (1 - Math.exp((-10 * seconds) / 8)); a.vy = at < top ? LEAP - PULL[0] * at : -PULL[1] * (at - top); one.boar.update(seconds / 8); } };
      for (let i = 0; i <= ups; i++) { if (i) air(top / ups, (top * i) / ups); jump.push(shoot(one, undefined, 0, i % 4 === 0)); }
      for (let i = 0; i <= falls; i++) { if (i) air(low / falls, top + (low * i) / falls); fall.push(shoot(one, undefined, 0, i % 4 === 0)); }
      add({ name: 'jump', drive: 'rise', seconds: top, speed: LEAP }, jump);
      add({ name: 'fall', drive: 'fall', seconds: low, speed: DOWN, from: falls }, fall);
    }

    // Landing goes on top of what he does: the back sinks over the legs.
    {
      const beats = 18, lasts = 0.45, sink = (deep: number): Shot[] => { const one = appear(); for (let i = 0; i < 120; i++) { one.boar.anim.time = CALM; one.boar.update(1 / 60); } return Array.from({ length: beats + 1 }, (_, i) => { const u = i / beats; return shoot(one, home, 0.17 * deep * Math.sin(Math.PI * Math.sqrt(u)) * (1 - u)); }); };
      add({ name: 'land', drive: 'time', seconds: lasts, speed: 0, added: true }, beyond(sink(1), sink(0)));
    }

    console.log(`  ${rest.length} bones; the trunk is ${(worst * 1000).toFixed(1)} mm from the game's at most; ${light.map((l) => l.index.length / 3).join(', ')} triangles; the lowest place at rest is ${(under * 1000).toFixed(1)} mm`);
    if (worst > 0.002) throw new Error('That is too far');
    return { name: recipe.name, tall: tallOf(surface, rest), bones: rest, paints: usedPaints(surface, paints), surface, levels: light, clips, picture: writeWebp(picture, 90) };
  },
};
export default recipe;

/** Without the legs, which don't move as the game's do. */
function trunkOnly(all: { surface: HeroSurface; from: number[] }, hung: readonly [number, number][][]): { surface: HeroSurface; from: number[] } {
  const keep = all.from.flatMap((v, i) => (all.surface.paint[i] === 0 && hung[v]!.every(([b]) => b < 6) && all.surface.position[i * 3 + 1]! > 0.4 && !(Math.abs(Math.abs(all.surface.position[i * 3]!) - APART) < 0.14 && all.surface.position[i * 3 + 1]! < 0.6) ? [i] : [])), s = blank(keep.length);
  keep.forEach((o, i) => { for (const [k, wide] of [['position', 3], ['normal', 3], ['uv', 2], ['bones', 4], ['weights', 4], ['finish', 3], ['paint', 1]] as const) s[k].set(all.surface[k].subarray(o * wide, (o + 1) * wide), i * wide); });
  return { surface: s, from: keep.map((o) => all.from[o]!) };
}

/** The game's body cut into flat pieces and painted. `corner`: the game's for each of ours. */
function laidOut(mesh: SkinnedMesh, brush: Brush): { index: Uint32Array; corner: number[]; uv: Float32Array; picture: Pixels; glows: (v: number) => boolean } {
  const g = mesh.geometry as BufferGeometry, get = (name: string) => g.getAttribute(name), index = Uint32Array.from(g.index!.array), position = get('position'), normal = get('normal'), colour = get('color'), count = index.length / 3, by = furPaint(brush);
  /** The game's shader: a colour above 1.2 shines by itself, and nothing is drawn on it. */
  const hot = (v: number): number => Math.max(colour.getX(v), colour.getY(v), colour.getZ(v)), glows = (v: number): boolean => hot(v) > 1.2;
  const picture: Pixels = { data: new Uint8Array(SIZE * SIZE * 4).fill(255), width: SIZE, height: SIZE };
  const paint = (t: number, part: readonly [number, number, number]): readonly [number, number, number] => {
    const three = [0, 1, 2].map((k) => index[t * 3 + k]!), sum = (a: typeof position, k: number): number => three.reduce((s, v, i) => s + a.getComponent(v, k) * part[i]!, 0), c = [sum(colour, 0), sum(colour, 1), sum(colour, 2)] as [number, number, number], most = Math.max(...c);
    if (most > 1.2) return [c[0] / most, c[1] / most, c[2] / most];
    const k = by([sum(position, 0), sum(position, 1), sum(position, 2)], [sum(normal, 0), sum(normal, 1), sum(normal, 2)]);
    return [c[0] * k, c[1] * k, c[2] * k];
  };
  const cloth: Cloth = { position: position.array, index, flat: new Float32Array(position.count * 2), sort: new Uint8Array(count), sorts: [{ fine: -1, box: true, paint }] }, laid = layFlat(cloth, picture, [[0, 0, WHITE, WHITE]]);
  console.log(`  ${count} triangles in ${laid.pieces} pieces, ${laid.fine.toFixed(0)} pixels a metre`);
  return { index: laid.index, corner: laid.from, uv: laid.uv, picture, glows };
}
