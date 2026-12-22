// One shared look for every surface in the game.
//
// All materials are ShaderMaterials built from the GLSL library below, and all
// of them reference the same uniform objects (G), so light, haze, cloud
// shadows, wind and wetness can never drift apart between terrain, grass,
// trees, props and characters. This is what makes the frame read as one
// painting instead of a collage of assets.

import * as THREE from 'three';
import { WIND_GLSL } from '../core/wind.ts';
import { HAND_FRAG, HAND_LIGHT_CALL, HAND_LIGHT_FN } from './hand.ts';
import { LIGHT_GLSL } from './light.ts';

export const G = {
  uTime: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0.4, 0.5, 0.75).normalize() },
  uSunColor: { value: new THREE.Color(1.9, 1.55, 1.1) },
  uAmbSky: { value: new THREE.Color(0.42, 0.52, 0.85) },
  uAmbGround: { value: new THREE.Color(0.3, 0.32, 0.36) },
  /** The light's look dials (src/gfx/light.ts): x the fill's gain, y the bounce's, z the rim's, w the highlight's. */
  uLightK: { value: new THREE.Vector4(1, 1, 1, 1) },
  /** 0 on the phone tier, 1 on the desktop's (engine.ts): a material cuts its dearest detail by it (light.ts). */
  uDetail: { value: 1 },
  uFogColor: { value: new THREE.Color(0.62, 0.76, 0.92) },
  uFogSun: { value: new THREE.Color(1.0, 0.86, 0.66) },
  /** x density, y height falloff, z base height, w max opacity */
  uFog: { value: new THREE.Vector4(0.0011, 0.012, -10, 0.96) },
  uCamPos: { value: new THREE.Vector3() },
  /** The rider's chest (xyz) and how strongly foliage between it and the camera is cut away (w). */
  uFocus: { value: new THREE.Vector4(0, -999, 0, 0) },
  /** 0..1: bodies pressed against the third-person camera dissolve (off in first person and in staged shots). */
  uNearFade: { value: 0 },
  /** 0..1: the rider is in among trees, so low boughs near the camera part (see PRUNE in materials). */
  uPrune: { value: 0 },
  uNoiseTex: { value: null as THREE.Texture | null },
  /** The brush's dabs (src/gfx/hand.ts makeDabTexture). */
  uDabTex: { value: null as THREE.Texture | null },
  /** The river's stones (src/world/ground-paint.ts makeStoneTexture). */
  uStoneTex: { value: null as THREE.Texture | null },
  /** The standing trees' shadows on the ground past the shadow map's reach (flora.ts): r is 1 in shade. */
  uTreeShadeTex: { value: null as THREE.Texture | null },
  // 1 where the ground reads the far tier of the trees' shadows (the high tiers), 0 where it does not (engine.ts)
  uFarShade: { value: 1 },
  /** The pressed grass (src/world/press.ts): r, g the way the thing that pressed it went, b how far it is pressed. */
  uPressTex: { value: null as THREE.Texture | null },
  /** xy the lens (the middle of the map's window, x and z), z one over the map's width in metres, w half the window. */
  uPress: { value: new THREE.Vector4(0, 0, 1 / 96, 46) },
  uCloudTex: { value: null as THREE.Texture | null },
  /** xy scroll offset, z coverage 0..1, w shadow strength */
  uCloud: { value: new THREE.Vector4(0, 0, 0.5, 0.5) },
  uShadowMap: { value: null as THREE.Texture | null },
  uShadowMatrix: { value: new THREE.Matrix4() },
  /** x texel size, y fade start (m), z fade end (m), w bias */
  uShadowParams: { value: new THREE.Vector4(1 / 2048, 55, 70, 0.0016) },
  /** The one wind (src/core/wind.ts): xy direction (unit), z base strength m/s, w gust gain. The weather writes it each frame. */
  uWind: { value: new THREE.Vector4(1, 0, 2.5, 0.8) },
  /** The wind's clock, s (the weather's). */
  uWindT: { value: 0 },
  /** x rain wetness 0..1, y lightning flash 0..1, z night 0..1, w storm darkness 0..1 */
  uWeather: { value: new THREE.Vector4(0, 0, 0, 0) },
  uHeightTex: { value: null as THREE.Texture | null },
  uMask1: { value: null as THREE.Texture | null },
  uMask2: { value: null as THREE.Texture | null },
  uMask3: { value: null as THREE.Texture | null },
  /** x grid min (m), y 1/extent, z height grid size (texels), w cell size */
  uWorld: { value: new THREE.Vector4(-310, 1 / 620, 311, 2) },
  /**
   * Up to 8 things that push grass aside: xyz position, w radius (negative: a beast's, which lays it flat). (Six
   * until Gate 4, B6's second rerun: the rider, his horse and a pack of six wolves are eight. The grass's shader
   * reads them all for every blade, src/world/grass.ts.)
   */
  uPushers: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) },
  /** The four flames nearest the camera: xyz where, w how strong (0 = out). They warm what stands round them. */
  uFires: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
  /** Local storm cell: xz centre, z radius, w intensity. Darkens what it covers. */
  uStorm: { value: new THREE.Vector4(0, 0, 150, 0) },
  /** A storm standing off (src/core/storm-front.ts): xz its middle, z the reach of its shade (m), w how far built. */
  uFrontShade: { value: new THREE.Vector4(0, 0, 200, 0) },
};

export type GlobalUniforms = typeof G;

/** Uniform block to spread into a material (shares value objects with G). */
export function globalUniforms(): Record<string, THREE.IUniform> {
  return G as unknown as Record<string, THREE.IUniform>;
}

// ---------------------------------------------------------------- GLSL

export const GLSL_COMMON = /* glsl */ `
precision highp float;
uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbSky;
uniform vec3 uAmbGround;
uniform vec3 uFogColor;
uniform vec3 uFogSun;
uniform vec4 uFog;
uniform vec3 uCamPos;
uniform vec4 uFocus;
uniform float uPrune;
uniform float uNearFade;
uniform sampler2D uNoiseTex;
uniform sampler2D uCloudTex;
uniform vec4 uCloud;
uniform vec4 uWeather;
uniform vec4 uWorld;
uniform vec4 uStorm;
uniform vec4 uFrontShade;
uniform vec4 uFires[4];

#define saturate(x) clamp(x, 0.0, 1.0)
vec3 srgb(vec3 c) { return c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878); }
vec3 hex(float r, float g, float b) { return srgb(vec3(r, g, b) / 255.0); }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }

// world xz -> uv of the zone maps (height, masks)
vec2 worldUv(vec2 xz) { return (xz - uWorld.x) * uWorld.y; }

// Cloud coverage above a ground point: shared by the sky and by cloud shadows,
// so the shadow you ride through belongs to a cloud you can look up at.
// The bar the field must clear to be cloud. The weather's cover (uCloud.z, 0.4 on a clear day to 0.97 in a storm) is
// turned so that a clear day is a third of the sky in separate masses with blue between, not half of it in streaks.
float cloudThreshold() { return 1.0 - (0.12 + (uCloud.z - 0.3) * 0.95); }
float cloudField(vec2 p) {
  vec2 uv = p * 0.00042 + uCloud.xy;
  float d = texture2D(uCloudTex, uv).r;
  float th = cloudThreshold();
  return smoothstep(th - 0.04, th + 0.2, d);
}
float cloudShadow(vec3 wp) {
  // slide along the sun ray up to the cloud deck
  vec2 p = wp.xz + uSunDir.xz * ((420.0 - wp.y) / max(uSunDir.y, 0.25));
  float c = cloudField(p);
  // the storm cell throws a hard, heavy shadow
  float sd = length(wp.xz - uStorm.xy) / uStorm.z;
  float storm = uStorm.w * (1.0 - smoothstep(0.75, 1.15, sd));
  // a storm standing off shades the land its shelf covers: deep under it, thinning out to the edge of its reach
  // (Gate 4, B10: the sky went slate and the ground under it stayed in full sun)
  float front = uFrontShade.w * (1.0 - smoothstep(0.45, 1.1, length(wp.xz - uFrontShade.xy) / uFrontShade.z));
  return (1.0 - c * uCloud.w) * (1.0 - storm * 0.78) * (1.0 - front * 0.8);
}

// The one wind: gust fronts rolling downwind across the valley, the same
// function the processor reads (src/core/wind.ts).
${WIND_GLSL}
// Firelight: warm pools round the nearest flames, the one warm thing in a blue night.
vec3 fireLight(vec3 wp, vec3 N, float wrap) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    // (a negative w is a cold light: a ghost's horse of the Host, Gate 4 B9, so the ground he stands on takes his glow)
    float w = abs(uFires[i].w);
    if (w < 0.001) continue;
    vec3 tint = uFires[i].w > 0.0 ? vec3(1.9, 0.82, 0.3) : vec3(0.42, 0.78, 1.3);
    vec3 L = uFires[i].xyz - wp;
    float d2 = dot(L, L);
    float d = sqrt(d2);
    // (a cold light is a ghost's glow, held to a pool round his hooves, since the night's own light on the grass is
    // so little that a trace of it lit the meadow 6 m off; a flame's reaches the next tents)
    bool cold = uFires[i].w < 0.0;
    float fall = w / (1.0 + d2 * (cold ? 0.6 : 0.09)) * (cold ? 1.0 - smoothstep(1.4, 3.6, d) : 1.0 - smoothstep(14.0, 24.0, d));
    // (Gate 4, B9: by a fire at night a horse and rider were lit like a lamp was on them, on ground that stayed
    // dark.) The fire's light is held near it, so a body at three metres is not white hot, and the ground at its
    // foot takes it as a pool: what faces up, below the flame, is lit as rough ground is, not by its angle alone
    fall = fall / (1.0 + fall * 1.2);
    float nl = dot(N, L / max(d, 0.01));
    float pool = 0.62 * saturate(N.y) * (1.0 - smoothstep(0.0, 1.2, wp.y - uFires[i].y));
    sum += tint * fall * mix(max(max(nl, 0.0) * 0.8 + 0.2, pool), 1.0, wrap * 0.7);
  }
  return sum;
}

// Sky-blue aerial perspective. Thicker low in the valleys, warmer toward the sun.
vec3 applyHaze(vec3 col, vec3 wp) {
  vec3 v = wp - uCamPos;
  float d = length(v);
  float hAvg = (wp.y + uCamPos.y) * 0.5;
  float thick = exp(-max(hAvg - uFog.z, 0.0) * uFog.y);
  // the air near the eye is clear (the graphics bible, 3.2): the path counts for little over its first hundred
  // metres and for nearly all of itself past a kilometre, so the meadow across the river keeps its own colour and
  // the ranges still stand back
  float f = 1.0 - exp(-(d * d / (d + 140.0)) * uFog.x * mix(0.3, 1.0, thick));
  float ff = saturate(f) * uFog.w;
  float sunAmt = pow(saturate(dot(v / max(d, 1e-3), uSunDir)), 5.0);
  // thin air scatters blue: over a short path the airlight is the fog's colour turned blue and darker, and it pales
  // to the fog's own colour as the path thickens, so each ridge is bluer than the one before it and only the last
  // is the horizon's colour (which is what the sky's own band is, sky.ts: the far land still welds to it)
  vec3 fc = mix(uFogColor * mix(vec3(0.7, 0.84, 1.02), vec3(1.0), smoothstep(0.0, 0.8, ff)), uFogSun, sunAmt * 0.75);
  return mix(col, fc, ff);
}
`;

export const GLSL_SHADOW = /* glsl */ `
uniform highp sampler2DShadow uShadowMap;
uniform mat4 uShadowMatrix;
uniform vec4 uShadowParams;
// Brushed shadow: 4 hardware-PCF taps on a rotated disc, the edge broken up by
// paint noise so cast shadows look laid down with a loaded brush.
float sunShadow(vec3 wp, float ndl) {
  vec4 sc = uShadowMatrix * vec4(wp, 1.0);
  vec3 p = sc.xyz / sc.w;
  float dist = length(wp.xz - uCamPos.xz);
  float fade = smoothstep(uShadowParams.y, uShadowParams.z, dist);
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0 || p.z > 1.0) return 1.0;
  float bias = uShadowParams.w * (1.0 + 2.5 * (1.0 - saturate(ndl)));
  float n = texture2D(uNoiseTex, wp.xz * 0.11).a * 6.2831;
  vec2 r = vec2(cos(n), sin(n)) * uShadowParams.x * 1.6;
  float s = 0.0;
  s += texture(uShadowMap, vec3(p.xy + r, p.z - bias));
  s += texture(uShadowMap, vec3(p.xy - r, p.z - bias));
  s += texture(uShadowMap, vec3(p.xy + vec2(-r.y, r.x), p.z - bias));
  s += texture(uShadowMap, vec3(p.xy - vec2(-r.y, r.x), p.z - bias));
  return mix(s * 0.25, 1.0, fade);
}
`;

// The light every material shares (src/gfx/light.ts: a `Surface` and `lightSurface`), with the hand's helpers before
// it and the older `Paint` interface after it. Fragment shaders only.
export const GLSL_LIGHT = /* glsl */ `${HAND_FRAG}
${LIGHT_GLSL}
// The older interface, for materials not yet moved to Surface: the same light through fewer terms.
struct Paint {
  vec3 albedo;
  vec3 N;
  float shadow;   // cast shadow * cloud shadow (0 dark .. 1 lit)
  float ao;       // 0..1
  float wrap;     // 0 hard form .. 1 fully wrapped (foliage, grass)
  float sheen;    // rim/sheen amount
  float gloss;    // wet/specular amount
};
/** Moonlight on the edge of a body, so a figure reads against a dark hillside at night (bodies only). */
vec3 moonRim(vec3 albedo, vec3 N, vec3 wp) {
  vec3 V = normalize(uCamPos - wp);
  float rim = pow(1.0 - saturate(dot(N, V)), 2.4);
  float up = N.y * 0.5 + 0.5;
  return (albedo * 0.7 + 0.1) * vec3(0.4, 0.54, 0.95) * (rim * 0.6 + up * 0.07) * uWeather.z;
}${HAND_LIGHT_FN}
vec3 paintLight(Paint s, vec3 wp) {${HAND_LIGHT_CALL}
  Surface q = surface(s.albedo, s.N);
  q.rough = mix(0.9, 0.3, saturate(s.gloss));
  q.wrap = s.wrap;
  q.sheen = s.sheen;
  q.ao = mix(0.55, 1.0, s.ao);   // (the older occlusion was this soft)
  q.shadow = s.shadow;
  return lightSurface(q, wp);
}
`;

/** Vertex helpers: bilinear height fetch from the R32F height texture. */
export const GLSL_HEIGHT = /* glsl */ `
uniform highp sampler2D uHeightTex;
float terrainHeight(vec2 xz) {
  vec2 f = (xz - uWorld.x) / uWorld.w;
  f = clamp(f, vec2(0.0), vec2(uWorld.z - 1.001));
  ivec2 i = ivec2(floor(f));
  vec2 t = f - vec2(i);
  float h00 = texelFetch(uHeightTex, i, 0).r;
  float h10 = texelFetch(uHeightTex, i + ivec2(1, 0), 0).r;
  float h01 = texelFetch(uHeightTex, i + ivec2(0, 1), 0).r;
  float h11 = texelFetch(uHeightTex, i + ivec2(1, 1), 0).r;
  return mix(mix(h00, h10, t.x), mix(h01, h11, t.x), t.y);
}
`;

/** Ground palette shared by the terrain and the grass that grows out of it. */
export const GLSL_GROUND = /* glsl */ `
uniform sampler2D uMask1; // r dirt, g gravel, b rock, a snow
uniform sampler2D uMask2; // r tall grass, g flowers, b forest floor, a wet
uniform sampler2D uMask3; // r alpine, g hue, b mound turf, a grass cover

// The colour of living grass at a point, before lighting.
vec3 grassColor(vec2 xz, vec4 m2, vec4 m3, float n) {
  vec3 meadow = mix(hex(66., 126., 44.), hex(118., 164., 56.), n);
  // big slow hue drifts so no two hillsides are the same green
  meadow = mix(meadow, hex(96., 160., 74.), smoothstep(0.35, 0.75, m3.g) * 0.55);
  vec3 tall = mix(hex(112., 138., 50.), hex(178., 172., 70.), n);
  vec3 alpine = mix(hex(66., 142., 84.), hex(120., 178., 92.), n);
  vec3 turf = mix(hex(128., 140., 66.), hex(172., 166., 88.), n);
  vec3 floorC = mix(hex(38., 74., 44.), hex(60., 98., 52.), n);
  vec3 lush = mix(hex(52., 128., 52.), hex(92., 168., 60.), n);
  vec3 c = meadow;
  c = mix(c, alpine, m3.r * 0.85);
  c = mix(c, lush, m2.a * 0.7);
  c = mix(c, turf, m3.b * 0.8);
  c = mix(c, tall, m2.r);
  c = mix(c, floorC, m2.b * 0.85);
  return c;
}
`;

export const VERT_STD_PARS = /* glsl */ `
varying vec3 vWorld;
varying vec3 vNormal;
`;

/** Depth-only material for the sun shadow pass (static + instanced). */
export function makeDepthMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      void main() {
        vec4 p = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          p = instanceMatrix * p;
        #endif
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * p;
      }`,
    fragmentShader: /* glsl */ `void main() { gl_FragColor = vec4(1.0); }`,
    side: THREE.DoubleSide,
    colorWrite: false,
  });
}
