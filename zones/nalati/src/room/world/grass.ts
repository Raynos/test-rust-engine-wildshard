// Grass and wildflowers.
//
// Three rings of instanced tiles follow the camera. Every blade is placed,
// sized, coloured and bent in the vertex shader from the shared zone maps, so
// the meadow under your boots is the same meadow painted on the far hill:
// same colour, same wind gust rolling through both.
//
// The grass pass (docs/REMASTER-ZONE.md, thing 2): the meadow is lit by the light that shades by the normal
// (docs/look/LIGHT.md) as a soft, thin mass, dark down in the sward and light at the tips, each clump its own hue
// between yellow-green and blue-green, a few blades gone to straw, tussocks of different heights; and its flowers
// stand in drifts of one kind, each a head on a stalk. `?hand=plain` keeps the plain look's grass, for the bench.

import * as THREE from 'three';
import { GLSL_COMMON, GLSL_GROUND, GLSL_HEIGHT, GLSL_LIGHT, globalUniforms } from '../gfx/globals.ts';
import { FORD } from './layout.ts';
import { HAND, PRESS_GLSL } from '../gfx/hand.ts';
import { makeRng } from '../core/math.ts';
import type { Quality } from '../../cuts/types.ts';
import type { Zone } from './layout.ts';

interface Lod {
  tile: number;
  density: number; // blades per m²
  segs: number; // 1..3
  width: number; // metres
  fadeIn: [number, number];
  fadeOut: [number, number];
  flowers: number; // flowers per m²
  /** Under a hand (src/gfx/hand.ts): blades to a clump, least and most, and the clump shares one random number. */
  clump?: [number, number];
  spread?: number;
  /** tiles each side of the lens (3 without it) */
  span?: number;
}

/** A blade of the plain look: a wedge from its root to its tip, leaning as a parabola. */
const BLADE = /* glsl */ `
    float taper = 1.0 - t * t * 0.85;
    p.xz += right * side * wid * taper;
    p.xz += bend * hgt * curve;
    p.y += hgt * (t - 0.28 * blen * blen * curve);`;

const on = (x: string): string => (HAND ? x : '');

/** Before the vertex shader's main. */
const G_PARS = on(/* glsl */ `
uniform sampler2D uTreeShadeTex;
${PRESS_GLSL}
varying vec4 vLeaf;     // the normal the light sees (xyz); w: the blade's occlusion, or a flower's strip over its head
`);

/**
 * Once a blade or a flower is known to show: flowers stand in drifts, where the tall grass is most of the flowers'
 * places are stalks gone to seed, the grass comes out low over a verge, and the drove way to the ford is trodden bare.
 */
const G_SHOW = on(/* glsl */ `
  float seedK = 0.0;
  // a flower shows in a drift: a slow noise gathers them, thick in a drift's heart with a few strays between, where
  // the flower map lets them grow and on any meadow besides
  // (a drift is a cell of a coarse grid, its edge wandering: one kind of flower to a drift, a drift's heart thick)
  vec2 dq = xz / 11.0 + (textureLod(uNoiseTex, xz * 0.021 + 0.3, 0.0).rg - 0.5) * 1.3;
  vec2 dc = floor(dq);
  float driftR = length(fract(dq) - 0.5 - (vec2(hash12(dc), hash12(dc + 7.1)) - 0.5) * 0.4);
  float driftOn = step(0.3, hash12(dc + 3.3));
  float driftK = driftOn * smoothstep(0.48, 0.14, driftR + (textureLod(uNoiseTex, xz * 0.19, 0.0).b - 0.5) * 0.2);
  if (kind > 0.5) show = step(r1, (0.35 + flowerMask) * mix(0.025, 1.2, driftK)) * step(0.45, coverP);
  // (one place in three of the flowers', so a few stalks stand over the fans)
  if (kind > 0.5 && m2.r > 0.55 && fract(r1 * 31.7) < 0.35) {
    seedK = 1.0;
    show = step(r1 * 0.3 + 0.36, coverP);
  }
  // the grass comes out over a verge's lip: low blades stand where the cover is thinner, so the edge of a road is
  // fans lying over the earth
  if (kind < 0.5) show = step(r1 * 0.3 + 0.19, coverP);
  show *= step(abs(xz.x), 306.0) * step(abs(xz.y), 306.0);
  // the drove way to the ford is trodden bare down its middle, along a line that wanders (the ground paints the
  // earth there). Nothing stands on it, and the fans beside it stand low
  float droveLow = 1.0;
  if (xz.y > ${FORD.south.toFixed(1)} && xz.y < 216.0 && abs(xz.x - (${(FORD.x - 0.45).toFixed(2)})) < 3.2) {
    float droveK = smoothstep(216.0, 208.0, xz.y);
    float droveD = abs(xz.x - (${(FORD.x - 0.45).toFixed(2)}) + (textureLod(uNoiseTex, xz * 0.031 + 0.4, 2.0).r - 0.5) * 2.2) - mix(0.12, 0.62, smoothstep(0.34, 0.66, textureLod(uNoiseTex, vec2(xz.y * 0.023, 0.37), 3.0).g)) * smoothstep(216.0, 208.0, xz.y);
    show *= step(0.0, droveD + (r1 - 0.5) * 0.24);
    droveLow = mix(1.0, mix(0.45, 1.0, smoothstep(0.0, 0.8, droveD)), droveK);
  }
`);

/**
 * Once the wind's lean is worked out and before the feet part it: a clump takes the wind as one, the sward stands in
 * tussocks and drifts of different heights, and grass that was trodden lies the way the thing that trod it went.
 */
const G_SHAPE = on(/* glsl */ `
  {
    // the clump's own lean (r2 is the clump's number), each blade splayed a little from it, and the wind over both:
    // a gust lays the whole clump over, so the front is a wave you can watch cross the grass
    // (rnd is the way from the clump's heart to this blade's root, and outK how far out it stands)
    vec2 cl = vec2(cos(r2 * 43.0), sin(r2 * 43.0));
    float outK = fract(r1 * 9.7);
    // (no blade splays against the wind: a fan opens across it and down it)
    vec2 wdir = normalize(uWind.xy + vec2(1e-4));
    vec2 splay = rnd * (0.12 + outK * 0.4) * mix(1.0, 0.62, tall);
    splay -= wdir * min(0.0, dot(splay, wdir)) * 0.85;
    bend = uWind.xy * min((0.7 + gust * 1.3) * level + flutter * 0.06 * level, 1.0) + cl * mix(0.18, 0.08, tall) + splay;
    // its blades are not one height: the outer ones are long and lie over, the heart stands shorter (in tall grass
    // the outer ones are low and arc out under the heart's)
    hgt *= mix(0.68 + outK * 0.64, 1.16 - outK * 0.46, tall);
    // at a verge the grass is low: it comes up to its height over the first of its cover
    hgt *= mix(0.3, 1.0, smoothstep(0.3, 0.94, coverP));
    // the sward stands in tussocks a pace or two across, each its own height, and in drifts a stone's throw across
    // with hollows between, where what lies behind shows over the tips
    hgt *= mix(0.55, 1.45, smoothstep(0.2, 0.8, texture2D(uNoiseTex, xz * 0.29 + 0.53).b));
    hgt *= mix(0.5, 1.0, smoothstep(0.34, 0.54, texture2D(uNoiseTex, xz * 0.047 + 0.19).g));
    // drawn wider with distance, so far off a clump is still one mark; near the lens a blade is a leaf's width
    wid *= (1.0 + dist * 0.022) * mix(1.0, 0.62, tall) * mix(0.6, 1.0, smoothstep(0.6, 3.5, dist));
    // most blades are fine, a few are broad leaves
    float wk = fract(r1 * 5.7);
    wid *= mix(0.65, 1.6, wk * wk * wk);
    hgt *= droveLow;
    vec3 pr = pressAt(xz);
    hgt *= 1.0 - pr.z * 0.5;
    bend = mix(bend, pr.xy * 1.5 + cl * 0.45, pr.z);
  }
`);

/**
 * A blade: narrow at the root, widest a third of the way up, drawn out to a point, bent over the way it leans in an
 * arc, so a clump is a fan and not a row of spikes.
 */
const G_BLADE = /* glsl */ `
    float taper = (0.03 + 0.97 * smoothstep(0.0, 0.3, t)) * (1.0 - pow(smoothstep(0.4, 1.0, t), 1.5));
    p.xz += right * side * wid * taper;
    // (a leaf leaves its root steeply and bows over at its top, and a fan's outer leaves bow lower than its heart's)
    float outB = fract(r1 * 9.7);
    p.xz += bend * hgt * pow(t, mix(1.7, 2.3, outB)) * (1.0 + 0.28 * outB);
    p.y += hgt * (t - 0.5 * min(blen * blen, 1.5) * t * t - 0.2 * outB * t * t * t);`;

/** After the blade's colours are set: the clump's colour, the light's normal, the sward's depth, flowers and seeds. */
const G_VERT = on(/* glsl */ `
  {
    // past the shadow map's reach a blade is in a standing tree's shade or out of it, whole (flora.ts's far tier)
    float shFar = smoothstep(uShadowParams.y, uShadowParams.z, length(root.xz - uCamPos.xz));
    if (shFar > 0.0) vInfo.z *= 1.0 - shFar * step(0.4, textureLod(uTreeShadeTex, worldUv(root.xz), 1.0).r);
  }
  {
    // the ground's own green, then each clump its own hue, from yellow-green to blue-green, and its own value; a few
    // blades gone to straw, more in the tall grass and on the dry turf; the tip lighter and warmer than the root
    float hj = fract(r2 * 7.31);
    vec3 g = grassColor(xz, m2, m3, nn);
    // (quieter than the ground's paint: the rich colour is the sun's on it, not its own)
    g = mix(g, vec3(luma(g)), 0.18) * 0.86;
    g *= mix(vec3(1.1, 1.02, 0.74), vec3(0.84, 0.98, 1.1), hj) * (0.7 + r2 * 0.42);
    float dryP = 0.03 + 0.14 * tall + 0.1 * m3.b + 0.08 * (1.0 - coverP);
    float dry = step(1.0 - dryP, fract(r1 * 17.3 + r2 * 3.7));
    vec3 straw = mix(hex(146., 140., 80.), hex(192., 180., 112.), fract(r1 * 5.1));
    vCol = mix(g, straw * 0.75, dry);
    vTip = mix(g * vec3(1.3, 1.24, 0.92) + vec3(0.02, 0.02, 0.0), straw, max(dry, tall * 0.4 * fract(r1 * 3.3)));
    vFl = vec3(0.0, 0.0, side * 0.45);
    // the normal the light sees: the blade's own facing leant well over toward the ground's, so the meadow is lit as
    // one soft mass and not as a field of tilted cards
    vec3 fN = vec3(face.x, 0.0, face.y);
    vLeaf.xyz = normalize(gN * 0.75 + fN * 0.4 - vec3(bend.x, 0.0, bend.y) * 0.15);
    // down in the sward a blade is shut in by its neighbours: darker at the root, and darker where the grass is thick
    vLeaf.w = mix(0.22 + 0.3 * (1.0 - coverP), 1.0, smoothstep(0.0, 0.85, t));
    if (kind > 0.5 && seedK < 0.5) {
      // a flower: a head on a stalk that stands a little over the grass round it and nods with the wind. Most of a
      // drift is one kind (a slow noise picks it), with a stray of another here and there
      float sp = fract(hash12(dc + 11.7) + step(0.9, fract(r1 * 23.1)) * 0.37 + step(driftK, 0.01) * fract(r1 * 7.9));
      vec3 fc = hex(236., 190., 36.);                                // buttercup
      fc = mix(fc, hex(128., 92., 196.), step(0.24, sp));          // cranesbill
      fc = mix(fc, hex(236., 232., 222.), step(0.44, sp));         // a white aster
      fc = mix(fc, hex(206., 54., 40.), step(0.62, sp));           // poppy
      fc = mix(fc, hex(78., 116., 214.), step(0.72, sp));          // gentian blue
      fc = mix(fc, hex(204., 108., 164.), step(0.86, sp));         // lousewort pink
      float fH = hgt * 1.08 + 0.04;
      float hw = (0.017 + r2 * 0.015) * mix(1.0, 1.5, step(0.62, sp) * step(sp, 0.72)) * (1.0 + dist * 0.028) * step(0.001, vis);
      vec3 topP = root + vec3(bend.x, 0.0, bend.y) * fH * 0.4 + vec3(0.0, fH * (1.0 - 0.15 * min(blen * blen, 1.0)) + hw, 0.0);
      p = mix(root, topP, aVert.y) + vec3(right.x, 0.0, right.y) * side * hw;
      vWorld = p;
      vFl = vec3(side, aVert.y, 1.0 + sp * 0.999);
      vCol = fc * (0.85 + r2 * 0.3);
      vTip = g * 0.8;
      vLeaf.w = length(topP - root) / max(hw, 1e-4);
    }
    if (seedK > 0.5) {
      // a stalk gone to seed: it stands a little over the blades and bows the way they lean; the four corners are its
      // foot and its tip, and the fragment cuts the stalk and the head out of that strip
      float sH = mix(0.42, 1.2, m2.r) * (1.02 + r2 * 0.3) * vis;
      sH *= max(smoothstep(0.45, 1.5, length(xz - uCamPos.xz)), smoothstep(sH + 0.25, sH + 0.9, uCamPos.y - gy));
      vec3 tipP = root + vec3(bend.x, 0.0, bend.y) * sH * 0.5 + vec3(0.0, sH * (1.0 - 0.2 * min(blen * blen, 1.0)), 0.0);
      float hw = (0.027 + r2 * 0.018) * 5.4 * (1.0 + dist * 0.035) * step(0.001, vis);
      p = mix(root, tipP, aVert.y) + vec3(right.x, 0.0, right.y) * side * hw;
      vWorld = p;
      vFl = vec3(side, aVert.y, 3.0 + r1);
      vCol = g * vec3(1.1, 1.05, 0.8);
      vTip = mix(hex(176., 164., 104.), hex(150., 128., 84.), step(0.5, fract(r1 * 3.7)));
      vLeaf.w = mix(0.45, 1.0, aVert.y);
    }
  }
`);

/** The grass's fragment on the light: a blade, a flower on its stalk, or a stalk gone to seed. */
const G_FRAG = /* glsl */ `
${GLSL_COMMON}
${GLSL_LIGHT}
uniform highp sampler2DShadow uShadowMap;
uniform vec4 uShadowParams;
varying vec3 vCol;
varying vec3 vTip;
varying vec4 vInfo;     // t, lit, cloud, gust
varying vec3 vShadowCoord;
varying vec3 vWorld;
varying vec3 vFl;       // a blade: (0, 0, across); a flower: (across, up, 1 + its kind); a seed stalk: (across, up, 3 + r)
varying vec4 vLeaf;
void main() {
  float t = vInfo.x;
  vec3 alb = mix(vCol, vTip, smoothstep(0.1, 1.0, t));
  float ao = vLeaf.w;
  float thin = 0.7;
  float sheen = 0.2;
  if (vFl.z > 2.5) {
    // a stalk gone to seed: it bows over from its foot, and the head hangs from the bowed tip, stepped (spikelets)
    float way = fract(vFl.z * 7.0) < 0.5 ? -1.0 : 1.0;
    float x = vFl.x * way;
    float y = vFl.y;
    float nod = smoothstep(0.35, 1.0, y);
    float sc = -0.75 + 0.2 * y + 0.6 * nod * nod;
    bool stalk = y < 0.945 && abs(x - sc) * 5.4 < 0.13;
    float u = (0.945 - y) / 0.15;
    float dx = x - (0.01 + 0.44 * pow(saturate(u), 0.7));
    float outer = 0.1 * (1.0 - 0.27 * floor(saturate(u) * 2.999)) * (1.0 - smoothstep(0.86, 1.0, u)) * smoothstep(-0.02, 0.1, u) + 0.02;
    bool head = u > 0.0 && u < 1.0 && dx < outer && dx > -(0.04 + 0.05 * (1.0 - u));
    if (!stalk && !head) discard;
    alb = head ? vTip * (0.86 + 0.14 * step(0.05, dx)) : vCol;
    sheen = head ? 0.5 : 0.2;
  } else if (vFl.z > 0.5) {
    // a flower: its head at the top of the strip, round in the world, its petals by its kind; its stalk below
    float A = vLeaf.w;
    float yc = 1.0 - 1.0 / A;
    vec2 d = vec2(vFl.x, (vFl.y - yc) * A);
    float r = length(d);
    float sp = vFl.z - 1.0;
    float petals = sp < 0.44 ? 5.0 : (sp < 0.62 ? 13.0 : (sp < 0.72 ? 4.0 : (sp < 0.86 ? 5.0 : 3.0)));
    float a = atan(d.y, d.x) + sp * 40.0;
    float rim = mix(0.5, 1.0, pow(abs(cos(a * petals * 0.5)), sp < 0.62 && sp >= 0.44 ? 0.6 : 2.0));
    bool head = r < rim * 0.98;
    bool stalk = vFl.y < yc && abs(vFl.x) < 0.14;
    if (!head && !stalk) discard;
    if (head) {
      vec3 eye = sp >= 0.62 && sp < 0.72 ? vec3(0.05, 0.04, 0.03) : vec3(0.9, 0.62, 0.08);
      alb = mix(eye, vCol * (0.78 + 0.3 * r), smoothstep(0.22, 0.32, r));
      ao = 1.0;
      thin = 0.5;
    } else {
      alb = vTip;
      ao = mix(0.3, 1.0, vFl.y);
    }
  }
  float sh = 1.0;
  vec3 sp3 = vShadowCoord;
  if (sp3.x > 0.0 && sp3.x < 1.0 && sp3.y > 0.0 && sp3.y < 1.0 && sp3.z < 1.0) {
    float fade = smoothstep(uShadowParams.y, uShadowParams.z, length(vWorld.xz - uCamPos.xz));
    sh = mix(texture(uShadowMap, vec3(sp3.xy, sp3.z - 0.0035)), 1.0, fade);
  }
  Surface s = surface(alb, normalize(vLeaf.xyz));
  s.rough = 0.6;
  s.wrap = 0.6;
  s.thin = thin;
  s.sheen = sheen;
  s.ao = ao;
  // the sun reaches down into the sward only part of the way: its neighbours shade a blade's foot
  s.shadow = sh * vInfo.z * mix(0.5, 1.0, smoothstep(0.05, 0.8, t));
  vec3 col = lightSurface(s, vWorld);
  // a gust lays the blades over and their sides catch the sun: a band of light you watch travel across the valley
  col += alb * uSunColor * (smoothstep(0.35, 0.9, vInfo.w) * t * t * 0.28 * lightKey(s) * windLevel(uWind.z));
  gl_FragColor = vec4(applyHaze(col, vWorld), 1.0);
}`;

const VERT = /* glsl */ `
${GLSL_COMMON}
${GLSL_HEIGHT}
${GLSL_GROUND}
uniform mat4 uShadowMatrix;
uniform vec4 uShadowParams;
uniform vec4 uPushers[8];
uniform vec4 uFade;   // fadeIn0, fadeIn1, fadeOut0, fadeOut1
uniform float uWidth;

attribute vec4 aBlade;  // xz in tile, r1, r2
attribute vec3 aVert;   // side (-1,0,1), t (0 root..1 tip), kind (0 blade, 1 flower head)
attribute vec3 aTile;   // world x, z of tile origin, unused

varying vec3 vCol;
varying vec3 vTip;
varying vec4 vInfo;     // t, lit, cloud, gust
varying vec3 vShadowCoord;
varying vec3 vWorld;
varying vec3 vFl;       // flower head: the corner (-1..1) and 1 + a random turn; 0 on a blade

mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
${G_PARS}
void main() {
  vec2 xz = aTile.xy + aBlade.xy;
  float r1 = aBlade.z;
  float r2 = aBlade.w;
  float t = aVert.y;
  float kind = aVert.z;

  vec2 uv = worldUv(xz);
  vec4 m2 = texture2D(uMask2, uv);
  vec4 m3 = texture2D(uMask3, uv);

  // terrain height and slope normal from the same four texels
  vec2 f = (xz - uWorld.x) / uWorld.w;
  f = clamp(f, vec2(0.0), vec2(uWorld.z - 1.001));
  ivec2 ii = ivec2(floor(f));
  vec2 ft = f - vec2(ii);
  float h00 = texelFetch(uHeightTex, ii, 0).r;
  float h10 = texelFetch(uHeightTex, ii + ivec2(1, 0), 0).r;
  float h01 = texelFetch(uHeightTex, ii + ivec2(0, 1), 0).r;
  float h11 = texelFetch(uHeightTex, ii + ivec2(1, 1), 0).r;
  float gy = mix(mix(h00, h10, ft.x), mix(h01, h11, ft.x), ft.y);
  vec3 gN = normalize(vec3(-(mix(h10 - h00, h11 - h01, ft.y)) / uWorld.w, 1.0, -(mix(h01 - h00, h11 - h10, ft.x)) / uWorld.w));

  vec3 root = vec3(xz.x, gy, xz.y);
  float dist = length(root - uCamPos);

  // ring membership: blades thin out by their own random number, no popping
  float vis = smoothstep(uFade.x, uFade.y, dist + (r2 - 0.5) * (uFade.y - uFade.x))
            * (1.0 - smoothstep(uFade.z, uFade.w, dist + (r2 - 0.5) * (uFade.w - uFade.z) * 0.8));
  float cover = m3.a;
  float flowerMask = m2.g;
  // worn ground thins in tufts and bare patches, not as an even stubble: a slow noise decides
  // where the grass holds on, and it matters most where the cover is half gone
  float patchN = texture2D(uNoiseTex, xz * 0.085).r * 0.6 + texture2D(uNoiseTex, xz * 0.27 + 0.37).g * 0.4;
  float coverP = cover + (patchN - 0.5) * 1.5 * (1.0 - abs(cover * 2.0 - 1.0));
  float show = kind > 0.5 ? step(r1 * 0.92 + 0.04, flowerMask) : step(r1 * 0.3 + 0.36, coverP);
  show *= step(abs(xz.x), 306.0) * step(abs(xz.y), 306.0);${G_SHOW}
  vis *= show;

  // height by biome
  float tall = m2.r;
  float hgt = mix(0.42, 1.2, tall);
  hgt *= mix(1.0, 0.72, m3.r) * mix(1.0, 0.6, m3.b) * mix(1.0, 0.55, m2.b) * mix(1.0, 1.25, m2.a * (1.0 - tall));
  hgt *= 0.62 + r2 * 0.76;
  if (kind > 0.5) hgt = hgt * 0.75 + 0.12 + r2 * 0.14;
  hgt *= vis;
  // no blade stands across the lens: within arm's reach of the camera, and tall enough to reach it, the grass lies down
  hgt *= max(smoothstep(0.45, 1.5, length(xz - uCamPos.xz)), smoothstep(hgt + 0.25, hgt + 0.9, uCamPos.y - gy));
  float wid = uWidth * (0.75 + r1 * 0.6) * mix(1.0, 1.5, tall) * smoothstep(0.0, 0.4, vis) * (1.0 + dist * 0.012);

  // facing: mostly toward the camera so no blade ever turns edge-on and vanishes
  vec2 toCam = normalize(uCamPos.xz - xz + 1e-4);
  vec2 rnd = vec2(cos(r1 * 6.2831 * 7.0), sin(r1 * 6.2831 * 7.0));
  vec2 face = normalize(mix(rnd, toCam, 0.62));
  vec2 right = vec2(-face.y, face.x);

  // wind: the one wind's gust fronts rolling through, and a quick shiver; the
  // blade leans with the base strength (V1's look at 2.5 m/s) and more in a gust
  float gust = windGust(xz);
  float level = windLevel(uWind.z);
  float flutter = sin(uTime * (2.6 + r1 * 2.4) + r1 * 37.0 + xz.x * 0.7) * 0.5 + 0.5;
  float lean = (0.1 + gust * 0.62 + flutter * 0.09) * level + r2 * 0.12;
  vec2 bend = uWind.xy * lean + rnd * 0.12;
${G_SHAPE}
  // things walking through push the grass aside and press it down
  float press = 0.0;
  // (Gate 4, B5: a wolf in the Wolf Meadows' grass was no shape at all, only a name: the grass under a body is
  // lowered by under a half, and that grass is taller than a saddle.) Under a beast (a push whose width is given
  // negative: the world's push, low) the grass lies nearly flat, a seventh of its height at the middle, and
  // stands again by the edge of the push. The rider and his horse wade as they did
  float low = 0.0;
  float dish = 0.0;
  for (int i = 0; i < 8; i++) {
    vec4 pu = uPushers[i];
    vec2 dp = xz - pu.xz;
    float d = length(dp);
    float pw = abs(pu.w);
    // (under a beast the flat middle is wider, near a half of the push: a wolf in its windup crouches in a pan, B6)
    float k = (1.0 - smoothstep(pw * mix(0.3, 0.45, step(pu.w, 0.0)), pw, d)) * step(abs(pu.y - gy), 2.5);
    bend += (dp / max(d, 0.05)) * k * 0.9;
    press = max(press, k);
    low = max(low, k * step(pu.w, 0.0));
    // and round a beast the sward bows in a wide dish, to a half at most, so from six metres off, over the grass
    // that stands between, its back and head show above what is left standing by it (as wide as for a beast's
    // attack at most, so the windup's wider pan is not a crop circle)
    float pd = min(pw, 2.2);
    dish = max(dish, (1.0 - smoothstep(pd * 0.8, pd * 2.8, d)) * step(pu.w, 0.0) * step(abs(pu.y - gy), 2.5));
  }
  hgt *= (1.0 - press * 0.45 - low * low * 0.4) * (1.0 - dish * 0.5 * (1.0 - low));

  float blen = length(bend);
  float curve = t * t;
  vec3 p = root;
  float side = aVert.x;
  if (kind > 0.5) {
    // flower head: a small rosette on a stalk that nods with the wind
    vec3 top = root + vec3(bend.x, 0.0, bend.y) * hgt * 0.55 + vec3(0.0, hgt * (1.0 - 0.18 * blen * blen), 0.0);
    float hs = (0.05 + r2 * 0.04) * step(0.001, vis) * (uWidth / 0.045);
    vFl = vec3(side, t * 2.0 - 1.0, 1.0 + r1);
    // aVert.x in {-1,1}, t in {0,1} encode the quad corner; cross quads by r1 parity
    vec2 q = vec2(side, t * 2.0 - 1.0) * hs;
    vec3 camR = vec3(right.x, 0.0, right.y);
    p = top + camR * q.x + vec3(0.0, 1.0, 0.0) * q.y * 0.8 + vec3(face.x, 0.0, face.y) * q.y * 0.5;
    t = 1.0;
  } else {
    vFl = vec3(0.0);
${HAND ? G_BLADE : BLADE}
    // lay blades back along the slope a little so hillsides look combed
    p.xz += gN.xz * hgt * t * 0.35;
  }

  // colour: the ground palette, a touch of its own, lighter and warmer at the tip
  float nn = texture2D(uNoiseTex, xz * 0.013).r * 0.55 + texture2D(uNoiseTex, xz * 0.06).g * 0.45;
  vec3 base = grassColor(xz, m2, m3, nn);
  // (the far ground, pass 1: the meadow has a grain. Swaths of 30 to 60 m a tone darker and cooler or lighter and
  // warmer, and tussocks of a few metres inside them: the ground's paint carries the same two, ground-paint.ts)
  float swath = smoothstep(0.28, 0.72, texture2D(uNoiseTex, xz * 0.0042 + 0.31).g);
  // (pass 2: the tussocks a step stronger, 0.8 to 1.12, so the meadow between swaths at 100 to 300 m is not smooth)
  base *= mix(vec3(0.72, 0.8, 0.78), vec3(1.16, 1.14, 1.0), swath) * mix(0.8, 1.12, texture2D(uNoiseTex, xz * 0.057).r);
  base *= 0.9 + r2 * 0.24;
  vec3 tip = base * mix(1.22, 1.45, r1) + vec3(0.02, 0.025, 0.0);
  tip = mix(tip, hex(226., 208., 120.), tall * (0.18 + r1 * 0.34)); // seed heads
  base *= 1.0 - tall * 0.3; // depth: tall grass is dark down in the stems
  if (kind > 0.5) {
    float hsel = fract(m3.g * 3.1 + r1 * 0.35 + floor(xz.x * 0.045) * 0.13 + floor(xz.y * 0.045) * 0.21);
    vec3 fc = hex(255., 214., 48.);                                   // buttercup
    fc = mix(fc, hex(170., 96., 224.), step(0.36, hsel));             // cranesbill violet
    fc = mix(fc, hex(250., 248., 240.), step(0.6, hsel));             // edelweiss
    fc = mix(fc, hex(238., 74., 46.), step(0.8, hsel));               // poppy
    fc = mix(fc, hex(92., 148., 240.), step(0.9, hsel));              // forget-me-not
    base = fc; tip = fc * 1.15;
  }
  // what is pushed down lies in the shade of what stands round it: the hollow a body makes is darker than the sward,
  // so a beast's place shows in tall grass as a dark hollow that moves
  float hollow = 1.0 - low * 0.3;
  vCol = base * hollow;
  vTip = tip * hollow;

  // light like the hillside it grows on, so forms stay big and simple
  vec3 N = normalize(gN + vec3(bend.x, 0.0, bend.y) * 0.35);
  float ndl = dot(N, uSunDir) * 0.5 + 0.5;
  float lit = smoothstep(0.2, 0.9, ndl);
  vInfo = vec4(t, lit, cloudShadow(root), gust);
  vec4 sc = uShadowMatrix * vec4(root + vec3(0.0, hgt * 0.5, 0.0), 1.0);
  vShadowCoord = sc.xyz;
  vWorld = p;${G_VERT}
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const FRAG = /* glsl */ `
${GLSL_COMMON}
uniform highp sampler2DShadow uShadowMap;
uniform vec4 uShadowParams;
varying vec3 vCol;
varying vec3 vTip;
varying vec4 vInfo;
varying vec3 vShadowCoord;
varying vec3 vWorld;
varying vec3 vFl;       // flower head: the corner (-1..1) and 1 + a random turn; 0 on a blade
void main() {
  float t = vInfo.x;
  vec3 alb = mix(vCol * 0.74, vTip, smoothstep(0.0, 1.0, t));
  if (vFl.z > 0.5 && vFl.z < 2.5) {
    // a flower, not a scrap of paper: five petals round an eye
    float fr = length(vFl.xy);
    float fa = atan(vFl.y, vFl.x);
    if (fr > 0.46 + 0.54 * abs(cos(fa * 2.5 + vFl.z * 9.0))) discard;
    alb *= 0.74 + 0.36 * fr;
    alb = mix(mix(vec3(1.0, 0.72, 0.12), vec3(0.16, 0.1, 0.07), step(alb.b, 0.3)), alb, smoothstep(0.2, 0.3, fr));
  }
  float sh = 1.0;
  vec3 sp = vShadowCoord;
  if (sp.x > 0.0 && sp.x < 1.0 && sp.y > 0.0 && sp.y < 1.0 && sp.z < 1.0) {
    float fade = smoothstep(uShadowParams.y, uShadowParams.z, length(vWorld.xz - uCamPos.xz));
    sh = mix(texture(uShadowMap, vec3(sp.xy, sp.z - 0.0035)), 1.0, fade);
  }
  float shadow = sh * vInfo.z;
  vec3 V = normalize(uCamPos - vWorld);
  vec3 amb = mix(uAmbGround, uAmbSky, 0.78) * mix(0.78, 1.0, t);
  vec3 col = alb * (amb + uSunColor * vInfo.y * shadow);
  // back-light: looking into the sun the meadow glows from inside
  float back = pow(saturate(dot(-V, uSunDir) * 0.5 + 0.5), 3.0);
  col += alb * uSunColor * back * t * 0.55 * shadow;
  // gust sheen: the bright band you watch travel across the valley
  col += alb * uSunColor * vInfo.w * t * t * 0.42 * shadow * windLevel(uWind.z);
  col += alb * fireLight(vWorld, vec3(0.0, 1.0, 0.0), 1.0) * mix(0.35, 0.62, t);
  col += alb * vec3(0.75, 0.82, 1.0) * uWeather.y * 2.0;
  gl_FragColor = vec4(applyHaze(col, vWorld), 1.0);
}`;

function buildTileGeometry(lod: Lod, densityMul: number, seed: number): THREE.InstancedBufferGeometry {
  const rng = makeRng(seed);
  const area = lod.tile * lod.tile;
  const blades = Math.floor(area * lod.density * densityMul);
  const flowers = Math.floor(area * lod.flowers * densityMul);
  const vPer = lod.segs * 2 + 1;
  const iPer = (lod.segs * 2 - 1) * 3;
  const nv = blades * vPer + flowers * 4;
  const ni = blades * iPer + flowers * 6;
  const aBlade = new Float32Array(nv * 4);
  const aVert = new Float32Array(nv * 3);
  const idx = new Uint32Array(ni);
  let v = 0;
  let q = 0;
  // blades come in loose tufts: reads as painted clumps rather than a lawn
  let cx = 0;
  let cz = 0;
  let left = 0;
  // under a hand a clump shares its height, its lean and its colour: one number for all its blades
  let shared = 0;
  for (let b = 0; b < blades; b++) {
    if (left <= 0) {
      cx = rng() * lod.tile;
      cz = rng() * lod.tile;
      if (lod.clump) {
        left = lod.clump[0] + Math.floor(rng() * (lod.clump[1] - lod.clump[0] + 1));
        shared = rng();
      } else left = 1 + Math.floor(rng() * 3);
    }
    left--;
    const spread = lod.spread ?? 0.05 + lod.width * 2.4;
    let x: number;
    let z: number;
    let r1: number;
    if (lod.clump) {
      // a clump is a fan: each blade is rooted on the side of the clump's heart that it leans to (the shader's
      // `rnd` is the way r1 points), the long outer blades farthest out (its `out` is how far)
      r1 = rng();
      const th = r1 * Math.PI * 2 * 7;
      const out = (r1 * 9.7) % 1;
      const rad = spread * (0.25 + 0.75 * out) * (0.8 + rng() * 0.4);
      x = cx + Math.cos(th) * rad;
      z = cz + Math.sin(th) * rad;
    } else {
      x = cx + (rng() - 0.5) * spread * 2;
      z = cz + (rng() - 0.5) * spread * 2;
      r1 = rng();
    }
    const r2 = lod.clump ? Math.min(1, Math.max(0, shared + (rng() - 0.5) * 0.14)) : rng();
    const v0 = v;
    for (let s = 0; s < lod.segs; s++) {
      const t = s / lod.segs;
      for (const side of [-1, 1]) {
        aBlade.set([x, z, r1, r2], v * 4);
        aVert.set([side, t, 0], v * 3);
        v++;
      }
    }
    aBlade.set([x, z, r1, r2], v * 4);
    aVert.set([0, 1, 0], v * 3);
    v++;
    for (let s = 0; s < lod.segs - 1; s++) {
      const a = v0 + s * 2;
      idx[q++] = a; idx[q++] = a + 1; idx[q++] = a + 2;
      idx[q++] = a + 1; idx[q++] = a + 3; idx[q++] = a + 2;
    }
    const a = v0 + (lod.segs - 1) * 2;
    idx[q++] = a; idx[q++] = a + 1; idx[q++] = a + 2;
  }
  for (let f = 0; f < flowers; f++) {
    const x = rng() * lod.tile;
    const z = rng() * lod.tile;
    const r1 = rng();
    const r2 = rng();
    const v0 = v;
    for (const [sx, t] of [[-1, 0], [1, 0], [-1, 1], [1, 1]] as const) {
      aBlade.set([x, z, r1, r2], v * 4);
      aVert.set([sx, t, 1], v * 3);
      v++;
    }
    idx[q++] = v0; idx[q++] = v0 + 1; idx[q++] = v0 + 2;
    idx[q++] = v0 + 1; idx[q++] = v0 + 3; idx[q++] = v0 + 2;
  }
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('aBlade', new THREE.BufferAttribute(aBlade, 4));
  geo.setAttribute('aVert', new THREE.BufferAttribute(aVert, 3));
  // three needs a position attribute to size the draw; reuse aVert
  geo.setAttribute('position', new THREE.BufferAttribute(aVert, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  return geo;
}

interface Ring {
  lod: Lod;
  geo: THREE.InstancedBufferGeometry;
  attr: THREE.InstancedBufferAttribute;
  mesh: THREE.Mesh;
  span: number; // tiles each side
}

/**
 * The rings under the light: fine blades thick inside 11 m, then a card a clump to 60 m (hand.ts's handGrass tells
 * the ground so: past it the ground's own swaths). The flowers are thick enough that a drift is a
 * drift. The phone takes the tier's share of each (Quality.grass).
 */
const GRASS_LODS: Lod[] = [
  { tile: 4, density: 150, segs: 4, width: 0.012, fadeIn: [-2, -1], fadeOut: [7, 11], flowers: 12, clump: [6, 10], spread: 0.19 },
  { tile: 10, span: 6, density: 22, segs: 2, width: 0.03, fadeIn: [6, 10.5], fadeOut: [44, 60], flowers: 3.8, clump: [5, 9], spread: 0.22 },
];

export class Grass {
  readonly group = new THREE.Group();
  private rings: Ring[] = [];
  private frustum = new THREE.Frustum();
  private pm = new THREE.Matrix4();
  private box = new THREE.Box3();
  private zone: Zone;

  constructor(zone: Zone, q: Quality) {
    this.zone = zone;
    const R = q.grassRange;
    // the rings under the light: blades inside 11 m, then one card a clump to the grass's range (hand.ts's handGrass
    // gives it; past it the ground's own swaths); the flowers thick enough that a drift is a drift
    const lods: Lod[] = (HAND ? GRASS_LODS : null) ?? [
      { tile: 8, density: 105, segs: 2, width: 0.0125, fadeIn: [-2, -1], fadeOut: [13, 22], flowers: 2.6 },
      { tile: 20, density: 17, segs: 1, width: 0.034, fadeIn: [10, 20], fadeOut: [42, 58], flowers: 1.1 },
      { tile: R / 3, density: 2.4, segs: 1, width: 0.12, fadeIn: [38, 58], fadeOut: [R * 0.72, R], flowers: 0 },
    ];
    lods.forEach((lod, i) => {
      const geo = buildTileGeometry(lod, q.grass, 100 + i);
      const span = lod.span ?? 3;
      const count = (span * 2 + 1) * (span * 2 + 1);
      const attr = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
      attr.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('aTile', attr);
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          ...globalUniforms(),
          uFade: { value: new THREE.Vector4(lod.fadeIn[0], lod.fadeIn[1], lod.fadeOut[0], lod.fadeOut[1]) },
          uWidth: { value: lod.width },
        },
        vertexShader: VERT,
        fragmentShader: HAND ? G_FRAG : FRAG,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      this.group.add(mesh);
      this.rings.push({ lod, geo, attr, mesh, span });
    });
  }

  update(camera: THREE.PerspectiveCamera): void {
    this.pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.pm);
    const cx = camera.position.x;
    const cz = camera.position.z;
    for (const ring of this.rings) {
      const ts = ring.lod.tile;
      const bx = Math.floor(cx / ts);
      const bz = Math.floor(cz / ts);
      const arr = ring.attr.array as Float32Array;
      let n = 0;
      for (let j = -ring.span; j <= ring.span; j++) {
        for (let i = -ring.span; i <= ring.span; i++) {
          const x0 = (bx + i) * ts;
          const z0 = (bz + j) * ts;
          if (x0 > 310 || z0 > 310 || x0 + ts < -310 || z0 + ts < -310) continue;
          // tile vs ring distance
          const nx = Math.max(x0 - cx, 0, cx - (x0 + ts));
          const nz = Math.max(z0 - cz, 0, cz - (z0 + ts));
          if (Math.hypot(nx, nz) > ring.lod.fadeOut[1]) continue;
          const hy = this.zone.heightAt(x0 + ts * 0.5, z0 + ts * 0.5);
          const pad = ts * 0.9 + 6;
          this.box.min.set(x0, hy - pad, z0);
          this.box.max.set(x0 + ts, hy + pad, z0 + ts);
          if (!this.frustum.intersectsBox(this.box)) continue;
          arr[n * 3] = x0;
          arr[n * 3 + 1] = z0;
          arr[n * 3 + 2] = 0;
          n++;
        }
      }
      ring.geo.instanceCount = n;
      ring.attr.needsUpdate = true;
      ring.mesh.visible = n > 0;
    }
  }
}
