// Grass and wildflowers: one instanced patch that wraps around the camera.
// Everything (ground height, colour, light, fog) is worked out per vertex so the
// fragment shader is nearly free: this is the densest thing on screen on a phone.
import * as THREE from 'three';
import { mulberry32 } from '../core/math.ts';
import { G } from './globals.ts';
import { GROVE_LIGHT, UNIFORMS } from './glsl.ts';
import { LOOK, LOOK_FLOWER, LOOK_GRASS_BLADE, LOOK_GRASS_FOG, LOOK_SURFACE, LOOK_VEIL_ALPHA } from './look.ts';
import { GRID_N } from '../world/heights.ts';
import type { Heights } from '../world/heights.ts';
import { HALF, zoneWeights } from '../world/layout.ts';
import type { Maps } from '../world/maps.ts';

/** Height + ground normal on the terrain grid, for exact footing in vertex shaders. */
export function buildGroundTex(H: Heights): THREE.DataTexture {
  const n = GRID_N;
  const d = new Uint16Array(n * n * 4);
  const nrm = { x: 0, y: 1, z: 0 };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = -HALF + i * H.cell, z = -HALF + j * H.cell;
    H.normal(x, z, nrm);
    const k = (j * n + i) * 4;
    d[k] = THREE.DataUtils.toHalfFloat(H.surf[j * n + i]);
    d[k + 1] = THREE.DataUtils.toHalfFloat(nrm.x);
    d[k + 2] = THREE.DataUtils.toHalfFloat(nrm.z);
    // no grass in or right at the lip of a hole
    let holed = false;
    for (let dj = -2; dj <= 1 && !holed; dj++) for (let di = -2; di <= 1 && !holed; di++) {
      const ci = i + di, cj = j + dj;
      if (ci >= 0 && cj >= 0 && ci < n - 1 && cj < n - 1 && H.hole[cj * (n - 1) + ci]) holed = true;
    }
    d[k + 3] = THREE.DataUtils.toHalfFloat(holed ? 0 : 1);
  }
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

const shared = /* glsl */ `
${UNIFORMS}
uniform sampler2D uGroundTex;
uniform sampler2D uBiomeTex;
uniform sampler2D uMaskTex;
uniform sampler2D uWetSoil;
uniform vec3 uWetBounds;
uniform float uPatch;
uniform vec2 uCenter;
uniform vec4 uBodies[8];
attribute vec3 aOff;
varying vec3 vCol;
varying vec4 vFog;
${LOOK_SURFACE}
${GROVE_LIGHT}
float grassAboveWater(vec2 base) {
  vec2 uv = (base - uWetBounds.xy) * uWetBounds.z + 0.5;
  if (uWetBounds.z == 0.0 || uFog.w < 0.02 || any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return 1.0;
  return 1.0 - texture2D(uWetSoil, uv).r * smoothstep(0.02, 0.36, uFog.w);
}
vec2 groundUv(vec2 xz) { return (xz + 250.0) / 500.0 * (${(GRID_N - 1).toFixed(1)} / ${GRID_N.toFixed(1)}) + 0.5 / ${GRID_N.toFixed(1)}; }

float shadowAt(vec3 wp) {
  vec4 sc = uShadowMatrix * vec4(wp, 1.0);
  vec3 p = sc.xyz / sc.w;
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0 || p.z > 1.0) return 1.0;
  float s = texture(uShadowMap, vec3(p.xy, p.z - 0.0016));
  float fade = smoothstep(uShadow.z, uShadow.w, distance(wp.xz, uPlayer.xz));
  return mix(mix(1.0, s, uShadow.y), 1.0, fade);
}

vec4 fogAt(vec3 wp, float wake, float hollow, float ground) {${LOOK_GRASS_FOG}
  vec3 toP = wp - uCamPos;
  float dist = length(toP);
  float sunAmt = pow(max(dot(toP / max(dist, 0.001), uSunDir), 0.0), 6.0);
  float asleep = 1.0 - wake;
  float f = 1.0 - exp(-dist * uFog.x * (1.0 + asleep * 2.6 * uFog.y));
  float pool = (0.25 + hollow * 1.6) * exp(-max(wp.y - ground, 0.0) * 0.16) * asleep * uFog.y;
  f = 1.0 - (1.0 - f) * exp(-dist * 0.012 * pool);
  return vec4(mix(uFogColor, uFogSun, sunAmt * (0.35 + 0.65 * wake)), f);
}

vec3 lightAt(vec3 wp, vec3 N, float wake, float sh) {
  float ndl = dot(N, uSunDir);
  float band = smoothstep(-0.02, 0.16, ndl) * 0.82 + smoothstep(0.5, 0.72, ndl) * 0.18;
  float sunVis = mix(0.5, 1.0, wake);
  vec3 amb = mix(uGroundColor, uSkyColor, N.y * 0.5 + 0.5) + uSunColor * 0.06 * (1.0 - band) * sunVis;
  vec3 light = amb + uSunColor * band * sh * sunVis;
  for (int i = 0; i < 4; i++) {
    vec3 L = uLightPos[i].xyz - wp;
    float a = clamp(1.0 - length(L) / uLightPos[i].w, 0.0, 1.0);
    light += uLightCol[i] * a * a;
  }
  return light;
}
vec3 dewy(vec3 albedo, float wake) {
  float l = dot(albedo, vec3(0.299, 0.587, 0.114));
  return mix(mix(vec3(l), albedo, 0.62) * vec3(0.82, 0.95, 1.0), albedo, wake);
}
`;

const grassVert = /* glsl */ `
${shared}
uniform vec2 uBladeCenter;
attribute vec2 aBlade; // blade height and individual colour
#ifdef LOOK_CEL
attribute vec2 aFold; // signed side of the fold and the leaf's local bearing
#endif
void main() {
  vec2 base = mod(aOff.xy - uBladeCenter, uPatch) - uPatch * 0.5 + uBladeCenter;
  vec2 uv = base / 500.0 + 0.5;
  vec4 gt = texture2D(uGroundTex, groundUv(base));
  vec4 biome = texture2D(uBiomeTex, uv);
  vec4 mask = texture2D(uMaskTex, uv);
  vec4 wt = texture2D(uWorldTex, uv);
  vec4 ht = texture2D(uHeightTex, uv);
  float wake = max(wt.a, smoothstep(262.0, 338.0, gt.r) * 0.9) * (1.0 - uFog.z);
  vec3 gn = normalize(vec3(gt.g, sqrt(max(1.0 - gt.g * gt.g - gt.b * gt.b, 0.0)), gt.b));
  float seed = aOff.z;
  float seed2 = fract(seed * 43.37);

  float inside = step(abs(base.x), 249.0) * step(abs(base.y), 249.0);
  float keep = (1.0 - smoothstep(0.25, 0.6, mask.r)) * (1.0 - smoothstep(0.3, 0.7, mask.g)) * smoothstep(0.6, 0.72, gn.y) * gt.a * inside;
  keep *= grassAboveWater(base);
  keep *= step(seed2, biome.a * 1.15);
  float dist = distance(base, uBladeCenter);
  float fade = 1.0 - smoothstep(uPatch * 0.36, uPatch * 0.49, dist);
  // blades right under the camera shrink away so they never fill the screen
  float camD = distance(vec3(base.x, gt.r, base.y), uCamPos);
  float nearCam = smoothstep(0.5, 3.2, camD);
  float hgt = mix(0.2, 0.5, seed) * (0.75 + biome.a * 0.4) * fade * keep * nearCam;
  // whoever stands in the grass has trodden a pocket about themselves: the blades at their feet are short, so
  // boots and hem are seen and a figure is not sunk to the knee in the verge
  float trod = 0.0;
  for (int i = 0; i < 8; i++) trod = max(trod, uBodies[i].w * (1.0 - smoothstep(uBodies[i].z * 0.7, uBodies[i].z * 2.0, distance(base, uBodies[i].xy))));
  hgt *= 1.0 - 0.6 * min(trod, 1.0);
  float clump = 0.5, plume = 0.0;
#ifdef LOOK_INK
  // The meadow grows in tussocks: tall loose clumps with cropped turf between them, and here and there a stalk
  // that stands above the rest with a pale seed head. One height everywhere is a lawn, not a meadow.
  clump = smoothstep(0.36, 0.7, texture2D(uNoiseTex, base * 0.047).b * 0.62 + texture2D(uNoiseTex, base * 0.19).r * 0.5);
  plume = step(0.93, fract(seed * 91.7)) * smoothstep(0.35, 0.7, clump);
  hgt *= mix(0.55, 1.4, clump) * (1.0 + plume * 0.55);
#endif

  // big slow gusts roll over the hills; each blade also has its own shiver
  float t = aBlade.x;
  vec2 wdir = uWind.xy;
  float gust = texture2D(uNoiseTex, base * 0.012 - wdir * uTime * 0.055).r;
  float shiver = sin(uTime * 3.1 + seed * 40.0 + base.x * 0.7) * 0.12;
  float bend = ((gust - 0.35) * 1.5 + shiver) * uWind.z;
  float ang = seed * 6.2831;
  #ifdef LOOK_CEL
    // Neighbouring tussocks comb in the same direction, with an irregular spread.
    ang = clump * 3.1 + seed * 2.7 + dot(gn.xz, wdir) * 0.7;
  #endif
  float ca = cos(ang), sa = sin(ang);
  vec3 p = position;
  p.xz = vec2(ca * p.x - sa * p.z, sa * p.x + ca * p.z);
  p.y *= hgt;
  // close to the lens a blade is drawn fine: at arm's length a wide one is a green triangle as broad as a boot
  p.xz *= (0.42 + 0.5 * hgt) * step(0.004, hgt) * mix(0.5, 1.0, smoothstep(2.5, 11.0, camD));
  p.xz += wdir * bend * t * t * hgt * 0.9;
  #ifdef LOOK_CEL
    // Rain weighs down the tip while the lower stalk holds its shape.
    p.xz += vec2(ca, sa) * hgt * t * t * (0.22 + 0.31 * uFog.w);
    p.y *= 1.0 - t * t * (0.06 + uFog.w * 0.15);
  #endif
  // the grass parts round your feet
  vec2 away = base - uPlayer.xz;
  float pd = length(away);
  float push = (1.0 - smoothstep(0.25, 1.25, pd)) * step(abs(uPlayer.y - gt.r), 2.0);
  p.xz += (away / max(pd, 0.05)) * push * t * 0.42;
  // (and under the boots themselves it is trodden nearly flat, a stance wide, so the feet and their shadow show)
  p.y *= 1.0 - push * 0.45 - 0.37 * (1.0 - smoothstep(0.3, 0.8, pd)) * step(abs(uPlayer.y - gt.r), 2.0);

  vec3 wp = vec3(base.x, gt.r - 0.03, base.y) + p;

  // colour: the ground's own tone at the root, sunlit at the tip
  float n1 = texture2D(uNoiseTex, base * 0.011).r;
  float n2 = texture2D(uNoiseTex, base * 0.063).g;
  float pv = smoothstep(0.44, 0.56, n2 * 0.75 + n1 * 0.45 - 0.08);
  vec3 ground = biome.rgb * mix(0.84, 1.1, pv);
  ground = mix(ground, ground * vec3(1.12, 1.1, 0.8), smoothstep(0.58, 0.74, n1) * 0.55 * wake);
  vec3 tip = ground * vec3(1.24, 1.3, 0.92) + vec3(0.02, 0.04, 0.0);
  vec3 albedo = mix(ground * 0.9, tip, t * (0.55 + 0.45 * aBlade.y));
  albedo *= 0.93 + gust * 0.2 * t;
  albedo = dewy(albedo, wake);

  float sh = shadowAt(vec3(base.x, gt.r + 0.25, base.y));
  #ifdef LOOK_CEL
    sh = min(sh, groveLight(base, ht.a));
  #endif
  vec3 light = lightAt(wp, normalize(gn + vec3(0.0, 0.6, 0.0)), wake, sh);
  // light coming through the blades when you look toward the sun
  vec3 V = normalize(uCamPos - wp);
  float back = pow(max(dot(-V, uSunDir), 0.0), 4.0) * t * sh * mix(0.3, 1.0, wake);
  vCol = albedo * (light + uSunColor * back * 0.45);
  // the hottest blades bleach toward straw instead of climbing into neon
  float hot = smoothstep(0.62, 1.25, max(vCol.r, vCol.g));
  vCol = mix(vCol, vec3(dot(vCol, vec3(0.3, 0.6, 0.1))) * vec3(1.02, 1.0, 0.86), hot * 0.42);${LOOK_GRASS_BLADE}
  vFog = fogAt(wp, wake, ht.b, ht.r);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;

const flowerVert = /* glsl */ `
${shared}
attribute vec3 aPart; // x: 0 stem .. 1 head, y: petal colour amount (0 = stem/centre, 1 = petal), z: centre amount
attribute vec3 aKind; // x: which flower this vertex belongs to (0 daisy, 1 umbel, 2 spike), y: the height its head closes round, z: its tone
uniform vec3 uPalette[12];
void main() {
  vec2 base = mod(aOff.xy - uCenter, uPatch) - uPatch * 0.5 + uCenter;
  vec2 uv = base / 500.0 + 0.5;
  vec4 gt = texture2D(uGroundTex, groundUv(base));
  vec4 biome = texture2D(uBiomeTex, uv);
  vec4 mask = texture2D(uMaskTex, uv);
  vec4 wt = texture2D(uWorldTex, uv);
  vec4 ht = texture2D(uHeightTex, uv);
  float wake = max(wt.a, smoothstep(262.0, 338.0, gt.r) * 0.9) * (1.0 - uFog.z);
  vec3 gn = normalize(vec3(gt.g, sqrt(max(1.0 - gt.g * gt.g - gt.b * gt.b, 0.0)), gt.b));
  float seed = aOff.z;
  float seed2 = fract(seed * 91.17);
  float inside = step(abs(base.x), 249.0) * step(abs(base.y), 249.0);
  // flowers grow in drifts
  float drift = texture2D(uNoiseTex, base * 0.021).g;
  float keep = (1.0 - smoothstep(0.2, 0.5, mask.r)) * (1.0 - smoothstep(0.3, 0.7, mask.g)) * smoothstep(0.76, 0.84, gn.y) * gt.a * inside;
  keep *= grassAboveWater(base);
  // Flowers gather along the grassy side of the road and in scattered drifts.
  float verge = smoothstep(0.015,0.12,mask.r) * (1.0-smoothstep(0.18,0.39,mask.r));
  float heart = smoothstep(0.47, 0.67, drift + verge * 0.14);
  keep *= step(seed2, (mask.b * 0.66 + heart * 1.32 + verge * 0.86) * biome.a);
  float dist = distance(base, uCenter);
  float fade = 1.0 - smoothstep(uPatch * 0.34, uPatch * 0.47, dist);
  // (a flower right under the lens folds away, as the blades do)
  float cameraDistance = distance(vec3(base.x, gt.r, base.y), uCamPos);
  float size = mix(0.82, 1.36, seed) * mix(1.0, 1.47, heart) * fade * keep * smoothstep(0.9, 3.1, cameraDistance);
  // The cream heads of a flat umbel present more area to the eye than a
  // narrow raceme. Keep their scale restrained beside the walking camera.
  size *= mix(1.0, 0.72 + 0.28 * smoothstep(5.0, 17.0, cameraDistance), 1.0 - step(1.5, aKind.x));
  if (size < 0.007) { gl_Position=vec4(2.0,2.0,2.0,1.0); return; }
  // and none grows through whoever stands there
  for (int i = 0; i < 8; i++) size *= 1.0 - 0.85 * uBodies[i].w * (1.0 - smoothstep(uBodies[i].z * 0.6, uBodies[i].z * 1.5, distance(base, uBodies[i].xy)));
  // closed and nodding while the land sleeps; open when the morning reaches them
  float open = smoothstep(0.25, 0.75, wake + (seed2 - 0.5) * 0.3);
  // (and shut again after lamp time, each at its own minute, as the far drifts on the hills are)
  open *= 1.0 - 0.8 * smoothstep(0.3, 0.9, uLamp.x + (seed - 0.5) * 0.25);

  float t = min(1.0, aPart.x);
  float ang = seed * 6.2831;
  float ca = cos(ang), sa = sin(ang);
  vec3 p = position;
  // the head shrinks to a bud
  float headScale = mix(0.42, 1.0, open);
  vec3 headC = vec3(0.0, aKind.y, 0.0);
  // Small gaps between drooping cups disappear under minification. Ease
  // two folded bells into the intervals and broaden their lips at that range.
  // Open cornflower cups need air between them at eye height. The pink
  // foxgloves and gold marsh spikes have broader racemes of their own.
  float yellowness = biome.r / max(biome.g, 0.01);
  float row = biome.g < 0.33 ? 3.0 : (biome.a < 0.85 ? 2.0 : (yellowness > 0.6 ? 1.0 : 0.0));
  float remote = smoothstep(1.2, 3.4, cameraDistance / max(size * projectionMatrix[1][1], 0.2));
  float sh = shadowAt(vec3(base.x, gt.r + 0.3, base.y));
  #ifdef LOOK_CEL
    sh = min(sh, groveLight(base, ht.a));
  #endif
  float closeCornflower = 0.0;
  if (aKind.x > 1.5 && row == 1.0) {
    // Axial depth gives the same projected width at the edge of a wide lens.
    float eyeDepth = -(viewMatrix * vec4(base.x, gt.r, base.y, 1.0)).z;
    float lipFraction = 0.058 * size * projectionMatrix[1][1] / max(eyeDepth, 0.05);
    // In direct light the hanging cups open enough to survive the busy
    // pale turf behind them. The large shaded heads still show air gaps.
    float sunlight = smoothstep(0.15, 0.56, dot(gn, uSunDir))
      * smoothstep(0.30, 0.86, sh) * (1.0 - uFog.w);
    vec2 threshold = mix(vec2(0.006, 0.017), vec2(0.012, 0.024), sunlight);
    closeCornflower = smoothstep(threshold.x, threshold.y, lipFraction);
    remote *= 1.0 - closeCornflower;
  }
  if (aKind.x > 1.5 && t > 0.9) {
    vec3 bell = (p - headC) * mix(vec3(1.0), vec3(0.82, 0.89, 0.82), closeCornflower);
    p = headC + bell * mix(1.0, 1.40, remote);
    if (aPart.x > 1.5) p = mix(headC, p, remote);
  }
  p = mix(p, headC + (p - headC) * headScale, step(0.5, t));
  p.xz = vec2(ca * p.x - sa * p.z, sa * p.x + ca * p.z);
  p *= size;
  float gust = texture2D(uNoiseTex, base * 0.012 - uWind.xy * uTime * 0.055).r;
  float bend = ((gust - 0.35) * 1.2 + sin(uTime * 2.3 + seed * 30.0) * 0.15) * uWind.z;
  // A hanging bell and the section of stalk it joins must bend together.
  float sway = t;
  sway = mix(sway, 0.5 * clamp(position.y / 0.82, 0.0, 1.0), closeCornflower);
  p.xz += uWind.xy * bend * sway * 0.22 * size;
  p.xz += vec2(ca, sa) * (1.0 - open) * t * 0.09;
  vec2 away = base - uPlayer.xz;
  float pd = length(away);
  float push = (1.0 - smoothstep(0.25, 1.2, pd)) * step(abs(uPlayer.y - gt.r), 2.0);
  p.xz += (away / max(pd, 0.05)) * push * t * 0.3;
  vec3 wp = vec3(base.x, gt.r - 0.02, base.y) + p;

  // which flower: palette by biome zone-ish hash
  float zoneSel = aKind.x;
  // pick a row of the palette from the ground's own colour: thicket (3), thin country (2), downs (1), meadow (0)
  vec3 petal = uPalette[int(row * 3.0 + zoneSel)];
  // Close cornflowers carry a little warm violet through the blue body.
  // The lighter rim still separates from the throat and the green stem.
  petal = mix(petal, vec3(0.205, 0.235, 0.64), closeCornflower * 0.68);
  vec3 stem = biome.rgb * 0.85;
  vec3 centre = vec3(1.0, 0.72, 0.12);
  vec3 albedo = mix(stem, petal, aPart.y);
  albedo = mix(albedo, centre, aPart.z);
  albedo = mix(albedo, dewy(albedo, wake) * 0.85, 1.0 - open);
  vec3 light = lightAt(wp, normalize(gn + vec3(0.0, 1.0, 0.0)), wake, sh);
  vCol = albedo * light * (1.0 + aPart.y * 0.15);${LOOK_FLOWER}
  // (a petal's own shade is deeper in hue as well as darker, as a second wash of the same pigment is)
  vec3 hue = albedo / max(max(albedo.r, albedo.g), max(albedo.b, 0.001));
  vCol *= aKind.z * mix(vec3(1.0), hue * hue, clamp((1.0 - aKind.z) * 1.6, 0.0, 1.0));
  vFog = fogAt(wp, wake, ht.b, ht.r);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;

const frag = /* glsl */ `
varying vec3 vCol;
varying vec4 vFog;
void main() { gl_FragColor = vec4(mix(vCol, vFog.rgb, vFog.a), ${LOOK_VEIL_ALPHA}); }
`;

export class Grass {
  readonly group = new THREE.Group();
  private uniforms: Record<string, THREE.IUniform>;
  readonly groundTex: THREE.DataTexture;
  /** each mesh's geometry and how many tufts it holds at full cover */
  private full: [THREE.InstancedBufferGeometry, number][] = [];
  private share = 1;

  private readonly heights: Heights;
  constructor(heights: Heights, maps: Maps, density: number) { this.heights = heights;
    this.groundTex = buildGroundTex(heights);
    const patch = density >= 1 ? 68 : density > 0.6 ? 58 : 46;
    const tufts = Math.round(64000 * density);
    const flowers = Math.round(6600 * density);
    const pal = [
      // meadow: daisy, buttercup, clover
      0xffffff, 0xffd93b, 0xf58fc0,
      // downs: poppy, buttercup, cornflower
      0xf2452e, 0xffe055, 0x6f9bf5,
      // bog / ridge: heather, cotton grass, marsh marigold
      0xb884e8, 0xf4f1e6, 0xffc93d,
      // thicket: bluebell, wood anemone, foxglove
      0x6a7cf0, 0xf2f6ff, 0xd86fc0,
    ].map((h) => new THREE.Color().setHex(h, THREE.SRGBColorSpace));
    this.uniforms = {
      ...G,
      uGroundTex: { value: this.groundTex },
      uBiomeTex: { value: maps.biomeTex },
      uMaskTex: { value: maps.maskTex },
      uWetSoil: { value: null }, uWetBounds: { value: new THREE.Vector3() },
      uPatch: { value: patch },
      uCenter: { value: new THREE.Vector2() },
      uBladeCenter: { value: new THREE.Vector2() },
      uPalette: { value: pal },
    };
    this.group.add(this.make(LOOK === 'cel' ? foldedTuft() : tuftGeometry(), plantOffsets(tufts, patch, 11), grassVert));
    // A draw contains one species. Previously every visible daisy also
    // submitted the geometry of a collapsed umbel and a collapsed foxglove.
    const positions = plantOffsets(flowers, patch, 23);
    const stands: number[][] = [[], [], []];
    for (let i = 0; i < positions.length; i += 3) {
      const x = positions[i], z = positions[i+1], seed = positions[i+2];
      const a = x / patch * Math.PI*2, b = z / patch * Math.PI*2;
      const stand = Math.sin(3*a + Math.sin(b)) + Math.cos(4*b - 2*a) + (seed-0.5)*1.6;
      const species = stand < -0.58 ? 2 : stand > 0.70 ? 1 : 0;
      stands[species].push(x, z, seed);
    }
    for (const [species, offsets] of stands.entries()) {
      this.group.add(this.make(flowerGeometry(species), new Float32Array(offsets), flowerVert));
    }
    this.group.name = 'grass';
  }

  private make(base: THREE.BufferGeometry, off: Float32Array, vert: string): THREE.Mesh {
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    for (const k in base.attributes) g.setAttribute(k, base.attributes[k]);
    const count = off.length / 3;
    g.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 3));
    g.instanceCount = count;
    this.full.push([g, count]);
    const m = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: vert, fragmentShader: frag, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    return mesh;
  }

  setWetSoil(texture: THREE.Texture, center: THREE.Vector3, span: number): void {
    this.uniforms.uWetSoil.value = texture;
    this.uniforms.uWetBounds.value.set(center.x, center.z, 1 / span);
  }

  /** Draw only this share of the tufts and flowers (0.4 to 1): the frame-time governor's second lever on a slow device. */
  setShare(k: number): void {
    k = Math.min(1, Math.max(0.4, k));
    if (k === this.share) return;
    this.share = k;
    for (const [g, n] of this.full) g.instanceCount = Math.round(n * k);
  }

  /** Centre the patch a little ahead of the camera so most blades are in view. */
  update(cam: THREE.Camera, visible: boolean, share = 1): void {
    this.group.visible = visible;
    if (!visible) return;
    this.setShare(share);
    cam.getWorldDirection(_d);
    const patch = this.uniforms.uPatch.value as number;
    const l = Math.hypot(_d.x, _d.z) || 1;
    const ahead = patch * 0.3 * Math.min(1, l * 1.4);
    const center = this.uniforms.uCenter.value as THREE.Vector2;
    center.set(cam.position.x + (_d.x / l) * ahead, cam.position.z + (_d.z / l) * ahead);
    const bladeCenter = (this.uniforms.uBladeCenter.value as THREE.Vector2).copy(center);
    const clearance = cam.position.y - this.heights.h(cam.position.x, cam.position.z);
    if (LOOK !== 'cel' || clearance <= 7) return;

    // A high eye looks over the nearest ground. Find the foreground actually
    // seen through the lens, so the fine meadow grass meets the rooted sward.
    _groundRay.set(0, -0.72, 0.5).unproject(cam).sub(cam.position).normalize();
    const step = patch / 10;
    let above = clearance;
    for (let distance = step; distance <= patch * 2; distance += step) {
      _hit.copy(cam.position).addScaledVector(_groundRay, distance);
      if (Math.abs(_hit.x) >= HALF || Math.abs(_hit.z) >= HALF) break;
      const height = _hit.y - this.heights.h(_hit.x, _hit.z);
      if (height <= 0) {
        _hit.addScaledVector(_groundRay, step * height / (above - height));
        zoneWeights(_hit.x, _hit.z, _zones);
        const weight = (_zones.meadow || 0) * THREE.MathUtils.smoothstep(clearance, 7, 17);
        bladeCenter.lerp(_foot.set(_hit.x, _hit.z), weight);
        break;
      }
      above = height;
    }
  }
}
const _d = new THREE.Vector3(), _groundRay = new THREE.Vector3(), _hit = new THREE.Vector3();
const _foot = new THREE.Vector2(), _zones: Record<string, number> = {};

function plantOffsets(count: number, patch: number, seed: number): Float32Array {
  const off = new Float32Array(count * 3), r = mulberry32(seed);
  const side = Math.ceil(Math.sqrt(count)), cell = patch / side;
  for (let i = 0; i < count; i++) {
    off[3*i] = (i % side + r()) * cell;
    off[3*i+1] = (Math.floor(i / side) + r()) * cell;
    off[3*i+2] = r();
  }
  // Each prefix covers the whole patch when the frame governor thins it.
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    for (let k = 0; k < 3; k++) {
      const t = off[i*3+k]; off[i*3+k] = off[j*3+k]; off[j*3+k] = t;
    }
  }
  return off;
}

// Three blades grow out of one crown. Their folded, ribbon and hooked profiles
// share nine triangles per tuft with the original grass, at all quality tiers.
function foldedTuft(): THREE.BufferGeometry {
  const position: number[] = [], blade: number[] = [], fold: number[] = [], index: number[] = [];
  const bearings = [0.24, 2.35, 4.28];
  const heights = [0.98, 0.73, 0.91];
  for (let b = 0; b < bearings.length; b++) {
    const angle = bearings[b], dx = Math.cos(angle), dz = Math.sin(angle);
    const emit = (t: number, side: number, width: number, reach: number, y = t) => {
      const across = side * width, along = 0.025 + reach;
      position.push(dx * along - dz * across, heights[b] * y, dz * along + dx * across);
      blade.push(t, 0.38 + 0.27 * b);
      fold.push(side, angle);
    };
    const j = position.length / 3;
    if (b === 0) {
      emit(0, 0, 0, 0);
      emit(0.48, -1, 0.088, 0.13); emit(0.48, 0, 0, 0.18, 0.465); emit(0.48, 1, 0.088, 0.13);
      emit(1, 0, 0, 0.53, 0.85);
      index.push(j,j+1,j+2, j,j+2,j+3, j+1,j+4,j+2, j+2,j+4,j+3);
    } else if (b === 1) {
      emit(0,-1,0.027,0); emit(0,1,0.027,0); emit(0.53,-1,0.063,0.11);
      emit(0.53,1,0.063,0.13); emit(1,0,0,0.39,0.87);
      index.push(j,j+1,j+2, j+1,j+3,j+2, j+2,j+3,j+4);
    } else {
      emit(0,0,0,0); emit(0.61,-1,0.059,0.075); emit(0.61,1,0.059,0.085); emit(1,0,0,0.28);
      index.push(j,j+1,j+2, j+1,j+3,j+2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geo.setAttribute('aBlade', new THREE.Float32BufferAttribute(blade, 2));
  geo.setAttribute('aFold', new THREE.Float32BufferAttribute(fold, 2));
  geo.setIndex(index);
  return geo;
}

function tuftGeometry(): THREE.BufferGeometry {
  const pos: number[] = [], blade: number[] = [], idx: number[] = [];
  const blades = 3;
  for (let b = 0; b < blades; b++) {
    const a = (b / blades) * Math.PI + 0.3 * b;
    const ca = Math.cos(a), sa = Math.sin(a);
    const lean = 0.12 + 0.1 * b, w = 0.075 - b * 0.008, ox = (b - 1) * 0.07, oz = (b % 2) * 0.05;
    const rnd = b / (blades - 1);
    const v = (x: number, y: number, t: number) => {
      // x across the blade, lean pushes the blade outward as it rises
      const lx = x * ca + lean * t * t * -sa, lz = x * sa + lean * t * t * ca;
      pos.push(ox + lx, y, oz + lz);
      blade.push(t, rnd);
    };
    const base = pos.length / 3;
    v(-w, 0, 0); v(w, 0, 0);
    v(-w * 0.8, 0.5, 0.5); v(w * 0.8, 0.5, 0.5);
    v(0, 1, 1);
    idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2, base + 2, base + 3, base + 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aBlade', new THREE.Float32BufferAttribute(blade, 2));
  g.setIndex(idx);
  return g;
}

function flowerGeometry(species: number): THREE.BufferGeometry {
  const pos: number[] = [], part: number[] = [], kind: number[] = [], idx: number[] = [];
  // (tone is the paint's own light and dark on a petal, a bell or a stalk: no line is drawn on a flower, so its form is all in this)
  const v = (x: number, y: number, z: number, t: number, petal: number, centre: number, k: number, hy: number, tone = 1): number => {
    pos.push(x, y, z); part.push(t, petal, centre); kind.push(k, hy, tone);
    return pos.length / 3 - 1;
  };
  // a thin crossed pair that tapers, dark at the foot, leaning a little at its top
  const stem = (k: number, sh: number, lean = 0): void => {
    for (const [dx, dz] of [[1, 0], [0, 1]] as const) {
      const b = v(-0.012 * dx, 0, -0.012 * dz, 0, 0, 0, k, sh, 0.66);
      v(0.012 * dx, 0, 0.012 * dz, 0, 0, 0, k, sh, 0.66);
      v(lean - 0.007 * dx, sh, -0.007 * dz, 0.5, 0, 0, k, sh, 1); v(lean + 0.007 * dx, sh, 0.007 * dz, 0.5, 0, 0, k, sh, 1);
      idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  };
  // 0, the daisy: eight blunt petals in a shallow cup round a domed eye, the whole face turned a little off the sky
  // so it is a face from the side and not a line
  if (species === 0) {
    const sh = 0.42, petals = 8, r = 0.105, lean = 0.035, ct = Math.cos(0.55), st = Math.sin(0.55);
    stem(0, sh, lean);
    const h = (x: number, y: number, z: number, petal: number, centre: number, tone: number): number =>
      v(lean + x * ct + y * st, sh - x * st + y * ct, z, 1, petal, centre, 0, sh, tone);
    for (let i = 0; i < petals; i++) {
      const a = (i / petals) * Math.PI * 2, da = (0.37 / petals) * Math.PI * 2, up = i % 2 ? 0.034 : 0.02;
      const b = h(Math.cos(a) * r * 0.2, 0.006, Math.sin(a) * r * 0.2, 1, 0, 0.6);
      h(Math.cos(a - da) * r * 0.7, 0.014, Math.sin(a - da) * r * 0.7, 1, 0, 1);
      h(Math.cos(a) * r, up, Math.sin(a) * r, 1, 0, i % 2 ? 1.1 : 1.02);
      h(Math.cos(a + da) * r * 0.7, 0.014, Math.sin(a + da) * r * 0.7, 1, 0, 0.8);
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    const c = h(0, 0.034, 0, 0.2, 1, 1.12);
    for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; h(Math.cos(a) * r * 0.26, 0.01, Math.sin(a) * r * 0.26, 0.2, 1, 0.76); }
    for (let k = 0; k < 5; k++) idx.push(c, c + 1 + k, c + 1 + ((k + 1) % 5));
  }
  // 1, the umbel: a tall stalk that breaks into rays, each carrying a flat lens of florets; the outer lenses lean out
  // so the whole is one shallow dome, and a lens is dappled round its rim
  if (species === 1) {
    const sh = 0.6;
    stem(1, sh);
    const heads: [number, number, number, number][] = [[0, 0.06, 0, 0.062]];
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2 + 0.4; heads.push([Math.cos(a) * 0.105, 0.016, Math.sin(a) * 0.105, 0.05]); }
    for (const [hx, hyo, hz, r] of heads) {
      // a ray up to the head, then the head itself
      const s0 = v(0, sh - 0.08, 0, 0.5, 0, 0, 1, sh, 0.8);
      v(hx - 0.006, sh + hyo - 0.004, hz, 1, 0, 0, 1, sh, 1); v(hx + 0.006, sh + hyo - 0.004, hz, 1, 0, 0, 1, sh, 1);
      idx.push(s0, s0 + 1, s0 + 2);
      const c = v(hx, sh + hyo + 0.016, hz, 1, 1, 0.12, 1, sh, 1.1);
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2 + hx * 40;
        const ox = Math.cos(a) * r, oz = Math.sin(a) * r;
        // (the rim falls away on the side far from the stalk: 0.34 of a metre in the metre)
        v(hx + ox, sh + hyo - (ox * hx + oz * hz) * 3.4, hz + oz, 1, 0.9, 0, 1, sh, k % 2 ? 0.58 : 0.96);
      }
      for (let k = 0; k < 6; k++) idx.push(c, c + 1 + k, c + 1 + ((k + 1) % 6));
    }
  }
  // 2, the spike: bells hung round a spire, big at the foot and small at the tip, each a flared tube that looks out
  // and down, pale at its lip and deep at its throat; each closes to a bud where it hangs
  if (species === 2) {
    const foot = 0.4, top = 0.78, bells = 4;
    stem(2, top + 0.04);
    for (let i = 0; i < bells; i++) {
      const u = i / (bells - 1), y = foot + (top - foot) * u, k = 1 - u * 0.52, a = i * 2.4;
      const dx = Math.cos(a) * 0.64, dy = -0.77, dz = Math.sin(a) * 0.64, sx = -Math.sin(a), sz = Math.cos(a);
      // across the tube: s lies level, n is square to both and looks up and out
      const nx = -dy * sz, ny = dx * sz - dz * sx, nz = dy * sx;
      const point = (along: number, across: number, lift: number, tone: number) =>
        v(dx * along + sx * across + nx * lift, y + dy * along + ny * lift,
          dz * along + sz * across + nz * lift, 1, 1, 0, 2, y, tone);
      const sides = 5;
      // A narrow shoulder and flared rim give the hanging sleeve two planes.
      const shoulder = point(0.014*k, 0.019*k, 0, .74);
      for (let j = 1; j < sides; j++) {
        const b = j * Math.PI * 2 / sides;
        point(.014*k, Math.cos(b)*.019*k, Math.sin(b)*.019*k, .70+.18*Math.sin(b));
      }
      for (let j = 0; j < sides; j++) {
        const b = j * Math.PI * 2 / sides, lift = Math.sin(b);
        point((.118-lift*.028)*k, Math.cos(b)*.058*k, lift*.059*k, .87+lift*.31);
      }
      const throat = point(.074*k, 0, 0, .38);
      for (let j = 0; j < sides; j++) {
        const n = (j+1)%sides, left = shoulder+j, right = shoulder+n;
        idx.push(left,left+sides,right+sides,left,right+sides,right,throat,right+sides,left+sides);
      }
    }
    // Folded cups occupy the gaps in the four close bells as their projected
    // footprint shrinks. The neck remains attached to the central stalk.
    for (const i of [0.5, 1.5]) {
      const u = i / (bells - 1), y = foot + (top - foot)*u, k = 1 - u*0.52;
      const a = i*2.4 + 0.64, dx = Math.cos(a), dz = Math.sin(a);
      const neck = v(0,y,0,2,1,0,2,y,0.64);
      v((dx*.085-dz*.050)*k,y-.10*k,(dz*.085+dx*.050)*k,2,1,0,2,y,.74);
      v(dx*.13*k,y-.082*k,dz*.13*k,2,1,0,2,y,1.15);
      v((dx*.085+dz*.050)*k,y-.10*k,(dz*.085-dx*.050)*k,2,1,0,2,y,.90);
      v(dx*.10*k,y-.15*k,dz*.10*k,2,1,0,2,y,.48);
      idx.push(neck,neck+1,neck+2,neck,neck+2,neck+3,neck+1,neck+4,neck+2,neck+2,neck+4,neck+3);
    }
    // two shut buds above the last bell
    for (let i = 0; i < 2; i++) {
      const y = top + 0.035 + i * 0.045, w = 0.016 - i * 0.005, a = i * 1.3, cx = Math.cos(a), cz = Math.sin(a);
      const b = v(-cx * w, y, -cz * w, 1, 0.55, 0, 2, y, 0.8);
      v(0, y - 0.022, 0, 1, 0.4, 0, 2, y, 0.7); v(cx * w, y, cz * w, 1, 0.55, 0, 2, y, 0.95); v(0, y + 0.03, 0, 1, 0.6, 0, 2, y, 1.05);
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 3));
  g.setAttribute('aKind', new THREE.Float32BufferAttribute(kind, 3));
  g.setIndex(idx);
  return g;
}
