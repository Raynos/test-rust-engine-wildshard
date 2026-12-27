// Shader pieces for the three great lanterns (STORY.md quest 8). The sea's belly sags over each of their regions until
// its lantern is lit; then it lifts, and the region's ground, air and sky are warm for good. Strings only, so the
// shared toon shader (toon.ts) and the ceiling (water.ts) read one set of rules. uLanterns: x, z, lit 0..1.

/** how far a lantern's light reaches over the ground (m) */
export const LANTERN_REACH = 125;

export const LANTERN_PARS = /* glsl */ `
uniform vec3 uLanterns[3];
float lanternAt(vec2 p, vec3 l) { float d = length(p - l.xy) / ${LANTERN_REACH.toFixed(1)}; d = clamp(1.0 - d, 0.0, 1.0); return d * d * (3.0 - 2.0 * d); }
/** the lanterns' light at a place */
float lanternLit(vec2 p) { return min(1.0, lanternAt(p, uLanterns[0]) * uLanterns[0].z + lanternAt(p, uLanterns[1]) * uLanterns[1].z + lanternAt(p, uLanterns[2]) * uLanterns[2].z); }
/** the same on the ceiling, seen from far under it: it spreads wider */
float lanternSkyLit(vec2 p) { float k = 0.0; for (int i = 0; i < 3; i++) { float d = clamp(1.0 - length(p - uLanterns[i].xy) / 215.0, 0.0, 1.0); k += d * d * (3.0 - 2.0 * d) * uLanterns[i].z; } return min(1.0, k); }
/** how far the sea's belly hangs there (m): a great slow bulge over each unlit lantern, breathing */
float skySag(vec2 p, float t) {
  float s = 0.0;
  for (int i = 0; i < 3; i++) {
    float d = length(p - uLanterns[i].xy) / 118.0, b = clamp(1.0 - d * d, 0.0, 1.0);
    s += b * b * (1.0 - uLanterns[i].z) * (21.0 + 1.6 * sin(t * 0.6 + float(i) * 2.1));
  }
  return s;
}
`;

/** after the light is summed: the hanging sky's own shadow where it is not lit; where it is, gold on what faces the lamp's side of the sky, rose in its shade */
export const LANTERN_WARM = /* glsl */ `
  #ifndef TOON_NO_WATER
  if (deepAir > 0.5) {
    tCol *= mix(vec3(1.0), vec3(0.6, 0.68, 0.9), 0.8 * clamp(skySag(vWPos.xz, 0.0) / 21.0, 0.0, 1.0));
    float lw = lanternLit(vWPos.xz);
    tCol += diffuseColor.rgb * mix(vec3(0.42, 0.1, 0.2), vec3(1.0, 0.56, 0.2), smoothstep(-0.2, 0.6, tNw.y)) * lw * 0.95;
  }
  #endif`;

/** the air over a lit region is warm from afar: a glow on the horizon to walk home by */
export const LANTERN_AIR = /* glsl */ `
  if (cameraPosition.y < CEIL_Y) fogC = mix(fogC, vec3(1.0, 0.6, 0.36), lanternLit(wpos.xz) * 0.6 * (1.0 - smoothstep(-40.0, 90.0, wpos.y - cameraPosition.y)));`;

/** the ceiling itself (water.ts): ink blue where it hangs, sunrise where a lantern holds it up. Changes colB. */
export const CEIL_LANTERNS = /* glsl */ `
          {
            float hang = clamp(skySag(vWPos.xz, 0.0) / 21.0, 0.0, 1.0), up = lanternSkyLit(vWPos.xz) * (1.0 - 0.85 * hang); // (no neighbour's light on one that still hangs)
            // a belly has weight: darker to its lowest point, its seams stretched to dull lines
            colB = mix(colB, vec3(0.004, 0.03, 0.15) + colB * vec3(0.1, 0.16, 0.3), min(1.0, hang * 1.5) * 0.94);
            float lum = dot(colB, vec3(0.3, 0.5, 0.2));
            colB = mix(colB, mix(vec3(0.92, 0.26, 0.2), vec3(1.0, 0.72, 0.28), smoothstep(0.3, 0.9, lum)) * (0.5 + 0.55 * lum), up * 0.85 * smoothstep(0.0, 0.5, up));
          }`;

/** and the sky over a place takes some of that place's own air (the colour script's), its seams still the lightest thing */
export const CEIL_AIR = /* glsl */ `
          colB = mix(colB, uFogColor * (0.55 + 1.5 * dot(colB, vec3(0.3, 0.5, 0.2))), 0.42 * below);`;
