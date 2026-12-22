// The room never dims the sky's light under its trees. The engine's bake does, and a closed forest came out
// black. So every surface takes most of that light back; what is left of the dimming still grounds things.
export const DIM = 0.25;
/** Goes last in a surface shader, once colour, normal and glow are set. */
export const SKYLIGHT = /* wgsl */ `s.glow += s.color * (1.0 - s.metal) * mix(z.amb_down.rgb, z.amb_up.rgb, s.nrm.y * 0.5 + 0.5) * (1.0 - p.sky) * ${(0.3183 * (1 - DIM)).toFixed(4)};`;
