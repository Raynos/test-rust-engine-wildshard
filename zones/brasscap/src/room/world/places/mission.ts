// The Mission of the Brass Bell. The rock is cut by the bake from
// world/mission.ts (the Penitents' Stair, the Ossuary, the Cistern, the
// cloister well); this file builds what the padres built in it, what a
// century did to that, and what the Deacon's flock has hung on the ruin.
import { mbox } from '../props/joinery.ts';
import { soft } from '../../../cuts/soft.ts';
import * as THREE from 'three';
import type { MeshBuilder } from '../../chars/build.ts';
import { shade } from '../../chars/build.ts';
import type { Col } from '../../chars/build.ts';
import { hash1 } from '../../core/noise.ts';
import type { Dresser } from '../dress.ts';
import { MISSION, OCULUS, WINDOWS, room, stairPath } from '../mission.ts';
import type { KeepOut } from '../scatter.ts';
import { buildMissionTop } from './mission-top.ts';

export const STONE: Col = 0xac7149;
export const STONE_D: Col = 0x875536;
export const STONE_L: Col = 0xaf7045;
export const ADOBE: Col = 0x9c573a; // redder: at 0x9c6742 a sunlit wall was 207,120,54 where the painting's is 203,91,43
export const BONE: Col = 0xe2d6b8;
export const BONE_D: Col = 0xb7a888;
export const IRON: Col = 0x2c2826;
export const WAX: Col = 0xe9dfc6;
export const TIMBER: Col = 0x4a3424;
export const BRASS: Col = 0xb8893a;
export const FLAME: Col = [6.8, 3.3, 0.9];
export const EMBER: Col = [3.2, 1.2, 0.3];
export const TORCH = 0xff9a45;
/** The flock's colour: ox-blood cloth with a brass bell on it. */
export const CLOTH: Col = 0x6e1f1c;

/** A skull, facing local +z, sitting on y = 0. */
export function skull(m: MeshBuilder, x: number, y: number, z: number, s = 1, col: Col = BONE): void {
  m.blob(x, y + 0.11 * s, z, 0.085 * s, 0.1 * s, 0.1 * s, 5, 3, col, 0);
  m.box(x, y + 0.035 * s, z + 0.04 * s, 0.1 * s, 0.07 * s, 0.09 * s, shade(col, 0.9), 0);
  m.box(x - 0.035 * s, y + 0.115 * s, z + 0.088 * s, 0.035 * s, 0.035 * s, 0.02, 0x1c1614, 0);
  m.box(x + 0.035 * s, y + 0.115 * s, z + 0.088 * s, 0.035 * s, 0.035 * s, 0.02, 0x1c1614, 0);
}

/** A candle stub with a flame. */
export function candle(m: MeshBuilder, x: number, y: number, z: number, h = 0.16, lit = true): void {
  m.cyl(x, y, y + h, z, 0.028, 0.024, 5, WAX, 0);
  if (lit) m.blob(x, y + h + 0.045, z, 0.02, 0.045, 0.02, 4, 2, FLAME, 0);
}

/** The flock's banner: ox-blood cloth on a cross-pole, a brass bell painted on it. Hangs from (x, y, z), facing local +z. */
export function banner(m: MeshBuilder, x: number, y: number, z: number, w = 1.0, h = 2.2): void {
  m.box(x, y, z, w + 0.3, 0.06, 0.06, TIMBER, 0);
  soft(m, () => {
  m.box(x, y - h / 2 - 0.03, z, w, h, 0.03, CLOTH, 0);
  // a ragged hem
  for (let i = 0; i < 4; i++) m.box(x - w / 2 + (i + 0.5) * (w / 4), y - h - 0.03 - 0.1 * (i % 2), z, w / 4 - 0.03, 0.22, 0.03, shade(CLOTH, 0.85), 0);
  // the bell
  m.taper(x, y - h * 0.62, z + 0.025, 0.42 * w, 0.4 * w, 0.02, 0.45, 1, BRASS, 0.3);
  m.box(x, y - h * 0.63, z + 0.025, 0.5 * w, 0.05, 0.02, BRASS, 0.3);
  m.blob(x, y - h * 0.7, z + 0.03, 0.05 * w, 0.05 * w, 0.01, 5, 2, shade(BRASS, 0.7), 0.3);
  });
}

function kinds(d: Dresser): void {
  // one tread of the Penitents' Stair, worn hollow in the middle
  d.kind(
    'mission_step',
    (m) => {
      mbox(m, -1.45, -0.13, 0, 1.5, 0.32, 0.46, STONE);
      mbox(m, 0, -0.15, 0, 1.4, 0.32, 0.46, shade(STONE, 0.9));
      mbox(m, 1.45, -0.13, 0, 1.5, 0.32, 0.46, shade(STONE, 1.06));
    },
    'none',
    false,
    60,
  );
  // a stone rib across the passage: two piers and a round arch of voussoirs
  d.kind(
    'mission_arch',
    (m) => {
      for (const sx of [-1, 1]) {
        mbox(m, sx * 2.02, 0.75, 0, 0.5, 3.5, 0.62, STONE);
        mbox(m, sx * 2.0, 2.58, 0, 0.62, 0.16, 0.72, STONE_L);
        mbox(m, sx * 2.02, -0.75, 0, 0.62, 0.5, 0.74, STONE_D);
      }
      const N = 9;
      for (let i = 0; i < N; i++) {
        const a = ((i + 0.5) / N) * Math.PI;
        m.push().translate(Math.cos(a) * 2.0, 2.66 + Math.sin(a) * 1.72, 0).rotate(0, 0, a - Math.PI / 2);
        mbox(m, 0, 0, 0, 0.74, 0.44, 0.6, shade(i === (N - 1) / 2 ? STONE_L : STONE, 0.9 + 0.2 * hash1(i * 7.1)));
        m.pop();
      }
    },
    'none',
    false,
    120,
  );
  // an iron cresset on a pier, burning
  d.kind(
    'mission_torch',
    (m) => {
      m.rod([0, 0, 0], [0, 0.1, 0.34], 0.022, 0.022, 4, IRON, 0.3);
      m.taper(0, 0.1, 0.36, 0.2, 0.16, 0.2, 1.5, 1.5, IRON, 0.3);
      m.blob(0, 0.36, 0.36, 0.09, 0.17, 0.09, 5, 3, FLAME, 0);
      m.blob(0.02, 0.5, 0.35, 0.05, 0.1, 0.05, 4, 2, EMBER, 0);
    },
    'none',
    false,
    90,
  );
  d.kind('mission_skull', (m) => skull(m, 0, 0, 0), 'none', false, 45);
  // a course of thigh-bone ends, a metre of it
  d.kind(
    'mission_bones',
    (m) => {
      for (let i = 0; i < 8; i++) {
        const x = -0.44 + i * 0.125;
        m.blob(x, 0.055, 0.02 * (i % 2), 0.052, 0.052, 0.05, 5, 2, i % 3 ? BONE_D : BONE, 0);
      }
      m.box(0, 0.055, -0.12, 1.0, 0.11, 0.2, shade(BONE_D, 0.6), 0);
    },
    'none',
    false,
    45,
  );
  d.kind('mission_candle', (m) => candle(m, 0, 0, 0), 'none', false, 55);
}

// ====================================================================== the stair

const _p: [number, number, number] = [0, 0, 0];
const _t: [number, number, number] = [0, 0, 0];

/** Is this point of the stair inside one of the two rooms (which have their own dressing)? */
function inRoom(x: number, z: number): boolean {
  for (const id of ['ossuary', 'cistern']) {
    const r = room(id);
    if (Math.hypot((x - r.c[0]) / (r.r[0] + 1.5), (z - r.c[2]) / (r.r[2] + 1.5)) < 1) return true;
  }
  return false;
}

function dressStair(d: Dresser): void {
  const path = stairPath();
  const L = path.length;

  // ---- treads: one every 0.17 m of climb, wherever it climbs
  let lastY = -1e9;
  for (let s = 6; s < L - 2.5; s += 0.1) {
    path.at(s, _p);
    if (_p[1] - lastY < 0.17) continue;
    path.tangent(s, _t);
    if (Math.abs(_t[1]) < 0.06) continue;
    lastY = _p[1];
    d.put('mission_step', _p[0], _p[1], _p[2], Math.atan2(_t[0], _t[2]), 1, 0.86 + 0.24 * hash1(s * 5.3));
  }

  // ---- ribs and torches
  let n = 0;
  for (let s = 9.5; s < L - 16; s += 7.4) {
    path.at(s, _p);
    if (inRoom(_p[0], _p[2])) continue;
    path.tangent(s, _t);
    const yaw = Math.atan2(_t[0], _t[2]);
    const i = n++;
    d.put('mission_arch', _p[0], _p[1], _p[2], yaw, 1, 0.84 + 0.26 * hash1(s * 1.9));
    if (i % 2 === 0) {
      // on the pier at the inside of the turn, facing up the stair
      const side = i % 4 === 0 ? 1 : -1;
      const tl = Math.hypot(_t[0], _t[2]) || 1;
      const nx = (_t[2] / tl) * side;
      const nz = (-_t[0] / tl) * side;
      const tx = _p[0] + nx * 1.7 + (_t[0] / tl) * 0.36;
      const tz = _p[2] + nz * 1.7 + (_t[2] / tl) * 0.36;
      d.put('mission_torch', tx, _p[1] + 2.0, tz, yaw + (side > 0 ? -1 : 1) * 0.5);
      d.lamps.push({ pos: new THREE.Vector3(tx + (_t[0] / tl) * 0.4, _p[1] + 2.45, tz + (_t[2] / tl) * 0.4), color: TORCH, radius: 12.5, flicker: 0.22 });
    }
  }

  // ---- the slit windows: a dressed stone surround and three bars
  for (const w of WINDOWS) {
    if (w.w > 2) continue;
    const dx = w.b[0] - w.a[0];
    const dz = w.b[2] - w.a[2];
    const yaw = Math.atan2(dx, dz);
    d.place(
      w.a[0],
      w.a[2],
      yaw,
      (m) => {
        const z0 = 0.9;
        for (const sx of [-1, 1]) mbox(m, sx * (w.w / 2 + 0.16), 1.2, z0, 0.34, 2.9, 0.5, STONE);
        mbox(m, 0, -0.2, z0, w.w + 0.9, 0.3, 0.7, STONE_L);
        mbox(m, 0, 2.72, z0, w.w + 0.9, 0.36, 0.56, STONE_L);
        for (let i = -1; i <= 1; i++) m.rod([i * 0.42, -0.1, z0], [i * 0.42, 2.6, z0], 0.03, 0.03, 4, IRON, 0.3);
        m.box(0, 1.3, z0, w.w, 0.05, 0.05, IRON, 0.3);
        // a candle left on the sill
        candle(m, 0.5, -0.05, z0 - 0.3, 0.14);
        candle(m, -0.36, -0.05, z0 - 0.26, 0.09, false);
      },
      w.a[1],
    );
    d.solid(w.a[0], w.a[2], yaw, w.a[1], 0, 1.2, 0.9, w.w / 2 + 0.3, 1.6, 0.2);
  }
}

// ====================================================================== the gate hall

function dressGateHall(d: Dresser): void {
  const y = MISSION.gateY;
  // just inside: the flock's welcome
  d.place(
    123.2,
    238,
    -Math.PI / 2,
    (m) => {
      // a holy-water stoup on the north wall, dry, with a rattlesnake skin in it
      m.taper(-1.9, 0, -0.3, 0.5, 0.9, 0.5, 0.6, 0.6, STONE, 0);
      m.taper(-1.9, 0.9, -0.3, 0.3, 0.2, 0.3, 2.3, 2.3, STONE_L, 0);
      // pilgrims' staffs and crutches left against the south wall
      for (let i = 0; i < 6; i++) m.rod([1.75 + 0.05 * (i % 2), 0, -1.2 + i * 0.3], [2.05, 1.5 + 0.3 * hash1(i * 3.1), -1.1 + i * 0.3], 0.022, 0.018, 4, shade(TIMBER, 0.9 + 0.5 * hash1(i)), 0);
      m.box(1.95, 1.28, 0.3, 0.05, 0.05, 0.36, TIMBER, 0);
      // a banner across the way in, hung from the first rib
      banner(m, 0, 3.7, 3.4, 1.3, 2.0);
      for (const sx of [-1, 1]) m.rod([sx * 0.8, 3.7, 3.4], [sx * 1.9, 4.2, 3.4], 0.012, 0.012, 3, 0x9a8a70, 0);
      // candles on the floor either side
      for (let i = 0; i < 9; i++) {
        const sx = i % 2 ? -1 : 1;
        candle(m, sx * (1.5 + 0.35 * hash1(i * 2.2)), 0, 1.2 + i * 0.5, 0.08 + 0.14 * hash1(i * 5.5), i % 4 !== 3);
      }
    },
    y,
  );
  // the padres' door: a wall of dressed stone across the hall, the doorway in it (the leaves are game/mission.ts)
  const DX = 122;
  const DZ = 237.92;
  d.place(
    DX,
    DZ,
    0,
    (m) => {
      for (const s of [-1, 1]) {
        for (let c = 0; c < 9; c++) {
          const off = c % 2 ? 0.22 : 0;
          for (let i = 0; i < 3; i++) mbox(m, 0, -0.2 + c * 0.6, s * (1.6 + i * 0.66 + off), 0.72 - 0.04 * ((c + i) % 2), 0.58, 0.64, shade(STONE, 0.8 + 0.24 * hash1(c * 3.1 + i * 7.7 + s)));
        }
        // jambs
        mbox(m, 0.02, 1.6, s * 1.36, 0.86, 3.3, 0.24, STONE_L);
        mbox(m, 0.02, 0.1, s * 1.4, 0.96, 0.4, 0.36, STONE_D);
      }
      for (let c = 0; c < 4; c++) mbox(m, 0, 3.5 + c * 0.6, 0, 0.7, 0.58, 2.6, shade(STONE, 0.84 + 0.12 * (c % 2)));
      mbox(m, 0.02, 3.32, 0, 0.9, 0.26, 3.1, STONE_L);
      // over the door: a bell cut in the lintel, and the flock's red hand across it
      m.taper(0.37, 3.62, 0, 0.04, 0.5, 0.46, 1, 0.45, BRASS, 0.35);
      m.box(0.37, 3.6, 0, 0.04, 0.07, 0.6, BRASS, 0.35);
      m.box(0.39, 4.5, 0, 0.03, 0.5, 0.42, CLOTH, 0);
      for (let i = 0; i < 4; i++) m.box(0.39, 4.9, -0.16 + i * 0.11, 0.03, 0.34 - 0.06 * Math.abs(i - 1.5), 0.07, CLOTH, 0);
    },
    y,
  );
  for (const s of [-1, 1]) d.solid(DX, DZ, 0, y, 0, 2.4, s * 2.2, 0.36, 2.6, 0.95);
  d.solid(DX, DZ, 0, y, 0, 4.2, 0, 0.36, 0.9, 1.3);
  d.lamps.push({ pos: new THREE.Vector3(124.2, y + 1.6, 238), color: TORCH, radius: 10, flicker: 0.25 });
  d.put('mission_torch', 122.5, y + 2.1, 236.3, Math.PI / 2);
  d.put('mission_torch', 122.5, y + 2.1, 239.55, Math.PI / 2);
}

// ====================================================================== the Ossuary

function dressOssuary(d: Dresser): void {
  const r = room('ossuary');
  const y = r.floorY;
  const cz = r.c[2];

  // ---- the loggia: three arches built across the cave mouth, a balustrade between the piers
  const AX = 67.5;
  const SPAN = 6.3;
  const PIER = 1.15;
  d.place(
    AX,
    cz,
    0,
    (m) => {
      const clear = SPAN - PIER;
      const R = clear / 2;
      const SPRING = 2.7;
      for (let i = 0; i < 4; i++) {
        const z = (i - 1.5) * SPAN;
        mbox(m, 0, SPRING / 2 - 0.3, z, 1.0, SPRING + 0.6, PIER, shade(ADOBE, 0.96 + 0.08 * (i % 2)));
        mbox(m, 0, 0.12, z, 1.2, 0.5, PIER + 0.2, STONE_D);
        mbox(m, 0, SPRING + 0.08, z, 1.16, 0.2, PIER + 0.16, STONE_L);
      }
      for (let k = 0; k < 3; k++) {
        const z = (k - 1) * SPAN;
        const N = 11;
        for (let i = 0; i < N; i++) {
          const a = ((i + 0.5) / N) * Math.PI;
          m.push().translate(0, SPRING + 0.18 + Math.sin(a) * (R + 0.22), z + Math.cos(a) * (R + 0.22)).rotate(a - Math.PI / 2, 0, 0);
          mbox(m, 0, 0, 0, 0.96, 0.5, 0.78, shade(i === 5 ? STONE_L : ADOBE, 0.88 + 0.2 * hash1(i * 3.3 + k)));
          m.pop();
        }
        // the balustrade: a rail on stubby balusters, two of them kicked out
        mbox(m, 0, 1.02, z, 0.5, 0.16, clear, STONE_L);
        mbox(m, 0, 0.1, z, 0.56, 0.2, clear, STONE_D);
        for (let i = 0; i < 9; i++) {
          if ((k === 0 && i === 6) || (k === 2 && (i === 2 || i === 3))) continue;
          m.taper(0, 0.2, z - clear / 2 + (i + 0.5) * (clear / 9), 0.2, 0.74, 0.2, 0.62, 0.62, shade(STONE, 0.9 + 0.2 * hash1(i * 9 + k)), 0);
        }
      }
      // the wall over the arches, broken at the south end
      mbox(m, 0, SPRING + R + 1.25, -1.0, 0.94, 1.3, 3 * SPAN - 2.2, shade(ADOBE, 0.92));
      mbox(m, 0, SPRING + R + 0.8, 1.5 * SPAN - 1.6, 0.94, 0.5, 1.6, shade(ADOBE, 0.85));
      mbox(m, 0, SPRING + R + 1.98, -1.4, 1.08, 0.16, 3 * SPAN - 3.4, STONE_L);
    },
    y,
  );
  for (let k = 0; k < 3; k++) d.solid(AX, cz, 0, y, 0, 0.6, (k - 1) * SPAN, 0.3, 0.6, (SPAN - PIER) / 2);
  for (let i = 0; i < 4; i++) d.solid(AX, cz, 0, y, 0, 1.6, (i - 1.5) * SPAN, 0.5, 1.9, PIER / 2);

  // ---- the wall of the dead along the east side: courses of skulls and thigh-bones, a padre in his niche
  const WX = 78.5;
  const Z0 = cz - 6.6;
  const Z1 = cz + 6.6;
  d.place(
    WX,
    cz,
    -Math.PI / 2, // local +z = west, into the room; local x runs north
    (m) => {
      const len = Z1 - Z0;
      mbox(m, 0, 0.22, -0.3, len + 0.6, 0.44, 0.9, STONE_D);
      mbox(m, 0, 1.6, -0.62, len + 0.4, 2.9, 0.5, shade(STONE_D, 0.7));
      mbox(m, 0, 3.14, -0.34, len + 0.7, 0.2, 0.96, STONE_L);
      // the niche: an arch of bone round a seated padre
      m.box(0, 1.5, -0.2, 1.7, 2.2, 0.5, 0x1a1412, 0);
      for (let i = 0; i < 9; i++) {
        const a = (i / 8) * Math.PI;
        skull(m, Math.cos(a) * 0.98, 1.75 + Math.sin(a) * 0.95, 0.12, 1.05);
      }
      // the padre: a brown habit gone to rags, the hood up, a hand bell in his lap
      m.taper(0, 0.44, 0.02, 0.72, 0.7, 0.6, 0.7, 0.7, 0x4a3628, 0);
      m.taper(0, 1.14, -0.02, 0.56, 0.62, 0.42, 0.72, 0.8, 0x54402e, 0);
      m.blob(0, 1.93, 0.0, 0.2, 0.22, 0.2, 5, 3, 0x4a3628, 0);
      skull(m, 0, 1.78, 0.08, 1.15);
      m.taper(0.02, 1.02, 0.34, 0.16, 0.18, 0.16, 0.4, 0.4, BRASS, 0.4);
      m.blob(0.02, 1.0, 0.34, 0.03, 0.03, 0.03, 4, 2, [2.6, 1.9, 0.6], 0);
      for (let i = 0; i < 7; i++) candle(m, -0.75 + i * 0.25, 0.44, 0.34 + 0.05 * (i % 2), 0.07 + 0.16 * hash1(i * 4.4));
    },
    y,
  );
  // skull courses and bone courses, instanced
  for (let row = 0; row < 9; row++) {
    const ry = y + 0.46 + row * 0.29;
    const isSkull = row % 3 !== 2;
    for (let z = Z0 + 0.2; z < Z1 - 0.1; z += isSkull ? 0.235 : 1.0) {
      if (Math.abs(z - cz) < 1.0 && row < 8) continue; // the niche
      if (isSkull) d.put('mission_skull', WX - 0.12 - 0.03 * hash1(z * 7 + row), ry, z + 0.05 * (row % 2), -Math.PI / 2 + (hash1(z * 3.1 + row) - 0.5) * 0.3, 1.02 + 0.12 * hash1(z + row * 3), 0.82 + 0.24 * hash1(z * 2.3 + row));
      else if (z + 1 < Z1) d.put('mission_bones', WX - 0.1, ry + 0.06, z + 0.5, -Math.PI / 2, 1, 0.8 + 0.25 * hash1(z + row));
    }
  }
  d.solid(WX, cz, 0, y, -0.1, 1.6, 0, 0.55, 1.6, (Z1 - Z0) / 2 + 0.3);
  d.lamps.push({ pos: new THREE.Vector3(WX - 1.4, y + 1.2, cz), color: 0xffb060, radius: 9, flicker: 0.2 });

  // ---- the corona: an iron wheel of candles on three chains
  const HX = 73.6;
  d.place(
    HX,
    cz,
    0,
    (m) => {
      const H = 4.4;
      const N = 14;
      for (let i = 0; i < N; i++) {
        const a0 = (i / N) * Math.PI * 2;
        const a1 = ((i + 1) / N) * Math.PI * 2;
        m.rod([Math.cos(a0) * 1.5, H, Math.sin(a0) * 1.5], [Math.cos(a1) * 1.5, H, Math.sin(a1) * 1.5], 0.035, 0.035, 4, IRON, 0.3);
        if (i % 7 !== 3) candle(m, Math.cos(a0) * 1.5, H + 0.03, Math.sin(a0) * 1.5, 0.12 + 0.1 * hash1(i * 3.3));
      }
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.4;
        m.rod([Math.cos(a) * 1.5, H, Math.sin(a) * 1.5], [0, H + 2.6, 0], 0.014, 0.014, 3, IRON, 0.3);
        m.rod([Math.cos(a) * 1.5, H, Math.sin(a) * 1.5], [0, H, 0], 0.02, 0.02, 3, IRON, 0.3);
      }
      m.rod([0, H + 2.6, 0], [0, H + 5.2, 0], 0.016, 0.016, 3, IRON, 0.3);
    },
    y,
  );
  d.lamps.push({ pos: new THREE.Vector3(HX, y + 4.2, cz), color: 0xffb060, radius: 17, flicker: 0.12 });

  // ---- what the flock left: pews dragged into a barricade, a brazier, their banners between the arches
  d.place(
    75.2,
    cz + 4.6,
    0.35,
    (m) => {
      for (let i = 0; i < 2; i++) {
        m.push().translate(i * 0.5, 0, i * 1.25).rotate(0, 0.12 * i, i ? 1.2 : 0);
        m.box(0, 0.42, 0, 2.6, 0.07, 0.42, TIMBER, 0);
        m.box(0, 0.78, -0.2, 2.6, 0.72, 0.06, shade(TIMBER, 0.85), 0);
        for (const sx of [-1.2, 1.2]) m.box(sx, 0.36, 0, 0.07, 0.72, 0.46, shade(TIMBER, 0.75), 0);
        m.pop();
      }
    },
    y,
  );
  d.solid(75.2, cz + 4.6, 0.35, y, 0, 0.45, 0, 1.3, 0.45, 0.3);
  d.place(
    76.4,
    cz - 4.9,
    0,
    (m) => {
      m.taper(0, 0.5, 0, 0.5, 0.3, 0.5, 1.6, 1.6, IRON, 0.3);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        m.rod([Math.cos(a) * 0.36, 0, Math.sin(a) * 0.36], [Math.cos(a) * 0.2, 0.55, Math.sin(a) * 0.2], 0.025, 0.025, 4, IRON, 0.3);
      }
      m.blob(0, 0.86, 0, 0.26, 0.1, 0.26, 6, 2, EMBER, 0);
      m.blob(0.04, 1.02, 0, 0.13, 0.2, 0.13, 5, 3, FLAME, 0);
    },
    y,
  );
  d.post(76.4, y, cz - 4.9, 0.4, 0.9);
  d.lamps.push({ pos: new THREE.Vector3(76.4, y + 1.3, cz - 4.9), color: TORCH, radius: 11, flicker: 0.3 });
  d.place(AX + 0.62, cz, Math.PI / 2, (m) => {
    banner(m, -SPAN / 2, 4.5, 0, 0.9, 2.3);
    banner(m, SPAN / 2, 4.5, 0, 0.9, 2.0);
  }, y);
  // candles on the floor along the bone wall and at the piers
  for (let i = 0; i < 46; i++) {
    const z = Z0 + 0.3 + hash1(i * 3.7) * (Z1 - Z0 - 0.6);
    if (Math.abs(z - cz) < 1.1) continue;
    d.put('mission_candle', WX - 0.75 - 0.5 * hash1(i * 9.1), y, z, 0, 0.7 + 0.9 * hash1(i * 2.9));
  }
  for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) d.put('mission_candle', AX + 0.75 + 0.2 * hash1(i * 5 + k), y, cz + (i - 1.5) * SPAN + (k - 1.5) * 0.22, 0, 0.8 + 0.8 * hash1(i * 7.7 + k));
}

// ====================================================================== the Cistern

function dressCistern(d: Dresser): void {
  const r = room('cistern');
  const y = r.floorY;
  const px = OCULUS.x;
  const pz = OCULUS.z;
  d.place(
    px,
    pz,
    0,
    (m) => {
      // the basin: a ring of dressed stone, green water, something pale under it
      const N = 14;
      const R = 2.5;
      for (let i = 0; i < N; i++) {
        const a = ((i + 0.5) / N) * Math.PI * 2;
        m.push().translate(Math.cos(a) * R, 0, Math.sin(a) * R).rotate(0, -a, 0);
        mbox(m, 0, 0.28, 0, 0.5, 0.56, (2 * Math.PI * R) / N + 0.04, shade(STONE, 0.88 + 0.22 * hash1(i * 3.9)));
        mbox(m, 0, 0.6, 0, 0.6, 0.1, (2 * Math.PI * R) / N + 0.06, STONE_L);
        m.pop();
      }
      m.cyl(0, 0.3, 0.4, 0, R - 0.2, R - 0.2, 14, [0.05, 0.22, 0.17], 0.9);
      // where the daylight from the well lands on it
      m.cyl(0, 0.4, 0.41, 0, 0.9, 0.9, 10, [0.5, 1.5, 1.1], 0);
      m.cyl(0.2, 0.41, 0.415, -0.1, 0.4, 0.4, 8, [1.4, 2.6, 2.0], 0);
      // the well rope and its bucket, hanging from the light
      m.rod([0.3, 0.8, 0.2], [0.3, 6.2, 0.2], 0.014, 0.014, 3, 0x9a8a70, 0);
      m.taper(0.3, 0.55, 0.2, 0.24, 0.26, 0.24, 1.2, 1.2, TIMBER, 0);
      // two columns the padres left to hold the roof
      for (const sx of [-1, 1]) {
        m.cyl(sx * 4.5, 0, 0.4, -1.9, 0.5, 0.46, 8, STONE_D, 0);
        m.cyl(sx * 4.5, 0.4, 5.2, -1.9, 0.34, 0.3, 8, shade(STONE, 0.9), 0);
        m.cyl(sx * 4.5, 5.2, 5.6, -1.9, 0.4, 0.56, 8, STONE_L, 0);
      }
      // the flock sleeps here: bedrolls, a cook pot, their sacks
      for (let i = 0; i < 4; i++) {
        m.push().translate(-4.6 + i * 1.05, 0, -4.0 - 0.3 * (i % 2)).rotate(0, 0.2 * (i % 2 ? 1 : -1), 0);
        m.box(0, 0.05, 0, 0.7, 0.1, 1.8, shade(i % 2 ? 0x6a5a48 : CLOTH, 0.9), 0);
        m.blob(0, 0.14, -0.72, 0.24, 0.1, 0.14, 5, 2, 0x8a7a64, 0);
        m.pop();
      }
      for (let i = 0; i < 3; i++) m.blob(4.2 + 0.5 * i, 0.26, -4.3 + 0.3 * (i % 2), 0.3, 0.28, 0.28, 5, 3, shade(0x8a7458, 0.85 + 0.2 * i), 0);
      banner(m, 0, 4.6, -4.9, 1.2, 2.6);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        candle(m, Math.cos(a) * (R + 0.02), 0.65, Math.sin(a) * (R + 0.02), 0.06 + 0.13 * hash1(i * 6.1), i % 5 !== 2);
      }
    },
    y,
  );
  d.post(px, y, pz, 2.75, 0.62);
  for (const sx of [-1, 1]) d.post(px + sx * 4.5, y, pz - 1.9, 0.45, 5);
  // daylight down the well, and its green bounce off the water
  d.lamps.push({ pos: new THREE.Vector3(px, y + 3.2, pz), color: 0xcfe8d8, radius: 15, flicker: 0 });
  d.lamps.push({ pos: new THREE.Vector3(px, y + 0.9, pz), color: 0x6fe0b8, radius: 9, flicker: 0.05 });
  d.lamps.push({ pos: new THREE.Vector3(px + 4.4, y + 1.6, pz + 5.4), color: TORCH, radius: 10, flicker: 0.25 });
  d.put('mission_torch', px + 4.6, y + 1.9, pz + 6.4, Math.PI);
}

export function buildMission(d: Dresser, keep: KeepOut[]): void {
  kinds(d);
  dressStair(d);
  dressGateHall(d);
  dressOssuary(d);
  dressCistern(d);
  buildMissionTop(d, keep);
}
