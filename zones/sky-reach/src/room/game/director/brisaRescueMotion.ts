import { Vector3 } from 'three';

export type RescueActor = 'brisa' | 'corwin';
export type RescuePhase = 'miss' | 'net' | 'orchard_line' | 'helm' | 'aboard' | 'shore' | 'gull_line' | 'yard';

export interface RescuePose {
  readonly pos: Vector3;
  readonly velocity: Vector3;
  yaw: number;
  phase: RescuePhase;
  motion: 'idle' | 'board';
  canTalk: boolean;
}

interface Actor extends RescuePose { present: boolean }

function actor(): Actor {
  return { pos: new Vector3(), velocity: new Vector3(), yaw: 0, phase: 'net', motion: 'idle', canTalk: false, present: false };
}

/** Live override for the two named residents. Their normal work resumes from
 * these positions when the rescue releases them. */
export class BrisaRescueMotion {
  private readonly actors = { brisa: actor(), corwin: actor() };

  pose(id: string): Readonly<RescuePose> | null {
    if (id !== 'brisa' && id !== 'corwin') return null;
    const a = this.actors[id];
    return a.present ? a : null;
  }

  place(id: RescueActor, phase: RescuePhase, pos: Vector3, yaw: number, motion: RescuePose['motion'], dt: number, canTalk = false): void {
    const a = this.actors[id];
    if (a.present && dt > 0) a.velocity.subVectors(pos, a.pos).multiplyScalar(1 / dt);
    else a.velocity.setScalar(0);
    a.pos.copy(pos);
    a.yaw = yaw;
    a.phase = phase;
    a.motion = motion;
    a.canTalk = canTalk;
    a.present = true;
  }

  clear(id: RescueActor): void { this.actors[id].present = false; }
}
