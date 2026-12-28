import { high } from '@engine2/sdk';

// The room never dims the sky's light under its trees. The engine's bake does, and a closed forest came out
// black. So every surface takes most of that light back; what is left of the dimming still grounds things.
export const DIM = 0.25;
/** The room lights the first 44 m of its forest air by a pass over the picture: sun that comes through the crowns, and
 *  cold mist that lies low. On shaded ground that is as much light as the ground's own. The engine has no such pass, so
 *  each surface adds what lies between it and the eye, with the crowns' gaps evenly spread: the light of the shafts
 *  without the shafts. `OPEN` is how much sun they let through on the mean, a guess held against pairs. Where a space
 *  has no sun, there is none. */
const OPEN = 0.4, STRENGTH = 1.3;
export const AIR = /* wgsl */ `{
    let way = clamp(p.dist, 4.0, 44.0) - 4.0; let y = p.pos.y + p.view.y * (p.dist - way * 0.5 - 4.0); let low = 1.0 - smoothstep(4.0, 10.0, y);
    let beam = ${OPEN} * (0.54 + 0.46 * low) * (1.0 - smoothstep(14.0, 34.0, y)) * (0.00059 + 0.00286 * pow(max(-dot(z.sun_dir.xyz, p.view), 0.0), 5.0));
    s.glow += select(0.0, ${STRENGTH}, z.sun_col.r > 0.0) * way * (vec3f(1.0, 0.815, 0.51) * beam + vec3f(0.43, 0.67, 0.8) * (${(0.00087 * (1 - 0.55 * OPEN)).toFixed(6)} * low));
  }`;
/** The same for leaves, which run their own shader on phones too. There it is this air's mean in one curve over height, without the
 *  glow around the sun: thick in the hollow, a quarter of it at 10 m, next to nothing in the crowns and down in the mines. Without
 *  any, near leaves would stand darker than all that is painted, whose colours have this air. */
export const LEAF_AIR = high(AIR, 's.glow += vec3f(0.0012, 0.0014, 0.00137) * (clamp(p.dist - 4.0, 0.0, 40.0) / (1.0 + 0.03 * p.pos.y * p.pos.y));');
/** Goes last in a surface shader, once colour, normal and glow are set. */
const skylight = (air: string): string => /* wgsl */ `s.glow += s.color * (1.0 - s.metal) * mix(z.amb_down.rgb, z.amb_up.rgb, s.nrm.y * 0.5 + 0.5) * (1.0 - p.sky) * ${(0.3183 * (1 - DIM)).toFixed(4)};
  ${air}`;
export const SKYLIGHT = skylight(AIR), LEAF_LIGHT = skylight(LEAF_AIR);
