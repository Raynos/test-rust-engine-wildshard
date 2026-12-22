// Cast shade as a painter lays it (V3 plan 5.1 item 1): one clean edge, one violet, never black.
//
// The edge. three's PCF filter turns five taps by a noise that differs from pixel to pixel; the cel step then
// hardened that noise into stipple. Here the taps are a fixed tent (Castano's bilinear PCF: 4 taps for a 3x3
// texel tent on the phone, 9 for 5x5 on the desktop, against three's 5), which is a smooth ramp a few texels
// wide with no noise in it, and the step is cut through its middle, one pixel soft at any distance.
//
// The colour. What the sun does not reach takes the sky's violet (sky.ts `ambSky`), and over that a thin floor
// of the same violet that does not ask what the thing's own colour is (`uShadeFloor`): a tarred post or a dark
// trunk in shade is dusk, not a hole; what has light of its own colour keeps it (the floor goes as that grows). The floor is the place's and the hour's (sky.ts).

import { lk } from './look.ts';

/** after three's <shadowmap_pars_fragment> and <shadowmask_pars_fragment> */
export const CEL_SHADOW_PARS = (phone: boolean): string => /* glsl */ `
#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0 && defined(SHADOWMAP_TYPE_PCF)
  #define SH_TAP(u, v) texture(directionalShadowMap[0], vec3(shB + vec2(u, v) * shI, sc.z))
  /** how lit this point is by the sun's map, 0..1, as a ramp a few texels wide */
  float celShadowRamp() {
    vec3 sc = vDirectionalShadowCoord[0].xyz / vDirectionalShadowCoord[0].w;
    sc.z += directionalLightShadows[0].shadowBias;
    // (past the map's rim there is no shade; it goes over the last twentieth, so no line shows where it ends)
    vec2 rim = abs(sc.xy - 0.5);
    float out0 = smoothstep(0.45, 0.495, max(rim.x, rim.y));
    if (out0 >= 1.0 || sc.z > 1.0) return 1.0;
    vec2 shS = directionalLightShadows[0].shadowMapSize, shI = 1.0 / shS;
    vec2 uv = sc.xy * shS, shB = floor(uv + 0.5);
    float s = uv.x + 0.5 - shB.x, t = uv.y + 0.5 - shB.y;
    shB = (shB - 0.5) * shI;
    ${phone ? /* glsl */ `vec2 uw = vec2(3.0 - 2.0 * s, 1.0 + 2.0 * s), vw = vec2(3.0 - 2.0 * t, 1.0 + 2.0 * t);
    vec2 u = vec2((2.0 - s) / uw.x - 1.0, s / uw.y + 1.0), v = vec2((2.0 - t) / vw.x - 1.0, t / vw.y + 1.0);
    float r = uw.x * vw.x * SH_TAP(u.x, v.x) + uw.y * vw.x * SH_TAP(u.y, v.x) + uw.x * vw.y * SH_TAP(u.x, v.y) + uw.y * vw.y * SH_TAP(u.y, v.y);
    r /= 16.0;` : /* glsl */ `vec3 uw = vec3(4.0 - 3.0 * s, 7.0, 1.0 + 3.0 * s), vw = vec3(4.0 - 3.0 * t, 7.0, 1.0 + 3.0 * t);
    vec3 u = vec3((3.0 - 2.0 * s) / uw.x - 2.0, (3.0 + s) / uw.y, s / uw.z + 2.0), v = vec3((3.0 - 2.0 * t) / vw.x - 2.0, (3.0 + t) / vw.y, t / vw.z + 2.0);
    float r = vw.x * (uw.x * SH_TAP(u.x, v.x) + uw.y * SH_TAP(u.y, v.x) + uw.z * SH_TAP(u.z, v.x))
      + vw.y * (uw.x * SH_TAP(u.x, v.y) + uw.y * SH_TAP(u.y, v.y) + uw.z * SH_TAP(u.z, v.y))
      + vw.z * (uw.x * SH_TAP(u.x, v.z) + uw.y * SH_TAP(u.y, v.z) + uw.z * SH_TAP(u.z, v.z));
    r /= 144.0;`}
    return mix(r, 1.0, out0);
  }
  float celShadow() {
    if (!receiveShadow) return 1.0;
    float r = celShadowRamp();
    float e = clamp(fwidth(r) * 0.9, 0.06, 0.45);
    return smoothstep(0.5 - e, 0.5 + e, r);
  }
#else
  float celShadow() { return 1.0; }
#endif
`;

/** the violet no shade goes under (sky.ts sets the uniform by hour and place) */
export const SHADE_FLOOR_ADD = lk(/* glsl */ `
  tCol += uShadeFloor * (tInShade * exp(-14.0 * dot(tCol, vec3(0.3, 0.5, 0.2))));`);
