// The zone's cliffs and scree (the graphics bible 5.13; docs/REMASTER-ZONE.md, thing 5): the faces over 52 degrees
// are walls of bedded stone built in Blender by script (tools/rocks/blender/rocks.py, three walls 8 m across and 8 m
// up), laid on the face so they cover the heightfield's sheet: beds that stand out and step back, blocks split by
// joints, ledges with moss (the rock paint's, on whatever faces the sky) and tufts of grass. Below the rock, on the
// slopes the ground paints as scree, lie patches of loose stones (two patches, 4 m across).
// One material for all the stone (src/world/rocks.ts), so a wall, a boulder and the rock ground are one stone, and
// under the Veil the wall is dark and wet.
//
// What it costs: each kind is drawn whole from its far build (140 triangles a wall, 120 a patch, one draw a kind;
// the phone draws no far scree); the walls and patches near the eye leave it and stand in the middle build (and on
// the desktop, nearest of all, the full build from rocks-near.bin, which the phone never fetches). Only the near
// ones cast shadows. (Far walls in nine meshes over the zone, to leave those behind the eye undrawn, cost more draws
// and no fewer triangles: tried and dropped.)

import { travel } from '../../travel.ts';
import * as THREE from 'three';
import type { Engine } from '../../cuts/types.ts';
import { hash2 } from '../core/math.ts';
import { G, GLSL_COMMON, GLSL_LIGHT, GLSL_SHADOW, globalUniforms } from '../gfx/globals.ts';
import { CELL, GRID_MIN, GRID_N, MOUNDS, WATER_Y, getPoi, newSurface } from './layout.ts';
import type { Zone } from './layout.ts';
import { MASK_N } from './terrain.ts';
import { ROCK_NAMES, loadRockFile, rockKit, rockMarks, rockMaterial, setWetFall } from './rocks.ts';
import type { RockLevel } from './rocks.ts';
import { SNOW_CRAG, snowBase } from '../game/data/climbs.ts';

/** Two walls for the cliffs' faces and two outcrops for the steep hills (tools/rocks/blender/rocks.py CROPS). */
export const CLIFF_NAMES = ['cliff-a', 'cliff-b', 'cliff-c', 'cliff-d'] as const;
export const SCREE_NAMES = ['scree-a', 'scree-b'] as const;

/** A wall's or a patch's place: its matrix (the wall's x along the face, y up it, z out of it). */
export interface CliffPlace {
  kind: number;
  m: THREE.Matrix4;
  x: number;
  z: number;
}

/** A wall is 8 m across and 8 m up at scale 1. */
const WALL = 8;
/** The faces the walls cover: a rise of 1.3 m a metre (52 degrees) and steeper; under that the outcrops (rocks.ts). */
const STEEP = 1.3;
/** And only where the steep band rises this far (m): a real cliff, not a bank on a hill. */
const CLIFF_RISE = 18;
/** A bank on a hill: a steep band at least this high (m) takes small outcrops. */
const BANK_RISE = 7;
/**
 * The rock's joints (the walls' second pass): a wall's face stands on one of twelve bearings and at one of three
 * leans, the same over the whole massif, as jointed rock parts along a few sets of planes. Each wall on its own
 * ground's bearing and pitch (the first build) set neighbours at any angle to one another, and on a bluff whole
 * blocks jutted out of the face.
 */
const JOINT_STEP = Math.PI / 6;
const JOINT_OFF = 0.19;
/**
 * How far the ground at a wall's end may lie below the wall's middle, m at scale 1: the wall goes 4 m down from its
 * middle, so past this its foot at that end has under a metre in the ground.
 */
const HANG = 3.1;
/** A hill's outcrop and not a cliff's wall: where the ground rises under this (m a metre, 60 degrees) in a steep band lower than this (m). */
const CROP_RISE = 1.75;
const CROP_BAND = 34;
/** The two leans back from plumb, rad: on ground over 63 degrees, and under it. */
const LEANS = [0.05, 0.14];
/** The beds each kind of wall was built with (tools/rocks/blender/rocks.py CLIFFS: a bed's rise a metre along it). */
const KIND_DIP = [0.05, -0.07, 0, 0.04];
/** The beds' dip over the land, rad: one slow fold, so the walls of a bluff are bedded alike whatever their kind. */
export function bedDip(x: number, z: number): number {
  return 0.05 * Math.sin(x * 0.011 + 1.3) * Math.cos(z * 0.009 - 0.4) + 0.02;
}
const turnTo = (a: number, b: number): number => Math.atan2(Math.sin(a - b), Math.cos(a - b));
/** A standing wall as the next ones read it: its place, the gap it keeps, its bearing and its lean. */
type Stood = [number, number, number, number, number, number];

/**
 * Where the walls stand: on every face over 52 degrees, a wall every five or six metres over its surface (spaced in
 * three dimensions, so a face that stands near upright gets as many as one that leans), each near plumb on a joint's
 * bearing, so its top stands out of the hill over the one above's foot: the face steps in level benches. Off the
 * roads, the tracks, the water, the cave behind the Veil and the Veil's own falling sheet (`fall`).
 */
export function cliffPlaces(zone: Zone, keepOut: (x: number, z: number) => boolean, fall?: Fall): CliffPlace[] {
  const lim = 300;
  const st = 1.25;
  const n = Math.round((2 * lim) / st);
  const grad = (x: number, z: number): [number, number] => [(zone.heightAt(x + 1, z) - zone.heightAt(x - 1, z)) / 2, (zone.heightAt(x, z + 1) - zone.heightAt(x, z - 1)) / 2];
  // (first on a grid twice as coarse, a looser test: the fine grid is read only near ground that is steep at all;
  // the phone's loading is four times slower than this machine's)
  const nc = n / 2;
  const rough = new Uint8Array(nc * nc);
  for (let j = 0; j < nc; j++) {
    for (let i = 0; i < nc; i++) {
      const [gx, gz] = grad(-lim + (i * 2 + 0.5) * st, -lim + (j * 2 + 0.5) * st);
      if (gx * gx + gz * gz >= STEEP * STEEP * 0.45) for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) if (i + di >= 0 && i + di < nc && j + dj >= 0 && j + dj < nc) rough[(j + dj) * nc + i + di] = 1;
    }
  }
  const cells: Array<[number, number, number, number, number]> = [];
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      if (!rough[(j >> 1) * nc + (i >> 1)]) continue;
      const x = -lim + i * st;
      const z = -lim + j * st;
      const [gx, gz] = grad(x, z);
      if (gx * gx + gz * gz < STEEP * STEEP) continue;
      cells.push([x, z, gx, gz, hash2(Math.round(x / st), Math.round(z / st), 401)]);
    }
  }
  // in a fixed order that is not the grid's
  cells.sort((a, b) => a[4] - b[4]);
  // travel: the face where the mountains end inside the square is so steep that one of these cells spans 10 m of its height, and half of it stayed
  // bare. So it is read again more finely, after all the others: they stand where they stood
  if (travel.on) for (const [x, z, gx, gz, own] of [...cells]) {
    if (gx * gx + gz * gz < 7 || Math.max(Math.abs(x), Math.abs(z)) < 195 || Math.max(Math.abs(x), Math.abs(z)) > 250) continue;
    for (let k = 0; k < 9; k++) cells.push([x + ((k % 3) - 1) * 0.42, z + (Math.floor(k / 3) - 1) * 0.42, gx, gz, own]);
  }
  const grid = new Map<number, Stood[]>();
  const key = (x: number, y: number, z: number): number => ((Math.floor(x / 8) + 64) * 128 + Math.floor(y / 8) + 64) * 128 + Math.floor(z / 8) + 64;
  const out: CliffPlace[] = [];
  const f = new THREE.Vector3();
  const a = new THREE.Vector3();
  const u = new THREE.Vector3();
  const o = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const h = new THREE.Vector3();
  for (const [x, z, gx, gz] of cells) {
    const ix = Math.round(x / st);
    const iz = Math.round(z / st);
    const y = zone.heightAt(x, z);
    if (y < WATER_Y + 1.5 || zone.waterDepthAt(x, z) > 0) continue;
    // a burial mound is heaped earth and no rock stands out of it: one outcrop stood sunk 4.6 m in the Golden Mound's
    // west flank, over the Mound Path's cut, and what showed of it was a few dark slabs in the air over the grass
    if (MOUNDS.some((m) => Math.hypot(x - m.x, z - m.z) < m.r * 1.1)) continue;
    let s = 1.0 + hash2(ix, iz, 402) * 0.35;
    const gap = 5.0 * s;
    let near = false;
    // (and the nearest wall already standing within 12 m: this one stands as it does, where it nearly can)
    let by: Stood | null = null;
    let byD = 12;
    for (let dx = -1; dx <= 1 && !near; dx++) {
      for (let dy = -1; dy <= 1 && !near; dy++) {
        for (let dz = -1; dz <= 1 && !near; dz++) {
          for (const p of grid.get(key(x + dx * 8, y + dy * 8, z + dz * 8)) ?? []) {
            const d = Math.hypot(p[0] - x, p[1] - y, p[2] - z);
            if (d < Math.min(gap, p[3])) {
              near = true;
              break;
            }
            if (d < byD) {
              byD = d;
              by = p;
            }
          }
        }
      }
    }
    if (near) continue;
    // only a real cliff: the steep band it stands in rises 18 m or more (a bank of 10 to 15 m on a meadow's hill is
    // left to the outcrops: a wall there read as a dry-stone wall)
    // (3b: but a bank of 7 m or more is rock all the same, and the ground paints it so: bare, it was a flat grey
    // stain on the hill. It takes the outcrops at two thirds of their size, each a bedded lump 5 or 6 m across that
    // stands a man's height out of the slope, with the bank's own ground between them)
    const band = steepBand(zone, x, z);
    if (band < BANK_RISE) continue;
    if (band < CLIFF_RISE) s *= 0.84;
    // the face: out of the hill, on the joint bearing nearest the fall of the ground over the wall's own width (not
    // of the metre under its middle), and near plumb, so every wall's beds lie level and every ledge is a level
    // bench (leant three quarters of the way to the ground's pitch, as the first build was, a wall's top tipped the
    // way it faced, and no two tops lay alike); and as its nearest neighbour stands, where that is within three
    // quarters of a step of its own ground
    let bx = (zone.heightAt(x + 4, z) - zone.heightAt(x - 4, z)) / 8;
    let bz = (zone.heightAt(x, z + 4) - zone.heightAt(x, z - 4)) / 8;
    if (bx * gx + bz * gz < 0.5 * Math.hypot(bx, bz) * Math.hypot(gx, gz)) {
      bx = gx;
      bz = gz;
    }
    const yaw0 = Math.atan2(-bx, -bz);
    const rise = Math.max(Math.hypot(bx, bz), Math.hypot(gx, gz) * 0.8);
    let yaw = Math.round((yaw0 - JOINT_OFF) / JOINT_STEP) * JOINT_STEP + JOINT_OFF;
    let lean = rise >= 2 ? LEANS[0] : LEANS[1];
    const stood = by as Stood | null;
    if (stood && Math.abs(turnTo(stood[4], yaw0)) < JOINT_STEP * 0.75) yaw = stood[4];
    if (stood && rise > 1.6 && rise < 2.5) lean = stood[5];
    // (3b) the piece: on a steep hill, a low band of ground under 60 degrees with grass round it, one of the two
    // outcrops (their ends and tops turn back into the slope, so each swells out of the hill; a wall there stood off
    // the grass as a box, and a hill of them was a stair of cubes); on a cliff's face one of the two walls, which
    // overlap and keep the face covered
    const kind = (band < CLIFF_RISE || (rise < CROP_RISE && band < CROP_BAND) ? 2 : 0) + (hash2(ix, iz, 405) < 0.5 ? 0 : 1);
    const stand = travel.on && gx * gx + gz * gz > 7 && Math.max(Math.abs(x), Math.abs(z)) > 195 ? 1 : 0;   // travel: further out of the new face, or its folds swallow them
    const back0 = Math.min(2.4, Math.max(0, (WALL * 0.5) / rise - WALL * 0.5 * Math.tan(lean) - 1.5));
    const deep = s * (0.85 + hash2(ix, iz, 404) * 0.3);
    const m = new THREE.Matrix4();
    // (laid on a bearing, `more` metres further into the hill; says how far over the ground its further-out end
    // hangs, m)
    const lay = (bearing: number, more: number): number => {
      const out = (0.6 + stand - back0 - more) * s;
      h.set(Math.sin(bearing), 0, Math.cos(bearing));
      f.set(h.x * Math.cos(lean), Math.sin(lean), h.z * Math.cos(lean));
      a.set(-h.z, 0, h.x);
      // the beds dip as the land's beds do there, whatever dip the wall's kind was built with
      a.applyAxisAngle(f, bedDip(x, z) - Math.atan(KIND_DIP[kind]));
      u.crossVectors(f, a);
      if (u.y < 0) {
        a.negate();
        u.negate();
      }
      // its middle on the face, standing a little out of it (the heightfield is its back, in the hill); on ground
      // that falls away behind its top faster than it leans, set back into the hill until its top's back is in the
      // ground: its foot goes under and its upper part stands as a step of the face
      o.set(x, y, z).addScaledVector(u, -WALL * 0.5 * s).addScaledVector(f, out);
      // and no wall stands over the brink it is under: its top comes down to the ground behind it
      const over = o.y + u.y * WALL * s - zone.heightAt(x + u.x * WALL * 0.5 * s - h.x * 2.2 * s, z + u.z * WALL * 0.5 * s - h.z * 2.2 * s) - 0.5;
      if (over > 0) o.y -= Math.min(over, WALL * 0.45 * s);
      // travel: where the mountains end inside the square, the crest is narrow, and from the valley a wall that stands over it shows its hollow
      // back. So where the land falls away again behind a wall, its top comes down under the crest. On the face itself the land behind only climbs
      if (travel.on && Math.max(Math.abs(x), Math.abs(z)) > 195 && h.x * x + h.z * z > 0) {
        const top = o.y + u.y * WALL * s, tx = o.x + u.x * WALL * s, tz = o.z + u.z * WALL * s, behind = (d: number): number => zone.heightAt(tx - h.x * d * s, tz - h.z * d * s);
        const crest = Math.max(behind(1), behind(2.5), behind(4), behind(6));
        if (Math.min(behind(9), behind(13)) < crest - 1 && top > crest - 0.4) o.y -= top - crest + 0.4;
      }
      m.makeBasis(a, u, f);
      q.setFromRotationMatrix(m);
      m.compose(o, q, new THREE.Vector3(s, s, deep));
      let hang = 0;
      for (const end of [-1, 1]) hang = Math.max(hang, y + a.y * end * 3.6 * s - zone.heightAt(x + a.x * end * 3.6 * s + f.x * out, z + a.z * end * 3.6 * s + f.z * out));
      return hang;
    };
    // (a wall turned to a joint's bearing whose end would hang out over the drop, a slab in the air, or stand in the
    // Veil's falling water, lies along its own ground instead; and one that still stands in the water goes back
    // into the face behind it)
    let hang = lay(yaw, 0);
    if ((hang > 4.5 || (fall && inSheet(m, fall))) && yaw !== yaw0) {
      yaw = yaw0;
      hang = lay(yaw, 0);
    }
    // (3b: and one whose end still stands clear of its ground, its underside in the air, goes back into the hill
    // until that end is in the ground, or is not built: on a hill of grass such a wall stood off the slope as a box)
    let sunk = 0;
    while (hang > HANG * s && sunk < 2.4) {
      sunk += 0.8;
      hang = lay(yaw, sunk);
    }
    if (hang > (HANG + 0.6) * s) continue;
    if (fall) for (let more = 0.8; more < 2.5 && inSheet(m, fall); more += 0.8) lay(yaw, sunk + more);
    if (!wallClear(zone, m, keepOut)) continue;
    out.push({ kind, m, x, z });
    const kk = key(x, y, z);
    const list = grid.get(kk) ?? [];
    list.push([x, y, z, gap, yaw, lean]);
    grid.set(kk, list);
  }
  return out;
}

/** The Veil's lip and foot (src/world/water.ts). */
export interface Fall { top: THREE.Vector3; foot: THREE.Vector3 }

/**
 * Whether a wall's front stands out through the Veil's falling water: the sheet leaves the lip level and falls as a
 * thrown thing does to its foot, 1.4 m either side of its middle at the lip and 3.7 m at the foot (water.ts).
 */
export function inSheet(m: THREE.Matrix4, fall: Fall): boolean {
  const dx = fall.foot.x - fall.top.x;
  const dz = fall.foot.z - fall.top.z;
  const land = Math.hypot(dx, dz) || 1;
  const arc = Math.max(0.05, (fall.top.y - fall.foot.y) / (land * land));
  const v = new THREE.Vector3();
  for (let tx = -4; tx <= 4; tx++) {
    for (let ty = 0; ty <= 8; ty++) {
      v.set(tx, ty, 0.9).applyMatrix4(m);
      // (under the lip the water lies on the face itself: a wall there is the rock it runs down)
      if (v.y > fall.top.y - 1.5 || v.y < fall.foot.y) continue;
      const along = ((v.x - fall.top.x) * dx + (v.z - fall.top.z) * dz) / land;
      const across = ((v.x - fall.top.x) * dz - (v.z - fall.top.z) * dx) / land;
      if (Math.abs(across) > 1.9 + 2.3 * Math.min(1, Math.max(0, along / land)) ** 1.5) continue;
      if (along > Math.sqrt(Math.max(0, fall.top.y - v.y) / arc) + 0.3) return true;
    }
  }
  return false;
}

/** The height of the steep band through a place: up and down its fall line while the ground is over 45 degrees. */
export function steepBand(zone: Zone, x0: number, z0: number): number {
  let hi = zone.heightAt(x0, z0);
  let lo = hi;
  for (const sgn of [1, -1]) {
    let x = x0;
    let z = z0;
    for (let k = 0; k < 50; k++) {
      const gx = (zone.heightAt(x + 1, z) - zone.heightAt(x - 1, z)) / 2;
      const gz = (zone.heightAt(x, z + 1) - zone.heightAt(x, z - 1)) / 2;
      const g = Math.hypot(gx, gz);
      if (g < 1) break;
      x += (gx / g) * sgn * 1.25;
      z += (gz / g) * sgn * 1.25;
      const h = zone.heightAt(x, z);
      hi = Math.max(hi, h);
      lo = Math.min(lo, h);
    }
  }
  return hi - lo;
}

/**
 * The ways stay open: where a wall's front (half a metre out of its plane, in its own frame) comes down onto ground
 * you can walk (under 40 degrees), it must not stand on a road, a track, a place people stand, or in the cave
 * behind the Veil. Up the face it may hang over them.
 */
export function wallClear(zone: Zone, m: THREE.Matrix4, keepOut: (x: number, z: number) => boolean): boolean {
  const cave = getPoi('veil_cave');
  const caveY = zone.heightAt(cave.x, cave.z);
  const v = new THREE.Vector3();
  for (const tx of [-4, -2, 0, 2, 4]) {
    for (const ty of [0, 1.2, 2.4, 3.6, 5.6, 8]) {
      v.set(tx, ty, 0.5).applyMatrix4(m);
      if (Math.hypot(v.x - cave.x, v.z - cave.z) < cave.r + 0.5 && v.y < caveY + 3) return false;
      if (v.y > zone.heightAt(v.x, v.z) + 2.5) continue;
      const sx = (zone.heightAt(v.x + 1, v.z) - zone.heightAt(v.x - 1, v.z)) / 2;
      const sz = (zone.heightAt(v.x, v.z + 1) - zone.heightAt(v.x, v.z - 1)) / 2;
      if (sx * sx + sz * sz < 0.7 && keepOut(v.x, v.z)) return false;
    }
  }
  return true;
}

/** The wall's own box (local metres): across, up, and from its back in the hill to its front. */
const WALL_BOX = { x: 4, y0: -0.4, y1: 8.2, z0: -2.6, z1: 0.6 };

/**
 * The blocks fallen off the walls (cliffs, pass 6): two to five from every wall over 4 m, each 0.85 to 2.1 m across,
 * lying 0.5 to 2.6 m out from its foot or, where the ground there is too steep to hold one, as far out and down as
 * the first ground that can (within 9 m), sunk a quarter into it; never on a way or in the water, and never inside
 * another wall. Each is the 'block' rock's transform (its base flat at -0.35).
 */
export function talusPlaces(zone: Zone, keepOut: (x: number, z: number) => boolean, walls: CliffPlace[]): THREE.Matrix4[] {
  const out: THREE.Matrix4[] = [];
  // the walls by 12 m cells, each with its inverse, to test a block against the walls round it
  const cell = 12;
  const near = new Map<string, number[]>();
  const inv = walls.map((w) => new THREE.Matrix4().copy(w.m).invert());
  walls.forEach((w, i) => {
    const k = `${Math.floor(w.x / cell)},${Math.floor(w.z / cell)}`;
    const list = near.get(k) ?? [];
    list.push(i);
    near.set(k, list);
  });
  const inWall = (p: THREE.Vector3, r: number): boolean => {
    const cx = Math.floor(p.x / cell), cz = Math.floor(p.z / cell);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        for (const i of near.get(`${cx + dx},${cz + dz}`) ?? []) {
          _t.copy(p).applyMatrix4(inv[i]);
          const s = walls[i].m.elements[5] ** 2 + walls[i].m.elements[4] ** 2 + walls[i].m.elements[6] ** 2;
          const rl = r / Math.sqrt(s);
          if (Math.abs(_t.x) < WALL_BOX.x + rl && _t.y > WALL_BOX.y0 - rl && _t.y < WALL_BOX.y1 + rl && _t.z > WALL_BOX.z0 - rl && _t.z < WALL_BOX.z1 + rl) return true;
        }
      }
    }
    return false;
  };
  const foot = new THREE.Vector3();
  const spot = new THREE.Vector3();
  const f = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const tilt = new THREE.Quaternion();
  const ax = new THREE.Vector3();
  walls.forEach((w, i) => {
    const e = w.m.elements;
    const s = Math.hypot(e[4], e[5], e[6]);
    if (WALL * s < 4) return;
    // out of the face, level
    f.set(e[8], 0, e[10]).normalize();
    const n = 2 + Math.floor(hash2(w.x * 7.1, w.z * 3.3, 610) * 4);
    for (let k = 0; k < n; k++) {
      const h = (j: number): number => hash2(w.x * 3.7 + k * 1.31, w.z * 5.3 - k * 0.77, 611 + j);
      foot.set((h(0) - 0.5) * 6.4, 0.2, WALL_BOX.z1).applyMatrix4(w.m);
      // its scale (the 'block' is 1.9 m across and 1.25 m high at scale 1, its base flat at -0.35) and width, m: a
      // block under 0.6 m standing out of the ground is lost in the grass
      const sc = 0.45 + 0.65 * h(1) ** 1.5;
      const wd = sc * 1.9;
      // it goes out from the face and down until the ground can hold it: at the foot where the wall stands on a bench
      // or the floor, further down where it stands high on a steep face (walls stand stacked up a face, and a block
      // does not rest on a slope over 35 degrees), never more than 9 m out
      let d = 0.5 + 2.1 * h(2) + wd * 0.5;
      let gy = 0;
      let rests = false;
      for (; d < 9; d += 0.5) {
        spot.copy(foot).addScaledVector(f, d);
        gy = zone.heightAt(spot.x, spot.z);
        if (gy > foot.y + 2.5) break;
        const slope = Math.hypot(zone.heightAt(spot.x + 1, spot.z) - zone.heightAt(spot.x - 1, spot.z), zone.heightAt(spot.x, spot.z + 1) - zone.heightAt(spot.x, spot.z - 1)) / 2;
        if (slope < 0.7) {
          rests = true;
          break;
        }
      }
      if (!rests) continue;
      // and it rolls on a little and lies to one side, where the ground still holds it, so the blocks spread in an
      // apron and do not stand in a row along the foot of the slope
      const ox = spot.x, oz = spot.z;
      spot.x += f.x * h(8) * 2.5 + e[0] / s * (h(9) - 0.5) * 3;
      spot.z += f.z * h(8) * 2.5 + e[2] / s * (h(9) - 0.5) * 3;
      const g2 = zone.heightAt(spot.x, spot.z);
      const s2 = Math.hypot(zone.heightAt(spot.x + 1, spot.z) - zone.heightAt(spot.x - 1, spot.z), zone.heightAt(spot.x, spot.z + 1) - zone.heightAt(spot.x, spot.z - 1)) / 2;
      if (s2 < 0.7 && g2 <= gy + 0.3) gy = g2;
      else {
        spot.x = ox;
        spot.z = oz;
      }
      if (foot.y - gy > 9 || keepOut(spot.x, spot.z) || zone.waterDepthAt(spot.x, spot.z) > 0) continue;
      const sy = sc * (0.75 + 0.25 * h(3));
      // sunk a quarter of its height below the lowest ground under it, so no side of it hangs over a slope (and its
      // tip, under 0.18 rad, lifts no edge out)
      const r = wd * 0.45;
      const low = Math.min(gy, zone.heightAt(spot.x + r, spot.z), zone.heightAt(spot.x - r, spot.z), zone.heightAt(spot.x, spot.z + r), zone.heightAt(spot.x, spot.z - r));
      spot.y = low - 0.31 * sy + 0.35 * sy;
      if (inWall(_u.set(spot.x, gy + sy * 0.4, spot.z), wd * 0.3)) continue;
      // turned its own way and tipped as it fell
      q.setFromAxisAngle(_up, h(4) * Math.PI * 2);
      ax.set(Math.cos(h(5) * 6.283), 0, Math.sin(h(5) * 6.283));
      tilt.setFromAxisAngle(ax, (h(6) - 0.5) * 0.36);
      q.premultiply(tilt);
      out.push(new THREE.Matrix4().compose(spot, q, _s.set(sc, sy, sc * (0.75 + 0.35 * h(7)))));
    }
  });
  return out;
}
const _t = new THREE.Vector3();
const _u = new THREE.Vector3();
const _s = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

/**
 * Where the scree lies: below the rock, where the ground paints it (the rock's reach, on slopes up to the angle loose
 * stone rests at), a patch every five metres or so, more where the rock is near; now and then on the rock's own
 * gentler ground; and at the foot of the walls, where what falls off them comes to rest. Tilted to the slope.
 */
export function screePlaces(zone: Zone, keepOut: (x: number, z: number) => boolean, walls: CliffPlace[] = []): CliffPlace[] {
  const lim = 300;
  const st = 4.5;
  const s = newSurface();
  const out: CliffPlace[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  const n = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const q2 = new THREE.Quaternion();
  const mask = ((G.uMask1.value as THREE.DataTexture | null)?.image?.data as Uint8Array | undefined) ?? null;
  const ext = (GRID_N - 1) * CELL;
  for (let z = -lim; z < lim; z += st) {
    for (let x = -lim; x < lim; x += st) {
      const ix = Math.round(x / st);
      const iz = Math.round(z / st);
      const jx = x + (hash2(ix, iz, 411) - 0.5) * st * 0.9;
      const jz = z + (hash2(ix, iz, 412) - 0.5) * st * 0.9;
      const gx = (zone.heightAt(jx + 1, jz) - zone.heightAt(jx - 1, jz)) / 2;
      const gz = (zone.heightAt(jx, jz + 1) - zone.heightAt(jx, jz - 1)) / 2;
      n.set(-gx, 1, -gz).normalize();
      if (n.y < 0.62) continue;
      // (the ground's rock and ways from the baked mask the ground is painted from, when it is baked: a sample of
      // the surface is the slow part on a phone)
      let rock: number;
      if (mask) {
        const i = Math.min(MASK_N - 1, Math.max(0, Math.floor(((jx - GRID_MIN) / ext) * MASK_N)));
        const j = Math.min(MASK_N - 1, Math.max(0, Math.floor(((jz - GRID_MIN) / ext) * MASK_N)));
        const o = (j * MASK_N + i) * 4;
        if (mask[o] > 25) continue;
        rock = mask[o + 2] / 255;
      } else {
        zone.surfaceAt(jx, jz, s);
        if (s.road > 0.1 || s.pad > 0.1) continue;
        rock = s.rock;
      }
      // the ground paint's scree (src/world/ground-paint.ts: its weight from the rock's reach and the slope)
      const w = rock * 2.4 + Math.max(0.86 - n.y, 0) * 0.8 * (rock > 0.04 ? 1 : 0) - 0.42;
      const chance = rock > 0.55 ? (n.y < 0.93 ? 0.2 : 0) : w > 0.08 ? Math.min(0.85, 0.35 + w) : 0;
      if (hash2(ix, iz, 413) > chance) continue;
      put(jx, jz, n, hash2(ix, iz, 414), hash2(ix, iz, 415), hash2(ix, iz, 416));
    }
  }
  // at the walls' feet: down the fall line from a wall's foot to where the ground eases under 50 degrees
  walls.forEach((p, i) => {
    if (hash2(i, 7, 417) > 0.55) return;
    const e = p.m.elements;
    const fx = e[8];
    const fz = e[10];
    const fl = Math.hypot(fx, fz) || 1;
    for (let d = 2; d < 14; d += 1.5) {
      const x = p.x + (fx / fl) * d + (hash2(i, 8, 418) - 0.5) * 3;
      const z = p.z + (fz / fl) * d + (hash2(i, 9, 418) - 0.5) * 3;
      const gx = (zone.heightAt(x + 1, z) - zone.heightAt(x - 1, z)) / 2;
      const gz = (zone.heightAt(x, z + 1) - zone.heightAt(x, z - 1)) / 2;
      n.set(-gx, 1, -gz).normalize();
      if (n.y < 0.64) continue;
      zone.surfaceAt(x, z, s);
      if (s.road < 0.1 && s.pad < 0.1) put(x, z, n, hash2(i, 10, 419), hash2(i, 11, 419), hash2(i, 12, 419));
      return;
    }
  });
  function put(x: number, z: number, nrm: THREE.Vector3, r0: number, r1: number, r2: number): void {
    const y = zone.heightAt(x, z);
    if (y < WATER_Y + 0.6 || zone.waterDepthAt(x, z) > 0 || keepOut(x, z)) return;
    if (out.some((o) => Math.abs(o.x - x) < 3 && Math.abs(o.z - z) < 3)) return;
    const sc = 0.75 + r0 * 0.6;
    q.setFromUnitVectors(up, nrm);
    q2.setFromAxisAngle(up, r1 * 6.283);
    q.multiply(q2);
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y - 0.06, z), q, new THREE.Vector3(sc, sc, sc));
    out.push({ kind: r2 < 0.5 ? 0 : 1, m, x, z });
  }
  return out;
}

/** The ledges' grass: blades from a root, dark at the foot and light at the tip, now and then gone to straw. */
function tuftMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { ...globalUniforms() },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      ${GLSL_COMMON}
      attribute vec4 aColor;
      varying vec3 vWorld;
      varying vec3 vNormal;
      varying vec4 vColor;
      varying float vOwn;
      void main() {
        mat4 m = modelMatrix * instanceMatrix;
        vec3 origin = m[3].xyz;
        vOwn = hash12(origin.xz * 1.7);
        vec4 wp = m * vec4(position, 1.0);
        // the wind takes the tips
        float k = aColor.g * aColor.g;
        wp.xz += uWind.xy * k * 0.06 * sin(uTime * 2.3 + origin.x * 0.7 + origin.z * 0.4 + aColor.b * 6.0);
        vNormal = normalize(mat3(m) * normal);
        vColor = aColor;
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL_COMMON}
      ${GLSL_SHADOW}
      ${GLSL_LIGHT}
      varying vec3 vWorld;
      varying vec3 vNormal;
      varying vec4 vColor;
      varying float vOwn;
      void main() {
        vec3 N = normalize(vNormal);
        if (!gl_FrontFacing) N = -N;
        vec3 root = hex(44., 54., 28.);
        vec3 tip = mix(hex(118., 128., 58.), hex(96., 118., 64.), vOwn);
        vec3 alb = mix(root, tip, smoothstep(0.0, 0.9, vColor.g));
        // a blade or two gone to straw
        alb = mix(alb, hex(160., 140., 92.), step(0.82, fract(vColor.b * 3.7 + vOwn)) * smoothstep(0.3, 0.9, vColor.g));
        Surface s = surface(alb, N);
        s.wrap = 0.6;
        s.thin = 0.4;
        s.sheen = 0.2;
        s.rough = 0.8;
        s.ao = mix(0.45, 1.0, vColor.g);
        s.shadow = cloudShadow(vWorld) * sunShadow(vWorld + N * 0.05, 0.5);
        vec3 col = lightSurface(s, vWorld);
        gl_FragColor = vec4(applyHaze(col, vWorld), 1.0);
      }`,
  });
}

interface Set {
  places: CliffPlace[];
  far: THREE.InstancedMesh;
  mid: THREE.InstancedMesh;
  near: THREE.InstancedMesh | null;
  farM: Float32Array;
  ids: number[];
}

/** The walls and the scree, drawn by distance (see the head of this file). */
export class Cliffs {
  readonly group = new THREE.Group();
  readonly count: { walls: number; scree: number; tufts: number };
  private sets: Set[] = [];
  private tufts: THREE.InstancedMesh | null = null;
  private tuftAt: Array<{ x: number; z: number; m: THREE.Matrix4 }> = [];
  private talus: THREE.InstancedMesh | null = null;
  private talusAt: Array<{ x: number; z: number; m: THREE.Matrix4 }> = [];
  private midIn: number;
  private nearIn: number;
  private tick = 0;
  private crag: { mesh: THREE.Mesh; blocks: THREE.BufferGeometry; full: THREE.BufferGeometry | null } | null = null;
  private readonly zero = new THREE.Matrix4().makeScale(0, 0, 0);

  constructor(zone: Zone, engine: Engine, keepOut: (x: number, z: number) => boolean, fall: { top: THREE.Vector3; foot: THREE.Vector3 }) {
    setWetFall(fall.top, fall.foot);
    const kit = rockKit();
    const lod = engine.quality.lod;
    const phone = engine.quality.tier === 'phone';
    this.midIn = 55 * lod;
    this.nearIn = phone ? 0 : 20;
    const walls = kit && kit['cliff-a'] ? cliffPlaces(zone, keepOut, fall) : [];
    // (the phone builds every outcrop from the one piece: the second is a draw more wherever a hill's rock is in
    // the lens, and the phone's draws at the Golden Mound stand at 193 of 200)
    if (phone) for (const p of walls) if (p.kind === 3) p.kind = 2;
    const scree = kit && kit['scree-a'] ? screePlaces(zone, keepOut, walls) : [];
    const mat = rockMaterial();
    const marks = rockMarks();
    if (kit) {
      CLIFF_NAMES.forEach((name, k) => this.addSet(walls.filter((p) => p.kind === k), kit[name], mat, engine, phone, 160));
      // (the phone draws no far scree: six stones a patch past 38 m are a few pixels, and 58,000 triangles)
      // (the scree in the same paint without the walls' second joints: across a stone a hand wide they were stripes)
      const screeMat = rockMaterial(0, 0);
      SCREE_NAMES.forEach((name, k) => this.addSet(scree.filter((p) => p.kind === k), kit[name], screeMat, engine, phone, 240, !phone));
      // the blocks fallen at the walls' feet, the nearest within the middle build's reach: one draw, and none where no
      // wall is near (the scree's paint: a block is under the second joints' size)
      const block = kit[ROCK_NAMES[1]]?.mid;
      if (block && walls.length) {
        for (const m of talusPlaces(zone, keepOut, walls)) this.talusAt.push({ x: m.elements[12], z: m.elements[14], m });
        if (this.talusAt.length) {
          this.talus = new THREE.InstancedMesh(block, screeMat, Math.min(this.talusAt.length, phone ? 120 : 200));
          this.talus.count = 0;
          this.talus.frustumCulled = false;
          this.talus.matrixAutoUpdate = false;
          this.group.add(this.talus);
          if (!phone) engine.castShadow(this.talus);
          engine.culled?.add(this.talus);
        }
      }
      // the ledges' tufts, two or three to a mark, where a wall's ledge is
      const tuft = kit.tuft?.mid;
      if (tuft) {
        const local = new THREE.Vector3();
        const sm = new THREE.Matrix4();
        const q = new THREE.Quaternion();
        walls.forEach((p, i) => {
          const list = marks[CLIFF_NAMES[p.kind]] ?? [];
          list.forEach((mk, j) => {
            for (let t = 0; t < 3; t++) {
              if (hash2(i, j * 3 + t, 420) < 0.3) continue;
              local.set(mk[0] + (hash2(i, j * 3 + t, 421) - 0.5) * 1.4, mk[1], mk[2] - hash2(i, j + t, 422) * 0.25);
              local.applyMatrix4(p.m);
              // a tuft stands up (to the sky, not the wall), its size its own
              const sc = 0.7 + hash2(i, j * 3 + t, 423) * 0.8;
              q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), hash2(i, j + t, 424) * 6.283);
              sm.compose(local, q, new THREE.Vector3(sc, sc, sc));
              this.tuftAt.push({ x: local.x, z: local.z, m: sm.clone() });
            }
          });
        });
        if (this.tuftAt.length) {
          const cap = Math.min(this.tuftAt.length, phone ? 240 : 600);
          this.tufts = new THREE.InstancedMesh(tuft, tuftMaterial(), cap);
          this.tufts.count = 0;
          this.tufts.frustumCulled = false;
          this.tufts.matrixAutoUpdate = false;
          this.group.add(this.tufts);
        }
      }
    }
    this.count = { walls: walls.length, scree: scree.length, tufts: this.tuftAt.length };
    // the Snow Crag (order 8.6; tools/rocks/blender/crag.py): the climb's tower at the back of Lotus Ledge, one mesh
    // in the rocks' paint as granite. Its blocks' build everywhere (and for its shadow); on the desktop, near, the
    // full build. It stands on the climb's own solid (src/world/props.ts), which is all there is of it until its
    // file has come.
    void Promise.all([loadRockFile('crag.bin'), phone ? null : loadRockFile('crag-near.bin')]).then(([far, near]) => {
      const blocks = far?.['snow-crag']?.mid;
      if (!blocks) return;
      const mesh = new THREE.Mesh(blocks, rockMaterial(1));
      mesh.name = 'snow-crag';
      mesh.position.set(SNOW_CRAG.x, snowBase((x, z) => zone.heightAt(x, z)), SNOW_CRAG.z);
      mesh.updateMatrix();
      mesh.matrixAutoUpdate = false;
      this.group.add(mesh);
      mesh.updateMatrixWorld(true);
      engine.castShadow(mesh);
      this.crag = { mesh, blocks, full: near?.['snow-crag']?.near ?? null };
    });
  }

  private addSet(places: CliffPlace[], levels: Record<RockLevel, THREE.BufferGeometry> | undefined, mat: THREE.Material, engine: Engine, phone: boolean, cap: number, farOn = true): void {
    if (!places.length || !levels) return;
    const far = new THREE.InstancedMesh((phone && levels.lite) || levels.far, mat, places.length);
    places.forEach((p, i) => far.setMatrixAt(i, p.m));
    far.instanceMatrix.needsUpdate = true;
    far.computeBoundingSphere();
    far.matrixAutoUpdate = false;
    far.visible = farOn;
    this.group.add(far);
    // (each wall drawn only when it is in the lens or, for its shadow, in the shadow map's box:
    // src/core/instance-cull.ts)
    engine.culled?.add(far);
    const mk = (g: THREE.BufferGeometry, n: number): THREE.InstancedMesh => {
      const im = new THREE.InstancedMesh(g, mat, n);
      im.count = 0;
      im.frustumCulled = false;
      im.matrixAutoUpdate = false;
      this.group.add(im);
      engine.castShadow(im);
      engine.culled?.add(im);
      return im;
    };
    const n = Math.min(places.length, cap);
    const mid = mk(levels.mid, n);
    const near = !phone && levels.near !== levels.mid ? mk(levels.near, Math.min(n, 24)) : null;
    this.sets.push({ places, far, mid, near, farM: new Float32Array(far.instanceMatrix.array), ids: [] });
  }

  update(cam: THREE.Vector3): void {
    if (this.tick++ % 6 !== 0) return;
    for (const set of this.sets) {
      const picked: Array<[number, number]> = [];
      const reach = this.midIn + 6;
      for (let i = 0; i < set.places.length; i++) {
        const p = set.places[i];
        const dx = p.x - cam.x;
        const dz = p.z - cam.z;
        if (Math.abs(dx) > reach || Math.abs(dz) > reach) continue;
        const d = Math.hypot(dx, dz);
        if (d < this.midIn) picked.push([d, i]);
      }
      picked.sort((a, b) => a[0] - b[0]);
      const ids = picked.slice(0, set.mid.instanceMatrix.count).map((p) => p[1]);
      const same = ids.length === set.ids.length && ids.every((v, k) => v === set.ids[k]);
      if (same) continue;
      // put back the ones that left, take out the ones that came
      const arr = set.far.instanceMatrix.array as Float32Array;
      for (const i of set.ids) arr.set(set.farM.subarray(i * 16, i * 16 + 16), i * 16);
      let nm = 0;
      let nn = 0;
      for (const [k, i] of ids.entries()) {
        const p = set.places[i];
        this.zero.toArray(arr, i * 16);
        if (set.near && nn < set.near.instanceMatrix.count && picked[k][0] < this.nearIn) set.near.setMatrixAt(nn++, p.m);
        else set.mid.setMatrixAt(nm++, p.m);
      }
      set.mid.count = nm;
      set.mid.instanceMatrix.needsUpdate = true;
      if (set.near) {
        set.near.count = nn;
        set.near.instanceMatrix.needsUpdate = true;
      }
      set.far.instanceMatrix.needsUpdate = true;
      set.ids = ids;
    }
    // the tufts near the eye
    if (this.tufts) {
      const cap = this.tufts.instanceMatrix.count;
      const r = this.midIn * 0.8;
      let n = 0;
      for (const t of this.tuftAt) {
        if (n >= cap) break;
        if (Math.abs(t.x - cam.x) < r && Math.abs(t.z - cam.z) < r) this.tufts.setMatrixAt(n++, t.m);
      }
      this.tufts.count = n;
      this.tufts.instanceMatrix.needsUpdate = true;
    }
    // the fallen blocks near the eye, nearest first
    if (this.talus) {
      const cap = this.talus.instanceMatrix.count;
      const r = this.midIn;
      const picked: Array<[number, number]> = [];
      this.talusAt.forEach((t, i) => {
        const dx = t.x - cam.x, dz = t.z - cam.z;
        if (Math.abs(dx) < r && Math.abs(dz) < r) picked.push([dx * dx + dz * dz, i]);
      });
      if (picked.length > cap) picked.sort((a, b) => a[0] - b[0]);
      const n = Math.min(cap, picked.length);
      for (let k = 0; k < n; k++) this.talus.setMatrixAt(k, this.talusAt[picked[k][1]].m);
      this.talus.count = n;
      this.talus.instanceMatrix.needsUpdate = true;
    }
    // the Snow Crag's full build inside 46 m (out again past 52)
    const c = this.crag;
    if (c?.full) {
      const d = Math.hypot(c.mesh.position.x - cam.x, c.mesh.position.z - cam.z);
      const full = c.mesh.geometry === c.full ? d < 52 : d < 46;
      c.mesh.geometry = full ? c.full : c.blocks;
    }
  }
}
