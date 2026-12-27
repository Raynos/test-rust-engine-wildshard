// The world's ink line (bible §10.12; docs/LOOK.md "Shading"): the drawn edge of the anime cel look on
// silhouettes, cliff lips, roofs, rocks and props, from the depth buffer alone. No normal pass, no extra
// target, no draw: depth reads spliced into the post chain's final pass (post.ts). Characters keep
// their own ink hull (models/charMaterial.ts outlineMaterial) and are veiled from this line inside its reach.
//
// The line: w = near/z is linear across the screen on any plane, so its second difference is 0 except at
// a silhouette (kept on the nearer side only, so a blade of grass is not ringed) or at a fold. Near black,
// tinted by the colour beneath, gone with distance and haze.
//
// The veil: what the line must not cross. The scene target's alpha already carries 1 - glow mark
// (look.ts MARK_GLOW), so an emitter (alpha 0) takes no line. Blended things write no depth, so the line
// would run through them: `veilBlend()` makes every alpha-blended draw add its coverage to the target's
// alpha instead of leaving it at 1, and the line is veiled by what is over 1. Water hides the sea bed's
// lines by its own opacity, a waterfall the cliff behind it, smoke the wall behind it. The bloom's
// prefilter clamps alpha to 0..1, so the mark reads as it did. The sky clears depth to far: no line.
//
// The ground's mark: turf, sand and foliage write alpha 1.25 (INK_GROUND). A line there is a mesh's contour,
// not a drawn edge, so they take none but where the land ends against the far distance.
//
// Off under `?look=old`. `?ink=0` leaves it off to compare; `?ink=only` shows the line alone on paper.

import * as THREE from 'three';
import { LOOK_NEW } from './look.ts';

const ASK = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('ink') : null;
export const INK = LOOK_NEW && ASK !== '0';
const ONLY = ASK === 'only';

/**
 * Fragment head of the final pass. Two weights of line, as a hand draws them:
 * - the outline, where a form stands over what is far behind it (the sky, the sea, the next hill): bold;
 * - the inner line, a fold in a form or a form just over its own ground (a tuft, a plank's end): lighter.
 * `wide` (the desktop: the target is multisampled and there are reads to spare): the inner line gets its own
 * ring of taps at half the width, so it is thinner as well, and the veil is read at the outline's taps.
 */
export const INK_PARS = (wide: boolean): string => /* glsl */ `
      uniform sampler2D tDepth;
      uniform vec4 uInk;     // near, far, one device pixel in uv (x, y)
      uniform vec4 uInkK;    // haze density, device pixels per line unit, far fade start and end (m)
      float inkW(vec2 p) { return 1.0 - texture2D(tDepth, p).r * (1.0 - uInk.x / uInk.y); }
      float inkVeil(float a) { return clamp(1.0 - abs(a - 1.0), 0.0, 1.0); }
      // the ground's own mark (toon.ts INK_GROUND: alpha 1.25): 1 on turf, sand and leaves, 0 on what was made or is rock
      float inkGround(float a) { return smoothstep(0.08, 0.22, a - 1.0) * (1.0 - smoothstep(0.3, 0.45, a - 1.0)); }
      // a fold (a roof's ridge, a cliff's lip, a step's nose): the second difference again, smaller, and only where
      // the slope itself turns by more than half. Ground at a glancing angle is one long slope whose facets each
      // turn it a little: those are the mesh, not the drawing
      float inkFold(float wc, float a, float b) { return (2.0 * wc - a - b - 0.5 * abs(b - a)) / wc; }
      vec2 inkLine(vec2 uv, float sceneA) {
        float wc = inkW(uv);
        float z = uInk.x / max(wc, 1e-7);
        float hz = z * z / (z + 160.0);
        float soft = inkGround(sceneA);
        float fade = (1.0 - smoothstep(uInkK.z, uInkK.w, z)) * exp(-hz * uInkK.x * 2.5) * mix(inkVeil(sceneA), 1.0, soft);
        if (fade < 0.01) return vec2(0.0);
        float r = mix(3.0, 2.0, smoothstep(4.0, 30.0, z)) * uInkK.y;
        vec2 dx = vec2(uInk.z * r, 0.0), dy = vec2(0.0, uInk.w * r);
        float xa = inkW(uv - dx), xb = inkW(uv + dx), ya = inkW(uv - dy), yb = inkW(uv + dy);
        // nearer side only (a blade of grass is not ringed): how far behind, as a share of the depth, the far side is
        float gap = max(2.0 * wc - xa - xb, 2.0 * wc - ya - yb) / wc;
        // open ground and leaves take a line only where the land ends: against what is far behind (sea, sky, another
        // isle), and lightly. A dune before a dune, a leaf before a leaf: colour parts them, not ink
        float outline = smoothstep(0.03, 0.09, gap) * (1.0 - soft) + 0.4 * soft * smoothstep(0.45, 0.9, gap);
        // a rope or a rail far off is thinner than the pen: inked all over it broke into dashes, so it keeps its own colour
        float thin = smoothstep(0.02, 0.06, max(min(wc - xa, wc - xb), min(wc - ya, wc - yb)) / wc) * (uInkK.z < 40.0 ? smoothstep(3.0, 12.0, z) : 0.8 * smoothstep(22.0, 60.0, z)); // (under the sea sooner: a wood of kelp was a wood of black hairs)
        fade *= 1.0 - thin;${wide ? /* glsl */ `
        vec4 va = vec4(texture2D(tScene, uv - dx).a, texture2D(tScene, uv + dx).a, texture2D(tScene, uv - dy).a, texture2D(tScene, uv + dy).a);
        va = clamp(1.25 - abs(va - 1.0), 0.0, 1.0);
        fade *= min(min(va.x, va.y), min(va.z, va.w));
        dx *= 0.5; dy *= 0.5;
        xa = inkW(uv - dx); xb = inkW(uv + dx); ya = inkW(uv - dy); yb = inkW(uv + dy);
        gap = max(2.0 * wc - xa - xb, 2.0 * wc - ya - yb) / wc;` : ''}
        float fold = smoothstep(0.003, 0.008, max(inkFold(wc, xa, xb), inkFold(wc, ya, yb))) * (1.0 - smoothstep(60.0, 160.0, z));
        float inner = max(smoothstep(0.012, 0.03, gap), fold) * (1.0 - soft);
        // a hand's pressure along the stroke, from the screen and the depth (it rides with the surface)
        float press = 1.0 + 0.12 * sin(uv.y * 173.0 + z * 0.9) * sin(uv.x * 131.0 - z * 0.7);
        return vec2(outline, inner) * (press * fade);
      }`;

/** fragment body of the final pass, after the grade and before the vignette: `c` the graded colour, `sc` the scene texel, `uv` its place */
export const INK_APPLY = /* glsl */ `
        {
          vec2 line = clamp(inkLine(uv, sc.a), 0.0, 1.0);
          // the ink is near black, tinted by the colour beneath, and never lighter than a dark scene (it would glow
          // at night); the inner line is the same ink laid half as heavy
          vec3 ink = min(vec3(0.02, 0.011, 0.02) + c * c * 0.3 + c * 0.05, c * 0.34);
          c = mix(${ONLY ? 'vec3(0.86, 0.82, 0.72)' : 'c'}, ink, max(line.x * 0.96, line.y * 0.5));
        }`;

export function inkUniforms(): Record<string, THREE.IUniform> {
  return { tDepth: { value: null }, uInk: { value: new THREE.Vector4(0.3, 9500, 1, 1) }, uInkK: { value: new THREE.Vector4(0.0016, 1, 110, 340) } };
}

/** each frame, before the final pass. `deep`: 0..1 the camera is in the Dry Deep, where the air is water-thick and the line goes sooner */
export function inkUpdate(u: Record<string, THREE.IUniform>, camera: THREE.PerspectiveCamera, rt: THREE.WebGLRenderTarget, haze: number, deep: number, wet = 0): void {
  u.tDepth.value = rt.depthTexture;
  (u.uInk.value as THREE.Vector4).set(camera.near, camera.far, 1 / rt.width, 1 / rt.height);
  // the line keeps its weight beside the forms it draws: one unit is a pixel of a canvas 900 high (the lens is set by height)
  // under the sea (`wet`) things sink into the water within 60 m, and so does their line: it stood on alone, black
  // stalks of kelp with no kelp in them
  const near = 110 + (70 - 110) * deep, far = 340 + (200 - 340) * deep;
  (u.uInkK.value as THREE.Vector4).set(haze, rt.height / 900, near + (9 - near) * wet, far + (44 - far) * wet);
}

/**
 * The veil (see the head of this file): from here on, every alpha-blended draw adds its coverage to the
 * target's alpha. One place, for every material of every lane: three sets its blend through
 * `blendFuncSeparate`, and its normal blend's alpha factors (ONE, ONE_MINUS_SRC_ALPHA) leave a covered
 * pixel's alpha at 1, which tells the line nothing. An additive draw's alpha is a weight, not a coverage: it
 * lifts a glow mark toward 1 as it did (so the bloom is as it was) and leaves a veil alone. That is the
 * larger of the two alphas, so its alpha is blended with MAX: no pair of factors holds a veil of 2 (the
 * sea's underside) under a shaft of light laid over it. Colour factors and equations are passed through.
 */
export function veilBlend(ctx: WebGLRenderingContext | WebGL2RenderingContext): void {
  if (!('MAX' in ctx)) return;
  const gl = ctx;
  const func = gl.blendFuncSeparate.bind(gl), eq = gl.blendEquationSeparate.bind(gl), eq1 = gl.blendEquation.bind(gl);
  // three caches the equation it last set and believes it is FUNC_ADD while an additive blend is on: `held`
  // is true while the alpha equation is ours, and it is handed back before any other blend is set
  let held = false;
  gl.blendEquation = (mode: number): void => { held = false; eq1(mode); };
  gl.blendEquationSeparate = (rgb: number, alpha: number): void => { held = false; eq(rgb, alpha); };
  gl.blendFuncSeparate = (src: number, dst: number, srcA: number, dstA: number): void => {
    const additive = srcA === gl.ONE && dstA === gl.ONE && dst === gl.ONE;
    if (additive !== held) { eq(gl.FUNC_ADD, additive ? gl.MAX : gl.FUNC_ADD); held = additive; }
    if (srcA === gl.ONE && dstA === gl.ONE_MINUS_SRC_ALPHA) func(src, dst, gl.ONE, gl.ONE);
    else func(src, dst, srcA, dstA);
  };
}

/**
 * Last in the fragment shader of a thing that carries its own ink hull (a character, a creature): within
 * `reach` metres, where its hull is drawn, the world's line leaves it alone (alpha 2 is "veiled, not
 * glowing"); past that the hull is gone and the world's line takes over. A glowing pixel keeps its mark.
 */
export const inkOwnLine = (reach: number | string): string => (INK ? /* glsl */ `
  if (gl_FragColor.a > 0.999) gl_FragColor.a = 2.0 - smoothstep(${typeof reach === 'string' ? `${reach} * 0.75, ${reach} * 1.1` : `${(reach * 0.75).toFixed(1)}, ${(reach * 1.1).toFixed(1)}`}, 1.0 / gl_FragCoord.w);` : '');

/** Last in the fragment shader of open ground and foliage: no line within it (alpha 1.25). `keep`: GLSL, 0..1, where it takes the line after all (rock) */
export const inkGround = (keep: string): string => (INK ? /* glsl */ `
  if (gl_FragColor.a > 0.999) gl_FragColor.a = 1.25 - 0.25 * (${keep});` : '');
