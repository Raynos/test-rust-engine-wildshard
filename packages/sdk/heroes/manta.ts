// Skimmer, the manta of Driftwood, a mount for every hero under water: `out/heroes/manta.wshero`. Its feet are the middle of
// its body: the back is 0.3 above. Five bones without a skin say where the rider crouches and holds on, as on the horse
// (heroes/horse.ts).
//
//   node packages/sdk/src/cli.ts hero manta --room <Driftwood's folder>
//
// The game builds it in code, with the kit for all its small things (its traversalFx.ts). The numbers here are the
// game's own. Nothing here comes from anybody else.
import type { BufferAttribute, BufferGeometry, Color, Matrix4 as Turned } from 'three';
import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import type { HeroLevel } from '../src/hero.ts';
import { blank, clipOf, tallOf, tidy, usedPaints, writeWebp, type Hero, type HeroBone, type HeroClip, type HeroRecipe, type Shot } from '../src/hero-kit.ts';
import { Plain } from '../src/hero-plain.ts';
import type { Pixels } from '../src/png.ts';

type Colour = number | Color | ((p: Vector3) => number);
interface Builder {
  ico(r: number, detail: number, colour: Colour, m?: Turned, o?: { jitter?: number }): Builder;
  cone(r: number, h: number, seg: number, colour: Colour, m?: Turned): Builder;
  octa(r: number, colour: Colour, m?: Turned): Builder;
  quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3, colour: Colour, twoSided?: boolean): Builder;
  tube(points: Vector3[], r0: number, r1: number, seg: number, colour: Colour): Builder;
  build(): BufferGeometry;
}
interface Room { Builder: new (seed?: number) => Builder; T: (...at: number[]) => Turned }

/** Bones: name, what each hangs on, where it is, and radians that it is turned ahead. +Z is ahead, +X its left. */
const BONES = [
  ['body', '', 0, 0, 0],
  ['wing left', 'body', 0.85, 0.02, 0.1], ['wing right', 'body', -0.85, 0.02, 0.1],
  ['tail', 'body', 0, 0, -1.7],
  // The rider's five. In the game (its clip `ride`) they are down on their haunches and bent far ahead, the left foot
  // before the other, the right heel up, both fists on the harness.
  ['seat', 'body', 0, 0.84, -0.17, 1.3],
  ['stirrup left', 'body', 0.18, 0.3, 0.3], ['stirrup right', 'body', -0.2, 0.27, -0.13, 0.7],
  ['rein left', 'body', 0.14, 0.77, 0.53], ['rein right', 'body', -0.14, 0.77, 0.53],
] as const;
type Bone = (typeof BONES)[number][0];

/** Its paints: each is a strip of the picture that goes from one colour to another. `glow`: it shines by itself. */
const PAINTS = [
  { name: 'back', from: 0x24408a, to: 0x3a6ac8, glow: 0 },
  { name: 'dark', from: 0x24408a, to: 0x24408a, glow: 0 },
  { name: 'wing', from: 0x24408a, to: 0x3a6ac8, glow: 0 },
  { name: 'belly', from: 0xf4f8ff, to: 0xf4f8ff, glow: 0 },
  { name: 'eye', from: 0x0a0a18, to: 0x0a0a18, glow: 0 },
  { name: 'light in the eye', from: 0xffffff, to: 0xffffff, glow: 0 },
  { name: 'light', from: 0x7ffff0, to: 0x7ffff0, glow: 1 },
  { name: 'harness', from: 0xe2382e, to: 0xe2382e, glow: 0 },
] as const;
type Paint = (typeof PAINTS)[number]['name'];
const WIDE = 64, HIGH = 8, ROWS = 64;
/** Metres from the middle of a wing's two-sided sheet to either side of it. */
const SHEET = 0.004;
/** The game's own: radians a second that the wings go on at rest, for each metre a second, and with speed up on top; how far they go. */
const FLAPS = { rest: 2.2, more: 0.22, fast: 2.5, wide: 0.34, wider: 0.12 } as const;
/** Metres a second of the clips under way. */
const SWIMS = [['swim slowly', 15, false], ['swim', 24, true]] as const;
const SAMPLES = 64;
/** From afar what is shorter than this, in metres, is left out. */
const FARTHER = [0.3, 0.7] as const;

/** The manta from afar. */
function plain(p: Plain): void {
  const [nose, tail] = [[0, 0.05, 1.95], [0, 0.05, -1.75]] as const, sheet = 0.05;
  for (const s of [1, -1]) {
    const turned = <T>(all: T[]): T[] => (s > 0 ? all : all.reverse()), side = [1.2 * s, 0, 0.1] as const;
    p.face(turned([nose, side, [0, 0.29, 0.1]]), { looks: [0.4 * s, 0.25, 0.7] });
    p.face(turned([side, tail, [0, 0.29, 0.1]]), { looks: [0.4 * s, 0.25, -0.5] });
    p.face(turned([side, nose, [0, -0.29, 0.1]]), { looks: [0.4 * s, -0.25, 0.7] });
    p.face(turned([tail, side, [0, -0.29, 0.1]]), { looks: [0.4 * s, -0.25, -0.5] });
    p.face(turned([[0.85 * s, 0.02, 1.6], [4.75 * s, 0.02, 0.3], [5.3 * s, 0.05, -0.4], [2.75 * s, 0.02, -0.9], [0.85 * s, 0.02, -1.4]]), { both: sheet, looks: [2.4 * s, 0.03, 0.2] });
  }
  p.post([0, 0.03, -1.7], [0, 0, -5.1], 0.12, 3);
}

const recipe: HeroRecipe<Room> = {
  name: 'Manta',
  // The game notes its look on the page as it loads.
  imports: `
import 'data:text/javascript,document.documentElement = { dataset: {} };';
export { Builder, T } from './src/render/geo';`,

  async make({ Builder, T }): Promise<Hero> {
    const at = (name: Bone): number => BONES.findIndex((b) => b[0] === name), stands = BONES.map((b) => new Vector3(b[2], b[3], b[4])), turns = BONES.map((b) => new Quaternion().setFromEuler(new Euler(b[5] ?? 0, 0, 0)));
    const parents = BONES.map((b) => (b[1] ? at(b[1]) : -1));
    const rest: HeroBone[] = BONES.map((b, i) => ({ name: b[0], parent: parents[i]!, move: stands[i]!.clone().sub(parents[i]! < 0 ? new Vector3() : stands[parents[i]!]!), turn: turns[i]!, scale: new Vector3(1, 1, 1), inverse: new Matrix4().compose(stands[i]!, turns[i]!, new Vector3(1, 1, 1)).invert() }));
    const paintOf = (name: Paint): number => PAINTS.findIndex((p) => p.name === name), V = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

    // ---- the shapes, each as the game makes it
    interface Corner { at: Vector3; normal: Vector3; paint: number; along: number; bone: number }
    const corners: Corner[][] = [], pieces: { first: number; many: number; long: number }[] = [];
    /** `off`: metres along its own side, where a sheet is there for both. */
    const add = (bone: Bone, make: (b: Builder) => Builder, paint: (middle: Vector3) => Paint, along: (p: Vector3) => number = () => 0.5, off = 0): void => {
      const g = make(new Builder(83)).build(), [position, normal] = [g.getAttribute('position') as BufferAttribute, g.getAttribute('normal') as BufferAttribute], first = corners.length, from = stands[at(bone)]!, low = V(1e9, 1e9, 1e9), high = V(-1e9, -1e9, -1e9);
      const index = g.index ? [...(g.index.array as ArrayLike<number> & Iterable<number>)] : Array.from({ length: position.count }, (_, i) => i);
      for (let i = 0; i < index.length; i += 3) {
        const three = [0, 1, 2].map((k) => ({ at: V(0, 0, 0).fromBufferAttribute(position, index[i + k]!), normal: V(0, 0, 0).fromBufferAttribute(normal, index[i + k]!).normalize() })), middle = three.reduce((s, v) => s.add(v.at), V(0, 0, 0)).divideScalar(3), side = three[1]!.at.clone().sub(three[0]!.at).cross(three[2]!.at.clone().sub(three[0]!.at)).normalize();
        corners.push(three.map((v) => { low.min(v.at); high.max(v.at); return { at: v.at.clone().addScaledVector(side, off).add(from), normal: v.normal, paint: paintOf(paint(middle)), along: Math.max(0, Math.min(1, along(v.at))), bone: at(bone) }; }));
      }
      pieces.push({ first, many: corners.length - first, long: high.distanceTo(low) });
    };
    const any = 0xffffff;
    add('body', (b) => b.ico(1, 1, any, T(0, 0, 0.1, 0, 0, 0, 1.25, 0.3, 1.9), { jitter: 0 }), (m) => (m.y < -0.02 ? 'belly' : 'back'), (p) => p.z * 0.3 + 0.5);
    for (const s of [1, -1]) {
      add('body', (b) => b.cone(0.2, 0.9, 4, any, T(0.45 * s, -0.02, 1.9, 1.35, 0, -0.25 * s, 1, 1, 0.5)), () => 'dark');
      add('body', (b) => b.ico(0.12, 0, any, T(0.72 * s, 0.1, 1.35)), () => 'eye');
      add('body', (b) => b.ico(0.05, 0, any, T(0.76 * s, 0.14, 1.42)), () => 'light in the eye');
      for (let i = 0; i < 3; i++) add('body', (b) => b.octa(0.1, any, T((0.3 + i * 0.22) * s, 0.27 - i * 0.03, 0.3 - i * 0.5)), () => 'light');
      const wing: Bone = s > 0 ? 'wing left' : 'wing right';
      add(wing, (b) => b.quad(V(0, 0.08, 1.5), V(3.9 * s, 0.02, 0.2), V(1.9 * s, 0, -1), V(0, 0.06, -1.5), any, true), () => 'wing', undefined, SHEET);
      add(wing, (b) => b.quad(V(0, -0.06, 1.5), V(3.9 * s, -0.02, 0.2), V(1.9 * s, -0.04, -1), V(0, -0.08, -1.5), any, true), () => 'belly', undefined, SHEET);
      add(wing, (b) => b.quad(V(3.9 * s, 0.03, 0.2), V(4.5 * s, 0.03, -0.5), V(3.2 * s, 0.03, -0.4), V(3 * s, 0.03, -0.1), any, true), () => 'light', undefined, SHEET);
    }
    add('tail', (b) => b.tube([V(0, 0, 0), V(0, 0.05, -1.6), V(0, 0, -3.4)], 0.12, 0.02, 4, any), () => 'dark');
    add('body', (b) => b.tube(Array.from({ length: 19 }, (_, i) => { const a = (i / 18) * Math.PI * 2; return V(Math.cos(a) * 1.27, 0.03 + Math.sin(a) * 0.35, 0.55); }), 0.1, 0.1, 5, any), () => 'harness');

    // Corners that are alike in all are one.
    const list: Corner[] = [], index: number[] = [], found = new Map<string, number>();
    for (const v of corners.flat()) {
      const key = [...v.at.toArray().map((x) => x.toFixed(4)), ...v.normal.toArray().map((x) => x.toFixed(2)), v.paint, v.along.toFixed(3), v.bone].join(' ');
      let i = found.get(key);
      if (i === undefined) { i = list.length; found.set(key, i); list.push(v); }
      index.push(i);
    }
    const whole = { surface: blank(list.length), index: Uint32Array.from(index) }, paints: Hero['paints'][number][] = [{ name: 'painted', colour: [1, 1, 1] }];
    list.forEach((v, i) => {
      const s = whole.surface;
      s.position.set(v.at.toArray(), i * 3); s.normal.set(v.normal.toArray(), i * 3);
      s.uv.set([(0.5 + v.along * (WIDE - 1)) / WIDE, (v.paint + 0.5) * HIGH / ROWS], i * 2);
      s.finish.set([0, 0.85, PAINTS[v.paint]!.glow], i * 3);
      s.bones[i * 4] = v.bone; s.weights[i * 4] = 1;
    });
    console.log(`  ${index.length / 3} triangles with ${list.length} corners`);
    const farther = (least: number): Uint32Array => Uint32Array.from(pieces.filter((p) => p.long >= least).flatMap((p) => index.slice(p.first * 3, (p.first + p.many) * 3)));
    const levels: HeroLevel[] = [{ index: whole.index, error: 0 }, { index: farther(FARTHER[0]), error: 0.03 }, { index: farther(FARTHER[1]), error: 0.06 }];
    const last = new Plain({ ...whole, kind: (v) => list[v]!.paint }); plain(last);
    const far = last.behind(levels), { surface, levels: light } = tidy(far.surface, far.levels);

    // ---- the movements, as the game's own code has them
    const shot = (flap: number, wide: number): Shot => {
      const all = rest.map((b) => ({ move: b.move.clone(), turn: b.turn.clone() })), up = Math.sin(flap) * wide;
      all[at('wing left')]!.turn.setFromEuler(new Euler(0, 0, up)); all[at('wing right')]!.turn.setFromEuler(new Euler(0, 0, -up));
      all[at('tail')]!.turn.setFromEuler(new Euler(Math.sin(flap - 1) * 0.12, Math.sin(flap * 0.5) * 0.25, 0));
      return all;
    };
    // The tail takes two beats of the wings to be where it was.
    const TWO = 4 * Math.PI, film = (wide: number): Shot[] => Array.from({ length: SAMPLES }, (_, i) => shot((TWO * i) / SAMPLES, wide));
    const clips: HeroClip[] = [clipOf({ name: 'idle', drive: 'time', seconds: TWO / FLAPS.rest, speed: 0, from: 0 }, film(FLAPS.wide), rest)];
    for (const [name, speed, fast] of SWIMS) {
      const seconds = TWO / (FLAPS.rest + FLAPS.more * speed + (fast ? FLAPS.fast : 0));
      clips.push(clipOf({ name, drive: 'stride', seconds, speed, from: 0, strides: 1, stride: seconds * speed, feet: [0, 0.5, 0.5, 0] }, film(FLAPS.wide + (fast ? FLAPS.wider : 0)), rest));
    }
    return { name: recipe.name, tall: tallOf(whole.surface, rest), bones: rest, paints: usedPaints(surface, paints), surface, levels: light, clips, picture: writeWebp(picture(), 100) };
  },
};
export default recipe;

/** A strip for each paint. The game mixes its colours by how much light they are, and not as they stand in a picture. */
function picture(): Pixels {
  const data = new Uint8Array(WIDE * ROWS * 4).fill(255), light = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), shown = (v: number): number => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
  const parts = (hex: number): number[] => [16, 8, 0].map((by) => light(((hex >> by) & 255) / 255));
  PAINTS.forEach((p, row) => {
    const [from, to] = [parts(p.from), parts(p.to)];
    for (let j = row * HIGH; j < (row + 1) * HIGH; j++) for (let i = 0; i < WIDE; i++) for (let k = 0; k < 3; k++) data[(j * WIDE + i) * 4 + k] = shown(from[k]! + (to[k]! - from[k]!) * (i / (WIDE - 1)));
  });
  return { width: WIDE, height: ROWS, data } as Pixels;
}
