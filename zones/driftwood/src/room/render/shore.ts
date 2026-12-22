// Shore dressing (lane T2, tiles round 4): what the painted targets strew on a beach and a repeating tile
// cannot carry. Scallop shells, starfish and pebbles lie in drifts on every island's sand above the tide line,
// each on a soft contact shade; footprint trails cross Castaway Camp between the places people walk between
// (bible §4.4's trap: a path is authored, never an iso-line of noise). Two draws for the whole zone: one merged
// toon mesh of the solid things, one merged mesh of flat decals that multiply the ground under them (so a print
// is one tone under whatever sand, light or night it lies on; §4.8). Nothing here under `?look=old`.
//
// Everything is placed from a seed of its own, so it moves no other system's dice (§4.9's trap).

import * as THREE from 'three';
import { ISLE_LIST, ISLES, on } from '../world/layout.ts';
import { LOOK_NEW } from './look.ts';
import { toonMaterial } from './toon.ts';

/** the part of the terrain this file reads (world/terrain.ts Terrain) */
export interface ShoreGround { upperAt(x: number, z: number): number }

/** footprint trails, as polylines of [x, z] across the sand; Castaway Camp's run between the dock, the fire,
 *  Nana's hut, the flag, the fish rack and the bounty board (render/sites.ts camp()) */
export const TRAILS: [number, number][][] = ([
  [[-58.6, 112.4], [-62, 110.6], [-66, 108.6], [-69.2, 106.6]],
  [[-70.8, 103.8], [-72.6, 101.8], [-74.2, 99.8]],
  [[-69.6, 111.4], [-73, 112.6], [-78, 112.2], [-83.5, 110.2]],
  [[-62.4, 108.4], [-63.6, 105.8], [-64.6, 103.6], [-64.2, 100.4]],
  [[-80.5, 115.2], [-74, 116.4], [-67, 116.2], [-61.5, 114.6]],
  [[-76.4, 108], [-73.6, 106.6], [-71.2, 105.8]],
] as [number, number][][]).map((t) => t.map(([x, z]) => on('driftwood', x, z)));

const SHELLS = [0xf6ead8, 0xf4b6b0, 0xf2a468, 0xcaa8e2, 0xfff6ea];
const STARS = [0xf08a3a, 0xe8584a, 0xf292b2, 0xf6b042];
const PEBBLES = [0x9a9088, 0x8088a0, 0xcfc6b6, 0x6e7486];

function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** a growing triangle soup with smooth normals per added piece */
class Soup {
  pos: number[] = []; col: number[] = []; nor: number[] = [];
  private v = new THREE.Vector3(); private a = new THREE.Vector3(); private b = new THREE.Vector3();
  /** one piece: local vertices and colours, triangles as index triples, placed by `m`; normals are the
   *  area-weighted mean of the faces round each vertex, or straight up when `flat` */
  add(verts: THREE.Vector3[], cols: THREE.Color[], tris: number[], m: THREE.Matrix4, flat = false): void {
    const w = verts.map((p) => p.clone().applyMatrix4(m));
    const n = w.map(() => new THREE.Vector3());
    if (!flat) for (let i = 0; i < tris.length; i += 3) {
      this.a.subVectors(w[tris[i + 1]], w[tris[i]]); this.b.subVectors(w[tris[i + 2]], w[tris[i]]);
      this.v.crossVectors(this.a, this.b);
      n[tris[i]].add(this.v); n[tris[i + 1]].add(this.v); n[tris[i + 2]].add(this.v);
    }
    for (const k of n) { if (flat || k.lengthSq() < 1e-12) k.set(0, 1, 0); else k.normalize(); }
    for (const i of tris) { this.pos.push(w[i].x, w[i].y, w[i].z); this.col.push(cols[i].r, cols[i].g, cols[i].b); this.nor.push(n[i].x, n[i].y, n[i].z); }
  }
  get tris(): number { return this.pos.length / 9; }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.computeBoundingSphere();
    return g;
  }
}

const C = (hex: number, k = 1) => new THREE.Color(hex).multiplyScalar(k);
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const place = (x: number, y: number, z: number, yaw: number, tiltX: number, tiltZ: number, s: number): THREE.Matrix4 =>
  _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(tiltX, yaw, tiltZ, 'YXZ')), _s.set(s, s, s)).clone();

/** a scallop: a ribbed fan from the hinge, domed, its ribs light and dark by turns */
function scallop(soup: Soup, m: THREE.Matrix4, hex: number): void {
  const ribs = 7, v: THREE.Vector3[] = [new THREE.Vector3(0, 0.05, -0.12)], c: THREE.Color[] = [C(hex, 0.8)];
  for (let i = 0; i < ribs; i++) {
    const a = -1.25 + (2.5 * i) / (ribs - 1), dark = i % 2 ? 0.8 : 1.06;
    v.push(new THREE.Vector3(Math.sin(a) * 0.55, 0.3 - Math.abs(a) * 0.06, Math.cos(a) * 0.55 - 0.1)); c.push(C(hex, dark));
    v.push(new THREE.Vector3(Math.sin(a) * 1.0, 0.03, Math.cos(a) * 1.0 - 0.1 + (i % 2 ? -0.05 : 0.04))); c.push(C(hex, dark * 1.05).lerp(C(0xffffff), 0.25));
  }
  const t: number[] = [];
  for (let i = 0; i < ribs - 1; i++) { const m0 = 1 + i * 2, r0 = m0 + 1, m1 = m0 + 2, r1 = m0 + 3; t.push(0, m0, m1, m0, r0, r1, m0, r1, m1); }
  soup.add(v, c, t, m);
}

/** a starfish: five arms from a raised middle */
function starfish(soup: Soup, m: THREE.Matrix4, hex: number): void {
  const v: THREE.Vector3[] = [new THREE.Vector3(0, 0.2, 0)], c: THREE.Color[] = [C(hex, 1.12).lerp(C(0xffffff), 0.18)], t: number[] = [];
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2, b = a + Math.PI / 5;
    v.push(new THREE.Vector3(Math.sin(a), 0.03, Math.cos(a))); c.push(C(hex, 0.92));
    v.push(new THREE.Vector3(Math.sin(b) * 0.36, 0.05, Math.cos(b) * 0.36)); c.push(C(hex, 0.78));
  }
  for (let k = 0; k < 5; k++) { const tip = 1 + k * 2, notch = tip + 1, prev = 1 + ((k + 4) % 5) * 2 + 1; t.push(0, prev, tip, 0, tip, notch); }
  soup.add(v, c, t, m);
}

const ICO = new THREE.IcosahedronGeometry(1, 0);
/** a pebble: a squashed twenty-sided stone, paler on top */
function pebble(soup: Soup, m: THREE.Matrix4, hex: number): void {
  const p = ICO.getAttribute('position');
  const v: THREE.Vector3[] = [], c: THREE.Color[] = [], t: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const q = new THREE.Vector3(p.getX(i), p.getY(i) * 0.55 + 0.3, p.getZ(i) * 0.8);
    // weld by position: the icosahedron is unindexed, and a smooth stone wants shared normals
    let at = v.findIndex((o) => o.distanceToSquared(q) < 1e-6);
    if (at < 0) { at = v.length; v.push(q); c.push(C(hex, 0.86 + 0.24 * Math.max(0, q.y))); }
    t.push(at);
  }
  soup.add(v, c, t, m);
}

/** a flat oval decal that hugs the ground: six corners, each on the ground's own height */
function oval(soup: Soup, g: ShoreGround, x: number, z: number, yaw: number, rx: number, rz: number, tint: THREE.Color): void {
  const v: THREE.Vector3[] = [], c: THREE.Color[] = [];
  const cs = Math.cos(yaw), sn = Math.sin(yaw);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2, lx = Math.cos(a) * rx, lz = Math.sin(a) * rz;
    const wx = x + lx * cs + lz * sn, wz = z - lx * sn + lz * cs;
    const h = g.upperAt(wx, wz);
    v.push(new THREE.Vector3(wx, (Number.isFinite(h) ? h : 0) + 0.03, wz)); c.push(tint);
  }
  soup.add(v, c, [0, 2, 1, 0, 3, 2, 0, 4, 3, 0, 5, 4], new THREE.Matrix4(), true);
}

export interface ShoreBuild { solid: THREE.BufferGeometry; decal: THREE.BufferGeometry; items: number; prints: number; tris: number }

/** Build the two merged geometries. Pure (no materials), so a test can count what it lays. */
export function buildShoreGeometry(g: ShoreGround, seed = 0x51a7e): ShoreBuild {
  const rnd = mulberry(seed);
  const solid = new Soup(), decal = new Soup();
  const shade = new THREE.Color(0.74, 0.72, 0.76), print = new THREE.Color(0.74, 0.68, 0.6);
  let items = 0, prints = 0;
  const slopeAt = (x: number, z: number, h: number): number => {
    const hx = g.upperAt(x + 0.7, z), hz = g.upperAt(x, z + 0.7);
    return Number.isFinite(hx) && Number.isFinite(hz) ? Math.hypot(hx - h, hz - h) / 0.7 : 9;
  };
  for (const isle of ISLE_LIST) {
    const R = (isle.span ?? isle.r) + 14;
    // sand stands higher on the atoll and the Stepping Sands; elsewhere turf starts near 2.6 m
    const top = isle.id === ISLES.atoll.id || isle.id === ISLES.sands.id ? 5 : 2.45;
    const rich = isle.id === ISLES.atoll.id ? 2.2 : isle.id === ISLES.driftwood.id ? 1.5 : 1;
    const tries = Math.floor(Math.PI * R * R * 0.11 * rich);
    for (let i = 0; i < tries; i++) {
      const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * R;
      const x = isle.x + Math.cos(a) * r, z = isle.z + Math.sin(a) * r;
      const pick = rnd(), tone = rnd(), yaw = rnd() * Math.PI * 2, size = rnd(), drift = rnd();
      const h = g.upperAt(x, z);
      if (!(h > 0.55 && h < top)) continue;
      if (slopeAt(x, z, h) > 0.3) continue;
      // in drifts: a slow wave of the world thins them to nothing between patches
      const dr = Math.sin(x * 0.19 + Math.sin(z * 0.11) * 2.1) * Math.cos(z * 0.17 - Math.sin(x * 0.07) * 1.7);
      if (dr < -0.15 + drift * 0.5 - (h < 1.3 ? 0.35 : 0)) continue;
      const dark = isle.id === ISLES.ember.id;
      items++;
      if (pick < 0.4 || dark) {
        // pebbles lie two or three together
        const n = 1 + Math.floor(size * 2.6);
        for (let k = 0; k < n; k++) {
          const s = 0.1 + 0.13 * ((size * 7.3 + k * 0.37) % 1), px = x + (k ? Math.cos(yaw + k * 2.2) * 0.34 : 0), pz = z + (k ? Math.sin(yaw + k * 2.2) * 0.34 : 0);
          const ph = g.upperAt(px, pz);
          if (!Number.isFinite(ph)) continue;
          pebble(solid, place(px, ph - s * 0.12, pz, yaw + k, 0, 0, s), PEBBLES[Math.floor(((tone + k * 0.31) % 1) * PEBBLES.length)]);
          oval(decal, g, px + s * 0.35, pz + s * 0.3, 0.6, s * 1.25, s * 1.0, shade);
        }
      } else if (pick < 0.74) {
        const s = 0.2 + 0.14 * size;
        scallop(solid, place(x, h + 0.005, z, yaw, -0.12, (tone - 0.5) * 0.3, s), SHELLS[Math.floor(tone * SHELLS.length)]);
        oval(decal, g, x + s * 0.22, z + s * 0.2, yaw, s * 1.1, s * 1.05, shade);
      } else {
        const s = 0.24 + 0.14 * size;
        starfish(solid, place(x, h + 0.005, z, yaw, 0, 0, s), STARS[Math.floor(tone * STARS.length)]);
        oval(decal, g, x + s * 0.1, z + s * 0.1, yaw, s * 0.8, s * 0.8, shade);
      }
    }
  }
  // footprints: a left and a right foot by turns along each trail, toes the way the walker went
  const P = (t: [number, number][], u: number): [number, number] => {
    const n = t.length - 1, f = Math.min(Math.max(u, 0), 0.9999) * n, i = Math.floor(f), w = f - i;
    const p0 = t[Math.max(i - 1, 0)], p1 = t[i], p2 = t[i + 1], p3 = t[Math.min(i + 2, n)];
    const cr = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * w + (2 * a - 5 * b + 4 * c - d) * w * w + (3 * b - a - 3 * c + d) * w * w * w);
    return [cr(p0[0], p1[0], p2[0], p3[0]), cr(p0[1], p1[1], p2[1], p3[1])];
  };
  for (const t of TRAILS) {
    let len = 0;
    for (let i = 1; i < t.length; i++) len += Math.hypot(t[i][0] - t[i - 1][0], t[i][1] - t[i - 1][1]);
    const steps = Math.floor(len / 0.5);
    for (let k = 0; k < steps; k++) {
      const u = (k + 0.5) / steps, [x0, z0] = P(t, u), [x1, z1] = P(t, u + 0.01);
      const hd = Math.atan2(x1 - x0, z1 - z0), side = k % 2 ? 1 : -1, wob = (rnd() - 0.5) * 0.06, turn = (rnd() - 0.5) * 0.3;
      const x = x0 + Math.cos(hd) * (0.13 * side + wob), z = z0 - Math.sin(hd) * (0.13 * side + wob);
      const h = g.upperAt(x, z);
      if (!(h > 0.45 && h < 3.2)) continue;
      // the oval's long axis lies along the heading
      oval(decal, g, x, z, hd + turn + side * 0.12, 0.095, 0.19, print);
      prints++;
    }
  }
  return { solid: solid.build(), decal: decal.build(), items, prints, tris: solid.tris + decal.tris };
}

/** The decals' material: the ground under an oval is multiplied by its tint, fading out with distance (an oval
 *  a pixel across would only shimmer). Blend is dst * src; alpha is left as the ground wrote it. */
function decalMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: /* glsl */ `
      varying vec3 vTint; varying float vDist;
      void main() {
        vTint = color;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vDist = length(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vTint; varying float vDist;
      void main() { gl_FragColor = vec4(mix(vec3(1.0), vTint, 1.0 - smoothstep(60.0, 110.0, vDist)), 1.0); }`,
  });
}

/** The shore's dressing as a group of two meshes for the upper world (gfx.ts adds it under the upper terrain). */
export function buildShore(g: ShoreGround): THREE.Group {
  const group = new THREE.Group();
  group.name = 'shore';
  if (!LOOK_NEW) return group;
  const b = buildShoreGeometry(g);
  const solid = new THREE.Mesh(b.solid, toonMaterial({ rim: 0.4 }));
  solid.receiveShadow = true;
  const decal = new THREE.Mesh(b.decal, decalMaterial());
  decal.renderOrder = -1; // before the sea's own blend, straight after the ground
  group.add(solid, decal);
  (globalThis as { __dwShore?: unknown }).__dwShore = { items: b.items, prints: b.prints, tris: b.tris };
  return group;
}
