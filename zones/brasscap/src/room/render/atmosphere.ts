// The look of the air: one long sunset. The sun and the air's settings the game
// changes (the time, a dust storm), read by the render base (src/base/air.ts).
import * as THREE from 'three';

/** Direction *to* the sun: low in the west-south-west, straight up the canyon. */
export const SUN_DIR = new THREE.Vector3(-0.8, 0.235, 0.45).normalize();

/** Nothing built is taken out of the picture lower than this over the ground at his boots, metres (base/mat.ts `lensMask`): on the roof of a coach he hung in the air over the seats. */
export const KNEE = 0.5;

export const atmo = {
  uSunDir: { value: SUN_DIR.clone() },
  /** Direct sunlight (linear HDR). */
  uSunCol: { value: new THREE.Color(5.4, 3.0, 1.25) },
  /** Ambient from the sky dome above. */
  uSkyCol: { value: new THREE.Color(0.33, 0.35, 0.74) },
  /** Ambient bounced from the sunlit rock below. */
  uGroundCol: { value: new THREE.Color(0.7, 0.31, 0.23) },
  uTime: { value: 0 },
  /** 0 = clear evening, 1 = inside a dust storm. */
  uDust: { value: 0 },
  /** 0 = a storm of one amber, 1 = its tail: what of it stands in a mesa's shade is violet, and only what the sun reaches is gold. */
  uDustCool: { value: 0 },
  uFogDensity: { value: 0.00046 },
  /** Where the lens is, and w: 1 while it follows the drifter from behind (0 at the eye, in a talk, in a scene). */
  uLensAt: { value: new THREE.Vector4(0, 0, 0, 0) },
  /** The drifter's chest, which the lens must see. */
  uLensTo: { value: new THREE.Vector3() },
  /** The camera director's fades, 0..1: x everything built hard up against the lens, y everything built on the line from it to `uLensTo`, z how much wider than a body that line is, metres, w 1 where it is to reach right up to him (the arm is through the wall at his back). */
  uLensFade: { value: new THREE.Vector4() },
  /** What he stands on stays, whatever the two above say: the plane through his boots, as height = x * its x + z * its y + its z. See `KNEE`. */
  uLensFoot: { value: new THREE.Vector3(0, 0, -1e4) },
};
