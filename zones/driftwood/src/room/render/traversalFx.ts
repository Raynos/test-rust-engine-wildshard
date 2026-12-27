// @ts-nocheck
// What the traversal systems look like: vent heat columns, root-lift vines, zipline cables and
// their towers, Skimmer the manta and the diving bell. The sim lives in src/game/traversal.ts.

import * as THREE from 'three';
import type { Traversal } from '../../cuts/types.ts';
import type { GameWorld } from '../world/world.ts';
import { Builder, T, mixc } from './geo.ts';
import { hasKit, placeKit } from './kit/pieces.ts';
import type { KitPlace } from './kit/pieces.ts';
import { glowc } from './models/flora.ts';
import { WOOD } from './models/kit.ts';
import { TOON_PARS, U, toonMaterial } from './toon.ts';
import { LOOK_NEW } from './look.ts';
import { ISLES } from '../world/layout.ts';
import { PT } from '../../cuts/vfx.ts';
import type { Vfx } from '../../cuts/types.ts';
import { columnMat } from './worldFx.ts';
import type { WorldFx } from './worldFx.ts';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Emberpeak's molten seam (gap list r2; the peak's focal point). Behind each vent the rock is split from the
 *  vent's ledge to the next: a channel of molten rock lies on the face, white-yellow down its middle and orange
 *  at its banks, with plates of dark crust riding up it, thin cracks branching off into the rock, and a glow on
 *  the stone either side. One ribbon a vent, laid on the terrain (lane K3's fins leave this way bare), unlit:
 *  it still hazes with distance, and its light carries. */
const SEAM_MAT = (): THREE.ShaderMaterial => new THREE.ShaderMaterial({
  uniforms: { ...U },
  transparent: true, premultipliedAlpha: true, depthWrite: false, side: THREE.DoubleSide,
  polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  vertexShader: /* glsl */ `
    attribute float aEnd;
    varying vec2 vUv; varying vec3 vWPos; varying float vEnd;
    void main() { vUv = uv; vEnd = aEnd; vec4 w = modelMatrix * vec4(position, 1.0); vWPos = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D uNoiseTex;
    varying vec2 vUv; varying vec3 vWPos; varying float vEnd;
    ${TOON_PARS}
    void main() {
      float u = vUv.x, v = vUv.y;
      float wob = (texture2D(uNoiseTex, vec2(0.13, v * 0.011)).r - 0.5) * 0.7;
      float d = abs(u - wob);
      float wd = (0.2 + 0.2 * texture2D(uNoiseTex, vec2(0.61, v * 0.027)).g) * (0.45 + 0.55 * vEnd);
      float ch = 1.0 - smoothstep(wd - 0.05, wd, d);
      float core = 1.0 - smoothstep(wd * 0.2, wd * 0.62, d);
      // cracks branch off the channel and die out in the rock
      float bn = texture2D(uNoiseTex, vec2(u * 0.16 + 0.4, v * 0.019)).b;
      float bn2 = texture2D(uNoiseTex, vec2(u * 0.11 + 0.9, v * 0.031 + 0.5)).r;
      float reach = 1.0 - smoothstep(wd + 0.1, wd + 0.75, d);
      float br = max(1.0 - smoothstep(0.008, 0.024, abs(bn - 0.5)), (1.0 - smoothstep(0.006, 0.018, abs(bn2 - 0.47))) * 0.8) * reach * vEnd;
      // crust: dark plates that ride the flow, thicker toward the banks
      float cn = texture2D(uNoiseTex, vec2(u * 0.55 + 0.2, v * 0.05 - uTime * 0.016)).r;
      float cn2 = texture2D(uNoiseTex, vec2(u * 1.4, v * 0.13 - uTime * 0.016)).g;
      float crust = smoothstep(0.5, 0.55, cn * 0.7 + cn2 * 0.3 + (d / max(wd, 0.01) - 0.6) * 0.22) * ch;
      vec3 hot = mix(vec3(1.0, 0.2, 0.015), vec3(1.0, 0.6, 0.1), core);
      float beat = 0.9 + 0.1 * sin(uTime * 1.3 + v * 0.21);
      float halo = 1.0 - smoothstep(wd, wd + 0.8, d); halo *= halo * vEnd;
      // the channel covers the rock (and hazes as a surface does); the cracks' and the halo's light is added to it
      vec3 chC = applyAtmosphereGlow(vec3(0.07, 0.03, 0.025) * crust, hot * 2.3 * beat * (1.0 - crust) * (1.0 - uNight * 0.15), vWPos);
      vec3 add = vec3(1.0, 0.36, 0.04) * br * 1.5 + vec3(1.0, 0.24, 0.02) * halo * 0.5;
      float a = ch;
      if (max(a, max(br, halo)) < 0.01) discard;
      gl_FragColor = vec4(chC * ch + add * (1.0 - ch), a);
    }`,
});

/** One ribbon up the face behind each vent: from the vent's foot it climbs the rock toward the peak's axis.
 *  All of them are one geometry, so the seam is one draw. */
function seamGeometry(T: { upperAt(x: number, z: number): number }, vents: readonly { x: number; z: number; y0: number; y1: number }[], cx: number, cz: number, half: number): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], end: number[] = [], idx: number[] = [];
  for (const v of vents) {
  const base = pos.length / 3;
  let dx = cx - v.x, dz = cz - v.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
  const rows = Math.max(8, Math.round((v.y1 - v.y0) / 1.5));
  const ds: number[] = [];
  let d = 0;
  for (let i = 0; i <= rows; i++) {
    const y = v.y0 - 0.5 + ((v.y1 - v.y0) * i) / rows;
    while (d < 26 && T.upperAt(v.x + dx * d, v.z + dz * d) < y) d += 0.2;
    ds.push(d);
  }
  let run = base * 7.3, px = 0, py = 0, pz = 0;
  for (let i = 0; i <= rows; i++) {
    // the face is stepped where the grid is coarse: lay the ribbon on the mean of the rows round it
    const dm = (ds[Math.max(0, i - 2)] + ds[Math.max(0, i - 1)] + ds[i] + ds[Math.min(rows, i + 1)] + ds[Math.min(rows, i + 2)]) / 5 - 0.5;
    const x = v.x + dx * dm, z = v.z + dz * dm, y = v.y0 - 0.5 + ((v.y1 - v.y0) * i) / rows;
    if (i > 0) run += Math.hypot(x - px, y - py, z - pz);
    px = x; py = y; pz = z;
    const e = Math.min(1, i / 3, (rows - i) / 3);
    pos.push(x + dz * half, y, z - dx * half, x - dz * half, y, z + dx * half);
    uv.push(-1, run, 1, run); end.push(e, e);
    if (i < rows) idx.push(base + i * 2, base + i * 2 + 1, base + i * 2 + 2, base + i * 2 + 1, base + i * 2 + 3, base + i * 2 + 2);
  }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aEnd', new THREE.Float32BufferAttribute(end, 1));
  g.setIndex(idx);
  return g;
}

const UP = new THREE.Vector3(0, 1, 0);
export class TraversalFx {
  private readonly tie = new THREE.Vector3();
  readonly group = new THREE.Group();
  timber: THREE.BufferGeometry;
  private mats: THREE.ShaderMaterial[] = [];
  private manta = new THREE.Group();
  private wingL: THREE.Mesh; private wingR: THREE.Mesh; private tail: THREE.Mesh;
  /** she is in the pirates' nets here, held by these lines (null: she is free) */
  captive: { at: THREE.Vector3; lines: readonly THREE.Vector3[]; fight: number } | null = null;
  private readonly lines: THREE.Mesh[] = []; private snare!: THREE.Mesh;
  private mantaK = 0; private wasAir = false; private flap = 0;
  private pod: THREE.Mesh;
  private dome: THREE.Mesh;
  private domeK = 0;
  private t = 0; private acc = 0;
  private eul = new THREE.Euler(0, 0, 0, 'YXZ');

  private trav: Traversal;
  private world: GameWorld;
  private vfx: Vfx;
  private boat: () => { pos: THREE.Vector3; yaw: number } | null;
  constructor(scene: THREE.Scene, trav: Traversal, world: GameWorld, vfx: Vfx, worldFx: WorldFx, boat: () => { pos: THREE.Vector3; yaw: number } | null) { this.trav = trav; this.world = world; this.vfx = vfx; this.boat = boat;
    scene.add(this.group);
    const mat = toonMaterial({ rim: 0.7, side: THREE.DoubleSide });
    worldFx.addRisers(trav.risers.map((r) => ({ x: r.x, z: r.z, r: r.r, y0: r.floorY - 1, y1: r.topY })));

    // ---- vents: columns of hot air up the flank of Emberpeak
    for (const v of trav.vents) {
      const hh = v.y1 - v.y0;
      const m = columnMat(0xff7a2a, 0xffe08a, hh / (v.r * 5), 1, 10, 0.42);
      m.blending = THREE.AdditiveBlending;
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(v.r * 0.75, v.r * 1.15, hh, 10, 1, true), m);
      mesh.position.set(v.x, v.y0 + hh / 2, v.z); mesh.renderOrder = 12;
      this.group.add(mesh); this.mats.push(m);
    }
    if (LOOK_NEW) {
      const mesh = new THREE.Mesh(seamGeometry(world.terrain, trav.vents, ISLES.ember.x, ISLES.ember.z, 5.5), SEAM_MAT());
      mesh.renderOrder = 11; mesh.name = 'ember-seam';
      this.group.add(mesh);
    }
    const st = new Builder(81), kit: KitPlace[] = [];
    for (const v of trav.vents) {
      // a cracked chimney of black rock with a glowing throat
      st.lathe([[v.r * 1.7, -1.2], [v.r * 1.45, 0.25], [v.r * 1.05, 0.7], [v.r * 0.8, 0.5], [v.r * 0.7, -0.6]], 7, (p) => (Math.hypot(p.x - v.x, p.z - v.z) < v.r * 0.95 ? glowc(0xff6a2a, 1.2) : mixc(0x2a2228, 0x4a3838, Math.random())), T(v.x, v.y0, v.z), { jitter: 0.12 });
      for (let i = 0; i < 4; i++) { const a = i * 1.7 + v.x; st.octa(0.22, glowc(0xffb84a, 1.1), T(v.x + Math.cos(a) * v.r * 1.5, v.y0 + 0.5, v.z + Math.sin(a) * v.r * 1.5, 0, a, 0, 1, 1.6, 1)); }
    }

    // ---- root lifts: one great root from the island down into the Dry Deep, with a pod to ride
    for (const l of trav.lifts) {
      const curve = new THREE.CatmullRomCurve3(l.path.map((p) => V(p.x, p.y + 2.7, p.z)), false, 'catmullrom', 0.12);
      const pts = curve.getPoints(Math.max(24, Math.round(l.length / 3)));
      st.tube(pts, 0.5, 0.4, 6, (p) => mixc(0x9a6a44, 0x5aa860, Math.sin(p.y * 0.21 + p.x * 0.3) * 0.5 + 0.5), { jitter: 0.07 });
      // over open water the root walks on prop roots, like a mangrove
      for (let i = 1; i < pts.length - 1; i += 2) {
        const p = pts[i];
        if (p.y < 1 || p.y > 14) continue;
        const gy = this.world.groundAt(p.x, p.z, 400);
        if (gy > p.y - 3.2) continue;
        const side = i % 4 === 1 ? 1 : -1, q = pts[i + 1], tx = q.x - p.x, tz = q.z - p.z, tl = Math.hypot(tx, tz) || 1, nx = (-tz / tl) * side, nz = (tx / tl) * side;
        const foot = Math.max(gy, -6) - 0.4;
        // a timber trestle under the root when the Blender kit is loaded (render/kit/pieces.ts): the arch out of a
        // rope saddle and a leg stretched to the bed; a living prop root without it
        const arch = i % 4 === 1 ? 'root-arch-lantern' : 'root-arch', top = p.y - 0.2, leg = top - 2.7 - foot;
        if (hasKit(arch) && hasKit('root-leg') && leg > 0) {
          const X = V(nx, 0, nz), Y = V(0, 1, 0), Z = V(-nz, 0, nx);
          kit.push({ name: arch, m: new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(p.x, top, p.z) });
          kit.push({ name: 'root-leg', m: new THREE.Matrix4().makeBasis(X, Y.clone().multiplyScalar(leg), Z).setPosition(p.x + nx * 2.7, top - 2.7, p.z + nz * 2.7) });
        } else st.tube([V(p.x, p.y - 0.2, p.z), V(p.x + nx * 1.5, p.y - 0.9, p.z + nz * 1.5), V(p.x + nx * 2.4, (p.y + foot) / 2, p.z + nz * 2.4), V(p.x + nx * 2.7, foot, p.z + nz * 2.7)], 0.24, 0.13, 5, 0x8a5c3c, { jitter: 0.06 });
        if (Math.hypot(p.x - l.path[l.path.length - 1].x, p.z - l.path[l.path.length - 1].z) > 7) st.ico(0.75, 0, (c) => mixc(0x4f9a52, 0x8ad86a, c.y - p.y), T(p.x - nx * 0.2, p.y + 0.75, p.z - nz * 0.2, 0, i, 0, 1.25, 0.6, 1.25), { jitter: 0.1 });
      }
      for (let i = 2; i < pts.length - 1; i += 3) {
        const p = pts[i], k = (i * 7) % 5;
        st.octa(0.2, glowc(k % 2 ? 0x9fffe0 : 0xffe07a, 1.2), T(p.x + (k - 2) * 0.16, p.y - 0.55, p.z + ((k * 3) % 5 - 2) * 0.16, 0, i, 0, 1, 1.5, 1));
        if (k === 0) st.cone(0.5, 1.1, 4, 0x4f9a52, T(p.x, p.y + 0.2, p.z, 1.9, i, 0, 1, 1, 0.25));
      }
      // where the root meets the ground, top and bottom
      for (const e of [l.path[0], l.path[l.path.length - 1]]) {
        for (let i = 0; i < 3; i++) { const a = (i / 3) * 6.283 + e.x; st.tube([V(e.x + Math.cos(a) * 3.0, e.y - 0.3, e.z + Math.sin(a) * 3.0), V(e.x + Math.cos(a) * 2.5, e.y + 1.9, e.z + Math.sin(a) * 2.5), V(e.x + Math.cos(a) * 1.3, e.y + 3.1, e.z + Math.sin(a) * 1.3), V(e.x + Math.cos(a) * 0.2, e.y + 3.3, e.z + Math.sin(a) * 0.2)], 0.2, 0.12, 5, 0x7a5236, { jitter: 0.05 }); } // an open tripod, so the camera can always see in
        st.octa(0.3, glowc(0x9fffe0, 1.4), T(e.x, e.y + 3.3, e.z, 0, 0, 0, 1, 1.5, 1));
      }
    }

    // ---- ziplines: cable, end posts and whatever you climb to reach the handle
    const rope = 0x3a3028;
    for (const z of trav.zips) {
      st.tube(z.cable.map((c) => V(c.x, c.y + 0.12, c.z)), 0.06, 0.06, 4, rope);
      const a = z.cable[0], b = z.to;
      // landing post, braced
      const gy = this.ground(b.x, b.z);
      st.cyl(0.14, 0.2, b.y + 0.9 - gy, 6, WOOD.dark, T(b.x, gy, b.z), { jitter: 0.04 }).box(0.9, 0.12, 0.12, WOOD.drift, T(b.x, b.y + 0.4, b.z)).octa(0.16, glowc(0xffe07a, 1), T(b.x, b.y + 1.1, b.z));
      // launch: a post, or the mast you climbed
      const cl = z.climb;
      if (!cl) { const g0 = Math.max(this.ground(a.x, a.z), a.y - 3.2); st.cyl(0.12, 0.16, a.y + 0.6 - g0, 6, WOOD.dark, T(a.x, g0, a.z), { jitter: 0.04 }).box(0.9, 0.12, 0.12, WOOD.drift, T(a.x, a.y + 0.3, a.z)); }
      else {
        for (let i = 0; i + 1 < cl.length; i++) {
          const p = cl[i], q = cl[i + 1], d = q.clone().sub(p), len = d.length();
          if (Math.abs(d.y) > len * 0.8) {
            // a pole with pegs, like a ship's mast
            const y0 = i === 0 ? this.ground(p.x, p.z) - 0.5 : p.y, h = q.y + 2.6 - y0;
            if (hasKit('climb-ladder')) {
              // (kit: a ladder on the mast, in three-metre lengths stretched to fit; its rungs face the climber)
              const n = Math.max(1, Math.round(h / 3));
              for (let k = 0; k < n; k++) kit.push({ name: 'climb-ladder', m: T(p.x - 0.42, y0 + (h / n) * k, p.z, 0, Math.PI / 2, 0, 1, h / n / 3, 1) });
            } else {
              st.cyl(0.16, 0.3, h, 7, WOOD.dark, T(p.x - 0.42, y0, p.z, 0, 0, 0), { jitter: 0.03 });
              for (let y = y0 + 0.8, k = 0; y < q.y + 1; y += 0.75, k++) st.box(0.62, 0.07, 0.09, k % 4 ? WOOD.drift : WOOD.pale, T(p.x - 0.12, y, p.z, 0, k * 0.9, 0));
            }
            for (let y = y0 + 8; y < q.y; y += 12) st.lathe([[0.36, 0], [0.4, 0.12], [0.36, 0.24]], 7, 0xd9a03a, T(p.x - 0.42, y, p.z));
          } else st.tube([V(p.x - 0.42, p.y + 2.5, p.z), V(q.x, q.y + 2.3, q.z)], 0.2, 0.14, 6, WOOD.dark);
        }
        st.cyl(1.0, 0.8, 0.14, 8, WOOD.drift, T(a.x, a.y - 2.05, a.z), { jitter: 0.04 }).cyl(0.1, 0.12, 2.8, 5, WOOD.dark, T(a.x + 0.7, a.y - 2, a.z)).box(1.6, 0.12, 0.12, WOOD.dark, T(a.x + 0.1, a.y + 0.3, a.z));
        st.quad(V(a.x + 0.7, a.y + 0.7, a.z), V(a.x + 0.7, a.y + 0.2, a.z), V(a.x + 1.8, a.y + 0.45, a.z + 0.2), V(a.x + 1.8, a.y + 0.6, a.z + 0.2), 0xd9483a, true);
      }
    }
    // (the lifts, lines and chimneys span the zone: in cells, so only what is in view draws, and casts)
    // (the zone cuts them itself: ways.ts)
    this.timber = placeKit(st.build(), kit);

    // ---- the pod that carries you along a root
    this.pod = new THREE.Mesh(new Builder(82).lathe([[0.001, -0.25], [0.75, -0.05], [0.95, 0.35], [0.8, 0.5]], 7, (p) => mixc(0x3f7a4a, 0x7ac85a, p.y + 0.3), T(), { jitter: 0.05 })
      .tube([V(0.7, 0.4, 0), V(0.4, 1.8, 0), V(0, 2.7, 0)], 0.09, 0.07, 4, 0x5a3e2a).tube([V(-0.7, 0.4, 0), V(-0.4, 1.8, 0), V(0, 2.7, 0)], 0.09, 0.07, 4, 0x5a3e2a)
      .octa(0.2, glowc(0x9fffe0, 1.4), T(0, 2.3, 0, 0, 0, 0, 1, 1.5, 1)).build(), mat);
    this.pod.visible = false; this.group.add(this.pod);

    // ---- Skimmer
    const body = new Builder(83), back = (p: THREE.Vector3) => (p.y < -0.02 ? 0xf4f8ff : mixc(0x24408a, 0x3a6ac8, Math.max(0, Math.min(1, p.z * 0.3 + 0.5))));
    body.ico(1, 1, back, T(0, 0, 0.1, 0, 0, 0, 1.25, 0.3, 1.9), { jitter: 0.04 });
    for (const s of [1, -1]) {
      body.cone(0.2, 0.9, 4, 0x24408a, T(0.45 * s, -0.02, 1.9, 1.35, 0, -0.25 * s, 1, 1, 0.5));          // cephalic fins
      body.ico(0.12, 0, 0x0a0a18, T(0.72 * s, 0.1, 1.35)).ico(0.05, 0, 0xffffff, T(0.76 * s, 0.14, 1.42));
      for (let i = 0; i < 3; i++) body.octa(0.1, glowc(0x7ffff0, 1.2), T((0.3 + i * 0.22) * s, 0.27 - i * 0.03, 0.3 - i * 0.5));
    }
    const bodyM = new THREE.Mesh(body.build(), mat); bodyM.castShadow = true;
    const wing = (s: number) => {
      const b = new Builder(84);
      // +X is out along the wing
      b.quad(V(0, 0.08, 1.5), V(3.9 * s, 0.02, 0.2), V(1.9 * s, 0, -1.0), V(0, 0.06, -1.5), mixc(0x24408a, 0x3a6ac8, 0.5), true);
      b.quad(V(0, -0.06, 1.5), V(3.9 * s, -0.02, 0.2), V(1.9 * s, -0.04, -1.0), V(0, -0.08, -1.5), 0xf4f8ff, true);
      b.quad(V(3.9 * s, 0.03, 0.2), V(4.5 * s, 0.03, -0.5), V(3.2 * s, 0.03, -0.4), V(3.0 * s, 0.03, -0.1), glowc(0x7ffff0, 0.8), true);
      const m = new THREE.Mesh(b.build(), mat); m.castShadow = true; m.position.set(0.85 * s, 0.02, 0.1);
      return m;
    };
    this.wingL = wing(1); this.wingR = wing(-1);
    this.tail = new THREE.Mesh(new Builder(85).tube([V(0, 0, 0), V(0, 0.05, -1.6), V(0, 0, -3.4)], 0.12, 0.02, 4, 0x24408a).build(), mat);
    this.tail.position.set(0, 0, -1.7);
    this.manta.add(bodyM, this.wingL, this.wingR, this.tail);
    this.manta.visible = false;
    this.group.add(this.manta);
    // Marin's harness, a red strap over her shoulders; and the net she is caught in, with a line to each anchor
    const hoop: THREE.Vector3[] = [];
    for (let i = 0; i <= 18; i++) { const a = (i / 18) * Math.PI * 2; hoop.push(V(Math.cos(a) * 1.27, 0.03 + Math.sin(a) * 0.35, 0.55)); }
    this.manta.add(new THREE.Mesh(new Builder(87).tube(hoop, 0.1, 0.1, 5, 0xe2382e).build(), mat));
    const cord = new THREE.MeshBasicMaterial({ color: 0xb89a62 });
    this.snare = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshBasicMaterial({ color: 0xc9ad74, wireframe: true, transparent: true, opacity: 0.75 }));
    this.snare.scale.set(2.7, 0.55, 2.3); this.snare.visible = false; this.manta.add(this.snare);
    for (let i = 0; i < 4; i++) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1, 5), cord); l.visible = false; this.lines.push(l); this.group.add(l); }

    // ---- the diving bell: a glass dome that seals over the Sandpiper
    const dm = new THREE.MeshBasicMaterial({ color: 0xbff4ff, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(3.6, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.58), dm);
    this.dome.renderOrder = 13;
    const ring = new THREE.Mesh(new Builder(86).lathe([[3.5, -0.75], [3.68, -0.6], [3.68, -0.35], [3.5, -0.2]], 10, 0xd9a03a).lathe([[0.5, 3.5], [0.62, 3.62], [0.3, 3.9], [0.001, 3.95]], 6, 0xd9a03a).build(), mat);
    this.dome.add(ring);
    this.dome.scale.set(1, 1.05, 1.5);
    this.dome.visible = false;
    this.group.add(this.dome);
  }

  private ground(x: number, z: number): number { return Math.max(-3, this.world.groundAt(x, z, 400)); }

  update(dt: number, cam: THREE.Vector3): void {
    this.t += dt; this.acc += dt;
    const tr = this.trav, vfx = this.vfx;
    for (const m of this.mats) m.uniforms.uT.value = this.t * 1.6;

    // vents breathe embers
    if (this.acc > 0.06) {
      this.acc = 0;
      for (const v of tr.vents) {
        if (Math.abs(cam.x - v.x) + Math.abs(cam.z - v.z) > 150) continue;
        const a = Math.random() * 6.283, d = Math.random() * v.r * 0.8;
        vfx.p(PT.glow, v.x + Math.cos(a) * d, v.y0 + 0.4 + Math.random() * 3, v.z + Math.sin(a) * d, 0, 9 + Math.random() * 6, 0, 1.2 + Math.random(), Math.random() < 0.5 ? 0xff8a2a : 0xffd24a, 0.22, 0.02, 0, 0.1, true);
        if (Math.random() < 0.3) vfx.p(PT.puff, v.x + Math.cos(a) * d, v.y0 + 0.5, v.z + Math.sin(a) * d, Math.cos(a), 5, Math.sin(a), 1.4, 0x5a4a50, 0.4, 1.3, 0, 0.6, false);
      }
    }

    // root lift pod
    const L = tr.lift;
    this.pod.visible = L.active;
    if (L.active) {
      this.pod.position.copy(L.pos);
      this.pod.rotation.y += dt * 0.6;
      if (Math.random() < dt * 14) vfx.p(PT.star, L.pos.x + (Math.random() - 0.5), L.pos.y + Math.random() * 2.4, L.pos.z + (Math.random() - 0.5), 0, -1.5 * L.dir, 0, 0.7, 0x9fffe0, 0.2, 0, 0, 0, true);
    }

    // Skimmer
    const M = tr.manta;
    const C = M.active ? null : this.captive;
    this.snare.visible = !!C;
    this.lines.forEach((l, i) => { const a = C?.lines[i]; l.visible = !!a && this.manta.visible; });
    this.mantaK += ((M.active || C ? 1 : 0) - this.mantaK) * Math.min(1, dt * 4);
    if (C) {
      // she heaves against it, harder with every line that goes, then hangs and gets her breath
      const near = Math.abs(cam.x - C.at.x) + Math.abs(cam.z - C.at.z) < 160;
      this.manta.visible = near; this.mantaK = 1;
      if (near) {
        const heave = Math.max(0, Math.sin(this.t * 0.9)) ** 3 * (0.5 + C.fight);
        this.manta.position.set(C.at.x + Math.sin(this.t * 7) * 0.1 * heave, C.at.y + Math.sin(this.t * 0.7) * 0.25 + heave * 0.5, C.at.z);
        this.manta.rotation.set(-0.12 - heave * 0.35, Math.PI + Math.sin(this.t * 0.4) * 0.18, Math.sin(this.t * 5) * 0.16 * heave);
        this.manta.scale.setScalar(1);
        this.flap += dt * (1.1 + heave * 7);
        const amp = 0.14 + heave * 0.3;
        this.wingL.rotation.z = -0.18 + Math.sin(this.flap) * amp; this.wingR.rotation.z = 0.18 - Math.sin(this.flap) * amp;
        this.tail.rotation.y = Math.sin(this.flap * 0.5) * 0.3;
        if (Math.random() < dt * (2 + heave * 22)) vfx.bubbles(C.at.x + (Math.random() - 0.5) * 6, C.at.y + 0.3, C.at.z + (Math.random() - 0.5) * 3, 1);
        C.lines.forEach((a, i) => {
          const l = this.lines[i], b = this.manta.position; if (!l) return;
          l.position.copy(a).lerp(b, 0.5); l.scale.y = a.distanceTo(b);
          l.quaternion.setFromUnitVectors(UP, this.tie.copy(b).sub(a).normalize());
        });
      }
    } else this.manta.visible = this.mantaK > 0.02;
    if (!C && this.manta.visible) {
      this.manta.position.copy(M.pos);
      this.eul.set(-M.pitch, M.yaw, -M.roll);
      this.manta.quaternion.setFromEuler(this.eul);
      this.manta.scale.setScalar(Math.max(0.01, this.mantaK));
      this.flap += dt * (2.2 + M.speed * 0.22 + (M.boosting ? 2.5 : 0));
      const amp = M.airborne ? 0.12 : 0.34 + (M.boosting ? 0.12 : 0), base = M.airborne ? -0.28 : 0;
      this.wingL.rotation.z = base + Math.sin(this.flap) * amp; this.wingR.rotation.z = -base - Math.sin(this.flap) * amp;
      this.tail.rotation.y = Math.sin(this.flap * 0.5) * 0.25; this.tail.rotation.x = Math.sin(this.flap - 1) * 0.12;
      if (M.airborne !== this.wasAir) { vfx.splash(M.pos.x, this.world.sea.level, M.pos.z, 2.2); this.wasAir = M.airborne; }
      if (M.active && !M.airborne && Math.random() < dt * (6 + M.speed * 1.4)) vfx.bubbles(M.pos.x - Math.sin(M.yaw) * 2.5 + (Math.random() - 0.5) * 5, M.pos.y + 0.2, M.pos.z - Math.cos(M.yaw) * 2.5 + (Math.random() - 0.5) * 5, 1, 0.5);
      if (M.boosting && Math.random() < dt * 30) vfx.p(PT.streak, M.pos.x + (Math.random() - 0.5) * 6, M.pos.y + (Math.random() - 0.5) * 2, M.pos.z + (Math.random() - 0.5) * 6, -Math.sin(M.yaw) * 14, 0, -Math.cos(M.yaw) * 14, 0.35, 0xbffff8, 0.12, 0.02, 0, 0, true);
    }

    // diving bell
    const B = tr.bell, boat = this.boat();
    this.domeK += ((B.phase !== 'idle' ? 1 : 0) - this.domeK) * Math.min(1, dt * 3);
    this.dome.visible = this.domeK > 0.02 && !!boat;
    if (this.dome.visible && boat) {
      this.dome.position.set(boat.pos.x, boat.pos.y + 0.9 + (1 - this.domeK) * 3, boat.pos.z);
      this.dome.rotation.y = boat.yaw;
      (this.dome.material as THREE.MeshBasicMaterial).opacity = 0.22 * this.domeK;
      if ((B.phase === 'down' || B.phase === 'up') && Math.random() < dt * 40) vfx.bubbles(boat.pos.x + (Math.random() - 0.5) * 6, boat.pos.y + Math.random() * 3, boat.pos.z + (Math.random() - 0.5) * 6, 1, 0.7);
    }
  }
}
