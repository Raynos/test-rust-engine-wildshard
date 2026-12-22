// Ponds, the tarn, the bog and the mill stream.
import * as THREE from 'three';
import { G } from './globals.ts';
import { westernCloud } from './western-cloud.ts';
import { bankShader, cloudHash } from './cloud-bank.ts';
import type { Engine } from '../../cuts/types.ts';
import { LOOK } from './look.ts';
import { COMMON, FOG, LIGHTING, UNIFORMS } from './glsl.ts';
import { GRID_N } from '../world/heights.ts';
import type { Heights } from '../world/heights.ts';
import { BOG_WATER_Y, MILLPOND_Y, P, POND_Y, STREAM, TARN_Y, WEIR_FOOT, roadDist, streamBed, streamDist } from '../world/layout.ts';

const vert = /* glsl */ `
attribute vec3 aFlow; // xy: flow direction * speed, z: murk (0 clear pond .. 1 bog)
varying vec3 vWp;
varying vec3 vFlow;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWp = wp.xyz;
  vFlow = aFlow;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;
const frag = /* glsl */ `
#define SURFACE
${UNIFORMS}
uniform sampler2D uGroundTex;
#ifdef LOOK_CEL
uniform sampler2D uReflection;
uniform sampler2D uReflectionDepth;
uniform mat4 uReflectedCamera;
uniform float uReflectHeight;
#endif
uniform vec3 uShallow; uniform vec3 uDeep; uniform vec3 uBogShallow; uniform vec3 uBogDeep; uniform vec3 uWeed;
varying vec3 vWp;
varying vec3 vFlow;
${COMMON}
${LIGHTING}
${FOG}
#ifdef LOOK_CEL
${westernCloud}
uniform vec3 uCloudLit, uCloudShade;
uniform float uCloudCover, uCloudVeil;
#define uTrueSun uSunDir
#define uCover uCloudCover
#define uVeil uCloudVeil
${cloudHash}
${bankShader}
#undef uTrueSun
#undef uCover
#undef uVeil
#endif
vec2 groundUv(vec2 xz) { return (xz + 250.0) / 500.0 * (${(GRID_N - 1).toFixed(1)} / ${GRID_N.toFixed(1)}) + 0.5 / ${GRID_N.toFixed(1)}; }
void main() {
  float ground = texture2D(uGroundTex, groundUv(vWp.xz)).r;
  float depth = vWp.y - ground;
  float murk = vFlow.z;
  vec2 flow = vFlow.xy;
  float speed = length(flow);
  // two ripple layers sliding over each other (and downstream, where there is a current)
  vec2 u1 = vWp.xz * 0.13 - flow * uTime * 0.11 + vec2(uTime * 0.012, uTime * 0.007);
  vec2 u2 = vWp.xz * 0.31 - flow * uTime * 0.19 - vec2(uTime * 0.017, -uTime * 0.011);
  vec3 a = texture2D(uNoiseTex, u1).rgb, b = texture2D(uNoiseTex, u2).rgb;
  vec2 rip = (a.rg - 0.5) * 0.7 + (b.gb - 0.5) * 0.5;
  float calm = 1.0 / (1.0 + distance(vWp, uCamPos) * 0.035);
  vec3 N = normalize(vec3(rip.x * (0.26 + speed * 0.25) * calm, 1.0, rip.y * (0.26 + speed * 0.25) * calm));
  vec3 V = normalize(uCamPos - vWp);
  Place pl = placeAt(vWp);
  float sh = sunShadow(vWp, vec3(0.0, 1.0, 0.0));
  float sunVis = mix(0.5, 1.0, pl.wake);
  vec3 light = mix(uGroundColor, uSkyColor, 0.9) + uSunColor * sh * sunVis * max(uSunDir.y, 0.0) * 0.8 + pointLights(vWp, N);

  vec3 shallow = mix(uShallow, uBogShallow, murk), deep = mix(uDeep, uBogDeep, murk);
  float dz = smoothstep(0.0, mix(1.7, 0.7, murk), depth);
#ifdef LOOK_CEL
  // Sky light reaches the open channels between the sedge beds. The peat
  // shallows and floating duckweed retain their own yellow-green colour.
  float openMarsh = murk * pl.wake * (1.0-uFog.w) * (1.0-uLamp.y) * smoothstep(0.02,0.42,uSunDir.y);
  deep = mix(deep, vec3(0.018,0.117,0.169), openMarsh);
  shallow = mix(shallow, vec3(0.061,0.142,0.117), openMarsh*0.62);
#endif
  vec3 body = mix(shallow, deep, dz) * light;
  // duckweed drifts on the bog
  float weed = smoothstep(0.56, 0.62, texture2D(uNoiseTex, vWp.xz * 0.045 + uTime * 0.0015).r + (b.r - 0.5) * 0.12) * murk;
  // the mat is small leaves, not a sheet of paint: dark water shows in the gaps between rafts of them, a paler
  // scatter lies on top, and its green is an olive that sits with the peat
  float leafy = texture2D(uNoiseTex, vWp.xz * 0.83 + rip * 0.03).g, raft = texture2D(uNoiseTex, vWp.xz * 0.19 + 0.4).b;
  float gap = smoothstep(0.36, 0.27, leafy) + smoothstep(0.3, 0.2, raft) * 0.6;
  vec3 weedCol = uWeed * light * (0.6 + b.g * 0.2 + 0.24 * smoothstep(0.56, 0.72, leafy) + 0.12 * smoothstep(0.45, 0.7, raft));
  weedCol = mix(vec3(dot(weedCol, vec3(0.3, 0.55, 0.15))), weedCol, 0.72) * vec3(0.9, 0.8, 0.86);
  body = mix(body, weedCol, weed * 0.85 * (1.0 - min(gap, 1.0) * 0.72));
  // and loose flecks of it between the mats, with peat-brown tea swirling slowly underneath
  float fleck = step(0.83, texture2D(uNoiseTex, vWp.xz * 0.61 + rip * 0.05 + uTime * 0.004).g) * murk * (1.0 - weed);
  float tea = smoothstep(0.38, 0.7, texture2D(uNoiseTex, vWp.xz * 0.021 - uTime * 0.0021).b + (a.g - 0.5) * 0.25) * murk * dz;
  body = mix(body, uBogShallow * light * 1.25, tea * 0.4);
  body = mix(body, uWeed * light * vec3(0.8, 0.74, 0.78), fleck * 0.8);
  // bubbles come up through the peat: a ring opens here, then there
  vec2 bc = vWp.xz / 3.4, bi = floor(bc);
  float bh = fract(sin(dot(bi, vec2(127.1, 311.7))) * 43758.5453), bt = fract(uTime * 0.13 + bh * 9.0);
  float br = length(fract(bc) - 0.5 - (vec2(fract(bh * 7.3), fract(bh * 13.7)) - 0.5) * 0.5) * 3.4;
  float ring = smoothstep(0.06, 0.0, abs(br - bt * 1.25)) * (1.0 - bt) * step(0.5, bh) * murk * (1.0 - weed) * smoothstep(0.25, 0.6, depth);

  // the sky lies on still water
  float fres = pow(1.0 - max(dot(N, V), 0.0), 3.2);
  vec3 R = reflect(-V, N);
  vec3 skyRef = mix(uFogColor, uSkyColor * 1.25, smoothstep(0.0, 0.6, R.y));
  skyRef += uFogSun * pow(max(dot(R, uSunDir), 0.0), 12.0) * 0.6 * sunVis;
  vec3 col = mix(body, skyRef * 0.82, fres * mix(0.6, 0.5, murk) * (1.0 - weed));
  col += skyRef * ring * 0.45;
#ifdef LOOK_CEL
  // The open surface reflects blue skylight between the weed rafts. A thin
  // layer over peat transmits the bank colour right up to the contact line.
  float channel = smoothstep(0.06,0.62,depth) * (1.0-weed) * openMarsh;
  vec3 blueSky = uSkyColor * vec3(0.055,0.23,0.39);
  col = mix(col, col * vec3(0.82,0.94,1.0) + blueSky, channel * (0.49 + 0.32*fres));
#endif

  // toon sun glitter
  float spec = pow(max(dot(R, uSunDir), 0.0), 220.0);
  float glint = smoothstep(0.35, 0.5, spec + (a.b - 0.5) * 0.5 * step(0.02, spec));
  col += uSunColor * glint * sh * sunVis * 1.6 * (1.0 - weed);
  // little moving sparkles across open water
  float sp = step(0.93, texture2D(uNoiseTex, vWp.xz * 0.9 + rip * 0.4 + uTime * 0.02).a * (0.7 + 0.3 * a.r));
  col += uSunColor * sp * 0.25 * sh * sunVis * pl.wake * (1.0 - murk);

  float inkBank = 0.0;
#ifdef LOOK_CEL
  {
    // A clear shelf falls into a deeper blue body. Reflected banks break up at the same scale as the wave.
    float shelf = smoothstep(0.32, 0.75, depth + (a.r - 0.5) * 0.24);
    vec3 pond = mix(uShallow * vec3(0.33, 0.80, 0.96), uDeep * vec3(0.78, 1.26, 1.54), shelf);
    vec2 away = -V.xz / max(length(V.xz), 0.001);
    float bankHeight = texture2D(uGroundTex, groundUv(vWp.xz + away * 7.0 + rip * 1.8)).r - vWp.y;
    inkBank = smoothstep(0.10, 1.24, bankHeight) * (1.0 - smoothstep(0.25, 1.5, speed));
    // The long coordinate is measured on the wave plane, so the dashes stay level while looking round.
    vec2 sheet = vec2(atan(away.y, away.x) * 3.8197186, dot(vWp.xz - uCamPos.xz, away));
    float ribbons = texture2D(uNoiseTex, sheet * vec2(1.0, 0.48) + rip * 0.14 + uTime * vec2(0.0, 0.009)).r;
    float glimmer = smoothstep(0.55, 0.60, ribbons) * smoothstep(0.41, 0.56, a.r);
    // At low sun the pond takes the colour of the bright horizon opposite the
    // reflected hills. Perspective and the normal of the ripple move the ribbon.
    float lowSun = (1.0 - smoothstep(0.12, 0.44, uSunDir.y)) * (1.0 - uLamp.y);
    float horizonBand = 1.0 - smoothstep(0.07, 0.87, R.y);
    vec3 horizon = mix(uFogColor, uFogSun, smoothstep(-0.35, 0.78, dot(R.xz,uSunDir.xz)));
    skyRef = mix(skyRef, horizon * 1.18, lowSun * (0.45 + 0.55 * horizonBand));
    vec3 clearWater = pond * light * (1.0 - 0.37 * inkBank);
    clearWater += skyRef * (0.11 + glimmer * 0.33 + 0.16 * fres) * (1.0 - 0.65 * inkBank);
    clearWater = mix(clearWater, skyRef, (0.18 + 0.53 * lowSun) * (1.0 - inkBank * 0.78)
                         * (0.62 + 0.28 * ribbons) * (1.0 - weed) * (1.0 - uFog.w * 0.45));
    bool hollowWater = abs(vWp.y-${POND_Y.toFixed(2)})<0.025 && speed<0.1 && murk<0.1;
    float openSky = 1.0-inkBank;
    if (abs(vWp.y-uReflectHeight)<0.025 && speed<0.1) {
      // Disturb a reflected point in metres. Its wobble then shrinks into the
      // distance along with the projected tree, even when the lake is cropped.
      vec4 clip = uReflectedCamera * vec4(vWp + vec3(rip.x,0.0,rip.y)*0.26*calm,1.0);
      vec2 projected = clip.xy / max(clip.w,0.01) * 0.5 + 0.5;
      float border = min(min(projected.x,1.0-projected.x),min(projected.y,1.0-projected.y));
      float reflection = smoothstep(0.0,0.045,border) * step(0.01,clip.w);
      vec3 bankAndSky = texture2D(uReflection,clamp(projected,0.0,1.0)).rgb;
      float film = (0.14 + 0.41*fres + 0.11*shelf) * (1.0-0.77*weed);
      if (hollowWater) {
        // The sky dome draws at the far depth. The same planar pass therefore
        // identifies the actual mirrored reed, hill or building in front of it.
        float sky = step(0.99999, texture2D(uReflectionDepth,clamp(projected,0.0,1.0)).r);
        openSky = mix(openSky,sky,reflection);
        vec3 coolBank = bankAndSky * vec3(0.46,0.68,0.82);
        // A lit window keeps its warmth through the rain. Shade the
        // non-emissive foliage and stone while retaining that local contrast.
        float warmLight = smoothstep(0.025,0.16,bankAndSky.r-bankAndSky.b)
          * smoothstep(0.11,0.42,bankAndSky.r);
        vec3 reflectionColor = mix(coolBank,bankAndSky,max(sky,warmLight));
        // A sheltered pond has long, irregular swells below its capillary
        // ripples. Their tilted surfaces catch parts of the real cloud bank
        // outside the narrow planar image. Opaque bank reflections mask it.
        float clearMorning = smoothstep(0.4,0.75,uSunDir.x) * (1.0-smoothstep(0.48,0.70,uSunDir.y))
          * (1.0-uLamp.y) * (1.0-uFog.w) * pl.wake;
        if (sky*clearMorning > 0.001) {
          vec2 swell = texture2D(uNoiseTex,mat2(0.8,0.6,-0.6,0.8)*vWp.xz*0.029+uTime*vec2(0.0006,-0.0004)).rg - 0.5;
          vec2 slope = 0.72*swell + 0.18*rip;
          vec3 ray = reflect(-V,normalize(vec3(slope.x,1.0,slope.y)));
          float coverage;
          vec3 cloud = upperCloudBanks(bankAndSky,ray,0.19,coverage);
          // Short ripples facing the cloud interrupt its image across the
          // broader swell. The opposite facets keep the planar sky beneath.
          float facet = smoothstep(-0.07,0.13,dot(rip,ray.xz));
          float filmCoverage = coverage * mix(0.08,1.0,facet);
          vec3 radiance = cloud*mix(vec3(1.0),uSunColor/max(uSunColor.r,0.01),0.39);
          reflectionColor = mix(reflectionColor,radiance,clearMorning*(1.0-fres)*filmCoverage*(0.50+0.19*uDawn));
        }
        float mirror = (0.44+0.42*fres+0.08*shelf) * (1.0-0.55*uFog.w);
        float wetWindow = warmLight*(1.0-sky)*uFog.w;
        reflectionColor += wetWindow*bankAndSky*vec3(.72,.31,.02);
        float windowFilm = wetWindow*.49;
        clearWater = mix(clearWater,reflectionColor,min(0.96,mirror+windowFilm)*reflection);
      } else {
        clearWater = mix(clearWater,bankAndSky*vec3(0.76,0.92,0.99),film*reflection);
      }
    }
    float sunset = westernEvening(uSunDir)*(1.0-uFog.w)*(1.0-uLamp.y);
    if (hollowWater && sunset>0.001) {
      // A broad bank of warm sunset clouds reflects at a much greater angle
      // than the sun's disk. Short capillary crests break the sky bank into
      // strokes across the true solar bearing; the disk keeps its own glint.
      vec2 solar = normalize(uSunDir.xz);
      vec2 crosswind = vec2(-solar.y,solar.x);
      float phase = dot(vWp.xz,solar)*4.9 + uTime*0.53 + 6.6*a.g + b.r*2.9
        + sin(dot(vWp.xz,crosswind)*1.4+uTime*0.18)*0.65;
      float swell = sin(phase) + 0.34*sin(phase*1.87+b.g*4.2);
      vec2 tilt = solar * (swell*0.016) + rip*(0.08+0.16*uFog.w);
      vec3 waveRay = reflect(-V,normalize(vec3(tilt.x,1.0,tilt.y)));
      // A thinning edge of the western cloud bank catches the low sun. Its
      // angular extent is fixed in the sky. Capillary waves broaden the image
      // toward the observer without fragmenting the bright centre.
      vec3 planeRay = reflect(-V,vec3(0.0,1.0,0.0));
      vec3 skyRay = normalize(mix(planeRay,waveRay,0.16));
      vec3 cloud = westernCloudUV(skyRay,uSunDir);
      float trailSide = cloud.x + dot(tilt,crosswind)*0.68;
      float trail = exp(-trailSide*trailSide*860.0)
        * smoothstep(-0.014,0.019,cloud.y)*(1.0-smoothstep(0.05,0.15,cloud.y))*cloud.z;
      float crest = smoothstep(0.02,0.73,swell);
      vec3 violet = clearWater*vec3(0.68,0.51,0.97);
      vec3 reflected = westernRadiance(violet,cloud,crest,uSunColor,uFogSun);
      reflected += vec3(.55,.23,.25)*trail*(.05+.50*crest);
      clearWater = mix(clearWater,mix(violet,reflected,openSky),sunset*pl.wake);
    }
    vec3 lamps = pointLights(vWp, N) + texture2D(uLampTex, vWp.xz / 500.0 + 0.5).rgb * 2.0 * uLamp.x;
    // The open water returns a broad blue sky wash between the reflected banks.
    // Small waves catch the moon along its reflected bearing as the camera moves.
    float moonSky = uLamp.y * (1.0 - uFog.w * 0.76) * (1.0 - inkBank * 0.82) * (1.0 - weed);
    float moonPath = smoothstep(0.70, 0.99, dot(R, uSunDir)) * sh;
    clearWater += moonSky * (vec3(0.010, 0.038, 0.115) * (0.42 + 0.58 * shelf)
                        + vec3(0.12, 0.19, 0.30) * moonPath * (0.12 + glimmer * 0.88));
    clearWater += lamps * (0.12 + glimmer * 0.84) + uSunColor * glint * sh * sunVis * 1.2;
    col = mix(clearWater, col, max(murk, smoothstep(0.5, 1.8, speed)));
  }
#elif defined(LOOK_INK)
  {
    // Painted water. The wash is laid in rings that follow the depth, with pigment pooled at each ring's edge.
    float rings = depth * 2.2 + (a.g - 0.5) * 0.25;
    float poolE = smoothstep(0.8, 1.0, fract(rings)) * (1.0 - smoothstep(1.6, 2.8, rings));
    col *= 1.0 - 0.12 * poolE;
    // The sky lies on it as short level strokes, the way a loaded brush is dragged across: level across the view,
    // thin along it.
    vec2 vh = V.xz / max(length(V.xz), 0.001);
    // Across the view is measured as a bearing round the eye (in turns, so every count of strokes round the circle
    // is whole and nothing seams), and along it as the distance from the eye. Both were once measured from the
    // middle of the map, which is only the same thing beside it: out in the bog, 230 m off, a stroke was a hair
    // wide and ran from the far bank to the viewer's feet.
    vec2 eyeRel = vWp.xz - uCamPos.xz;
    float su = atan(eyeRel.x, eyeRel.y) / 6.2831853, sv = length(eyeRel);
    // (the long strokes keep to the open middle; toward the banks they break into ripples a lily pad wide)
    float openK = smoothstep(0.55, 1.5, depth);
    float stL = texture2D(uNoiseTex, vec2(su * 7.0 + uTime * 0.004, sv * 0.42)).r;
    float stS = texture2D(uNoiseTex, vec2(su * 30.0 + uTime * 0.006, sv * 0.47 + 0.61)).r;
    float st = mix(stS, stL, openK);
    float st2 = mix(texture2D(uNoiseTex, vec2(su * 47.0 - uTime * 0.006, sv * 0.9 + 0.37)).g, texture2D(uNoiseTex, vec2(su * 14.0 - uTime * 0.006, sv * 0.9 + 0.37)).g, openK);
    float stroke = smoothstep(mix(0.64, 0.6, openK), mix(0.7, 0.68, openK), st * 0.6 + st2 * 0.5) * (1.0 - weed) * (1.0 - murk * 0.6);
    // The far bank stands in the water: where the ground rises out of it a few strides beyond, as seen from here,
    // its dark lies on the surface in upright dabs, broken by the level strokes of sky.
    float gF1 = vWp.y - texture2D(uGroundTex, groundUv(vWp.xz - vh * 1.6)).r;
    float gF2 = vWp.y - texture2D(uGroundTex, groundUv(vWp.xz - vh * 3.6)).r;
    float farBank = max(1.0 - smoothstep(-0.04, 0.34, gF1), (1.0 - smoothstep(-0.1, 0.4, gF2)) * 0.75);
    float dab = texture2D(uNoiseTex, vec2(su * 86.0, sv * 0.07 + uTime * 0.003)).b;
    farBank *= smoothstep(0.24, 0.46, dab + farBank * 0.25) * (1.0 - smoothstep(0.6, 2.0, speed)) * (1.0 - weed) * smoothstep(0.04, 0.2, depth);
    inkBank = farBank * 0.78 * (1.0 - stroke * 0.7);
    col = mix(col, mix(deep, vec3(0.03, 0.09, 0.06), 0.72) * light, inkBank);
    col = mix(col, skyRef * 1.05 + vec3(0.05), stroke * 0.5 * smoothstep(0.15, 0.6, depth));
    // the bank's own dark, dragged down into the water beside it
    float bankS = smoothstep(0.48, 0.56, st2 * 0.7 + st * 0.4) * (1.0 - smoothstep(0.08, 0.85, depth));
    col = mix(col, col * vec3(0.5, 0.66, 0.6), bankS * 0.6);
    // a fire or a lamp lies on the water as warm strokes
    vec3 warm = pointLights(vWp, vec3(0.0, 1.0, 0.0)) + texture2D(uLampTex, vWp.xz / 500.0 + 0.5).rgb * 2.0 * uLamp.x;
    col += warm * (stroke * 1.3 + bankS * 0.5 + 0.12);
    // a lamp that stands beyond the bank lies on the water too: its pool on the ground, found by looking on past
    // this point of water away from the eye, comes back as a short broken column of gold
    {
      vec3 lampF = vec3(0.0);
      for (int k = 0; k < 5; k++) {
        float dk = 8.0 + float(k) * 6.5;
        lampF = max(lampF, texture2D(uLampTex, (vWp.xz - vh * dk) / 500.0 + 0.5).rgb * (1.0 - float(k) * 0.13));
      }
      float lk = smoothstep(0.15, 0.4, max(lampF.r, lampF.g));
      col += lampF * vec3(1.0, 0.9, 0.6) * lk * smoothstep(0.5, 0.62, st * 0.5 + st2 * 0.6) * 1.1 * uLamp.x * (1.0 - weed);
    }
    // and each near flame drags a broken streak of itself across the water toward whoever looks
    for (int i = 0; i < 4; i++) {
      vec2 toL = uLightPos[i].xz - vWp.xz;
      float dl = length(toL), side = abs(toL.x * vh.y - toL.y * vh.x), beyond = -dot(toL, vh);
      // (a column of gold dashes that widens toward the viewer, from any flame within forty metres of the water)
      float streakL = smoothstep(0.5 + dl * 0.045, 0.1, side) * smoothstep(0.0, 1.5, beyond) * (1.0 - smoothstep(16.0, 44.0, dl));
      streakL *= smoothstep(0.42, 0.6, st * 0.5 + st2 * 0.6) * step(abs(uLightPos[i].y - vWp.y - 3.0), 6.0);
      col += uLightCol[i] * vec3(1.0, 0.86, 0.5) * streakL * mix(0.25, 1.7, uLamp.y) * (1.0 - weed);
    }
  }
#endif
  // foam: a wobbling line at the bank, and streaks in fast water
  float edge = depth + (a.r - 0.5) * 0.14;
  float foam = smoothstep(0.16, 0.05, edge) + smoothstep(0.34, 0.3, edge) * smoothstep(0.22, 0.26, edge) * 0.5;
  foam += smoothstep(0.62, 0.7, b.r * 0.6 + a.g * 0.5) * smoothstep(0.8, 2.4, speed);
  // (a bog has no surf: its floor lies a hand under the water for whole acres, and a foam line there is a pale sheet)
  foam = clamp(foam, 0.0, 1.0) * (1.0 - murk * 0.94);
#ifdef LOOK_INK
  // the pale line where water meets bank is left off along half the shore, and the bank lays its own dark on the
  // water there instead: a pond sits in the ground, it is not a blue plate with a white rim
  float rimN = texture2D(uNoiseTex, mat2(0.8, -0.6, 0.6, 0.8) * vWp.xz * 0.06).r;
  float rimOff = smoothstep(0.42, 0.56, rimN) * (1.0 - smoothstep(0.8, 2.4, speed));
  col *= 1.0 - 0.42 * rimOff * (1.0 - smoothstep(0.05, 0.5, depth));
  foam *= 1.0 - 0.9 * rimOff;
#endif
  col = mix(col, vec3(0.95, 0.98, 1.0) * light, foam * 0.85);

  float alpha = mix(0.5, 0.94, dz);
  // (a reflection hides the bed under it)
  alpha = max(max(alpha, foam), max(weed, max(fres * 0.8, inkBank * 1.1)));
  alpha *= smoothstep(-0.02, 0.03, depth);
  col = applyFog(col, vWp, pl);
  gl_FragColor = vec4(col, alpha);
}
`;

/** One step of the mill stream's ribbon: where it runs, its water line, and its two edges (left, right of the flow). */
export interface RibbonStep {
  t: number; x: number; z: number; dx: number; dz: number; y: number;
  /** how far the water reaches to the left and the right of the centre line */
  wl: number; wr: number;
  l: [number, number]; r: [number, number]; speed: number; murk: number;
}

const RIBBON_STEPS = 150;
/** The furthest the stream's water reaches out to a bank from its centre line. */
const RIBBON_MAX = 8;
/** How far past the bank's top the edge of the water is tucked in under the land. */
const RIBBON_TUCK = 0.3;
/** Its width where it has no bank within reach, and all the way down the race to the weir's foot. */
const RIBBON_W = 3.4;
const ribbons = new WeakMap<Heights, RibbonStep[]>();

/**
 * The mill stream's ribbon as drawn, step by step from the mill pond until it reaches the bog (buildWater draws it,
 * waterAt reads it). Down the race to the weir's foot it is a strip of one width along each leg, between the race's
 * stone walls. Below the weir each side runs out to its own bank and is tucked a little in under it, so the water
 * meets the land wherever the land holds it, and the corners are turned over a few steps.
 */
export function streamRibbon(H: Heights): RibbonStep[] {
  const had = ribbons.get(H);
  if (had) return had;
  const out: RibbonStep[] = [];
  const n = STREAM.length - 1;
  const at = (tt: number): [number, number] => {
    const ff = Math.min(1, Math.max(0, tt)) * n, k = Math.min(n - 1, Math.floor(ff)), v = ff - k;
    return [STREAM[k][0] + (STREAM[k + 1][0] - STREAM[k][0]) * v, STREAM[k][1] + (STREAM[k + 1][1] - STREAM[k][1]) * v];
  };
  for (let s = 0; s <= RIBBON_STEPS; s++) {
    const t = s / RIBBON_STEPS;
    const race = t < WEIR_FOOT, k = Math.min(n - 1, Math.floor(t * n));
    const [x, z] = at(t), [fx, fz] = race ? STREAM[k + 1] : at(t + 2.4 / RIBBON_STEPS), [kx, kz] = race ? STREAM[k] : at(t - 2.4 / RIBBON_STEPS);
    let dx = fx - kx, dz = fz - kz;
    const len = Math.hypot(dx, dz) || 1; dx /= len; dz /= len;
    const y = streamBed(t) + 0.32;
    if (y < BOG_WATER_Y + 0.6 && t > 0.5) {
      // the stream has reached the bog: a last step down into the bog's water, so it pours into it, not over it
      out.push({ t, x, z, dx, dz, y: BOG_WATER_Y - 0.05, wl: RIBBON_W, wr: RIBBON_W, l: [0, 0], r: [0, 0], speed: 2, murk: t > 0.9 ? (t - 0.9) * 10 : 0.1 });
      break;
    }
    // each side out to its bank, tucked in under it; where no bank stands within reach, the old width
    // (below the weir: out to the land that stands over the water; or, sooner, to the edge of a road that runs beside the water and
    // not through it, or to where another reach of the stream takes over, as across the inside of the elbow at the ford)
    const onRoad = roadDist(x, z) < 0;
    const reach = (sx: number, sz: number): number => {
      for (let d = 0.5; d <= RIBBON_MAX; d += 0.25) {
        const qx = x + sx * d, qz = z + sz * d;
        if (H.h(qx, qz) >= y + 0.02) return Math.max(RIBBON_W, Math.min(RIBBON_MAX, d + RIBBON_TUCK));
        if (Math.abs(streamDist(qx, qz)[1] - t) > 0.03) return Math.min(RIBBON_W, d + RIBBON_TUCK);
        if (!onRoad && roadDist(qx, qz) < 0) return Math.min(RIBBON_W, d);
      }
      return RIBBON_W;
    };
    const wl = race ? RIBBON_W : reach(-dz, dx), wr = race ? RIBBON_W : reach(dz, -dx);
    const drop = Math.max(0, streamBed(Math.max(0, t - 0.01)) - streamBed(Math.min(1, t + 0.01)));
    out.push({ t, x, z, dx, dz, y, wl, wr, l: [0, 0], r: [0, 0], speed: 1.2 + drop * 4, murk: t > 0.9 ? (t - 0.9) * 10 : 0.1 });
  }
  // (a bank is not met at the same distance from one step to the next: each edge takes the widest of its neighbours,
  // so it never stops short of a bank, and the extra lies under the land; not down a fall, where the next step's
  // water is not this one's)
  const near = (i: number) => out[i].t < WEIR_FOOT ? [out[i]] : out.slice(Math.max(0, i - 2), i + 3).filter((c) => Math.abs(c.y - out[i].y) < 0.3);
  const wl = out.map((_, i) => Math.max(...near(i).map((c) => c.wl)));
  const wr = out.map((_, i) => Math.max(...near(i).map((c) => c.wr)));
  out.forEach((c, i) => {
    c.wl = wl[i]; c.wr = wr[i];
    c.l = [c.x - c.dz * c.wl, c.z + c.dx * c.wl];
    c.r = [c.x + c.dz * c.wr, c.z - c.dx * c.wr];
  });
  ribbons.set(H, out);
  return out;
}

/** The mill stream's water line at (x, z) as the ribbon draws it, or -Infinity off it. */
export function streamWaterAt(H: Heights, x: number, z: number): number {
  const [sd, st] = streamDist(x, z);
  if (sd > RIBBON_MAX + 0.5) return -Infinity;
  const rib = streamRibbon(H);
  if (rib.length < 2) return -Infinity;
  let y = -Infinity;
  // the steps round where the bed's centre line is nearest (a few either way: the corners are turned over steps)
  let near = rib.findIndex((c) => c.t >= st);
  if (near < 0) near = rib.length - 1;
  const i0 = Math.max(0, near - 8), i1 = Math.min(rib.length - 1, near + 8);
  // the very triangles buildWater draws between each step and the next, the water line read across them
  const tri = (p: [number, number], q: [number, number], r: [number, number], yp: number, yq: number, yr: number) => {
    const d = (q[1] - r[1]) * (p[0] - r[0]) + (r[0] - q[0]) * (p[1] - r[1]);
    if (Math.abs(d) < 1e-9) return;
    const u = ((q[1] - r[1]) * (x - r[0]) + (r[0] - q[0]) * (z - r[1])) / d;
    const v = ((r[1] - p[1]) * (x - r[0]) + (p[0] - r[0]) * (z - r[1])) / d;
    if (u < -1e-4 || v < -1e-4 || u + v > 1 + 1e-4) return;
    y = Math.max(y, yp * u + yq * v + yr * (1 - u - v));
  };
  for (let i = i0; i < i1; i++) {
    const a = rib[i], b = rib[i + 1];
    tri(a.l, b.l, a.r, a.y, b.y, a.y);
    tri(a.r, b.l, b.r, a.y, b.y, b.y);
  }
  return y;
}

const hex = (h: number) => new THREE.Color().setHex(h, THREE.SRGBColorSpace);

export function buildWater(H: Heights, groundTex: THREE.Texture): THREE.Mesh {
  const pos: number[] = [], flow: number[] = [], idx: number[] = [];
  const disc = (cx: number, cz: number, r: number, y: number, murk: number, seg = 28) => {
    const b = pos.length / 3;
    pos.push(cx, y, cz); flow.push(0, 0, murk);
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      pos.push(cx + Math.cos(a) * r, y, cz + Math.sin(a) * r); flow.push(0, 0, murk);
      if (i > 0) idx.push(b, b + i + 1, b + i);
    }
  };
  disc(P.pond[0], P.pond[1], 12.5, POND_Y, 0.05);
  disc(P.millpond[0], P.millpond[1], 27, MILLPOND_Y, 0.12);
  disc(P.tarn[0], P.tarn[1], 22, TARN_Y, 0);
  // the bog: a coarse grid, only where the ground is near or under the water line
  {
    const x0 = 40, z0 = 40, x1 = 250, z1 = 250, step = 10;
    for (let z = z0; z < z1; z += step) for (let x = x0; x < x1; x += step) {
      let wet = false;
      for (let j = 0; j <= 2 && !wet; j++) for (let i = 0; i <= 2 && !wet; i++) {
        if (H.h(x + (i * step) / 2, z + (j * step) / 2) < BOG_WATER_Y + 0.4) wet = true;
      }
      if (!wet) continue;
      // keep clear of the mill stream's upper reaches (they have their own water)
      const b = pos.length / 3;
      for (const [dx, dz] of [[0, 0], [step, 0], [0, step], [step, step]] as const) { pos.push(x + dx, BOG_WATER_Y, z + dz); flow.push(0, 0, 1); }
      idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    }
  }
  // the mill stream: a ribbon that follows the bed downhill
  {
    let prev = -1;
    for (const r of streamRibbon(H)) {
      const b = pos.length / 3;
      pos.push(r.l[0], r.y, r.l[1], r.r[0], r.y, r.r[1]);
      flow.push(r.dx * r.speed, r.dz * r.speed, r.murk, r.dx * r.speed, r.dz * r.speed, r.murk);
      if (prev >= 0) idx.push(prev, b, prev + 1, prev + 1, b, b + 1);
      prev = b;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 3));
  g.setIndex(idx);
  const m = new THREE.ShaderMaterial({
    uniforms: {
      ...G, uGroundTex: { value: groundTex },
      uReflection: {value:null}, uReflectionDepth: {value:null}, uReflectedCamera: {value:new THREE.Matrix4()}, uReflectHeight: {value:-1e5},
      uShallow: { value: hex(0x58c2b4) }, uDeep: { value: hex(0x1d5f86) },
      uBogShallow: { value: hex(0x6f7b45) }, uBogDeep: { value: hex(0x2f4a3a) }, uWeed: { value: hex(0x7fae3c) },
    },
    vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    // The picture's alpha is the ink line's veil (look.ts draws no line where it is low). Water lays its own
    // opacity into it, so what stands under deep water is seen as colour and not outlined through the surface:
    // a wader's legs and a pond's bed were drawn in pen as if the water were glass.
    blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'water';
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  return mesh;
}

const REFLECTION_LAYER = 2;

export function reflectScenery(object: THREE.Object3D): void {
  if (LOOK === 'cel') object.traverse(child => child.layers.enable(REFLECTION_LAYER));
}

/** Share one clipped planar pass between the nearest visible lake and any
 * registered wet patches. Each surface samples the image only while it owns it. */
export function prepareLakeReflection(engine: Engine, water: THREE.Mesh, banks: THREE.Object3D[]) {
  if (LOOK !== 'cel') return;
  for (const bank of banks) reflectScenery(bank);
  const waterUniforms = (water.material as THREE.ShaderMaterial).uniforms;
  let uniforms = waterUniforms;
  const mirror = new THREE.PerspectiveCamera();
  mirror.layers.set(REFLECTION_LAYER);
  const target = new THREE.WebGLRenderTarget(288, 288, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  target.depthTexture = new THREE.DepthTexture(288,288,THREE.UnsignedShortType);
  waterUniforms.uReflectionDepth.value = target.depthTexture;
  const surfaces = [
    new THREE.Sphere(new THREE.Vector3(P.pond[0], POND_Y, P.pond[1]), 12.5),
    new THREE.Sphere(new THREE.Vector3(P.millpond[0], MILLPOND_Y, P.millpond[1]), 27),
    new THREE.Sphere(new THREE.Vector3(P.tarn[0], TARN_Y, P.tarn[1]), 22),
  ].map(basin => ({ basin, mesh: water, uniforms: waterUniforms }));
  const frustum = new THREE.Frustum(), vp = new THREE.Matrix4();
  const ahead = new THREE.Vector3(), up = new THREE.Vector3(), normal = new THREE.Vector3(0, 1, 0);
  const plane = new THREE.Plane(), clip = new THREE.Vector4(), corner = new THREE.Vector4();
  const rim = new THREE.Vector3(), lastEye = new THREE.Vector3(), lastAim = new THREE.Quaternion();
  const lakeCircle = Array.from({length:16}, (_,i)=>new THREE.Vector2(Math.cos(i*Math.PI/8),Math.sin(i*Math.PI/8)));
  let elapsed = 1;
  engine.prepareSurfaceReflection = (dt: number) => {
    elapsed += dt;
    const eye = engine.camera;
    vp.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse);
    frustum.setFromProjectionMatrix(vp);
    let lake: THREE.Sphere | undefined, nearest = 88;
    let selected = uniforms;
    for (const surface of surfaces) {
      if (!surface.mesh.visible) continue;
      const basin = surface.basin;
      const distance = basin.distanceToPoint(eye.position);
      if (distance < nearest && eye.position.y > basin.center.y + 0.02 && frustum.intersectsSphere(basin)) {
        nearest = distance; lake = basin; selected = surface.uniforms;
      }
    }
    if (!lake) { uniforms.uReflectHeight.value = -1e5; return; }
    if (selected !== uniforms) {
      uniforms.uReflectHeight.value = -1e5;
      uniforms = selected;
    }
    const height = lake.center.y;
    if (uniforms.uReflectHeight.value === height && elapsed < (engine.quality.name === 'low' ? 0.40 : 0.20) &&
        lastEye.distanceToSquared(eye.position)<2.25 && Math.abs(lastAim.dot(eye.quaternion))>0.994) return;
    elapsed = 0;
    lastEye.copy(eye.position); lastAim.copy(eye.quaternion);
    mirror.position.copy(eye.position); mirror.position.y = 2 * height - eye.position.y;
    eye.getWorldDirection(ahead); ahead.y = -ahead.y;
    up.set(0, 1, 0).applyQuaternion(eye.quaternion); up.y = -up.y;
    mirror.up.copy(up); mirror.lookAt(ahead.add(mirror.position));
    mirror.aspect = eye.aspect; mirror.fov = eye.fov; mirror.near = eye.near; mirror.far = 190;
    mirror.updateProjectionMatrix(); mirror.updateMatrixWorld(true);
    // Spend the reflection texture on the visible water. From the overhead
    // village lens the pond otherwise occupied only a few dozen texels.
    let left = 1,
      right = -1,
      bottom = 1,
      top = -1,
      inFront = true;
    for (const point of lakeCircle) {
      rim
        .set(lake.center.x + point.x * lake.radius, height, lake.center.z + point.y * lake.radius)
        .applyMatrix4(mirror.matrixWorldInverse);
      if (rim.z >= -mirror.near) {
        inFront = false;
        break;
      }
      rim.applyMatrix4(mirror.projectionMatrix);
      left = Math.min(left, rim.x);
      right = Math.max(right, rim.x);
      bottom = Math.min(bottom, rim.y);
      top = Math.max(top, rim.y);
    }
    const projection = mirror.projectionMatrix.elements;
    if (inFront) {
      left = Math.max(-1.15, left - 0.07);
      right = Math.min(1.15, right + 0.07);
      bottom = Math.max(-1.15, bottom - 0.07);
      top = Math.min(1.15, top + 0.07);
      if (right <= left || top <= bottom) {
        uniforms.uReflectHeight.value = -1e5;
        return;
      }
      projection[0] *= 2 / (right - left);
      projection[5] *= 2 / (top - bottom);
      projection[8] = (right + left) / (right - left);
      projection[9] = (top + bottom) / (top - bottom);
    }
    // Oblique near-plane clipping keeps submerged banks out of the reflected view.
    plane.set(normal, -height - 0.018).applyMatrix4(mirror.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    corner.set((Math.sign(clip.x) + projection[8]) / projection[0], (Math.sign(clip.y) + projection[9]) / projection[5],
      -1, (1 + projection[10]) / projection[14]);
    const denominator = clip.dot(corner);
    if (Math.abs(denominator) < 1e-5) { uniforms.uReflectHeight.value = -1e5; return; }
    clip.multiplyScalar(2 / denominator);
    projection[2] = clip.x; projection[6] = clip.y; projection[10] = clip.z + 1; projection[14] = clip.w;
    mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();
    engine.renderer.setRenderTarget(target);
    engine.renderer.clear();
    engine.renderer.render(engine.scene, mirror);
    uniforms.uReflectedCamera.value.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse);
    uniforms.uReflection.value = target.texture; uniforms.uReflectHeight.value = height;
  };
  return (mesh: THREE.Mesh, basin: THREE.Sphere) => {
    surfaces.push({ mesh, basin, uniforms: (mesh.material as THREE.ShaderMaterial).uniforms });
  };
}

/** Height of the water surface at (x,z) on the land above, or -Infinity where it is dry. */
export function waterAt(H: Heights, x: number, z: number): number {
  const g = H.h(x, z);
  let y = -Infinity;
  const test = (cx: number, cz: number, r: number, wy: number) => {
    if (wy > g && Math.hypot(x - cx, z - cz) < r) y = Math.max(y, wy);
  };
  test(P.pond[0], P.pond[1], 12.5, POND_Y);
  test(P.millpond[0], P.millpond[1], 27, MILLPOND_Y);
  test(P.tarn[0], P.tarn[1], 22, TARN_Y);
  if (x > 40 && z > 40 && BOG_WATER_Y > g) y = Math.max(y, BOG_WATER_Y);
  const wy = streamWaterAt(H, x, z);
  if (wy > g) y = Math.max(y, wy);
  return y;
}
