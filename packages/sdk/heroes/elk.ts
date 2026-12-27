// The canopy elk of Pine Hollow, a mount for every hero: `out/heroes/elk.wshero`. He stands, walks, trots, canters,
// gallops, leaps, falls and lands, and has the horse's five bones that say where a rider sits, treads and holds on.
//
//   node packages/sdk/src/cli.ts hero elk --room <Pine Hollow's folder>
//
// The game makes his body and his movements in code. Nothing here comes from anybody else. Trunk, neck, head and tail
// move as they do there. The game's hooves slide, and it knows no leap, so his steps and his leap are made here.
import type { Bone, BufferGeometry, SkinnedMesh } from 'three';
import { Matrix4, Object3D, Quaternion, Vector3 } from 'three';
import { beyond, blank, clipOf, joinSurfaces, lighter, loop, offBy, Recorder, tallOf, tidy, usedPaints, writeWebp, type Hero, type HeroBone, type HeroClip, type HeroPaint, type HeroRecipe, type HeroSurface, type Shot, type Watched } from '../src/hero-kit.ts';
import type { HeroLevel } from '../src/hero.ts';
import type { Pixels } from '../src/png.ts';
import { clamp, layFlat, mix, root, smooth, type Cloth } from '../src/hero-cloth.ts';
import { groomed } from './elk-paint.ts';
import { SEATS } from './horse.ts';

interface Pose { gait: number; pace: number; state: string; t: number; dur: number; atk: string; time: number; hit: number; phase: number; aggro: boolean; dying: number }
interface Elk { mesh: SkinnedMesh; pose(p: Pose): void }
interface Room { buildMount(kind: 'elk'): Elk }

const SIZE = 1024, SAMPLES = 64;
/** Triangles of each level. The last ones have one plain colour a triangle: `PLAIN` pixels of the picture hold them, `CELL` a side for each. */
const LEVELS = [12000, 3200] as const, FAR = [1500, 600] as const, PLAIN = [128, 64] as const, CELL = 8;
/** The first of the game's bones are his trunk. Then come three for each leg. */
const TRUNK = 12;
/** Legs in the game's order: what each hangs on, its hoof here, its side, and its joints at rest as height and place ahead: shoulder or hip, elbow or stifle, knee or hock, fetlock. */
const FORE = [[1.17, 0.4914], [0.8424, 0.4212], [0.4446, 0.4505], [0.14, 0.455]] as const, HIND = [[1.2402, -0.585], [0.8658, -0.4212], [0.5382, -0.702], [0.14, -0.6638]] as const;
const LEGS = [['fl', 'chest', 'fore left', 0.1697, FORE], ['fr', 'chest', 'fore right', -0.1697, FORE], ['rl', 'hips', 'hind left', 0.1764, HIND], ['rr', 'hips', 'hind right', -0.1764, HIND]] as const;
/** From the fetlock to the tip of the hoof, on the ground. */
const TOE = new Vector3(0, -0.14, 0.075);
/** The walk, trot and gallop of the game, and one between. `pace`: the game's own word for it; `bounds`: how much of the gallop's rocking it has, as there; `high`: when in the stride his back is highest;
 *  `feet`: when each hoof comes down, as a part of the stride; `down`: for how long; `lift` and `low`: metres that a hoof goes up and his back down. */
const GAITS = [
  { name: 'walk', speed: 2.1, stride: 1.65, pace: 0.26, bounds: 0, high: 0.3, down: 0.62, lift: 0.09, low: 0.015, feet: [0, 0.5, 0.72, 0.22] },
  { name: 'trot', speed: 5.1, stride: 2.6, pace: 0.55, bounds: 0, high: 0.46, down: 0.4, lift: 0.17, low: 0.02, feet: [0, 0.5, 0.5, 0] },
  { name: 'canter', speed: 7.3, stride: 3.5, pace: 1, bounds: 0.675, high: 0.52, down: 0.29, lift: 0.2, low: 0.03, feet: [0.92, 0.09, 0.62, 0.86] },
  { name: 'gallop', speed: 9.5, stride: 4.4, pace: 1, bounds: 1, high: 0.5, down: 0.235, lift: 0.24, low: 0.04, feet: [0, 0.1, 0.64, 0.74] },
] as const;
/** The rider: on the leather, feet in the irons, hands at the reins' end. The irons hang so much higher and further ahead than in the game, where a hero has to stand in them. */
const SEAT = [0, 1.553, 0.07] as const, SHORTER = 0.26, AHEAD = 0.06, TREAD = [0.338, 0.628 + SHORTER, 0.14 + AHEAD] as const, HOLD = [0.05, 1.67, 0.36] as const;
/** Metres a second off the ground, down at the end, and what pulls on him. */
const LEAP = 9.4, DOWN = 9, PULL = 22;
/** Where the tips of his hooves are in the air, from a trunk at rest: height, place ahead, and how far the hoof is folded back. As he leaves the ground, at the top, and coming down. */
const AIR = { fore: [[0.42, 0.68, 1.5], [0.5, 0.7, 1.7], [0.16, 0.84, 0.1]], hind: [[0.27, -0.97, 1], [0.36, -0.98, 1.6], [0.26, -0.72, 0.9]] } as const;
/** And how his trunk, neck and head lean then. */
const LEANS = [[-0.3, 0.12, 0.1], [0, 0.16, 0.05], [0.2, -0.1, -0.06]] as const;

interface Foot { toe: Vector3; pitch: number }
type Three = [number, number, number];

const recipe: HeroRecipe<Room> = {
  name: 'Elk',
  imports: `export { buildMount } from './src/world/beasts';`,

  async make(room): Promise<Hero> {
    const model = room.buildMount('elk').mesh, g = model.geometry as BufferGeometry, get = (name: string) => g.getAttribute(name), position = get('position'), normal = get('normal'), count = position.count, si = get('skinIndex'), sw = get('skinWeight');
    model.updateMatrixWorld(true);
    const trunk = model.skeleton.bones.slice(0, TRUNK).map((b) => ({ name: b.name, under: (b.parent as Bone).isBone ? b.parent!.name : undefined, at: new Vector3().setFromMatrixPosition(b.matrixWorld) }));
    const parts = pieces(model), moved = shorten(model, parts);
    shoulders(model);
    let under = Infinity;
    for (let v = 0; v < count; v++) under = Math.min(under, position.getY(v));

    // ---- the bones: none is turned at rest
    const joints = LEGS.map(([, , , x, line]) => line.map(([y, z]) => new Vector3(x, y, z)) as [Vector3, Vector3, Vector3, Vector3]);
    const places: { name: string; under?: string | undefined; at: Vector3 }[] = [...trunk, ...LEGS.flatMap(([leg, on, hoof], i) => [on, `${leg} upper`, `${leg} fore`, `${leg} low`].map((above, k) => ({ name: k < 3 ? `${leg} ${['upper', 'fore', 'low'][k]!}` : hoof, under: above, at: joints[i]![k]! }))),
      ...SEATS.map((name, i) => { const s = i % 2 ? 1 : -1, [x, y, z] = i > 2 ? HOLD : TREAD; return { name, under: 'spine', at: i ? new Vector3(x * s, y, z) : new Vector3(...SEAT) }; })];
    const names = places.map((p) => p.name), bone = (name: string): number => names.indexOf(name), at0 = (name: string): Vector3 => places[bone(name)]!.at, away = (p: Vector3): Matrix4 => new Matrix4().makeTranslation(-p.x, -p.y, -p.z);
    interface One { elk: Elk; by: Record<string, Bone>; root: Object3D; own: Object3D[]; recorder: Recorder }
    const appear = (): One => {
      const elk = room.buildMount('elk'), root = new Object3D(), own = places.map((p) => { const o = new Object3D(); o.matrixAutoUpdate = false; o.matrixWorldAutoUpdate = false; o.matrixWorld.makeTranslation(p.at.x, p.at.y, p.at.z); return o; });
      root.add(elk.mesh);
      return { elk, by: Object.fromEntries(elk.mesh.skeleton.bones.map((b) => [b.name, b])), root, own, recorder: new Recorder(root, places.map((p, i): Watched => ({ name: p.name, ...(p.under ? { under: p.under } : {}), at: own[i]! }))) };
    };
    const rest: HeroBone[] = appear().recorder.rest((b) => away(at0(b.name)));
    /** The game's pose at this moment. `gait`: radians of a stride. */
    const pose = ({ elk, by }: One, gait: number, pace: number, time = 0): void => {
      elk.pose({ gait, pace, state: pace ? 'wander' : 'idle', t: 0, dur: 1, atk: '', time, hit: 0, phase: 0, aggro: false, dying: 0 });
      // Its breath makes him wider. A hero's bones don't grow.
      by['spine']!.scale.set(1, 1, 1);
    };

    // ---- the skin: the game's, but its legs bend softly, also over the hoof, and their tops go with the trunk
    const hung = Array.from({ length: count }, (_, v): [number, number][] => {
      const own = [0, 1, 2, 3].map((k): [number, number] => [si.getComponent(v, k), sw.getComponent(v, k)]).filter(([, w]) => w > 1e-3), leg = LEGS[Math.floor((own[0]![0] - TRUNK) / 3)];
      if (!leg) return own;
      const [name, on, hoof, , line] = leg, y = position.getY(v), over = (k: number, wide: number): number => smooth(line[k]![0] - wide, line[k]![0] + wide, y), body = 0.6 * smooth(mix(line[1][0], line[0][0], 0.35), line[0][0] + 0.03, y), up = over(1, 0.08), knee = over(2, 0.05), fetlock = over(3, 0.03);
      return ([[on, body], [`${name} upper`, up - body], [`${name} fore`, knee - up], [`${name} low`, fetlock - knee], [hoof, 1 - fetlock]] as [string, number][]).filter(([, w]) => w > 1e-3).map(([n, w]) => [bone(n), w]);
    });
    if (hung.some((h) => h.length > 4)) throw new Error('A corner hangs on more than four bones');
    const { index: cloth, corner, uv, picture } = laidOut(model), body = blank(corner.length);
    body.uv.set(uv);
    corner.forEach((v, i) => {
      body.position.set([position.getX(v), position.getY(v), position.getZ(v)], i * 3); body.normal.set(new Vector3().fromBufferAttribute(normal, v).normalize().toArray(), i * 3); body.finish.set([0, 0.8, 0], i * 3); body.paint[i] = parts.open[v]!;
      hung[v]!.forEach(([b, w], k) => { body.bones[i * 4 + k] = b; body.weights[i * 4 + k] = w; });
    });
    const levels: HeroLevel[] = [], all = [{ surface: body, index: new Uint32Array() }];
    for (const most of LEVELS) levels.push(await lighter(body, cloth, rest, most));
    const plain = new Plain(picture);
    let next = body.paint.length;
    for (const most of FAR) {
      const far = await plainly(model, body, corner, rest, most, plain);
      levels.push({ index: far.index.map((v) => v + next), error: Math.max(far.error, levels.at(-1)!.error * 1.5) });
      all.push({ surface: far.surface, index: new Uint32Array() }); next += far.surface.paint.length;
    }
    const paints: HeroPaint[] = [{ name: 'elk', colour: [1, 1, 1] }, { name: 'tack', colour: [1, 1, 1], cut: true }], { surface, levels: light } = tidy(joinSurfaces(all).surface, levels);

    // ---- how he stands
    const X = new Vector3(1, 0, 0), ONE = new Vector3(1, 1, 1), home = joints.map(([, , , f]): Foot => ({ toe: f.clone().add(TOE), pitch: 0 }));
    let short = 0;
    /** Puts all bones where the game has the trunk now, `lower` metres down, and the hooves there. In the air (`flies`) the hooves are told from the trunk. */
    const follow = (one: One, feet: readonly Foot[], lower = 0, flies = false): void => {
      one.root.updateMatrixWorld(true);
      const drop = new Matrix4().makeTranslation(0, -under - lower, 0), has = one.elk.mesh.skeleton.bones.slice(0, TRUNK).map((b) => drop.clone().multiply(b.matrixWorld)), set = (name: string, m: Matrix4): void => { one.own[bone(name)]!.matrixWorld.copy(m); }, goes = (name: string): Matrix4 => { const i = trunk.findIndex((b) => b.name === name); return has[i]!.clone().multiply(away(trunk[i]!.at)); };
      trunk.forEach((b, i) => set(b.name, has[i]!));
      for (const name of SEATS) { const p = at0(name); set(name, goes('spine').multiply(new Matrix4().makeTranslation(p.x, p.y, p.z))); }
      LEGS.forEach(([leg, on, hoof], i) => {
        const [s0, e0, k0, f0] = joints[i]!, f = feet[i]!, by = goes(on), fore = i < 2, turn = new Quaternion().setFromAxisAngle(X, f.pitch), s = s0.clone().applyMatrix4(by), toe = f.toe.clone();
        if (flies) { toe.applyMatrix4(by); turn.premultiply(new Quaternion().setFromRotationMatrix(by)); }
        const ankle = toe.sub(TOE.clone().applyQuaternion(turn));
        if (!flies) ankle.y -= under;
        // The top of a leg glides along the trunk, with the hoof.
        s.z += clamp(0.16 * (ankle.z - s.z - f0.z + s0.z), -0.08, 0.08);
        const way = ankle.clone().sub(s), long = s0.distanceTo(f0), far = way.length();
        way.normalize();
        // A fore leg stays straight while it carries him: its shoulder gives instead. A hind leg gives in all its joints.
        const slides = fore ? clamp(far - long, -0.06, 1) : Math.max(0, far - long - 0.05);
        if (!flies) short = Math.max(short, slides);
        s.addScaledVector(way, slides);
        const now = far - slides, turned = Math.atan2(way.y, way.z) - Math.atan2(f0.y - s0.y, f0.z - s0.z), swings = -turned * (fore ? 0.6 : 0.55) - (fore ? 0.5 : 1.4) * Math.max(0, long - now);
        const [a, b, c] = [s0.distanceTo(e0), e0.distanceTo(k0), k0.distanceTo(f0)], wants = e0.clone().sub(s0).normalize().applyAxisAngle(X, swings), elbow = (t: number): Vector3 => s.clone().addScaledVector(wants.clone().lerp(way, t).normalize(), a), most = (b + c) * 0.9997;
        // Where the lower half is too short, the upper one points more to the hoof.
        let low = 0, high = 1;
        if (elbow(0).distanceTo(ankle) > most) for (let n = 0; n < 24; n++) { const t = (low + high) / 2; if (elbow(t).distanceTo(ankle) > most) low = t; else high = t; } else high = 0;
        const e = elbow(high), line = ankle.clone().sub(e), d = Math.min(line.length(), b + c);
        line.normalize();
        const along = (b * b - c * c + d * d) / (2 * d), out = new Vector3(0, 0, fore ? 1 : -1), knee = e.clone().addScaledVector(line, along).addScaledVector(out.addScaledVector(line, -out.dot(line)).normalize(), Math.sqrt(Math.max(0, b * b - along * along)));
        const put = (name: string, p: Vector3, q: Vector3, p0: Vector3, q0: Vector3): void => set(name, new Matrix4().compose(p, new Quaternion().setFromUnitVectors(q0.clone().sub(p0).normalize(), q.clone().sub(p).normalize()), ONE));
        put(`${leg} upper`, s, e, s0, e0); put(`${leg} fore`, e, knee, e0, k0); put(`${leg} low`, knee, ankle, k0, f0); set(hoof, new Matrix4().compose(ankle, turn, ONE));
      });
    };
    /** Where a hoof is at this part of its own stride, which begins as it comes down. */
    const step = (gait: (typeof GAITS)[number], i: number, part: number): Foot => {
      const t = ((part % 1) + 1) % 1, long = gait.stride * gait.down, toe = home[i]!.toe.clone(), rolls = 0.55;
      if (t < gait.down) { const u = t / gait.down; toe.z += long * (0.5 - u); return { toe, pitch: rolls * smooth(0.6, 1, u) ** 1.5 }; }
      // It leaves the ground, and comes back to it, as fast as the ground goes by.
      const u = (t - gait.down) / (1 - gait.down), goes = gait.stride * (1 - gait.down), off = smooth(0, 0.2, u), on = smooth(0.84, 1, u), path = long * (u * u * (3 - 2 * u) - 0.5);
      toe.z += mix(mix(-long / 2 - goes * u, path, off), long / 2 + goes * (1 - u), on); toe.y += gait.lift * Math.sin(Math.PI * u ** 0.8) ** 1.3;
      return { toe, pitch: (rolls + 0.75 * Math.sin(Math.PI * Math.min(1, u * 1.5))) * (1 - smooth(0.4, 0.9, u)) };
    };

    // ---- the movements
    let worst = 0;
    const ribs = trunkOnly({ surface: body, from: corner }, hung, moved), clips: HeroClip[] = [], add = (shape: Parameters<typeof clipOf>[0], shots: readonly Shot[]): void => { clips.push(clipOf(shape, shots, rest)); };
    const shoot = (one: One, feet: readonly Foot[], lower = 0, look = false, flies = false): Shot => { follow(one, feet, lower, flies); const shot = one.recorder.take(); if (look) { one.elk.mesh.position.y = -under - lower; worst = Math.max(worst, offBy(one.elk.mesh, one.root, ribs, rest, shot)); one.elk.mesh.position.y = 0; } return shot; };

    {
      // He looks round, and once goes down with his nose to the ground: the game's clock from 7 to 23 seconds.
      const seconds = 16, count = 256, blend = 32, one = appear(), shots: Shot[] = [];
      for (let i = -blend; i < count; i++) { pose(one, 0, 0, 7 + (i * seconds) / count); shots.push(shoot(one, home, 0, i % 32 === 0)); }
      add({ name: 'idle', drive: 'time', seconds, speed: 0, from: 0 }, loop(shots.slice(blend), shots.slice(0, blend)));
    }

    for (const gait of GAITS) {
      const one = appear(), seconds = gait.stride / gait.speed, shots: Shot[] = [];
      short = 0;
      for (let i = 0; i < SAMPLES; i++) {
        const part = i / SAMPLES, round = 2 * Math.PI * (part - gait.high);
        // The game's back goes up twice while its legs go round once. In a gallop it is once here, as with any deer.
        pose(one, gait.bounds ? round / 2 + Math.PI / 4 : round + Math.PI / 4, gait.pace);
        if (gait.bounds) { for (const n of ['root', 'spine', 'chest', 'hips', 'neck', 'head']) one.by[n]!.rotation.x *= gait.bounds; one.by['root']!.position.y = mix(trunk[0]!.at.y, one.by['root']!.position.y, gait.bounds); one.by['root']!.rotation.z = one.by['chest']!.rotation.y = one.by['hips']!.rotation.y = 0; ['tail', 'tail2', 'tail3'].forEach((n, k) => { one.by[n]!.rotation.y = 0.16 * Math.sin(round - k); }); }
        shots.push(shoot(one, gait.feet.map((from, k) => step(gait, k, part - from)), gait.low, i % 8 === 0));
      }
      const up = (k: 0 | 1): number => (gait.feet[k] + gait.down) % 1;
      add({ name: gait.name, drive: 'stride', seconds, speed: gait.speed, from: 0, strides: 1, stride: gait.stride, feet: [gait.feet[0], gait.feet[1], up(0), up(1)] }, shots);
      console.log(`  ${gait.name}: a stride of ${gait.stride.toFixed(2)} m in ${seconds.toFixed(3)} s; the top of a leg slides ${(short * 1000).toFixed(0)} mm down at most`);
    }

    // The leap: fore legs folded, hind legs long behind him, over it with all four under him, and down on the fore legs.
    {
      const one = appear(), ups = 18, falls = 20, inAir = (v: number): Shot => {
        // Between the three moments by his speed up or down.
        const u = clamp(v > 0 ? v / LEAP : -v / DOWN), other = v > 0 ? 0 : 2, t = u * u * (3 - 2 * u), between = (a: readonly (readonly number[])[]): Three => [0, 1, 2].map((k) => mix(a[1]![k]!, a[other]![k]!, t)) as Three, [leans, neck, head] = between(LEANS);
        pose(one, 0, 0);
        one.by['root']!.rotation.x += leans; one.by['neck']!.rotation.x += neck; one.by['head']!.rotation.x += head; one.by['tail']!.rotation.x += 0.5;
        const feet = LEGS.map(([, , , x], i): Foot => { const [y, z, pitch] = between(i < 2 ? AIR.fore : AIR.hind), late = i % 2 ? 0.05 : -0.05; return { toe: new Vector3(x, y + (y > 0.1 ? late : 0), z + late), pitch }; });
        return shoot(one, feet, 0, false, true);
      };
      add({ name: 'jump', drive: 'rise', seconds: LEAP / PULL, speed: LEAP }, Array.from({ length: ups + 1 }, (_, i) => inAir(LEAP * (1 - i / ups))));
      add({ name: 'fall', drive: 'fall', seconds: DOWN / PULL, speed: DOWN, from: falls }, Array.from({ length: falls + 1 }, (_, i) => inAir((-DOWN * i) / falls)));
    }

    // Landing goes on top of what he does: his back sinks over his legs, and his head nods.
    {
      const beats = 18, lasts = 0.5, sink = (deep: number): Shot[] => { const one = appear(); return Array.from({ length: beats + 1 }, (_, i) => { const u = i / beats, give = deep * Math.sin(Math.PI * Math.sqrt(u)) * (1 - u); pose(one, 0, 0); one.by['neck']!.rotation.x += 0.18 * give; one.by['head']!.rotation.x += 0.1 * give; return shoot(one, home, 0.14 * give); }); };
      add({ name: 'land', drive: 'time', seconds: lasts, speed: 0, added: true }, beyond(sink(1), sink(0)));
    }

    console.log(`  ${rest.length} bones; the trunk is ${(worst * 1000).toFixed(1)} mm from the game's at most; ${light.map((l) => l.index.length / 3).join(', ')} triangles; the lowest place at rest is ${(under * 1000).toFixed(1)} mm`);
    if (worst > 0.002) throw new Error('That is too far');
    return { name: recipe.name, tall: tallOf(surface, rest), bones: rest, paints: usedPaints(surface, paints), surface, levels: light, clips, picture: writeWebp(picture, 90) };
  },
};
export default recipe;

/** Which corners hang together, and for each whether its piece is open, so that one can see its back. */
function pieces(mesh: SkinnedMesh): { of: Int32Array; open: Uint8Array } {
  const index = mesh.geometry.index!, position = mesh.geometry.getAttribute('position'), n = position.count, up = Int32Array.from({ length: n }, (_, i) => i), top = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]!]!; return i; };
  const spot = Array.from({ length: n }, (_, v) => [0, 1, 2].map((k) => Math.round(position.getComponent(v, k) * 1e5)).join()), edges = new Map<string, number>(), open = new Set<number>();
  for (let t = 0; t < index.count; t += 3) { const v = [0, 1, 2].map((k) => index.getX(t + k)) as Three; up[top(v[1])] = top(v[0]); up[top(v[2])] = top(v[0]); for (const k of [0, 1, 2]) { const a = spot[v[k]!]!, b = spot[v[(k + 1) % 3]!]!; if (a !== b) { const key = a < b ? `${a} ${b}` : `${b} ${a}`; edges.set(key, (edges.get(key) ?? 0) + 1); } } }
  for (let t = 0; t < index.count; t += 3) for (const k of [0, 1, 2]) { const a = index.getX(t + k), p = spot[a]!, q = spot[index.getX(t + ((k + 1) % 3))]!; if (p !== q && edges.get(p < q ? `${p} ${q}` : `${q} ${p}`) === 1) open.add(top(a)); }
  const of = Int32Array.from({ length: n }, (_, v) => top(v));
  return { of, open: Uint8Array.from(of, (p) => (open.has(p) ? 1 : 0)) };
}

/** Hangs the irons higher. Returns the corners that moved. */
function shorten(mesh: SkinnedMesh, { of }: { of: Int32Array }): Set<number> {
  const position = mesh.geometry.getAttribute('position'), all = new Map<number, number[]>(), moved = new Set<number>();
  of.forEach((p, v) => { all.set(p, [...(all.get(p) ?? []), v]); });
  for (const list of all.values()) {
    const y = list.map((v) => position.getY(v)), low = Math.min(...y), high = Math.max(...y), wide = list.every((v) => Math.abs(position.getX(v)) > 0.2 && Math.abs(position.getZ(v) - 0.14) < 0.08);
    // An iron goes up as it is. Its strap, whose lower end is on it, gets shorter.
    const iron = wide && high < 0.8 && low > 0.55, strap = wide && list.length === 6 && low > 0.7 && low < 0.76;
    if (iron || strap) for (const v of list) { const h = position.getY(v), part = iron ? 1 : (high - h) / (high - low); position.setY(v, h + SHORTER * part); position.setZ(v, position.getZ(v) + AHEAD * part); moved.add(v); }
  }
  if (moved.size < 100) throw new Error('The stirrups are not where they were');
  return moved;
}

/** The shoulders come through the blanket as they swing, and show as dark lumps on a pale breast. Here they lie a little deeper, and their tops have its colour. */
function shoulders(mesh: SkinnedMesh): void {
  const g = mesh.geometry, position = g.getAttribute('position'), colour = g.getAttribute('color'), si = g.getAttribute('skinIndex'), breast: number[] = [], tops: number[] = [];
  for (let v = 0; v < position.count; v++) { const b = si.getX(v), x = Math.abs(position.getX(v)), y = position.getY(v), z = position.getZ(v); if (b >= TRUNK && b < TRUNK + 6 && y > 0.78) tops.push(v); else if (b === 2 || b === 3) if (x > 0.05 && x < 0.27 && y < 1.6 && z > 0.42 && z < 0.72) breast.push(v); }
  for (const v of tops) {
    const [x, y, z] = [position.getX(v), position.getY(v), position.getZ(v)], up = smooth(0.8, 1.04, y);
    // The colour of what lies round it: near corners count most.
    let sum = 0;
    const c: Three = [0, 0, 0];
    for (const o of breast) { if (position.getX(o) * x < 0) continue; const w = 1 / (1e-4 + (position.getX(o) - x) ** 2 + (position.getY(o) - y) ** 2 + (position.getZ(o) - z) ** 2) ** 2; sum += w; for (const k of [0, 1, 2]) c[k]! += w * colour.getComponent(o, k); }
    colour.setXYZ(v, ...([0, 1, 2].map((k) => mix(colour.getComponent(v, k), c[k]! / sum, up)) as Three)); position.setX(v, x - Math.sign(x) * 0.02 * up);
  }
}

/** Plain colours, each a small square of the picture. */
class Plain {
  readonly #all: Three[] = [];
  readonly #picture: Pixels;
  constructor(picture: Pixels) { this.#picture = picture; }
  /** The middle of the square with about this colour. */
  spot(colour: Three): [number, number] {
    const own = colour.map(root) as Three, wide = PLAIN[0] / CELL;
    let i = this.#all.findIndex((c) => c.every((v, k) => Math.abs(v - own[k]!) < 6));
    if (i < 0) {
      i = this.#all.push(own) - 1;
      if (i >= wide * (PLAIN[1] / CELL)) throw new Error('Too many plain colours');
      for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) this.#picture.data.set(own, ((Math.floor(i / wide) * CELL + y) * SIZE + (i % wide) * CELL + x) * 4);
    }
    return [((i % wide) + 0.5) * CELL / SIZE, (Math.floor(i / wide) + 0.5) * CELL / SIZE];
  }
}

/** The body for far away: no seams, and one colour a triangle. */
async function plainly(mesh: SkinnedMesh, body: HeroSurface, corner: readonly number[], rest: readonly HeroBone[], most: number, plain: Plain): Promise<{ surface: HeroSurface; index: Uint32Array; error: number }> {
  const colour = mesh.geometry.getAttribute('color'), index = mesh.geometry.index!, own = new Map<number, number>(), known = new Map<string, number>(), first: number[] = [];
  corner.forEach((v, i) => { if (!own.has(v)) own.set(v, i); });
  const shade = (v: number): Three => { const o = own.get(v)! * 3, k = groomed([body.position[o]!, body.position[o + 1]!, body.position[o + 2]!], 1); return [colour.getX(v) * k, colour.getY(v) * k, colour.getZ(v) * k]; };
  const to = (v: number): number => { const o = own.get(v)!, key = [0, 1, 2].map((k) => Math.round(body.position[o * 3 + k]! * 1e4)).join() + shade(v).map((c) => Math.round(root(c) / 8)).join(); let n = known.get(key); if (n === undefined) { known.set(key, n = first.length); first.push(v); } return n; };
  const whole = Array.from(index.array, to), closed = whole.flatMap((_, i) => { if (i % 3) return []; const [a, b, c] = whole.slice(i, i + 3) as Three; return a === b || b === c || c === a ? [] : [a, b, c]; });
  const copy = (list: readonly number[]): HeroSurface => { const s = blank(list.length); list.forEach((o, i) => { for (const [k, wide] of [['position', 3], ['normal', 3], ['bones', 4], ['weights', 4], ['finish', 3], ['paint', 1]] as const) s[k].set(body[k].subarray(o * wide, (o + 1) * wide), i * wide); }); return s; };
  // Its colour stands where the place in the picture does, so that no corner leaves its colour for another.
  const s = copy(first.map((v) => own.get(v)!));
  first.forEach((v, i) => { const c = shade(v).map((x) => root(x) / 255) as Three; s.uv.set([c[0], c[2]], i * 2); });
  const less = await lighter(s, Uint32Array.from(closed), rest, most, true), corners: number[] = [], uv: number[] = [], out: number[] = [], made = new Map<string, number>();
  for (let t = 0; t < less.index.length; t += 3) {
    const three = [0, 1, 2].map((k) => less.index[t + k]!), c = three.map((v) => shade(first[v]!)), [x, y] = plain.spot([0, 1, 2].map((k) => (c[0]![k]! + c[1]![k]! + c[2]![k]!) / 3) as Three);
    for (const v of three) { const key = `${v} ${x} ${y}`; let n = made.get(key); if (n === undefined) { made.set(key, n = corners.length); corners.push(own.get(first[v]!)!); uv.push(x, y); } out.push(n); }
  }
  const surface = copy(corners);
  surface.uv.set(uv);
  return { surface, index: Uint32Array.from(out), error: less.error };
}

/** Without the legs and the irons, which are not as in the game. */
function trunkOnly(all: { surface: HeroSurface; from: number[] }, hung: readonly [number, number][][], moved: ReadonlySet<number>): { surface: HeroSurface; from: number[] } {
  const keep = all.from.flatMap((v, i) => (!moved.has(v) && hung[v]!.every(([b]) => b < TRUNK) && !(all.surface.position[i * 3 + 1]! < 1.33 && legCorner(all.surface, i)) ? [i] : [])), s = blank(keep.length);
  keep.forEach((o, i) => { for (const [k, wide] of [['position', 3], ['normal', 3], ['uv', 2], ['bones', 4], ['weights', 4], ['finish', 3], ['paint', 1]] as const) s[k].set(all.surface[k].subarray(o * wide, (o + 1) * wide), i * wide); });
  return { surface: s, from: keep.map((o) => all.from[o]!) };
}
const legCorner = (s: HeroSurface, i: number): boolean => [0, 1, 2, 3].some((k) => s.weights[i * 4 + k]! > 0 && s.bones[i * 4 + k]! >= TRUNK);

/** The game's body cut into flat pieces and painted. `corner`: the game's for each of ours. */
function laidOut(mesh: SkinnedMesh): { index: Uint32Array; corner: number[]; uv: Float32Array; picture: Pixels } {
  const g = mesh.geometry as BufferGeometry, index = Uint32Array.from(g.index!.array), position = g.getAttribute('position'), colour = g.getAttribute('color'), count = index.length / 3;
  const picture: Pixels = { data: new Uint8Array(SIZE * SIZE * 4).fill(255), width: SIZE, height: SIZE };
  const paint = (t: number, part: readonly [number, number, number], wide: number): readonly [number, number, number] => {
    const three = [0, 1, 2].map((k) => index[t * 3 + k]!), sum = (a: typeof position): Three => [0, 1, 2].map((k) => three.reduce((s, v, i) => s + a.getComponent(v, k) * part[i]!, 0)) as Three, c = sum(colour), k = groomed(sum(position), wide);
    return [c[0] * k, c[1] * k, c[2] * k];
  };
  const cloth: Cloth = { position: position.array, index, flat: new Float32Array(position.count * 2), sort: new Uint8Array(count), sorts: [{ fine: -1, box: true, paint }] }, laid = layFlat(cloth, picture, [[0, 0, ...PLAIN]]);
  console.log(`  ${count} triangles in ${laid.pieces} pieces, ${laid.fine.toFixed(0)} pixels a metre`);
  return { index: laid.index, corner: laid.from, uv: laid.uv, picture };
}
