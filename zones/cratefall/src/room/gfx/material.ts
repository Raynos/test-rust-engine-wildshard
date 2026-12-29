import * as THREE from 'three';
import { T } from './textures.ts';
import { DECALS, ensureDecals } from './decals.ts';
import { FOLIAGE, ensureFoliage } from './foliage.ts';
import { installLighting } from './lighting.ts';
import { SURFACE_GLSL, SURF_U } from './surface.ts';

/** Uniforms shared by reference across every world material. */
export const GU = {
  uTexA: { value: null as THREE.Texture | null },
  uTexN: { value: null as THREE.Texture | null },
  uNoise: { value: null as THREE.Texture | null },
  uTime: { value: 0 },
  uWind: { value: new THREE.Vector4(0.8, 0.6, 1, 0) }, // dir.xz, strength, gust
  uWet: { value: 0 },
  uEmitBoost: { value: 3.2 },
  uWindowLight: { value: 0 },
  /** flat fill light on characters (rim materials) so they read at night and in storms */
  uCharFill: { value: new THREE.Vector3(0, 0, 0) },
  /** colour × strength of the rim the key light (sun, moon, an interior's key) draws round every character, set by the environment */
  uKeyRim: { value: new THREE.Vector3(0, 0, 0) },
  /** 0..1: floors answer lamp light with a glossy highlight (night, rain, interiors); dry daytime paving stays matt */
  uSheen: { value: 0 },
  /** near-lens dissolve: fully gone inside x metres of the camera, solid beyond y. Off (0, 0) until the game's camera sets it. */
  uNearFade: { value: new THREE.Vector2(0, 0) },
  /** metres from the camera to the hero: foliage standing between the two is not drawn */
  uHero: { value: 6 },
  /**
   * the hero's head in view space, and (w) how far the camera is a third-person one (0 at the eyes and in
   * cutscenes): a crown hanging over the hero or just beyond them opens round the line from lens to hero
   */
  uHeroV: { value: new THREE.Vector4(0, 0, -6, 0) },
  /** the world's up in view space */
  uUpV: { value: new THREE.Vector3(0, 1, 0) },
};

/**
 * Vector4s that live in one Float32Array, for uniforms every material must see change.
 * three deep-clones an array of vectors when it builds a material's uniforms, which froze such
 * values at whatever they held when the program was compiled; a typed array is handed over by
 * reference, so writes through these views reach every program.
 */
function sharedVec4s(init: number[][]): { vecs: THREE.Vector4[]; flat: Float32Array } {
  const flat = new Float32Array(init.length * 4);
  const vecs = init.map((v, i) => {
    const vec = new THREE.Vector4();
    (['x', 'y', 'z', 'w'] as const).forEach((k, j) => Object.defineProperty(vec, k, {
      get: () => flat[i * 4 + j], set: (n: number) => { flat[i * 4 + j] = n; }, enumerable: true,
    }));
    return vec.set(v[0], v[1], v[2], v[3]);
  });
  return { vecs, flat };
}

const fogShared = sharedVec4s([
  [0.5, 0.5, 0.5, 0.045], // sunDir.xyz, height falloff
  [1, 0.7, 0.4, 8],       // sun-side fog colour, power
  [0, 0.96, 0.0, 0],      // base height, max opacity, linear density, near clarity
  [0.5, 0.65, 0.9, 0.002], // the colour of deep air (what far things fade toward), how fast it takes over with distance
]);
/**
 * Fog parameters, written every frame by the environment. They live in one shared typed array
 * (see `sharedVec4s`), so the sun direction, sun-side colour, weather and interior density reach
 * every program; as a plain array of vectors they froze at whatever they held at compile time.
 */
export const FOGX = fogShared.vecs;

let fogInstalled = false;
/** Replaces three's fog chunks with height + sun-scatter fog. Call before creating materials. */
export function installFog() {
  if (fogInstalled) return;
  fogInstalled = true;
  installFlashLights();
  installLighting();
  const C = THREE.ShaderChunk as Record<string, string>;
  C.fog_pars_vertex = /* glsl */ `
#ifdef USE_FOG
  varying float vFogDepth;
  varying vec3 vFogWorld;
#endif`;
  C.fog_vertex = /* glsl */ `
#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vFogWorld = transpose(mat3(viewMatrix)) * (mvPosition.xyz - viewMatrix[3].xyz);
#endif`;
  C.fog_pars_fragment = /* glsl */ `
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying vec3 vFogWorld;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
  uniform vec4 uFogX[4];
  vec4 yardFog(vec3 wpos) {
    vec3 fv = wpos - cameraPosition;
    float fd = length(fv);
    vec3 fdir = fv / max(fd, 1e-4);
    #ifdef FOG_EXP2
      float dens = fogDensity;
    #else
      float dens = 0.002;
    #endif
    float hf = uFogX[0].w;
    float camH = clamp(cameraPosition.y - uFogX[2].x, -40.0, 400.0);
    float t = hf * fdir.y;
    float integ = abs(t) > 1e-4 ? (1.0 - exp(-t * fd)) / t : fd;
    float od = dens * exp(-hf * camH) * integ + uFogX[2].z * fd;
    od *= 1.0 - uFogX[2].w * (1.0 - smoothstep(1.0, 39.0, fd));
    float f = min(1.0 - exp(-od), uFogX[2].y);
    float s = pow(max(dot(fdir, uFogX[0].xyz), 0.0), uFogX[1].w);
    // aerial perspective: near haze is the pale air of the yard, but the further off a thing is the
    // more of the sky's own blue lies in front of it, so each ridge sits bluer than the one before
    vec3 air = mix(fogColor, uFogX[3].rgb, 1.0 - exp(-fd * uFogX[3].w));
    return vec4(mix(air, uFogX[1].rgb, s), f);
  }
#endif`;
  C.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  {
    vec4 yf = yardFog(vFogWorld);
    #ifdef FOG_ADDITIVE
      gl_FragColor.rgb *= 1.0 - yf.a;
    #else
      gl_FragColor.rgb = mix(gl_FragColor.rgb, yf.rgb, yf.a);
    #endif
  }
#endif`;
  for (const k in THREE.ShaderLib) {
    const lib = (THREE.ShaderLib as any)[k];
    if (lib.uniforms && lib.uniforms.fogColor) lib.uniforms.uFogX = { value: fogShared.flat };
  }
  (THREE.UniformsLib.fog as any).uFogX = { value: fogShared.flat };
}

const flashShared = sharedVec4s([[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
/**
 * Flash lights for hits and explosions, shared with every lit material:
 * [2i] = world position, cut-off radius; [2i + 1] = colour × intensity, w > 0 while lit.
 * They stand in for scene PointLights, which cost every lit fragment a light loop even at zero
 * intensity. Idle, this is one uniform compare per fragment; lit, it is the same light maths.
 */
export const FLASHL = flashShared.vecs;

function installFlashLights() {
  const C = THREE.ShaderChunk as Record<string, string>;
  C.lights_pars_begin += /* glsl */ `
uniform vec4 uFlashL[${FLASHL.length}];`;
  C.lights_fragment_begin += /* glsl */ `
#if defined( RE_Direct )
  if (uFlashL[1].w + uFlashL[3].w > 0.0) {
    for (int i = 0; i < ${FLASHL.length}; i += 2) {
      if (uFlashL[i + 1].w <= 0.0) continue;
      vec3 flashV = (viewMatrix * vec4(uFlashL[i].xyz, 1.0)).xyz - geometryPosition;
      float flashD = length(flashV);
      directLight.direction = flashV / max(flashD, 1e-4);
      directLight.color = uFlashL[i + 1].rgb * getDistanceAttenuation(flashD, uFlashL[i].w, 1.6);
      directLight.visible = true;
      RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
    }
  }
#endif`;
  for (const k in THREE.ShaderLib) {
    const lib = (THREE.ShaderLib as any)[k];
    if (lib.uniforms && lib.uniforms.ambientLightColor) lib.uniforms.uFlashL = { value: flashShared.flat };
  }
  (THREE.UniformsLib.lights as any).uFlashL = { value: flashShared.flat };
}

export interface WorldMatOpts {
  wind?: boolean;
  rim?: boolean;
  side?: THREE.Side;
  roughness?: number;
  metalness?: number;
  transparent?: boolean;
  opacity?: number;
  envIntensity?: number;
  flatShading?: boolean;
  alphaHash?: boolean;
}

// A pedestrian crossing the camera fades as a single silhouette in
// systems/camfade. The lens and rail cutouts would slice through that
// silhouette. Bind their neutral values only on these private materials.
const noLensCut = { value: new THREE.Vector2() };
const noRailCut = { value: new THREE.Vector4(0, 0, 0, 0) };

/**
 * The one PBR material the whole world shares: texture-array albedo/normal chosen per vertex
 * (aLayer), vertex colour tint, per-vertex emission (aEmit), hit-flash and rim light.
 */
export class WorldMaterial extends THREE.MeshStandardMaterial {
  wholeBodyFade = false;
  flash = { value: new THREE.Vector4(1, 1, 1, 0) };
  rim = { value: new THREE.Vector4(0.69, 0.67, 0.61, 0) };
  emitMul = { value: 1 };
  private key: string;
  constructor(o: WorldMatOpts = {}) {
    super({
      vertexColors: true,
      roughness: o.roughness ?? 1,
      metalness: o.metalness ?? 1,
      // foliage is built from single-sided leaf cards that must show from both sides
      side: o.side ?? (o.wind ? THREE.DoubleSide : THREE.FrontSide),
      transparent: o.transparent ?? false,
      opacity: o.opacity ?? 1,
      flatShading: o.flatShading ?? false,
      envMapIntensity: o.envIntensity ?? 1,
    });
    if (o.rim) this.rim.value.w = 0.075;
    this.key = `world|${o.wind ? 'w' : ''}${o.rim ? 'r' : ''}`;
    const wind = !!o.wind, rim = !!o.rim;
    this.onBeforeCompile = (sh) => {
      sh.uniforms.uTexA = GU.uTexA; sh.uniforms.uTexN = GU.uTexN;
      sh.uniforms.uTime = GU.uTime; sh.uniforms.uWind = GU.uWind; sh.uniforms.uNoise = GU.uNoise;
      sh.uniforms.uWindowLight = GU.uWindowLight; sh.uniforms.uWet = GU.uWet; sh.uniforms.uEmitBoost = GU.uEmitBoost; sh.uniforms.uCharFill = GU.uCharFill;
      sh.uniforms.uFlash = this.flash; sh.uniforms.uRim = this.rim; sh.uniforms.uEmitMul = this.emitMul;
      sh.uniforms.uNearFade = this.wholeBodyFade ? noLensCut : GU.uNearFade;
      sh.uniforms.uHeroV = this.wholeBodyFade ? noRailCut : GU.uHeroV;
      sh.uniforms.uHero = GU.uHero; sh.uniforms.uUpV = GU.uUpV;
      sh.uniforms.uKeyRim = GU.uKeyRim; sh.uniforms.uSheen = GU.uSheen;
      if (wind) { ensureFoliage(); sh.uniforms.uLeaf = FOLIAGE.uLeaf; }
      if (!wind && !rim) { ensureDecals(); sh.uniforms.uDecal = DECALS.uDecal; sh.uniforms.uStory = SURF_U.uStory; sh.uniforms.uTrack = SURF_U.uTrack; }
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', /* glsl */ `#include <common>
attribute float aLayer; attribute float aEmit;
varying float vLayer; varying float vEmit; varying vec2 vWUv;
${wind ? 'attribute float aSway; uniform float uTime; uniform vec4 uWind; varying float vSway;' : ''}`)
        .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
vLayer = aLayer; vEmit = aEmit;
  // The scan covers more courses per tile than the four-course procedural base.
  vWUv = uv * (aLayer == ${T.BRICK}.0 ? .52 : 1.0);
${wind ? /* glsl */ `vSway = aSway;
{
  vec4 wp = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    wp = instanceMatrix * wp;
  #endif
  wp = modelMatrix * wp;
  float ph = wp.x * 0.13 + wp.z * 0.17 + uTime * 1.25;
  float g = sin(ph) * 0.6 + sin(ph * 2.3 + 1.7) * 0.4;
  float amt = aSway * uWind.z;
  transformed.xz += uWind.xy * (g * 0.55 + 0.5 + uWind.w) * amt;
  transformed.y += sin(ph * 3.3 + position.x * 3.0 + position.y * 2.0) * 0.045 * amt;
}` : ''}`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', /* glsl */ `#include <common>
precision highp sampler2DArray;
uniform sampler2DArray uTexA; uniform sampler2DArray uTexN; uniform sampler2D uNoise;
uniform vec4 uFlash; uniform vec4 uRim; uniform float uWindowLight; uniform float uEmitBoost; uniform float uEmitMul; uniform float uWet; uniform vec3 uCharFill; uniform vec2 uNearFade; uniform vec3 uKeyRim; uniform float uSheen;
varying float vLayer; varying float vEmit; varying vec2 vWUv;
${wind ? '#define LEAF_CONE 0.46\n#define LEAF_LAYER 19.0\nvarying float vSway; uniform sampler2D uLeaf; float gLeaf; uniform float uHero; uniform vec4 uHeroV; uniform vec3 uUpV;' : ''}
${!wind && !rim ? 'uniform sampler2D uDecal; uniform vec4 uHeroV; uniform vec3 uUpV;\n' + SURFACE_GLSL : ''}
vec4 gTA; vec4 gTN;`)
        .replace('#include <map_fragment>', /* glsl */ `${wind ? /* glsl */ `bool trunk = abs(vLayer - 15.0) < .5;
if (trunk ? (uHeroV.w > 0.0 && vViewPosition.z < -uHeroV.z - .15)
          : (vLayer > 99.5 || (vSway > 0.02 && vLayer > 0.5) || abs(vLayer - LEAF_LAYER) < 0.5)) {
  // (leaves, and the dark core a clump of leaf cards is built round, which barely sways)
  // Leaves at the lens, and leaves standing in the way of the hero, are not drawn. A crown the camera has
  // backed into opens in a round hole with a thin stippled edge (not a sheet of stipple across the
  // screen); what is off to the side of the hero, or beyond them, stays whole.
  float nd = length(vViewPosition);
  float dn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (nd < max(4.4, uHero)) {
    float side = length(vViewPosition.xy) / max(vViewPosition.z, 0.05);
    float keep = smoothstep(3.0, 4.4, nd) * max(smoothstep(0.26, 0.42, side), smoothstep(uHero - 1.2, uHero - 0.2, nd));
    if (keep < dn) discard;
  }
  // The same hole carried on along the line from the lens to the hero, in third person: a crown that hangs
  // over the hero covered the top half of a portrait screen in a fight. What opens is the part of it within
  // five metres of the hero on the ground and above their head (grass and bushes at their feet stay), so a
  // tree that stands clear of the fight is whole; the hole closes round, with the same thin stippled lip.
  if (uHeroV.w > 0.0) {
    vec3 pv = -vViewPosition;
    float hl = length(uHeroV.xyz);
    vec3 hd = uHeroV.xyz / max(hl, 0.01);
    float ht = dot(pv, hd);
    vec3 hv = pv - uHeroV.xyz;
    float hu = dot(hv, uUpV);
    // (the dark core a clump of cards is built round goes a card's reach sooner, or it is left hanging bare)
    float hg = length(hv - uUpV * hu) - (vLayer > 99.5 ? 0.0 : 1.8);
    float hr = uHeroV.w * LEAF_CONE * smoothstep(0.2, 1.1, hu) * (1.0 - smoothstep(4.6, 5.6, hg));
    if (ht > 0.5 && hr > 0.02 && smoothstep(hr * 0.86, hr, length(pv - hd * ht) / ht) < dn) discard;
  }
}` : ''}
{
  ${!wind && !rim ? /* glsl */ `
  // Rails and thin posts are deliberately absent from camera sweeps.
  // Open only their overlap with the hero, using the same third-person
  // fade as the foliage. Both endpoints are in view space.
  if (uHeroV.w > 0.0 && vViewPosition.z < -uHeroV.z + 1.0) {
    vec3 chest = uHeroV.xyz - uUpV * 0.45;
    float t = vViewPosition.z / max(0.01, -chest.z);
    if (t > 0.0 && t < 1.0) {
      vec2 up = uUpV.xy + chest.xy * (uUpV.z / max(0.01, -chest.z));
      vec2 p = -vViewPosition.xy / t - chest.xy;
      float h = clamp(dot(p, up) / max(0.01, dot(up, up)), -0.40, 0.45);
      float radius = 0.51 * uHeroV.w;
      float gap = length(p - up * h);
      if (gap < radius && -vViewPosition.z > chest.z + h * uUpV.z + 0.12) {
        float dn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        if (smoothstep(radius * 0.78, radius, gap) < dn) discard;
      }
    }
  }` : ''}
  // anything about to fill the lens (a prop the camera backed into, the hero's own head) dissolves
  // characters start earlier: a head at arm's length hides more of a portrait screen than a wall does
  float nl = length(vViewPosition)${rim ? ' * 0.625' : ''};
  // (a clean hole round the lens with a narrow stippled lip, not a screen door over the whole body)
  if (nl < uNearFade.y) {
    float dn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    float cut = mix(uNearFade.x, uNearFade.y, 0.6);
    if (smoothstep(cut - 0.05, cut + 0.05, nl) < dn) discard;
  }
}
{
  float lay = floor(vLayer + 0.5);
  gTA = texture(uTexA, vec3(vWUv, lay));
  gTN = texture(uTexN, vec3(vWUv, lay));
${wind ? /* glsl */ `  // foliage cards (gfx/foliage.ts): a painted clump from the leaf atlas, cut out by its alpha
  vec4 lf = texture2D(uLeaf, vWUv);
  gLeaf = step(99.5, lay);
  if (gLeaf > 0.5) {
    if (lf.a < mix(0.5, 0.3, smoothstep(14.0, 60.0, length(vViewPosition)))) discard;
    gTA = vec4(lf.rgb, 0.82); gTN = vec4(0.5, 0.5, 0.0, 1.0);
  }
` : ''}${!wind && !rim ? /* glsl */ `  // decals (gfx/decals.ts): layers from 64 up are cells of the decal atlas, cut out by its alpha
  if (lay > 63.5) {
    float di = lay - 64.0;
    if (length(vViewPosition) > 95.0) discard;
    if (di > 15.5) {
      // a drift of fallen leaves: the painted litter tile, keeping only its leaves, thinning to the rim
      vec2 lc = vWUv - 0.5;
      float a = (di - 16.0) * 1.7, ca = cos(a), sa = sin(a);
      vec2 luv = mat2(ca, -sa, sa, ca) * lc * 2.6 + (di - 16.0) * 0.37;
      vec4 lt = texture(uTexA, vec3(luv, 25.0));
      float leafy = max(lt.r, lt.g) - lt.b * 0.5;
      float rim = length(lc) * 2.0 + (texture2D(uNoise, vWUv * 0.9 + di * 0.21).r - 0.5) * 0.7;
      if (leafy < mix(0.3, 0.75, smoothstep(0.25, 1.0, rim)) || rim > 1.0) discard;
      gTA = vec4(lt.rgb * 1.15, 0.9); gTN = vec4(0.5, 0.5, 0.0, 1.0);
    } else {
      vec4 dk = texture2D(uDecal, (vec2(mod(di, 4.0), floor(di * 0.25)) + vec2(vWUv.x, 1.0 - vWUv.y)) * 0.25);
      if (dk.a < 0.5) discard;
      gTA = vec4(dk.rgb, 0.86); gTN = vec4(0.5, 0.5, 0.0, 1.0);
    }
  }
  // (a flat-shaded material has no interpolated normal to measure, and no bevels to wear)
  #ifndef FLAT_SHADED
  {
    // edge wear: where a surface turns sharply within a few centimetres (a bevel, a rim) the
    // paint is rubbed pale. Curvature is the change of normal per metre across the pixel.
    float curv = length(fwidth(vNormal)) / max(length(fwidth(vViewPosition)), 1e-5);
    float worn = smoothstep(7.0, 22.0, curv) * (1.0 - smoothstep(30.0, 70.0, length(vViewPosition)));
    gTA.rgb = mix(gTA.rgb, gTA.rgb * 1.3 + 0.09, worn * 0.75);
    gTA.a = mix(gTA.a, gTA.a * 0.8, worn);
  }
  #if defined( YARD_VAO ) && defined( USE_FOG )
  // surface detail (gfx/surface.ts): ground stories, wall and roof weathering, rivets, patina, strata
  if (lay < 63.5) surfDetail(lay, vFogWorld, normalize(inverseTransformDirection(vNormal, viewMatrix)), vYardAO, gTA, gTN, vColor.rgb, vWUv, length(vViewPosition));
  #endif
  #endif
` : ''}${rim ? '' : /* glsl */ `  // slow drift in tone and warmth, so a wall or a square is never one flat fill
  vec2 mv = texture2D(uNoise, vWUv * 0.037).rg;
  gTA.rgb *= (0.78 + 0.44 * mv.x) * mix(vec3(1.05, 1.0, 0.94), vec3(0.95, 1.0, 1.07), mv.y);`}
  diffuseColor.rgb *= gTA.rgb * mix(1.0, 0.8, uWet);
}
#include <map_fragment>`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * gTA.a * mix(1.0, 0.5, uWet);')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * gTN.b;')
        .replace('#include <normal_fragment_maps>', /* glsl */ `${wind ? '// a leaf card keeps the crown-shaped normal it was built with on both of its faces\nif (gLeaf > 0.5) normal *= faceDirection;' : ''}
{
  vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition);
  vec2 st0 = dFdx(vWUv), st1 = dFdy(vWUv);
  vec3 q1p = cross(q1, normal), q0p = cross(normal, q0);
  vec3 Tt = q1p * st0.x + q0p * st1.x;
  vec3 Bb = q1p * st0.y + q0p * st1.y;
  float det = max(dot(Tt, Tt), dot(Bb, Bb));
  float sc = det == 0.0 ? 0.0 : inversesqrt(det);
  vec2 nxy = gTN.xy * 2.0 - 1.0;
  normal = normalize(normal + (Tt * nxy.x + Bb * nxy.y) * sc);
${!wind && !rim ? /* glsl */ `  normal = normalize(normal + (viewMatrix * vec4(gSurfTilt, 0.0)).xyz);
  // (wet and glossy floors, puddles and what they mirror are applied with the lighting: gfx/lighting.ts)` : ''}
}`)
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vEmit < 0.0 ? vec3(1.0,0.53,0.20) * (-vEmit*uWindowLight) : vColor.rgb * gTA.rgb * (vEmit * uEmitBoost * uEmitMul);')
        .replace('#include <opaque_fragment>', /* glsl */ `${rim ? /* glsl */ `{
  float rimF = pow(1.0 - saturate(dot(normalize(vViewPosition), normal)), 3.0);
  outgoingLight += uRim.rgb * rimF * uRim.a * (0.35 + 0.65 * saturate(normal.y * 0.5 + 0.7));
  #if NUM_SUN_LIGHTS > 0
  {
    // the key light draws an edge down the side of the figure that faces it, against any background
    float keyF = pow(1.0 - saturate(dot(normalize(vViewPosition), normal)), 2.4) * smoothstep(-0.25, 0.75, dot(normal, sunLights[0].direction));
    outgoingLight += uKeyRim * keyF * (0.45 + 1.1 * diffuseColor.rgb);
  }
  #endif
  outgoingLight += diffuseColor.rgb * uCharFill * (0.6 + 0.4 * saturate(normal.y * 0.5 + 0.5));
}` : ''}
outgoingLight = mix(outgoingLight, uFlash.rgb, uFlash.a);
#include <opaque_fragment>`);
    };
  }
  override customProgramCacheKey() { return this.key; }
  /** Clone that shares the compiled program but owns flash/rim uniforms. */
  instance(): WorldMaterial {
    const m = new WorldMaterial({ wind: this.key.includes('w'), rim: this.key.includes('r'), side: this.side, transparent: this.transparent, opacity: this.opacity });
    m.rim.value.copy(this.rim.value);
    m.envMapIntensity = this.envMapIntensity;
    return m;
  }
}

let _world: WorldMaterial | null = null, _worldDouble: WorldMaterial | null = null, _foliage: WorldMaterial | null = null;
/** Shared static-world material. */
export function worldMat(): WorldMaterial { return (_world ??= new WorldMaterial()); }
export function worldMatDouble(): WorldMaterial { return (_worldDouble ??= new WorldMaterial({ side: THREE.DoubleSide })); }
export function foliageMat(): WorldMaterial { return (_foliage ??= new WorldMaterial({ wind: true })); }
