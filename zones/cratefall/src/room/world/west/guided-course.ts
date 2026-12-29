import { fmtTime } from '../../core/util.ts';
import type { Game } from '../../../cuts/types.ts';
import { playDt } from '../../systems/playclock.ts';
import { Course } from '../../systems/world.ts';

/** Replace the guide overlay for a timed route without changing the pin or tracked quest. */
export class GuidedCourse extends Course {
  private waypoint: HTMLElement | null = null;
  cue = '';
  private world: Game;
  private count: number;
  constructor(world: Game, id: string, name: string, count: number) {
    super(world, id, name, count); this.world = world; this.count = count;
  }
  override start() {
    if (this.running) return;
    super.start();
    if (!this.running) return;
    this.cue = '';
    this.waypoint = this.world.hud.hud.querySelector('.gmark:not([hidden])');
    if (this.waypoint) this.waypoint.hidden = true;
  }
  private restore() {
    if (this.waypoint) this.waypoint.hidden = false;
    this.waypoint = null;
  }
  override cancel(silent = false) { this.restore(); super.cancel(silent); }
  override finish() { this.restore(); return super.finish(); }
  override update(dt: number) {
    if (!this.running) return;
    this.time += playDt(this.world, dt);
    this.world.hud.setTimer(this.cue || this.name, fmtTime(this.time), `${this.progress}/${this.count}`, undefined, this);
  }
}
