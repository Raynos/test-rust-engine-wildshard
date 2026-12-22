// The land above: chunked heightfield mesh + its painterly ground shader, and the
// far country beyond the cube's edge (scenery only).
import * as THREE from 'three';
import { fbm, mulberry32, ridged, smoothstep } from '../core/math.ts';
import { rockCleavage } from '../art/rock-cleavage.ts';
import { Geo } from '../art/geo.ts';
import { toon } from '../render/toon.ts';
import { castShadow } from '../../cuts/engine.ts';
import { G } from '../render/globals.ts';
import { LOOK } from '../render/look.ts';
import { COMMON, FOG, GROVE_LIGHT, LIGHTING, UNIFORMS } from '../render/glsl.ts';
import { CELL, GRID_N, HOLE_A, HOLE_B } from './heights.ts';
import type { Heights } from './heights.ts';
import { BOG_WATER_Y, HALF, P, QUARRY_FLOOR_Y, ROADS, roadDist } from './layout.ts';
import type { Maps } from './maps.ts';
import { roadVerge } from './road-verge.ts';
import { appendTorSlate } from './tor-slate.ts';

const vert = /* glsl */ `
#ifdef LOOK_CEL
uniform sampler2D uMarshTex;
#endif
varying vec3 vWp;
varying vec3 vN;
#ifdef LOOK_CEL
varying vec2 vMarsh;
#endif
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWp = wp.xyz;
#ifdef LOOK_CEL
  vMarsh = texture2D(uMarshTex, vWp.xz / 500.0 + 0.5).rg;
#endif
  vN = normal;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const frag = /* glsl */ `
#define SURFACE
${UNIFORMS}
uniform sampler2D uBiomeTex;
uniform sampler2D uEarthTex;
uniform sampler2D uWetLampTex;
uniform sampler2D uMaskTex;
uniform vec3 uRockA; uniform vec3 uRockB; uniform vec3 uRockC; uniform vec3 uRockMoss;
uniform vec3 uDirtA; uniform vec3 uDirtB; uniform vec3 uMud; uniform vec3 uCobble;
uniform vec4 uBodies[8];
varying vec3 vWp;
varying vec3 vN;
#ifdef LOOK_CEL
varying vec2 vMarsh;
#endif
${COMMON}
${LIGHTING}
${GROVE_LIGHT}
${FOG}
#ifdef LOOK_CEL
uniform sampler2D uCleavage;
float wetLampGlint(vec2 tap, vec3 point, vec3 reflected) {
  vec4 lamp = texture2D(uWetLampTex, tap);
  vec3 toLamp = lamp.xyz - point;
  float align = dot(reflected, toLamp / max(length(toLamp), 0.01));
  return smoothstep(0.66, 0.96, align) * min(lamp.w * 5.0, 1.5);
}
#endif
void main() {
  vec3 N = normalize(vN);
  vec2 uv = clamp(worldUv(vWp), 0.002, 0.998);
  vec4 biome = texture2D(uBiomeTex, uv);
  vec4 mask = texture2D(uMaskTex, uv);
#ifdef LOOK_CEL
  float wheelWear = clamp((mask.r - 0.75) * 4.0, 0.0, 1.0);
  mask.r = min(mask.r / 0.75, 1.0);
#endif
  float n1 = texture2D(uNoiseTex, vWp.xz * 0.011).r;
  float n2 = texture2D(uNoiseTex, vWp.xz * 0.063).g;
  float n3 = texture2D(uNoiseTex, vWp.xz * 0.41).b;
  Place pl = placeAt(vWp);

  // grass in painted patches: a light and a dark tone with a soft stepped edge
  vec3 grass = biome.rgb;
  float pv = smoothstep(0.44, 0.56, n2 * 0.75 + n1 * 0.45 - 0.08);
  grass *= mix(0.84, 1.1, pv);
  grass = mix(grass, grass * vec3(1.16, 1.1, 0.74), smoothstep(0.58, 0.74, n1) * 0.55 * pl.wake);
  grass *= 0.93 + n3 * 0.14;

  // rock where it is steep: banded strata, moss on the ledges
  float slope = 1.0 - N.y;
  // stepped strata: each bed has its own tone, a shadow under its ledge and a lit lip, broken by joints
  float sy = vWp.y * 0.3 + n1 * 1.5 + (vWp.x - vWp.z) * 0.014;
  float bed = floor(sy), fr = fract(sy);
  float tone = fract(sin(bed * 12.9898) * 43758.5453);
  vec3 rock = mix(uRockB, uRockA, tone);
  rock = mix(rock, uRockC, step(0.74, tone) * 0.5);
  // a rock face wants a map that does not smear down the cliff: lean it over with height
  vec2 rp = vWp.xz + vWp.y * vec2(0.58, 0.81);
  float r1 = texture2D(uNoiseTex, rp * 0.37).b, r2 = texture2D(uNoiseTex, rp * 0.083).r;
  float near = 1.0 - smoothstep(30.0, 90.0, distance(vWp, uCamPos));
  rock *= 0.9 + r1 * 0.2;
  rock *= 1.0 - 0.3 * smoothstep(0.14, 0.0, fr);
  rock *= 1.0 + 0.12 * smoothstep(0.84, 1.0, fr);
  float joint = smoothstep(0.455, 0.5, abs(fract((vWp.x + vWp.z) * 0.13 + tone * 7.0 + n2 * 0.9) - 0.5));
  rock *= 1.0 - joint * 0.16;
  // close to: thin bedding lines inside each bed and chipped blocks of paler stone
  rock *= 1.0 - 0.13 * smoothstep(0.1, 0.02, fract(sy * 4.0 + r2 * 0.9)) * near;
  rock *= 1.0 + 0.1 * smoothstep(0.57, 0.6, r2 + (r1 - 0.5) * 0.12) * near;
  // upright joints, staggered from one thin bed to the next like laid stone (two sets, so a face of any bearing has one)
  float sb = floor(sy * 4.0 + r2 * 0.9);
  vec2 hn = normalize(N.xz + 1e-4);
  float ja = (vWp.x + vWp.z) * 0.45 + sb * 0.37, jb = (vWp.x - vWp.z) * 0.45 + sb * 0.61;
  float la = smoothstep(0.035, 0.012, abs(fract(ja) - 0.5)) * step(0.45, fract(sin((floor(ja) + sb * 17.0) * 12.9898) * 43758.5453)) * smoothstep(0.35, 0.7, abs(hn.x - hn.y) * 0.707);
  float lb = smoothstep(0.035, 0.012, abs(fract(jb) - 0.5)) * step(0.45, fract(sin((floor(jb) + sb * 23.0) * 78.233) * 43758.5453)) * smoothstep(0.35, 0.7, abs(hn.x + hn.y) * 0.707);
  rock *= 1.0 - 0.2 * max(la, lb) * near * smoothstep(0.3, 0.5, 1.0 - N.y);
  // right against a face: a few wandering cracks, where two low waves of noise cross level, pigment pooled in
  // patches a pace across, and grit; from the road none of it is drawn
  float hard = 1.0 - smoothstep(9.0, 30.0, distance(vWp, uCamPos));
  float k1 = texture2D(uNoiseTex, rp * 0.11 + 0.17).r, k2 = texture2D(uNoiseTex, rp * 0.047 + 0.31).b;
  float crackle = smoothstep(0.016, 0.004, abs(k1 - 0.5)) * smoothstep(0.4, 0.58, k2);
  rock *= 1.0 - 0.55 * crackle * hard;
  rock *= 1.0 + ((smoothstep(0.36, 0.64, k2) - 0.5) * 0.2 + (texture2D(uNoiseTex, rp * 0.9).a - 0.5) * 0.16) * hard;
  // where turf gives way to rock the ragged edge is cut on the leaned map too, so it breaks in clumps instead of running down the face in streaks
  float r3 = texture2D(uNoiseTex, rp * 0.063).g;
  float steep = smoothstep(0.1, 0.26, slope);
#ifdef LOOK_INK
  // in the book a bank stays turf until it is a true cliff, and its edge is one soft break, not streaks
  float rockAmt = smoothstep(0.43, 0.47, slope + (r3 - 0.5) * 0.16 + (mask.a - 0.5) * 0.1);
  // the beds of a cliff are close in tone: the line and the hachures draw it, not the stripes
  rock = mix(rock, mix(uRockB, uRockA, 0.62) * (0.92 + r1 * 0.16), 0.55);
  // a steep bank takes a deeper, cooler wash, laid in broad patches
  grass = mix(grass, grass * mix(vec3(0.78, 0.9, 0.84), vec3(0.92, 0.98, 0.9), smoothstep(0.4, 0.6, r3)), steep * 0.8);
#else
  float rockAmt = smoothstep(0.362, 0.388, slope + (mix(n2, r3, smoothstep(0.2, 0.36, slope)) - 0.5) * 0.24 + (mask.a - 0.5) * 0.1 + (r1 - 0.5) * 0.13);
  // steep grass goes tawny and breaks into sheep-track terraces before it gives way to rock
  float terr = smoothstep(0.3, 0.42, abs(fract(vWp.y * 0.46 + n1 * 1.6 + n2 * 0.35) - 0.5));
  grass = mix(grass, grass * mix(vec3(0.74, 0.82, 0.66), vec3(1.07, 1.0, 0.8), terr), steep * 0.85);
#endif
  // and the light and dark patches of a steep bank are painted on the leaned map
  grass *= mix(1.0, mix(0.9, 1.08, smoothstep(0.42, 0.58, r3 * 0.8 + r2 * 0.4)) / mix(0.84, 1.1, pv), smoothstep(0.2, 0.36, slope));
  // close to, painted tufts keep the turf from going to a blank wash where the blades thin out: little fans
  // of three strokes, each turned its own way, some lit and some in shade, on a map leaned over with height
  // so they hold their shape on a bank
  {
    vec2 tp = rp * 3.6;
    vec2 tc = floor(tp), tf = fract(tp);
    float th = fract(sin(dot(tc, vec2(127.1, 311.7))) * 43758.5453);
    vec2 td = tf - (vec2(fract(th * 7.3), fract(th * 13.7)) * 0.4 + 0.3);
    float ta = th * 6.2832 * 3.0, tcs = cos(ta), tsn = sin(ta);
    td = vec2(tcs * td.x - tsn * td.y, tsn * td.x + tcs * td.y);
    float arm = 0.2 + 0.12 * fract(th * 29.0);
    float fan = 0.0;
    for (int k = -1; k <= 1; k++) {
      vec2 dir = normalize(vec2(float(k) * 0.55, 1.0));
      float along = clamp(dot(td, dir), 0.0, arm);
      float w = 0.035 * (1.0 - along / arm) + 0.008;
      fan = max(fan, smoothstep(w, w * 0.4, length(td - dir * along)));
    }
    float tuft = fan * step(0.35, th) * (1.0 - smoothstep(8.0, 26.0, distance(vWp, uCamPos)));
    grass *= 1.0 + tuft * mix(-0.15, 0.2, step(0.66, th));
  }
  {
    // The turf wears the same patches of sunny and cool green as the blades that stand on it (render/look.ts), and
    // under a tussock it is the tussock's dark root. Far off, where no blades are drawn, the same dabs at a
    // lighter touch keep a hillside painted and not one flat tint.
    float hueP = texture2D(uNoiseTex, vWp.xz * 0.023).g;
    grass *= vec3(0.8, 0.8, 0.5);
    grass = mix(grass, grass * vec3(1.16, 1.06, 0.66), smoothstep(0.55, 0.78, hueP) * 0.6);
    grass = mix(grass, grass * vec3(0.8, 0.96, 1.02), smoothstep(0.45, 0.22, hueP) * 0.55);
    // combed swaths: drifts of straw and of olive lying aslant across the hill, a hound long and a stride wide
    {
      vec2 sq = mat2(0.8, -0.6, 0.6, 0.8) * vWp.xz;
      float sw = texture2D(uNoiseTex, sq * vec2(0.055, 0.19)).r;
      grass = mix(grass, grass * vec3(1.32, 1.12, 0.58), smoothstep(0.58, 0.7, sw) * 0.55);
      grass = mix(grass, grass * vec3(0.72, 0.8, 0.62), smoothstep(0.42, 0.3, sw) * 0.5);
    }
    float clump = smoothstep(0.36, 0.7, texture2D(uNoiseTex, vWp.xz * 0.047).b * 0.62 + texture2D(uNoiseTex, vWp.xz * 0.19).r * 0.5);
    float gd = distance(vWp.xz, uCamPos.xz);
    grass = mix(grass, grass * mix(vec3(0.84, 0.92, 0.86), vec3(0.52, 0.7, 0.64), clump), mix(0.85, 0.42, smoothstep(16.0, 40.0, gd)));
    // close to, blades stand over the turf and it lies in their shade: the darkest green on the hill
    grass *= mix(vec3(0.5, 0.62, 0.58), vec3(1.0), smoothstep(12.0, 42.0, gd));
    // Far off, past the last blade, a hill is laid in bigger strokes: drifts a field long of straw and of shadow
    // green with a firm edge, and where the meadow flowers, drifts of their yellow and pink that read from across
    // the valley. A far hillside is painted as carefully as the yard.
    {
      float farK = smoothstep(42.0, 105.0, gd);
      vec2 fq = mat2(0.47, 0.88, -0.88, 0.47) * vWp.xz;
      float fs = texture2D(uNoiseTex, fq * vec2(0.013, 0.034)).g;
      // (no drift runs the width of a hill: a second, crosswise grain pinches each one off, so it tapers to a
      // point and the next begins a little way on, as patches and not as bands)
      float fbrk = texture2D(uNoiseTex, fq * vec2(0.037, 0.011) + 0.71).r;
      float pinch = 0.085 * smoothstep(0.56, 0.34, fbrk);
      grass = mix(grass, grass * vec3(1.3, 1.14, 0.62), smoothstep(0.55, 0.59, fs - pinch) * 0.42 * farK);
      grass = mix(grass, grass * vec3(0.7, 0.82, 0.72), smoothstep(0.43, 0.39, fs + pinch) * 0.46 * farK);
      float bloom = smoothstep(0.5, 0.62, texture2D(uNoiseTex, vWp.xz * 0.0085 + 0.2).r + mask.b * 0.35);
      float dab = texture2D(uNoiseTex, fq * vec2(0.06, 0.15) + 0.3).b;
      // (deep enough to stay yellow and rose in a morning's blue shade, where paler dabs went the grey of ash)
      vec3 flc = mix(vec3(1.0, 0.8, 0.2), vec3(0.93, 0.47, 0.62), step(0.5, fract(hueP * 9.0)));
      // (by night the flowers are shut: a faint cool drift, not white flecks over every dark hill)
      float shut = smoothstep(0.3, 0.9, uLamp.x);
      flc = mix(flc, flc * vec3(0.62, 0.7, 0.95), shut);
      grass = mix(grass, flc, smoothstep(0.6, 0.66, dab) * bloom * 0.55 * (1.0 - 0.72 * shut) * smoothstep(22.0, 60.0, gd) * (1.0 - smoothstep(170.0, 300.0, gd)) * (1.0 - smoothstep(0.2, 0.34, slope)));
    }
  }
#ifdef LOOK_CEL
  // Broad colour masses carry the contours beyond playing distance. Keep small
  // marks underfoot and let the tree silhouettes break the skyline.
  float gdCel = distance(vWp, uCamPos);
  float distantLand = smoothstep(24.0, 97.0, gdCel);
  vec2 hills = mat2(0.8, -0.6, 0.6, 0.8) * vWp.xz;
  float fieldWash = texture2D(uNoiseTex, hills * vec2(0.009, 0.021)).g;
  vec3 pasture = biome.rgb * mix(vec3(0.72, 0.84, 0.63), vec3(1.52, 1.24, 0.68), smoothstep(0.37, 0.66, fieldWash));
  grass = mix(grass, pasture, 0.28 + distantLand * 0.43);
  // Fallen leaves lie on the soil round real trunks. Rain darkens the curled
  // edges. Distance fades subpixel leaves into the colour of the litter bed.
  float rootCover = mask.a * (1.0 - mask.r) * (1.0 - mask.g);
  float leafPixel = clamp(length(fwidth(hills)) * 2.6, 0.012, 0.25);
  if (rootCover > 0.02) {
    float bed = rootCover * smoothstep(0.20, 0.65, n2 * 0.62 + n3 * 0.38);
    vec3 humus = mix(vec3(0.073, 0.065, 0.034), vec3(0.147, 0.133, 0.059), n3);
    grass = mix(grass, humus, bed * 0.57);
    vec2 litterUV = hills * 3.8 + vec2(n2, r3);
    vec2 cell = floor(litterUV), p = fract(litterUV) - 0.5;
    float seed = hash12(cell + 13.8);
    float angle = seed * 6.283185, cs = cos(angle), sn = sin(angle);
    vec2 axis = mat2(cs, -sn, sn, cs) * p;
    float halfLength = 0.19 + 0.12 * seed;
    float edge = abs(axis.y - 0.12 * axis.x * axis.x) +
                 0.095 * pow(abs(axis.x) / halfLength, 1.7) - 0.095;
    float aa = leafPixel;
    float leaf = (1.0 - smoothstep(-aa, aa, edge)) * smoothstep(0.48, 0.76, seed);
    vec3 leafColor = mix(vec3(0.205, 0.104, 0.041), vec3(0.35, 0.27, 0.087), seed);
    leafColor *= mix(0.63, 1.18, smoothstep(-0.035, 0.035, axis.y)) * (1.0 - 0.28 * uFog.w);
    grass = mix(grass, leafColor, leaf * bed * (1.0 - smoothstep(5.0, 16.0, gdCel)));
  }
  // Beyond the modelled stems, hold the heads in irregular colonies. The
  // cell hash fixes each floret to the slope and pixel derivatives soften
  // dabs as they shrink into a distant flowering field.
  vec2 flowerUV = hills * vec2(1.38, 2.02) + vec2(n2, r3) * 2.5;
  vec2 flowerCell = floor(flowerUV);
  vec2 flowerSeed = fract(sin(vec2(dot(flowerCell,vec2(51.3,17.7)),dot(flowerCell,vec2(11.2,79.1)))) * 4375.5);
  vec2 offset = fract(flowerUV) - (0.22 + 0.56 * flowerSeed);
  float radius = length(offset * vec2(0.86,1.0));
  float footprint = clamp(fwidth(radius),0.025,0.20);
  float headSize = mix(0.075,0.21,flowerSeed.x);
  float buds = (1.0-smoothstep(headSize-footprint,headSize+footprint,radius)) * smoothstep(0.22,0.42,flowerSeed.y);
  float colony = smoothstep(0.49,0.79,mask.b * 0.64 + 0.35*n2 + 0.20*n3 + 0.07*n1);
  vec3 petals = mix(vec3(0.89,0.73,0.27),vec3(0.94,0.92,0.75),step(0.48,fieldWash));
  petals = mix(petals,vec3(0.59,0.38,0.67),smoothstep(0.55,0.68,n1));
  grass = mix(grass,petals,buds * colony * smoothstep(8.0,28.0,gdCel) *
              (1.0-smoothstep(94.0,160.0,gdCel)) * (1.0-smoothstep(0.18,0.33,slope)) * 0.89);
  rockAmt = smoothstep(0.24, 0.40, slope + (r3 - 0.5) * 0.12);
  rock = mix(rock, mix(uRockB * vec3(0.76, 0.84, 0.92), uRockC, smoothstep(0.36, 0.66, r3)), distantLand * 0.84);
#endif
  // turf sits on the ledges where the face lies back
  float ledge = smoothstep(0.7, 0.77, fr + (r3 - 0.5) * 0.6 + (r1 - 0.5) * 0.16) * smoothstep(0.7, 0.4, slope);
  rock = mix(rock, mix(uRockMoss, grass, 0.5) * (0.85 + n2 * 0.3), ledge * 0.9);
#ifdef LOOK_CEL
  float slab = smoothstep(0.40, 0.58, r3 * 0.72 + r2 * 0.28 + N.z * 0.16);
  rock = mix(rock, mix(uRockB * vec3(0.72, 0.85, 1.02), uRockC * vec3(1.04, 1.01, 0.83), slab), 0.67);
#endif

  // trodden earth and yard cobble
  vec3 dirt = mix(uDirtA, uDirtB, smoothstep(0.3, 0.7, n2) * 0.6 + n3 * 0.25);
  float cob = smoothstep(0.55, 0.62, texture2D(uNoiseTex, vWp.xz * 0.23).b);
  dirt = mix(dirt, uCobble * (0.85 + 0.3 * n3), cob * 0.3 * mask.r);
  float road = smoothstep(0.35, 0.6, mask.r + (n3 - 0.5) * 0.25);
#ifdef LOOK_INK
  {
    // The road in the book: warm trodden earth, a pair of wheel ruts worn darker with a paler crown between, a
    // ragged edge where the turf creeps in, and pebbles close to.
    float rd = distance(vWp, uCamPos);
    float edgeN = texture2D(uNoiseTex, vWp.xz * 0.41).a;
    road = smoothstep(0.35, 0.6, mask.r + (n3 - 0.5) * 0.25 + (edgeN - 0.5) * 0.16);
    dirt = mix(dirt, dirt * vec3(1.3, 1.0, 0.68), 0.75);
    float rut = smoothstep(0.085, 0.02, abs(mask.r + (n2 - 0.5) * 0.1 - 0.76)) * (1.0 - smoothstep(60.0, 140.0, rd));
    dirt *= 1.0 - 0.26 * rut * (0.55 + 0.45 * n3);
    dirt *= 1.0 + 0.13 * smoothstep(0.87, 0.98, mask.r);
    // trodden earth is laid in three values, in interlocking patches a boot wide: ochre, a warm grey where it is
    // packed hard, and a pale dry one. Strong underfoot, half as strong across the yard, gone on the far hills.
    vec2 pq = vWp.xz * 2.7 + (texture2D(uNoiseTex, mat2(0.8, -0.6, 0.6, 0.8) * vWp.xz * 0.31).rg - 0.5) * 2.4;
    float qh = fract(sin(dot(floor(pq), vec2(41.3, 289.1))) * 43758.5453);
    vec2 qf = abs(fract(pq) - 0.5);
    float qin = smoothstep(0.5, 0.4, max(qf.x, qf.y));
    float qk = qin * mix(0.45, 1.0, 1.0 - smoothstep(9.0, 30.0, rd)) * (1.0 - smoothstep(55.0, 110.0, rd));
    // (the crown of the road is worn nearly smooth; the patches and the darker earth keep to its two edges)
    float edgeK = 1.0 - smoothstep(0.62, 0.9, mask.r);
    qk *= mix(0.3, 1.0, edgeK);
    dirt *= 1.0 - 0.12 * edgeK * smoothstep(0.4, 0.6, n2);
    float dl = dot(dirt, vec3(0.3, 0.5, 0.2));
    vec3 packed = mix(dirt, vec3(dl) * vec3(1.03, 0.98, 0.93), 0.62) * 0.88;
    vec3 dry = dirt * vec3(1.12, 1.1, 1.0);
    dirt = mix(dirt, qh < 0.3 ? packed : dry, step(qh, 0.52) * qk * 0.85);
    vec2 pc = vWp.xz * 2.1;
    vec2 pcell = floor(pc), pf = fract(pc);
    float ph = fract(sin(dot(pcell, vec2(127.1, 311.7))) * 43758.5453);
    vec2 pd = pf - (vec2(fract(ph * 7.3), fract(ph * 13.7)) * 0.6 + 0.2);
    float psz = 0.05 + 0.1 * fract(ph * 29.0);
    float peb = smoothstep(psz, psz * 0.55, length(pd * vec2(1.0, 1.5))) * step(0.45, ph) * (1.0 - smoothstep(16.0, 42.0, rd));
    dirt = mix(dirt, dirt * mix(vec3(1.38, 1.34, 1.26), vec3(0.6, 0.58, 0.62), step(0.84, ph)), peb);
  }
#endif

  // each country's road is its own earth (maps.ts EARTH_TINT): the colour is the country's, the ruts, patches and
  // pebbles stay as painted (their light and dark carried over on the new colour)
  {
    vec4 earth = texture2D(uEarthTex, uv);
    dirt = mix(dirt, earth.rgb * clamp(dot(dirt, vec3(0.3, 0.5, 0.2)) / 0.17, 0.55, 1.6), earth.a);
  }
#ifdef LOOK_CEL
  // Curve the wheel tracks and the broken turf margin along the actual roads.
  float shoulder = 1.0-smoothstep(0.57,0.98,mask.r);
  float worn = smoothstep(0.29,0.63,n1*0.65+n2*0.35);
  float roots = smoothstep(0.42,0.66,n3*0.43+n2*0.57);
  float clayValue = 0.81 + 0.33*smoothstep(0.34,0.64,n2*0.70+n1*0.30);
  clayValue -= wheelWear*(0.07+0.24*worn) + shoulder*(0.07+0.11*roots);
  vec3 roadBed = (dirt*vec3(1.29,1.14,0.94)+vec3(0.035,0.022,0.013)) * clayValue;
  dirt = mix(dirt,roadBed,smoothstep(0.25,0.91,mask.r));
  // The roots spread at the same scale as the exposed stones. Break the
  // earth margin into bites of turf while keeping the compacted crown clear.
  float bedPatch = smoothstep(0.42,0.64,n1*0.44+n2*0.56);
  vec3 trampled = mix(dirt * vec3(0.82,0.72,0.75), dirt * vec3(1.06,0.97,0.93), bedPatch);
  dirt = mix(dirt,trampled,0.82*road);
  float turfTongue = smoothstep(0.37,0.61,n2*0.65+n1*0.35+(n3-0.5)*0.22);
  road = smoothstep(0.26,0.78, road + shoulder*(n2-0.5)*0.86);
  road *= 1.0-shoulder*(0.29*roots+0.67*turfTongue);
  dirt *= mix(vec3(1.0),vec3(0.83,0.79,0.84),shoulder*(1.0-turfTongue));
  road *= 1.0 - smoothstep(248.0, 260.0, max(abs(vWp.x), abs(vWp.z)));
#endif
  // by night a road out of the lamps' reach is indigo, not brown: the warmth on it is the lamps' own
  vec3 dirtN = mix(dirt, vec3(dot(dirt, vec3(0.3, 0.5, 0.2))) * vec3(0.7, 0.74, 1.08), uLamp.x * 0.6);
  vec3 albedo = mix(grass, dirtN, road * 0.94);
  albedo = mix(albedo, uMud * (0.8 + n2 * 0.5), smoothstep(0.25, 0.8, mask.g) * 0.85);
  albedo = mix(albedo, rock, rockAmt);
#ifdef EXPOSED_GRANITE
  albedo = rock;
#endif
#ifdef LOOK_CEL
  // Rain exposes the stone under the turf on the western woodland escarpment.
  // Its beds dip gently across the hill. Sample both vertical projections:
  // the old leaned ground projection folds where its axis parallels the face.
  float westBank = 1.0 - smoothstep(.69,1.0,length((vWp.xz-vec2(-79.0,-25.0))/vec2(76.0,63.0)));
  float wetFace = westBank * smoothstep(.17,.39,slope) * uFog.w
    * (1.0-road) * (1.0-mask.g) * (1.0-uLamp.x);
  if (wetFace > .001) {
    float strike = dot(vWp.xz,vec2(.78,-.63));
    vec2 acrossBeds = vec2(strike*.085, vWp.y*.28 + strike*.033);
    float dip = texture2D(uNoiseTex,vWp.xz*.038).g;
    float strata = texture2D(uNoiseTex,acrossBeds+vec2(.07*dip,.19*dip)).r;
    float seam = fract(acrossBeds.y + .25*dip + .12*strata);
    float rough = mix(texture2D(uNoiseTex,vWp.zy*.19).b,
                      texture2D(uNoiseTex,vWp.xy*.19).g,abs(N.z)/(abs(N.x)+abs(N.z)+.001));
    float ledge = smoothstep(.58,.78,seam)*(1.0-smoothstep(.86,.99,seam));
    float pocket = smoothstep(.26,.68,strata+.19*(rough-.5));
    vec3 shale = mix(vec3(.055,.103,.109),vec3(.153,.206,.186),pocket);
    vec3 moss = mix(vec3(.051,.126,.096),vec3(.121,.200,.125),rough);
    float rooted = smoothstep(.48,.83,N.y+.30*(dip-.5));
    vec3 wetBed = mix(shale,moss,rooted*.81);
    wetBed *= .83+.22*rough+.23*ledge*(.25+.75*pocket);
    albedo = mix(albedo, wetBed, wetFace*.965);
  }
  float offMap = max(abs(vWp.x), abs(vWp.z)) - ${HALF.toFixed(1)};
  // Map textures only describe the playable square. The ridges have their own
  // upland grass, blue schist faces and sundried scree rather than extruded roads.
  vec3 ridgeTurf = mix(vec3(0.095, 0.215, 0.13), vec3(0.32, 0.43, 0.22), smoothstep(0.27, 0.68, fieldWash));
  vec3 schist = mix(vec3(0.13, 0.20, 0.24), vec3(0.38, 0.43, 0.40), smoothstep(-0.2, 0.65, dot(N, normalize(vec3(-0.74, 0.4, 0.3)))));
  albedo = mix(albedo, mix(ridgeTurf, schist, smoothstep(0.10, 0.34, slope)), smoothstep(1.0, 75.0, offMap));
#endif
  // how much pen lies on this fragment: laid over the finished colour, so sleeping paper is drawn on too
  float hInk = 0.0;
#ifdef LOOK_INK
  {
    // A mud bank standing out of the bog was one flat brown, cut out with scissors. Mud is a wash that pooled as it
    // dried: dark and cool in some patches and warm in others, stained olive where weed was stranded, darkest in a
    // wet margin at the water, and ringed above that by the pale lines each fall of the water left behind.
    float hb = vWp.y - ${BOG_WATER_Y.toFixed(2)};
    float bank = smoothstep(0.25, 0.8, mask.g) * (1.0 - rockAmt) * (1.0 - road) * step(-0.35, hb) * (1.0 - smoothstep(1.1, 1.7, hb));
    if (bank > 0.01) {
      float m1 = texture2D(uNoiseTex, vWp.xz * 0.13).r, m2 = texture2D(uNoiseTex, vWp.xz * 0.21 + 0.6).g;
      float hw = hb + (m1 - 0.5) * 0.12;
      albedo = mix(albedo, albedo * mix(vec3(0.7, 0.73, 0.8), vec3(1.2, 1.14, 0.98), smoothstep(0.38, 0.62, m1)), bank);
      albedo = mix(albedo, vec3(0.16, 0.2, 0.04) * (0.85 + m2 * 0.4), smoothstep(0.56, 0.7, m2 + (m1 - 0.5) * 0.3) * 0.5 * bank);
      albedo *= 1.0 - 0.34 * bank * (1.0 - smoothstep(0.03, 0.13, hw));
      float tl = hw / 0.13 + 0.25, tw = fwidth(tl) * 1.2;
      float tide = (1.0 - smoothstep(tw, tw * 2.2, abs(fract(tl) - 0.5))) * step(0.0, hw) * step(hw, 0.6);
      tide *= smoothstep(0.34, 0.42, texture2D(uNoiseTex, vWp.xz * 0.05 + floor(tl) * 0.23).b) * (1.0 - smoothstep(35.0, 70.0, distance(vWp, uCamPos)));
      albedo *= 1.0 + 0.5 * tide * bank;
      // (asleep the bank is paper, and a pale line on paper is nothing: there the tide lines are pencil)
      hInk = max(hInk, tide * bank * 0.55 * (1.0 - pl.wake));
      hInk = max(hInk, bank * (1.0 - smoothstep(0.012, 0.03, abs(hw - 0.02))) * 0.6 * (1.0 - smoothstep(40.0, 80.0, distance(vWp, uCamPos))));
    }
    // hachures: short pen strokes down the fall line, in rows, as a map-maker draws a bank (the map itself is
    // drawn the same way, ui/mapart.ts). Two sets, so a bank of any bearing has one.
    // Drawn twice: fine strokes close to, and a coarser set four times the size for the far hills, so distant land
    // is still a drawing and not a flat tint.
    float hd = distance(vWp, uCamPos);
    float hs = smoothstep(0.17, 0.33, slope) * (1.0 - road);
    // A pen does not rule a hillside in even rows. The strokes gather into patches (always on the steep, here and
    // there on the gentle), and they are a shade mark: on the face the sun is on they thin to a few.
    float gatherN = texture2D(uNoiseTex, mat2(0.8, -0.6, 0.6, 0.8) * vWp.xz * vec2(0.013, 0.031)).r;
    float patchK = smoothstep(0.28, 0.5, gatherN + (slope - 0.3) * 1.1);
    hs *= patchK * (1.0 - 0.5 * smoothstep(0.25, 0.65, dot(N, uSunDir)));
    // (and by night the pen is a third fainter, so a hatched hillside does not pull the eye off the lit road)
    hs *= 1.0 - 0.36 * uLamp.x;
#ifdef LOOK_CEL
    hs *= 0.25 * (1.0 - smoothstep(20.0, 72.0, hd));
#endif
    vec2 an = abs(hn);
    for (int j = 0; j < 2; j++) {
      float S = j == 0 ? 1.0 : 0.25;
      float hk = hs * (j == 0 ? 1.0 - smoothstep(55.0, 120.0, hd) : smoothstep(60.0, 125.0, hd) * (1.0 - smoothstep(330.0, 470.0, hd)) * 0.7);
      if (hk < 0.01) continue;
      float hy = vWp.y * 0.5 * S + n2 * 0.9 + float(j) * 0.4;
      float row = floor(hy), fy = fract(hy);
      float h = 0.0;
      for (int k = 0; k < 2; k++) {
        // the coordinate along the contour: x on a bank that faces north or south, z on one that faces east or west
        float c = (k == 0 ? vWp.x : vWp.z) * 1.5 * S + row * 0.37 + n3 * 0.25;
        float id = floor(c) + row * 17.0 + float(k) * 71.0 + float(j) * 31.0;
        float rnd = fract(sin(id * 12.9898) * 43758.5453), rnd2 = fract(rnd * 57.31);
        float line = smoothstep(0.1, 0.045, abs(fract(c) - 0.5 - (rnd - 0.5) * 0.45));
        // (no two strokes the same length, and at the edge of a patch they are short flicks: a pen lifts as it
        // leaves the shade)
        // On a steep bank every place along the row would hold a stroke, and the bank reads as ruled lines. So the
        // strokes come in clusters of uneven width with bare gaps between them, and a cluster's end strokes are
        // shorter than its middle ones: a hand hatching a bank works in bursts.
        float cw = c * 0.29 + sin(c * 0.13 + row * 1.7) * 0.7;
        float clr = fract(sin((floor(cw) + row * 7.0 + float(k) * 13.0 + float(j) * 5.0) * 78.233) * 43758.5453);
        float steepK = smoothstep(0.3, 0.55, slope);
        float keep = step(0.4 * steepK, clr);
        float endK = 1.0 - 0.4 * steepK * smoothstep(0.22, 0.5, abs(fract(cw) - 0.5));
        float len = max(0.36, mix(0.42, 1.0, smoothstep(0.35, 0.95, patchK)) * mix(0.58, 1.0, fract(rnd * 91.7)) * endK * mix(1.0, 0.72 + 0.28 * fract(clr * 37.7), steepK));
        float seg = smoothstep(0.08, 0.16, fy - rnd2 * 0.2) * smoothstep(0.92 * len, 0.74 * len, fy + rnd * 0.22);
        // only the set that suits the bank's bearing: two at once would cross into a lattice
        float face = k == 0 ? smoothstep(-0.06, 0.06, an.y - an.x) : smoothstep(-0.06, 0.06, an.x - an.y);
        h = max(h, line * seg * face * keep * step(0.5 - slope * 0.7, rnd2));
      }
      hInk = max(hInk, h * hk * 0.8);
    }
  }
  {
    // the quarry pit's floor is cut stone: the saw lines of the beds the blocks came off, in courses square to the
    // stair tower, their cross cuts staggered and the pen lifting along them. Without them the floor asleep was
    // blank paper (the pit is found the way maps.ts finds it for its dust)
    float pitK = (1.0 - smoothstep(0.5, 1.5, vWp.y - ${QUARRY_FLOOR_Y.toFixed(1)})) * step(distance(vWp.xz, vec2(${P.quarry_floor[0].toFixed(1)}, ${P.quarry_floor[1].toFixed(1)})), 80.0);
    pitK *= 1.0 - smoothstep(40.0, 85.0, distance(vWp, uCamPos));
    if (pitK > 0.01) {
      vec2 q = mat2(0.878, -0.479, 0.479, 0.878) * vWp.xz;
      float rowf = q.y / 2.6 + (n2 - 0.5) * 0.06, row = floor(rowf + 0.5);
      float colf = q.x / 4.2 + fract(sin(row * 12.9898) * 43758.5453) + (n3 - 0.5) * 0.03;
      float lr = 1.0 - smoothstep(0.008, 0.008 + fwidth(rowf) * 1.5, abs(fract(rowf + 0.5) - 0.5));
      float lc = 1.0 - smoothstep(0.005, 0.005 + fwidth(colf) * 1.5, abs(fract(colf + 0.5) - 0.5));
      float lift = smoothstep(0.4, 0.5, texture2D(uNoiseTex, q * 0.045).r);
      float keep = step(0.38, fract(sin((floor(colf + 0.5) + row * 31.0) * 78.233) * 43758.5453));
      hInk = max(hInk, max(lr * lift, lc * keep * 0.8) * pitK * mix(1.0, 0.45, pl.wake));
    }
  }
#endif
  // dew: a cool sheen on flat ground where the land is still asleep
  albedo += vec3(0.02, 0.035, 0.05) * (1.0 - pl.wake) * (1.0 - rockAmt);

  float sh = sunShadow(vWp, N);
  #ifdef LOOK_CEL
    sh = min(sh, groveLight(vWp.xz, pl.canopyLight));
  #endif
  vec3 shadingN = N;
#ifdef LOOK_CEL
  vec2 faceUV = abs(N.x) > abs(N.z) ? vWp.zy : vWp.xy;
  float bedding = texture2D(uNoiseTex, faceUV * 0.043).r;
  // Up close the weathered rock splits along inclined beds and occasional
  // cross joints. Three-dimensional coordinates keep seams continuous as a
  // face turns, including where it meets the neighbouring terrain triangle.
  float exposed = smoothstep(0.28, 0.46, slope) * (1.0-road) * (1.0-mask.g)
    * (1.0-smoothstep(13.0, 42.0, distance(vWp,uCamPos)));
  float detailWeight = exposed * 0.88;
  float cliffWeight = smoothstep(0.23,0.57,slope)*0.91*pl.wake*(1.0-0.88*uLamp.x) * (1.0-detailWeight);
  if (exposed > 0.001) {
    float warp = (r2-0.5)*0.28 + (r1-0.5)*0.08;
    float dip = dot(vWp,vec3(0.38,1.51,-0.27)) + warp
      + 0.17*sin(dot(vWp.xz,vec2(0.19,0.13)));
    float crossDip = dot(vWp,vec3(-0.89,0.23,0.66)) + warp*1.4;
    float bedId = floor(dip);
    float fracture = crossDip + 0.74*hash12(vec2(bedId,57.0));
    float slabId = hash12(vec2(bedId,floor(fracture)));
    float bedEdge = fract(dip), jointEdge = abs(fract(fracture+0.5)-0.5);
    float pixel = clamp(fwidth(dip),0.002,0.11);
    float bedOpen = (1.0-smoothstep(0.015,0.072+pixel,bedEdge))
      * smoothstep(0.25,0.68,r2+0.17*slabId);
    float jointOpen = (1.0-smoothstep(0.008,0.035+pixel,jointEdge))
      * smoothstep(0.59,0.82,slabId+r1*0.13)
      * smoothstep(0.03,0.20,bedEdge);
    float lip = smoothstep(0.82,0.92,bedEdge)*(1.0-smoothstep(0.94,1.0,bedEdge))
      * smoothstep(0.36,0.66,r1+(slabId-0.5)*0.37);
    // Iron washes and calcite extend across neighbouring broken slabs.
    // Fracture changes the plane of a surface; it does not recolor every block.
    vec2 mineralUV = vec2(dot(vWp,vec3(0.65,0.34,-0.32)),
                          dot(vWp,vec3(-0.27,0.82,0.51)));
    vec2 pigment = texture2D(uNoiseTex,mineralUV*0.37+vec2(r1,r2)*0.12).rg;
    float fineGrain = texture2D(uNoiseTex,mineralUV*1.49+pigment*0.13).b;
    float shelly = smoothstep(0.28,0.75,0.48*r2+0.29*bedding+0.23*pigment.x);
    float chips = smoothstep(0.50,0.62,pigment.x+(fineGrain-0.5)*0.35);
    vec3 face = mix(vec3(0.105,0.128,0.139),vec3(0.29,0.246,0.167),shelly);
    face *= (0.94 + 0.16*(slabId-0.5)) * (0.85+0.20*chips+0.09*fineGrain);
    float vein = abs(fract(dip*2.43 + pigment.y*0.85 + 0.28*sin(crossDip*1.72))-0.5);
    float quartz = (1.0-smoothstep(0.015,0.066+pixel,vein))
      * smoothstep(0.47,0.71,r1+0.17*(fineGrain-0.5));
    face += vec3(0.13,0.116,0.081)*quartz;
    float oxide = smoothstep(0.54,0.69,pigment.y+(fineGrain-0.5)*0.29)
      * (1.0-smoothstep(0.06,0.39,bedEdge));
    face = mix(face,vec3(0.22,0.119,0.065),0.32*oxide);
    face = mix(face,vec3(0.062,0.081,0.094),min(0.76,0.72*bedOpen+0.74*jointOpen));
    face += vec3(0.092,0.082,0.055)*lip;
    vec3 chippedN = normalize(N+vec3(-0.15,0.07,0.11)*(slabId-0.42));
    // At arm's length, exposed flakes reveal a second, much finer dip.
    // Blend the two strikes around the cliff so the study has no UV seam.
    float handRange = 1.0-smoothstep(2.5,8.0,distance(uCamPos,vWp));
    if (handRange > 0.0) {
      float downDip = dot(vWp,vec3(0.15,0.65,-0.22));
      vec2 warpUV = (pigment-0.5)*0.035;
      vec4 flakes = mix(texture2D(uCleavage,vec2(vWp.x*0.615,downDip)+warpUV),
                        texture2D(uCleavage,vec2(vWp.z*0.615,downDip)+warpUV+0.27),
                        smoothstep(-0.30,0.30,abs(N.x)-abs(N.z))) - 0.5;
      face *= mix(vec3(1.0),vec3(0.59,0.72,0.91),handRange);
      face *= 1.0+handRange*(flakes.b*2.1+flakes.a*0.23);
      face += vec3(0.075,0.079,0.081)*handRange*smoothstep(0.14,0.34,flakes.a);
      chippedN = normalize(chippedN+handRange*vec3(flakes.r*0.98, flakes.g*1.25,-flakes.r*0.81));
    }
    // cliffWeight is applied after lighting. Divide by its remaining
    // coverage so the mineral pigment keeps its original share of the face.
    float pigmentWeight = detailWeight / (1.0-cliffWeight);
    albedo = mix(albedo,face,pigmentWeight);
    shadingN = normalize(mix(N,chippedN,pigmentWeight));
  }
#endif
  vec3 col = shade(albedo, shadingN, vWp, pl, sh, 0.0, 0.0);
#ifdef LOOK_CEL
  // An open field reflects warm light between the heads of flowering grasses.
  // Cast shade and the damp banks keep their separate, cooler value group.
  // In first light, the fine dry clay reflects a little violet skylight
  // back through its ochre. Weight that pigment only where the sun exposes
  // the packed path. Ruts and stones keep the original shadow boundary.
  float sunriseRoad = uDawn * road * (1.0 - rockAmt) * pl.wake
    * smoothstep(-0.045, 0.082, dot(N, uSunDir)) * smoothstep(0.30, 0.85, sh);
  float warmClay = max(0.0, col.r - col.b);
  col += vec3(-0.028, 0.025, 0.12) * warmClay * sunriseRoad;
  float openTurf = (1.0 - rockAmt) * (1.0 - mask.g) * (1.0 - road);
  float pastureKey = pastureSun(N, sh, fieldWash);
  col = mix(col, pastureShade(col, pastureKey, pl.wake), openTurf);
  float sunMeadow = pl.wake * (1.0 - uFog.w) * (1.0 - uLamp.x) * (1.0 - rockAmt) * (1.0 - road)
    * smoothstep(0.64, 0.91, N.y) * (1.0 - mask.g) * pastureKey;
  vec2 bankLight = pastureLight(uv, fieldWash, pastureKey);
  float swath = smoothstep(0.35, 0.63, fieldWash + 0.16 * (n2 - 0.5));
  col += grass * vec3(0.59, 0.37, 0.075) * sunMeadow * (1.0-bankLight.x) * (0.23 + 0.77 * swath);
  col *= 1.0 + vec3(.16,.095,-.06)*bankLight.y*sunMeadow*(.25+.75*swath);
  col = meadowUnderstory(col, bankLight.x * openTurf * mix(0.15,1.0,pastureKey), pl.wake);
#endif
#ifdef LOOK_INK
  {
    // whoever stands here lays a cool wash on the ground round their feet (the same one the grass takes)
    float bsh = 0.0;
    for (int i = 0; i < 8; i++) bsh = max(bsh, uBodies[i].w * (1.0 - smoothstep(uBodies[i].z * 0.5, uBodies[i].z * 2.4, distance(vWp.xz, uBodies[i].xy))));
    col *= mix(vec3(1.0), vec3(0.42, 0.48, 0.64), min(bsh * 1.25, 1.0));
  }
#endif
#ifdef LOOK_CEL
  // Cast shade cools compacted earth as the lane crosses beneath a tree or eave.
  float earthShade = (1.0-sh)*road*(1.0-rockAmt)*pl.wake*(1.0-uLamp.x);
  col *= mix(vec3(1.0),vec3(0.78,0.83,0.94),earthShade);
  // Warm, scuffed soil picks up a little bounced light in the shade between
  // houses. The ring road stays muddy in rain and cools under the night sky.
  float yardRoad = (1.0-smoothstep(33.0,57.0,length(vWp.xz))) * road * pl.wake * (1.0-uFog.w) *
    smoothstep(-0.03,0.14,uSunDir.y) * (1.0-rockAmt);
  col += dirt * vec3(0.19,0.105,0.041) * yardRoad * (1.0-uAfterglow);
  // The same lee crosses the cart track. Under grazing light the ochre soil
  // picks up violet from the sky, and the change continues over the shoulders.
  float laneLee = (1.0 - pastureKey) * road * (1.0 - rockAmt) * (1.0 - mask.g)
    * pl.wake * (1.0 - uFog.w) * (1.0 - uLamp.x) * smoothstep(0.09, 0.37, uSunDir.y);
  vec3 shadedEarth = mix(col, vec3(lkLuma(col)) * vec3(1.06, 0.91, 1.12), 0.56);
  col = mix(col, shadedEarth * vec3(0.60, 0.64, 0.79), laneLee);
  // Water settles in wheel tracks and along the compacted edge. The rough
  // film reflects the sky and the actual lantern/window facing this ground.
  float wetRoad = uFog.w * road * (1.0 - rockAmt) * smoothstep(0.70,0.97,N.y);
  if (wetRoad > 0.015) {
    float film = wetRoad * (0.24 + 0.76*smoothstep(0.30,0.64,0.50*n2 + 0.38*n3 + 0.30*wheelWear));
    vec2 waves = texture2D(uNoiseTex,vWp.xz*0.73+uTime*vec2(0.018,0.01)).rg - 0.5;
    vec3 surfaceN = normalize(N + vec3(waves.x,0.0,waves.y)*0.10);
    vec3 viewDir = normalize(uCamPos-vWp), reflected = reflect(-viewDir,surfaceN);
    float grazing = pow(1.0-clamp(dot(surfaceN,viewDir),0.0,1.0),2.0);
    vec3 skyWash = mix(uFogColor,uSkyColor,smoothstep(0.0,0.70,reflected.y));
    col = mix(col,col*vec3(0.65,0.73,0.79)+skyWash*(0.035+0.28*grazing),film);
    // Interpolate the resulting radiance, never the position of two lamps.
    vec2 lampSize = vec2(textureSize(uWetLampTex,0));
    vec2 lattice = uv*lampSize - 0.5, f = fract(lattice), tap = floor(lattice) + 0.5;
    float low = mix(wetLampGlint(tap/lampSize,vWp,reflected),
                    wetLampGlint((tap+vec2(1.0,0.0))/lampSize,vWp,reflected),f.x);
    float high = mix(wetLampGlint((tap+vec2(0.0,1.0))/lampSize,vWp,reflected),
                     wetLampGlint((tap+vec2(1.0,1.0))/lampSize,vWp,reflected),f.x);
    // Wind breaks a reflected window into short bright strokes. The crests
    // cross the track in world space, even when the player turns to look back.
    vec2 wind = normalize(uWind.xy + vec2(0.0001,0.0));
    vec2 sheet = vec2(dot(vWp.xz,vec2(-wind.y,wind.x)),dot(vWp.xz,wind));
    float crest = texture2D(uNoiseTex,sheet*vec2(0.15,0.86)+vec2(0.0,uTime*0.018)).g;
    float stroke = smoothstep(0.49,0.62,crest+0.14*(waves.x+waves.y));
    float shimmer = mix(1.0,mix(0.33,1.68,stroke),1.0-smoothstep(17.0,53.0,gdCel));
    col += vec3(1.0,0.56,0.19)*film*mix(low,high,f.y)*uLamp.x*shimmer;
  }
  // Larger facets stay legible along sheer quarries and river cuts. Project
  // the bedding onto an upright face so its strata turn the corner with it.
  vec2 jointMap = faceUV * vec2(0.18, 0.31);
  jointMap.y += 0.13 * jointMap.x + 0.66 * texture2D(uNoiseTex, faceUV * 0.012).r;
  jointMap.x += 0.18 * jointMap.y + 0.31 * texture2D(uNoiseTex, faceUV * 0.019).g;
  float bedNumber = floor(jointMap.y);
  jointMap.x += fract(sin(bedNumber * 49.15) * 153.91);
  float block = fract(sin(dot(floor(jointMap), vec2(73.53,141.35))) * 679.8);
  vec2 edge = min(fract(jointMap), 1.0 - fract(jointMap));
  float lip = (1.0 - smoothstep(0.015,0.10,edge.y)) * smoothstep(0.35,0.65,bedding);
  float split = (1.0 - smoothstep(0.012,0.044,edge.x)) * smoothstep(0.52,0.70,bedding);
  float aspect = dot(N, uSunDir);
  vec3 cliffTint = mix(vec3(0.10,0.130,0.15), vec3(0.29,0.27,0.20),
    smoothstep(-0.39,0.63,aspect+(block-0.5)*0.38+(bedding-0.5)*0.24));
  cliffTint *= 0.88 + 0.20 * block - 0.20 * lip - 0.16 * split;
  vec3 cliffLit = cliffTint * (uSkyColor * 0.74 + uSunColor * (0.25+0.38*smoothstep(-0.35,0.50,aspect)));
  col = mix(col, cliffLit, cliffWeight*(1.0-wetFace*.83));
  // The Sedgemere cut exposes blue-grey slate below the grassy lip. Its
  // shadow planes hold together across the water even from the upper tor.
  float marshCliff = vMarsh.x * smoothstep(0.17, 0.43, slope) * (1.0-road) * pl.wake
    * (1.0-uFog.w) * (1.0-uLamp.x);
  float slateSun = smoothstep(-0.03, 0.67, aspect) * sh;
  float slateValue = dot(col, vec3(0.25,0.60,0.15));
  vec3 slateFace = slateValue * mix(vec3(0.38,0.55,0.73),vec3(0.66,0.83,0.97),slateSun);
  // Open ledges receive skylight even when a taller bluff screens the sun.
  // Tilt the bedding gently within each block, leaving a recessed lower edge.
  vec3 openSky = normalize(vec3(-uSunDir.x, 0.70, -uSunDir.z));
  float slabFacing = N.y * 0.38 + max(0.0, dot(N, openSky)) * 0.48
    + (r3 - 0.5) * 0.27;
  float shelfLight = smoothstep(0.13, 0.61, slabFacing);
  // Inclined beds cross the larger face. Keep their thickness in world
  // units, with local breaks where joints meet the upper bedding plane.
  float stratum = fract(dot(vWp,vec3(0.027,0.19,-0.043)) + r2 * 0.39);
  float shelf = smoothstep(0.51, 0.64, stratum) * (1.0-smoothstep(0.79, 0.96, stratum));
  float bedFace = 0.48 + 0.33 * r3 + 0.26 * shelf - 0.12 * max(la,lb) * near;
  // On the steep exposed Tor the blue return comes from above. The lip of
  // each slate catches sky and the cut beneath retains its dark, cool mass.
  float outcrop = smoothstep(.29,.64,slope) * smoothstep(216.0,226.0,vWp.y);
  float upward = smoothstep(.15,.69,N.y + (r3-.5)*.16);
  float rim = shelf * (.35+.65*upward);
  // A broken cleft exposes the upper face on one side of the joint, and
  // the darker split surface alongside it. The strata wrap through corners.
  float fault = fract(vWp.x*.073 + vWp.z*.061 + vWp.y*.021 + (r2-.5)*.42);
  float panel = smoothstep(.24,.32,fault) * (1.0-smoothstep(.64,.83,fault));
  float skyReturn = mix(.20+.80*shelfLight,.055+.54*upward+.43*rim,outcrop);
  slateFace *= mix(1.0,.68+.25*upward+.14*rim+.19*panel*(.35+.65*upward),outcrop);
  slateFace += uSkyColor * vec3(0.10,0.16,0.205) * skyReturn * bedFace;
  col = mix(col, slateFace, marshCliff * 0.91);
  // A single weathered tongue of granite shows in the cut below Sedge Tor.
  // The clay-filled shear pinches out towards the crest and never crosses the path.
  vec2 torFace = vWp.xz - vec2(213.8,215.3);
  float torOffset = vWp.y-281.7+0.09*torFace.x-0.16*abs(torFace.x+0.72)
    + (r2-0.5)*0.87 + (r1-0.5)*0.14;
  // Derivatives need neighboring fragments even at the edge of the cut.
  float torFeather = 0.14 + fwidth(torOffset);
  if (abs(torFace.x)<8.0 && abs(torFace.y)<3.8 && rockAmt>0.05) {
    float bank = (1.0-smoothstep(0.46,1.0,length(torFace/vec2(8.0,3.8))))
      * rockAmt * (1.0-smoothstep(0.08,0.42,road)) * smoothstep(0.18,0.41,slope);
    float stain = (1.0-smoothstep(0.08,1.18,abs(torOffset-0.22))) * (0.48+0.52*r3);
    float fissure = (1.0-smoothstep(0.025,torFeather,abs(torOffset)))
      * smoothstep(0.16,0.57,r2+0.12*torFace.x);
    vec3 mineral = col * mix(vec3(0.74,0.82,0.91),vec3(0.97,0.98,1.0),r3);
    mineral *= mix(vec3(1.0),vec3(1.12,0.84,0.66),stain);
    mineral *= 1.0-0.46*fissure;
    col = mix(col,mineral,bank);
  }
  // The measured horizon darkens screened recesses most. An upward-facing
  // shelf retains its ambient light all the way down to the marsh edge.
  float screened = vMarsh.x * smoothstep(0.03,0.34,vMarsh.y) * pl.wake * (1.0-uLamp.x);
  col *= mix(vec3(1.0),vec3(0.37,0.52,0.69), screened * (1.0 - 0.55 * marshCliff * shelfLight));
  // A valley wall reflects the sky, but a sunward ridge still catches the key.
  // Keep that relief as the playable landscape gives way to the distant ranges.
  float foothills = smoothstep(12.0, 125.0, offMap) * smoothstep(0.15, 0.65, pl.wake);
  // The outer-range lighting has zero weight on the playable surface.
  // Finish nearby terrain here; only the distant hills need the tree-belt samples.
  vec3 faceNormal = normalize(cross(dFdx(vWp), dFdy(vWp)));
  if (foothills <= 0.0) {
    gl_FragColor = vec4(applyFog(col, vWp, pl), 1.0);
    return;
  }
  float farLayer = smoothstep(130.0, 690.0, offMap);
  // The broad folds share the lighting of the playable hills. Retain some of
  // the geometric face at a distance to describe where one shoulder turns
  // into another, even when the atmospheric bands are close in value.
  if (dot(faceNormal, N) < 0.0) faceNormal = -faceNormal;
  vec3 ridgeNormal = normalize(mix(N, faceNormal, 0.13 + 0.10 * farLayer));
  float ridgeFace = dot(ridgeNormal, normalize(vec3(uSunDir.x, 0.34, uSunDir.z)));
  float sunPlane = smoothstep(0.05, 0.41, ridgeFace + (fieldWash - 0.5) * 0.16);
  float halfTone = smoothstep(-0.24, 0.13, ridgeFace);
  vec3 wooded = mix(vec3(0.026, 0.080, 0.077), vec3(0.067, 0.164, 0.112), halfTone);
  wooded = mix(wooded, vec3(0.217, 0.290, 0.108), sunPlane);
  // Grey-blue shadow planes and lighter slate spurs stay legible across
  // a valley. Let the sun exchange the two faces as it crosses the divide.
  float crease = smoothstep(-0.22,-0.04,ridgeFace);
  float shoulderLight = smoothstep(0.18,0.38,ridgeFace + (fieldWash-.5)*.05);
  vec3 distant = mix(vec3(.067,.128,.258),vec3(.125,.204,.368),crease);
  distant = mix(distant,vec3(.205,.282,.398),shoulderLight);
  // Tree belts follow the gullies and thin where the bare shoulders round
  // into sunlight. Their broken margins give scale to the outer ranges.
  vec2 contour = vWp.xz * 0.0013 + N.xz * 0.052;
  float grove = texture2D(uNoiseTex, contour).r * 0.64
    + texture2D(uNoiseTex, contour * 3.4).g * 0.26 + r3 * 0.10;
  float belt = smoothstep(0.46, 0.55, grove - 0.14 * N.y + 0.095);
  wooded *= mix(vec3(1.30, 1.24, 0.93), vec3(0.57, 0.78, 0.92), belt);
  distant *= mix(vec3(1.13, 1.12, 1.01), vec3(0.78, 0.89, 1.0), belt);
  // Interlocking tree lines follow drainage seams. In the upper range
  // the exposed edge of each tilted rock bed catches light above the grove.
  vec2 strike = vec2(dot(vWp.xz,vec2(.82,-.57)),dot(vWp.xz,vec2(.57,.82)));
  vec2 beds = vec2(strike.x*.0034, vWp.y*.016 + strike.x*.0038 - strike.y*.0025);
  float breakUp = texture2D(uNoiseTex, vWp.xz*.0053).g;
  float strata = texture2D(uNoiseTex,beds+vec2(.14*breakUp,.22*breakUp)).r;
  float woodLine = smoothstep(.44,.56,strata + .28*(breakUp-.5) - .12*ridgeNormal.y);
  float shelfEdge = smoothstep(.56,.69,strata) * (1.0-smoothstep(.73,.82,strata));
  float flanks = smoothstep(140.,455.,offMap);
  distant *= 1.0 + flanks * (.12 - .30*woodLine + .13*shelfEdge);
  vec3 ridgeLight = mix(wooded, distant, farLayer) * (uSkyColor * 0.76 + uSunColor * 0.43);
  vec3 highCountry = mix(ridgeLight, lookHazeCol(uFogColor, 0.0), 0.035 + 0.13 * farLayer);
  col = mix(applyFog(col, vWp, pl), highCountry, foothills);
#else
  col = applyFog(col, vWp, pl);
#endif
  // the pen goes on last, over the mist that lies on sleeping land: an unpainted hill is still a drawn one
  col = mix(col, col * vec3(0.4, 0.36, 0.46), hInk * mix(0.5, 1.0, pl.wake));
  gl_FragColor = vec4(col, 1.0);
}
`;

const hexLin = (h: number) => new THREE.Color().setHex(h, THREE.SRGBColorSpace);

// The terrain's private road channel stores the irregular verge below 0.75 and wheel
// wear above it. Both come from the same filtered sample as the shore, flowers and scree.
function laneSurfaceMask(source: THREE.DataTexture, rootCover?: Float32Array): THREE.DataTexture {
  const size = source.image.width, step = HALF * 2 / size;
  const data = new Uint8Array(size * size).fill(255);
  for (const { pts, w } of ROADS) {
    const radius = w * 1.5;
    for (let i = 1; i < pts.length; i++) {
      const [x0, z0] = pts[i - 1], [x1, z1] = pts[i];
      const dx = x1 - x0, dz = z1 - z0, lengthSq = dx * dx + dz * dz;
      const firstX = Math.max(0, Math.floor((Math.min(x0, x1) + HALF - radius) / step));
      const lastX = Math.min(size - 1, Math.ceil((Math.max(x0, x1) + HALF + radius) / step));
      const firstZ = Math.max(0, Math.floor((Math.min(z0, z1) + HALF - radius) / step));
      const lastZ = Math.min(size - 1, Math.ceil((Math.max(z0, z1) + HALF + radius) / step));
      for (let z = firstZ; z <= lastZ; z++) {
        const pz = (z + 0.5) * step - HALF - z0;
        for (let x = firstX; x <= lastX; x++) {
          const px = (x + 0.5) * step - HALF - x0;
          const t = lengthSq ? Math.max(0, Math.min(1, (px * dx + pz * dz) / lengthSq)) : 0;
          const distance = Math.hypot(px - dx * t, pz - dz * t);
          const value = Math.round(distance * 255 / radius);
          const index = z * size + x;
          if (value < data[index]) data[index] = value;
        }
      }
    }
  }
  const surface = new Uint8Array(source.image.data as Uint8Array);
  const rootWidth = rootCover ? Math.sqrt(rootCover.length) : 0;
  for (let i = 0; i < data.length; i++) {
    const k = i * 4, coverage = surface[k] / 255;
    const across = data[i] * 1.5 / 255;
    const rut = 1 - smoothstep(0.055, 0.27, Math.abs(across - 0.49));
    const fringe = smoothstep(0.54, 0.97, across) * (1 - smoothstep(1.02, 1.4, across));
    const earth = coverage * (1 - 0.25 * fringe);
    surface[k] = Math.round(255 * (0.75 * earth + 0.25 * rut * smoothstep(0.92, 1, coverage)));
    // The cel terrain derives scree from slope. Its alpha channel can carry
    // the rooted canopy footprint without adding a fragment texture sample.
    const rootX = Math.floor((i % size + 0.5) * rootWidth / size);
    const rootZ = Math.floor((Math.floor(i / size) + 0.5) * rootWidth / size);
    surface[k + 3] = rootCover ? Math.round(255 * rootCover[rootZ * rootWidth + rootX]) : 0;
  }
  const tex = new THREE.DataTexture(surface, size, size, THREE.RGBAFormat);
  tex.minFilter = source.minFilter;
  tex.magFilter = source.magFilter;
  tex.generateMipmaps = source.generateMipmaps;
  tex.needsUpdate = true;
  return tex;
}

export function terrainMaterial(maps: Maps, rootCover?: Float32Array): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...G,
      uCleavage: { value: LOOK === 'cel' ? rockCleavage() : null },
      uBiomeTex: { value: maps.biomeTex },
      uMarshTex: { value: maps.marshTex },
      uEarthTex: { value: maps.earthTex },
      uMaskTex: { value: LOOK === 'cel' ? laneSurfaceMask(maps.maskTex, rootCover) : maps.maskTex },
      uRockA: { value: hexLin(0x8f8d80) },
      uRockB: { value: hexLin(0x6b6f69) },
      uRockC: { value: hexLin(0xb3a88c) },
      uRockMoss: { value: hexLin(0x5d7f3f) },
      uDirtA: { value: hexLin(0x77664d) },
      uDirtB: { value: hexLin(0x968264) },
      uMud: { value: hexLin(0x4b4630) },
      uCobble: { value: hexLin(0x9a968a) },
    },
    vertexShader: (LOOK === 'cel' ? '#define LOOK_CEL\n' : '') + vert,
    fragmentShader: frag,
  });
}

export function buildTerrain(H: Heights, maps: Maps, rootCover?: Float32Array): THREE.Group {
  const group = new THREE.Group();
  group.name = 'terrain';
  const mat = terrainMaterial(maps, rootCover);
  const n = GRID_N;
  const CH = 40; // cells per chunk side
  const chunks = (n - 1) / CH;
  const nrm = { x: 0, y: 1, z: 0 };
  for (let cj = 0; cj < chunks; cj++) for (let ci = 0; ci < chunks; ci++) {
    const vs = CH + 1;
    const pos = new Float32Array(vs * vs * 3), nor = new Float32Array(vs * vs * 3);
    let minY = 1e9, maxY = -1e9;
    for (let j = 0; j < vs; j++) for (let i = 0; i < vs; i++) {
      const gi = ci * CH + i, gj = cj * CH + j;
      const x = -HALF + gi * CELL, z = -HALF + gj * CELL;
      const y = H.surf[gj * n + gi];
      const k = (j * vs + i) * 3;
      pos[k] = x; pos[k + 1] = y; pos[k + 2] = z;
      H.normal(x, z, nrm);
      nor[k] = nrm.x; nor[k + 1] = nrm.y; nor[k + 2] = nrm.z;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const idx: number[] = [];
    for (let j = 0; j < CH; j++) for (let i = 0; i < CH; i++) {
      const gi = ci * CH + i, gj = cj * CH + j;
      const cut = H.hole[gj * (n - 1) + gi];
      const a = j * vs + i, b = a + 1, c = a + vs, d = c + 1;
      // (a hole is cut a half-cell at a time: HOLE_A is the first triangle, HOLE_B the second)
      if (!(cut & HOLE_A)) idx.push(a, c, b);
      if (!(cut & HOLE_B)) idx.push(b, c, d);
    }
    if (!idx.length) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setIndex(idx);
    const x0 = -HALF + ci * CH * CELL, z0 = -HALF + cj * CH * CELL, s = CH * CELL;
    geo.boundingBox = new THREE.Box3(new THREE.Vector3(x0, minY, z0), new THREE.Vector3(x0 + s, maxY, z0 + s));
    geo.boundingSphere = geo.boundingBox.getBoundingSphere(new THREE.Sphere());
    const mesh = new THREE.Mesh(geo, mat);
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }
  castShadow(group);
  if (LOOK === 'cel') group.add(roadVerge(H, maps));
  group.add(exposedRock(H, mat));
  group.add(buildFarCountry(H, mat));
  return group;
}

/** Fractured granite at the ford and the quarry shows real ledges in grazing light. */
function exposedRock(H: Heights, terrain: THREE.ShaderMaterial): THREE.Mesh {
  const pos: number[] = [], idx: number[] = [];
  const random = mulberry32(49317), n = new THREE.Vector3();
  const grain = [0, 0.92, 2.15, 3.24, 4.12, 5.24];
  for (const [x0, x1, z0, z1] of [[56, 139, 60, 143], [78, 221, -203, -69]]) {
    for (let iz = z0; iz < z1; iz += 2.6) for (let ix = x0; ix < x1; ix += 3.4) {
      const x = ix + random() * 2.8, z = iz + random() * 2.4;
      H.normal(x, z, n);
      if (n.y > 0.54 || H.isHole(x, z) || roadDist(x, z) < 2.2 || fbm(x * 0.053, z * 0.053, 2, 471) < -0.14) continue;
      const horizontal = Math.hypot(n.x, n.z), tx = n.z / horizontal, tz = -n.x / horizontal;
      const width = 1.25 + random() * 2.7, depth = 0.35 + random() * 0.79;
      const peel = 0.16 + random() * 0.33, first = pos.length / 3;
      for (let ring = 0; ring < 2; ring++) {
        for (const angle of grain) {
          const along = Math.cos(angle) * width * (ring ? 0.82 : 1);
          const across = Math.sin(angle) * depth * (ring ? 0.70 : 1) + along * 0.12;
          const px = x + tx * along + tz * across, pz = z + tz * along - tx * across;
          const push = ring ? peel : -0.18;
          pos.push(px + n.x * push, H.h(px, pz) + n.y * push, pz + n.z * push);
        }
      }
      for (let k = 0; k < grain.length; k++) {
        const next = (k + 1) % grain.length;
        idx.push(first+k, first+next, first+6+k, first+6+k, first+next, first+6+next);
        if (k > 0 && k < grain.length - 1) idx.push(first+6, first+6+k, first+6+next);
      }
    }
  }
  const firstSlate = idx.length;
  appendTorSlate(H,pos,idx);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  const facets = geo.toNonIndexed(); facets.computeVertexNormals();
  const surface = facets.getAttribute('position'), normals = facets.getAttribute('normal');
  const facetN = new THREE.Vector3();
  for (let i = firstSlate; i < surface.count; i++) {
    const x = surface.getX(i), z = surface.getZ(i);
    H.normal(x,z,n);
    facetN.fromBufferAttribute(normals,i);
    // The broken sheet emerges from the same rock. At its buried ends and
    // down its face, blend back into the shading of the continuous bluff.
    const proud = (surface.getY(i) - H.h(x,z)) * n.y;
    const exposure = smoothstep(.02,.36,proud) * (.25 + .65*Math.max(0,facetN.y));
    n.lerp(facetN,exposure).normalize();
    normals.setXYZ(i,n.x,n.y,n.z);
  }
  const material = new THREE.ShaderMaterial({
    uniforms: terrain.uniforms, vertexShader: terrain.vertexShader, fragmentShader: terrain.fragmentShader,
    defines: { ...terrain.defines, EXPOSED_GRANITE: '' },
  });
  const mesh = new THREE.Mesh(facets, material);
  mesh.name = 'exposed-granite';
  return mesh;
}

/** Scenery beyond the cube: hills rolling away into the haze. You can never go there. */
function buildFarCountry(H: Heights, mat: THREE.ShaderMaterial): THREE.Mesh {
  const rings = 44, segs = 192;
  const pos: number[] = [], idx: number[] = [];
  const hAt = (x: number, z: number): number => {
    // distance outside the square
    const ex = Math.max(Math.abs(x) - HALF, 0), ez = Math.max(Math.abs(z) - HALF, 0);
    const out = Math.hypot(ex, ez);
    const cx = Math.max(-HALF, Math.min(HALF, x)), cz = Math.max(-HALF, Math.min(HALF, z));
    const edge = H.h(cx, cz);
    const angle = Math.atan2(z, x);
    const crest = (at: number, width: number) => Math.max(0, 1 - Math.abs(out - at) / width);
    const foothill = crest(133 + 37 * Math.sin(3 * angle + 1), 125);
    const middle = crest(386 + 78 * Math.sin(5 * angle + 0.8), 170);
    const range = crest(765 + 145 * Math.sin(3 * angle - 0.6), 305);
    const fold = ridged(x * 0.0022, z * 0.0022, 4, 611);
    // Spur crests divide the inner mountain face into rock ribs and steep
    // drainage basins. Each spur follows a bent line from the high divide
    // down to its foot; the two flanks erode at different angles.
    const spill = angle * 13 + .98 * Math.sin(angle * 7 - .5) + .62 * Math.sin(angle * 4 + 1.6);
    const channel = spill + out * .0029 + .43 * Math.sin(spill * 2 + out * .0041);
    const phase = channel / Math.PI;
    const across = phase - Math.floor(phase);
    const spine = Math.min(across / .36, (1 - across) / .64);
    const incision = (spine - .92) * (18 * middle + 42 * range);
    // The southern catchment cuts a broad saddle between the upland and
    // the eastern divide. Tributaries drain the pass down to the floodplain.
    const catchment = smoothstep(.38,.94,Math.sin(angle+.12));
    const erosion = (incision - catchment * (18 * middle + 26 * range)) * smoothstep(245,465,out);
    const far = 182 + erosion + fbm(x * 0.003, z * 0.003, 4, 601) * 59
      + foothill * (20 + fold * 48) + middle * (52 + fold * 111)
      + range * (146 + fold * 178);
    const t = smoothstep(0, 140, out);
    return edge + (far - edge) * t;
  };
  // Start at the east midpoint and trace the same grid edges used by the
  // playable chunks. Sampling a second, coarser perimeter leaves sky holes
  // wherever the two outlines interpolate a hillside differently.
  const sideSteps = GRID_N - 1, rimSteps = sideSteps * 4;
  const angles: number[] = [];
  for (let i = 0; i < rimSteps; i++) {
    const step = (i + sideSteps / 2) % rimSteps;
    const side = Math.floor(step / sideSteps), along = step % sideSteps;
    const gx = [sideSteps, sideSteps - along, 0, along][side];
    const gz = [along, sideSteps, sideSteps - along, 0][side];
    const x = -HALF + gx * CELL, z = -HALF + gz * CELL;
    pos.push(x, H.surf[gz * GRID_N + gx], z);
    angles.push((Math.atan2(z, x) + Math.PI * 2) % (Math.PI * 2));
  }
  angles.push(Math.PI * 2);
  const firstRangeRing = 3;
  for (let r = firstRangeRing; r <= rings; r++) {
    const out = (r / rings) ** 2 * 1500;
    for (let s = 0; s < segs; s++) {
      const angle = s / segs * Math.PI * 2;
      const ca = Math.cos(angle), sa = Math.sin(angle);
      const radius = HALF / Math.max(Math.abs(ca), Math.abs(sa)) + out;
      const x = ca * radius, z = sa * radius;
      pos.push(x, hAt(x, z), z);
    }
  }

  // Stitch a detailed inner loop to a coarser outer loop by visiting each
  // next azimuth in order. Wrapping both indices closes the final sector.
  let inner = 0, outer = 0;
  while (inner < rimSteps || outer < segs) {
    const i = inner % rimSteps, o = rimSteps + outer % segs;
    if (inner < rimSteps && (outer === segs || angles[inner + 1] <= (outer + 1) * Math.PI * 2 / segs)) {
      idx.push(i, (inner + 1) % rimSteps, o);
      inner++;
    } else {
      idx.push(i, rimSteps + (outer + 1) % segs, o);
      outer++;
    }
  }
  let shoulderIndices = idx.length;
  for (let r = firstRangeRing; r < rings; r++) {
    const start = rimSteps + (r - firstRangeRing) * segs;
    for (let s = 0; s < segs; s++) {
      const a = start + s, b = start + (s + 1) % segs;
      idx.push(a, b, a + segs, b, b + segs, a + segs);
    }
    if (r < 6) shoulderIndices = idx.length;
  }
  // A far ridge cell can span more than forty metres. Recover the smaller
  // shoulder between its corners while keeping the forest belt and the exact
  // playable rim intact. Shared edge samples keep adjacent triangles joined.
  const detailed: number[] = [];
  const midpoint = new Map<number, number>();
  const originalVertices = pos.length / 3;
  const divideEdge = (a: number, b: number): number => {
    const ax = pos[3 * a], az = pos[3 * a + 2];
    const bx = pos[3 * b], bz = pos[3 * b + 2];
    const nearEnd = Math.min(Math.max(Math.abs(ax), Math.abs(az)), Math.max(Math.abs(bx), Math.abs(bz)));
    if (nearEnd < HALF + 478) return -1;
    const key = Math.min(a, b) * originalVertices + Math.max(a, b);
    const previous = midpoint.get(key);
    if (previous !== undefined) return previous;
    const x = (ax + bx) / 2, z = (az + bz) / 2;
    const id = pos.length / 3;
    pos.push(x, hAt(x, z), z);
    midpoint.set(key, id);
    return id;
  };
  for (let k = 0; k < idx.length; k += 3) {
    const a = idx[k], b = idx[k + 1], c = idx[k + 2];
    const ab = divideEdge(a, b), bc = divideEdge(b, c), ca = divideEdge(c, a);
    if (ab >= 0 && bc >= 0 && ca >= 0) detailed.push(a,ab,ca, ab,b,bc, ca,bc,c, ab,bc,ca);
    else if (ab >= 0) detailed.push(a,ab,c, ab,b,c);
    else if (bc >= 0) detailed.push(b,bc,a, bc,c,a);
    else if (ca >= 0) detailed.push(c,ca,b, ca,a,b);
    else detailed.push(a,b,c);
  }
  // Adjacent angular sectors keep the original vertices and triangles. A draw
  // can skip the sectors at either end that are entirely outside its camera.
  const sectorCount = 24;
  const sectors = Array.from({ length: sectorCount }, () => ({
    faces: [] as number[],
    bounds: new THREE.Box3(),
  }));
  const point = new THREE.Vector3();
  for (let i = 0; i < detailed.length; i += 3) {
    const a = detailed[i] * 3, b = detailed[i + 1] * 3, c = detailed[i + 2] * 3;
    const angle = Math.atan2(pos[a + 2] + pos[b + 2] + pos[c + 2], pos[a] + pos[b] + pos[c]);
    const sector = sectors[Math.min(sectorCount - 1, Math.floor((angle + Math.PI) * sectorCount / (2 * Math.PI)))];
    sector.faces.push(detailed[i], detailed[i + 1], detailed[i + 2]);
    sector.bounds.expandByPoint(point.fromArray(pos, a));
    sector.bounds.expandByPoint(point.fromArray(pos, b));
    sector.bounds.expandByPoint(point.fromArray(pos, c));
  }
  // Compute normals in the original order to preserve the exact lit planes.
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(detailed);
  geo.computeVertexNormals();
  const normals = geo.getAttribute('normal');
  const rimNormal = new THREE.Vector3();
  for (let i = 0; i < rimSteps; i++) {
    H.normal(pos[3*i], pos[3*i+2], rimNormal);
    normals.setXYZ(i, rimNormal.x, rimNormal.y, rimNormal.z);
  }
  const m = new THREE.Mesh(geo, mat);
  m.add(foothillWoods(pos, idx, shoulderIndices));
  m.name = 'far-country';
  m.matrixAutoUpdate = false;
  m.frustumCulled = false;
  const sorted: number[] = [];
  const drawSectors = sectors.map(({ faces, bounds }) => {
    const start = sorted.length;
    sorted.push(...faces);
    return { bounds: bounds.expandByScalar(0.0001), start, end: sorted.length };
  });
  geo.setIndex(sorted);
  const length = sorted.length;
  const frustum = new THREE.Frustum(), view = new THREE.Matrix4();
  m.onBeforeRender = (_renderer, _scene, camera) => {
    frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    let first = length, end = 0;
    for (const sector of drawSectors) {
      if (frustum.intersectsBox(sector.bounds)) {
        first = Math.min(first, sector.start);
        end = sector.end;
      }
    }
    geo.setDrawRange(first, Math.max(0, end - first));
  };
  // Keep the full mesh available to raycasts outside the renderer.
  m.onAfterRender = () => geo.setDrawRange(0, length);
  return m;
}

/** Rounded oak crowns split around a leaning bole. Beyond the first belt,
 * two broad masses describe a stand at the scale of the valley. */
function uplandOak(near: boolean): THREE.BufferGeometry {
  const model = new Geo();
  const bark = { color: 0x483b39, colorTop: 0x77664a };
  if (near) {
    model.limb(0, -0.18, 0, 0.014, 0.43, -0.025, 0.099, 0.057, 7, bark);
    model.limb(0.014, 0.42, -0.025, 0.093, 0.91, -0.045, 0.058, 0.024, 6, bark);
    model.limb(0.025, 0.38, -0.015, -0.22, 0.79, 0.045, 0.054, 0.020, 6, bark);
    model.limb(0.04, 0.50, -0.025, 0.24, 0.85, -0.06, 0.045, 0.018, 6, bark);
    model.limb(0.024,.42,-.014,-.045,.77,.19,.043,.017,5,bark);
    for(let i=0;i<3;i++) {
      const angle=i*Math.PI*2/3+.29;
      model.limb(Math.cos(angle)*.16,-.115,Math.sin(angle)*.16,0,.106,0,.031,.070,5,bark);
    }
  }
  if (!near) model.cyl(0.053, 0.10, 0.99, 4, [0, -0.17, 0], bark, true);
  const crown = (x: number, y: number, z: number, w: number, h: number, d: number, seed: number, upper: number) => {
    model.ico(1, near && (seed === 19 || seed === 11) ? 1 : 0, [x, y, z, 0, seed * 0.71, 0, w, h, d], {
      color: 0x254a46, colorTop: upper, lumpy: near ? 0.13 : 0.07, seed, speckle: 0.055,
    });
  };
  crown(-0.205, 0.79, 0.04, 0.31, 0.20, 0.30, 11, 0x617d45);
  crown(0.075, 0.97, -0.035, 0.33, 0.24, 0.29, 19, 0x798e4b);
  if (near) {
    crown(0.30, 0.85, -0.08, 0.20, 0.19, 0.24, 25, 0x729446);
    crown(-0.04, 0.82, 0.23, 0.22, 0.16, 0.22, 37, 0x5f804b);
    crown(-0.13, 1.055, 0.06, 0.16, 0.14, 0.16, 59, 0x93a355);
    crown(0.22, 1.04, 0.03, 0.16, 0.14, 0.15, 67, 0x7d9a58);
    crown(0.03, 1.115, -0.10, 0.18, 0.13, 0.16, 73, 0x92a75a);
    // Smaller sprays gather on the outer boughs, leaving gaps where the
    // stem emerges. Their scallops carry through to the back silhouette.
    for (let i = 0; i < 6; i++) {
      const angle = i * Math.PI / 3 + 0.32, spread = 0.30 + 0.035 * Math.sin(angle * 3);
      crown(Math.cos(angle) * spread, 0.82 + 0.075 * Math.sin(angle * 2), Math.sin(angle) * spread,
        0.15, 0.13, 0.14, 41 + i, i % 2 ? 0x7d934e : 0x648146);
    }
  }
  return model.build();
}

function foothillWoods(ground: number[], faces: number[], shoulderIndices: number): THREE.Group {
  const woods = new THREE.Group();
  woods.name = 'foothill-woods';
  const dice = mulberry32(58112);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), foot = new THREE.Vector3();
  const tree = new THREE.Object3D();
  const sectors = 24;
  const belts = Array.from({ length: sectors * 2 }, () => [] as THREE.Matrix4[]);
  const barkAndLeaf = toon({ vertexColors: true, mottle: 0.14, noShadow: true });
  barkAndLeaf.defines.UPLAND_OAK = '';
  const oak = [uplandOak(false), uplandOak(true)];

  for (let i = 0; i < faces.length; i += 3) {
    a.fromArray(ground, faces[i] * 3);
    b.fromArray(ground, faces[i + 1] * 3);
    c.fromArray(ground, faces[i + 2] * 3);
    foot.copy(a).add(b).add(c).multiplyScalar(1 / 3);
    const outside = Math.max(Math.abs(foot.x), Math.abs(foot.z)) - HALF;
    if (outside < 22 || outside > 470 || fbm(foot.x * 0.022, foot.z * 0.022, 2, 702) < 0.28) continue;

    const near = outside < 75;
    const sector = Math.min(sectors - 1, Math.floor((Math.atan2(foot.z, foot.x) / (Math.PI * 2) + 0.5) * sectors));
    const group = belts[sector * 2 + Number(near)];
    const branch = dice(), height = 5.0 + dice() * 3.3;
    const count = 4 + Math.floor(dice() * 3);
    for (let j = 0; j < count; j++) {
      // Preserve the registered grove sites. At valley scale a broad crown
      // stands for several neighbouring trees, and their gaps show the slope.
      const u = (j + dice()) / count * 0.78, v = (1 - u) * (branch * 0.72 + dice() * 0.21);
      foot.copy(a).multiplyScalar(1 - u - v).addScaledVector(b, u).addScaledVector(c, v);
      const h = height * (0.64 + dice() * 0.66), breadth = 0.79 + dice() * 0.42;
      const yaw = dice() * Math.PI * 2;
      if (j % (near ? 2 : 3)) continue;
      tree.position.copy(foot);
      tree.rotation.y = yaw;
      tree.scale.set(h * breadth * (near ? 1 : 1.48), h, h * (near ? 1 : 1.40));
      tree.updateMatrix();
      group.push(tree.matrix.clone());
    }
  }

  // Self-seeded copses grow on the shoulders of the outer bank. The mature
  // woods farther down these slopes can disappear behind the convex lip.
  // Sample the rendered ground triangles so roots sit on the same surface
  // seen by a traveller looking out from any side of the valley.
  const shoulderFloor = (x: number, z: number): number | undefined => {
    for (let i = 0; i < shoulderIndices; i += 3) {
      a.fromArray(ground, faces[i] * 3);
      b.fromArray(ground, faces[i + 1] * 3);
      c.fromArray(ground, faces[i + 2] * 3);
      const bx=b.x-a.x, bz=b.z-a.z, cx=c.x-a.x, cz=c.z-a.z;
      const det=bx*cz-bz*cx;
      const u=((x-a.x)*cz-(z-a.z)*cx)/det, v=(bx*(z-a.z)-bz*(x-a.x))/det;
      if (u>=0 && v>=0 && u+v<=1) return a.y+u*(b.y-a.y)+v*(c.y-a.y);
    }
  };
  const shoulderDice=mulberry32(62041);
  for (const side of [-1,1]) for (const swap of [false,true]) {
    // Corners wind round onto the adjoining slope. Mid-slope colonies
    // alternate windward and sheltered shoulders along both axes.
    const stands = swap ? [-172,-49,79,187] : [-254,-157,-78,42,154,254];
    for (const site of stands) {
      const jitter=shoulderDice();
      for (let i=-1;i<=1;i++) {
        const offset=7.2 + Math.cos(i*2.46+jitter)*.88;
        const cross=side*(HALF+offset), along=site+i*(2.54+jitter*.31);
        const x=swap?along:cross, z=swap?cross:along;
        const y=shoulderFloor(x,z);
        if(y===undefined)continue;
        const sector=Math.min(sectors-1,Math.floor((Math.atan2(z,x)/(Math.PI*2)+.5)*sectors));
        const h=2.50+shoulderDice()*.81+(i===0?.34:0);
        tree.position.set(x,y,z);
        tree.rotation.y=shoulderDice()*Math.PI*2;
        tree.scale.set(h*.76,h,h*.73);
        tree.updateMatrix();
        belts[sector*2+1].push(tree.matrix.clone());
      }
    }
  }

  for (const [index, transforms] of belts.entries()) {
    if (!transforms.length) continue;
    // Centre each angular sector on its actual trees so THREE.LOD uses
    // distance to that stand in either direction around the boundary.
    const centre = new THREE.Vector3();
    for (const transform of transforms) centre.add(foot.setFromMatrixPosition(transform));
    centre.multiplyScalar(1 / transforms.length);
    for (const transform of transforms) transform.setPosition(foot.setFromMatrixPosition(transform).sub(centre));
    const batch = (geometry: THREE.BufferGeometry) => {
      const mesh = new THREE.InstancedMesh(geometry, barkAndLeaf, transforms.length);
      for (let i = 0; i < transforms.length; i++) mesh.setMatrixAt(i, transforms[i]);
      mesh.computeBoundingSphere();
      return mesh;
    };
    if (index % 2) {
      const lod = new THREE.LOD();
      lod.name = 'near-ridge-oaks';
      lod.position.copy(centre);
      lod.addLevel(batch(oak[1]), 0);
      lod.addLevel(batch(oak[0]), 112, 0.12);
      woods.add(lod);
    } else {
      const mesh = batch(oak[0]);
      mesh.name = 'far-ridge-groves';
      mesh.position.copy(centre);
      woods.add(mesh);
    }
  }
  return woods;
}
