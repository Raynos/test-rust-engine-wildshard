// Painted surface tiles (plan Phase 4c, lane T): seamless hand-painted tiles (tools/tex) in one texture
// array, sampled by world position (triplanar, or the one face it looks along on a phone) and tinted by the
// surface's own vertex colour, so every palette holds. The tile is stored relative to its mean colour
// (bake.py), so it adds painted form (ripples, blades, grain, joints, strata) without moving the colour.
// Detail fades out by 40 m on a phone, where a tile would shimmer at 402 px across (by 90 m on a desktop). Under `?look=old`, or `?tiles=0`,
// nothing here reaches a shader. The GLSL is the `TILES` chunk that toon.ts splices into a material that
// asks for it (`toonMaterial({ tiles: 'terrain' | 'site' })`).
//
// The `aTile` contract, for any mesh that brings its own tile (lane K's Blender kit pieces, merged into a site
// by placeKit; scatter geometry): a per-vertex BufferAttribute named `aTile`, item size 1, Uint8Array, not
// normalized, the same value on all three corners of a triangle. 0 = no tile (the default for a mesh without
// the attribute); 1-17 = the `TILE` layer below + 1 (planks 8, thatch 9, shingles 10, paving 11, rock 6, ...);
// +128 = on faces that look up, lay the painting's rows along world z instead of world x (a deck running
// north). The material must be a toon material with `tiles: 'site'` (sites.ts's is). Site code tags only its
// own code-built vertices (tagSiteTiles); a kit piece's vertices keep exactly the `aTile` it carries.

import * as THREE from 'three';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { LOOK_NEW } from './look.ts';
import { pickTier } from './tier.ts';
import { CEIL, ISLES, THRONE } from '../world/layout.ts';

const q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
/** tiles are drawn: the new look and not `?tiles=0` */
export const TILES_ON: boolean = LOOK_NEW && q.get('tiles') !== '0';
const PHONE = pickTier(typeof location !== 'undefined' ? location.search : '', typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches).name === 'phone';

/** Layer of each tile in the array: the order of tools/tex/prompts.py TEX. */
export const TILE = {
  sand: 0, sandwet: 1, grass: 2, meadow: 3, path: 4, rock: 5, cliff: 6, planks: 7, thatch: 8, shingles: 9,
  paving: 10, mushcap: 11, bark: 12, sailcloth: 13, rope: 14, deepstone: 15, coral: 16,
} as const;
export type TileName = keyof typeof TILE;
export const TILE_COUNT = 17;
/** metres of world one tile repeat covers, and how strongly its paint shows (1 = as painted) */
const SPAN: Record<TileName, [number, number]> = {
  sand: [5, 0.65], sandwet: [5, 0.6], grass: [4.2, 1.1], meadow: [4.2, 1.1], path: [3.5, 0.85], rock: [4.5, 1.3], cliff: [6, 1.35],
  planks: [2.2, 0.8], thatch: [1.8, 0.9], shingles: [2.2, 0.85], paving: [4.5, 0.85], mushcap: [3, 0.5], bark: [1.6, 0.8],
  sailcloth: [2, 0.6], rope: [0.7, 0.7], deepstone: [6, 1.15], coral: [3, 0.5],
};

/** The shared array: a neutral one-texel placeholder (paint factor 1) until the baked array lands. */
export const TILE_U = {
  uTiles: { value: placeholder() as THREE.Texture },
  /** 0 until the real array is bound, then 1 */
  uTilesK: { value: 0 },
};

function placeholder(): THREE.DataArrayTexture {
  const t = new THREE.DataArrayTexture(new Uint8Array(4 * TILE_COUNT).fill(128), 1, 1, TILE_COUNT);
  t.needsUpdate = true;
  return t;
}

/** For KTX2Loader.detectSupport: a renderer whose chip reads no packed format, so the tiles come out of the unpacker as plain RGBA */
export const PLAIN = { extensions: { has: () => false, get: () => null } } as unknown as THREE.WebGLRenderer;

let started = false;
/** Fetch the array for this tier (256 on a phone, 512 on a desktop) and bind it. Fire and forget. */
export function loadTiles(renderer: THREE.WebGLRenderer): void {
  if (!TILES_ON || started) return;
  started = true;
  const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
  const loader = new KTX2Loader().setTranscoderPath(base + 'tex/basis/').detectSupport(PHONE ? PLAIN : renderer); // (6 MB on the chip and not 1: an iPhone's graphics process can die uploading a packed picture, WebKit's UploadTextureContents)
  loader.loadAsync(`${base}tex/tiles-${PHONE ? 256 : 512}.ktx2`).then((t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.NoColorSpace;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.anisotropy = PHONE ? 1 : Math.min(4, renderer.capabilities.getMaxAnisotropy());
    t.needsUpdate = true;
    TILE_U.uTiles.value = t;
    TILE_U.uTilesK.value = 1;
    (globalThis as { __dwTiles?: unknown }).__dwTiles = { ...(t.image as { width: number; depth?: number }), format: t.format };
    loader.dispose();
  }).catch((e) => { console.warn('tiles: not loaded', e); (globalThis as { __dwTiles?: unknown }).__dwTiles = String(e); loader.dispose(); });
}

const f = (v: number) => v.toFixed(3);
const spanGlsl = (): string => {
  const names = Object.keys(TILE) as TileName[];
  return `const float TILE_SPAN[${TILE_COUNT}] = float[](${names.map((n) => f(1 / SPAN[n][0])).join(', ')});
const float TILE_K[${TILE_COUNT}] = float[](${names.map((n) => f(SPAN[n][1])).join(', ')});`;
};

/** vertex head and body for a material whose geometry carries `aTile` (layer + 1; 0 = none) */
export const TILES_VERT_PARS = `attribute float aTile;\nattribute float aNose;\nvarying float vTile;\nvarying float vNose;\n`;
export const TILES_VERT = `vTile = aTile;\nvNose = aNose;\n`;

// ---- round 4 (lane T2): what the painted targets show at golden-frame distance and a repeating tile cannot:
// shore sand (a wet margin with a dark line, brushed patches, dune ridges that bend round the ground's form),
// and stone laid in courses that follow the built form (rings round the Throne). All arithmetic: no fetch.
const LANTERNROOT = { x: -80, z: 95, r: 48 };
/** Lighthouse Rock's shaft (sitesSurface.ts lighthouse(): the lathe from y 32.6 to 53.6) */
const LIGHTHOUSE = { x: -125, z: -142, y0: 32.75, y1: 53.55 };
/** Port Barnacle's quay: the level pad at 3.2 m its market stands on (terrain.ts port(), sitesSurface.ts), and
 *  the dressed stone of the wall that holds it up */
const QUAY = { x: ISLES.port.x, z: ISLES.port.z + 20, hx: 15.5, hz: 10.5, top: 3.7, stone: new THREE.Color(0xc2b4a2) };
const COURSE_PARS = /* glsl */ `
/** Block courses. uv in blocks (x along the course, y across), wrapN the blocks round a ring (0: a straight
 *  course), sz one block in metres, px a pixel in metres. Four flat tones a block, a dark joint that thins to a
 *  faint line far off, a lit upper edge and a shaded lower one; gone before a block is two pixels. */
vec3 tileCourse(vec2 uv, float wrapN, vec2 sz, float px) {
  float row = floor(uv.y);
  float u = uv.x + (wrapN > 0.5 ? 0.0 : tileHash(vec2(row, 3.7)));
  vec2 id = vec2(wrapN > 0.5 ? mod(floor(u), wrapN) : floor(u), row);
  vec2 f = vec2(fract(u), fract(uv.y));
  vec2 e = min(f, 1.0 - f) * sz;
  float m = min(e.x, e.y);
  const float jw = 0.05;
  float j = (1.0 - smoothstep(jw, jw + px, m)) * clamp(3.0 * jw / px, 0.3, 1.0);
  float h = tileHash(id + 17.0);
  float tone = 0.9 + 0.2 * floor(h * 4.0) / 3.0;
  float bev = smoothstep(0.2, 0.06, (1.0 - f.y) * sz.y) - smoothstep(0.2, 0.06, f.y * sz.y);
  float fade = 1.0 - smoothstep(0.22, 0.5, px / min(sz.x, sz.y));
  vec3 c = vec3(tone * (1.0 + 0.08 * bev * clamp(0.12 / px, 0.0, 1.0))) * mix(vec3(1.0), vec3(1.04, 1.0, 0.95), step(0.72, fract(h * 7.31)));
  return mix(vec3(1.0), c * (1.0 - 0.42 * j), fade);
}
/** Courses round a centre: rings of blocks cw wide and about bl long on what looks up (each ring a whole number
 *  of blocks, so the turn closes), coursed ashlar on what faces out (risers of terraces and steps). */
vec3 tileRings(vec3 P, vec3 N, vec2 c, float px, float cw, float bl) {
  vec2 d = P.xz - c;
  float r = length(d), th = atan(d.y, d.x) / 6.2832 + 0.5;
  if (N.y > 0.7) {
    float i = floor(r / cw);
    float n = max(5.0, floor(6.2832 * (i + 0.5) * cw / bl + 0.5));
    return tileCourse(vec2(th * n + tileHash(vec2(i, 1.3)), r / cw), n, vec2(6.2832 * r / n, cw), px);
  }
  float rq = max(floor(r / 3.0 + 0.5) * 3.0, 3.0);
  float n = max(8.0, floor(6.2832 * rq / (bl * 0.67) + 0.5));
  float row = floor(P.y / 0.8);
  return tileCourse(vec2(th * n + 0.5 * mod(row, 2.0), P.y / 0.8), n, vec2(6.2832 * r / n, 0.8), px);
}
`;
const TERRAIN_PARS = /* glsl */ `
/** Irregular flagstones (crazy paving): cells of a jittered grid, bent off the grid by slow noise. x: metres to
 *  the nearest joint, y: the stone's own hash. */
vec2 tileFlags(vec2 p, float size) {
  vec2 g = (p + (vec2(tileVN(p * 0.21), tileVN(p * 0.21 + 9.7)) - 0.5) * 1.6) / size, i = floor(g), fr = fract(g);
  float d1 = 9.0, d2 = 9.0, h = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 o = vec2(float(x), float(y));
    vec2 c = o + 0.5 + (vec2(tileHash(i + o), tileHash(i + o + 31.7)) - 0.5) * 0.82 - fr;
    float d = dot(c, c);
    if (d < d1) { d2 = d1; d1 = d; h = tileHash(i + o + 5.3); } else if (d < d2) d2 = d;
  }
  return vec2((sqrt(d2) - sqrt(d1)) * 0.5 * size, h);
}
/** the flagstones' paint: four flat tones a stone, a dark joint with a lit lip beside it */
vec3 tileFlagPaint(vec2 p, float size, float px) {
  vec2 fl = tileFlags(p, size);
  const float jw = 0.04;
  float j = (1.0 - smoothstep(jw, jw + px, fl.x)) * clamp(3.0 * jw / px, 0.3, 1.0);
  float lip = smoothstep(jw + 0.12, jw + 0.02, fl.x) * (1.0 - j) * clamp(0.1 / px, 0.0, 1.0);
  float tone = 0.88 + 0.22 * floor(fl.y * 4.0) / 3.0;
  float fade = 1.0 - smoothstep(0.22, 0.5, px / size);
  return mix(vec3(1.0), vec3(tone) * mix(vec3(1.0), vec3(0.96, 1.0, 1.05), step(0.7, fract(fl.y * 5.7))) * (1.0 + 0.04 * lip) * (1.0 - 0.32 * j), fade);
}
/** Shore and dune sand, as a factor on the sand's own colour. sea: metres above the sea (a large number in the
 *  Dry Deep, which has no tide line). Ridges lie across the wind and bend with slow noise and with the ground's
 *  height, so they sweep round a mound; a windward ramp of light, a lit crest, a shaded lee. */
vec3 tileSand(vec3 P, vec3 N, float sea, float px, bool deep) {
  vec2 q = P.xz;
  float w1 = tileVN(q * 0.035), w2 = tileVN(q * 0.11 + 3.1), w3 = tileVN(q * 0.3 + 1.7);
  // brushed patches: long soft shapes along the shore, pale and ochre
  vec2 qb = q + (vec2(w1, w2) - 0.5) * 14.0;
  float b = tileVN(vec2(dot(qb, vec2(0.8, 0.6)) * 0.05, dot(qb, vec2(-0.6, 0.8)) * 0.12) + 5.3) + (w3 - 0.5) * 0.1;
  // (on the islands the patches have no edge: they are soft clouds of tone in one skin)
  float bE = deep ? 0.0 : 0.11;
  vec3 c = vec3(1.0) + vec3(0.085, 0.085, 0.08) * smoothstep(0.52 - bE, 0.62 + bE, b) - vec3(0.085, 0.095, 0.11) * smoothstep(0.46 + bE, 0.36 - bE, b);
  // the wet margin: darker to a crisp edge that wanders in round lobes, with a dark line along it and damp sand
  // drying above it
  // (all of this is cut by height, so on a low flat it ran in closed loops round every mound and wet a whole
  // sandbar a hand above the sea, which read as hard seams and as two sands: the wander is held to about three
  // metres of ground, a flat's margin reaches only a fifth as high, so it stays a band a few strides wide by
  // the water, and the dark line is drawn only where the beach has a slope for a tide to stop on)
  float slope = sqrt(max(1.0 - N.y * N.y, 0.0)) / max(N.y, 0.2);
  // (Halo Atoll's ring stands a stride above a high tide: its margin is a narrow pale band, or the ring is two sands)
  float atoll = 1.0 - smoothstep(${f(ISLES.atoll.r + 6)}, ${f(ISLES.atoll.r + 24)}, length(q - vec2(${f(ISLES.atoll.x)}, ${f(ISLES.atoll.z)})));
  float hh = (sea + ((w2 - 0.5) * 0.7 + (w3 - 0.5) * 0.24) * min(1.0, slope * 4.3)) / (clamp(slope * 9.0, 0.2, 1.0) * (1.0 - 0.6 * atoll));
  float wet = (1.0 - smoothstep(0.34, 0.5, hh)) * smoothstep(-0.45, -0.1, sea);
  float damp = (1.0 - smoothstep(0.44, 1.3, hh)) * (1.0 - wet) * step(-0.1, sea);
  float line = smoothstep(0.025, 0.08, slope) * smoothstep(0.31, 0.4, hh) * (1.0 - smoothstep(0.44, 0.49, hh));
  c *= mix(vec3(1.0), mix(vec3(0.78, 0.73, 0.66), vec3(0.88, 0.85, 0.8), atoll), wet) * (1.0 - 0.1 * damp) * (1.0 - 0.12 * line);
  // ridges
  if (deep) {
    // the Deep's dunes are steep mounds with a broad lee. Its light is blue, lifts every shade and sits high on
    // the tone curve, so a ridge there needs far more paint to read: a lee a third as light as the sand, and a
    // windward slope that pales up to the crest
    const float L = 11.0;
    float s = fract(dot(q, vec2(0.1, -0.995)) / L + (w1 - 0.5) * 2.2 + (w2 - 0.5) * 0.45 + P.y * 0.34);
    float ramp = smoothstep(0.0, 0.6, s), crest = smoothstep(0.4, 0.6, s) * (1.0 - smoothstep(0.6, 0.64, s));
    float lee = smoothstep(0.6, 0.64, s) * (1.0 - smoothstep(0.84, 1.0, s));
    float amp = (0.75 + 0.25 * w2) * smoothstep(0.5, 0.7, N.y) * (1.0 - smoothstep(0.1, 0.28, px / L));
    c *= mix(vec3(1.0), vec3(0.34, 0.36, 0.48), amp * lee) * (1.0 - amp * 0.3 * (1.0 - ramp)) * (1.0 + amp * 0.15 * crest);
  } else if (sea < -0.7) {
    // the sea bed: smooth ribs the swell leaves, each bowed and the next bowed the other way so they overlap
    // like scales; a blue shade in the lee of each (cut in every channel: the sea's own light is blue-green) and
    // a pale back
    const float L = 4.4;
    vec2 qs = q + (vec2(w1, w2) - 0.5) * 9.0;
    float u = dot(qs, vec2(0.82, 0.57)) / L, v = dot(qs, vec2(-0.57, 0.82)) / L;
    float s = fract(u + 0.3 * sin(v * 2.4 + u * 3.1416) + (w3 - 0.5) * 0.5);
    float lee = smoothstep(0.56, 0.62, s) * (1.0 - smoothstep(0.62, 1.0, s));
    float back = smoothstep(0.1, 0.56, s) * (1.0 - smoothstep(0.56, 0.62, s));
    float amp = (1.0 - smoothstep(-1.8, -0.7, sea)) * smoothstep(0.6, 0.85, N.y) * (1.0 - smoothstep(0.1, 0.28, px / L));
    c *= mix(vec3(1.0), vec3(0.46, 0.6, 0.82), amp * lee) * (1.0 + 0.1 * amp * back);
  } else {
    // dry sand is one continuous skin over broad soft rolls: swells a dozen metres apart that sweep in arcs, each
    // a long pale windward back falling over a few metres into a soft shade in its lee, with no line anywhere
    // (round 5's ridges a stride apart read as a repeated stripe from the golden lenses). Open flats the wind
    // works (the Stepping Sands out to Wrecker's Teeth, Halo Atoll's ring) carry them strongly; a trodden camp
    // beach only a trace
    float dSands = min(length(q - vec2(${f(ISLES.sands.x)}, ${f(ISLES.sands.z)})), length(q - vec2(${f(ISLES.wreck.x)}, ${f(ISLES.wreck.z)})));
    float field = max(0.3, max(1.0 - smoothstep(${f(ISLES.sands.r + 14)}, ${f(ISLES.sands.r + 40)}, dSands), 0.7 * atoll));
    float base = field * smoothstep(0.72, 0.9, N.y) * (1.0 - 0.6 * wet * (1.0 - field)) * smoothstep(-0.7, -0.2, sea);
    // (the Stepping Sands' bar is wind-worked: it keeps fine ridges a stride or two apart, but they lie across the
    // bar, not along it, and each tapers out along its length; the atoll's ring and a camp's beach only swell)
    float dune = 1.0 - smoothstep(${f(ISLES.sands.r + 14)}, ${f(ISLES.sands.r + 40)}, dSands);
    vec2 wind = normalize(mix(vec2(0.1, -0.995), vec2(-0.88, -0.47), dune));
    const float Lr = 13.0;
    vec2 qr = q + (vec2(w1, w2) - 0.5) * 18.0;
    float sr = fract(dot(qr, wind) / Lr + 0.3 * sin(dot(qr, vec2(-wind.y, wind.x)) * 0.19) + tileVN(q * 0.017 + 7.7) * 1.6 + P.y * 0.2);
    float back = smoothstep(0.0, 0.56, sr) * (1.0 - smoothstep(0.56, 0.78, sr));
    float lee = smoothstep(0.56, 0.78, sr) * (1.0 - smoothstep(0.78, 1.0, sr));
    float ar = base * (0.55 + 0.45 * smoothstep(0.3, 0.6, w2)) * (1.0 - smoothstep(0.1, 0.28, px / Lr));
    c *= 1.0 + ar * (vec3(0.1, 0.095, 0.075) * back - vec3(0.21, 0.215, 0.195) * lee) * mix(0.55, 0.8, dune);
    if (dune > 0.01) {
      const float Lf = 2.6;
      float sf = fract(dot(q, wind) / Lf + (w1 - 0.5) * 5.0 + (w2 - 0.5) * 1.1 + P.y * 0.5);
      float taper = smoothstep(0.3, 0.62, tileVN(vec2(dot(q, vec2(-wind.y, wind.x)) * 0.085, dot(q, wind) * 0.33) + 3.3));
      float af = base * dune * taper * (1.0 - smoothstep(0.1, 0.28, px / Lf));
      c *= 1.0 + af * (0.06 * (smoothstep(0.0, 0.7, sf) - 0.5) + 0.1 * smoothstep(0.5, 0.7, sf) * (1.0 - smoothstep(0.7, 0.76, sf)) - 0.2 * smoothstep(0.7, 0.76, sf) * (1.0 - smoothstep(0.84, 1.0, sf)));
    }
  }
  if (!deep) {
    // the skin's grain, on dry sand and sea bed alike: a fine stipple of light and dark a hand or two across,
    // warm mottles a stride across under it, and a few dark flecks; each fades before it is smaller than a pixel
    float gA = smoothstep(0.6, 0.85, N.y);
    float g1 = tileVN(q * 3.3 + 11.3) - 0.5, g2 = tileVN(q.yx * 1.15 + 2.9) - 0.5;
    vec2 gc = q * 2.1; float gh = tileHash(floor(gc));
    float fleck = (1.0 - smoothstep(0.07, 0.16, length(fract(gc) - 0.5 - (vec2(fract(gh * 17.3), fract(gh * 41.7)) - 0.5) * 0.6))) * step(0.78, gh);
    float gFine = gA * (1.0 - smoothstep(0.2, 0.5, px));
    c *= 1.0 + gFine * (0.14 * g1 - 0.12 * fleck) + gA * (1.0 - smoothstep(0.4, 1.1, px)) * vec3(0.04, 0.035, 0.02) * g2;
  }
  return c;
}`;

/** fragment head: the array, the per-tile scales, and the sampler (biplanar-free: one face on a phone) */
export const TILES_PARS = (mode: 'terrain' | 'site'): string => /* glsl */ `
uniform highp sampler2DArray uTiles;
uniform float uTilesK;
${mode === 'site' ? 'varying float vTile;\nvarying float vNose;' : ''}
${spanGlsl()}
${PHONE ? '#define TILES_PHONE' : ''}
#define TILE_BIAS ${PHONE ? '0.6' : '0.0'}
vec3 tileAt(vec2 uv, float layer) { return texture(uTiles, vec3(uv, layer), TILE_BIAS).rgb * 2.0; }
/** the tile's paint at world point p with world normal n; side faces keep the painting's up as world up, and
 *  a grained tile (wood boards) turns its grain to run up a post or a wall */
vec3 tilePaintT(vec3 p, vec3 n, int layer, bool turnSide, bool turnTop, float s);
vec3 tilePaint(vec3 p, vec3 n, int layer, bool turnSide, float s) { return tilePaintT(p, n, layer, turnSide, false, s); }
/** as tilePaint; turnTop lays the painting's rows along world z on faces that look up (a deck running north) */
vec3 tilePaintT(vec3 p, vec3 n, int layer, bool turnSide, bool turnTop, float s) {
  float L = float(layer);
  vec3 a = abs(n);
  #ifdef TILES_PHONE
    vec2 uv = a.y > max(a.x, a.z) ? (turnTop ? p.zx : p.xz) : (a.x > a.z ? vec2(p.z, -p.y) : vec2(p.x, -p.y));
    if (turnSide && a.y <= max(a.x, a.z)) uv = uv.yx;
    return tileAt(uv * s, L);
  #else
    vec3 w = a * a; w *= w; w /= dot(w, vec3(1.0));
    vec3 c = vec3(0.0); float ws = 0.0;
    if (w.y > 0.03) { c += w.y * tileAt((turnTop ? p.zx : p.xz) * s, L); ws += w.y; }
    if (w.x > 0.03) { vec2 uv = vec2(p.z, -p.y); c += w.x * tileAt((turnSide ? uv.yx : uv) * s, L); ws += w.x; }
    if (w.z > 0.03) { vec2 uv = vec2(p.x, -p.y); c += w.z * tileAt((turnSide ? uv.yx : uv) * s, L); ws += w.z; }
    return c / max(ws, 1e-3);
  #endif
}
/** the near paint at its painted size: ground until its repeat would show (a phone hands over sooner, so a
 *  pixel pays for one tile) */
float tileFade(float d) { return uTilesK * (1.0 - smoothstep(${PHONE ? '26.0, 38.0' : '60.0, 100.0'}, d)); }
/** the far layer: the same painting at three times the size, held to the golden frames' distance (150-250 m)
 *  and gone into the haze by 440 m; on a phone it starts where the near paint ends */
float tileMacro(float d) { return uTilesK * smoothstep(${PHONE ? '36.0, 48.0' : '45.0, 95.0'}, d) * (1.0 - smoothstep(280.0, 440.0, d)); }
/** a site's paint (boards, shingles, dressed stone) keeps its true size and holds as far: mips soften it */
float tileSiteFade(float d) { return uTilesK * (1.0 - smoothstep(220.0, 340.0, d)); }
#define TILE_MACRO_SPAN 0.3
#define TILE_MACRO_K 1.0
/** value noise from arithmetic alone (no fetch: a phone's one fetch is the tile) */
float tileHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float tileVN(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(tileHash(i), tileHash(i + vec2(1.0, 0.0)), f.x), mix(tileHash(i + vec2(0.0, 1.0)), tileHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
/** paint strengths over 1 push the painting's own contrast (stone and turf at chase distance) */
vec3 tileMix(vec3 p, float k) { return max(mix(vec3(1.0), p, k), vec3(0.0)); }
/** a stone's paint keeps its light and dark and most of its hue shift is dropped: the cliff tile's red and
 *  yellow beds turned pale chalk pink and green */
vec3 tileStone(vec3 p) { return mix(vec3(dot(p, vec3(0.3, 0.55, 0.15))), p, 0.3); }
${COURSE_PARS}${mode === 'terrain' ? TERRAIN_PARS : ''}
`;

/**
 * The `TILES` chunk body, run after a material's own paint (terrain: GROUND_PAINT) and before the light.
 * Terrain picks its tile per pixel: turf (with meadow patches), sand (wet by the waterline), path, and on
 * steep ground the terrain's own rock weight `gpRockW` (GROUND_PAINT) picks rock or cliff (stone in the Dry
 * Deep); the pick is crisp, so a pixel pays for one tile. A site reads its tile from the vertex (`aTile`).
 */
export const TILES_FRAG = (mode: 'terrain' | 'site'): string => mode === 'terrain' ? /* glsl */ `
  {
    float tlD = length(cameraPosition - vWPos), tlF = tileFade(tlD), tlM = tileMacro(tlD), tlS = tileSiteFade(tlD);
    if (tlS + tlM > 0.004 && max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)) <= 1.0) {
      vec3 tlN = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
      vec3 tlC = vColor.rgb;
      float tlNs = tileVN(vWPos.xz * 0.03);
      float tlPx = length(fwidth(vWPos));
      bool tlDeep = vWPos.y < ${f(CEIL - 0.5)};
      float tlSea = tlDeep ? 99.0 : vWPos.y - uSeaLevel;
      // by the waterline the height is read as a curve (terrainMesh.ts groundHSmooth), so the wet margin's edge
      // is not a polygon on the terrain's grid
      if (!tlDeep && abs(tlSea) < 3.0) tlSea = mix(tlSea, groundHSmooth(vWPos.xz) - uSeaLevel, smoothstep(3.0, 2.2, abs(tlSea)));
      int tl;
      // the Throne's cut terraces and arena floor are dressed stone laid in rings; the Deep's other rock is rock
      bool tlThrone = tlDeep && length(vWPos.xz - vec2(${f(THRONE.x)}, ${f(THRONE.z)})) < 76.0;
      // Lanternroot stands on fitted flagstones, out to the edge of its shelf
      bool tlFlags = tlDeep && tlN.y > 0.8 && length(vWPos.xz - vec2(${f(LANTERNROOT.x)}, ${f(LANTERNROOT.z)})) < ${f(LANTERNROOT.r)};
      // Port Barnacle's quay stands on a wall of dressed blocks, not on a bank of cliff rock and turf
      vec2 tlQd = abs(vWPos.xz - vec2(${f(QUAY.x)}, ${f(QUAY.z)})) - vec2(${f(QUAY.hx)}, ${f(QUAY.hz)});
      bool tlQuay = !tlDeep && max(tlQd.x, tlQd.y) < 0.0 && vWPos.y < ${f(QUAY.top)} && (gpRockW > 0.5 || tlN.y < 0.965);
      if (tlThrone || tlQuay) tl = ${TILE.rock};
      else if (gpRockW > 0.5) tl = tlN.y < 0.55 ? ${TILE.cliff} : ${TILE.rock};
      else if (tlFlags) tl = ${TILE.rock};
      else {
        float tlTurf = tlC.g - max(tlC.r, tlC.b);
        float tlLum = dot(tlC, vec3(0.3, 0.55, 0.15));
        float tlChroma = max(tlC.r, max(tlC.g, tlC.b)) - min(tlC.r, min(tlC.g, tlC.b));
        // the turf's edge is ragged, as GROUND_PAINT cuts its stone: a noise bends the line
        float tlEdge = (tileVN(vWPos.xz * 0.35) - 0.5) * 0.06;
        if (!tlDeep && vWPos.y < uSeaLevel - 1.5 && tlLum > 0.3 && (tlC.g < 0.5 * tlC.r || tlC.b > 0.75 * tlC.g)) tl = ${TILE.coral};
        else if (tlTurf > 0.08 + tlEdge) tl = tlNs > 0.6 ? ${TILE.meadow} : ${TILE.grass};
        else if (tlDeep) tl = tlLum < 0.22 ? ${TILE.rock} : ${TILE.sand};
        // earth: dark ground, and olive ground that is no beach (green nearly as strong as red; the atoll's white sand
        // is paler); where the tide reaches it, it is wet sand (the flats round the Marigold's wreck). Sand of a
        // beach's own colour is not cut at that height: the cut ran round every low mound of a sand flat as a seam
        else if (tlLum < 0.36 || (tlC.g > 0.86 * tlC.r && tlLum < 0.6)) tl = tlSea < 1.6 ? ${TILE.sandwet} : ${TILE.path};
        else if (!(tlSea < 1.6 && tlLum < 0.6) && tlLum < 0.75 && (tlC.r - tlC.b) < 0.48 * tlC.r && length(vWPos.xz - vec2(${f(ISLES.port.x)}, ${f(ISLES.port.z)})) < ${f(ISLES.port.r + 18)}) tl = ${TILE.paving}; // Port Barnacle's paved levels
        // (the wet tile ends under the wet margin's own painted edge; picked by a wandering height it ran across the
        // open flats in closed loops, a step of tone many metres long)
        else tl = tlSea < 0.42 ? ${TILE.sandwet} : ${TILE.sand};
      }
      bool tlStone = tl == ${TILE.rock} || tl == ${TILE.cliff};
      bool tlSand = tl == ${TILE.sand} || tl == ${TILE.sandwet};
      // laid stone keeps its true size as far as a site's does (its blocks are the read; mips soften them)
      bool tlBuilt = tl == ${TILE.paving} || tlThrone || tlQuay || (tlFlags && gpRockW <= 0.5);
      if (tlQuay) diffuseColor.rgb = vec3(${f(QUAY.stone.r)}, ${f(QUAY.stone.g)}, ${f(QUAY.stone.b)});
      // (turf is painted in drawn leaves, terrainMesh.ts GROUND_PAINT: no tile over it near the lens)
      bool tlTurfT = tl == ${TILE.grass} || tl == ${TILE.meadow};
      // (nor over the islands' bedded stone: the cliff tile's strata, a hand apart, broke its big shapes into stripes)
      bool tlBed = tlStone && !tlDeep && !tlBuilt;
      float tlNear = tlBuilt ? tlS : tlTurfT || tlBed ? 0.0 : tlF;
      if (tlNear > 0.004) {
        vec3 tlP = tilePaint(vWPos, tlN, tl, false, TILE_SPAN[tl]);
        diffuseColor.rgb *= tileMix(tlStone ? tileStone(tlP) : tlP, (tlBuilt && tlStone ? 0.6 : TILE_K[tl]) * tlNear);
      }
      if (tlThrone) diffuseColor.rgb *= mix(vec3(1.0), tileRings(vWPos, tlN, vec2(${f(THRONE.x)}, ${f(THRONE.z)}), tlPx, 2.6, 3.6), tlS);
      else if (tlQuay) {
        // courses lie level and run along the wall; the bottom courses are dark and green where the tide wets them
        float tlQa = abs(tlN.x) > abs(tlN.z) ? vWPos.z : vWPos.x;
        // (the top course is a coping of long pale blocks, with its shade on the course below)
        float tlCop = step(2.64, vWPos.y);
        vec3 tlQc = tlN.y > 0.9 ? tileCourse(vWPos.xz / vec2(1.6, 0.9), 0.0, vec2(1.6, 0.9), tlPx)
          : tlCop > 0.5 ? 1.12 * tileCourse(vec2(tlQa / 2.6, 0.5), 0.0, vec2(2.6, 1.0), tlPx)
          : tileCourse(vec2(tlQa / 2.0, vWPos.y / 0.88), 0.0, vec2(2.0, 0.88), tlPx) * (1.0 - 0.2 * smoothstep(2.36, 2.64, vWPos.y));
        diffuseColor.rgb *= mix(vec3(1.0), tlQc, tlS) * mix(vec3(0.66, 0.74, 0.7), vec3(1.0), smoothstep(0.1, 0.55, tlSea + (tlNs - 0.5) * 0.5));
      }
      // (Lanternroot's flags are irregular, as the village is round: no course runs on the world's axes)
      else if (tlBuilt && tlFlags) diffuseColor.rgb *= mix(vec3(1.0), tileFlagPaint(vWPos.xz, 4.2, tlPx), tlS);
      else if (tlSand) diffuseColor.rgb *= mix(vec3(1.0), tileSand(vWPos, tlN, tlSea, tlPx, tlDeep), uTilesK * (1.0 - smoothstep(280.0, 440.0, tlD)));
      // far off the ground keeps the painting's large shapes (strata, turf strokes), with a slow mottle of light and
      // dark so a wide shot's ground is never one flat colour; sand has its ridges and patches, laid stone its blocks
      else if (!tlBuilt && !tlBed && tlM > 0.004) {
        vec3 tlP = tilePaint(vWPos, tlN, tl, false, TILE_SPAN[tl] * TILE_MACRO_SPAN);
        diffuseColor.rgb *= tileMix(tlStone || tlTurfT ? tileStone(tlP) : tlP, TILE_K[tl] * TILE_MACRO_K * (tlTurfT ? 0.75 : tlStone ? 0.6 : 1.0) * tlM);
        diffuseColor.rgb *= 1.0 + (tileVN(vWPos.xz * 0.045) + 0.5 * tileVN(vWPos.xz * 0.13) - 0.75) * 0.22 * tlM;
      }
    }
  }` : /* glsl */ `
  if (vTile > 0.5) {
    float tlF = tileSiteFade(length(cameraPosition - vWPos));
    if (tlF > 0.004 && max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)) <= 1.0) {
      bool tlTurn = vTile > 127.5;
      int tl = int(vTile - (tlTurn ? 128.0 : 0.0) + 0.5) - 1;
      vec3 tlN = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
      float tlPx = length(fwidth(vWPos));
      // the Dry Deep's two round floors are laid round their own middles, not on the world's axes: the Throne's
      // dais in rings of blocks, Lanternroot's plaza in sixteen wedges inside a rim of blocks
      vec2 tlTd = vWPos.xz - vec2(${f(THRONE.x)}, ${f(THRONE.z)}), tlLd = vWPos.xz - vec2(${f(LANTERNROOT.x)}, ${f(LANTERNROOT.z)});
      bool tlDais = tl == ${TILE.deepstone} && dot(tlTd, tlTd) < ${f(9.4 * 9.4)} && vWPos.y < ${f(THRONE.floorY + 1.15)};
      bool tlPlaza = tl == ${TILE.deepstone} && tlN.y > 0.7 && dot(tlLd, tlLd) < ${f(9.75 * 9.75)};
      if (tlDais || tlPlaza) tl = ${TILE.rock};
      vec3 tlP = tilePaintT(vWPos, tlN, tl, tl == ${TILE.planks}, tlTurn, TILE_SPAN[tl]);
      if (tlPlaza) {
        float plR = length(tlLd), plT = atan(tlLd.y, tlLd.x) * ${f(16 / (2 * Math.PI))};
        float plRim = smoothstep(7.55, 7.6, plR), plHub = 1.0 - smoothstep(1.3, 1.35, plR);
        float plTone = mix(mix(mix(0.92, 1.07, mod(floor(plT), 2.0)), 0.86, plRim), 1.1, plHub);
        float plJ = min(fract(plT), 1.0 - fract(plT)) * plR * ${f((2 * Math.PI) / 16)} + plHub + plRim;
        float plLine = 1.0 - smoothstep(0.025, 0.025 + tlPx, min(min(plJ, abs(plR - 7.57)), abs(plR - 1.32)));
        diffuseColor.rgb = vec3(0.196, 0.185, 0.503) * plTone * (1.0 - 0.32 * plLine * clamp(0.08 / tlPx, 0.3, 1.0));
      }
      diffuseColor.rgb *= tileMix(tlDais || tlPlaza ? tileStone(tlP) : tlP, (tlPlaza ? 0.25 : tlDais ? 0.45 : TILE_K[tl] * (vNose > 0.001 ? 0.35 : 1.0)) * tlF);
      if (tlDais) diffuseColor.rgb *= mix(vec3(1.0), tileRings(vWPos, tlN, vec2(${f(THRONE.x)}, ${f(THRONE.z)}), tlPx, 0.85, 1.5), tlF);
      // a stair's tread: a lit nosing at its front edge, the next riser's shade at its back (aNose, tagSiteTiles)
      if (vNose > 0.001) {
        float nsT = clamp((vNose - 0.251) / 0.749, 0.0, 1.0);
        diffuseColor.rgb *= 1.0 + tlF * (0.2 * smoothstep(0.66, 0.74, nsT) - 0.16 * (1.0 - smoothstep(0.04, 0.3, nsT)));
      }
    }
  } else {
    // Lighthouse Rock's shaft wears broad barber-pole bands, three to a turn (its own vertex bands made diamonds)
    vec2 lhD = vWPos.xz - vec2(${f(LIGHTHOUSE.x)}, ${f(LIGHTHOUSE.z)});
    float lhR = dot(lhD, lhD);
    if (lhR < ${f(4.5 * 4.5)} && lhR > ${f(2.5 * 2.5)} && vWPos.y > ${f(LIGHTHOUSE.y0)} && vWPos.y < ${f(LIGHTHOUSE.y1)} && diffuseColor.r > 0.7 && max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)) <= 1.0) {
      float lhB = fract(atan(lhD.y, lhD.x) * ${f(3 / (2 * Math.PI))} + (vWPos.y - ${f(LIGHTHOUSE.y0)}) / 4.6);
      float lhA = clamp(length(fwidth(vWPos)) / 4.6 * 1.2, 0.002, 0.2);
      float lhM = smoothstep(0.25 - lhA, 0.25 + lhA, abs(lhB - 0.5));
      diffuseColor.rgb = mix(vec3(0.932, 0.875, 0.772), vec3(0.807, 0.065, 0.042), lhM);
    }
  }
  {
    // the Crown Stones stand in the sea: growth climbs each from the splash line in patches, thinning upward,
    // and the stone above it is chipped pale in flecks
    float csR = length(vWPos.xz - vec2(${f(THRONE.x)}, ${f(THRONE.z)}));
    if (abs(csR - ${f(THRONE.rStones)}) < 5.0 && vWPos.y > -40.0 && max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)) <= 1.0) {
      float csH = vWPos.y - uSeaLevel;
      vec2 csQ = vWPos.xz * 1.1 + vWPos.y * vec2(0.37, 0.61);
      float csG = smoothstep(0.5, 0.6, tileVN(csQ) + 0.3 * (1.0 - csH / 8.0)) * (1.0 - smoothstep(5.0, 11.0, csH)) * step(-0.6, csH);
      float csC = step(0.74, tileVN(csQ * 2.3 + 4.1)) * (1.0 - csG);
      diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 + 0.22 * csC), vec3(0.11, 0.27, 0.08) * (0.8 + 0.6 * tileVN(csQ * 3.1)), 0.85 * csG);
    }
  }`;

// ---- which tile a site triangle wears, from its colour and the way it faces (sites.ts, after build).
// Kit pieces and lane K's baked props carry only vertex colour, so the tile is read off it: the kit's
// palettes (models/kit.ts WOOD, STONE, roofs, cloth) fall in clear hue and saturation families.
const _c = new THREE.Color();
const _hsl = { h: 0, s: 0, l: 0 };
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _n = new THREE.Vector3(), _e = new THREE.Vector3();

/** Tile (layer + 1, 0 = none) for one triangle: linear vertex colour and world face normal y. */
export function siteTileOf(r: number, g: number, b: number, ny: number, deep: boolean): number {
  if (Math.max(r, g, b) > 1.0) return 0; // an emitter keeps its glow
  _c.setRGB(r, g, b, THREE.LinearSRGBColorSpace).getHSL(_hsl, THREE.SRGBColorSpace);
  const { h, s, l } = _hsl;
  const hd = h * 360;
  if (l < 0.07 || l > 0.97) return 0;
  const slope = ny > 0.25 && ny < 0.97;
  // stone: grey and near-grey, and the Dry Deep's blue-violet dressed stone
  // the Dry Deep's pale lavender and cream (mushroom stems, gills, palace whites) stay smooth
  if (deep && l > 0.74 && ((hd > 220 && hd < 300) || (hd >= 18 && hd <= 50))) return 0;
  if (s < 0.16 || (deep && hd > 220 && hd < 290 && s < 0.45)) return 1 + (deep ? TILE.deepstone : ny > 0.7 ? TILE.paving : TILE.rock);
  // straw and wood: warm hues; but the port's warm sandstone (STONE.warm: castle, towers, stairs) holds its own
  // linear channel ratios, which no WOOD shade shares, so it is stone
  if (hd >= 18 && hd <= 50 && r > 0 && g / r > 0.655 && g / r < 0.73 && b / r > 0.36 && b / r < 0.45) return 1 + (ny > 0.7 ? TILE.paving : TILE.rock);
  // the isles' white stone (STONE.white) by its own channel ratios too: dressed blocks, not lime plaster
  if (!deep && r > 0 && Math.abs(g / r - 0.945) < 0.006 && Math.abs(b / r - 0.832) < 0.01) return 1 + (ny > 0.7 ? TILE.paving : TILE.rock);
  if (hd >= 18 && hd <= 50) {
    if (slope && s > 0.55 && s < 0.72 && l > 0.45) return 1 + TILE.thatch;
    if (l > 0.85) return 0; // lime plaster and whitewash stay smooth
    if (l > 0.8 && s < 0.6) return 1 + TILE.sailcloth;
    if (s < 0.72 && l < 0.82) return 1 + TILE.planks;
  }
  // stone gone green with moss (sites' `moss` mixes, the painted green slabs of Mossback's road): it is still stone
  if (!deep && hd > 70 && hd < 175 && s < 0.42 && l < 0.7 && (ny > 0.97 || ny < 0.25)) return 1 + (ny > 0.7 ? TILE.paving : TILE.rock);
  // coloured roofs; in the Dry Deep a coloured dome is a mushroom cap
  if (deep && s > 0.45 && ny > 0.25) return 1 + TILE.mushcap;
  if (slope && s > 0.3) return 1 + TILE.shingles;
  // pale cloth of any tint (tents, awnings, sails)
  if (l > 0.72 && l < 0.86 && s < 0.6) return 1 + TILE.sailcloth;
  return 0;
}

/** Tile for a plant's triangle (scatter.ts trees, palms, rocks): brown wood is bark, the rest is left alone. */
export function plantTileOf(r: number, g: number, b: number): number {
  if (Math.max(r, g, b) > 1.0) return 0;
  _c.setRGB(r, g, b, THREE.LinearSRGBColorSpace).getHSL(_hsl, THREE.SRGBColorSpace);
  const hd = _hsl.h * 360;
  return hd >= 12 && hd <= 45 && _hsl.s > 0.15 && _hsl.s < 0.75 && _hsl.l > 0.12 && _hsl.l < 0.66 ? 1 + TILE.bark : 0;
}

/** `aTile` on a scatter type's geometry (any layout: indexed or not), from `plantTileOf` per vertex. */
export function tagPlantTiles(g: THREE.BufferGeometry): void {
  if (!TILES_ON || g.getAttribute('aTile')) return;
  const c = g.getAttribute('color') as THREE.BufferAttribute | undefined;
  if (!c) return;
  const out = new Uint8Array(c.count);
  for (let i = 0; i < c.count; i++) out[i] = plantTileOf(c.getX(i), c.getY(i), c.getZ(i));
  g.setAttribute('aTile', new THREE.BufferAttribute(out, 1));
}

/** Write `aTile` on a built, non-indexed site geometry (layer + 1 per vertex, 0 = untextured). Only the
 *  first `upTo` vertices are read (the code-built part): Blender kit pieces (render/kit/pieces.ts placeKit)
 *  are appended after it with their own baked paint, and stay untiled unless they bring an `aTile` of their own. */
export function tagSiteTiles(g: THREE.BufferGeometry, deep: boolean, upTo = Infinity): void {
  if (!TILES_ON) return;
  const p = g.getAttribute('position') as THREE.BufferAttribute, c = g.getAttribute('color') as THREE.BufferAttribute | undefined;
  if (!c) return;
  const out = new Uint8Array(p.count);
  // kit pieces that bring their own `aTile` (the contract in this file's header) keep it
  const own = g.getAttribute('aTile') as THREE.BufferAttribute | undefined;
  if (own) for (let i = Math.min(p.count, upTo); i < p.count; i++) out[i] = own.getX(i);
  for (let i = 0; i + 2 < Math.min(p.count, upTo); i += 3) {
    _a.fromBufferAttribute(p, i + 1).sub(_n.fromBufferAttribute(p, i));
    _b.fromBufferAttribute(p, i + 2).sub(_n);
    _n.crossVectors(_a, _b);
    const ln = _n.length();
    const ny = ln > 0 ? Math.abs(_n.y / ln) : 0;
    const r = (c.getX(i) + c.getX(i + 1) + c.getX(i + 2)) / 3, gg = (c.getY(i) + c.getY(i + 1) + c.getY(i + 2)) / 3, b = (c.getZ(i) + c.getZ(i + 1) + c.getZ(i + 2)) / 3;
    let t = siteTileOf(r, gg, b, ny, deep);
    // a board that looks up runs the way its triangle's longer leg runs (the hypotenuse is the diagonal):
    // boards running nearer world z than x take the turned rows (+128)
    if (t === 1 + TILE.planks && ny > 0.7) {
      _e.subVectors(_b, _a);
      const legs = [_a, _b, _e].sort((u, v) => v.lengthSq() - u.lengthSq());
      const long = legs[1];
      if (Math.abs(long.z) > Math.abs(long.x)) t += 128;
    }
    out[i] = out[i + 1] = out[i + 2] = t;
  }
  g.setAttribute('aTile', new THREE.BufferAttribute(out, 1));
  g.setAttribute('aNose', new THREE.BufferAttribute(stairNoses(p, out, Math.min(p.count, upTo)), 1, true));
}

interface Tread { i: number; cx: number; cy: number; cz: number; dx: number; dz: number; d: number }
/** `aNose` for a site's code-built stairs (0 = not a tread; on a tread 64 at its back edge and 255 at its front,
 *  normalized). A tread is a narrow level strip of stone or board with another strip one step up or down beside
 *  it across its narrow way; the front edge is the one toward the lower strip. Deck boards lie level with their
 *  neighbours, so a dock gets none. */
export function stairNoses(p: THREE.BufferAttribute, tile: Uint8Array, upTo: number): Uint8Array {
  const nose = new Uint8Array(p.count);
  const treads: Tread[] = [];
  const cells = new Map<number, Tread[]>();
  const key = (x: number, z: number) => Math.floor(x) * 73856093 + Math.floor(z) * 19349663;
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i + 2 < upTo; i += 3) {
    const t = tile[i] & 127;
    if (t !== 1 + TILE.paving && t !== 1 + TILE.planks) continue;
    for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(p, i + k);
    if (Math.max(v[0].y, v[1].y, v[2].y) - Math.min(v[0].y, v[1].y, v[2].y) > 0.12) continue; // level
    // the right angle's corner is opposite the longest side; its two legs are the strip's width and length
    const l = [v[1].distanceTo(v[2]), v[0].distanceTo(v[2]), v[0].distanceTo(v[1])];
    const c = l[0] >= l[1] && l[0] >= l[2] ? 0 : l[1] >= l[2] ? 1 : 2;
    const a = v[(c + 1) % 3], b = v[(c + 2) % 3];
    const la = a.distanceTo(v[c]), lb = b.distanceTo(v[c]);
    const short = la < lb ? a : b, d = Math.min(la, lb);
    if (d < 0.12 || d > 0.9 || Math.max(la, lb) < 1.2 * d) continue;
    const tr: Tread = { i, cx: (a.x + b.x) / 2, cy: (v[0].y + v[1].y + v[2].y) / 3, cz: (a.z + b.z) / 2, dx: (short.x - v[c].x) / d, dz: (short.z - v[c].z) / d, d };
    treads.push(tr);
    const k = key(tr.cx, tr.cz);
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k)!.push(tr);
  }
  for (const t of treads) {
    // look one step across the narrow way, both ways: a strip up there is behind, a strip down there is in front
    let front = 0;
    for (const sgn of [1, -1]) {
      const x = t.cx + t.dx * t.d * sgn, z = t.cz + t.dz * t.d * sgn;
      for (let gx = -1; gx <= 1 && !front; gx++) for (let gz = -1; gz <= 1 && !front; gz++) {
        for (const o of cells.get(key(x + gx, z + gz)) ?? []) {
          if (o === t || Math.hypot(o.cx - x, o.cz - z) > 0.45 * t.d + 0.12) continue;
          const dy = o.cy - t.cy;
          if (Math.abs(dy) < 0.07 || Math.abs(dy) > 0.7) continue;
          front = dy < 0 ? sgn : -sgn;
          break;
        }
      }
      if (front) break;
    }
    if (!front) continue;
    for (let k = 0; k < 3; k++) {
      v[0].fromBufferAttribute(p, t.i + k);
      const along = ((v[0].x - t.cx) * t.dx + (v[0].z - t.cz) * t.dz) * front;
      nose[t.i + k] = along > 0 ? 255 : 64;
    }
  }
  return nose;
}
