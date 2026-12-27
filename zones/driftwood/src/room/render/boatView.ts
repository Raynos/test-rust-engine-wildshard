// The Sandpiper: a chunky toy sailboat. Hull is one mesh, the rig (sails, boom) swings and fills.
// Boat frame: +Z bow, +X port (left), +Y up; origin at the waterline amidships.
// The hull mesh is the Blender kit's `sandpiper-hull` (tools/blender/sets/port.py: lapped strakes to the same
// stations, deck, thwart, mast, bowsprit, standing rigging, cargo) when the kit is loaded, else the code hull
// below. The sails, boom, pennant, lantern, rudder and tiller stay this file's own meshes: they move.

import * as THREE from 'three';
import { Wake } from './wake.ts';
import { Builder, T, mixc } from './geo.ts';
import { kitGeometry } from './kit/pieces.ts';
import { glowc } from './models/flora.ts';
import { toonMaterial } from './toon.ts';
import { PT } from '../../cuts/vfx.ts';
import type { Vfx } from '../../cuts/types.ts';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// stations: z, half-beam, keel depth, gunwale height
const ST: [number, number, number, number][] = [
  [-2.45, 0.7, -0.22, 0.62], [-1.5, 0.98, -0.46, 0.56], [-0.3, 1.06, -0.55, 0.52], [0.9, 0.94, -0.5, 0.54], [1.8, 0.58, -0.36, 0.64], [2.4, 0.2, -0.12, 0.8], [2.78, 0.02, 0.34, 0.98],
];

function hullGeo(): THREE.BufferGeometry {
  const b = new Builder(301);
  const RED = 0xd9483a, CREAM = 0xfff0d8, TRIM = 0x7a5236, DECK = 0xcf9e66;
  const sec = (s: [number, number, number, number]) => {
    const [z, hb, keel, gy] = s;
    return [V(hb, gy, z), V(hb * 0.98, 0.16, z), V(hb * 0.62, keel * 0.72, z), V(0, keel, z), V(-hb * 0.62, keel * 0.72, z), V(-hb * 0.98, 0.16, z), V(-hb, gy, z)];
  };
  for (let i = 0; i < ST.length - 1; i++) {
    const a = sec(ST[i]), c = sec(ST[i + 1]);
    for (let k = 0; k < 6; k++) {
      const upper = k === 0 || k === 5;
      const col = upper ? mixc(CREAM, 0xe8d8c0, (i % 2) * 0.5) : mixc(RED, 0xb83a34, k === 2 || k === 3 ? 0.5 : 0.1 + (i % 2) * 0.15);
      b.quad(a[k], c[k], c[k + 1], a[k + 1], col, true);
    }
    // gunwale trim and deck
    const ga = ST[i], gc = ST[i + 1];
    for (const sx of [1, -1]) {
      b.quad(V(sx * ga[1], ga[3], ga[0]), V(sx * gc[1], gc[3], gc[0]), V(sx * gc[1] * 0.86, gc[3] + 0.05, gc[0]), V(sx * ga[1] * 0.86, ga[3] + 0.05, ga[0]), TRIM, true);
      b.quad(V(sx * ga[1] * 0.86, ga[3] + 0.05, ga[0]), V(sx * gc[1] * 0.86, gc[3] + 0.05, gc[0]), V(sx * gc[1] * 0.86, 0.45, gc[0]), V(sx * ga[1] * 0.86, 0.45, ga[0]), 0x9a6a44, true);
    }
    b.quad(V(ga[1] * 0.86, 0.45, ga[0]), V(gc[1] * 0.86, 0.45, gc[0]), V(-gc[1] * 0.86, 0.45, gc[0]), V(-ga[1] * 0.86, 0.45, ga[0]), mixc(DECK, 0xb98a56, (i % 2) * 0.6), true);
  }
  // transom
  const t = sec(ST[0]);
  b.quad(t[0], t[1], t[5], t[6], CREAM, true).quad(t[1], t[2], t[4], t[5], RED, true).quad(t[2], t[3], t[3], t[4], RED, true);
  // foredeck, bench, mast step, cleats
  b.box(1.0, 0.07, 1.0, 0xb98a56, T(0, 0.6, 1.75, 0, 0, 0), { jitter: 0.06 });
  b.box(1.7, 0.08, 0.34, 0xb07a4c, T(0, 0.62, -1.25), { jitter: 0.06 });
  b.box(0.34, 0.2, 0.34, TRIM, T(0, 0.5, 0.55));
  b.cyl(0.075, 0.095, 5.3, 6, 0x9a6a44, T(0, 0.45, 0.55), { jitter: 0.05 });
  b.cyl(0.05, 0.05, 0.3, 5, 0xffc83a, T(0, 5.7, 0.55));
  // bowsprit and figurehead bird
  b.cyl(0.04, 0.055, 1.3, 5, TRIM, T(0, 0.92, 2.5, 1.25, 0, 0));
  b.octa(0.16, 0xfff8e8, T(0, 1.32, 3.62, 0, 0, 0, 0.8, 0.9, 1.4)).cone(0.05, 0.22, 4, 0xffa23a, T(0, 1.34, 3.8, Math.PI / 2, 0, 0));
  // the rudder post; the blade and the tiller swing on it (BoatView.helm)
  b.cyl(0.045, 0.045, 0.3, 5, TRIM, T(0, 0.62, -2.62));
  // cargo: crate, barrel, coiled rope, oar
  b.box(0.42, 0.36, 0.42, 0xc9955f, T(0.42, 0.63, 0.0, 0, 0.3, 0), { jitter: 0.07 }).box(0.44, 0.05, 0.44, TRIM, T(0.42, 0.72, 0.0, 0, 0.3, 0));
  b.cyl(0.19, 0.19, 0.42, 7, 0xa8703c, T(-0.5, 0.45, 0.25), { jitter: 0.07 }).cyl(0.2, 0.2, 0.05, 7, 0x5a6478, T(-0.5, 0.58, 0.25)).cyl(0.2, 0.2, 0.05, 7, 0x5a6478, T(-0.5, 0.74, 0.25));
  b.lathe([[0.2, 0], [0.26, 0.05], [0.2, 0.1]], 7, 0xe8dcc0, T(0.45, 0.46, 1.1));
  b.cyl(0.025, 0.025, 1.9, 4, 0xb07a4c, T(-0.82, 0.62, -1.6, Math.PI / 2 - 0.05, 0.08, 0)).box(0.04, 0.5, 0.16, 0xb07a4c, T(-0.75, 0.66, 0.5, Math.PI / 2 - 0.05, 0.08, 0));
  // stays
  for (const sx of [1, -1]) b.tube([V(0, 5.5, 0.55), V(sx * 0.95, 0.6, -0.1)], 0.02, 0.02, 3, 0xe8dcc0);
  b.tube([V(0, 5.5, 0.55), V(0, 1.05, 3.1)], 0.02, 0.02, 3, 0xe8dcc0);
  return b.build();
}

/** the rudder blade and the tiller, built about the rudder head (0, 0.72, -2.62): the tiller runs forward along +z, 1 m */
function helmGeo(): { rudder: THREE.BufferGeometry; tiller: THREE.BufferGeometry } {
  const r = new Builder(305), t = new Builder(306);
  r.box(0.06, 0.95, 0.42, 0x7a5236, T(0, -0.67, -0.02, 0.08, 0, 0));
  t.cyl(0.03, 0.036, 1.0, 5, 0x9a6a44, T(0, 0, 0.5, Math.PI / 2, 0, 0)).octa(0.05, 0x7a5236, T(0, 0, 1.0));
  return { rudder: r.build(), tiller: t.build() };
}

function sailGeo(big: boolean): THREE.BufferGeometry {
  // mainsail in the rig frame: luff on the mast (z=0), boom runs back to -z; belly bulges to +x
  const b = new Builder(302);
  const H = big ? 4.9 : 4.3, L = big ? 2.9 : 2.5, N = 6, Mx = 5;
  const P = (u: number, v: number) => { const w = L * (1 - v) * u; const belly = Math.sin(u * Math.PI * 0.85) * Math.sin(Math.min(1, v * 1.1 + 0.12) * Math.PI) * 0.42 * (1 - v * 0.4); return V(belly, 0.15 + v * H, -w); };
  for (let j = 0; j < N; j++) for (let i = 0; i < Mx; i++) {
    const u0 = i / Mx, u1 = (i + 1) / Mx, v0 = j / N, v1 = (j + 1) / N;
    const stripe = j === 2 || (big && j === 4);
    const col = stripe ? mixc(0xe8483a, 0xd03c34, i / Mx) : mixc(0xfff6e0, 0xf0e0c0, (i + j) % 2 ? 0.5 : 0);
    b.quad(P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1), col, true);
  }
  // the emblem: a sun disc on the stripe-free panel
  b.cyl(0.42, 0.42, 0.02, 8, 0xffc83a, T(0.36, 1.25, -0.95, 0, 0, Math.PI / 2));
  // boom
  b.cyl(0.045, 0.055, L + 0.25, 5, 0x9a6a44, T(0, 0.12, 0.1, -Math.PI / 2, 0, 0));
  return b.build();
}

function jibGeo(): THREE.BufferGeometry {
  const b = new Builder(303);
  const top = V(0, 4.9, 0.6), tack = V(0, 1.0, 3.0), clew = V(0.0, 1.05, 0.8);
  const N = 4;
  const P = (u: number, v: number) => { const a = tack.clone().lerp(top, v), c = clew.clone().lerp(top, v); const p = a.lerp(c, u); p.x += Math.sin(u * Math.PI) * Math.sin(Math.min(1, v + 0.15) * Math.PI) * 0.3; return p; };
  for (let j = 0; j < N; j++) for (let i = 0; i < 3; i++) b.quad(P(i / 3, j / N), P((i + 1) / 3, j / N), P((i + 1) / 3, (j + 1) / N), P(i / 3, (j + 1) / N), (i + j) % 2 ? 0xfff6e0 : 0xf2e4c8, true);
  return b.build();
}

export interface BoatLike {
  pos: THREE.Vector3; quat: THREE.Quaternion; yaw: number; speed: number; sailAmount: number; wake: number; bigSail: boolean; grounded: boolean; airborne: boolean;
  local(f: number, r: number, u: number, out: THREE.Vector3): THREE.Vector3;
}

export class BoatView {
  readonly root = new THREE.Group();
  private rig = new THREE.Group();
  private sail: THREE.Mesh; private jib: THREE.Mesh; private flag: THREE.Mesh; private lantern: THREE.Mesh;
  private big = false;
  private tack = 1; private swing = 0; private fill = 0;
  /** the sails on damped springs (bible §8.4 secondary motion): the boom's swing, the belly's breath, the flag's throw */
  private swingV = 0; private belly = 0; private bellyV = 0; private flagA = 0; private flagV = 0; private lastSpeed = 0; private lastYaw = 0;
  private t = 0; private wakeT = 0;
  private a = new THREE.Vector3(); private b = new THREE.Vector3();
  /** the helm: the rudder blade swings on its post, and the tiller reaches to the helmsman's hand */
  private helm = new THREE.Group(); private rudder: THREE.Mesh; private tiller: THREE.Mesh; private helmYaw = 0; private helmPitch = 0; private helmLen = 1;
  private mat = toonMaterial({ rim: 0.55, side: THREE.DoubleSide });
  private hull: THREE.Mesh; private kitHull = false;
  lanternOn = false;

  private wake: Wake | null = null;

  private vfx: Vfx;
  constructor(vfx: Vfx, scene?: THREE.Scene, surface?: (x: number, z: number) => number) { this.vfx = vfx;
    if (scene && surface) this.wake = new Wake(scene, surface, 0.7);
    const kit = kitGeometry('sandpiper-hull');
    const hull = this.hull = new THREE.Mesh(kit ?? hullGeo(), this.mat); this.kitHull = !!kit;
    hull.castShadow = true; hull.receiveShadow = true;
    this.sail = new THREE.Mesh(sailGeo(false), this.mat); this.sail.castShadow = true;
    this.jib = new THREE.Mesh(jibGeo(), this.mat); this.jib.castShadow = true;
    this.rig.position.set(0, 1.05, 0.55);
    this.rig.add(this.sail);
    const fb = new Builder(304);
    // a long masthead pennant, tapering to a forked tail (six lengths, so the flap in the shader runs down it)
    { const n = 6, l = 0.28, h = (i: number) => 0.2 - i * 0.026;
      for (let i = 0; i < n - 1; i++) fb.quad(V(0, h(i), -i * l), V(0, -h(i), -i * l), V(0, -h(i + 1), -(i + 1) * l), V(0, h(i + 1), -(i + 1) * l), i % 2 ? 0xe8483a : 0xff6a4a, true);
      const z0 = -(n - 1) * l, z1 = -n * l - 0.12, hh = h(n - 1);
      for (const sy of [1, -1]) fb.quad(V(0, sy * hh, z0), V(0, 0, z0), V(0, sy * 0.02, z0 - l * 0.45), V(0, sy * (hh + 0.05), z1), 0xe8483a, true); }
    this.flag = new THREE.Mesh(fb.build(), toonMaterial({ rim: 0.3, side: THREE.DoubleSide, vertexPars: 'uniform float uFlap;', vertexExtra: 'transformed.x += sin(uTime * 9.0 + position.z * 5.0) * position.z * -0.35;' }));
    this.flag.position.set(0, 5.82, 0.55);
    const lb = new Builder(305).cyl(0.03, 0.03, 0.7, 4, 0x3a3a48, T(0, 0.9, 2.55)).box(0.2, 0.26, 0.2, glowc(0xffd88a, 1.5), T(0, 1.55, 2.55)).cone(0.18, 0.14, 4, 0x3a3a48, T(0, 1.68, 2.55, 0, Math.PI / 4, 0));
    this.lantern = new THREE.Mesh(lb.build(), this.mat); this.lantern.visible = false;
    const hg = helmGeo();
    this.rudder = new THREE.Mesh(hg.rudder, this.mat); this.tiller = new THREE.Mesh(hg.tiller, this.mat);
    this.rudder.castShadow = this.tiller.castShadow = true;
    this.helm.position.set(0, 0.72, -2.62);
    this.root.add(this.helm, this.rudder);
    this.rudder.position.copy(this.helm.position);
    this.helm.add(this.tiller);
    this.root.add(hull, this.rig, this.jib, this.flag, this.lantern);
    this.root.visible = false;
  }

  update(dt: number, boat: BoatLike | null, steer: number, manned: boolean, hand?: THREE.Vector3 | null): void {
    if (!boat) { this.root.visible = false; return; }
    this.root.visible = true;
    // (a view made before the kit had loaded takes the kit's hull once it has)
    if (!this.kitHull) { const kit = kitGeometry('sandpiper-hull'); if (kit) { this.hull.geometry.dispose(); this.hull.geometry = kit; this.kitHull = true; } }
    this.t += dt;
    if (boat.bigSail !== this.big) { this.big = boat.bigSail; this.sail.geometry.dispose(); this.sail.geometry = sailGeo(this.big); }
    this.lantern.visible = this.lanternOn;
    this.root.position.copy(boat.pos);
    this.root.quaternion.copy(boat.quat);
    // the tiller goes where the helmsman's hand is (it is laid after the hero's pose), else it lies amidships with the helm
    let yaw = -steer * 0.45, pitch = 0.12, len = 1;
    if (manned && hand) {
      this.root.updateMatrixWorld();
      const d = this.root.worldToLocal(this.a.copy(hand)).sub(this.helm.position), flat = Math.hypot(d.x, d.z);
      if (d.z > 0.3 && flat < 2.4) { yaw = Math.atan2(d.x, d.z); pitch = -Math.atan2(d.y - 0.02, flat); len = Math.min(2.0, Math.max(0.8, d.length() - 0.03)); }
    }
    const k = Math.min(1, dt * 18);
    this.helmYaw += (Math.max(-0.7, Math.min(0.7, yaw)) - this.helmYaw) * k; this.helmPitch += (pitch - this.helmPitch) * k; this.helmLen += (len - this.helmLen) * k;
    this.helm.rotation.set(this.helmPitch, this.helmYaw, 0, 'YXZ');
    this.tiller.scale.set(1, 1, this.helmLen);
    this.rudder.rotation.y = this.helmYaw;
    // the sail fills as the boat gathers way and swings to the leeward side of a turn
    const want = manned ? Math.max(0.25, boat.sailAmount) : 0.12;
    this.fill += (want - this.fill) * Math.min(1, dt * 3);
    if (Math.abs(steer) > 0.25) this.tack = steer > 0 ? 1 : -1;
    // the boat's turn and its change of speed throw the boom and the sail's belly about; springs bring them back
    const yawRate = dt > 0 ? Math.atan2(Math.sin(boat.yaw - this.lastYaw), Math.cos(boat.yaw - this.lastYaw)) / dt : 0;
    const acc = dt > 0 ? (boat.speed - this.lastSpeed) / dt : 0;
    this.lastYaw = boat.yaw; this.lastSpeed = boat.speed;
    const sw = this.tack * (0.32 + this.fill * 0.22) + Math.sin(this.t * 1.3) * 0.03 - Math.max(-1.2, Math.min(1.2, yawRate)) * 0.12;
    this.swingV += ((sw - this.swing) * 9 - this.swingV * 3.2) * dt; this.swing += this.swingV * dt;
    this.rig.rotation.y = this.swing;
    this.bellyV += ((Math.max(-6, Math.min(6, acc)) * 0.025 - this.belly) * 40 - this.bellyV * 5) * dt; this.belly += this.bellyV * dt;
    const luff = 1 + Math.sin(this.t * 7) * 0.05 * (1 - this.fill) + this.belly;
    this.sail.scale.set(this.tack * (0.25 + this.fill * 0.9) * luff, 0.3 + this.fill * 0.7, 1);
    this.jib.scale.set(this.tack * (0.3 + this.fill * 0.9) * (1 + this.belly * 1.4), 1, 1);
    this.jib.visible = this.fill > 0.2;
    this.flagV += ((-this.swing * 0.5 - Math.max(-1.2, Math.min(1.2, yawRate)) * 0.35 - this.flagA) * 30 - this.flagV * 4) * dt; this.flagA += this.flagV * dt;
    this.flag.rotation.y = this.flagA;

    // ---- wake and spray
    const sp = Math.abs(boat.speed);
    if (sp > 1.5 && !boat.airborne) {
      this.wakeT -= dt * sp;
      const k = Math.min(1, sp / 13);
      // bow spray, both sides
      for (const side of [1, -1]) {
        if (Math.random() < dt * 60 * k) {
          boat.local(2.3, side * 0.35, 0.05, this.a);
          boat.local(1.2, side * 3.2, 1.6, this.b).sub(boat.pos);
          const s = (1.2 + Math.random() * 1.8) * k;
          this.vfx.p(PT.drop, this.a.x, this.a.y, this.a.z, this.b.x * s * 0.6, this.b.y * s + 1, this.b.z * s * 0.6, 0.5 + Math.random() * 0.3, 0xffffff, 0.14 + Math.random() * 0.12, 0.03, 12, 0.5, false);
        }
      }
      // a few sparkles off the stern
      if (this.wakeT <= 0) {
        this.wakeT = 1.1;
        boat.local(-2.6, (Math.random() - 0.5) * 1.2, 0.1, this.a);
        this.vfx.p(PT.drop, this.a.x, this.a.y, this.a.z, (Math.random() - 0.5) * 1.5, 1.6 + Math.random() * 1.5, (Math.random() - 0.5) * 1.5, 0.45, 0xffffff, 0.09 + Math.random() * 0.06, 0.02, 10, 0.5, false);
      }
    }
    if (this.wake) {
      boat.local(-2.2, 0, 0, this.a);
      this.wake.update(dt, this.a.x, this.a.z, boat.yaw, Math.min(1, Math.max(0, (sp - 1.2) / 9)), !boat.airborne && !boat.grounded);
    }
  }
}
