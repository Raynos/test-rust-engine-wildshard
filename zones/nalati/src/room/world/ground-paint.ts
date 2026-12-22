// The ground's paint: what the terrain mesh shows at each place (meadow, trodden earth, the river's stones, rock,
// snow), the river's stone tile, and the ground's own vertex shader. Moved here from src/gfx/hand.ts for the zone
// remaster's ground pass (docs/REMASTER-ZONE.md, item 4); the light, the haze and the brush it reads stay there.

import { fromTrack } from '../../travel.ts';
import * as THREE from 'three';
import { PRESS_GLSL, RIVER_Z } from '../gfx/hand.ts';
import { CELL, FORD, GRID_MIN, GRID_N, LAKE, ROADS, STREAM, TARN, WATER_Y } from './layout.ts';

function stoneHash(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 1274126177) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

// ---------------------------------------------------------------- the ground pass's maps (REMASTER-ZONE item 4)

/** The bare ground's painted detail and the roads' lines, made at load (bakeGroundMaps). */
export const groundMaps: { soil: THREE.DataTexture | null; road: THREE.DataTexture | null } = { soil: null, road: null };

/** Metres a side of the soil tile, as the ground reads it at its finest; it is read again at SOIL_MID. */
export const SOIL_TILE = 4.5;
export const SOIL_MID = 23.0;
/** The road map's reach: distances past this many metres from a road's line read as this far. */
export const ROAD_REACH = 12;
const ROAD_N = 1024;
/** How far from the water its wet edge reaches, in metres (the road map's b). */
export const WATER_REACH = 8;
/** Half the stream's ribbon (src/world/water.ts). */
const STREAM_HALF = 1.5;

/** Periodic value noise on a lattice of `p` cells to the tile, warped smooth. */
function tileNoise(u: number, v: number, p: number, seed: number): number {
  const x = u * p;
  const y = v * p;
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const h = (i: number, j: number): number => stoneHash(((i % p) + p) % p, ((j % p) + p) % p, seed);
  const a = h(xi, yi);
  const b = h(xi + 1, yi);
  const c = h(xi, yi + 1);
  const d = h(xi + 1, yi + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function tileFbm(u: number, v: number, p: number, oct: number, seed: number): number {
  let s = 0;
  let w = 0.5;
  let t = 0;
  for (let o = 0; o < oct; o++) {
    s += tileNoise(u, v, p << o, seed + o * 17) * w;
    t += w;
    w *= 0.5;
  }
  return s / t;
}

/**
 * The bare ground's painted detail, one tile (SOIL_TILE metres at its finest read). r: the mottle, a hue's place
 * between the earth's colours, warped so it has no grain; g: height, small stones and lumps of earth standing out of
 * it, and dried cracks sunk in it (the ground's normal is read from it); b: the nearest stone's own number, reaching
 * a little past its rim so a filtered read there keeps it; a: how far into a stone (0 off it, 1 at its crown). A painter's ground: hue varies inside one material, in strokes, not only its value.
 */
export function makeSoilTexture(size = 256): THREE.DataTexture {
  const d = new Uint8Array(size * size * 4);
  const SN = 22; // stone cells a side
  const CN = 7; // crack cells a side
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const u = (i + 0.5) / size;
      const v = (j + 0.5) / size;
      // the mottle: two warped octaves, in strokes longer one way than the other
      const wu = u + (tileFbm(u, v, 4, 3, 11) - 0.5) * 0.22;
      const wv = v + (tileFbm(u, v, 4, 3, 23) - 0.5) * 0.22;
      const mottle = tileFbm(wu, wv, 3, 4, 31) * 0.7 + tileFbm(wu * 2 - wv * 0.4, wv, 8, 2, 37) * 0.3;
      // lumps of earth
      const lump = tileFbm(u, v, 16, 3, 41);
      // stones: cells with a stone in 35% of them, round crowns, each its own size
      let f1 = 9;
      let f2 = 9;
      let sid = 0;
      let sr = 0;
      const px = u * SN;
      const py = v * SN;
      const xi = Math.floor(px);
      const yi = Math.floor(py);
      for (let b = -1; b <= 1; b++)
        for (let a = -1; a <= 1; a++) {
          const gx = (((xi + a) % SN) + SN) % SN;
          const gy = (((yi + b) % SN) + SN) % SN;
          if (stoneHash(gx, gy, 53) > 0.26) continue;
          const cx = xi + a + 0.2 + 0.6 * stoneHash(gx, gy, 59);
          const cy = yi + b + 0.2 + 0.6 * stoneHash(gx, gy, 61);
          const ang = stoneHash(gx, gy, 67) * Math.PI;
          const ca = Math.cos(ang);
          const sa = Math.sin(ang);
          const dx = px - cx;
          const dy = py - cy;
          const r = 0.16 + 0.3 * stoneHash(gx, gy, 71) ** 2;
          const dd = Math.hypot((dx * ca + dy * sa) * 0.8, (dy * ca - dx * sa) * 1.25) / r;
          if (dd < f1) {
            f2 = f1;
            f1 = dd;
            sid = 0.15 + 0.85 * stoneHash(gx, gy, 73);
            sr = r;
          } else if (dd < f2) f2 = dd;
        }
      const stone = f1 < 1 ? 1 - f1 * f1 : 0;
      // (the stone's number reaches past its rim, so a filtered read at the rim is still that stone's)
      const idOut = f1 < 1.8 ? sid : 0;
      // cracks: the edges of large cells, wandering
      const qx = (u + (tileFbm(u, v, 6, 2, 79) - 0.5) * 0.06) * CN;
      const qy = (v + (tileFbm(u, v, 6, 2, 83) - 0.5) * 0.06) * CN;
      const cxi = Math.floor(qx);
      const cyi = Math.floor(qy);
      let c1 = 9;
      let c2 = 9;
      for (let b = -1; b <= 1; b++)
        for (let a = -1; a <= 1; a++) {
          const gx = (((cxi + a) % CN) + CN) % CN;
          const gy = (((cyi + b) % CN) + CN) % CN;
          const ex = cxi + a + stoneHash(gx, gy, 89) - qx;
          const ey = cyi + b + stoneHash(gx, gy, 97) - qy;
          const dd = Math.hypot(ex, ey);
          if (dd < c1) {
            c2 = c1;
            c1 = dd;
          } else if (dd < c2) c2 = dd;
        }
      const crack = Math.max(0, 1 - (c2 - c1) / 0.07);
      const h = Math.min(1, lump * 0.35 + (stone > 0 ? 0.3 + Math.sqrt(stone) * sr * 1.4 : 0) - crack * 0.04 + 0.1);
      const o = (j * size + i) * 4;
      d[o] = mottle * 255;
      d[o + 1] = Math.max(0, h) * 255;
      d[o + 2] = idOut * 255;
      d[o + 3] = Math.sqrt(stone) * 255;
    }
  const t = new THREE.DataTexture(d, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/**
 * The roads' lines over the zone (the bible 4.4: a path is a distance to an authored line, never a noise contour).
 * r: metres to the nearest road's line (a cart road: two wheel ruts and a grass crown), g: to the nearest trail's
 * (one trodden line), both over ROAD_REACH; b: metres to the water's edge (open water, the lake, the tarn, the stream)
 * over WATER_REACH, 0 in the water. roadDistAt: the zone's coarse distance to any line; waterDepthAt: the zone's own
 * (src/world/layout.ts). Yields so a loading bar can move.
 */
export function* makeRoadTexture(
  roadDistAt: (x: number, z: number) => number,
  waterDepthAt: (x: number, z: number) => number,
): Generator<number, THREE.DataTexture> {
  const n = ROAD_N;
  const d = new Uint8Array(n * n * 4);
  const ext = (GRID_N - 1) * CELL;
  const q = { d: 0, s: 0 };
  // b: how far to the water's edge (WATER_REACH m and beyond is 1): the river, the lake, the tarn and the stream.
  // Open water is marked first, then a chamfer distance runs over it twice (forward and back)
  const texel = ext / n;
  const wd = new Float32Array(n * n).fill(WATER_REACH);
  for (let j = 0; j < n; j++) {
    const z = GRID_MIN + ((j + 0.5) / n) * ext;
    for (let i = 0; i < n; i++) {
      const x = GRID_MIN + ((i + 0.5) / n) * ext;
      // (only where some water can be: the river's band, round the lake and the tarn, the stream's line)
      const may = (z > RIVER_Z[0] && z < RIVER_Z[1]) || Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 12 || Math.hypot(x - TARN.x, z - TARN.z) < TARN.r + 2;
      if (may && waterDepthAt(x, z) > 0) wd[j * n + i] = 0;
    }
    if ((j & 127) === 127) yield j / n;
  }
  // the stream: its ribbon laid along its line, a texel at a time (it stops where it meets the river)
  const r = Math.ceil(STREAM_HALF / texel);
  for (let k = 1; k < STREAM.length; k++) {
    const p0 = STREAM[k - 1];
    const p1 = STREAM[k];
    if (p0.z >= 150) break;
    const steps = Math.ceil(Math.hypot(p1.x - p0.x, p1.z - p0.z) / (texel * 0.5));
    for (let t = 0; t <= steps; t++) {
      const x = p0.x + ((p1.x - p0.x) * t) / steps;
      const z = p0.z + ((p1.z - p0.z) * t) / steps;
      const ci = Math.round((x - GRID_MIN) / texel - 0.5);
      const cj = Math.round((z - GRID_MIN) / texel - 0.5);
      for (let b = -r; b <= r; b++)
        for (let a = -r; a <= r; a++) {
          const i = ci + a;
          const j = cj + b;
          if (i < 0 || j < 0 || i >= n || j >= n) continue;
          const dx = GRID_MIN + (i + 0.5) * texel - x;
          const dz = GRID_MIN + (j + 0.5) * texel - z;
          if (dx * dx + dz * dz < STREAM_HALF * STREAM_HALF) wd[j * n + i] = 0;
        }
    }
  }
  const dg = texel * Math.SQRT2;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      let v = wd[k];
      if (i > 0) v = Math.min(v, wd[k - 1] + texel);
      if (j > 0) {
        v = Math.min(v, wd[k - n] + texel);
        if (i > 0) v = Math.min(v, wd[k - n - 1] + dg);
        if (i < n - 1) v = Math.min(v, wd[k - n + 1] + dg);
      }
      wd[k] = v;
    }
  for (let j = n - 1; j >= 0; j--)
    for (let i = n - 1; i >= 0; i--) {
      const k = j * n + i;
      let v = wd[k];
      if (i < n - 1) v = Math.min(v, wd[k + 1] + texel);
      if (j < n - 1) {
        v = Math.min(v, wd[k + n] + texel);
        if (i < n - 1) v = Math.min(v, wd[k + n + 1] + dg);
        if (i > 0) v = Math.min(v, wd[k + n - 1] + dg);
      }
      wd[k] = v;
    }
  yield 1;
  for (let j = 0; j < n; j++) {
    const z = GRID_MIN + ((j + 0.5) / n) * ext;
    for (let i = 0; i < n; i++) {
      const x = GRID_MIN + ((i + 0.5) / n) * ext;
      let road = ROAD_REACH;
      let trail = ROAD_REACH;
      // (the zone's own coarse distance first: most of the zone is far from every line)
      if (roadDistAt(x, z) < ROAD_REACH + 3) for (const r of ROADS) {
        r.field.query(x, z, q);
        if (q.d >= ROAD_REACH) continue;
        // (a bridge carries the road: the ground under it is the river's)
        const si = Math.floor(q.s);
        if (r.bridges.some(([p0, p1]) => si >= p0 && si < p1)) continue;
        if (r.kind === 'road') road = Math.min(road, fromTrack(r.id, q.d));   // travel
        else trail = Math.min(trail, q.d);
      }
      const o = (j * n + i) * 4;
      d[o] = (road / ROAD_REACH) * 255;
      d[o + 1] = (trail / ROAD_REACH) * 255;
      d[o + 2] = (Math.min(wd[j * n + i], WATER_REACH) / WATER_REACH) * 255;
      d[o + 3] = 255;
    }
    if ((j & 63) === 63) yield j / n;
  }
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/** Stones to a side of the stone tile (makeStoneTexture). */
export const STONE_N = 14;

/**
 * The river's stones, as a tile (HAND.md: "Pebbles are stones to 8 m, then patches in two values"). r: the stone's
 * own number (the same over the whole stone); g: its height, 0 in the grit between stones and at a stone's rim, up to
 * 1 on its crown. Three cells in ten are grit, so the stones lie apart. The ground reads it twice, once a little
 * toward the sun: where the height falls toward the sun the stone is lit, where it rises it is the stone's shade
 * side or the shadow it throws on the grit (the graphics bible, 4.3).
 */
export function makeStoneTexture(size = 256): THREE.DataTexture {
  const d = new Uint8Array(size * size * 4);
  const n = STONE_N;
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const px = ((i + 0.5) / size) * n;
      const py = ((j + 0.5) / size) * n;
      const xi = Math.floor(px);
      const yi = Math.floor(py);
      let f1 = 9, f2 = 9, id = 0, big = 0;
      for (let b = -1; b <= 1; b++)
        for (let a = -1; a <= 1; a++) {
          const gx = (((xi + a) % n) + n) % n;
          const gy = (((yi + b) % n) + n) % n;
          const cx = xi + a + 0.2 + 0.6 * stoneHash(gx, gy, 101);
          const cy = yi + b + 0.2 + 0.6 * stoneHash(gx, gy, 151);
          // a stone is longer one way than the other, each its own way
          const ang = stoneHash(gx, gy, 131) * Math.PI;
          const ca = Math.cos(ang), sa = Math.sin(ang);
          const dx = px - cx, dy = py - cy;
          const dd = Math.hypot((dx * ca + dy * sa) * 0.82, (dy * ca - dx * sa) * 1.22);
          if (dd < f1) { f2 = f1; f1 = dd; id = stoneHash(gx, gy, 107); big = stoneHash(gx, gy, 113); }
          else if (dd < f2) f2 = dd;
        }
      // grit between the stones; a stone is round in plan, its crown nearly flat and its shoulder round, and it
      // stops short of the stone beside it
      const stone = big > 0.3;
      const r0 = 0.3 + 0.16 * big;
      const dome = Math.max(0, 1 - (f1 / r0) * (f1 / r0)) * Math.min(1, Math.max(0, (f2 - f1) * 7));
      const h = stone ? 1 - (1 - dome) * (1 - dome) : 0;
      const o = (j * size + i) * 4;
      d[o] = id * 255;
      d[o + 1] = h * 255;
      d[o + 2] = 0;
      d[o + 3] = 255;
    }
  const t = new THREE.DataTexture(d, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

export const HAND_TERRAIN_VERT = /* glsl */ `
varying vec3 vWorld;
varying vec3 vNormal;
varying float vJit;
void main() {
  vWorld = position;
  vNormal = normal;
  // the step's jitter, one number a vertex (P), carried by the mesh so it never moves with the lens
  vec3 p3 = fract(vec3(position.xzx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  vJit = fract((p3.x + p3.y) * p3.z) - 0.5;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;

/** The ground's colours as flat shapes: V1's own palette (src/world/terrain.ts), none of its dressing finer than the mark. */
const GROUND = /* glsl */ `
uniform float uGrassRange;
uniform sampler2D uStoneTex;
${PRESS_GLSL}
// One size of the river's stones (makeStoneTexture), read at a tile of so many metres: each stone a lit top, a shade
// side and the shadow it throws, and nothing finer. few: only stones whose number is above it are there at this
// size. A stone is a mark while it is wider than the finest mark here, and is the patch's own colour past that.
// ls: x how far this place is a lit top, y how far a shade side or a thrown shadow.
void hStones(vec2 xz, float tile, vec2 off, float few, float grit, float gravW, vec2 sun2, inout vec3 grav, inout vec2 ls) {
  float cell = tile / ${STONE_N}.0;
  float k = gravW * (1.0 - smoothstep(cell * 0.3, cell * 0.62, hW));
  vec2 su = xz / tile + off;
  vec4 sa = texture2D(uStoneTex, su);
  vec4 sb = texture2D(uStoneTex, su + sun2 * (0.26 / ${STONE_N}.0));
  float here = HQ(0.1, sa.g) * step(few, sa.r);
  float sunward = HQ(0.1, sb.g) * step(few, sb.r);
  // a stone is paler than the grit it lies in; one in seven is warm, one in ten dark and damp
  float tone = floor(sa.r * 2.999);
  vec3 sc = mix(hex(178., 174., 170.), hex(230., 224., 212.), tone * 0.5);
  sc = mix(sc, hex(200., 180., 152.), step(0.86, fract(sa.r * 7.31)) * 0.7);
  sc = mix(sc, hex(122., 120., 128.), step(0.9, fract(sa.r * 5.37)));
  grav = mix(grav * (1.0 - grit * k), sc, here * k);
  float dh = sa.g * step(few, sa.r) - sb.g * step(few, sb.r);
  ls.x = max(ls.x, HQ(0.07, dh) * here * k);
  ls.y = max(ls.y, HQ(0.07, -dh) * max(here, sunward) * k);
}
#define WATER_LEVEL ${WATER_Y.toFixed(2)}
#define RIVER_Z0 ${RIVER_Z[0].toFixed(1)}
#define RIVER_Z1 ${RIVER_Z[1].toFixed(1)}
#define SOIL_TILE ${SOIL_TILE.toFixed(2)}
#define SOIL_MID ${SOIL_MID.toFixed(2)}
#define ROAD_REACH ${ROAD_REACH.toFixed(1)}
#define WATER_REACH ${WATER_REACH.toFixed(1)}
uniform sampler2D uSoilTex;
uniform sampler2D uRoadTex;
// Painted earth: three of its colours chosen by the mottle (a hue's place, not only a value) and a warm stain in
// strokes over them. Base colours dark and quiet: the light brings the colour (the reference set's notes).
vec3 earthCol(float m, float m2, vec3 dark, vec3 mid, vec3 warm) {
  vec3 c = mix(dark, mid, smoothstep(0.22, 0.68, m));
  return mix(c, warm, smoothstep(0.55, 0.85, m2) * 0.55);
}
// A stone lying on earth: grey-brown, each its own tone, one in six ochre, one in eight dark.
vec3 stoneCol(float id) {
  vec3 c = mix(hex(112., 106., 98.), hex(164., 156., 142.), fract(id * 3.71));
  c = mix(c, hex(150., 118., 82.), step(0.83, fract(id * 7.13)) * 0.7);
  return mix(c, hex(94., 90., 84.), step(0.88, fract(id * 5.29)));
}
vec3 handGround(vec2 xz, float y, vec3 N, float dist, float rnd, out float wrap, out float ao, out float grassK, out vec3 Nd, out float wet, out float sward) {
  // a seam between two grounds wanders a stroke wide: each dab reads the maps a little to its own side.
  // (the far ground, pass 2: past 30 m a dab is a metre and more, and its offset cut every road's side and every
  // rock's outline into steps. There the seam wanders by the ground's own noise instead, at two sizes, metres and
  // a pace, so an outcrop's edge is ragged and a road's verge is worn, and neither is a stair)
  float dabK = 1.0 - smoothstep(16.0, 40.0, dist);
  vec2 wFar = vec2(textureLod(uNoiseTex, xz * 0.019 + 0.53, max(log2(hW * 4.9), 0.0)).r, textureLod(uNoiseTex, xz.yx * 0.019 + 0.17, max(log2(hW * 4.9), 0.0)).r) - 0.5;
  vec2 wNear = hN(xz, 0.11).rg - 0.5;
  vec2 uv = worldUv(xz + (hDab.rg - 0.5) * hDabW * 1.1 * dabK + wFar * 4.2 + wNear * 1.6);
  float ml = max(log2(hW / 1.5), 0.0);
  vec4 m1 = textureLod(uMask1, uv, ml);
  vec4 m2 = textureLod(uMask2, uv, ml);
  vec4 m3 = textureLod(uMask3, uv, ml);
  // swaths of 5 to 15 m share a hue: the blotch without its two finest octaves
  float nBlotch = textureLod(uNoiseTex, xz * 0.013, max(log2(hW * 0.013 * 256.0), 1.5)).r;
  float e = hN(xz, 0.06).g - 0.5 + (rnd - 0.5) * 0.25;
  // the earth's painted detail, read fine and mid (makeSoilTexture); the mips take the fine read to its mean far off
  vec2 uF = xz / SOIL_TILE;
  vec4 sF = texture2D(uSoilTex, uF);
  vec4 sM = texture2D(uSoilTex, xz / SOIL_MID + 0.37);
  float mot = sF.r * 0.45 + sM.r * 0.55;
  float nearD = 1.0 - smoothstep(22.0, 70.0, dist);
  // the tile's slope here (its height spans about 6 cm; a texel is SOIL_TILE / 256 m)
  float hpx = 1.0 / 256.0;
  vec2 grad = vec2(texture2D(uSoilTex, uF + vec2(hpx, 0.0)).g - sF.g, texture2D(uSoilTex, uF + vec2(0.0, hpx)).g - sF.g) * (0.06 / (SOIL_TILE * hpx));
  // a stone's side toward the sun lit and its far side in shade: the light does it by the relief (Nd), except on the
  // phone tier, which has no relief (uDetail 0), where the sides are painted into the colour
  float sunSide = clamp(dot(-grad, normalize(uSunDir.xz + vec2(1e-4))) * 1.6, -1.0, 1.0) * (1.0 - uDetail);
  // the biomes meet at edges, not in washes
  vec4 q2 = vec4(HQ(0.5, m2.r + e * 0.3), m2.g, 0.6 * HQ(0.3, m2.b + e * 0.2), HQ(0.5, m2.a + e * 0.3));
  vec4 q3 = vec4(HQ(0.5, m3.r + e * 0.3), HQ(0.55, m3.g + e * 0.1), HQ(0.5, m3.b + e * 0.3), HQ(0.5, m3.a + e * 0.3));
  // (the far ground, pass 1: past the blades a hillside of cut yellow shapes on one flat green read as paint. Out
  // there the tall grass and the turf come in as washes broken by the swath's own noise, and as a tint, not a field)
  float farG = smoothstep(uGrassRange * 0.5, uGrassRange * 1.15, dist);
  float brk = (hN(xz, 0.021).r - 0.5) * 0.6 + (nBlotch - 0.5) * 0.5;
  q2.r = mix(q2.r, smoothstep(0.15, 0.85, m2.r + brk) * 0.7, farG);
  q3.b = mix(q3.b, smoothstep(0.15, 0.85, m3.b + brk) * 0.75, farG);
  // two greens a swath
  vec3 grass = grassColor(xz, q2, q3, mix(0.22, 0.78, mix(HQ(0.5, nBlotch + (rnd - 0.5) * 0.1), smoothstep(0.3, 0.7, nBlotch), farG)));
  float far = smoothstep(uGrassRange * 0.6, uGrassRange, dist);
  float pressK = pressAt(xz).z;
  // under the blades the hollow, and the dark loam between their roots, so the grass sits in the ground: the sward's
  // floor as dark as a blade's root (the blades' root occlusion, about 0.22); past them the canopy itself. Where the
  // grass was trodden it lies flat and shows its side to the sky
  vec3 loam = earthCol(mot, sM.g, hex(46., 38., 29.), hex(70., 56., 40.), hex(88., 66., 42.));
  // (ground cover pass 1: between the fans the floor is a short turf, not a dark smooth paint: fine dabs of the
  // grass's own green, lit ones and shaded ones a finger apart, a little yellower where the turf is thin)
  float turfN = texture2D(uNoiseTex, xz * 2.3 + sF.rg * 0.4).r * 0.6 + texture2D(uNoiseTex, xz * 0.61 + 0.27).g * 0.4;
  float turfK = smoothstep(0.3, 0.72, turfN) * (1.0 - smoothstep(9.0, 26.0, dist));
  vec3 floorK = mix(vec3(0.24, 0.32, 0.26), vec3(0.62, 0.7, 0.46), turfK);
  vec3 col = grass * mix(floorK, vec3(1.0), max(far, pressK * 0.8));
  sward = (1.0 - max(far, pressK * 0.8));
  col = mix(col, loam, 0.2 * (1.0 - far) * (1.0 - pressK) * smoothstep(0.2, 0.8, sF.r + (sM.g - 0.5) * 0.4));
  // flowers in drifts: flat patches
  float fl = HQ(0.56, m2.g * 0.62 + hN(xz, 0.05).g * 0.5) * step(0.08, m2.g);
  vec3 flCol = mix(hex(250., 208., 62.), hex(168., 104., 214.), step(0.5, m3.g));
  flCol = mix(flCol, hex(244., 242., 236.), step(0.68, m3.g));
  // (flowers drift on the meadow, not down the river's cut bank: its face is turf from the brow to the shelf)
  float bankTurf = (xz.y > RIVER_Z0 && xz.y < RIVER_Z1 ? 1.0 - smoothstep(5.0, 8.0, y - (WATER_LEVEL)) : 0.0) * HQ(0.36, length(N.xz) / max(N.y, 0.2));
  // (far off a drift is a tint in the grass, broken by the grass between the flowers: never a field of one colour)
  col = mix(col, mix(col, flCol, 0.6), fl * (0.3 + 0.3 * hN(xz, 0.31).r) * far * (1.0 - bankTurf) * mix(1.0, 0.4, farG));
  // (the far meadow has a grain and a form: swaths of 30 to 60 m a little darker or lighter, tussocks of a few metres
  // inside them, and a hillside's flank that leans from the sun a tone under the flank that faces it)
  // (the swaths and the tussocks are the blades' own, grass.ts, so the ground and the grass on it are one meadow)
  float swath = smoothstep(0.28, 0.72, textureLod(uNoiseTex, xz * 0.0042 + 0.31, 0.0).g);
  float flank = smoothstep(0.3, 0.95, dot(N, normalize(uSunDir)));
  col *= mix(vec3(0.72, 0.8, 0.78), vec3(1.16, 1.14, 1.0), swath) * mix(0.8, 1.12, hN(xz, 0.057).r) * mix(1.0, mix(0.78, 1.08, flank), farG);
  grassK = q3.a;

  // ---- trodden earth: the roads' own lines (makeRoadTexture). A cart road is two wheel ruts of packed earth with a
  // crown of short grass between them and loose dust and stones to its sides; a trail is one trodden line; a camp
  // or a fold is earth trodden all over
  // (a second, finer break on the cut of a road and of rock, and far off a soft one: past the blades the air takes
  // a verge's last half metre)
  float fineB = wNear.y * 0.35;
  float dirtV = m1.r + e * 0.45 + fineB;
  float dirtW = mix(HQ(mix(0.58, 0.47, HQ(0.56, hN(xz + 17.3, 0.13).b)), dirtV), smoothstep(0.3, 0.7, dirtV), farG);
  // the drove way to the ford is bare earth down its trodden middle, along a line that wanders
  float drove = 0.0;
  {
    float dv = -1.0;
    if (xz.y > ${FORD.south.toFixed(1)} && xz.y < 216.0 && abs(xz.x - (${(FORD.x - 0.45).toFixed(2)})) < 3.2) {
      float dD = abs(xz.x - (${(FORD.x - 0.45).toFixed(2)}) + (textureLod(uNoiseTex, xz * 0.031 + 0.4, 2.0).r - 0.5) * 2.2) - mix(0.12, 0.62, smoothstep(0.34, 0.66, textureLod(uNoiseTex, vec2(xz.y * 0.023, 0.37), 3.0).g)) * smoothstep(216.0, 208.0, xz.y);
      dv = -dD - 0.03 + (hDab.g - 0.5) * 0.3 + e * 0.3;
    }
    drove = HQ(0.0, dv);
    dirtW = max(dirtW, drove);
  }
  vec3 rdw = texture2D(uRoadTex, worldUv(xz)).rgb;
  vec2 rd = rdw.rg * ROAD_REACH;
  float wDist = rdw.b * WATER_REACH;
  float rag = (sM.r - 0.5) * 0.9 + (sF.g - 0.5) * 0.5;
  float rut = (1.0 - smoothstep(0.15, 0.34, abs(rd.r - 0.95 + rag * 0.12))) * (1.0 - smoothstep(2.6, 3.4, rd.r));
  float crown = 1.0 - smoothstep(0.34, 0.62, rd.r + rag * 0.25);
  float tread = max(1.0 - smoothstep(0.3, 0.85, rd.g + rag * 0.3), drove);
  // a camp or a fold, away from any road's line, is trodden all over
  float padK = smoothstep(2.6, 4.0, rd.r) * smoothstep(1.2, 2.0, rd.g) * (1.0 - drove);
  float packed = max(max(rut, tread), padK * 0.75) * dirtW;
  // the dry dust between and beside the tracks, ochre and umber by turns
  vec3 dust = earthCol(mot, sF.r, hex(96., 78., 58.), hex(132., 108., 80.), hex(150., 116., 78.));
  // the packed track: darker, smoother, damp at the bottom of the rut
  vec3 track = earthCol(mot, sM.g, hex(74., 60., 46.), hex(102., 84., 62.), hex(112., 88., 60.));
  vec3 dirt = mix(dust, track, packed);
  // the crown: short grass and earth in patches
  float crownGrass = crown * smoothstep(0.32, 0.6, sF.r + (sM.r - 0.5) * 0.5) * (1.0 - tread);
  dirt = mix(dirt, mix(hex(82., 96., 46.), hex(108., 116., 58.), sM.g), crownGrass * 0.85);
  // stones on the loose earth, fewer in the packed track, none in the crown's grass; dried cracks in the packed track
  // (a stone fades into the earth's colour from 8 m, before the stones read as an even dotting)
  float stoneK = smoothstep(0.08, 0.3, sF.a) * (1.0 - packed * 0.85) * (1.0 - crownGrass) * (1.0 - smoothstep(8.0, 30.0, dist));
  dirt = mix(dirt, stoneCol(sF.b) * (1.0 + sunSide * 0.22), stoneK);
  // the earth beside a stone, on its far side from the sun, is in its shadow
  dirt *= 1.0 - max(-sunSide, 0.0) * 0.25 * (1.0 - stoneK) * step(0.01, sF.b) * nearD;
  col = mix(col, dirt, dirtW);
  // the river's cut bank: where the meadow turns down to the bars, the face is a patch of its own, the grass's
  // dark value with the earth showing where it is steepest
  vec4 nGrav = hN(xz, 0.045);
  float bank = 0.0;
  float bankReach = 0.0;
  float bankFace = 0.0;
  {
    float tanS = length(N.xz) / max(N.y, 0.2);
    float reach = xz.y > RIVER_Z0 && xz.y < RIVER_Z1 ? 1.0 - smoothstep(5.0, 8.0, y - (WATER_LEVEL)) : 0.0;
    float face = HQ(0.36, tanS + (hDab.g - 0.5) * 0.14) * reach * (1.0 - dirtW);
    col = mix(col, mix(col * vec3(0.86, 0.9, 0.88), track, HQ(1.5, tanS + (hDab.r - 0.5) * 0.16)), face);
    bankFace = face;
    bank = face * HQ(1.15, y - (WATER_LEVEL) + (hDab.g - 0.5) * 0.24 - (nGrav.r - 0.5) * 1.7);
    bankReach = reach * HQ(1.15, y - (WATER_LEVEL));
  }
  // river stones: patches in two values, a few damp drifts
  float hemK = (xz.y > RIVER_Z0 && xz.y < RIVER_Z1 ? 1.0 : 0.0) * smoothstep(0.6, 1.4, y - (WATER_LEVEL));
  float gravW = HQ(0.45 + hemK * (nGrav.r - 0.5) * 0.6, m1.g + e * 0.35) * (1.0 - bank);
  vec3 grav = mix(hex(150., 146., 140.), hex(190., 184., 172.), HQ(0.5, nGrav.g + (rnd - 0.5) * 0.3));
  grav = mix(grav, hex(110., 108., 112.), HQ(0.7, hN(xz, 0.21).g + (hDab.g - 0.5) * 0.22) * 0.55);
  {
    vec2 sun2 = normalize(uSunDir.xz + vec2(1e-4));
    vec2 ls = vec2(0.0);
    float dryW = gravW * (xz.y > RIVER_Z0 && xz.y < RIVER_Z1 ? HQ(0.0, y - (WATER_LEVEL) + 0.03) : 1.0);
    hStones(xz, 1.25, vec2(0.0), 0.0, 0.09, dryW, sun2, grav, ls);
    hStones(xz, 3.4, vec2(0.37, 0.61), 0.84, 0.0, dryW, sun2, grav, ls);
    hStones(xz, 8.6, vec2(0.71, 0.23), 0.94, 0.0, dryW, sun2, grav, ls);
    grav *= 1.0 + ls.x * 0.08 - ls.y * 0.28;
  }
  col = mix(col, grav, gravW);

  // ---- rock and scree. The rock's own form is pass 5's meshes; here the ground where rock shows through, grey-brown
  // with ochre stains and lichen on the tops, and at the foot of a face the scree: a fan of loose grey stones
  float rockV = m1.b + e * 0.4 + fineB;
  // (an outcrop's edge is crisp: rock stands out of the turf, it does not fade into it)
  float rockAa = max(fwidth(rockV) * 0.75, 0.035);
  float rockW = max(smoothstep(0.5 - rockAa, 0.5 + rockAa, rockV) * (1.0 - bankFace), HQ(0.0, 0.52 - N.y + e * 0.14) * (1.0 - bankReach));
  // (no painted beds: level bands read as contour lines round the hill, and the strata are pass 5's meshes)
  vec3 rock = earthCol(sM.r, mix(sM.g, sF.r, nearD), hex(78., 74., 70.), hex(122., 116., 106.), hex(138., 112., 80.));
  // lichen grey-green where the rock faces the sky, dark water streaks where it hangs
  rock = mix(rock, hex(106., 112., 84.), smoothstep(0.6, 0.85, N.y + (sM.g - 0.5) * 0.4) * 0.6);
  rock *= 1.0 - smoothstep(0.62, 0.86, texture2D(uSoilTex, vec2(dot(xz, vec2(0.11, 0.07)), y * 0.035)).r) * 0.25 * (1.0 - N.y);
  // behind a face's blocks the ground is the face's own recess: steep rock ground is as dark as the joints between
  // the blocks, so a face is blocks standing out of dark stone and not boulders piled on a tan slope (cliffs, pass 3)
  rock *= mix(0.5, 1.0, smoothstep(0.5, 0.88, N.y));
  // (Gate 4, B8 pass 2: where a face's blocks stand apart, as under the Table at (69, -150), that recess was a wide
  // smooth plane of one dark, a black slice. The face's own stone shows in it, still darker than the blocks: ledges
  // across the fall line, each lit along its lip and shaded under it, broken by fractures down the face)
  {
    float steepR = smoothstep(0.62, 0.38, N.y) * rockW;
    vec2 acr = normalize(vec2(-N.z, N.x) + vec2(1e-4, 0.0));
    float u = dot(xz, acr);
    float jag = texture2D(uSoilTex, vec2(u * 0.045, y * 0.02) + 0.6).g;
    float led = fract(y * 0.55 + jag * 1.6 + u * 0.03);
    float lipL = smoothstep(0.8, 0.96, led) * (1.0 - smoothstep(0.96, 1.0, led));
    float underL = 1.0 - smoothstep(0.0, 0.22, led);
    float fr = texture2D(uSoilTex, vec2(u * 0.16, y * 0.025) + 0.3).b;
    float crack = 1.0 - smoothstep(0.012, 0.04, abs(fr - 0.5));
    rock *= mix(1.0, (0.9 + lipL * 0.75 - underL * 0.3) * (1.0 - crack * 0.4) * (0.85 + 0.3 * jag), steepR);
  }
  // (scree lies below rock: it needs the rock mask's reach, and a steep slope only widens the fan)
  // (and it lies in tongues and spills with turf between, not a grey ring round the rock: pass 2 of the far ground)
  float screeV = m1.b * 2.4 + max(0.86 - N.y, 0.0) * 0.8 * step(0.04, m1.b) - 0.42 + e * 0.3 + ((nGrav.g - 0.5) * 1.3 + fineB) * smoothstep(0.02, 0.15, m1.b);
  float screeAa = max(fwidth(screeV) * 0.75, 0.05);
  float screeW = smoothstep(-screeAa, screeAa, screeV) * (1.0 - rockW) * (1.0 - bankReach) * (1.0 - dirtW);
  vec4 sS = texture2D(uSoilTex, xz / (SOIL_TILE * 0.55) + 0.21);
  vec3 scree = earthCol(sM.r, sF.r, hex(84., 80., 76.), hex(116., 112., 104.), hex(128., 112., 92.));
  // (past the near ground the stones are the scree's own mottle: a stone far off is under a pixel)
  float sA = smoothstep(0.08, 0.3, sF.a);
  float sB = smoothstep(0.08, 0.3, sS.a);
  scree = mix(scree, stoneCol(sB > sA ? sS.b : sF.b) * 0.92 * (1.0 + sunSide * 0.2), max(sA, sB) * nearD);
  col = mix(col, scree, screeW * 0.9);
  col = mix(col, rock, rockW);
  float snowW = HQ(0.47, m1.a + e * 0.3) * HQ(0.52, N.y);
  col = mix(col, hex(236., 240., 248.), snowW);
  float bare = max(max(dirtW, screeW), max(gravW, rockW)) * (1.0 - snowW);
  {
    // the grass is laid in strokes: each dab is the mass's dark, its middle or its light
    float tone = step(0.7, hDab.r) - step(hDab.r, 0.26);
    col *= 1.0 + tone * 0.055 * (1.0 - bare) * (1.0 - snowW);
  }

  // ---- the surface's relief, from the soil tile's height (a normal for a light that shades by it)
  // (not on the rock: the soil tile's stones there read as dents in a sheet)
  Nd = normalize(N + vec3(-grad.x, 0.0, -grad.y) * nearD * mix(0.35, 1.0, bare) * (1.0 - snowW) * (1.0 - rockW * 0.9) * uDetail);

  // ---- wet: the wet meadow, rain on bare ground, puddles in the ruts, and the river's band. Wet earth is darker
  // and holds its hue, and turns glossy (the gloss is for the light; the colour carries it here)
  float puddle = rut * dirtW * smoothstep(0.5, 0.8, uWeather.x + (sM.g - 0.5) * 0.6);
  // (the rain's darkening of open ground is the light's: here only the wet meadow, the puddles, the water's edge)
  wet = clamp(q2.a * 0.55 * (1.0 - snowW) + puddle, 0.0, 1.0);
  col *= mix(vec3(1.0), vec3(0.58, 0.58, 0.62), wet * mix(0.5, 1.0, bare));
  col = mix(col, col * 0.7 + vec3(0.05, 0.06, 0.08), puddle);
  Nd = normalize(mix(Nd, N, puddle));
  {
    // the waterline: the bar is wet a stroke's width up from the river, and under it
    float rise = y - (${WATER_Y.toFixed(2)});
    float slope = length(N.xz) / max(N.y, 0.2);
    float bandH = clamp(hDabW * 0.9 * slope, 0.015, 0.2) * (0.55 + 0.9 * hDab.g);
    float band = (1.0 - HQ(0.0, rise - bandH)) * step(${RIVER_Z[0].toFixed(1)}, xz.y) * step(xz.y, ${RIVER_Z[1].toFixed(1)});
    col *= mix(vec3(1.0), vec3(0.6, 0.65, 0.72), band * mix(0.45, 1.0, bare));
    wet = max(wet, band);
  }
  {
    // the water's edge (the lake, the tarn, the river, the stream): a thin band of silt the water left, ragged,
    // then the earth and the grass dark and glossy with the damp for a few metres up. The water's own edge (foam,
    // the fade on still water) is the water's shader
    float wr = wDist + (sM.r - 0.5) * 0.9 + (sF.g - 0.5) * 0.3;
    float silt = (1.0 - smoothstep(0.5, 0.95, wr)) * (1.0 - snowW);
    vec3 siltCol = earthCol(mot, sF.r, hex(84., 78., 66.), hex(112., 104., 88.), hex(118., 100., 74.));
    col = mix(col, siltCol, silt * 0.9);
    float damp = (1.0 - smoothstep(0.6, 3.6, wr)) * (1.0 - snowW);
    col *= mix(vec3(1.0), vec3(0.6, 0.62, 0.64), damp * mix(0.7, 1.0, max(bare, silt)));
    wet = max(wet, damp);
    Nd = normalize(mix(Nd, N, silt));
  }
  wrap = mix(0.55, 0.12, max(max(rockW, screeW), max(dirtW * 0.7, gravW * 0.6)));
  wrap = mix(wrap, 0.35, snowW);
  // the creases are darker: a rut, a crack, the grit between stones
  ao = (1.0 - q2.b * 0.75) * (1.0 - rut * 0.12 * dirtW * nearD);
  // (the sward's floor is only where the blades stand: not on the road, the gravel, the scree, the rock or the snow)
  sward *= (1.0 - dirtW) * (1.0 - gravW) * (1.0 - screeW * 0.9) * (1.0 - rockW) * (1.0 - snowW);
  return col;
}
`;

export function handTerrainFrag(common: string, shadow: string, light: string, ground: string): string {
  return /* glsl */ `
#define HAND_LAND 1
${common}
${shadow}
${light}
${ground}
${GROUND}
varying vec3 vWorld;
varying vec3 vNormal;
varying float vJit;
uniform vec4 uHoleA;
uniform vec4 uHoleB;
void main() {
  if (abs(vWorld.x - uHoleA.x) < uHoleA.z && abs(vWorld.z - uHoleA.y) < uHoleA.w) discard;
  if (length(vWorld.xz - uHoleB.xy) < uHoleB.z) discard;
  vec3 N = normalize(vNormal);
  // one brush: nothing finer than the distance over 150
  hDist = length(vWorld - uCamPos);
  hW = hDist / 150.0;
  hHaze = vWorld;
  vec3 c = vWorld;
  // a stroke is a fortieth of its distance on the screen, so it is wider on ground that runs edge-on to the eye
  hDabW = hDist / 40.0 / sqrt(max(abs(dot(N, (uCamPos - vWorld) / max(hDist, 0.01))), 0.06));
  hDab = hDabAt(vWorld.xz, H_COMB, hDabW);
  hJit = vJit * 0.4 + (hDab.g - 0.5) * 0.9;
  float rnd = hDab.r;
  float wrap; float ao; float grassK; vec3 Nd; float wet; float sward;
  vec3 col = handGround(c.xz, c.y, N, hDist, rnd, wrap, ao, grassK, Nd, wet, sward);
  // a gust is a band of the lit value crossing the swath; the far ground runs the same band
  float far = smoothstep(uGrassRange * 0.6, uGrassRange, hDist);
  col *= 1.0 + HQ(0.5 + hJit * 0.3, windGust(vWorld.xz)) * 0.3 * far * grassK;
  // the light that shades by the normal (src/gfx/light.ts, docs/look/LIGHT.md): the ground's relief reads in it
  Surface s = surface(col, Nd);
  // past the shadow map's reach the standing trees' shadows come from the flora's mask (flora.ts): the far tier
  float shFar = smoothstep(uShadowParams.y, uShadowParams.z, length(c.xz - uCamPos.xz));
  float shSun = sunShadow(c, dot(N, uSunDir));
  // (read only past the map's reach, and at the mip whose texel is the mark's size: a far pixel's neighbours lie
  // metres apart on the mask, and read at its full size every one of them was a miss in the GPU's texture cache.
  // That one read was the dearest thing rounds 5 to 7 added: 0.6 ms of the phone's GPU frame at A1. Below the
  // high tier the ground does not read it at all, uFarShade 0: there the grass alone carries the far shade)
  if (shFar * uFarShade > 0.0) shSun -= shFar * textureLod(uTreeShadeTex, worldUv(c.xz), max(log2(hW * uWorld.y * 1024.0) + 0.5, 0.0)).r;
  s.shadow = clamp(shSun, 0.0, 1.0) * cloudShadow(vWorld);
  // the blades shade the floor between them: half the sun's key under cover, inside the grass's range
  s.shadow *= 1.0 - 0.5 * sward;
  s.ao = ao;
  s.wrap = wrap;
  // dry earth and rock 0.9, wet mud and stone 0.3 (the rain's own wet is the light's)
  s.rough = mix(0.9, 0.3, wet);
  gl_FragColor = vec4(applyHaze(lightSurface(s, vWorld), hHaze), 1.0);
}`;
}
