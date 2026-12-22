// Climbing (V2-BUILD 6.1; V2-PLAN 5, "Climbing and puzzles"; 7.14's *climb*). The verbs are few: jump to a hold,
// pull up, edge along a ledge. Only marked ledges are holds: nothing else in the world can be hung from (V2-PLAN,
// "The body in the world": "pulling up and edging along use marked ledges, not free climbing of any surface").
// No three.js: the game (src/play/climbing.ts), the stuck scan and the tests use it.
//
//  - A ledge is a lip of rock at one height, along a line or round an arc (a crag), with the wall behind it. The
//    climber hangs from it by the hands, CLIMB.reach above his feet, his body CLIMB.hang out from the lip.
//  - Jump to it: in the air, with the hands come within the grab window of a ledge he faces, he takes it.
//  - Edge along: the stick along the wall moves him along the lip; at its end he goes on to a ledge that meets it.
//  - Jump from it: to the hold the stick points at, within CLIMB.leap, he springs and takes it. Every such hold is
//    a marked ledge of the same route.
//  - Pull up: on a ledge with ground on top, the stick up (or the jump with no hold above) pulls him over onto it.
//  - Let go: crouch or dodge, or the jump with the stick back: he falls from where he hung.
//
// The camera's frame (V2-BUILD 6.1): the climber and the next hold, in a portrait frame (climbFrame below).
// The step (7.14, rule 6 of section 4): a place reached by marked ledges, one success (he stands on the top), one
// failure (a fall from the climb to the ground below), one retry (the world as it was when he took the first hold).

import { clamp, lerp, wrapAngle } from '../core/math.ts';

export const CLIMB = {
  /** hanging, the hands are this far above the feet, m */
  reach: 2.0,
  /** hanging, the feet are this far out from the lip, m (the body's capsule is 0.32 thick) */
  hang: 0.42,
  /** the grab: the ledge may be this far above the hands (he reaches up for it) or below them (he catches it), m */
  grabUp: 0.45,
  grabDown: 0.5,
  /** the grab: the body between these distances out from the lip, m */
  grabIn: -0.15,
  grabOut: 0.85,
  /** no hold is taken this close to a ledge's end, m */
  endIn: 0.2,
  /** edging along, m/s */
  shimmy: 0.95,
  /** a leap from a hold reaches a hold this far away (hands to hands) and no more than `leapUp` up or down, m */
  leap: 2.6,
  leapUp: 2.4,
  /** and it takes this long, s */
  leapSecs: 0.42,
  /** the stick must point within this of the way to the hold, rad */
  leapCone: 1.0,
  /** two ledges meet (edge along from one onto the next) when their lips come this close, m */
  join: 0.5,
  joinDy: 0.35,
  /** the pull up takes this long, and he stands this far in from the lip, m */
  pullSecs: 0.9,
  pullIn: 0.6,
  /** the stick held up this long on a ledge with a top pulls him up, s */
  pullHold: 0.25,
  /** after letting go, no hold is taken for this long, s */
  regrab: 0.5,
  /** a fall from the climb of more than this to the ground below fails the step, m */
  fail: 2.5,
  /** the camera: margins round the climber and the hold, the portrait's width to its height, how far below eye level it sits */
  frame: { pad: 0.55, portrait: 0.62, below: 0.18, min: 3.2, max: 9 },
} as const;

/** A ledge: a lip at height y, along a line (a to b, its wall on the side away from n) or round an arc of a crag. */
export type Ledge = {
  id: string;
  /** the lip's height, m */
  y: number;
  /** ground on top of it: he can pull up onto it */
  top?: boolean;
  /** under falling water (the Veil, order 7.3): taken only while a gust parts it (WATER) */
  gust?: boolean;
} & (
  | { kind: 'line'; ax: number; az: number; bx: number; bz: number; nx: number; nz: number }
  /** round a crag about (cx, cz) at radius r, from angle a0 to a1 (rad; the point at a is (cx + r sin a, cz + r cos a)) */
  | { kind: 'arc'; cx: number; cz: number; r: number; a0: number; a1: number }
);

export interface ClimbRoute {
  id: string;
  name: string;
  /** the flag the step sets when it is paid (logic's flags; a chapter's step can wait on it) */
  flag: string;
  /** where he stands to begin (the retry puts him here), facing the first hold */
  foot: { x: number; y: number; z: number; yaw: number };
  /** the place reached: standing within r of (x, z) at y */
  top: { x: number; y: number; z: number; r: number };
  ledges: Ledge[];
}

/** A point on a lip: where (x, y, z), its outward normal (nx, nz) and its tangent along s (tx, tz). */
export interface LipPoint {
  x: number;
  y: number;
  z: number;
  nx: number;
  nz: number;
  tx: number;
  tz: number;
}

/**
 * The water over the holds behind the Veil (order 7.3, chapter 11): a ledge marked `gust` is under the fall and is
 * taken only while `parted` (the game sets it from the gust at the fall each frame, src/play/verse.ts). Held already,
 * it is not let go: the water only shuts the way in.
 */
export const WATER = { parted: true };

/** Whether a ledge can be taken now. */
export const takeable = (L: Ledge): boolean => !L.gust || WATER.parted;

export function ledgeLength(L: Ledge): number {
  return L.kind === 'line' ? Math.hypot(L.bx - L.ax, L.bz - L.az) : (L.a1 - L.a0) * L.r;
}

/** The point s metres along a ledge's lip. */
export function lipAt(L: Ledge, s: number, out: LipPoint = { x: 0, y: 0, z: 0, nx: 0, nz: 0, tx: 0, tz: 0 }): LipPoint {
  out.y = L.y;
  if (L.kind === 'line') {
    const len = Math.hypot(L.bx - L.ax, L.bz - L.az) || 1;
    out.tx = (L.bx - L.ax) / len;
    out.tz = (L.bz - L.az) / len;
    out.x = L.ax + out.tx * s;
    out.z = L.az + out.tz * s;
    out.nx = L.nx;
    out.nz = L.nz;
  } else {
    const a = L.a0 + s / L.r;
    out.nx = Math.sin(a);
    out.nz = Math.cos(a);
    out.x = L.cx + out.nx * L.r;
    out.z = L.cz + out.nz * L.r;
    out.tx = Math.cos(a);
    out.tz = -Math.sin(a);
  }
  return out;
}

/** The nearest point of a lip to (x, z) on the ground plane: s along it (kept on it), how far out from the lip, and how far past an end. */
export function lipNear(L: Ledge, x: number, z: number): { s: number; out: number; over: number } {
  const len = ledgeLength(L);
  if (L.kind === 'line') {
    const tx = (L.bx - L.ax) / (len || 1);
    const tz = (L.bz - L.az) / (len || 1);
    const raw = (x - L.ax) * tx + (z - L.az) * tz;
    const s = clamp(raw, 0, len);
    const px = L.ax + tx * s;
    const pz = L.az + tz * s;
    return { s, out: (x - px) * L.nx + (z - pz) * L.nz, over: Math.abs(raw - s) };
  }
  const dx = x - L.cx;
  const dz = z - L.cz;
  const mid = (L.a0 + L.a1) / 2;
  const a = mid + wrapAngle(Math.atan2(dx, dz) - mid);
  const ac = clamp(a, L.a0, L.a1);
  return { s: (ac - L.a0) * L.r, out: Math.hypot(dx, dz) - L.r, over: Math.abs(a - ac) * L.r };
}

/** Where his feet are, hanging at s on a ledge, and the yaw that faces the wall (model yaw: 0 faces +z). */
export function hangAt(L: Ledge, s: number): { x: number; y: number; z: number; yaw: number } {
  const p = lipAt(L, s);
  return { x: p.x + p.nx * CLIMB.hang, y: L.y - CLIMB.reach, z: p.z + p.nz * CLIMB.hang, yaw: Math.atan2(-p.nx, -p.nz) };
}

/** Where he stands after pulling up at s: in from the lip, on top. */
export function topAt(L: Ledge, s: number): { x: number; y: number; z: number; yaw: number } {
  const p = lipAt(L, s);
  return { x: p.x - p.nx * CLIMB.pullIn, y: L.y + 0.02, z: p.z - p.nz * CLIMB.pullIn, yaw: Math.atan2(-p.nx, -p.nz) };
}

/** A hold: a ledge and a place along it. */
export interface Hold {
  route: ClimbRoute;
  ledge: Ledge;
  s: number;
}

/**
 * The grab: a body in the air with its feet at (x, y, z), facing yaw, takes the nearest marked ledge whose lip is in
 * the window above or below his hands, that he is in front of and faces. Null: nothing to take. Only the routes'
 * ledges are ever taken: this is the one place a hold is found from the air.
 */
export function findGrab(routes: readonly ClimbRoute[], x: number, y: number, z: number, yaw: number): Hold | null {
  const hands = y + CLIMB.reach;
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);
  let best: Hold | null = null;
  let bestScore = Infinity;
  for (const route of routes) {
    for (const L of route.ledges) {
      const dy = L.y - hands;
      if (dy > CLIMB.grabUp || dy < -CLIMB.grabDown || !takeable(L)) continue;
      const n = lipNear(L, x, z);
      if (n.over > 0.05 || n.out < CLIMB.grabIn || n.out > CLIMB.grabOut) continue;
      const len = ledgeLength(L);
      const s = clamp(n.s, CLIMB.endIn, len - CLIMB.endIn);
      const p = lipAt(L, s);
      // he faces the wall
      if (-(fx * p.nx + fz * p.nz) < 0.25) continue;
      const score = Math.abs(dy) + Math.abs(n.out - CLIMB.hang);
      if (score < bestScore) {
        bestScore = score;
        best = { route, ledge: L, s };
      }
    }
  }
  return best;
}

/**
 * The hold a leap from (ledge L at s) takes with the stick at (side, up) (side: + along s; up: + up the wall):
 * another ledge of the route within CLIMB.leap of the hands, the way to it within CLIMB.leapCone of the stick.
 * With no stick, `up` is taken as 1: the hold above.
 */
export function leapTarget(route: ClimbRoute, L: Ledge, s: number, side: number, up: number): Hold | null {
  if (Math.hypot(side, up) < 0.3) {
    side = 0;
    up = 1;
  }
  const h = lipAt(L, s);
  const sa = Math.atan2(up, side);
  let best: Hold | null = null;
  let bestD = Infinity;
  for (const M of route.ledges) {
    if (M === L || !takeable(M)) continue;
    const dy = M.y - h.y;
    if (Math.abs(dy) > CLIMB.leapUp) continue;
    const len = ledgeLength(M);
    const near = lipNear(M, h.x, h.z);
    // the place on it: the nearest, and a metre either way, kept off its ends
    for (const off of [0, -1, 1, -0.5, 0.5]) {
      const s2 = clamp(near.s + off, CLIMB.endIn, len - CLIMB.endIn);
      const p = lipAt(M, s2);
      const lat = (p.x - h.x) * h.tx + (p.z - h.z) * h.tz;
      const d = Math.hypot(p.x - h.x, dy, p.z - h.z);
      if (d > CLIMB.leap || d < 0.3) continue;
      // the way to it, as the stick sees the wall
      const da = Math.abs(wrapAngle(Math.atan2(dy, lat) - sa));
      if (da > CLIMB.leapCone) continue;
      const score = d + da * 0.8;
      if (score < bestD) {
        bestD = score;
        best = { route, ledge: M, s: s2 };
      }
    }
  }
  return best;
}

/** Edging along past an end: the ledge of the route whose lip meets this one at the hands' place (x, z). */
export function joinAt(route: ClimbRoute, L: Ledge, x: number, z: number): Hold | null {
  for (const M of route.ledges) {
    if (M === L || Math.abs(M.y - L.y) > CLIMB.joinDy) continue;
    const n = lipNear(M, x, z);
    if (n.over <= CLIMB.join && Math.abs(n.out) <= CLIMB.join) {
      const len = ledgeLength(M);
      return { route, ledge: M, s: clamp(n.s, CLIMB.endIn, len - CLIMB.endIn) };
    }
  }
  return null;
}

/** What he means on the wall this frame. side: + along the hold's s; up: + up the wall. */
export interface Intent {
  side: number;
  up: number;
  jump: boolean;
  drop: boolean;
}

export type ClimbMode = 'off' | 'hang' | 'leap' | 'pull';

/** What a step of the climber came to: still on the wall, stood up on top, or let go (with the velocity to fall at). */
export type ClimbOutcome = { kind: 'on' } | { kind: 'top' } | { kind: 'drop'; vx: number; vy: number; vz: number };

/**
 * The climber: the state of a body on the wall. The game asks it each frame, while he is on foot, whether he takes
 * a hold (tryGrab, in the air), then steps it with what he means; its body (x, y, z, yaw) is where his feet go.
 */
export class Climber {
  mode: ClimbMode = 'off';
  hold: Hold | null = null;
  /** his feet, and his facing, as the climb places them */
  x = 0;
  y = 0;
  z = 0;
  yaw = 0;
  /** 0..1 through a leap or a pull */
  t = 0;
  /** seconds no hold may be taken (after letting go) */
  noGrab = 0;
  /** the highest his hands have been on this climb (a fall is measured from his feet then) */
  high = Number.NaN;
  /** what happened this step, for the sound and the bot: 'grab', 'leap', 'catch', 'edge', 'pull', 'top', 'drop' or '' */
  event = '';
  private from = { x: 0, y: 0, z: 0, yaw: 0 };
  private to: Hold | null = null;
  private upT = 0;

  get on(): boolean {
    return this.mode !== 'off';
  }

  /** In the air: take a hold if one is in reach. True when he does. */
  tryGrab(routes: readonly ClimbRoute[], x: number, y: number, z: number, yaw: number): boolean {
    if (this.mode !== 'off' || this.noGrab > 0) return false;
    const h = findGrab(routes, x, y, z, yaw);
    if (!h) return false;
    this.take(h);
    this.event = 'grab';
    return true;
  }

  /** Put him on a hold (a test, a save, the bot). */
  take(h: Hold): void {
    this.hold = h;
    this.mode = 'hang';
    this.t = 0;
    this.upT = 0;
    this.place();
    this.high = Number.isFinite(this.high) ? Math.max(this.high, this.y) : this.y;
  }

  /** From standing at (x, y, z) under a hold: up to it in one spring (the prompt's 'Climb', pressed). */
  springTo(h: Hold, x: number, y: number, z: number, yaw: number): void {
    this.hold = h;
    this.to = h;
    this.from = { x, y, z, yaw };
    this.x = x;
    this.y = y;
    this.z = z;
    this.yaw = yaw;
    this.mode = 'leap';
    this.t = 0;
    this.high = y;
    this.event = 'grab';
  }

  /** Let go now (a blow, a cut, the game), falling from where he hangs. */
  release(): ClimbOutcome {
    const p = this.hold ? lipAt(this.hold.ledge, this.hold.s) : null;
    this.mode = 'off';
    this.hold = null;
    this.to = null;
    this.noGrab = CLIMB.regrab;
    this.event = 'drop';
    return { kind: 'drop', vx: p ? p.nx * 1.2 : 0, vy: 0, vz: p ? p.nz * 1.2 : 0 };
  }

  /** One step on the wall. */
  step(dt: number, it: Intent): ClimbOutcome {
    this.event = '';
    this.noGrab = Math.max(0, this.noGrab - dt);
    if (this.mode === 'off' || !this.hold) return { kind: 'on' };
    const h = this.hold;
    if (this.mode === 'leap') {
      this.t = Math.min(1, this.t + dt / CLIMB.leapSecs);
      const to = this.to!;
      const end = hangAt(to.ledge, to.s);
      const u = this.t * this.t * (3 - 2 * this.t);
      this.x = lerp(this.from.x, end.x, u);
      this.z = lerp(this.from.z, end.z, u);
      // a little over the straight line: the spring, then the catch
      this.y = lerp(this.from.y, end.y, u) + Math.sin(this.t * Math.PI) * 0.35;
      this.yaw = this.from.yaw + wrapAngle(end.yaw - this.from.yaw) * u;
      if (this.t >= 1) {
        this.hold = to;
        this.to = null;
        this.mode = 'hang';
        this.upT = 0;
        this.place();
        this.high = Math.max(this.high, this.y);
        this.event = 'catch';
      }
      return { kind: 'on' };
    }
    if (this.mode === 'pull') {
      this.t = Math.min(1, this.t + dt / CLIMB.pullSecs);
      const end = topAt(h.ledge, h.s);
      // up the face first, then in over the lip
      const up = clamp(this.t / 0.6, 0, 1);
      const inn = clamp((this.t - 0.45) / 0.55, 0, 1);
      const uu = up * up * (3 - 2 * up);
      const ii = inn * inn * (3 - 2 * inn);
      this.y = lerp(this.from.y, end.y, uu);
      this.x = lerp(this.from.x, end.x, ii);
      this.z = lerp(this.from.z, end.z, ii);
      if (this.t >= 1) {
        this.mode = 'off';
        this.hold = null;
        this.high = Number.NaN;
        this.event = 'top';
        return { kind: 'top' };
      }
      return { kind: 'on' };
    }
    // ---- hanging
    if (it.drop || (it.jump && it.up < -0.5)) return this.release();
    const L = h.ledge;
    if (it.jump) {
      const to = leapTarget(h.route, L, h.s, it.side, it.up);
      if (to) {
        this.from = { x: this.x, y: this.y, z: this.z, yaw: this.yaw };
        this.to = to;
        this.mode = 'leap';
        this.t = 0;
        this.event = 'leap';
        return { kind: 'on' };
      }
      if (L.top && it.up > -0.3) return this.startPull();
      return { kind: 'on' };
    }
    if (L.top && it.up > 0.6 && Math.abs(it.side) < 0.5) {
      this.upT += dt;
      if (this.upT >= CLIMB.pullHold) return this.startPull();
    } else this.upT = 0;
    // edge along
    if (Math.abs(it.side) > 0.2) {
      const len = ledgeLength(L);
      const want = h.s + it.side * CLIMB.shimmy * dt;
      if (want < CLIMB.endIn || want > len - CLIMB.endIn) {
        // past the end: onto the ledge that meets it, or held at the end
        const p = lipAt(L, clamp(want, 0, len));
        const way = Math.sign(want - h.s);
        const j = joinAt(h.route, L, p.x + p.tx * way * CLIMB.endIn, p.z + p.tz * way * CLIMB.endIn);
        if (j) {
          this.hold = j;
          this.event = 'edge';
        } else h.s = clamp(want, CLIMB.endIn, len - CLIMB.endIn);
      } else h.s = want;
      this.place();
    }
    return { kind: 'on' };
  }

  private startPull(): ClimbOutcome {
    this.from = { x: this.x, y: this.y, z: this.z, yaw: this.yaw };
    this.mode = 'pull';
    this.t = 0;
    this.event = 'pull';
    return { kind: 'on' };
  }

  private place(): void {
    const h = this.hold!;
    const p = hangAt(h.ledge, h.s);
    this.x = p.x;
    this.y = p.y;
    this.z = p.z;
    this.yaw = p.yaw;
  }

  /**
   * The next hold, for the camera and the bot: in a leap, where it lands; on a ledge with a top, the top; else the
   * hold a leap up would take, or the nearest place on the nearest ledge above (out of reach: he must edge to it).
   */
  next(): { x: number; y: number; z: number } | null {
    const h = this.mode === 'leap' ? this.to : this.hold;
    if (!h) return null;
    if (h.ledge.top) {
      const t = topAt(h.ledge, h.s);
      return { x: t.x, y: t.y, z: t.z };
    }
    const up = leapTarget(h.route, h.ledge, h.s, 0, 1);
    if (up) {
      const p = lipAt(up.ledge, up.s);
      return { x: p.x, y: p.y, z: p.z };
    }
    const here = lipAt(h.ledge, h.s);
    let best: { x: number; y: number; z: number } | null = null;
    let bd = Infinity;
    for (const M of h.route.ledges) {
      if (M.y <= h.ledge.y + 0.3) continue;
      const n = lipNear(M, here.x, here.z);
      const p = lipAt(M, clamp(n.s, CLIMB.endIn, ledgeLength(M) - CLIMB.endIn));
      const d = Math.hypot(p.x - here.x, p.y - here.y, p.z - here.z);
      if (d < bd) {
        bd = d;
        best = { x: p.x, y: p.y, z: p.z };
      }
    }
    return best;
  }
}

/**
 * The way on up a route from a hold (the bot's, and the stuck scan's): pull up over a lip with a top; leap to the
 * hold above when one is in reach; else edge along toward the nearest place under the nearest ledge above.
 */
export function wayUp(h: Hold): Intent {
  const L = h.ledge;
  if (L.top) return { side: 0, up: 1, jump: true, drop: false };
  const up = leapTarget(h.route, L, h.s, 0, 1);
  if (up && up.ledge.y > L.y + 0.3) return { side: 0, up: 1, jump: true, drop: false };
  if (!WATER.parted) {
    // the hold above is under the water: hang on and wait for a gust to part it
    WATER.parted = true;
    const under = leapTarget(h.route, L, h.s, 0, 1);
    WATER.parted = false;
    if (under && under.ledge.y > L.y + 0.3) return { side: 0, up: 0, jump: false, drop: false };
  }
  const here = lipAt(L, h.s);
  let side = 0;
  let bd = Infinity;
  for (const M of h.route.ledges) {
    if (M.y <= L.y + 0.3) continue;
    const n = lipNear(M, here.x, here.z);
    const p = lipAt(M, clamp(n.s, CLIMB.endIn + 0.3, ledgeLength(M) - CLIMB.endIn - 0.3));
    const d = Math.hypot(p.x - here.x, p.z - here.z) + (M.y - L.y) * 0.5;
    if (d < bd) {
      bd = d;
      side = Math.sign((p.x - here.x) * here.tx + (p.z - here.z) * here.tz) || 1;
    }
  }
  return { side, up: 0, jump: false, drop: false };
}

/**
 * The climb's camera (V2-BUILD 6.1): out from the wall, square to it, the climber and the next hold both inside a
 * portrait frame, a box taller than it is wide, CLIMB.frame.pad round each. The box is fitted to the lens's height
 * and width; the lens sits a little below the box's middle, looking up the face. fov in degrees (vertical).
 */
export function climbFrame(
  body: { x: number; y: number; z: number },
  next: { x: number; y: number; z: number } | null,
  nx: number,
  nz: number,
  fov: number,
  aspect: number,
): { pos: { x: number; y: number; z: number }; look: { x: number; y: number; z: number } } {
  const F = CLIMB.frame;
  // the climber from his feet to his hands, and the hold
  const lo = { x: body.x, y: body.y, z: body.z };
  const hi = { x: body.x, y: body.y + CLIMB.reach + 0.25, z: body.z };
  const tx = nz;
  const tz = -nx;
  let x0 = 0;
  let x1 = 0;
  let y0 = lo.y - F.pad;
  let y1 = hi.y + F.pad;
  if (next) {
    const lat = (next.x - body.x) * tx + (next.z - body.z) * tz;
    x0 = Math.min(x0, lat);
    x1 = Math.max(x1, lat);
    y0 = Math.min(y0, next.y - F.pad);
    y1 = Math.max(y1, next.y + F.pad);
  }
  x0 -= F.pad;
  x1 += F.pad;
  // the portrait: as wide as `portrait` of its height at least, about its middle
  let w = x1 - x0;
  const hgt = y1 - y0;
  const cxLat = (x0 + x1) / 2;
  w = Math.max(w, hgt * F.portrait);
  const cy = (y0 + y1) / 2;
  const half = Math.tan((fov * Math.PI) / 360);
  const dist = clamp(Math.max(hgt / 2 / half, w / 2 / (half * aspect)), F.min, F.max);
  const lookX = body.x + tx * cxLat;
  const lookZ = body.z + tz * cxLat;
  return {
    pos: { x: lookX + nx * dist, y: cy - dist * F.below, z: lookZ + nz * dist },
    look: { x: lookX, y: cy, z: lookZ },
  };
}

// ------------------------------------------------------------------ the step (7.14)

/** What the climb asks of the world it is in. */
export interface ClimbHost {
  /** the world as it is at the beat's start (the climber at the foot of the route), to be put back by load() */
  save(): unknown;
  load(snap: unknown): void;
  /** the step's pay; the step calls it once in its life */
  pay(): void;
}

/** Where the climber is, as the step reads him each frame. */
export interface ClimbSeen {
  x: number;
  y: number;
  z: number;
  /** standing on something, and not on the wall */
  grounded: boolean;
  climbing: boolean;
}

/**
 * The climb as a step (7.14): a place reached by marked ledges. Rule 6: one success (he stands on the top), one
 * failure (he falls from the climb, more than CLIMB.fail, to the ground below), one retry (the host puts back the
 * world as it was when the beat began, the climber at the route's foot). Nothing is paid twice. A drop from a low
 * hold back to the foot is no failure: the beat is simply not begun.
 */
export class ClimbStep {
  readonly route: ClimbRoute;
  private host: ClimbHost;
  private start: unknown = null;
  state: 'idle' | 'run' | 'passed' | 'failed' = 'idle';
  why: '' | 'fell' = '';
  paid = 0;
  retries = 0;
  /** the highest his feet were on the wall this beat */
  private high = Number.NaN;

  constructor(route: ClimbRoute, host: ClimbHost) {
    this.route = route;
    this.host = host;
  }

  /** Already paid (a save that holds the flag): passed, and never paid again. */
  done(): void {
    this.state = 'passed';
    this.paid = 1;
  }

  /** He takes a hold of the route: the beat begins (once), the world as it is now is what a retry puts back. */
  begin(): void {
    if (this.state !== 'idle') return;
    this.start = this.host.save();
    this.state = 'run';
    this.why = '';
    this.high = Number.NaN;
  }

  update(at: ClimbSeen): void {
    if (this.state !== 'run') return;
    if (at.climbing) {
      this.high = Number.isFinite(this.high) ? Math.max(this.high, at.y) : at.y;
      return;
    }
    if (!at.grounded) return;
    const T = this.route.top;
    if (Math.hypot(at.x - T.x, at.z - T.z) <= T.r && Math.abs(at.y - T.y) < 0.6) {
      this.state = 'passed';
      if (this.paid === 0) {
        this.paid = 1;
        this.host.pay();
      }
      return;
    }
    const drop = Number.isFinite(this.high) ? this.high - at.y : 0;
    if (drop > CLIMB.fail) {
      this.state = 'failed';
      this.why = 'fell';
    } else {
      // let go low and stood again: the beat was never really begun
      this.state = 'idle';
      this.start = null;
    }
  }

  /** The one retry: back to the start of the beat, with the world as it was then. */
  retry(): void {
    if (this.state !== 'failed' || this.start === null) return;
    this.host.load(this.start);
    this.retries++;
    this.state = 'idle';
    this.why = '';
    this.start = null;
    this.high = Number.NaN;
  }
}
