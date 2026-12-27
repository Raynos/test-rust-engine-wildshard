// The sea's surface (open water, shoals, shore, the Maelstrom's bowl) and the walls of standing water
// round the Maelstrom and the Throne. The vertex shader carries world/sea.ts's sea as it is (its five sines and
// the swell's cusped trains, SWELL_RIDE): boats, swimmers, buoyancy and the lens ride it. The cel sea adds two
// short trains the game does not know of: they lie under its surface but for their crests (SWELL_UP,
// tests/sea-swell.test.ts). The rest is paint.
//
// The cel sea (docs/LOOK.md "Water"; bible §6.6, §6.7, §3.2; docs/look/gaps/r1 "the open sea"):
// - wavelets: three crossing wave trains with peaked crests, bent by noise, drawn in three flat tones by
//   which way each face tilts (away from the eye: sky-lit; toward it: deep). Their size follows the lens
//   (law 5): about 3 m at the bow, 10 to 20 m from a hilltop, long dashes at the horizon, never under
//   three pixels tall, so the surface holds detail to the horizon and has no tile to repeat.
// - the swell: the game's five trains, shaded by their height and lean as the mesh stands, and a ladder of
//   nine longer and shorter trains with cusped crests, of which a pixel is painted with the two that suit its
//   distance: dark troughs, lit faces, and from a low lens a band of turquoise under each crest.
// - whitecaps have a cause and a decay (§6.7): a crest breaks in short lengths where it stands tall inside
//   a gust; each stroke is crisp ahead and erodes into lace behind.
// - what stands in the sea (SEA_CONTACT) is struck on the side the swell comes from and trails lace in its lee.
// - the sun's image is thrown back by each wavelet's own slope, so its road is ribbons on crests.
// - shoals are clear: the bed shows through, under a fine net of light that sits on the bed (parallax),
//   and the shore's foam is measured in metres from the waterline, whatever the beach's slope.

import * as THREE from 'three';
import { CEIL, CELL, EXTENT, MAELSTROM, onIsle, TIDE_HIGH, TIDE_LOW } from '../world/layout.ts';
import { SWELL_CALM, SWELL_DEPTH, SWELL_L0, SWELL_N, SWELL_RATIO, SWELL_RIDE, SWELL_STORM, SWELL_STORM_MAX, WAVES, swellLen, swellTab, waveK, waveW } from '../world/sea.ts';
import type { Sea } from '../world/sea.ts';
import { HEIGHT_UV_GLSL } from './terrainMesh.ts';
import { TOON_PARS, U } from './toon.ts';
import { LOOK_NEW, lk } from './look.ts';
import { pickTier } from './tier.ts';

const GRID_CELL = 2.5;
const GRID_HALF = 80; // cells each side -> +-200 m of real waves
const GRID_R = GRID_CELL * GRID_HALF;
const FAR = 7000;
/** the snap of the grid under the lens (Water.update). The cel sea's mesh is rings round the lens's foot whose
 *  waves fade where a ring cannot carry them, so it follows the lens almost freely */
export const SEA_GRID_SNAP = LOOK_NEW ? 0.25 : GRID_CELL * 2;
/** the cel sea's mesh: a cell is this share of its distance from the lens's foot (the middle RING_MIN m are even) */
// (a phone's glass is a quarter of a laptop's: a cell half as large again is as fine on it, and 41k triangles are 19k)
const PHONE = pickTier(typeof location !== 'undefined' ? location.search : '', typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches).name === 'phone';
const RING_K = PHONE ? 0.066 : 0.045, RING_MIN = 5, RING_SPOKES = PHONE ? 100 : 144;

type Uniforms = Record<string, THREE.IUniform>;

// ---- the swell (bible §6.10 "Gerstner waves"; docs/look/gaps/r2 "swell faces, broken crests", r3 "real swell").
// The ladder of trains is world/sea.ts's (swellTrain there is SWELL_GLSL's swTrain here, line for line). Three of
// them, 17, 31 and 55 m long, are the game's own sea (SWELL_RIDE): the mesh stands on them as the boats ride them,
// as open as the water is to them (SEA_SWELL_TEX, the game's own map). Each vertex hands their phase down, and near
// the lens the fragment shapes their crests from it exactly: faces cut into facets, white water where a crest
// stands tall. The two shortest trains move the mesh but not the game, BELOW its surface but for their crests,
// which top it by at most SWELL_UP m (the Sandpiper's deck is 0.45 m over her waterline). Far off, the fragment
// paints the trains that suit the lens's distance (law 5).
/** how far each of the two short trains that move the mesh but not the game falls from crest to trough (m) */
const SWELL_AMP = [0.14, 0.45];
/** the share of a train's fall that stands over the game's surface */
const SWELL_LIFT = 0.35;
/** the most the drawn sea ever stands over the game's (m), in the worst of a storm (tests/sea-swell.test.ts) */
export const SWELL_UP = SWELL_AMP.reduce((a, b) => a + b, 0) * SWELL_LIFT * (SWELL_CALM + SWELL_STORM * SWELL_STORM_MAX);
/** each train: its heading (x, z), its wavenumber, its angular speed (deep water) */
const SWELL_U = { value: Array.from({ length: SWELL_N }, (_, j) => new THREE.Vector4(...swellTab(j))) };
/** how open the sea is to the swell (world/sea.ts swellExposure), on the terrain's grid: bakeSeaSwell fills it */
export const SEA_SWELL_TEX: { value: THREE.DataTexture } = { value: (() => {
  const t = new THREE.DataTexture(new Uint8Array([0]), 1, 1, THREE.RedFormat);
  t.needsUpdate = true;
  return t;
})() };
/** Hand the game's own map of where the swell runs to the sea's shaders, so the mesh stands on what boats ride. */
export function bakeSeaSwell(sea: Sea): void {
  const n = EXTENT * 2 / CELL + 1;
  const t = new THREE.DataTexture(sea.exposure, n, n, THREE.RedFormat, THREE.UnsignedByteType);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  SEA_SWELL_TEX.value = t;
}
const SWELL_GLSL = /* glsl */ `
uniform vec4 SW[${SWELL_N}];
/** train \`j\` at \`p\`. x: cycles from the crest (-0.66 behind it .. 0.34 ahead); y: the same squeezed to -0.5 .. 0.5
 *  (the trough at both ends); z: the set's strength here, 0..1; w: height, 0 in the trough .. 1 on the cusp.
 *  \`uk\`: radians run along the crest; \`id\`: which crest this is. */
/** train \`j\` at \`p\` as two numbers: its phase in cycles (whole numbers half a cycle behind each crest; it runs on
 *  smoothly over the water, so a vertex may hand it down) and the set's strength here */
vec2 swPhase(int j, vec2 p, float t) {
  vec4 a = SW[j];
  float fj = float(j), al = dot(p, a.xy) * a.z, uk = dot(p, vec2(-a.y, a.x)) * a.z;
  float w1 = sin(al * 0.13 + fj * 1.9);
  float ph = (al - a.w * t + 1.6 * sin(uk * 0.35 + 1.7 * w1 + fj * 2.3) + 0.6 * sin(uk * 0.83 + al * 0.21 + fj * 5.1)) * 0.15915494 + 0.5;
  return vec2(ph, smoothstep(-0.1, 0.7, sin(uk * 0.37 - 2.0 * w1 + (al - 0.5 * a.w * t) * 0.23 + fj * 1.3)));
}
/** a train's shape from its phase and set (swTrain's x, y, z, w) */
vec4 swShape(vec2 pe) {
  float c = fract(pe.x) - 0.5;
  if (c > 0.34) c -= 1.0;
  float x = c > 0.0 ? c * 1.470588 : c * 0.757576;
  float q = 1.0 - 2.0 * abs(x);
  return vec4(c, x, pe.y, q * q);
}
vec4 swTrain(int j, vec2 p, float t, out float uk, out float id) {
  vec4 a = SW[j];
  float fj = float(j), al = dot(p, a.xy) * a.z;
  uk = dot(p, vec2(-a.y, a.x)) * a.z;
  float w1 = sin(al * 0.13 + fj * 1.9);
  float ph = (al - a.w * t + 1.6 * sin(uk * 0.35 + 1.7 * w1 + fj * 2.3) + 0.6 * sin(uk * 0.83 + al * 0.21 + fj * 5.1)) * 0.15915494 + 0.5;
  id = floor(ph);
  float c = ph - id - 0.5;
  // the sets travel at half the crests' speed
  float env = smoothstep(-0.1, 0.7, sin(uk * 0.37 - 2.0 * w1 + (al - 0.5 * a.w * t) * 0.23 + fj * 1.3));
  if (c > 0.34) c -= 1.0;
  float x = c > 0.0 ? c * 1.470588 : c * 0.757576;
  float q = 1.0 - 2.0 * abs(x);
  return vec4(c, x, env, q * q);
}
`;

// ---- contact (gaps r2 "contact with landmarks"): how far each point of the sea is from the nearest solid thing
// standing in it (a Crown Stone, a pile, a boulder, a wreck's rib), and how much it lies in that thing's lee.
// Baked once at boot from the colliders (bible §6.6's trap: "foam from a baked bed misses rocks and banks not in
// the bake"), so whatever a lane stands in the water with a collider gets its collar of foam. The tide moves
// through 4.5 m, so there are three maps, one for each third of its range: a deck the low water never
// reaches has no collar until the high water does.
/** where the Marigold lies (setpieces.ts WRECK) */
const WRECK_AT = onIsle('wreck', { x: -172, z: 52 });
const CONTACT_N = 768, CONTACT_SPAN = EXTENT * 2, CONTACT_REACH = 12;
/** the three bands of height the maps are cut at (low, middle and high water) */
const CONTACT_BANDS: [number, number][] = [[TIDE_LOW - 0.2, -1.9], [-2.1, -0.3], [-0.5, TIDE_HIGH + 0.3]];
/** RGB: metres to the nearest solid at low, middle and high water, over CONTACT_REACH; A: which side of what stands
 *  through low or middle water this is. Over 0.5 is its lee (1 at the solid, gone 10 m down the swell), under 0.5
 *  the side the swell strikes (0 at the solid, gone 4 m up the swell), 0.5 neither */
export const SEA_CONTACT: { value: THREE.DataTexture } = { value: (() => {
  const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 127]), 1, 1, THREE.RGBAFormat);
  t.needsUpdate = true;
  return t;
})() };

/** Bake SEA_CONTACT. \`soups\`: triangle soups (9 numbers a triangle) of every collider mesh; \`cyls\`: upright
 *  cylinders standing at y. */
export function bakeSeaContact(soups: ArrayLike<number>[], cyls: { x: number; y: number; z: number; r: number; h: number }[]): void {
  const N = CONTACT_N, cell = CONTACT_SPAN / N;
  const data = new Uint8Array(N * N * 4), rooted = new Uint8Array(N * N);
  const d = new Float32Array(N * N), occ = new Uint8Array(N * N);
  CONTACT_BANDS.forEach(([y0, y1], band) => {
    occ.fill(0);
    const mark = (x: number, z: number) => {
      const i = Math.floor((x + EXTENT) / cell), j = Math.floor((z + EXTENT) / cell);
      if (i >= 0 && j >= 0 && i < N && j < N) occ[j * N + i] = 1;
    };
    for (const p of soups) for (let o = 0; o + 8 < p.length; o += 9) {
      const lo = Math.min(p[o + 1], p[o + 4], p[o + 7]), hi = Math.max(p[o + 1], p[o + 4], p[o + 7]);
      if (hi < y0 || lo > y1) continue;
      const e = Math.max(Math.hypot(p[o + 3] - p[o], p[o + 4] - p[o + 1], p[o + 5] - p[o + 2]), Math.hypot(p[o + 6] - p[o], p[o + 7] - p[o + 1], p[o + 8] - p[o + 2]), Math.hypot(p[o + 6] - p[o + 3], p[o + 7] - p[o + 4], p[o + 8] - p[o + 5]));
      const n = Math.min(160, Math.max(1, Math.ceil(e / (cell * 0.7))));
      for (let a = 0; a <= n; a++) for (let b = 0; a + b <= n; b++) {
        const u = a / n, v = b / n, w = 1 - u - v, y = p[o + 1] * w + p[o + 4] * u + p[o + 7] * v;
        if (y >= y0 && y <= y1) mark(p[o] * w + p[o + 3] * u + p[o + 6] * v, p[o + 2] * w + p[o + 5] * u + p[o + 8] * v);
      }
    }
    for (const c of cyls) {
      if (c.y + c.h < y0 || c.y > y1) continue;
      const n = Math.ceil(c.r / cell);
      for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) if (Math.hypot(i, j) * cell <= c.r) mark(c.x + i * cell, c.z + j * cell);
    }
    // distance by two sweeps, in cells
    const BIG = 1e6, A = 1, B = Math.SQRT2;
    for (let k = 0; k < N * N; k++) { d[k] = occ[k] ? 0 : BIG; if (occ[k] && band < 2) rooted[k] = 1; }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const k = j * N + i; let v = d[k];
      if (i > 0) v = Math.min(v, d[k - 1] + A);
      if (j > 0) { v = Math.min(v, d[k - N] + A); if (i > 0) v = Math.min(v, d[k - N - 1] + B); if (i < N - 1) v = Math.min(v, d[k - N + 1] + B); }
      d[k] = v;
    }
    for (let j = N - 1; j >= 0; j--) for (let i = N - 1; i >= 0; i--) {
      const k = j * N + i; let v = d[k];
      if (i < N - 1) v = Math.min(v, d[k + 1] + A);
      if (j < N - 1) { v = Math.min(v, d[k + N] + A); if (i < N - 1) v = Math.min(v, d[k + N + 1] + B); if (i > 0) v = Math.min(v, d[k + N - 1] + B); }
      d[k] = v;
    }
    for (let k = 0; k < N * N; k++) data[k * 4 + band] = Math.min(255, (d[k] * cell / CONTACT_REACH) * 255);
  });
  // the lee: each solid's mark carried down the swell (toward +x, +z), widening and dying over 10 m
  const lee = d, fall = cell / 10, wx = 0.8, wz = 0.6, wn = wx + wz - wx * wz;
  // (what a solid's own cells keep is what reached them, so its windward cells are not lee and its leeward are)
  const side = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i;
    const a = i > 0 ? lee[k - 1] : 0, b = j > 0 ? lee[k - N] : 0, c = i > 0 && j > 0 ? lee[k - N - 1] : 0;
    // (the point one cell up the swell lies among these three)
    const up = (a * wx * (1 - wz) + b * wz * (1 - wx) + c * wx * wz) / wn;
    lee[k] = rooted[k] ? 1 : Math.max(0, up - fall);
    side[k] = rooted[k] ? Math.min(1, up) : lee[k];
  }
  // the side the swell strikes: the same mark carried the other way, over 4 m
  const hit = new Float32Array(N * N), fallH = cell / 4;
  for (let j = N - 1; j >= 0; j--) for (let i = N - 1; i >= 0; i--) {
    const k = j * N + i;
    const a = i < N - 1 ? hit[k + 1] : 0, b = j < N - 1 ? hit[k + N] : 0, c = i < N - 1 && j < N - 1 ? hit[k + N + 1] : 0;
    const dn = (a * wx * (1 - wz) + b * wz * (1 - wx) + c * wx * wz) / wn;
    hit[k] = rooted[k] ? 1 : Math.max(0, dn - fallH);
    data[k * 4 + 3] = Math.max(0, Math.min(1, 0.5 + 0.5 * side[k] - 0.5 * (rooted[k] ? Math.min(1, dn) : hit[k]))) * 255;
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  SEA_CONTACT.value.dispose();
  SEA_CONTACT.value = t;
}

/** where waterspouts stand on the sea: (x, z, radius), radius 0 for none. setpieceFx.ts fills it each frame;
 *  the sea churns white under each and runs rings of foam out from it */
export const SEA_SPOUTS: { value: THREE.Vector3[] } = { value: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] };

const MX = MAELSTROM.x.toFixed(1), MZ = MAELSTROM.z.toFixed(1);

const WAVE_GLSL = /* glsl */ `
float waveSum(vec2 p, float t) {
  float h = 0.0;
  ${WAVES.map((w, i) => `h += ${w[3].toFixed(4)} * sin(${waveK(i).toFixed(6)} * (${w[0].toFixed(4)} * p.x + ${w[1].toFixed(4)} * p.y) - ${waveW(i).toFixed(6)} * t);`).join('\n  ')}
  return h;
}
vec2 waveGrad(vec2 p, float t) {
  vec2 g = vec2(0.0);
  ${WAVES.map((w, i) => `g += ${(w[3] * waveK(i)).toFixed(6)} * cos(${waveK(i).toFixed(6)} * (${w[0].toFixed(4)} * p.x + ${w[1].toFixed(4)} * p.y) - ${waveW(i).toFixed(6)} * t) * vec2(${w[0].toFixed(4)}, ${w[1].toFixed(4)});`).join('\n  ')}
  return g;
}
float funnelDepth(vec2 p) {
  float r = length(p - vec2(${MX}, ${MZ}));
  float t = clamp((${MAELSTROM.rOuter.toFixed(1)} - r) / ${(MAELSTROM.rOuter - MAELSTROM.rWall).toFixed(1)}, 0.0, 1.0);
  return ${MAELSTROM.dishDepth.toFixed(1)} * pow(t, 2.2);
}
`;

// ---- the sea's own painted fields: one small tiling texture, drawn once at boot.
// R: distance to the nearest cell wall of a 12-cell Voronoi (0 on the wall): foam lace and the fine net of light.
// G: distance to the cell's own point: bubbles. B: wall distance of a 7-cell Voronoi: the broad net, big lace.
// A: foam's lace, on the 7-cell field: 0 on a cell's wall, rising to 1 in its middle by the gap between the nearest
// point and the next (so a hole is round-cornered, never a polygon), each cell's hole its own size.
function makeSeaTex(): THREE.DataTexture {
  const S = 256;
  const data = new Uint8Array(S * S * 4);
  const field = (n: number, seed: number) => {
    const px = new Float32Array(n * n), py = new Float32Array(n * n), id = new Float32Array(n * n);
    let s = seed;
    const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < n * n; i++) { px[i] = 0.12 + r() * 0.76; py[i] = 0.12 + r() * 0.76; id[i] = r(); }
    const cell = (i: number, j: number) => ((j % n) + n) % n * n + ((i % n) + n) % n;
    /** [wall distance, point distance, id, distance to the next nearest point] at (u, v) in 0..1, distances in cells */
    return (u: number, v: number): [number, number, number, number] => {
      const x = u * n, y = v * n, ix = Math.floor(x), iy = Math.floor(y);
      let best = 1e9, next = 1e9, bx = 0, by = 0, bi = 0, bj = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const c = cell(ix + i, iy + j), dx = ix + i + px[c] - x, dy = iy + j + py[c] - y, d = dx * dx + dy * dy;
        if (d < best) { next = best; best = d; bx = dx; by = dy; bi = ix + i; bj = iy + j; } else if (d < next) next = d;
      }
      let wall = 1e9;
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
        if (i === 0 && j === 0) continue;
        const c = cell(bi + i, bj + j), dx = bi + i + px[c] - x, dy = bj + j + py[c] - y;
        const ex = dx - bx, ey = dy - by, el = Math.hypot(ex, ey);
        if (el < 1e-6) continue;
        wall = Math.min(wall, (0.5 * (bx + dx) * ex + 0.5 * (by + dy) * ey) / el);
      }
      return [wall, Math.sqrt(best), id[cell(bi, bj)], Math.sqrt(next)];
    };
  };
  const a = field(12, 11), b = field(7, 29);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = (x + 0.5) / S, v = (y + 0.5) / S, fa = a(u, v), fb = b(u, v), o = (y * S + x) * 4;
    data[o] = Math.min(1, fa[0] * 2.4) * 255;
    data[o + 1] = Math.min(1, fa[1] * 1.3) * 255;
    data[o + 2] = Math.min(1, fb[0] * 2.4) * 255;
    data[o + 3] = Math.min(1, (fb[3] - fb[1]) * 1.2 * (0.6 + 0.9 * fb[2])) * 255;
  }
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
let seaTexOnce: THREE.DataTexture | null = null;
export const seaTex = (): THREE.DataTexture => (seaTexOnce ??= makeSeaTex());

/** the angle one CSS pixel covers at the game's lenses (50 to 55 degrees over about 900 px): sizes the wavelets to the screen */
const PX = 0.001;

const SEA_CEL = /* glsl */ `
const float WAVE_AMP = ${(WAVES.reduce((a, w) => a + w[3], 0) + SWELL_RIDE.reduce((a, r) => a + r[1], 0) * 0.5).toFixed(3)};
float glitterCell(vec2 p, float t) {
  vec2 c = floor(p), q = fract(p) - 0.5;
  float h = fract(sin(dot(c, vec2(12.9898, 78.233))) * 43758.5453);
  vec2 o = (vec2(h, fract(h * 17.3)) - 0.5) * 0.6;
  // each glint on its own clock
  float tw = smoothstep(0.7, 0.95, sin(t * (1.4 + h * 2.6) + h * 40.0));
  // a round core and four thin points
  vec2 d = q - o;
  float r = length(d);
  float star = (1.0 - smoothstep(0.0004, 0.0014, abs(d.x * d.y))) * (1.0 - smoothstep(0.08, 0.2, r));
  return max(1.0 - smoothstep(0.035, 0.08, r), star) * tw * step(0.3, h);
}
/** glitter: round glints scattered on the water; their cells grow with distance, so each is a few pixels at any range (law 5), never a square */
float glitter(vec2 xz, float dist, float t) {
  float lv = log2(max(dist, 5.0) * 0.2), s = exp2(-floor(lv)), f = smoothstep(0.3, 0.7, fract(lv));
  // (one size is drawn alone over most of its range: the two are both paid for only where they cross over)
  float a = 0.0, b = 0.0;
  if (f < 1.0) a = glitterCell(xz * s * 1.5, t);
  if (f > 0.0) b = glitterCell(xz * s * 0.75 + 7.3, t);
  return mix(a, b, f);
}
/** one octave of wavelets: three crossing trains with peaked crests (3.0, 1.9 and 1.2 m long at scale 1).
 *  Returns the slope in xy (each train's share, not divided by its length: every octave is as steep as the
 *  last) and the height, 0..1, in z. */
vec3 chopOct(vec2 p, float t) {
  vec3 r = vec3(0.0);
  float ph, c, g;
  ph = 2.1 * (0.80 * p.x + 0.60 * p.y) - 2.0 * t; c = 0.5 + 0.5 * sin(ph); g = c * cos(ph) * 0.5; r += vec3(g * 0.80, g * 0.60, c * c * 0.5);
  ph = 3.3 * (0.94 * p.x - 0.34 * p.y) - 2.6 * t + 1.7; c = 0.5 + 0.5 * sin(ph); g = c * cos(ph) * 0.3; r += vec3(g * 0.94, g * -0.34, c * c * 0.3);
  ph = 5.3 * (0.33 * p.x + 0.94 * p.y) - 3.2 * t + 4.1; c = 0.5 + 0.5 * sin(ph); g = c * cos(ph) * 0.2; r += vec3(g * 0.33, g * 0.94, c * c * 0.2);
  return r;
}
/** white water on a breaking swell, before its lace is read. \`c\`: cycles from the crest (over 0 is ahead of
 *  it); \`e\`: a pixel in cycles; \`g\` (0..1): how hard it breaks here, which sets the stroke's depth, so it
 *  tapers to a point at both ends; \`lobe\`: how far the front has spilled ahead of the crest here (round tongues
 *  along it); \`tail\`: how far behind the front the stroke runs. Returns how much this water lies in the stroke, how far behind the front it is (the lace opens by
 *  that) and how soft the solid front's edge is */
vec3 crestMask(float c, float e, float g, float lobe, float tail) {
  float b = -c / max(g, 0.001);
  return vec3((1.0 - smoothstep(-e, e, c - lobe * g)) * (1.0 - smoothstep(tail - 0.06, tail, b)), b, e / max(g, 0.05));
}
/** one sheet of wash on a beach. \`x\`: metres seaward of its leading edge; \`w\`: how deep its lace runs behind the
 *  edge; \`line\`: how thick the solid edge is; \`px\`: a pixel in metres */
float swashSheet(float x, float w, float line, float px, float lace) {
  // (holes open behind the edge until threads are left, and the threads go as one, by their own thinning: a high
  // cut here leaves only the net's knots, which are dots)
  float k = clamp(x / w, 0.0, 1.0), thr = mix(0.3, 0.8, sqrt(k)), e = 0.05 + px * 0.35;
  float body = (1.0 - smoothstep(0.6, 1.0, k)) * smoothstep(thr - e, thr + e, lace);
  return smoothstep(-px, px, x) * max(1.0 - smoothstep(line, line + 0.03 + px, x), body * 0.95);
}

/** a ridge of the Maelstrom: a wave breaking inward on a spiral. \`c\` runs -0.5..0.5 across one ridge, 0 on its
 *  crest and positive ahead of it (inward); \`e\` is a pixel in the same units; \`g\` its strength here; \`teeth\`
 *  a field drawn out along the current: behind the crisp front the foam is combed into long feathers. */
float ridgeStroke(float c, float e, float g, float teeth) {
  float b = -c / max(g, 0.001);
  float core = 1.0 - smoothstep(0.07, 0.07 + e / max(g, 0.05), b - (teeth - 0.5) * 0.06);
  float thr = mix(0.36, 0.9, clamp((b - 0.05) / 0.5, 0.0, 1.0));
  float trail = (1.0 - smoothstep(0.5, 0.56, b)) * smoothstep(thr - 0.05, thr + 0.05, teeth);
  return (1.0 - smoothstep(0.0, e, c)) * max(core, trail * 0.95) * step(0.02, g);
}
`;

function seaGeometry(): THREE.BufferGeometry {
  const n = GRID_HALF * 2 + 1;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) pos.push((i - GRID_HALF) * GRID_CELL, 0, (j - GRID_HALF) * GRID_CELL);
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
    // alternate the diagonal for a livelier facet pattern
    if ((i + j) % 2 === 0) idx.push(a, c, d, a, d, b); else idx.push(a, c, b, b, c, d);
  }
  // apron out to the horizon: fan the boundary to four far corners
  const base = pos.length / 3;
  pos.push(-FAR, 0, -FAR, FAR, 0, -FAR, FAR, 0, FAR, -FAR, 0, FAR);
  const F = [base, base + 1, base + 2, base + 3];
  const side = (get: (k: number) => number, f0: number, f1: number) => {
    for (let k = 0; k < n - 1; k++) idx.push(get(k), get(k + 1), k < (n - 1) / 2 ? f0 : f1);
    idx.push(get(Math.floor((n - 1) / 2)), f1, f0);
  };
  side((k) => k, F[0], F[1]);                         // north edge (j = 0)
  side((k) => k * n + (n - 1), F[1], F[2]);           // east edge
  side((k) => (n - 1) * n + (n - 1 - k), F[2], F[3]); // south edge
  side((k) => (n - 1 - k) * n, F[3], F[0]);           // west edge
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

const SEA_VERT = /* glsl */ `
  uniform float uSeaTime, uSeaLevel, uSwell;
  uniform vec4 uStorm;
  uniform sampler2D uHeightTex;
  uniform vec2 uGridOrigin;
  varying vec3 vWPos;
  varying float vWave;
  varying float vFade;
  ${HEIGHT_UV_GLSL}
  ${WAVE_GLSL}
  void main() {
    vec3 wp = position;
    float dc = max(abs(position.x), abs(position.z));
    float fade = 1.0 - smoothstep(${(GRID_R * 0.7).toFixed(1)}, ${(GRID_R * 0.96).toFixed(1)}, dc);
    wp.xz += uGridOrigin;
    float bottom = texture2D(uHeightTex, heightUV(wp.xz)).r;
    float shoal = 0.08 + 0.92 * smoothstep(0.2, 14.0, uSeaLevel - bottom);
    float swell = uSwell + uStorm.w * 1.6 * (1.0 - smoothstep(uStorm.z * 0.5, uStorm.z, length(wp.xz - uStorm.xy)));
    float w = waveSum(wp.xz, uSeaTime) * swell * shoal * fade;
    // low-poly chop: every vertex bobs on its own phase
    float hsh = fract(sin(dot(wp.xz, vec2(12.9898, 78.233))) * 43758.5453);
    float chop = sin(uSeaTime * (1.1 + hsh * 0.9) + hsh * 6.2831) * ${lk('0.0', '0.13')} * (0.35 + 0.65 * shoal) * fade * (0.6 + 0.4 * swell);
    wp.y = uSeaLevel + w + chop - funnelDepth(wp.xz);
    vWPos = wp;
    vWave = w / max(swell, 0.01);
    vFade = fade;
    gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  }`;

/** The cel sea's mesh: rings round the lens's foot, each cell a fixed share of its distance (so the water is
 *  cut as finely on screen at the bow as at 200 m), drawn from the horizon inward so near water lies over far. */
function seaRings(): THREE.BufferGeometry {
  const radii: number[] = [];
  for (let r = RING_K * RING_MIN; r < FAR;) { radii.push(r); r += r < RING_MIN ? RING_K * RING_MIN : r < 700 ? r * RING_K : r * 0.3; }
  radii.push(FAR);
  const n = RING_SPOKES, pos: number[] = [0, 0, 0], idx: number[] = [];
  radii.forEach((r, j) => { for (let i = 0; i < n; i++) { const a = ((i + (j % 2) * 0.5) / n) * Math.PI * 2; pos.push(Math.cos(a) * r, 0, Math.sin(a) * r); } });
  for (let j = radii.length - 2; j >= 0; j--) for (let i = 0; i < n; i++) {
    // (each ring is turned half a cell from the last: a cell is two near-equal triangles)
    const a = 1 + j * n + i, b = 1 + j * n + (i + 1) % n, c = a + n, d = 1 + (j + 1) * n + (i + 1) % n;
    if (j % 2 === 0) idx.push(a, c, b, b, c, d); else idx.push(a, c, d, a, d, b);
  }
  for (let i = 0; i < n; i++) idx.push(0, 1 + i, 1 + (i + 1) % n);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

/** how far up a beach the wash can run: the sheet is drawn this far (m) over still water where it is shallow */
const SWASH_LIFT = 0.12;
const ringFade = (len: number) => `(1.0 - smoothstep(${(len / 7).toFixed(3)}, ${(len / 3.5).toFixed(3)}, cell))`;

/** the cel sea's vertices: the game's five trains (world/sea.ts) and, under them, the swell you see */
const SEA_VERT_CEL = /* glsl */ `
  uniform float uSeaTime, uSeaLevel, uSwell;
  uniform vec4 uStorm;
  uniform sampler2D uHeightTex;
  uniform vec2 uGridOrigin;
  uniform sampler2D uSwellTex;
  varying vec3 vWPos;
  varying float vWave;
  varying float vFade;
  varying vec2 vGr, vGrS;
  varying float vOpen;
  varying vec3 vRPh, vREnv;
  ${HEIGHT_UV_GLSL}
  ${WAVE_GLSL}
  ${SWELL_GLSL}
  void main() {
    vec3 wp = position;
    // how wide the mesh's cells are here: a train is faded out where they cannot carry it
    float cell = ${RING_K} * max(length(position.xz), ${RING_MIN.toFixed(1)});
    wp.xz += uGridOrigin;
    float bottom = texture2D(uHeightTex, heightUV(wp.xz)).r;
    float still = uSeaLevel - bottom;
    float shoal = 0.08 + 0.92 * smoothstep(0.2, 14.0, still);
    float swell = uSwell + uStorm.w * 1.6 * (1.0 - smoothstep(uStorm.z * 0.5, uStorm.z, length(wp.xz - uStorm.xy)));
    float w = 0.0;
    // (its slope goes down to the fragment with it: the long waves the boats ride are shaded as they stand)
    vec2 wg = vec2(0.0);
    ${WAVES.map((v, i) => `{ float ph = ${waveK(i).toFixed(6)} * (${v[0].toFixed(4)} * wp.x + ${v[1].toFixed(4)} * wp.z) - ${waveW(i).toFixed(6)} * uSeaTime, f = ${ringFade(v[2])}; w += ${v[3].toFixed(4)} * sin(ph) * f; wg += vec2(${(v[0] * v[3] * waveK(i)).toFixed(6)}, ${(v[1] * v[3] * waveK(i)).toFixed(6)}) * (cos(ph) * f); }`).join('\n    ')}
    w *= swell * shoal;
    wg *= swell * shoal;
    vGrS = wg;
    // the swell the game rides (world/sea.ts rideSwell): cusped trains, as open as the water is to them
    float open = texture2D(uSwellTex, heightUV(wp.xz)).r * smoothstep(${SWELL_DEPTH[0].toFixed(1)}, ${SWELL_DEPTH[1].toFixed(1)}, still) * (${SWELL_CALM} + ${SWELL_STORM} * min(swell, ${SWELL_STORM_MAX.toFixed(1)}));
    // (each train's phase and set go down to the fragment, which shapes its crests from them exactly)
    float ride = 0.0;
    ${SWELL_RIDE.map(([j, H], i) => `{ vec2 pe = swPhase(${j}, wp.xz, uSeaTime); vRPh[${i}] = pe.x; vREnv[${i}] = pe.y; vec4 s = swShape(pe); float f = ${ringFade(swellLen(j))}; ride += ${H.toFixed(3)} * s.z * (s.w - 0.3333) * f; wg += SW[${j}].xy * (${(H * swellTab(j)[2] * 0.15915494 * -4.0).toFixed(5)} * sign(s.y) * (1.0 - 2.0 * abs(s.y)) * (s.y > 0.0 ? 1.470588 : 0.757576) * s.z * f * open); }`).join('\n    ')}
    w += ride * open;
    vGr = wg;
    vOpen = open;
    // the swell you see: none over a shoal (the bed and its net are the picture there) nor in the Maelstrom's bowl
    float mr = length(wp.xz - vec2(${MX}, ${MZ}));
    float deepK = smoothstep(0.4, 6.0, still) * smoothstep(${(MAELSTROM.rOuter * 0.8).toFixed(1)}, ${(MAELSTROM.rOuter * 1.5).toFixed(1)}, mr) * (${SWELL_CALM} + ${SWELL_STORM} * min(swell, ${SWELL_STORM_MAX.toFixed(1)}));
    float sw = 0.0, uk, id;
    ${SWELL_AMP.map((a, j) => `{ vec4 s = swTrain(${j}, wp.xz, uSeaTime, uk, id); sw += ${a.toFixed(3)} * (mix(0.3333, s.w, s.z * ${ringFade(swellLen(j))}) - ${(1 - SWELL_LIFT).toFixed(3)}); }`).join('\n    ')}
    // (round the lens's own foot the swell never tops the game's surface: the lens is kept 0.3 m over that)
    sw = mix(min(sw, 0.0), sw, smoothstep(1.5, 4.0, length(position.xz)));
    // the wash's reach: over a shallow bed the sheet stands a hand higher, so it lies on the sand the wash wets
    float lift = ${SWASH_LIFT} * (1.0 - smoothstep(0.5, 2.0, still));
    wp.y = uSeaLevel + w + sw * deepK + lift - funnelDepth(wp.xz);
    vWPos = wp;
    vWave = w;
    vFade = lift;
    gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  }`;

const SEA_FRAG_HEAD = /* glsl */ `
  uniform float uSeaTime, uSwell, uCamUnder;
  uniform vec4 uStorm;
  uniform sampler2D uHeightTex, uNoiseTex;
  uniform vec3 uColShore, uColShallow, uColMid, uColDeep, uSkyZenith, uSkyHorizon, uThrone;
  varying vec3 vWPos;
  varying float vWave;
  varying float vFade;
  ${TOON_PARS}
  ${HEIGHT_UV_GLSL}
  ${WAVE_GLSL}`;

/** the faceted sea of \`?look=old\`, as it was */
const SEA_FRAG_OLD = /* glsl */ `${SEA_FRAG_HEAD}
  void main() {
    vec2 mp = vWPos.xz - vec2(${MX}, ${MZ});
    float mr = length(mp);
    if (mr < ${(MAELSTROM.rWall - 0.4).toFixed(1)}) discard;
    if (uThrone.z > 0.5 && length(vWPos.xz - uThrone.xy) < uThrone.z) discard;

    // faceted normal near, analytic far
    vec3 N = normalize(cross(dFdx(vWPos), dFdy(vWPos)));
    if (N.y < 0.0) N = -N;
    vec3 V = normalize(cameraPosition - vWPos);
    float dist = length(cameraPosition - vWPos);
    vec2 gr = waveGrad(vWPos.xz, uSeaTime) * uSwell;
    // far field: broken-up ripples that flatten toward the horizon
    vec2 rp = (texture2D(uNoiseTex, vWPos.xz * 0.011 + uSeaTime * 0.006).rg - 0.5) * 0.22;
    vec3 Na = normalize(vec3(-gr.x * 0.45 - rp.x, 1.0, -gr.y * 0.45 - rp.y));
    Na = normalize(mix(Na, vec3(0.0, 1.0, 0.0), smoothstep(250.0, 1400.0, dist)));
    N = normalize(mix(Na, N, vFade));

    float bottom = texture2D(uHeightTex, heightUV(vWPos.xz)).r;
    float hasBed = step(${(CEIL + 0.5).toFixed(1)}, bottom);
    float depth = max(vWPos.y - bottom, 0.0);
    vec2 nuv = vWPos.xz * 0.043;
    float n1 = texture2D(uNoiseTex, nuv + vec2(uSeaTime * 0.011, uSeaTime * 0.007)).r;
    float n2 = texture2D(uNoiseTex, nuv * 2.7 - vec2(uSeaTime * 0.02, 0.0)).g;

    if (uCamUnder > 0.5) {
      // ---- seen from below: Snell's window onto the sky, silver outside it
      float c = max(dot(V, -N), 0.0);
      float window = smoothstep(0.62, 0.76, c);
      vec3 skyC = mix(uSkyHorizon, uSkyZenith, 0.5) * 1.25 + uSunColor * 0.5 * pow(max(dot(refract(-V, -N, 0.75), uSunDir), 0.0), 40.0);
      vec3 silver = mix(uWaterDeep * 1.4, uWaterShallow * 1.2, 0.35 + 0.65 * smoothstep(-0.25, 0.3, N.x * 1.2 + N.z));
      vec3 col = mix(silver, skyC, window);
      col += vec3(0.9, 1.0, 1.0) * smoothstep(0.75, 0.95, n1 * n2 * 2.4) * 0.35;
      col *= 1.0 - uNight * 0.7;
      gl_FragColor = vec4(applyAtmosphere(col, vWPos), 1.0);
      return;
    }

    // ---- colour by depth, in bands
    float d1 = smoothstep(0.15, 1.6, depth), d2 = smoothstep(1.6, 8.0, depth), d3 = smoothstep(8.0, 36.0, depth);
    vec3 base = mix(uColShore, uColShallow, d1);
    base = mix(base, uColMid, d2);
    base = mix(base, uColDeep, d3);
    // storm and maelstrom darken the water
    float stormK = uStorm.w * (1.0 - smoothstep(uStorm.z * 0.6, uStorm.z * 1.1, length(vWPos.xz - uStorm.xy)));
    float maelK = 1.0 - smoothstep(${MAELSTROM.rWall.toFixed(1)}, ${(MAELSTROM.rOuter * 1.2).toFixed(1)}, mr);
    base = mix(base, vec3(0.03, 0.15, 0.25), max(stormK * 0.6, maelK * 0.7));

    // facet shading: each face catches the sun a little differently
    float f = dot(N, uSunDir) - uSunDir.y;
    float shade = 0.86 + 0.16 * smoothstep(-0.04, 0.02, f) + 0.14 * smoothstep(0.05, 0.09, f) - 0.1 * smoothstep(0.03, 0.09, -f);
    vec3 col = base * shade * (0.3 + 0.7 * (1.0 - uNight * 0.8)) * mix(vec3(1.0), uSunColor, 0.4);

    // wind you can see: long streaks sliding across the open water
    vec2 wuv = vec2(dot(vWPos.xz, vec2(0.8, 0.6)) * 0.008 - uSeaTime * 0.03, dot(vWPos.xz, vec2(-0.6, 0.8)) * 0.06);
    float streak = smoothstep(0.62, 0.8, texture2D(uNoiseTex, wuv).g) * smoothstep(0.5, 0.7, texture2D(uNoiseTex, wuv * vec2(0.35, 0.2) + 0.3).r);
    col += streak * 0.07 * smoothstep(6.0, 20.0, depth);

    // sky reflection + sun glints on whole facets
    vec3 R = reflect(-V, N);
    float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0);
    vec3 skyR = mix(uSkyHorizon, uSkyZenith, clamp(R.y * 1.5, 0.0, 1.0));
    col = mix(col, skyR, fres * 0.6);
    float gl = dot(R, uSunDir);
    float glint = smoothstep(0.985, 0.995, gl) * vFade + pow(max(gl, 0.0), 180.0) * (1.0 - vFade) * 1.5;
    float tw = step(0.93, fract(sin(dot(floor(vWPos.xz * 1.3), vec2(12.9898, 78.233))) * 43758.5453 + uSeaTime * 0.7));
    glint += tw * pow(max(gl, 0.0), 14.0) * 0.9;
    col += uSunColor * glint * (1.0 - uNight * 0.6) * 1.3;

    // ---- foam
    float shore = (1.0 - smoothstep(0.0, 0.32 + 0.4 * n1, depth)) * hasBed;
    float ph = depth * 0.7 + uSeaTime * 0.33 + n1 * 0.9;
    float lap = (1.0 - smoothstep(0.07, 0.16, abs(fract(ph) - 0.5))) * (1.0 - smoothstep(0.5, 3.4, depth)) * smoothstep(0.1, 0.5, depth) * hasBed;
    float crest = smoothstep(0.55, 0.85, vWave * 0.8 + (n2 - 0.5) * 0.55 + (uSwell - 1.0) * 0.25 + stormK * 0.4) * smoothstep(2.0, 9.0, depth) * vFade;
    // maelstrom spiral arms
    float th = atan(mp.y, mp.x);
    float arms = sin(th * 3.0 - log(max(mr, 1.0)) * 9.0 + uSeaTime * 1.4);
    float mael = maelK * smoothstep(0.35, 0.8, arms + (n1 - 0.5) * 1.2) * (0.5 + 0.5 * maelK);
    float foam = clamp(max(max(shore, lap * 0.85), max(crest, mael)), 0.0, 1.0);
    // (by night under a storm the white water has no light to be white by)
    vec3 foamCol = mix(vec3(0.93, 0.98, 1.0), uSunColor, 0.25) * (0.45 + 0.6 * (1.0 - uNight * 0.75)) * (1.0 - 0.4 * stormK * uNight);
    col = mix(col, foamCol, foam);

    float alpha = mix(0.32, 0.93, smoothstep(0.0, 6.5, depth));
    alpha = mix(alpha, 0.97, d3);
    alpha = max(alpha, foam);
    alpha = max(alpha, fres * 0.8);
    gl_FragColor = vec4(applyAtmosphere(col, vWPos), alpha);
  }`;

const HT = (1 / (EXTENT * 2 / CELL + 1)).toFixed(7); // one texel of the height texture

/** the cel sea */
const SEA_FRAG_CEL = /* glsl */ `${SEA_FRAG_HEAD}
  uniform sampler2D uSeaTex, uContactTex;
  uniform vec3 uSpouts[4];
  varying vec2 vGr, vGrS;
  varying float vOpen;
  varying vec3 vRPh, vREnv;
  /** the bed's height read through a cubic in four taps (as the sand reads it, terrainMesh.ts groundHSmooth): the
   *  shore's foam and the wash's lines follow curves, not the height grid's 2 m polygons */
  /** height (x) and its rise along x and z a metre (yz), all from the one set of four reads */
  vec3 bedSmooth(vec2 xz) {
    vec2 st = (xz + ${EXTENT.toFixed(1)}) / ${CELL.toFixed(1)};
    vec2 i = floor(st), f = st - i;
    vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0, w1 = (3.0 * f * f * f - 6.0 * f * f + 4.0) / 6.0;
    vec2 w3 = f * f * f / 6.0, w2 = 1.0 - w0 - w1 - w3;
    vec2 g0 = w0 + w1, g1 = w2 + w3;
    vec2 p0 = (i - 0.5 + w1 / g0) * ${HT}, p1 = (i + 1.5 + w3 / g1) * ${HT};
    float a = texture2D(uHeightTex, vec2(p0.x, p0.y)).r, b = texture2D(uHeightTex, vec2(p1.x, p0.y)).r;
    float c = texture2D(uHeightTex, vec2(p0.x, p1.y)).r, d = texture2D(uHeightTex, vec2(p1.x, p1.y)).r;
    vec2 span = (2.0 + w3 / g1 - w1 / g0) * ${CELL.toFixed(1)};
    return vec3(g0.y * (g0.x * a + g1.x * b) + g1.y * (g0.x * c + g1.x * d),
      (g0.y * (b - a) + g1.y * (d - c)) / span.x, (g0.x * (c - a) + g1.x * (d - b)) / span.y);
  }
  ${SWELL_GLSL}
  ${SEA_CEL}
  void main() {
    vec2 P = vWPos.xz;
    vec2 mp = P - vec2(${MX}, ${MZ});
    float mr = length(mp);
    if (mr < ${(MAELSTROM.rWall - 0.4).toFixed(1)}) discard;
    if (uThrone.z > 0.5 && length(P - uThrone.xy) < uThrone.z) discard;

    vec3 toC = cameraPosition - vWPos;
    float dist = length(toC);
    vec3 V = toC / dist;
    float bottom = texture2D(uHeightTex, heightUV(P)).r;
    float hasBed = step(${(CEIL + 0.5).toFixed(1)}, bottom);
    // still water's depth here, signed: under 0 is sand the wash can reach (the sheet stands vFade over still water)
    float run = vWPos.y - vFade - bottom;
    float depth = max(run, 0.0);
    // the shared noise once: two fields that drift with the wind
    vec3 nz = texture2D(uNoiseTex, P * 0.043 + vec2(uSeaTime * 0.011, uSeaTime * 0.007)).rgb;
    float n1 = nz.r, n2 = nz.g;
    // gusts: slow fields a few hundred metres across; they gather the whitecaps and the wind's streaks
    vec3 big = texture2D(uNoiseTex, P * 0.0037 + vec2(uSeaTime * 0.0011, -uSeaTime * 0.0007)).rgb;
    // the game's own swell (the five trains the boats ride), from the mesh
    float wh = vWave / (WAVE_AMP * max(uSwell, 0.5));

    // how far one pixel reaches over the water (m): the edge width of every stroke drawn inside a branch below,
    // where the GPU's own derivatives are not defined
    vec2 dPx = dFdx(P), dPy = dFdy(P);
    float fp = length(abs(dPx) + abs(dPy));
    float vy = max(abs(V.y), 0.004);
    vec2 vd = normalize(V.xz + 1e-5);
    float stormK = uStorm.w * (1.0 - smoothstep(uStorm.z * 0.6, uStorm.z * 1.1, length(P - uStorm.xy)));
    float maelK = 1.0 - smoothstep(${MAELSTROM.rWall.toFixed(1)}, ${(MAELSTROM.rOuter * 1.2).toFixed(1)}, mr);
    float armK = 1.0 - smoothstep(${MAELSTROM.rWall.toFixed(1)}, 128.0, mr);

    // ---- wavelets, sized to the lens (law 5). foot: how far one pixel reaches over the water, as a length
    float foot = dist * inversesqrt(max(vy, 0.02));
    // the painter's size (it grows slower than distance: far waves are smaller on screen, but never specks),
    // and the floor: a wavelet is never under three pixels tall, so at the horizon it is a long dash
    float lv = max(max(0.45 * log2(foot * 0.05) - 0.7, log2(dist * ${(PX * 3.2 / 3.0).toFixed(6)} / vy)), -1.0);
    float l0 = floor(lv), lf = smoothstep(0.3, 0.7, lv - l0);
    float sA = exp2(-l0), sB = sA * 0.5;
    vec2 pA = P * sA, pB = P * sB;
    vec2 wA = texture2D(uNoiseTex, pA * 0.029 + 0.37).rg - 0.5;
    // (one size is drawn alone over most of its range: the next is read and woven only where the two cross over)
    vec3 ch = chopOct(pA + wA * 1.6, uSeaTime * sqrt(sA));
    if (lf > 0.0) {
      vec2 wB = textureGrad(uNoiseTex, pB * 0.029 + 0.37, dPx * (sB * 0.029), dPy * (sB * 0.029)).rg - 0.5;
      ch = mix(ch, chopOct(pB + wB * 1.6, uSeaTime * sqrt(sB)), lf);
    }

    // ---- foam's causes, before the swell is walked (its crests break where these say)
    float cth = 0.25 - (uSwell - 1.0) * 0.16 - stormK * 0.3;
    float gust = wh * 0.9 + (big.r - 0.5) * 1.3 + (big.b - 0.5) * 0.9 + (n1 - 0.5) * 0.2;
    float cg = smoothstep(cth + 0.08, cth + 0.26, gust) * (1.0 + stormK * 1.3) * smoothstep(mix(2.0, 0.8, stormK), mix(9.0, 3.5, stormK), depth) * (1.0 - smoothstep(900.0, 2200.0, dist)) * (1.0 - uCamUnder);
    // (seen from a height the caps are fewer: the lens is not skimming them)
    cg *= 1.0 - 0.4 * smoothstep(40.0, 150.0, dist) * smoothstep(0.15, 0.45, vy);
    float lowLens = 1.0 - smoothstep(7.0, 24.0, cameraPosition.y - uSeaLevel);
    // from a height, the long sine swell under it breaks in patches where it stands tall: cP is how far this water
    // is from such a crest (over 0 is ahead of it), read off the slope the mesh hands down
    float cP = -dot(vGrS, vec2(0.86, 0.5)) * 4.4, eP = fwidth(cP) * 1.2;
    float gP = smoothstep(0.2, 0.44, wh * 1.6 + (n1 - 0.5) * 0.3 + (big.r - 0.5) * 0.25) * smoothstep(0.36, 0.5, n2 + (big.b - 0.5) * 0.3) * smoothstep(2.0, 9.0, depth) * (1.0 - armK) * (1.0 - uCamUnder) * (1.0 - lowLens);
    // (only where the mesh is fine enough to carry those waves' shape: far from the lens's foot its cells are wide,
    // and white water read off them would stand in rows along its spokes)
    gP *= 1.0 - smoothstep(80.0, 135.0, length(P - cameraPosition.xz));
    // the swell the game rides breaks too, where a crest stands tall: walked here, near the lens, by its own trains
    // (the shortest is in the ladder below), each crest as tall as the mesh stands it
    float nearR = 1.0 - smoothstep(90.0, 150.0, length(P - cameraPosition.xz));
    // (from the helm; from a height the ladder below paints them, as it paints every train)
    float gR = vOpen * nearR * lowLens * (1.0 - armK) * (1.0 - uCamUnder);
    // what stands in the sea near here (R: metres to it over 12, G: its lee)
    vec4 ctx = texture2D(uContactTex, P * ${(1 / CONTACT_SPAN).toFixed(7)} + 0.5);
    // (the map cut at this height of tide; a lee belongs to a thing near enough to be standing in this water)
    float tdA = smoothstep(-2.4, -1.6, uSeaLevel), tdB = smoothstep(-0.8, 0.0, uSeaLevel);
    vec3 tideW = vec3((1.0 - tdA) * (1.0 - tdB), tdA * (1.0 - tdB), tdB);
    vec2 ct = vec2(dot(ctx.rgb, tideW), max(ctx.a * 2.0 - 1.0, 0.0));
    ct.g *= 1.0 - smoothstep(0.55, 0.9, ct.r);
    // (the wash's lines end 9.5 m out from the waterline, wherever the bed's slope puts that: a flat shoal is shore
    // only close in. The slope here is the plain read's, taken from how the bed runs across the screen)
    float sDet = dPx.x * dPy.y - dPx.y * dPy.x, sDx = dFdx(bottom), sDy = dFdy(bottom);
    float shoreLim = min(3.5, 14.0 * length(vec2(sDx * dPy.y - sDy * dPx.y, sDy * dPx.x - sDx * dPy.x)) / max(abs(sDet), 1e-9) + 0.45);
    // inside the Marigold the sea comes in as water: planks on every side and the sand close under made all of it foam, and on a
    // phone her flooding hold was a white sheet under a black one, with nobody in it to be seen
    vec2 inM = P - vec2(${(WRECK_AT.x + 1).toFixed(1)}, ${WRECK_AT.z.toFixed(1)});
    inM = vec2(dot(inM, vec2(${Math.cos(0.9).toFixed(4)}, ${(-Math.sin(0.9)).toFixed(4)})) / 4.6, dot(inM, vec2(${Math.sin(0.9).toFixed(4)}, ${Math.cos(0.9).toFixed(4)})) / 13.0);
    bool inHold = dot(inM, inM) < 0.8 + 0.4 * n2;
    bool atShore = hasBed > 0.5 && run < shoreLim && !inHold;
    bool atThing = (ct.r < 0.42 || ct.g > 0.1) && uCamUnder < 0.5 && !inHold;
    // ---- the swell: two trains of the ladder, the ones that suit this distance (law 5), one whole and one going
    // out or coming in. Far off longer ones take over, so swells read to the horizon. Each gives the picture its
    // height here (crest light, trough dark), the lean of its face, a band of lit water under the crest on the
    // side the lens sees (from a low lens, or under a storm), and white water where it breaks
    float swK = smoothstep(0.4, mix(6.0, 2.2, stormK), depth) * smoothstep(${(MAELSTROM.rOuter * 0.8).toFixed(1)}, ${(MAELSTROM.rOuter * 1.5).toFixed(1)}, mr);
    float sL = clamp(max(log2(dist * ${(PX * 4.5 / SWELL_L0).toFixed(7)} / vy), 0.5 * log2(dist / 60.0)) * ${(1 / Math.log2(SWELL_RATIO)).toFixed(4)}, 0.0, ${(SWELL_N - 4).toFixed(1)});
    float sJ = floor(sL), sF = sL - sJ;
    float swH = 0.0, band = 0.0;
    // (the white water found: how much, how far behind its front, its edge)
    vec3 fm = vec3(0.0);
    // (from a height a whitecap is a thin front with a long tail of lace; from the helm a solid front, a short tail)
    float foamTail = mix(0.42, 0.28, lowLens), foamCore = mix(0.012, 0.02, lowLens);
    vec2 gr = vec2(0.0);
    // a train's share of the picture goes with its length, whatever the level
    float share = 0.67 * exp2((-sF - 2.0) * ${Math.log2(SWELL_RATIO).toFixed(4)});
    // (one train whole, the next shorter going out as the lens draws off and the next longer coming in after it:
    // two trains at most are ever walked; the game's own five, shaded off the mesh, are the rest of the picture)
    if (swK > 0.0) for (int i = 1; i < 4; i++) {
      share *= ${SWELL_RATIO.toFixed(1)};
      float wl = i == 1 ? 1.0 - 2.0 * sF : (i == 3 ? 2.0 * sF - 1.0 : 1.0);
      if (wl <= 0.0) continue;
      int j = int(sJ) + i;
      vec4 a = SW[j];
      // how much of a wave one pixel spans, across its crests: a train too fine to draw is left out
      float fw = a.z * 0.15915494 * (abs(dot(a.xy, dPx)) + abs(dot(a.xy, dPy)));
      float res = wl * clamp((0.26 - fw) * 8.3, 0.0, 1.0);
      if (res <= 0.0) continue;
      // (a train the game rides is drawn near the lens below, as the mesh stands it, foam and all)
      float own = j >= ${SWELL_RIDE[0][0]} && j <= ${SWELL_RIDE[SWELL_RIDE.length - 1][0]} ? 1.0 - nearR * step(0.02, gR) : 1.0;
      if (own <= 0.0) continue;
      float uk, id;
      vec4 s = swTrain(j, P, uSeaTime, uk, id);
      float amp = share * res, e = s.z;
      swH += amp * e * (s.w - 0.3333) * own;
      gr += a.xy * (-sign(s.y) * (1.0 - 2.0 * abs(s.y)) * (s.y > 0.0 ? 1.47 : 0.757) * e * amp * own);
      float big2 = min(amp * 2.6, 1.0);
      if ((lowLens > 0.0 || stormK > 0.0) && fw < 0.07) {
        float side = dot(a.xy, vd), bx = s.y * sign(side);
        band = max(band, smoothstep(0.01, 0.04, bx) * (1.0 - smoothstep(0.07, 0.19, bx)) * smoothstep(0.3, 0.8, e) * smoothstep(0.1, 0.5, abs(side)) * (1.0 - smoothstep(0.03, 0.07, fw)) * big2);
      }
      // (a crest breaks in short lengths with whole water between, not along all of it)
      float g = cg * swK * smoothstep(0.3 - 0.2 * stormK, 0.75 - 0.3 * stormK, e) * big2;
      if (g > 0.02) {
        float wob = sin(uk * 0.47 + id);
        g *= smoothstep(-0.25 - 0.7 * stormK, 0.45 - 0.6 * stormK, abs(fract(uk * 0.3 + id * 0.38 + 0.24 * wob) - 0.5) * 4.0 - 1.0);
        vec3 f = crestMask(s.x, fw * 1.2, g, 0.012 + 0.05 * abs(sin(uk * 2.6 + id * 2.4 + 0.8 * wob)), foamTail);
        if (f.x > fm.x) fm = f;
      }
    }
    // (and their exact lean, for the shapes the faces are painted in: the mesh's own is smoothed between its vertices.
    // It is read where it is, so near water is long smooth faces: cut into facets, as V2 had it, it was blue polygons)
    vec2 rg = vec2(0.0);
    if (gR > 0.02) for (int i = 0; i < ${SWELL_RIDE.length}; i++) {
      int j = i + ${SWELL_RIDE[0][0]};
      vec4 a = SW[j];
      float Hj = (${SWELL_RIDE.map(([, h], i) => i < SWELL_RIDE.length - 1 ? `i == ${i} ? ${h.toFixed(2)} : ` : h.toFixed(2)).join('')}) * vOpen;
      vec2 pe = vec2(vRPh[i], vREnv[i]);
      vec4 s = swShape(pe);
      float id = floor(pe.x), uk = dot(P, vec2(-a.y, a.x)) * a.z;
      rg += a.xy * (a.z * -0.63661977 * sign(s.y) * (1.0 - 2.0 * abs(s.y)) * (s.y > 0.0 ? 1.470588 : 0.757576) * Hj * s.z);
      // (this crest's fall from crest to trough here, m)
      float H = Hj * s.z;
      float fw = a.z * 0.15915494 * (abs(dot(a.xy, dPx)) + abs(dot(a.xy, dPy)));
      float g = mix(cg * 0.8, max(cg, 0.3), stormK) * smoothstep(0.3 - 0.2 * stormK, 0.75 - 0.3 * stormK, H * gR / max(vOpen, 1e-3)) * swK;
      if (g > 0.02) {
        // (it breaks in patches some metres long along the crest, whatever the train's length: a whitecap, not a line)
        float um = uk / a.z, wob = sin(um * 0.11 + id);
        g *= smoothstep(-0.3 - 0.5 * stormK, 0.4 - 0.5 * stormK, abs(fract(um * 0.085 + id * 0.38 + 0.3 * wob) - 0.5) * 4.0 - 1.0 + (n2 - 0.5) * 0.8);
        vec3 f = crestMask(s.x, fw * 1.2, min(g * 1.3, 1.0), (0.15 + 0.6 * abs(sin(um * 0.35 + id * 2.4 + 0.8 * wob))) * a.z * 0.15915494, foamTail);
        if (f.x > fm.x) fm = f;
      }
    }
    if (gP > 0.02) { vec3 f = crestMask(cP, eP, gP, 0.02 + 0.05 * n2, foamTail); if (f.x > fm.x) fm = f; }
    // (the lit band is a low lens's sight: from over the sea no light comes through a crest toward the eye)
    swH *= swK; gr *= swK; band *= swK * max(lowLens, stormK);
    // the wind's streaks: noise drawn out along it (the slicks on open water, the tails of whitecaps, a thing's lee)
    vec2 wuv = vec2(dot(P, vec2(0.8, 0.6)) * 0.008 - uSeaTime * 0.03, dot(P, vec2(-0.6, 0.8)) * 0.06);
    vec2 wst = texture2D(uNoiseTex, wuv).gb;
    // foam's lace: a net of threads round holes (the sea texture's broad cells), sized to the lens like the
    // wavelets, so a hole is never a dot: about 0.9 m across at the bow, bigger far off. Read only where white
    // water was found, or a shore, a standing thing or the Maelstrom is near
    float zA = min(sA, 1.0), zB = min(sB, 1.0);
    vec2 lzu = P * 0.16 + (nz.rg - 0.5) * 0.08;
    vec2 lzx = dFdx(lzu), lzy = dFdy(lzu);
    float lzg = 0.5;
    if (atShore || atThing || fm.x > 0.0 || armK > 0.0) {
      lzg = textureGrad(uSeaTex, lzu * zA, lzx * zA, lzy * zA).a;
      if (zB < zA && lf > 0.0) lzg = mix(lzg, textureGrad(uSeaTex, lzu * zB + 0.37, lzx * zB, lzy * zB).a, lf);
      lzg = 1.0 - lzg;
    }
    // (a slow field thins it here and there. The wavelets used to tear it: at a pixel or two each, that was newsprint)
    float laceV = lzg + (nz.b - 0.5) * 0.16;
    // behind the solid front holes open in the foam and grow until only threads are left
    // (and from a height the wind draws that tail out in streaks)
    float crThr = mix(mix(0.36, 0.2, lowLens), mix(0.84, 0.74, lowLens), clamp((fm.y - foamCore) / (foamTail - 0.07), 0.0, 1.0));
    float crLace = laceV + (wst.y - 0.5) * 0.5 * (1.0 - lowLens);
    float crest = fm.x * max(1.0 - smoothstep(foamCore, foamCore + fm.z, fm.y), smoothstep(crThr - 0.04, crThr + 0.04, crLace) * 0.94);

    if (uCamUnder > 0.5) {
      // ---- seen from below: Snell's window onto the sky, deep water mirrored outside it, and the wavelets
      // overhead drawn as they are from above, by the stroke: each crest a short bright dash where it lets the
      // sky through, a paler patch of water round it, small and crowded far off, long and few overhead
      vec3 N = normalize(vec3(-gr.x * 0.4 - ch.x * 0.3, 1.0, -gr.y * 0.4 - ch.y * 0.3));
      float c = max(dot(V, -N), 0.0);
      float we = clamp(fwidth(c) * 1.5, 0.01, 0.1);
      float window = smoothstep(0.69 - we, 0.69 + we, c);
      vec3 skyC = mix(uSkyHorizon, uSkyZenith, 0.5) * 1.25;
      vec3 silver = mix(uWaterDeep * 1.6, uWaterShallow, 0.22);
      vec3 col = mix(silver, mix(uWaterShallow * 1.1, skyC, 0.25), window * 0.7);
      // (the water's own noise weighs as much as the weave of wavelets: no two dashes the same length or the same
      // way apart, their ends round, and no rows)
      float h = ch.z * 0.7 + 0.12 + (n1 - 0.5) * 0.6 + (n2 - 0.5) * 0.4 + wA.x * 0.5;
      float he = clamp(fwidth(h) * 1.2, 0.035, 0.2);
      float lit = smoothstep(0.42 - he, 0.42 + he, h), dash = smoothstep(0.6 - he, 0.6 + he, h);
      // the sun through the water: a pool of light round where it stands, the dashes whitest inside it
      float sunK = pow(max(dot(refract(-V, -N, 0.75), uSunDir), 0.0), 12.0) * (1.0 - uNight);
      col = mix(col, mix(uWaterShallow * 1.2, skyC, 0.2), lit * 0.45);
      col += uSunColor * 0.35 * smoothstep(0.15, 0.7, sunK);
      col = mix(col, mix(vec3(0.8, 0.97, 1.0), vec3(1.0), sunK), dash * (0.62 + 0.38 * sunK));
      col *= 1.0 - uNight * 0.7;
      gl_FragColor = vec4(applyAtmosphere(col, vWPos), 1.0);
      return;
    }

    // one smooth sea: the swell's slope and the wavelets'
    vec3 N = normalize(vec3(-gr.x * 0.4 - ch.x * 0.16, 1.0, -gr.y * 0.4 - ch.y * 0.16));

    // ---- colour by depth, in bands
    float d1 = smoothstep(0.02, 0.6, depth), d2 = smoothstep(1.6, 8.0, depth), d3 = smoothstep(7.0, 14.0, depth);
    // (the shelves end in a drop at 12 to 25 m: the deep colour is reached before it, or the drop draws its outline)
    // (the palette's shore mint was milk over sand: the shoal is turquoise from its first hand of water, and the
    // deep is cobalt, a step darker again toward the horizon)
    vec3 shallowC = mix(uColShallow, vec3(0.02, 0.5, 0.6), 0.72);
    vec3 deepC = mix(uColDeep, vec3(0.006, 0.125, 0.55), 0.7) * mix(1.0, 0.8, smoothstep(150.0, 900.0, dist));
    vec3 base = mix(mix(uColShore, shallowC, 0.82), shallowC, d1);
    // (clear water is thin paint: what it lacks in cover it has in light, so a shoal is aqua over its sand and the
    // bed's own colours show through the first two metres)
    base *= 1.0 + 0.14 * hasBed * smoothstep(0.03, 0.5, depth) * (1.0 - smoothstep(0.9, 4.6, depth));
    // heads of rock and reef on the shelves, dark through the water from 1.5 m down and gone by 9 m: round knots a
    // few metres across, in clusters, their edges broken, softer and bluer the deeper they lie
    float rockK = hasBed * smoothstep(2.6, 3.6, depth) * (1.0 - smoothstep(5.5, 9.0, depth)) * (1.0 - armK);
    float rock = 0.0, rockTop = 0.0;
    if (rockK > 0.01) {
      vec2 rq = P * 0.0095 + (n1 - 0.5) * 0.006;
      // (each knot is its own size and shape: a second, smaller field of them leans on the first to make clumps, and
      // the broad field's walls swell some and shrink others)
      vec4 r0 = texture2D(uSeaTex, rq), r1 = texture2D(uSeaTex, rq * 1.43 + vec2(0.31, 0.67));
      float rc = min(r0.g + 0.08 * (r1.b - 0.5), r1.g * 1.3 + 0.035) + (texture2D(uSeaTex, rq * 3.7 + 0.5).b - 0.5) * 0.2 + (n2 - 0.5) * 0.03;
      rock = (1.0 - smoothstep(0.17, 0.195, rc)) * smoothstep(0.36, 0.5, big.b + 0.3 * (r0.b - 0.3)) * rockK;
      rockTop = smoothstep(0.12, 0.02, rc) * rock;
    }
    base = mix(base, uColMid, d2);
    base = mix(base, deepC, d3);
    // storm and maelstrom darken the water
    // the Maelstrom's bowl is one gradient that follows it down: deep blue at the rim, lit turquoise at the throat
    base = mix(base, vec3(0.012, 0.07, 0.24), stormK * 0.72);
    base = mix(base, mix(vec3(0.004, 0.15, 0.2), vec3(0.05, 0.7, 0.58), pow(maelK, 4.0)), smoothstep(0.0, 0.3, maelK));
    // its ridges: seven waves wound inward with the current, each breaking toward the mouth: a crisp white front,
    // feathers combed out behind it along the current, a dark trough ahead and lit water on its back. They are
    // tallest at the lip and thin to nothing out in the open sea; the lip itself is a pale sheet turning over
    float mael = 0.0, maelLace = 0.0;
    if (armK > 0.0) {
      float th = atan(mp.y, mp.x), lr = log(max(mr, 1.0));
      // the bowl banks into the mouth: its far side leans at the lens and is lit through, its near side leans
      // away and is in its own shade, in flat steps round the ring
      float bankT = clamp((${MAELSTROM.rOuter.toFixed(1)} - mr) / ${(MAELSTROM.rOuter - MAELSTROM.rWall).toFixed(1)}, 0.0, 1.0);
      float lean = -dot(mp / mr, vd) * pow(bankT, 1.2) + (n1 - 0.5) * 0.08;
      float be = clamp(fwidth(lean) * 1.5, 0.006, 0.1);
      base = mix(base, base * vec3(0.5, 0.62, 0.86), (1.0 - smoothstep(-0.52 - be, -0.52 + be, lean)) * 0.75);
      base = mix(base, base * vec3(0.72, 0.82, 0.95), (1.0 - smoothstep(-0.4, -0.08, lean)) * 0.6);
      base = mix(base, vec3(0.02, 0.5, 0.36), smoothstep(0.1, 0.5, lean) * 0.5);
      base = mix(base, vec3(0.12, 0.8, 0.52), smoothstep(0.58 - be, 0.58 + be, lean) * 0.55);
      float sp = (7.0 * th - 14.0 * lr + uSeaTime * 0.9 + (n1 - 0.5) * 0.9 + (big.g - 0.5) * 2.4) * 0.15915494;
      float ridgeN = floor(sp + 0.5), c = sp - ridgeN;
      float hsh = fract(sin(mod(ridgeN, 7.0) * 12.9898 + 1.7) * 43758.5453);
      // each ridge swells and dies along its length, on its own beat
      float g = (0.25 + 1.25 * armK * armK) * smoothstep(0.0, 0.1, armK) * smoothstep(-0.55, 0.5, sin(th * 2.0 + hsh * 6.2832 + lr * 3.0 + uSeaTime * 0.25)) * (0.75 + 0.5 * hsh);
      // (whole turns of the texture round the circle, and its level set by hand: no seam where the angle wraps)
      float turn = th * 0.15915494 + uSeaTime * 0.03;
      float tl = log2(max(fp * 400.0 / mr, 1.0));
      float teeth = textureLod(uNoiseTex, vec2(turn * 3.0 + hsh, lr * 4.6), tl).r * 0.62 + textureLod(uNoiseTex, vec2(turn * 8.0, lr * 13.0 + hsh), tl + 1.5).g * 0.5;
      g = min(g, 0.8);
      // (the front is torn: tongues of it thrown ahead, bites out of it, by foam's own cells)
      mael = ridgeStroke(c - ((lzg - 0.4) * 0.07 + max(teeth - 0.6, 0.0) * 0.16) * g, fp * 2.49 / mr, g, teeth);
      // (and spray ahead of each: flecks flung inward off the front, as off a wave that curls over)
      mael = max(mael, smoothstep(0.84, 0.9, laceV + (teeth - 0.5) * 0.3) * smoothstep(0.0, 0.012, c) * (1.0 - smoothstep(0.03, 0.085, c)) * min(g * 2.0, 1.0) * 0.92);
      maelLace = smoothstep(0.015, 0.06, -c) * step(${(32 + 1.5).toFixed(1)}, mr);
      float trough = smoothstep(0.0, 0.04, c) * (1.0 - smoothstep(0.1, 0.36, c));
      float back = (1.0 - smoothstep(0.0, 0.5, -c)) * step(c, 0.0);
      base = mix(base, base * vec3(0.34, 0.48, 0.8), trough * 0.9 * min(g * 1.4, 1.0));
      base = mix(base, vec3(0.16, 0.8, 0.84), back * 0.66 * min(g * 1.4, 1.0));
      // the current drawn: thin pale threads of foam along the turn, between the ridges, thickest toward the lip
      float thread = textureLod(uNoiseTex, vec2(turn * 5.0 - lr * 1.6, lr * 21.0 + hsh * 3.0), tl + 0.5).b;
      float te2 = clamp(fp * 30.0 / mr, 0.01, 0.12);
      mael = max(mael, smoothstep(0.74 - te2, 0.74 + te2, thread + (teeth - 0.5) * 0.2) * smoothstep(0.3, 0.75, armK) * step(c, 0.0) * (1.0 - smoothstep(0.2, 0.45, -c)) * min(g * 2.0, 1.0) * 0.7);
      float lip = 1.0 - smoothstep(${MAELSTROM.rWall.toFixed(1)}, ${(MAELSTROM.rWall + 5).toFixed(1)}, mr);
      base = mix(base, vec3(0.42, 0.92, 0.9), lip * (0.45 + 0.4 * smoothstep(0.45, 0.7, teeth)));
      mael = max(mael, (1.0 - smoothstep(${(MAELSTROM.rWall + 0.2).toFixed(1)}, ${(MAELSTROM.rWall + 1.1).toFixed(1)}, mr + (teeth - 0.5) * 1.6)) * 0.95);
    }

    // ---- the surface painted as shapes. The swell sets the big ones: its crests light, its troughs dark, a face
    // leaning away from the eye throwing back the sky and one leaning toward it showing the deep, the sun lighting
    // the faces turned to it. The wavelets ride on it as the finer weave
    float chT = dot(ch.xy, vd) - dot(ch.xy, uSunDir.xz) * 0.45 + (n2 - 0.5) * 0.06;
    // (the game's long waves first: their height and their lean, as the mesh stands)
    // (near the lens the swell's lean is read exactly, so a face ends at its crest; far off the mesh's)
    vec2 lean = mix(vGr, vGrS + rg, gR > 0.02 ? nearR : 0.0);
    float tP = (wh * 1.1 + dot(lean, vd) * 2.6 - dot(lean, uSunDir.xz) * 1.2);
    float tone = tP + swH * mix(2.2, 2.8, lowLens) + dot(gr, vd) * 0.4 - dot(gr, uSunDir.xz) * 0.25 + chT * mix(0.42, 1.0, 1.0 - swK);
    float te = clamp(fwidth(tone) * 1.2, 0.03, 0.3);
    float hi = smoothstep(0.15 - te, 0.15 + te, tone), lo = 1.0 - smoothstep(-0.17 - te, -0.17 + te, tone);
    float hi2 = smoothstep(0.38 - te, 0.38 + te, tone), lo2 = 1.0 - smoothstep(-0.36 - te, -0.36 + te, tone);
    // clear water over a shoal carries less of it: there the bed and its net of light are the picture
    float chopK = 0.3 + 0.7 * smoothstep(0.6, 5.0, depth);
    // (far off the steps are quieter: from a height the sea is cobalt with darker troughs, not a weave)
    float bandK = chopK * mix(1.0, 0.6, smoothstep(60.0, 400.0, dist));
    vec3 lightC = mix(shallowC, mix(deepC, uColMid, 0.62) * 1.18, d2);
    // (under a storm the sea is navy, and the faces its light finds are teal)
    lightC = mix(lightC, vec3(0.05, 0.42, 0.6), stormK * 0.7);
    base = mix(base, base * mix(vec3(0.55, 0.7, 0.92), vec3(0.4, 0.55, 0.86), max(lowLens, stormK)), (lo * mix(0.6, 0.5, lowLens) + lo2 * mix(0.3, 0.34, lowLens) + 0.3 * stormK * lo) * bandK);
    base = mix(base, lightC, (hi * (mix(0.2, 0.3, lowLens) + 0.14 * stormK) + hi2 * (mix(0.2, 0.32, lowLens) + 0.2 * stormK)) * bandK);
    // light through the high water: under each crest, on the side the lens sees, a band the sun shines through
    vec3 bandC = mix(shallowC, vec3(0.0, 0.62, 0.7), 0.4);
    base = mix(base, bandC, band * 0.78 * (1.0 - uNight * 0.5));
    float shade = 0.9 + 0.14 * smoothstep(-0.35, 0.35, wh);
    vec3 col = base * shade * (0.3 + 0.7 * (1.0 - uNight * 0.5)) * mix(vec3(1.0), uSunColor, 0.4);

    // wind you can see: long pale slicks sliding across the open water, inside the gusts
    float streak = smoothstep(0.62, 0.8, wst.x) * smoothstep(0.45, 0.65, big.g);
    col += streak * 0.06 * smoothstep(6.0, 20.0, depth);

    // ---- sky reflection, and the sun
    vec3 R = reflect(-V, N);
    float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0);
    vec3 skyR = mix(uSkyHorizon, uSkyZenith, clamp(R.y * 1.5 + 0.3, 0.0, 1.0));
    // the sky lies on the faces that look away, and thinly: the troughs stay deep to the horizon
    col = mix(col, skyR, fres * (0.05 + 0.24 * hi));
    // each wavelet throws the sun back or does not: its image is ribbons on crests, a road when the sun is low
    vec3 Ns = normalize(vec3(-gr.x * 0.4 - lean.x - ch.x * 0.7, 1.0, -gr.y * 0.4 - lean.y - ch.y * 0.7));
    float sg = dot(reflect(-V, Ns), uSunDir);
    float ge = clamp(fwidth(sg) * 1.2, 0.0006, 0.01);
    float sunUp = smoothstep(-0.04, 0.03, uSunDir.y);
    float ribbon = smoothstep(0.988 - ge, 0.988 + ge, sg) * sunUp;
    // a low sun lays a road to the lens: on its bearing the faces that look away all carry it, close-set down
    // the middle and thinning to the sides
    float azd = 1.0 + dot(vd, normalize(uSunDir.xz + 1e-5));
    float road = (1.0 - smoothstep(0.001, 0.014, azd)) * (1.0 - smoothstep(0.22, 0.5, uSunDir.y)) * sunUp;
    float lowSun = 1.0 - smoothstep(0.22, 0.5, uSunDir.y);
    ribbon *= 1.0 - 0.45 * lowSun;
    if (road > 0.001) {
      // the road is short bright dashes with dark water between, not sheets: wavelets of a finer size carry it,
      // crowded down its middle, and the swell breaks it: none in a trough
      vec3 c2 = chopOct(pA * 2.6 + wA * 1.6 + 7.3, uSeaTime * sqrt(sA) * 1.5);
      float t2 = dot(c2.xy, vd) * 0.9 + chT * 0.5 + swH * 0.9 + clamp(wh * 1.6 + dot(vGr, vd) * 3.0, -0.7, 0.15);
      float e2 = clamp(te * 2.2, 0.012, 0.3);
      ribbon = max(ribbon, smoothstep(0.4 - e2, 0.4 + e2, t2 + road * 0.4) * smoothstep(0.0, 0.3, road));
    }
    float gt = glitter(P, dist, uSeaTime);
    float glint = ribbon * 1.05 * (1.0 - lowSun) + gt * (pow(max(dot(R, uSunDir), 0.0), 9.0) * 1.1 + (0.22 + 0.3 * (1.0 - d2) * hasBed) * smoothstep(0.05, 0.3, uSunDir.y) * smoothstep(0.2, 1.2, depth));
    // (a low sun's light on the water is gold, not the sky's pink)
    vec3 sunC = mix(uSunColor, vec3(1.0, 0.7, 0.3), 0.8 * lowSun);
    col += sunC * glint * (1.0 - uNight * 0.6) * mix(1.5, 1.05, lowSun);
    // (a low sun's dashes are laid on as paint, so they stay gold on blue water and do not burn out to white)
    col = mix(col, sunC * 1.1, ribbon * 0.85 * lowSun * (1.0 - uNight * 0.6));

    // ---- the net of light on the bed, seen through clear water: it sits on the bed (the eye's ray is
    // followed down to it) and wriggles with the wavelets over it
    vec2 bedP = P - V.xz / max(V.y, 0.3) * depth * 0.7 + ch.xy * 0.2 + (nz.rg - 0.5) * 1.1;
    vec2 bdx = dFdx(bedP), bdy = dFdy(bedP);
    float netK = hasBed * smoothstep(0.1, 0.6, depth) * (1.0 - smoothstep(3.5, 8.0, depth)) * (1.0 - uNight * 0.55) * (1.0 - smoothstep(450.0, 1000.0, dist));
    if (netK > 0.004) {
      // (read by explicit gradients: only shoal pixels pay for the net)
      float nearK = 1.0 - smoothstep(35.0, 80.0, dist);
      // a fine net near the lens, a broad one far off: one read each, both only where they cross over
      float netN = 0.0, netF = 0.0;
      if (nearK > 0.0) netN = (1.0 - smoothstep(0.012, 0.055, textureGrad(uSeaTex, bedP * 0.11, bdx * 0.11, bdy * 0.11).r)) * nearK;
      if (nearK < 1.0) netF = (1.0 - smoothstep(0.03, 0.11, textureGrad(uSeaTex, bedP * 0.043 + 0.5, bdx * 0.043, bdy * 0.043).b)) * (1.0 - nearK);
      col += vec3(0.92, 1.0, 0.9) * max(netN, netF * 0.8) * 0.38 * netK;
    }

    // ---- foam: graphic shapes, each with a cause and a decay (§6.7). Only pixels that may carry foam read its
    // cells (bubbles about 0.4 m across) and run its strokes
    float px = dist * ${(PX * 1.4).toFixed(5)};
    // the shore, in metres out from the still waterline (depth over the bed's slope; under 0 is up the sand).
    // Three sheets of wash, each a crisp scalloped edge with lace thinning behind it: the first runs up the sand
    // and slides back, the next two follow it in on their own beats; wet sand lies dark above the first
    float shore = 0.0, wet = 0.0;
    if (atShore) {
      // (the bed and its slope read smooth here, where lines are drawn by them: only shore pixels pay for it)
      // (its slope comes from the same reads. Taken by how the height runs across the screen it was a small number over
      // a smaller one, in a half-float map: every line of wash broke up into single pixels, V2's newsprint)
      vec3 bed3 = bedSmooth(P);
      float bedS = bed3.x, slope = clamp(length(bed3.yz), 0.06, 1.5);
      float sdm = (vWPos.y - vFade - bedS) / slope + (n1 - 0.5) * 0.5;
      // (the wash's edge is scalloped: it runs up in round tongues a few metres across, cusped where two meet)
      float scal = texture2D(uSeaTex, P * 0.033 + vec2(uSeaTime * 0.004, 0.0)).r;
      sdm -= scal * 0.75;
      float reach = min(vFade / slope, 2.6);
      float tau = uSeaTime * 0.8 + big.r * 12.0 + n2 * 3.0;
      float f1 = -reach * (0.05 + 0.68 * (0.5 + 0.5 * sin(tau))) + 0.2 * (n2 - 0.5);
      float f2 = f1 + 1.0 + 0.45 * reach + 0.5 * sin(tau - 1.3);
      float f3 = f2 + 1.3 + 0.7 * sin(tau * 0.83 - 2.6);
      // (a sheet sliding back is thinner than one running in)
      float in1 = 0.5 + 0.5 * cos(tau);
      // (each sheet is a crisp line with a narrow fringe of lace behind it, not a broad band)
      // (each line keeps some pixels' width from a height, where the painting's rings of surf read as bold strokes)
      shore = max(max(swashSheet(sdm - f1, 0.9 + 0.7 * in1, max(0.11, px * 3.0), px, laceV), swashSheet(sdm - f2, 0.8, max(0.055, px * 2.2), px, laceV + 0.06) * 0.92), swashSheet(sdm - f3, 0.5, max(0.04, px * 1.6), px, laceV + 0.12) * 0.85);
      float q = sdm * 0.42 + uSeaTime * 0.2 + n1 * 1.4;
      float wash = (1.0 - smoothstep(0.02, 0.035 + px * 0.2, abs(fract(q) - 0.5))) * smoothstep(f3 + 0.8, f3 + 1.2, sdm) * (1.0 - smoothstep(5.0, 9.5, sdm)) * smoothstep(0.42, 0.56, n2);
      shore = max(shore, wash * 0.8) * (1.0 - smoothstep(0.76, 0.94, run / shoreLim));
      wet = (1.0 - smoothstep(f1 - 0.06 - px, f1, sdm)) * (1.0 - smoothstep(0.2, 0.5, slope));
    }
    // where something stands in the sea: a collar of foam against it that swells as each wave passes, lace thinning
    // out from the collar, a ring or two running out, and a patch of broken water in its lee
    float contact = 0.0;
    if (atThing) {
      float cdm = ct.r * ${CONTACT_REACH.toFixed(1)};
      // how squarely the swell strikes the thing here: 1 on the side it comes from, 0 at its flanks and in its lee
      float ws = smoothstep(0.04, 0.5, 1.0 - ctx.a * 2.0);
      // the sea piles up as each of its own waves comes through
      float pulse = clamp(0.45 + wh * 1.5 + 0.3 * sin(uSeaTime * 1.3 + big.r * 9.0), 0.0, 1.0);
      float e0 = 0.04 + ws * (0.2 + 0.5 * pulse) * (0.45 + 1.1 * lzg) + px, e1 = e0 + 0.3 + ws * (0.7 + 1.0 * pulse);
      float ring = 1.0 - smoothstep(e0, e0 + 0.06 + px, cdm);
      float thr = mix(0.2, 0.78, clamp((cdm - e0) / (e1 - e0), 0.0, 1.0));
      float lace = (1.0 - smoothstep(e1 - 0.15, e1, cdm)) * smoothstep(thr - 0.04, thr + 0.04, laceV);
      // spray thrown up the swell from the strike: short dashes beyond the burst
      float spray = smoothstep(0.9, 0.96, laceV) * ws * smoothstep(0.3, 0.7, pulse) * smoothstep(e1 - 0.4, e1, cdm) * (1.0 - smoothstep(e1 + 0.6, e1 + 1.6, cdm));
      // its lee: lace drawn out down the swell in streaks (the wind's own, read above), thinning to threads
      float st = wst.y;
      float lt = mix(0.82, 0.3, smoothstep(0.25, 0.9, ct.g * (0.5 + st)));
      float lee = smoothstep(0.14, 0.26, ct.g * (0.4 + 1.2 * st)) * smoothstep(lt - 0.04, lt + 0.04, laceV);
      // in shoal water, thin lines of wash run out round it, crossing those of the next thing
      float wr = abs(fract((cdm - e1) * 0.62 - uSeaTime * 0.22 + n1 * 0.3) - 0.5) * 1.6;
      float wl = (1.0 - smoothstep(0.03 + px * 0.5, 0.055 + px, wr)) * smoothstep(e1, e1 + 0.4, cdm) * (1.0 - smoothstep(4.0, 8.0, cdm)) * (1.0 - smoothstep(1.2, 2.6, depth)) * smoothstep(0.45, 0.6, n2 + 0.2 * ws);
      contact = max(max(max(ring, lace * 0.95), max(spray * 0.9, lee * 0.9)), wl * 0.85) * smoothstep(0.05, 0.3, depth);
    }
    // where a waterspout stands on the sea: churned white under it, torn rings of foam thrown out from its foot
    if (stormK > 0.0) {
      for (int i = 0; i < 4; i++) {
        vec3 sp = uSpouts[i];
        float d = length(P - sp.xy) / max(sp.z, 0.01);
        if (sp.z > 0.0 && d < 5.2) {
          float ring = fract(d * 0.8 - uSeaTime * 0.5 + n1 * 0.6);
          float rings = smoothstep(0.0, 0.1, ring) * (1.0 - smoothstep(0.2, 0.42, ring)) * (1.0 - smoothstep(1.4, 5.0, d)) * smoothstep(0.36, 0.5, n2 + (1.0 - d * 0.2) * 0.3);
          crest = max(crest, max(1.0 - smoothstep(0.75, 1.3, d + (n1 - 0.5) * 0.9), rings * 0.95));
        }
      }
    }
    // (the Maelstrom's white water is full of holes behind its front, like the shore's)
    mael *= mix(1.0, smoothstep(0.22, 0.3, laceV), maelLace);
    float foam = clamp(max(max(shore, crest), max(mael, contact)), 0.0, 1.0);
    vec3 foamCol = mix(vec3(0.93, 0.98, 1.0), uSunColor, 0.25) * (0.45 + 0.6 * (1.0 - uNight * 0.3)) * (1.0 - 0.4 * stormK * uNight);
    col = mix(col, foamCol, foam);

    // clear over the shoals, the bed showing through; closing with depth
    float alpha = 0.1 + 0.52 * smoothstep(0.02, 1.0, depth) + 0.28 * smoothstep(0.9, 4.6, depth);
    alpha = mix(alpha, 0.97, d3);
    alpha = max(alpha, fres * 0.8);
    // (a head of rock shows as a dark knot of deep teal, the water's own light over it; it covers the bed under it)
    float rockA = rock * mix(0.9, 0.5, smoothstep(2.0, 8.0, depth)) * (1.0 - foam);
    col = mix(col, mix(vec3(0.004, 0.055, 0.07), vec3(0.004, 0.05, 0.14), smoothstep(2.0, 8.0, depth)) * (1.0 - uNight * 0.6) * (1.0 + 1.6 * rockTop) + col * 0.12, rockA);
    alpha = mix(alpha, 0.92, rockA);
    // wet sand above the wash: the sheet there is a dark glaze, fading out where it meets dry sand
    wet *= 1.0 - foam;
    col = mix(col, vec3(0.2, 0.17, 0.16) * (0.3 + 0.7 * (1.0 - uNight * 0.5)), wet);
    alpha = mix(alpha, 0.42 * smoothstep(0.0, 0.04, vWPos.y - bottom), wet);
    alpha = max(alpha, foam);
    gl_FragColor = vec4(applyAtmosphere(col, vWPos), alpha);
  }`;

/** The sea: a grid of real waves under the lens, an apron out to the horizon. */
export function makeSeaSurface(seaU: Uniforms): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...U, ...seaU, ...(LOOK_NEW ? { uSeaTex: { value: seaTex() }, uSpouts: SEA_SPOUTS, uContactTex: SEA_CONTACT, SW: SWELL_U, uSwellTex: SEA_SWELL_TEX } : {}) },
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    vertexShader: LOOK_NEW ? SEA_VERT_CEL : SEA_VERT,
    fragmentShader: LOOK_NEW ? SEA_FRAG_CEL : SEA_FRAG_OLD,
  });
  const m = new THREE.Mesh(LOOK_NEW ? seaRings() : seaGeometry(), mat);
  m.frustumCulled = false;
  m.renderOrder = 10;
  return m;
}

/** the faceted wall of \`?look=old\`, as it was */
const WALL_FRAG_OLD = /* glsl */ `
  uniform float uSeaTime, uSpin, uFlood;
  uniform sampler2D uNoiseTex;
  varying vec3 vWPos;
  varying vec2 vUv;
  ${TOON_PARS}
  void main() {
    vec3 N = normalize(cross(dFdx(vWPos), dFdy(vWPos)));
    float t = uSeaTime;
    // streaks dragged round and down the wall
    vec2 suv = vec2(vUv.x * 6.0 + t * 0.16 * uSpin + vUv.y * 2.2 * uSpin, vUv.y * 1.6 - t * 0.05);
    float n = texture2D(uNoiseTex, suv).r;
    float n2 = texture2D(uNoiseTex, suv * vec2(2.0, 0.6) + 0.37).g;
    float streak = smoothstep(0.55, 0.75, n * 0.65 + n2 * 0.5);
    float depth = uSeaLevel - vWPos.y;
    vec3 base = mix(vec3(0.1, 0.62, 0.7), vec3(0.02, 0.16, 0.36), clamp(depth / 70.0, 0.0, 1.0));
    float facet = 0.85 + 0.3 * clamp(dot(N, normalize(vec3(0.4, 0.7, 0.3))), -1.0, 1.0);
    vec3 col = base * facet * (1.0 - uNight * 0.6);
    col = mix(col, vec3(0.9, 0.98, 1.0) * (1.0 - uNight * 0.5), streak * (0.55 + 0.45 * uSpin));
    // foam lip at the top, mist at the foot
    col = mix(col, vec3(0.95, 1.0, 1.0), smoothstep(0.03, 0.0, vUv.y) * 0.8);
    float alpha = mix(0.82, 0.96, streak);
    alpha *= smoothstep(1.0, 0.985, vUv.y) ;
    vec3 toP = vWPos - cameraPosition;
    float hf = 1.0 - exp(-length(toP) * uFogDensity);
    col = mix(col, uFogColor, hf * 0.8);
    gl_FragColor = vec4(col, alpha);
  }`;

/** The cel wall of standing water (the Maelstrom's throat, the Throne's column): a glassy sheet, pale at the lip
 *  and deep below, in three flat values by how it faces the lens, wound with strokes of white water that the
 *  spin drags round and down. Each stroke is its own length and width, blunt where it starts and drawn out to a
 *  point, its edges torn by the shared noise. */
const WALL_FRAG_CEL = /* glsl */ `
  uniform float uSeaTime, uSpin, uFlood, uCamUnder;
  uniform sampler2D uNoiseTex;
  varying vec3 vWPos;
  varying vec2 vUv, vRn, vCtr;
  varying vec3 vCd;
  varying float vOver;
  ${TOON_PARS}
  ${WAVE_GLSL}
  float wh1(float n) { return fract(sin(n * 127.1 + 3.7) * 43758.5453); }
  /** strokes on \`lanes\` helices: \`pitch\` turns of winding down the wall, \`len\` strokes along it, half-width \`w\` of a lane */
  float strokes(vec2 uv, float lanes, float pitch, float len, float w, float speed, float tear) {
    float h = uv.x * lanes + (uv.y * pitch - uSeaTime * speed) * sign(uSpin) * lanes;
    float lane = floor(h), f = fract(h) - 0.5, r = wh1(lane + lanes * 3.0);
    float v = uv.y * len * (0.7 + 0.6 * r) - uSeaTime * speed * (1.0 + r) * 2.0 + r * 9.0;
    float k = floor(v), q = v - k, r2 = wh1(lane * 7.3 + k * 13.7);
    // blunt head, long pointed tail; two strokes in five are missing
    float taper = smoothstep(0.0, 0.08, q) * pow(1.0 - q, 1.1) * step(r2, 0.62);
    float e = clamp(fwidth(uv.x) * lanes * 0.8, 0.004, 0.2);
    float wid = w * taper * (0.5 + r2 * 1.4) * (0.55 + 0.9 * tear);
    return 1.0 - smoothstep(wid - e, wid + e, abs(f + (r - 0.5) * 0.4));
  }
  void main() {
    // a hole in the sea, not a glass standing on it: from over the water the wall's outer side is under the sea,
    // which writes no depth to hide it, so it is not drawn (its inner side is this mesh's front). In the water
    // or under the ceiling the column is seen from outside as it stands
    float outside = gl_FrontFacing ? 0.0 : 1.0;
    if (outside > 0.5 && uCamUnder < 0.5 && cameraPosition.y > ${CEIL.toFixed(1)}) discard;
    // the sea writes no depth, so what of the throat stands behind its water is worked out here: from the wall back toward
    // the lens over the near side of the bowl, any point of the line that is under the water hides it (from an isle away
    // the throat hung under the horizon like icicles)
    if (vOver > 0.5) {
      vec2 mc = vec2(${MX}, ${MZ}), d = cameraPosition.xz - vWPos.xz, f = vWPos.xz - mc;
      float A = dot(d, d), B = dot(f, d), s0 = max(0.0, -B / max(A, 1e-3));
      for (int i = 0; i < 6; i++) {
        float R = mix(${(MAELSTROM.rWall + 1).toFixed(1)}, ${(MAELSTROM.rOuter + 6).toFixed(1)}, float(i) / 5.0), q = B * B - A * (dot(f, f) - R * R);
        float s = q > 0.0 ? (sqrt(q) - B) / max(A, 1e-3) : -1.0;
        if (s > s0 && s < 1.0 && mix(vWPos.y, cameraPosition.y, s) < uSeaLevel - funnelDepth(mc + f + d * s) - 0.25) discard;
      }
    }
    float t = uSeaTime;
    float n = texture2D(uNoiseTex, vec2(vUv.x * 6.0 + vUv.y * 2.2 * uSpin, vUv.y * 9.0 - t * 0.2)).r;
    float depth = uSeaLevel - vWPos.y;
    // glass: pale turquoise at the lip, through sea blue, to the deep
    vec3 base = mix(mix(vec3(0.07, 0.66, 0.74), vec3(0.14, 0.78, 0.82), vOver), vec3(0.02, 0.3, 0.66), smoothstep(10.0, mix(40.0, 62.0, vOver), depth));
    base = mix(base, vec3(0.01, 0.1, 0.34), smoothstep(40.0, 95.0, depth));
    // three flat values round the wall, by how it faces the lens: its far side lightest, darker toward each edge
    float face = abs(dot(normalize(vRn), vCd.xy)) + (n - 0.5) * 0.16;
    float fe = clamp(fwidth(face) * 1.5, 0.01, 0.1);
    vec3 col = base * (0.74 + 0.16 * smoothstep(0.42 - fe, 0.42 + fe, face) + 0.14 * smoothstep(0.82 - fe, 0.82 + fe, face)) * (1.0 - uNight * 0.6);
    // light water beside each stroke, then the white water itself
    float pale = strokes(vUv, 9.0, 0.42, 3.2, 0.34, 0.05, n);
    float white = max(strokes(vUv, 9.0, 0.42, 3.2, 0.2, 0.05, n), max(strokes(vUv, 17.0, 0.55, 4.6, 0.19, 0.07, n), strokes(vUv, 29.0, 0.3, 6.4, 0.15, 0.09, 1.0 - n)));
    // seen from outside, the far wall shows through the near one: its strokes wind the other way, so they are
    // kept faint (the two at full strength are a lattice); from inside the throat every wall is the near one
    float lone = max(vCd.z, step(${CEIL.toFixed(1)}, cameraPosition.y) * (1.0 - uCamUnder));
    float spinK = (0.55 + 0.45 * uSpin) * mix(mix(0.3, 1.0, outside), 1.0, lone);
    col = mix(col, mix(base, vec3(0.3, 0.9, 0.92), 0.5) * (1.0 - uNight * 0.5), pale * 0.6 * spinK);
    col = mix(col, vec3(0.92, 0.99, 1.0) * (1.0 - uNight * 0.5), white * spinK);
    // churn: bands of broken water round the throat, closer set the deeper they go (the funnel tightens), each
    // wound down with the spin and torn into lace
    float cb = log2(depth + 6.0) * 5.0 + vUv.x * 2.0 * sign(uSpin) - t * 0.35 + (n - 0.5) * 0.7;
    float cbe = clamp(fwidth(cb) * 1.2, 0.02, 0.3);
    float churn = (1.0 - smoothstep(0.1 - cbe, 0.1 + cbe, abs(fract(cb) - 0.5) - 0.37)) * smoothstep(8.0, 20.0, depth) * smoothstep(0.5, 0.66, n + 0.25 * sin(vUv.x * 40.0 + cb * 2.0));
    col = mix(col, mix(vec3(0.55, 0.92, 0.95), vec3(0.92, 0.99, 1.0), smoothstep(0.55, 0.75, n)) * (1.0 - uNight * 0.5), churn * 0.7 * spinK);
    // foam lip at the top
    float lipK = 1.0 - smoothstep(0.004, 0.014 + n * 0.02, vUv.y);
    col = mix(col, vec3(0.95, 1.0, 1.0), lipK * 0.85);
    // (from over the sea the wall is glass: the bowl's white water shows through it, and it thins away into the deep)
    // (below the bowl's white water the glass closes: the sea round the hole no longer shows through its lower wall)
    float alpha = mix(mix(0.86, mix(0.62, 0.96, smoothstep(12.0, 40.0, depth)), vOver), 0.97, max(max(white, churn) * spinK, lipK));
    alpha *= smoothstep(1.0, 0.985, vUv.y) * (1.0 - vOver * smoothstep(105.0, 180.0, depth));
    vec3 toP = vWPos - cameraPosition;
    // (down in the Deep a lens can stand against the wall or go through it: there the near part clears, as a riser does, or
    // half the frame was one flat blue sheet with a ruled edge)
    alpha *= mix(1.0, 0.1 + 0.9 * smoothstep(3.0, 16.0, length(toP)), 1.0 - step(${CEIL.toFixed(1)}, cameraPosition.y));
    float hf = 1.0 - exp(-length(toP) * uFogDensity);
    col = mix(col, uFogColor, hf * 0.8);
    gl_FragColor = vec4(col, alpha);
  }`;

/** A wall of standing/spinning water around a hole in the sea. Unit-radius if rBottom = 1. */
export function makeWaterWall(seaU: Uniforms, cx: number, cz: number, rBottom: number, rTop: number, yTopOffset: number, yBottom: number, spin: number): THREE.Mesh {
  const seg = 72, rows = 40;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= rows; j++) {
    const t = j / rows; // 0 top .. 1 bottom
    // a funnel's mouth: the wall leans in over the top two fifths of its height (it was a pipe with a rolled lip)
    const flare = LOOK_NEW ? Math.pow(1 - Math.min(t / 0.4, 1), 2.6) : Math.pow(1 - Math.min(t * 7, 1), 2);
    const r = rBottom + (rTop - rBottom) * flare;
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      pos.push(Math.cos(a) * r, t, Math.sin(a) * r);
      uv.push(i / seg, t);
    }
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) {
    const a = j * (seg + 1) + i, b = a + 1, c = a + seg + 1, d = c + 1;
    if ((i + j) % 2 === 0) idx.push(a, c, d, a, d, b); else idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...U, ...seaU, uTopOff: { value: yTopOffset }, uBottom: { value: yBottom }, uSpin: { value: spin }, uFlood: { value: 0 }, uTaper: { value: LOOK_NEW && spin > 0.5 ? -0.4 : 0 } },
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      uniform float uSeaLevel, uTopOff, uBottom, uSeaTime, uSpin, uTaper;
      varying vec3 vWPos;
      varying vec2 vUv, vRn, vCtr;
      varying vec3 vCd;
      varying float vOver;
      void main() {
        vec4 wp = modelMatrix * vec4(position.x, 0.0, position.z, 1.0);
        // which way the wall faces here, where the lens stands round it, and whether the lens is inside it
        vRn = position.xz;
        vCtr = modelMatrix[3].xz;
        vec2 toCam = cameraPosition.xz - vCtr;
        vCd = vec3(normalize(toCam + 1e-4), step(length(toCam), length(wp.xz - vCtr)));
        float top = uSeaLevel + uTopOff;
        // (the Maelstrom's throat, from over the sea: it runs on down out of sight, and never ends in a tip)
        vOver = uTaper != 0.0 ? step(top, cameraPosition.y) : 0.0;
        wp.y = mix(top, uBottom - 70.0 * vOver, position.y);
        // the wall breathes
        float a = atan(position.z, position.x);
        float bulge = 1.0 + 0.012 * sin(a * 5.0 + uSeaTime * 1.7 * uSpin + position.y * 9.0) * step(0.02, position.y);
        // seen from over the sea and well outside it, the throat is drawn as a funnel: narrower the deeper it goes
        // (a lie of the lens: as a boat is drawn in, the wall stands back to where the fall really is)
        bulge *= 1.0 - uTaper * position.y * step(uSeaLevel + uTopOff, cameraPosition.y) * smoothstep(42.0, 70.0, length(toCam));
        wp.xz = (wp.xz - modelMatrix[3].xz) * bulge + modelMatrix[3].xz;
        vWPos = wp.xyz;
        vUv = uv;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: LOOK_NEW ? WALL_FRAG_CEL : WALL_FRAG_OLD,
  });
  const m = new THREE.Mesh(g, mat);
  m.position.set(cx, 0, cz);
  m.frustumCulled = false;
  m.renderOrder = 11;
  return m;
}
