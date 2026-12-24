// The Kestrel, the windskiff of Sky Reach, a mount for every hero: `out/heroes/ship.wshero`. Its feet are the middle of the
// hull: the deck is 0.3 above, the keel 0.95 below. Five bones without a skin say where the rider stands and holds on, as on
// the horse (heroes/horse.ts). They stand at the helm, so the "seat" is high.
//
//   node packages/sdk/src/cli.ts hero ship --room <Sky Reach's folder>
//
// The game builds all of it in code. Nothing here comes from anybody else.
import type { BufferAttribute, BufferGeometry, DataTexture, Matrix4 as Turned, Object3D } from 'three';
import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import type { HeroLevel } from '../src/hero.ts';
import { blank, clipOf, lighter, tallOf, tidy, usedPaints, writeWebp, type Hero, type HeroBone, type HeroClip, type HeroRecipe, type HeroSurface, type Shot } from '../src/hero-kit.ts';
import { Plain, type Rib } from '../src/hero-plain.ts';
import type { Pixels } from '../src/png.ts';

interface Paint { color: number | [number, number]; kind?: number; grain?: boolean | string; emissive?: number; ao?: number | [number, number] }
interface Builder { vertexCount: number; build(): BufferGeometry; add(g: BufferGeometry, paint: Paint, local?: Turned): Builder }
interface Kit { b: Builder; cloth: Builder; at(x: number, y: number, z: number, yaw: number): Kit }
interface Room {
  windskiff(zone: { piece(build: (k: Kit) => void): Object3D }, race: boolean): unknown;
  Kit: new () => Kit;
  Object3D: new () => Object3D;
  KIND: { glow: number; metal: number };
  detailPlate(): DataTexture;
}

/** The game's numbers: how far out the fans are and where, and how fast they turn, at rest and for each metre a second. */
const FAN = { out: 1.91, high: 0.032, z: -0.69, rest: 1.2, more: 0.461 } as const;
/** Bones: name, what each hangs on, and where it is. +Z is the bow, +X its left. */
const BONES = [
  ['hull', '', 0, 0, 0],
  ['helm', 'hull', 0, 0.31, 0.82],
  ['fan left', 'hull', FAN.out, FAN.high, FAN.z], ['fan right', 'hull', -FAN.out, FAN.high, FAN.z],
  // These only move, and draw the loose edge of the sail with them.
  ['hem left', 'hull', 1, 3.4, -1.6], ['tip left', 'hull', 2.6, 3, -2.2], ['hem right', 'hull', -1, 3.4, -1.6], ['tip right', 'hull', -2.6, 3, -2.2],
  // The rider's five. The hands have the ends of the crossbar.
  ['seat', 'hull', 0, 0.98, 0.06],
  ['stirrup left', 'hull', 0.17, 0.3, 0.12], ['stirrup right', 'hull', -0.17, 0.3, 0.12],
  ['rein left', 'helm', 0.3, 1.075, 0.49], ['rein right', 'helm', -0.3, 1.075, 0.49],
] as const;
type Bone = (typeof BONES)[number][0];
/** The tiller and its crossbar lie in here, and nothing else does. */
const HELM = { low: new Vector3(-0.46, 0.27, 0.4), high: new Vector3(0.46, 1.16, 0.92), turns: 0.3 };
/** Metres a second of the clips under way, metres in which each is over, and sixths of a turn that a fan makes in that: all blades are alike. */
const FLIES = [['fly slowly', 7, 16.5], ['fly', 21, 20.2]] as const, SIXTHS = 10;
/** Of what sways in the game's wind: how far its bone goes, in metres. */
const SWAYS = 0.42;
/** Metres from the middle of the cloth, or of a plank, to either side of it. */
const CLOTH = 0.004, PLANK = 0.003;
/** The sun shines through the game's sails. */
const THROUGH = 0.2;
/** From afar: the part of a piece's triangles that stays, how many stay in any case, and metres below which a piece is left out. */
/** `cloth`: the part that stays of all cloth, which is thinned as one, for it is sewn together of small patches. */
interface Farther { part: number; cloth: number; few: number; least: number }
const FARTHER: Farther = { part: 0.4, cloth: 1, few: 48, least: 0.45 }, CROWD: Farther = { part: 0.15, cloth: 0.55, few: 48, least: 1.1 };

/** Its hull from afar: the dark bottom, wood, and the painted bands up to the rail. */
const RIBS: readonly Rib[] = [
  { z: -2.3, out: [[0, -0.5], [0.36, -0.25], [0.67, 0.17], [0.76, 0.29], [0.83, 0.65], [0.85, 0.82], [0.9, 0.9]] },
  { z: -1, out: [[0, -0.88], [0.4, -0.58], [0.77, -0.06], [0.87, 0.17], [0.93, 0.44], [0.97, 0.65], [1.02, 0.75]] },
  { z: 0.9, out: [[0, -0.95], [0.36, -0.61], [0.7, -0.13], [0.81, 0.11], [0.86, 0.35], [0.88, 0.6], [0.93, 0.7]] },
  { z: 2.4, out: [[0, -0.55], [0.2, -0.24], [0.36, 0.21], [0.4, 0.42], [0.44, 0.66], [0.46, 0.88], [0.51, 0.98]] },
  { z: 3.2, out: [[0, 0], [0.08, 0.2], [0.1, 0.55], [0.11, 0.72], [0.12, 0.95], [0.12, 1.1], [0.14, 1.18]] },
];
/** Its sail from afar, from the middle out: places from behind to the bow, and how high it is there. */
const ROOF = [
  [0.12, [-2.1, 3.34], [-1.45, 3.58], [0, 3.89], [1.55, 3.8]],
  [0.62, [-2.3, 3.4], [-1.65, 3.64], [-0.05, 3.93], [1.5, 3.81]],
  [1.7, [-2.65, 3.43], [-2, 3.64], [-0.5, 3.86], [0.95, 3.71]],
  [2.1, [-2.77, 3.37], [-2.1, 3.6], [-0.75, 3.76], [0.52, 3.58]],
  [2.75, [-2.95, 3.18], [-2.3, 3.41], [-1.3, 3.53], [-0.3, 3.33]],
  [3.33, [-3.05, 2.98], [-2.4, 3.18], [-1.85, 3.26], [-1.3, 3.08]],
] as const;
/** Where on the left side the colours of its stripes are, white, red and yellow. The hem behind is yellow. */
const WHITE = [0.4, 3.9, 0], RED = [1.35, 3.91, 0], YELLOW = [0.9, 3.93, 0], STRIPES = [WHITE, RED, YELLOW, RED, WHITE];
/** Its fans from afar, from the rim down: how wide and how high. */
const RIMS = [[0.82, 0.19], [0.75, -0.16], [0.7, -0.31]] as const;
/** The ship from afar. */
function plain(p: Plain): void {
  p.hull(RIBS, { y: 0.3, in: 0.26, looks: [0.4, 0.4, -1] }, [[0.33, -0.7, -0.2], [0.78, -0.16, -0.2], [0.88, 0.08, -0.2], [0.96, 0.26, -0.2], [0.96, 0.56, -0.2], [1.01, 0.62, -0.2]]);
  for (const s of [1, -1]) {
    const turned = <T>(all: T[]): T[] => (s > 0 ? all : all.reverse());
    STRIPES.forEach((stripe, i) => [1, 2, 3].forEach((k) => {
      const [a, b] = [ROOF[i]!, ROOF[i + 1]!], at = (r: typeof a, n: number) => { const [z, y] = r[n] as readonly [number, number]; return [r[0] * s, y, z] as const; }, [x, y, z] = (k === 1 ? YELLOW : stripe) as [number, number, number];
      p.face(turned([at(a, k), at(a, k + 1), at(b, k + 1), at(b, k)]), { both: 0.03, looks: [x * s, y, z] });
    }));
    p.post([0.82 * s, 0.38, 1.03], [0.46 * s, 3.83, 1.35], 0.14, 3);
    p.post([0.8 * s, 0.38, 0.9], [1.95 * s, 3.72, 0.72], 0.12, 3);
    p.post([1.81 * s, 0.09, -0.69], [2.35 * s, 3.59, -0.28], 0.08, 3);
    p.post([0.6 * s, -0.25, -0.69], [1.5 * s, -0.1, -0.69], 0.2, 3, [1.1 * s, -0.1, -0.1]);
    const rim = (n: number, i: number) => { const [r, y] = RIMS[n]!, a = (i * Math.PI) / 3; return [FAN.out * s + r * Math.cos(a), y, FAN.z + r * Math.sin(a)] as const; }, six = [0, 1, 2, 3, 4, 5];
    for (const n of [0, 1]) for (const i of six) p.face([rim(n + 1, i + 1), rim(n + 1, i), rim(n, i), rim(n, i + 1)]);
    p.face(six.map((i) => rim(0, -i)), { looks: [FAN.out * s, -0.05, FAN.z + 0.62] });
    p.face([[0.1 * s, -0.1, -2.3], [0.1 * s, 0.73, -2.3], [0.62 * s, 0.73, -3.3], [0.62 * s, -0.17, -3.1]], { both: 0.05 });
  }
}
const PAINTS_APART = 4, SAMPLES = 60;
/** The picture has a strip for each paint: along it the paint goes from its first colour to its second, and across it is the grain. */
const SIZE = 256, WIDE = 64, HIGH = 36, EDGE = 3, ACROSS = SIZE / WIDE;

type Three = [number, number, number];
interface Strip { from: number; to: number; look: 'wood' | 'metal' | 'cloth' | 'plain'; glow: number }
interface Corner { at: Vector3; normal: Vector3; strip: number; along: number; across: number; held: readonly (readonly [Bone, number])[] }

const recipe: HeroRecipe<Room> = {
  name: 'Ship',
  imports: `
export { windskiff } from './src/world/kitewick/windskiff';
export { Kit } from './src/world/kit';
export { KIND } from './src/util/meshBuilder';
export { detailPlate } from './src/render/detail';
export { Object3D } from 'three';`,

  async make(room): Promise<Hero> {
    const at = (name: Bone): number => BONES.findIndex((b) => b[0] === name), stands = BONES.map((b) => new Vector3(b[2], b[3], b[4]));
    const parents = BONES.map((b) => (b[1] ? at(b[1]) : -1));
    const rest: HeroBone[] = BONES.map((b, i) => ({ name: b[0], parent: parents[i]!, move: stands[i]!.clone().sub(parents[i]! < 0 ? new Vector3() : stands[parents[i]!]!), turn: new Quaternion(), scale: new Vector3(1, 1, 1), inverse: new Matrix4().makeTranslation(stands[i]!.clone().negate()) }));

    // ---- the game builds its ship, and is watched while it paints
    const strips: Strip[] = [], corners: Corner[][] = [];
    const stripOf = (s: Strip): number => { const i = strips.findIndex((o) => o.from === s.from && o.to === s.to && o.look === s.look && o.glow === s.glow); return i < 0 ? strips.push(s) - 1 : i; };
    const pieces: Kit[] = [], spots = new Map<Builder, { strip: number; along: number; across: number }[]>();
    const watch = (b: Builder): void => {
      const list: { strip: number; along: number; across: number }[] = [], add = b.add.bind(b);
      spots.set(b, list);
      b.add = (g, paint, local) => {
        const first = b.vertexCount, all = add(g, paint, local), p = g.getAttribute('position'), uv = g.getAttribute('uv') as BufferAttribute | undefined, n = b.vertexCount - first;
        const [from, to] = Array.isArray(paint.color) ? paint.color : [paint.color, paint.color], metal = paint.kind === room.KIND.metal, glow = paint.kind === room.KIND.glow;
        const strip = stripOf({ from, to, look: metal ? 'metal' : !glow && paint.grain ? 'wood' : 'plain', glow: glow ? 1 : 0 });
        const y = Array.from({ length: n }, (_, i) => p.getY(i)), low = Math.min(...y), span = Math.max(1e-5, Math.max(...y) - low);
        for (let i = 0; i < n; i++) list[first + i] = { strip, along: from === to ? 0.5 : (y[i]! - low) / span, across: uv ? uv.getX(i) : n === 3 ? i / 2 : i < 2 ? 0 : 1 };
        return all;
      };
    };
    room.windskiff({ piece(build) { const k = new room.Kit(); k.at(0, 0, 0, 0); watch(k.b); watch(k.cloth); build(k); pieces.push(k); return new room.Object3D(); } }, true);
    if (pieces.length !== 3) throw new Error(`The game's ship has ${pieces.length} parts, and not a hull and two fans`);

    const hex = (c: BufferAttribute, v: number): number => [0, 1, 2].reduce((all, k) => all * 256 + Math.round(c.getComponent(v, k) * 255), 0);
    const inHelm = (three: Vector3[]): boolean => three.every((p) => p.clone().clamp(HELM.low, HELM.high).equals(p));
    pieces.forEach((kit, n) => {
      const fan = n ? (n === 1 ? ('fan right' as const) : ('fan left' as const)) : undefined, from = fan ? stands[at(fan)]! : new Vector3();
      const body = trianglesOf(kit.b.build()), seen = new Set<string>(), key = (t: Point[]): string => t.map((v) => v.at.toArray().map((x) => x.toFixed(3)).join()).sort().join(' ');
      // A plank with two sides is there twice, turned the other way.
      const twice = new Set<string>();
      for (const t of body) { const k = key(t); if (seen.has(k)) twice.add(k); seen.add(k); }
      const list = spots.get(kit.b)!;
      for (const t of body) {
        const two = twice.has(key(t)), held: Corner['held'] = [[fan ?? (inHelm(t.map((v) => v.at)) ? 'helm' : 'hull'), 1]];
        corners.push(t.map((v) => { const spot = list[v.v]; if (!spot) throw new Error('A corner without a paint'); return { at: v.at.clone().addScaledVector(v.normal, two ? PLANK : 0).add(from), normal: v.normal, ...spot, held }; }));
      }
      if (fan) return;
      const g = kit.cloth.build(), colour = g.getAttribute('color') as BufferAttribute, mat = g.getAttribute('aMat') as BufferAttribute;
      for (const t of trianglesOf(g)) {
        const side = Math.sign(t.reduce((x, v) => x + v.at.x, 0)) || 1, strip = stripOf({ from: hex(colour, t[0]!.v), to: hex(colour, t[0]!.v), look: 'cloth', glow: THROUGH });
        const one = t.map((v): Corner => {
          const sways = mat.getY(v.v), out = Math.max(0, Math.min(1, (Math.abs(v.at.x) - 1) / 1.6)), [hem, tip] = side > 0 ? (['hem left', 'tip left'] as const) : (['hem right', 'tip right'] as const);
          return { at: v.at, normal: v.normal, strip, along: 0.5, across: 0.5, held: [['hull', 1 - sways], [hem, sways * (1 - out)], [tip, sways * out]] };
        });
        for (const s of [1, -1]) corners.push((s > 0 ? one : [one[0]!, one[2]!, one[1]!]).map((v) => ({ ...v, normal: v.normal.clone().multiplyScalar(s), at: v.at.clone().addScaledVector(v.normal, s * CLOTH) })));
      }
    });
    // Which way round a triangle goes says where its front is.
    for (const t of corners) { const [a, b, c] = t.map((v) => v.at), face = b!.clone().sub(a!).cross(c!.clone().sub(a!)); if (face.dot(t[0]!.normal) + face.dot(t[1]!.normal) + face.dot(t[2]!.normal) < 0) [t[1], t[2]] = [t[2]!, t[1]!]; }
    const picture = paintedStrips(strips, room.detailPlate());
    const place = (strip: number, along: number, across: number): [number, number] => {
      const inside = (v: number, long: number): number => EDGE + 0.5 + Math.max(0, Math.min(1, v)) * (long - 2 * EDGE - 1);
      return [((strip % ACROSS) * WIDE + inside(along, WIDE)) / SIZE, (Math.floor(strip / ACROSS) * HIGH + inside(across, HIGH)) / SIZE];
    };

    // Corners that are alike in all are one.
    const list: Corner[] = [], index: number[] = [], found = new Map<string, number>();
    for (const v of corners.flat()) {
      const key = [...v.at.toArray().map((x) => x.toFixed(4)), ...v.normal.toArray().map((x) => x.toFixed(2)), v.strip, v.along.toFixed(2), v.across.toFixed(2), v.held.map(([b, w]) => b + w.toFixed(3)).join()].join(' ');
      let i = found.get(key);
      if (i === undefined) { i = list.length; found.set(key, i); list.push(v); }
      index.push(i);
    }
    const whole = { surface: blank(list.length), index: Uint32Array.from(index) }, paints: Hero['paints'][number][] = [{ name: 'painted', colour: [1, 1, 1] }];
    list.forEach((v, i) => {
      const s = whole.surface, { look, glow } = strips[v.strip]!;
      s.position.set(v.at.toArray(), i * 3); s.normal.set(v.normal.clone().normalize().toArray(), i * 3);
      s.uv.set(place(v.strip, v.along, v.across), i * 2);
      s.finish.set(look === 'metal' ? [1, 0.4, 0] : [0, look === 'wood' ? 0.6 : look === 'cloth' ? 0.81 : 0.5, glow], i * 3);
      const held = v.held.filter((h) => h[1] > 1e-4).sort((a, b) => b[1] - a[1]), all = held.reduce((sum, h) => sum + h[1], 0);
      held.forEach(([b, w], k) => { s.bones[i * 4 + k] = at(b); s.weights[i * 4 + k] = w / all; });
    });
    console.log(`  ${strips.length} strips, ${index.length / 3} triangles with ${list.length} corners`);

    // Thinned out as one it loses the planks of its hull. So each part is thinned by itself, and what is small is left out.
    const isCloth = corners.map((three) => three.some((v) => strips[v.strip]!.look === 'cloth')), some = (is: boolean): Uint32Array => whole.index.filter((_, i) => isCloth[Math.floor(i / 3)] === is), cloth = some(true), apart = partsOf(whole.surface, some(false));
    // The kit's thinning doesn't know the strips and would draw one paint out into the next: they get far apart, as something dear.
    const dear = { ...whole.surface, uv: Float32Array.from(whole.surface.uv, (v, i) => (i % 2 ? v : list[i >> 1]!.strip * PAINTS_APART)) };
    const farther = async (l: Farther): Promise<HeroLevel> => {
      const sail = await lighter(dear, cloth, rest, Math.round((cloth.length / 3) * l.cloth), true), index = [...sail.index]; let error = sail.error;
      for (const p of apart) {
        if (p.long < l.least) continue;
        const made = await lighter(dear, p.index, rest, Math.max(l.few, Math.round((p.index.length / 3) * l.part)), true);
        index.push(...made.index); error = Math.max(error, made.error);
      }
      return { index: Uint32Array.from(index), error };
    };
    const levels: HeroLevel[] = [{ index: whole.index, error: 0 }, await farther(FARTHER), await farther(CROWD)];
    levels[2]!.error = Math.max(levels[2]!.error, levels[1]!.error * 1.5);
    const last = new Plain({ ...whole, kind: (v) => list[v]!.strip }); plain(last);
    const far = last.behind(levels), { surface, levels: light } = tidy(far.surface, far.levels);

    // ---- the movements
    /** What of it isn't at rest. `spin`: how far the fans are round, in radians. */
    interface Trim { spin: number; helm: number; up: number; turn: Three; wave: number; blows: number }
    const still: Trim = { spin: 0, helm: 0, up: 0, turn: [0, 0, 0], wave: 0, blows: 0 }, up = new Vector3(0, 1, 0);
    const shot = (t: Trim): Shot => {
      const all = rest.map((b) => ({ move: b.move.clone(), turn: b.turn.clone() })), bone = (n: Bone): Shot[number] => all[at(n)]!;
      bone('hull').turn.setFromEuler(new Euler(...t.turn, 'YXZ'));
      bone('hull').move.y += t.up;
      bone('helm').turn.setFromAxisAngle(up, t.helm);
      bone('fan left').turn.setFromAxisAngle(up, -t.spin); bone('fan right').turn.setFromAxisAngle(up, t.spin);
      (['hem left', 'tip left', 'hem right', 'tip right'] as const).forEach((n, i) => { const w = t.wave - i * 1.1; bone(n).move.add(new Vector3(0.3 * Math.sin(w), Math.sin(w + 0.7), 0.4 * Math.sin(w + 2)).multiplyScalar(SWAYS * t.blows)); });
      return all;
    };
    const film = (count: number, of: (part: number) => Partial<Trim>): Shot[] => Array.from({ length: count }, (_, i) => shot({ ...still, ...of(i / count) })), round = (n: number): number => (n * Math.PI) / 3, TAU = 2 * Math.PI;
    // At its mooring it goes up and down and rolls as in the game: 0.07 m in 4.8 s, and 0.03 radians in 7.
    const waits = 14;
    const clips: HeroClip[] = [clipOf({ name: 'idle', drive: 'time', seconds: waits, speed: 0, from: 0 }, film(waits * 9, (p) => ({ spin: round(Math.round((FAN.rest * waits) / round(1))) * p, up: 0.07 * Math.sin(3 * TAU * p), turn: [0, 0, 0.03 * Math.sin(2 * TAU * p)], wave: 7 * TAU * p, blows: 0.45 })), rest)];
    // The fans go equally far in both, so that nothing between the two is torn between two places.
    for (const [name, speed, stride] of FLIES) clips.push(clipOf({ name, drive: 'stride', seconds: stride / speed, speed, from: 0, strides: 1, stride, feet: [0, 0.5, 0.5, 0] }, film(SAMPLES, (p) => ({ spin: round(SIXTHS) * p, up: 0.02 * Math.sin(TAU * p), turn: [0, 0, 0.008 * Math.sin(TAU * p + 2)], wave: 3 * TAU * p, blows: speed > 10 ? 1 : 0.7 })), rest));
    // Added to those, by how hard it turns.
    const zero = shot(still);
    for (const [name, helm] of [['turn left', HELM.turns], ['turn right', -HELM.turns]] as const) {
      const there = shot({ ...still, helm });
      clips.push(clipOf({ name, drive: 'time', seconds: 1, speed: 0, added: true }, [there.map((b, i) => ({ move: b.move.clone().sub(zero[i]!.move), turn: zero[i]!.turn.clone().invert().multiply(b.turn) }))], rest));
    }
    return { name: recipe.name, tall: tallOf(whole.surface, rest), bones: rest, paints: usedPaints(surface, paints), surface, levels: light, clips, picture: writeWebp(picture, 92) };
  },
};
export default recipe;

interface Point { v: number; at: Vector3; normal: Vector3 }
/** A mesh of the game, triangle by triangle, with the number of each corner. */
function trianglesOf(g: BufferGeometry): Point[][] {
  const position = g.getAttribute('position'), normal = g.getAttribute('normal'), index = g.index!;
  const point = (k: number): Point => { const v = index.getX(k); return { v, at: new Vector3().fromBufferAttribute(position as BufferAttribute, v), normal: new Vector3().fromBufferAttribute(normal as BufferAttribute, v).normalize() }; };
  return Array.from({ length: index.count / 3 }, (_, t) => [point(t * 3), point(t * 3 + 1), point(t * 3 + 2)]);
}

/** What hangs together, and how long it is from corner to corner. */
function partsOf(surface: HeroSurface, index: Uint32Array): { index: Uint32Array; long: number }[] {
  const at = (v: number): Vector3 => new Vector3().fromArray(surface.position, v * 3), key = (v: number): string => at(v).toArray().map((x) => x.toFixed(4)).join(), up = new Map<string, string>();
  const top = (k: string): string => { let e = k; while (up.get(e)! !== e) e = up.get(e)!; up.set(k, e); return e; }, keys = [...index].map(key), found = new Map<string, number[]>();
  for (const k of keys) up.set(k, k);
  for (let t = 0; t < keys.length; t += 3) for (const k of [keys[t + 1]!, keys[t + 2]!]) up.set(top(k), top(keys[t]!));
  index.forEach((v, i) => { const k = top(keys[i - (i % 3)]!); found.set(k, [...(found.get(k) ?? []), v]); });
  return [...found.values()].map((all) => { const low = at(all[0]!), high = at(all[0]!); for (const v of all) { low.min(at(v)); high.max(at(v)); } return { index: Uint32Array.from(all), long: high.distanceTo(low) }; });
}

/** What the game's shader (its materials.ts) makes of each paint: wood has streaks along the grain, and brass is worn. */
function paintedStrips(strips: readonly Strip[], plate: DataTexture): Pixels {
  if (strips.length > ACROSS * Math.floor(SIZE / HIGH)) throw new Error(`${strips.length} paints don't fit into the picture`);
  const data = new Uint8Array(SIZE * SIZE * 4).fill(255), size = plate.image.width, noise = plate.image.data as Uint8Array, clamp = (v: number): number => Math.max(0, Math.min(1, v)), smooth = (a: number, b: number, v: number): number => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  /** The middle of 3 by 3 points of the game's plate. */
  const read = (u: number, v: number, k: number): number => { let sum = 0; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const wrap = (x: number): number => (((Math.floor(x * size) % size) + size) % size), x = (wrap(u) + i + size) % size, y = (wrap(v) + j + size) % size; sum += noise[(y * size + x) * 4 + k]!; } return sum / 9 / 255; };
  const parts = (hex: number): Three => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
  strips.forEach(({ from, to, look }, n) => {
    const [a, b] = [parts(from), parts(to)], left = (n % ACROSS) * WIDE, top = Math.floor(n / ACROSS) * HIGH;
    for (let j = 0; j < HIGH; j++) for (let i = 0; i < WIDE; i++) {
      const inside = (v: number, long: number): number => clamp((v - EDGE) / (long - 2 * EDGE - 1)), t = inside(i, WIDE), across = inside(j, HIGH), seen = a.map((v, k) => v + (b[k]! - v) * t) as Three;
      let light = seen.map((v) => v ** 2.2) as Three;
      if (look === 'wood') {
        // A board is some 20 cm wide, and a metre of it is as long as the strip.
        const shift = 0.52 * (seen[0] * 0.18 + seen[1] * 0.35 + seen[2] * 0.52), u = t * 0.3 + shift, v = across * 0.136 + shift, streak = (read(u, v, 3) - 0.53) * 0.85 + (read(u * 0.71 + 0.19, v * 2.38 + 0.19, 3) - 0.53) * 0.51 + 0.22 * (read(u, v, 0) - 0.5), polish = smooth(0.61, 0.82, read(u, v, 0) + 0.2 * read(u, v, 1));
        light = light.map((c) => c * (1 + streak)) as Three;
        light = light.map((c, k) => c + (c * [1.09, 1.04, 0.91][k]! + [0.021, 0.014, 0.005][k]! - c) * polish) as Three;
      } else if (look === 'metal') light = light.map((c) => c * (1 - 0.22 * smooth(0.45, 0.82, read(t * 0.2, across * 0.1, 1) + read(t * 0.2, across * 0.1, 0) * 0.21))) as Three;
      const o = ((top + j) * SIZE + left + i) * 4;
      for (let k = 0; k < 3; k++) data[o + k] = Math.round(255 * clamp(light[k]!) ** (1 / 2.2));
    }
  });
  return { width: SIZE, height: SIZE, data } as Pixels;
}
