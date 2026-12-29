import * as THREE from 'three';
import { smooth } from '../core/util.ts';
import type { RobotRig } from '../../cuts/types.ts';
import type { Game } from '../../cuts/types.ts';
import { Geo } from '../gfx/geo.ts';
import { worldMat } from '../gfx/material.ts';
import { replacement } from './locks-art.ts';
import { R3, X, Y } from './locks-build.ts';

const SEATED = 2.32, RELEASED = 3;

/** A second leaf runs down the seaward side of the mite. No combat entity,
 * target or reward exists during the handover. Only a seated leaf is saved. */
export class Sluice {
  private leaf: THREE.Mesh;
  private brace: RobotRig | null = null;
  private elapsed = 0;
  private spray = 0;
  private seat = new THREE.Vector3(X + 28, Y + R3.water, R3.z1 - 2.9);
  private jet = new THREE.Vector3();
  private flow = new THREE.Vector3(0, 0.35, -1);

  private game: Game;
  private parent: THREE.Group;
  constructor(game: Game, parent: THREE.Group) { this.game = game; this.parent = parent;
    const geo = new Geo();
    replacement(geo);
    this.leaf = geo.mesh(worldMat());
    this.leaf.rotation.y = Math.PI;
    parent.add(this.leaf);
    this.reset();
  }

  reset() {
    this.release();
    this.spray = 0;
    this.elapsed = this.game.state.flag('dl_sluice') || this.game.state.flag('dl_stage') >= 3 ? RELEASED : 0;
    this.pose();
  }

  release() {
    if (!this.brace) return;
    this.parent.remove(this.brace.root);
    this.brace.dispose();
    this.brace = null;
  }

  private pose() {
    const drop = smooth(0.46, SEATED, this.elapsed);
    this.leaf.position.set(this.seat.x, Y + 11.86 - 6.34 * drop, R3.z1 - 1.92);
    if (this.brace) {
      const dive = smooth(SEATED, RELEASED, this.elapsed);
      this.brace.root.position.set(this.seat.x, this.seat.y - 0.26 - dive * 3, this.seat.z - 0.92 - dive * 4);
      this.brace.root.rotation.y = Math.PI;
    }
  }

  /** Called only while awaiting the boss. Once tripped the brake runs to
   * completion, even when Rook backs out. The original fight trigger still applies. */
  update(dt: number, atDock: boolean) {
    if (this.elapsed >= RELEASED) return true;
    const g = this.game;
    if (!this.brace) {
      if (!atDock && g.player.pos.z < 156) return false;
      this.brace = g.makeRobot('mite', { variant: 'elite', scale: 2.6 });
      this.parent.add(this.brace.root);
    }
    const before = this.elapsed;
    if (atDock || before > 0) this.elapsed = Math.min(RELEASED, before + dt);
    if (!before && this.elapsed > 0) {
      g.hud.toast('Barnacle is holding the breach', 'info', 'The spare sluice is coming down');
      g.sfx('gate_close', { pos: this.seat });
    }
    this.pose();
    this.brace.update(dt, { action: 'windup', cue: 'leap', t: 0.65, time: g.state.d.playTime, speed: 0, aimPitch: 0, aimYaw: 0, charge: 0, damage: 0 });
    if (this.elapsed < SEATED) {
      this.spray -= dt;
      if (this.spray <= 0 && g.player.pos.z > 158) {
        this.spray = 0.1;
        for (const s of [-1, 1]) {
          this.jet.copy(this.seat);
          this.jet.x += s * 2.1;
          this.jet.y += Math.min(2.3, this.leaf.position.y - this.seat.y - 3);
          g.fx.emit(this.jet, { count: 5, speed: [3, 5], dir: this.flow, spread: 0.26, gravity: 10, life: [0.4, 0.8], size: [0.25, 0.58], color: 0xbcefff, alpha: 0.72 });
        }
      }
    } else if (before < SEATED) {
      g.state.setFlag('dl_sluice');
      g.sfx('plate_click', { pos: this.seat });
      g.sfx('splash', { pos: this.seat });
      g.fx.emit(this.seat, { count: 22, speed: [1, 4], up: 3.4, gravity: 9, life: [0.45, 0.87], size: [0.23, 0.54], color: 0xbcefff, alpha: 0.78 });
      g.fx.ring(this.seat, 5, 0xa1ecfa, 0.66, 1.8);
      g.cameraRig.shake(0.22);
    }
    if (this.elapsed < RELEASED) return false;
    this.release();
    return true;
  }
}
