// Toon shading for everything solid: banded sun, coloured shadows, a rim of light,
// aerial haze, and a physically-shaped water volume (things under the sea tint and fade
// with the length of water you look through; caustics dance on what the sun reaches).

import * as THREE from 'three';
import { SCREEN_DOOR, SCREEN_DOOR_CUT, SCREEN_DOOR_PARS, SCREEN_DOOR_VEIL } from './screenDoor.ts';
import { CEIL, TRENCH } from '../world/layout.ts';
import { inkGround } from './ink.ts';
import { LOOK_NEW, lk, MARK_GLOW, LAMP_PARS, LAMP_READ, GLOW_BOUND, GLOW_PAINT, CEL_RAMP, CEL_FILL, CEL_SUM, CEL_RIM, HAZE_PARS, CAUSTIC_NET, LEAF_PARS, LEAF_NORMAL, WIND_PARS, windGlsl, CHAR_LIFT, HAZE_PICK, DEEP_AIR, DEEP_NET, DEEP_SIDE, DEEP_CAUSTIC, DEEP_CAUSTIC_PARS, SEA_NET, DEEP_UNDER, FAR_BODY } from './look.ts';
import { LANTERN_AIR, LANTERN_PARS, LANTERN_WARM } from './deep/lanternGlsl.ts';
import { CEL_SHADOW_PARS, SHADE_FLOOR_ADD } from './shade.ts';
import { pageTier } from './tier.ts';
import { noiseTex } from './noiseTex.ts';
import { causticTex } from './causticTex.ts';
import { LAMP_N, LAMP_SPAN, LAMP_Y0, LAMP_YSPAN } from './lampMap.ts';
import { TILES_ON, TILE_U, TILES_PARS, TILES_FRAG, TILES_VERT, TILES_VERT_PARS } from './tiles.ts';

/** Uniforms shared by every material. Mutate `.value`; never replace the objects. */
export const U = {
  uTime: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.4).normalize() },
  uSunColor: { value: new THREE.Color(1.0, 0.95, 0.85) },
  uAmbSky: { value: new THREE.Color(0.42, 0.55, 0.9) },
  uAmbGround: { value: new THREE.Color(0.55, 0.45, 0.4) },
  /** the violet that shade does not go under, whatever the thing's own colour (shade.ts) */
  uShadeFloor: { value: new THREE.Color(0.03, 0.02, 0.055) },
  uRimColor: { value: new THREE.Color(1.0, 0.95, 0.8) },
  uFogColor: { value: new THREE.Color(0.7, 0.85, 0.95) },
  uFogSun: { value: new THREE.Color(1.0, 0.85, 0.65) },
  uFogDensity: { value: 0.0016 },
  uSeaLevel: { value: 0 },
  uWaterShallow: { value: new THREE.Color(0.1, 0.62, 0.66) },
  uWaterDeep: { value: new THREE.Color(0.02, 0.1, 0.3) },
  uWaterDensity: { value: 0.03 },
  /** 1 when the camera is inside the trench/flood column (water continues below the ceiling) */
  uCamDeepWater: { value: 0 },
  uCaustics: { value: 1 },
  uNight: { value: 0 },
  /** light the player carries: xyz + radius */
  uLampPos: { value: new THREE.Vector4(0, -9999, 0, 1) },
  uLampColor: { value: new THREE.Color(0, 0, 0) },
  /** shadow strength 0..1 (fades out in the Dry Deep) */
  uShadowK: { value: 1 },
  /** §2.8: the baked lamp map (lampMap.ts), and how much of it shows on the surface (night) */
  uLampMap: { value: null as THREE.Texture | null },
  uLampK: { value: 1 },
  /** the shared tiling noise (noiseTex.ts): ground paint, foliage tone */
  uNoiseTex: { value: (LOOK_NEW ? noiseTex() : null) as THREE.Texture | null },
  /** §6.6 the baked net of light (causticTex.ts): the Deep's floor and the sea bed read it */
  uCausticTex: { value: (LOOK_NEW ? causticTex() : null) as THREE.Texture | null },
  /** §2.6c: the warm fill figures take in the dark (sky.ts sets it; look.ts CHAR_LIFT reads it) */
  uCharLift: { value: new THREE.Color(0, 0, 0) },
  /** the Deep's three great lanterns: x, z and how far lit, 0..1 (deep/lanternSky.ts sets it; look.ts LANTERN_* read it) */
  uLanterns: { value: Array.from({ length: 3 }, () => new THREE.Vector3(0, 0, 0)) },
  /** §6.4: where grass lies down: the hero and the foes near him, each x, z, radius, y (actors.ts fills it) */
  uTread: { value: Array.from({ length: 6 }, () => new THREE.Vector4(1e6, 1e6, 0.001, 0)) },
};

export const TOON_PARS = /* glsl */ `
uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbSky;
uniform vec3 uAmbGround;
uniform vec3 uRimColor;
uniform vec3 uShadeFloor;
uniform vec3 uFogColor;
uniform vec3 uFogSun;
uniform float uFogDensity;
uniform float uSeaLevel;
uniform vec3 uWaterShallow;
uniform vec3 uWaterDeep;
uniform float uWaterDensity;
uniform float uCamDeepWater;
uniform float uCaustics;
uniform float uNight;
uniform vec4 uLampPos;
uniform vec3 uLampColor;
uniform float uShadowK;
${LANTERN_PARS}
const float CEIL_Y = ${CEIL.toFixed(1)};

float caustic(vec2 p, float t) {
  vec2 q = p;
  q += 0.9 * vec2(sin(q.y * 0.9 + t * 0.9), cos(q.x * 0.8 - t * 0.7));
  q += 0.5 * vec2(sin(q.y * 2.1 - t * 1.3), cos(q.x * 1.9 + t * 1.1));
  float a = abs(sin(q.x * 1.2)) * abs(sin(q.y * 1.2));
  float b = abs(sin((q.x + q.y) * 0.85 + t * 0.4)) * abs(sin((q.x - q.y) * 0.85));
  float c = 1.0 - min(a, b);
  return pow(c, 7.0);
}

float inTrench(vec2 xz) {
  vec2 e = (xz - vec2(${TRENCH.x.toFixed(1)}, ${TRENCH.z.toFixed(1)})) / vec2(${(TRENCH.rx - 2).toFixed(1)}, ${(TRENCH.rz - 2).toFixed(1)});
  return step(dot(e, e), 1.0);
}

/** Length of the camera->point segment that lies in the sea, and the mid height of that stretch. */
vec2 waterPath(vec3 ro, vec3 p) {
  vec3 rd = p - ro;
  float L = length(rd);
  rd /= max(L, 1e-4);
  float top = uSeaLevel;
  float bot = mix(CEIL_Y, -260.0, max(uCamDeepWater, inTrench(p.xz)));
  float t0 = 0.0, t1 = L;
  if (abs(rd.y) > 1e-4) {
    float ta = (top - ro.y) / rd.y, tb = (bot - ro.y) / rd.y;
    t0 = max(t0, min(ta, tb));
    t1 = min(t1, max(ta, tb));
  } else if (ro.y > top || ro.y < bot) {
    t1 = t0;
  }
  float len = max(0.0, t1 - t0);
  float midY = ro.y + rd.y * (t0 + t1) * 0.5;
  return vec2(len, midY);
}

/** The height whose colour the water has, for a lens in the sea looking L metres along a line that climbs up a metre:
 *  the middle of what is SEEN of it, for the near water hides the far. (By the middle of the stretch itself, a wall at 60 m
 *  and open water beside it were two flat blues with a ruled edge between, and far kelp stood on them as black hairs.) */
float seenMid(float y, float up, float L, float dens) {
  float k = max(L * dens, 1e-3), e = exp(-k);
  return y + up * (k < 0.02 ? L * 0.5 : (1.0 / dens - L * e / (1.0 - e)));
}

vec3 waterTint(float midY) {
  return mix(uWaterShallow, uWaterDeep, clamp((uSeaLevel - midY) / 55.0, 0.0, 1.0));
}

${lk(HAZE_PARS)}
/** Haze + water volume applied to a lit colour at a world position; glow is light the thing gives off itself, which carries much further. */
vec3 applyAtmosphereGlow(vec3 col, vec3 glow, vec3 wpos) {
  vec3 toP = wpos - cameraPosition;
  float dist = length(toP);
  vec2 wp = waterPath(cameraPosition, wpos);
  // the abyss: far below the sun the water is clearer and darker, so the lights of what lives there carry
  float abyss = clamp((uSeaLevel - wp.y - 95.0) / 90.0, 0.0, 1.0);
  float dens = uWaterDensity * mix(1.0, 0.5, abyss);
  // water: absorb, then scatter toward the tint of that depth
  float wf = 1.0 - exp(-wp.x * dens);
  float tintY = cameraPosition.y < uSeaLevel && (cameraPosition.y > CEIL_Y || uCamDeepWater > 0.5) ? seenMid(cameraPosition.y, toP.y / max(dist, 1e-4), wp.x, dens) : wp.y;
  vec3 wcol = mix(waterTint(tintY), vec3(0.018, 0.035, 0.17), abyss) * (0.35 + 0.65 * (1.0 - uNight * 0.75));
  col = mix(col, wcol, wf);
  // air haze over the remaining distance, warmer toward the sun
  float airDist = max(0.0, dist - wp.x);
  ${HAZE_PICK}
  float sunAmt = pow(max(dot(toP / max(dist, 1e-4), uSunDir), 0.0), 6.0);
  vec3 fogC = mix(uFogColor, uFogSun, sunAmt * 0.6);${DEEP_AIR}${LANTERN_AIR}${FAR_BODY}
  col = mix(col, fogC, hf * (1.0 - wf));
  return col + glow * exp(-wp.x * dens * 0.3 - airDist * uFogDensity * 0.45);
}
vec3 applyAtmosphere(vec3 col, vec3 wpos) { return applyAtmosphereGlow(col, vec3(0.0), wpos); }
${LAMP_PARS(CEIL, LAMP_SPAN, LAMP_N, LAMP_Y0.upper, LAMP_Y0.lower, LAMP_YSPAN)}${DEEP_CAUSTIC_PARS}`;

const TOON_LIGHT = /* glsl */ `
  // vertex colours above 1 are emissive
  vec3 tEm = max(diffuseColor.rgb - 1.0, 0.0);
  diffuseColor.rgb = min(diffuseColor.rgb, vec3(1.0));
  vec3 tN = normalize(normal);
  vec3 tNw = normalize((vec4(tN, 0.0) * viewMatrix).xyz);
  vec3 tV = normalize(cameraPosition - vWPos);
  float tNdl = dot(tNw, uSunDir);
  float tShadow = mix(1.0, ${lk('celShadow()', 'smoothstep(0.3, 0.7, getShadowMask())')}, uShadowK);
  // the toon ramp${CEL_RAMP}
  // depth below the sea surface: sunlight thins and blues, caustics play
  float tUnder = 0.0;
  float tDepth = uSeaLevel - vWPos.y;
  #ifndef TOON_NO_WATER
    float inSea = step(0.0, tDepth) * step(mix(CEIL_Y, -260.0, inTrench(vWPos.xz)), vWPos.y);
    tUnder = inSea;
    float tC = caustic(vWPos.xz * 0.42 + vWPos.y * 0.13, uTime * 1.1);${lk(CAUSTIC_NET)}${SEA_NET}
    float cFade = inSea * smoothstep(0.0, 1.5, tDepth) * (1.0 - smoothstep(18.0, 50.0, tDepth));
    // under the ceiling: the whole Dry Deep is lit by light falling through the water
    float deepAir = step(vWPos.y, CEIL_Y - 0.5) * (1.0 - inTrench(vWPos.xz));
    float cDeep = caustic(vWPos.xz * 0.16, uTime * 0.6) * deepAir;${DEEP_NET}
    tLit += (tC * cFade * 0.85 + cDeep * 0.5) * uCaustics * max(tNw.y, 0.0) * tShadow;
  #endif
  // fill${CEL_FILL}
  vec3 tSun = uSunColor;
  #ifndef TOON_NO_WATER
    vec3 absorb = exp(-max(tDepth, 0.0) * vec3(0.045, 0.014, 0.008));
    tSun *= mix(vec3(1.0), absorb, tUnder);
    tAmb *= mix(vec3(1.0), absorb * vec3(0.8, 1.0, 1.15), tUnder);
    // the Dry Deep is lit from every side by the sea standing over it: walls and cliffs get a rippling blue fill
    float tSide = deepAir * (1.0 - abs(tNw.y));
    ${DEEP_SIDE}
  #endif
  // lit sum${CEL_SUM}${SHADE_FLOOR_ADD}${CHAR_LIFT}
  // carried lamp
  vec3 toLamp = uLampPos.xyz - vWPos;
  float lampD = length(toLamp);
  float lampA = pow(clamp(1.0 - lampD / uLampPos.w, 0.0, 1.0), 2.0) * (0.4 + 0.6 * smoothstep(-0.2, 0.5, dot(tNw, toLamp / max(lampD, 1e-3))));
  tCol += diffuseColor.rgb * uLampColor * lampA;${LAMP_READ}${DEEP_CAUSTIC}${DEEP_UNDER}${LANTERN_WARM}
  // rim of light on every edge${CEL_RIM}
  vec3 tGlow = totalEmissiveRadiance + tEm * (2.0 + 0.5 * sin(uTime * 1.7 + vWPos.x * 0.37 + vWPos.z * 0.23));${GLOW_BOUND}${GLOW_PAINT}
  #ifdef TOON_NO_FOG
    gl_FragColor = vec4(tCol + tGlow, diffuseColor.a);
  #else
    gl_FragColor = vec4(applyAtmosphereGlow(tCol, tGlow, vWPos), diffuseColor.a);
  #endif
`;
/** look splices that follow TOON_LIGHT in an opaque material (a blended one keeps its alpha) */
const TOON_OPAQUE_TAIL = MARK_GLOW('tGlow');

export interface ToonOpts {
  color?: THREE.ColorRepresentation;
  vertexColors?: boolean;
  /** cel look: faceted normals from screen derivatives, as the old look had everywhere (default false: the mesh's own normals) */
  flat?: boolean;
  /** rim strength (default 0.5) */
  rim?: number;
  /** cel look: where the light step sits on the form, as N.L (default 0.03; negative wraps light round leaves and cloth, bible §2.10) */
  wrap?: number;
  /** GLSL for the fragment shader's head (uniforms, varyings, functions) */
  fragPars?: string;
  /** GLSL run before the light: paint `diffuseColor.rgb` (the ground's rock and turf) */
  fragColor?: string;
  emissive?: THREE.ColorRepresentation;
  emissiveIntensity?: number;
  /** wind sway amplitude in metres per metre of local height (plants, flags) */
  sway?: number;
  /** cel look, §6.4: wind by height squared, metres of sway per metre of world height squared (look.ts windGlsl) */
  wind?: number;
  /** with `wind`: blades lie down before the lens and round the hero and his foes (uTread) */
  tread?: boolean;
  /** with `wind`: the whole plant drops out of the line from the lens to the hero (bible §9.4) */
  duck?: boolean;
  /** cel look, §6.5: foliage: the light step breaks into leaf dabs and chosen normals hold on both faces */
  leaf?: boolean;
  side?: THREE.Side;
  transparent?: boolean;
  opacity?: number;
  /** skip the water volume maths (things that never go under: clouds, birds) */
  noWater?: boolean;
  noFog?: boolean;
  /** a far isle on the horizon: it keeps a body through the haze (look.ts FAR_BODY) */
  far?: boolean;
  alphaTest?: number;
  depthWrite?: boolean;
  /** extra vertex GLSL injected after sway, can modify `transformed` */
  vertexExtra?: string;
  vertexPars?: string;
  uniforms?: Record<string, THREE.IUniform>;
  /** cut a dithered window where it stands between the lens and the hero (render/screenDoor.ts, bible §9.4) */
  screenDoor?: boolean;
  /** GLSL, 0..1: where a surface that is part ground and part rock takes the world's ink line (ink.ts; 0: open ground) */
  inkKeep?: string;
  /** painted surface tiles (TILES below, render/tiles.ts): 'terrain' picks its own per pixel, 'site' reads `aTile` */
  tiles?: 'terrain' | 'site';
}

// ---- TILES (lane T, plan Phase 4c): painted surface tiles in one array, triplanar by world position, tinted by
// the vertex colour, fading out by 40 m (render/tiles.ts holds the GLSL and the array). Every splice is empty
// unless the material asks for tiles under the new look (and not `?tiles=0`).
const TILES = (t: ToonOpts['tiles']) => {
  const on = TILES_ON && !!t, site = t === 'site';
  return {
    key: on ? `:tl${t}` : '',
    uniforms: on ? TILE_U : {},
    vertPars: on && site ? TILES_VERT_PARS : '',
    vert: on && site ? TILES_VERT : '',
    fragPars: on ? TILES_PARS(t!) : '',
    frag: on ? TILES_FRAG(t!) : '',
  };
};

const texts = new Map<string, number>();
/** a short name for these options, the same for the same ones */
function textKey(parts: unknown[]): string { const t = JSON.stringify(parts); let n = texts.get(t); if (n === undefined) texts.set(t, n = texts.size); return `${n}`; }

/** §2.6c: mark every material of a figure (hero, villager, creature) so it takes the warm fill in the dark. */
export function markFigure(root: THREE.Object3D): void {
  if (!LOOK_NEW) return;
  root.traverse((o) => {
    const mm = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    for (const m of Array.isArray(mm) ? mm : mm ? [mm] : []) {
      if (!(m as THREE.MeshLambertMaterial).isMeshLambertMaterial || m.defines?.TOON_LIFT !== undefined) continue;
      m.defines = { ...(m.defines ?? {}), TOON_LIFT: '' };
      m.needsUpdate = true;
    }
  });
}

export function toonMaterial(o: ToonOpts = {}): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({
    color: o.color ?? 0xffffff,
    vertexColors: o.vertexColors ?? true,
    flatShading: LOOK_NEW ? (o.flat ?? false) : (o.flat ?? true),
    side: o.side ?? THREE.FrontSide,
    transparent: o.transparent ?? false,
    opacity: o.opacity ?? 1,
    alphaTest: o.alphaTest ?? 0,
    depthWrite: o.depthWrite ?? true,
  });
  if (o.emissive !== undefined) { m.emissive.set(o.emissive); m.emissiveIntensity = o.emissiveIntensity ?? 1; }
  const uRim = { value: +(o.rim ?? 0.5).toFixed(3) };
  const sway = o.sway ?? 0;
  const wind = LOOK_NEW ? o.wind ?? 0 : 0, leaf = LOOK_NEW && !!o.leaf;
  const wrap = (o.wrap ?? 0.03).toFixed(3);
  const tl = TILES(o.tiles);
  // (the key is the text the shader is made of. The rim's strength is a uniform: as a number in the text it made a program of its own for
  // every prop, and a phone stops for each the first time it is drawn)
  const key = `toon:${LOOK_NEW ? 1 : 0}:${textKey([sway, wrap, wind, o.noWater, o.noFog, o.tread, o.duck, leaf, o.far, o.tiles, o.inkKeep, o.vertexPars, o.vertexExtra, o.fragPars, o.fragColor])}${tl.key}`;
  m.customProgramCacheKey = () => (LOOK_NEW && !m.transparent ? key + ':mark' : key) + (o.screenDoor ? ':door' : '');
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U, { uRim }, o.screenDoor ? SCREEN_DOOR : {}, tl.uniforms, o.uniforms ?? {});
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWPos;\nuniform float uTime;\n${wind > 0 ? WIND_PARS : ''}${tl.vertPars}${o.vertexPars ?? ''}`)
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        ${sway > 0 ? /* glsl */ `{
          vec3 ip = vec3(0.0);
          #ifdef USE_INSTANCING
            ip = instanceMatrix[3].xyz;
          #endif
          float ph = ip.x * 0.31 + ip.z * 0.27;
          float h = max(position.y, 0.0);
          float g = sin(uTime * 1.6 + ph) * 0.6 + sin(uTime * 2.7 + ph * 1.7 + position.x) * 0.4;
          transformed.x += g * h * ${sway.toFixed(4)};
          transformed.z += cos(uTime * 1.3 + ph * 0.7) * h * ${(sway * 0.6).toFixed(4)};
          ${sway >= 0.1 ? 'vec3 cd = cameraPosition - ip; transformed.y *= smoothstep(0.9, 3.4, length(cd.xz) + max(0.0, cd.y - 2.0) * 0.6);' : ''}
        }` : ''}
        ${wind > 0 ? windGlsl(wind, !!o.tread, !!o.duck) : ''}
        ${o.vertexExtra ?? ''}${tl.vert}`)
      .replace('#include <project_vertex>', /* glsl */ `#include <project_vertex>
        {
          vec4 wp4 = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            wp4 = instanceMatrix * wp4;
          #endif
          vWPos = (modelMatrix * wp4).xyz;
        }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWPos;\nuniform float uRim;\n#define TOON_RIM uRim\n${LOOK_NEW ? `#define TOON_WRAP ${wrap}\n` : ''}${o.noWater ? '#define TOON_NO_WATER' : ''}\n${o.noFog ? '#define TOON_NO_FOG' : ''}\n${LOOK_NEW && TILES_ON && o.tiles === 'site' ? '#define TOON_NET_TILE\n' : ''}${LOOK_NEW && o.tiles === 'terrain' ? '#define TOON_GROUND\n' : ''}${LOOK_NEW && o.far ? '#define TOON_FAR\n' : ''}${TOON_PARS}\n${LOOK_NEW ? 'uniform sampler2D uNoiseTex;\nuniform vec3 uCharLift;\n' : ''}${leaf ? LEAF_PARS : ''}${o.fragPars ?? ''}${tl.fragPars}${o.screenDoor ? SCREEN_DOOR_PARS : ''}`)
      .replace('#include <clipping_planes_fragment>', (o.screenDoor ? SCREEN_DOOR_CUT : '') + '#include <clipping_planes_fragment>')
      .replace('#include <shadowmap_pars_fragment>', `#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>\n${LOOK_NEW ? CEL_SHADOW_PARS(pageTier().name === 'phone') : ''}`)
      .replace('#include <opaque_fragment>', (leaf ? LEAF_NORMAL : '') + (o.fragColor ?? '') + tl.frag + (m.transparent ? TOON_LIGHT : TOON_LIGHT + TOON_OPAQUE_TAIL + (o.tiles === 'terrain' ? inkGround('smoothstep(0.4, 0.6, vRock.a)') : o.inkKeep ? inkGround(o.inkKeep) : leaf ? inkGround('0.0') : '') + (o.screenDoor ? SCREEN_DOOR_VEIL : '')))
      .replace('#include <fog_fragment>', '');
  };
  return m;
}

/** Unlit glow (lanterns, lava, glow flora, sparks). Still fogs and sinks into water. */
export function glowMaterial(o: { color?: THREE.ColorRepresentation; vertexColors?: boolean; intensity?: number; transparent?: boolean; opacity?: number; side?: THREE.Side; additive?: boolean; depthWrite?: boolean; pulse?: number } = {}): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...U, uColor: { value: new THREE.Color(o.color ?? 0xffffff) }, uIntensity: { value: o.intensity ?? 1.5 }, uOpacity: { value: o.opacity ?? 1 }, uPulse: { value: o.pulse ?? 0 } },
    vertexColors: o.vertexColors ?? false,
    transparent: o.transparent ?? false,
    side: o.side ?? THREE.FrontSide,
    depthWrite: o.depthWrite ?? !(o.transparent ?? false),
    blending: o.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    vertexShader: /* glsl */ `
      varying vec3 vWPos;
      varying vec3 vCol;
      void main() {
        vec4 wp = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          wp = instanceMatrix * wp;
        #endif
        wp = modelMatrix * wp;
        vWPos = wp.xyz;
        vCol = vec3(1.0);
        #ifdef USE_COLOR
          vCol = color;
        #endif
        #ifdef USE_INSTANCING_COLOR
          vCol *= instanceColor;
        #endif
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vWPos;
      varying vec3 vCol;
      uniform vec3 uColor;
      uniform float uIntensity;
      uniform float uOpacity;
      uniform float uPulse;
      ${TOON_PARS}
      void main() {
        float k = uIntensity * (1.0 + uPulse * sin(uTime * 2.3 + vWPos.x * 0.7 + vWPos.z * 0.5));
        vec3 c = uColor * vCol * k;
        vec2 wp = waterPath(cameraPosition, vWPos);
        float abyss = clamp((uSeaLevel - wp.y - 95.0) / 90.0, 0.0, 1.0);
        float wf = 1.0 - exp(-wp.x * uWaterDensity * mix(0.55, 0.2, abyss));
        c = mix(c, mix(waterTint(wp.y), vec3(0.018, 0.035, 0.17), abyss), wf);
        float hf = 1.0 - exp(-max(0.0, length(vWPos - cameraPosition) - wp.x) * uFogDensity * 0.6);
        c = mix(c, uFogColor, hf * (1.0 - wf));
        gl_FragColor = vec4(c, ${LOOK_NEW && !(o.transparent ?? false) ? '0.0' : 'uOpacity'});
      }`,
  });
  return mat;
}
