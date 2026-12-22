import type { Vector3 } from 'three';
import type { PlayerShot } from '../../../cuts/types.ts';

export const PRACTICE_KITE_RADIUS = 1.5;
export const PRACTICE_KITE_RANGE = 90;

export interface PracticeKiteImpact {
  readonly pos: Vector3;
  readonly dir: Vector3;
  readonly kind: PlayerShot['kind'];
  readonly charge: number;
}

/** The shared motion and accepted hit for a moving dock target. */
export interface PracticeKite {
  readonly base: Vector3;
  readonly phase: number;
  alive: boolean;
  impact?: PracticeKiteImpact;
}

export function practiceKitePosition(kite: PracticeKite, time: number, out: Vector3): Vector3 {
  const { base, phase } = kite;
  return out.set(
    base.x + Math.sin(time * 0.5 + phase) * 1.6,
    base.y + Math.sin(time * 0.8 + phase * 2),
    base.z + Math.cos(time * 0.37 + phase) * 2.2,
  );
}
