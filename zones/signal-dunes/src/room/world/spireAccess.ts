import type { G } from '../core/g.ts';
import { ERG_KEYWAY, MASSIFS, POI } from './zone.ts';

export const SPIRE_PLATFORM_RISE = 0.9;
export const SPIRE_MIDDLE_RISE = 0.7;
export const SPIRE_STAIR_DEPTH = 0.4;
export const SPIRE_STAIR_WIDTH = 3.05;
export const GLASS_CONDUCTOR_TIP = 5.45;
export const SPIRE_OUTER_KEY_REACH = 5.4;
export const PULPIT_TOP = MASSIFS.find(({ id }) => id === 'mesa_pulpit')!.top;

function access(id: string, face: number, steps: number, stairRise: number) {
  const centre = POI[id];
  const outer = 6.3 + steps * SPIRE_STAIR_DEPTH;
  const onFace = (run: number) => ({ x: centre.x + run * Math.sin(face), z: centre.z + run * Math.cos(face) });
  return { centre, face, steps, stairRise, outer, socket: { ...onFace(3.1), radius: 3.05 },
    foot: onFace(outer + 0.6), top: onFace(5.95), keyLanding: onFace(5.45) };
}

// The first spire is half buried. Its open face follows the keyway in
// the sand. The runout comes right up to the sill, with no outer stair.
export const ERG_ACCESS = access('spire_erg', Math.atan2(
  ERG_KEYWAY.bed.x - POI.spire_erg.x, ERG_KEYWAY.bed.z - POI.spire_erg.z,
), 0, 0);

/** The live prompt, steps and compass share each stair and its visible bronze socket. */
export const MARROW_ACCESS = access('spire_wormgrave', 2.6, 17, 0.27);
/** Only a world with the solid stair has a landing. Its height comes from the site builder. */
export const marrowLandings = new WeakMap<typeof G.physics, number>();
export const GLASS_ACCESS = access('spire_glass', 3.9, 5, 0.21);
export const HIGH_ACCESS = access('spire_redwall', 5.2, 6, 0.185);
export const SPIRE_ACCESSES: readonly SpireAccess[] = [MARROW_ACCESS, GLASS_ACCESS, HIGH_ACCESS];
export type SpireAccess = ReturnType<typeof access>;

export function spireBase(approach: SpireAccess, height: number): number {
  return approach === HIGH_ACCESS && Math.abs(height - PULPIT_TOP) > 3 ? PULPIT_TOP : height;
}

/** Only the short low join is graded. The route then returns to the existing ash shoulder. */
export const MARROW_TRAIL_PROFILE = [
  [-127.16, -190.58, -3.79], [-129, -186, -3.85], [-132, -181, -4.05], [-134, -178, -5.57], [-136, -175, -6.66],
] as const;

export const MARROW_BONE_LINE = [
  ...MARROW_TRAIL_PROFILE.slice(1).map(([x, z]) => [x, z] as const), [-139, -166], [-141, -157],
  [-136.5, -152.75], [-136.5, -146.25], [-132, -139], [-128, -134],
] as const;
