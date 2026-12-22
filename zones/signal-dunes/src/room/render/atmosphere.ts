// Shared atmosphere: one set of uniforms (sun, fog, ambient, wind, time, terrain shadow) that
// every material in the game reads, the GLSL that uses them, and the "moods" (time-of-day /
// weather palettes) the sky blends between.
//
// Built-in three materials get this through `atmo(material)`; custom ShaderMaterials include
// ATMO_PARS / call atmoFog() themselves.

import * as THREE from 'three';
import { damp, lerp } from '../core/math.ts';
import { AIR, look, oldLight, replaceChunk } from './air.ts';
import { SUN_PARS, SUN_UNIFORMS, directLightChunk, farLight } from './sunDepth.ts';
import { FIRE_LIGHT, HEARTH_PARS } from './firelight.ts';
import { WIND_DIR } from '../world/zone.ts';

export const U = {
  ...SUN_UNIFORMS,
  ...FIRE_LIGHT,
  uLeftHeel: {value:new THREE.Vector3(0,-999,0)},
  uLeftToe: {value:new THREE.Vector3(0,-999,0)},
  uRightHeel: {value:new THREE.Vector3(0,-999,0)},
  uRightToe: {value:new THREE.Vector3(0,-999,0)},
  uTime: { value: 0 },
  uSunDir: { value: new THREE.Vector3(-0.5, 0.3, -0.8).normalize() },
  uSunColor: { value: new THREE.Color(1, 0.8, 0.6) },
  /** Direct light intensity multiplier already folded into uSunColor; kept for shaders that want it. */
  uSkyZenith: { value: new THREE.Color(0.2, 0.3, 0.5) },
  uSkyHorizon: { value: new THREE.Color(0.9, 0.7, 0.5) },
  uFogColor: { value: new THREE.Color(0.85, 0.65, 0.45) },
  uFogSunColor: { value: new THREE.Color(1.0, 0.75, 0.45) },
  /** x density, y height falloff, z base Y, w max opacity */
  uFogParams: { value: new THREE.Vector4(0.0016, 0.012, -12, 0.97) },
  uAmbSky: { value: new THREE.Color(0.3, 0.35, 0.5) },
  uAmbGround: { value: new THREE.Color(0.4, 0.28, 0.18) },
  /** x,z direction, y strength 0..1 (gusts), w storm amount 0..1 */
  uWind: { value: new THREE.Vector4(WIND_DIR[0], 0.5, WIND_DIR[1], 0) },
  /** Terrain shadow map: R = shadow clearance (m above ground the shadow reaches; <0 lit), G = occluder distance. */
  uTShadow: { value: null as THREE.Texture | null },
  /** Baked terrain heights (R32F) and normal/crest map. */
  uHeightTex: { value: null as THREE.Texture | null },
  uNoiseTex: { value: null as THREE.Texture | null },
  /** Extra darkness for interiors (dungeon): 0 outdoors, 1 fully underground (kills sun + sky ambient). */
  uUnderground: { value: 0 },
  uExposure: { value: 1 },
};

const V1_FOG = /* glsl */ `// Exponential height fog integrated along the view ray, tinted toward the sun.
vec3 atmoFog(vec3 col, vec3 wp) {
  vec3 v = wp - cameraPosition;
  float d = length(v);
  vec3 dir = v / max(d, 1e-4);
  float fo = uFogParams.y;
  float dens = uFogParams.x * exp(-max(cameraPosition.y - uFogParams.z, -40.0) * fo);
  float t = fo * v.y;
  float integ = abs(t) > 1e-3 ? (1.0 - exp(-t)) / t : 1.0;
  float amt = 1.0 - exp(-dens * d * integ);
  amt = min(amt, uFogParams.w) * (1.0 - uUnderground);
  float sunAmt = max(dot(dir, uSunDir), 0.0);
  vec3 fc = mix(uFogColor, uFogSunColor, pow(sunAmt, 5.0) * 0.85 + pow(sunAmt, 48.0) * 0.5);
  // Underground: a short black-brown fog so caves swallow light.
  float ug = uUnderground * (1.0 - exp(-d * 0.022));
  col = mix(col, fc, amt);
  return mix(col, vec3(0.012, 0.009, 0.007), ug);
}

`;

/** GLSL declarations + helpers. Needs `cameraPosition` (three provides it). */
export const ATMO_PARS = /* glsl */ `
uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform vec3 uFogColor;
uniform vec3 uFogSunColor;
uniform vec4 uFogParams;
uniform vec3 uAmbSky;
uniform vec3 uAmbGround;
uniform vec4 uWind;
uniform sampler2D uTShadow;
uniform float uUnderground;
uniform vec3 uLeftHeel, uLeftToe, uRightHeel, uRightToe;

// Attach the narrow shadow to each tilted last. A heel lifts while its
// toe remains in contact during the roll of a step. All in world metres.
float soleOcclusion(vec3 point,vec3 heel,vec3 toe) {
  vec3 sole=toe-heel;
  float t=clamp(dot(point-heel,sole)/max(.00001,dot(sole,sole)),0.,1.);
  vec3 p=point-(heel+sole*t);
  float air=max(0.,abs(p.y)-.026);
  float radius=.078+.012*t+air*.64;
  return exp2(-dot(p.xz,p.xz)*1.27/(radius*radius)-air*16.);
}
float footsteps(vec3 point) {
  vec3 d=point-(uLeftHeel+uRightHeel+uLeftToe+uRightToe)*.25;
  if(dot(d,d)>2.56)return 1.;
  float k=exp2(-4.2*dot(d,d));
  float foot=max(soleOcclusion(point,uLeftHeel,uLeftToe),soleOcclusion(point,uRightHeel,uRightToe));
  return (1.-.38*k)*(1.-.82*foot);
}

${oldLight ? V1_FOG : AIR}
// Large-scale terrain shadow (dunes, mesas) from the baked shadow-clearance map.
// wp = world position, returns 1 lit .. 0 shadowed.
float terrainShadow(vec3 wp, float groundY) {
  vec2 uv = wp.xz / 500.0 + 0.5;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return 1.0;
  vec2 s = texture2D(uTShadow, uv).rg;
  float w = 0.55 + s.g * 0.025;
  return mix(smoothstep(s.r - w, s.r + w, wp.y - groundY), 1.0, uUnderground);
}

${SUN_PARS}
${HEARTH_PARS}
// Hemisphere ambient.
vec3 atmoAmbient(vec3 n) {
  float k = n.y * 0.5 + 0.5;
  return mix(uAmbGround, uAmbSky, k) * (1.0 - uUnderground * 0.94);
}
`;

// ---------------------------------------------------------------------------------------------
// Patch three's fog chunks so every built-in material with `fog: true` uses atmoFog().
// (scene.fog must be set to anything so USE_FOG is defined.)
// ---------------------------------------------------------------------------------------------

let chunksPatched = false;
export function patchShaderChunks() {
  if (chunksPatched) return;
  chunksPatched = true;
  THREE.ShaderChunk.fog_pars_vertex = /* glsl */ `
#ifdef USE_FOG
  varying vec3 vAtmoWorld;
#endif`;
  THREE.ShaderChunk.fog_vertex = /* glsl */ `
#ifdef USE_FOG
  {
    vec4 wpA = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      wpA = instanceMatrix * wpA;
    #endif
    vAtmoWorld = (modelMatrix * wpA).xyz;
  }
#endif`;
  THREE.ShaderChunk.fog_pars_fragment = /* glsl */ `
#ifdef USE_FOG
  varying vec3 vAtmoWorld;
  ${ATMO_PARS}
#endif`;
  THREE.ShaderChunk.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  gl_FragColor.rgb = atmoFog(gl_FragColor.rgb, vAtmoWorld);
#endif`;
}

export interface AtmoOpts {
  /** A walkable receiver such as a stair or a plank. */
  groundContact?: boolean;
  /** Receive the large-scale terrain shadow (default true). */
  terrainShadow?: boolean;
  /** Back-light rim strength (default 0.35). */
  rim?: number;
  /** Sway with the wind: amplitude in metres at local y = swayHeight. */
  sway?: number;
  swayHeight?: number;
}

/**
 * Share fog and optional wind sway with built-in materials. Lit surfaces
 * also receive terrain shadows, firelight and a backlit rim.
 */
export function atmo<T extends THREE.MeshStandardMaterial | THREE.MeshLambertMaterial | THREE.MeshPhongMaterial | THREE.MeshBasicMaterial>(mat: T, opts: AtmoOpts = {}): T {
  const useTS = opts.terrainShadow !== false;
  const rim = opts.rim ?? 0.35;
  const sway = opts.sway ?? 0;
  (mat as any).fog = true;
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    prev?.call(mat, shader, renderer);
    for (const k of Object.keys(U)) (shader.uniforms as any)[k] = (U as any)[k];
    if (sway > 0) {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nuniform float uTime;\nuniform vec4 uWind;`)
        .replace(
          '#include <begin_vertex>',
          /* glsl */ `#include <begin_vertex>
          {
            vec4 swp = vec4(position, 1.0);
            #ifdef USE_INSTANCING
              swp = instanceMatrix * swp;
            #endif
            swp = modelMatrix * swp;
            float sk = clamp(position.y / ${(opts.swayHeight ?? 4).toFixed(2)}, 0.0, 1.0);
            sk *= sk;
            float ph = uTime * 1.7 + swp.x * 0.21 + swp.z * 0.17;
            float g = (sin(ph) * 0.6 + sin(ph * 2.3 + 1.3) * 0.4) * (0.4 + uWind.y) + 0.6 * uWind.y;
            transformed.x += uWind.x * g * sk * ${sway.toFixed(3)};
            transformed.z += uWind.z * g * sk * ${sway.toFixed(3)};
          }`,
        );
    }
    // MeshBasicMaterial has no light loop or fragment normal. The
    // patched fog chunks above only need the shared uniforms.
    if ('isMeshBasicMaterial' in mat) return;
    // Directional visibility must be known before physically based light accumulation.
    if (useTS && farLight) {
      shader.fragmentShader = replaceChunk(shader.fragmentShader,'#include <lights_fragment_begin>',directLightChunk());
    }
    shader.fragmentShader = replaceChunk(shader.fragmentShader,
      '#include <opaque_fragment>',
      /* glsl */ `
      #ifdef USE_FOG
      {
        ${useTS && farLight ? 'float tsh = sdVisibility;' : useTS ? `
        float tsh = terrainShadow(vAtmoWorld, vAtmoWorld.y - 0.4);
        // Only the direct part should darken: approximate by scaling toward ambient.
        vec3 ambOnly = atmoAmbient(normalize((vec4(normal, 0.0) * viewMatrix).xyz)) * diffuseColor.rgb * 0.55;
        outgoingLight = mix(min(outgoingLight, ambOnly + outgoingLight * 0.32), outgoingLight, tsh);
        ` : 'float tsh = 1.0;'}
        outgoingLight += firelight(vAtmoWorld, normalize((vec4(normal,0.)*viewMatrix).xyz))
          * diffuseColor.rgb * .86;
        ${opts.groundContact ? 'outgoingLight *= footsteps(vAtmoWorld);' : ''}
        ${rim > 0 ? `
        vec3 vdir = normalize(cameraPosition - vAtmoWorld);
        vec3 wn = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
        float fres = pow(1.0 - max(dot(wn, vdir), 0.0), 4.0);
        float back = max(dot(-vdir, uSunDir) * 0.5 + 0.5, 0.0);
        outgoingLight += uSunColor * mix(vec3(0.35), diffuseColor.rgb * 2.2, 0.75) * fres * back * ${rim.toFixed(3)} * (0.13 + 0.87 * tsh) * (1.0 - uUnderground);
        ` : ''}
      }
      #endif
      #include <opaque_fragment>`,
    );
  };
  // Distinct cache key per option set so three does not share programs incorrectly.
  const key = `atmo:${useTS ? 1 : 0}:${rim}:${sway}:${opts.swayHeight ?? 4}:${opts.groundContact ? 1 : 0}`;
  const prevKey = mat.customProgramCacheKey?.bind(mat);
  mat.customProgramCacheKey = () => (prevKey ? prevKey() : '') + key;
  return mat;
}

// ---------------------------------------------------------------------------------------------
// Moods
// ---------------------------------------------------------------------------------------------

export interface Mood {
  /** Sun azimuth (radians, 0 = north (-z), positive toward west/left) and elevation. */
  sunAz: number;
  sunEl: number;
  sun: [number, number, number];
  sunIntensity: number;
  zenith: [number, number, number];
  horizon: [number, number, number];
  fog: [number, number, number];
  fogSun: [number, number, number];
  fogDensity: number;
  ambSky: [number, number, number];
  ambGround: [number, number, number];
  exposure: number;
  /** Post grade */
  saturation: number;
  contrast: number;
  tint: [number, number, number];
  bloom: number;
  stars: number;
  wind: number;
  storm: number;
}

const c = (hex: number): [number, number, number] => {
  const col = new THREE.Color(hex);
  return [col.r, col.g, col.b];
};

export const MOODS: Record<string, Mood> = {
  // Default: late golden afternoon. Sun low in the north-west, long dune shadows.
  golden: {
    sunAz: 0.9, sunEl: 0.3, sun: c(0xffe4c4), sunIntensity: 2.7,
    zenith: c(0x2b5fa4), horizon: c(0xf0dcc0), fog: c(0xdcc0a0), fogSun: c(0xffe2b0), fogDensity: 0.0006,
    ambSky: c(0x93a6c6), ambGround: c(0xb88352), exposure: 1.0,
    saturation: 1.0, contrast: 1.08, tint: [1.0, 0.985, 0.95], bloom: 0.9, stars: 0, wind: 0.45, storm: 0,
  },
  noon: {
    sunAz: 0.9, sunEl: 1.05, sun: c(0xfff1d8), sunIntensity: 3.6,
    zenith: c(0x2e6fc0), horizon: c(0xe6d2b0), fog: c(0xe2cfae), fogSun: c(0xfff0d0), fogDensity: 0.0011,
    ambSky: c(0x9db8dc), ambGround: c(0xc09a6a), exposure: 0.92,
    saturation: 0.98, contrast: 1.04, tint: [1.0, 1.0, 0.98], bloom: 0.8, stars: 0, wind: 0.35, storm: 0,
  },
  dusk: {
    sunAz: 0.5, sunEl: 0.09, sun: c(0xff8a4a), sunIntensity: 2.6,
    zenith: c(0x2b3f7a), horizon: c(0xf08a52), fog: c(0xd98a62), fogSun: c(0xffb070), fogDensity: 0.0017,
    ambSky: c(0x6f78b0), ambGround: c(0x8a5a48), exposure: 1.08,
    saturation: 1.08, contrast: 1.08, tint: [1.0, 0.96, 0.94], bloom: 1.1, stars: 0.25, wind: 0.5, storm: 0,
  },
  night: {
    sunAz: -0.7, sunEl: 0.55, sun: c(0x8fb0ff), sunIntensity: 0.75,
    zenith: c(0x070b1e), horizon: c(0x1c2a4a), fog: c(0x162036), fogSun: c(0x33466e), fogDensity: 0.0014,
    ambSky: c(0x27365c), ambGround: c(0x1a1c2a), exposure: 1.25,
    saturation: 0.9, contrast: 1.05, tint: [0.94, 0.98, 1.06], bloom: 1.2, stars: 1, wind: 0.3, storm: 0,
  },
  storm: {
    sunAz: 0.62, sunEl: 0.3, sun: c(0xffa868), sunIntensity: 1.3,
    zenith: c(0x6a4a34), horizon: c(0xb5794a), fog: c(0xb07a4c), fogSun: c(0xd89a5c), fogDensity: 0.0075,
    ambSky: c(0x8a6448), ambGround: c(0x7a5234), exposure: 0.95,
    saturation: 0.86, contrast: 1.02, tint: [1.02, 0.96, 0.9], bloom: 0.7, stars: 0, wind: 1, storm: 1,
  },
  // The Sleeper wakes: blood dusk, the sun behind the mountain.
  boss: {
    sunAz: -0.34, sunEl: 0.16, sun: c(0xff6a3a), sunIntensity: 2.9,
    zenith: c(0x2a1c3c), horizon: c(0xe0552c), fog: c(0xb8563a), fogSun: c(0xff8040), fogDensity: 0.0021,
    // the fight is fought looking into the sun, in the mountain's shadow: the fill has to carry the hero
    ambSky: c(0xa08fc8), ambGround: c(0xb06048), exposure: 1.05,
    saturation: 1.1, contrast: 1.08, tint: [1.03, 0.95, 0.93], bloom: 1.2, stars: 0.15, wind: 0.8, storm: 0.25,
  },
  dawn: {
    sunAz: -1.9, sunEl: 0.2, sun: c(0xffc9a8), sunIntensity: 2.8,
    zenith: c(0x4a78b4), horizon: c(0xf6cdb4), fog: c(0xe8c4b0), fogSun: c(0xffe0c0), fogDensity: 0.0015,
    ambSky: c(0x9ab0d4), ambGround: c(0xa88068), exposure: 1.0,
    saturation: 1.0, contrast: 1.04, tint: [1.0, 0.99, 1.0], bloom: 0.95, stars: 0.05, wind: 0.3, storm: 0,
  },
};

// In-scattered colour and incident sun are independent. The bright, clear lobe is
// reserved for rays looking into the sun. A cobalt sky fills the shadowed rock.
if (!oldLight) {
  function paint(key: string, density: number, zenith: number, horizon: number,
    air: number, lobe: number, fill: number, bounce: number) {
    const m = MOODS[key];
    m.fogDensity = density;
    m.zenith = c(zenith);
    m.horizon = c(horizon);
    m.fog = c(air);
    m.fogSun = c(lobe);
    m.ambSky = c(fill);
    m.ambGround = c(bounce);
  }
  paint('dawn',   .00048, 0x496995, 0xeebfa6, 0x9cb0cf, 0xffdfb4, 0x90a9d6, 0x9b735c);
  MOODS.dawn.sunAz = -2.095;
  MOODS.dawn.sunEl = .245;
  MOODS.dawn.sunIntensity = 3.09;
  MOODS.dawn.saturation = .94;
  paint('golden', .00053, 0x2d578c, 0xeddacf, 0x8fb2d3, 0xffe6af, 0x88a7d7, 0xab7c52);
  paint('noon',   .00071, 0x104181, 0xb5d3e6, 0x8bb3d6, 0xfff7de, 0x96bde8, 0xc79e71);
  paint('dusk',   .00113, 0x221d52, 0xde836f, 0x877fac, 0xffad62, 0x6c7db9, 0x884841);
  paint('night',  .00123, 0x040619, 0x26345c, 0x192649, 0x496497, 0x475984, 0x303248);
  MOODS.night.sunIntensity = .59;
  paint('storm',  .01000, 0x203d66, 0xc78f59, 0x734734, 0xffc978, 0x89716a, 0x7a4d31);
  paint('boss',   .00136, 0x221834, 0xdf5830, 0x905362, 0xff7c39, 0x9688be, 0x914b41);
  U.uFogParams.value.set(.00053, 1/46, 4, .86);
  // Each comparison changes the source of light.
  for (const m of Object.values(MOODS)) {
    const y = .3*m.sun[0] + .5*m.sun[1] + .2*m.sun[2];
    const fade = m.stars > .95 ? .04 : m.storm > .1 ? .18 : look === 'silver' ? .57 : look === 'ochre' ? .18 : .35;
    for (let i = 0; i < 3; i++) m.sun[i] = lerp(m.sun[i],y,fade);
    if (look === 'ochre') {
      m.fogDensity *= 1.55;
      m.ambGround[0] *= 1.3;
      m.ambSky[2] *= .8;
    } else if (look === 'silver') {
      m.fogDensity *= .64;
      m.ambSky[2] *= 1.24;
      m.ambGround[0] *= .68;
    }
  }
}

/** Live, blended mood. Sky and post read from this. */
export const mood: Mood = structuredClone(MOODS.golden);
let target: Mood = MOODS.golden;
let targetName = 'golden';
let blendSpeed = 0.5;

export function setMood(name: string, seconds = 6) {
  const m = MOODS[name];
  if (!m) return;
  target = m;
  targetName = name;
  blendSpeed = seconds <= 0 ? 1e6 : 3 / seconds;
}
export const currentMoodName = () => targetName;

const lerp3 = (a: [number, number, number], b: [number, number, number], k: number) => {
  a[0] = lerp(a[0], b[0], k);
  a[1] = lerp(a[1], b[1], k);
  a[2] = lerp(a[2], b[2], k);
};

export function updateAtmosphere(dt: number, time: number) {
  const k = blendSpeed >= 1e6 ? 1 : 1 - Math.exp(-blendSpeed * dt);
  const m = mood;
  const t = target;
  // Angles take the short way round.
  let dAz = t.sunAz - m.sunAz;
  while (dAz > Math.PI) dAz -= Math.PI * 2;
  while (dAz < -Math.PI) dAz += Math.PI * 2;
  m.sunAz += dAz * k;
  m.sunEl = lerp(m.sunEl, t.sunEl, k);
  lerp3(m.sun, t.sun, k);
  m.sunIntensity = lerp(m.sunIntensity, t.sunIntensity, k);
  lerp3(m.zenith, t.zenith, k);
  lerp3(m.horizon, t.horizon, k);
  lerp3(m.fog, t.fog, k);
  lerp3(m.fogSun, t.fogSun, k);
  m.fogDensity = lerp(m.fogDensity, t.fogDensity, k);
  lerp3(m.ambSky, t.ambSky, k);
  lerp3(m.ambGround, t.ambGround, k);
  m.exposure = lerp(m.exposure, t.exposure, k);
  m.saturation = lerp(m.saturation, t.saturation, k);
  m.contrast = lerp(m.contrast, t.contrast, k);
  lerp3(m.tint, t.tint, k);
  m.bloom = lerp(m.bloom, t.bloom, k);
  m.stars = lerp(m.stars, t.stars, k);
  m.wind = lerp(m.wind, t.wind, k);
  m.storm = lerp(m.storm, t.storm, k);

  U.uTime.value = time;
  const ce = Math.cos(m.sunEl);
  U.uSunDir.value.set(-Math.sin(m.sunAz) * ce, Math.sin(m.sunEl), -Math.cos(m.sunAz) * ce).normalize();
  U.uSunColor.value.setRGB(m.sun[0] * m.sunIntensity, m.sun[1] * m.sunIntensity, m.sun[2] * m.sunIntensity);
  U.uSkyZenith.value.setRGB(m.zenith[0], m.zenith[1], m.zenith[2]);
  U.uSkyHorizon.value.setRGB(m.horizon[0], m.horizon[1], m.horizon[2]);
  U.uFogColor.value.setRGB(m.fog[0], m.fog[1], m.fog[2]);
  U.uFogSunColor.value.setRGB(m.fogSun[0], m.fogSun[1], m.fogSun[2]);
  U.uFogParams.value.x = m.fogDensity;
  U.uAmbSky.value.setRGB(m.ambSky[0], m.ambSky[1], m.ambSky[2]);
  U.uAmbGround.value.setRGB(m.ambGround[0], m.ambGround[1], m.ambGround[2]);
  // Gusts
  const gust = 0.5 + 0.5 * Math.sin(time * 0.23) * Math.sin(time * 0.071 + 1.3);
  U.uWind.value.y = damp(U.uWind.value.y, m.wind * (0.65 + 0.5 * gust), 2, dt);
  U.uWind.value.w = m.storm;
  U.uExposure.value = m.exposure;
}
