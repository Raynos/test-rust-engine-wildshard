// A hero out of plain code, from the same things as whoever lives in a zone (`life.ts`): bones, corners, and moments of all
// bones. So the rounded sticks of a zone's `people/bodies.ts` do for both, and no game is needed for either.
//
// Here is also what the engine looks for in a hero, and what a hero from outside may cost. The engine has both in Rust,
// crates/hero/src/play.rs and strict.rs, and `test/hero-code.test.ts` compares them with the lists below.
import { Matrix4, Quaternion, Vector3 } from 'three';
import { JOINTS, type Drive, type Hero, type HeroBone, type HeroClip, type HeroPaint, type HeroPicture, type HeroSurface, type Joint } from './hero.ts';
import { beyond, blank, clipOf, tallOf, tidy, type Shot } from './hero-kit.ts';
import { WHITE, type Bone, type Corners, type Move } from './life.ts';

export type { Hero } from './hero.ts';
export type { HeroRecipe } from './hero-kit.ts';

export interface Movement {
  name: string; drive: Drive;
  /** It goes on top of another movement. */
  added?: true;
  /** Without a movement of their own a hero borrows the engine's, fitted to their joints. */
  lent?: true;
  what: string;
}
/** All that the engine asks a hero for by name. Whatever is missing, a hero does without. Ways of walking aren't here: they may have any name. */
export const MOVEMENTS: readonly Movement[] = [
  { name: 'idle', drive: 'time', what: 'stands' },
  { name: 'jump', drive: 'rise', what: 'goes up; its highest hands reach for an edge' },
  { name: 'second jump', drive: 'rise', what: 'jumps again in the air, or else as before' },
  { name: 'fall', drive: 'fall', what: 'falls; goes round after its beginning' },
  { name: 'land', drive: 'time', added: true, what: 'gives in the knees after a fall' },
  { name: 'glide', drive: 'time', lent: true, what: 'lies on the air' },
  { name: 'tread', drive: 'time', lent: true, what: 'stays in one place in the water' },
  { name: 'swim', drive: 'time', lent: true, what: 'swims on top of the water' },
  { name: 'hover', drive: 'time', lent: true, what: 'stays in one place under water' },
  { name: 'dive', drive: 'time', lent: true, what: 'swims under water' },
  { name: 'ride', drive: 'time', what: 'stands sideways on their own board' },
  { name: 'ride left', drive: 'time', added: true, what: 'a curve to the left on it' },
  { name: 'ride right', drive: 'time', added: true, what: 'a curve to the right on it' },
  { name: 'ride fast', drive: 'time', added: true, what: 'full speed on it' },
  { name: 'ride low', drive: 'time', added: true, what: 'deep in the knees on it' },
  { name: 'turn left', drive: 'time', added: true, what: 'a boat: the helm to the left' },
  { name: 'turn right', drive: 'time', added: true, what: 'a boat: the helm to the right' },
  { name: 'sail left', drive: 'time', added: true, what: 'a boat: the sail to the left' },
  { name: 'sail right', drive: 'time', added: true, what: 'a boat: the sail to the right' },
];
/** So many ways of walking at most, from slow to fast. The engine mixes the two whose speeds are nearest. */
export const STRIDES = 4;
/** Bones that it asks for by name, beside the joints: the board, and its wheel. */
export const BOARD_BONES = ['board', 'board wheel'] as const;

/** The most of each that a hero from outside may have. */
export const HERO_MOST = { corners: 60_000, 'corners of triangles': 300_000, levels: 8, bones: 72, paints: 64, clips: 32, tracks: 2_000 } as const;
/** Moments of single bones, in all movements together. */
export const MOST_POSES = 300_000;
/** What of a hero is too much, a sentence for each. */
export function tooMuch(hero: Hero): string[] {
  const sum = (all: readonly number[]): number => all.reduce((a, b) => a + b, 0), count = (n: number): string => n.toLocaleString('en-US');
  const has: Record<keyof typeof HERO_MOST, number> = {
    corners: hero.surface.paint.length, 'corners of triangles': sum(hero.levels.map((l) => l.index.length)), levels: hero.levels.length, bones: hero.bones.length, paints: hero.paints.length,
    clips: hero.clips.length, tracks: sum(hero.clips.map((c) => c.tracks.length)),
  };
  const poses = sum(hero.clips.map((c) => c.samples * c.tracks.length));
  return [
    ...(Object.keys(HERO_MOST) as (keyof typeof HERO_MOST)[]).filter((k) => has[k] > HERO_MOST[k]).map((k) => `${hero.name} has ${count(has[k])} ${k}, and ${count(HERO_MOST[k])} are the most`),
    ...(poses > MOST_POSES ? [`${hero.name}'s movements hold ${count(poses)} moments of single bones, and ${count(MOST_POSES)} are the most: make them shorter, or with fewer moments`] : []),
  ];
}
/** What the engine would ask this hero for and not find: what it lends them, and what they do without. */
export const lacks = (hero: Hero): { lent: string[]; without: string[] } => {
  const board = hero.bones.some((b) => b.name === BOARD_BONES[0]), gone = MOVEMENTS.filter((m) => !hero.clips.some((c) => c.name === m.name) && !/^(turn|sail) /.test(m.name) && (board || !m.name.startsWith('ride')));
  return { lent: gone.filter((m) => m.lent).map((m) => m.name), without: gone.filter((m) => !m.lent).map((m) => m.name) };
};

/** A movement as in `life.ts`. Its name says what it is for: one of `MOVEMENTS`, or else it is a way of walking, by its speed. */
export interface HeroMove extends Move {
  /** The moment from which it goes round, if not from the first: `fall` has a beginning that comes once. */
  from?: number;
  /** Walking: the part of a round for which a foot stays on the ground. The left one comes down as it begins, the right one half a round later. */
  down?: number;
}
export interface HeroBody {
  name: string;
  /** Parents first. The 17 joints that all heroes share are found by their names: 'hips', 'upper arm left' and so on. */
  bones: readonly Bone[];
  /** `colour`: red, green and blue as roots of linear light, then how rough. `stuff`: how much metal, then light of its own, from 0 to 1. */
  corners: Corners;
  /** Four, the finest first: near, from 20 m, and two for a crowd, from about 15 and 60 m. */
  levels: readonly Uint32Array[];
  moves: readonly HeroMove[];
  /** Without one the colours of the corners are all there is. */
  picture?: HeroPicture;
}

const ONE = (): Vector3 => new Vector3(1, 1, 1), isJoint = (name: string | undefined): name is Joint => (JOINTS as readonly (string | undefined)[]).includes(name);

/** Every bone from its parent, out of a moment that says where each brings the resting surface. */
function shotOf(moment: Float32Array, rest: readonly HeroBone[], who: string): Shot {
  if (moment.length !== rest.length * 12) throw new Error(`A moment of '${who}' has ${moment.length} numbers, and ${rest.length} bones need ${rest.length * 12}`);
  const world = rest.map((b, i) => { const rows = [...moment.subarray(i * 12, i * 12 + 12), 0, 0, 0, 1]; return new Matrix4().fromArray(rows).transpose().multiply(b.inverse.clone().invert()); });
  return world.map((m, i) => {
    const up = rest[i]!.parent, move = new Vector3(), turn = new Quaternion(), size = new Vector3();
    (up < 0 ? m.clone() : world[up]!.clone().invert().multiply(m)).decompose(move, turn, size);
    if (size.distanceTo(ONE()) > 1e-3) throw new Error(`In '${who}' the bone '${rest[i]!.name}' changes its size.\n  Fix: only turn and move bones`);
    return { move, turn };
  });
}

function clipFrom(m: HeroMove, rest: readonly HeroBone[]): HeroClip {
  const known = MOVEMENTS.find((o) => o.name === m.name), drive = known?.drive ?? 'stride', bad = (what: string, fix: string): never => { throw new Error(`The movement '${m.name}' ${what}.\n  Fix: ${fix}`); };
  if (!m.moments.length || !(m.seconds > 0)) bad('has no moments or no seconds', 'give it both');
  if (!known && !(m.loops && m.speed > 0)) bad('is none that the engine asks for, and no way of walking', `call it one of ${MOVEMENTS.map((o) => o.name).join(', ')}; or let it go round, with a speed`);
  if ((drive === 'rise' || drive === 'fall') && !(m.speed > 0)) bad('has no speed', drive === 'rise' ? 'give the metres a second upwards with which a jump begins, such as 7.6' : 'give the metres a second downwards at which it goes round, such as 9');
  const from = drive === 'stride' ? 0 : drive === 'fall' ? m.from ?? 0 : m.from ?? (m.loops ? 0 : undefined), down = m.down ?? 0.5;
  if (from !== undefined && !(Number.isInteger(from) && from >= 0 && from < m.moments.length)) bad(`goes round from moment ${from}, and it has ${m.moments.length}`, 'count from 0');
  let shots = m.moments.map((at) => shotOf(at, rest, m.name));
  // On top of another pose: only what differs from the resting body.
  if (known?.added) shots = beyond(shots, shots.map(() => [...rest]));
  return clipOf({
    name: m.name, drive, seconds: m.seconds, speed: m.speed, ...(known?.added ? { added: true } : {}), ...(from === undefined ? {} : { from }),
    ...(drive === 'stride' ? { strides: 1, stride: m.speed * m.seconds, feet: [0, 0.5, down % 1, (0.5 + down) % 1] as const } : {}),
  }, shots, rest);
}

/** Everything that a `.wshero` holds, for `make` of a recipe with `imports: ''`. */
export function heroOf(body: HeroBody): Hero {
  const { name, bones, corners: c, levels, moves } = body, at = bones.map((b) => new Vector3().fromArray([...b.joint]));
  const gone = JOINTS.filter((j) => !bones.some((b) => b.name === j));
  if (gone.length) throw new Error(`${name} has no bone called ${gone.map((j) => `'${j}'`).join(', ')}, and the engine moves every hero by these joints.\n  Fix: give each a bone of that name`);
  if (levels.length !== 4) throw new Error(`${name} has ${levels.length} levels, and a hero needs four: near, from 20 m, and two for a crowd`);
  const walks = moves.filter((m) => !MOVEMENTS.some((o) => o.name === m.name)), twice = moves.find((m, i) => moves.findIndex((o) => o.name === m.name) < i);
  if (walks.length > STRIDES) throw new Error(`${name} has ${walks.length} ways of walking (${walks.map((m) => m.name).join(', ')}), and the engine takes ${STRIDES}`);
  if (twice) throw new Error(`${name} has two movements called '${twice.name}'`);
  // At rest no bone is turned: each only stands at its joint.
  const rest = bones.map((b, i): HeroBone => ({
    name: b.name ?? `bone ${i}`, parent: b.parent ?? -1, ...(isJoint(b.name) ? { joint: b.name } : {}), move: b.parent === undefined ? at[i]!.clone() : at[i]!.clone().sub(at[b.parent]!), turn: new Quaternion(), scale: ONE(),
    inverse: new Matrix4().makeTranslation(-at[i]!.x, -at[i]!.y, -at[i]!.z),
  }));
  const n = c.kind.length, surface: HeroSurface = blank(n), paints: HeroPaint[] = [], known = new Map<string, number>();
  surface.position.set(c.position); surface.normal.set(c.normal); surface.uv.set(c.uv); surface.bones.set(c.bones); surface.weights.set(c.weights);
  // Only of the corners that this body has: others may stand in the same list.
  for (const v of new Set(levels.flatMap((l) => [...l]))) {
    const colour = [0, 1, 2].map((k) => Math.round(c.colour[v * 4 + k]! ** 2 * 1e4) / 1e4) as [number, number, number], key = colour.join();
    let paint = known.get(key);
    if (paint === undefined) { known.set(key, paint = paints.length); paints.push({ name: `paint ${paint}`, colour }); }
    surface.paint[v] = Math.min(paint, 255);
    surface.finish.set([c.stuff[v * 3]!, c.colour[v * 4 + 3]!, c.stuff[v * 3 + 1]!], v * 3);
  }
  if (paints.length > HERO_MOST.paints) throw new Error(`${name} has ${paints.length} colours, and ${HERO_MOST.paints} are the most.\n  Fix: let parts share them`);
  const { surface: own, levels: light } = tidy(surface, levels.map((index) => ({ index, error: 0 })));
  return { name, tall: tallOf(own, rest), bones: rest, paints, surface: own, levels: light, clips: moves.map((m) => clipFrom(m, rest)), picture: body.picture ?? { bytes: Buffer.from(WHITE, 'base64'), width: 4, height: 4 } };
}
