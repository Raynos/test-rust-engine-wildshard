// Who lives at the quarry: its keeper, Old Gaffer, and the dog Flint. `npx wshard life quarry-tarn` makes out/quarry-tarn.wslife of it.
// Both began as the starter figures of `wshard new`. Their clothes, their round and their words are this zone's own.
import { person, type Ground, type Leg as Part, type LifeRecipe, type Place, type Step } from '@engine2/sdk/life';
import { Bodies, bonesOf, still, walk, type Bones, type Gait, type Leg, type Stick } from './bodies.ts';

// ---- somebody. Metres; left is +x, since they look along +z

const HUMAN: Bones = {
  hips: [undefined, [0, 0.94, 0]], chest: ['hips', [0, 1.08, 0]], head: ['chest', [0, 1.5, 0]],
  armL: ['chest', [0.19, 1.4, 0]], foreL: ['armL', [0.21, 1.13, 0]], armR: ['chest', [-0.19, 1.4, 0]], foreR: ['armR', [-0.21, 1.13, 0]],
  legL: ['hips', [0.1, 0.9, 0]], shinL: ['legL', [0.1, 0.49, 0]], footL: ['shinL', [0.1, 0.08, 0]], legR: ['hips', [-0.1, 0.9, 0]], shinR: ['legR', [-0.1, 0.49, 0]], footR: ['shinR', [-0.1, 0.08, 0]],
};
const COAT = '#46566a', TROUSERS = '#5a4b3a', SKIN = '#b98566', HAIR = '#c9c5bb', BOOT = '#2b2320', CAP = '#6e3f2c';
const both = (make: (side: 'L' | 'R', x: 1 | -1) => Stick[]): Stick[] => [...make('L', 1), ...make('R', -1)];
const SOMEBODY: Stick[] = [
  { bone: 'hips', from: [0, 0.93, 0], to: [0, 0.99, 0], thick: [0.158, 0.15], flat: 0.74, colour: TROUSERS },
  { bone: 'chest', from: [0, 1.05, 0], to: [0, 1.33, 0], thick: [0.162, 0.175], flat: 0.74, colour: COAT },
  { bone: 'chest', from: [0, 1.42, 0], to: [0, 1.52, 0], thick: [0.065, 0.055], colour: SKIN },
  { bone: 'head', from: [0, 1.59, 0.015], to: [0, 1.67, 0], thick: [0.075, 0.098], colour: SKIN, rough: 0.6 },
  { bone: 'head', from: [0, 1.7, -0.022], to: [0, 1.62, -0.045], thick: [0.099, 0.085], colour: HAIR },
  // A beard down to the collar, and a flat cap with a peak.
  { bone: 'head', from: [0, 1.585, 0.062], to: [0, 1.53, 0.07], thick: [0.064, 0.04], colour: HAIR },
  { bone: 'head', from: [0, 1.735, -0.012], to: [0, 1.745, 0.03], thick: [0.104, 0.098], colour: CAP }, { bone: 'head', from: [0, 1.722, 0.09], to: [0, 1.716, 0.135], thick: [0.05, 0.034], colour: CAP },
  { bone: 'head', from: [0, 1.645, 0.09], to: [0, 1.615, 0.105], thick: [0.012, 0.017], colour: SKIN, rough: 0.6 },
  ...both((s, x) => [
    { bone: 'head', from: [0.036 * x, 1.66, 0.088], to: [0.036 * x, 1.662, 0.088], thick: [0.012, 0.012], colour: '#1b1512', rough: 0.2 },
    { bone: `arm${s}`, from: [0.19 * x, 1.39, 0], to: [0.21 * x, 1.13, 0], thick: [0.062, 0.048], colour: COAT },
    { bone: `fore${s}`, from: [0.21 * x, 1.13, 0], to: [0.215 * x, 0.92, 0.02], thick: [0.048, 0.038], colour: COAT },
    { bone: `fore${s}`, from: [0.215 * x, 0.87, 0.025], to: [0.21 * x, 0.8, 0.035], thick: [0.038, 0.03], colour: SKIN },
    { bone: `leg${s}`, from: [0.1 * x, 0.88, 0], to: [0.1 * x, 0.49, 0], thick: [0.088, 0.062], colour: TROUSERS },
    { bone: `shin${s}`, from: [0.1 * x, 0.49, 0], to: [0.1 * x, 0.13, 0], thick: [0.062, 0.05], colour: TROUSERS },
    { bone: `foot${s}`, from: [0.1 * x, 0.052, -0.03], to: [0.105 * x, 0.045, 0.13], thick: [0.052, 0.045], colour: BOOT, rough: 0.5 },
  ]),
];
const LEGS: Leg[] = [{ hip: 'legL', knee: 'shinL', ankle: 'footL', begins: 0, bends: 1 }, { hip: 'legR', knee: 'shinR', ankle: 'footR', begins: 0.5, bends: 1 }];
const wave = (u: number, times = 1, later = 0): number => Math.sin(2 * Math.PI * (u * times + later));

// ---- a dog

const DOG: Bones = {
  body: [undefined, [0, 0.46, 0]], neck: ['body', [0, 0.52, 0.24]], head: ['neck', [0, 0.66, 0.36]], tail: ['body', [0, 0.53, -0.3]],
  foreL: ['body', [0.075, 0.44, 0.2]], pawFL: ['foreL', [0.075, 0.23, 0.2]], toeFL: ['pawFL', [0.075, 0.03, 0.2]], foreR: ['body', [-0.075, 0.44, 0.2]], pawFR: ['foreR', [-0.075, 0.23, 0.2]], toeFR: ['pawFR', [-0.075, 0.03, 0.2]],
  hindL: ['body', [0.075, 0.44, -0.24]], pawHL: ['hindL', [0.075, 0.23, -0.24]], toeHL: ['pawHL', [0.075, 0.03, -0.24]], hindR: ['body', [-0.075, 0.44, -0.24]], pawHR: ['hindR', [-0.075, 0.23, -0.24]], toeHR: ['pawHR', [-0.075, 0.03, -0.24]],
};
const FUR = '#6f747a', PALE = '#c9c8c2', DARK = '#1b1512';
const paw = (upper: string, lower: string, toe: string, x: number, z: number): Stick[] => [
  { bone: upper, from: [x, 0.42, z], to: [x, 0.23, z], thick: [0.062, 0.036], colour: FUR }, { bone: lower, from: [x, 0.23, z], to: [x, 0.05, z], thick: [0.034, 0.026], colour: FUR },
  { bone: toe, from: [x, 0.028, z], to: [x, 0.026, z + 0.045], thick: [0.028, 0.026], colour: PALE },
];
const HOUND: Stick[] = [
  { bone: 'body', from: [0, 0.47, 0.17], to: [0, 0.49, -0.22], thick: [0.13, 0.105], colour: FUR }, { bone: 'body', from: [0, 0.44, 0.25], to: [0, 0.4, 0.16], thick: [0.075, 0.09], colour: PALE },
  { bone: 'neck', from: [0, 0.52, 0.24], to: [0, 0.66, 0.35], thick: [0.088, 0.07], colour: FUR }, { bone: 'head', from: [0, 0.69, 0.36], to: [0, 0.68, 0.42], thick: [0.082, 0.07], colour: FUR },
  { bone: 'head', from: [0, 0.665, 0.45], to: [0, 0.655, 0.54], thick: [0.042, 0.032], colour: PALE }, { bone: 'head', from: [0, 0.672, 0.565], to: [0, 0.67, 0.568], thick: [0.016, 0.016], colour: DARK, rough: 0.3 },
  ...[1, -1].flatMap((x): Stick[] => [
    { bone: 'head', from: [0.034 * x, 0.712, 0.462], to: [0.034 * x, 0.713, 0.462], thick: [0.012, 0.012], colour: DARK, rough: 0.2 }, { bone: 'head', from: [0.062 * x, 0.745, 0.35], to: [0.09 * x, 0.67, 0.36], thick: [0.026, 0.02], colour: '#4b4f55' },
  ]),
  { bone: 'tail', from: [0, 0.53, -0.3], to: [0, 0.68, -0.45], thick: [0.032, 0.014], colour: FUR },
  ...paw('foreL', 'pawFL', 'toeFL', 0.075, 0.2), ...paw('foreR', 'pawFR', 'toeFR', -0.075, 0.2), ...paw('hindL', 'pawHL', 'toeHL', 0.075, -0.24), ...paw('hindR', 'pawHR', 'toeHR', -0.075, -0.24),
];
const PAWS: Leg[] = [['foreL', 'pawFL', 'toeFL', 0.25, -1], ['hindL', 'pawHL', 'toeHL', 0, 1], ['foreR', 'pawFR', 'toeFR', 0.75, -1], ['hindR', 'pawHR', 'toeHR', 0.5, 1]].map(([hip, knee, ankle, begins, bends]) => ({ hip, knee, ankle, begins, bends }) as Leg);

// ---- what they do

const PACE = 1, STROLL: Gait = { speed: PACE, seconds: 1, down: 0.6, lift: 0.08, sink: 0.038, bob: 0.018 }, TROT: Gait = { speed: PACE, seconds: 0.62, down: 0.55, lift: 0.06, sink: 0.045, bob: 0.006 };
const wags = (u: number, times: number): readonly [number, number, number] => [0, 0.5 * wave(u, times), 0];
const moves = [
  still('stands', HUMAN, 4, (u) => ({ chest: [0.015 * wave(u), 0, 0], head: [0.02 * wave(u), 0.12 * wave(u, 1, 0.2), 0], armL: [0.04, 0, 0.05], foreL: [-0.18, 0, 0.03], armR: [0.04, 0, -0.05], foreR: [-0.18, 0, -0.03] })),
  walk('strolls', HUMAN, LEGS, STROLL, (u) => ({ chest: [0.04, 0.08 * wave(u, 1, 0.1), 0], head: [0.02, 0, 0], armL: [0.42 * wave(u, 1, 0.1), 0, 0.05], foreL: [0.42 * wave(u, 1, 0.1) - 0.3, 0, 0.03], armR: [-0.42 * wave(u, 1, 0.1), 0, -0.05], foreR: [-0.42 * wave(u, 1, 0.1) - 0.3, 0, -0.03] })),
  still('talks', HUMAN, 3, (u) => ({ chest: [0.02, 0.04 * wave(u), 0], head: [0.05 * wave(u, 3), 0.06 * wave(u), 0.03 * wave(u, 2)], armL: [0.04, 0, 0.05], foreL: [-0.25, 0, 0.03], armR: [-0.35 + 0.1 * wave(u, 2), 0, -0.1], foreR: [-1.35 + 0.25 * wave(u, 2, 0.15), 0.2 * wave(u), -0.05] })),
  still('waits', DOG, 4, (u) => ({ head: [0.04 * wave(u, 2), 0.25 * wave(u), 0], tail: wags(u, 6) })),
  walk('trots', DOG, PAWS, TROT, (u) => ({ neck: [0.04 * wave(u, 2), 0, 0], tail: wags(u, 1) })),
];
const [STANDS, STROLLS, TALKS, WAITS, TROTS] = [0, 1, 2, 3, 4] as const;

/** From one place to another and back, with a stop at both. Whoever has the same places and times stays beside the other. */
function round(ground: Ground, from: readonly [number, number], to: readonly [number, number], does: number, waits: number): Part[] {
  const [dx, dz] = [to[0] - from[0], to[1] - from[1]], long = Math.hypot(dx, dz), many = Math.ceil(long), yaw = Math.atan2(dx, dz);
  // The highest thing at a place. Under a roof, begin to look from below it.
  const at = (part: number, looks: number): Place => {
    const x = from[0] + dx * part, z = from[1] + dz * part, y = ground.under(x, z, 1000, 2000);
    if (y === undefined) throw new Error(`Nothing solid to stand on at ${x.toFixed(1)}, ${z.toFixed(1)}.\n  Fix: send them somewhere else, or make the ground solid and build the zone again`);
    return { x, y, z, yaw: looks };
  };
  const way = Array.from({ length: many + 1 }, (_, i): Step => ({ ...at(i / many, yaw), seconds: long / many / PACE }));
  return [{ at: at(0, 0), seconds: 12, does: waits }, { way, does }, { at: at(1, 0), seconds: 8, does: waits }, { way, does, back: true }];
}

export default {
  imports: '',   // nothing of another program
  async make(_room, _folder, ground) {
    const bodies = new Bodies(), somebody = bodies.add(HUMAN, SOMEBODY), hound = bodies.add(DOG, HOUND);
    return {
      zone: 'quarry-tarn', skeletons: [bonesOf(HUMAN), bonesOf(DOG)], looks: [[]], moves: moves.map((m, i) => ({ ...m, skeleton: i < WAITS ? 0 : 1 })), corners: bodies.corners,
      forms: [{ levels: somebody, until: [7, 18, 50], tall: 1.8, round: 0.6, skeleton: 0 }, { levels: hound, until: [5, 13, 36], tall: 0.8, round: 0.7, skeleton: 1 }],
      shading: 'fn body_look(b: BodyIn) -> BodyOut {\n  return BodyOut(b.colour.rgb * b.colour.rgb, 0.0, b.colour.a, 1.0, vec3f(0.0), true, 0.6);\n}\n',
      actors: [
        // From the hut's door to the jetty and back, along a line where nothing stands.
        person({ id: 'gaffer', name: 'Old Gaffer', role: 'Keeper of the quarry', form: 0, look: 0, talks: TALKS, plan: round(ground, [13, 11], [5.5, -27], STROLLS, STANDS), says: [
          { says: 'Mind the edge, the slate is wet. Looking for something?', when: [['times', '=', 0]], answers: [{ says: 'What was dug here?', next: 2 }, { says: 'Does the hoist still go?', next: 3 }, { says: 'Only looking.' }] },
          { says: 'Back again? The tarn is best when the sun is low.', next: -1 },
          { says: 'Roofs. Half the valley sleeps under this hill. Then the rain came, and nobody pumped any more.', next: -1 },
          { says: 'All by itself. Up the three steps in half a minute. Stand in the middle, and don\'t lean out.', next: -1 },
        ] }),
        person({ id: 'flint', name: 'Flint', role: 'Dog', form: 1, look: 0, talks: WAITS, manner: { word: 'Pet', eyes: 0.6, hint: 1.05 }, plan: round(ground, [14, 11.2], [6.5, -26.8], TROTS, WAITS), says: [{ says: 'Flint drops a flat stone at your feet.' }] }),
      ],
    };
  },
} satisfies LifeRecipe;
