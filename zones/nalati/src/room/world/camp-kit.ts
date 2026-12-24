// The camp's built things (docs/REMASTER-ZONE.md, thing 10), built in Blender by script (tools/camp/blender/camp.py):
// the felt yurt, closed and in summer with its lower felt rolled up over the reed screen; the corral's posts, rails
// and lashings; the fold's wattle hurdles and stakes; the arba; the balbal; a trough. Each at two levels: near for
// the desktop, lite for the phone (fewer segments, the same thing). Props (src/world/props.ts) places them; this
// file reads them, merges every placed piece into one mesh, and paints it.
//
// A piece's colour carries what Blender measured: r how open the place is to the sky, g its material (CAMP_MAT), b
// the material's wear (felt: how far the ground's dirt has climbed; wood and stone: how far it is an edge). Its uv
// is in metres along the surface, so the painted detail (felt's mottle, the band's sawtooth, wood's grain, the reed
// screen's wool pattern) is to scale. The colours come from the placing, so each yurt keeps its own band and door.

import { fetch } from '../../cuts/files.ts';
import * as THREE from 'three';
import { pickQuality } from '../../cuts/engine.ts';
import { GLSL_COMMON, GLSL_LIGHT, GLSL_SHADOW, globalUniforms } from '../gfx/globals.ts';
import { unpacked } from '../core/packed.ts';

export const CAMP_PIECES = ['yurt', 'yurt-summer', 'post', 'rail', 'lash', 'stake', 'hurdle', 'arba', 'balbal', 'trough'] as const;
export type CampPiece = (typeof CAMP_PIECES)[number];
export type CampLevel = 'near' | 'lite';

/** The materials, as camp.py numbers them. */
export const CAMP_MAT = {
  felt: 0,
  roof: 1,
  band: 2,
  band2: 3,
  wood: 4,
  woodDark: 5,
  rope: 6,
  door: 7,
  ochre: 8,
  dark: 9,
  stone: 10,
  reed: 11,
  iron: 12,
  lamp: 13,
  straw: 14,
  water: 15,
  /** the ornament band: a sawtooth in the band's colour on cream felt */
  pattern: 16,
} as const;
const MATS = 17;

interface Piece {
  verts: number;
  pos: Float32Array;
  nor: Float32Array;
  uv: Float32Array;
  col: Uint8Array;
  idx: Uint32Array;
}
export type CampKit = Record<CampLevel, Record<CampPiece, Piece>>;

let kit: CampKit | null = null;
let loading: Promise<CampKit | null> | null = null;

/** The pieces, once loadCampKit has fetched them (null before, or where there is no file: the old props stand). */
export function campKit(): CampKit | null {
  return kit;
}

interface Head {
  name: CampPiece;
  level: CampLevel;
  verts: number;
  tris: number;
  pos: number;
  nor: number;
  uv: number;
  col: number;
  idx: number;
}

/** Read the camp's file (tools/camp/blender/camp.py writes it). */
export function parseCamp(buf: ArrayBuffer): CampKit {
  const hl = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))) as { pieces: Head[] };
  const base = 4 + hl;
  const out = { near: {}, lite: {} } as CampKit;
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

/**
 * Fetch the camp's pieces before the world is built: the level this tier draws (props.ts: lite on the phone, near
 * elsewhere), public/camp/camp-<level>.bin. A phone does not fetch the near pieces it never draws (the load budget,
 * docs/FEEL.md).
 */
export function loadCampKit(level: CampLevel = typeof location === 'undefined' || pickQuality().tier !== 'phone' ? 'near' : 'lite'): Promise<CampKit | null> {
  loading ??= Promise.resolve()
    .then(() => fetch(`${'/'}camp/camp-${level}.bin`))
    .then(async (res) => (res.ok ? parseCamp(await unpacked(res)) : null))
    .catch(() => null)
    .then((k) => (kit = k));
  return loading;
}

/** A placing's colour for each material: the camp's own, with a yurt's band, band edge and door set by the placer. */
export type CampPalette = THREE.Color[];

const BASE: Array<[number, number]> = [
  [CAMP_MAT.felt, 0xeee6d6],
  [CAMP_MAT.roof, 0xe0d6c2],
  [CAMP_MAT.band, 0xb22e26],
  [CAMP_MAT.band2, 0x2a5c92],
  [CAMP_MAT.wood, 0x8a6440],
  [CAMP_MAT.woodDark, 0x4e3524],
  [CAMP_MAT.rope, 0x6a5640],
  [CAMP_MAT.door, 0xb22e26],
  [CAMP_MAT.ochre, 0xd09a34],
  [CAMP_MAT.dark, 0x2a1a10],
  [CAMP_MAT.stone, 0xa09a90],
  [CAMP_MAT.reed, 0xc8b07a],
  [CAMP_MAT.iron, 0x34302c],
  [CAMP_MAT.lamp, 0xf0a040],
  [CAMP_MAT.straw, 0xceb574],
  [CAMP_MAT.water, 0x30505a],
  [CAMP_MAT.pattern, 0xb22e26],
];

/** The camp's palette, with these materials' colours changed (hex by material). */
export function campPalette(over: Partial<Record<keyof typeof CAMP_MAT, number>> = {}): CampPalette {
  const p: CampPalette = [];
  for (const [m, hex] of BASE) p[m] = new THREE.Color(hex);
  for (const [k, hex] of Object.entries(over)) if (hex !== undefined) p[CAMP_MAT[k as keyof typeof CAMP_MAT]] = new THREE.Color(hex);
  // the ornament is in the band's colour unless it is given its own
  if (over.band !== undefined && over.pattern === undefined) p[CAMP_MAT.pattern] = new THREE.Color(over.band);
  return p;
}

/** The stone warriors as they were placed: 47 of one shape, which the zone draws as copies (src/convert.ts), not welded into the camp. */
export const balbals: { m: THREE.Matrix4; tone: number }[] = [];

/** Placed pieces merged into one geometry. */
export class CampBuilder {
  // (typed arrays that double as they fill, where they were number arrays pushed onto: eight bytes a value, grown by
  // copying in the script heap, left for the collector on the first load; the built geometry is the same)
  private pos = new Float32Array(0);
  private nor = new Float32Array(0);
  private uv = new Float32Array(0);
  private col = new Float32Array(0);
  private kit = new Float32Array(0);
  private idx = new Uint32Array(0);
  private n = 0;
  private ni = 0;
  private top = 0;
  private nm = new THREE.Matrix3();
  private v = new THREE.Vector3();
  readonly level: CampLevel;
  constructor(level: CampLevel) {
    this.level = level;
  }

  get empty(): boolean {
    return this.ni === 0;
  }

  /** room for `verts` more vertices and `idx` more indices */
  private room(verts: number, idx: number): void {
    const need = this.n + verts;
    if (need * 3 > this.pos.length) {
      let cap = Math.max(1024, this.pos.length / 3);
      while (cap < need) cap *= 2;
      const grow = (a: Float32Array<ArrayBuffer>, k: number): Float32Array<ArrayBuffer> => {
        const b = new Float32Array(cap * k);
        b.set(a.subarray(0, this.n * k));
        return b;
      };
      this.pos = grow(this.pos, 3);
      this.nor = grow(this.nor, 3);
      this.uv = grow(this.uv, 2);
      this.col = grow(this.col, 3);
      this.kit = grow(this.kit, 3);
    }
    if (this.ni + idx > this.idx.length) {
      let cap = Math.max(2048, this.idx.length);
      while (cap < this.ni + idx) cap *= 2;
      const b = new Uint32Array(cap);
      b.set(this.idx.subarray(0, this.ni));
      this.idx = b;
    }
  }

  /** Place a piece by a matrix (any: a rail is stretched span to span and sheared up a slope), in these colours. */
  add(name: CampPiece, m: THREE.Matrix4, pal: CampPalette, tone = 1): void {
    if (name === 'balbal') balbals.push({ m: m.clone(), tone });
    else this.weld(name, m, pal, tone);
  }
  weld(name: CampPiece, m: THREE.Matrix4, pal: CampPalette, tone = 1): void {
    const pc = kit?.[this.level][name];
    if (!pc) return;
    this.room(pc.verts, pc.idx.length);
    this.nm.getNormalMatrix(m);
    const base = this.n;
    const v = this.v;
    const { pos, nor, uv, col } = this;
    const kt = this.kit;
    for (let i = 0; i < pc.verts; i++) {
      const o = (base + i) * 3;
      v.set(pc.pos[i * 3], pc.pos[i * 3 + 1], pc.pos[i * 3 + 2]).applyMatrix4(m);
      pos[o] = v.x;
      pos[o + 1] = v.y;
      pos[o + 2] = v.z;
      v.set(pc.nor[i * 3], pc.nor[i * 3 + 1], pc.nor[i * 3 + 2]).applyMatrix3(this.nm).normalize();
      nor[o] = v.x;
      nor[o + 1] = v.y;
      nor[o + 2] = v.z;
      uv[(base + i) * 2] = pc.uv[i * 2];
      uv[(base + i) * 2 + 1] = pc.uv[i * 2 + 1];
      const mat = Math.min(MATS - 1, pc.col[i * 4 + 1]);
      const c = pal[mat];
      col[o] = c.r * tone;
      col[o + 1] = c.g * tone;
      col[o + 2] = c.b * tone;
      kt[o] = pc.col[i * 4] / 255;
      kt[o + 1] = mat;
      kt[o + 2] = pc.col[i * 4 + 2] / 255;
    }
    this.n += pc.verts;
    for (let i = 0; i < pc.idx.length; i++) {
      const x = base + pc.idx[i];
      this.idx[this.ni++] = x;
      if (x > this.top) this.top = x;
    }
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    const n = this.n;
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos.slice(0, n * 3), 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor.slice(0, n * 3), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv.slice(0, n * 2), 2));
    g.setAttribute('aColor', new THREE.Float32BufferAttribute(this.col.slice(0, n * 3), 3));
    g.setAttribute('aKit', new THREE.Float32BufferAttribute(this.kit.slice(0, n * 3), 3));
    // (as setIndex picks for a plain array: 32 bits once an index reaches 65535)
    const ix = this.idx.subarray(0, this.ni);
    g.setIndex(this.top >= 65535 ? new THREE.Uint32BufferAttribute(ix, 1) : new THREE.Uint16BufferAttribute(ix, 1));
    g.computeBoundingSphere();
    // (built once: its arrays are let go; the load budget, docs/FEEL.md)
    this.pos = new Float32Array(0);
    this.nor = new Float32Array(0);
    this.uv = new Float32Array(0);
    this.col = new Float32Array(0);
    this.kit = new Float32Array(0);
    this.idx = new Uint32Array(0);
    this.n = 0;
    this.ni = 0;
    this.top = 0;
    return g;
  }
}

/**
 * The camp's paint, on the light that shades by the normal (src/gfx/light.ts): felt soft and fuzzed, wood grained,
 * stone weathered, each with its painted detail and its own roughness; the hearth in the crown and the lamp by the
 * door after dark.
 */
export function campMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: globalUniforms(),
    vertexShader: /* glsl */ `
      ${GLSL_COMMON}
      attribute vec3 aColor;
      attribute vec3 aKit;
      varying vec3 vWorld;
      varying vec3 vNormal;
      varying vec3 vColor;
      varying vec3 vKit;
      varying vec2 vUv;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        vNormal = normalize(mat3(modelMatrix) * normal);
        vColor = aColor;
        vKit = aKit;
        vUv = uv;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL_COMMON}
      ${GLSL_SHADOW}
      ${GLSL_LIGHT}
      varying vec3 vWorld;
      varying vec3 vNormal;
      varying vec3 vColor;
      varying vec3 vKit;
      varying vec2 vUv;
      float nz(vec2 p) { return texture2D(uNoiseTex, p).g; }
      void main() {
        float m = floor(vKit.y + 0.5);
        float sky = vKit.x;
        float wear = vKit.z;
        vec2 uv = vUv;
        float isFelt = step(m, 1.5);
        float isWall = step(m, 0.5);
        float isWood = step(3.5, m) * step(m, 5.5) + step(6.5, m) * step(m, 7.5);
        float isRope = step(5.5, m) * step(m, 6.5);
        float isStone = step(9.5, m) * step(m, 10.5);
        float isReed = step(10.5, m) * step(m, 11.5);
        float dist = length(vWorld - uCamPos);
        float fine = uDetail * (1.0 - smoothstep(18.0, 45.0, dist));

        // ---- relief the paint works out (one height for every material, so the normal is taken outside any branch)
        // felt over the lattice: the wall's crossing slats push the felt out in faint diamonds
        float lat = abs(fract((uv.x + uv.y) / 0.3) - 0.5) + abs(fract((uv.x - uv.y) / 0.3) - 0.5);
        float hFelt = (smoothstep(0.62, 0.95, 1.0 - min(abs(fract((uv.x + uv.y) / 0.3) - 0.5), abs(fract((uv.x - uv.y) / 0.3) - 0.5)) * 2.0) * 0.004) * isWall;
        hFelt += (nz(uv * 0.9) - 0.5) * 0.006 * isFelt;
        // wood's grain runs along the uv's v; rope's twist runs round it
        float grain = nz(vec2(uv.x * 3.0, uv.y * 0.18)) ;
        float hWood = (grain - 0.5) * 0.006 * isWood;
        float hRope = (abs(fract(uv.y * 14.0 + uv.x * 6.0) - 0.5)) * 0.008 * isRope;
        float hReed = abs(fract(uv.x * 55.0) - 0.5) * 0.004 * isReed;
        float hStone = (nz(vWorld.xz * 2.3 + vWorld.y * 1.7) - 0.5) * 0.012 * isStone;
        vec3 N = normalize(vNormal);
        if (!gl_FrontFacing) N = -N;
        vec3 Ng = N;
        N = nrmHeight(N, vWorld, (hFelt + hWood + hRope + hReed + hStone) * fine, 1.0);

        vec3 alb = vColor;
        float rough = 0.85;
        float wrap = 0.0;
        float sheen = 0.0;
        float glow = 0.0;
        float mot = nz(uv * 0.35) * 0.6 + nz(uv * 1.4 + 0.3) * 0.4;
        if (m < 1.5) {
          // felt: mottled cream, the roof's a little greyer and smoked toward the crown; seams between the panels;
          // the ground's dust climbing the wall
          alb *= 0.9 + 0.16 * mot;
          float seam = 1.0 - smoothstep(0.0, 0.025, abs(fract(uv.x / 2.35) - 0.5) * 2.35 - 1.12);
          alb *= 1.0 - 0.07 * seam * isWall;
          alb = mix(alb, alb * vec3(0.66, 0.6, 0.52), wear * 0.85);
          alb = mix(alb, alb * vec3(0.8, 0.78, 0.74), (1.0 - isWall) * smoothstep(1.6, 2.6, uv.y) * 0.6);
          rough = 0.92; wrap = 0.3; sheen = 0.4;
        } else if (m < 2.5 || m > 15.5) {
          // wool: the valance and the rug plain; the ornament band a sawtooth of the band's colour on cream felt
          float tooth = abs(fract(uv.x / 0.28) - 0.5) * 2.0;
          float cream = step(0.06, uv.y) * step(uv.y, 0.94) * step(tooth * 0.86 + 0.08, uv.y) * step(15.5, m);
          alb = mix(alb, vec3(0.86, 0.82, 0.74), cream);
          alb *= 0.92 + 0.12 * mot;
          rough = 0.9; wrap = 0.25; sheen = 0.3;
        } else if (m < 3.5) {
          alb *= 0.9 + 0.15 * mot;
          rough = 0.9; sheen = 0.2;
        } else if (m < 5.5 || (m > 6.5 && m < 7.5)) {
          // wood: grain in streaks, the edges worn paler, painted wood (the door) chipped to the timber at its edges
          float g2 = nz(vec2(uv.x * 2.0 + 0.4, uv.y * 0.35));
          alb *= mix(0.78 + 0.34 * mix(grain, g2, 0.4), 0.92 + 0.12 * grain, step(6.5, m));
          vec3 bare = vec3(0.5, 0.36, 0.22);
          alb = mix(alb, mix(alb * 1.3, bare, step(6.5, m)), smoothstep(0.55, 0.95, wear) * smoothstep(0.55, 0.65, nz(uv * 2.7)) * mix(0.7, 0.1, step(6.5, m)));
          rough = m > 6.5 ? 0.6 : 0.8;
        } else if (m < 6.5) {
          // rope: twisted, darker in the lay
          alb *= 0.75 + 0.4 * abs(fract(uv.y * 14.0 + uv.x * 6.0) - 0.5) * 2.0;
          rough = 0.9; sheen = 0.2;
        } else if (m < 8.5) {
          alb *= 0.9 + 0.15 * mot;
          rough = 0.55;
        } else if (m < 9.5) {
          // the dark inside: the crown's hole and the cracks of the door, the hearth's light in them after dark
          glow = 5.0 * uWeather.z;
        } else if (m < 10.5) {
          // stone: grey-brown and weathered, lichen on what faces the sky, darker in the cuts
          float s1 = nz(vWorld.xz * 0.6 + vWorld.y * 0.4);
          alb *= 0.74 + 0.4 * s1;
          alb = mix(alb, alb * 1.25 + 0.02, smoothstep(0.3, 0.8, wear) * 0.6);
          float lich = smoothstep(0.62, 0.8, nz(vWorld.xz * 3.1 + vWorld.y * 2.3)) * smoothstep(0.2, 0.7, Ng.y + sky * 0.5);
          alb = mix(alb, vec3(0.6, 0.62, 0.48), lich * 0.6);
          rough = 0.92;
        } else if (m < 11.5) {
          // the reed screen: pale reeds, each one wound with wool so the screen carries a pattern of diamonds
          float reed = 0.82 + 0.18 * abs(fract(uv.x * 55.0) - 0.5) * 2.0;
          float dia = abs(fract(uv.x / 0.42) - 0.5) + abs(uv.y / 0.6 - 0.5);
          vec3 wool = dia < 0.22 ? vec3(0.55, 0.1, 0.08) : (dia < 0.34 ? vec3(0.12, 0.25, 0.45) : (dia < 0.4 ? vec3(0.8, 0.58, 0.2) : alb));
          alb = wool * reed;
          rough = 0.85; sheen = 0.15;
        } else if (m < 12.5) {
          rough = 0.45;
        } else if (m < 13.5) {
          glow = 9.0 * uWeather.z;
        } else if (m > 14.5) {
          rough = 0.1;
        }
        Surface s = surface(alb, N);
        s.rough = rough;
        s.wrap = wrap;
        s.sheen = sheen;
        s.ao = mix(0.35, 1.0, sky);
        s.shadow = cloudShadow(vWorld) * sunShadow(vWorld + Ng * 0.06, dot(Ng, uSunDir));
        vec3 col = lightSurface(s, vWorld);
        col += vColor * glow;
        gl_FragColor = vec4(applyHaze(col, vWorld), 1.0);
      }`,
  });
}
