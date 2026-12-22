// Sky dome, sun and moon, painted clouds, and the time-of-day palette that
// drives every light and haze uniform in the game.

import * as THREE from 'three';
import { stormFront } from '../core/storm-front.ts';
import { G, GLSL_COMMON, globalUniforms } from '../gfx/globals.ts';
import { clamp01, lerp, smoothstep } from '../core/math.ts';
import { WIND_UNIT } from '../core/wind.ts';
import type { TimePhase } from '../../cuts/types.ts';

interface Key {
  h: number;
  sun: [number, number, number]; // HDR key light colour
  ambSky: [number, number, number];
  ambGround: [number, number, number];
  fog: [number, number, number];
  fogSun: [number, number, number];
  zenith: [number, number, number];
  horizon: [number, number, number];
  cloudLit: [number, number, number];
  cloudShade: [number, number, number];
  fogDensity: number;
  stars: number;
  exposure: number;
}

const c = (hex: number, mul = 1): [number, number, number] => {
  const col = new THREE.Color(hex); // sRGB hex -> linear working space
  return [col.r * mul, col.g * mul, col.b * mul];
};

// Hand-keyed palettes. A warm key and a cool fill, judged against photographs of the Tian Shan in summer (never
// against a painting): the sky's fill is a pale blue, the land's bounce from below is the meadow's olive, the haze is
// a pale grey-blue that the sun warms, and a cloud's shade is blue-grey. Violet is in the dusk's sky only, never in
// the shade of the land or the air over it.
const KEYS: Key[] = [
  { h: 0, sun: c(0x8fb0ff, 0.42), ambSky: c(0x2c3f7a, 0.55), ambGround: c(0x1c2440, 0.5), fog: c(0x1b2a52), fogSun: c(0x3a4f8a), zenith: c(0x070b1e), horizon: c(0x1d2c56), cloudLit: c(0x5b6ea8), cloudShade: c(0x141a36), fogDensity: 0.0016, stars: 1, exposure: 1.25 },
  { h: 4.6, sun: c(0x8fb0ff, 0.4), ambSky: c(0x2f4380, 0.55), ambGround: c(0x1c2440, 0.5), fog: c(0x22315c), fogSun: c(0x44508a), zenith: c(0x080c22), horizon: c(0x24305c), cloudLit: c(0x5b6ea8), cloudShade: c(0x161c3a), fogDensity: 0.0017, stars: 1, exposure: 1.25 },
  { h: 5.7, sun: c(0xff8a5c, 0.9), ambSky: c(0x5a62a4, 0.75), ambGround: c(0x383844, 0.6), fog: c(0x8a8cb0), fogSun: c(0xffa070), zenith: c(0x2b3a78), horizon: c(0xf0a088), cloudLit: c(0xffb090), cloudShade: c(0x4a4a72), fogDensity: 0.0019, stars: 0.25, exposure: 1.1 },
  { h: 6.6, sun: c(0xffa868, 2.7), ambSky: c(0x6f88d4, 0.9), ambGround: c(0x4e4c50, 0.6), fog: c(0xaab6d0), fogSun: c(0xffc890, 1.3), zenith: c(0x2f62c4), horizon: c(0xf2c8b0), cloudLit: c(0xffe2c0), cloudShade: c(0x7e86a4), fogDensity: 0.0018, stars: 0, exposure: 1.12 },
  { h: 7.4, sun: c(0xffcc92, 3.0), ambSky: c(0x7ea4e0, 1.0), ambGround: c(0x5c5e50, 0.62), fog: c(0xaec6e0), fogSun: c(0xffe0b8, 1.25), zenith: c(0x1e5cce), horizon: c(0xb4d2f0), cloudLit: c(0xfff6ea), cloudShade: c(0x8c98b0), fogDensity: 0.0014, stars: 0, exposure: 1.05 },
  { h: 12, sun: c(0xfff2dc, 3.2), ambSky: c(0x82aae4, 0.98), ambGround: c(0x606450, 0.62), fog: c(0xb4cce2), fogSun: c(0xf4eede, 1.1), zenith: c(0x1c5cce), horizon: c(0xb8d6f2), cloudLit: c(0xffffff), cloudShade: c(0x96a2b6), fogDensity: 0.0011, stars: 0, exposure: 1 },
  { h: 16.5, sun: c(0xffdca6, 3.2), ambSky: c(0x7ea2dc, 0.95), ambGround: c(0x605e4c, 0.62), fog: c(0xb2c6dc), fogSun: c(0xffe2b8, 1.25), zenith: c(0x2262c8), horizon: c(0xbcd4ec), cloudLit: c(0xfff2dc), cloudShade: c(0x8e98ae), fogDensity: 0.0013, stars: 0, exposure: 1.04 },
  // (18.6 and 19.7, the light's pass 2: the haze toward the sun was blue mixed with peach, which passes through mauve
  // on the way, and the shade's fill leaned to violet, so a brown in shade went plum. The air toward the sun is gold
  // now, the haze and the fill a grey-blue with no red in it, and a cloud's shade slate: in the photographs of a
  // summer evening in the Tian Shan the far ridges are blue-grey and the shade on the earth is brown-grey)
  { h: 18.6, sun: c(0xffb468, 3.6), ambSky: c(0x6890c8, 0.95), ambGround: c(0x5a5240, 0.6), fog: c(0x9cb2c8), fogSun: c(0xffcc88, 1.6), zenith: c(0x3a66b8), horizon: c(0xf6caa0), cloudLit: c(0xffd6a8), cloudShade: c(0x78869c), fogDensity: 0.0014, stars: 0, exposure: 1.18 },
  { h: 19.7, sun: c(0xff6a3a, 1.9), ambSky: c(0x5a6ca2, 0.8), ambGround: c(0x423e3c, 0.6), fog: c(0x8690a6), fogSun: c(0xff9458, 1.3), zenith: c(0x26347e), horizon: c(0xf08a62), cloudLit: c(0xff9468), cloudShade: c(0x4a4866), fogDensity: 0.002, stars: 0.15, exposure: 1.15 },
  { h: 20.6, sun: c(0x7f8fe0, 0.32), ambSky: c(0x3c468e, 0.7), ambGround: c(0x26244a, 0.55), fog: c(0x3a3a78), fogSun: c(0x7a4a78), zenith: c(0x0f1640), horizon: c(0x4a3a78), cloudLit: c(0x6a5a98), cloudShade: c(0x1c1c44), fogDensity: 0.002, stars: 0.6, exposure: 1.2 },
  { h: 21.6, sun: c(0x8fb0ff, 0.42), ambSky: c(0x2c3f7a, 0.55), ambGround: c(0x1c2440, 0.5), fog: c(0x1b2a52), fogSun: c(0x3a4f8a), zenith: c(0x070b1e), horizon: c(0x1d2c56), cloudLit: c(0x5b6ea8), cloudShade: c(0x141a36), fogDensity: 0.0016, stars: 1, exposure: 1.25 },
  { h: 24, sun: c(0x8fb0ff, 0.42), ambSky: c(0x2c3f7a, 0.55), ambGround: c(0x1c2440, 0.5), fog: c(0x1b2a52), fogSun: c(0x3a4f8a), zenith: c(0x070b1e), horizon: c(0x1d2c56), cloudLit: c(0x5b6ea8), cloudShade: c(0x141a36), fogDensity: 0.0016, stars: 1, exposure: 1.25 },
];

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  gl_Position = p.xyww;
}`;

const SKY_FRAG = /* glsl */ `
${GLSL_COMMON}
varying vec3 vDir;
uniform vec3 uZenith, uHorizon, uCloudLit, uCloudShade, uSunPos, uMoonPos;
uniform float uStars, uSunVis;
// a storm seen from far off: xy the way to it over the ground, z the sine of its top's height at its middle
// (0: none), w its half width in the sky (radians)
uniform vec4 uFront;

// The clouds are masses with a lit side and a shaded one, in two kinds.
//
// The banks: cumulus standing on a flat base beyond the ranges, seen from the side, which is how the eye meets a
// cloud in a valley. They are too far off to pass overhead, and the valley is small beside their distance, so they
// are laid on the sky by bearing and height and only drift with the wind. A bank's outline is a height for each
// bearing with the billows' field biting into it; its form is the same field lit from the sun's side, so every
// billow has a bright shoulder and a shaded hollow.
//
// The deck: the cumulus over the valley, the ones whose shadows cross the ground (cloudField). They are seen from
// underneath and drawn where the eye looks up; low in the sky they give way to the banks.

// One row of banks. k: how many times the field repeats round the horizon (whole, so it joins). base: the height
// its feet stand at. tall: how high its highest head reaches above that. seed: which line of the field it reads.
// Returns x how lit (0 shade to 1 sunlit), y the height within the bank (0 its foot to 1 its head), z how much cloud.
vec3 bankRow(vec3 dir, float k, float base, float tall, float seed, float cover) {
  float y = (dir.y - base) / tall;
  if (y < -0.25 || y > 1.25) return vec3(0.0);
  float u = atan(dir.z, dir.x) / 6.2831853 + uCloud.x * 0.01 * k;
  float x = u * k;
  // the head's height at this bearing: long swells with clear sky between, and shoulders on each swell
  float swell = textureLod(uCloudTex, vec2(x, seed), 0.0).a;
  float lump = textureLod(uCloudTex, vec2(x * 3.0, seed + 0.37), 0.0).r;
  float head = smoothstep(0.42 - cover * 0.3, 0.86 - cover * 0.3, swell + (lump - 0.5) * 0.3) * (0.6 + 0.5 * lump);
  if (head < 0.02) return vec3(0.0);
  // the billows, as wide as they are tall
  vec2 q = vec2(x, dir.y * k * 0.19);
  float b1 = textureLod(uCloudTex, q * 3.0 + vec2(0.0, seed), 0.0).g;
  float b2 = textureLod(uCloudTex, q * 7.0 + vec2(seed, 0.3), 0.0).g;
  float b3 = textureLod(uCloudTex, q * 17.0, 0.0).b;
  float bil = (b1 - 0.5) * 0.3 + (b2 - 0.5) * 0.14 + (b3 - 0.5) * 0.05;
  float inside = head * (1.0 + bil * 1.5) + bil * 0.25 - y;
  float a = smoothstep(0.0, 0.07, inside) * smoothstep(-0.12, 0.03, y + bil * 0.3);
  if (a < 0.004) return vec3(0.0);
  // the same billows a little toward the sun: where the field falls away that way, this point faces the light
  float side = dot(vec2(-dir.z, dir.x), uSunDir.xz) > 0.0 ? 1.0 : -1.0;
  vec2 ql = q + vec2(side * 0.012, 0.014);
  float l1 = textureLod(uCloudTex, ql * 3.0 + vec2(0.0, seed), 0.0).g;
  float l2 = textureLod(uCloudTex, ql * 7.0 + vec2(seed, 0.3), 0.0).g;
  float ht = saturate(y / max(head, 0.08));
  float lit = 0.36 + ht * 0.34 + ((b1 - l1) * 1.5 + (b2 - l2) * 0.7) + smoothstep(0.3, 0.0, inside) * 0.2;
  return vec3(saturate(lit), ht, a);
}

void main() {
  vec3 dir = normalize(vDir);
  float h = dir.y;
  float hh = max(h, 0.0);
  // base gradient, painted in three bands. The middle of the sky is the zenith paled by the air, not the horizon and
  // the zenith mixed: at dusk that mix of peach and deep blue is a mauve that no evening sky has, and it filled every
  // gap between the clouds
  float tz = pow(hh, 0.5);
  vec3 mid = mix(uZenith, uFogColor, 0.55);
  vec3 sky = mix(mix(uHorizon, mid, saturate(tz * 2.2)), uZenith, saturate(tz * 1.6 - 0.6));
  sky = mix(sky, uZenith * 0.8, smoothstep(0.5, 1.0, hh) * 0.5);

  float sd = dot(dir, uSunPos);
  float md = dot(dir, uMoonPos);
  float sdk = saturate(sd);
  // the sun in the air: a broad warm bloom round it that is widest when it is low, and a hot core
  float low = 1.0 - smoothstep(0.1, 0.6, uSunPos.y);
  vec3 glowCol = mix(uHorizon, uFogSun, 0.6);
  sky = mix(sky, glowCol, (pow(sdk, 14.0) * 0.45 + pow(sdk, 4.0) * 0.22 * low) * uSunVis);
  sky += uFogSun * (pow(sdk, 90.0) * 0.6 + pow(sdk, 420.0) * 1.4) * uSunVis;

  // stars
  if (uStars > 0.01 && h > 0.0) {
    vec2 sp = dir.xz / (0.35 + hh) * 190.0;
    vec2 cell = floor(sp);
    float rnd = hash12(cell);
    vec2 off = vec2(hash12(cell + 7.1), hash12(cell + 3.7)) - 0.5;
    float d = length(fract(sp) - 0.5 - off * 0.7);
    float tw = 0.7 + 0.3 * sin(uTime * (1.5 + rnd * 3.0) + rnd * 40.0);
    float star = smoothstep(0.09, 0.0, d) * step(0.86, rnd) * tw;
    sky += vec3(0.85, 0.9, 1.0) * star * uStars * 2.2 * smoothstep(0.0, 0.25, h);
    // the Milky Way: a soft band of paint
    float band = exp(-pow(dot(dir, normalize(vec3(0.6, 0.35, -0.72))) * 3.4, 2.0));
    sky += vec3(0.16, 0.2, 0.36) * band * uStars * (0.35 + 0.65 * texture2D(uNoiseTex, dir.xz * 1.6).r);
  }

  // moon
  float moon = smoothstep(0.99915, 0.99935, md);
  float crater = texture2D(uNoiseTex, dir.xy * 9.0).r;
  sky += vec3(0.95, 0.98, 1.1) * moon * (1.2 + crater * 0.9) * (1.0 - uSunVis) * 1.6;
  sky += vec3(0.25, 0.35, 0.6) * pow(saturate(md), 90.0) * (1.0 - uSunVis) * 0.5;

  // sun disc
  float disc = smoothstep(0.99965, 0.9998, sd);
  sky += uSunColor * disc * 7.0 * uSunVis;

  // what a cloud's two sides are: the sunlit side takes the key's own warmth, the shade the sky's fill
  vec3 cLit = uCloudLit * (1.0 + 0.55 * uSunVis);
  vec3 cShade = uCloudShade;
  vec3 slate = vec3(0.32, 0.34, 0.44);

  // high cirrus: thin combed streaks far above the cumulus
  if (h > 0.03) {
    vec2 cu = (uCamPos.xz + dir.xz * (2400.0 / max(h, 0.05))) * 0.00007 + uCloud.xy * 0.4;
    float ci = texture2D(uCloudTex, cu * vec2(1.0, 3.2)).b * texture2D(uCloudTex, cu * 0.37 + 0.2).a;
    sky = mix(sky, cLit * 0.9, smoothstep(0.34, 0.66, ci) * 0.3 * smoothstep(0.03, 0.3, h) * (1.0 - uWeather.w));
  }

  // the banks, the farthest row first
  for (int i = 0; i < 2; i++) {
    vec3 fb = i == 0 ? bankRow(dir, 3.0, -0.03, 0.36, 0.61, uCloud.z + 0.14) : bankRow(dir, 5.0, 0.0, 0.2, 0.23, uCloud.z);
    if (fb.z > 0.0) {
      vec3 cc = mix(cShade * mix(0.8, 1.0, fb.y), cLit, smoothstep(0.22, 0.86, fb.x));
      // toward the sun their thin edges burn
      cc += uFogSun * pow(sdk, 6.0) * (1.0 - fb.z * 0.6) * 0.8 * uSunVis;
      cc = mix(cc, cc * slate, uWeather.w);
      // they are far: the air between pales them toward the horizon's own colour, most at their feet
      float air = (i == 0 ? 0.34 : 0.2) + 0.45 * exp(-hh * 11.0);
      cc = mix(cc, mix(uFogColor, uFogSun, pow(sdk, 5.0) * 0.6), air);
      sky = mix(sky, cc, fb.z * 0.97);
    }
  }

  // the deck over the valley, seen from underneath
  float up = smoothstep(0.1, 0.32, h);
  if (up > 0.0) {
    float t = (420.0 - uCamPos.y) / h;
    vec2 p = uCamPos.xz + dir.xz * t;
    vec2 cuv = p * 0.00042 + uCloud.xy;
    float raw = texture2D(uCloudTex, cuv).r;
    float bil = texture2D(uCloudTex, cuv * 3.1 + vec2(0.31, 0.17) - uCloud.xy * 0.5).g;
    float det = texture2D(uCloudTex, cuv * 6.3 - uCloud.xy * 1.7).b;
    // billows bite into the edge so the silhouette is cauliflower, not fog
    float shape = raw + (bil - 0.5) * 0.2 + (det - 0.5) * 0.09;
    float th = cloudThreshold();
    float dens = smoothstep(th - 0.01, th + 0.07, shape);
    // under a storm the deck is shut: no blue stands between its masses, only thinner, paler cloud
    dens = mix(dens, 1.0, uWeather.w * 0.9);
    float core = smoothstep(th + 0.02, th + 0.3, shape);
    // light: the side facing the sun is thin and bright, the far side and the belly go to shade
    float toward = texture2D(uCloudTex, cuv + uSunDir.xz * 0.045).r;
    float lit = saturate(0.78 - core * 0.55 + (raw - toward) * 3.2 + (bil - 0.5) * 0.5);
    lit = smoothstep(0.2, 0.75, lit);
    vec3 cc = mix(cShade, cLit, lit);
    // silver lining toward the sun
    cc += uFogSun * pow(sdk, 10.0) * (1.0 - dens * 0.6) * 0.9 * uSunVis;
    cc = mix(cc, cc * slate, uWeather.w);
    sky = mix(sky, cc, dens * up);
  }

  // a storm standing off (Gate 4, B10): a shelf of cloud that way, its top a billowed line that is highest at
  // its middle, its crown in the light, its body slate going darker to its foot, a paler roll along its front,
  // rain hanging under it, and lightning walking inside it
  float frontFoot = 0.0;
  if (uFront.z > 0.001) {
    vec2 hd = normalize(dir.xz + vec2(1e-5, 0.0));
    float ang = atan(hd.x * uFront.y - hd.y * uFront.x, dot(hd, uFront.xy));
    float wide = 1.0 - smoothstep(uFront.w * 0.3, uFront.w, abs(ang));
    if (wide > 0.0) {
      // the line of its top in wide heads, and billows in the sky's own two directions biting into it (noise along
      // the horizon alone drew its crown as upright streaks, like an aurora)
      float n1 = texture2D(uCloudTex, vec2(ang * 0.11, 0.37) + uCloud.xy * 0.3).r;
      vec2 bu = vec2(ang, h) * 0.9 + uCloud.xy * 0.5;
      float b1 = texture2D(uCloudTex, bu).g;
      float b2 = texture2D(uCloudTex, bu * 2.6 + 0.3).b;
      float edge = uFront.z * pow(wide, 0.6) * (0.72 + 0.5 * n1);
      float f = (edge - h) + (b1 - 0.5) * 0.13 * (0.5 + uFront.z) + (b2 - 0.5) * 0.025;
      float body = smoothstep(-0.008, 0.02, f);
      float depth = saturate(f / max(edge, 0.05));
      vec3 dark = mix(cShade, uFogColor, 0.3) * vec3(0.3, 0.33, 0.43);
      vec3 crown = mix(cShade * 0.9, cLit, 0.35 + 0.35 * uSunVis);
      // its crown takes the light along its billowed top, and all of it goes to slate a quarter of the way down
      // (lighting each billow by the noise's own slope cut the crown into a quilt of white chips: not that)
      vec3 fcol = mix(dark, crown, (1.0 - smoothstep(0.02, 0.26, depth + (b2 - 0.5) * 0.08)) * 0.85);
      fcol = mix(fcol, dark * 1.7, (1.0 - smoothstep(0.0, 0.08, abs(depth - 0.45 - (n1 - 0.5) * 0.25))) * 0.4);
      // its underside is laid in long rolls, so a storm that fills the frame is still a thing with form
      fcol *= 0.72 + 0.56 * texture2D(uCloudTex, vec2(ang * 0.5 + uCloud.x, depth * 1.2 + n1 * 0.3)).g * smoothstep(0.1, 0.4, depth);
      float shafts = smoothstep(0.55, 1.0, depth) * (0.45 + 0.55 * texture2D(uCloudTex, vec2(ang * 5.0, 0.6 + h * 0.2)).r);
      fcol = mix(fcol, mix(dark, uFogColor * 0.55, 0.5), shafts * 0.6);
      float tick = floor(uTime * 5.0);
      float bolt = step(0.94, hash12(vec2(tick, 3.7)));
      float at = (hash12(vec2(tick, 9.1)) - 0.5) * uFront.w * 1.1;
      fcol += vec3(0.5, 0.58, 0.9) * bolt * exp(-pow((ang - at) * 5.0, 2.0)) * smoothstep(0.08, 0.4, depth) * (1.0 - smoothstep(0.5, 0.95, depth)) * 0.6;
      sky = mix(sky, fcol, body);
      // the second roll (Gate 4, B10: a real shelf has two): lower, nearer and paler, running wider than the shelf
      // above it, its top a smooth lip catching the light, its face stepped back into shade under the lip, and a
      // dark gap of slate between it and the shelf
      float wide2 = 1.0 - smoothstep(uFront.w * 0.5, uFront.w * 0.98, abs(ang));
      float n2 = texture2D(uCloudTex, vec2(ang * 0.07 + 0.5, 0.71) + uCloud.xy * 0.2).g;
      float edge2 = uFront.z * pow(wide2, 0.8) * (0.34 + 0.18 * n2);
      float f2 = (edge2 - h) + (b1 - 0.5) * 0.03 * uFront.z + (b2 - 0.5) * 0.012 + (texture2D(uCloudTex, bu * vec2(0.6, 3.0) + 0.7).r - 0.5) * 0.018;
      float body2 = smoothstep(-0.004, 0.01, f2) * smoothstep(0.0, 0.15, uFront.z);
      float d2 = saturate(f2 / max(edge2, 0.03));
      float lip = 1.0 - smoothstep(0.0, 0.3, d2);
      // (its face: lit grey under the lip going to the slate of its foot, in long smooth bands along it)
      vec3 roll = mix(dark * 1.2, mix(crown, dark * 1.6, 0.6), lip * lip * 0.6 + 0.12 * (1.0 - smoothstep(0.3, 0.8, d2)));
      roll *= 0.82 + 0.3 * texture2D(uCloudTex, vec2(ang * 0.35 + uCloud.x, d2 * 2.2 + n2 * 0.4)).g;
      float gap = (1.0 - smoothstep(0.0, 0.05, -f2)) * step(f2, 0.0) * body;
      sky = mix(sky, sky * 0.62, gap * 0.7);
      sky = mix(sky, roll, body2 * 0.92);
      frontFoot = max(wide, wide2 * 0.8) * smoothstep(0.0, 0.08, uFront.z);
    }
  }

  // haze band welding sky to the far hills
  vec3 fc = mix(uFogColor, uFogSun, pow(sdk, 5.0) * 0.75);
  // under a storm standing off the far air is its rain, not the day's haze
  fc = mix(fc, mix(cShade, uFogColor, 0.3) * vec3(0.36, 0.39, 0.5), frontFoot * 0.75);
  float band = exp(-max(h, 0.0) * 9.0);
  sky = mix(sky, fc, band * 0.92);
  if (h < 0.0) sky = fc;
  sky += vec3(0.75, 0.82, 1.0) * uWeather.y * 1.6;
  gl_FragColor = vec4(sky, 1.0);
}`;

export class Sky {
  readonly mesh: THREE.Mesh;
  /** Hours 0..24. */
  hour = 8.7;
  /** Game hours per real second. */
  rate = 24 / (22 * 60);
  /** Extra darkness multiplier applied by storms (0..1). */
  storm = 0;
  exposure = 1;
  private uniforms: Record<string, THREE.IUniform>;
  private sunPos = new THREE.Vector3();
  private moonPos = new THREE.Vector3();
  private tmp: Key = { ...KEYS[0] };
  private cloudOffset = new THREE.Vector2(0.13, 0.42);
  private greyed = new THREE.Color();

  constructor() {
    this.uniforms = {
      ...globalUniforms(),
      uZenith: { value: new THREE.Color() },
      uHorizon: { value: new THREE.Color() },
      uCloudLit: { value: new THREE.Color() },
      uCloudShade: { value: new THREE.Color() },
      uSunPos: { value: this.sunPos },
      uMoonPos: { value: this.moonPos },
      uStars: { value: 0 },
      uSunVis: { value: 1 },
      uFront: { value: new THREE.Vector4(1, 0, 0, 1) },
    };
    const geo = new THREE.IcosahedronGeometry(1, 4);
    const mat = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, depthTest: true });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1000;
    this.update(0);
  }

  get phase(): TimePhase {
    const h = this.hour;
    if (h >= 5 && h < 7) return 'dawn';
    if (h >= 7 && h < 19) return 'day';
    if (h >= 19 && h < 21) return 'dusk';
    return 'night';
  }

  /** Direction toward the sun for a given hour (may be below the horizon). */
  static sunAt(hour: number, out: THREE.Vector3): THREE.Vector3 {
    const a = ((hour - 6) / 14) * Math.PI;
    // rises east-south-east, culminates in the south, sets west-south-west
    out.set(Math.cos(a), Math.sin(a) * 1.05, 0.62 * Math.max(0, Math.sin(a)) + 0.32);
    if (hour < 6 || hour > 20) {
      // under the earth
      const n = hour < 6 ? (hour + 4) / 10 : (hour - 20) / 10;
      out.set(-Math.cos(n * Math.PI), -Math.sin(n * Math.PI) * 0.9 - 0.02, 0.3);
    }
    return out.normalize();
  }

  private sample(h: number): Key {
    let i = 0;
    while (i < KEYS.length - 2 && KEYS[i + 1].h <= h) i++;
    const a = KEYS[i];
    const b = KEYS[i + 1];
    const t = clamp01((h - a.h) / (b.h - a.h));
    const o = this.tmp;
    const mix3 = (k: 'sun' | 'ambSky' | 'ambGround' | 'fog' | 'fogSun' | 'zenith' | 'horizon' | 'cloudLit' | 'cloudShade'): void => {
      o[k] = [lerp(a[k][0], b[k][0], t), lerp(a[k][1], b[k][1], t), lerp(a[k][2], b[k][2], t)];
    };
    mix3('sun');
    mix3('ambSky');
    mix3('ambGround');
    mix3('fog');
    mix3('fogSun');
    mix3('zenith');
    mix3('horizon');
    mix3('cloudLit');
    mix3('cloudShade');
    o.fogDensity = lerp(a.fogDensity, b.fogDensity, t);
    o.stars = lerp(a.stars, b.stars, t);
    o.exposure = lerp(a.exposure, b.exposure, t);
    return o;
  }

  update(dt: number): void {
    this.hour = (this.hour + dt * this.rate + 24) % 24;
    const h = this.hour;
    const k = this.sample(h);
    Sky.sunAt(h, this.sunPos);
    Sky.sunAt((h + 12) % 24, this.moonPos);
    // the moon rides a little higher and to the north-east so ridges silhouette
    this.moonPos.set(this.moonPos.x * 0.8 + 0.25, Math.abs(this.moonPos.y) * 0.9 + 0.28, -0.55).normalize();
    const sunUp = smoothstep(-0.04, 0.06, this.sunPos.y);
    // key light: the sun by day, the moon by night; swap while both are dim
    const light = G.uSunDir.value;
    if (sunUp > 0.5) light.copy(this.sunPos);
    else light.copy(this.moonPos);
    if (light.y < 0.12) {
      light.y = 0.12;
      light.normalize();
    }
    const st = this.storm;
    const dim = (1 - st * 0.72) * 0.6;
    // (Gate 4, B9: in a storm at dawn or dusk the clouds stood pink and gold with blue between them and the cliffs
    // were lit ember red, like a fair sunset while it poured. Under a storm the hour's colour goes out of the key,
    // the clouds, the zenith and the horizon: each keeps its own brightness and turns to the storm's slate)
    const slate = (c: THREE.Color, t: number, r: number, g: number, b: number): THREE.Color => {
      const l = c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722;
      return c.lerp(this.greyed.setRGB(l * r, l * g, l * b), t);
    };
    slate(G.uSunColor.value.setRGB(k.sun[0] * dim, k.sun[1] * dim, k.sun[2] * dim), st * 0.88, 0.9, 0.97, 1.12);
    G.uAmbSky.value.setRGB(k.ambSky[0], k.ambSky[1], k.ambSky[2]).multiplyScalar((1 - st * 0.35) * 0.95);
    G.uAmbGround.value.setRGB(k.ambGround[0], k.ambGround[1], k.ambGround[2]).multiplyScalar((1 - st * 0.3) * 0.95);
    const fog = G.uFogColor.value.setRGB(k.fog[0], k.fog[1], k.fog[2]);
    fog.lerp(new THREE.Color(0.2, 0.23, 0.32), st * 0.75);
    G.uFogSun.value.setRGB(k.fogSun[0], k.fogSun[1], k.fogSun[2]).lerp(fog, st * 0.8);
    G.uFog.value.x = k.fogDensity * (1 + st * 2.2);
    G.uWeather.value.z = k.stars;
    G.uWeather.value.w = st;
    slate((this.uniforms.uZenith.value as THREE.Color).setRGB(k.zenith[0], k.zenith[1], k.zenith[2]).multiplyScalar(1 - st * 0.6), st * 0.8, 0.86, 0.94, 1.2);
    (this.uniforms.uHorizon.value as THREE.Color).setRGB(k.horizon[0], k.horizon[1], k.horizon[2]).lerp(fog, st * 0.9);
    slate((this.uniforms.uCloudLit.value as THREE.Color).setRGB(k.cloudLit[0], k.cloudLit[1], k.cloudLit[2]), st * 0.92, 0.9, 0.96, 1.14);
    slate((this.uniforms.uCloudShade.value as THREE.Color).setRGB(k.cloudShade[0], k.cloudShade[1], k.cloudShade[2]), st * 0.85, 0.88, 0.95, 1.17);
    this.uniforms.uStars.value = k.stars * (1 - st);
    this.uniforms.uSunVis.value = sunUp * (1 - st * 0.9);
    this.exposure = k.exposure;
    // the storm seen from far off (Gate 4, B10): a mass 260 m high and 190 m across where the weather says it
    // stands, as it looks from the lens: the way to it, the height of its top and its width in the sky
    {
      const cam = G.uCamPos.value, dx = stormFront.x - cam.x, dz = stormFront.z - cam.z, d = Math.hypot(dx, dz) || 1;
      const fk = stormFront.k;
      const top = fk > 0.005 ? Math.sin(Math.atan(260 / Math.max(d - 60, 30)) * (0.25 + 0.75 * fk)) * Math.min(1, fk * 3) : 0;
      const half = Math.min(2.7, Math.atan(190 / Math.max(d, 40)) + 0.25 + 0.45 * fk);
      (this.uniforms.uFront.value as THREE.Vector4).set(dx / d, dz / d, top, half);
      // its shade on the land: all it covers, out to 180 m from its middle at first and 480 m when it is a wall;
      // and the whole valley's key drops by up to two fifths under the high cloud that runs ahead of it, with the
      // sky's own light a little down and colder
      G.uFrontShade.value.set(stormFront.x, stormFront.z, 180 + 300 * fk, Math.min(1, fk * 1.4));
      G.uSunColor.value.multiplyScalar(1 - 0.4 * fk ** 1.5);
      G.uAmbSky.value.multiplyScalar(1 - 0.12 * fk);
      G.uAmbGround.value.multiplyScalar(1 - 0.15 * fk);
      // the sun behind it is hidden: its disc and its shafts go, and the land's key drops to a third
      if (top > 0) {
        const s = this.sunPos, sl = Math.hypot(s.x, s.z) || 1;
        const ang = Math.abs(Math.atan2((s.x * dz - s.z * dx) / (sl * d), (s.x * dx + s.z * dz) / (sl * d)));
        const wide = 1 - smoothstep(half * 0.3, half, ang);
        const cover = wide * (1 - smoothstep(top * wide ** 0.6 * 0.75, top * wide ** 0.6 * 1.1 + 0.02, s.y));
        G.uSunColor.value.multiplyScalar(1 - 0.65 * cover);
        this.uniforms.uSunVis.value *= 1 - cover;
      }
    }

    // clouds drift with the wind
    const w = G.uWind.value;
    const lv = Math.min(w.z / WIND_UNIT, 1.8);
    this.cloudOffset.x += w.x * dt * 0.0016 * (0.6 + lv);
    this.cloudOffset.y += w.y * dt * 0.0016 * (0.6 + lv);
    G.uCloud.value.x = this.cloudOffset.x;
    G.uCloud.value.y = this.cloudOffset.y;
  }
}
