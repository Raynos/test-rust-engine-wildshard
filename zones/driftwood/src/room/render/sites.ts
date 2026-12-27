// Every built thing in the world: camps, docks, towns, towers, ruins. Each site is one
// static mesh plus a collision mesh, light points and anchors.

import { shaftGlow, trenchDescent } from './deep/descent.ts';
import { greatShapes, waysideFinds } from './deep/regions.ts';
import * as THREE from 'three';
import { T, mixc } from './geo.ts';
import { Site, WOOD, STONE } from './models/kit.ts';
import type { Flight, LightPoint, SiteSolids } from './models/kit.ts';
import { glowc } from './models/flora.ts';
import { toonMaterial } from './toon.ts';
import { LOOK_NEW } from './look.ts';
import { tagSiteTiles } from './tiles.ts';
import { KIT_ATLAS_MAT } from './kit/atlas.ts';
import { farKitSettled, loadFarKit, wantFarKit } from './kit/pieces.ts';
import type { Terrain } from '../world/terrain.ts';
import { CAMP_CHANNEL, CHANNEL_DEPTH, moveOf, TIDE_HIGH, TIDE_LOW, TRAILS } from '../world/layout.ts';
import type { IsleId } from '../world/layout.ts';
import { layBedSolids, shoreRocks } from './cliffRocks.ts';
import * as SF from './sitesSurface.ts';
import * as DP from './sitesDeep.ts';
import * as GR from './sitesGrown.ts';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
type G = (x: number, z: number) => number;
/** yaw so that a piece's +z faces from (x,z) toward (tx,tz) */
const face = (x: number, z: number, tx: number, tz: number) => Math.atan2(tx - x, tz - z);

function camp(g: G): Site {
  const s = new Site('camp', 101);
  const y = 2.4;
  // each piece is a Blender kit piece when the kit is loaded (render/kit/pieces.ts); the code still lays its colliders and lights
  const K = (name: string, m: THREE.Matrix4, code: (m: THREE.Matrix4) => void) => s.piece(name, m, () => code(m));
  K('campfire', T(-70, y, 105), (m) => s.campfire(m));
  // log seats around the fire
  for (const [x, z, r] of [[-72.3, 106.2, 0.6], [-68.2, 107.2, -0.7], [-69.2, 102.6, 1.5]] as const) K('log-seat', T(x, y, z, 0, r, 0), () => { s.b.cyl(0.24, 0.26, 1.7, 6, WOOD.b, T(x, y + 0.24, z, 0, r, Math.PI / 2).multiply(T(0, -0.85, 0)), { jitter: 0.07 }); s.solid(1.7, 0.5, 0.5, T(x, y + 0.25, z, 0, r, 0)); });
  // Nana's hut and her kettle awning
  K('nana-hut', T(-75.5, y, 97.5, 0, face(-75.5, 97.5, -70, 104), 0), (m) => s.hut(4.6, 3.8, 2.5, m, { roof: 0xe8a84a, wall: 0xe8d8b0, thatch: true }));
  K('stall-awning', T(-71.6, y, 99.2, 0, face(-71.6, 99.2, -70, 105), 0), (m) => s.awning(3.2, 2.4, 2.3, m, 0xfff0d0, 0xe86a4a));
  K('crate', T(-72.4, y, 98.9, 0, 0.3, 0, 0.8), () => s.crate(0.8, T(-72.4, y, 98.9, 0, 0.3, 0)));
  K('barrel', T(-70.7, y, 98.6), (m) => s.barrel(m));
  K('sack', T(-71.5, y, 98.3), (m) => s.sack(m));
  K('sack', T(-72.0, y + 0.8, 98.9, 0, 1.2, 0), () => s.sack(T(-72.0, y + 0.8, 98.9), 0xc9b890));
  // the bounty board and Pip's desk
  K('bounty-board', T(-65, y, 103, 0, face(-65, 103, -70, 104), 0), (m) => s.board(m));
  K('crate', T(-65.6, y, 100.2, 0, 0.5, 0, 0.9), () => s.crate(0.9, T(-65.6, y, 100.2, 0, 0.5, 0)));
  K('crate', T(-65.5, y + 0.9, 100.2, 0, 0.9, 0, 0.6), () => s.crate(0.6, T(-65.5, y + 0.9, 100.2, 0, 0.9, 0), WOOD.pale));
  K('barrel', T(-64.4, y, 100.9, 0, 0.7, 0), () => s.barrel(T(-64.4, y, 100.9)));
  // sleeping tents
  K('tent-teal', T(-77.6, y, 104.4, 0, face(-77.6, 104.4, -70, 105), 0), (m) => s.tent(2.6, 3.2, 1.7, m, 0xf0e4c8, 0x3f9a9a));
  K('tent-amber', T(-63.6, y, 96.6, 0, face(-63.6, 96.6, -69, 104), 0), (m) => s.tent(2.4, 3.0, 1.6, m, 0xf0e4c8, 0xe8a84a));
  // lanterns, rack, clutter
  for (const [x, z, r] of [[-74.2, 108.6, 0.6], [-63.9, 106.4, 2.6], [-67.6, 96.4, 4.4]] as const) K('lantern-post', T(x, y, z, 0, r, 0), (m) => s.lanternPost(m));
  if (LOOK_NEW) {
    // (gaps r1, the camp at night: lanterns beneath the shelter and beside the flag, each with its pool on the sand)
    const hung = (x: number, yt: number, z: number): void => {
      s.b.cyl(0.012, 0.012, 0.3, 3, 0x3a3a48, T(x, yt - 0.3, z)).cone(0.16, 0.12, 5, 0x3a3a48, T(x, yt - 0.42, z)).cyl(0.11, 0.09, 0.26, 5, glowc(0xffc878, 1.3), T(x, yt - 0.68, z), { jitter: 0.03 });
      s.light(x, yt - 0.55, z, 0xffc878, 7);
    };
    K('lantern-post', T(-69.9, y, 111.3, 0, 2.0, 0), (m) => s.lanternPost(m)); // beside the flag
    hung(-71.35, y + 1.95, 100.1); // under the kettle awning's front edge
    hung(-65.1, y + 2.25, 103.95); // on the bounty board's eave
  }
  K('fish-rack', T(-62.8, y, 109.6, 0, 0.9, 0), (m) => s.rack(m));
  K('barrel', T(-78.2, y, 100.4, 0, 2.1, 0), () => s.barrel(T(-78.2, y, 100.4)));
  K('barrel', T(-78.9, y, 101.1, 0, 4.0, 0), () => s.barrel(T(-78.9, y, 101.1), WOOD.a));
  K('crate', T(-77.9, y, 99.4, 0, 0.2, 0, 0.7), () => s.crate(0.7, T(-77.9, y, 99.4, 0, 0.2, 0)));
  // Juno's easel
  K('easel', T(-76.05, y, 109.0, 0, face(-76, 109, -60, 125), 0), () => {
    s.beam(V(-76.4, y, 109.3), V(-76.1, y + 1.5, 109.0), 0.03).beam(V(-75.7, y, 109.4), V(-76.0, y + 1.5, 109.0), 0.03).beam(V(-76.2, y, 108.5), V(-76.05, y + 1.5, 109.0), 0.03);
    s.b.box(0.8, 0.6, 0.04, 0xfff8e8, T(-76.05, y + 1.1, 109.05, -0.2, face(-76, 109, -60, 125), 0)).box(0.5, 0.25, 0.045, 0x5fc8e8, T(-76.05, y + 1.2, 109.07, -0.2, face(-76, 109, -60, 125), 0)).box(0.5, 0.14, 0.046, 0xf0d890, T(-76.05, y + 0.98, 109.03, -0.2, face(-76, 109, -60, 125), 0));
  });
  // flag: a patched sail on a tall driftwood pole (the kit's flag flies along its +x: toward the old flag's fly)
  K('camp-flag', T(-68.6, y, 110.6, 0, Math.atan2(-0.9, 4.0), 0), () => {
    s.post(7, 0.12, T(-68.6, y, 110.6), WOOD.drift, true);
    s.b.quad(V(-68.6, y + 6.8, 110.6), V(-66.2, y + 6.3, 111.2), V(-66.4, y + 5.2, 111.1), V(-68.6, y + 5.0, 110.6), 0xe8483a, true).quad(V(-66.2, y + 6.3, 111.2), V(-64.6, y + 5.9, 111.5), V(-64.9, y + 5.3, 111.4), V(-66.4, y + 5.2, 111.1), 0xffd24a, true);
  });
  // dock into the cove
  const dx = -58.5, dz = 111.5, yaw = face(dx, dz, -49, 121);
  K('camp-dock', T(dx, 1.75, dz, 0, yaw, 0), (m) => s.dock(13, 2.2, m, 5));
  // and level back to the sand (steps down stood here, a taller step than a walk climbs back out over)
  s.deck(2.2, 3.4, T(dx - Math.sin(yaw) * 1.7, 1.75, dz - Math.cos(yaw) * 1.7, 0, yaw, 0));
  K('lantern-post-dock', T(dx + Math.sin(yaw) * 12.2 + 0.9, 1.75, dz + Math.cos(yaw) * 12.2, 0, yaw, 0), (m) => s.lanternPost(m, 2.2));
  s.anchor('dockEnd', dx + Math.sin(yaw) * 12, 1.75, dz + Math.cos(yaw) * 12);
  s.anchor('boat', dx + Math.sin(yaw) * 10 + 3.2, 0, dz + Math.cos(yaw) * 10 - 2.2);
  // the big boulders of the beach and the shallows (lane K3, render/cliffRocks.ts): kit rock with a collider, casting from a plain cylinder
  layBedSolids(s, g, 'driftwood');
  for (const p of shoreRocks(g, 'driftwood')) s.piece(p.name, p.m, () => { s.b.cyl(p.r * 0.8, p.r, p.h, 6, 0x808080, T(p.x, p.y, p.z)); s.solidCyl(p.r, p.h, T(p.x, p.y, p.z)); }, p.tint, true);
  return s;
}

/**
 * The graded trails (world/layout.ts TRAILS) marked so a player sees them from below: timber treads
 * on a stair, rope on posts along the open side of a path, a lamp at each end and every turn. Nothing
 * here collides: the land itself is the floor, and a post in the way would be a snag.
 */
function trails(terrain: Terrain): Site {
  const s = new Site('trails', 171);
  for (const t of TRAILS) {
    if (t.id === 'port_stair') continue; // the town's own stone stair is laid on it
    const line = terrain.trailLine(t);
    for (let i = 0; i < line.length - 1; i++) {
      const [ax, az, ay] = line[i], [bx, bz, by] = line[i + 1];
      const run = Math.hypot(bx - ax, bz - az), yaw = Math.atan2(bx - ax, bz - az);
      const sx = Math.cos(yaw), sz = -Math.sin(yaw);
      if (t.treads && by > ay) s.steps(t.w * 1.4, by - ay, run, T(ax, ay - 0.02, az, 0, yaw, 0), WOOD.b);
      // rope on posts both sides, a post every 2.5 m
      const n = Math.max(1, Math.round(run / 2.5));
      for (const side of [1, -1]) {
        const off = t.w + 0.35, pts: THREE.Vector3[] = [];
        for (let k = 0; k <= n; k++) {
          const f = k / n, x = ax + (bx - ax) * f + sx * off * side, z = az + (bz - az) * f + sz * off * side;
          const y = Math.max(ay + (by - ay) * f, terrain.upperAt(x, z)) - 0.1;
          s.post(1.1, 0.07, T(x, y, z, 0, k, 0), WOOD.drift);
          pts.push(V(x, y + 0.95, z));
        }
        for (let k = 0; k < pts.length - 1; k++) s.rope(pts[k], pts[k + 1], 0.12, 0.025);
      }
    }
    for (const [x, z, y] of line) s.lanternPost(T(x + 0.2, y - 0.05, z + (t.w + 0.9), 0, 0.4, 0), 2.2);
  }
  return s;
}

/**
 * Stakes marking the camp channel (world/layout.ts CAMP_CHANNEL): a stake each side of every turn where the
 * water at the lowest tide runs out (open water on one side is left open) (red to port and green to starboard, heading out), driftwood
 * poles from the bed to well over the highest tide with a glowing cap. Stakes, not floats: the tide
 * runs 4.5 m and a site does not move. Each is an anchor (`stake0L`...) a floating buoy may hang off.
 * They do not collide: the hull reads the bed, and a stake it could snag on would be a trap.
 */
function channel(terrain: Terrain): Site {
  const s = new Site('channel', 181);
  const P = CAMP_CHANNEL;
  for (let i = 1; i < P.length - 1; i++) {
    const [x, z] = P[i];
    const ax = P[i + 1][0] - P[i - 1][0], az = P[i + 1][1] - P[i - 1][1], l = Math.hypot(ax, az);
    const lx = -az / l, lz = ax / l; // to port, heading out
    for (const side of [1, -1]) {
      let d = 1.5;
      for (; d < 10; d += 0.25) if (TIDE_LOW - terrain.upperAt(x + lx * d * side, z + lz * d * side) < CHANNEL_DEPTH) break;
      if (d >= 10) continue; // open water on this side: nothing to mark
      const sx = x + lx * (d + 0.4) * side, sz = z + lz * (d + 0.4) * side, bed = terrain.upperAt(sx, sz), top = TIDE_HIGH + 2.6;
      s.post(top - bed, 0.16, T(sx, bed, sz, 0, i, 0), WOOD.drift);
      const paint = side > 0 ? 0xd9483a : 0x3fae6a;
      for (const k of [0, 1]) s.b.cyl(0.2, 0.2, 0.45, 6, k ? 0xfff8e8 : paint, T(sx, top - 1.4 + k * 0.45, sz));
      s.b.cone(0.32, 0.5, 6, paint, T(sx, top - 0.5, sz));
      s.b.ico(0.13, 0, glowc(side > 0 ? 0xff7a5a : 0x7affa0, 1.3), T(sx, top - 0.05, sz)); // a glowing cap, no light: ten lamps would cost the lamp budget
      s.anchor(`stake${i}${side > 0 ? 'L' : 'R'}`, sx, top, sz);
    }
  }
  return s;
}

export interface BuiltSite { name: string; mesh: THREE.Mesh; /** every collider triangle (route graphs, bakes); the physics builds from `solids` */ collision: THREE.BufferGeometry | null; solids: SiteSolids; lights: LightPoint[]; anchors: Record<string, THREE.Vector3>; flights: Flight[]; layer: 'upper' | 'lower'; center: THREE.Vector3; radius: number }

/**
 * A site a long way off draws from its far geometry (models/kit.ts Site.build: the kit's phone LODs, the smallest
 * pieces left out): past FAR_SITE metres from the lens to the nearest of the site, and back to the whole of it
 * a tenth closer in, so a lens that hovers at the line does not flicker between them. The mesh's geometry is
 * swapped as it is drawn, so the change shows a frame later. The shadow map reaches 46 m: a far site casts
 * nothing. `?sitefar=<metres>` moves the line, `?sitefar=0` draws every site in full (A/B shots).
 * The far kit is fetched once the game has drawn, in idle time (`farSites`): until then every site draws whole.
 */
const FAR_SITE = ((q) => (q === null || !(Number(q) > 0) ? 160 : Number(q)))(typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('sitefar'));
/** a phone draws a site's small things (models/kit.ts Site.nearOnly) this near to it, m */
const NEAR_PROPS = 90;
function farSwap(mesh: THREE.Mesh, near: THREE.BufferGeometry, far: THREE.BufferGeometry, line = FAR_SITE): void {
  const c = near.boundingSphere!.center, r = near.boundingSphere!.radius;
  let isFar = false;
  mesh.onBeforeRender = (_r, _s, camera) => {
    const e = camera.matrixWorld.elements, d = Math.hypot(e[12] - c.x, e[13] - c.y, e[14] - c.z) - r;
    const want = d > line * (isFar ? 0.9 : 1);
    if (want !== isFar) { isFar = want; mesh.geometry = want ? far : near; }
  };
  mesh.userData.lod = { near, far }; // (dev: the harness reads both)
}
/** a pause until the page is idle (a timeout where there is no requestIdleCallback, and so the wait is never long) */
const idle = () => new Promise<void>((r) => { const w = globalThis as { requestIdleCallback?: (f: () => void, o: { timeout: number }) => void }; if (w.requestIdleCallback) w.requestIdleCallback(() => r(), { timeout: 1500 }); else setTimeout(r, 60); });
/** Once a site has been drawn (or six seconds on, where none is in view): fetch the far kit, then build each
 *  site's far geometry, a site at a time between frames. */
function farSites(todo: { site: Site; mesh: THREE.Mesh; near: THREE.BufferGeometry; lower: boolean; codeVerts: number; build: () => THREE.BufferGeometry | undefined }[]): void {
  let started = false;
  const start = async () => {
    if (started) return;
    started = true;
    for (const t of todo) t.mesh.onBeforeRender = NOOP;
    await loadFarKit(idle);
    for (const t of todo) {
      await idle();
      const far = t.build();
      if (!far) continue;
      tagSiteTiles(far, t.lower, t.codeVerts); t.site.untile(far); far.computeBoundingSphere(); far.userData.far = true;
      farSwap(t.mesh, t.near, far, Math.min(t.site.farAt ?? FAR_SITE, FAR_SITE));
    }
    farKitSettled();
  };
  for (const t of todo) t.mesh.onBeforeRender = () => { void start(); };
  setTimeout(() => { void start(); }, 6000);
}
const NOOP = () => {};

export function buildSites(terrain: Terrain): BuiltSite[] {
  const gU: G = (x, z) => terrain.upperAt(x, z);
  const gL: G = (x, z) => terrain.lowerAt(x, z);
  const gR: G = (x, z) => terrain.rootAt(x, z);
  /** An island's site: built in chart coordinates on the island's own ground, then set down where the island stands. */
  const onIsle = (isle: IsleId, build: (g: G) => Site): Site => {
    const [dx, dz] = moveOf(isle);
    return build((x, z) => terrain.upperAt(x + dx, z + dz)).move(dx, dz);
  };
  const list: [Site, 'upper' | 'lower'][] = [
    [onIsle('driftwood', camp), 'upper'], [onIsle('driftwood', GR.driftwoodNorth), 'upper'], [onIsle('lighthouse', GR.lighthouseLow), 'upper'], [onIsle('shoals', GR.shoalsHand), 'upper'], [onIsle('mossback', GR.oldFig), 'upper'], [onIsle('port', GR.laneMouth), 'upper'], [onIsle('port', GR.laneEnd), 'upper'], [onIsle('port', GR.careenage), 'upper'], [onIsle('stiltwick', GR.stiltwickRing), 'upper'],
    [onIsle('driftwood', SF.lookout), 'upper'], [onIsle('wreck', SF.wreck), 'upper'], [onIsle('lighthouse', SF.lighthouse), 'upper'], [onIsle('stiltwick', SF.stiltwick), 'upper'], [onIsle('port', SF.port), 'upper'], [onIsle('skull', SF.skullCove), 'upper'],
    [DP.lanternroot(gL, gR), 'lower'], [DP.throne(gL), 'lower'], [DP.keep(gL), 'lower'], [DP.bonefields(gL), 'lower'], [DP.forge(gL, gR), 'lower'], [DP.fleet(gL), 'lower'],
    [DP.palace(gL), 'lower'], [DP.beacons(gL, gR), 'lower'], [DP.shellDunes(gL), 'lower'], [DP.quarry(gL), 'lower'], [DP.hollow(gL), 'lower'], [DP.fallsPools(gL), 'lower'],
    [onIsle('ember', SF.emberpeak), 'upper'], [onIsle('atoll', SF.atoll), 'upper'], [onIsle('hermit', SF.hermit), 'upper'], [onIsle('mossback', SF.mossback), 'upper'], [SF.corners(gU), 'upper'], [SF.crownStones(gU), 'upper'], [onIsle('stiltwick', SF.westRoad), 'upper'], [trails(terrain), 'upper'], [channel(terrain), 'upper'],
    ...[...greatShapes(gL), ...waysideFinds(gL), trenchDescent()].map((s): [Site, 'lower'] => [s, 'lower']),
  ];
  // posts, timbers and rails the boom passes through dissolve before the lens (walls stop the boom)
  const mat = toonMaterial({ rim: 0.45, side: THREE.DoubleSide, screenDoor: true, tiles: 'site', ...KIT_ATLAS_MAT }); // (KIT_ATLAS_MAT: the kit's baked atlas, render/kit/atlas.ts)
  const todo: Parameters<typeof farSites>[0] = [];
  const built = list.map(([s, layer]) => {
    const codeVerts = s.b.pos.length / 3; // the code-built part: Blender kit pieces are appended after it and keep their own bake
    const { geometry, collision, solids, far } = s.build();
    tagSiteTiles(geometry, layer === 'lower', (geometry.userData.codeVerts as number | undefined) ?? codeVerts);
    s.untile(geometry, (geometry.userData.shadowOnly as number | undefined) ?? 0);
    geometry.computeBoundingSphere();
    const mesh = new THREE.Mesh(geometry, s.name === 'descent' ? toonMaterial({ rim: 0.7, side: THREE.DoubleSide, screenDoor: true, tiles: 'site', ...shaftGlow() }) : mat);
    mesh.castShadow = s.name !== 'descent'; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; // (the Trench's chain hangs where no sun gets: no shadow pass for it)
    // kit pieces placed with a shadow proxy (models/kit.ts Site.piece): the geometry is [proxy | code | kit that casts |
    // kit that does not]; the main pass draws from the code on, the shadow pass from the proxy up to the kit that casts
    if (geometry.userData.castTo !== undefined) {
      const from = geometry.userData.shadowOnly as number, castTo = geometry.userData.castTo as number;
      geometry.setDrawRange(from, Infinity);
      mesh.onBeforeShadow = () => { geometry.setDrawRange(0, castTo); };
      mesh.onAfterShadow = () => { geometry.setDrawRange(from, Infinity); };
    }
    const bs = geometry.boundingSphere!;
    if (geometry.userData.castTo !== undefined && !wantFarKit() && bs.radius < 150) {
      // the phone, which has no far kit: the same geometry drawn shorter. Past NEAR_PROPS without the small things at
      // its end, past FAR_SITE as what casts its shadow: the simple shape of each proxied piece, and the rest
      const from = geometry.userData.shadowOnly as number, castTo = geometry.userData.castTo as number, keep = ((geometry.userData.keepTo as number | undefined) ?? Infinity) - from, c = bs.center, r = bs.radius;
      mesh.onBeforeRender = (_r, _s, camera) => {
        const e = camera.matrixWorld.elements, d = Math.hypot(e[12] - c.x, e[13] - c.y, e[14] - c.z) - r;
        if (d > FAR_SITE) geometry.setDrawRange(0, castTo); else geometry.setDrawRange(from, d > NEAR_PROPS ? keep : Infinity);
      };
    }
    // (a site that sprawls, the four corners or the trails, is never far from the lens as a whole)
    if (far && bs.radius < 150) todo.push({ site: s, mesh, near: geometry, lower: layer === 'lower', codeVerts, build: far });
    return { name: s.name, mesh, collision, solids, lights: s.lights, anchors: s.anchors, flights: s.flights, layer, center: bs.center.clone(), radius: bs.radius };
  });
  if (wantFarKit()) farSites(todo);
  return built;
}
void mixc; void STONE; void glowc;
