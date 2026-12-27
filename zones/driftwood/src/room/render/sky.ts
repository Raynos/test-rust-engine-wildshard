// Sky dome, sun and moon, stars, the ringed planet, chunky clouds, far-off isles,
// and the lighting rig that drives every material's shared uniforms.

import * as THREE from 'three';
import { farIslesGeometry } from './farIsles.ts';
import { deepPalette, skyPalette } from './palettes.ts';
import type { Env } from '../world/env.ts';
import { CEIL } from '../world/layout.ts';
import { rng } from '../world/noise.ts';
import { Builder, T } from './geo.ts';
import { U, toonMaterial } from './toon.ts';
import { LOOK_NEW, lk } from './look.ts';
import { SEA_U } from './water.ts';
import { buildCumulus, buildStreaks } from './clouds.ts';
import { HAZE_PARS } from './look.ts';
import { noiseTex } from './noiseTex.ts';

const SKY_U = {
  uZenith: { value: new THREE.Color() },
  uMid: { value: new THREE.Color() },
  uHorizon: { value: new THREE.Color() },
  uSunDisc: { value: new THREE.Color() },
  uGlow: { value: new THREE.Color() },
  uSkyNight: { value: 0 },
  uCloudLit: { value: new THREE.Color() },
  uCloudShade: { value: new THREE.Color() },
};

const SKY_GLSL = /* glsl */ `
uniform vec3 uZenith, uMid, uHorizon, uSunDisc, uGlow;
uniform float uSkyNight;
vec3 skyGradient(vec3 d) {
  float h = clamp(d.y, -0.2, 1.0);
  vec3 c = mix(uHorizon, uMid, smoothstep(0.0, 0.22, h));
  c = mix(c, uZenith, smoothstep(0.16, 0.8, h));
  c = mix(c, uHorizon, smoothstep(0.0, -0.06, h) * 0.6);
  return c;
}`;

interface Pal { zenith: number; mid: number; horizon: number; sun: number; sunK: number; ambSky: number; ambSkyK: number; ambGround: number; ambGroundK: number; fog: number; fogSun: number; rim: number; cloudLit: number; cloudShade: number; glow: number; seaZen: number; seaHor: number }
const DAY: Pal = { zenith: 0x1f74e6, mid: 0x55b2f5, horizon: 0xc8eefc, sun: 0xfff3d6, sunK: 0.8, ambSky: 0x7fa6ff, ambSkyK: 0.44, ambGround: 0xd6b890, ambGroundK: 0.3, fog: 0xbfe3f8, fogSun: 0xfff0d0, rim: 0xfff6dc, cloudLit: 0xffffff, cloudShade: 0x9fb4ee, glow: 0xfff2c8, seaZen: 0x2b7fe6, seaHor: 0xcdeffb };
const GOLD: Pal = { zenith: 0x3f63cf, mid: 0xb089d8, horizon: 0xffb98a, sun: 0xffb469, sunK: 0.85, ambSky: 0x8d7fe6, ambSkyK: 0.44, ambGround: 0xe09a7a, ambGroundK: 0.3, fog: 0xf5c2a8, fogSun: 0xffd08a, rim: 0xffd9a0, cloudLit: 0xffd9b0, cloudShade: 0x9a78c8, glow: 0xff9c5a, seaZen: 0x5a6fd6, seaHor: 0xffc9a0 };
const NIGHT: Pal = { zenith: 0x0a1650, mid: 0x18328a, horizon: 0x3a62c2, sun: 0x9fc0ff, sunK: 0.42, ambSky: 0x4a6ae0, ambSkyK: 0.5, ambGround: 0x2a3a80, ambGroundK: 0.4, fog: 0x27469c, fogSun: 0x5a80d8, rim: 0xa8c8ff, cloudLit: 0x6f8fe0, cloudShade: 0x243a8a, glow: 0x8fb0ff, seaZen: 0x122a78, seaHor: 0x4a72cc };
// The cel look (bible §2.9): the colour goes into the sky's fill and the sun gives it up, so the two
// still sum to a near-white lit side while shade is a light violet-blue, as in a painted cel.
if (LOOK_NEW) {
  // (V3: shade is 0.38 of the lit side, as the painted targets have it, where it was 0.22: the sun gives up what the
  // sky takes, so the lit side stands where it did)
  Object.assign(DAY, { sun: 0xf7eec2, sunK: 0.76, ambSky: 0xbcaaf4, ambSkyK: 0.62, ambGround: 0xe0b888, ambGroundK: 0.3 });
  // a cloud's shade by day is a cool blue-grey, the sea's side of blue (it read lavender beside lane S's cumulus)
  DAY.cloudShade = 0xa4c0e8;
  // night (§3.7): the moon is a key light, cool and clear enough to cast, over a deep blue fill; clouds catch it
  Object.assign(NIGHT, { sun: 0x9cbaff, sunK: 0.56, ambSky: 0x3048c4, ambSkyK: 0.46, ambGround: 0x2a3a80, ambGroundK: 0.28, cloudLit: 0x9cb6f6, cloudShade: 0x22347e });
  Object.assign(GOLD, { sun: 0xffb469, sunK: 0.82, ambSky: 0xb090ec, ambSkyK: 0.64 });
}
// the Dry Deep: light falls through the sea
const DEEP = { sun: 0x9af0ea, sunK: 0.62, ambSky: 0x4a66d8, ambSkyK: 0.5, ambGround: 0x5a3a9a, ambGroundK: 0.45, fog: 0x14306e, rim: 0x8ff5ee };

// §2.6: the cave fill is violet, from below; the air between is the sea's own teal, so distance layers light
if (LOOK_NEW) Object.assign(DEEP, { ambGround: 0x6a3ab0, ambGroundK: 0.55, fog: 0x1f88ae });

const ca = new THREE.Color(), cb = new THREE.Color(), cc = new THREE.Color();
function blend(out: THREE.Color, d: number, g: number, n: number, wd: number, wg: number, wn: number, k = 1): THREE.Color {
  ca.set(d); cb.set(g); cc.set(n);
  return out.setRGB((ca.r * wd + cb.r * wg + cc.r * wn) * k, (ca.g * wd + cb.g * wg + cc.g * wn) * k, (ca.b * wd + cb.b * wg + cc.b * wn) * k);
}

/** the planet's ring as lanes (the cel look): fourteen arcs of uneven weight with clear gaps between, a few lanes
 *  missing, in place of one rippled sheet; `e` is the edge's width in lanes. Read by the ring and by its shadow on the globe. */
const RING_ARCS = /* glsl */ `
float ringArcs(float r, float e) {
  float k = (r - 1.32) * 14.3, lane = floor(k), f = fract(k), h = h1(lane + 11.0);
  float fill = 0.5 + 0.34 * h1(lane + 5.0);
  e = clamp(e, 0.04, 0.3);
  float arc = smoothstep(0.0, e, f) * (1.0 - smoothstep(fill, fill + e, f));
  return arc * (h < 0.14 ? 0.0 : 0.55 + 0.45 * h);
}`;

function cloudGeometry(seed: number, tower: boolean): THREE.BufferGeometry {
  const r = rng(seed);
  const b = new Builder(seed);
  const n = tower ? 9 : 5 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1) - 0.5;
    const rad = (tower ? 0.5 : 0.42) * (1 - Math.abs(t) * 0.9) + 0.14 + r() * 0.12;
    const x = t * (tower ? 1.5 : 2.3) + (r() - 0.5) * 0.2;
    const y = rad * 0.55 + (tower ? r() * 0.9 * (1 - Math.abs(t) * 1.6) : r() * 0.16);
    const z = (r() - 0.5) * 0.6;
    b.ico(rad, 1, 0xffffff, T(x, y, z, r() * 3, r() * 3, r() * 3, 1, 0.8, 1), { jitter: 0.0, wobble: rad * 0.22 });
  }
  const g = b.build();
  // flat bottoms: squash everything under y = 0.08
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) if (p.getY(i) < 0.1) p.setY(i, 0.1 + (p.getY(i) - 0.1) * 0.15);
  p.needsUpdate = true;
  g.computeBoundingSphere();
  return g;
}

/** half the shadow box, in metres: on the surface, and in the Dry Deep, where the light slants and a box this
 *  much smaller takes in no more casters than the upright one did (and draws a pillar's shadow finer) */
const SHADOW_HALF = 46, SHADOW_HALF_DEEP = 34;

export class Sky {
  readonly group = new THREE.Group();
  readonly sunLight: THREE.DirectionalLight;
  private dome: THREE.Mesh;
  private planet: THREE.Group;
  private clouds: THREE.Group;
  private farIsles: THREE.Mesh | null = null;
  /** how far under the sea's ceiling the eye is: below the Deep's horizon the dome falls to the abyss */
  private domeDeep = { value: 0 };
  /** 1 with the lens in the sea: the dome is then the far water, and no cloud, planet or isle is drawn (gfx.ts sets it) */
  readonly inSea = { value: 0 };
  private sunDir = new THREE.Vector3();
  private planetDir = new THREE.Vector3();
  private tmp = new THREE.Vector3();
  /** the direction the shadow map is drawn along (it steps after the sun), and that map's own right and up */
  private shadowDir = new THREE.Vector3(0, 1, 0);
  private sR = new THREE.Vector3();
  private sU = new THREE.Vector3();
  /** 0..1: how much the camera is in the Dry Deep */
  deepK = 0;
  private readonly eye = new THREE.Vector3(Infinity, 0, 0);

  constructor(shadowSize: number) {
    // ---- dome
    this.dome = new THREE.Mesh(
      new THREE.IcosahedronGeometry(8000, 3),
      new THREE.ShaderMaterial({
        uniforms: { ...SKY_U, uSunDir: U.uSunDir, uTime: U.uTime, uNoiseTex: { value: LOOK_NEW ? noiseTex() : null }, uDeepK: this.domeDeep, uSeaTime: SEA_U.uSeaTime, uInSea: this.inSea, uSeaLevel: U.uSeaLevel, uWaterShallow: U.uWaterShallow, uWaterDeep: U.uWaterDeep, uWaterDensity: U.uWaterDensity, uNight: U.uNight },
        side: THREE.BackSide,
        depthWrite: false,
        depthTest: false,
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main() {
            vDir = position;
            vec4 p = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.0);
            gl_Position = p.xyww;
          }`,
        fragmentShader: /* glsl */ `
          varying vec3 vDir;
          uniform vec3 uSunDir;
          uniform float uTime, uDeepK, uInSea, uSeaLevel, uNight, uWaterDensity;
          uniform vec3 uWaterShallow, uWaterDeep;
          ${SKY_GLSL}
          float hash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
          ${lk(/* glsl */ `uniform sampler2D uNoiseTex; uniform float uSeaTime;
          // the water ceiling's middle net (water.ts), for the vault beyond the ceiling's own mesh
          float vaultNet(vec2 p, float t) {
            vec2 q = p;
            q += 0.9 * vec2(sin(q.y * 0.9 + t * 0.9), cos(q.x * 0.8 - t * 0.7));
            q += 0.5 * vec2(sin(q.y * 2.1 - t * 1.3), cos(q.x * 1.9 + t * 1.1));
            float a = abs(sin(q.x * 1.2)) * abs(sin(q.y * 1.2));
            float b = abs(sin((q.x + q.y) * 0.85 + t * 0.4)) * abs(sin((q.x - q.y) * 0.85));
            return pow(1.0 - min(a, b), 7.0);
          }
          // §3.1 a watercolour sky: the gradient's bands wander, broad washes lie over it, pale blooms open in it
          vec3 skyWash(vec3 d) {
            vec2 q = d.xz / (abs(d.y) + 0.35);
            float w1 = texture2D(uNoiseTex, q * 0.11 + 0.37).r, w2 = texture2D(uNoiseTex, q * 0.045).g;
            float up = smoothstep(0.0, 0.2, d.y);
            vec3 c = skyGradient(normalize(vec3(d.x, d.y + (w1 - 0.5) * 0.14 * up, d.z)));
            c *= 1.0 + (w2 - 0.5) * 0.1 * up;
            return mix(c, uHorizon, smoothstep(0.55, 0.8, w1) * 0.14 * up);
          }`)}
          void main() {
            vec3 d = normalize(vDir);
            // in the sea there is no sky past the far water: what the haze of the sea comes to at its end (toon.ts
            // applyAtmosphereGlow), by the middle of the stretch looked through, up to the surface or down to the ceiling
            if (uInSea > 0.5) {
              float reach = min(260.0, (d.y > 0.0 ? uSeaLevel - cameraPosition.y : cameraPosition.y - (${CEIL.toFixed(1)})) / max(abs(d.y), 1e-3));
              // (toon.ts seenMid, the same sum: a hazed-out wall and the open water beside it are one blue)
              float k = max(reach * uWaterDensity, 1e-3), e = exp(-k), own = uSeaLevel - cameraPosition.y, mid = own - d.y * (1.0 / uWaterDensity - reach * e / (1.0 - e));
              gl_FragColor = vec4(mix(uWaterShallow, uWaterDeep, clamp(mid / 55.0, 0.0, 1.0)) * (0.35 + 0.65 * (1.0 - uNight * 0.75)), 1.0);
              return;
            }
            vec3 col = ${lk('skyWash(d)', 'skyGradient(d)')};${lk(/* glsl */ `
            // below the horizon and over the sea there is only water to see: past the edge of the shelf, where no bed is
            // drawn, the sky's haze came up through it as pale slabs with ruled sides
            if (uDeepK < 0.5) {
              vec3 sea = mix(uWaterShallow, uWaterDeep, 0.27) * (0.35 + 0.65 * (1.0 - uNight * 0.75));
              col = mix(col, sea, smoothstep(-0.004, -0.03, d.y) * step(uSeaLevel - 1.0, cameraPosition.y));
            }
            // the Dry Deep: off the edge of the floor the world falls away into dark water
            col = mix(col, vec3(0.05, 0.13, 0.58) * uZenith.b, uDeepK * smoothstep(0.0, -0.22, d.y));
            if (uDeepK > 0.01) {
              // §3.7 shafts as a backdrop: beams of the ceiling's light stand in the far water, all leaning one way,
              // brightest under the ceiling and gone before the floor; the spires stand dark in front of them
              float az = atan(d.z, d.x) / 6.2832, u = az + d.y * 0.11;
              float r1 = texture2D(uNoiseTex, vec2(u * 3.0, 0.37 + uTime * 0.004)).r;
              float r2 = texture2D(uNoiseTex, vec2(u * 8.0 + 0.5, 0.71 - uTime * 0.003)).g;
              float ray = smoothstep(0.46, 0.7, r1) * 0.7 + smoothstep(0.5, 0.7, r2) * 0.45;
              float band = smoothstep(-0.16, 0.1, d.y) * (1.0 - smoothstep(0.25, 0.7, d.y));
              col += vec3(0.3, 0.8, 0.86) * ray * band * 0.3 * uDeepK * (1.0 - uSkyNight * 0.8);
              // §6.6 the vault goes on past the ceiling's mesh: the same net of folds on the same plane, left to
              // perspective, so the water-sky between the far spires is thin streaks that fade into the haze
              if (d.y > 0.03) {
                float vt = (${CEIL.toFixed(1)} - cameraPosition.y) / d.y;
                vec2 hp = cameraPosition.xz + d.xz * vt;
                float vd = length(d.xz) * vt, rec = smoothstep(90.0, 480.0, vd);
                // the folds go under a pixel deep long before the haze: they hand over to a net three times
                // their size, which lies as long thin streaks
                float fine = 1.0 - smoothstep(330.0, 620.0, vd);
                // (the same fold as water.ts draws on the ceiling's mesh: 28 m across, bent by the same slow noise)
                vec2 vw = texture2D(uNoiseTex, hp * 0.0041 + vec2(uSeaTime * 0.0016, 0.0)).rg - 0.5;
                vec2 vq = hp + vw * 24.0;
                float nM = vaultNet(vec2(dot(vq, vec2(0.89, 0.45)), dot(vq, vec2(0.45, -0.89)) * 0.5) * 0.135 - 1.7, uSeaTime * 0.42) * fine;
                float nB = vaultNet(hp * 0.055 + 3.1, uSeaTime * 0.3);
                float vk = smoothstep(0.03, 0.12, d.y) * uDeepK * (1.0 - uSkyNight * 0.8);
                col *= 1.0 + (0.42 * smoothstep(0.25, 0.85, pow(nM, 0.3)) - 0.2 * fine + 0.2 * smoothstep(0.2, 0.8, pow(nB, 0.3)) - 0.08) * mix(1.0, 0.35, rec) * vk;
                col += vec3(0.55, 0.95, 0.95) * (smoothstep(mix(0.68, 0.8, rec), mix(0.86, 0.94, rec), nM) * mix(1.0, 0.36, rec) * 0.64 + smoothstep(0.62, 0.84, nB) * 0.3 * (1.0 - fine * 0.7)) * vk;
              }
            }`)}
            float sd = dot(d, uSunDir);
            // sun / moon: a clean toon disc with a soft bloom of light around it
            float disc = smoothstep(0.99905, 0.99935, sd);
            float halo = pow(max(sd, 0.0), 420.0) * 0.55 + pow(max(sd, 0.0), 36.0) * 0.22 + pow(max(sd, 0.0), 6.0) * 0.1;
            col += uGlow * halo;
            col = mix(col, uSunDisc, disc);
            // stars
            if (uSkyNight > 0.02 && d.y > 0.0) {
              vec3 cell = floor(d * 90.0);
              float h = hash3(cell);
              vec3 cp = (cell + 0.5 + 0.35 * (vec3(hash3(cell + 1.7), hash3(cell + 3.1), hash3(cell + 5.3)) - 0.5)) / 90.0;
              ${lk(/* glsl */ `// small and few, and only as the night comes on: at dusk a handful near the top of the sky
              // by full night they come down to the clouds, most of them points and one in eight a bright one
              float big = step(0.982, h);
              float s = (1.0 - smoothstep(0.0004 + 0.0006 * big, 0.0012 + 0.0012 * big, length(d - normalize(cp)))) * step(0.88, h) * (0.6 + 0.4 * big) * smoothstep(0.3, 0.95, uSkyNight) * smoothstep(0.02, mix(0.5, 0.22, uSkyNight), d.y);`,
              /* glsl */ `float s = smoothstep(0.004, 0.0015, length(d - normalize(cp))) * step(0.82, h);`)}
              float tw = 0.65 + 0.35 * sin(uTime * (1.0 + h * 3.0) + h * 40.0);
              col += vec3(0.8, 0.9, 1.0) * s * tw * uSkyNight * 1.6 * smoothstep(0.0, 0.2, d.y);
            }
            gl_FragColor = vec4(col, ${lk('1.0 - disc', '1.0')});
          }`,
      }),
    );
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -10;
    this.group.add(this.dome);

    // ---- the ringed planet
    this.planet = new THREE.Group();
    const R = 1050;
    const planetMat = new THREE.ShaderMaterial({
      uniforms: { ...SKY_U, uSunDir: U.uSunDir, uTime: U.uTime },
      vertexShader: /* glsl */ `
        varying vec3 vObj;
        varying vec3 vWDir;
        void main() {
          vObj = position;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWDir = wp.xyz - cameraPosition;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vObj;
        varying vec3 vWDir;
        uniform vec3 uSunDir;
        uniform float uTime;
        uniform mat4 modelMatrix;
        ${SKY_GLSL}
        float h1(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
        ${RING_ARCS}
        float ringDensity(float r) {
          float d = smoothstep(1.32, 1.4, r) * (1.0 - smoothstep(2.22, 2.3, r));
          ${lk('d *= ringArcs(r, 0.05);', 'd *= 0.55 + 0.45 * sin(r * 37.0) * sin(r * 11.0 + 1.0);')}
          d *= 1.0 - 0.9 * (smoothstep(1.74, 1.78, r) * (1.0 - smoothstep(1.84, 1.88, r)));
          return clamp(d, 0.0, 1.0);
        }
        vec3 bandCol(float b) {
          float hb = h1(b + 3.0);
          vec3 c1 = vec3(0.98, 0.84, 0.66), c2 = vec3(0.95, 0.62, 0.52), c3 = vec3(0.62, 0.78, 0.9), c4 = vec3(0.99, 0.93, 0.82), c5 = vec3(0.78, 0.6, 0.82);
          return hb < 0.25 ? c1 : hb < 0.45 ? c2 : hb < 0.62 ? c3 : hb < 0.85 ? c4 : c5;
        }
        void main() {
          ${lk(/* glsl */ `// the cel look's planet is a round ball: bands of cloud by latitude that wander and curl as they go round it,
          // each with a crisp edge, and paler streamers drawn along inside them
          vec3 n = normalize(vObj);
          vec3 p = n;
          float lon = atan(n.z, n.x);
          float lat = n.y + 0.07 * sin(lon * 3.0 + n.y * 8.0 + uTime * 0.01) + 0.04 * sin(lon * 7.0 - n.y * 13.0 + 1.3) + 0.02 * sin(lon * 15.0 + n.y * 21.0 + 2.1);
          float bf = lat * 7.0 + 0.5, bw = max(fwidth(n.y) * 10.0, 0.03);
          vec3 base = mix(bandCol(floor(bf)), bandCol(floor(bf) + 1.0), smoothstep(1.0 - bw, 1.0, fract(bf)));
          float streak = sin(lon * 5.0 + lat * 34.0 + 3.0 * sin(lon * 2.0 + lat * 9.0));
          base = mix(base, mix(base, vec3(1.0, 0.97, 0.95), 0.5), smoothstep(0.35, 0.5, streak) * 0.6);
          base = mix(base, base * 0.86, smoothstep(0.5 - bw, 0.5, fract(bf)) * 0.3);`, /* glsl */ `// faceted normal in the planet's own frame
          vec3 n = normalize(cross(dFdx(vObj), dFdy(vObj)));
          vec3 p = normalize(vObj);
          // bands by latitude, quantised per facet
          float lon = atan(n.z, n.x);
          float lat = n.y + 0.035 * sin(lon * 3.0 + uTime * 0.01) + 0.02 * sin(lon * 7.0 + 1.3);
          float b = floor(lat * 9.0 + 0.5);
          vec3 base = bandCol(b);
          base = mix(base, base * 0.86, step(0.5, fract(lat * 9.0 + 0.5)) * 0.35);`)}
          // the great storm
          vec2 sp = vec2((lon - 0.9) * 1.0, (n.y + 0.28) * 3.2);
          base = mix(base, vec3(0.93, 0.4, 0.36), smoothstep(0.34, 0.2, length(sp)));
          vec3 sunL = normalize((vec4(uSunDir, 0.0) * modelMatrix).xyz);
          float ndl = dot(n, sunL);
          float lit = smoothstep(-0.08, 0.1, ndl) * 0.75 + smoothstep(0.35, 0.5, ndl) * 0.25;
          // ring shadow across the globe
          if (abs(sunL.y) > 0.01) {
            float t = -p.y / sunL.y;
            if (t > 0.0) { vec3 q = p + sunL * t; lit *= 1.0 - 0.6 * ringDensity(length(q.xz)); }
          }
          vec3 col = base * (0.2 + 0.95 * lit);
          vec3 vd = normalize(vWDir);
          vec3 sky = skyGradient(vd);
          // by day the dark side melts into the blue, like a daytime moon
          float vis = mix(mix(0.3, 0.94, lit), mix(0.55, 1.0, lit), uSkyNight);
          vec3 viewN = normalize((modelMatrix * vec4(n, 0.0)).xyz);
          float limb = pow(1.0 - abs(dot(viewN, -vd)), 2.5);
          col = mix(sky, mix(col, sky * 1.15 + 0.08, 0.28 * (1.0 - uSkyNight * 0.6)), vis);
          col += limb * 0.18 * mix(vec3(1.0, 0.9, 0.8), vec3(0.6, 0.75, 1.0), uSkyNight) * (0.3 + 0.7 * lit);
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    const globe = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 6), planetMat);
    globe.renderOrder = -9;
    const ringGeo = new THREE.RingGeometry(1.32, 2.3, 120, 1);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.ShaderMaterial({
      uniforms: { ...SKY_U, uSunDir: U.uSunDir },
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec3 vObj;
        varying vec3 vWDir;
        void main() {
          vObj = position;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWDir = wp.xyz - cameraPosition;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vObj;
        varying vec3 vWDir;
        uniform vec3 uSunDir;
        uniform mat4 modelMatrix;
        ${SKY_GLSL}
        float h1(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
        ${RING_ARCS}
        void main() {
          float r = length(vObj.xz);
          float d = smoothstep(1.32, 1.4, r) * (1.0 - smoothstep(2.22, 2.3, r));
          ${lk('d *= ringArcs(r, fwidth(r) * 18.0);', 'd *= 0.6 + 0.4 * sin(r * 37.0) * sin(r * 11.0 + 1.0);')}
          d *= 1.0 - 0.92 * (smoothstep(1.74, 1.78, r) * (1.0 - smoothstep(1.84, 1.88, r)));
          vec3 col = mix(vec3(1.0, 0.9, 0.74), vec3(0.86, 0.72, 0.92), smoothstep(1.4, 2.2, r));
          col = mix(col, vec3(0.7, 0.86, 0.98), 0.5 * step(0.5, fract(r * 6.0)));
          // the planet's shadow falls across the rings
          vec3 sunL = normalize((vec4(uSunDir, 0.0) * modelMatrix).xyz);
          float bq = dot(vObj, sunL);
          float disc = bq * bq - (dot(vObj, vObj) - 1.0);
          float sh = (disc > 0.0 && (-bq - sqrt(disc)) > 0.0) ? 0.0 : 1.0;
          vec3 sky = skyGradient(normalize(vWDir));
          float vis = mix(0.7, 1.0, uSkyNight) * mix(0.25, 1.0, sh);
          gl_FragColor = vec4(mix(sky, col * (0.55 + 0.6 * sh), 0.85), clamp(d, 0.0, 1.0) * vis);
        }`,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.renderOrder = -8;
    this.planet.add(globe, ring);
    this.planet.scale.setScalar(R);
    this.planet.rotation.set(0.42, 0.3, -0.36);
    this.group.add(this.planet);

    // ---- clouds
    this.clouds = new THREE.Group();
    const cloudMat = new THREE.ShaderMaterial({
      uniforms: { ...SKY_U, uSunDir: U.uSunDir, uFogColor: U.uFogColor, uSunColor: U.uSunColor },
      vertexShader: /* glsl */ `
        varying vec3 vWPos;
        void main() {
          vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vWPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vWPos;
        uniform vec3 uSunDir, uFogColor, uSunColor, uCloudLit, uCloudShade;
        void main() {
          vec3 N = normalize(cross(dFdx(vWPos), dFdy(vWPos)));
          vec3 toC = vWPos - cameraPosition;
          float dist = length(toC);
          vec3 V = -toC / dist;
          float ndl = dot(N, uSunDir);
          float band = smoothstep(-0.12, 0.1, ndl) * 0.6 + smoothstep(0.32, 0.46, ndl) * 0.4;
          vec3 col = mix(uCloudShade, uCloudLit, band);
          col = mix(col, uCloudShade * 0.9, smoothstep(0.0, -0.6, N.y) * 0.5);
          // silver lining when the sun is behind
          float back = pow(max(dot(-V, uSunDir), 0.0), 5.0);
          col += uSunColor * pow(1.0 - abs(dot(N, V)), 2.0) * back * 0.9;
          float f = 1.0 - exp(-dist * 0.00022);
          col = mix(col, uFogColor, f * 0.85);
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    if (LOOK_NEW) {
      // §3.4: lobed cumulus baked by bearing, and the wind's streaks; both read the one haze
      const cu = { ...SKY_U, uSunDir: U.uSunDir, uFogColor: U.uFogColor, uFogSun: U.uFogSun, uSunColor: U.uSunColor, uFogDensity: U.uFogDensity };
      this.clouds.add(buildCumulus(cu, HAZE_PARS, true), buildStreaks(cu));
    }
    const r = rng(77);
    const variants = LOOK_NEW ? [] : [cloudGeometry(1, false), cloudGeometry(2, false), cloudGeometry(3, false), cloudGeometry(4, true)];
    const counts = [13, 13, 12, 12];
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), pv = new THREE.Vector3();
    variants.forEach((g, vi) => {
      const im = new THREE.InstancedMesh(g, cloudMat, counts[vi]);
      for (let i = 0; i < counts[vi]; i++) {
        const tower = vi === 3;
        const ang = r() * Math.PI * 2;
        const dist = tower ? 3200 + r() * 1800 : 420 + Math.pow(r(), 0.7) * 2300;
        const sc = tower ? 380 + r() * 420 : 55 + r() * 110 + dist * 0.03;
        const alt = tower ? 60 + r() * 120 : 230 + r() * 260 + dist * 0.05;
        pv.set(Math.cos(ang) * dist, alt, Math.sin(ang) * dist);
        q.setFromEuler(new THREE.Euler(0, r() * Math.PI * 2, 0));
        s.set(sc, sc * (tower ? 0.9 : 0.6 + r() * 0.25), sc * (0.8 + r() * 0.4));
        im.setMatrixAt(i, m4.compose(pv, q, s));
      }
      im.frustumCulled = false;
      im.renderOrder = -5;
      this.clouds.add(im);
    });
    this.group.add(this.clouds);

    // ---- far isles on the horizon: the rest of the world
    const fb = new Builder(5);
    const fr = rng(55);
    for (let i = 0; i < 11; i++) {
      const ang = (i / 11) * Math.PI * 2 + fr() * 0.4;
      const dist = 900 + fr() * 1500;
      const x = Math.cos(ang) * dist, z = Math.sin(ang) * dist;
      const w = 60 + fr() * 140, h = 30 + fr() * 150;
      const peaks = 1 + Math.floor(fr() * 3);
      for (let k = 0; k < peaks; k++) {
        const ox = (fr() - 0.5) * w * 1.3, oz = (fr() - 0.5) * w * 1.3, hh = h * (0.5 + fr() * 0.6);
        fb.cone(w * (0.5 + fr() * 0.4), hh, 7, (p) => (p.y > hh * 0.55 ? 0x9a8f86 : p.y > 8 ? 0x4fae5c : 0xf2dfa0), T(x + ox, -3, z + oz, 0, fr() * 6, 0), { jitter: 0.08, wobble: w * 0.12 });
      }
    }
    const farIsles = this.farIsles = new THREE.Mesh(LOOK_NEW ? farIslesGeometry() : fb.build(), toonMaterial({ rim: 0.2, noWater: true, far: true }));
    farIsles.name = 'far-isles';
    this.group.add(farIsles);

    // ---- sun light (shadow caster)
    this.sunLight = new THREE.DirectionalLight(0xffffff, 1);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(shadowSize, shadowSize);
    const sc = this.sunLight.shadow.camera;
    sc.left = -46; sc.right = 46; sc.top = 46; sc.bottom = -46; sc.near = 1; sc.far = 320;
    this.sunLight.shadow.bias = -0.0006;
    this.sunLight.shadow.normalBias = 0.35;
    this.group.add(this.sunLight, this.sunLight.target);
  }

  /** Drive lighting and sky from the clock. focus = the point shadows centre on. */
  /** 0..1 how stormy it is where the camera stands (set by the weather view) */
  storm = 0;

  update(env: Env, camera: THREE.Camera, focus: THREE.Vector3, dt: number): void {
    const n = env.night, g = env.golden * (1 - n), d = Math.max(0, 1 - n - g);
    env.lightDir(this.sunDir);
    env.planetDir(this.planetDir);

    // Dry Deep blend: below the ceiling and not in a water column
    const targetDeep = camera.position.y < CEIL - 1 ? 1 : 0;
    // (a cut, a whistle or Unstuck is not a rise through the water: the blend is for that, and on a slow machine it hung
    //  the Deep's rippling vault over a noon camp for half a minute. Out in the air there is nothing left to blend)
    const cut = this.eye.distanceToSquared(camera.position) > 144 || camera.position.y > U.uSeaLevel.value;
    this.eye.copy(camera.position);
    this.deepK = cut ? targetDeep : this.deepK + (targetDeep - this.deepK) * Math.min(1, dt * 2.5);
    if (Math.abs(targetDeep - this.deepK) < 0.004) this.deepK = targetDeep;
    const k = this.deepK;
    const dayAmt = 1 - n * 0.8;

    blend(SKY_U.uZenith.value, DAY.zenith, GOLD.zenith, NIGHT.zenith, d, g, n);
    blend(SKY_U.uMid.value, DAY.mid, GOLD.mid, NIGHT.mid, d, g, n);
    blend(SKY_U.uHorizon.value, DAY.horizon, GOLD.horizon, NIGHT.horizon, d, g, n);
    blend(SKY_U.uGlow.value, DAY.glow, GOLD.glow, NIGHT.glow, d, g, n);
    blend(SKY_U.uSunDisc.value, 0xfffbe8, 0xffe2a8, 0xeaf2ff, d, g, n, 1 + 2.2 * (1 - n));
    blend(SKY_U.uCloudLit.value, DAY.cloudLit, GOLD.cloudLit, NIGHT.cloudLit, d, g, n);
    blend(SKY_U.uCloudShade.value, DAY.cloudShade, GOLD.cloudShade, NIGHT.cloudShade, d, g, n);
    SKY_U.uSkyNight.value = n;
    blend(SEA_U.uSkyZenith.value, DAY.seaZen, GOLD.seaZen, NIGHT.seaZen, d, g, n);
    blend(SEA_U.uSkyHorizon.value, DAY.seaHor, GOLD.seaHor, NIGHT.seaHor, d, g, n);

    // surface rig
    blend(U.uSunColor.value, DAY.sun, GOLD.sun, NIGHT.sun, d * DAY.sunK, g * GOLD.sunK, n * NIGHT.sunK);
    blend(U.uAmbSky.value, DAY.ambSky, GOLD.ambSky, NIGHT.ambSky, d * DAY.ambSkyK, g * GOLD.ambSkyK, n * NIGHT.ambSkyK);
    blend(U.uAmbGround.value, DAY.ambGround, GOLD.ambGround, NIGHT.ambGround, d * DAY.ambGroundK, g * GOLD.ambGroundK, n * NIGHT.ambGroundK);
    U.uShadeFloor.value.setRGB(0.026 * d + 0.03 * g + 0.008 * n, 0.016 * d + 0.014 * g + 0.012 * n, 0.042 * d + 0.05 * g + 0.05 * n);
    blend(U.uFogColor.value, DAY.fog, GOLD.fog, NIGHT.fog, d, g, n);
    blend(U.uFogSun.value, DAY.fogSun, GOLD.fogSun, NIGHT.fogSun, d, g, n);
    // the colour script (palettes.ts): the place the lens is in, laid over the hour; at dusk half of it, by night none
    if (LOOK_NEW && k < 1) skyPalette(camera.position.x, camera.position.z, (d + g * 0.4) * (1 - this.storm), { zenith: SKY_U.uZenith.value, mid: SKY_U.uMid.value, horizon: SKY_U.uHorizon.value, sun: U.uSunColor.value, shade: U.uAmbSky.value });
    // §3.2 law 8: the haze is the sky's own horizon, a step toward its blue, so far isles fade into the sky they stand against
    if (LOOK_NEW) U.uFogColor.value.copy(SKY_U.uHorizon.value).lerp(SKY_U.uMid.value, 0.3);
    blend(U.uRimColor.value, DAY.rim, GOLD.rim, NIGHT.rim, d, g, n);
    // §2.6c: figures take a warm fill as the sky dims, by night and under the sea's ceiling
    U.uCharLift.value.setRGB(1.0, 0.8, 0.58).multiplyScalar(0.9 * Math.max(n * 0.4, this.deepK * 0.3));
    U.uSunDir.value.copy(this.sunDir);
    U.uFogDensity.value = 0.0015;
    U.uNight.value = n;
    U.uShadowK.value = 1;
    // §2.8: lamp pools show at dusk and night; the sun washes them out by day
    if (LOOK_NEW) U.uLampK.value = 0.1 + 0.9 * Math.min(1, n * 1.25 + g * 0.35);

    // Dry Deep rig
    if (k > 0.001) {
      ca.set(DEEP.sun).multiplyScalar(DEEP.sunK * (0.3 + 0.7 * dayAmt));
      U.uSunColor.value.lerp(ca, k);
      ca.set(DEEP.ambSky).multiplyScalar(DEEP.ambSkyK * (0.55 + 0.45 * dayAmt));
      U.uAmbSky.value.lerp(ca, k);
      ca.set(DEEP.ambGround).multiplyScalar(DEEP.ambGroundK);
      U.uAmbGround.value.lerp(ca, k);
      ca.set(DEEP.fog).multiplyScalar(0.45 + 0.55 * dayAmt);
      U.uFogColor.value.lerp(ca, k);
      U.uFogSun.value.lerp(ca, k);
      ca.set(DEEP.rim);
      U.uRimColor.value.lerp(ca, k);
      let thick = 0.0052;
      if (LOOK_NEW) {
        // each place of the Deep has its own light, shade and air (palettes.ts)
        const p = deepPalette(camera.position.x, camera.position.z);
        U.uSunColor.value.lerp(ca.copy(p.sun).multiplyScalar(0.3 + 0.7 * dayAmt), k);
        U.uAmbSky.value.lerp(ca.copy(p.sky).multiplyScalar(0.55 + 0.45 * dayAmt), k);
        U.uAmbGround.value.lerp(p.ground, k);
        U.uShadeFloor.value.lerp(ca.copy(p.sky).multiplyScalar(0.09), k);
        U.uFogColor.value.lerp(ca.copy(p.air).multiplyScalar(0.45 + 0.55 * dayAmt), k);
        U.uFogSun.value.lerp(ca, k);
        U.uRimColor.value.lerp(p.rim, k);
        thick = p.thick;
      }
      // beyond the cube the Deep fades into dark water, with a faint band of light where sea meets floor
      const dk = 0.5 + 0.5 * dayAmt;
      SKY_U.uZenith.value.lerp(ca.set(0x0a1a52).multiplyScalar(dk), k);
      SKY_U.uMid.value.lerp(ca.set(0x123070).multiplyScalar(dk), k);
      SKY_U.uHorizon.value.lerp(ca.set(0x2456a0).multiplyScalar(dk), k);
      SKY_U.uGlow.value.lerp(ca.set(0x123070).multiplyScalar(dk), k);
      if (LOOK_NEW) {
        // the standing sea round the Deep glows: the far wall is the lightest thing in the frame after the ceiling
        // (in the colour of the air of the place, so the ground fades into it)
        const air = deepPalette(camera.position.x, camera.position.z).air;
        SKY_U.uZenith.value.lerp(ca.set(0x1a6aa4).lerp(air, 0.6).multiplyScalar(dk), k);
        SKY_U.uMid.value.lerp(ca.copy(air).multiplyScalar(1.12 * dk), k);
        SKY_U.uHorizon.value.lerp(ca.copy(air).multiplyScalar(dk), k);
        SKY_U.uGlow.value.lerp(ca, k);
      }
      SKY_U.uSunDisc.value.multiplyScalar(1 - k);
      // the Deep's light falls at a slant (cel look), so a pillar throws a shadow as long as half its height across the floor
      if (LOOK_NEW) this.tmp.set(-0.5, 1, -0.34).normalize(); else this.tmp.set(0.18, 1, 0.12).normalize();
      U.uSunDir.value.lerp(this.tmp, k).normalize();
      U.uFogDensity.value = THREE.MathUtils.lerp(0.0015, thick, k);
      U.uNight.value = n * (1 - k * 0.5);
      U.uShadowK.value = 1 - k * 0.35;
    }

    // weather: a storm overhead turns the day slate-blue (never grey, never black)
    const st = this.storm * (1 - k);
    if (st > 0.001) {
      const dim = 1 - st * 0.5;
      SKY_U.uZenith.value.lerp(ca.set(0x1c2f66).multiplyScalar(0.5 + 0.5 * dayAmt), st * 0.85);
      SKY_U.uMid.value.lerp(ca.set(0x34508a).multiplyScalar(0.5 + 0.5 * dayAmt), st * 0.85);
      SKY_U.uHorizon.value.lerp(ca.set(0x6a88b0).multiplyScalar(0.5 + 0.5 * dayAmt), st * 0.8);
      SKY_U.uGlow.value.multiplyScalar(1 - st * 0.7);
      SKY_U.uSunDisc.value.multiplyScalar(1 - st * 0.9);
      SKY_U.uCloudLit.value.lerp(ca.set(0x7a8cb8).multiplyScalar(0.5 + 0.5 * dayAmt), st * 0.8);
      SKY_U.uCloudShade.value.lerp(ca.set(0x2e3c6a).multiplyScalar(0.5 + 0.5 * dayAmt), st * 0.8);
      SEA_U.uSkyZenith.value.multiplyScalar(dim); SEA_U.uSkyHorizon.value.multiplyScalar(dim);
      U.uSunColor.value.multiplyScalar(1 - st * 0.55);
      U.uAmbSky.value.lerp(ca.set(0x3a5a9a).multiplyScalar(0.9 * (0.5 + 0.5 * dayAmt)), st * 0.6);
      U.uFogColor.value.lerp(ca.set(0x5a78a8).multiplyScalar(0.45 + 0.55 * dayAmt), st * 0.85);
      U.uFogSun.value.lerp(U.uFogColor.value, st * 0.8);
      U.uFogDensity.value *= 1 + st * 2.4;
      U.uShadowK.value *= 1 - st * 0.5;
      if (LOOK_NEW) {
        // §3.6: a storm is depth in bands of one deep blue, not a grey wash: the sky dark overhead and brighter at
        // the horizon, the air the horizon's own colour and only a little thicker, so the near sea stays dark and
        // saturated and the far sea lifts to the sky
        const dl = 0.5 + 0.5 * dayAmt;
        SKY_U.uZenith.value.lerp(ca.set(0x0c1a5a).multiplyScalar(dl), st * 0.85);
        SKY_U.uMid.value.lerp(ca.set(0x1b3c92).multiplyScalar(dl), st * 0.85);
        SKY_U.uHorizon.value.lerp(ca.set(0x3d6cc0).multiplyScalar(dl), st * 0.8);
        SKY_U.uCloudLit.value.lerp(ca.set(0x9ab0ea).multiplyScalar(dl), st * 0.6);
        SKY_U.uCloudShade.value.lerp(ca.set(0x2a3c8c).multiplyScalar(dl), st * 0.6);
        U.uFogColor.value.copy(SKY_U.uHorizon.value).lerp(SKY_U.uMid.value, 0.3);
        U.uFogSun.value.copy(U.uFogColor.value);
        U.uFogDensity.value *= (1 + st * 0.9) / (1 + st * 2.4);
      }
    }

    // sky objects follow the camera
    this.dome.position.set(0, 0, 0);
    this.planet.position.copy(camera.position).addScaledVector(this.planetDir, 6000);
    this.clouds.position.set(0, 0, 0);
    this.clouds.rotation.y = env.time * 0.0012;
    // under the sea's ceiling no sky shows: the cumulus are not drawn there
    this.domeDeep.value = this.deepK;
    if (LOOK_NEW) { const open = this.deepK < 0.98 && this.inSea.value < 0.5; this.clouds.visible = this.planet.visible = open; if (this.farIsles) this.farIsles.visible = open; }

    // shadow camera: centred on the focus, snapped to texels to stop shimmer
    const L = this.sunLight;
    if (LOOK_NEW) {
      const half = this.deepK > 0.5 ? SHADOW_HALF_DEEP : SHADOW_HALF, sc = L.shadow.camera;
      if (sc.right !== half) { sc.left = sc.bottom = -half; sc.right = sc.top = half; sc.updateProjectionMatrix(); }
    }
    const size = (L.shadow.camera.right - L.shadow.camera.left) / L.shadow.mapSize.x;
    if (LOOK_NEW) {
      // the sun creeps every frame and the map's grid turned with it, so every shadow edge crawled: its shadow stands
      // still and moves on in steps under a texel wide (0.4 degrees: 4 cm at the tip of a 6 m palm's shadow), and the
      // map follows the hero in whole texels of its own axes, not of the world's
      if (this.shadowDir.dot(U.uSunDir.value) < 0.999976) this.shadowDir.copy(U.uSunDir.value);
      const D = this.shadowDir;
      this.sR.set(0, 1, 0).cross(D).normalize(); this.sU.copy(D).cross(this.sR);
      const a = Math.round(focus.dot(this.sR) / size) * size, b = Math.round(focus.dot(this.sU) / size) * size, c = Math.round(focus.dot(D));
      this.tmp.copy(this.sR).multiplyScalar(a).addScaledVector(this.sU, b).addScaledVector(D, c);
      L.target.position.copy(this.tmp);
      L.position.copy(this.tmp).addScaledVector(D, 150);
    } else {
      this.tmp.copy(focus);
      this.tmp.x = Math.round(this.tmp.x / size) * size;
      this.tmp.y = Math.round(this.tmp.y / size) * size;
      this.tmp.z = Math.round(this.tmp.z / size) * size;
      L.target.position.copy(this.tmp);
      L.position.copy(this.tmp).addScaledVector(U.uSunDir.value, 150);
    }
    L.target.updateMatrixWorld();
  }

  get planetDirection(): THREE.Vector3 { return this.planetDir; }
  get sunDirection(): THREE.Vector3 { return this.sunDir; }
}
