import { BOG_WATER_Y } from '../world/layout.ts';
// Sky dome and the turning day: one place that decides every light colour.
import * as THREE from 'three';
import { clamp, lerp, sat, smoothstep } from '../core/math.ts';
import { airAt, plainAir } from './air.ts';
import type { Air } from './air.ts';
import { G } from './globals.ts';
import { westernCloud } from './western-cloud.ts';
import { bankShader, cloudHash } from './cloud-bank.ts';
import { LOOK, LOOK_DEFINES } from './look.ts';

/** The haze of the plain day (globals.ts uFog.x); a country's air thickens or thins it. */
const FOG_THIN = 0.0015;

const skyVert = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * viewMatrix * vec4(position * 1800.0 + cameraPosition, 1.0);
  gl_Position = p.xyww;
}
`;
const skyFrag = /* glsl */ `${LOOK_DEFINES}
uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uHorizonSun; uniform vec3 uSunDisk; uniform vec3 uTrueSun;
uniform vec3 uCloudLit; uniform vec3 uCloudShade; uniform vec3 uFogColor; uniform vec3 uFogSun; uniform vec3 uMoonDir;
uniform vec3 uCamPos;
uniform float uTime; uniform float uCover; uniform float uStars; uniform float uVeil; uniform float uCave;
uniform sampler2D uNoiseTex;
varying vec3 vDir;
#define sat(x) clamp(x, 0.0, 1.0)
${cloudHash}
#ifdef LOOK_CEL
${bankShader}
// A low bank hangs at a fixed altitude around the distant ranges. Its base
// drops below eye level as the player climbs. Crossing the map also changes
// which opening in the bank lies over any one mountain.
vec3 mountainClouds(vec3 behind, vec3 ray, float radius, float altitude, float count, float seed) {
  float horizontal = dot(ray.xz,ray.xz);
  float along = dot(uCamPos.xz,ray.xz);
  float discriminant = along * along + horizontal * (radius * radius - dot(uCamPos.xz,uCamPos.xz));
  float distanceToBank = (sqrt(max(0.0,discriminant)) - along) / max(horizontal,0.001);
  vec3 samplePoint = uCamPos + ray * distanceToBank;
  vec3 fromBank = normalize(vec3(samplePoint.x, samplePoint.y - altitude, samplePoint.z));
  float opacity;
  return cloudBank(behind, fromBank, count, 0.0, seed, 1.0, 0.0, opacity);
}
#endif
#ifdef LOOK_CEL
${westernCloud}
#endif
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  float sd = dot(d, uTrueSun);
  // horizon glows toward the sun
  vec3 hor = mix(uHorizon, uHorizonSun, pow(sat(sd * 0.5 + 0.5), 3.0));
  vec3 col = mix(hor, uZenith, pow(sat(h * 1.05 + 0.02), 0.5));
  // stars
  if (uStars > 0.01) {
    vec3 sp = d * 120.0;
    vec3 g = floor(sp);
    float s = hash13(g);
    float r = length(fract(sp) - 0.5);
    float tw = 0.6 + 0.4 * sin(uTime * 2.0 + s * 80.0);
    col += vec3(0.9, 0.95, 1.0) * step(0.975, s) * smoothstep(0.22, 0.05, r) * tw * uStars * sat(h * 3.0) * 1.8;
  }
  // moon
  float md = dot(d, uMoonDir);
  col += vec3(0.85, 0.9, 1.0) * (smoothstep(0.9990, 0.9993, md) * 1.4 + pow(sat(md), 220.0) * 0.25) * uStars;
  // sun: a soft storybook disc with a wide glow
  float disc = smoothstep(0.99905, 0.99935, sd);
  col += uSunDisk * (disc * 6.0 + pow(sat(sd), 900.0) * 1.5 + pow(sat(sd), 48.0) * 0.32 + pow(sat(sd), 7.0) * 0.12);
#ifdef LOOK_CEL
  float day = 1.0 - uStars;
  float clear = day * (1.0-smoothstep(0.55,0.90,uCover)) * (1.0-uVeil);
  float aboveValley = max(0.0, uCamPos.y - 215.0) / 1600.0;
  // Humid air over the valley conceals the mountain banks. A climber rises
  // through it continuously, while the distant terrain remains the same.
  float highAir = smoothstep(0.042, 0.154, aboveValley) * smoothstep(0.06, 0.38, uTrueSun.y);
  float ridgeSky = smoothstep(-0.06,0.15,h + aboveValley);
  float blueAboveRidge = mix(smoothstep(0.01,0.23,h), ridgeSky, highAir);
  col = mix(col,uZenith * vec3(0.78,0.93,1.05),blueAboveRidge * clear * mix(0.72,0.87,highAir));
  // Above the humid valley the blue openings have less white inscatter.
  float summitAir = highAir * smoothstep(-0.06, 0.10, h + aboveValley);
  col *= mix(vec3(1.0), vec3(0.43, 0.78, 1.0), summitAir * clear);
  col *= mix(vec3(1.0), vec3(0.85, 0.91, 1.01), smoothstep(0.01, 0.56, h) * day);
  float sy = dot(col, vec3(0.30, 0.59, 0.11));
  col = mix(col, vec3(1.04, 1.0, 0.92) * max(sy, 0.23), uVeil * day * 0.89);
#elif defined(LOOK_INK)
  // the sky is a graded wash: the pigment settles into the paper's tooth, pools in soft blooms, and thins
  // toward the horizon until the paper shows
  {
    vec2 gp = d.xz / (abs(h) + 0.35);
    float grain = texture2D(uNoiseTex, gp * 2.6).g, bloom = texture2D(uNoiseTex, gp * 0.16 + 0.37).r;
    float day = 1.0 - uStars;
    col *= 0.955 + grain * 0.07 + (bloom - 0.5) * 0.14;
    float skyY = dot(col, vec3(0.3, 0.5, 0.2));
    col = mix(col, vec3(0.93, 0.89, 0.8) * max(skyY * 1.5, 0.2), (1.0 - smoothstep(0.0, 0.3, h)) * 0.3 * day);
    // and the brush was loaded at the top of the page: a deeper cobalt overhead
    col *= mix(vec3(1.0), vec3(0.66, 0.81, 1.05), smoothstep(0.05, 0.55, h) * day);
    // over land that still sleeps the sky is not painted yet either: warm paper with a breath of blue-grey in it.
    // It is washed in as the land round the hero wakes.
    float sy2 = dot(col, vec3(0.3, 0.5, 0.2));
    col = mix(col, vec3(1.08, 1.0, 0.87) * max(sy2 * 1.7, 0.3) + col * 0.12, uVeil * 0.94 * day);
  }
#endif
#ifdef LOOK_CEL
  if (h > -0.30 && h < 0.26 && clear * highAir > 0.01) {
    vec3 banks = mountainClouds(col, d, 1720.0, 274.0, 53.0, 18.7);
    banks = mountainClouds(banks, d, 1310.0, 379.0, 35.0, 82.6);
    col = mix(col, banks, clear * highAir * 0.91);
  }
#endif
  // clouds: two drifting layers, lit on the side that faces the sun
  if (h > -0.02) {
    vec2 p = d.xz / (h + 0.16);
    vec2 w = vec2(uTime * 0.0035, uTime * 0.0012);
    float a = texture2D(uNoiseTex, p * 0.21 + w).r;
    float b = texture2D(uNoiseTex, p * 0.37 - w * 1.7).g;
    float c = texture2D(uNoiseTex, p * 0.63 + w * 2.3).b;
    float dens = a * 0.62 + b * 0.28 + c * 0.14;
    float cov = 0.86 - uCover * 0.6;
    float m = smoothstep(cov, cov + 0.1, dens);
    // lit edge: compare with density a step toward the sun
    vec2 sdir = normalize(uTrueSun.xz + 0.0001) * 0.045;
    float a2 = texture2D(uNoiseTex, (p + sdir) * 0.21 + w).r * 0.62 + texture2D(uNoiseTex, (p + sdir) * 0.37 - w * 1.7).g * 0.28 + c * 0.14;
    float lit = smoothstep(-0.02, 0.07, dens - a2) * 0.75 + 0.25 * smoothstep(cov + 0.02, cov + 0.25, dens);
    vec3 cc = mix(uCloudShade, uCloudLit, lit);
    cc += uSunDisk * pow(sat(sd), 10.0) * 0.5;
    float fade = smoothstep(-0.02, 0.2, h);
#ifdef LOOK_CEL
    // A broad, shadowed overcast replaces the banks in rain. Keep a sky light behind it.
    float opacity;
    col = cloudBank(col, d, 39.0, 0.046, 12.6, 0.0, 0.0, opacity);
    col = cloudBank(col, d, 46.0, 0.107, 34.8, 0.0, 0.0, opacity);
    col = upperCloudBanks(col, d, 0.0, opacity);
    float cover = smoothstep(0.53, 0.89, uCover);
    col = mix(col, cc, cover * smoothstep(cov - 0.10, cov + 0.08, dens) * 0.93);
#elif defined(LOOK_INK)
    // a cloud is paper left unpainted: a crisp reserved shape, one grey-violet wash on its shade side, and the
    // sky's pigment pooled a little darker along its edge
    float edge = smoothstep(cov, cov + 0.028, dens);
    float pool = smoothstep(cov - 0.05, cov, dens) * (1.0 - edge);
    col *= 1.0 - 0.2 * pool * fade;
    float tone = smoothstep(0.3, 0.42, lit);
    float cy = dot(uCloudLit, vec3(0.3, 0.5, 0.2));
    vec3 paper = vec3(0.97, 0.94, 0.86) * cy * 1.05;
    vec3 body = mix(mix(paper, uCloudShade, 0.55) * vec3(0.94, 0.93, 1.04), paper, tone);
    // one dried edge: where the shade wash stopped, it left a darker line just inside the cloud's rim
    float dried = edge * (1.0 - smoothstep(cov + 0.03, cov + 0.075, dens)) * (1.0 - tone);
    body *= 1.0 - 0.2 * dried;
    body += uSunDisk * pow(sat(sd), 10.0) * 0.4;
    col = mix(col, body, edge * fade * 0.96);
#else
    col = mix(col, cc, m * fade * 0.94);
#endif
  }
#ifdef LOOK_CEL
  float evening = westernEvening(uTrueSun)*(1.0-smoothstep(.54,.86,uCover))*(1.0-uVeil);
  if (evening>0.001)
    col = mix(col,westernRadiance(col,westernCloudUV(d,uTrueSun),1.0,uSunDisk,uFogSun),evening);
#endif
  // the veil of mist over unwoken land eats the lower sky
  float sw = sat(sd); sw *= sw;
#ifdef LOOK_INK
  // (in the book the veil is only the foot of the sky: paper at the ridge, the wash above it left alone)
  col = mix(col, mix(uFogColor, uFogSun, sw * 0.75), uVeil * (1.0 - smoothstep(0.0, 0.2, h)));
#else
  col = mix(col, mix(uFogColor, uFogSun, sw * 0.75), uVeil * (1.0 - smoothstep(0.0, 0.42, h)) );
#endif
#ifdef LOOK_CEL
  // Seen from a summit, the optically thick valley air and its horizon
  // both sit below the eye. Keep light and cloud shape above that layer.
  float hazeHeight = h + aboveValley * clear * highAir;
  col = mix(col, uFogColor, 1.0 - smoothstep(-0.10, 0.03, hazeHeight));
#else
  col = mix(col, uFogColor, 1.0 - smoothstep(-0.10, 0.03, h));
#endif
  col = mix(col, vec3(0.0), uCave);
  gl_FragColor = vec4(col, 1.0);
}
`;

interface Key {
  e: number; // sun elevation (sin)
  zenith: number; horizon: number; horizonSun: number;
  sun: number; sunI: number; sky: number; skyI: number; ground: number; groundI: number;
  fog: number; fogSun: number; cloudLit: number; cloudShade: number; stars: number;
}
// Morning side of the day. Dusk borrows these and blushes them.
const KEYS: Key[] = [
  { e: -0.5, zenith: 0x070b22, horizon: 0x16213f, horizonSun: 0x1b2748, sun: 0x7f9fe0, sunI: 0.5, sky: 0x2a3d70, skyI: 0.55, ground: 0x10161f, groundI: 0.45, fog: 0x141d36, fogSun: 0x1c2a4c, cloudLit: 0x3a4a78, cloudShade: 0x141b33, stars: 1 },
  { e: -0.12, zenith: 0x0f1838, horizon: 0x2a3560, horizonSun: 0x5a4a78, sun: 0x8fa8e0, sunI: 0.45, sky: 0x33487e, skyI: 0.6, ground: 0x151c28, groundI: 0.5, fog: 0x232e52, fogSun: 0x4a4470, cloudLit: 0x54598c, cloudShade: 0x1b2340, stars: 0.8 },
  { e: -0.02, zenith: 0x27407c, horizon: 0x8a8fb8, horizonSun: 0xffa56b, sun: 0xff9a55, sunI: 0.75, sky: 0x5c75ae, skyI: 0.72, ground: 0x2b3440, groundI: 0.6, fog: 0x8d98bd, fogSun: 0xffb184, cloudLit: 0xffb597, cloudShade: 0x5a5f8e, stars: 0.0 },
  { e: 0.1, zenith: 0x3f77c6, horizon: 0xbfd2ea, horizonSun: 0xffd9a0, sun: 0xffc27a, sunI: 2.1, sky: 0x7d9fd6, skyI: 0.8, ground: 0x4a5a3c, groundI: 0.62, fog: 0xb8c9de, fogSun: 0xffdcaa, cloudLit: 0xfff0d6, cloudShade: 0x8fa3c9, stars: 0 },
  { e: 0.34, zenith: 0x2f7fda, horizon: 0xc4e2f6, horizonSun: 0xf4f0da, sun: 0xfff0cc, sunI: 2.5, sky: 0x8db6ea, skyI: 0.86, ground: 0x5d7340, groundI: 0.66, fog: 0xbfdcf0, fogSun: 0xfff2d2, cloudLit: 0xffffff, cloudShade: 0xa9bfdc, stars: 0 },
  { e: 0.8, zenith: 0x2a76d8, horizon: 0xbfe0f8, horizonSun: 0xe8f2f8, sun: 0xfff8e6, sunI: 2.65, sky: 0x97c0f0, skyI: 0.9, ground: 0x647a44, groundI: 0.7, fog: 0xc4e0f4, fogSun: 0xfff8e4, cloudLit: 0xffffff, cloudShade: 0xb4c8e0, stars: 0 },
];
const DUSK_TINT = { horizonSun: 0xff8f6a, sun: 0xff9160, fogSun: 0xffa888, cloudLit: 0xffb09a, zenith: 0x4a4fa6 };

const _a = new THREE.Color(), _b = new THREE.Color();
function mixHex(out: THREE.Color, a: number, b: number, t: number): THREE.Color {
  _a.setHex(a, THREE.SRGBColorSpace); _b.setHex(b, THREE.SRGBColorSpace);
  return out.copy(_a).lerp(_b, t);
}

/** A bank over the nearer shoulders can cross the next ridge. Opaque terrain
 * and trees in front of the cloud still occlude its depth-tested fragments. */
function windwardClouds(uniforms: Record<string, THREE.IUniform>): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, side: THREE.BackSide,
    vertexShader: `
      varying vec3 vWorld;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform float uTime, uCover, uVeil, uStars, uCave;
      uniform vec3 uCloudShade, uCloudLit, uTrueSun, uCamPos;
      uniform sampler2D uNoiseTex;
      varying vec3 vWorld;
      ${cloudHash}
      ${bankShader}
      void main() {
        float clear = (1.0-uStars) * (1.0-smoothstep(.55,.90,uCover)) * (1.0-uVeil) * (1.0-uCave);
        float air = smoothstep(305.0,440.0,uCamPos.y) * smoothstep(.06,.38,uTrueSun.y);
        float bearing = atan(vWorld.z,vWorld.x);
        float windward = .5 + .5 * sin(3.0*bearing-.6);
        float moisture = smoothstep(.18,.65,windward);
        float weather = clear * air * moisture;
        if (weather < .01) discard;
        float base = 416.0 + 20.0 * windward;
        vec3 direction = normalize(vec3(vWorld.x,vWorld.y-base,vWorld.z));
        float opacity;
        vec3 lit = cloudBank(vec3(0.0), direction, 39.0, 0.0, 35.3, 1.0, 0.0, opacity);
        if (opacity < .01) discard;
        // A warm silver edge on the lifted heads separates them from the
        // cooler mountain face, while the lower condensation line stays blue.
        float height = (vWorld.y - base) / 128.0;
        float brush = texture2D(uNoiseTex, vWorld.xz * .002 + vec2(0.0,height)).r;
        float head = smoothstep(.105,.19,height+.050*(brush-.5));
        vec3 light = mix(lit / opacity, uCloudLit * vec3(1.13,1.07,1.0), head * .85);
        gl_FragColor = vec4(light, opacity * weather * .94);
      }`,
  });
  const bank = new THREE.Mesh(new THREE.CylinderGeometry(795,795,190,96,1,true),mat);
  bank.position.y = 461;
  bank.name = 'windward-clouds';
  return bank;
}

export class Sky {
  readonly mesh: THREE.Mesh;
  /** 0..1, 0 = midnight, 0.25 = sunrise, 0.5 = noon. */
  // (half past seven: the sun has cleared the east hill, so the first page has light and shadow on it)
  tod = 0.3125;
  /** Seconds for a whole day. */
  dayLength = 26 * 60;
  running = true;
  cover = 0.42;
  /** 0..1 rain/overcast: greys the light and thickens cloud. */
  overcast = 0;
  /** 0..1 Mistfall: cold flat light everywhere. */
  mistfall = 0;
  /** 0..1 how much of the lower sky the mist hides around the camera. */
  veil = 0;
  /** 0..1 camera is under the hills. */
  cave = 0;
  /** The air of the country the eye stands in (render/air.ts), eased as you walk. */
  readonly air: Air = plainAir();
  private airTo: Air = plainAir();
  readonly trueSun = new THREE.Vector3();
  readonly moon = new THREE.Vector3();
  /** Sun elevation (sine). */
  elevation = 0;
  private u: Record<string, THREE.IUniform>;

  constructor() {
    this.u = {
      uZenith: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uHorizonSun: { value: new THREE.Color() },
      uSunDisk: { value: new THREE.Color() }, uTrueSun: { value: this.trueSun }, uMoonDir: { value: this.moon },
      uCloudLit: G.uCloudLit, uCloudShade: G.uCloudShade, uFogColor: G.uFogColor, uFogSun: G.uFogSun,
      uTime: G.uTime, uCamPos: G.uCamPos, uCover: G.uCloudCover, uStars: { value: 0 }, uVeil: G.uCloudVeil, uCave: { value: 0 }, uNoiseTex: G.uNoiseTex,
    };
    const geo = new THREE.IcosahedronGeometry(1, 4);
    const mat = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: skyVert, fragmentShader: skyFrag, side: THREE.BackSide, depthWrite: false, depthTest: true });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1000;
    this.mesh.name = 'sky';
    if (LOOK === 'cel') this.mesh.add(windwardClouds(this.u));
    this.update(0);
  }

  /** The sky can be visible beyond a cave mouth while cave lighting stays active. */
  revealCaveSky(viewOfOutside: number): void {
    this.u.uCave.value *= 1 - viewOfOutside;
  }

  update(dt: number): void {
    if (this.running) this.tod = (this.tod + dt / this.dayLength) % 1;
    // The Hollow's summer dusk still has a low, warm sun at half past six.
    // Ease the longer evening into the same night sky by mid-evening.
    const evening = LOOK === 'cel' ? smoothstep(0.51, 0.735, this.tod) * (1 - smoothstep(0.80, 0.92, this.tod)) : 0;
    const th = (this.tod - 0.25 - 0.039 * evening) * Math.PI * 2;
    // the sun rises in the east (+x), swings through the south (+z) and sets in the west
    const arc = Math.sin(th);
    // Once the coloured light of sunrise has passed, the higher summer
    // arc reaches into the meadow and throws individual tree shadows across
    // it. The disk, terrain shadows and reflections all follow this direction.
    const lift = LOOK === 'cel' ? 0.45 * (1 - arc) * smoothstep(0.12, 0.37, arc) : 0;
    // At 06:24 the clear sun is 21° high. The east ridge still shades
    // the lower stones as the first light reaches the exposed coping.
    const firstLight = LOOK === 'cel' && this.tod < 0.5
      ? 0.305 * smoothstep(-0.03, 0.10, arc) * (1 - smoothstep(0.13, 0.34, arc))
        * (1 - this.overcast) * (1 - this.mistfall)
      : 0;
    this.trueSun.set(Math.cos(th), arc * 0.86 + lift, arc * 0.42 + 0.22);
    const e = this.trueSun.y / this.trueSun.length();
    this.trueSun.y += firstLight;
    this.trueSun.normalize();
    this.elevation = this.trueSun.y;
    this.moon.set(-Math.cos(th) * 0.9, -Math.sin(th) * 0.8 + 0.25, -0.35).normalize();

    let i = 0;
    while (i < KEYS.length - 2 && e > KEYS[i + 1].e) i++;
    const a = KEYS[i], b = KEYS[i + 1];
    const t = sat((e - a.e) / (b.e - a.e));
    const dusk = this.tod > 0.5 ? smoothstep(0.42, 0.05, Math.abs(e - 0.02)) : 0;
    const u = this.u;
    const k = <K extends keyof Key>(key: K, out: THREE.Color) => mixHex(out, a[key] as number, b[key] as number, t);

    const zen = k('zenith', u.uZenith.value), hor = k('horizon', u.uHorizon.value), hs = k('horizonSun', u.uHorizonSun.value);
    const sun = k('sun', G.uSunColor.value), sky = k('sky', G.uSkyColor.value), gr = k('ground', G.uGroundColor.value);
    const fog = k('fog', G.uFogColor.value), fs = k('fogSun', G.uFogSun.value);
    const cl = k('cloudLit', u.uCloudLit.value), cs = k('cloudShade', u.uCloudShade.value);
    if (dusk > 0) {
      hs.lerp(_a.setHex(DUSK_TINT.horizonSun, THREE.SRGBColorSpace), dusk * 0.8);
      sun.lerp(_a.setHex(DUSK_TINT.sun, THREE.SRGBColorSpace), dusk * 0.7);
      fs.lerp(_a.setHex(DUSK_TINT.fogSun, THREE.SRGBColorSpace), dusk * 0.7);
      cl.lerp(_a.setHex(DUSK_TINT.cloudLit, THREE.SRGBColorSpace), dusk * 0.7);
      zen.lerp(_a.setHex(DUSK_TINT.zenith, THREE.SRGBColorSpace), dusk * 0.4);
      if (LOOK === 'cel') {
        const clear = dusk * (1 - this.overcast) * (1 - this.mistfall);
        sky.lerp(_a.setHex(0xae8fb9, THREE.SRGBColorSpace), clear * 0.83);
        gr.lerp(_a.setHex(0x8c6477, THREE.SRGBColorSpace), clear * 0.78);
        hor.lerp(_a.setHex(0xf5abaf, THREE.SRGBColorSpace), clear * 0.72);
        cs.lerp(_a.setHex(0x92789c, THREE.SRGBColorSpace), clear * 0.68);
      }
    }
    // Before the sun clears the hill the eastern sky is already a broad light
    // source. Its reflected pink warms the plaster while the sky side stays violet.
    const dawn = LOOK === 'cel' && this.tod < 0.5
      ? smoothstep(-0.095, 0.045, e) * (1 - smoothstep(0.13, 0.34, e)) * (1 - this.overcast) * (1 - this.mistfall)
      : 0;
    G.uDawn.value = dawn * (1 - this.cave);
    G.uAfterglow.value = LOOK === 'cel' && this.tod > 0.5
      ? smoothstep(-0.07,0.035,e) * (1-smoothstep(0.12,0.34,e))
        * (1-this.overcast) * (1-this.mistfall) * (1-this.cave)
      : 0;
    if (dawn > 0) {
      zen.lerp(_a.setHex(0x9286b4, THREE.SRGBColorSpace), dawn * 0.78);
      hor.lerp(_a.setHex(0xf5bdaf, THREE.SRGBColorSpace), dawn * 0.74);
      hs.lerp(_a.setHex(0xffd593, THREE.SRGBColorSpace), dawn * 0.91);
      cl.lerp(_a.setHex(0xffc899, THREE.SRGBColorSpace), dawn * 0.87);
      cs.lerp(_a.setHex(0xb695b3, THREE.SRGBColorSpace), dawn * 0.66);
      fog.lerp(_a.setHex(0xc0a8ba, THREE.SRGBColorSpace), dawn * 0.64);
      sky.lerp(_a.setHex(0xc5b4c7, THREE.SRGBColorSpace), dawn * 0.79);
      gr.lerp(_a.setHex(0x9a8563, THREE.SRGBColorSpace), dawn * 0.65);
    }
    const sunI = lerp(a.sunI, b.sunI, t), skyI = lerp(a.skyI, b.skyI, t) * (1 + dawn * 0.35), grI = lerp(a.groundI, b.groundI, t);
    (u.uSunDisk.value as THREE.Color).copy(sun).multiplyScalar(e > -0.08 ? 1 : 0);

    // overcast and Mistfall flatten and cool everything
    const grey = Math.max(this.overcast * 0.9, this.mistfall);
    if (grey > 0) {
      const l = (c: THREE.Color, amt: number, r = 0.82, g = 0.87, bl = 0.95) => {
        const y = c.r * 0.3 + c.g * 0.59 + c.b * 0.11;
        c.lerp(_a.setRGB(y * r, y * g, y * bl), amt);
      };
      l(zen, grey * 0.8); l(hor, grey * 0.8); l(hs, grey * 0.9); l(fog, grey * 0.7); l(fs, grey * 0.9); l(cl, grey * 0.6); l(cs, grey * 0.5);
      l(sky, grey * 0.5); l(sun, grey * 0.6);
      (u.uSunDisk.value as THREE.Color).multiplyScalar(1 - grey * 0.85);
    }
    if (this.overcast > 0) {
      // rain cloud is slate under a pale top and closes over most of the blue: a shower should be seen in the sky
      // before it is seen in the air
      const o = this.overcast;
      cl.multiplyScalar(1 - o * 0.2); cs.multiplyScalar(1 - o * 0.36); zen.multiplyScalar(1 - o * 0.24); hor.multiplyScalar(1 - o * 0.1);
    }
    if (this.mistfall > 0) {
      // Mistfall: the sky itself goes to mist
      const m = this.mistfall;
      zen.lerp(fog, m * 0.72); hor.lerp(fog, m * 0.92); hs.lerp(fog, m * 0.92); cl.lerp(fog, m * 0.5); cs.lerp(fog, m * 0.35);
    }
    // each country's own light: by day, on the surface, and less of it the greyer the weather
    {
      const eye = G.uCamPos.value;
      const clearMarsh = LOOK === 'cel'
        ? (0.20 + 0.80 * smoothstep(4, 52, eye.y - BOG_WATER_Y)) * smoothstep(0.08, 0.48, e)
          * (1 - this.overcast) * (1 - this.mistfall) * (1 - this.cave)
        : 0;
      const A = this.air, T = airAt(eye.x, eye.z, this.airTo, clearMarsh), k = Math.min(1, dt * 0.6);
      for (let j = 0; j < 3; j++) { A.sun[j] += (T.sun[j] - A.sun[j]) * k; A.sky[j] += (T.sky[j] - A.sky[j]) * k; A.fog[j] += (T.fog[j] - A.fog[j]) * k; }
      A.haze += (T.haze - A.haze) * k;
      const amt = smoothstep(-0.02, 0.2, e) * (1 - this.cave) * (1 - grey * 0.7), m = (v: number) => 1 + (v - 1) * amt;
      sun.r *= m(A.sun[0]); sun.g *= m(A.sun[1]); sun.b *= m(A.sun[2]);
      sky.r *= m(A.sky[0]); sky.g *= m(A.sky[1]); sky.b *= m(A.sky[2]);
      fog.r *= m(A.fog[0]); fog.g *= m(A.fog[1]); fog.b *= m(A.fog[2]);
      fs.r *= m(A.fog[0]); fs.g *= m(A.fog[1]); fs.b *= m(A.fog[2]);
      hor.r *= m(A.fog[0]); hor.g *= m(A.fog[1]); hor.b *= m(A.fog[2]);
      G.uFog.value.x = FOG_THIN * m(A.haze);
    }
    sun.multiplyScalar(sunI * (1 - grey * 0.6) * (1 - this.overcast * 0.4));
    sky.multiplyScalar(skyI * (1 - this.mistfall * 0.15));
    gr.multiplyScalar(grI);
    if (LOOK === 'cel') {
      // A storm removes ground bounce first. Sky-facing faces keep a cool key while
      // the faces below the canopy recede and unattenuated local lights read warm.
      const rain = this.overcast * smoothstep(-0.04, 0.22, e) * (1 - this.cave);
      sky.r *= 1 - rain * 0.54;
      sky.g *= 1 - rain * 0.38;
      sky.b *= 1 - rain * 0.17;
      gr.multiplyScalar(1 - rain * 0.65);
      fog.multiplyScalar(1 - rain * 0.27);
    }

    // shading uses the sun by day and the moon by night, swapping while both are dim
    const day = smoothstep(-0.1, -0.02, e);
    if (day > 0.5) G.uSunDir.value.copy(this.trueSun); else G.uSunDir.value.copy(this.moon);
    if (G.uSunDir.value.y < 0.06) { G.uSunDir.value.y = 0.06; G.uSunDir.value.normalize(); }
    // dip the light through the swap so it never pops
    const swap = Math.abs(day - 0.5) * 2;
    sun.multiplyScalar(0.25 + 0.75 * swap);

    u.uCover.value = clamp(this.cover + this.overcast * 0.72 + this.mistfall * 0.6, 0, 0.98);
    G.uFog.value.w = this.overcast;
    u.uStars.value = lerp(a.stars, b.stars, t) * (1 - grey);
    u.uVeil.value = Math.max(this.veil, this.mistfall * 0.9);
    u.uCave.value = this.cave;
  }

  /** 0 at night, 1 in full day. */
  get daylight(): number { return smoothstep(-0.08, 0.2, this.elevation); }
}
