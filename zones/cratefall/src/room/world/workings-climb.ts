import * as THREE from 'three';
import { clamp, lerp, smooth } from '../core/util.ts';
import type { Locomotion } from '../entities/humanoid/types.ts';
import type { MoveMode, Player } from '../../cuts/types.ts';
import type { Game } from '../../cuts/types.ts';
import { placePlayer } from './west/kitA.ts';

/**
 * Climbing on the High Workings' faces: the scramble face and the ladder up the cliff to the mouth, and the
 * ladder out of the Benches' pit. The same handling as the Climb Yard's (west/climb.ts): run or jump into a
 * face, or use the prompt; the stick climbs (and traverses a wall), jump lets go, the top mantles over.
 */
export interface ClimbFace {
  id: string; kind: 'wall' | 'ladder';
  /** base centre on the face plane, outward normal (unit, axis aligned), half width, vertical extent */
  x: number; z: number; nx: number; nz: number; half: number; y0: number; y1: number;
  onTop?: () => void;
}

const _f = new THREE.Vector3(), _v = new THREE.Vector3();

class FaceClimb implements MoveMode {
  name: Locomotion = 'climb';
  s!: ClimbFace; u = 0; y = 0;
  private mantle = 0; private from = new THREE.Vector3(); private to = new THREE.Vector3();
  private stepAcc = 0;
  cooldown = 0;
  private game: Game;
  private hint: () => void;
  constructor(game: Game, hint: () => void) { this.game = game; this.hint = hint;}
  begin(s: ClimbFace, u: number, y: number) {
    this.s = s; this.name = s.kind === 'ladder' ? 'ladder' : 'climb';
    this.u = clamp(u, -s.half, s.half); this.y = clamp(y, s.y0, s.y1 - 1.0); this.mantle = 0; this.stepAcc = 0;
    this.game.player.setMode(this);
    this.hint();
  }
  enter(p: Player) { p.vel.set(0, 0, 0); p.grounded = false; this.game.sfx('ladder_step', { vol: 0.7 }); }
  private place() {
    const s = this.s, off = s.kind === 'ladder' ? 0.5 : 0.44;
    placePlayer(this.game, s.x - s.nz * this.u + s.nx * off, this.y, s.z + s.nx * this.u + s.nz * off);
    this.game.player.yaw = Math.atan2(-s.nx, -s.nz);
  }
  update(p: Player, dt: number) {
    const g = this.game, s = this.s, inp = g.input;
    if (this.mantle > 0) {
      this.mantle = Math.min(1, this.mantle + dt / 0.42);
      const k = this.mantle, ky = Math.min(1, k * 1.7), kh = smooth(0.4, 1, k);
      placePlayer(g, lerp(this.from.x, this.to.x, kh), lerp(this.from.y, this.to.y, ky), lerp(this.from.z, this.to.z, kh));
      p.pose.climbPhase += dt * 1.5;
      if (k >= 1) { p.setMode(null); p.teleport(this.to.x, this.to.y + 0.02, this.to.z, p.yaw); this.cooldown = 0.5; g.sfx('land', { vol: 0.5 }); s.onTop?.(); }
      return;
    }
    const can = p.controllable && !p.dead;
    const ladder = s.kind === 'ladder';
    const my = can ? inp.moveY : 0, mx = can && !ladder ? inp.moveX : 0;
    const vy = my * (my > 0 ? (ladder ? 3.6 : 2.7) : (ladder ? 5.0 : 3.4)), vu = mx * 2.3;
    this.y += vy * dt; this.u = clamp(this.u + vu * dt, -s.half, s.half);
    p.vel.set(0, vy, 0);
    const moved = (Math.abs(vy) + Math.abs(vu)) * dt;
    p.pose.climbPhase += moved;
    this.stepAcc += moved;
    if (this.stepAcc > (ladder ? 0.68 : 0.8)) {
      this.stepAcc = 0;
      g.sfx(ladder ? 'ladder_step' : 'step_stone', { vol: 0.55, pitch: 0.9 + Math.random() * 0.25 });
      if (!ladder && Math.random() < 0.5) { _v.set(p.pos.x - s.nx * 0.3, p.pos.y + 1.2, p.pos.z - s.nz * 0.3); g.fx.dust(_v, 1, 0.35, 0xd9c6a6); }
    }
    // bottom: step off
    if (this.y <= s.y0 && my < -0.2) {
      this.y = s.y0; this.place();
      p.setMode(null); p.teleport(p.pos.x + s.nx * 0.15, s.y0 + 0.02, p.pos.z + s.nz * 0.15, p.yaw); this.cooldown = 0.6;
      return;
    }
    this.y = Math.max(this.y, s.y0);
    // top: mantle over the edge
    if (this.y >= s.y1 - 1.0) {
      this.y = s.y1 - 1.0; this.place();
      this.from.copy(p.pos);
      this.to.set(s.x - s.nz * this.u - s.nx * 0.8, s.y1, s.z + s.nx * this.u - s.nz * 0.8);
      this.mantle = 0.001;
      return;
    }
    // jump: push off
    if (can && inp.consume('jump')) {
      this.place();
      p.setMode(null);
      p.yaw = Math.atan2(s.nx, s.nz);
      p.launch(s.nx * 5.2, 6.6, s.nz * 5.2);
      this.cooldown = 0.55;
      g.sfx('jump');
      return;
    }
    this.place();
  }
  exit(p: Player) { p.vel.y = Math.max(0, p.vel.y); }
}

/**
 * Make `faces` climbable while `near()` holds. Each gets a "Climb" prompt at its foot and a "Climb down" at its
 * top, and a player who runs (or jumps) into one takes hold of it.
 */
export function climbFaces(game: Game, faces: ClimbFace[], near: () => boolean) {
  (game as any).climbs.push(...faces);
  const pl = game.player;
  let hinted = false;
  const hint = () => { if (!hinted) { hinted = true; game.hud.toast('Climbing', 'info', 'Stick to climb · Jump to let go'); } };
  const mode = new FaceClimb(game, hint);
  for (const s of faces) {
    const uOf = () => (pl.pos.x - s.x) * -s.nz + (pl.pos.z - s.z) * s.nx;
    game.interact.add({
      id: 'climb#' + s.id, pos: new THREE.Vector3(s.x + s.nx * 0.7, s.y0 + 0.2, s.z + s.nz * 0.7), radius: s.kind === 'wall' ? s.half + 1.0 : 1.7, icon: 'grapple', priority: 0.5,
      label: s.kind === 'wall' ? 'Climb' : 'Climb the ladder', enabled: () => !pl.mode && pl.pos.y < s.y0 + 1.5,
      onUse: () => mode.begin(s, uOf(), s.y0 + 0.05),
    });
    game.interact.add({
      id: 'climbdown#' + s.id, pos: new THREE.Vector3(s.x - s.nx * 0.8, s.y1 + 0.2, s.z - s.nz * 0.8), radius: s.kind === 'wall' ? s.half + 0.6 : 1.6, icon: 'grapple',
      label: 'Climb down', enabled: () => {
        if (pl.mode || !pl.grounded || Math.abs(pl.pos.y - s.y1) > 0.8) return false;
        const d = (pl.pos.x - s.x) * s.nx + (pl.pos.z - s.z) * s.nz;
        return d > -1.9 && d < 0.3 && Math.abs(uOf()) < s.half + 0.5;
      },
      onUse: () => mode.begin(s, uOf(), s.y1 - 1.05),
    });
  }
  // auto-grab: run or jump into a face
  let push = 0;
  game.addSystem({
    update(dt: number) {
      mode.cooldown = Math.max(0, mode.cooldown - dt);
      if (!near() || pl.mode || !pl.controllable || pl.dead || mode.cooldown > 0) { push = 0; return; }
      const inp = game.input, mag = Math.hypot(inp.moveX, inp.moveY);
      if (mag < 0.4) { push = 0; return; }
      game.cameraRig.forward(_f);
      const wx = (-_f.z * inp.moveX + _f.x * inp.moveY) / mag, wz = (_f.x * inp.moveX + _f.z * inp.moveY) / mag;
      let hit: ClimbFace | null = null, hu = 0;
      for (const s of faces) {
        const dx = pl.pos.x - s.x, dz = pl.pos.z - s.z, dist = dx * s.nx + dz * s.nz;
        if (dist < 0.15 || dist > 0.8) continue;
        const u = dx * -s.nz + dz * s.nx;
        if (Math.abs(u) > s.half + 0.25 || pl.pos.y < s.y0 - 0.4 || pl.pos.y > s.y1 - 1.3) continue;
        if (-(wx * s.nx + wz * s.nz) < 0.55) continue;
        hit = s; hu = u; break;
      }
      if (!hit) { push = 0; return; }
      push += dt;
      if (!pl.grounded || push > 0.22) { push = 0; mode.begin(hit, hu, Math.max(pl.pos.y, hit.y0 + 0.02)); }
    },
  });
  return mode;
}
