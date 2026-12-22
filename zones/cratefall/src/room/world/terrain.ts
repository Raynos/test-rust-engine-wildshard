import * as THREE from 'three';
import { clamp, clamp01 } from '../core/util.ts';
import { GU } from '../gfx/material.ts';
import { T } from '../gfx/textures.ts';
import { CASTER } from './chunks.ts';
import { cutLedges } from './ledges.ts';
import { HALF, LAKE, groundAt, heightRaw } from './layout.ts';
import { STORIES, STORY_GLSL, STORY_U } from './stories.ts';

export const TN = 250;          // cells per side
export const TCELL = (HALF * 2) / TN; // 2 m
const TV = TN + 1;
/** rise per metre under which ground throws no shadow of its own (a sun six degrees up; lower than that it has no strength) */
const CAST_SLOPE = 0.1;
const _v = new THREE.Vector3();
const MAP = 1024;

/**
 * One texel per terrain cell holding its four corner heights, so a blade finds its ground with
 * a single fetch instead of four.
 */
let cellTex: THREE.DataTexture | null = null, cellTexFor: Terrain | null = null;
export function cellHeights(terrain: Terrain): THREE.DataTexture {
  if (cellTex && cellTexFor === terrain) return cellTex;
  const TV = TN + 1, H = terrain.heights, d = new Float32Array(TN * TN * 4);
  for (let iz = 0; iz < TN; iz++) for (let ix = 0; ix < TN; ix++) {
    const i = iz * TV + ix, o = (iz * TN + ix) * 4;
    d[o] = H[i]; d[o + 1] = H[i + 1]; d[o + 2] = H[i + TV]; d[o + 3] = H[i + TV + 1];
  }
  const t = new THREE.DataTexture(d, TN, TN, THREE.RGBAFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.NearestFilter; // float linear filtering is not guaranteed
  t.needsUpdate = true;
  cellTex = t; cellTexFor = terrain;
  return t;
}

export const TERRAIN_HEIGHT_SHADER = /* glsl */ `float terrH(vec2 p) {
  vec2 f = clamp((p + ${HALF.toFixed(1)}) / ${TCELL.toFixed(1)}, 0.0, ${(TN - 0.001).toFixed(3)});
  vec4 h = texelFetch(uCellH, ivec2(floor(f)), 0); vec2 t = fract(f); // h00 h10 h01 h11
  return t.x > t.y ? h.x + (h.y - h.x) * t.x + (h.w - h.y) * t.y : h.x + (h.w - h.z) * t.x + (h.z - h.x) * t.y;
}`;

export class Terrain {
  /** metres from the camera past which a 100 m slab of ground is drawn in 4 m blocks, not 2 m cells */
  static FAR = 150;
  heights = new Float32Array(TV * TV);
  /** 1 for each grid vertex a player can come to stand on (world/ledges.ts) */
  private reach!: Uint8Array;
  group = new THREE.Group();
  colorMap!: THREE.DataTexture;   // rgb ground colour, a grass density
  splatMap!: THREE.DataTexture;   // r dirt, g rock, b gravel, a sand
  heightTex!: THREE.DataTexture;  // R float heights for vertex-shader lookups
  material!: THREE.MeshStandardMaterial;
  /** ground stories (tracks, wear, stains, scorch, litter), for the dev console */
  readonly stories = STORIES;
  /** grass density grid for CPU queries (same res as colour map) */
  private grassGrid = new Uint8Array(MAP * MAP);

  constructor() {
    for (let iz = 0; iz < TV; iz++) for (let ix = 0; ix < TV; ix++)
      this.heights[iz * TV + ix] = heightRaw(-HALF + ix * TCELL, -HALF + iz * TCELL);
    // ledges on the mountains, cut only where no player can come to stand (world/ledges.ts)
    this.reach = cutLedges(this.heights, TV, TCELL);
  }

  /** Height at world x,z, matching the rendered/physics triangulation. */
  h(x: number, z: number): number {
    const fx = clamp((x + HALF) / TCELL, 0, TN - 1e-4), fz = clamp((z + HALF) / TCELL, 0, TN - 1e-4);
    const ix = Math.floor(fx), iz = Math.floor(fz);
    const tx = fx - ix, tz = fz - iz;
    const H = this.heights, i = iz * TV + ix;
    const h00 = H[i], h10 = H[i + 1], h01 = H[i + TV], h11 = H[i + TV + 1];
    // split along the (0,0)-(1,1) diagonal
    if (tx > tz) return h00 + (h10 - h00) * tx + (h11 - h10) * tz;
    return h00 + (h11 - h01) * tx + (h01 - h00) * tz;
  }
  /** Can a player get to this ground at all? Mountain ledges and summits above every route cannot be. */
  reachable(x: number, z: number): boolean {
    const ix = Math.round(clamp((x + HALF) / TCELL, 0, TN)), iz = Math.round(clamp((z + HALF) / TCELL, 0, TN));
    return this.reach[iz * TV + ix] === 1;
  }
  /** Smooth (bilinear) normal. */
  normal(x: number, z: number, out: THREE.Vector3): THREE.Vector3 {
    const e = 1.0;
    const hx = this.h(x + e, z) - this.h(x - e, z), hz = this.h(x, z + e) - this.h(x, z - e);
    return out.set(-hx, 2 * e, -hz).normalize();
  }
  slope(x: number, z: number): number {
    const e = 1.2;
    const hx = this.h(x + e, z) - this.h(x - e, z), hz = this.h(x, z + e) - this.h(x, z - e);
    return 1 - (2 * e) / Math.hypot(hx, 2 * e, hz);
  }
  grassAt(x: number, z: number): number {
    const ix = clamp(Math.floor(((x + HALF) / (HALF * 2)) * MAP), 0, MAP - 1), iz = clamp(Math.floor(((z + HALF) / (HALF * 2)) * MAP), 0, MAP - 1);
    return this.grassGrid[iz * MAP + ix] / 255;
  }

  /** Vertex + index buffers for the physics trimesh. */
  trimesh(): { vertices: Float32Array; indices: Uint32Array } {
    const vertices = new Float32Array(TV * TV * 3);
    for (let iz = 0; iz < TV; iz++) for (let ix = 0; ix < TV; ix++) {
      const o = (iz * TV + ix) * 3;
      vertices[o] = -HALF + ix * TCELL; vertices[o + 1] = this.heights[iz * TV + ix]; vertices[o + 2] = -HALF + iz * TCELL;
    }
    const indices = new Uint32Array(TN * TN * 6);
    let k = 0;
    for (let iz = 0; iz < TN; iz++) for (let ix = 0; ix < TN; ix++) {
      const a = iz * TV + ix, b = a + 1, c = a + TV, d = c + 1;
      indices[k++] = a; indices[k++] = d; indices[k++] = b;
      indices[k++] = a; indices[k++] = c; indices[k++] = d;
    }
    return { vertices, indices };
  }

  build() {
    // ---- maps
    const col = new Uint8Array(MAP * MAP * 4), spl = new Uint8Array(MAP * MAP * 4);
    const size = HALF * 2;
    for (let j = 0; j < MAP; j++) for (let i = 0; i < MAP; i++) {
      const x = -HALF + ((i + 0.5) / MAP) * size, z = -HALF + ((j + 0.5) / MAP) * size;
      const h = this.h(x, z), s = this.slope(x, z);
      const g = groundAt(x, z, s, h);
      const o = (j * MAP + i) * 4;
      col[o] = Math.round(clamp01(g.r) * 255); col[o + 1] = Math.round(clamp01(g.g) * 255); col[o + 2] = Math.round(clamp01(g.b) * 255);
      col[o + 3] = Math.round(clamp01(g.grass) * 255);
      this.grassGrid[j * MAP + i] = col[o + 3];
      spl[o] = Math.round(clamp01(g.dirt) * 255); spl[o + 1] = Math.round(clamp01(g.rock) * 255); spl[o + 2] = Math.round(clamp01(g.gravel) * 255);
      // the lake shore is sand: the same band groundAt colours pale
      const shore = Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 20 ? clamp01((LAKE.level + 1.3 - h) / 1.1) : 0;
      // (sand is the lower half of the channel; the upper half is sand fused to glass)
      spl[o + 3] = Math.round(Math.max(shore * 0.5, clamp01(g.glass) * (1 - clamp01(g.rock))) * 255);
    }
    const mk = (d: Uint8Array, srgb: boolean) => {
      const t = new THREE.DataTexture(d, MAP, MAP, THREE.RGBAFormat);
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true;
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true;
      return t;
    };
    this.colorMap = mk(col, true); this.splatMap = mk(spl, false);
    // Overlapping marks describe the strongest wear at a point. A curve sampled
    // twice as often should leave the same amount of grass between its wheels.
    let unmarkedGrass: Uint8Array | undefined;
    STORIES.thinGrass = (x, z, r, keep) => {
      unmarkedGrass ??= this.grassGrid.slice();
      const px = (v: number) => ((v + HALF) / size) * MAP - 0.5, cx = px(x), cz = px(z), pr = (r / size) * MAP;
      for (let j = Math.max(0, Math.floor(cz - pr)); j <= Math.min(MAP - 1, Math.ceil(cz + pr)); j++) for (let i = Math.max(0, Math.floor(cx - pr)); i <= Math.min(MAP - 1, Math.ceil(cx + pr)); i++) {
        const d = Math.hypot(i - cx, j - cz) / pr;
        if (d >= 1) continue;
        const o = j * MAP + i, k = 1 - (1 - keep) * (d < 0.6 ? 1 : (1 - d) / 0.4);
        col[o * 4 + 3] = Math.min(col[o * 4 + 3], Math.round(unmarkedGrass[o] * k));
        this.grassGrid[o] = col[o * 4 + 3];
      }
    };
    // colour map alpha must stay linear density: fine, alpha is never sRGB-decoded
    const hd = new Float32Array(TV * TV);
    hd.set(this.heights);
    this.heightTex = new THREE.DataTexture(hd, TV, TV, THREE.RedFormat, THREE.FloatType);
    this.heightTex.minFilter = this.heightTex.magFilter = THREE.NearestFilter; // float linear filtering is not guaranteed
    this.heightTex.needsUpdate = true;

    // ---- material
    const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
    const uColor = { value: this.colorMap }, uSplat = { value: this.splatMap };
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTexA = GU.uTexA; sh.uniforms.uTexN = GU.uTexN; sh.uniforms.uNoise = GU.uNoise;
      sh.uniforms.uColorMap = uColor; sh.uniforms.uSplat = uSplat; sh.uniforms.uWet = GU.uWet;
      sh.uniforms.uStory = STORY_U.uStory; sh.uniforms.uTrack = STORY_U.uTrack;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vWPos; varying vec3 vWNor;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vWNor = normalize(mat3(modelMatrix) * normal);`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', /* glsl */ `#include <common>
precision highp sampler2DArray;
uniform sampler2DArray uTexA; uniform sampler2DArray uTexN; uniform sampler2D uColorMap; uniform sampler2D uSplat; uniform sampler2D uNoise; uniform float uWet;
varying vec3 vWPos; varying vec3 vWNor;
vec3 gTerrN; float gTerrR;
// how much of this ground can shine and hold a puddle when wet (gfx/lighting.ts): bare earth yes, turf no
float gTerrSoil;
#define YARD_SOIL gTerrSoil
${STORY_GLSL}`)
        .replace('#include <map_fragment>', /* glsl */ `{
  vec2 muv = (vWPos.xz + ${HALF.toFixed(1)}) / ${(HALF * 2).toFixed(1)};
  vec4 cm = texture2D(uColorMap, muv);
  vec4 sp = texture2D(uSplat, muv);
  // ground stories (world/stories.ts): trodden ground is bare packed earth with the grass's shade gone
  // Exposures occupy steep rock outside the freight routes and camps. Use
  // their two texture units for the scan in place of the track and stain maps.
  #ifdef HIGHLAND_EXPOSURE
    vec4 st = vec4(0.0);
  #else
    vec4 st = storyAt(vWPos);
  #endif
  float wearN = smoothstep(0.22, 0.55, st.r + (texture2D(uNoise, vWPos.xz * 0.15).b - 0.5) * 0.4);
  sp.r = max(sp.r, wearN); sp.b *= 1.0 - wearN * 0.6;
  cm.rgb = mix(cm.rgb, cm.rgb * vec3(0.95, 0.88, 0.8), wearN * 0.6); cm.a *= 1.0 - wearN;
  vec3 wn = normalize(vWNor);
  float slope = 1.0 - wn.y;
  float rockW = clamp(max(sp.g, smoothstep(0.24, 0.46, slope)), 0.0, 1.0);
  float macro = texture2D(uNoise, vWPos.xz * 0.011).r;
  float macro2 = texture2D(uNoise, vWPos.xz * 0.063 + 0.4).g;
  // each layer has its own scale and heading so no two repeat on the same grid
  mat2 grassBasis = mat2(0.92, 0.39, -0.39, 0.92);
  vec2 uvG = grassBasis * vWPos.xz * 0.39;
  mat2 dirtBasis = mat2(0.80, -0.60, 0.60, 0.80);
  vec2 uvD = dirtBasis * vWPos.xz * 0.70;
  mat2 stoneBasis = mat2(0.97, 0.26, -0.26, 0.97);
  vec2 uvV = stoneBasis * vWPos.xz * 0.47;
  vec4 gA = texture(uTexA, vec3(uvG, ${T.GRASS}.0));
  vec4 gN = texture(uTexN, vec3(uvG, ${T.GRASS}.0));
  vec4 dA = texture(uTexA, vec3(uvD, ${T.DIRT}.0));
  vec4 dN = texture(uTexN, vec3(uvD, ${T.DIRT}.0));
  vec4 vA = texture(uTexA, vec3(uvV, ${T.GRAVEL}.0));
  vec4 vN = texture(uTexN, vec3(uvV, ${T.GRAVEL}.0));
  // Return each ground normal from the tile's rotated UV basis to world XZ.
  gN.xy = .5 + (gN.xy - .5) * grassBasis;
  dN.xy = .5 + (dN.xy - .5) * dirtBasis;
  vN.xy = .5 + (vN.xy - .5) * stoneBasis;
  vec4 nA = texture(uTexA, vec3(uvD.yx * 0.9, ${T.SAND}.0));
  // ragged edges: a mid-scale noise and each layer's own light and dark decide who wins near a
  // boundary, so paths fray into the turf in tongues and islands instead of a soft gradient
  vec2 fray = texture2D(uNoise, vWPos.xz * 0.19).gb;
  float edge = (fray.x - 0.5) * 0.9 + (fray.y - 0.5) * 0.35;
  float dW = smoothstep(0.38, 0.62, sp.r + (edge + (dA.r - gA.r) * 0.6) * step(0.02, sp.r) * (1.0 - smoothstep(0.85, 1.0, sp.r)));
  // drifts of small stones lying on bare earth
  float stones = smoothstep(0.6, 0.72, texture2D(uNoise, vWPos.xz * 0.047 + 0.71).r + (vA.r - 0.5) * 0.25);
  vec4 eA = mix(dA, vec4(vA.rgb * 1.05, vA.a), stones * 0.85); vec4 eN = mix(dN, vN, stones * 0.85);
  // far away the tiles blur to one tone; the same paintings at a tenth the scale keep the fields mottled
  float farK = smoothstep(25.0, 110.0, length(vWPos - cameraPosition));
  gA.rgb = mix(gA.rgb, texture(uTexA, vec3(uvG * 0.13, ${T.GRASS}.0)).rgb * 1.04, farK * 0.75);
  eA.rgb = mix(eA.rgb, texture(uTexA, vec3(uvD * 0.11, ${T.DIRT}.0)).rgb, farK * 0.75);
  vec4 sA = mix(gA, eA, dW); vec4 sN = mix(gN, eN, dW);
  float vW = smoothstep(0.38, 0.62, sp.b + (edge + (vA.r - 0.5) * 0.5) * step(0.02, sp.b) * (1.0 - smoothstep(0.85, 1.0, sp.b)));
  sA = mix(sA, vA, vW); sN = mix(sN, vN, vW);
  float nW = smoothstep(0.15, 0.35, sp.a + edge * 0.5 * step(0.01, sp.a) * (1.0 - smoothstep(0.42, 0.5, sp.a)));
  sA = mix(sA, nA, nW); sN = mix(sN, vec4(0.5, 0.5, sN.b, 1.0), nW * 0.7);
  // rock: biplanar on the steep axis
  vec3 an = abs(wn);
  float bx = smoothstep(0.35, 0.65, an.x / (an.x + an.z + 1e-4));
  vec2 uvX = vWPos.zy * 0.09, uvZ = vWPos.xy * 0.09;
  vec4 rA = mix(texture(uTexA, vec3(uvZ, ${T.ROCK}.0)), texture(uTexA, vec3(uvX, ${T.ROCK}.0)), bx);
  vec4 rN = mix(texture(uTexN, vec3(uvZ, ${T.ROCK}.0)), texture(uTexN, vec3(uvX, ${T.ROCK}.0)), bx);
  float rw = clamp((rockW - 0.5 + (rA.r - 0.5) * 0.6) * 3.0 + 0.5, 0.0, 1.0) * step(0.01, rockW);
  // rock seen from far is not the same grain shrunk: its big marks carry, at a seventh of the scale
  vec4 rM = mix(texture(uTexA, vec3(uvZ * 0.14 + 0.37, ${T.ROCK}.0)), texture(uTexA, vec3(uvX * 0.14 + 0.37, ${T.ROCK}.0)), bx);
  rA.rgb *= mix(1.0, 0.42 + 1.25 * dot(rM.rgb, vec3(0.3333)), 0.8 * farK);
  // One reading of the stone repeats every 11 m, so a tall wall is wrinkles of one size. A second
  // reading three times larger, mixed in by patches tens of metres across on the face itself, breaks
  // the repeat and gives the wall forms between its silhouette and its grain.
  float wall = texture2D(uNoise, vec2(dot(vWPos.xz, vec2(0.0092, 0.0071)), vWPos.y * 0.019) + 0.21).b;
  vec3 rL = texture(uTexA, vec3((bx > 0.5 ? vWPos.zy : vWPos.xy) * 0.031 + 0.37, ${T.ROCK}.0)).rgb;
  rA.rgb = mix(rA.rgb, rL * 1.05, smoothstep(0.28, 0.72, wall) * 0.62) * mix(0.82, 1.15, smoothstep(0.25, 0.75, macro2 * 0.45 + wall * 0.55));
  #ifdef HIGHLAND_EXPOSURE
    // Use the native stone at the perimeter. The photographed joint pattern
    // and surface normals follow the measured exposure farther inside.
    vec3 scan = texture2D(uExposureColor,vExposureUv).rgb;
    float grain = dot(scan,vec3(.26,.59,.15));
    float exposed = smoothstep(.05,.72,vExposureEdge) * (.88 + .12 * macro);
    vec3 mineral = mix(vec3(1.0),scan / max(.018,grain),.17);
    rA.rgb = mix(rA.rgb, rA.rgb * (0.50 + 1.69*sqrt(grain)) * mineral, exposed);
    vec2 cuts = texture2D(uExposureNormal,vExposureUv).rg - .5;
  #endif
  // painted beds: broad bands of lighter, darker and warmer stone that follow height, gently folded
  float fold = (macro2 - 0.5) * 5.0 + (macro - 0.5) * 9.0;
  vec2 bed = texture2D(uNoise, vec2((vWPos.y + fold) * 0.021, 0.37)).rg;
  // crisp-edged beds, a dark seam where one ends, and every ledge's top plane lit and warm
  float bedT = smoothstep(0.30, 0.70, bed.x);
  float seam = 1.0 - smoothstep(0.0, 0.035, abs(bed.x - 0.5));
  float topP = smoothstep(0.62, 0.8, wn.y);
  rA.rgb *= mix(0.76, 1.1, bedT) * mix(vec3(1.0), vec3(1.14, 0.98, 0.84), smoothstep(0.6, 0.64, bed.y)) * (1.0 - seam * 0.32 * (1.0 - topP));
  // shelves on a wall too steep to stand on: every bed ends in a lip that takes the light, with the
  // shade of its overhang beneath, deepest at the root. The beds and their fold are the cut ledges'
  // own (world/ledges.ts), so paint and cut agree where both show. Each shelf runs for a stretch and stops.
  float wallK = smoothstep(0.40, 0.58, slope);
  float shelfB = (vWPos.y - 2.6 * sin(vWPos.x * 0.021 + vWPos.z * 0.013) - 3.1 * sin(vWPos.z * 0.017 - vWPos.x * 0.009) - 0.13 * vWPos.z + 0.08 * vWPos.x) / 11.0;
  // (a bed's edge is not ruled: it steps in and out by a metre or two along its length)
  shelfB += (texture2D(uNoise, vWPos.xz * 0.019 + vWPos.y * 0.004).r - 0.5) * 0.3 + (texture2D(uNoise, vWPos.xz * 0.083).g - 0.5) * 0.12;
  float shelfF = fract(shelfB);
  float shelfOn = smoothstep(0.36, 0.46, texture2D(uNoise, vec2(dot(vWPos.xz, vec2(0.0087, 0.0061)), floor(shelfB) * 0.173 + 0.31)).g) * wallK;
  float shelfLip = smoothstep(0.875, 0.89, shelfF);
  float shelfShade = smoothstep(0.3, 0.875, shelfF) * (1.0 - shelfLip);
  rA.rgb *= 1.0 - shelfOn * 0.42 * shelfShade;
  rA.rgb = mix(rA.rgb, rA.rgb * vec3(1.46, 1.38, 1.22) + 0.02, shelfOn * shelfLip);
  // joints: a bed is not one slab. Two sets of cracks cut it into blocks a few metres across, staggered from
  // course to course, and no two blocks weather to quite the same tone. (Gone by 400 m, where a block is under a pixel.)
  float jointRow = floor(shelfB * 2.0);
  float jointWarp = texture2D(uNoise, vWPos.xz * 0.013).r * 1.7;
  float jointA = (vWPos.x * 0.62 + vWPos.z * 0.78) / 4.6 + jointRow * 0.43 + jointWarp;
  float jointB = (vWPos.x * 0.78 - vWPos.z * 0.62) / 5.3 + jointRow * 0.29 - jointWarp;
  float jointTone = texture2D(uNoise, vec2(floor(jointA) * 0.173 + floor(jointB) * 0.117, jointRow * 0.091) + 0.05).g;
  float jointGap = min(min(min(fract(jointA), 1.0 - fract(jointA)) * 4.6, min(fract(jointB), 1.0 - fract(jointB)) * 5.3), min(fract(shelfB * 2.0), 1.0 - fract(shelfB * 2.0)) * 5.5);
  float jointFade = wallK * (1.0 - smoothstep(240.0, 420.0, distance(cameraPosition, vWPos)));
  rA.rgb *= 1.0 + jointFade * ((jointTone - 0.5) * 0.42 - 0.36 * (1.0 - smoothstep(0.08, 0.42, jointGap)));
  // water runs down a cliff from its ledges and leaves long streaks down the fall line: dark where it stays wet,
  // pale where lime has dried. They cross the beds, so a face is not only stripes one way.
  float runTurn = smoothstep(-0.25, 0.25, abs(wn.z) - abs(wn.x));
  float runAcross = mix(vWPos.z, vWPos.x, runTurn);
  float runWet = smoothstep(0.55, 0.72, texture2D(uNoise, vec2(runAcross * 0.021, vWPos.y * 0.0023 + 0.2)).r) * (0.5 + 0.5 * smoothstep(0.3, 0.7, texture2D(uNoise, vec2(runAcross * 0.11, vWPos.y * 0.012)).g));
  float runLime = smoothstep(0.6, 0.77, texture2D(uNoise, vec2(runAcross * 0.017 + 0.63, vWPos.y * 0.0019 + 0.71)).g) * (1.0 - runWet);
  rA.rgb *= mix(vec3(1.0), vec3(0.6, 0.62, 0.68), wallK * runWet * 0.8);
  rA.rgb = mix(rA.rgb, rA.rgb * vec3(1.36, 1.31, 1.2), wallK * runLime * 0.6);
  // faults: between a block a few metres across and the whole cliff there are the great fractures, tens of
  // metres apart, that cut a face into buttresses. Two sets, steep and leaning opposite ways, each a dark
  // cleft with the rock one side of it standing a shade lighter than the other.
  float faultAlong = mix(vWPos.z, vWPos.x, runTurn);
  float faultWarp = texture2D(uNoise, vec2(faultAlong, vWPos.y) * 0.0041).g * 2.2;
  float faultA = (faultAlong + vWPos.y * 0.42) / 27.0 + faultWarp, faultB = (faultAlong - vWPos.y * 0.31) / 41.0 - faultWarp * 0.7;
  float faultGap = min(min(fract(faultA), 1.0 - fract(faultA)) * 27.0, min(fract(faultB), 1.0 - fract(faultB)) * 41.0);
  float faultTone = texture2D(uNoise, vec2(floor(faultA) * 0.317 + 0.11, floor(faultB) * 0.229 + 0.57)).r;
  rA.rgb *= 1.0 + wallK * ((faultTone - 0.5) * 0.5 - 0.5 * (1.0 - smoothstep(0.25, 1.5, faultGap)));
  // where water comes down a face it leaves dark runs
  float run = texture2D(uNoise, vec2(dot(vWPos.xz, vec2(0.083, 0.061)), vWPos.y * 0.0055 + 0.63)).r;
  rA.rgb *= 1.0 - 0.2 * smoothstep(0.56, 0.78, run) * (1.0 - topP) * smoothstep(0.3, 0.6, slope);
  rA.rgb = mix(rA.rgb, rA.rgb * vec3(1.13, 1.10, 1.04) + 0.01, topP);
  // The exposed survey basin cuts through alternating shale and resistant
  // sandstone. Map the dip in world space so outcrops across a ravine agree.
  float survey = smoothstep(120.0,140.0,vWPos.x)*smoothstep(80.0,101.0,vWPos.z)*rw;
  if (survey > .001) {
    float strike = vWPos.y + .048*vWPos.z + 1.5*sin(vWPos.z*.064) + .65*macro2;
    float cycle = fract(strike/6.8), split = fract(strike/2.25+.16*macro);
    float cap = smoothstep(.55,.62,cycle)*(1.0-smoothstep(.91,.96,cycle));
    float shale = 1.0-smoothstep(.08,.25,cycle);
    vec3 sediment = mix(vec3(.77,.77,.82),vec3(1.31,1.18,1.01),cap);
    sediment *= (1.0-.32*shale)*(.83+.17*smoothstep(.03,.16,split));
    rA.rgb *= mix(vec3(1.0),sediment,survey);
  }
  vec3 alb = cm.rgb * mix(sA.rgb * 1.25, rA.rgb * 1.2, rw);
  alb *= (0.86 + 0.3 * macro + 0.1 * macro2) * mix(1.0, 0.62, cm.a * (1.0 - rw));
  // Earth takes its hue from the soil map. Rain and the directional sun provide the colour shifts.
  float soilLuma = dot(alb, vec3(.27,.56,.17));
  alb = mix(alb, mix(vec3(soilLuma),alb,.85),dW*(1.0-rw));
  // The exposed loam loses the green tint of the surrounding meadow as freight wears through it.
  alb = mix(alb, soilLuma*vec3(.84,.65,.47),wearN*dW*(1.0-rw)*.74);
  gTerrR = mix(sA.a, rA.a, rw);
  // leaf litter under the crowns: the painted litter tile, keeping only its leaves, thinning to the rim
  if (st.a > 0.02) {
    vec4 lt = texture(uTexA, vec3(uvG * 0.7, ${T.LITTER}.0));
    float leafy = max(lt.r, lt.g) - lt.b * 0.5 + (macro2 - 0.5) * 0.2;
    float lm = smoothstep(0.0, 0.08, leafy - mix(0.8, 0.22, st.a)) * (1.0 - rw);
    alb = mix(alb, lt.rgb * 1.1, lm); gTerrR = mix(gTerrR, 0.85, lm);
  }
  // The Slagworks: ash trodden pale, rusty clinker lying in drifts, and cinder haul roads worn dark between
  // the ladle cars with a rut down each side. Shapes tens of metres across, so the floor reads from a phone.
  // The Weapon Range and the Climb Yard are used ground, not raked sand: paths trodden between their
  // fittings, damp earth beside dry, a scuffed ring where the dummies stand and the target rush is run,
  // and chalk dust at the foot of each climbing tower.
  float yardR = smoothstep(-101.0, -97.0, vWPos.x) * (1.0 - smoothstep(-41.0, -37.0, vWPos.x)) * smoothstep(-119.0, -115.0, vWPos.z) * (1.0 - smoothstep(-65.0, -61.0, vWPos.z));
  float yardC = smoothstep(-247.0, -243.0, vWPos.x) * (1.0 - smoothstep(-193.0, -189.0, vWPos.x)) * smoothstep(-101.0, -97.0, vWPos.z) * (1.0 - smoothstep(-41.0, -37.0, vWPos.z));
  float used = max(yardR, yardC) * (1.0 - rw);
  if (used > 0.001) {
    vec3 u1 = texture2D(uNoise, vWPos.xz * 0.0125 + 0.57).rgb;
    vec2 u2 = texture2D(uNoise, vWPos.zx * 0.052 + 0.21).rg;
    float dry = smoothstep(0.47, 0.53, u1.g + (u2.x - 0.5) * 0.3);
    vec3 ground = alb * mix(vec3(0.7, 0.63, 0.56), vec3(1.1, 1.08, 1.03), dry);
    float wander = u1.r + (u2.y - 0.5) * 0.03;
    float d = min(abs(wander - 0.4), abs(wander - 0.6));
    float path = 1.0 - smoothstep(0.012, 0.026, d);
    float ring = (1.0 - smoothstep(4.5, 7.5, length(vWPos.xz - vec2(-56.0, -70.5)))) * yardR;
    ring = max(ring, (1.0 - smoothstep(0.8, 2.2, abs(length(vWPos.xz - vec2(-84.0, -75.5)) - 7.0))) * yardR);
    float scuff = max(path * 0.9, ring * (0.6 + 0.4 * u2.x));
    ground = mix(ground, alb * vec3(0.5, 0.43, 0.37), scuff);
    float chalk = max(1.0 - smoothstep(2.5, 6.5, length(vWPos.xz - vec2(-200.0, -50.0))), 1.0 - smoothstep(2.5, 6.5, length(vWPos.xz - vec2(-200.0, -76.0))));
    chalk = max(chalk, 1.0 - smoothstep(3.0, 8.0, length(vWPos.xz - vec2(-225.0, -76.0)))) * yardC * smoothstep(0.3, 0.75, u2.y + u1.b * 0.4);
    ground = mix(ground, vec3(0.8, 0.78, 0.72), chalk * 0.42);
    alb = mix(alb, ground, used);
    gTerrR = mix(gTerrR, mix(gTerrR, 0.72, scuff), used);
  }
  float works = smoothstep(121.0, 127.0, vWPos.x) * (1.0 - smoothstep(243.0, 249.0, vWPos.x)) * (1.0 - smoothstep(73.0, 79.0, abs(vWPos.z))) * (1.0 - rw);
  if (works > 0.001) {
    vec3 w1 = texture2D(uNoise, vWPos.xz * 0.0085 + 0.31).rgb;
    vec2 w2 = texture2D(uNoise, vWPos.zx * 0.034 + 0.13).rg;
    float lum = dot(alb, vec3(.3, .55, .15));
    float clinker = smoothstep(0.5, 0.58, w1.g + (w2.x - 0.5) * 0.2);
    vec3 ground = mix(lum * vec3(1.24, 1.17, 1.06) + 0.03, lum * vec3(1.18, 0.66, 0.44), clinker * 0.85);
    float d = abs(w1.r - 0.5 + (w2.y - 0.5) * 0.015);
    float road = 1.0 - smoothstep(0.014, 0.022, d);
    float rut = 1.0 - smoothstep(0.0015, 0.004, abs(d - 0.009));
    ground = mix(ground, lum * vec3(0.46, 0.45, 0.48), road * 0.88) * (1.0 - rut * 0.38 * road);
    alb = mix(alb, ground, works);
    gTerrR = mix(gTerrR, mix(gTerrR, 0.6, road), works);
  }
  // The Arc Field: sand the coils have fused to slate glass. Pale where it is clean, burnt dark in
  // drifts, and scarred by strikes: thin bright veins that wander and fork. Big shapes only, so it
  // holds at phone size; it is smoother than any earth, so it takes the sky and the coils' light.
  float glass = smoothstep(0.6, 0.9, sp.a) * (1.0 - rw);
  if (glass > 0.001) {
    float gd = length(vWPos - cameraPosition);
    float ripple = texture(uTexA, vec3(uvD.yx * 0.45, ${T.SAND}.0)).r;
    // it cooled in plates: two families of cracks, and each plate a shade of its own
    vec2 c1 = texture2D(uNoise, vWPos.xz * 0.043 + 0.2).rg, c2 = texture2D(uNoise, vWPos.zx * 0.071 + 0.7).gb;
    float crack = (1.0 - smoothstep(0.005, 0.017, min(abs(c1.x - 0.5), abs(c2.x - 0.5)))) * (1.0 - smoothstep(28.0, 60.0, gd));
    float plate = mix(0.84, 1.16, step(0.5, c1.x)) * mix(0.92, 1.08, step(0.5, c2.x));
    float drift = smoothstep(0.45, 0.51, macro2 * 0.75 + macro * 0.45 - 0.12 + (c1.y - 0.5) * 0.1);
    float vq = texture2D(uNoise, vWPos.xz * 0.019 + 0.61).b + (c2.y - 0.5) * 0.04;
    float vein = (1.0 - smoothstep(0.005, 0.02, abs(vq - 0.5))) * smoothstep(0.3, 0.5, macro);
    vec3 ga = mix(vec3(0.125, 0.17, 0.225), vec3(0.045, 0.05, 0.065), drift * 0.9) * (0.7 + 0.6 * ripple) * plate;
    ga *= 1.0 - crack * 0.6;
    ga = mix(ga, vec3(0.36, 0.49, 0.51), vein * 0.62);
    // The field is bedded in broken whinstone. Lightning vitrifies hollows and seams.
    float fused = smoothstep(.51, .67, macro2 * .64 + c1.y * .36);
    vec3 ballast = vA.rgb * vec3(.24,.225,.19) * (.69 + .50 * macro);
    ga = mix(ballast,ga * vec3(.76,.83,.81),fused);
    alb = mix(alb, ga, glass);
    gTerrR = mix(gTerrR, mix(.92,mix(.38,.76,crack),fused), glass);
    sN.xy = mix(sN.xy,vN.xy,glass*(1.0-fused));
  }
  vec2 stTilt = vec2(0.0);
  #ifndef HIGHLAND_EXPOSURE
    storyGround(st, vWPos, alb, gTerrR, stTilt, 1.0 - rw, length(vWPos - cameraPosition));
  #endif
  diffuseColor.rgb *= alb * mix(1.0, 0.78, uWet);
  gTerrR *= mix(1.0, 0.55, uWet);
  gTerrSoil = (1.0 - cm.a) * (1.0 - 0.5 * rw);
  // tangent-ish normal perturbation in world space
  vec2 nxy = mix(sN.xy, rN.xy, rw) * 2.0 - 1.0;
  vec3 tx = normalize(cross(wn, vec3(0.0, 0.0, 1.0)) + vec3(1e-4, 0.0, 0.0));
  vec3 tz = cross(tx, wn);
  vec3 soft = normalize(wn + (tx * nxy.x + tz * nxy.y) * mix(0.75, 0.25, cm.a));
  vec3 rtx = mix(vec3(1.0, 0.0, 0.0), vec3(0.0, 0.0, 1.0), bx);
  vec3 hard = normalize(wn + (rtx * nxy.x + vec3(0.0, 1.0, 0.0) * nxy.y) * 0.9);
  // near rock reads as cut facets: the flat normal of the ground's own 2 m triangles
  vec3 facet = normalize(cross(dFdx(vWPos), dFdy(vWPos))); facet *= sign(dot(facet, wn));
  hard = normalize(mix(hard, facet + (hard - wn) * 0.5, 0.75 * (1.0 - smoothstep(40.0, 90.0, length(vWPos - cameraPosition)))));
  // each jointed block of a cliff faces its own way a little, so one face of the hill is many faces to the sun
  vec2 jointLean = texture2D(uNoise, vec2(floor(jointA) * 0.291 + jointRow * 0.153, floor(jointB) * 0.217) + 0.41).rg - 0.5;
  hard = normalize(hard + (rtx * jointLean.x * 1.7 + vec3(0.0, 1.0, 0.0) * jointLean.y * 1.1) * jointFade);
  gTerrN = normalize(mix(soft, hard, rw) + vec3(stTilt.x, 0.0, stTilt.y));
  #ifdef HIGHLAND_EXPOSURE
    vec3 across = cross(dFdy(vWPos), wn), along = cross(wn, dFdx(vWPos));
    vec2 dx = dFdx(vExposureUv), dy = dFdy(vExposureUv);
    vec3 tangent = across*dx.x + along*dy.x, bitangent = across*dx.y + along*dy.y;
    float basis = inversesqrt(max(max(dot(tangent,tangent),dot(bitangent,bitangent)),1e-12));
    gTerrN = normalize(gTerrN + (tangent*cuts.x + bitangent*cuts.y)*basis*exposed*.45);
  #endif
}`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * gTerrR;')
        .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(gTerrN, 0.0)).xyz);');
      // lighting: the ground takes the baked contact map (gfx/lighting.ts)
      sh.fragmentShader = '#define YARD_GAO\n' + sh.fragmentShader;
    };
    mat.customProgramCacheKey = () => 'terrain';
    this.material = mat;

    // ---- chunk meshes
    const CH = 5, CS = TN / CH;
    for (let cz = 0; cz < CH; cz++) for (let cx = 0; cx < CH; cx++) {
      const n = CS + 1;
      const pos = new Float32Array(n * n * 3), nor = new Float32Array(n * n * 3);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const ix = cx * CS + i, iz = cz * CS + j, o = (j * n + i) * 3;
        const x = -HALF + ix * TCELL, z = -HALF + iz * TCELL;
        pos[o] = x; pos[o + 1] = this.heights[iz * TV + ix]; pos[o + 2] = z;
        const hl = this.heights[iz * TV + Math.max(0, ix - 1)], hr = this.heights[iz * TV + Math.min(TN, ix + 1)];
        const hu = this.heights[Math.max(0, iz - 1) * TV + ix], hd2 = this.heights[Math.min(TN, iz + 1) * TV + ix];
        const nx = hl - hr, nz = hu - hd2, ny = 2 * TCELL, il = 1 / Math.hypot(nx, ny, nz);
        nor[o] = nx * il; nor[o + 1] = ny * il; nor[o + 2] = nz * il;
      }
      // Two sets of triangles over the same vertices: every 2 m cell, and (for a slab seen from far
      // off) 4 m blocks. A block on the slab's edge keeps the edge's middle vertex, as a fan about its
      // own centre, so a far slab meets a near one without a crack.
      const fine = CS * CS * 6, HB = CS / 2;
      let castN = 0;
      const idx = new Uint16Array(fine + (HB * HB * 2 + HB * 4 * 3 + 8) * 3);
      let k = 0;
      // The cells that can throw a shadow come first. A ray of sun that ends in shade left the ground through
      // a slope steeper than the sun is high, so ground flatter than CAST_SLOPE (and not beside such a slope)
      // shades nothing, and the shadow passes draw only the head of the list: none of it under the town.
      const steep = (i: number, j: number) => {
        const ix = clamp(cx * CS + i, 0, TN - 1), iz = clamp(cz * CS + j, 0, TN - 1);
        const a = this.heights[iz * TV + ix], b = this.heights[iz * TV + ix + 1], c = this.heights[(iz + 1) * TV + ix], d = this.heights[(iz + 1) * TV + ix + 1];
        return Math.max(a, b, c, d) - Math.min(a, b, c, d) > CAST_SLOPE * TCELL;
      };
      const castBox = new THREE.Box3();
      for (let pass = 0; pass < 2; pass++) {
        for (let j = 0; j < CS; j++) for (let i = 0; i < CS; i++) {
          let casts = false;
          for (let dj = -1; dj <= 1 && !casts; dj++) for (let di = -1; di <= 1; di++) if (steep(i + di, j + dj)) { casts = true; break; }
          if (casts !== (pass === 0)) continue;
          const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
          idx[k++] = a; idx[k++] = d; idx[k++] = b; idx[k++] = a; idx[k++] = c; idx[k++] = d;
          if (casts) for (const v of [a, b, c, d]) castBox.expandByPoint(_v.fromArray(pos, v * 3));
        }
        if (pass === 0) castN = k;
      }
      for (let j = 0; j < CS; j += 2) for (let i = 0; i < CS; i += 2) {
        const v = (di: number, dj: number) => (j + dj) * n + i + di;
        const W = i === 0, E = i === CS - 2, N = j === 0, S = j === CS - 2;
        if (!W && !E && !N && !S) {
          const a = v(0, 0), b = v(2, 0), c = v(0, 2), d = v(2, 2);
          idx[k++] = a; idx[k++] = d; idx[k++] = b; idx[k++] = a; idx[k++] = c; idx[k++] = d;
          continue;
        }
        // the rim of the block, the way the cells above wind (a, c, d): down the west side, along the south, up the east, back along the north
        const rim = [v(0, 0)];
        if (W) rim.push(v(0, 1));
        rim.push(v(0, 2));
        if (S) rim.push(v(1, 2));
        rim.push(v(2, 2));
        if (E) rim.push(v(2, 1));
        rim.push(v(2, 0));
        if (N) rim.push(v(1, 0));
        const mid = v(1, 1);
        for (let q = 0; q < rim.length; q++) { idx[k++] = mid; idx[k++] = rim[q]; idx[k++] = rim[(q + 1) % rim.length]; }
      }
      const coarse = k - fine;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      g.setIndex(new THREE.BufferAttribute(idx, 1));
      g.computeBoundingSphere(); g.computeBoundingBox();
      const m = new THREE.Mesh(g, mat);
      // the ground stays a shadow caster: at low sun the hills and the rim shade whole fields.
      // A box fits a 100 m slab of ground far better than the default sphere, which keeps the
      // slab out of shadow cascades (and views) it only brushes.
      m.receiveShadow = true; m.castShadow = true;
      const box = g.boundingBox!;
      // (the far set from TERRAIN_FAR metres; a shadow is always thrown by the near one)
      // (and only by the head of it: the cells that can)
      const casters = castN;
      let drawn = 0;
      g.setDrawRange(0, fine);
      const set = (w: number) => { if (w !== drawn) { drawn = w; g.setDrawRange(w === 1 ? fine : 0, w === 1 ? coarse : w === 2 ? casters : fine); } };
      m.onBeforeRender = (_r, _s, camera) => set(box.distanceToPoint(camera.position) > Terrain.FAR ? 1 : 0);
      m.onBeforeShadow = () => set(2);
      m.intersectsFrustum = (f) => (f === CASTER.frusta[0] || f === CASTER.frusta[1] ? casters > 0 && (f as THREE.Frustum).intersectsBox(castBox) : (f as THREE.Frustum).intersectsBox(box));
      m.matrixAutoUpdate = false;
      // after every other opaque mesh: the ground shader is the costliest per pixel and most of it
      // is covered by props, characters and grass. Only the sky (1000) draws later.
      m.renderOrder = 900;
      this.group.add(m);
    }
  }
}
