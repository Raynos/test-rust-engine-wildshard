// The zone: every visual layer, the static collision world, and spatial queries for gameplay.
import * as THREE from 'three';
import { bakeLampLight } from './kit.ts';
import type { Gfx } from '../../cuts/types.ts';
import { pending } from '../../cuts/gfx.ts';
import { Layer } from '../../cuts/solids.ts';
import type { Physics } from '../../cuts/types.ts';
import { Terrain } from './terrain.ts';
import { Forest } from './forest.ts';
import { Sky } from './sky.ts';
import { Scatter } from './scatter.ts';
import { CanopyOcclusion } from './canopyocclusion.ts';
import { cullOff, installCulling } from './lod.ts';   // lane P
import { batchStatic } from './batch.ts';   // lane T
import { Heartpine } from './heartpine.ts';
import { buildHeartwood, placeHeartLocs, prepareHeart } from './heartwood.ts';
import { Atmos } from './atmos.ts';
import { waterLevel } from './layout.ts';
import { loc, locPos } from './locs.ts';
import type { Realm, Vec3 } from '../../cuts/types.ts';
import { Lamps } from './lamps.ts';
import { placeSurfaceSolids } from './solidworld.ts';
import { buildSites } from './sites.ts';
import { Water } from './water.ts';
import { buildSites2 } from './sites2.ts';
import type { Spinner } from './sites2.ts';
import { buildSites3 } from './sites3.ts';
import { buildCanopy } from './canopy.ts';
import { placeMineLocs } from './mineplan.ts';
import { DECKS } from './kit.ts';
import type { GroundHit } from '../../cuts/types.ts';

/** lane T: the canopy town's big meshes are cut into chunks this many metres a side, each culled on its own */
const CANOPY_CHUNK = { cell: 6, min: 150 };

export type Surface = 'ground' | 'wood' | 'stone' | 'metal' | 'water' | 'leaf';

export class World {
  readonly terrain = new Terrain();
  readonly forest: Forest;
  readonly heart = new Heartpine();
  readonly sky: Sky;
  readonly scatter = new Scatter();
  readonly atmos: Atmos;
  readonly lamps: Lamps;
  readonly spinners: Spinner[] = [];
  private readonly o = new THREE.Vector3();
  private readonly d = new THREE.Vector3();
  private static readonly DOWN = new THREE.Vector3(0, -1, 0);

  readonly gfx: Gfx;
  readonly physics: Physics;
  constructor(gfx: Gfx, physics: Physics) { this.gfx = gfx; this.physics = physics;
    const phone = gfx.quality.phone;
    this.forest = new Forest(phone);
    this.sky = new Sky(gfx.fog);
    this.atmos = new Atmos(phone);
    this.lamps = new Lamps(phone ? 3 : 5);
    gfx.scene.add(this.lamps.group, new Water().group);
    gfx.scene.add(this.terrain.group, this.forest.group, this.heart.group, this.sky.mesh, this.scatter.group, this.atmos.group);
  }

  private readonly loaded = new Set<Realm>(['forest','canopy']);
  private readonly builds = new Map<Realm,Promise<void>>();
  onRealmReady?: (realm: Realm, group: THREE.Group) => void;
  ready(realm: Realm): boolean { return this.loaded.has(realm); }
  ensureRealm(realm: Realm): Promise<void> {
    if(this.finishSurface&&(realm==='forest'||realm==='canopy'))return this.completeSurface();
    if (this.ready(realm)) return Promise.resolve();
    let work = this.builds.get(realm);
    if (!work) {
      work = this.openRealm(realm);
      this.builds.set(realm,work);
    }
    return work;
  }
  private async openRealm(realm: Realm): Promise<void> {
    const group = realm === 'mines'
      ? await (await import('./mines.ts')).buildMines(this.physics,this.lamps)
      : await buildHeartwood(this.physics,this.lamps,undefined,'inner');
    await Promise.all(pending);
    this.gfx.scene.add(group);
    this.loaded.add(realm);
    this.onRealmReady?.(realm,group);
  }

  canopyOcclusion?: CanopyOcclusion;

  private finishSurface?: ()=>Promise<void>;
  private surfaceWork?:Promise<void>;
  private completeSurface():Promise<void>{
    return this.surfaceWork??=this.finishSurface!().catch(error=>{this.surfaceWork=undefined;throw error;});
  }
  readyAt(realm:Realm,y:number):boolean{
    const outdoor=realm==='forest'||realm==='canopy'||(realm==='heartwood'&&y>204);
    return this.ready(realm)&&!(outdoor&&this.finishSurface);
  }
  async ensureAt(realm:Realm,y:number):Promise<void>{
    if(this.finishSurface&&(realm==='forest'||realm==='canopy'||(realm==='heartwood'&&y>204))){
      await this.completeSurface();
    }
    await this.ensureRealm(realm);
  }

  async build(initial?: ReadonlySet<Realm>, underground=false): Promise<void> {
    // load timings per stage (ms), read from the console as __load
    const L = ((globalThis as unknown as { __load?: Record<string, number> }).__load ??= {}); let t0 = performance.now();
    // each stage also tells the loading screen it is done, and gives the page one frame to draw that
    const said = (globalThis as unknown as { __stage?: (n: string) => void }).__stage;
    const lap = (n: string): Promise<void> => { const t = performance.now(); L[n] = Math.round(t - t0); if (!said) { t0 = t; return Promise.resolve(); } said(n); return new Promise((r) => { let done = false; const go = (): void => { if (!done) { done = true; t0 = performance.now(); r(); } }; requestAnimationFrame(go); setTimeout(go, 60); }); };
    const heartPart = !initial || initial.has('heartwood') ? 'all' : 'crown';
    // Workers mesh the crown while the main thread builds the surface.
    const heart = prepareHeart(heartPart);
    if(!underground)await this.scatter.build(this.gfx.quality.phone);
    await lap('scatter');
    this.physics.label = 'site';
    { const sites = [buildSites(this.physics, this.lamps), buildSites2(this.physics, this.lamps, this.spinners), buildSites3(this.physics, this.lamps, this.heart.rootSamples)]; for (const g of sites) { g.updateMatrixWorld(true); bakeLampLight(g, this.lamps.lamps); } this.gfx.scene.add(...sites);
      this.gfx.scene.add(batchStatic(sites, 'sites:batch')); } await lap('sites');   // lane T: one draw per material (batch.ts)
    this.physics.label = 'heartwood';
    placeHeartLocs(); placeMineLocs();
    this.gfx.scene.add(await buildHeartwood(this.physics,this.lamps,undefined,heartPart,heart));
    if (heartPart === 'all') this.loaded.add('heartwood');
    await lap('heartwood');
    this.physics.label = 'mines';
    if (!initial || initial.has('mines')) await this.ensureRealm('mines');
    await lap('mines');
    this.physics.label = 'canopy';
    { const c = buildCanopy(this.physics, this.lamps);
      const occlusion = this.canopyOcclusion = new CanopyOcclusion();
      occlusion.enabled = !cullOff('canopyocc');
      const town = batchStatic([c], 'canopy:batch', {chunk: CANOPY_CHUNK, occlusion});
      this.gfx.scene.add(c, town); occlusion.finish();
      this.gfx.afterWorld = (r,cam) => occlusion.afterWorld(r, cam, town.visible);
    } await lap('canopy');
    await Promise.all(pending); await lap('textures');
    const finish=async()=>{
      if(underground){await this.scatter.build(this.gfx.quality.phone);await Promise.all(pending);}
      this.forest.finish(this.gfx.renderer); await lap('forest');
      installCulling(this.gfx,[this.forest.group,this.scatter.group]);
      this.colliders(); await lap('colliders');
      if(underground){
        this.finishSurface=undefined;
        for(const realm of ['forest','canopy'] as const){
          this.loaded.add(realm);
          this.onRealmReady?.(realm,this.forest.group);
        }
      }
    };
    // The surface's doors, ride paths, posts and decks already exist. Build
    // its hidden trees, scatter and ground collision under the first exit fade.
    if(underground){
      this.loaded.delete('forest'); this.loaded.delete('canopy'); this.finishSurface=finish;
    }else await finish();
  }

  /** The surface's solids (src/world/solidworld.ts: the tests build the same). */
  private colliders(): void {
    placeSurfaceSolids(this.physics, { trees: this.forest.all, scatter: this.scatter.solids, heartRoots: this.heart.rootSamples });
  }

  update(cam: THREE.Camera, dt: number): void {
    for (const s of this.spinners) s.group.rotation[s.axis] += s.speed * dt;
    this.sky.mesh.position.copy(cam.position);
    this.sky.update(this.gfx.fog);
    if(!this.finishSurface){this.forest.update(cam.position);this.scatter.update(cam.position);}
    this.atmos.update(this.gfx.height * this.gfx.pixelRatio, 1);
  }

  // ------------------------------------------------------------------ queries (WorldQuery for the AI)
  floorY(x: number, yHint: number, z: number): number | null {
    // doorways of settlement buildings are warded: no floor for a creature there
    const hit = this.physics.raycast(this.o.set(x, yHint + 1.5, z), World.DOWN, 7, Layer.World | Layer.Ward);
    return hit ? hit.point.y : null;
  }
  los(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    this.d.set(bx - ax, by - ay, bz - az);
    const len = this.d.length();
    if (len < 0.01) return true;
    this.d.multiplyScalar(1 / len);
    return !this.physics.raycast(this.o.set(ax, ay, az), this.d, len, Layer.World);
  }
  waterY(x: number, z: number): number { return waterLevel(x, z); }

  /** Creatures stand on the terrain, the mine and Heartwood shells and authored decks; never on roofs, rocks or props. */
  walkable(handle: number, tag: unknown): boolean {
    let w = this.walk.get(handle);
    if (w === undefined) { w = tag === 'ground' || DECKS.has(handle) || this.physics.isMesh(handle); this.walk.set(handle, w); }
    return w;
  }
  private readonly walk = new Map<number, boolean>();
  /** Support under a disc of radius r: a sphere cast down from yTop for `depth` m, refined by a centre ray. */
  ground(x: number, yTop: number, z: number, depth: number, r: number, out: GroundHit): boolean {
    const pr = Math.max(0.08, Math.min(0.3, r * 0.6));
    const o = this.o.set(x, yTop + pr, z);
    const sh = this.physics.sphereCast(o, World.DOWN, pr, depth, Layer.World);
    if (!sh) return false;
    const y = o.y - sh.dist - pr, walk = this.walkable(sh.collider, sh.tag);
    out.y = y; out.walkable = walk; out.nx = sh.normal.x; out.ny = sh.normal.y; out.nz = sh.normal.z;
    // the centre ray gives the true height and the face normal (a sphere on an edge reports a fake
    // one), unless what the sphere rests on is a roof, rock or prop standing proud of it: then that is
    // what the body would stand on
    const rh = this.physics.raycast(this.o.set(x, yTop + pr, z), World.DOWN, depth + pr * 2 + 0.05, Layer.World);
    if (rh && y - rh.point.y < 0.2 && rh.point.y - y < 0.2) {
      const rw = this.walkable(rh.collider, rh.tag);
      if (rw && (walk || y - rh.point.y < 0.05)) { out.y = rh.point.y; out.walkable = true; out.nx = rh.normal.x; out.ny = rh.normal.y; out.nz = rh.normal.z; }
    }
    if (out.ny < 0) { out.nx = -out.nx; out.ny = -out.ny; out.nz = -out.nz; }
    return true;
  }
  /** How far a creature body (a capsule of radius r from y0 to y1 above the feet) moves along unit (dx, dz) before it touches the world. */
  sweep(x: number, y: number, z: number, r: number, y0: number, y1: number, dx: number, dz: number, dist: number): number {
    const hh = Math.max(0, (y1 - y0) / 2 - r);
    const hit = this.physics.capsuleCast(x, y + (y0 + y1) / 2, z, hh, r, dx, 0, dz, dist, Layer.World | Layer.Ward);   // a warded doorway stops a creature like a wall
    return hit ? hit.dist : dist;
  }
  /** True when a creature body (spheres of radius r from y0 to y1 above the feet) overlaps nothing in the world. */
  clear(x: number, y: number, z: number, r: number, y0: number, y1: number): boolean {
    let hit = false;
    const n = Math.max(1, Math.ceil((y1 - y0 - 2 * r) / r) + 1);
    for (let i = 0; i < n && !hit; i++) {
      const cy = y + y0 + r + (n > 1 ? (i / (n - 1)) * Math.max(0, y1 - y0 - 2 * r) : 0);
      this.physics.overlapSphere(this.o.set(x, cy, z), r, Layer.World, () => { hit = true; });
    }
    return !hit;
  }
  loc(id: string): Vec3 | undefined { return locPos(id); }
  spawnFloorReady(id: string): boolean {
    const place = loc(id);
    return !!place && this.readyAt(place.realm, place.pos.y);
  }
  surfaceOf(tag: unknown): Surface { return tag === 'wood' || tag === 'stone' || tag === 'metal' || tag === 'leaf' ? tag : 'ground'; }
}
