// Player motor tuning. Every feel number lives here so it can be tweaked live
// (`G.motor.tuning.runSpeed = 7`). Units: metres, seconds, radians unless the name says Deg.

export const PLAYER_MOTOR_TUNING = {
  // --- ground locomotion ---------------------------------------------------------------------
  deadzone: 0.1,
  walkSpeed: 2.7,
  runSpeed: 6.4,
  sprintSpeed: 9.4,
  /** Stick deflection where walk ends and the run ramp starts. */
  walkStick: 0.55,
  /** Stick deflection that reaches full run speed. */
  runStick: 0.9,
  accel: 55,
  decel: 45,
  /** Deceleration of speed carried above sprint speed (landing from a surf, knockback). */
  overspeedDecel: 13,
  /** How fast an over-speed velocity can be re-aimed (rad/s). */
  overspeedTurn: 3.2,
  turnRate: 13,
  sprintTurnRate: 7.5,
  sprintHoldTime: 0.18,
  /** A reversal sharper than this at speed triggers a skid. */
  skidAngle: 2.3,
  skidMinSpeed: 7.2,
  skidTime: 0.2,
  skidDecel: 58,
  strafeBack: 0.7,
  strafeSide: 0.85,
  /** Loose sand: speed factor walking straight up a `sandRefSlopeDeg` face. */
  sandUphillMin: 0.5,
  /** Loose sand: extra speed fraction walking straight down a `sandRefSlopeDeg` face. */
  sandDownhillBonus: 0.15,
  sandRefSlopeDeg: 33,
  waterScale: 0.7,
  snapDist: 0.5,
  stepHeight: 0.45,
  /** Non-sand ground steeper than this is not standable: you slide off it. */
  maxWalkSlopeDeg: 50,

  // --- jump / air ----------------------------------------------------------------------------
  jumpHeight: 1.5,
  gravityUp: 26,
  gravityDown: 38,
  /** Upward velocity multiplier when jump is released early. */
  jumpCut: 0.69,
  coyoteTime: 0.10,
  /** Time to move a thumb from the slide flick to Jump if the bank lifts it first. */
  wakeHopGrace: 0.25,
  jumpBuffer: 0.12,
  airAccel: 20,
  maxFall: 55,
  /** Landing impact (m/s into the surface) above which the landing is "hard". */
  hardLandImpact: 12,
  /** Horizontal speed kept on a hard landing. */
  hardLandKeep: 0.88,

  // --- dodge ---------------------------------------------------------------------------------
  dodgeTime: 0.42,
  dodgeDist: 4.8,
  /** Speed at the end of the roll (the curve eases out to this). */
  dodgeEndSpeed: 3.5,
  /** Ease-out exponent of the roll speed curve. */
  dodgeEase: 1.6,
  /** From the first frame: on a touch screen the press is already late. */
  iframeStart: 0,
  iframeEnd: 0.3,
  dodgeCooldown: 0.28,
  dodgeTurnRate: 30,
  dashBuffer: 0.1,

  // --- slide / surf --------------------------------------------------------------------------
  slideGravity: 26,
  slideEnterSlopeDeg: 7,
  slideEnterSpeed: 4.5,
  /** Entering a slide kicks you up to at least this speed (snappy start). */
  slideEnterMinSpeed: 3.5,
  /** Loose sand steeper than this drops you into a slide on its own. */
  autoSlideDeg: 35,
  autoSlideHystDeg: 4,
  autoSlideMinTime: 0.35,
  muSand: 0.085,
  muAsh: 0.09,
  muSalt: 0.16,
  muHard: 0.45,
  muWater: 0.7,
  /** Drag = dragLin*v + dragQuad*v^2 (m/s^2). Fitted: ~27 m/s terminal at 33 deg, ~15 at 15 deg on sand. */
  dragLin: 0.12,
  dragQuad: 0.0125,
  /** Drag multiplier at full tuck (stick pushed along the slide). */
  tuckDrag: 0.75,
  /** Drag reduction when riding straight up a >= 15 deg face (momentum carries up the next dune). */
  uphillCarry: 0.55,
  /** Extra friction coefficient at full brake (stick pulled back). */
  brakeMu: 0.5,
  carveRateLow: 1.9,
  carveRateHigh: 0.8,
  carveTopSpeed: 27,
  /** Lateral stick needed for a full-rate carve. */
  carveStick: 0.8,
  /** Fraction of speed lost per radian carved. */
  carveBleed: 0.06,
  /** Finish the low stride while driving into a held ground slide. */
  slideSettleTime: 0.28,
  slideExitSpeed: 2,
  slideExitSlopeDeg: 12,
  slideYawRate: 10,
  /** Launch when the ground falls away faster than this (m/s^2 equivalent curvature * v^2). */
  launchAccel: 34,
  launchMinSpeed: 6,
  slideSnapDist: 0.6,
  /** Airborne blips shorter than this after a launch are absorbed silently back into the slide. */
  microAirTime: 0.08,
  slideHopUp: 6,

  // --- grapple -------------------------------------------------------------------------------
  grappleSpeed: 30,
  grapplePopUp: 1.6,
  grappleEaseIn: 0.12,
  /** Upward aim offset per metre of remaining distance (the arc). */
  grappleArc: 0.12,
  grappleArrive: 1.1,
  /** If the pull is blocked this close to the target, pop anyway (e.g. under a lip). */
  grapplePopReach: 2.2,
  /** Stuck further out than the pop reach but inside this: mantle over the lip instead of letting go. */
  grappleMantleReach: 7,
  grappleStuckTime: 0.25,
  grappleMaxTime: 2.2,
  grappleForward: 4.5,

  // --- stagger / misc ------------------------------------------------------------------------
  staggerFriction: 16,
  boundaryRamp: 8,
  boundaryPush: 5,
  strideWalk: 0.78,
  strideRun: 1.2,
  strideSprint: 1.55,
  killY: -240,
  /** Below the terrain by more than this (outside the dungeon) counts as buried. */
  buriedDepth: 2,
  /** Seconds overlapping a solid (or under the terrain) before the safety net steps in. */
  buriedTime: 0.5,
  /** In the air or a slide, not grounded, moving slower than this (m/s) for wedgedTime: wedged. */
  wedgedSpeed: 0.25,
  wedgedTime: 0.6,
  maxSubstep: 1 / 60,
};

export type PlayerMotorTuning = typeof PLAYER_MOTOR_TUNING;
