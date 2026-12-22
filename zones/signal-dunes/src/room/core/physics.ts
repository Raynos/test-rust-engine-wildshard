// Rapier bootstrap + static collider helpers.
//
// Collision groups (membership << 16 | filter):
//   TERRAIN  heightfield ground
//   STATIC   rocks, ruins, buildings, dungeon geometry
//   PLAYER   the player's capsule
//   ACTOR    enemy / NPC bodies (kinematic, queried, not solved)
//   TRIGGER  sensors

import RAPIER from '@dimforge/rapier3d-compat';
import type * as THREE from 'three';
import { BoxGeometry, CylinderGeometry } from 'three';
import { G } from './g.ts';
import { GRID_N } from '../world/height.ts';
import type { TerrainData } from '../world/height.ts';
import { ZONE_SIZE } from '../world/zone.ts';
import { worldStamp } from './worldStamp.ts';

export const GROUP = {
  TERRAIN: 0x0001,
  STATIC: 0x0002,
  PLAYER: 0x0004,
  ACTOR: 0x0008,
  TRIGGER: 0x0010,
} as const;

export const groups = (member: number, filter: number) => ((member & 0xffff) << 16) | (filter & 0xffff);

/** Solid world geometry: what characters, projectiles and camera collide with. */
export const WORLD_MASK = GROUP.TERRAIN | GROUP.STATIC;
export const GROUPS_TERRAIN = groups(GROUP.TERRAIN, 0xffff);
export const GROUPS_STATIC = groups(GROUP.STATIC, 0xffff);
export const GROUPS_PLAYER = groups(GROUP.PLAYER, WORLD_MASK);
export const GROUPS_ACTOR = groups(GROUP.ACTOR, WORLD_MASK);
/** Use as the `filterGroups` arg of a ray/shape cast that should only see solid world geometry. */
export const QUERY_WORLD = groups(0xffff, WORLD_MASK);

export async function initPhysics(): Promise<void> {
  await RAPIER.init();
  G.RAPIER = RAPIER;
  G.physics = new RAPIER.World({ x: 0, y: -24, z: 0 });
  G.physics.timestep = 1 / 60;
}

let terrainCollider: RAPIER.Collider | null = null;

/** (Re)build the terrain heightfield collider from the baked grid. */
export function buildTerrainCollider(t: TerrainData): void {
  const world = G.physics;
  if (terrainCollider) world.removeCollider(terrainCollider, false);
  const n = GRID_N - 1;
  // Rapier wants column-major (rows along z, columns along x): index = iz + ix * (n + 1).
  const heights = new Float32Array(GRID_N * GRID_N);
  for (let ix = 0; ix < GRID_N; ix++) {
    for (let iz = 0; iz < GRID_N; iz++) {
      heights[iz + ix * GRID_N] = t.heights[iz * GRID_N + ix];
    }
  }
  const desc = RAPIER.ColliderDesc.heightfield(n, n, heights, { x: ZONE_SIZE, y: 1, z: ZONE_SIZE })
    .setCollisionGroups(GROUPS_TERRAIN)
    .setFriction(0.9);
  terrainCollider = world.createCollider(desc);
}

/** Added for the zone: every fixed shape people bump into, in order. */
export const solidShapes: { pos: Float32Array; idx: Uint32Array }[] = [];
const solidPart = (g: THREE.BufferGeometry, x: number, y: number, z: number, yaw: number): void => { g.rotateY(yaw).translate(x, y, z); solidShapes.push({ pos: g.getAttribute('position').array as Float32Array, idx: Uint32Array.from(g.index!.array) }); };
/** Static triangle-mesh collider from world-space positions. */
export function addStaticTrimesh(positions: Float32Array, indices: Uint32Array): RAPIER.Collider {
  solidShapes.push({ pos: positions, idx: indices });
  const desc = RAPIER.ColliderDesc.trimesh(positions, indices).setCollisionGroups(GROUPS_STATIC);
  return G.physics.createCollider(desc);
}

/** Static collider from a three.js geometry with a world matrix baked in. */
export function addStaticGeometry(geo: THREE.BufferGeometry, matrix: THREE.Matrix4): RAPIER.Collider {
  const src = geo.getAttribute('position');
  const pos = new Float32Array(src.count * 3);
  const e = matrix.elements;
  for (let i = 0; i < src.count; i++) {
    const x = src.getX(i), y = src.getY(i), z = src.getZ(i);
    pos[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12];
    pos[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
    pos[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
  }
  let idx: Uint32Array;
  const gi = geo.getIndex();
  if (gi) {
    idx = new Uint32Array(gi.count);
    for (let i = 0; i < gi.count; i++) idx[i] = gi.getX(i);
  } else {
    idx = new Uint32Array(src.count);
    for (let i = 0; i < src.count; i++) idx[i] = i;
  }
  return addStaticTrimesh(pos, idx);
}

export function addStaticBox(
  cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, yaw = 0,
): RAPIER.Collider {
  solidPart(new BoxGeometry(hx * 2, hy * 2, hz * 2), cx, cy, cz, yaw);
  const desc = RAPIER.ColliderDesc.cuboid(hx, hy, hz)
    .setTranslation(cx, cy, cz)
    .setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) })
    .setCollisionGroups(GROUPS_STATIC);
  return G.physics.createCollider(desc);
}

export function addStaticCylinder(cx: number, cy: number, cz: number, halfH: number, r: number): RAPIER.Collider {
  solidPart(new CylinderGeometry(r, r, halfH * 2, 10), cx, cy, cz, 0);
  const desc = RAPIER.ColliderDesc.cylinder(halfH, r).setTranslation(cx, cy, cz).setCollisionGroups(GROUPS_STATIC);
  return G.physics.createCollider(desc);
}

const _ray = { origin: { x: 0, y: 0, z: 0 }, dir: { x: 0, y: 0, z: 0 } };
let rayObj: RAPIER.Ray | null = null;

// A packed slide can cross a steep terrain cell. Keep the supporting
// collider's actual normal while giving a footfall the right sound.
const packedSand = new WeakMap<RAPIER.Collider,number>();
export function markSandSurface(collider:RAPIER.Collider, leadingFaces:number) {
  packedSand.set(collider,leadingFaces);
}

export interface WorldHit {
  hit: boolean;
  surface: 'heightfield' | 'sand' | 'rock';
  t: number;
  x: number; y: number; z: number;
  nx: number; ny: number; nz: number;
}
const _hit: WorldHit = { hit: false, surface: 'rock', t: 0, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0 };

/**
 * Raycast against solid world geometry (terrain + statics). Direction must be normalised.
 * Returns a shared result object: read it before the next call.
 */
export function raycastWorld(
  ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxT: number,
): WorldHit {
  if (!rayObj) rayObj = new RAPIER.Ray(_ray.origin, _ray.dir);
  rayObj.origin.x = ox; rayObj.origin.y = oy; rayObj.origin.z = oz;
  rayObj.dir.x = dx; rayObj.dir.y = dy; rayObj.dir.z = dz;
  const h = G.physics.castRayAndGetNormal(rayObj, maxT, true, undefined, QUERY_WORLD);
  if (!h) {
    _hit.hit = false;
    _hit.surface = 'rock';
    _hit.t = maxT;
    _hit.x = ox + dx * maxT; _hit.y = oy + dy * maxT; _hit.z = oz + dz * maxT;
    return _hit;
  }
  _hit.hit = true;
  _hit.surface = h.collider === terrainCollider ? 'heightfield' :
    (h.featureId ?? Infinity) < (packedSand.get(h.collider) ?? 0) ? 'sand' : 'rock';
  _hit.t = h.timeOfImpact;
  _hit.x = ox + dx * h.timeOfImpact; _hit.y = oy + dy * h.timeOfImpact; _hit.z = oz + dz * h.timeOfImpact;
  _hit.nx = h.normal.x; _hit.ny = h.normal.y; _hit.nz = h.normal.z;
  return _hit;
}

/** Highest solid surface at (x,z) at or below `fromY` (terrain or static geometry). */
export function groundYBelow(x: number, z: number, fromY: number): number {
  const h = raycastWorld(x, fromY, z, 0, -1, 0, 600);
  return h.hit ? h.y : G.terrain.heightAt(x, z);
}

/**
 * The stamp of the solid world now built (core/worldStamp.ts, docs/SAVES.md): every enabled
 * fixed collider that is world geometry (a TERRAIN or STATIC member: heightfield, mesas, arches,
 * dressing, the Undercroft), never the hero's capsule, actors or triggers. Boot takes it once,
 * after the world is built and before a save loads.
 */
export function stampOfWorld(world: RAPIER.World = G.physics): string {
  return worldStamp(world, { skip: (c) => ((c.collisionGroups() >>> 16) & WORLD_MASK) === 0 });
}
