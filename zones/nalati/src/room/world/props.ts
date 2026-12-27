// Everything people built in the zone: the white felt yurts of Aq Bulaq, the
// corral, the ribbon pole, the Künes bridge, the barrow door, standing stones,
// balbals, cairns, road gates. Two merged meshes (solid, cloth that moves in
// the wind) plus a few moving parts, colliders, and the spots where fires
// burn and smoke rises.
//
// The camp pass (docs/REMASTER-ZONE.md, thing 10): the yurts, the corral's fence, the fold's hurdles, the arba, the
// balbals, the trough and the hitching rail are pieces built in Blender (src/world/camp-kit.ts), placed here into
// meshes of their own, one an area so each is culled, on the light that shades by the normal. Their old painted
// builds still run, into a builder that is thrown away, so the colliders, the smoke and the run of random numbers
// everything after them draws from stay as they were. Without the kit's file the old builds stand.

import { either, travel } from '../../travel.ts';
import * as THREE from 'three';
import type { Engine } from '../../cuts/types.ts';
import { MeshBuilder, col, paintMaterial } from '../gfx/materials.ts';
import { CORRAL, DUNGEON_MOUND, FOLD, GREAT_MOUND, MOUNDS, STORM_TABLE, getPoi, getRoad } from './layout.ts';
import type { Zone } from './layout.ts';
import { hash2, smoothstep } from '../core/math.ts';
import { roughSlab, stoneMottle } from './rough-stone.ts';
import type { SlabShape } from './rough-stone.ts';
import { SNOW_CRAG } from '../game/data/climbs.ts';
import { HERDER_FIRES } from '../play/falling.ts';
import { chunk } from './chunks.ts';

/** The props' chunks, m square: a view draws the few it sees (a draw and a shadow's each), not all 307 m. */
const PROP_CHUNK = 64;
/** a chunk of fewer triangles than this joins the largest beside it (chunks.ts) */
const PROP_LEAST = 400;
import { CampBuilder, campKit, campMaterial, campPalette } from './camp-kit.ts';
import type { CampLevel, CampPalette } from './camp-kit.ts';

export interface PropCollider {
  kind: 'cyl' | 'box' | 'mesh';
  /** mesh: triangle soup in world space. */
  verts?: Float32Array;
  tris?: Uint32Array;
  x: number;
  y: number;
  z: number;
  /** cyl: radius and half height. box: half extents and yaw. */
  r: number;
  hy: number;
  hx: number;
  hz: number;
  yaw: number;
}

export interface FireSpot {
  x: number;
  y: number;
  z: number;
  size: number;
  /** Camp fires burn always; torches and braziers only when lit. */
  kind: 'fire' | 'torch' | 'forge';
}

/** A walkable deck above the terrain (the bridge). */
interface Deck {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  half: number;
  y0: number;
  y1: number;
  camber: number;
}

type C = THREE.Color;
const FELT = 0xf3ede0;
const FELT2 = 0xe2d9c6;
const WOOD = 0x71492b;
const WOOD_D = 0x49301f;
const WOOD_L = 0x9c7446;
const RED = 0xb22e26;
const BLUE = 0x2a5c92;
const OCHRE = 0xdba338;
const GREEN = 0x3f7d4c;
const STONE = 0x908c88;
const STONE_D = 0x6a6868;
const STONE_L = 0xaeaaa2;
const STRAW = 0xceb574;
const ROPE = 0x5a4632;
const FLAGS = [0x2a5c92, 0xf3ede0, 0xb22e26, 0x3f7d4c, 0xdba338];

class Kit {
  b = new MeshBuilder();
  private seed = 1;
  rnd(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return (this.seed & 0xffff) / 0x10000;
  }
  /** Build something without moving the run of random numbers that everything built after it draws from. */
  aside(fn: () => void): void {
    const s = this.seed;
    fn();
    this.seed = s;
  }
  /** Slightly different every time, so no two planks match. */
  tone(hex: number, amt = 0.08): C {
    return col(hex, 1 + (this.rnd() - 0.5) * 2 * amt);
  }
  box(x: number, y: number, z: number, sx: number, sy: number, sz: number, c: C, yaw = 0, pitch = 0, roll = 0): void {
    this.b.push().translate(x, y, z).rotate(pitch, yaw, roll).add(new THREE.BoxGeometry(sx, sy, sz), c).pop();
  }
  /** Upright cylinder with its base at y. */
  cyl(x: number, y: number, z: number, rTop: number, rBot: number, h: number, c: C, sides = 8, open = false): void {
    this.b.push().translate(x, y + h / 2, z).add(new THREE.CylinderGeometry(rTop, rBot, h, sides, 1, open), c).pop();
  }
  /** A round beam between two points. */
  beam(ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number, c: C, sides = 6, r2 = r): void {
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-4) return;
    this.b.push().translate((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2).rotate(Math.acos(dy / len), Math.atan2(dx, dz), 0).add(new THREE.CylinderGeometry(r2, r, len, sides, 1, false), c).pop();
  }
  /** A faceted boulder. */
  stone(x: number, y: number, z: number, sx: number, sy: number, sz: number, c: C, yaw = 0, tilt = 0): void {
    const g = new THREE.IcosahedronGeometry(1, 1);
    const p = g.getAttribute('position');
    const s = this.rnd() * 100;
    for (let i = 0; i < p.count; i++) {
      const vx = p.getX(i);
      const vy = p.getY(i);
      const vz = p.getZ(i);
      const k = 0.78 + 0.44 * hash2(Math.round(vx * 7 + s), Math.round(vy * 7 + vz * 13), 3);
      p.setXYZ(i, vx * k, vy * k, vz * k);
    }
    g.computeVertexNormals();
    this.b.push().translate(x, y, z).rotate(tilt, yaw, tilt * 0.6).scale(sx, sy, sz).add(g, c).pop();
  }
  /** A slab of standing stone, tapered and leaning. */
  monolith(x: number, y: number, z: number, w: number, h: number, d: number, c: C, yaw = 0, lean = 0): void {
    const g = new THREE.BoxGeometry(w, h, d, 2, 3, 1);
    const p = g.getAttribute('position');
    const s = this.rnd() * 100;
    for (let i = 0; i < p.count; i++) {
      const t = p.getY(i) / h + 0.5;
      const k = 1 - t * 0.28;
      const j = (hash2(Math.round(p.getX(i) * 9 + s), Math.round(p.getY(i) * 9 + p.getZ(i) * 5), 5) - 0.5) * 0.16;
      p.setXYZ(i, p.getX(i) * k + j * w, p.getY(i) + (t > 0.9 ? j * h * 0.3 : 0), p.getZ(i) * k + j * d);
    }
    g.computeVertexNormals();
    this.b.push().translate(x, y + h / 2 - 0.25, z).rotate(lean, yaw, lean * 0.5).add(g, c).pop();
  }
  /**
   * A rough-hewn slab (rough-stone.ts) set as `monolith` sets one (sunk a quarter metre, leaning), mottled, with
   * pale lichen on what faces up and away from the weather. Draws one number from the run, as `monolith` does.
   */
  hewn(x: number, y: number, z: number, w: number, h: number, d: number, c: C, yaw = 0, lean = 0, shape?: SlabShape): void {
    const s = this.rnd() * 100;
    const g = roughSlab(w, h, d, s, shape);
    const lichen = col(0xb4b08a), rust = col(0xc0904a);
    this.b.push().translate(x, y + h / 2 - 0.25, z).rotate(lean, yaw, lean * 0.5).add(g, (p, n, out) => {
      const m = stoneMottle(p.x, p.y, p.z, s);
      out.copy(c).multiplyScalar(0.8 + 0.4 * m);
      const crust = smoothstep(0.6, 0.68, stoneMottle(p.x * 1.7, p.y * 1.7, p.z * 1.7, s + 5)) * smoothstep(-0.2, 0.3, n.y - n.z * 0.5);
      out.lerp(m > 0.62 ? rust : lichen, crust * 0.75);
    }).pop();
    g.dispose();
  }
  /** Surface of revolution from a profile of [radius, y, colour]. */
  lathe(profile: Array<[number, number, C]>, n: number): void {
    const b = this.b;
    const base = b.count;
    for (let i = 0; i < profile.length; i++) {
      const [r, y, c] = profile[i];
      const p0 = profile[Math.max(0, i - 1)];
      const p1 = profile[Math.min(profile.length - 1, i + 1)];
      let ny = -(p1[0] - p0[0]);
      let nr = p1[1] - p0[1];
      const l = Math.hypot(ny, nr) || 1;
      ny /= l;
      nr /= l;
      for (let j = 0; j <= n; j++) {
        const a = (j / n) * Math.PI * 2;
        b.vert(Math.sin(a) * r, y, Math.cos(a) * r, Math.sin(a) * nr, ny, Math.cos(a) * nr, c);
      }
    }
    for (let i = 0; i < profile.length - 1; i++) {
      for (let j = 0; j < n; j++) {
        const a = base + i * (n + 1) + j;
        const d = a + n + 1;
        b.tri(a, a + 1, d);
        b.tri(a + 1, d + 1, d);
      }
    }
  }
}

/** Cloth that the wind moves: weight 0 at the fixed edge, 1 at the free end. */
class Cloth {
  b = new MeshBuilder();
  /** A strip from a fixed point, hanging/streaming toward (dx,dy,dz). */
  ribbon(x: number, y: number, z: number, dx: number, dy: number, dz: number, w: number, c: C, segs = 5, weight = 1): void {
    const b = this.b;
    const len = Math.hypot(dx, dy, dz);
    if (Math.abs(dy) <= len * 0.7 && w >= 0.3) {
      this.banner(x, y, z, dx, dy, dz, w, c, weight);
      return;
    }
    // width axis: across the stream, mostly vertical for banners, horizontal for hanging strips
    let wx = 0;
    let wy = 1;
    let wz = 0;
    if (Math.abs(dy) > len * 0.7) {
      wx = 1;
      wy = 0;
    }
    const nx = dz * wy - dy * wz;
    const ny = dx * wz - dz * wx;
    const nz = dy * wx - dx * wy;
    const nl = Math.hypot(nx, ny, nz) || 1;
    const base = b.count;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const taper = 1 - t * 0.25;
      const px = x + dx * t;
      const py = y + dy * t;
      const pz = z + dz * t;
      const sh = c.clone().multiplyScalar(1 - (i % 2) * 0.06);
      b.vert(px - wx * w * 0.5 * taper, py - wy * w * 0.5 * taper, pz - wz * w * 0.5 * taper, nx / nl, ny / nl, nz / nl, sh, t * weight);
      b.vert(px + wx * w * 0.5 * taper, py + wy * w * 0.5 * taper, pz + wz * w * 0.5 * taper, nx / nl, ny / nl, nz / nl, sh, t * weight);
    }
    for (let i = 0; i < segs; i++) {
      const a = base + i * 2;
      b.tri(a, a + 1, a + 2);
      b.tri(a + 1, a + 3, a + 2);
    }
  }
  /**
   * A banner flown from a pole: cloth, not card (Gate 4, B8: every one was a flat blank rectangle on a stick, a
   * signboard). Its fly end is cut to a swallow tail and hangs below its hoist, folds run down it aslant and stand
   * out of its plane, each fold's two faces take the light their own way, and a hem of another cloth is sewn along
   * its upper and lower edges.
   */
  private banner(x: number, y: number, z: number, dx: number, dy: number, dz: number, w: number, c: C, weight: number): void {
    const b = this.b;
    const len = Math.hypot(dx, dy, dz);
    const hl = Math.hypot(dx, dz) || 1;
    // out of the cloth's plane: level, square to the fly
    const nx = dz / hl;
    const nz = -dx / hl;
    const h1 = (Math.abs(Math.sin(x * 12.9898 + z * 78.233 + y * 3.1)) * 43758.5453) % 1;
    const ph = h1 * Math.PI * 2;
    const sag = len * (0.17 + 0.1 * h1);
    const folds = 1.5 + h1 * 0.5;
    // (a pale cloth's hem is the camp's red; a dyed one's is its own dye, deeper)
    const hem = c.r + c.g + c.b > 1.5 ? col(RED, 0.9) : c.clone().multiplyScalar(0.56);
    // across the cloth, from its upper edge down: a hem, the field in two halves, a hem (the hems' inner edges are
    // their own vertices, so a hem ends on a line)
    const rows: Array<[number, boolean]> = [[0, true], [0.1, true], [0.1, false], [0.5, false], [0.9, false], [0.9, true], [1, true]];
    const N = 10;
    const base = b.count;
    for (let i = 0; i <= N; i++) {
      for (const [v, isHem] of rows) {
        // the swallow tail: the middle of the cloth is shorter than its edges
        const t = (i / N) * (1 - 0.3 * (1 - Math.abs(v - 0.5) * 2) ** 1.5);
        const amp = w * 0.17 * Math.min(1, t * 3);
        const arg = Math.PI * 2 * (t * folds - v * 0.32) + ph;
        const wave = Math.sin(arg) * amp;
        const slope = (Math.cos(arg) * amp * Math.PI * 2 * folds) / len;
        const taper = 1 - t * 0.16;
        const px = x + dx * t + nx * wave;
        const py = y + dy * t - sag * t ** 1.7 + (0.5 - v) * w * taper;
        const pz = z + dz * t + nz * wave;
        // the fold's own face: the plane's normal leant back along the fly by the fold's slope
        let mx = nx - (dx / len) * slope;
        let my = -(dy / len) * slope;
        let mz = nz - (dz / len) * slope;
        const ml = Math.hypot(mx, my, mz);
        mx /= ml;
        my /= ml;
        mz /= ml;
        // (and the bottom of a fold is in the cloth's own shade)
        const sh = (isHem ? hem : c).clone().multiplyScalar(0.9 + 0.1 * Math.cos(arg) * Math.min(1, t * 3));
        b.vert(px, py, pz, mx, my, mz, sh, t * weight);
      }
    }
    const R = rows.length;
    for (let i = 0; i < N; i++) {
      for (const r of [0, 2, 3, 5]) {
        const a = base + i * R + r;
        // (wound as the ribbons are, the vertex normal on the front face: the cloth's material turns it for the back)
        b.tri(a, a + R, a + 1);
        b.tri(a + 1, a + R, a + R + 1);
      }
    }
  }
  /** A triangular pennant hanging from a line. */
  pennant(x: number, y: number, z: number, ax: number, az: number, w: number, h: number, c: C): void {
    const b = this.b;
    const nx = -az;
    const nz = ax;
    // cloth, not card: a fold runs from the hem to the point, a third or so along, and stands a little proud; the
    // cloth each side of it faces its own way, so one side takes the light and the other is in its own shade
    // (the fold is well to one side, so it runs obliquely to the point; it stands proud of the hem, and the point
    // hangs out of the cord's plane and toward the broad panel's side)
    const h1 = (Math.abs(Math.sin(x * 12.9898 + z * 78.233)) * 43758.5453) % 1;
    const fr = h1 < 0.5 ? 0.16 + h1 * 0.3 : 0.69 + (h1 - 0.5) * 0.3;
    const fx = x + ax * w * (fr - 0.5) + nx * w * 0.13;
    const fz = z + az * w * (fr - 0.5) + nz * w * 0.13;
    const tx = x - nx * w * 0.16 + ax * w * (0.5 - fr) * 0.24;
    const tz = z - nz * w * 0.16 + az * w * (0.5 - fr) * 0.24;
    const k = 0.24;
    const side = (s: number, x0: number, z0: number): void => {
      const mx = nx + ax * k * s;
      const mz = nz + az * k * s;
      const ml = Math.hypot(mx, mz);
      const cc = s > 0 ? c : c.clone().multiplyScalar(0.8);
      const v0 = b.vert(x0, y, z0, mx / ml, 0, mz / ml, cc, 0);
      const v1 = b.vert(fx, y, fz, mx / ml, 0, mz / ml, cc, 0);
      const v2 = b.vert(tx, y - h, tz, mx / ml, 0, mz / ml, cc, 0.55);
      if (s > 0) b.tri(v0, v2, v1);
      else b.tri(v0, v1, v2);
    };
    side(-1, x - ax * w * 0.5, z - az * w * 0.5);
    side(1, x + ax * w * 0.5, z + az * w * 0.5);
  }
}

export class Props {
  readonly group = new THREE.Group();
  readonly colliders: PropCollider[] = [];
  readonly fires: FireSpot[] = [];
  readonly smokes: Array<{ x: number; y: number; z: number }> = [];
  /** The barrow's door slab: slides down into the ground when opened. */
  readonly barrowDoor: THREE.Mesh;
  private doorY = 0;
  private doorOpen = 0;
  private doorTarget = 0;
  private decks: Deck[] = [];
  private zone: Zone;
  private k = new Kit();
  private cloth = new Cloth();
  /** The Blender pieces, by area (each its own mesh, culled on its own); null without the kit's file. */
  private camp: Map<string, CampBuilder> | null = null;
  private campLevel: CampLevel = 'near';
  private area = 'camp';
  private scratch = new MeshBuilder();

  constructor(zone: Zone, engine: Engine) {
    this.zone = zone;
    if (campKit()) {
      this.camp = new Map();
      this.campLevel = engine.quality.tier === 'phone' ? 'lite' : 'near';
    }
    this.campPlace();
    this.bridge();
    if (travel.on) this.k.aside(() => this.lowDeck());
    this.area = 'kings';
    this.kings();
    this.area = 'landmarks';
    this.landmarks();
    this.gates();
    this.area = 'fold';
    this.fold();
    this.area = 'herders';
    this.herderFires();
    this.area = 'redcamp';
    // travel: the red camp stands 10 m back from the Kings Road
    this.back = either(0, -10); this.k.b.push().translate(0, 0, this.back);
    this.redCamp();
    this.k.b.pop(); this.back = 0;

    // in chunks of PROP_CHUNK m, each culled on its own: one mesh of all of them was 65k triangles 307 m across,
    // drawn at every view (the load lane)
    const solidMat = paintMaterial({ wrap: 0.34, sheen: 0.12, brush: 0.16, brushScale: 1.3, emissive: 2.6 });
    const all = this.k.b.build();
    for (const g of chunk(all, PROP_CHUNK, PROP_LEAST)) {
      const solid = new THREE.Mesh(g, solidMat);
      this.group.add(solid);
      engine.castShadow(solid);
    }
    all.dispose();
    const clothMat = paintMaterial({ sway: 0.55, wrap: 0.6, sheen: 0.3, brush: 0.06, doubleSide: true });
    // the cloth is one mesh, not cut: some 3,500 triangles over the whole valley, which in chunks was a draw and a
    // shadow for every few dozen of them (nine at the river camp on the phone; the load lane)
    const cl = this.cloth.b.build();
    {
      // (a flag swings a little past its still bounds)
      if (cl.boundingSphere) cl.boundingSphere.radius += 1.5;
      const cloth = new THREE.Mesh(cl, clothMat);
      this.group.add(cloth);
      engine.castShadow(cloth);
    }
    // (built: the builders' arrays, some 40 MB of plain numbers, are let go; the load budget, docs/FEEL.md)
    this.k.b.clear();
    this.cloth.b.clear();
    if (this.camp) {
      const mat = campMaterial();
      // each area in chunks as the painted props are: the kings' mounds (the barrow's door, the Golden Mound and
      // their stones) were one mesh of 96k triangles 160 m
      // across, drawn whole in the scene and again in the shadow from the stolen mares' drive (the load lane)
      for (const cb of this.camp.values()) {
        if (cb.empty) continue;
        const whole = cb.build();
        for (const g of chunk(whole, PROP_CHUNK, PROP_LEAST)) {
          const m = new THREE.Mesh(g, mat);
          this.group.add(m);
          engine.castShadow(m);
        }
        whole.dispose();
      }
    }

    // the door slab, on its own so it can move
    const dk = new Kit();
    const d = getPoi('barrow_door');
    const dy = zone.heightAt(d.x, d.z - 1.5);
    dk.hewn(0, 0.2, 0, 2.0, 2.9, 0.34, col(STONE_D, 0.9), 0, 0, { edge: 0.03, lump: 0.01, chips: 6, taper: 0.06, facet: true });
    // a sun wheel cut into it
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      dk.box(Math.sin(a) * 0.5, 1.45 + Math.cos(a) * 0.5, 0.19, 0.09, 0.22, 0.05, col(OCHRE, 0.75), 0, 0, -a);
    }
    dk.b.push().translate(0, 1.45, 0.18).rotate(Math.PI / 2, 0, 0).add(new THREE.TorusGeometry(0.3, 0.045, 5, 14), col(OCHRE, 0.8)).pop();
    this.barrowDoor = new THREE.Mesh(dk.b.build(), paintMaterial({ wrap: 0.3, brush: 0.2 }));
    this.barrowDoor.position.set(d.x, dy, d.z - 1.25);
    this.doorY = dy;
    this.group.add(this.barrowDoor);
    engine.castShadow(this.barrowDoor);
  }

  /** How far north of its own numbers what is being built stands. */
  private back = 0;
  private y(x: number, z: number): number {
    return this.zone.heightAt(x, z + this.back);
  }
  private cylCol(x: number, y: number, z: number, r: number, h: number): void {
    this.colliders.push({ kind: 'cyl', x, y: y + h / 2, z, r, hy: h / 2, hx: 0, hz: 0, yaw: 0 });
  }
  private boxCol(x: number, y: number, z: number, hx: number, hy: number, hz: number, yaw = 0): void {
    this.colliders.push({ kind: 'box', x, y, z, r: 0, hx, hy, hz, yaw });
  }

  /** Run an old painted build into a builder that is thrown away: its colliders and random draws, not its mesh. */
  private unpainted(fn: () => void): void {
    const b = this.k.b;
    this.k.b = this.scratch;
    try {
      fn();
    } finally {
      this.k.b = b;
      this.scratch.clear();
    }
  }
  /** Place a Blender piece in this area's mesh. */
  private piece(name: Parameters<CampBuilder['add']>[0], m: THREE.Matrix4, pal: CampPalette, tone = 1): void {
    const cs = this.camp!;
    let cb = cs.get(this.area);
    if (!cb) cs.set(this.area, (cb = new CampBuilder(this.campLevel)));
    cb.add(name, m, pal, tone);
  }
  /** A matrix that runs a piece's +x from a to b (stretched to the span, sheared up its slope), y up. */
  private span(ax: number, ay: number, az: number, bx: number, by: number, bz: number, perX = 1): THREE.Matrix4 {
    const dx = bx - ax;
    const dz = bz - az;
    const lh = Math.hypot(dx, dz) || 1;
    return new THREE.Matrix4().makeBasis(new THREE.Vector3(dx / perX, (by - ay) / perX, dz / perX), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-dz / lh, 0, dx / lh)).setPosition(ax, ay, az);
  }
  private at(x: number, y: number, z: number, yaw = 0, sc = 1, sy = sc): THREE.Matrix4 {
    return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(sc, sy, sc));
  }

  // ------------------------------------------------------------------ pieces

  /** A felt yurt with its door facing `yaw`: the Blender yurt, one in three with its felt rolled up for the summer. */
  private yurt(x: number, z: number, yaw: number, r: number, band: number, band2: number, door = RED): void {
    if (!this.camp) return this.yurtPainted(x, z, yaw, r, band, band2, door);
    this.unpainted(() => this.yurtPainted(x, z, yaw, r, band, band2, door));
    const y = this.y(x, z) - 0.06;
    const s = r / 3;
    const summer = hash2(Math.round(x * 3), Math.round(z * 3), 17) < 0.34;
    this.piece(summer ? 'yurt-summer' : 'yurt', this.at(x, y, z, yaw, s), campPalette({ band, band2, door }));
    // the smoke rises from the Blender yurt's crown
    this.smokes[this.smokes.length - 1].y = y + 3.44 * s + 0.2;
  }

  private yurtPainted(x: number, z: number, yaw: number, r: number, band: number, band2: number, door = RED): void {
    const k = this.k;
    const b = k.b;
    const y = this.y(x, z) - 0.06;
    const wallH = 1.62;
    const rise = r * 0.56;
    const cr = r * 0.2;
    const N = 36;
    b.push().translate(x, y, z).rotate(0, yaw, 0);
    const felt = col(FELT);
    const felt2 = col(FELT2);
    const dirt = col(0xcfc5b0);
    k.lathe([[r, 0, dirt], [r * 1.004, 0.2, dirt], [r * 1.004, 0.2, felt], [r * 1.016, 0.85, felt], [r, wallH - 0.4, felt]], N);
    // lashing belts
    for (const by of [0.52, 1.02]) k.lathe([[r * 1.012 + 0.012, by, col(ROPE)], [r * 1.016 + 0.02, by + 0.035, col(ROPE)], [r * 1.012 + 0.012, by + 0.07, col(ROPE)]], N);
    // the ornament band: a sawtooth of two colours between two thin lines
    const y0 = wallH - 0.4;
    const y1 = wallH - 0.06;
    const M = N * 2;
    const rb = r * 1.006 + 0.012;
    const cA = col(band);
    const cB = col(FELT, 0.98);
    for (let i = 0; i < M; i++) {
      const a0 = (i / M) * Math.PI * 2;
      const a1 = ((i + 1) / M) * Math.PI * 2;
      const am = (a0 + a1) / 2;
      const P = (a: number, yy: number, c: C): number => b.vert(Math.sin(a) * rb, yy, Math.cos(a) * rb, Math.sin(a), 0, Math.cos(a), c);
      b.tri(P(a0, y0 + 0.05, cA), P(a1, y0 + 0.05, cA), P(am, y1 - 0.05, cA));
      b.tri(P(am, y1 - 0.05, cB), P(a1, y0 + 0.05, cB), P(a1 + (a1 - am), y1 - 0.05, cB));
    }
    k.lathe([[rb + 0.006, y0 - 0.02, col(band2)], [rb + 0.012, y0 + 0.05, col(band2)]], N);
    k.lathe([[rb + 0.012, y1 - 0.05, col(band2)], [rb + 0.006, y1 + 0.02, col(band2)]], N);
    // roof: eave trim, then felt sweeping up to the crown ring
    const R = (t: number): number => r * 1.05 + (cr * 1.2 - r * 1.05) * t;
    const H = (t: number): number => wallH + 0.1 + rise * Math.pow(t, 0.82);
    const roof: Array<[number, number, C]> = [[r * 1.02, wallH - 0.08, col(band)], [r * 1.065, wallH - 0.02, col(band)], [r * 1.06, wallH + 0.1, col(band)], [r * 1.05, wallH + 0.1, felt2]];
    for (const t of [0.14, 0.32, 0.52, 0.72, 0.9, 1]) roof.push([R(t), H(t), t > 0.86 ? col(FELT2, 0.9) : felt2]);
    k.lathe(roof, N);
    // roof ropes
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.13;
      let px = Math.sin(a) * R(0) * 1.004;
      let py = H(0) + 0.015;
      let pz = Math.cos(a) * R(0) * 1.004;
      for (const t of [0.32, 0.72, 1]) {
        const qx = Math.sin(a) * R(t) * 1.004;
        const qy = H(t) + 0.02;
        const qz = Math.cos(a) * R(t) * 1.004;
        k.beam(px, py, pz, qx, qy, qz, 0.022, col(ROPE), 4);
        px = qx;
        py = qy;
        pz = qz;
      }
      // and down the wall to a peg
      k.beam(Math.sin(a) * r * 1.07, wallH - 0.02, Math.cos(a) * r * 1.07, Math.sin(a) * (r + 0.5), 0.02, Math.cos(a) * (r + 0.5), 0.016, col(ROPE), 4);
    }
    // the crown: wooden ring, cross bars, dark inside, a felt flap half across
    const top = H(1);
    b.push().translate(0, top, 0).rotate(Math.PI / 2, 0, 0).add(new THREE.TorusGeometry(cr * 1.12, 0.075, 6, 18), col(WOOD_D)).pop();
    // dark by day; after dark the hearth inside shows in the smoke hole
    b.push().translate(0, top - 0.05, 0).add(new THREE.CylinderGeometry(cr * 1.1, cr * 1.1, 0.02, 14), col(0x4a2a14), [0, -5]).pop();
    for (let i = 0; i < 3; i++) k.box(0, top + 0.04, 0, cr * 2.2, 0.05, 0.05, col(WOOD), (i / 3) * Math.PI);
    b.push().translate(-cr * 0.35, top + 0.1, cr * 0.1).rotate(0.1, 0.4, 0.16).add(new THREE.CylinderGeometry(cr * 1.25, cr * 1.3, 0.04, 12, 1, false, 0, Math.PI * 1.15), col(FELT, 0.97)).pop();
    // door: carved frame, two painted leaves, the felt flap rolled up above
    const dz = r + 0.02;
    const dc = col(door);
    k.box(-0.56, 0.86, dz, 0.14, 1.72, 0.22, col(WOOD_D));
    k.box(0.56, 0.86, dz, 0.14, 1.72, 0.22, col(WOOD_D));
    k.box(0, 1.74, dz, 1.34, 0.16, 0.26, col(WOOD_D));
    k.box(0, 0.05, dz, 1.2, 0.1, 0.24, col(WOOD_D));
    // after dark a lantern by the door paints the leaves, and the hearth shows in every crack
    b.push().translate(-0.245, 0.88, dz + 0.03).add(new THREE.BoxGeometry(0.47, 1.58, 0.08), dc, [0, -0.85]).pop();
    b.push().translate(0.245, 0.88, dz + 0.03).add(new THREE.BoxGeometry(0.47, 1.58, 0.08), dc.clone().multiplyScalar(0.94), [0, -0.85]).pop();
    k.beam(0.6, 1.62, dz + 0.1, 0.6, 1.66, dz + 0.42, 0.018, col(WOOD_D), 4);
    b.push().translate(0.6, 1.5, dz + 0.4).add(new THREE.CylinderGeometry(0.075, 0.06, 0.2, 6), col(0xf0a040), [0, -9]).pop();
    b.push().translate(0.6, 1.62, dz + 0.4).add(new THREE.ConeGeometry(0.1, 0.07, 6), col(WOOD_D)).pop();
    // lamplight in the cracks of the door after dark: between the leaves, under the lintel, over the sill
    {
      const lamp = col(0x5a3214);
      const slit = (sx: number, sy: number, w: number, h: number): void => {
        b.push().translate(sx, sy, dz + 0.072).add(new THREE.BoxGeometry(w, h, 0.012), lamp, [0, -7]).pop();
      };
      slit(0, 0.88, 0.022, 1.56);
      slit(0, 1.655, 0.94, 0.02);
      slit(0, 0.105, 0.94, 0.016);
    }
    for (const sx of [-0.245, 0.245]) {
      for (const sy of [0.5, 1.22]) {
        k.box(sx, sy, dz + 0.08, 0.2, 0.2, 0.02, col(OCHRE), 0, 0, Math.PI / 4);
        k.box(sx, sy, dz + 0.09, 0.09, 0.09, 0.02, col(band2), 0, 0, Math.PI / 4);
      }
    }
    b.push().translate(0, 1.93, dz + 0.02).rotate(0, 0, Math.PI / 2).add(new THREE.CylinderGeometry(0.11, 0.11, 1.3, 8), col(FELT2)).pop();
    k.box(0, 1.93, dz + 0.02, 0.06, 0.25, 0.25, col(band));
    // a rug before the door
    for (const [w, h, d, c, yy] of [[1.5, 0.03, 2.1, col(band, 0.9), 0.035], [1.2, 0.03, 1.8, col(FELT2, 0.95), 0.045], [0.7, 0.03, 1.3, col(band2), 0.055]] as Array<[number, number, number, C, number]>) {
      b.push().translate(0, yy, dz + 1.25).add(new THREE.BoxGeometry(w, h, d), c, [0, -0.3]).pop();
    }
    for (let i = -1; i <= 1; i++) k.box(0, 0.065, dz + 1.25 + i * 0.4, 0.3, 0.03, 0.3, col(OCHRE), Math.PI / 4);
    b.pop();
    this.cylCol(x, y, z, r + 0.12, 3.2);
    this.smokes.push({ x, y: y + top + 0.2, z });
  }

  private fenceRing(cx: number, cz: number, rx: number, rz: number, gateA: number, gateW: number): void {
    if (!this.camp) return this.fenceRingPainted(cx, cz, rx, rz, gateA, gateW);
    this.unpainted(() => this.fenceRingPainted(cx, cz, rx, rz, gateA, gateW));
    // hewn posts, three split rails lashed to them, each post and rail its own tone
    const n = Math.round((Math.PI * (rx + rz)) / 2.3);
    let px = 0;
    let py = 0;
    let pz = 0;
    let had = false;
    const pal = campPalette();
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      const da = Math.abs(((a - gateA + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      const x = cx + Math.sin(a) * rx;
      const z = cz + Math.cos(a) * rz;
      const y = this.y(x, z);
      const gate = da < gateW;
      if (!gate) {
        const h = hash2(i, 7, 23);
        if (i < n) this.piece('post', this.at(x, y, z, h * 6.28, 1, 0.92 + h * 0.08), pal, 0.86 + h * 0.28);
        if (had) {
          for (const [j, hh] of [0.45, 0.9, 1.3].entries()) {
            const t = 0.86 + hash2(i, j, 29) * 0.28;
            this.piece('rail', this.span(px, py + hh, pz, x, y + hh + (hash2(i, j, 31) - 0.5) * 0.06, z), pal, t);
            this.piece('lash', this.at(x, y + hh, z, a), pal);
          }
        }
      }
      had = !gate;
      px = x;
      py = y;
      pz = z;
    }
  }

  private fenceRingPainted(cx: number, cz: number, rx: number, rz: number, gateA: number, gateW: number): void {
    const k = this.k;
    const n = Math.round((Math.PI * (rx + rz)) / 2.3);
    let px = 0;
    let py = 0;
    let pz = 0;
    let had = false;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      const da = Math.abs(((a - gateA + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      const x = cx + Math.sin(a) * rx;
      const z = cz + Math.cos(a) * rz;
      const y = this.y(x, z);
      const gate = da < gateW;
      if (!gate) {
        k.cyl(x, y - 0.3, z, 0.075, 0.09, 1.75 + k.rnd() * 0.15, k.tone(WOOD, 0.14), 6);
        if (had) {
          for (const h of [0.45, 0.9, 1.3]) k.beam(px, py + h, pz, x, y + h + (k.rnd() - 0.5) * 0.06, z, 0.05, k.tone(WOOD_L, 0.14), 5);
          const mx = (px + x) / 2;
          const mz = (pz + z) / 2;
          this.boxCol(mx, (py + y) / 2 + 0.75, mz, Math.hypot(x - px, z - pz) / 2, 0.75, 0.1, Math.atan2(x - px, z - pz) - Math.PI / 2);
        }
      }
      had = !gate;
      px = x;
      py = y;
      pz = z;
    }
  }

  /**
   * A run of wattle hurdles from a to b, standing on the ground: a stake at each end of every hurdle, thinner
   * sails between, and withies woven through them. One collider a hurdle, a sheep's back and a half high (none
   * when it is not `solid`: the gate's leaf, stood open against a wing that is).
   */
  private hurdles(ax: number, az: number, bx: number, bz: number, solid = true): void {
    if (!this.camp) return this.hurdlesPainted(ax, az, bx, bz, solid);
    this.unpainted(() => this.hurdlesPainted(ax, az, bx, bz, solid));
    const L = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.round(L / 2));
    const pal = campPalette();
    for (let i = 0; i < n; i++) {
      const x0 = ax + ((bx - ax) * i) / n;
      const z0 = az + ((bz - az) * i) / n;
      const x1 = ax + ((bx - ax) * (i + 1)) / n;
      const z1 = az + ((bz - az) * (i + 1)) / n;
      const y0 = this.y(x0, z0);
      const y1 = this.y(x1, z1);
      const h = hash2(Math.round(x0 * 10), Math.round(z0 * 10), 37);
      this.piece('stake', this.at(x0, y0, z0, h * 6.28, 1, 0.95 + h * 0.1), pal);
      if (i === n - 1) this.piece('stake', this.at(x1, y1, z1, h * 3.1, 1, 0.97 + h * 0.08), pal);
      this.piece('hurdle', this.span(x0, y0, z0, x1, y1, z1, 2), pal, 0.88 + h * 0.24);
    }
  }

  private hurdlesPainted(ax: number, az: number, bx: number, bz: number, solid = true): void {
    const k = this.k;
    const L = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.round(L / 2));
    const ux = (bx - ax) / L;
    const uz = (bz - az) / L;
    const H = 1.15;
    for (let i = 0; i < n; i++) {
      const x0 = ax + ((bx - ax) * i) / n;
      const z0 = az + ((bz - az) * i) / n;
      const x1 = ax + ((bx - ax) * (i + 1)) / n;
      const z1 = az + ((bz - az) * (i + 1)) / n;
      const y0 = this.y(x0, z0);
      const y1 = this.y(x1, z1);
      const len = L / n;
      // the stakes at its ends are driven in; the sails between only stand in the weave
      k.cyl(x0, y0 - 0.35, z0, 0.04, 0.055, H + 0.6 + k.rnd() * 0.12, k.tone(WOOD_D, 0.16), 6);
      if (i === n - 1) k.cyl(x1, y1 - 0.35, z1, 0.04, 0.055, H + 0.6 + k.rnd() * 0.12, k.tone(WOOD_D, 0.16), 6);
      const sails = 5;
      for (let s = 1; s <= sails; s++) {
        const t = s / (sails + 1);
        k.cyl(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t + 0.05, z0 + (z1 - z0) * t, 0.017, 0.022, H + 0.04 + k.rnd() * 0.08, k.tone(WOOD, 0.18), 5);
      }
      // the withies: each passes before one sail and behind the next, so alternate rows stand to alternate sides
      const rows = 9;
      for (let r = 0; r < rows; r++) {
        const h = 0.14 + (r / (rows - 1)) * (H - 0.2);
        const side = (r % 2 ? 1 : -1) * 0.03;
        const ox = -uz * side;
        const oz = ux * side;
        k.beam(x0 + ox + ux * 0.03, y0 + h + (k.rnd() - 0.5) * 0.04, z0 + oz + uz * 0.03, x1 + ox - ux * 0.03, y1 + h + (k.rnd() - 0.5) * 0.04, z1 + oz - uz * 0.03, 0.036, k.tone(WOOD_L, 0.22), 4);
      }
      if (solid) this.boxCol((x0 + x1) / 2, (y0 + y1) / 2 + H / 2, (z0 + z1) / 2, len / 2, H / 2 + Math.abs(y1 - y0) / 2, 0.08, Math.atan2(x1 - x0, z1 - z0) - Math.PI / 2);
    }
  }

  private flagLine(ax: number, ay: number, az: number, bx: number, by: number, bz: number, sag: number, n: number): void {
    const k = this.k;
    const L = Math.hypot(bx - ax, bz - az) || 1;
    const ux = (bx - ax) / L;
    const uz = (bz - az) / L;
    let px = ax;
    let py = ay;
    let pz = az;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const x = ax + (bx - ax) * t;
      const z = az + (bz - az) * t;
      const y = ay + (by - ay) * t - Math.sin(t * Math.PI) * sag;
      k.beam(px, py, pz, x, y, z, 0.012, col(ROPE), 3);
      if (i < n) this.cloth.pennant(x, y, z, ux, uz, (L / n) * 0.78, 0.34 + k.rnd() * 0.08, col(FLAGS[i % FLAGS.length]));
      px = x;
      py = y;
      pz = z;
    }
  }

  /** Stacked stones with a pole and blue scarves: an ovoo. */
  private cairn(x: number, z: number, r: number, h: number, tails = 0): void {
    const k = this.k;
    const y = this.y(x, z);
    let n = 0;
    for (let ring = 0; ring < 5; ring++) {
      const rr = r * (1 - ring / 5.2);
      const cnt = Math.max(1, Math.round(rr * 5.5));
      for (let i = 0; i < cnt; i++) {
        const a = (i / cnt) * Math.PI * 2 + ring * 0.7;
        const s = 0.26 + k.rnd() * 0.2;
        k.stone(x + Math.sin(a) * rr * 0.8, y + (ring / 5) * h + s * 0.3, z + Math.cos(a) * rr * 0.8, s * 1.2, s * 0.7, s, k.tone(n++ % 3 ? STONE : STONE_L, 0.12), a, k.rnd() * 0.3);
      }
    }
    k.cyl(x, y + h * 0.6, z, 0.045, 0.06, 2.6, col(WOOD_D), 6);
    for (let i = 0; i < 5; i++) {
      const a = i * 1.26;
      this.cloth.ribbon(x, y + h * 0.6 + 2.5 - i * 0.12, z, Math.sin(a) * 0.5, -0.9, Math.cos(a) * 0.5, 0.16, col(i % 2 ? BLUE : 0x5c9ad8), 5, 0.7);
    }
    for (let i = 0; i < tails; i++) {
      const a = (i / tails) * Math.PI * 2;
      const px = x + Math.sin(a) * (r + 0.9);
      const pz = z + Math.cos(a) * (r + 0.9);
      const py = this.y(px, pz);
      k.cyl(px, py - 0.2, pz, 0.035, 0.05, 3.4, col(WOOD), 5);
      this.cloth.ribbon(px, py + 3.15, pz, Math.sin(a) * 0.15, -0.95, Math.cos(a) * 0.15, 0.2, col(i % 3 === 0 ? 0xe8e2d4 : 0x2a2420), 5, 0.6);
      k.b.push().translate(px, py + 3.22, pz).add(new THREE.SphereGeometry(0.07, 6, 5), col(OCHRE)).pop();
    }
    this.cylCol(x, y, z, r * 0.8, h + 0.4);
  }

  /** A carved stone warrior: a balbal. */
  private balbal(x: number, z: number, yaw: number, s: number): void {
    if (!this.camp) return this.balbalPainted(x, z, yaw, s);
    this.unpainted(() => this.balbalPainted(x, z, yaw, s));
    const t = 0.85 + hash2(Math.round(x * 7), Math.round(z * 7), 41) * 0.3;
    this.piece('balbal', this.at(x, this.y(x, z), z, yaw, s), campPalette(), t);
  }

  private balbalPainted(x: number, z: number, yaw: number, s: number): void {
    const k = this.k;
    const y = this.y(x, z);
    const c = k.tone(STONE, 0.1);
    const lean = (k.rnd() - 0.5) * 0.16;
    k.monolith(x, y, z, 0.5 * s, 1.5 * s, 0.3 * s, c, yaw, lean);
    k.b.push().translate(x, y + 1.38 * s, z).rotate(lean, yaw, 0).scale(0.25 * s, 0.3 * s, 0.22 * s).add(new THREE.SphereGeometry(1, 7, 6), c).pop();
    // brow, nose, the cup held at the chest
    k.b.push().translate(x, y, z).rotate(lean, yaw, 0);
    k.box(0, 1.44 * s, 0.2 * s, 0.3 * s, 0.035 * s, 0.05 * s, col(STONE_D));
    k.box(0, 1.36 * s, 0.215 * s, 0.05 * s, 0.14 * s, 0.05 * s, col(STONE_D));
    k.box(0.06 * s, 0.86 * s, 0.14 * s, 0.24 * s, 0.05 * s, 0.05 * s, col(STONE_D), 0, 0, 0.5);
    k.box(-0.02 * s, 0.94 * s, 0.15 * s, 0.09 * s, 0.11 * s, 0.05 * s, col(STONE_D));
    k.b.pop();
  }

  // ------------------------------------------------------------------ places

  private campPlace(): void {
    const k = this.k;
    const cx = 36;
    const cz = 96;
    const toward = (x: number, z: number): number => Math.atan2(cx - x, cz - z);
    /** A structure stands behind its meeting spot, away from the camp centre. */
    const behind = (id: string, r: number): [number, number, number] => {
      const p = getPoi(id);
      const d = Math.hypot(p.x - cx, p.z - cz) || 1;
      const x = p.x + ((p.x - cx) / d) * (r + 1.8);
      const z = p.z + ((p.z - cz) / d) * (r + 1.8);
      return [x, z, toward(x, z)];
    };
    const [ex, ez, ey] = behind('elder_yurt', 3.7);
    this.yurt(ex, ez, ey, 3.7, BLUE, OCHRE, 0x8c2a22);
    const [hx, hz, hyw] = behind('healer_yurt', 2.7);
    this.yurt(hx, hz, hyw, 2.7, GREEN, RED, 0x2e6a4a);
    for (const [x, z, r, band, band2] of [[19, 76, 2.9, RED, BLUE], [61, 92, 2.8, RED, OCHRE], [41, 121, 2.8, BLUE, RED], [11, 103, 2.9, OCHRE, RED], [30, 66, 2.6, RED, GREEN]] as const) {
      this.yurt(x, z, toward(x, z) + (k.rnd() - 0.5) * 0.3, r, band, band2);
    }
    // elder's standard beside his door
    const sx = ex + Math.cos(ey) * 2.2 + Math.sin(ey) * 4.2;
    const sz = ez - Math.sin(ey) * 2.2 + Math.cos(ey) * 4.2;
    const sy = this.y(sx, sz);
    k.cyl(sx, sy - 0.3, sz, 0.05, 0.07, 5.2, col(WOOD_D), 6);
    k.b.push().translate(sx, sy + 4.95, sz).add(new THREE.SphereGeometry(0.11, 7, 6), col(OCHRE)).pop();
    this.cloth.ribbon(sx, sy + 4.7, sz, 0.1, -1.3, 0.1, 0.32, col(0xe8e2d4), 6, 0.6);
    this.cloth.ribbon(sx, sy + 4.3, sz, 1.5, -0.1, 0.4, 0.75, col(BLUE), 6, 0.9);

    // ---- the ribbon pole: the heart of the aul
    const rp = getPoi('ribbon_pole');
    const ry = this.y(rp.x, rp.z);
    k.cyl(rp.x, ry - 0.4, rp.z, 0.09, 0.15, 9.4, col(WOOD), 8);
    for (let i = 0; i < 4; i++) k.cyl(rp.x, ry + 1.2 + i * 2, rp.z, 0.13, 0.13, 0.12, col(i % 2 ? RED : OCHRE), 8);
    k.b.push().translate(rp.x, ry + 9.1, rp.z).add(new THREE.SphereGeometry(0.2, 8, 6), col(OCHRE)).pop();
    for (let i = 0; i < 22; i++) {
      const a = i * 2.39996;
      const h = 8.7 - (i % 6) * 0.42;
      const len = 1.6 + k.rnd() * 2.2;
      this.cloth.ribbon(rp.x + Math.sin(a) * 0.1, ry + h, rp.z + Math.cos(a) * 0.1, Math.sin(a) * len * 0.75, -len * 0.5, Math.cos(a) * len * 0.75, 0.2 + k.rnd() * 0.1, col(FLAGS[i % FLAGS.length]), 7, 1);
    }
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.3;
      const gx = rp.x + Math.sin(a) * 8.5;
      const gz = rp.z + Math.cos(a) * 8.5;
      this.flagLine(rp.x, ry + 8.6, rp.z, gx, this.y(gx, gz) + 0.25, gz, 0.5, 13);
      k.cyl(gx, this.y(gx, gz) - 0.2, gz, 0.04, 0.05, 0.55, col(WOOD_D), 5);
    }
    k.lathe([[1.5, ry - 0.05, col(STONE)], [1.45, ry + 0.24, col(STONE_L)], [1.15, ry + 0.26, col(STONE_L)], [1.1, ry + 0.05, col(STONE_D)]], 14);
    this.cylCol(rp.x, ry, rp.z, 0.3, 6);

    // ---- the camp fire: stone ring, logs, a kazan on its tripod, logs to sit on
    const f = getPoi('campfire');
    const fy = this.y(f.x, f.z);
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2;
      k.stone(f.x + Math.sin(a) * 0.95, fy + 0.1, f.z + Math.cos(a) * 0.95, 0.26, 0.17, 0.2, k.tone(STONE_D, 0.15), a);
    }
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.4;
      k.beam(f.x + Math.sin(a) * 0.62, fy + 0.07, f.z + Math.cos(a) * 0.62, f.x - Math.sin(a) * 0.1, fy + 0.3, f.z - Math.cos(a) * 0.1, 0.07, col(0x2a1c14), 5);
    }
    k.b.push().translate(f.x, fy + 0.08, f.z).add(new THREE.CylinderGeometry(0.5, 0.6, 0.1, 9), (_p, _n, out, d) => {
      out.setRGB(1.0, 0.36, 0.08);
      d[1] = 0.8;
    }).pop();
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.2;
      k.beam(f.x + Math.sin(a) * 1.15, fy, f.z + Math.cos(a) * 1.15, f.x, fy + 2.3, f.z, 0.04, col(WOOD_D), 5);
    }
    k.beam(f.x, fy + 2.25, f.z, f.x, fy + 1.15, f.z, 0.012, col(0x2a2622), 3);
    k.b.push().translate(f.x, fy + 0.98, f.z).rotate(Math.PI, 0, 0).add(new THREE.SphereGeometry(0.4, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), col(0x26221f)).pop();
    k.b.push().translate(f.x, fy + 0.98, f.z).rotate(Math.PI / 2, 0, 0).add(new THREE.TorusGeometry(0.4, 0.03, 4, 12), col(0x322c28)).pop();
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.9;
      const lx = f.x + Math.sin(a) * 2.7;
      const lz = f.z + Math.cos(a) * 2.7;
      k.beam(lx - Math.cos(a) * 0.9, fy + 0.2, lz + Math.sin(a) * 0.9, lx + Math.cos(a) * 0.9, fy + 0.2, lz - Math.sin(a) * 0.9, 0.2, k.tone(WOOD, 0.12), 7);
      this.boxCol(lx, fy + 0.2, lz, 0.9, 0.22, 0.22, -a);
    }
    this.fires.push({ x: f.x, y: fy + 0.25, z: f.z, size: 1, kind: 'fire' });
    this.cylCol(f.x, fy, f.z, 0.9, 0.5);

    // ---- bounty board: a roofed notice board with pinned hides
    const [bx, bz, byaw] = behind('bounty_board', 0.2);
    const by = this.y(bx, bz);
    k.b.push().translate(bx, by, bz).rotate(0, byaw, 0);
    k.cyl(-1.05, -0.3, 0, 0.07, 0.09, 2.9, col(WOOD_D), 6);
    k.cyl(1.05, -0.3, 0, 0.07, 0.09, 2.9, col(WOOD_D), 6);
    k.box(0, 1.45, 0, 2.0, 1.3, 0.07, col(WOOD_L));
    k.box(0, 2.62, 0.1, 2.7, 0.07, 0.75, col(WOOD), 0, 0.42);
    k.box(0, 2.62, -0.1, 2.7, 0.07, 0.75, col(WOOD_D), 0, -0.42);
    for (const [px, py, w, h, c, rot] of [[-0.6, 1.62, 0.5, 0.62, 0xe9dcc0, 0.05], [0.05, 1.5, 0.45, 0.6, 0xdccfae, -0.07], [0.62, 1.66, 0.42, 0.5, 0xe9dcc0, 0.1], [-0.3, 1.1, 0.4, 0.3, 0xd0c09c, -0.03], [0.5, 1.1, 0.36, 0.34, 0xe2d5b4, 0.06]] as const) {
      k.box(px, py, 0.05, w, h, 0.02, col(c), 0, 0, rot);
      k.box(px, py + h * 0.38, 0.065, 0.05, 0.05, 0.02, col(RED));
    }
    k.b.pop();
    this.boxCol(bx, by + 1.3, bz, 1.2, 1.3, 0.2, byaw);

    // ---- the smith: awning, anvil on a stump, forge, a rack of blades
    const [smx, smz, smyaw] = behind('smith', 1.6);
    const smy = this.y(smx, smz);
    k.b.push().translate(smx, smy, smz).rotate(0, smyaw, 0);
    for (const [px, pz, h] of [[-2.1, 1.3, 2.3], [2.1, 1.3, 2.3], [-2.1, -1.5, 2.9], [2.1, -1.5, 2.9]] as const) k.cyl(px, -0.3, pz, 0.07, 0.09, h + 0.3, col(WOOD_D), 6);
    k.cyl(0.9, 0, 0.2, 0.3, 0.34, 0.55, col(WOOD), 9);
    k.box(0.9, 0.66, 0.2, 0.62, 0.2, 0.22, col(0x3a3a40));
    k.box(1.22, 0.7, 0.2, 0.22, 0.1, 0.16, col(0x3a3a40));
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      k.stone(-1.1 + Math.sin(a) * 0.55, 0.22, -0.5 + Math.cos(a) * 0.55, 0.3, 0.3, 0.26, k.tone(STONE_D, 0.12), a);
    }
    k.b.push().translate(-1.1, 0.42, -0.5).add(new THREE.CylinderGeometry(0.36, 0.4, 0.08, 8), (_p, _n, out, d) => {
      out.setRGB(1.0, 0.3, 0.05);
      d[1] = 1;
    }).pop();
    k.box(0, 1.25, -1.45, 2.6, 0.06, 0.06, col(WOOD));
    k.box(0, 0.55, -1.45, 2.6, 0.06, 0.06, col(WOOD));
    for (let i = 0; i < 6; i++) k.box(-1.0 + i * 0.4, 0.9, -1.4, 0.05, 0.86, 0.02, col(i % 2 ? 0xb8bec6 : 0x9aa0a8), 0, -0.08, 0);
    k.box(-0.2, 0.4, 0.9, 1.5, 0.8, 0.7, col(WOOD_L));
    k.box(-0.2, 0.82, 0.9, 1.6, 0.06, 0.8, col(WOOD));
    k.b.pop();
    // the awning cloth stretches between its posts
    {
      const c = Math.cos(smyaw);
      const s = Math.sin(smyaw);
      const W = (lx: number, lz: number): [number, number] => [smx + lx * c + lz * s, smz - lx * s + lz * c];
      const b = this.cloth.b;
      const cc = col(0xa83a2a);
      const pts: Array<[number, number, number]> = [[-2.3, 2.3, 1.5], [2.3, 2.3, 1.5], [2.3, 2.9, -1.7], [-2.3, 2.9, -1.7]];
      const ids = pts.map(([lx, ly, lz]) => {
        const [wx, wz] = W(lx, lz);
        return b.vert(wx, smy + ly, wz, 0, 1, 0, cc, 0);
      });
      const [mx, mz] = W(0, -0.1);
      const mid = b.vert(mx, smy + 2.45, mz, 0, 1, 0, col(0xb8463a), 0.25);
      for (let i = 0; i < 4; i++) b.tri(ids[i], ids[(i + 1) % 4], mid);
    }
    this.boxCol(smx, smy + 0.5, smz, 0.9, 0.5, 0.6, smyaw);
    {
      const c = Math.cos(smyaw);
      const s = Math.sin(smyaw);
      this.fires.push({ x: smx - 1.1 * c - 0.5 * s, y: smy + 0.5, z: smz + 1.1 * s - 0.5 * c, size: 0.5, kind: 'forge' });
    }

    // ---- the corral
    const co = getPoi('corral');
    // its gate is on the north, onto the camp road (order 3.2: the flock's second gate)
    this.fenceRing(CORRAL.x, CORRAL.z, CORRAL.rx, CORRAL.rz, CORRAL.gateA, CORRAL.gateW);
    const ty = this.y(co.x - 6, co.z + 3);
    if (this.camp) this.piece('trough', this.at(co.x - 6, ty - 0.04, co.z + 3, 0.5 - Math.PI / 2), campPalette());
    else {
      k.box(co.x - 6, ty + 0.3, co.z + 3, 2.4, 0.5, 0.7, col(WOOD), 0.5);
      k.box(co.x - 6, ty + 0.5, co.z + 3, 2.2, 0.12, 0.5, col(0x4a7a9a), 0.5);
    }
    // three haystacks outside the ring on the east, out of the flock's way: each a tall rounded cone of hay
    // (a shömele) on a stake whose end stands out of its top, bound under the shoulder. They were three straw
    // balls inside the ring by the gate, where the grazing sheep walked into them and looked out of them like eyes.
    const stack = new THREE.LatheGeometry(
      [[0, 0], [0.92, 0], [0.98, 0.3], [0.93, 0.75], [0.78, 1.25], [0.52, 1.7], [0.24, 2.02], [0, 2.14]].map(([r, h]) => new THREE.Vector2(r, h)),
      9,
    );
    for (let i = 0; i < 3; i++) {
      const hx2 = co.x + CORRAL.rx + 3 + i * 0.5;
      const hz2 = co.z - 1 + i * 2.6;
      const hy = this.y(hx2, hz2) - 0.08;
      const s = i === 1 ? 0.82 : 1;
      k.b.push().translate(hx2, hy, hz2).rotate(0, i * 1.3, 0).scale(s, s * (0.95 + i * 0.05), s).add(stack.clone(), k.tone(0xb59a62, 0.07)).pop();
      k.b.push().translate(hx2, hy + 1.45 * s, hz2).scale(s, s, s).rotate(Math.PI / 2, 0, 0).add(new THREE.TorusGeometry(0.66, 0.035, 4, 12), col(0x6a5636)).pop();
      k.b.push().translate(hx2, hy + 2.2 * s, hz2).add(new THREE.CylinderGeometry(0.03, 0.04, 0.6, 5), col(WOOD)).pop();
    }
    // hitching rail and saddles outside the gate
    const rx = co.x - 13;
    const rz = co.z - 3;
    const ryy = this.y(rx, rz);
    if (this.camp) {
      const pal = campPalette();
      for (const o of [-1.4, 1.4]) this.piece('post', this.at(rx, this.y(rx, rz + o) + 0.1, rz + o, o, 0.9, 0.62), pal, 0.8);
      this.piece('rail', this.span(rx, ryy + 1.1, rz - 1.6, rx, ryy + 1.1, rz + 1.6), pal);
      for (const o of [-1.4, 1.4]) this.piece('lash', this.at(rx, ryy + 1.1, rz + o), pal);
    } else {
      k.cyl(rx, ryy - 0.2, rz - 1.4, 0.06, 0.07, 1.4, col(WOOD_D), 6);
      k.cyl(rx, ryy - 0.2, rz + 1.4, 0.06, 0.07, 1.4, col(WOOD_D), 6);
      k.beam(rx, ryy + 1.1, rz - 1.6, rx, ryy + 1.1, rz + 1.6, 0.055, col(WOOD), 6);
    }
    for (const o of [-0.7, 0.5]) {
      k.box(rx, ryy + 1.22, rz + o, 0.5, 0.16, 0.42, col(0x7a3a22));
      k.box(rx, ryy + 1.12, rz + o, 0.62, 0.05, 0.6, col(o < 0 ? RED : BLUE));
    }
    this.boxCol(rx, ryy + 0.6, rz, 0.15, 0.6, 1.6, 0);

    // ---- lived-in clutter: a two-wheeled cart, a drying line, a churn, wood
    const ax = 50;
    const az = 104;
    const ay = this.y(ax, az);
    if (this.camp) this.piece('arba', this.at(ax, ay, az, 0.7), campPalette());
    else {
      k.b.push().translate(ax, ay, az).rotate(0, 0.7, 0);
      k.box(0, 0.78, 0, 1.3, 0.1, 2.3, col(WOOD_L));
      for (const s of [-1, 1]) {
        k.box(s * 0.65, 1.02, 0, 0.06, 0.42, 2.3, col(WOOD));
        k.b.push().translate(s * 0.82, 0.62, 0.1).rotate(0, 0, Math.PI / 2).add(new THREE.TorusGeometry(0.6, 0.05, 5, 16), col(WOOD_D)).pop();
        for (let i = 0; i < 4; i++) k.box(s * 0.82, 0.62, 0.1, 0.04, 1.18, 0.05, col(WOOD), 0, (i / 4) * Math.PI);
        k.beam(s * 0.5, 0.75, 1.1, s * 0.4, 0.42, 2.9, 0.04, col(WOOD), 5);
      }
      k.b.pop();
    }
    this.boxCol(ax, ay + 0.6, az, 0.85, 0.6, 1.3, 0.7);
    // drying line between two posts, with felt and cloth
    const l0: [number, number] = [26, 84];
    const l1: [number, number] = [31, 80.5];
    for (const [px, pz] of [l0, l1]) k.cyl(px, this.y(px, pz) - 0.2, pz, 0.05, 0.06, 2.3, col(WOOD_D), 6);
    const ly0 = this.y(l0[0], l0[1]) + 2.0;
    k.beam(l0[0], ly0, l0[1], l1[0], ly0, l1[1], 0.012, col(ROPE), 3);
    for (let i = 0; i < 5; i++) {
      const t = 0.12 + i * 0.19;
      this.cloth.ribbon(l0[0] + (l1[0] - l0[0]) * t, ly0, l0[1] + (l1[1] - l0[1]) * t, 0, -0.9 - (i % 2) * 0.3, 0, 0.8, col([0xf3ede0, 0xb22e26, 0xe2d9c6, 0x2a5c92, 0xdba338][i]), 4, 0.5);
    }
    // kumis churn, pails and a wood pile by the fire
    const kx = f.x + 4.2;
    const kz = f.z + 2.4;
    const ky = this.y(kx, kz);
    k.cyl(kx, ky, kz, 0.17, 0.24, 1.0, col(WOOD), 9);
    k.cyl(kx, ky + 1.0, kz, 0.025, 0.025, 0.6, col(WOOD_L), 5);
    for (const hh of [0.2, 0.75]) k.cyl(kx, ky + hh, kz, 0.235 - hh * 0.06, 0.24 - hh * 0.06, 0.05, col(0x2e2a26), 9);
    k.cyl(kx + 0.6, ky, kz + 0.3, 0.17, 0.14, 0.3, col(WOOD_L), 8);
    for (let i = 0; i < 9; i++) {
      const row = i < 4 ? 0 : i < 7 ? 1 : 2;
      const j = i < 4 ? i : i < 7 ? i - 4 : i - 7;
      k.beam(f.x - 4.6, fy + 0.12 + row * 0.2, f.z + 2.2 + j * 0.24 + row * 0.12, f.x - 3.5, fy + 0.12 + row * 0.2, f.z + 2.5 + j * 0.24 + row * 0.12, 0.11, k.tone(WOOD_L, 0.2), 6);
    }
  }

  /** Travel: a low plank deck where the stream runs under the west road, at the road's own height. */
  private lowDeck(): void {
    const k = this.k, road = getRoad('west'), [from, to] = road.bridges[0], half = 7.2;
    const line = road.pts.slice(from - 1, to + 3).map((p, i) => ({ x: p.x, y: road.y[from - 1 + i] + 0.07, z: p.z }));
    const verts: number[] = [], tris: number[] = [], sides: number[][] = [];
    line.forEach((p, i) => {
      const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z), nx = -(b.z - a.z) / l, nz = (b.x - a.x) / l;
      sides.push([nx, nz]);
      for (const s of [-1, 1]) verts.push(p.x + nx * half * s, p.y, p.z + nz * half * s);
      if (i) { const o = i * 2 - 2; tris.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    });
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i], L = Math.hypot(b.x - a.x, b.z - a.z), yaw = Math.atan2(b.x - a.x, b.z - a.z), n = Math.round(L / 0.42), slope = Math.atan((b.y - a.y) / L);
      for (let j = 0; j < n; j++) {
        const t = (j + 0.5) / n;
        k.box(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - 0.045, a.z + (b.z - a.z) * t, half * 2 + (k.rnd() - 0.5) * 0.3, 0.09, L / n - 0.025, k.tone(WOOD_L, 0.16), yaw, -slope);
      }
      for (const s of [-1, 1]) {
        const [px, pz] = sides[i - 1], [qx, qz] = sides[i];
        // a kerb log along each edge, and the beam the planks lie on
        k.beam(a.x + px * s * (half - 0.15), a.y + 0.13, a.z + pz * s * (half - 0.15), b.x + qx * s * (half - 0.15), b.y + 0.13, b.z + qz * s * (half - 0.15), 0.14, k.tone(WOOD, 0.1), 7);
        for (const w of [half - 0.35, half / 3]) k.beam(a.x + px * s * w, a.y - 0.23, a.z + pz * s * w, b.x + qx * s * w, b.y - 0.23, b.z + qz * s * w, 0.15, col(WOOD_D), 6);
        // a short post at each joint, down into the bed
        const bed = this.y(a.x + px * s * (half - 0.35), a.z + pz * s * (half - 0.35));
        if (i > 1 && bed < a.y - 0.3) k.cyl(a.x + px * s * (half - 0.35), bed - 0.4, a.z + pz * s * (half - 0.35), 0.16, 0.18, a.y - bed + 0.1, k.tone(WOOD_D, 0.1), 8);
      }
    }
    this.colliders.push({ kind: 'mesh', x: 0, y: 0, z: 0, r: 0, hx: 0, hy: 0, hz: 0, yaw: 0, verts: new Float32Array(verts), tris: new Uint32Array(tris) });
  }

  /** The Künes bridge: a cambered timber trestle strung with flags. */
  private bridge(): void {
    const k = this.k;
    // travel: from bank to bank at the road's own height, over both channels
    const road = getRoad('south'), [from, to] = travel.on ? [road.bridges[0][0] - 1, road.bridges[0][1] + 1] : [0, 0];
    const ax = either(2.4, road.pts[from].x);
    const az = either(201.5, road.pts[from].z);
    const bx = either(-1.6, road.pts[to].x);
    const bz = either(164.5, road.pts[to].z);
    const y0 = either(this.y(ax, az), road.y[from]) + 0.12;
    const y1 = either(this.y(bx, bz), road.y[to]) + 0.12;
    const half = either(2.3, 7.2);   // travel
    const camber = either(1.5, 1.2);
    const deck: Deck = { ax, az, bx, bz, half, y0, y1, camber };
    this.decks.push(deck);
    const L = Math.hypot(bx - ax, bz - az);
    const ux = (bx - ax) / L;
    const uz = (bz - az) / L;
    const nx = -uz;
    const nz = ux;
    const yaw = Math.atan2(ux, uz);
    const at = (t: number): number => y0 + (y1 - y0) * t + Math.sin(t * Math.PI) * camber;
    // planks
    const n = Math.round(L / 0.42);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const slope = Math.atan(((at(t + 0.01) - at(t - 0.01)) / (0.02 * L)));
      const w = half * 2 + 0.2 + (k.rnd() - 0.5) * 0.14;
      k.box(ax + ux * L * t + nx * (k.rnd() - 0.5) * 0.05, at(t) - 0.06, az + uz * L * t + nz * (k.rnd() - 0.5) * 0.05, w, 0.09, 0.39, k.tone(WOOD_L, 0.16), yaw, -slope);
    }
    // stringers, rails, posts, piers
    // a rail post is a hewn log proud of the top rail: six flat faces, each its own tone, tapering to an end sawn
    // a little out of square and pale. The rails are let into it: they run to its heart and nothing clasps them
    // (its own numbers come from where it stands: the kit's one run of random numbers is left as it was, since
    // everything built after the bridge draws its place and size from that run)
    const railPost = (x: number, y: number, z: number): void => {
      const hx = Math.round(x * 10);
      const hz = Math.round(z * 10);
      const hh = (n: number): number => hash2(hx + n * 3, hz - n * 5, 91 + n);
      const r = 0.112 + hh(0) * 0.014;
      const tone = 0.92 + hh(1) * 0.16;
      // (round-hewn, not sawn square: ten faces of unequal width, some cut deeper than others, narrowing to the
      // top, and the top sawn on a slant)
      const N = 10;
      const ang: number[] = [];
      const rad: number[] = [];
      for (let i = 0; i < N; i++) {
        ang.push(((i + (hh(i + 2) - 0.5) * 0.66) / N) * Math.PI * 2);
        rad.push(r * (0.92 + hh(i + 12) * 0.16));
      }
      const tx = (hh(22) - 0.5) * 1.1;
      const tz = (hh(23) - 0.5) * 1.1;
      const H = 1.5;
      const K = 0.72;
      const topY = (i: number): number => H + (Math.cos(ang[i]) * tx + Math.sin(ang[i]) * tz) * rad[i] * K;
      k.b.push().translate(x, y - 0.2, z).rotate(0, yaw, 0);
      const cap = col(WOOD_L);
      const cn = new THREE.Vector3(-tx, 1, -tz).normalize();
      const centre = k.b.vert(0, H, 0, cn.x, cn.y, cn.z, cap);
      for (let i = 0; i < N; i++) {
        const j = (i + 1) % N;
        const am = (ang[i] + ang[j] + (j === 0 ? Math.PI * 2 : 0)) / 2;
        // (a face is never its neighbour's tone: the post reads as hewn all round, not as two sawn sides)
        const c = col(WOOD_D, tone * ((i % 2 === 0 ? 0.76 : 1.06) + 0.16 * hh(i + 30)));
        const ca = Math.cos(am);
        const sa = Math.sin(am);
        const v0 = k.b.vert(Math.cos(ang[i]) * rad[i], 0, Math.sin(ang[i]) * rad[i], ca, 0.12, sa, c);
        const v1 = k.b.vert(Math.cos(ang[j]) * rad[j], 0, Math.sin(ang[j]) * rad[j], ca, 0.12, sa, c);
        const u0 = k.b.vert(Math.cos(ang[i]) * rad[i] * K, topY(i), Math.sin(ang[i]) * rad[i] * K, ca, 0.12, sa, c);
        const u1 = k.b.vert(Math.cos(ang[j]) * rad[j] * K, topY(j), Math.sin(ang[j]) * rad[j] * K, ca, 0.12, sa, c);
        k.b.quad(v0, u0, u1, v1);
        const t0 = k.b.vert(Math.cos(ang[i]) * rad[i] * K, topY(i), Math.sin(ang[i]) * rad[i] * K, cn.x, cn.y, cn.z, cap);
        const t1 = k.b.vert(Math.cos(ang[j]) * rad[j] * K, topY(j), Math.sin(ang[j]) * rad[j] * K, cn.x, cn.y, cn.z, cap);
        k.b.tri(centre, t1, t0);
      }
      k.b.pop();
    };
    const seg = either(12, 24);
    for (let s = -1; s <= 1; s += 2) {
      for (let i = 0; i < seg; i++) {
        const t0 = i / seg;
        const t1 = (i + 1) / seg;
        const x0 = ax + ux * L * t0 + nx * half * s;
        const z0 = az + uz * L * t0 + nz * half * s;
        const x1 = ax + ux * L * t1 + nx * half * s;
        const z1 = az + uz * L * t1 + nz * half * s;
        k.beam(x0 - nx * s * 0.5, at(t0) - 0.24, z0 - nz * s * 0.5, x1 - nx * s * 0.5, at(t1) - 0.24, z1 - nz * s * 0.5, 0.13, col(WOOD_D), 6);
        k.beam(x0, at(t0) + 1.02, z0, x1, at(t1) + 1.02, z1, 0.068, k.tone(WOOD, 0.1), 7);
        k.beam(x0, at(t0) + 0.55, z0, x1, at(t1) + 0.55, z1, 0.052, k.tone(WOOD, 0.1), 6);
        railPost(x0, at(t0), z0);
        if (i === seg - 1) railPost(x1, at(t1), z1);
      }
    }
    for (let i = 1; i < seg; i += 2) {
      const t = i / seg;
      const cx = ax + ux * L * t;
      const cz = az + uz * L * t;
      const top = at(t) - 0.3;
      const bed = Math.min(this.y(cx + nx * 2, cz + nz * 2), this.y(cx - nx * 2, cz - nz * 2)) - 0.6;
      for (const s of [-1, 1]) k.beam(cx + nx * (half + 0.25) * s, bed, cz + nz * (half + 0.25) * s, cx + nx * (half - 0.35) * s, top, cz + nz * (half - 0.35) * s, 0.17, k.tone(WOOD_D, 0.1), 7);
      k.beam(cx + nx * (half + 0.1), top - 0.1, cz + nz * (half + 0.1), cx - nx * (half + 0.1), top - 0.1, cz - nz * (half + 0.1), 0.14, col(WOOD_D), 6);
      k.beam(cx + nx * (half + 0.15), bed + 0.5, cz + nz * (half + 0.15), cx - nx * (half - 0.2), top - 0.3, cz - nz * (half - 0.2), 0.07, col(WOOD), 5);
      k.beam(cx - nx * (half + 0.15), bed + 0.5, cz - nz * (half + 0.15), cx + nx * (half - 0.2), top - 0.3, cz + nz * (half - 0.2), 0.07, col(WOOD), 5);
    }
    // tall end posts with horse-tail finials, flags strung the whole length
    const posts: Array<[number, number, number]> = [];
    for (const t of [0, 1]) {
      for (const s of [-1, 1]) {
        const px = ax + ux * L * t + nx * (half + 0.15) * s;
        const pz = az + uz * L * t + nz * (half + 0.15) * s;
        const py = at(t);
        k.cyl(px, py - 0.6, pz, 0.1, 0.14, 5.0, col(WOOD_D), 7);
        for (let i = 0; i < 2; i++) k.cyl(px, py + 2.6 + i * 0.9, pz, 0.135, 0.135, 0.12, col(i ? OCHRE : RED), 7);
        k.b.push().translate(px, py + 4.45, pz).add(new THREE.SphereGeometry(0.13, 7, 6), col(OCHRE)).pop();
        this.cloth.ribbon(px, py + 4.3, pz, 0.1 * s, -1.0, 0.1, 0.24, col(0xe8e2d4), 5, 0.6);
        posts.push([px, py + 4.2, pz]);
        this.cylCol(px, py - 0.6, pz, 0.16, 4);
      }
    }
    // a few stones stand proud of the bar below the bridge's upstream rail, half buried, each a top and a side
    k.aside(() => {
      for (let i = 0; i < 8; i++) {
        // (the first is the big one, set on the bar's crest under the rail; each stands out of the gravel far
        // enough to show a broad top and a pitched side, with clear gravel between it and the next)
        const sx = i === 0 ? -6.4 : -6.9 - hash2(i, 3, 95) * 2.9;
        const sz = i === 0 ? 175.8 : 174.7 + hash2(i, 7, 96) * 4.2;
        if (i > 0 && Math.hypot(sx + 6.4, sz - 175.8) < 0.9) continue;
        const gy = this.y(sx, sz);
        if (gy < -7.42) continue;
        const sr = i === 0 ? 0.31 : 0.16 + hash2(i, 11, 97) * 0.1;
        k.stone(sx, gy + sr * 0.24, sz, sr * (1 + hash2(i, 13, 98) * 0.35), sr * 0.7, sr * 0.86, k.tone(hash2(i, 19, 94) < 0.3 ? STONE_D : STONE_L, 0.08), hash2(i, 17, 99) * 6.28, 0.24 + hash2(i, 23, 90) * 0.2);
      }
    });
    this.flagLine(posts[0][0], posts[0][1], posts[0][2], posts[2][0], posts[2][1], posts[2][2], 1.5, 34);
    this.flagLine(posts[1][0], posts[1][1], posts[1][2], posts[3][0], posts[3][1], posts[3][2], 1.5, 34);
    this.flagLine(posts[0][0], posts[0][1], posts[0][2], posts[1][0], posts[1][1], posts[1][2], 0.4, 7);
    this.flagLine(posts[2][0], posts[2][1], posts[2][2], posts[3][0], posts[3][1], posts[3][2], 0.4, 7);
    // colliders: the deck in slabs, a rail each side
    const cs = 16;
    const verts = new Float32Array((cs + 1) * 6);
    const tris = new Uint32Array(cs * 6);
    for (let i = 0; i <= cs; i++) {
      const t = i / cs;
      // the ends dip into the bank so there is no lip to trip on
      const yy = at(t) - (i === 0 || i === cs ? 0.5 : 0);
      for (let s = 0; s < 2; s++) {
        const o = (i * 2 + s) * 3;
        const side = s ? 1 : -1;
        verts[o] = ax + ux * L * t + nx * (half + 0.15) * side + (i === 0 ? -ux : i === cs ? ux : 0) * 1.2;
        verts[o + 1] = yy;
        verts[o + 2] = az + uz * L * t + nz * (half + 0.15) * side + (i === 0 ? -uz : i === cs ? uz : 0) * 1.2;
      }
      if (i < cs) {
        const a = i * 2;
        tris.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], i * 6);   // facing up: only that side holds anybody
        const tm = (i + 0.5) / cs;
        for (const sd of [-1, 1]) this.boxCol(ax + ux * L * tm + nx * half * sd, at(tm) + 0.55, az + uz * L * tm + nz * half * sd, 0.09, 0.7, L / cs / 2 + 0.05, yaw);
      }
    }
    this.colliders.push({ kind: 'mesh', x: 0, y: 0, z: 0, r: 0, hx: 0, hy: 0, hz: 0, yaw: 0, verts, tris });
  }

  /** The Field of Kings: the barrow door, the Golden Mound's kerb and crown, the Watchers' circle, balbals. */
  private kings(): void {
    const k = this.k;
    // ---- door of the Barrow of the Forty, cut into the south face of its mound
    const d = getPoi('barrow_door');
    const dz = d.z - 1.5;
    const gy = this.y(d.x, dz);
    for (const s of [-1, 1]) {
      // (Gate 4, B8 item 8b: the door was three blocks) two rough-hewn jambs, leaning in a little to the lintel
      k.hewn(d.x + s * 1.55, gy - 0.3, dz + 0.1, 1.0, 3.9, 0.95, col(STONE, 0.95), s * 0.08, 0, { edge: 0.05, lump: 0.035, chips: 12, taper: 0.1, seg: 0.16, facet: true });
      this.cylCol(d.x + s * 1.55, gy, dz, 0.6, 3.4);
      // retaining walls of stacked stone curving back into the mound
      for (let i = 0; i < 7; i++) {
        const t = i / 6;
        const wx = d.x + s * (2.3 + t * 2.6);
        const wz = dz - 0.2 - t * t * 2.6;
        const wy = this.y(wx, wz);
        const hh = 2.6 - t * 1.5;
        for (let j = 0; j < 3; j++) k.stone(wx, wy + 0.3 + j * hh * 0.33, wz, 0.6, hh * 0.24, 0.5, k.tone(j % 2 ? STONE : STONE_D, 0.12), k.rnd() * 3);
      }
      this.boxCol(d.x + s * 3.4, gy + 1, dz - 0.9, 1.5, 1.2, 0.5, s * -0.6);
      // cold braziers either side: lit when the barrow is opened
      const bx = d.x + s * 2.7;
      const bz = dz + 2.3;
      const by = this.y(bx, bz);
      k.cyl(bx, by - 0.1, bz, 0.09, 0.2, 1.1, col(STONE_D), 6);
      k.b.push().translate(bx, by + 1.12, bz).rotate(Math.PI, 0, 0).add(new THREE.SphereGeometry(0.36, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), col(0x3a302a)).pop();
      this.fires.push({ x: bx, y: by + 1.2, z: bz, size: 0.6, kind: 'torch' });
      this.cylCol(bx, by, bz, 0.25, 1.2);
    }
    k.hewn(d.x, gy + 3.25, dz + 0.1, 4.6, 0.85, 1.1, col(STONE_L, 0.92), 0.02, 0, { edge: 0.05, lump: 0.04, chips: 14, seg: 0.16, facet: true });
    // engine2: the door stands open and the way goes on under the mound, so the dark board and its block behind the door are gone. A
    // porch of stone covers the four metres where the way is still higher than the grass.
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
      const pz = dz - 0.95 - i * 1.4, top = gy + 3.3 - i * 0.56, low = Math.min(gy, this.y(d.x + s * 2.6, pz)) - 0.5;
      k.hewn(d.x + s * 2.45, low, pz, 0.8, top - low, 1.44, k.tone(i % 2 ? STONE : STONE_D, 0.1), 0, 0, { edge: 0.05, lump: 0.035, chips: 8, seg: 0.3, facet: true });
      if (s > 0) k.hewn(d.x, top - 0.12, pz, 5.9 - i * 0.2, 0.55, 1.46, k.tone(i % 2 ? STONE_L : STONE, 0.1), 0, 0, { edge: 0.05, lump: 0.04, chips: 10, seg: 0.3, facet: true });
    }
    k.box(d.x, gy + 0.05, dz + 0.9, 3.2, 0.14, 2.2, col(STONE_D, 0.9));

    // ---- the Golden Mound: kerb stones round its foot, a ring and stele on its crown
    const G = GREAT_MOUND;
    const kerb = 54;
    for (let i = 0; i < kerb; i++) {
      const a = (i / kerb) * Math.PI * 2;
      const x = G.x + Math.sin(a) * (G.r + 0.5);
      const z = G.z + Math.cos(a) * (G.r + 0.5);
      if (this.zone.roadDistAt(x, z) < 4) continue;
      const s = 0.8 + k.rnd() * 0.5;
      k.monolith(x, this.y(x, z), z, 1.0 * s, 1.25 * s, 0.55 * s, k.tone(i % 4 === 0 ? STONE_L : STONE, 0.1), a, (k.rnd() - 0.5) * 0.24);
    }
    const cy = this.y(G.x, G.z);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const x = G.x + Math.sin(a) * 5.2;
      const z = G.z + Math.cos(a) * 5.2;
      k.monolith(x, this.y(x, z), z, 0.8, 2.3 + (i % 3) * 0.4, 0.5, k.tone(STONE, 0.1), a, (k.rnd() - 0.5) * 0.16);
      this.cylCol(x, this.y(x, z), z, 0.45, 2.2);
    }
    k.monolith(G.x, cy, G.z, 1.2, 4.4, 0.7, col(STONE_L), 0.4, 0.03);
    for (let i = 0; i < 4; i++) k.box(G.x + Math.sin(0.4) * 0.37, cy + 1.6 + i * 0.5, G.z + Math.cos(0.4) * 0.37, 0.5 - i * 0.06, 0.06, 0.04, col(OCHRE, 0.8), 0.4);
    this.cylCol(G.x, cy, G.z, 0.7, 4);
    // a processional line of balbals up the south-west flank
    for (let i = 0; i < 12; i++) {
      const t = i / 11;
      const a = 2.5;
      const rr = G.r + 14 - t * (G.r + 6);
      const x = G.x + Math.sin(a) * rr + (i % 2 ? 1.7 : -1.7) * Math.cos(a);
      const z = G.z + Math.cos(a) * rr - (i % 2 ? 1.7 : -1.7) * Math.sin(a);
      this.balbal(x, z, a + Math.PI + (k.rnd() - 0.5) * 0.4, 0.95 + k.rnd() * 0.3);
    }

    // ---- lesser mounds: a stele each, balbals facing east
    for (const m of MOUNDS) {
      if (m === GREAT_MOUND) continue;
      if (m !== DUNGEON_MOUND) k.monolith(m.x, this.y(m.x, m.z), m.z, 0.7, 2.0 + k.rnd(), 0.4, k.tone(STONE, 0.1), k.rnd() * 3, (k.rnd() - 0.5) * 0.2);
      const cnt = 3 + Math.floor(k.rnd() * 3);
      for (let i = 0; i < cnt; i++) {
        const x = m.x + m.r + 2.5 + i * 1.9;
        const z = m.z + (k.rnd() - 0.5) * 1.2 + (m === DUNGEON_MOUND ? -8 : 0);
        if (this.zone.roadDistAt(x, z) < 3) continue;
        this.balbal(x, z, Math.PI / 2 + (k.rnd() - 0.5) * 0.3, 0.8 + k.rnd() * 0.4);
      }
    }

    // ---- Circle of the Watchers
    const r = getPoi('stone_ring');
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const x = r.x + Math.sin(a) * 13.5;
      const z = r.z + Math.cos(a) * 13.5;
      const h = 3.2 + ((i * 7) % 5) * 0.35;
      const y = this.y(x, z);
      k.monolith(x, y, z, 1.25, h, 0.7, k.tone(i % 3 ? STONE : STONE_D, 0.1), a, (k.rnd() - 0.5) * 0.12);
      this.cylCol(x, y, z, 0.7, h);
      if (i % 5 === 0) {
        const a2 = ((i + 1) / 14) * Math.PI * 2;
        const x2 = r.x + Math.sin(a2) * 13.5;
        const z2 = r.z + Math.cos(a2) * 13.5;
        k.b.push().translate((x + x2) / 2, y + 3.3, (z + z2) / 2).rotate(0, Math.atan2(x2 - x, z2 - z), 0).add(new THREE.BoxGeometry(0.95, 0.6, Math.hypot(x2 - x, z2 - z) + 1.2, 1, 1, 3), k.tone(STONE_L, 0.08)).pop();
      }
    }
    // a kerb of low stones round the river side of the bluff: the bank below is too steep to climb back up,
    // and a horse at the charge must not go over it (open to the north, where the terrace runs on)
    const kerbN = 36;
    for (let i = 0; i < kerbN; i++) {
      const a = -1.65 + (i / (kerbN - 1)) * 3.3;
      const x = r.x + Math.sin(a) * 16.2;
      const z = r.z + Math.cos(a) * 16.2;
      const s = 0.85 + k.rnd() * 0.35;
      const y = this.y(x, z);
      k.monolith(x, y, z, 1.5 * s, 1.15 * s, 0.6 * s, k.tone(i % 4 === 0 ? STONE_L : i % 3 ? STONE : STONE_D, 0.1), a, (k.rnd() - 0.5) * 0.2);
      this.boxCol(x, y + 0.55, z, 0.82, 0.6, 0.38, a);
    }
    const ry = this.y(r.x, r.z);
    k.box(r.x, ry + 0.45, r.z, 2.6, 0.5, 1.5, col(STONE_D), 0.3);
    k.box(r.x, ry + 0.15, r.z, 3.1, 0.3, 2.0, col(STONE), 0.3);
    this.boxCol(r.x, ry + 0.35, r.z, 1.3, 0.35, 0.75, 0.3);
  }

  /**
   * The herders' fires (order 5.12; the eight places are src/play/falling.ts, where a fallen rider wakes): a ring of
   * stones with a fire in it, a small pot on three sticks, a lean-to of felt on two forked poles with its back to the
   * wind, and a log to sit on. Its smoke stands over it, to be seen from far off.
   */
  /**
   * The red camp (orders 3.6 and 6.5; the places are src/play/mares.ts MARES_AT): four tents of red felt round a
   * cold fire, Karabas's the largest with a black horsetail standard at its door, and east of them the picket line,
   * a rope on five stakes where the stolen mares stand tied, walled behind with rock.
   */
  private redCamp(): void {
    const k = this.k, b = k.b;
    /** a sheet of felt between four corners, seen from both sides: its outer face and its darker inside */
    const sheet = (p: number[][], out: C, inn: C): void => {
      const u = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]], v = [p[3][0] - p[0][0], p[3][1] - p[0][1], p[3][2] - p[0][2]];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const l = Math.hypot(n[0], n[1], n[2]) || 1;
      const a = p.map((q) => b.vert(q[0], q[1], q[2], n[0] / l, n[1] / l, n[2] / l, out));
      b.quad(a[0], a[1], a[2], a[3]);
      const c = p.map((q) => b.vert(q[0] - (n[0] / l) * 0.02, q[1] - (n[1] / l) * 0.02, q[2] - (n[2] / l) * 0.02, -n[0] / l, -n[1] / l, -n[2] / l, inn));
      b.quad(c[3], c[2], c[1], c[0]);
    };
    /** a ridge tent: its door looks along `yaw`; `len` along the ridge, `w` the half width at the ground, `h` the ridge */
    const tent = (x: number, z: number, yaw: number, len: number, w: number, h: number): void => {
      const fx = Math.sin(yaw), fz = Math.cos(yaw), sx = Math.cos(yaw), sz = -Math.sin(yaw);
      const at = (along: number, side: number, up: number): number[] => {
        const px = x + fx * along + sx * side, pz = z + fz * along + sz * side;
        return [px, this.y(px, pz) + up, pz];
      };
      const red = k.tone(0x8e2a22, 0.07), redD = k.tone(0x7a2420, 0.06), inside = col(0x3a1614), band = col(0x1c1614);
      const F = len / 2, B = -len / 2;
      // (Gate 4, B8: a tent was a prism of four flat cards. It is felt over a ridge pole: each slope hangs in
      // from the ridge to its pegs and hangs deeper between them, its foot is drawn in between the pegs' stones,
      // it is sewn of three widths, bleached at the ridge and dark with wet at the foot; the door's flaps are
      // folded back and the back wall hangs in. The ridge stands at the height of the ground under its middle
      // and only the hem follows the ground)
      const y0 = this.y(x, z), seed = k.rnd() * 6;
      const PEGS = 5, hyp = Math.hypot(w, h);
      /** a point of the tent's own space set in the world: the hem on the ground, all above 0.6 m rigid */
      const set = (along: number, side: number, up: number): number[] => {
        const px = x + fx * along + sx * side, pz = z + fz * along + sz * side;
        const f = Math.min(1, Math.max(0, up) / 0.6);
        return [px, this.y(px, pz) * (1 - f) + y0 * f + up, pz];
      };
      /** a slope's felt: u along the ridge from the back to the door, v from the ridge down to the foot */
      const slope = (s: number, u: number, v: number): number[] => {
        const slack = 0.5 - 0.5 * Math.cos(u * PEGS * Math.PI * 2); // 0 on a peg's line, 1 half way between two
        const sag = Math.sin(Math.PI * v) * w * (0.08 + 0.085 * slack * v + 0.03 * Math.sin(u * 7 + seed + s) * Math.sin(v * 3.1));
        const side = w * v * (1.02 - 0.05 * slack * v * v), up = h * (1 - v) * (1 - 0.05 * Math.sin(Math.PI * u)) + 0.07 * slack * v ** 6;
        return set(B + u * len, s * (side - (h / hyp) * sag), up - (w / hyp) * sag);
      };
      /** felt on a grid of points, seen from both sides; its outer face is the one turned from the tent's middle */
      const cloth = (P: (i: number, j: number) => number[], ni: number, nj: number, tint: (i: number, j: number) => C): void => {
        const pts: number[][][] = [];
        for (let i = 0; i <= ni; i++) { pts.push([]); for (let j = 0; j <= nj; j++) pts[i].push(P(i, j)); }
        const mid = set(0, 0, h * 0.35);
        const nrm = (i: number, j: number): number[] => {
          const a = pts[Math.max(0, i - 1)][j], c = pts[Math.min(ni, i + 1)][j], d = pts[i][Math.max(0, j - 1)], e = pts[i][Math.min(nj, j + 1)];
          const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = e[0] - d[0], vy = e[1] - d[1], vz = e[2] - d[2];
          const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], l = Math.hypot(n[0], n[1], n[2]) || 1;
          return [n[0] / l, n[1] / l, n[2] / l];
        };
        const c0 = pts[ni >> 1][nj >> 1], n0 = nrm(ni >> 1, nj >> 1);
        const turn = n0[0] * (c0[0] - mid[0]) + n0[1] * (c0[1] - mid[1]) + n0[2] * (c0[2] - mid[2]) < 0 ? -1 : 1;
        const out: number[][] = [], inn: number[][] = [];
        for (let i = 0; i <= ni; i++) {
          out.push([]); inn.push([]);
          for (let j = 0; j <= nj; j++) {
            const p = pts[i][j], n = nrm(i, j).map((q) => q * turn);
            out[i].push(b.vert(p[0], p[1], p[2], n[0], n[1], n[2], tint(i, j)));
            inn[i].push(b.vert(p[0] - n[0] * 0.02, p[1] - n[1] * 0.02, p[2] - n[2] * 0.02, -n[0], -n[1], -n[2], inside));
          }
        }
        for (let i = 0; i < ni; i++) for (let j = 0; j < nj; j++) {
          if (turn > 0) { b.quad(out[i][j], out[i + 1][j], out[i + 1][j + 1], out[i][j + 1]); b.quad(inn[i][j + 1], inn[i + 1][j + 1], inn[i + 1][j], inn[i][j]); }
          else { b.quad(out[i][j + 1], out[i + 1][j + 1], out[i + 1][j], out[i][j]); b.quad(inn[i][j], inn[i + 1][j], inn[i + 1][j + 1], inn[i][j + 1]); }
        }
      };
      // the slopes' columns: ten along the ridge, a peg at every second, and three close together at each seam
      const us: number[] = [];
      for (let i = 0; i <= 10; i++) us.push(i / 10);
      for (const q of [1 / 3, 2 / 3]) us.push(q - 0.014, q, q + 0.014);
      us.sort((p, q) => p - q);
      const vs = [0, 0.1, 0.25, 0.42, 0.6, 0.76, 0.865, 0.88, 0.94, 1];
      /** the felt's colour down a slope: bleached at the ridge, darker to the foot, a dark band along the hem */
      const shade = (c: C, u: number, v: number): C => {
        if (v > 0.87) return band.clone().multiplyScalar(1 - (v - 0.87) * 2.2);
        const seam = Math.min(Math.abs(u - 1 / 3), Math.abs(u - 2 / 3)) < 0.005 ? 0.72 : 1;
        const worn = 0.93 + 0.1 * Math.sin(u * 19 + v * 5 + seed) + 0.06 * Math.sin(u * 47 + v * 13 + seed * 3);
        return c.clone().multiplyScalar((1.16 - 0.42 * v * v) * seam * worn).lerp(col(0x6a5a4c), 0.16 * (1 - v) + 0.1 * v ** 4);
      };
      for (const s of [-1, 1]) {
        const c = s > 0 ? red : redD;
        cloth((i, j) => slope(s, us[i], vs[j]), us.length - 1, vs.length - 1, (i, j) => shade(c, us[i], vs[j]));
        // the door's flap on this side, folded back: from the slope's edge in to the door's edge, bellied out
        cloth((i, j) => {
          const t = j / 6, e = i / 6, o = slope(s, 1, 0.2 + 0.8 * t);
          const door = set(F, s * w * (0.2 + 0.22 * t ** 1.3), h * 0.8 * (1 - t));
          // two soft folds across it, deeper to the foot, and its free edge turned out
          const belly = (Math.sin(e * Math.PI * 2.5 + 0.3 + s) * 0.07 * Math.sin(Math.PI * Math.min(1, e * 1.15)) + e ** 3 * 0.12) * (0.25 + 0.75 * t);
          return [o[0] + (door[0] - o[0]) * e + fx * belly, o[1] + (door[1] - o[1]) * e, o[2] + (door[2] - o[2]) * e + fz * belly];
        }, 6, 6, (i, j) => shade(redD, 0.12 + (i / 6) * 0.1, 0.2 + 0.8 * (j / 6) > 0.87 ? 0.9 : 0.2 + 0.7 * (j / 6)));
      }
      // its back is closed: felt from one slope's edge to the other's, hanging in a little
      // (two widths sewn down its middle, and the slopes' dark band along its foot)
      const es = [0, 0.25, 0.486, 0.5, 0.514, 0.75, 1];
      cloth((i, j) => {
        const v = Math.max(0.02, vs[j]), e = es[i], l = slope(-1, 0, v), r = slope(1, 0, v);
        const belly = Math.sin(Math.PI * v) ** 0.8 * (1 - (e * 2 - 1) ** 2) * w * (0.12 + 0.03 * Math.sin(e * 9 + seed));
        return [l[0] + (r[0] - l[0]) * e + fx * belly, l[1] + (r[1] - l[1]) * e, l[2] + (r[2] - l[2]) * e + fz * belly];
      }, es.length - 1, vs.length - 1, (i, j) => shade(redD, i === 3 ? 1 / 3 : 0.1 + es[i] * 0.15, vs[j]));
      // a guy rope from each end of the ridge to a peg in the ground
      for (const e of [F, B]) {
        const top = set(e + Math.sign(e) * 0.2, 0, h), peg = set(e + Math.sign(e) * (h * 0.75), Math.sign(e) * 0.3, 0);
        if (e < 0) k.beam(top[0], top[1], top[2], peg[0], peg[1] + 0.06, peg[2], 0.012, col(ROPE), 3);
        if (e < 0) k.beam(peg[0], peg[1] - 0.1, peg[2], peg[0] - fx * Math.sign(e) * 0.07, peg[1] + 0.2, peg[2] - fz * Math.sign(e) * 0.07, 0.022, col(WOOD_D), 4);
      }
      // the dark of its mouth, a little inside the door
      const m0 = at(F - 0.5, -w * 0.5, 0), m1 = at(F - 0.5, w * 0.5, 0), mt = at(F - 0.5, 0, h * 0.82);
      sheet([m1, mt, mt, m0], col(0x120c0b), col(0x120c0b));
      // the poles: two crossed at each end, standing over the ridge, and the ridge pole
      for (const e of [F, B]) for (const s of [-1, 1]) {
        const foot = at(e, s * w * 0.98, -0.1), head = at(e, -s * 0.22, h + 0.5);
        k.beam(foot[0], foot[1], foot[2], head[0], head[1], head[2], 0.045, col(WOOD_D), 5);
      }
      const r0 = at(F + 0.25, 0, h + 0.02), r1 = at(B - 0.25, 0, h + 0.02);
      k.beam(r0[0], r0[1], r0[2], r1[0], r1[1], r1[2], 0.04, col(WOOD), 5);
      // stones on its skirts
      for (let i = 0; i < 5; i++) for (const s of [-1, 1]) {
        const q = at(B + (i + 0.5) * (len / 5), s * (w + 0.12), 0.06);
        k.stone(q[0], q[1], q[2], 0.2, 0.12, 0.16, k.tone(STONE_D, 0.14), k.rnd() * 6);
      }
    };
    // Karabas's tent, its door to the fire, and a black horsetail standard beside the door
    tent(176, -6, Math.atan2(180 - 176, -12 + 6), 5.2, 2.5, 2.7);
    {
      const x = 178.4, z = -6.6, y = this.y(x, z);
      k.beam(x, y - 0.2, z, x, y + 3.5, z, 0.035, col(WOOD_D), 5);
      b.push().translate(x, y + 3.55, z).scale(0.07, 0.09, 0.07).add(new THREE.IcosahedronGeometry(1, 0), col(0x8a8a8e)).pop();
      for (let i = 0; i < 4; i++) {
        const a = i * 1.57 + 0.4;
        k.beam(x + Math.sin(a) * 0.03, y + 3.45, z + Math.cos(a) * 0.03, x + Math.sin(a) * 0.2, y + 2.7, z + Math.cos(a) * 0.2, 0.04, col(0x17140f), 4);
      }
    }
    // three smaller tents, their doors to the fire
    for (const [x, z] of [[185.5, -7.5], [172.5, -15.5], [180.5, -19.5]]) tent(x, z, Math.atan2(180 - x, -12 - z), 3.6, 1.8, 2.0);
    // the cold fire: a ring of stones, charred ends and grey ash, no flame and no smoke
    {
      const x = 180, z = -12, y = this.y(x, z);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        k.stone(x + Math.sin(a) * 0.75, y + 0.08, z + Math.cos(a) * 0.75, 0.24, 0.15, 0.18, k.tone(STONE_D, 0.15), a);
      }
      b.push().translate(x, y + 0.04, z).add(new THREE.CylinderGeometry(0.55, 0.62, 0.06, 9), col(0x6c6862)).pop();
      for (let i = 0; i < 4; i++) {
        const a = i * 1.7 + 0.3;
        k.beam(x + Math.sin(a) * 0.5, y + 0.07, z + Math.cos(a) * 0.5, x - Math.sin(a) * 0.1, y + 0.16, z - Math.cos(a) * 0.1, 0.05, col(0x1a1512), 5);
      }
      // a log to sit on and a saddle left on it
      k.beam(x + 1.6, y + 0.16, z - 1.0, x + 2.3, y + 0.16, z + 0.9, 0.17, col(WOOD_D), 7);
    }
    // the picket line: five stakes, the rope from head to head with a sag between, a tie hanging at each mare's place
    {
      const z = -18.6, x0 = 184.6, x1 = 208.0;
      const rope = col(0xb9a680);
      let px = 0, py = 0;
      for (let i = 0; i <= 4; i++) {
        const x = x0 + ((x1 - x0) * i) / 4, y = this.y(x, z);
        k.beam(x, y - 0.25, z, x, y + 1.28, z, 0.055, col(WOOD_D), 6);
        if (i) {
          const mx = (px + x) / 2, my = (py + y) / 2 + 1.02;
          k.beam(px, py + 1.2, z, mx, my, z, 0.016, rope, 4);
          k.beam(mx, my, z, x, y + 1.2, z, 0.016, rope, 4);
        }
        px = x;
        py = y;
      }
      for (let i = 0; i < 12; i++) {
        const x = 190 + (i - 2) * 1.8, y = this.y(x, z);
        k.beam(x, y + 1.1, z, x + 0.05, y + 0.72, z - 0.12, 0.011, rope, 3);
      }
      // rock behind the line, where a horse cannot go: a wall of boulders, some great, some small
      for (let i = 0; i < 15; i++) {
        const x = 184 + i * 1.7 + (k.rnd() - 0.5) * 0.8, zz = -23.6 - k.rnd() * 1.4, s = 0.7 + k.rnd() * 0.9, y = this.y(x, zz);
        k.stone(x, y + s * 0.34, zz, s * 1.25, s * 0.8, s, k.tone(i % 3 ? STONE : STONE_D, 0.14), k.rnd() * 6, k.rnd() * 0.25);
        if (i % 2) k.stone(x + 0.8, y + 0.16, zz + 0.9, 0.42, 0.3, 0.36, k.tone(STONE_L, 0.12), k.rnd() * 6);
      }
    }
  }

  private herderFires(): void {
    const k = this.k;
    HERDER_FIRES.forEach((f, n) => {
      const fy = this.y(f.x, f.z);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + n;
        k.stone(f.x + Math.sin(a) * 0.62, fy + 0.07, f.z + Math.cos(a) * 0.62, 0.2, 0.13, 0.16, k.tone(STONE_D, 0.15), a);
      }
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + 0.4 + n;
        k.beam(f.x + Math.sin(a) * 0.42, fy + 0.05, f.z + Math.cos(a) * 0.42, f.x - Math.sin(a) * 0.08, fy + 0.2, f.z - Math.cos(a) * 0.08, 0.05, col(0x2a1c14), 5);
      }
      k.b.push().translate(f.x, fy + 0.05, f.z).add(new THREE.CylinderGeometry(0.32, 0.4, 0.08, 8), (_p, _n, out, d) => {
        out.setRGB(1.0, 0.36, 0.08);
        d[1] = 0.8;
      }).pop();
      // the pot: three sticks tied at the top, the pot hung under them
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.2 + n;
        k.beam(f.x + Math.sin(a) * 0.7, fy, f.z + Math.cos(a) * 0.7, f.x, fy + 1.45, f.z, 0.028, col(WOOD_D), 5);
      }
      k.beam(f.x, fy + 1.42, f.z, f.x, fy + 0.78, f.z, 0.01, col(0x2a2622), 3);
      k.b.push().translate(f.x, fy + 0.66, f.z).rotate(Math.PI, 0, 0).add(new THREE.SphereGeometry(0.22, 9, 5, 0, Math.PI * 2, 0, Math.PI / 2), col(0x26221f)).pop();
      k.b.push().translate(f.x, fy + 0.66, f.z).rotate(Math.PI / 2, 0, 0).add(new THREE.TorusGeometry(0.22, 0.02, 4, 10), col(0x322c28)).pop();
      // the lean-to, 3 m off, open to the fire: two forked poles, a ridge, a felt laid from it to the ground behind,
      // weighted with stones
      const yaw = n * 2.4 + 0.7;
      const ox = Math.sin(yaw), oz = Math.cos(yaw);
      const sx = Math.cos(yaw), sz = -Math.sin(yaw);
      const lx = f.x + ox * 3.0, lz = f.z + oz * 3.0;
      const at = (side: number, back: number): [number, number] => [lx + sx * side + ox * back, lz + sz * side + oz * back];
      const [ax, az] = at(-1.3, 0), [bx, bz] = at(1.3, 0), [cx, cz] = at(-1.4, 1.9), [dx, dz] = at(1.4, 1.9);
      const ay = this.y(ax, az), by = this.y(bx, bz), cy = this.y(cx, cz), dy = this.y(dx, dz);
      k.beam(ax, ay - 0.1, az, ax, ay + 1.5, az, 0.045, col(WOOD_D), 5);
      k.beam(bx, by - 0.1, bz, bx, by + 1.5, bz, 0.045, col(WOOD_D), 5);
      k.beam(ax - sx * 0.2, ay + 1.46, az - sz * 0.2, bx + sx * 0.2, by + 1.46, bz + sz * 0.2, 0.035, col(WOOD), 5);
      const felt = k.tone(0xcfc6b2, 0.06), feltIn = k.tone(0x8f8676, 0.05);
      const b = k.b;
      const nx = -ox * 0.62, ny = 0.78, nz = -oz * 0.62;
      const v0 = b.vert(ax, ay + 1.47, az, -nx, ny, -nz, felt), v1 = b.vert(bx, by + 1.47, bz, -nx, ny, -nz, felt);
      const v2 = b.vert(dx, dy + 0.03, dz, -nx, ny, -nz, felt), v3 = b.vert(cx, cy + 0.03, cz, -nx, ny, -nz, felt);
      b.quad(v3, v2, v1, v0);
      const w0 = b.vert(ax, ay + 1.45, az, nx, -ny, nz, feltIn), w1 = b.vert(bx, by + 1.45, bz, nx, -ny, nz, feltIn);
      const w2 = b.vert(dx, dy + 0.01, dz, nx, -ny, nz, feltIn), w3 = b.vert(cx, cy + 0.01, cz, nx, -ny, nz, feltIn);
      b.quad(w0, w1, w2, w3);
      // its two ends are closed with felt, from the pole down to the back corner: seen from the side it is a tent's
      // end, not the sheet's edge
      for (const [px, py, pz, gx, gy, gz, sd] of [[ax, ay, az, cx, cy, cz, -1], [bx, by, bz, dx, dy, dz, 1]]) {
        for (const out of [1, -1]) {
          const c = out > 0 ? felt : feltIn;
          const e0 = b.vert(px, py + 1.47, pz, sx * sd * out, 0.15, sz * sd * out, c), e1 = b.vert(px, py, pz, sx * sd * out, 0.15, sz * sd * out, c);
          const e2 = b.vert(gx, gy + 0.02, gz, sx * sd * out, 0.15, sz * sd * out, c);
          if (sd * out > 0) b.tri(e0, e2, e1);
          else b.tri(e0, e1, e2);
        }
      }
      // (a red band along the ridge, so a herder's felt is not a grey stone from across a meadow)
      const r0 = b.vert(ax, ay + 1.49, az, -nx, ny, -nz, col(RED)), r1 = b.vert(bx, by + 1.49, bz, -nx, ny, -nz, col(RED));
      const [ex, ez] = at(1.32, 0.3), [gx, gz] = at(-1.32, 0.3);
      const r2 = b.vert(ex, by + 1.27, ez, -nx, ny, -nz, col(RED)), r3 = b.vert(gx, ay + 1.27, gz, -nx, ny, -nz, col(RED));
      b.quad(r3, r2, r1, r0);
      k.stone(cx, cy + 0.06, cz, 0.2, 0.12, 0.16, k.tone(STONE, 0.12), yaw);
      k.stone(dx, dy + 0.06, dz, 0.18, 0.11, 0.17, k.tone(STONE_D, 0.12), yaw + 1);
      // a bedroll under it and a log by the fire
      const [mx, mz] = at(0, 1.0);
      k.beam(mx - sx * 0.7, this.y(mx, mz) + 0.12, mz - sz * 0.7, mx + sx * 0.7, this.y(mx, mz) + 0.12, mz + sz * 0.7, 0.13, k.tone(0x8a3a2a, 0.08), 7);
      const [qx, qz] = [f.x - ox * 1.5, f.z - oz * 1.5];
      k.beam(qx - sx * 0.7, fy + 0.15, qz - sz * 0.7, qx + sx * 0.7, fy + 0.15, qz + sz * 0.7, 0.15, k.tone(WOOD, 0.12), 7);
      this.fires.push({ x: f.x, y: fy + 0.2, z: f.z, size: 0.8, kind: 'fire' });
      this.smokes.push({ x: f.x, y: fy + 1.6, z: f.z });
      this.cylCol(f.x, fy, f.z, 0.7, 0.5);
    });
  }

  private landmarks(): void {
    const k = this.k;
    // ---- crossroads cairn with a signpost
    const c = getPoi('crossroads');
    const aside = either(5.5, 16), post = either(5, 12.5);   // travel
    this.cairn(c.x + aside, c.z + aside, 1.7, 1.5, 4);
    const sy = this.y(c.x - post, c.z + post);
    k.cyl(c.x - post, sy - 0.3, c.z + post, 0.07, 0.09, 3.2, col(WOOD_D), 6);
    for (const [yaw, h] of [[0, 2.5], [Math.PI / 2, 2.15], [Math.PI, 1.8], [-Math.PI / 2, 1.45]] as const) {
      k.box(c.x - post + Math.sin(yaw) * 0.6, sy + h, c.z + post + Math.cos(yaw) * 0.6, 0.06, 0.24, 1.2, k.tone(WOOD_L, 0.1), yaw);
    }
    this.cylCol(c.x - post, sy, c.z + post, 0.12, 2.6);

    // ---- shrine of the pass and the cairn of the nine tails
    const ps = getPoi('pass_shrine');
    this.cairn(ps.x, ps.z, 2.3, 1.9, 0);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.5;
      const x = ps.x + Math.sin(a) * 6;
      const z = ps.z + Math.cos(a) * 6;
      const y = this.y(x, z);
      k.cyl(x, y - 0.2, z, 0.045, 0.06, 3.2, col(WOOD_D), 5);
      this.flagLine(ps.x, this.y(ps.x, ps.z) + 4.2, ps.z, x, y + 2.9, z, 0.45, 10);
    }
    const rc = getPoi('ridge_cairn');
    this.cairn(rc.x, rc.z, 2.0, 1.7, 9);

    // ---- the Den of the Grey Mother: a tor of split boulders with a black mouth under a fallen slab, facing the
    // meadows she hunts, the bones of her kills in the grass before it and a bleached snag standing over it
    {
      const wd = getPoi('wolf_den');
      const wy = this.y(wd.x, wd.z);
      const W = -Math.PI / 2; // the tor stands west of her mark, the mouth looks east
      const at = (ang: number, r: number): [number, number] => [wd.x + Math.sin(W + ang) * r, wd.z + Math.cos(W + ang) * r];
      const boulder = (ang: number, r: number, sx: number, sy: number, sz: number, tone: number, solid = true): void => {
        const [x, z] = at(ang, r);
        const y = this.y(x, z);
        k.stone(x, y + sy * 0.55, z, sx, sy, sz, k.tone(tone, 0.1), ang + k.rnd(), (k.rnd() - 0.5) * 0.3);
        if (solid) this.cylCol(x, y, z, Math.min(sx, sz) * 0.8, sy * 1.5);
      };
      // jambs, the slab across them, and the dark behind
      boulder(0.545, 7.72, 2.0, 3.4, 2.0, STONE_D);
      boulder(-0.545, 7.72, 2.0, 3.1, 2.0, STONE);
      const [mx, mz] = at(0, 6.9);
      k.stone(mx, wy + 4.5, mz, 2.1, 0.8, 4.8, k.tone(STONE_L, 0.08), 0.1, 0.06);
      // the dark runs up behind the slab and out behind the jambs, so the stones themselves cut the mouth's shape
      k.box(mx - 1.3, wy + 2.2, mz, 3.0, 5.2, 6.6, col(0x08080c));
      k.stone(mx - 0.5, wy + 0.25, mz + 1.5, 0.8, 0.5, 0.7, col(0x1b1b24), 0.4, 0.1);
      k.stone(mx - 0.7, wy + 0.2, mz - 1.3, 0.6, 0.45, 0.8, col(0x16161e), 1.3, -0.1);
      k.stone(mx - 0.4, wy + 3.5, mz - 1.7, 0.9, 0.6, 0.8, col(0x1b1b24), 0.9, 0.2);
      k.stone(mx - 0.3, wy + 3.4, mz + 1.9, 0.7, 0.7, 0.9, col(0x16161e), 2.2, 0.1);
      // the body of the tor behind and beside
      boulder(0, 13.6, 4.2, 4.6, 4.2, STONE);
      boulder(0.6, 11.6, 3.3, 3.9, 3.3, STONE_L);
      boulder(-0.62, 11.8, 3.4, 3.5, 3.4, STONE_D);
      boulder(0.95, 8.3, 2.5, 2.3, 2.2, STONE);
      boulder(-0.98, 8.5, 2.7, 2.1, 2.5, STONE_L);
      boulder(1.4, 8.8, 1.5, 1.2, 1.4, STONE_D);
      boulder(-1.45, 9.2, 1.7, 1.3, 1.8, STONE);
      for (let i = 0; i < 9; i++) boulder((k.rnd() - 0.5) * 3.4, 4.6 + k.rnd() * 6.5, 0.35 + k.rnd() * 0.3, 0.25 + k.rnd() * 0.2, 0.35 + k.rnd() * 0.3, i % 2 ? STONE : STONE_L, false);
      // the snag: a dead tree, bleached, leaning out over the mouth
      const [tx, tz] = at(1.2, 10.6);
      const ty = this.y(tx, tz);
      const BONE = 0xe4dcc8;
      const SNAG = 0xb9b0a0;
      k.beam(tx, ty - 0.3, tz, tx + 0.9, ty + 5.2, tz - 0.5, 0.26, k.tone(SNAG, 0.06), 6, 0.11);
      k.beam(tx + 0.55, ty + 3.2, tz - 0.3, tx + 2.6, ty + 4.9, tz + 0.7, 0.1, k.tone(SNAG, 0.06), 5, 0.035);
      k.beam(tx + 0.7, ty + 4.1, tz - 0.4, tx - 0.9, ty + 5.9, tz - 1.5, 0.09, k.tone(SNAG, 0.06), 5, 0.03);
      k.beam(tx + 0.9, ty + 5.2, tz - 0.5, tx + 1.5, ty + 6.8, tz - 0.2, 0.07, k.tone(SNAG, 0.06), 5, 0.02);
      k.beam(tx + 0.35, ty + 2.1, tz - 0.2, tx - 1.3, ty + 2.9, tz + 0.9, 0.08, k.tone(SNAG, 0.06), 5, 0.03);
      this.cylCol(tx, ty, tz, 0.3, 3);
      // bones: two picked rib cages, skulls, long bones scattered toward the meadow
      const cage = (cx: number, cz: number, yaw: number, n: number, sc: number): void => {
        const y = this.y(cx, cz);
        const fx = Math.sin(yaw);
        const fz = Math.cos(yaw);
        k.beam(cx - fx * 0.15, y + 0.5 * sc, cz - fz * 0.15, cx + fx * (n * 0.26 * sc + 0.1), y + 0.42 * sc, cz + fz * (n * 0.26 * sc + 0.1), 0.045 * sc, col(BONE), 5);
        for (let i = 0; i < n; i++) {
          const px = cx + fx * i * 0.26 * sc;
          const pz = cz + fz * i * 0.26 * sc;
          const w = (0.42 - Math.abs(i - n / 2) * 0.03) * sc;
          for (const sd of [1, -1]) {
            const ox = fz * w * sd;
            const oz = -fx * w * sd;
            k.beam(px, y + 0.48 * sc, pz, px + ox, y + 0.34 * sc, pz + oz, 0.022 * sc, col(BONE), 4);
            k.beam(px + ox, y + 0.34 * sc, pz + oz, px + ox * 0.82, y + 0.02, pz + oz * 0.82, 0.02 * sc, col(BONE), 4, 0.012 * sc);
          }
        }
        k.stone(cx - fx * 0.42 * sc, y + 0.2 * sc, cz - fz * 0.42 * sc, 0.17 * sc, 0.14 * sc, 0.26 * sc, col(BONE), yaw, 0.2);
      };
      cage(wd.x + 2.6, wd.z - 3.4, 0.7, 6, 1.25);
      cage(wd.x + 5.2, wd.z + 2.8, 2.4, 5, 1);
      cage(wd.x - 1.8, wd.z + 4.4, -1.1, 5, 0.85);
      for (let i = 0; i < 12; i++) {
        const bx = wd.x - 2 + k.rnd() * 9;
        const bz = wd.z - 6 + k.rnd() * 12;
        const by = this.y(bx, bz);
        const ya = k.rnd() * 6.28;
        const l = 0.3 + k.rnd() * 0.35;
        k.beam(bx - Math.sin(ya) * l, by + 0.06, bz - Math.cos(ya) * l, bx + Math.sin(ya) * l, by + 0.1, bz + Math.cos(ya) * l, 0.035, col(BONE), 4);
        if (i % 4 === 0) k.stone(bx + 0.3, by + 0.13, bz + 0.2, 0.15, 0.12, 0.2, col(BONE), ya, 0.2);
      }
    }

    // ---- the eyrie on the Leopard Crags: a splintered crag at the head of the glade, and on it the nest of
    // sticks with the golden eagle sitting her chicks (the leopards' quarry, and what the climb is for)
    {
      const ex2 = -128.5;
      const ez2 = -198.5;
      const ey2 = this.y(ex2, ez2);
      // a pile of split blocks, each sitting on the ones below
      const block = (dx: number, dz: number, up: number, sx: number, sy: number, sz: number, tone: number, yaw: number): void => {
        k.stone(ex2 + dx, ey2 + up, ez2 + dz, sx, sy, sz, k.tone(tone, 0.09), yaw, (k.rnd() - 0.5) * 0.24);
      };
      block(0.3, 0.2, 0.9, 2.6, 2.1, 2.3, STONE, 0.3);
      block(-1.9, 1.0, 0.9, 1.9, 1.7, 1.8, STONE_D, 1.2);
      block(2.0, -0.6, 0.6, 1.8, 1.6, 1.7, STONE_L, 2.1);
      block(-0.4, -1.9, 1.3, 1.9, 1.8, 1.7, STONE_D, 0.8);
      block(0.9, 2.1, 0.2, 1.5, 1.2, 1.4, STONE, 1.7);
      block(-0.2, 0.1, 3.2, 2.0, 1.7, 1.9, STONE_L, 1.0);
      block(1.2, -0.7, 2.7, 1.4, 1.4, 1.3, STONE, 2.6);
      block(-1.1, -0.6, 2.9, 1.3, 1.5, 1.4, STONE_D, 0.2);
      block(0.1, 0, 4.9, 1.6, 1.15, 1.5, STONE, 0.5);
      block(2.9, 1.9, -0.1, 0.9, 0.6, 0.8, STONE_L, 0.4);
      block(-2.8, 2.4, 0.5, 0.8, 0.55, 0.9, STONE, 1.4);
      // (down into the slope: on the glade side the ground falls 3 m below the middle, and the climb begins there)
      this.cylCol(ex2, ey2 - 4, ez2, 2.7, 10.5);
      const ny = ey2 + 6.05;
      k.cyl(ex2, ny - 0.1, ez2, 1.0, 0.8, 0.34, col(STRAW), 9);
      for (let i = 0; i < 40; i++) {
        const a = (i / 40) * Math.PI * 2 + k.rnd() * 0.4;
        const a2 = a + 0.7 + k.rnd() * 0.8;
        const r1 = 0.95 + k.rnd() * 0.4;
        const r2 = 0.9 + k.rnd() * 0.45;
        k.beam(ex2 + Math.sin(a) * r1, ny - 0.05 + k.rnd() * 0.42, ez2 + Math.cos(a) * r1, ex2 + Math.sin(a2) * r2, ny + k.rnd() * 0.48, ez2 + Math.cos(a2) * r2, 0.028 + k.rnd() * 0.018, k.tone(i % 3 === 0 ? WOOD_L : i % 3 === 1 ? WOOD_D : ROPE, 0.1), 4);
      }
      // she faces the glade below
      const yaw = Math.PI / 4;
      const fx = Math.sin(yaw);
      const fz = Math.cos(yaw);
      const by = ny + 0.3;
      k.stone(ex2, by + 0.34, ez2, 0.27, 0.33, 0.4, col(0x4b3321), yaw, 0);
      k.stone(ex2 + fx * 0.24, by + 0.62, ez2 + fz * 0.24, 0.2, 0.22, 0.2, col(0x5a3d26), yaw, 0);
      k.stone(ex2 + fx * 0.33, by + 0.86, ez2 + fz * 0.33, 0.125, 0.13, 0.15, col(0xc39d5c), yaw, 0);
      k.box(ex2 + fx * 0.49, by + 0.83, ez2 + fz * 0.49, 0.05, 0.055, 0.15, col(0xe2ba3c), yaw, 0.45);
      for (const sd of [1, -1]) {
        k.stone(ex2 + fz * 0.22 * sd - fx * 0.1, by + 0.33, ez2 - fx * 0.22 * sd - fz * 0.1, 0.09, 0.27, 0.42, col(0x38261a), yaw, 0);
        k.box(ex2 + fx * 0.36 + fz * 0.06 * sd, by + 0.9, ez2 + fz * 0.36 - fx * 0.06 * sd, 0.02, 0.025, 0.02, col(0x100c08), yaw);
      }
      k.box(ex2 - fx * 0.52, by + 0.14, ez2 - fz * 0.52, 0.2, 0.035, 0.44, col(0x2c1d14), yaw, -0.25);
      // two chicks in white down
      for (const [ox, oz] of [[0.42, -0.2], [-0.15, 0.5]] as const) {
        k.stone(ex2 + ox, by + 0.1, ez2 + oz, 0.12, 0.13, 0.13, col(0xece6d8), ox * 3, 0);
        k.stone(ex2 + ox + 0.06, by + 0.24, ez2 + oz + 0.06, 0.07, 0.075, 0.08, col(0xf4efe4), 0, 0);
        k.box(ex2 + ox + 0.12, by + 0.23, ez2 + oz + 0.12, 0.025, 0.025, 0.05, col(0xd8b040), yaw, 0.3);
      }
    }

    // ---- the Snow Crag at the back of Lotus Ledge (order 8.6): the climb to the snow line (src/game/data/climbs.ts
    // SNOW_CRAG, its ledges). Its solid is a cylinder from 4 m under the ledge to its crown. The rock as seen is the
    // cliffs' (src/world/cliffs.ts): a tower of jointed granite built in Blender (tools/rocks/blender/crag.py), in
    // the rocks' paint, with its snow. (No random draws here, so every prop after it stands as it did.)
    {
      const S = SNOW_CRAG;
      const sy = this.y(S.x, S.z + S.r + S.at);
      this.cylCol(S.x, sy - 4, S.z, S.r, S.top + 4);
    }

    // ---- Eagle Rock: a prow of ground standing out of the hillside over the valley, boulders shouldering its
    // nose, and beside it the rock itself: a pile of blocks with a beak hung out over the drop
    {
      const er = getPoi('eagle_rock');
      const py = this.y(er.x, er.z);
      const rock = (x: number, z: number, y: number, sx: number, sy: number, sz: number, tone: number, yaw: number, tilt = 0): void => {
        k.stone(x, y, z, sx, sy, sz, k.tone(tone, 0.09), yaw, tilt);
      };
      // the nose and flanks of the prow, all below the standing ground so nothing stands in the view
      rock(er.x - 0.4, er.z + 7.2, py - 2.6, 2.6, 2.2, 2.2, STONE, 0.3, 0.1);
      rock(er.x + 2.6, er.z + 6.0, py - 2.4, 2.1, 2.0, 2.0, STONE_D, 1.4, -0.1);
      rock(er.x - 3.2, er.z + 5.6, py - 2.2, 2.0, 1.8, 2.1, STONE_L, 2.2, 0.12);
      rock(er.x - 4.6, er.z + 2.6, py - 1.5, 1.6, 1.3, 1.5, STONE, 0.8, 0);
      rock(er.x + 0.8, er.z + 9.4, py - 4.6, 1.8, 1.5, 1.7, STONE_D, 2.9, 0.15);
      rock(er.x - 2.4, er.z + 8.8, py - 4.4, 1.5, 1.2, 1.4, STONE, 1.9, -0.1);
      // the rock: east of the standing ground
      const ex = er.x + 6.4;
      const ez = er.z + 2.4;
      const ey = this.y(ex, ez);
      const block = (dx: number, dz: number, up: number, sx: number, sy: number, sz: number, tone: number, yaw: number, tilt = 0): void => {
        rock(ex + dx, ez + dz, ey + up, sx, sy, sz, tone, yaw, tilt + (k.rnd() - 0.5) * 0.16);
      };
      block(0, 0, 0.7, 2.7, 2.2, 2.5, STONE, 0.4);
      block(-1.9, -1.2, 1.2, 1.8, 1.7, 1.8, STONE_D, 1.3);
      block(2.0, -0.3, 0.3, 1.9, 1.6, 1.8, STONE_L, 2.3);
      block(0.3, 2.2, -0.4, 2.0, 1.7, 1.9, STONE_D, 0.9);
      block(0.2, -2.0, 1.6, 1.7, 1.5, 1.6, STONE, 1.8);
      block(0, 0.3, 3.3, 2.1, 1.8, 2.2, STONE_L, 1.1);
      block(-1.0, -0.9, 3.5, 1.3, 1.4, 1.3, STONE, 0.2);
      block(0.2, 0.9, 5.3, 1.7, 1.35, 2.1, STONE, 0.1);
      block(0.1, -0.2, 6.6, 1.25, 1.0, 1.5, STONE_D, 0.1);
      // the head and the beak, hung out to the south
      block(0.2, 1.7, 7.3, 0.95, 0.8, 1.5, STONE_L, 0, 0.25);
      block(0.25, 3.2, 6.75, 0.5, 0.42, 1.05, STONE, 0, 0.75);
      block(2.9, 2.6, -0.5, 0.9, 0.6, 0.8, STONE_L, 0.4);
      block(-2.9, 1.9, 0.2, 0.8, 0.55, 0.9, STONE, 1.4);
      this.cylCol(ex, ey - 2, ez, 2.9, 10);
      // a staff of ribbons on the standing ground's west corner, to be seen from the valley
      const sx2 = er.x - 3.4;
      const sz2 = er.z - 0.6;
      const sy2 = this.y(sx2, sz2);
      k.cyl(sx2, sy2 - 0.3, sz2, 0.045, 0.065, 4.2, col(WOOD_D), 6);
      for (let i = 0; i < 6; i++) {
        const an = i * 1.1;
        this.cloth.ribbon(sx2, sy2 + 3.8 - i * 0.16, sz2, Math.sin(an) * 0.5, -0.9, Math.cos(an) * 0.5, 0.17, col(i % 3 === 0 ? 0xe8e2d4 : i % 3 === 1 ? BLUE : 0x5c9ad8), 5, 0.7);
      }
    }

    // ---- the Rim of the Sky: a small cairn where the Coiling Dragon first shows the whole valley
    {
      const sr = getPoi('sky_rim');
      this.cairn(sr.x + 4.6, sr.z + 3.4, 1.3, 1.2, 0);
    }

    // ---- the goat track to Lotus Ledge: a hunter's cairn with a few blue rags at its foot, the one mark that
    // the thread of bare earth up the bluff goes anywhere
    this.cairn(-239.6, -136.4, 1.0, 1.0, 3);

    // ---- Tengri's Table: the sky's own ground. Standing stones ring the rim, a tall pole flying the sky's blue
    // between each pair; three ovoo among them; a circle of flat stones at the heart where the storm is called
    // down; and under the crag the Table itself, a slab on four stones with the tallest pole behind it. The floor
    // between is left clear to ride.
    {
      const T = STORM_TABLE;
      const fy = this.y(T.x, T.z);
      const flat = (x: number, z: number): boolean => Math.abs(this.y(x, z) - fy) < 0.5 && Math.abs(this.y(x + 1.5, z) - this.y(x - 1.5, z)) < 0.5 && Math.abs(this.y(x, z + 1.5) - this.y(x, z - 1.5)) < 0.5;
      const skyPole = (x: number, z: number, h: number, big: number): void => {
        const y = this.y(x, z);
        k.cyl(x, y - 0.3, z, 0.07, 0.12, h + 0.3, k.tone(WOOD_D, 0.1), 6);
        k.b.push().translate(x, y + h + 0.08, z).add(new THREE.SphereGeometry(0.15, 6, 5), col(OCHRE)).pop();
        // the banner streams downwind; white and pale tails hang under it
        this.cloth.ribbon(x, y + h - 0.6 * big, z, 2.3 * big, -0.12, 0.6 * big, 0.95 * big, col(BLUE), 7, 0.9);
        this.cloth.ribbon(x, y + h - 1.35 * big, z, 1.5 * big, -0.3, 0.4 * big, 0.34 * big, col(0xe8e2d4), 6, 0.9);
        for (let i = 0; i < 4; i++) {
          const a = i * 2.4 + x;
          this.cloth.ribbon(x, y + h - 1.7 * big - i * 0.22, z, Math.sin(a) * 0.5, -1.1, Math.cos(a) * 0.5, 0.22, col(i % 2 ? 0x5c9ad8 : 0xe8e2d4), 6, 0.6);
        }
        this.cylCol(x, y, z, 0.18, h);
      };
      const N = 36;
      const R = T.r - 2.4;
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2 + 0.2;
        const x = T.x + Math.sin(a) * R;
        const z = T.z + Math.cos(a) * R;
        if (!flat(x, z) || this.zone.roadDistAt(x, z) < 6) continue;
        // two gates: the Sky Circuit is ridden in through the ring from the Running Ground (crossing at 202,-144)
        // and out by the south (its checkpoint is at 182,-224)
        if (Math.hypot(x - 182, z + 224) < 9 || Math.hypot(x - 201.8, z + 144.1) < 5) continue;
        const y = this.y(x, z);
        if (i % 12 === 5) this.cairn(x, z, 2.2, 1.9, 0);
        else if (i % 3 === 1) skyPole(x, z, 6.6 + k.rnd() * 1.2, 1);
        else {
          const h = 2.9 + k.rnd() * 1.1;
          k.monolith(x, y - 0.3, z, 1.05 + k.rnd() * 0.3, h + 0.3, 0.62, k.tone(i % 4 ? STONE : STONE_D, 0.1), a, (k.rnd() - 0.5) * 0.16);
          k.stone(x + Math.cos(a) * 0.9, y + 0.1, z - Math.sin(a) * 0.9, 0.5, 0.3, 0.42, k.tone(STONE_L, 0.1), a * 3, 0.1);
          this.boxCol(x, y + h / 2, z, 0.6, h / 2, 0.4, a);
        }
      }
      // the circle at the heart: flat stones laid in the bare earth
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2 + 0.3;
        const x = T.x + Math.sin(a) * 5.6;
        const z = T.z + Math.cos(a) * 5.6;
        k.stone(x, this.y(x, z) + 0.1, z, 0.75 + k.rnd() * 0.25, 0.24, 0.5 + k.rnd() * 0.2, k.tone(i % 2 ? STONE : STONE_L, 0.1), a, 0.04);
      }
      // the Table, toward the crag
      const tx = T.x + 0.6 * 31;
      const tz = T.z - 0.8 * 31;
      const ty = this.y(tx, tz);
      const yaw = Math.atan2(0.6, -0.8) + Math.PI / 2;
      const ax = Math.sin(yaw);
      const az = Math.cos(yaw);
      for (const [o, w] of [[-2.9, 0.9], [2.9, 0.8], [-2.6, -0.9], [2.7, -1.0]] as const) {
        k.stone(tx + ax * o - az * w, ty + 0.8, tz + az * o + ax * w, 1.0, 1.0, 0.95, k.tone(STONE_D, 0.1), o, 0.1);
      }
      k.stone(tx, ty + 2.05, tz, 2.3, 0.42, 4.4, k.tone(STONE_L, 0.06), yaw, 0.03);
      this.boxCol(tx, ty + 1.2, tz, 2.0, 1.2, 4.0, yaw);
      // what has been left on it: a bowl, a horse skull
      k.cyl(tx + ax * 1.2, ty + 2.42, tz + az * 1.2, 0.3, 0.18, 0.17, col(OCHRE), 8);
      k.stone(tx - ax * 1.4, ty + 2.55, tz - az * 1.4, 0.2, 0.17, 0.38, col(0xe4dcc8), yaw + 0.5, 0.1);
      skyPole(tx + 0.6 * 4.2, tz - 0.8 * 4.2, 10.5, 1.5);
    }

    // ---- the horse-master's yurt on the plateau, with a rail and saddle racks
    const hy = getPoi('herd_yurt');
    this.yurt(hy.x + 4.4, hy.z - 4.4, Math.atan2(-1, 1), 3.1, OCHRE, BLUE, 0x8a4a22);
    const rx = hy.x - 5;
    const rz = hy.z - 3;
    const ry = this.y(rx, rz);
    k.cyl(rx, ry - 0.2, rz - 2, 0.06, 0.07, 1.4, col(WOOD_D), 6);
    k.cyl(rx, ry - 0.2, rz + 2, 0.06, 0.07, 1.4, col(WOOD_D), 6);
    k.beam(rx, ry + 1.1, rz - 2.2, rx, ry + 1.1, rz + 2.2, 0.055, col(WOOD), 6);
    for (const o of [-1.2, 0, 1.1]) {
      k.box(rx, ry + 1.22, rz + o, 0.5, 0.16, 0.42, col(0x7a3a22));
      k.box(rx, ry + 1.12, rz + o, 0.62, 0.05, 0.6, col(o === 0 ? OCHRE : RED));
    }
    this.boxCol(rx, ry + 0.6, rz, 0.15, 0.6, 2.2, 0);
    const lx = hy.x + 9;
    const lz = hy.z + 5;
    k.cyl(lx, this.y(lx, lz) - 0.3, lz, 0.06, 0.08, 6.3, col(WOOD_D), 6);
    this.cloth.ribbon(lx, this.y(lx, lz) + 5.8, lz, 1.9, -0.1, 0.5, 0.9, col(OCHRE), 7, 0.9);
    this.cloth.ribbon(lx, this.y(lx, lz) + 5.0, lz, 0.1, -1.4, 0, 0.3, col(0x2a2420), 6, 0.6);

    // ---- the eagle hunter's hut: stone and sod, a perch, drying hides
    const eh = getPoi('eagle_hut');
    const ex = eh.x - 3.6;
    const ez = eh.z - 3.6;
    const ey = this.y(ex, ez);
    const eyaw = Math.atan2(1, 1);
    k.b.push().translate(ex, ey, ez).rotate(0, eyaw, 0);
    for (let row = 0; row < 5; row++) {
      for (let i = 0; i < 16; i++) {
        const t = i / 16;
        const per = t * 4;
        const side = Math.floor(per);
        const u = per - side - 0.5;
        const hw = 2.2;
        const hd = 1.8;
        const px = side === 0 ? u * hw * 2 : side === 1 ? hw : side === 2 ? -u * hw * 2 : -hw;
        const pz = side === 0 ? hd : side === 1 ? -u * hd * 2 : side === 2 ? -hd : u * hd * 2;
        if (side === 0 && Math.abs(u) < 0.14 && row < 4) continue;
        k.stone(px, 0.22 + row * 0.42, pz, 0.6, 0.27, 0.42, k.tone(row % 2 ? STONE : STONE_D, 0.14), side * 1.57 + k.rnd() * 0.2);
      }
    }
    k.box(0, 2.42, 0.95, 5.2, 0.16, 2.6, col(0x5a6a3a), 0, 0.42);
    k.box(0, 2.42, -0.95, 5.2, 0.16, 2.6, col(0x4e5e34), 0, -0.42);
    k.box(0, 2.9, 0, 5.3, 0.14, 0.2, col(WOOD_D));
    k.box(0, 0.95, 1.86, 0.9, 1.8, 0.1, col(WOOD));
    k.cyl(1.5, 2.6, -0.6, 0.2, 0.26, 1.0, col(STONE_D), 6);
    k.b.pop();
    this.boxCol(ex, ey + 1.2, ez, 2.5, 1.3, 2.1, eyaw);
    this.smokes.push({ x: ex + 1.5 * Math.cos(eyaw) - 0.6 * Math.sin(eyaw), y: ey + 3.8, z: ez - 1.5 * Math.sin(eyaw) - 0.6 * Math.cos(eyaw) });
    // the T perch where the eagle sits
    const px = eh.x + 3.2;
    const pz = eh.z - 1.2;
    const py = this.y(px, pz);
    k.cyl(px, py - 0.3, pz, 0.05, 0.07, 2.0, col(WOOD_D), 6);
    k.beam(px - 0.45, py + 1.68, pz, px + 0.45, py + 1.68, pz, 0.045, col(WOOD), 6);
    this.cylCol(px, py, pz, 0.1, 1.7);
    // hides stretched on a frame
    const fx = eh.x - 1;
    const fz = eh.z + 4.5;
    const fy = this.y(fx, fz);
    k.cyl(fx - 1.1, fy - 0.2, fz, 0.045, 0.055, 2.3, col(WOOD_D), 5);
    k.cyl(fx + 1.1, fy - 0.2, fz, 0.045, 0.055, 2.3, col(WOOD_D), 5);
    k.beam(fx - 1.2, fy + 2.0, fz, fx + 1.2, fy + 2.0, fz, 0.04, col(WOOD), 5);
    k.box(fx - 0.45, fy + 1.3, fz, 0.8, 1.1, 0.03, col(0xa88a66), 0, 0, 0.04);
    k.box(fx + 0.5, fy + 1.35, fz, 0.7, 1.0, 0.03, col(0x8a8680), 0, 0, -0.05);

    // ---- the wishing elm's ribbons hang from stakes round its roots
    const lt = getPoi('lone_tree');
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const x = lt.x + Math.sin(a) * 3.6;
      const z = lt.z + Math.cos(a) * 3.6;
      const y = this.y(x, z);
      k.cyl(x, y - 0.2, z, 0.03, 0.04, 2.0, col(WOOD), 5);
      for (let j = 0; j < 3; j++) this.cloth.ribbon(x, y + 1.7 - j * 0.25, z, Math.sin(a + j) * 0.3, -0.8, Math.cos(a + j) * 0.3, 0.12, col(FLAGS[(i + j) % FLAGS.length]), 5, 0.8);
    }

    // ---- race posts: a start gate at each course
    for (const id of ['race_valley', 'race_dragon', 'race_sky']) {
      // travel: one start gate spans the wide road, one stands on the climb's first bend
      const p = { ...getPoi(id), ...either({}, id === 'race_valley' ? { x: -5 } : id === 'race_dragon' ? { x: 47, z: -125 } : {}) }, wide = id === 'race_valley' ? either(4.2, 8.6) : 4.2;
      const yaw = id === 'race_valley' ? 0 : id === 'race_dragon' ? 0.9 : 2.2;
      const c2 = Math.cos(yaw);
      const s2 = Math.sin(yaw);
      const pts: Array<[number, number, number]> = [];
      for (const s of [-1, 1]) {
        const x = p.x + c2 * wide * s;
        const z = p.z - s2 * wide * s;
        const y = this.y(x, z);
        k.cyl(x, y - 0.4, z, 0.09, 0.12, 5.6, col(WOOD_D), 7);
        k.cyl(x, y + 2.2, z, 0.125, 0.125, 0.14, col(RED), 7);
        k.b.push().translate(x, y + 5.3, z).add(new THREE.SphereGeometry(0.14, 7, 6), col(OCHRE)).pop();
        this.cloth.ribbon(x, y + 5.0, z, s2 * 1.6, -0.2, c2 * 1.6, 0.8, col(s < 0 ? RED : BLUE), 6, 0.9);
        pts.push([x, y + 4.6, z]);
        this.cylCol(x, y, z, 0.16, 4);
      }
      this.flagLine(pts[0][0], pts[0][1], pts[0][2], pts[1][0], pts[1][1], pts[1][2], 0.7, 12);
    }

    // ---- kokpar field: pennants round the ground
    const kf = getPoi('kokpar_field');
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const x = kf.x + Math.sin(a) * 29;
      const z = kf.z + Math.cos(a) * 29;
      if (this.zone.roadDistAt(x, z) < 3 || this.zone.waterDepthAt(x, z) > 0) continue;
      const y = this.y(x, z);
      k.cyl(x, y - 0.3, z, 0.04, 0.055, 3.6, col(WOOD), 5);
      this.cloth.ribbon(x, y + 3.1, z, Math.cos(a) * 1.1, -0.15, -Math.sin(a) * 1.1, 0.5, col(i % 2 ? RED : 0xf3ede0), 5, 0.9);
    }
  }

  /** The four road entrances: carved posts, a rope of flags over the road, a waystone. */
  private gates(): void {
    const k = this.k;
    for (const [id, ax] of [['gate_south', 0], ['gate_north', 0], ['gate_east', 1], ['gate_west', 1]] as const) {
      const p = getPoi(id);
      const inward = id === 'gate_south' ? [0, -1] : id === 'gate_north' ? [0, 1] : id === 'gate_east' ? [-1, 0] : [1, 0];
      const gx = p.x + inward[0] * 6;
      const gz = p.z + inward[1] * 6;
      const pts: Array<[number, number, number]> = [];
      for (const s of [-1, 1]) {
        const x = gx + (ax ? 0 : s * either(5, 9.6));
        const z = gz + (ax ? s * either(5, 9.6) : 0);
        const y = this.y(x, z);
        k.cyl(x, y - 0.5, z, 0.16, 0.22, 7.2, col(WOOD_D), 8);
        for (let i = 0; i < 3; i++) k.cyl(x, y + 1.6 + i * 1.5, z, 0.2, 0.2, 0.16, col([RED, OCHRE, BLUE][i]), 8);
        k.b.push().translate(x, y + 6.9, z).add(new THREE.SphereGeometry(0.24, 8, 6), col(OCHRE)).pop();
        this.cloth.ribbon(x, y + 6.6, z, 0.1, -1.5, 0.1, 0.34, col(0xe8e2d4), 6, 0.6);
        this.cloth.ribbon(x, y + 6.0, z, inward[0] * 2.2 + 0.2, -0.3, inward[1] * 2.2 + 0.2, 1.0, col(s < 0 ? RED : BLUE), 7, 0.9);
        pts.push([x, y + 6.2, z]);
        this.cylCol(x, y, z, 0.26, 5);
        // a low stone footing
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2;
          k.stone(x + Math.sin(a) * 0.55, y + 0.15, z + Math.cos(a) * 0.55, 0.36, 0.26, 0.3, k.tone(STONE, 0.12), a);
        }
      }
      this.flagLine(pts[0][0], pts[0][1], pts[0][2], pts[1][0], pts[1][1], pts[1][2], 1.2, 16);
      const wx = gx + (ax ? inward[0] * 3 : either(6.6, 11.6));
      const wz = gz + (ax ? either(6.6, 11.6) : inward[1] * 3);
      k.monolith(wx, this.y(wx, wz), wz, 0.7, 1.7, 0.4, col(STONE_L), ax ? 0 : Math.PI / 2, 0.05);
    }
  }

  // ------------------------------------------------------------------ queries

  /** Height of a walkable deck here (the bridge), or undefined on open ground. */
  /**
   * Marat's fold (order 2.2; layout.ts FOLD): the gate's two posts on the River Road at the bend, a wing of hurdles
   * from each post to funnel a flock coming up from the ford, and the pen beside it. Built after every V1 prop, so
   * no prop of V1's changes its tone or its place.
   */
  private fold(): void {
    const k = this.k;
    const { gate, posts, wings, pen } = FOLD;
    // the gate: two posts taller than a rider's knee, bound with red and blue; no lintel, so a rider passes under nothing
    posts.forEach((p, i) => {
      const y = this.y(p.x, p.z);
      k.cyl(p.x, y - 0.5, p.z, 0.085, 0.11, 2.75, k.tone(WOOD_D, 0.1), 7);
      k.cyl(p.x, y + 1.72, p.z, 0.105, 0.105, 0.09, col(i ? BLUE : RED), 7);
      k.cyl(p.x, y + 1.86, p.z, 0.105, 0.105, 0.05, col(OCHRE), 7);
      this.cylCol(p.x, y, p.z, 0.12, 2.2);
    });
    // its leaf is a hurdle like the rest, lifted off and stood open against the inside of the west wing
    {
      const w = wings[0], leaf = Math.min(gate.width, 3);
      const L = Math.hypot(w.bx - w.ax, w.bz - w.az);
      const ux = (w.bx - w.ax) / L;
      const uz = (w.bz - w.az) / L;
      // the wing's inner face looks toward the gate's middle
      const s = (gate.x - w.ax) * -uz + (gate.z - w.az) * ux > 0 ? 1 : -1;
      const ox = -uz * s * 0.16;
      const oz = ux * s * 0.16;
      this.hurdles(w.ax + ux * 0.25 + ox, w.az + uz * 0.25 + oz, w.ax + ux * (0.25 + leaf * 0.5) + ox, w.az + uz * (0.25 + leaf * 0.5) + oz, false);
      this.hurdles(w.ax + ux * (0.25 + leaf * 0.5) + ox, w.az + uz * (0.25 + leaf * 0.5) + oz, w.ax + ux * (0.25 + leaf) + ox, w.az + uz * (0.25 + leaf) + oz, false);
    }
    for (const w of wings) this.hurdles(w.ax, w.az, w.bx, w.bz);
    // the pen: a ring of hurdles, open on the side that looks to the road
    const n = Math.round((Math.PI * 2 * pen.r) / 2.1);
    const a0 = Math.atan2(pen.mx, pen.mz) + Math.asin(pen.mouth / 2 / pen.r);
    const span = Math.PI * 2 - 2 * Math.asin(pen.mouth / 2 / pen.r);
    for (let i = 0; i < n - 1; i++) {
      const a = a0 + (span * i) / (n - 1);
      const b = a0 + (span * (i + 1)) / (n - 1);
      this.hurdles(pen.x + Math.sin(a) * pen.r, pen.z + Math.cos(a) * pen.r, pen.x + Math.sin(b) * pen.r, pen.z + Math.cos(b) * pen.r);
    }
  }

  deckAt(x: number, z: number): number | undefined {
    for (const d of this.decks) {
      const dx = d.bx - d.ax;
      const dz = d.bz - d.az;
      const L2 = dx * dx + dz * dz;
      const t = ((x - d.ax) * dx + (z - d.az) * dz) / L2;
      if (t < -0.02 || t > 1.02) continue;
      const L = Math.sqrt(L2);
      const lat = Math.abs((x - d.ax) * (-dz / L) + (z - d.az) * (dx / L));
      if (lat > d.half + 0.15) continue;
      const tc = Math.min(1, Math.max(0, t));
      return d.y0 + (d.y1 - d.y0) * tc + Math.sin(tc * Math.PI) * d.camber;
    }
    return undefined;
  }

  /** Open or close the barrow door (it grinds down into the earth). */
  setBarrowOpen(open: boolean, instant = false): void {
    this.doorTarget = open ? 1 : 0;
    if (instant) this.doorOpen = this.doorTarget;
  }
  get barrowOpen(): number {
    return this.doorOpen;
  }

  update(dt: number): void {
    if (this.doorOpen !== this.doorTarget) {
      const dir = Math.sign(this.doorTarget - this.doorOpen);
      this.doorOpen = Math.min(1, Math.max(0, this.doorOpen + (dir * dt) / 3.2));
    }
    const e = this.doorOpen * this.doorOpen * (3 - 2 * this.doorOpen);
    this.barrowDoor.position.y = this.doorY - e * 3.3;
  }
}
