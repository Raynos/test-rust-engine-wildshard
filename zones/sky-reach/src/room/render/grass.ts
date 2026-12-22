/**
 * Grass: instanced tufts that roll with the gusts, glow when the sun is
 * behind them and part around the player's feet.
 */
import { BufferAttribute, Color, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, Sphere, Vector2, Vector3 } from 'three';
import { KEEL_SHADOW } from './kitewickLight.ts';
import { GLSL_COMMON, GLSL_VCOMMON, withShared } from './shared.ts';
import type { BiomePalette } from '../world/island.ts';

const lin = (hex: number) => {
  const c = new Color(hex);
  return new Vector3(c.r, c.g, c.b);
};

const GRASS_VERT = /* glsl */ `
${GLSL_VCOMMON}
${KEEL_SHADOW}
attribute vec4 aPos;   // xyz root, w scale
attribute vec4 aInfo;  // x rotation, y tint, z nx, w nz
uniform vec2 uFade;
varying vec3 vWpos;
varying vec3 vN;
// On a subpixel blade the pixel centre may sit far past its tip.
// Read height inside the covered samples before squaring it for sheen.
centroid varying float vT;
varying float vTint;
varying float vShadow;
varying float vGust;
void main(){
  vec3 root = aPos.xyz;
  #ifdef ROOTED_ON_MOVER
    root = (modelMatrix * vec4(root, 1.)).xyz;
  #endif
  float d = distance(root, cameraPosition);
  float fade = 1.0 - smoothstep(uFade.x, uFade.y, d);
  // Below the crest of a hill a root can be right beside the lens.
  // Shorten the whole tuft continuously as the eye passes through it.
  float sc = aPos.w * fade * smoothstep(.83, 2.19, d);
  float c = cos(aInfo.x), s = sin(aInfo.x);
  vec3 p = position;
  p.xz = mat2(c, -s, s, c) * p.xz;
  #ifdef ROOTED_ON_MOVER
    p = mat3(modelMatrix) * p;
  #endif
  float t = position.y;
  p *= sc;

  vec2 wd = uWind.xy;
  float time = uTime * uWind.w;
  float gust = vnoise(root.xz * 0.05 - wd * time * 0.6);
  float gust2 = vnoise(root.xz * 0.19 - wd * time * 1.5);
  float bend = (0.1 + gust * gust * 1.0 + gust2 * 0.22) * uWind.z;
  float flutter = sin(time * 4.3 + root.x * 1.3 + root.z * 1.7) * 0.05 * uWind.z;
  vec2 off = wd * (bend + flutter) * t * t * sc * 0.85;

  vec2 toP = root.xz - uPlayerPos.xz;
  float pd = length(toP);
  float push = (1.0 - smoothstep(0.35, 1.6, pd)) * (1.0 - smoothstep(0.6, 1.8, abs(root.y - uPlayerPos.y)));
  off += toP / max(pd, 1e-3) * push * t * 0.55 * sc;

  p.xz += off;
  p.y -= dot(off, off) * 0.55 / max(sc, 0.05) * t;
  vec3 wp = root + p;
  vWpos = wp;
  vT = t;
  vTint = aInfo.y + (vnoise(aPos.xz * 0.23) - 0.5) * 0.35;
  vGust = gust * gust * uWind.z;
  vN = normalize(vec3(aInfo.z, 1.0, aInfo.w));
  #ifdef ROOTED_ON_MOVER
    vN = mat3(modelMatrix) * vN;
  #endif
  // one shadow sample per tuft root: soft enough and nearly free
  vec4 sc4 = uShadowMatrix * vec4(root + vec3(0.0, 0.25, 0.0), 1.0);
  vec2 e = abs(sc4.xy - 0.5) * 2.0;
  float edge = max(e.x, e.y);
  float sh = 1.0;
  if (edge < 1.0 && sc4.z < 1.0 && sc4.z > 0.0) {
    sh = shadowBilinear(sc4.xy, sc4.z - 0.0012);
    sh = mix(sh, 1.0, smoothstep(0.82, 1.0, edge));
  }
  if (uTownSun.w > 0.) {
    float sky = keelShade((uTownLocal * vec4(root, 1.)).xyz, sh);
    vTint *= sky;
  }
  vShadow = sh;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;

const GRASS_FRAG = /* glsl */ `
${GLSL_COMMON}
uniform vec3 uGrass;
uniform vec3 uGrass2;
varying vec3 vWpos;
varying vec3 vN;
centroid varying float vT;
varying float vTint;
varying float vShadow;
varying float vGust;
void main(){
  vec3 base = mix(uGrass, uGrass2, smoothstep(0.38, 0.78, vTint));
  // golden hour: turf leans olive-gold, never lime
  base = mix(base, dot(base, vec3(0.3, 0.6, 0.1)) * vec3(1.38, 1.06, 0.62), 0.34);
  vec3 albedo = mix(base * 0.92, base * 1.22 + vec3(0.03, 0.035, 0.0), vT * vT);
  // the gust front is visible: tips flash pale as the wave passes
  albedo = mix(albedo, albedo * vec3(1.35, 1.3, 0.95) + 0.02, vGust * vT * 0.55);
  // the low sun through a blade is gold, not lime; and a blade in shade glows less than one in the light
  float toSun = max(dot(normalize(vWpos - cameraPosition), uSunDir), 0.0);
  float back = toSun * toSun * vT;
  albedo = mix(albedo, dot(albedo, vec3(0.3, 0.6, 0.1)) * vec3(1.5, 1.1, 0.46), back * 0.45);
  float sss = (0.22 + 0.4 * vT) * mix(0.45, 1.0, vShadow) * (1.0 - 0.35 * back);
  vec3 col = shadeToon(albedo, vN, vWpos, mix(0.8, 1.0, vT), sss, 0.0, vShadow);
  col = applyFog(col, vWpos);
  gl_FragColor = vec4(col, 1.0);
}
`;

/** One tuft: a fan of tapered, curved blades. Local height runs 0..~1. */
function tuftGeometry(): { pos: Float32Array; idx: Uint16Array } {
  const blades = 7;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let b = 0; b < blades; b++) {
    const a = (b / blades) * Math.PI * 2 + b * 0.7;
    const lean = 0.22 + (b % 3) * 0.12;
    const h = 0.75 + ((b * 37) % 10) / 28;
    const w = 0.052;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    const px = -dz;
    const pz = dx;
    const spread = 0.1 + ((b * 13) % 7) * 0.035;
    const ox = dx * spread;
    const oz = dz * spread;
    const base = pos.length / 3;
    // base pair, mid pair, tip
    pos.push(ox - px * w, 0, oz - pz * w, ox + px * w, 0, oz + pz * w);
    const mx = ox + dx * lean * 0.4;
    const mz = oz + dz * lean * 0.4;
    pos.push(mx - px * w * 0.7, h * 0.5, mz - pz * w * 0.7, mx + px * w * 0.7, h * 0.5, mz + pz * w * 0.7);
    pos.push(ox + dx * lean, h, oz + dz * lean);
    idx.push(base, base + 1, base + 3, base, base + 3, base + 2, base + 2, base + 3, base + 4);
  }
  return { pos: new Float32Array(pos), idx: new Uint16Array(idx) };
}

const TUFT = tuftGeometry();
const matCache = new Map<string, ShaderMaterial>();

export const grassFade = { value: new Vector2(62, 88) };

function grassMaterial(pal: BiomePalette, moving: boolean): ShaderMaterial {
  const key = `${pal.grass}:${pal.grass2}:${moving}`;
  let m = matCache.get(key);
  if (!m) {
    m = new ShaderMaterial({
      defines: moving ? { ROOTED_ON_MOVER: 1 } : {},
      vertexShader: GRASS_VERT,
      fragmentShader: GRASS_FRAG,
      uniforms: withShared({
        uGrass: { value: lin(pal.grass) },
        uGrass2: { value: lin(pal.grass2) },
        uFade: grassFade,
      }),
      side: DoubleSide,
    });
    matCache.set(key, m);
  }
  return m;
}

export interface GrassTuft {
  x: number;
  y: number;
  z: number;
  scale: number;
  rot: number;
  tint: number;
  nx: number;
  nz: number;
}

/**
 * Runtime thinning (the quality governor's lowest tier): each cell draws only
 * this fraction of its tufts. Tufts are shuffled within a cell, so a prefix is
 * an even thinning. Applied by World.update.
 */
export const grassLod = { density: 1 };

/** Grass is cut into square cells this wide so whole cells past the fade or off screen are skipped. */
const GRASS_CELL = 32;
/**
 * Bounding pad around the tuft roots: a tuft stands about a metre tall and
 * leans with the wind and the player's push.
 */
const GRASS_PAD = 4;

/**
 * Grass for one island (or a bucket of rocks): a group of cells, each its own
 * instanced mesh with a tight bounding sphere. Tufts in a cell beyond the fade
 * distance are scaled to nothing by the shader anyway; cutting them into cells
 * lets whole cells drop out without drawing degenerate triangles.
 */
export function buildGrass(tufts: GrassTuft[], pal: BiomePalette, moving = false): Group | null {
  if (tufts.length === 0) return null;
  const cells = new Map<string, GrassTuft[]>();
  for (const t of tufts) {
    const k = `${Math.floor(t.x / GRASS_CELL)}:${Math.floor(t.z / GRASS_CELL)}`;
    let c = cells.get(k);
    if (!c) cells.set(k, (c = []));
    c.push(t);
  }
  const group = new Group();
  group.matrixAutoUpdate = false;
  let seed = 1;
  for (const c of cells.values()) {
    // deterministic shuffle so a prefix of the instances is an even thinning
    for (let i = c.length - 1; i > 0; i--) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const j = seed % (i + 1);
      const t = c[i];
      c[i] = c[j];
      c[j] = t;
    }
    group.add(grassCell(c, pal, moving));
  }
  return group;
}

function grassCell(tufts: GrassTuft[], pal: BiomePalette, moving: boolean): Mesh {
  const geo = new InstancedBufferGeometry();
  geo.setAttribute('position', new BufferAttribute(TUFT.pos, 3));
  geo.setIndex(new BufferAttribute(TUFT.idx, 1));
  const a = new Float32Array(tufts.length * 4);
  const b = new Float32Array(tufts.length * 4);
  const lo = new Vector3(Infinity, Infinity, Infinity);
  const hi = new Vector3(-Infinity, -Infinity, -Infinity);
  for (let i = 0; i < tufts.length; i++) {
    const t = tufts[i];
    lo.min(_v.set(t.x, t.y, t.z));
    hi.max(_v);
    a[i * 4] = t.x;
    a[i * 4 + 1] = t.y;
    a[i * 4 + 2] = t.z;
    a[i * 4 + 3] = t.scale;
    b[i * 4] = t.rot;
    b[i * 4 + 1] = t.tint;
    b[i * 4 + 2] = t.nx;
    b[i * 4 + 3] = t.nz;
  }
  geo.setAttribute('aPos', new InstancedBufferAttribute(a, 4));
  geo.setAttribute('aInfo', new InstancedBufferAttribute(b, 4));
  geo.instanceCount = tufts.length;
  geo.userData.tufts = tufts.length;
  geo.boundingSphere = new Sphere(lo.clone().add(hi).multiplyScalar(0.5), lo.distanceTo(hi) / 2 + GRASS_PAD);
  const mesh = new Mesh(geo, grassMaterial(pal, moving));
  mesh.matrixAutoUpdate = false;
  return mesh;
}
const _v = new Vector3();
