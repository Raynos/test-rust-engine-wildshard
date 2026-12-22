// The warm wind out of the Updraft Hall (PLAYTHROUGH-R1 problem 31): the only way back up out of the Glowworm
// Caves was the long road to the Lantern Market and the root lift, though Flint stands right above them on the
// quarry's west rim. Once the Updraft Hall's lantern is lit (the Glowworm Sky chapter's last step), the hall's
// west vent carries you: straight up the hall, up a chimney through the rock (the screen goes dark there), out
// of the quarry pit's floor at the foot of its east wall, high over the pit, and down onto the rim by Flint.
// The mechanics only: a prompt at the foot and the motion. The look of the vent and the chimney is the lead's.
import { FIRES } from '../data/roster.ts';
import type { Game, GameSystem } from '../../cuts/types.ts';
import type { InteractPrompt } from '../../cuts/types.ts';

export type P3 = readonly [number, number, number];

/** The foot: on the Updraft Hall's floor, west of its great vent (y is filled from the floor). */
export const UPDRAFT_FOOT = { x: 178, z: -92 } as const;
/** Where the ride sets you down: the quarry's west rim, a few steps east of Flint (114, -96). y from the land. */
export const UPDRAFT_TOP = { x: 120, z: -94 } as const;
/** The fire that opens it: the Updraft Hall's lantern. */
export const UPDRAFT_FIRE = 'glow_updraft' as const;

/**
 * The way the wind carries you, given the heights it needs: the hall's floor at the foot, its roof above, the
 * pit floor over the hall and the rim at the top. Each leg has its own speed (m/s).
 */
export function updraftPath(h: { floor: number; roof: number; pit: number; rim: number }): { pts: P3[]; speed: number[]; dark: [number, number] } {
  const { x: fx, z: fz } = UPDRAFT_FOOT, { x: tx, z: tz } = UPDRAFT_TOP;
  const pts: P3[] = [
    [fx, h.floor + 0.1, fz],
    [fx, h.roof - 4, fz], // up the hall in the open wind
    [fx, h.pit + 3, fz], // the chimney through the rock
    [170, 250, -93], // out of the pit floor and up
    [150, 264, -94], // high over the pit
    [130, 261, -94],
    [tx + 1, h.rim + 2.5, tz], // down onto the rim
    [tx, h.rim + 0.15, tz],
  ];
  return { pts, speed: [12, 30, 16, 13, 11, 8, 3], dark: [1, 2] };
}

/** Length of each leg. */
function legs(pts: readonly P3[]): number[] {
  const out: number[] = [];
  for (let i = 0; i + 1 < pts.length; i++) out.push(Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1], pts[i + 1][2] - pts[i][2]));
  return out;
}

/** Where you are `t` seconds into the ride, which leg, and whether it is over. */
export function updraftAt(path: { pts: readonly P3[]; speed: readonly number[] }, t: number): { x: number; y: number; z: number; leg: number; done: boolean } {
  const L = legs(path.pts);
  let left = Math.max(0, t);
  for (let i = 0; i < L.length; i++) {
    const dur = L[i] / path.speed[i];
    if (left <= dur) {
      const k = dur > 0 ? left / dur : 1, a = path.pts[i], b = path.pts[i + 1];
      return { x: a[0] + (b[0] - a[0]) * k, y: a[1] + (b[1] - a[1]) * k, z: a[2] + (b[2] - a[2]) * k, leg: i, done: false };
    }
    left -= dur;
  }
  const e = path.pts[path.pts.length - 1];
  return { x: e[0], y: e[1], z: e[2], leg: L.length - 1, done: true };
}

/** How long the whole ride takes (s). */
export function updraftSecs(path: { pts: readonly P3[]; speed: readonly number[] }): number {
  return legs(path.pts).reduce((s, l, i) => s + l / path.speed[i], 0);
}

export class UpdraftRide implements GameSystem {
  private path: ReturnType<typeof updraftPath>;
  private t = -1;
  private dark = false;
  private readonly ov = (dt: number): void => this.drive(dt);
  private prompt: InteractPrompt = { label: 'Ride the warm wind up', icon: 'arrow' };
  private lockP: InteractPrompt = { label: 'Not yet: the wind is cold', sub: 'Light the Updraft Hall lantern', icon: 'lock' };

  private g: Game;
  constructor(g: Game) { this.g = g;
    const H = g.world.H, { x: fx, z: fz } = UPDRAFT_FOOT, { x: tx, z: tz } = UPDRAFT_TOP;
    this.path = updraftPath({ floor: H.floorAt(fx, fz), roof: H.ceilAt(fx, fz), pit: H.h(fx, fz), rim: H.h(tx, tz) });
    const foot = this.path.pts[0];
    if (!(UPDRAFT_FIRE in FIRES)) return;
    g.interact.add({
      id: 'updraft_ride', x: foot[0], y: foot[1], z: foot[2], radius: 2.6, priority: 2, reachY: 2.8,
      prompt: () => (this.free() ? (this.open() ? this.prompt : this.lockP) : null),
      act: () => { if (!this.open()) { g.sfx('ui_error'); return; } this.start(); },
    });
  }

  /** Open once the hall's lantern has been lit (it stays open). */
  open(): boolean {
    const g = this.g;
    return g.world.fires.isLit(UPDRAFT_FIRE) || g.sim.state.firesEverLit.includes(UPDRAFT_FIRE) || g.quests.isDone('main_glowworm_sky');
  }

  private free(): boolean {
    const g = this.g, p = g.player;
    return this.t < 0 && p.alive && !p.override && !p.frozen && !g.travel.gliding && !g.travel.riding;
  }

  private start(): void {
    const g = this.g, p = g.player;
    if (!this.free()) return;
    this.t = 0;
    g.sfx('swing_light', p.pos.x, p.pos.y, p.pos.z, 0.9);
    p.override = this.ov;
  }

  private drive(dt: number): void {
    const g = this.g, p = g.player;
    this.t += dt;
    const at = updraftAt(this.path, this.t);
    // through the rock the screen goes dark: there is nothing to see in there
    const dark = at.leg >= this.path.dark[0] && at.leg < this.path.dark[1];
    if (dark !== this.dark) { this.dark = dark; g.hud.fade(dark); }
    if (dt > 1e-4) p.vel.set((at.x - p.pos.x) / dt, (at.y - p.pos.y) / dt, (at.z - p.pos.z) / dt);
    p.pos.set(at.x, at.y, at.z);
    g.physics.teleportPlayer(at.x, at.y, at.z);
    g.physics.step(dt);
    p.grounded = false;
    p.airT = 0;
    p.anim.mode = 'glide';
    const nx = this.path.pts[Math.min(at.leg + 1, this.path.pts.length - 1)];
    if (Math.hypot(nx[0] - at.x, nx[2] - at.z) > 0.5) p.yaw = Math.atan2(nx[0] - at.x, nx[2] - at.z);
    if (at.done) this.end();
  }

  private end(): void {
    const g = this.g, p = g.player;
    this.t = -1;
    if (this.dark) { this.dark = false; g.hud.fade(false); }
    if (p.override === this.ov) p.override = null;
    p.vel.set(0, 0, 0);
  }

  update(): void {
    // a death or another rig taking the hero ends the ride
    const p = this.g.player;
    if (this.t >= 0 && (!p.alive || p.override !== this.ov)) this.end();
  }
}
