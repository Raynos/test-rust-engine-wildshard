// What a phone does less of, in one table (docs/v3/build/phone-budget.md): a phone's frame has 16 ms, and its
// picture is 7 cm wide. Read a number from `tier` where it counts; nothing else asks which machine it is.
// Every desk value is the game as it always was: the desk never changes by this file.

const desk = {
  phone: false,

  // ---- the script's share
  /** Beyond 20 m and beyond 40 m, how often a person or a calm beast thinks, moves and is posed, times a second (0: a share of the frames, as chars/pace.ts has it). */
  midRate: 0,
  farRate: 0,
  /** Somebody out of the picture is posed as often as this; 0: not at all, they only go their way. */
  unseenRate: 8,
  /** Past six metres a face that says nothing is brought up to date after this long, seconds. */
  faceEvery: 0.05,
  /** Walkers on Main Street at most. */
  walkers: 99,
  /** The arm's picture is judged by all its rays at once, or by one in this many, in turn, the others' last answers kept. */
  rayTurns: 1,
  /** The lens has not moved if it is within this many metres (and as many radians) of where the picture was last judged. */
  lensStep: 1e-4,
  /** What the town shows is asked again when the lens has gone this far, metres (0: every frame), or after this long, seconds. */
  cullStep: 0,
  cullEvery: 0,
  /** The mare standing by herself feels for the ground this often, times a second (0: every frame). */
  idleRate: 0,
  /** While he stands about, what a frame may spend on getting ready what is to come, ms. */
  idleRoom: 10,
  /** Of a program nothing in sight waits for, one stage is written in this many frames (render/firsts.ts). */
  stageEvery: 1,
  /** Of what a scene to come needs, which comes before that: one is begun after this many frames, and a stage of it written in so many. */
  sceneEvery: 30,
  sceneStage: 1,
  /** Cars further than this from the drifter are only drawn: nothing can touch them, metres. */
  solidCars: 1e9,

  // ---- drawing (render/bunch.ts)
  /** What is near is drawn before what is far, to hide it. (A phone's chip finds what is hidden by itself.) */
  nearFirst: true,
  /** From this many metres off people are drawn together, as one (render/crowd.ts). */
  crowdFrom: Infinity,
  /** In how many calls all blocks are asked whether the land hides them. (A phone calls every half metre, not every frame: world/dress.ts `cull`.) */
  hideIn: 16,
  /** The far train is neither posed nor drawn while none of it is in the view (world/props/rolling-view.ts). */
  trainRests: false,
  /** A small loose thing fewer dots high than this is not drawn. */
  dots: 0,

  // ---- the sun's shadow (base/light.ts)
  /** What moves throws a shadow within this many metres of the lens. Beyond, a body has the soft blot under it alone. */
  castTo: Infinity,
  /** The small finds off the road throw one too (extras/wayside.ts), and are drawn within this many metres. */
  findsCast: true,
  findsTo: 54,
  /** Five reads of the maps for a dot of the picture, three near and two far, and not five of each. */
  fewReads: false,

  // ---- after the picture (base/gfx.ts)
  /** The glow from two blurs and not five. */
  shortGlow: false,
};

export type Numbers = { -readonly [K in keyof typeof desk]: (typeof desk)[K] extends boolean ? boolean : (typeof desk)[K] extends number ? number : (typeof desk)[K] };

const phone: Numbers = {
  phone: true,
  midRate: 10,
  farRate: 5,
  unseenRate: 0,
  faceEvery: 0.2,
  walkers: 4,
  rayTurns: 4,
  lensStep: 0.02,
  cullStep: 0.5,
  cullEvery: 0.25,
  idleRate: 8,
  idleRoom: 0,
  stageEvery: 5,
  sceneEvery: 1,
  sceneStage: 1,
  solidCars: 120,
  nearFirst: false,
  crowdFrom: 20,
  hideIn: 4,
  trainRests: true,
  dots: 3,
  castTo: 20,
  findsCast: false,
  findsTo: 40,
  fewReads: true,
  shortGlow: true,
};

/** The numbers in force: the desk's till `setTier` says otherwise (base/gfx.ts, before anything is built or drawn). */
export const tier: Numbers = { ...desk };

export function setTier(onPhone: boolean): void {
  Object.assign(tier, onPhone ? phone : desk);
}
