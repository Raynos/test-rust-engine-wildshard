import * as THREE from 'three';
import { Rng, TAU, clamp, fbm, smooth } from '../../core/util.ts';
import type { Game } from '../../../cuts/types.ts';
import { aqueduct } from '../guildcourt.ts';
import { gableRoof } from '../props.ts';
import { Geo } from '../../gfx/geo.ts';
import { PaintLoader } from '../../gfx/paint-stream.ts';
import { GU, WorldMaterial } from '../../gfx/material.ts';
import { T } from '../../gfx/textures.ts';
import { capitan as reefTile, wasatch as reliefTile } from '../../../cuts/survey.ts';
import { HALF, PAL, groundAt, heightRaw } from '../layout.ts';

/**
 * Everything outside the playable square. The zone used to stop at the crest of its rim; now the
 * rim is the first foothill of what lies beyond it:
 *
 *  1. the rim itself (terrain, unchanged: it is what stops the player),
 *  2. a measured highland catchment, one heightfield sewn onto the playable edge,
 *  3. the wider freight yard to the south (ship cranes, rack towers, grain elevators and their loading
 *     galleries) and the pylon line that leaves the Arc Field over the north pass,
 *     one merged mesh,
 *  4. the high peaks (ranges.ts).
 *
 * Each layer is cheaper than the one in front of it and the fog separates them. Nothing here
 * casts or receives sun shadows, and nothing has a collider: the player never gets here.
 */

/** distance outside the square, metres (0 inside) */
function outDist(x: number, z: number) { return Math.hypot(x - clamp(x, -HALF, HALF), z - clamp(z, -HALF, HALF)); }

/** 1 where the land beyond the south edge is the flat freight yard, 0 where it is mountain */
function yardAt(x: number, z: number): number {
  if (z <= HALF) return 0;
  return smooth(-84, -44, x) * smooth(158, 122, x);
}
/** 1 where the rock beyond is the red, stepped sandstone of Plumb Heights */
function mesaAt(x: number, z: number): number {
  const cx = clamp(x, -HALF, HALF), cz = clamp(z, -HALF, HALF);
  return smooth(96, 136, cx) * smooth(56, 100, cz);
}

// The survey is 22.1 km wide and 21.1 km north to south. Wrap the exterior skirt
// around a single point in the canyon so each bearing crosses different real spurs.
function unpackSurvey(url: string) {
  return Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), c => c.charCodeAt(0));
}
const relief = unpackSurvey(reliefTile);
const reef = unpackSurvey(reefTile);

function surveyHeight(tile: Uint8Array, width: number, u: number, v: number) {
  const x = clamp(u, 0, 1) * (width - 1), z = clamp(v, 0, 1) * (width - 1);
  const i = Math.min(Math.floor(x), width - 2), j = Math.min(Math.floor(z), width - 2), fx = x - i, fz = z - j;
  // A curve through the survey's points, not straight lines between them: stretched to a hundred metres a cell,
  // straight lines make each cell a flat face and each cell edge a ruler-straight crease up the mountain.
  const row = (b: number) => {
    const o = Math.max(0, Math.min(width - 1, b)) * width;
    return curve(tile[o + Math.max(0, i - 1)], tile[o + i], tile[o + i + 1], tile[o + Math.min(width - 1, i + 2)], fx);
  };
  return curve(row(j - 1), row(j), row(j + 1), row(j + 2), fz);
}
/** Catmull-Rom through p1..p2 */
const curve = (p0: number, p1: number, p2: number, p3: number, t: number) =>
  p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));

function highlandRelief(x: number, z: number, d: number) {
  const scale = Math.min(10400, 850 + d * 33) / Math.hypot(x, z);
  const elevation = 1370 + 9 * surveyHeight(relief, 144, 0.5 + x * scale / 22100, 0.5 + z * scale / 21100);
  const shoulder = 0.36 + 0.64 * smooth(24, 154, d);
  return 6 + Math.max(0, elevation - 1600) * 0.066 * shoulder;
}

function scarpWeight(x: number, z: number) {
  return smooth(-391, -322, x) * smooth(56, -31, x) * smooth(266, 311, -z) * smooth(482, 426, -z);
}

/** Across strike the terrain samples the west face of the Capitan Reef. Along
 * strike its spurs, saddles and drainage run into the existing Wasatch foothills. */
function northernScarp(x: number, z: number, ground: number) {
  const weight = scarpWeight(x, z);
  if (!weight) return ground;
  const elevation = 1280 + 6 * surveyHeight(reef, 96, (-z - 259) / 221, (x + 349) / 419);
  // The valley floor and the upper beds have separate profiles. Bring out the
  // limestone shoulder behind Brasswick without raising the road passes or the rim.
  const rise = Math.max(0,(elevation-1400)*.126);
  const strike = 2.4*Math.sin(x*.02) + .026*x + 2*fbm(x*.035,z*.035,2,876);
  // Resistant beds end in a narrow tread and a steep outcrop above the scree.
  const bed = (rise-strike)/16, within = bed-Math.floor(bed);
  const terrace = (Math.floor(bed)+.20*within+.80*smooth(.17,.82,within))*16+strike;
  return ground + weight*Math.max(0,terrace+4*smooth(65,111,rise)-ground);
}

// Remnant mesas above the east rim. A shared sequence of ledges cuts both
// sides of each spur, with wider talus below the two resistant cap beds.
const SURVEY_BUTTES = [
  [299,105,24,37,79,-.32], [306,145,17,17,73,.44], [325,162,28,20,63,-.56],
  [288,194,18,24,60,.58], [297,218,25,16,65,-.27], [340,63,33,25,84,.31],
] as const;

function butteHeight(x: number, z: number, floor: number) {
  let highest = floor;
  for (const [cx,cz,rx,rz,top,skew] of SURVEY_BUTTES) {
    const dz = (z-cz)/rz, dx = (x-cx)/rx + dz*skew;
    if (Math.abs(dx)>1.55 || Math.abs(dz)>1.55) continue;
    const radius = Math.pow(Math.pow(Math.abs(dx),2.65) + Math.pow(Math.abs(dz),2.65),1/2.65);
    const cut = .20*(fbm(x*.07,z*.07,2,187)-.5) + .082*Math.sin(z*.23+x*.06);
    const depth = 1.41-radius+cut;
    if (depth<=0) continue;
    const section = .32*smooth(0,.57,depth) + .27*smooth(.48,.59,depth)
      + .19*smooth(.67,.78,depth) + .22*smooth(.91,1,depth);
    const crest = top + .08*(z-cz) + 4*(fbm(x*.067,z*.067,2,409)-.5);
    highest = Math.max(highest,20+(crest-20)*section);
  }
  return highest;
}

/**
 * Foothill benches. A smooth 40° hillside has no size: nothing on it says whether it is 30 m or
 * 300 m tall. Resistant beds step the slopes behind the rim into treads a tree can stand on and
 * outcrops that turn to bare rock, one about every BED metres of height, so a hill can be counted.
 * The beds dip and fold a little along strike. Off where the northern scarp already carries its own.
 */
const BED = 21;
function benched(x: number, z: number, d: number, h: number) {
  const w = smooth(20, 58, d) * (1 - scarpWeight(x, z));
  if (w <= 0) return h;
  const strike = 3.2 * Math.sin(x * 0.017 + z * 0.011) + 7 * (fbm(x * 0.016, z * 0.016, 2, 641) - 0.5);
  const bed = (h - strike) / BED, q = Math.floor(bed), f = bed - q;
  // a gentle tread, a steep outcrop, a gentle shoulder above it
  const terrace = (q + 0.2 * f + 0.8 * smooth(0.34, 0.74, f)) * BED + strike;
  return h + w * (terrace - h);
}

/** Height of the land outside the zone. On the edge it is exactly the terrain's own height. */
export function beyondH(x: number, z: number): number {
  const cx = clamp(x, -HALF, HALF), cz = clamp(z, -HALF, HALF);
  const d = Math.hypot(x - cx, z - cz);
  const edge = heightRaw(cx, cz);
  if (d <= 0) return edge;
  // the four roads leave through passes that widen as they go
  const lat = Math.abs(x) > HALF && Math.abs(z) <= HALF ? Math.abs(z) : Math.abs(z) > HALF && Math.abs(x) <= HALF ? Math.abs(x) : 1e9;
  const pass = smooth(12 + d * 0.14, 40 + d * 0.4, lat);
  const floor = 1.2 + d * 0.085 + (fbm(x * 0.02, z * 0.02, 2, 31) - 0.5) * 3;
  // the tablelands stand close behind the rim and break up into peaks further out
  const yard = yardAt(x, z), mesa = mesaAt(x, z) * smooth(128, 64, d);
  let m = benched(x, z, d, northernScarp(x, z, highlandRelief(x, z, d)));
  // the survey behind the highland is coarse: stretched to size, its cells are flat faces a hundred metres
  // across with ruler-straight creases between them. Spurs and gullies a few tens of metres apart break them.
  // (nothing finer than about 20 m: the far land's mesh is 5 to 8 m, and finer relief on it is a row of triangles)
  m += (fbm(x * 0.024, z * 0.024, 2, 71) - 0.5) * 13 * smooth(8, 60, d);
  if (mesa > 0) {
    // ---- sandstone country: tablelands that step up away from the zone, cut apart by canyons
    const t = fbm(x * 0.0085, z * 0.0085, 2, 91) * 4.4 + smooth(0, 190, d) * 1.5 + 0.4;
    const q = Math.floor(t), f = t - q;
    let table = 14 + (q + smooth(0.84, 0.99, f)) * 12.5 + (fbm(x * 0.05, z * 0.05, 2, 97) - 0.5) * 5;
    // a ledge half way up each riser
    table += smooth(0.68, 0.76, f) * (1 - smooth(0.84, 0.99, f)) * 4;
    const canyon = smooth(0.035, 0.13, Math.abs(fbm(x * 0.0068, z * 0.0068, 2, 113) - 0.5));
    table = 10 + d * 0.06 + (table - 10) * (0.18 + 0.82 * canyon);
    m += (butteHeight(x, z, table) - m) * mesa;
  }
  // the yard is a levelled apron; only low spoil hills close it off at the back
  const apron = 1.5 + (fbm(x * 0.03, z * 0.03, 2, 53) - 0.5) * 1.2 + smooth(128, 218, d) * (9 + 24 * fbm(x * 0.009, z * 0.009, 2, 29));
  m += (apron - m) * yard;
  const channel = (1 - pass) * (1 - smooth(70, 165, d));
  const out = m + (floor - m) * channel;
  return edge + (out - edge) * smooth(0, yard > 0.5 ? 40 : 24, d);
}

// ---------------------------------------------------------------------------------------------
// The land: one heightfield that grows out of the terrain's edge
// ---------------------------------------------------------------------------------------------
/** rows of the skirt: distance outside the edge, segments along each side, segments round each corner */
const ROWS: Array<[number, number, number]> = [[0, 250, 1], [4, 125, 2], [10, 84, 4]];
// Concentrate samples on the foothills and thin towards the outer skirt.
// (4 m apart for the first 100 m: a peak that stands 50 m behind the rim is 150 m from a camera on the works floor,
// and at 8 m its faces were the mesh's own triangles, three rows from foot to summit)
for (const d of [16, 20, 24, 28, 32, 36, 40, 44, 48, 52, 56, 60, 64, 68, 72, 76, 80, 84, 88, 92, 96, 103, 111, 119, 127, 135, 143, 151, 159, 167, 175, 183, 191, 199, 207, 215, 228, 242]) ROWS.push([d, d < 100 ? 140 : d < 220 ? 96 : 72, Math.ceil((d * Math.PI / 2) / (d < 100 ? 4 : d < 220 ? 6 : 7.5))]);
/** side i: start corner and direction of travel; the outward normal is the side's own axis */
const SIDES: Array<{ x: number; z: number; dx: number; dz: number; nx: number; nz: number }> = [
  { x: -HALF, z: HALF, dx: 1, dz: 0, nx: 0, nz: 1 }, { x: HALF, z: HALF, dx: 0, dz: -1, nx: 1, nz: 0 },
  { x: HALF, z: -HALF, dx: -1, dz: 0, nx: 0, nz: -1 }, { x: -HALF, z: -HALF, dx: 0, dz: 1, nx: -1, nz: 0 },
];

/** Air between the ranges: each one a little paler and bluer than the one in front of it. */
const HAZE = /* glsl */ `{
  float hz = smoothstep(150.0, 780.0, vFogDepth);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, hz * 0.3);
}
#include <fog_fragment>`;

/** The world material for things outside the zone: no lamp map out here, and the same haze as the land. */
class FarMaterial extends WorldMaterial {
  constructor() {
    super();
    const base = this.onBeforeCompile;
    this.onBeforeCompile = (sh, r) => {
      base.call(this, sh, r);
      sh.fragmentShader = ('#define YARD_NO_LAMP\n' + sh.fragmentShader).replace('#include <fog_fragment>', HAZE);
    };
  }
  override customProgramCacheKey() { return super.customProgramCacheKey() + '|far'; }
}
let _far: FarMaterial | null = null;
export function farMat(): WorldMaterial { return (_far ??= new FarMaterial()); }

function landMaterial(): THREE.Material {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const cover = new PaintLoader().load('tex/capitan-cover.webp');
  cover.flipY = false;
  cover.anisotropy = 4;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uReef = { value: cover };
    sh.uniforms.uTexA = GU.uTexA; sh.uniforms.uNoise = GU.uNoise; sh.uniforms.uWet = GU.uWet;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aBiome; attribute vec4 aHorizon; varying vec4 vHorizon; varying vec2 vBiome; varying vec3 vLandNormal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBiome = aBiome; vHorizon = aHorizon; vLandNormal = normal;');
    sh.fragmentShader = ('#define YARD_NO_LAMP\n' + sh.fragmentShader)
      .replace('#include <common>', /* glsl */ `#include <common>
precision highp sampler2DArray;
uniform sampler2D uReef; uniform sampler2DArray uTexA; uniform sampler2D uNoise; uniform float uWet;
varying vec4 vHorizon; varying vec2 vBiome; varying vec3 vLandNormal;`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
vec4 reef = vec4(.5,.5,0.,.71);
vec3 reefNormal = normalize(vLandNormal);
if (vBiome.y > .001) {
  vec2 uv = vec2((-vFogWorld.z-259.)/221.,(vFogWorld.x+349.)/419.);
  reef = texture2D(uReef, clamp(uv,0.,1.));
  vec2 edges = reef.rg*2.-1.;
  reefNormal = normalize(vec3(edges.x,sqrt(max(.005,1.-dot(edges,edges))),edges.y));
}
{
  vec3 wp = vFogWorld;
  vec3 wn = normalize(vLandNormal);
  vec3 an = abs(wn);
  float bx = smoothstep(0.35, 0.65, an.x / (an.x + an.z + 1e-4));
  vec3 rk = mix(texture(uTexA, vec3(wp.xy * 0.022, ${T.ROCK}.0)).rgb, texture(uTexA, vec3(wp.zy * 0.022, ${T.ROCK}.0)).rgb, bx);
  float macro = texture2D(uNoise, wp.xz * 0.0037).r;
  float macro2 = texture2D(uNoise, wp.xz * 0.021 + 0.4).g;
  // beds of lighter, darker and warmer stone that follow height and fold gently, as on the rim
  float fold = (macro2 - 0.5) * 9.0 + (macro - 0.5) * 30.0;
  vec2 bed = texture2D(uNoise, vec2((wp.y + fold) * 0.0105, 0.37)).rg;
  vec2 bed2 = texture2D(uNoise, vec2((wp.y + fold) * 0.043, 0.71)).rg;
  float bedT = smoothstep(0.36, 0.64, bed.x) * 0.7 + smoothstep(0.4, 0.6, bed2.x) * 0.3;
  vec3 alb = rk * 1.25 * mix(0.7, 1.2, bedT) * mix(vec3(1.0), vec3(1.16, 0.97, 0.82), smoothstep(0.56, 0.7, bed.y));
  alb *= 0.84 + 0.34 * macro;
  // Folded beds of pale limestone emerge through meadow and scree on the uplands.
  float upland = vBiome.x * smoothstep(14.0, 58.0, wp.y);
  vec3 stone = mix(diffuseColor.rgb * alb, vec3(0.55, 0.515, 0.43) * (0.35 + rk * 0.85) *
    (0.84 + 0.32 * bedT) * (0.86 + 0.25 * macro2), upland * 0.88);
  // the rim's shelves carry on up the walls behind it: the same beds, a lit lip over the shade of its
  // overhang (world/terrain.ts), thinning out toward the far ranges where a bed is too small to see
  float wallL = smoothstep(0.3, 0.5, 1.0 - wn.y) * (1.0 - vBiome.y) * (1.0 - smoothstep(110.0, 210.0, max(abs(wp.x), abs(wp.z)) - 250.0));
  // (one grain from foot to peak reads as a small thing enlarged: the rock's tone drifts over tens of metres)
  stone *= 0.78 + 0.44 * texture2D(uNoise, vec2(wp.x + wp.z * 0.6, wp.y * 1.6) * 0.0063).r;
  float shelfB = (wp.y - 2.6 * sin(wp.x * 0.021 + wp.z * 0.013) - 3.1 * sin(wp.z * 0.017 - wp.x * 0.009) - 0.13 * wp.z + 0.08 * wp.x) / 11.0;
  // (a bed's edge is not ruled: it steps in and out by a metre or two along its length)
  shelfB += (texture2D(uNoise, wp.xz * 0.019 + wp.y * 0.004).r - 0.5) * 0.3 + (texture2D(uNoise, wp.xz * 0.083).g - 0.5) * 0.12;
  float shelfF = fract(shelfB);
  float shelfOn = smoothstep(0.36, 0.46, texture2D(uNoise, vec2(dot(wp.xz, vec2(0.0087, 0.0061)), floor(shelfB) * 0.173 + 0.31)).g) * wallL;
  float shelfLip = smoothstep(0.875, 0.89, shelfF);
  stone *= 1.0 - shelfOn * 0.42 * smoothstep(0.3, 0.875, shelfF) * (1.0 - shelfLip);
  stone = mix(stone, stone * vec3(1.46, 1.38, 1.22) + 0.02, shelfOn * shelfLip);
  // joints: a bed is not one slab. Two sets of cracks cut it into blocks a few metres across, staggered from
  // course to course, and no two blocks weather to quite the same tone. (Gone by 400 m, where a block is under a pixel.)
  float jointRow = floor(shelfB * 2.0);
  float jointWarp = texture2D(uNoise, wp.xz * 0.013).r * 1.7;
  float jointA = (wp.x * 0.62 + wp.z * 0.78) / 4.6 + jointRow * 0.43 + jointWarp;
  float jointB = (wp.x * 0.78 - wp.z * 0.62) / 5.3 + jointRow * 0.29 - jointWarp;
  float jointTone = texture2D(uNoise, vec2(floor(jointA) * 0.173 + floor(jointB) * 0.117, jointRow * 0.091) + 0.05).g;
  float jointGap = min(min(min(fract(jointA), 1.0 - fract(jointA)) * 4.6, min(fract(jointB), 1.0 - fract(jointB)) * 5.3), min(fract(shelfB * 2.0), 1.0 - fract(shelfB * 2.0)) * 5.5);
  float jointFade = wallL * (1.0 - smoothstep(240.0, 420.0, distance(cameraPosition, wp)));
  stone *= 1.0 + jointFade * ((jointTone - 0.5) * 0.42 - 0.36 * (1.0 - smoothstep(0.08, 0.42, jointGap)));
  // water runs down a cliff from its ledges and leaves long streaks down the fall line: dark where it stays wet,
  // pale where lime has dried. They cross the beds, so a face is not only stripes one way.
  float runTurn = smoothstep(-0.25, 0.25, abs(wn.z) - abs(wn.x));
  float runAcross = mix(wp.z, wp.x, runTurn);
  float runWet = smoothstep(0.55, 0.72, texture2D(uNoise, vec2(runAcross * 0.021, wp.y * 0.0023 + 0.2)).r) * (0.5 + 0.5 * smoothstep(0.3, 0.7, texture2D(uNoise, vec2(runAcross * 0.11, wp.y * 0.012)).g));
  float runLime = smoothstep(0.6, 0.77, texture2D(uNoise, vec2(runAcross * 0.017 + 0.63, wp.y * 0.0019 + 0.71)).g) * (1.0 - runWet);
  stone *= mix(vec3(1.0), vec3(0.6, 0.62, 0.68), wallL * runWet * 0.8);
  stone = mix(stone, stone * vec3(1.36, 1.31, 1.2), wallL * runLime * 0.6);
  // faults: between a block a few metres across and the whole cliff there are the great fractures, tens of
  // metres apart, that cut a face into buttresses. Two sets, steep and leaning opposite ways, each a dark
  // cleft with the rock one side of it standing a shade lighter than the other.
  float faultAlong = mix(wp.z, wp.x, runTurn);
  float faultWarp = texture2D(uNoise, vec2(faultAlong, wp.y) * 0.0041).g * 2.2;
  float faultA = (faultAlong + wp.y * 0.42) / 27.0 + faultWarp, faultB = (faultAlong - wp.y * 0.31) / 41.0 - faultWarp * 0.7;
  float faultGap = min(min(fract(faultA), 1.0 - fract(faultA)) * 27.0, min(fract(faultB), 1.0 - fract(faultB)) * 41.0);
  float faultTone = texture2D(uNoise, vec2(floor(faultA) * 0.317 + 0.11, floor(faultB) * 0.229 + 0.57)).r;
  stone *= 1.0 + wallL * ((faultTone - 0.5) * 0.5 - 0.5 * (1.0 - smoothstep(0.25, 1.5, faultGap)));
  float bench = smoothstep(0.48, 0.86, wn.y + (macro2 - 0.5) * 0.14);
  float turf = bench * (1.0 - smoothstep(91.0, 135.0, wp.y + (macro2 - 0.5) * 22.0));
  vec3 grass = mix(vec3(0.12, 0.19, 0.086), vec3(0.34, 0.36, 0.17), macro);
  vec3 col = mix(stone, grass * (0.82 + 0.33 * macro2), turf * vBiome.x * 0.86);
  // Snow lasts in sheltered high gullies. Sunward faces keep their exposed strata.
  float line = 100.0 + wn.z * 9.0 + (macro - 0.5) * 19.0;
  float drift = smoothstep(0.32, 0.63, macro2 + 0.15 * (1.0 - bedT));
  float snow = vBiome.x * smoothstep(line, line + 16.0, wp.y)
    * smoothstep(0.46, 0.84, wn.y) * drift;
  col = mix(col, vec3(0.79, 0.84, 0.89) * mix(1.0, 0.46, uWet), snow);
  if (vBiome.y > .001) {
    // The harder calcium beds have a pale face and a dark, recessed seam underneath.
    // Turf takes hold on shelves and on the crest even where the adjacent slopes are sheer.
    float datum = wp.y-.024*wp.x + 2.4*sin(wp.x*.023)+1.6*macro2;
    float bedHeight = fract((datum+1.45*sin(wp.x*.15+wp.z*.08))/9.7);
    float recess = 1.0-smoothstep(.055,.22,bedHeight);
    float joints = abs(fract((wp.x+.22*wp.z)/15.0+.24*macro2+floor(datum/8.8)*.38)-.5);
    float crevice = 1.0-smoothstep(.015,.085,joints);
    float fissure = smoothstep(.31,.68,texture(uTexA,vec3(wp.xy*vec2(.027,.055)+macro2*.06,${T.ROCK}.0)).g);
    vec3 bedrock = mix(vec3(.075,.087,.085),vec3(.33,.29,.215),fissure);
    bedrock *= mix(.63,1.20,smoothstep(.23,.71,macro));
    bedrock *= (.68+.55*macro2)*(1.0-.27*recess)*mix(1.0,1.0-.25*crevice,smoothstep(.3,.58,macro));
    float shelf = smoothstep(.49,.80,reefNormal.y+(macro2-.5)*.09);
    float soil = clamp(shelf*(.64+.47*reef.b) + .42*reef.b, 0., 1.);
    bedrock *= clamp(.96+(reef.a-.71)*3.8,.57,1.52);
    vec3 sod = mix(vec3(.026,.062,.024),vec3(.117,.166,.059),macro);
    col = mix(col,mix(bedrock,sod*(.70+.48*reef.a),soil),vBiome.y);
  }
  diffuseColor.rgb = col * mix(1.0, 0.8, uWet);
}`)
      // crags inside each facet: the light falls on rock that is broken smaller than the mesh
      .replace('#include <normal_fragment_begin>', /* glsl */ `#include <normal_fragment_begin>
{
  vec3 cp = vFogWorld;
  vec2 c1 = texture2D(uNoise, cp.xz * 0.011 + cp.y * 0.006).rg - 0.5;
  vec2 c2 = texture2D(uNoise, vec2(cp.x + cp.z, cp.y * 1.7) * 0.027 + 0.3).rg - 0.5;
  vec3 dn = vec3(c1.x * 1.1 + c2.x * 0.7, 0.0, c1.y * 1.1 + c2.y * 0.7);
  // each jointed block of a cliff faces its own way a little (the same blocks the paint draws)
  vec3 jn = normalize(vLandNormal);
  float jFade = smoothstep(0.3, 0.5, 1.0 - jn.y) * (1.0 - vBiome.y) * (1.0 - smoothstep(110.0, 210.0, max(abs(cp.x), abs(cp.z)) - 250.0)) * (1.0 - smoothstep(240.0, 420.0, distance(cameraPosition, cp)));
  float jB = (cp.y - 2.6 * sin(cp.x * 0.021 + cp.z * 0.013) - 3.1 * sin(cp.z * 0.017 - cp.x * 0.009) - 0.13 * cp.z + 0.08 * cp.x) / 11.0;
  float jRow = floor(jB * 2.0), jWarp = texture2D(uNoise, cp.xz * 0.013).r * 1.7;
  float jA = (cp.x * 0.62 + cp.z * 0.78) / 4.6 + jRow * 0.43 + jWarp, jC = (cp.x * 0.78 - cp.z * 0.62) / 5.3 + jRow * 0.29 - jWarp;
  vec2 jLean = texture2D(uNoise, vec2(floor(jA) * 0.291 + jRow * 0.153, floor(jC) * 0.217) + 0.41).rg - 0.5;
  dn += (normalize(cross(jn, vec3(0.0, 1.0, 0.0)) + vec3(1e-4, 0.0, 0.0)) * jLean.x * 1.7 + vec3(0.0, 1.0, 0.0) * jLean.y * 1.1) * jFade;
  normal = normalize(mix(normal,normalize(mat3(viewMatrix)*reefNormal),.83*vBiome.y)
      + (viewMatrix * vec4(dn, 0.0)).xyz * mix(.9,.28,vBiome.y));
}`)
      .replace('#include <lights_fragment_end>', /* glsl */ `#include <lights_fragment_end>
{
  vec3 sun = uFogX[0].xyz;
  vec2 axis = sun.xz / max(length(sun.xz), 0.001);
  vec4 compass = vec4(max(axis.x,0.0),max(-axis.x,0.0),max(axis.y,0.0),max(-axis.y,0.0));
  float horizon = dot(vHorizon, compass * compass);
  float visibility = smoothstep(horizon-.07, horizon+.07, sun.y / max(length(sun.xz),.001));
  reflectedLight.directDiffuse *= mix(1.0, .19+.81*visibility, vBiome.y);
  reflectedLight.indirectDiffuse *= 1.0 - .23 * dot(clamp(vHorizon,0.0,1.0),vec4(.25));
}`)
      // The ranges stand in clear air, not in the mist of the yard: most of what dims them is distance
      // alone (the fog's linear term, doubled out here), its colour deepening toward the sky's blue
      // (gfx/material.ts). As a painter would have it, the air settles in the shade: faces the sun is on
      // keep their own warmth, so a far range reads as warm lights over blue shadows. Rain and storm
      // thicken both terms and still take the ranges away.
      .replace('#include <fog_fragment>', /* glsl */ `{
  vec4 yf = yardFog(vFogWorld);
  float air = 1.0 - exp(-uFogX[2].z * 1.6 * vFogDepth);
  float fa = mix(air, max(air, yf.a), 0.2);
  fa = mix(fa, max(fa,1.0-exp(-vFogDepth*.00086)),vBiome.y);
  vec3 fn = normalize(vLandNormal);
  float sunlit = smoothstep(0.0, 0.45, dot(fn, uFogX[0].xyz)) * smoothstep(0.0, 0.15, uFogX[0].y);
  // Clear-air scattering on the north wall takes its colour from the open sky.
  // Dense air in a squall still follows the same weather as the valley.
  float clearDay = (1.-smoothstep(.44,.82,fa))*smoothstep(.04,.38,uFogX[0].y)*vBiome.y;
  vec3 airLight = mix(yf.rgb,yf.rgb*vec3(.56,.77,1.10),clearDay*.76);
  float transmission = fa*mix(1.,.50,sunlit*(1.-smoothstep(.45,.80,fa)));
  gl_FragColor.rgb = mix(gl_FragColor.rgb,airLight,transmission*(1.-clearDay*.22));
}`);
  };
  mat.customProgramCacheKey = () => 'beyond-land';
  return mat;
}

const HORIZON_AXES = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const HORIZON_DISTANCES = [12, 28, 55, 92];

function buildLand(game: Game): THREE.Mesh {
  const terrain = game.terrain;
  const pos: number[] = [], col: number[] = [], biome: number[] = [], horizon: number[] = [], idx: number[] = [];
  const rows: Array<{ first: number; n: number; u: number[] }> = [];
  const c = new THREE.Color();
  for (const [d, nSide, nArc] of ROWS) {
    const first = pos.length / 3, u: number[] = [];
    const put = (bx: number, bz: number, nx: number, nz: number, uu: number) => {
      const x = bx + nx * d, z = bz + nz * d;
      const y = d === 0 ? terrain.h(bx, bz) : beyondH(x, z);
      pos.push(x, y, z); u.push(uu);
      // the rock of whatever lies inside the edge here, a little paler and cooler further out
      const g = groundAt(clamp(bx, -HALF + 2, HALF - 2), clamp(bz, -HALF + 2, HALF - 2), 0.6, 26);
      c.setRGB(g.r, g.g, g.b, THREE.SRGBColorSpace);
      // (red rock keeps its red out to the far range, paling as it goes)
      const mesa = mesaAt(x, z) * (1 - 0.5 * smooth(110, 210, d)), yard = yardAt(x, z) * smooth(8, 40, d);
      if (mesa > 0) c.lerp(_c2.setHex(0xa07e70), mesa * 0.6);
      if (yard > 0) c.lerp(_c2.setHex(0x8f8777), yard);
      c.lerp(_c2.setHex(0x9a9088), smooth(30, 150, d) * 0.7 * (1 - mesa) * (1 - yard));
      col.push(c.r, c.g, c.b);
      const scarp = scarpWeight(x, z);
      // Four low-frequency horizon slopes let the moving sun drop behind a spur.
      // The rocky catchment is a small part of this static mesh.
      for (const [dx, dz] of HORIZON_AXES) {
        let slope = 0;
        if (scarp > 0) for (const distance of HORIZON_DISTANCES) {
          const rise = beyondH(x + dx * distance, z + dz * distance) - y;
          slope = Math.max(slope, rise / distance);
        }
        horizon.push(slope);
      }
      biome.push((1 - mesaAt(x, z) * smooth(132, 96, d)) * (1 - yard), scarp);
    };
    SIDES.forEach((s, i) => {
      for (let j = 0; j < nSide; j++) { const t = j / nSide; put(s.x + s.dx * t * HALF * 2, s.z + s.dz * t * HALF * 2, s.nx, s.nz, i + t * 0.8); }
      // the corner: the outward normal swings from this side's to the next's
      const nx2 = SIDES[(i + 1) % 4].nx, nz2 = SIDES[(i + 1) % 4].nz, ex = s.x + s.dx * HALF * 2, ez = s.z + s.dz * HALF * 2;
      for (let k = 0; k < nArc; k++) {
        const a = (k / nArc) * (Math.PI / 2), ca = Math.cos(a), sa = Math.sin(a);
        put(ex, ez, s.nx * ca + nx2 * sa, s.nz * ca + nz2 * sa, i + 0.8 + 0.2 * (k / nArc));
      }
    });
    rows.push({ first, n: pos.length / 3 - first, u });
  }
  // stitch each pair of rows: walk both loops together, always advancing the one that is behind
  const tri = (a: number, b: number, cc: number) => {
    const ux = pos[b * 3] - pos[a * 3], uy = pos[b * 3 + 1] - pos[a * 3 + 1], uz = pos[b * 3 + 2] - pos[a * 3 + 2];
    const vx = pos[cc * 3] - pos[a * 3], vz = pos[cc * 3 + 2] - pos[a * 3 + 2], vy = pos[cc * 3 + 1] - pos[a * 3 + 1];
    void uy; void vy;
    // face up, whichever way the loop runs
    if (uz * vx - ux * vz >= 0) idx.push(a, b, cc); else idx.push(a, cc, b);
  };
  for (let r = 0; r + 1 < rows.length; r++) {
    const A = rows[r], B = rows[r + 1];
    let i = 0, j = 0;
    while (i < A.n || j < B.n) {
      const ua = i + 1 < A.n ? A.u[i + 1] : 4, ub = j + 1 < B.n ? B.u[j + 1] : 4;
      const a0 = A.first + (i % A.n), b0 = B.first + (j % B.n);
      if (i < A.n && (j >= B.n || ua <= ub)) { tri(a0, A.first + ((i + 1) % A.n), b0); i++; }
      else { tri(a0, B.first + ((j + 1) % B.n), b0); j++; }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aHorizon', new THREE.Float32BufferAttribute(horizon, 4));
  g.setAttribute('aBiome', new THREE.Float32BufferAttribute(biome, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere(); g.computeBoundingBox();
  const m = new THREE.Mesh(g, landMaterial());
  m.castShadow = false; m.receiveShadow = false; m.matrixAutoUpdate = false; m.frustumCulled = false;
  m.name = 'beyond-land';
  // just before the terrain: the rim hides most of it
  m.renderOrder = 890;
  return m;
}
const _c2 = new THREE.Color();

/**
 * The skirt surrounds every camera, so its bounding sphere alone saves no
 * work. Sort the triangles in a circle, then omit the longest invisible arc.
 * A second lap of the indices lets a view across the seam use one draw.
 * Build this after the firs have sampled the original survey triangles.
 */
function cullSkirt(land: THREE.Mesh) {
  const geo = land.geometry, index = geo.index!, pos = geo.getAttribute('position');
  const n = 48, point = new THREE.Vector3();
  const sectors = Array.from({ length: n }, () => ({
    bounds: new THREE.Box3(), indices: [] as number[], start: 0,
  }));
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i);
    const angle = Math.atan2(pos.getZ(a), pos.getX(a));
    const sector = sectors[Math.floor((angle / TAU + .5) * n) % n];
    for (let j = i; j < i + 3; j++) {
      const v = index.getX(j);
      sector.indices.push(v);
      sector.bounds.expandByPoint(point.fromBufferAttribute(pos, v));
    }
  }
  const count = index.count, order = new Uint16Array(2 * count);
  let at = 0;
  for (const sector of sectors) {
    sector.start = at;
    order.set(sector.indices, at);
    at += sector.indices.length;
    sector.indices.length = 0;
  }
  order.copyWithin(count, 0, count);
  geo.setIndex(new THREE.BufferAttribute(order, 1));
  geo.setDrawRange(0, count);
  land.frustumCulled = true;
  land.intersectsFrustum = frustum => {
    let first = -1, last = 0, start = 0, gap = 0;
    for (let i = 0; i < n; i++) {
      const { bounds, start: offset } = sectors[i];
      if (!(frustum as THREE.Frustum).intersectsBox(bounds)) continue;
      if (first < 0) first = offset;
      else if (offset - last > gap) { gap = offset - last; start = offset; }
      last = sectors[i + 1]?.start ?? count;
    }
    if (first < 0) return false;
    if (count - last + first > gap) { gap = count - last + first; start = first; }
    geo.setDrawRange(start, count - gap);
    return true;
  };
}

// ---------------------------------------------------------------------------------------------
// The wider yard: things tall enough to stand over the rim
// ---------------------------------------------------------------------------------------------
const DARK = 0x2a2d33;
type V3 = [number, number, number];
/** a square member between two points */
export function strut(g: Geo, a: V3, b: V3, t: number, color: number, layer: number = T.METAL) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], len = Math.hypot(dx, dy, dz);
  g.box(t, len, t, { at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], rot: [Math.acos(clamp(dy / len, -1, 1)), Math.atan2(dx, dz), 0], color, layer, uvScale: 0.12, col: 'none', grad: 0.8 });
}
function lamp(g: Geo, at: V3, r: number, color: number, emit = 1.9) { g.ico(r, 0, { at, color, emit, flat: true, col: 'none' }); }

/**
 * Ship-to-shore crane, the kind that owns a port skyline: a portal on four legs, an A-frame over
 * it, and a boom far longer than the crane is tall. Boom along +X; `up` raises its outer half.
 */
function shipCrane(g: Geo, h: number, color: number, up = false) {
  const s = h / 80, legX = 15 * s, legZ = 11 * s, deck = 46 * s, t = 2.4 * s;
  for (const sz of [-1, 1]) {
    for (const sx of [-1, 1]) strut(g, [sx * legX, 0, sz * legZ], [sx * legX, deck, sz * legZ], t, color);
    strut(g, [-legX, deck * 0.42, sz * legZ], [legX, deck * 0.42, sz * legZ], t * 0.7, color);
    strut(g, [-legX, deck * 0.42, sz * legZ], [legX, deck, sz * legZ], t * 0.45, color);
    // A-frame and its back stay
    strut(g, [legX, deck, sz * legZ * 0.7], [legX * 0.4, h, sz * legZ * 0.2], t * 0.8, color);
    strut(g, [-legX, deck, sz * legZ * 0.7], [legX * 0.4, h, sz * legZ * 0.2], t * 0.55, color);
    strut(g, [legX * 0.4, h, sz * legZ * 0.2], [-38 * s, deck + 2 * s, sz * legZ * 0.5], t * 0.3, DARK);
  }
  for (const sx of [-1, 1]) strut(g, [sx * legX, deck, -legZ], [sx * legX, deck, legZ], t * 0.8, color);
  // Trolley rails run along two lower chords. The jib folds about the
  // same horizontal hinge as the stays; a raised crane carries no load.
  const L = 62 * s, ang = up ? 1.05 : 0, hx = 16 * s, hy = deck + 2 * s;
  const tip: V3 = [hx + Math.cos(ang) * L, hy + Math.sin(ang) * L, 0];
  const mid: V3 = [(hx + tip[0]) / 2, (hy + tip[1]) / 2, 0];
  const girder = (start: number, length: number, angle: number, sections: number, taper: number) => {
    g.push().translate(start, hy, 0).rotateZ(angle);
    for (const side of [-1,1]) {
      const z = side * 2.5 * s, depth = 5.4 * s;
      strut(g,[0,0,z],[length,0,z],0.76*s,color);
      strut(g,[0,depth,z],[length,depth*taper,z],0.70*s,color);
      for(let bay=0;bay<sections;bay++) {
        const t0=bay/sections,t1=(bay+1)/sections;
        const d0=depth*(1+(taper-1)*t0),d1=depth*(1+(taper-1)*t1);
        strut(g,[t0*length,0,z],[t0*length,d0,z],0.38*s,color);
        strut(g,[t0*length,bay%2?d0:0,z],[t1*length,bay%2?0:d1,z],0.45*s,color);
        if(side===1)strut(g,[t0*length,0,-z],[t0*length,0,z],0.5*s,color);
      }
      strut(g,[length,0,z],[length,depth*taper,z],0.46*s,color);
    }
    strut(g,[length,0,-2.5*s],[length,0,2.5*s],0.66*s,color);
    g.pop();
  };
  girder(-40*s,56*s,0,7,1);
  girder(hx,L,ang,8,0.34);
  for (const sz of [-1, 1]) {
    strut(g, [legX * 0.4, h, sz * legZ * 0.2], [tip[0] * 0.98, tip[1] + 1.5 * s, sz * 1.6 * s], t * 0.26, DARK);
    if (!up) strut(g, [legX * 0.4, h, sz * legZ * 0.2], [mid[0], mid[1] + 1.5 * s, sz * 1.6 * s], t * 0.26, DARK);
  }
  // machinery house, cab, and a box on the hook
  g.box(18 * s, 8 * s, 10 * s, { at: [-26 * s, deck + 8 * s, 0], color: 0x5f6772, layer: T.PANEL, uvScale: 0.07, col: 'none', grad: 0.75 });
  g.box(18.4 * s, 1.2 * s, 10.4 * s, { at: [-26 * s, deck + 12.4 * s, 0], color: DARK, layer: T.METAL, col: 'none' });
  g.box(8 * s, 2.2 * s, 0.4 * s, { at: [-26 * s, deck + 8.6 * s, 5.1 * s], color: PAL.amber, emit: 1.6, col: 'none' });
  if (!up) {
    const tx = hx + L * 0.42;
    g.box(5 * s, 3 * s, 4 * s, { at: [tx, hy - 3 * s, 0], color: DARK, layer: T.METAL, col: 'none' });
    const loadY = hy - 26 * s;
    for (const x of [-1,1]) for (const z of [-1,1]) {
      const cableX = tx + x * 2.02 * s, cableZ = z * 1.33 * s;
      strut(g,[cableX,hy-3.6*s,cableZ],[cableX,loadY+5*s,cableZ],0.17*s,DARK);
      strut(g,[cableX,loadY+5*s,cableZ],[tx+x*5.6*s,loadY+2.65*s,z*2.4*s],0.22*s,DARK);
    }
    g.box(4.45*s,0.62*s,3.12*s,{at:[tx,loadY+5*s,0],color:DARK,layer:T.METAL,col:'none'});
    g.box(12*s,5.2*s,5*s,{at:[tx,loadY,0],color:0x897656,layer:T.PLANKS,uvScale:0.45,col:'none'});
    for(const end of [-1,1]) {
      for(const z of [-1,1])g.box(0.52*s,5.35*s,0.28*s,{at:[tx+end*5.6*s,loadY,z*2.47*s],color:0x584e3d,layer:T.TIMBER,col:'none'});
      g.box(0.55*s,0.48*s,5.3*s,{at:[tx+end*5.6*s,loadY-2.8*s,0],color:DARK,layer:T.TIMBER,col:'none'});
    }
  }
  lamp(g, [legX * 0.4, h + 2.2 * s, 0], 1.5 * s, PAL.red);
  lamp(g, [tip[0], tip[1] + 2 * s, 0], 1.3 * s, PAL.red);
  lamp(g, [-40 * s, deck + 5 * s, 0], 1.1 * s, PAL.amber);
  for (const sx of [-1, 1]) lamp(g, [sx * legX, deck * 0.42 + 2 * s, legZ + 1.4 * s], 1.0 * s, 0xfff0c8, 1.6);
}

/** Harbour granary and elevator. Grain lifts inside the tall headhouse,
 * crosses the enclosed gallery and falls into a bank of steel bins. */
function granary(g: Geo, h: number, width: number, roof: number) {
  const bin = width * 0.21, siloH = h * 0.58, headX = -width * 0.51;
  for (const x of [-0.09,0.36]) for (const z of [-0.24,0.24]) {
    const cx = x * width, cz = z * width;
    g.cylUp(bin*1.04,bin*1.08,5.5,12,{at:[cx,-2.8,cz],color:0x928976,layer:T.BRICK,uvScale:0.18,col:'none'});
    g.cylUp(bin,bin,siloH,16,{at:[cx,2.55,cz],color:0xafa799,layer:T.METAL,uvScale:0.12,col:'none'});
    for(const fraction of [0.25,0.53,0.80,1])g.cylUp(bin*1.026,bin*1.026,0.37,16,{
      at:[cx,2.55+siloH*fraction-0.16,cz],color:0x706d63,layer:T.METAL,col:'none'});
    g.cylUp(bin*0.15,bin*1.055,bin*0.45,16,{at:[cx,siloH+2.65,cz],color:roof,layer:T.ROOF,col:'none'});
  }
  const headW=width*0.34, headD=width*0.78, eave=h*0.90;
  g.box(headW,eave+3,headD,{at:[headX,(eave-3)/2,0],color:0xaa9b83,layer:T.BRICK,uvScale:0.20,col:'none'});
  for(const z of [-1,1]) {
    for(const x of [-1,1])g.box(1.1,eave+2,1.15,{at:[headX+x*headW*.47,(eave-2)/2,z*headD*.48],color:0x8f8675,layer:T.FREESTONE,uvScale:.27,col:'none'});
    for(const x of [-0.27,0,0.27])g.box(headW*.15,2.8,.28,{at:[headX+x*headW,eave-3.4,z*headD*.505],color:0x494b42,layer:T.METAL,col:'none'});
  }
  g.at(headX,eave,0,0,()=>gableRoof(g,headW+1.2,headD+0.9,h*.078,
    {color:roof, gable:{color:0xa99a82,layer:T.BRICK},thick:0.55,ov:0.75,ovG:0.82}));
  const galleryY=siloH+bin*.45+4.0;
  g.box(width*.90,2.6,3.0,{at:[-width*.02,galleryY,0],color:0x8d816a,layer:T.PLANKS,uvScale:0.22,col:'none'});
  g.box(width*.92,.51,3.6,{at:[-width*.02,galleryY+1.49,0],color:roof,layer:T.ROOF,col:'none'});
  // The gallery discharges into both bins in each pair through enclosed chutes.
  for(const x of [-0.09,0.36])for(const z of [-0.24,0.24]){
    strut(g,[x*width,galleryY,0],[x*width,siloH+2.75+bin*.45,z*width],.95,0x68685a);
  }
}

/** High-bay rack: a steel frame holding containers twenty storeys up, lit along its edges. */
function rackTower(g: Geo, r: Rng, h: number, w: number, d: number) {
  const cols = [0x9c805e, 0x687870, 0x8d634b, 0xb1a58b, 0x595f58, 0x897c66];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.box(2, h, 2, { at: [sx * w / 2, h / 2, sz * d / 2], color: 0x4b525c, layer: T.METAL, uvScale: 0.1, col: 'none', grad: 0.7 });
  const lv = Math.floor(h / 10);
  for (let i = 1; i <= lv; i++) {
    const y = (i / lv) * h;
    g.box(w + 2.4, 0.9, d + 2.4, { at: [0, y, 0], color: i === lv ? DARK : 0x5f6772, layer: T.METAL, uvScale: 0.1, col: 'none' });
    if (i === lv) break;
    // each bay holds a block of boxes, or stands empty
    for (const sx of [-1, 1]) {
      if (r.chance(0.2)) continue;
      const bh = r.range(4.2, 7.6), bw = w / 2 - r.range(1.6, 3);
      g.box(bw, bh, d - 2.4, { at: [sx * (w / 4 + 0.2), y + 0.45 + bh / 2, 0], color: r.pick(cols), layer: T.METAL, uvScale: 0.16, col: 'none', grad: 0.82, jit: 0.06 });
    }
  }
  // Braced end frames keep the long loading aisles open.
  for(const side of [-1,1])for(let bay=0;bay<lv;bay++){
    const y0=bay*h/lv, y1=(bay+1)*h/lv, x=side*w/2;
    strut(g,[x,y0,-d/2],[x,y1,d/2],0.53,0x776f5e);
    strut(g,[x,y0,d/2],[x,y1,-d/2],0.49,0x776f5e);
  }
  // the stacker crane on its roof
  g.box(w * 0.5, 3.4, d * 0.7, { at: [-w * 0.12, h + 2.1, 0], color: PAL.orange, layer: T.PANEL, uvScale: 0.1, col: 'none' });
  strut(g, [-w * 0.12, h + 3, 0], [w * 0.62, h + 8, 0], 1.1, PAL.orange);
  lamp(g, [w * 0.62, h + 9.4, 0], 1.2, PAL.red);
}

/** A maintenance platform carries two downward-aimed floodlights. */
function floodMast(g: Geo, h: number) {
  const mast=0x6c6d60;
  g.cylUp(.52,.94,h+2,8,{at:[0,-2,0],color:mast,layer:T.METAL,col:'none'});
  strut(g,[-3.05,h,0],[3.05,h,0],.52,mast);
  for(const side of [-1,1]){
    strut(g,[0,h-2.2,0],[side*2.9,h,0],.35,mast);
    g.push().translate(side*2.2,h-.14,0).rotateX(-.53);
    g.box(2.02,1.38,1.12,{at:[0,-.64,0],color:0x4c504a,layer:T.METAL,col:'none'});
    g.box(1.51,.91,.12,{at:[0,-.68,-.56],color:0xdfcd9b,emit:.64,layer:T.FLAT,col:'none'});
    g.box(2.18,.19,1.77,{at:[0,.03,-.23],color:mast,layer:T.METAL,col:'none'});
    g.pop();
  }
}

/** The three structures carry six conductors across the head of the pass.
 * The string caps, conductor clamps and sagging span use the same attachment points. */
const LINE_ARMS = [[0.67,0.22], [0.80,0.27], [0.93,0.21]];
const LINE_ANGLE = Math.atan2(24,62);
function transmissionLine(g: Geo) {
  const steel = 0x676d67, bolt = 0x575b55, ceramic = 0xada88a;
  let lastClamps: V3[] = [];
  for(const [x,z,h] of [[-40,-HALF-46,70],[-64,-HALF-108,78],[-88,-HALF-170,66]]) {
    const base = beyondH(x,z), half = h*0.125;
    const world = (u: number, y: number, v: number): V3 => [
      x+u*Math.cos(LINE_ANGLE)+v*Math.sin(LINE_ANGLE), base+y,
      z-u*Math.sin(LINE_ANGLE)+v*Math.cos(LINE_ANGLE)];
    const clamps: V3[] = [];
    g.at(x,base,z,LINE_ANGLE,()=>{
      const stages = [0,.21,.39,.53,.67,.80,.93,1];
      const section = (f: number) => Math.max(.50,half*(1-f)**1.7);
      for(let i=1;i<stages.length;i++) {
        const lo=stages[i-1],hi=stages[i],w0=section(lo),w1=section(hi);
        for(const sx of [-1,1])for(const sz of [-1,1]){
          let y0=lo*h;
          if(i===1){
            const foot=world(sx*w0,0,sz*w0);
            y0=beyondH(foot[0],foot[2])-base;
            g.cylUp(1.12,1.62,3,8,{at:[sx*w0,y0-1.9,sz*w0],color:0xa39b8a,layer:T.BRICK,col:'none'});
          }
          strut(g,[sx*w0,y0,sz*w0],[sx*w1,hi*h,sz*w1],.57,steel);
          if(sx===1){
            strut(g,[sx*w0,y0,sz*w0],[-w1,hi*h,sz*w1],.28,steel);
            if(i%2===1)strut(g,[-w1,hi*h,sz*w1],[w1,hi*h,sz*w1],.34,steel);
          }
          if(sz===-1)strut(g,[sx*w0,y0,sz*w0],[sx*w1,hi*h,w1],.28,steel);
        }
      }
      for(const [f,reach] of LINE_ARMS) for(const side of [-1,1]){
        const y=h*f,u=side*reach*h,inside=side*section(f);
        for(const face of [-1,1]){
          strut(g,[inside,y,face*section(f)],[u,y,0],.46,steel);
          strut(g,[inside,y-h*.053,face*section(f)],[u,y,0],.38,steel);
        }
        const drop=h*.042;
        strut(g,[u,y,0],[u,y-drop,0],.23,bolt);
        for(let j=1;j<=4;j++)g.cylUp(.34,.52,.25,7,{at:[u,y-j*drop/5-.12,0],
          color:ceramic,layer:T.FLAT,col:'none'});
        g.box(.68,.36,.52,{at:[u,y-drop,0],color:bolt,layer:T.METAL,col:'none'});
        clamps.push(world(u,y-drop,0));
      }
    });
    for(let i=0;i<lastClamps.length;i++) {
      const a=lastClamps[i], b=clamps[i], sag=Math.hypot(b[0]-a[0],b[2]-a[2])*.068;
      const span: V3[] = Array.from({length:9},(_,j)=>{
        const t=j/8;
        return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t-4*sag*t*(1-t),a[2]+(b[2]-a[2])*t];
      });
      g.tube(span,.125,4,{div:8,curve:false,color:0x53584f,layer:T.METAL,col:'none'});
    }
    lastClamps=clamps;
  }
}

function buildYard(): THREE.Mesh {
  const g = new Geo(), r = new Rng(7301);
  const put = (x: number, z: number, yaw: number, f: () => void) => g.at(x, beyondH(x, z) - 0.6, z, yaw, f);
  // ---- south: the wider freight yard. Front rank close behind the rim, back rank deep in the haze.
  put(-52, HALF + 74, 0.06, () => shipCrane(g, 84, 0x817863));
  put(58, HALF + 98, Math.PI + 0.1, () => shipCrane(g, 96, 0x78644f, true));
  put(104, HALF + 62, -0.08, () => shipCrane(g, 76, 0x8f795a));
  put(-6, HALF + 168, 0.2, () => shipCrane(g, 104, PAL.rust));
  put(128, HALF + 176, Math.PI - 0.15, () => shipCrane(g, 92, 0x69716a, true));
  put(8, HALF + 58, 0.2, () => granary(g, 59, 26, 0x64716e));
  put(-28, HALF + 126, 0.7, () => granary(g, 74, 34, 0x825b48));
  put(92, HALF + 140, 0.4, () => granary(g, 65, 30, 0x676e65));
  put(34, HALF + 126, 0.05, () => rackTower(g, r, 108, 30, 16));
  put(70, HALF + 52, -0.1, () => rackTower(g, r, 64, 26, 14));
  put(-66, HALF + 150, 0.3, () => rackTower(g, r, 86, 28, 16));
  for (const [x, dz, h] of [[-20, 50, 58], [44, 62, 66], [124, 96, 60], [-70, 100, 62]] as const) put(x, HALF + dz, 0, () => floodMast(g, h));
  // low container blocks: only seen through the south road's arch, but that view runs straight down the road
  for (let i = 0; i < 9; i++) {
    const side = i % 2 ? 1 : -1, x = side * r.range(15, 46), z = HALF + 22 + i * 13;
    put(x, z, r.range(-0.1, 0.1), () => { const n = r.int(2, 5); for (let k = 0; k < n; k++) g.box(12.2, 2.6, 2.44, { at: [r.range(-0.4, 0.4), 1.3 + k * 2.6, 0], color: r.pick([PAL.orange, PAL.teal, PAL.rust, 0xd9c8a2, PAL.cyanDeep, PAL.slate]), layer: T.METAL, uvScale: 0.3, col: 'none', grad: 0.85, jit: 0.05 }); });
  }
  // ---- north, behind the Arc Field: the line that carries its charge away over the pass
  transmissionLine(g);
  g.at(-310, 41, 48, Math.PI/2+0.13, () => aqueduct(g));
  const m = g.mesh(farMat(), false);
  m.receiveShadow = false; m.matrixAutoUpdate = false; m.frustumCulled = false;
  m.name = 'beyond-yard';
  return m;
}

/** Opaque fir silhouettes break the contact between the foothills and snowy headwall.
 * Each radial tier has staggered drooping boughs. The whole stand takes one color draw. */
function foothillForest(land: THREE.BufferGeometry) {
  const rng = new Rng(4721);
  const pos: number[] = [];
  const colors: number[] = [];
  for (let tier = 0; tier < 5; tier++) {
    const base = 0.12 + 0.145 * tier, width = 0.27 * (1 - tier * 0.16);
    for (let i = 0; i < 7; i++) {
      const a = TAU * (i + tier * 0.54) / 7;
      const r = width * rng.range(0.83, 1.16);
      pos.push(Math.cos(a-0.50)*r*0.75, base+0.04, Math.sin(a-0.50)*r*0.75,
        Math.cos(a)*r, base-0.02, Math.sin(a)*r,
        0, base + (tier === 4 ? 0.30 : 0.38), 0);
      pos.push(Math.cos(a)*r, base-0.02, Math.sin(a)*r,
        Math.cos(a+0.50)*r*0.76, base+0.04, Math.sin(a+0.50)*r*0.76,
        0, base + (tier === 4 ? 0.30 : 0.38), 0);
      const tone = new THREE.Color(tier > 2 ? 0x61756b : 0x43594c);
      for (let j = 0; j < 6; j++) colors.push(tone.r, tone.g, tone.b);
    }
  }
  const trunk = new THREE.Color(0x514a40);
  for(let j=0;j<5;j++) {
    const a=TAU*j/5,b=TAU*(j+1)/5;
    pos.push(.031*Math.cos(a),-.14,.031*Math.sin(a),0,.38,0,.031*Math.cos(b),-.14,.031*Math.sin(b));
    for(let k=0;k<3;k++) colors.push(trunk.r,trunk.g,trunk.b);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const forest = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ vertexColors:true, side:THREE.DoubleSide }), 1030);
  const dummy = new THREE.Object3D(), point = new THREE.Vector3();
  const positions = land.getAttribute('position'), indices = land.index!;
  const a = new THREE.Vector3(), ab = new THREE.Vector3(), ac = new THREE.Vector3(), normal = new THREE.Vector3();
  let count = 0, upland = 0, foothill = 0;
  for(let attempt=0;attempt<18000 && count<1030;attempt++) {
    // Plant on the actual triangle. A narrow ravine in the source survey can
    // be several metres deeper than its approximation at the range's drawing distance.
    const face = 3*Math.floor(rng.next()*(indices.count/3));
    a.fromBufferAttribute(positions,indices.getX(face));
    ab.fromBufferAttribute(positions,indices.getX(face+1)).sub(a);
    ac.fromBufferAttribute(positions,indices.getX(face+2)).sub(a);
    normal.crossVectors(ab,ac).normalize();
    if(normal.y<.79) continue;
    const r=Math.sqrt(rng.next()), t=rng.next();
    point.copy(a).addScaledVector(ab,r*(1-t)).addScaledVector(ac,r*t);
    const {x,y,z}=point, high=y>=74;
    if(high) {
      if(upland>=130 || scarpWeight(x,z)<.6 || fbm(x*.03,z*.03,2,351)<.48) continue;
      upland++;
    } else {
      const dist=outDist(x,z);
      if(foothill>=900 || y<8 || dist<15 || dist>150 || yardAt(x,z)>.2 || mesaAt(x,z)>.5 ||
         fbm(x*.017,z*.017,2,428)<.47) continue;
      foothill++;
    }
    const size=high?rng.range(3.2,7.3):rng.range(5.8,12);
    dummy.position.copy(point);
    dummy.rotation.y=rng.range(0,TAU);
    dummy.scale.set(size*rng.range(.72,1.05),size,size);
    dummy.updateMatrix();
    forest.setMatrixAt(count++,dummy.matrix);
  }
  forest.count=count;
  forest.name='Foothill firs';
  return forest;
}

export interface Beyond { land: THREE.Mesh; yard: THREE.Mesh; group: THREE.Group }

export function buildBeyond(game: Game): Beyond {
  const group = new THREE.Group();
  group.name = 'beyond';
  const land = buildLand(game), yard = buildYard();
  group.add(land, yard, foothillForest(land.geometry));
  cullSkirt(land);
  game.scene.add(group);
  game.addSystem({ update() { group.visible = !game.interior; } });
  return { land, yard, group };
}
