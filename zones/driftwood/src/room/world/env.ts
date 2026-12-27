// Environment clock: time of day, the planet-driven tide, weather. Pure math.

import { DAY_LENGTH, TIDE_HIGH, TIDE_LOW, TIDE_PERIOD } from './layout.ts';
import { lerp, smoothstep } from './noise.ts';

export interface Storm { active: boolean; x: number; z: number; r: number; intensity: number }

/** Fraction of the day cycle that is daylight. */
export const DAY_FRACTION = 0.78;

const RUSH = 4.5;
/** a whole day goes by in this many times less while someone waits for the dark */
const DUSK_RUSH = 70;
/** the day phase night begins at (isNight) */
const NIGHTFALL = DAY_FRACTION - 0.0025;

export class Env {
  /** world seconds since the save began */
  time = 0;
  /** 0..1 through the day; 0 = sunrise, DAY_FRACTION = sunset */
  dayPhase = 0.2;
  /** 0..1 through the tide cycle */
  tidePhase = 0.0;
  /** base swell multiplier (1 = fair weather) */
  swell = 1;
  storm: Storm = { active: false, x: 0, z: 0, r: 90, intensity: 0 };
  /** scale applied to the clock (cutscenes can freeze it) */
  rate = 1;
  /** a scene has the lens (game/shots): the day and the tide wait; the swell runs on */
  held = false;

  step(dt: number): void {
    const d = dt * this.rate;
    this.time += d;
    if (this.held) return;
    // somebody waiting for the dark: the sun runs down the sky in a few seconds, then the night keeps its own time
    if (this.dusk && this.isNight) this.dusk = false;
    this.dayPhase = (this.dayPhase + (d * (this.dusk ? DUSK_RUSH : 1)) / DAY_LENGTH) % 1;
    // a rung tide bell hurries the ebb: the sea drains in a quarter of a minute, then keeps its own time
    if (this.rush && !(this.tidePhase >= 0.26 && this.tidePhase < 0.44)) this.rush = false;
    // ...and low water waits out a fight on the drained floor: the sea comes back for the escape, not mid-fight
    if (this.holdLow && this.tidePhase >= 0.56 && this.tidePhase < 0.6) return;
    this.tidePhase = (this.tidePhase + (d * (this.rush ? RUSH : 1)) / TIDE_PERIOD) % 1;
  }

  /** 0 = high water, 1 = fully drained. Drains slowly, pours back fast. */
  static lowness(phase: number): number {
    return smoothstep(0.28, 0.44, phase) * (1 - smoothstep(0.6, 0.635, phase));
  }
  get lowness(): number { return Env.lowness(this.tidePhase); }
  get tide(): number { return lerp(TIDE_HIGH, TIDE_LOW, this.lowness); }
  /** seconds until the tide is next fully low (0 if low now) */
  get secondsToLow(): number {
    const p = this.tidePhase;
    if (p >= 0.44 && p < 0.6) return 0;
    return ((((0.44 - p) % 1 + 1) % 1) * TIDE_PERIOD) / (this.rush ? RUSH : 1);
  }
  /** seconds of low water remaining (0 if not low) */
  get lowRemaining(): number {
    const p = this.tidePhase;
    return p >= 0.44 && p < 0.6 ? (0.6 - p) * TIDE_PERIOD : 0;
  }
  /** Ring the tide bell: the planet swings low now. */
  callLowTide(): void { if (!(this.tidePhase >= 0.27 && this.tidePhase < 0.58)) this.tidePhase = 0.27; this.rush = true; }
  /** the dark is being waited for: the day hurries (the quests set it, src/sim/quests/engine.ts) */
  dusk = false;
  /** seconds until nightfall (0 at night), at the day's own pace */
  get secondsToNight(): number { return this.isNight ? 0 : ((((NIGHTFALL - this.dayPhase) % 1) + 1) % 1) * DAY_LENGTH; }
  /** the ebb is being hurried by a tide bell */
  rush = false;
  /** low water does not turn while this is set (the game sets it during the Marigold's boss fight) */
  holdLow = false;

  /** 0 by day, 1 at deep night, smooth through dusk and dawn. */
  get night(): number {
    const p = this.dayPhase;
    return smoothstep(DAY_FRACTION - 0.035, DAY_FRACTION + 0.03, p) * (1 - smoothstep(0.955, 1.0, p));
  }
  get isNight(): boolean { return this.night > 0.5; }
  /** 1 at sunrise/sunset, 0 at noon and at night. */
  get golden(): number {
    const p = this.dayPhase;
    const rise = 1 - smoothstep(0, 0.09, p);
    const set = smoothstep(DAY_FRACTION - 0.12, DAY_FRACTION - 0.02, p) * (1 - smoothstep(DAY_FRACTION, DAY_FRACTION + 0.03, p));
    const pre = smoothstep(0.965, 1, p);
    return Math.max(rise, set, pre);
  }

  /** Unit vector toward the sun (or the moon at night). */
  lightDir(out: { x: number; y: number; z: number }): { x: number; y: number; z: number } {
    const p = this.dayPhase;
    let a: number, tilt: number;
    if (p < DAY_FRACTION) { a = (p / DAY_FRACTION) * Math.PI; tilt = 0.55; }
    else { a = ((p - DAY_FRACTION) / (1 - DAY_FRACTION)) * Math.PI; tilt = 0.75; }
    // arc from east (+x) over the south (+z) to west (-x)
    const el = Math.sin(a);
    out.x = Math.cos(a);
    out.y = Math.max(0.16, el * Math.cos(tilt * 0.6));
    out.z = Math.max(0.2, el) * Math.sin(tilt);
    const l = Math.hypot(out.x, out.y, out.z);
    out.x /= l; out.y /= l; out.z /= l;
    return out;
  }

  /** Unit vector toward the ringed planet. It hangs in the northern sky and swings low with the tide. */
  planetDir(out: { x: number; y: number; z: number }): { x: number; y: number; z: number } {
    const p = this.tidePhase;
    const low = smoothstep(0.16, 0.44, p) * (1 - smoothstep(0.59, 0.74, p));
    const el = lerp(0.62, 0.1, low);             // radians above the horizon
    const az = -0.5 + 0.12 * Math.sin(p * Math.PI * 2); // a little west of north
    out.x = Math.sin(az) * Math.cos(el);
    out.y = Math.sin(el);
    out.z = -Math.cos(az) * Math.cos(el);
    return out;
  }
}
