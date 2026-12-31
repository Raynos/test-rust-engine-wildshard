// Whom one is at the quarry: somebody who splits slate, with sleeves rolled up, an apron and a straw hat.
// `npx wshard hero quarry-tarn/heroes/slate-splitter.ts` makes out/heroes/slate-splitter.wshero of it, and zone.ts asks for it.
// It began as the walker of `wshard new`. Clothes, stance and pace are this zone's own.
import { heroOf, type HeroMove, type HeroRecipe } from '@engine2/sdk/hero-code';
import { Bodies, bonesOf, pose, still, walk, type Bones, type Leg, type Stick, type Turns } from '../people/bodies.ts';

// ---- the body. Metres; left is +x, since it looks along +z. These 17 names are how the engine finds the joints: keep them.

const BONES: Bones = {
  hips: [undefined, [0, 0.94, 0]], spine: ['hips', [0, 1.04, 0]], chest: ['spine', [0, 1.2, 0]], neck: ['chest', [0, 1.45, 0]], head: ['neck', [0, 1.54, 0]],
  'upper arm left': ['chest', [0.19, 1.4, 0]], 'forearm left': ['upper arm left', [0.21, 1.13, 0]], 'hand left': ['forearm left', [0.215, 0.89, 0.02]],
  'upper arm right': ['chest', [-0.19, 1.4, 0]], 'forearm right': ['upper arm right', [-0.21, 1.13, 0]], 'hand right': ['forearm right', [-0.215, 0.89, 0.02]],
  'thigh left': ['hips', [0.1, 0.9, 0]], 'shin left': ['thigh left', [0.1, 0.49, 0]], 'foot left': ['shin left', [0.1, 0.08, 0]],
  'thigh right': ['hips', [-0.1, 0.9, 0]], 'shin right': ['thigh right', [-0.1, 0.49, 0]], 'foot right': ['shin right', [-0.1, 0.08, 0]],
};
const SHIRT = '#a8a08c', APRON = '#6b4a30', TROUSERS = '#3d4650', SKIN = '#a8744f', KERCHIEF = '#8e3b2e', HAIR = '#3b2a20', STRAW = '#c9ad6e', BOOT = '#2b2320';
const STICKS: Stick[] = [
  { bone: 'hips', from: [0, 0.93, 0], to: [0, 0.99, 0], thick: [0.158, 0.15], flat: 0.74, colour: TROUSERS },
  { bone: 'spine', from: [0, 1.05, 0], to: [0, 1.18, 0], thick: [0.164, 0.162], flat: 0.74, colour: SHIRT },
  { bone: 'chest', from: [0, 1.18, 0], to: [0, 1.33, 0], thick: [0.163, 0.176], flat: 0.74, colour: SHIRT },
  // A leather apron: its bib on the chest, the rest from the belt down to the thighs. It hangs on the hips, and is short enough to run in.
  { bone: 'chest', from: [0, 1.17, 0.034], to: [0, 1.3, 0.034], thick: [0.12, 0.1], flat: 0.92, colour: APRON }, { bone: 'spine', from: [0, 1.04, 0.02], to: [0, 1.16, 0.026], thick: [0.158, 0.146], flat: 0.8, colour: APRON },
  { bone: 'hips', from: [0, 0.98, 0.016], to: [0, 0.86, 0.03], thick: [0.166, 0.15], flat: 0.78, colour: APRON },
  { bone: 'neck', from: [0, 1.44, 0.008], to: [0, 1.49, 0.01], thick: [0.082, 0.07], colour: KERCHIEF },
  { bone: 'head', from: [0, 1.59, 0.015], to: [0, 1.67, 0], thick: [0.075, 0.098], colour: SKIN, rough: 0.6 },
  { bone: 'head', from: [0, 1.69, -0.022], to: [0, 1.61, -0.045], thick: [0.099, 0.082], colour: HAIR },
  { bone: 'head', from: [0, 1.645, 0.09], to: [0, 1.615, 0.105], thick: [0.012, 0.017], colour: SKIN, rough: 0.6 },
  // A straw hat: a crown, and a brim out of eight short pieces round the head.
  { bone: 'head', from: [0, 1.735, -0.012], to: [0, 1.78, -0.012], thick: [0.104, 0.084], colour: STRAW },
  ...Array.from({ length: 8 }, (_, i): Stick => { const a = i * Math.PI / 4; return { bone: 'head', from: [0.1 * Math.sin(a), 1.728, 0.1 * Math.cos(a) - 0.012], to: [0.17 * Math.sin(a), 1.716, 0.17 * Math.cos(a) - 0.012], thick: [0.03, 0.022], colour: STRAW }; }),
  ...([['left', 1], ['right', -1]] as const).flatMap(([side, x]): Stick[] => [
    { bone: 'head', from: [0.036 * x, 1.655, 0.09], to: [0.036 * x, 1.657, 0.09], thick: [0.012, 0.012], colour: '#1b1512', rough: 0.2 },
    { bone: `upper arm ${side}`, from: [0.19 * x, 1.39, 0], to: [0.208 * x, 1.15, 0], thick: [0.064, 0.056], colour: SHIRT },
    { bone: `forearm ${side}`, from: [0.21 * x, 1.13, 0], to: [0.215 * x, 0.92, 0.02], thick: [0.046, 0.036], colour: SKIN, rough: 0.6 },
    { bone: `hand ${side}`, from: [0.215 * x, 0.87, 0.025], to: [0.21 * x, 0.8, 0.035], thick: [0.038, 0.03], colour: SKIN },
    { bone: `thigh ${side}`, from: [0.1 * x, 0.88, 0], to: [0.1 * x, 0.49, 0], thick: [0.088, 0.062], colour: TROUSERS },
    { bone: `shin ${side}`, from: [0.1 * x, 0.49, 0], to: [0.1 * x, 0.13, 0], thick: [0.062, 0.05], colour: TROUSERS },
    { bone: `foot ${side}`, from: [0.1 * x, 0.052, -0.03], to: [0.105 * x, 0.045, 0.13], thick: [0.052, 0.045], colour: BOOT, rough: 0.5 },
  ]),
];

// ---- what it does. A turn is seen from the body, in radians: about x, more than 0 leans forward and swings a limb back.

const LEGS: Leg[] = [['left', 0], ['right', 0.5]].map(([side, begins]) => ({ hip: `thigh ${side}`, knee: `shin ${side}`, ankle: `foot ${side}`, begins: begins as number, bends: 1 }));
const wave = (u: number, times = 1, later = 0): number => Math.sin(2 * Math.PI * (u * times + later));
/** Both arms: how far back the left one swings and the right one forward, how far both are lifted forward, and how bent the elbows are. */
const arms = (swing: number, lift: number, bent: number): Turns => ({
  'upper arm left': [swing - lift, 0, 0.06], 'forearm left': [swing - lift - bent, 0, 0.03], 'upper arm right': [-swing - lift, 0, -0.06], 'forearm right': [-swing - lift - bent, 0, -0.03],
});
/** A way of walking: metres a second, seconds for both steps, and how far it leans and swings. The left foot comes down first, as the engine wants it. */
const goes = (name: string, speed: number, seconds: number, down: number, lift: number, sink: number, bob: number, leans: number, swings: number, bent: number): HeroMove => ({
  ...walk(name, BONES, LEGS, { speed, seconds, down, lift, sink, bob, moments: 24 }, (u) => ({
    spine: [leans, 0, 0], chest: [leans, swings * 0.2 * wave(u, 1, 0.2), 0], head: [leans * 0.3, 0, 0], ...arms(swings * wave(u, 1, 0.2), 0, bent),
  })), down,
});
/** What doesn't go round: so many moments, each from 0 to 1. */
const once = (name: string, speed: number, seconds: number, many: number, at: (part: number) => Float32Array): HeroMove => ({ name, speed, seconds, loops: false, moments: Array.from({ length: many }, (_, i) => at(i / (many - 1))) });
const part = (a: number, b: number, t: number): number => a + (b - a) * t;

/** In the air: `t` goes from the push off the ground to the top of a jump, and from there into the fall. */
const rises = (t: number): Turns => ({
  spine: [part(0.12, 0.02, t), 0, 0], head: [-0.1 * t, 0, 0], ...arms(0, part(-0.5, 2.3, t), part(0.3, 0.2, t)),
  'thigh left': [-0.9 * t, 0, 0], 'shin left': [0.45 * t, 0, 0], 'foot left': [0.5 * t, 0, 0], 'thigh right': [part(0.15, -0.2, t), 0, 0], 'shin right': [part(0.2, 0.8, t), 0, 0], 'foot right': [part(0.6, 0.9, t), 0, 0],
});
const falls = (t: number, u: number): Turns => ({
  spine: [part(0.02, 0.1, t), 0, 0], head: [part(-0.1, 0.2, t), 0, 0], ...arms(0.15 * t * wave(u), part(2.3, 1.2, t), part(0.2, 0.3, t)),
  'thigh left': [part(-0.9, -0.5, t), 0, 0], 'shin left': [0.45, 0, 0], 'foot left': [0.5, 0, 0], 'thigh right': [part(-0.2, -0.1, t) + 0.08 * t * wave(u), 0, 0], 'shin right': [part(0.8, 0.6, t), 0, 0], 'foot right': [part(0.9, 0.5, t), 0, 0],
});
/** Falling begins once, and goes round from this moment on. */
const ROUND = 8, FALLS = 24;
/** Knees and hips give way, and the feet stay where they are: thigh and shin are equally long. */
const gives = (t: number): Float32Array => {
  const deep = 0.75 * Math.sin(Math.PI * t ** 0.6), leg = 0.41;
  return pose(BONES, { spine: [0.35 * deep, 0, 0], head: [0.1 * deep, 0, 0], 'thigh left': [-deep, 0, 0], 'thigh right': [-deep, 0, 0], 'shin left': [deep, 0, 0], 'shin right': [deep, 0, 0], 'foot left': [0, 0, 0], 'foot right': [0, 0, 0] }, -2 * leg * (1 - Math.cos(deep)));
};

const MOVES: HeroMove[] = [
  // They look round over the water, and breathe twice in that time.
  still('idle', BONES, 7, (u) => ({ chest: [0.018 * wave(u, 2), 0.05 * wave(u), 0], head: [0.03 * wave(u, 2, 0.1), 0.28 * wave(u), 0], ...arms(0, 0.02 * wave(u, 2), 0.32) })),
  // On foot one goes 5 m a second, and 10 running. Slower steps are for a thumb that is hardly moved.
  goes('walk', 2, 0.72, 0.52, 0.1, 0.064, 0.032, 0.06, 0.34, 0.35), goes('run', 5, 0.56, 0.26, 0.2, 0.1, 0.012, 0.14, 0.75, 1.2), goes('sprint', 10, 0.46, 0.17, 0.3, 0.11, 0.014, 0.26, 1, 1.5),
  once('jump', 7.6, 0.35, 9, (t) => pose(BONES, rises(t))),
  { name: 'fall', speed: 9, seconds: 1.4, loops: true, from: ROUND, moments: Array.from({ length: FALLS }, (_, i) => pose(BONES, falls(Math.min(1, i / ROUND), Math.max(0, i - ROUND) / (FALLS - ROUND)))) },
  once('land', 0, 0.42, 12, gives),
  // Swimming, diving and gliding the engine lends them.
];

export default {
  name: 'Slate Splitter', imports: '',   // nothing of another program
  async make() {
    const bodies = new Bodies(), levels = bodies.add(BONES, STICKS);
    return heroOf({ name: 'Slate Splitter', bones: bonesOf(BONES), corners: bodies.corners, levels, moves: MOVES });
  },
} satisfies HeroRecipe;
