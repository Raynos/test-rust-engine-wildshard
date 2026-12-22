// The hand: the game's look (docs/look/hand/HAND.md; Jake chose it on 2026-12-13, and the other candidate and the
// switch between them are gone). One brush (nothing in the land finer than its distance over 150), three values (a
// lit shape, a shade shape, the step between them moved by the dab it falls on), haze in steps (a tree takes the air
// at its foot), and a far body cut to few shapes.
//
// Nothing here is a screen pass: every mark is worked out from the fragment's own place in the world, so it rides
// with the thing it is on.
//
// `?hand=plain` draws the game as it was before the hand, for one purpose: tools/look/hand-bench.mjs measures the
// hand's frame against it. Nothing else may lean on it, and it goes when that measure does.

import * as THREE from 'three';

/** The river's sheet runs between these two z (src/world/water.ts): where the ground can be wet from it. */
export const RIVER_Z: [number, number] = [96, 262];

function read(): 'p' | null {
  if (typeof location === 'undefined') return 'p';
  return new URLSearchParams(location.search).get('hand') === 'plain' ? null : 'p';
}

/** 'p': the hand (the game's look). null: the plain look, for the bench alone. */
export const HAND: 'p' | null = read();
const on = (s: string): string => (HAND ? s : '');

// ---------------------------------------------------------------- P's dabs (a texture made in code)

function dabHash(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 1274126177) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/**
 * P's brush, as a tile of dabs: flat cells with wandering sides, so a mass can be laid in strokes without a line in
 * it. r and g: a long dab's two own numbers (the same over the whole dab); b: 0 at the dab's edge to 1 inside it;
 * a: the number of a rounder dab (a pebble, a leaf) in a second layout. The ground reads it at a size set by the
 * distance (hDabAt), so a dab is a stroke on the screen wherever it lies; the texture's own mips take it to the
 * mass's mean where the ground runs edge-on to the eye, so nothing in it crawls.
 */
export function makeDabTexture(size = 256): THREE.DataTexture {
  const d = new Uint8Array(size * size * 4);
  // long dabs: DAB_U by DAB_V cells to the tile (a cell 2.2 times as long as wide); round ones DAB_R each way
  const cellAt = (u: number, v: number, nu: number, nv: number, seed: number): [number, number, number] => {
    const px = u * nu;
    const py = v * nv;
    const xi = Math.floor(px);
    const yi = Math.floor(py);
    let f1 = 9, f2 = 9, ra = 0, rb = 0;
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const gx = (((xi + i) % nu) + nu) % nu;
        const gy = (((yi + j) % nv) + nv) % nv;
        const cx = xi + i + 0.15 + 0.7 * dabHash(gx, gy, seed);
        const cy = yi + j + 0.15 + 0.7 * dabHash(gx, gy, seed + 51);
        const dd = Math.hypot(cx - px, cy - py);
        if (dd < f1) { f2 = f1; f1 = dd; ra = dabHash(gx, gy, seed + 7); rb = dabHash(gx, gy, seed + 19); }
        else if (dd < f2) f2 = dd;
      }
    return [ra, rb, Math.min(1, (f2 - f1) * 3.2)];
  };
  // a long dab is a lozenge: its rows are laid like bricks, each half a cell along from the last, and a step across
  // the rows counts for less than half a step along one, so a cell is bounded by the four cells of the rows either
  // side of it and ends in a point. A patch laid from such dabs tapers into the next; it has no square corner
  const lanceAt = (u: number, v: number, nu: number, nv: number, seed: number): [number, number, number] => {
    const px = u * nu;
    const py = v * nv;
    const yi = Math.floor(py);
    let f1 = 9, f2 = 9, ra = 0, rb = 0;
    for (let j = -2; j <= 2; j++) {
      const gy = (((yi + j) % nv) + nv) % nv;
      const off = (gy % 2) * 0.5;
      const xi = Math.floor(px - off);
      for (let i = -1; i <= 1; i++) {
        const gx = (((xi + i) % nu) + nu) % nu;
        const cx = xi + i + off + 0.5 + (dabHash(gx, gy, seed) - 0.5) * 0.44;
        const cy = yi + j + 0.5 + (dabHash(gx, gy, seed + 51) - 0.5) * 0.6;
        const dd = Math.hypot(cx - px, (cy - py) * 0.42);
        if (dd < f1) { f2 = f1; f1 = dd; ra = dabHash(gx, gy, seed + 7); rb = dabHash(gx, gy, seed + 19); }
        else if (dd < f2) f2 = dd;
      }
    }
    return [ra, rb, Math.min(1, (f2 - f1) * 4.9)];
  };
  // smooth noise that repeats with the tile: what bends a dab's sides
  const wob = (u: number, v: number, period: number, seed: number): number => {
    const x = u * period, y = v * period;
    const xi = Math.floor(x), yi = Math.floor(y);
    const fx = x - xi, fy = y - yi;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const h = (a: number, b: number): number => dabHash(((a % period) + period) % period, ((b % period) + period) % period, seed);
    return (h(xi, yi) * (1 - sx) + h(xi + 1, yi) * sx) * (1 - sy) + (h(xi, yi + 1) * (1 - sx) + h(xi + 1, yi + 1) * sx) * sy;
  };
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      // a dab's sides wander: the place is bent a little before the cells are looked up
      const u0 = (i + 0.5) / size;
      const v0 = (j + 0.5) / size;
      // (the third wander of each is at the dab's own size: a side bows in and out along its length, and an end
      // is uneven, so a patch laid from dabs has no ruled side)
      const bu = (wob(u0, v0, 6, 21) - 0.5) * 0.05 + (wob(u0, v0, 19, 22) - 0.5) * 0.014 + (wob(u0, v0, 37, 25) - 0.5) * 0.026;
      const bv = (wob(u0, v0, 9, 23) - 0.5) * 0.022 + (wob(u0, v0, 27, 24) - 0.5) * 0.008 + (wob(u0, v0, 45, 26) - 0.5) * 0.02;
      const [ra, rb, edge] = lanceAt(u0 + bu, v0 + bv, DAB_U, DAB_V * 2, 3);
      const [rc] = cellAt(u0 + bv, v0 + bu, DAB_R, DAB_R, 11);
      const o = (j * size + i) * 4;
      d[o] = ra * 255;
      d[o + 1] = rb * 255;
      d[o + 2] = edge * 255;
      d[o + 3] = rc * 255;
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
const DAB_U = 8;
const DAB_V = 24;
const DAB_R = 18;


/** How the land's materials are told apart (materials.ts PaintOpts.hand). */
export type HandKind = 'leaf' | 'rock' | 'belt';

// ---------------------------------------------------------------- fragment helpers (first in GLSL_LIGHT)

const P_STEPS = /* glsl */ `
#define HQ(thr, v) hBlend(thr, v)
// A lit shape and a shade shape; the turn between them is a step, moved by the jitter its vertices carry.
float hLit(float t, float thr) { return hAa(thr, t - hJit * 0.09); }
// weather is the one soft edge; a cast shadow is cut clean
float hSoft(float v) { return v; }
// (cut at 0.7 lit, not half: light through a crown is leaf dabs, and half would lose them; on the ground the cut
// moves with the dab it falls on, so a shadow's edge is laid in strokes and is not a ruled line)
float hCast(float v) { return hAa(0.7 + hJit * 0.3, v); }
// The dab under a place on a surface (makeDabTexture). p: the place in the surface's plane, metres; dir: the way the
// dab's long side lies; w: a stroke's width here. Sizes double. Each size is laid at its own offset, so the coarse
// dabs of one distance are the fine dabs of the next and nothing moves at the line between them; inside it each
// coarse dab takes its fine ones in at a distance of its own.
uniform sampler2D uDabTex;
uniform sampler2D uTreeShadeTex;
uniform float uFarShade;
vec4 hDabAt(vec2 p, vec2 dir, float w) {
  float L = log2(max(w, 0.002) * 48.0);
  float a = floor(L);
  float f = L - a;
  float tile = exp2(a) * 0.5;
  vec2 q = vec2(dot(p, dir), dot(p, vec2(-dir.y, dir.x)));
  vec2 gx = dFdx(q);
  vec2 gy = dFdy(q);
  vec2 oA = fract(vec2(a * 0.37, a * 0.71));
  vec2 oB = fract(vec2((a + 1.0) * 0.37, (a + 1.0) * 0.71));
  vec4 A = textureGrad(uDabTex, q / tile + oA, gx / tile, gy / tile);
  vec4 B = textureGrad(uDabTex, q / (tile * 2.0) + oB, gx / (tile * 2.0), gy / (tile * 2.0));
  return f > 0.2 + 0.6 * B.g ? B : A;
}
`;

/** Fragment only (it uses derivatives): goes first in GLSL_LIGHT. */
export const HAND_FRAG = on(/* glsl */ `
float hJit = 0.0;        // the jitter on this fragment's light step, -0.5..0.5 (its vertices' and its dab's)
float hDist = 0.0;       // metres from the lens
float hW = 0.1;          // the finest mark's width here, metres (distance / 150)
float hLitK = 1.0;       // 0: a far stand of trees is one dark belt
vec3 hHaze = vec3(0.0);  // where the air is read: the fragment, or a tree's foot
vec4 hDab = vec4(0.5, 0.5, 1.0, 0.5);  // the dab this fragment lies in (hDabAt)
float hDabW = 0.1;       // a stroke's width here, metres
const vec2 H_COMB = vec2(0.8, 0.6);     // the way the ground's dabs lie, along the prevailing wind
float hAa(float thr, float v) { float w = max(fwidth(v), 1e-5) * 0.75; return smoothstep(thr - w, thr + w, v); }
// Where two grounds or two values meet they blend over a little of the value's own range: the land is lit ground,
// not flat shapes of paint with cut edges (Jake's ruling on the look: stylized realism, never a painting)
float hBlend(float thr, float v) { float w = max(fwidth(v) * 0.75, 0.09); return smoothstep(thr - w, thr + w, v); }
// paint noise no finer than the mark: read at the level whose texel is the mark's width
vec4 hNu(vec2 uv, float k) { return textureLod(uNoiseTex, uv, max(log2(hW * k * 256.0), 0.0)); }
vec4 hN(vec2 p, float k) { return hNu(p * k, k); }
vec3 hHazeAt(vec3 wp) {
#ifdef HAND_LAND
  return hHaze;
#else
  return wp;
#endif
}
${P_STEPS}
`);

/** After the Paint struct, before paintLight: the land's light under a hand. */
export const HAND_LIGHT_FN = on(/* glsl */ `
#ifdef HAND_LAND
// Gouache is flat and matte: a lit value and a shade value, no rim, no sheen, no gloss. The shade side is one colour
// whichever way it faces, so it takes the colour of its own cast shadow and the edge between them is lost.
vec3 handPaintLight(Paint s, vec3 wp) {
  float t = dot(s.N, uSunDir) * 0.5 + 0.5;
  // (V1's turn is centred near 0.56; soft things, grass and leaves, turn later, as its wrap did)
  float lit = hLit(t, mix(0.565, 0.47, s.wrap)) * s.shadow * hLitK;
  vec3 amb = mix(uAmbGround, uAmbSky, 0.85) * mix(0.55, 1.0, s.ao);
  // the fill on leaves and grass greyed by half: violet light on green is black (HAND.md, the graphics bible 2.10)
  // (green things only: bark and timber keep the sky's own fill, so a trunk's shade side is cool beside its lit one)
  amb = mix(amb, vec3(luma(amb)), 0.5 * step(0.3, s.wrap) * step(s.albedo.r, s.albedo.g));
  vec3 col = s.albedo * (amb + uSunColor * lit);
  col += s.albedo * fireLight(wp, s.N, s.wrap);
  col += s.albedo * vec3(0.75, 0.82, 1.0) * uWeather.y * 2.2;
  return col;
}
#endif
`);

/** First line of paintLight's body. */
export const HAND_LIGHT_CALL = on(/* glsl */ `
#ifdef HAND_LAND
  return handPaintLight(s, wp);
#endif
`);

/** The haze's place at the end of a paint fragment: the fragment itself without a hand. */
export const HAND_HAZE_AT = HAND ? 'hHazeAt(vWorld)' : 'vWorld';



// ---------------------------------------------------------------- the ground (moved: src/world/ground-paint.ts)


/** The pressed grass, as the grass's vertex shader and the ground's fragment read it. */
export const PRESS_GLSL = /* glsl */ `
uniform sampler2D uPressTex;
uniform vec4 uPress;
// xy: the way the thing that pressed the grass here was going; z: how far it is pressed, 0..1
vec3 pressAt(vec2 xz) {
  vec4 pr = texture2D(uPressTex, xz * uPress.z);
  vec2 off = abs(xz - uPress.xy);
  float k = pr.b * (1.0 - smoothstep(uPress.w - 4.0, uPress.w, max(off.x, off.y)));
  return vec3(pr.rg * 2.0 - 1.0, k * k * (3.0 - 2.0 * k));
}
`;

// ---------------------------------------------------------------- water (water.ts)

/**
 * The river, the lake, the tarn and the stream under the hand, in the water's fragment after the fall's own part
 * (HAND.md, "Water"): three flat values (jade in the channel, the bar's own colour seen through the shallows, the
 * low sky where the water is seen at a grazing angle), a crisp waterline, and glints as accents: few, toward the
 * sun, riding the flow, bunched where the bed breaks the surface. No field of white strokes. The edge between two
 * values is moved by the dab it falls on, and the dabs lie along the flow and travel with it.
 * It reads: xz, depth, flow, t, V, dist (src/world/water.ts).
 */
export const HAND_WATER = on(/* glsl */ `
  {
    hDist = dist;
    hW = dist / 150.0;
    float still = uMode > 0.5 ? 0.0 : 1.0;
    // a stroke on the water: a fortieth of its distance on the screen, so longer where the water runs edge-on
    float wS = dist / 40.0 / sqrt(max(V.y, 0.06));
    // two layers of dabs ride the flow at their own paces, so the water is never one sheet sliding. The place each
    // is read at is bent by a slow noise that rides the flow too, so a stroke's sides curve and no two are one shape
    // (a stream's strokes are laid in its own run, metres along it and across it: its way turns, and the world's
    // coordinates turned with it would shear every stroke; the river's are laid in the world)
    bool run = uMode > 0.5;
    vec2 wp = run ? vec2(vAlong, vAcross) : xz;
    vec2 wd = run ? vec2(1.0, 0.0) : flow;
    vec2 drift = wd * t;
    vec2 bendW = (texture2D(uNoiseTex, (wp - drift * 0.3) * 0.043).rg - 0.5) * 2.6 + (texture2D(uNoiseTex, (wp - drift * 0.6) * 0.19 + 0.31).gb - 0.5) * 0.7;
    vec4 da = hDabAt(wp - drift * 0.5 + bendW, wd, wS);
    vec4 db = hDabAt(wp - drift * 0.85 + bendW * 0.8 + vec2(31.7, 17.3), wd, wS * 0.6);
    float sh = cloudShadow(vWorld);
    vec3 lightCol = uAmbSky * 0.85 + uSunColor * 0.5 * sh * saturate(uSunDir.y * 2.0 + 0.2);
    // the channel: jade, each dab its dark, its middle or its light
    float tone = step(0.7, da.r) - step(da.r, 0.26);
    // (and the bed's depth: where the channel is deep the water is its deep colour, a darker thread down the reach)
    float deepK = still > 0.5 ? HQ(0.62, depth + (da.g - 0.5) * 0.22) : 0.0;
    vec3 col = mix(uShallow, uDeep, mix(0.66, 1.0, deepK)) * (1.0 - deepK * 0.14) * (1.0 + tone * 0.06) * lightCol;
    float alpha = 0.94;
    // the shallows: the bar's own colour, seen through. Where they end wanders with the bed and a little with the dab
    float wander = texture2D(uNoiseTex, xz * 0.11 + 0.7).b - 0.5;
    // (the bed's depth is read a little wide for it, so the shallows' edge rounds the bed's facets and is not
    // their corners; the shallows are one reach along a bar's flank and round its point)
    float depthS = depth;
    if (still > 0.5) depthS = vWorld.y - 0.25 * (terrainHeight(xz + vec2(1.2, 0.0)) + terrainHeight(xz - vec2(1.2, 0.0)) + terrainHeight(xz + vec2(0.0, 1.2)) + terrainHeight(xz - vec2(0.0, 1.2)));
    float chan = still > 0.5 ? HQ(0.13, depthS - wander * 0.06 - (da.g - 0.5) * 0.04) : 1.0;
    col = mix(uShallow * lightCol, col, chan);
    // (the shallows are a value of their own, not a glass over the bar: its stones do not show through them)
    alpha = mix(0.88, alpha, chan);
    // the low sky, where the water is seen at a grazing angle; nearer, a few strokes of it ride the flow. A stroke
    // of sky is set in from its dab's sides, so it is a lens of light on the jade and never a tile
    float fres = pow(1.0 - saturate(V.y), 4.0);
    float inset = 1.0 - smoothstep(0.0, 0.5, db.b);
    float sky = HQ(0.56, fres + (db.g - 0.5) * 0.5 + step(0.9, db.r) * 0.1 * saturate(uSpeed) - inset * 0.3 * (1.0 - fres));
    vec3 skyCol = mix(uFogColor, uAmbSky * 1.6, saturate(V.y * 1.4));
    col = mix(col, mix(col, skyCol, 0.72), sky);
    alpha = mix(alpha, 0.94, sky * 0.85);
    // a stream: fast water carries strokes of white. Where its bed drops it is a fall: a pale sheet from the lip
    // down, white strands on it that run the way it falls, and an apron of white water spread at its foot
    if (uMode > 0.5) {
      vec3 white = vec3(0.96, 0.98, 1.0) * (uAmbSky * 0.9 + uSunColor * 0.6 * sh);
      float rope = HQ(0.66, da.g * 0.7 + db.r * 0.3 - (1.0 - smoothstep(0.0, 0.5, da.b)) * 0.2) * saturate(uSpeed - 0.4);
      col = mix(col, white, rope);
      float bedHere = terrainHeight(xz);
      float drop = smoothstep(0.13, 0.3, (terrainHeight(xz - flow * 1.6) - terrainHeight(xz + flow * 1.6)) / 3.2);
      // (a fall faces the lens: its strands are sized by its distance alone, not stretched as flat water's are)
      vec4 dsA = hDabAt(vec2(vAlong - uTime * 4.0, vAcross * 3.4), vec2(1.0, 0.0), max(dist / 70.0, 0.1));
      float strand = HQ(0.5, dsA.g + (dsA.r - 0.5) * 0.3);
      col = mix(col, mix(hex(128., 184., 222.) * lightCol, white, strand), drop);
      float apron = smoothstep(0.14, 0.34, (terrainHeight(xz - flow * 3.2) - bedHere) / 3.2) * (1.0 - drop);
      vec4 dap = hDabAt(wp - drift * 0.5, wd, max(dist / 110.0, 0.08));
      col = mix(col, white, HQ(0.78 - apron * 0.55, dap.g * 0.6 + dap.r * 0.4) * step(0.02, apron));
      alpha = mix(alpha, 0.97, max(drop, apron));
    }
    // glints are accents: few, toward the sun, riding the flow, and in bunches where the bed breaks the surface.
    // Never an even scatter
    {
      vec4 dg = hDabAt(wp - drift * 0.7 + bendW * 0.5 + vec2(7.3, 51.9), wd, dist / 115.0);
      float sunSide = smoothstep(0.0, 0.85, dot(-normalize(V.xz + vec2(1e-4)), normalize(uSunDir.xz + vec2(1e-4))));
      float riffle = still * (1.0 - smoothstep(0.05, 0.2, depth));
      // (the middle of a run is one surface: its broken strokes are at the bars' edges, where the bed lifts it)
      float few = 0.2 * riffle * (0.25 + 0.75 * sunSide);
      float wink = step(0.3, fract(floor(dg.a * 255.0 + 0.5) * 0.618 + uTime * 0.8));
      float gl = step(1.0 - few, dg.a) * wink * step(0.4, sh) * step(0.05, uSunDir.y);
      col = mix(col, vec3(1.0, 0.97, 0.88) * (uAmbSky * 0.9 + uSunColor * 0.95), gl);
      alpha = max(alpha, gl);
    }
    // a crisp waterline: one pale line where the water meets the bar
    if (still > 0.5) {
      float fw = max(fwidth(depth), 1e-4);
      float line = 1.0 - smoothstep(fw * 0.9, fw * 1.9, depth);
      col = mix(col, vec3(0.9, 0.95, 1.0) * (uAmbSky * 0.9 + uSunColor * 0.5 * sh), line * 0.8);
      alpha = max(alpha, line * 0.8);
    }
    col += vec3(0.75, 0.82, 1.0) * uWeather.y * 0.8;
    gl_FragColor = vec4(applyHaze(col, vWorld), alpha);
    return;
  }
`);

// ---------------------------------------------------------------- trees and rocks (materials.ts)

export const HAND_PAINT_VERT_PARS = on(/* glsl */ `
#ifdef HAND_LAND
      varying float vHJit;
      varying vec3 vHOrigin;
      varying float vHSize;
#endif
`);

export const HAND_PAINT_VERT = on(/* glsl */ `
#ifdef HAND_LAND
        vHJit = hash12(position.xz * 91.7 + position.y * 37.3 + origin.xz * 0.37) - 0.5;
        vHOrigin = origin;
        vHSize = length(m[1].xyz);
#endif
`);

export const HAND_PAINT_FRAG_PARS = HAND_PAINT_VERT_PARS;

/** Before paintLight in the paint fragment: `sh` is the cast and cloud shadow, `s` the Paint. */
export const HAND_PAINT_FRAG = on(/* glsl */ `
#ifdef HAND_LAND
        {
          hDist = length(vWorld - uCamPos);
          hJit = vHJit;
          // haze in steps: a tree is one cut shape in the air, read at its own middle
          hHaze = vec3(vHOrigin.x, vHOrigin.y + vHSize * 0.5, vHOrigin.z);
          float hc = cloudShadow(vWorld);
          s.shadow = hCast(sh / max(hc, 0.02)) * hc;
#ifdef HAND_BELT
          // past 300 m firs are one belt, the land's darkest value
          hLitK = step(length(vHOrigin - uCamPos), 300.0);
#endif
        }
#endif
#ifdef SKINNED
        // a body under three strokes across (50 px on the phone) is one cut shape with no interior
        if (length(vWorld - uCamPos) > 23.0) {
          s.N = uSunDir;
          s.shadow = cloudShadow(vWorld);
          s.sheen = 0.0;
          s.gloss = 0.0;
        }
#endif
`);

/** In the beasts' fragment before paintLight: a far body is its coat in one value and its tack as the accent. */
export const HAND_QUAD_FRAG = HAND
  ? /* glsl */ `
  // a body under three strokes across (three fortieths of its distance; 50 px on the phone) is one cut shape with
  // one accent and no interior. A horse is about two hip heights long.
  if (length(vWorld - uCamPos) > uBodyY * 26.6) {
    s.albedo = mix(vCoat.rgb, tack, isTack) * vData.x;
    N = uSunDir;
    s.N = N;
    s.shadow = cloudShadow(vWorld);
    s.ao = 1.0;
    s.sheen = 0.0;
    s.gloss = 0.0;
  }
`
  : '';

// ---------------------------------------------------------------- grass (grass.ts)

/**
 * How far the ground counts as under blades (the grass's own rings are grass.ts's, on the light since the grass pass):
 * the ground darkens under them to this range and runs its own swaths past it. Null on the plain look.
 */
export function handGrass(): { range: number } | null {
  if (!HAND) return null;
  return { range: 60 };
}
