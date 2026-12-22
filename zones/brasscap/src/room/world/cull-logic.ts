// What the dresser's cells may skip without the picture changing (dress.ts).
//
// The mines are dressed in the same 50 m cells as the mesa top over them, so
// a cell of town and the drift 130 m under it were one mesh with one bound
// the height of the mesa: never culled, and drawn into the sun's near shadow
// map from wherever the column over the drifter passed through the rock.
// Split them and each can go when it cannot be seen:
//
//  - a cell in the rock (its props well under the ground's top) is only seen
//    from close, like the rock's own interior chunks (terrain.ts): past its
//    radius plus INTERIOR_SEE of the camera it is hidden;
//  - it never casts into the near shadow map: from the surface the rock over
//    it is nearer the sun, and inside the sun is put out by the sky probe
//    (lit.ts: no sky, no sun), so whatever it writes there is never read;
//  - from deep in the rock (no sky at the eye) the props on the mesa tops
//    cannot be seen: any line to them from below runs on into open sky, and
//    an eye that sees sky would read some.

/** A prop this far under the ground's top surface stands in the rock (m). */
export const UNDER = 6;
/** Rock cells are drawn this far past their radius from the camera (as the interior chunks, terrain.ts). */
export const INTERIOR_SEE = 150;
/** At most this much sky at the eye counts as none (the probe is 0..1). */
export const NO_SKY = 0.004;
/** A cell whose lowest point is at least this high is on a mesa top (the canyon rim stands at about 226). */
export const MESA_TOP = 215;
/** ...and is hidden from an eye in the rock at least this far under it. */
export const MESA_BELOW = 40;

/**
 * Does a prop at height y stand in the rock, where the ground's top is at
 * `top` and the prop sees `sky`? (A ledge under an overhang sees sky: it is
 * not in the rock, whatever stands over it.)
 */
export function inRock(y: number, top: number, sky: number): boolean {
  return y < top - UNDER && sky <= NO_SKY;
}

/**
 * The storey a height is in: under the rim (the canyon and its benches), the mesa tops, or the
 * buttes over them. A cell and a far block hold one storey each, so a camp on the canyon floor is
 * not bound in one box with the town on the rim over it: the boxes stay shallow, so the view and
 * the near shadow map leave out more of what they cannot see (blocks.ts, render/shadows.ts).
 */
export function storey(y: number): string {
  return y < 180 ? ',b0' : y < 300 ? '' : ',b2';
}

/** The cell a spot falls in: 50 m squares, by storey (at height `y`), the rock's cells apart from the surface's. */
export function cellKey(x: number, z: number, rock: boolean, size: number, y?: number): string {
  return `${Math.floor(x / size)},${Math.floor(z / size)}${y === undefined ? '' : storey(y)}${rock ? ',r' : ''}`;
}

/** Is a rock cell (bound centre `dist` from the camera, radius `r`) close enough to be seen? */
export function rockSeen(dist: number, r: number): boolean {
  return dist < r + INTERIOR_SEE;
}

/** Is a mesa-top cell (lowest point `minY`) out of sight of an eye at height `eyeY` with `sky` at it? */
export function mesaHidden(minY: number, eyeY: number, sky: number): boolean {
  return sky <= NO_SKY && minY >= MESA_TOP && eyeY <= minY - MESA_BELOW;
}
