// Bushes and the low cover under the trees (docs/REMASTER-ZONE.md, thing 2).
//
// Four pieces built in Blender by script (tools/bushes/blender/bushes.py, public/bushes/bushes.bin): a creeping
// juniper (the archa of the Tian Shan's rocky slopes), a broadleaf shrub (rose, honeysuckle, spiraea at the forest's
// edge and by the water), and for the wood's floor a fern and a rosette of round leaves. Every leaf is a card whose
// outline is cut here from its uv: there is no texture.
//
// They are placed once, by the zone's own maps: juniper where rock breaks through the turf and on the steep alpine
// slopes, shrubs at the forest's edge and along wet ground, ferns and leaves thick under the spruce. Each frame the
// ones near enough and in view are written into one instanced draw a piece and a level: the near build close by, the
// lite one farther and everywhere on the phone (cut detail by tier, never the thing), each shrinking away at the end
// of its reach. The juniper and the shrub cast shadows.

import { fetch } from '../../cuts/files.ts';
import * as THREE from 'three';
import { GLSL_COMMON, GLSL_LIGHT, GLSL_SHADOW, globalUniforms } from '../gfx/globals.ts';
import { hash2 } from '../core/math.ts';
import type { Engine } from '../../cuts/types.ts';
import { newSurface } from './layout.ts';
import type { Zone } from './layout.ts';
import { unpacked } from '../core/packed.ts';

export const BUSH_PIECES = ['juniper', 'shrub', 'fern', 'herb'] as const;
export type BushPiece = (typeof BUSH_PIECES)[number];
type Level = 'near' | 'lite';

interface Part {
  verts: number;
  pos: Float32Array;
  nor: Float32Array;
  uv: Float32Array;
  col: Uint8Array;
  idx: Uint32Array;
}
type BushKit = Record<Level, Record<string, Part>>;
interface Head { name: string; level: Level; verts: number; tris: number; pos: number; nor: number; uv: number; col: number; idx: number }

let kit: BushKit | null = null;
let loading: Promise<BushKit | null> | null = null;

export function parseBushes(buf: ArrayBuffer): BushKit {
  const hl = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))) as { pieces: Head[] };
  const base = 4 + hl;
  const out = { near: {}, lite: {} } as BushKit;
  for (const h of head.pieces) {
    out[h.level][h.name] = {
      verts: h.verts,
      pos: new Float32Array(buf.slice(base + h.pos, base + h.pos + h.verts * 12)),
      nor: new Float32Array(buf.slice(base + h.nor, base + h.nor + h.verts * 12)),
      uv: new Float32Array(buf.slice(base + h.uv, base + h.uv + h.verts * 8)),
      col: new Uint8Array(buf.slice(base + h.col, base + h.col + h.verts * 4)),
      idx: new Uint32Array(buf.slice(base + h.idx, base + h.idx + h.tris * 12)),
    };
  }
  return out;
}

/** Fetch the bushes (public/bushes/bushes.bin) before the world is built. Without it there are no bushes. */
export function loadBushKit(): Promise<BushKit | null> {
  loading ??= Promise.resolve()
    .then(() => fetch(`${'/'}bushes/bushes.bin`))
    .then(async (res) => (res.ok ? parseBushes(await unpacked(res)) : null))
    .catch(() => null)
    .then((k) => (kit = k));
  return loading;
}

// ---------------------------------------------------------------- the shader

/** The vertex shader: a piece set down, turned and sized, swaying in the wind by how free each part is. */
const VERT = /* glsl */ `
${GLSL_COMMON}
attribute vec4 aKit;   // sky, material, the card's number, sway
attribute vec4 aI;     // x, y, z, yaw
attribute vec4 aJ;     // size, tint, number, lean
varying vec3 vWorld;
varying vec3 vN;
varying vec2 vUv;
varying vec4 vKit;
varying vec2 vTint;
varying float vCanopy;
void main() {
  float c = cos(aI.w), s = sin(aI.w);
  vec3 p = position * aJ.x;
  p.xz = vec2(c * p.x + s * p.z, -s * p.x + c * p.z);
  vCanopy = aJ.w;
  vec3 n = vec3(c * normal.x + s * normal.z, normal.y, -s * normal.x + c * normal.z);
  // a whole bush leans a little down the slope it grows on (aJ.w), and its free parts sway: the wind's lean in a
  // gust, and a quick shiver of each card on its own
  float sway = aKit.w;
  float lv = windLevel(uWind.z);
  float g = windGust(aI.xz);
  vec3 w = aI.xyz + p;
  w.xz += uWind.xy * ((0.03 + 0.09 * g) * lv * sway * aJ.x);
  w.xz += vec2(sin(uTime * (1.9 + aKit.z * 2.3) + aKit.z * 31.0 + aI.x), cos(uTime * (1.6 + aKit.z * 1.7) + aKit.z * 17.0 + aI.z)) * (0.012 + 0.02 * g) * lv * sway * aJ.x;
  vWorld = w;
  vN = n;
  vUv = uv;
  vKit = vec4(aKit.x, floor(aKit.y * 255.0 + 0.5), aKit.z, sway);
  vTint = aJ.yz;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;

/** The cut of each kind of card, from its uv: 1 inside the leaf, 0 out (and where on it, for the colour). */
const SHAPE = /* glsl */ `
float ellipse(vec2 p, vec2 c, vec2 r, float a) {
  vec2 d = p - c;
  float cs = cos(a), sn = sin(a);
  d = vec2(cs * d.x + sn * d.y, -sn * d.x + cs * d.y) / r;
  return dot(d, d);
}
// x: inside (1) or not (0); y: a shade across the leaf (its midrib dark, its edge light)
vec2 leafCut(float m, vec2 uv, float rnd) {
  float x = uv.x - 0.5;
  float v = uv.y;
  if (m < 0.5) return vec2(1.0, 0.5);
  if (m < 1.5) {
    // a juniper's spray: a stem with shoots off it to either side, swept forward, each shoot a thin cord of scales
    // ending in a point, the shoots shorter toward the spray's tip
    float env = smoothstep(0.0, 0.18, v) * pow(1.0 - v, 0.6) * 0.5;
    float side = x < 0.0 ? 0.37 : 0.0;
    float ph = fract(v * 10.0 + side - abs(x) * 1.4 + rnd * 3.0);
    float shoot = step(abs(ph - 0.5), 0.26 * (1.0 - abs(x) / max(env, 0.01)) + 0.06) * step(abs(x), env);
    float stem = step(abs(x), 0.05 * (1.0 - v)) * step(v, 0.97);
    return vec2(max(shoot, stem), abs(x) / max(env, 0.01));
  }
  if (m < 2.5) {
    // a shrub's cluster: five leaves alternate up a twig and one ends it, each a pointed oval
    float k = 0.0;
    float sh = 0.0;
    for (int i = 0; i < 5; i++) {
      float fi = float(i);
      float side = mod(fi, 2.0) * 2.0 - 1.0;
      vec2 cc = vec2(0.5 + side * 0.2, 0.18 + fi * 0.15);
      float e = ellipse(uv, cc, vec2(0.25, 0.13), side * 0.6 + 0.3 * (rnd - 0.5));
      if (e < 1.0) { k = 1.0; sh = e; }
    }
    float e = ellipse(uv, vec2(0.5, 0.86), vec2(0.13, 0.15), 0.0);
    if (e < 1.0) { k = 1.0; sh = e; }
    k = max(k, step(abs(x), 0.018) * step(v, 0.8));
    return vec2(k, sh);
  }
  if (m < 3.5) {
    // a frond: a midrib and its leaflets, swept forward, longest a third of the way up and none at the foot
    float env = smoothstep(0.04, 0.3, v) * pow(1.0 - v, 0.7) * 0.5;
    float ph = fract(v * 15.0 - abs(x) * 1.6);
    float w = env * (1.0 - 0.75 * abs(ph * 2.0 - 1.0));
    return vec2(max(step(abs(x), w), step(abs(x), 0.016)), abs(x) / max(env, 0.01));
  }
  // a round leaf, scalloped, with a notch where its stalk meets it
  vec2 d = uv - 0.5;
  float r = length(d);
  float a = atan(d.x, -d.y);
  float edge = 0.43 + 0.035 * cos(a * 9.0);
  float notch = step(abs(a), 0.22) * step(r, 0.3);
  return vec2(step(r, edge) * (1.0 - notch), r / 0.45);
}
`;

const FRAG = /* glsl */ `
${GLSL_COMMON}
${GLSL_SHADOW}
${GLSL_LIGHT}
${SHAPE}
varying vec3 vWorld;
varying vec3 vN;
varying vec2 vUv;
varying vec4 vKit;
varying vec2 vTint;
varying float vCanopy;
void main() {
  float m = vKit.y;
  vec2 cut = leafCut(m, vUv, vKit.z);
  if (cut.x < 0.5) discard;
  float tint = vTint.x;
  float rnd = vKit.z;
  // the colour of each kind, a bush its own shade of it, each card its own a little
  vec3 alb;
  float thin = 0.6;
  float rough = 0.55;
  if (m < 0.5) {
    alb = mix(hex(68., 54., 42.), hex(98., 82., 64.), rnd);
    thin = 0.0;
    rough = 0.85;
  } else if (m < 1.5) {
    // juniper: dark blue-green, its growing tips lighter, the odd blue-black berry
    alb = mix(hex(42., 70., 46.), hex(70., 98., 60.), rnd * 0.6 + tint * 0.4);
    alb = mix(alb, alb * vec3(1.3, 1.35, 1.1), smoothstep(0.55, 1.0, vUv.y) * step(0.5, fract(rnd * 7.0)));
    alb = mix(alb, hex(52., 60., 88.), step(0.97, hash12(floor(vUv * vec2(6.0, 14.0)) + rnd * 13.0)) * step(cut.y, 0.7));
    thin = 0.35;
  } else if (m < 2.5) {
    // a shrub's leaves: a fresh green, some bushes warmer (a rose's), some bluer (a honeysuckle's)
    alb = mix(hex(64., 104., 44.), hex(96., 128., 52.), rnd);
    alb *= mix(vec3(1.08, 0.96, 0.82), vec3(0.9, 1.0, 1.06), tint);
    alb *= 0.85 + 0.2 * cut.y;
  } else if (m < 3.5) {
    // a fern: a deep fresh green, its midrib paler
    alb = mix(hex(48., 90., 34.), hex(80., 122., 44.), rnd * 0.7 + tint * 0.3);
    alb = mix(alb, alb * vec3(1.25, 1.2, 0.9), step(abs(vUv.x - 0.5), 0.02));
    thin = 0.7;
  } else {
    // a round leaf: grey-green, its veins pale
    alb = mix(hex(62., 96., 48.), hex(88., 120., 60.), rnd * 0.6 + tint * 0.4);
    float a = atan(vUv.x - 0.5, -(vUv.y - 0.5));
    alb *= 1.0 + 0.12 * smoothstep(0.8, 1.0, abs(cos(a * 4.5)));
    rough = 0.6;
  }
  vec3 N = normalize(vN);
  Surface s = surface(alb, N);
  s.rough = rough;
  s.wrap = m < 0.5 ? 0.15 : 0.5;
  s.thin = thin;
  s.sheen = m > 3.5 ? 0.25 : 0.1;
  // a leaf seen edge-on is still a leaf: its rim in its own colour, not the sky's
  s.edge = 0.9;
  // the sky the place sees (from Blender), dark in a bush's heart
  // (and a tree's crown over the wood's floor shuts out most of the sky: vCanopy, from where it was placed)
  s.ao = mix(0.18, 1.0, vKit.x) * vCanopy;
  s.shadow = cloudShadow(vWorld) * sunShadow(vWorld + N * 0.06, dot(N, uSunDir));
  vec3 col = lightSurface(s, vWorld);
  gl_FragColor = vec4(applyHaze(col, vWorld), 1.0);
}`;

/** The shadow pass: the same cut, no colour. */
const SHADOW_FRAG = /* glsl */ `
${SHAPE}
varying vec2 vUv;
varying vec4 vKit;
void main() {
  if (leafCut(vKit.y, vUv, vKit.z).x < 0.5) discard;
  gl_FragColor = vec4(1.0);
}`;

const SHADOW_VERT = /* glsl */ `
${GLSL_COMMON}
attribute vec4 aKit;
attribute vec4 aI;
attribute vec4 aJ;
varying vec2 vUv;
varying vec4 vKit;
void main() {
  float c = cos(aI.w), s = sin(aI.w);
  vec3 p = position * aJ.x;
  p.xz = vec2(c * p.x + s * p.z, -s * p.x + c * p.z);
  vUv = uv;
  vKit = vec4(aKit.x, floor(aKit.y * 255.0 + 0.5), aKit.z, aKit.w);
  gl_Position = projectionMatrix * viewMatrix * vec4(aI.xyz + p, 1.0);
}`;

// ---------------------------------------------------------------- placing

/** A tree the flora stood up (flora.ts's Placed): bushes keep out of its trunk, and its floor is covered. */
interface Trunk { x: number; z: number; r: number; h: number; kind: string }

interface Inst { x: number; y: number; z: number; yaw: number; size: number; tint: number; rnd: number; canopy: number }

/** How far each piece is drawn, near build then lite (m), on the desktop and on the phone. */
const REACH: Record<BushPiece, { near: number; far: number; phoneFar: number }> = {
  juniper: { near: 28, far: 170, phoneFar: 100 },
  shrub: { near: 28, far: 170, phoneFar: 100 },
  fern: { near: 18, far: 48, phoneFar: 26 },
  herb: { near: 14, far: 36, phoneFar: 18 },
};
const CHUNK = 24;

interface Draw {
  geo: THREE.InstancedBufferGeometry;
  aI: THREE.InstancedBufferAttribute;
  aJ: THREE.InstancedBufferAttribute;
  mesh: THREE.Mesh;
}

export class Bushes {
  readonly group = new THREE.Group();
  /** Every bush and leaf, by piece, then by chunk of the zone. */
  private chunks = new Map<number, Map<BushPiece, Inst[]>>();
  /** each chunk's lowest and highest foot */
  private spans = new Map<number, [number, number]>();
  private draws = new Map<string, Draw>();
  private phone: boolean;
  private frustum = new THREE.Frustum();
  private pm = new THREE.Matrix4();
  private box = new THREE.Box3();
  private lastKey = '';
  readonly counts: Record<BushPiece, number> = { juniper: 0, shrub: 0, fern: 0, herb: 0 };

  constructor(zone: Zone, engine: Engine, trunks: ReadonlyArray<Trunk> = []) {
    this.phone = engine.quality.tier === 'phone';
    if (!kit) return;
    this.place(zone, trunks);
    const mat = new THREE.ShaderMaterial({ uniforms: { ...globalUniforms() }, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide });
    const shadowMat = new THREE.ShaderMaterial({ uniforms: { ...globalUniforms() }, vertexShader: SHADOW_VERT, fragmentShader: SHADOW_FRAG, side: THREE.DoubleSide, colorWrite: false });
    for (const piece of BUSH_PIECES) {
      for (const level of ['near', 'lite'] as Level[]) {
        if (this.phone && level === 'near') continue;
        const part = kit[level][piece];
        if (!part) continue;
        const geo = new THREE.InstancedBufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(part.pos, 3));
        geo.setAttribute('normal', new THREE.BufferAttribute(part.nor, 3));
        geo.setAttribute('uv', new THREE.BufferAttribute(part.uv, 2));
        geo.setAttribute('aKit', new THREE.BufferAttribute(part.col, 4, true));
        geo.setIndex(new THREE.BufferAttribute(part.idx, 1));
        const cap = Math.max(16, this.counts[piece]);
        const aI = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
        const aJ = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
        aI.setUsage(THREE.DynamicDrawUsage);
        aJ.setUsage(THREE.DynamicDrawUsage);
        geo.setAttribute('aI', aI);
        geo.setAttribute('aJ', aJ);
        geo.instanceCount = 0;
        const mesh = new THREE.Mesh(geo, mat);
        mesh.frustumCulled = false;
        mesh.matrixAutoUpdate = false;
        mesh.visible = false;
        this.group.add(mesh);
        if (piece === 'juniper' || piece === 'shrub') engine.castShadow(mesh, shadowMat);
        this.draws.set(piece + level, { geo, aI, aJ, mesh });
      }
    }
  }

  private add(piece: BushPiece, x: number, y: number, z: number, yaw: number, size: number, tint: number, rnd: number, canopy = 1): void {
    const key = Math.floor(x / CHUNK) * 4096 + Math.floor(z / CHUNK);
    let c = this.chunks.get(key);
    if (!c) this.chunks.set(key, (c = new Map()));
    let list = c.get(piece);
    if (!list) c.set(piece, (list = []));
    list.push({ x, y, z, yaw, size, tint, rnd, canopy });
    const sp = this.spans.get(key);
    if (!sp) this.spans.set(key, [y, y]);
    else {
      sp[0] = Math.min(sp[0], y);
      sp[1] = Math.max(sp[1], y);
    }
    this.counts[piece]++;
  }

  /** Where each grows, by the zone's maps; never on a road, a camp's ground, water, scree or snow, nor in a trunk. */
  private place(zone: Zone, trunks: ReadonlyArray<Trunk>): void {
    const s = newSurface();
    const nrm = { x: 0, y: 1, z: 0 };
    // the trunks, in cells of 4 m, so a bush never stands in one
    const tc = new Map<number, Array<{ x: number; z: number; r: number }>>();
    for (const t of trunks) {
      if (t.kind === 'rock') continue;
      const k = Math.floor(t.x / 4) * 4096 + Math.floor(t.z / 4);
      let l = tc.get(k);
      if (!l) tc.set(k, (l = []));
      l.push(t);
    }
    const inTrunk = (x: number, z: number, pad: number): boolean => {
      const cx = Math.floor(x / 4);
      const cz = Math.floor(z / 4);
      for (let i = -1; i <= 1; i++) {
        for (let j = -1; j <= 1; j++) {
          for (const t of tc.get((cx + i) * 4096 + cz + j) ?? []) if (Math.hypot(t.x - x, t.z - z) < t.r + pad) return true;
        }
      }
      return false;
    };
    const ok = (x: number, z: number): boolean => {
      if (Math.abs(x) > 300 || Math.abs(z) > 300) return false;
      zone.surfaceAt(x, z, s);
      if (s.road > 0.15 || s.pad > 0.1 || s.gravel > 0.35 || s.snow > 0.3 || s.rock > 0.75) return false;
      if (zone.waterDepthAt(x, z) > 0.02) return false;
      return true;
    };
    const STEP = 6;
    for (let gx = -300; gx < 300; gx += STEP) {
      for (let gz = -300; gz < 300; gz += STEP) {
        const i = gx / STEP;
        const j = gz / STEP;
        const x = gx + hash2(i, j, 101) * STEP;
        const z = gz + hash2(i, j, 103) * STEP;
        if (!ok(x, z)) continue;
        zone.normalAt(x, z, nrm);
        const slope = 1 - nrm.y;
        // juniper where rock breaks through the turf (rock a few metres off, turf here), and over the steep alpine
        // slopes; never in the wood. Shrubs along wet ground and the streams (and at the wood's edge: below)
        const here = { alpine: s.alpine, wet: s.wet, rock: s.rock, forest: s.forest };
        let rockNear = 0;
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2;
          zone.surfaceAt(x + Math.sin(a) * 5, z + Math.cos(a) * 5, s);
          rockNear = Math.max(rockNear, s.rock);
        }
        const pj = (smooth(0.3, 0.7, rockNear) * (1 - smooth(0.2, 0.5, here.rock)) * 0.55 + here.alpine * 0.3 * smooth(0.04, 0.2, slope)) * (1 - smooth(0.2, 0.5, here.forest));
        const ps = here.wet * 0.22 * (1 - here.rock) * (1 - here.alpine);
        const r = hash2(i, j, 107);
        const piece: BushPiece | null = r < pj ? 'juniper' : r < pj + ps ? 'shrub' : null;
        if (!piece) continue;
        // a clump: one to three together, the first the biggest
        const n = 1 + Math.floor(hash2(i, j, 109) * (piece === 'juniper' ? 3 : 2.6));
        const tint = hash2(i, j, 113);
        for (let k = 0; k < n; k++) {
          const a = hash2(i, j, 120 + k) * Math.PI * 2;
          const d = k === 0 ? 0 : 1.2 + hash2(i, j, 130 + k) * 1.6;
          const bx = x + Math.sin(a) * d;
          const bz = z + Math.cos(a) * d;
          if (k > 0 && !ok(bx, bz)) continue;
          if (inTrunk(bx, bz, 0.8)) continue;
          const size = (piece === 'juniper' ? 0.8 + hash2(i, j, 140 + k) * 0.9 : 0.9 + hash2(i, j, 140 + k) * 0.7) * (k === 0 ? 1 : 0.75);
          this.add(piece, bx, zone.heightAt(bx, bz) - 0.04, bz, hash2(i, j, 150 + k) * 6.283, size, tint, hash2(i, j, 160 + k));
        }
      }
    }
    // shrubs at the wood's edge: one tree in five has a clump a few paces out from it, where it is open ground
    // the wood's floor: ferns thick under the spruce, round leaves among them and under the poplars
    let ti = 0;
    for (const t of trunks) {
      ti++;
      if (t.kind === 'rock') continue;
      const spruce = t.kind === 'spruce';
      const crown = Math.max(1.5, t.h * (spruce ? 0.2 : 0.16));
      if (hash2(ti, 7, 301) < 0.2) {
        const a = hash2(ti, 7, 303) * Math.PI * 2;
        const d = crown + 1.5 + hash2(ti, 7, 305) * 3;
        const bx = t.x + Math.sin(a) * d;
        const bz = t.z + Math.cos(a) * d;
        if (ok(bx, bz) && !inTrunk(bx, bz, 1.0)) {
          const n = 1 + Math.floor(hash2(ti, 7, 307) * 2.5);
          for (let k = 0; k < n; k++) {
            const cx = bx + (k ? (hash2(ti, k, 309) - 0.5) * 3 : 0);
            const cz = bz + (k ? (hash2(ti, k, 311) - 0.5) * 3 : 0);
            if (k && (!ok(cx, cz) || inTrunk(cx, cz, 1.0))) continue;
            this.add('shrub', cx, zone.heightAt(cx, cz) - 0.04, cz, hash2(ti, k, 313) * 6.283, (0.9 + hash2(ti, k, 315) * 0.7) * (k ? 0.75 : 1), hash2(ti, 7, 317), hash2(ti, k, 319));
          }
        }
      }
      const n = spruce ? 5 + Math.floor(hash2(ti, 3, 321) * 5) : 2 + Math.floor(hash2(ti, 3, 321) * 3);
      for (let k = 0; k < n; k++) {
        const a = hash2(ti, k, 323) * Math.PI * 2;
        const d = t.r + 0.5 + Math.sqrt(hash2(ti, k, 325)) * crown;
        const x = t.x + Math.sin(a) * d;
        const z = t.z + Math.cos(a) * d;
        if (!ok(x, z) || inTrunk(x, z, 0.25)) continue;
        const piece: BushPiece = spruce ? (hash2(ti, k, 327) < 0.72 ? 'fern' : 'herb') : hash2(ti, k, 327) < 0.35 ? 'fern' : 'herb';
        const size = piece === 'fern' ? 0.85 + hash2(ti, k, 329) * 0.65 : 0.9 + hash2(ti, k, 329) * 0.6;
        // under a spruce the sky is mostly shut out, least at the crown's rim
        const canopy = spruce ? 0.35 + 0.4 * Math.min(1, d / crown) : 0.6 + 0.3 * Math.min(1, d / crown);
        this.add(piece, x, zone.heightAt(x, z) - 0.02, z, hash2(ti, k, 331) * 6.283, size, hash2(ti, 3, 333), hash2(ti, k, 335), canopy);
      }
    }
  }

  update(camera: THREE.PerspectiveCamera): void {
    if (!this.draws.size) return;
    const cx = camera.position.x;
    const cz = camera.position.z;
    this.pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.pm);
    // the chunks in view and in reach: only when they or the lens's place have changed are the lists written again
    const maxR = this.phone ? 100 : 170;
    const vis: number[] = [];
    const kx = Math.floor(cx / CHUNK);
    const kz = Math.floor(cz / CHUNK);
    const span = Math.ceil(maxR / CHUNK);
    for (let i = -span; i <= span; i++) {
      for (let j = -span; j <= span; j++) {
        const key = (kx + i) * 4096 + (kz + j);
        const c = this.chunks.get(key);
        if (!c) continue;
        const x0 = (kx + i) * CHUNK;
        const z0 = (kz + j) * CHUNK;
        const nx = Math.max(x0 - cx, 0, cx - (x0 + CHUNK));
        const nz = Math.max(z0 - cz, 0, cz - (z0 + CHUNK));
        if (Math.hypot(nx, nz) > maxR) continue;
        const [lo, hi] = this.spans.get(key)!;
        this.box.min.set(x0 - 2, lo - 1, z0 - 2);
        this.box.max.set(x0 + CHUNK + 2, hi + 3, z0 + CHUNK + 2);
        if (!this.frustum.intersectsBox(this.box)) continue;
        vis.push(key);
      }
    }
    const key = `${Math.round(cx)},${Math.round(cz)},${vis.join(',')}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    for (const piece of BUSH_PIECES) {
      const R = REACH[piece];
      const far = this.phone ? R.phoneFar : R.far;
      const near = this.phone ? -1 : R.near;
      const dn = this.draws.get(piece + 'near');
      const dl = this.draws.get(piece + 'lite');
      let nn = 0;
      let nl = 0;
      for (const k of vis) {
        const list = this.chunks.get(k)!.get(piece);
        if (!list) continue;
        for (const b of list) {
          const d = Math.hypot(b.x - cx, b.z - cz);
          if (d > far) continue;
          // shrinking away over the last tenth of its reach
          const size = b.size * Math.min(1, (far - d) / (far * 0.1));
          const dr = d < near ? dn : dl;
          if (!dr) continue;
          const n = dr === dn ? nn++ : nl++;
          (dr.aI.array as Float32Array).set([b.x, b.y, b.z, b.yaw], n * 4);
          (dr.aJ.array as Float32Array).set([size, b.tint, b.rnd, b.canopy], n * 4);
        }
      }
      for (const [dr, n] of [[dn, nn], [dl, nl]] as const) {
        if (!dr) continue;
        dr.geo.instanceCount = n;
        dr.mesh.visible = n > 0;
        dr.aI.needsUpdate = true;
        dr.aJ.needsUpdate = true;
        dr.aI.addUpdateRange(0, n * 4);
        dr.aJ.addUpdateRange(0, n * 4);
      }
    }
  }
}

function smooth(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
