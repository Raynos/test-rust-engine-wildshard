// Leaves as painted clumps (V3 plan 5.1 item 3; bible §6.11). A crown was a heap of smooth lumps with triangles
// stuck on: from any distance, a green cauliflower. Here a mass of foliage is a dark core with leaf cards over
// it. A card is a small drawing of a spray of leaves, cut out by its own alpha, that always faces the lens and
// takes the light of the mass it grows on, not its own: so the crown is lit as one bold round form in two or
// three tones, and only its edge and the break between the tones are leaves.
//
// - The drawings are made here at load, as distance fields (one byte tone, one byte edge), so a leaf's edge
//   stays a clean curve when a card fills the screen and there is no file to fetch.
// - A card's four corners share one position, the card's middle; `aLeaf` holds each corner's reach in the
//   lens's plane and its place in the atlas. A strip (a palm's frond) is ordinary geometry with atlas places
//   and no reach. `aLeaf.z` under 0 is neither: a trunk, a core.
// - Cards on the far side of a crown are folded away in the vertex shader: they would only be overdraw.
// - The sun's shadow pass cuts the same leaves (leafDepthMaterial), so what falls on the ground under a tree
//   is dapple, and it sways as the tree does.

import * as THREE from 'three';
import { LOOK_NEW, windGlsl } from './look.ts';
import { U } from './toon.ts';

/** atlas cells: a spray of broad leaves, a spray of small ones, half a palm frond, a spray of long jungle leaves */
export const LEAF_CELL = { broad: 0, small: 1, frond: 2, jungle: 3 } as const;
export type LeafCell = keyof typeof LEAF_CELL;
const CELL = 256;
/** how far the edge field runs, in cell halves: 0.5 of the byte's range each side of the edge */
const SPREAD = 0.09;

/** One leaf in a cell: root and direction in cell halves (-1..1), its length and half width, its tone. */
interface Leaf { x: number; y: number; a: number; L: number; W: number; tone: number; curl: number }

const hash = (i: number, s: number): number => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };

/** rings of leaves pointing out from the middle: outer ones first, so the inner ones lie over them */
function spray(rings: [n: number, r: number, L: number, W: number, tone: number][], seed: number): Leaf[] {
  const out: Leaf[] = [];
  rings.forEach(([n, r, L, W, tone], k) => {
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5 * (k % 2)) / n) * Math.PI * 2 + (hash(i + k * 17, seed) - 0.5) * (4.2 / n);
      const rr = r * (0.75 + 0.5 * hash(i + k * 31, seed + 1)), len = L * (0.8 + 0.4 * hash(i + k * 13, seed + 2));
      out.push({ x: Math.cos(a) * rr, y: Math.sin(a) * rr, a: a + (hash(i + k * 7, seed + 3) - 0.5) * 0.9, L: Math.min(len, 0.96 - rr), W: W * (0.85 + 0.3 * hash(i + k * 5, seed + 4)), tone: tone + (hash(i + k * 11, seed + 5) - 0.5) * 0.16, curl: (hash(i + k * 3, seed + 6) - 0.5) * 0.5 });
    }
  });
  return out;
}

/** the atlas's bytes: two cells by two, tone and edge a texel. Pure: no DOM (tests read it). */
export function leafAtlasData(N = CELL): Uint8Array {
  const out = new Uint8Array(N * 2 * N * 2 * 2);
  const cells: (Leaf[] | null)[] = [
    spray([[11, 0.5, 0.46, 0.15, 0.7], [8, 0.3, 0.46, 0.15, 0.86], [5, 0.08, 0.42, 0.14, 1.0]], 3),
    spray([[16, 0.62, 0.32, 0.105, 0.7], [13, 0.42, 0.32, 0.105, 0.82], [9, 0.22, 0.3, 0.1, 0.94], [5, 0.05, 0.28, 0.095, 1.02]], 9),
    null,
    spray([[9, 0.3, 0.68, 0.13, 0.68], [7, 0.16, 0.66, 0.13, 0.84], [4, 0.04, 0.56, 0.12, 1.0]], 21),
  ];
  cells.forEach((leaves, ci) => {
    const ox = (ci % 2) * N, oy = Math.floor(ci / 2) * N;
    const tone = new Float32Array(N * N).fill(0.62), edge = new Float32Array(N * N).fill(-1);
    const put = (i: number, j: number, d: number, t: number): void => {
      const o = j * N + i;
      // (over what lies under it a leaf has a thin dark margin, so leaves of one tone still part)
      if (d > 0) tone[o] = t * (0.72 + 0.28 * Math.min(1, d / 0.022));
      else if (edge[o] < 0 && d > edge[o]) tone[o] = t * 0.72;
      if (d > edge[o]) edge[o] = d;
    };
    if (leaves) {
      for (const l of leaves) {
        const c = Math.cos(l.a), s = Math.sin(l.a), R = l.L + SPREAD * 2;
        const i0 = Math.max(0, Math.floor(((l.x - R) * 0.5 + 0.5) * N)), i1 = Math.min(N - 1, Math.ceil(((l.x + R) * 0.5 + 0.5) * N));
        const j0 = Math.max(0, Math.floor(((l.y - R) * 0.5 + 0.5) * N)), j1 = Math.min(N - 1, Math.ceil(((l.y + R) * 0.5 + 0.5) * N));
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const px = ((i + 0.5) / N) * 2 - 1 - l.x, py = ((j + 0.5) / N) * 2 - 1 - l.y;
          const u = (px * c + py * s) / l.L, v = -px * s + py * c - l.curl * l.L * u * u * 0.5;
          const t = Math.min(1, Math.max(0, u));
          const w = l.W * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.72)), 0.85);
          const past = u < 0 ? -u * l.L : u > 1 ? (u - 1) * l.L : 0;
          const d = past > 0 ? -Math.hypot(past, v) : (w - Math.abs(v)) * 0.85;
          if (d < -SPREAD * 1.5) continue;
          // a leaf is two-tone about its rib, dark at its root and light at its tip
          put(i, j, d, l.tone * (0.74 + 0.3 * t) * (v > 0 ? 1.08 : 0.94));
        }
      }
    } else {
      // half a frond: x runs along the rib (root to tip), y from the rib out. Leaflets rake toward the tip, close at
      // the rib and apart at their ends
      const n = 13;
      for (let k = n; k >= -4; k--) {
        const x0 = (k + 0.5) / n, len = 0.93 - 0.12 * hash(k + 9, 41), rake = 0.24 + 0.05 * hash(k + 9, 42), tn = 0.84 + 0.22 * hash(k + 9, 43);
        for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
          const y = (j + 0.5) / N, t = y / len, x = (i + 0.5) / N - x0 - rake * Math.pow(Math.min(t, 1.2), 1.3) * len;
          if (Math.abs(x) > 0.12) continue;
          const w = (0.56 / n) * (t < 0.12 ? 1 : Math.pow(Math.max(0, 1 - (t - 0.12) / 0.88), 0.8));
          const d = t > 1 ? -(t - 1) * len * 2 - Math.abs(x) : (w - Math.abs(x)) * 1.8;
          if (d < -SPREAD * 1.5) continue;
          put(i, j, d, tn * (0.7 + 0.36 * t) * (x > 0 ? 1.07 : 0.94));
        }
      }
      // the rib itself, pale
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const d = 0.055 - (j + 0.5) / N; if (d > 0) { tone[j * N + i] = 1.12; edge[j * N + i] = Math.max(edge[j * N + i], d * 2); } }
    }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const o = ((oy + j) * N * 2 + ox + i) * 2, k = j * N + i;
      // (a cell's rim is open, or its neighbour's leaves would come in with the smaller mips; a frond runs to its ends)
      const m = leaves ? Math.min(i, j, N - 1 - i, N - 1 - j) / N : 1;
      out[o] = Math.round(Math.min(1, Math.max(0, tone[k] / 1.25)) * 255);
      out[o + 1] = Math.round(Math.min(1, Math.max(0, 0.5 + Math.min(edge[k], m * 4 - 0.06) / (SPREAD * 2))) * 255);
    }
  });
  return out;
}

let tex: THREE.DataTexture | null = null;
export function leafTex(): THREE.DataTexture {
  if (tex) return tex;
  tex = new THREE.DataTexture(leafAtlasData(), CELL * 2, CELL * 2, THREE.RGFormat, THREE.UnsignedByteType);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}
export const LEAF_U = { get uLeafTex() { return { value: leafTex() }; } };

/** where a place in a cell (0..1) is in the atlas, held a texel inside it */
export function leafUv(cell: LeafCell, u: number, v: number): [number, number] {
  const c = LEAF_CELL[cell], e = 1.5 / CELL;
  return [((c % 2) + Math.min(1 - e, Math.max(e, u))) * 0.5, (Math.floor(c / 2) + Math.min(1 - e, Math.max(e, v))) * 0.5];
}

const VERT_PARS = /* glsl */ `
attribute vec4 aLeaf;
varying vec2 vLeaf;
vec3 leafMid;
`;
/** after the wind has moved the card's middle: spread it in the lens's plane. `cull`: fold away what is behind its crown */
const spread = (cull: boolean): string => /* glsl */ `
        vLeaf = aLeaf.zw;
        leafMid = transformed;
        if (dot(aLeaf.xy, aLeaf.xy) > 0.0) {
          mat3 lm = mat3(1.0);
          #ifdef USE_INSTANCING
            lm = mat3(instanceMatrix);
          #endif
          float ls2 = dot(lm[1], lm[1]);
          // (each card rocks a little on its middle, on its own beat)
          float lr = 0.09 * sin(uTime * 1.9 + position.x * 5.0 + position.z * 3.7 + position.y * 2.9);
          vec2 lo = aLeaf.xy + vec2(-aLeaf.y, aLeaf.x) * lr;
          ${cull ? /* glsl */ `lo *= smoothstep(-0.62, -0.2, vNormal.z);
          // what hangs right before the lens folds away: a leaf there is a green wall
          vec4 lv = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            lv = instanceMatrix * lv;
          #endif
          lo *= smoothstep(1.0, 2.6, length((modelViewMatrix * lv).xyz));
          // a card's own corners lean out from its middle, so the light rolls over it a little
          vNormal = normalize(vNormal + vec3(aLeaf.xy, 0.0) * (0.3 / max(length(aLeaf.xy), 1e-3)));` : ''}
          vec3 lw = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * lo.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * lo.y;
          transformed += (lw * lm) / sqrt(ls2);
        }`;

/** Splice leaf cards into a toon material whose geometry carries `aLeaf`. */
export function withLeafCards<M extends THREE.Material>(m: M): M {
  if (!LOOK_NEW) return m; // the old look's plants carry no aLeaf
  const base = m.onBeforeCompile.bind(m), key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `${key()}:cards`;
  m.onBeforeCompile = (sh, r) => {
    base(sh, r);
    sh.uniforms.uLeafTex = LEAF_U.uLeafTex;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
      .replace('#include <project_vertex>', `${spread(true)}\n#include <project_vertex>`)
      // a card takes the sun's shadow at its middle, whole: lit or not, as a painter's dab, never cut across
      .replace('#include <worldpos_vertex>', 'if (dot(aLeaf.xy, aLeaf.xy) > 0.0) transformed = leafMid + normal * 0.45;\n#include <worldpos_vertex>');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uLeafTex;\nvarying vec2 vLeaf;')
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
      // a leaf at the lens itself is a green wall: none is drawn nearer than an arm's length
      if (gl_FragCoord.w > 0.72) discard;
      if (vLeaf.x >= 0.0) {
        vec2 lt = texture2D(uLeafTex, vLeaf).rg;
        if (lt.g < 0.5) discard;
        diffuseColor.rgb *= lt.r * 1.25;
      }`);
  };
  return m;
}

/** The sun's depth pass for a leafy material: the same cut and the same wind, so its shadow is leaves. */
export function leafDepthMaterial(wind: number): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  m.customProgramCacheKey = () => `leafdepth:${wind}`;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime;
    sh.uniforms.uLeafTex = LEAF_U.uLeafTex;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uTime;\n${VERT_PARS}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${windGlsl(wind, false, false)}\n${spread(false)}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uLeafTex;\nvarying vec2 vLeaf;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n  if (vLeaf.x >= 0.0 && texture2D(uLeafTex, vLeaf).g < 0.5) discard;');
  };
  return m;
}

/** a plant with no leaf cut, drawn by a leafy material: say so on every vertex (an attribute left out reads as 0, a place in the atlas) */
export function tagNoLeaf(g: THREE.BufferGeometry): void {
  if (g.getAttribute('aLeaf')) return;
  const n = g.getAttribute('position').count, a = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) a[i * 4 + 2] = -1;
  g.setAttribute('aLeaf', new THREE.BufferAttribute(a, 4));
}
