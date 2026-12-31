import { Vector3 } from 'three';
import { G } from '../core/g.ts';
import { smoothstep } from '../core/math.ts';
import { findOpenGround, onTerrain } from '../core/openGround.ts';
import type { Spot } from '../core/openGround.ts';
import { raycastWorld } from '../core/physics.ts';
import { saveGame } from '../rpg/save.ts';
import { onPulpitDock, PULPIT_HOIST } from '../world/pulpitHoist.ts';
import type { Interactables } from './interact.ts';

const { board, overhang, landing, upperStop, lowerStop, useId, yaw } = PULPIT_HOIST;
const BOARDING = 0.36;
const ROLL_OUT = 2.2;
const TOTAL = ROLL_OUT + 5.7;

type Motion = {
  start: Vector3; dock: Vector3; edge: Vector3; to: Vector3; age: number; visible: boolean; returning: 'empty' | 'rider' | null;
};

const vector = (p: Spot) => new Vector3(p.x, p.y, p.z);

export class PulpitHoist {
  readonly carriage = vector(board);
  /** The same checked carriage position carries the body and drives the dressing. */
  moveVisual?: (at: Vector3) => void;
  private motion: Motion | null = null;

  constructor(interact: Interactables) {
    interact.add({ id: useId, kind: 'route', ...board, group: 'world', prompt: 'Ride the Banner windlass down',
      enabled: () => this.ready, onUse: () => this.begin(),
    });
  }

  get guarded(): boolean {
    return !!G.actors?.list?.some((a: any) => a.alive && a.faction === 'hostile' && Math.abs(a.pos.y - board.y) < 3 &&
      Math.hypot(a.pos.x - board.x, a.pos.z - board.z) < 8);
  }

  get ready(): boolean {
    return !this.motion && !!G.story?.has('spire_lit:spire_redwall') && !!G.motor?.grounded &&
      !this.guarded && !G.trials?.current && !G.dungeon?.inside;
  }

  get inTransit(): boolean { return !!this.motion && this.motion.returning !== 'empty'; }

  private checkpoint(id: string): void {
    G.events?.emit('world:interact', { id, kind: 'rest' });
    saveGame();
  }

  private safeLanding(): Spot | null {
    return findOpenGround(landing.x, G.terrain.heightAt(landing.x, landing.z), landing.z, 2.6, 0, p =>
      onTerrain(p) && !G.actors?.list?.some((a: any) => a.alive && a !== G.player && Math.abs(a.pos.y - p.y) < 3 &&
        Math.hypot(a.pos.x - p.x, a.pos.z - p.z) < (a.faction === 'hostile' ? 14 : a.radius + 1.5)));
  }

  private clear(a: Vector3, b: Vector3): boolean {
    const ray = b.clone().sub(a), d = ray.length();
    if (d < 0.01 || !G.physics) return true;
    ray.multiplyScalar(1 / d);
    for (const side of [-0.92, 0, 0.92]) for (const lift of [0.22, 1.1, 1.64]) {
      const x = a.x + Math.cos(yaw) * side, z = a.z - Math.sin(yaw) * side;
      if (raycastWorld(x, a.y + lift, z, ray.x, ray.y, ray.z, d).hit) return false;
    }
    return true;
  }

  private begin(): boolean {
    const m = G.motor;
    if (!m || !this.ready || Math.hypot(m.pos.x - board.x, m.pos.z - board.z) > board.radius || Math.abs(m.pos.y - board.y) > 2.6) return false;
    const foot = this.safeLanding();
    if (!foot) {
      this.occupied();
      return false;
    }
    const upper = findOpenGround(board.x, board.y, board.z, 1.65, 0, onPulpitDock);
    if (!upper) return false;
    const start = m.pos.clone(), dock = vector(upper), to = vector(foot);
    const edge = new Vector3(overhang.x, dock.y + 0.12, overhang.z);
    const visible = this.clear(start, dock) && this.clear(dock, edge) && this.clear(edge, to);
    this.motion = { start, dock, edge, to, age: 0, visible, returning: null };
    this.checkpoint(upperStop);
    m.vel.set(0, 0, 0);
    m.setExternal(true);
    G.audio?.play('work_rope', { ...m.pos, y: m.pos.y + 1, vol: 0.72, pitch: 0.82 });
    if (G.player) G.player.invulnTime = Math.max(G.player.invulnTime, visible ? TOTAL + 0.5 : 1.2);
    if (!visible) G.events?.emit('ui:fade', { to: 1, dur: 0.38 });
    return true;
  }

  update(dt: number): void {
    const motion = this.motion;
    if (!motion) return;
    const m = G.motor;
    const aboard = motion.returning !== 'empty';
    if (aboard && (!m || m.state !== 'external' || G.player?.alive === false)) {
      this.reset();
      return;
    }
    motion.age += dt;
    if (motion.visible && !motion.returning && motion.age >= ROLL_OUT && motion.age - dt < ROLL_OUT) {
      G.audio?.play('work_reel', { ...motion.edge, y: motion.edge.y + 2.4, vol: 0.6, pitch: 0.73 });
    }
    const t = motion.returning ? TOTAL - motion.age : motion.age;
    if (motion.visible) {
      const first = t <= ROLL_OUT;
      const k = first ? smoothstep(BOARDING, ROLL_OUT, t) : smoothstep(ROLL_OUT, TOTAL, t);
      this.carriage.lerpVectors(first ? motion.dock : motion.edge, first ? motion.edge : motion.to, k);
      this.moveVisual?.(this.carriage);
      if (aboard) {
        if (!motion.returning && t < BOARDING) m.pos.lerpVectors(motion.start, motion.dock, smoothstep(0, BOARDING, t));
        else m.pos.copy(this.carriage);
      }
    }
    if (motion.age < (motion.visible ? TOTAL : 0.44)) return;
    if (motion.returning) {
      if (aboard) m.setExternal(false);
      this.reset();
      return;
    }
    const spot = this.safeLanding();
    if (spot) {
      m.pos.set(spot.x, spot.y, spot.z);
      m.setExternal(false);
      this.checkpoint(lowerStop);
    } else if (motion.visible) {
      motion.age = 0;
      motion.returning = 'rider';
      if (G.player) G.player.invulnTime = Math.max(G.player.invulnTime, TOTAL + 0.5);
      G.events?.emit('ui:toast', { text: 'The landing filled while you were on the line. The windlass is carrying you back.', kind: 'warn' });
      return;
    } else {
      m.pos.copy(motion.dock);
      m.setExternal(false);
      this.occupied();
    }
    if (motion.visible && spot) {
      motion.age = 0;
      motion.returning = 'empty';
    } else this.reset();
  }

  private occupied(): void {
    G.events?.emit('ui:toast', { text: 'The landing below is occupied. Wait for it to clear.', kind: 'warn' });
  }

  private reset(): void {
    if (this.motion && !this.motion.visible) G.events?.emit('ui:fade', { to: 0, dur: 0.45 });
    this.carriage.copy(this.motion?.dock ?? board);
    this.motion = null;
    this.moveVisual?.(this.carriage);
  }
}
