// The barrow under the mounds, built from the director's plan: an entry
// stair, the Hall of the Forty, the ossuary, the chasm with its broken span,
// the Guardian's vault and the corbelled chamber where the khan sleeps in
// gold. Torch light is baked into the stone; a lamp follows the rider.

import * as THREE from 'three';
import { GROUP } from '../../cuts/solids.ts';
import type { Physics, StaticHandle } from '../../cuts/types.ts';
import { globalUniforms } from '../gfx/globals.ts';
import { MeshBuilder, col } from '../gfx/materials.ts';
import { roughSlab, stoneMottle } from './rough-stone.ts';
import type { SlabShape } from './rough-stone.ts';
import { BOXES, CHASM, DOORWAYS, DOOR_STEP, GOLD_DOOR, OBSTACLES, ROOMS, STAIR_FOOT, STAIR_IN, TORCHES, boxFloor } from '../play/dungeon-plan.ts';
import type { Doorway } from '../play/dungeon-plan.ts';

type C = THREE.Color;

export interface Lamp {
  x: number;
  y: number;
  z: number;
  room: string;
  /** Brightness at the source. */
  p: number;
}

interface Open {
  u0: number;
  u1: number;
  v0: number;
  v1: number;
}

const hash = (a: number, b: number, s = 0): number => {
  const n = Math.sin(a * 127.1 + b * 311.7 + s * 74.7) * 43758.5453;
  return n - Math.floor(n);
};

const STONE = 0x8c8070;
const DADO = 0x5c544a;
const FLAG = 0x736b5e;
const ROOF = 0x4e463e;
const OCHRE = 0xb5532c;
const CEDAR = 0x7c3f22;
const GOLD = 0xf0b944;
const BONE = 0xd9cfb4;

function caveMaterial(masonry: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    defines: masonry ? { MASONRY: 1 } : {},
    uniforms: { ...globalUniforms(), uLamp: { value: new THREE.Vector4(0, -999, 0, 0) } },
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute vec2 aData;
      varying vec3 vWorld;
      varying vec3 vNormal;
      varying vec3 vColor;
      varying vec2 vData;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        vNormal = normalize(mat3(modelMatrix) * normal);
        vColor = aColor;
        vData = aData;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform float uTime;
      uniform vec3 uCamPos;
      uniform sampler2D uNoiseTex;
      uniform vec4 uLamp;
      varying vec3 vWorld;
      varying vec3 vNormal;
      varying vec3 vColor;
      varying vec2 vData;
      void main() {
        vec3 N = normalize(vNormal);
        vec3 alb = vColor;
        // tone blocking: values laid in as strokes
        float b = texture2D(uNoiseTex, vWorld.xz * 0.31 + vWorld.y * 0.23).g * 0.6 + texture2D(uNoiseTex, vWorld.zy * 0.37 + vWorld.x * 0.19).b * 0.4;
        alb *= 1.0 + (smoothstep(0.3, 0.7, b) - 0.5) * 0.22;
        float d = length(vWorld - uCamPos);
        #ifdef MASONRY
          // dressed stone: flags underfoot, half-metre courses on the walls, every block its own value
          vec2 uv = vWorld.xz;
          if (abs(N.y) <= 0.7) {
            uv = abs(N.x) > abs(N.z) ? vec2(vWorld.z, vWorld.y * 2.0) : vec2(vWorld.x, vWorld.y * 2.0);
            // (Gate 4, B8: every wall was one brick, a metre long in a half bond. Each course has its own
            // length of block, 0.7 to 1.5 m, and its own start, so no two courses and no two walls repeat)
            float cr = fract(sin(floor(uv.y) * 91.7 + floor((abs(N.x) > abs(N.z) ? vWorld.x : vWorld.z) * 0.5) * 13.3) * 43758.5);
            uv.x = (uv.x + cr * 7.0) / mix(0.7, 1.5, fract(cr * 17.3));
          }
          vec2 jf = abs(fract(uv) - 0.5);
          float bv = fract(sin(dot(floor(uv), vec2(127.1, 311.7))) * 43758.5);
          float joint = smoothstep(0.45 - bv * 0.015, 0.49, max(jf.x, jf.y)) * (1.0 - smoothstep(16.0, 38.0, d));
          // one stone in seven is a darker, older one; damp stands in wide stains
          float old = step(0.86, fract(bv * 7.31));
          float stain = texture2D(uNoiseTex, (abs(N.y) > 0.7 ? vWorld.xz : vWorld.xy + vWorld.zy) * 0.045).r;
          alb *= (0.84 + bv * 0.3 - old * 0.16) * (1.0 - joint * 0.55) * mix(0.74, 1.08, smoothstep(0.3, 0.7, stain));
          // each course catches a little light on its upper arris and holds shadow under it
          if (abs(N.y) <= 0.7) alb *= 1.0 + (fract(uv.y) - 0.5) * 0.2 * (1.0 - smoothstep(10.0, 26.0, d));
        #endif
        // every flame breathes on its own beat
        float ph = floor(vWorld.x * 0.21) + floor(vWorld.z * 0.17) * 7.0;
        float fl = 0.88 + 0.08 * sin(uTime * 7.3 + ph) + 0.06 * sin(uTime * 13.1 + ph * 1.7);
        // (Gate 4, B9: the barrow was one even torch tan. The baked light is steepened, so each flame holds a
        // pool and the stone between two flames and in the corners goes to the cold dark)
        vec3 torch = vec3(1.75, 0.84, 0.33) * pow(vData.x, 1.9) * 1.5 * fl;
        float up = N.y * 0.5 + 0.5;
        vec3 amb = mix(vec3(0.045, 0.032, 0.06), vec3(0.046, 0.06, 0.125), up);
        // where wall meets floor the dark gathers: a band at the level of the rider's feet, fading up the wall and down under any ledge
        float foot = vWorld.y - (uLamp.y - 1.7);
        float seat = abs(N.y) <= 0.7 ? mix(0.42, 1.0, foot >= 0.0 ? smoothstep(0.0, 1.2, foot) : smoothstep(0.0, -1.6, foot)) : 1.0;
        // the rider's lamp: a small warm pool that moves with you
        vec3 toL = uLamp.xyz - vWorld;
        float dl = length(toL);
        float lamp = uLamp.w / (1.0 + dl * dl * 0.16) * (0.35 + 0.65 * max(dot(N, toL / max(dl, 0.001)), 0.0));
        vec3 col = alb * (amb + torch + vec3(1.0, 0.72, 0.46) * lamp) * seat;
        // the cold breath of the deep, under the span
        float deep = smoothstep(-9.5, -22.0, vWorld.y);
        col += alb * vec3(0.05, 0.3, 0.34) * deep * (0.4 + 0.6 * max(-N.y, 0.0) + 0.5 * b);
        // gold catches the flames: a moving glint and a scatter of sparks
        float gilt = step(0.05, vData.y) * step(vData.y, 1.4);
        vec3 V = normalize(uCamPos - vWorld);
        float sp = pow(max(dot(N, normalize(toL / max(dl, 0.001) + V)), 0.0), 24.0);
        float grain = texture2D(uNoiseTex, vWorld.xz * 2.7 + vWorld.y * 1.9 + V.xz * 0.6).r;
        col += vec3(1.6, 1.15, 0.5) * gilt * (sp * 0.9 + smoothstep(0.78, 0.9, grain) * 1.5 * (0.4 + vData.x));
        col += vColor * vData.y * (vData.y > 1.5 ? fl : 1.0);
        float f = 1.0 - exp(-d * 0.013);
        col = mix(col, mix(vec3(0.02, 0.018, 0.04), vec3(0.02, 0.09, 0.11), deep), f * 0.94);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

/** Builder plus the room every vertex belongs to, for baking light. */
class Stone {
  b = new MeshBuilder();
  rooms: string[] = [];
  private tags: number[] = [];
  private cur = 0;
  room(id: string): void {
    while (this.tags.length < this.b.count) this.tags.push(this.cur);
    let i = this.rooms.indexOf(id);
    if (i < 0) i = this.rooms.push(id) - 1;
    this.cur = i;
  }
  /** A quad facing (nx, ny, nz), whatever order the corners came in. */
  quad(
    ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number, dx: number, dy: number, dz: number,
    nx: number, ny: number, nz: number, c: C, e = 0,
  ): void {
    const b = this.b;
    const gx = (by - ay) * (dz - az) - (bz - az) * (dy - ay);
    const gy = (bz - az) * (dx - ax) - (bx - ax) * (dz - az);
    const gz = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
    const i0 = b.vert(ax, ay, az, nx, ny, nz, c, 0, e);
    const i1 = b.vert(bx, by, bz, nx, ny, nz, c, 0, e);
    const i2 = b.vert(cx, cy, cz, nx, ny, nz, c, 0, e);
    const i3 = b.vert(dx, dy, dz, nx, ny, nz, c, 0, e);
    if (gx * nx + gy * ny + gz * nz >= 0) b.quad(i0, i1, i2, i3);
    else b.quad(i0, i3, i2, i1);
  }
  box(x: number, y: number, z: number, sx: number, sy: number, sz: number, c: C, yaw = 0, pitch = 0, roll = 0, e = 0): void {
    this.b.push().translate(x, y, z).rotate(pitch, yaw, roll).add(new THREE.BoxGeometry(sx, sy, sz), c, [0, e]).pop();
  }
  /** A rough-hewn slab (rough-stone.ts), its middle at (x, y, z), mottled in its own colour. */
  slab(x: number, y: number, z: number, w: number, h: number, d: number, c: C, seed: number, yaw = 0, pitch = 0, roll = 0, shape?: SlabShape): void {
    const g = roughSlab(w, h, d, seed, shape);
    this.b.push().translate(x, y, z).rotate(pitch, yaw, roll).add(g, (p, _n, out) => {
      out.copy(c).multiplyScalar(0.8 + 0.4 * stoneMottle(p.x, p.y, p.z, seed));
    }).pop();
    g.dispose();
  }
  /** Upright, base at y. */
  cyl(x: number, y: number, z: number, rTop: number, rBot: number, h: number, c: C, sides = 8, e = 0): void {
    this.b.push().translate(x, y + h / 2, z).add(new THREE.CylinderGeometry(rTop, rBot, h, sides, 1), c, [0, e]).pop();
  }
  lump(x: number, y: number, z: number, sx: number, sy: number, sz: number, c: C, seed: number, e = 0, detail = 1): void {
    const g = new THREE.IcosahedronGeometry(1, detail);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const vx = p.getX(i);
      const vy = p.getY(i);
      const vz = p.getZ(i);
      const k = 0.8 + 0.4 * hash(Math.round(vx * 7 + seed), Math.round(vy * 7 + vz * 13), 3);
      p.setXYZ(i, vx * k, vy * k, vz * k);
    }
    g.computeVertexNormals();
    this.b.push().translate(x, y, z).rotate(0, seed * 1.7, 0).scale(sx, sy, sz).add(g, c, [0, e]).pop();
  }
  /** Light every vertex from the lamps of its own room. */
  bake(lamps: Lamp[]): void {
    this.room('');
    const { pos, nor, dat } = this.b;
    const byRoom = this.rooms.map((r) => lamps.filter((l) => l.room === r));
    for (let i = 0; i < this.b.count; i++) {
      const x = pos[i * 3];
      const y = pos[i * 3 + 1];
      const z = pos[i * 3 + 2];
      let sum = 0;
      for (const l of byRoom[this.tags[i]] ?? []) {
        const dx = l.x - x;
        const dy = l.y - y;
        const dz = l.z - z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > 520) continue;
        const d = Math.sqrt(d2) || 1;
        const ndl = (nor[i * 3] * dx + nor[i * 3 + 1] * dy + nor[i * 3 + 2] * dz) / d;
        sum += (l.p / (1 + d2 / 4.2)) * (0.22 + 0.78 * Math.max(0, ndl));
      }
      // a little of every flame reaches every stone in its room
      dat[i * 2] = Math.min(2.6, sum + ((byRoom[this.tags[i]]?.length ?? 0) > 0 ? 0.06 : 0.02));
    }
  }
}

export class Barrow {
  readonly group = new THREE.Group();
  /** Flames, for sparks and sound. */
  readonly fires: { x: number; y: number; z: number }[] = [];
  readonly lamps: Lamp[] = [];
  /** Where the strongest light near the rider comes from, and how strong (for lighting bodies). */
  readonly keyDir = new THREE.Vector3(0.3, 0.8, 0.3);
  keyPower = 0.6;
  private mat = caveMaterial(false);
  private wallMat = caveMaterial(true);
  private goldDoor: THREE.Mesh;
  private goldHandle: StaticHandle;
  private goldOpen = false;
  private goldT = 0;

  constructor(physics: Physics) {
    const S = new Stone(); // floors, walls, roofs: also the collision mesh
    const D = new Stone(); // everything standing in the rooms
    const lamps = this.lamps;

    // ---- light sources first, so brackets and bowls can be built with them
    for (const t of TORCHES) {
      const ox = Math.sin(t.yaw) * 0.42;
      const oz = Math.cos(t.yaw) * 0.42;
      lamps.push({ x: t.x + ox, y: t.y + 0.5, z: t.z + oz, room: t.room, p: t.room === 'gold_chamber' ? 1.0 : 1.6 });
      this.fires.push({ x: t.x + ox, y: t.y + 0.42, z: t.z + oz });
      D.room(t.room);
      const wood = col(0x3a2a1e);
      D.b.push().translate(t.x, t.y, t.z).rotate(0, t.yaw, 0);
      D.b.push().translate(0, 0.02, 0.2).rotate(0.95, 0, 0).add(new THREE.CylinderGeometry(0.035, 0.045, 0.56, 5), wood).pop();
      D.b.push().translate(0, 0.24, 0.42).add(new THREE.CylinderGeometry(0.13, 0.07, 0.16, 7), col(0x4a3a2c)).pop();
      // the flame: two crossed leaves of fire
      D.b.push().translate(0, 0.54, 0.42).add(new THREE.ConeGeometry(0.11, 0.46, 6), col(0xff9a2c), [0, 3.2]).pop();
      D.b.push().translate(0, 0.44, 0.42).add(new THREE.ConeGeometry(0.07, 0.24, 5), col(0xffe9a0), [0, 4.6]).pop();
      D.b.pop();
    }

    const openingsFor = (fixed: number, alongX: boolean, a0: number, a1: number): Doorway[] =>
      DOORWAYS.filter((d) => (alongX ? Math.abs(d.z - fixed) < 0.06 && Math.abs(d.yaw) < 0.1 : Math.abs(d.x - fixed) < 0.06 && Math.abs(d.yaw) > 0.1) && (alongX ? d.x : d.z) > a0 && (alongX ? d.x : d.z) < a1);

    // (Gate 4, B8: one brick and one red stripe ran through every room. Each room has its own stone and its own
    // frieze, or none: red and ochre in the antechamber, blue-black and ochre in the hall of the shields, bare pale
    // stone among the bones and over the chasm, a red nearly gone in the Guardian's vault, ochre and gold by the
    // Sleeper; the paint is worn off some stones of every frieze)
    let wallStone = STONE;
    let frieze: { a: number; b: number; wear: number } | null = { a: OCHRE, b: 0x8a3a22, wear: 0.25 };
    const LOOKS: Record<string, { stone: number; frieze: { a: number; b: number; wear: number } | null }> = {
      antechamber: { stone: STONE, frieze: { a: OCHRE, b: 0x8a3a22, wear: 0.25 } },
      hall: { stone: 0x8a7c68, frieze: { a: 0xa8813a, b: 0x2a3550, wear: 0.3 } },
      ossuary: { stone: 0x979084, frieze: null },
      chasm: { stone: 0x767880, frieze: null },
      vault: { stone: 0x7c7470, frieze: { a: 0x7e3424, b: 0x8a3a22, wear: 0.6 } },
      gold: { stone: 0x93826a, frieze: { a: 0xb58a2c, b: OCHRE, wear: 0.12 } },
    };
    /** A wall from (ax, az) to (bx, bz), y0..y1, facing (nx, nz), with holes. `base` is the floor the paint bands hang from. */
    const wall = (ax: number, az: number, bx: number, bz: number, y0: number, y1: number, nx: number, nz: number, opens: Open[], base: number, plain = false): void => {
      const L = Math.hypot(bx - ax, bz - az);
      const us = new Set<number>([0, L]);
      const vs = new Set<number>([y0, y1]);
      if (!plain) for (const v of [base + 1.0, base + 2.7, base + 3.15]) if (v > y0 + 0.05 && v < y1 - 0.05) vs.add(v);
      for (const o of opens) {
        us.add(Math.min(L, Math.max(0, o.u0)));
        us.add(Math.min(L, Math.max(0, o.u1)));
        if (o.v0 > y0) vs.add(o.v0);
        if (o.v1 < y1) vs.add(o.v1);
      }
      const split = (set: Set<number>, step: number): number[] => {
        const a = [...set].sort((p, q) => p - q);
        const out: number[] = [a[0]];
        for (let i = 1; i < a.length; i++) {
          const n = Math.max(1, Math.ceil((a[i] - a[i - 1]) / step - 0.001));
          for (let k = 1; k <= n; k++) out.push(a[i - 1] + ((a[i] - a[i - 1]) * k) / n);
        }
        return out;
      };
      const U = split(us, 1.05);
      const V = split(vs, 1.05);
      const tx = (bx - ax) / L;
      const tz = (bz - az) / L;
      for (let j = 0; j < V.length - 1; j++) {
        const v0 = V[j];
        const v1 = V[j + 1];
        const vm = (v0 + v1) / 2;
        const rel = vm - base;
        for (let i = 0; i < U.length - 1; i++) {
          const u0 = U[i];
          const u1 = U[i + 1];
          const um = (u0 + u1) / 2;
          if (opens.some((o) => um > o.u0 && um < o.u1 && vm > o.v0 && vm < o.v1)) continue;
          const k = hash(Math.floor(ax + tx * um + j * 3.3), Math.floor(az + tz * um) + j * 7, 2);
          let c: C;
          if (plain) c = col(rel < -1 ? 0x4c4a48 : STONE, 0.82 + k * 0.3);
          else if (rel < 1.0) c = col(DADO, 0.85 + k * 0.3).lerp(col(wallStone), 0.25);
          else if (rel > 2.7 && rel < 3.15 && frieze) {
            // the room's own frieze, and its paint gone from some of its stones (a ghost of it left)
            const worn = hash(Math.floor(ax + tx * um * 1.7) + 31, Math.floor(az + tz * um * 1.7) - 17, 11) < frieze.wear;
            c = col((i + Math.floor(ax + az)) % 2 ? frieze.a : frieze.b, 0.9 + k * 0.2);
            if (worn) c.lerp(col(wallStone, 0.84 + k * 0.3), 0.72 + k * 0.2);
          }
          else c = col(wallStone, 0.84 + k * 0.3);
          S.quad(ax + tx * u0, v0, az + tz * u0, ax + tx * u1, v0, az + tz * u1, ax + tx * u1, v1, az + tz * u1, ax + tx * u0, v1, az + tz * u0, nx, 0, nz, c);
        }
      }
    };

    /** A horizontal grid of slabs; `y(x, z)` gives the height, `skip` cuts cells out. */
    const slab = (x0: number, x1: number, z0: number, z1: number, y: (x: number, z: number) => number, up: boolean, hex: number, step = 1, skip?: (x: number, z: number) => boolean, e = 0): void => {
      const nx = Math.max(1, Math.round((x1 - x0) / step));
      const nz = Math.max(1, Math.round((z1 - z0) / step));
      for (let i = 0; i < nx; i++) {
        for (let j = 0; j < nz; j++) {
          const xa = x0 + ((x1 - x0) * i) / nx;
          const xb = x0 + ((x1 - x0) * (i + 1)) / nx;
          const za = z0 + ((z1 - z0) * j) / nz;
          const zb = z0 + ((z1 - z0) * (j + 1)) / nz;
          if (skip?.((xa + xb) / 2, (za + zb) / 2)) continue;
          const k = hash(Math.round(xa * 3.1), Math.round(za * 2.7), up ? 5 : 9);
          const c = col(hex, 0.8 + k * 0.36);
          S.quad(xa, y(xa, za), za, xb, y(xb, za), za, xb, y(xb, zb), zb, xa, y(xa, zb), zb, 0, up ? 1 : -1, 0, c, e);
        }
      }
    };

    // ---- the rooms
    for (const r of ROOMS) {
      S.room(r.id);
      wallStone = LOOKS[r.kind]?.stone ?? STONE;
      frieze = LOOKS[r.kind] ? LOOKS[r.kind].frieze : frieze;
      const x0 = r.x - r.w / 2;
      const x1 = r.x + r.w / 2;
      const z0 = r.z - r.d / 2;
      const z1 = r.z + r.d / 2;
      const top = r.y + (r.kind === 'gold' ? 8 : r.h);
      const holes = (fixed: number, alongX: boolean, a0: number): Open[] =>
        openingsFor(fixed, alongX, a0, alongX ? x1 : z1).map((d) => ({ u0: (alongX ? d.x : d.z) - d.w / 2 - a0, u1: (alongX ? d.x : d.z) + d.w / 2 - a0, v0: d.y, v1: d.y + d.h }));
      if (r.kind === 'chasm') {
        const sp = CHASM.span;
        // ledges, the broken span and the drop between
        for (const b of BOXES) if (b.room === 'chasm' && (b.kind === 'ledge' || b.kind === 'span')) slab(b.x - b.w / 2, b.x + b.w / 2, b.z - b.d / 2, b.z + b.d / 2, () => b.y, true, b.kind === 'span' ? 0x8f8676 : FLAG);
        slab(sp.x0, sp.x1, z0, z1, () => CHASM.abyssY, true, 0x1c4a4c, 2, undefined, 0.16);
        // cliff faces under the ledges
        wall(sp.x0, z0, sp.x0, z1, CHASM.abyssY, r.y, 1, 0, [], r.y, true);
        wall(sp.x1, z0, sp.x1, z1, CHASM.abyssY, r.y, -1, 0, [], r.y, true);
        // the span: a stone tongue on piers, snapped in the middle
        const zs0 = sp.z - sp.w / 2;
        const zs1 = sp.z + sp.w / 2;
        for (const [a, b] of [[sp.x0, CHASM.gap.x0], [CHASM.gap.x1, sp.x1]] as const) {
          wall(a, zs0, b, zs0, r.y - 0.9, r.y, 0, -1, [], r.y, true);
          wall(a, zs1, b, zs1, r.y - 0.9, r.y, 0, 1, [], r.y, true);
          slab(a, b, zs0, zs1, () => r.y - 0.9, false, 0x5c564c);
        }
        wall(CHASM.gap.x0, zs0, CHASM.gap.x0, zs1, r.y - 0.9, r.y, 1, 0, [], r.y, true);
        wall(CHASM.gap.x1, zs0, CHASM.gap.x1, zs1, r.y - 0.9, r.y, -1, 0, [], r.y, true);
        // engine2: two timbers over the break, so that somebody on foot gets across without the room's jump
        for (const [za, zb] of [[43.35, 43.92], [44.02, 44.62]] as const) {
          slab(CHASM.gap.x0 - 0.5, CHASM.gap.x1 + 0.5, za, zb, () => r.y + 0.12, true, 0x6b4a2c, 4);
          slab(CHASM.gap.x0 - 0.5, CHASM.gap.x1 + 0.5, za, zb, () => r.y - 0.04, false, 0x4a321e, 4);
          wall(CHASM.gap.x0 - 0.5, za, CHASM.gap.x1 + 0.5, za, r.y - 0.04, r.y + 0.12, 0, -1, [], r.y, true);
          wall(CHASM.gap.x0 - 0.5, zb, CHASM.gap.x1 + 0.5, zb, r.y - 0.04, r.y + 0.12, 0, 1, [], r.y, true);
        }
        // outer walls: full depth over the drop
        for (const [zz, nz] of [[z0, 1], [z1, -1]] as const) {
          wall(x0, zz, sp.x0, zz, r.y, top, 0, nz, zz === z1 ? holes(z1, true, x0) : [], r.y);
          wall(sp.x0, zz, sp.x1, zz, CHASM.abyssY, top, 0, nz, [], r.y, true);
          wall(sp.x1, zz, x1, zz, r.y, top, 0, nz, zz === z1 ? holes(z1, true, x0).map((o) => ({ ...o, u0: o.u0 - (sp.x1 - x0), u1: o.u1 - (sp.x1 - x0) })) : [], r.y);
        }
        wall(x0, z0, x0, z1, r.y, top, 1, 0, holes(x0, false, z0), r.y);
        wall(x1, z0, x1, z1, r.y, top, -1, 0, holes(x1, false, z0), r.y);
        slab(x0, x1, z0, z1, () => top, false, ROOF, 2);
        continue;
      }
      slab(x0, x1, z0, z1, () => r.y, true, r.kind === 'gold' ? 0x9a8660 : FLAG);
      wall(x0, z0, x1, z0, r.y, top, 0, 1, holes(z0, true, x0), r.y);
      wall(x0, z1, x1, z1, r.y, top, 0, -1, holes(z1, true, x0), r.y);
      wall(x0, z0, x0, z1, r.y, top, 1, 0, holes(x0, false, z0), r.y);
      wall(x1, z0, x1, z1, r.y, top, -1, 0, holes(x1, false, z0), r.y);
      if (r.kind === 'gold') {
        // a corbelled vault: four courses stepping in to the capstone
        const stepIn = 2.6;
        const stepUp = (r.h - 8) / 4;
        for (let k = 0; k < 4; k++) {
          const a = k * stepIn;
          const b = (k + 1) * stepIn;
          const y = top + k * stepUp;
          slab(x0, x1, z0, z1, () => y, false, 0x6a5a40, 1.3, (x, z) => {
            const m = Math.min(x - x0, x1 - x, z - z0, z1 - z);
            return m < a || m > b;
          });
          wall(x0 + b, z0 + b, x1 - b, z0 + b, y, y + stepUp, 0, 1, [], y, true);
          wall(x0 + b, z1 - b, x1 - b, z1 - b, y, y + stepUp, 0, -1, [], y, true);
          wall(x0 + b, z0 + b, x0 + b, z1 - b, y, y + stepUp, 1, 0, [], y, true);
          wall(x1 - b, z0 + b, x1 - b, z1 - b, y, y + stepUp, -1, 0, [], y, true);
        }
        const c = 4 * stepIn;
        slab(x0 + c, x1 - c, z0 + c, z1 - c, () => r.y + r.h, false, 0x3a3020, 1.3);
      } else slab(x0, x1, z0, z1, () => top, false, ROOF, 2);
    }
    wallStone = STONE;
    frieze = LOOKS.antechamber.frieze;

    // ---- stairs and passages between them
    for (const b of BOXES) {
      if (b.kind !== 'corridor' && b.kind !== 'stair') continue;
      S.room(b.room);
      const x0 = b.x - b.w / 2;
      const x1 = b.x + b.w / 2;
      const z0 = b.z - b.d / 2;
      const z1 = b.z + b.d / 2;
      const fy = (x: number, z: number): number => boxFloor(b, x, z);
      slab(x0, x1, z0, z1, fy, true, b.kind === 'stair' ? 0x7a7265 : FLAG, 0.5);
      slab(x0, x1, z0, z1, (x, z) => fy(x, z) + b.h, false, ROOF, 1);
      const side = (ax: number, az: number, bx: number, bz: number, nx: number, nz: number): void => {
        // a sloped strip: cut into short uprights so the floor and roof lines follow the stair
        const L = Math.hypot(bx - ax, bz - az);
        const n = Math.max(1, Math.round(L));
        for (let i = 0; i < n; i++) {
          const pa = { x: ax + ((bx - ax) * i) / n, z: az + ((bz - az) * i) / n };
          const pb = { x: ax + ((bx - ax) * (i + 1)) / n, z: az + ((bz - az) * (i + 1)) / n };
          const ya = fy(pa.x, pa.z);
          const yb = fy(pb.x, pb.z);
          const m = 4;
          for (let j = 0; j < m; j++) {
            const k = hash(Math.floor(pa.x * 2 + j * 3), Math.floor(pa.z * 2), 4);
            const c = col(j === 0 ? DADO : STONE, 0.84 + k * 0.3);
            S.quad(pa.x, ya + (b.h * j) / m, pa.z, pb.x, yb + (b.h * j) / m, pb.z, pb.x, yb + (b.h * (j + 1)) / m, pb.z, pa.x, ya + (b.h * (j + 1)) / m, pa.z, nx, 0, nz, c);
          }
        }
      };
      const alongX = b.kind === 'stair' ? b.axis === 'x' : Math.abs(DOORWAYS.find((d) => d.a === b.id || d.b === b.id)?.yaw ?? 0) > 0.1;
      if (alongX) {
        side(x0, z0, x1, z0, 0, 1);
        side(x0, z1, x1, z1, 0, -1);
      } else {
        side(x0, z0, x0, z1, 1, 0);
        side(x1, z0, x1, z1, -1, 0);
      }
      if (b.id === 'dromos') {
        // engine2: the top is open to the field, and the stair runs on into the antechamber down to its floor
        const y = DOOR_STEP, foot = ROOMS[0].y;
        slab(x0, x1, STAIR_FOOT, z0, (_x, z) => foot + ((STAIR_IN - foot) * (z - STAIR_FOOT)) / (z0 - STAIR_FOOT), true, 0x7a7265, 0.5);
        for (const [x, nx] of [[x0, -1], [x1, 1]] as const) for (let i = 0; i < 6; i++) {
          const p = STAIR_FOOT + ((z0 - STAIR_FOOT) * i) / 6, q = STAIR_FOOT + ((z0 - STAIR_FOOT) * (i + 1)) / 6, top = (z: number): number => foot + ((STAIR_IN - foot) * (z - STAIR_FOOT)) / (z0 - STAIR_FOOT);
          S.quad(x, foot, p, x, foot, q, x, top(q), q, x, top(p), p, nx, 0, 0, col(STONE, 0.84 + 0.3 * hash(i, nx, 4)));
        }
        lamps.push({ x: b.x, y: y + 1.6, z: z1 - 1.2, room: b.room, p: 0.7 });
      }
    }

    // ---- door frames
    D.room('antechamber');
    for (const d of DOORWAYS) {
      const a = BOXES.find((b) => b.id === d.a);
      D.room(a?.room ?? 'antechamber');
      const along = Math.abs(d.yaw) < 0.1; // wall runs along x
      const jam = col(0x5c5248);
      for (const s of [-1, 1]) {
        const o = s * (d.w / 2 + 0.16);
        D.box(d.x + (along ? o : 0), d.y + d.h / 2, d.z + (along ? 0 : o), along ? 0.42 : 0.5, d.h, along ? 0.5 : 0.42, jam);
      }
      D.box(d.x, d.y + d.h + 0.2, d.z, along ? d.w + 1 : 0.56, 0.44, along ? 0.56 : d.w + 1, col(0x6e6252));
      D.box(d.x, d.y + d.h + 0.2, d.z, along ? 0.7 : 0.6, 0.3, along ? 0.6 : 0.7, col(GOLD, 0.8), 0, 0, 0, 0.12);
    }

    // ---- what stands in the rooms
    for (const o of OBSTACLES) {
      const room = ROOMS.find((r) => r.id === o.room)!;
      const y = room.y;
      D.room(o.room);
      if (o.kind === 'pillar') {
        if (o.room === 'gold_chamber') {
          D.cyl(o.x, y, o.z, o.r * 1.25, o.r * 1.4, 0.5, col(0x6a5a40), 8);
          D.cyl(o.x, y + 0.5, o.z, o.r * 0.82, o.r, 9.2, col(GOLD, 0.95), 10, 0.1);
          D.cyl(o.x, y + 9.7, o.z, o.r * 1.5, o.r * 0.84, 0.7, col(GOLD, 1.1), 8, 0.16);
          for (const hh of [2.2, 5, 7.8]) D.cyl(o.x, y + hh, o.z, o.r * 1.02, o.r * 1.02, 0.22, col(0x8a2a1c), 10);
        } else if (o.room === 'guardian_vault') {
          D.box(o.x, y + 0.3, o.z, o.r * 2.5, 0.6, o.r * 2.5, col(0x5c5248));
          D.box(o.x, y + o.h / 2, o.z, o.r * 1.8, o.h, o.r * 1.8, col(0x8c8270), Math.PI / 4);
          D.box(o.x, y + o.h - 0.4, o.z, o.r * 2.6, 0.8, o.r * 2.6, col(0x6e6252));
          D.box(o.x, y + 2.3, o.z, o.r * 1.9, 0.3, o.r * 1.9, col(OCHRE), Math.PI / 4);
        } else {
          D.cyl(o.x, y, o.z, o.r * 1.2, o.r * 1.35, 0.4, col(0x5c5248), 8);
          D.cyl(o.x, y + 0.4, o.z, o.r * 0.7, o.r * 0.8, o.h - 0.9, col(CEDAR, 0.9 + hash(o.x, o.z) * 0.25), 8);
          D.box(o.x, y + o.h - 0.3, o.z, o.r * 3.2, 0.3, o.r * 1.5, col(CEDAR, 0.8));
          D.box(o.x, y + o.h - 0.56, o.z, o.r * 2.1, 0.24, o.r * 1.3, col(CEDAR, 0.7));
          D.cyl(o.x, y + 1.5, o.z, o.r * 0.84, o.r * 0.84, 0.16, col(GOLD, 0.8), 8, 0.06);
        }
        physics.addStaticCylinder(o.x, y + o.h / 2, o.z, o.r, o.h / 2, GROUP.DUNGEON);
      } else if (o.kind === 'sarcophagus') {
        // (Gate 4, B8 item 8a: these were three boxes) a cist: four rough slabs set on edge, leaning a little each
        // its own way, the long ones running past the ends, under a chiselled capstone; the two on the south side
        // have had the cap levered aside, and the dark inside shows a scatter of bone
        const sd = o.x * 3.1 + o.z * 7.7;
        const ajar = o.z < room.z;
        const cut = { chips: 6, edge: 0.02, lump: 0.014, facet: true, seg: 0.12 };
        for (const s of [-1, 1]) {
          const hs = 0.9 + 0.1 * hash(o.x, s, 3);
          D.slab(o.x + s * 0.5, y + hs / 2 - 0.03, o.z + s * 0.04, 0.15, hs, 2.5, col(0x8c8270, 0.9 + 0.14 * hash(o.x, s, 1)), sd + s, 0, 0, s * (0.04 + 0.04 * hash(o.z, s, 2)), cut);
          D.slab(o.x, y + 0.37, o.z + s * 1.02, 0.84, 0.8, 0.15, col(0x847a68, 0.95), sd + s * 3, 0, s * -0.05, 0, cut);
        }
        D.box(o.x, y + 0.5, o.z, 0.84, 0.1, 2.0, col(0x2a241e));
        if (ajar) for (let k = 0; k < 5; k++) D.lump(o.x + (hash(k, sd, 5) - 0.5) * 0.5, y + 0.58, o.z + (hash(k, sd, 6) - 0.5) * 1.6, 0.16, 0.05, 0.05, col(BONE, 0.7 + 0.3 * hash(k, sd, 7)), k + sd);
        const sw = ajar ? (o.x < room.x ? -1 : 1) : 0;
        D.slab(o.x + sw * 0.36, y + 1.0 - Math.abs(sw) * 0.03, o.z + sw * 0.18, 1.25, 0.2, 2.15, col(0x9c9280, 0.92 + 0.1 * hash(sd, 3, 9)), sd + 9, sw * 0.18, 0, sw * -0.06, { ...cut, chips: 9, lump: 0.018 });
        physics.addStaticBox(o.x, y + 0.55, o.z, 0.66, 0.55, 1.25, 0, GROUP.DUNGEON);
      } else {
        // a horse laid out with its tack: bier, ribs, the long skull, a rotted saddle with gold on it
        const south = o.z > room.z;
        const yaw = south ? Math.PI / 2 : -Math.PI / 2;
        D.b.push().translate(o.x, y, o.z).rotate(0, yaw, 0);
        D.b.push().translate(0, 0.16, 0).add(new THREE.BoxGeometry(1.0, 0.32, 2.0), col(0x6e6252)).pop();
        for (let k = 0; k < 6; k++) D.b.push().translate(0, 0.32, -0.5 + k * 0.17).rotate(0, 0, 0).add(new THREE.TorusGeometry(0.26 - Math.abs(k - 2.5) * 0.025, 0.022, 4, 8, Math.PI), col(BONE)).pop();
        D.b.push().translate(0, 0.46, 0.78).rotate(0.35, 0, 0).add(new THREE.BoxGeometry(0.2, 0.2, 0.52), col(BONE, 1.05)).pop();
        D.b.push().translate(0, 0.42, 0.52).add(new THREE.BoxGeometry(0.3, 0.26, 0.24), col(BONE)).pop();
        D.b.push().translate(0, 0.62, -0.1).add(new THREE.BoxGeometry(0.5, 0.1, 0.56), col(0x5a2c1c)).pop();
        D.b.push().translate(0, 0.69, 0.14).add(new THREE.BoxGeometry(0.4, 0.14, 0.08), col(GOLD), [0, 0.2]).pop();
        D.b.pop();
        physics.addStaticCylinder(o.x, y + 0.4, o.z, o.r, 0.4, GROUP.DUNGEON);
      }
    }

    const room = (id: string): (typeof ROOMS)[number] => ROOMS.find((r) => r.id === id)!;

    // roof timbers: cedar beams on the posts, stone lintels in the vault
    {
      const beam = (id: string, x: number, z: number, sx: number, sz: number, drop: number, th: number, hex: number): void => {
        const r = room(id);
        D.room(id);
        D.box(x, r.y + r.h - drop - th / 2, z, sx, th, sz, col(hex, 0.8 + hash(x, z) * 0.3));
      };
      for (const x of [126, 130.5, 135.5, 140]) beam('hall_forty', x, 44, 0.55, 14, 0, 0.6, CEDAR);
      for (const z of [40, 48]) beam('hall_forty', 133, z, 22, 0.5, 0.6, 0.45, 0x6a341c);
      for (const x of [123.2, 128.2, 133, 137.8, 142.8]) beam('hall_forty', x, 44, 0.3, 14, 0, 0.3, 0x5a2c18);
      beam('antechamber', 112, 44, 12, 0.5, 0.25, 0.5, CEDAR);
      for (const x of [108, 110.7, 113.3, 116]) beam('antechamber', x, 46, 0.34, 10, 0, 0.3, 0x6a341c);
      for (const x of [129.5, 133, 136.5]) beam('ossuary', x, 26, 0.4, 10, 0, 0.4, 0x5a2c18);
      for (const z of [57, 71]) beam('guardian_vault', 168, z, 19.6, 1.3, 0, 0.9, 0x6e6252);
      for (const x of [159, 177]) beam('guardian_vault', x, 64, 1.3, 15.4, 0, 0.9, 0x6e6252);
      for (const x of [150.5, 163, 175.5]) beam('chasm', x, 44, 0.7, 14, 0, 0.8, 0x4c4640);
    }

    // the antechamber: offering jars and the first balbals
    {
      const r = room('antechamber');
      D.room(r.id);
      for (const [x, z, s] of [[107, 42, 1], [107.9, 42.3, 0.7], [117, 42, 0.9], [116.4, 49.9, 1.1], [107.2, 49.8, 0.8]] as const) {
        D.cyl(x, r.y, z, 0.2 * s, 0.14 * s, 0.14 * s, col(0x7a4a30), 8);
        D.cyl(x, r.y + 0.14 * s, z, 0.34 * s, 0.2 * s, 0.5 * s, col(0x9a5a38), 8);
        D.cyl(x, r.y + 0.64 * s, z, 0.16 * s, 0.34 * s, 0.26 * s, col(0x8a5032), 8);
        D.cyl(x, r.y + 0.9 * s, z, 0.2 * s, 0.16 * s, 0.07 * s, col(0x6a3c26), 8);
      }
    }

    // the Hall of the Forty: their shields along the walls
    {
      const r = room('hall_forty');
      D.room(r.id);
      const hues = [0x8a2a1c, 0x2c4a7a, 0xb58a2c, 0x3c6a4a];
      let n = 0;
      for (let x = 123.5; x <= 142.6; x += 1.9) {
        for (const [z, yaw] of [[r.z - r.d / 2 + 0.07, 0], [r.z + r.d / 2 - 0.07, Math.PI]] as const) {
          if (Math.abs(x - 133) < 2.4 && yaw === 0) continue;
          const c = hues[n++ % 4];
          D.b.push().translate(x, r.y + 4.5, z).rotate(Math.PI / 2, yaw, 0);
          D.b.add(new THREE.CylinderGeometry(0.5, 0.5, 0.08, 12), col(c, 0.9));
          D.b.push().translate(0, 0.05, 0).add(new THREE.CylinderGeometry(0.13, 0.17, 0.1, 8), col(GOLD), [0, 0.12]).pop();
          D.b.pop();
          // a spear standing under every second shield
          if (n % 2 === 0) D.cyl(x, r.y, z + (yaw === 0 ? 0.12 : -0.12), 0.022, 0.028, 3.4, col(0x5a4030), 5);
        }
      }
    }

    // the ossuary: shelves of skulls and heaps of long bones
    {
      const r = room('ossuary');
      D.room(r.id);
      const z = r.z - r.d / 2;
      for (const h of [1.3, 2.1, 2.9]) {
        D.box(r.x, r.y + h, z + 0.22, r.w - 1.5, 0.1, 0.44, col(0x6e6252));
        for (let x = r.x - r.w / 2 + 1.1; x < r.x + r.w / 2 - 1; x += 0.46) {
          if (hash(x, h, 1) < 0.18) continue;
          D.lump(x, r.y + h + 0.19, z + 0.24, 0.13, 0.14, 0.15, col(BONE, 0.85 + hash(x, h) * 0.3), x * 3 + h, 0, 0);
        }
      }
      for (let k = 0; k < 9; k++) {
        const x = r.x - 6 + hash(k, 1) * 12;
        const zz = r.z - 4 + hash(k, 2) * 8;
        if (Math.abs(x - 133) < 2 && zz > r.z) continue;
        for (let m = 0; m < 5; m++) D.box(x + (hash(k, m, 3) - 0.5) * 0.7, r.y + 0.05 + m * 0.03, zz + (hash(k, m, 4) - 0.5) * 0.7, 0.07, 0.07, 0.6, col(BONE, 0.9), hash(k, m, 5) * 6.3, 0.1);
        D.lump(x, r.y + 0.2, zz, 0.14, 0.15, 0.16, col(BONE), k * 5, 0, 0);
      }
    }

    // the chasm: rubble at the broken ends, braziers on the ledges
    {
      const r = room('chasm');
      D.room(r.id);
      for (let k = 0; k < 7; k++) {
        const s = k % 2 ? CHASM.gap.x0 - 0.3 - hash(k, 1) * 0.8 : CHASM.gap.x1 + 0.3 + hash(k, 1) * 0.8;
        D.lump(s, r.y + 0.08, CHASM.span.z + (hash(k, 2) - 0.5) * 1.2, 0.16 + hash(k, 3) * 0.14, 0.12, 0.2, col(0x7a7265), k * 3);
      }
      for (const px of [156.5, 159.8, 164.8, 168]) {
        S.room(r.id);
        D.box(px, (r.y - 0.9 + CHASM.abyssY) / 2, CHASM.span.z, 1.3, r.y - 0.9 - CHASM.abyssY, 1.3, col(0x5c564c));
      }
      for (const [x, z] of [[151.5, 39.2], [151.5, 48.8], [173.5, 39.2], [173.5, 48.8]] as const) {
        D.cyl(x, r.y, z, 0.16, 0.34, 0.9, col(0x4a3a2c), 6);
        D.cyl(x, r.y + 0.9, z, 0.5, 0.2, 0.3, col(0x5a4a38), 8);
        D.b.push().translate(x, r.y + 1.5, z).add(new THREE.ConeGeometry(0.3, 0.9, 6), col(0xff9a2c), [0, 3.2]).pop();
        D.b.push().translate(x, r.y + 1.36, z).add(new THREE.ConeGeometry(0.17, 0.5, 5), col(0xffe9a0), [0, 4.6]).pop();
        lamps.push({ x, y: r.y + 1.7, z, room: r.id, p: 2.2 });
        this.fires.push({ x, y: r.y + 1.4, z });
        physics.addStaticCylinder(x, r.y + 0.6, z, 0.4, 0.6, GROUP.DUNGEON);
      }
    }

    // the Guardian's vault: stone warriors along the walls, fire bowls, the gilded door
    {
      const r = room('guardian_vault');
      D.room(r.id);
      for (const x of [r.x - r.w / 2 + 1.2, r.x + r.w / 2 - 1.2]) {
        for (const z of [59.5, 64, 68.5]) {
          const yaw = x < r.x ? Math.PI / 2 : -Math.PI / 2;
          D.b.push().translate(x, r.y, z).rotate(0, yaw, 0);
          D.b.push().translate(0, 1.3, 0).add(new THREE.BoxGeometry(0.95, 2.6, 0.6), col(0x8a8274)).pop();
          D.b.push().translate(0, 2.95, 0).add(new THREE.BoxGeometry(0.62, 0.72, 0.56), col(0x94897a)).pop();
          D.b.push().translate(0, 3.4, 0).add(new THREE.ConeGeometry(0.42, 0.5, 6), col(0x7a7062)).pop();
          D.b.push().translate(0, 1.5, 0.32).add(new THREE.BoxGeometry(0.12, 1.9, 0.08), col(0x6a6156)).pop();
          D.b.push().translate(0, 2.98, 0.29).add(new THREE.BoxGeometry(0.36, 0.06, 0.04), col(0x3a3430)).pop();
          D.b.pop();
          physics.addStaticCylinder(x, r.y + 1.3, z, 0.6, 1.3, GROUP.DUNGEON);
        }
      }
      for (const x of [162.5, 173.5]) {
        const z = 72.4;
        D.cyl(x, r.y, z, 0.22, 0.5, 1.1, col(0x4a3a2c), 6);
        D.cyl(x, r.y + 1.1, z, 0.75, 0.3, 0.4, col(0x6a5a40), 8);
        D.b.push().translate(x, r.y + 1.95, z).add(new THREE.ConeGeometry(0.44, 1.3, 6), col(0xff9a2c), [0, 3.2]).pop();
        D.b.push().translate(x, r.y + 1.75, z).add(new THREE.ConeGeometry(0.25, 0.7, 5), col(0xffe9a0), [0, 4.6]).pop();
        lamps.push({ x, y: r.y + 2.2, z, room: r.id, p: 3 });
        this.fires.push({ x, y: r.y + 1.8, z });
        physics.addStaticCylinder(x, r.y + 0.7, z, 0.6, 0.7, GROUP.DUNGEON);
      }
    }

    // the Sleeper's chamber: gold heaped to the walls, the sun wheel behind the throne
    {
      const r = room('gold_chamber');
      D.room(r.id);
      const gold = col(GOLD);
      // inlaid sun under the bier
      D.cyl(r.x, r.y, r.z, 4.6, 4.6, 0.03, col(0x5a4a30), 24);
      D.cyl(r.x, r.y + 0.01, r.z, 3.9, 3.9, 0.035, col(GOLD, 0.85), 24, 0.14);
      D.cyl(r.x, r.y + 0.02, r.z, 3.3, 3.3, 0.04, col(0x7a2a1c), 24);
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        D.box(r.x + Math.sin(a) * 2.2, r.y + 0.05, r.z + Math.cos(a) * 2.2, 0.16, 0.02, 1.8, gold, a, 0, 0, 0.16);
      }
      // heaps of gold in the corners and along the walls
      const heap = (x: number, z: number, s: number, seed: number): void => {
        D.lump(x, r.y + 0.2 * s, z, 2.1 * s, 0.9 * s, 1.9 * s, col(GOLD, 0.9), seed, 0.3);
        D.lump(x + 0.9 * s, r.y + 0.1, z - 0.6 * s, 1.2 * s, 0.5 * s, 1.1 * s, col(0xf7c95a), seed + 3, 0.36);
        D.lump(x - 0.8 * s, r.y + 0.1, z + 0.7 * s, 1.0 * s, 0.42 * s, 1.2 * s, col(0xe0a53a), seed + 7, 0.3);
        // cups, a shield, a helmet in the pile
        D.cyl(x + 0.3 * s, r.y + 0.95 * s, z + 0.2 * s, 0.2, 0.1, 0.28, col(0xfff0a0), 7, 0.5);
        D.b.push().translate(x - 0.5 * s, r.y + 0.8 * s, z - 0.3 * s).rotate(0.9, seed, 0).add(new THREE.CylinderGeometry(0.5, 0.5, 0.06, 10), col(0xf7c95a), [0, 0.4]).pop();
        lamps.push({ x, y: r.y + 1.6 * s, z, room: r.id, p: 0.55 * s });
        physics.addStaticCylinder(x, r.y + 0.4, z, 1.5 * s, 0.5, GROUP.DUNGEON);
      };
      const e = r.w / 2 - 2.1;
      heap(r.x - e, r.z - e, 1.1, 1);
      heap(r.x + e, r.z - e, 1.0, 2);
      heap(r.x - e, r.z + e, 1.25, 3);
      heap(r.x + e, r.z + e, 1.3, 4);
      heap(r.x - e - 0.4, r.z + 0.5, 0.8, 5);
      heap(r.x + e + 0.4, r.z - 0.8, 0.85, 6);
      // the sun wheel on the wall behind him
      const wz = r.z + r.d / 2 - 0.12;
      D.b.push().translate(r.x, r.y + 5.4, wz).rotate(Math.PI / 2, 0, 0);
      D.b.add(new THREE.CylinderGeometry(3.3, 3.3, 0.14, 28), col(GOLD, 0.9), [0, 0.3]);
      D.b.push().translate(0, -0.1, 0).add(new THREE.CylinderGeometry(2.3, 2.3, 0.16, 24), col(0x8a2a1c)).pop();
      D.b.push().translate(0, -0.2, 0).add(new THREE.CylinderGeometry(1.1, 1.1, 0.2, 16), col(0xfff0a0), [0, 0.9]).pop();
      for (let k = 0; k < 16; k++) D.b.push().rotate(0, (k / 16) * Math.PI * 2, 0).translate(0, -0.16, 2.2).add(new THREE.BoxGeometry(0.16, 0.08, 2.0), gold, [0, 0.45]).pop();
      D.b.pop();
      lamps.push({ x: r.x, y: r.y + 5.4, z: wz - 1.5, room: r.id, p: 4 });
      // two great bowls of fire flank the wheel
      for (const x of [r.x - 5.4, r.x + 5.4]) {
        const z = wz - 1.3;
        D.cyl(x, r.y, z, 0.26, 0.6, 1.5, col(0x6a5a40), 6);
        D.cyl(x, r.y + 1.5, z, 0.9, 0.36, 0.46, col(GOLD, 0.8), 8, 0.1);
        D.b.push().translate(x, r.y + 2.6, z).add(new THREE.ConeGeometry(0.55, 1.7, 6), col(0xff9a2c), [0, 3.2]).pop();
        D.b.push().translate(x, r.y + 2.3, z).add(new THREE.ConeGeometry(0.3, 0.9, 5), col(0xffe9a0), [0, 4.6]).pop();
        lamps.push({ x, y: r.y + 2.8, z, room: r.id, p: 4.5 });
        this.fires.push({ x, y: r.y + 2.3, z });
        physics.addStaticCylinder(x, r.y + 0.9, z, 0.7, 0.9, GROUP.DUNGEON);
      }
      // light hanging in the vault so the corbels read
      lamps.push({ x: r.x, y: r.y + 9, z: r.z, room: r.id, p: 1.6 });
    }

    S.bake(lamps);
    D.bake(lamps);
    const sGeo = S.b.build();
    const sMesh = new THREE.Mesh(sGeo, this.wallMat);
    const dMesh = new THREE.Mesh(D.b.build(), this.mat);
    sMesh.frustumCulled = false;
    dMesh.frustumCulled = false;
    this.group.add(sMesh, dMesh);
    physics.addStaticTrimesh(new Float32Array(S.b.pos), new Uint32Array(S.b.idx), GROUP.DUNGEON);

    // ---- the gold door: a gilded slab that sinks into the floor
    const g = new Stone();
    g.room('guardian_vault');
    g.box(0, 2.05, 0, 3.3, 4.1, 0.36, col(0xc9962e));
    g.b.push().translate(0, 2.2, -0.2).rotate(Math.PI / 2, 0, 0);
    g.b.add(new THREE.CylinderGeometry(1.1, 1.1, 0.08, 20), col(GOLD), [0, 0.5]);
    g.b.push().translate(0, -0.06, 0).add(new THREE.CylinderGeometry(0.42, 0.42, 0.1, 12), col(0xfff0a0), [0, 1.1]).pop();
    for (let k = 0; k < 8; k++) g.b.push().rotate(0, (k / 8) * Math.PI * 2, 0).translate(0, -0.05, 0.78).add(new THREE.BoxGeometry(0.12, 0.06, 0.6), col(0x8a2a1c)).pop();
    g.b.pop();
    for (const y of [0.3, 3.8]) g.box(0, y, -0.2, 3.3, 0.22, 0.06, col(0x8a2a1c));
    const gl = lamps.filter((l) => l.room === 'guardian_vault').map((l) => ({ ...l, x: l.x - GOLD_DOOR.x, y: l.y - GOLD_DOOR.y, z: l.z - GOLD_DOOR.z }));
    g.bake(gl);
    this.goldDoor = new THREE.Mesh(g.b.build(), this.mat);
    this.goldDoor.position.set(GOLD_DOOR.x, GOLD_DOOR.y, GOLD_DOOR.z);
    this.goldDoor.frustumCulled = false;
    this.group.add(this.goldDoor);
    this.goldHandle = physics.addStaticBox(GOLD_DOOR.x, GOLD_DOOR.y + 2, GOLD_DOOR.z, 1.7, 2.1, 0.3, 0, GROUP.DUNGEON);
    this.group.visible = false;
  }

  setGoldOpen(open: boolean, instant = false): void {
    if (open === this.goldOpen && !instant) return;
    this.goldOpen = open;
    this.goldHandle.setEnabled(!open);
    if (instant) {
      this.goldT = open ? 1 : 0;
      this.goldDoor.position.y = GOLD_DOOR.y - this.goldT * 4.3;
    }
  }

  /** `room` is where the rider is ('' on the surface). */
  update(dt: number, px: number, py: number, pz: number, room: string): void {
    this.group.visible = room !== '';
    if (!room) return;
    const want = this.goldOpen ? 1 : 0;
    if (this.goldT !== want) {
      this.goldT = Math.max(0, Math.min(1, this.goldT + (dt / 3.4) * (want ? 1 : -1)));
      const t = this.goldT;
      this.goldDoor.position.y = GOLD_DOOR.y - t * t * (3 - 2 * t) * 4.3 + (t > 0 && t < 1 ? Math.sin(t * 90) * 0.012 : 0);
    }
    (this.mat.uniforms.uLamp.value as THREE.Vector4).set(px, py + 1.7, pz, 0.38);
    (this.wallMat.uniforms.uLamp.value as THREE.Vector4).set(px, py + 1.7, pz, 0.38);
    // the light that falls on bodies: lean toward the nearest strong flame
    let bx = 0;
    let by = 1.2;
    let bz = 0;
    let pw = 0.25;
    for (const l of this.lamps) {
      if (l.room !== room) continue;
      const dx = l.x - px;
      const dy = l.y - (py + 1.2);
      const dz = l.z - pz;
      const d2 = dx * dx + dy * dy + dz * dz;
      const w = l.p / (1 + d2 / 9);
      const d = Math.sqrt(d2) || 1;
      bx += (dx / d) * w;
      by += (dy / d) * w;
      bz += (dz / d) * w;
      pw += w;
    }
    const n = Math.hypot(bx, by, bz) || 1;
    const k = Math.min(1, dt * 3);
    this.keyDir.x += (bx / n - this.keyDir.x) * k;
    this.keyDir.y += (Math.max(0.25, by / n) - this.keyDir.y) * k;
    this.keyDir.z += (bz / n - this.keyDir.z) * k;
    this.keyDir.normalize();
    this.keyPower += (Math.min(1.5, 0.35 + pw * 0.5) - this.keyPower) * k;
  }
}
