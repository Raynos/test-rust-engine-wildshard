// Everything that is the place itself: ground, sky, grass, water, trees.

import type * as THREE from 'three';
import type { Engine } from '../../cuts/types.ts';
import { G } from '../gfx/globals.ts';
import { getZone, nearCorner, nearLedgeTrack, nearPad, newSurface, skyRideDist } from './layout.ts';
import type { SurfaceSample, Zone } from './layout.ts';
import { bakeMaps, buildTerrain } from './terrain.ts';
import { Sky } from './sky.ts';
import { Grass } from './grass.ts';
import { buildWater } from './water.ts';
import type { WaterBuild } from './water.ts';
import { Flora } from './flora.ts';
import { Props } from './props.ts';
import { Press } from './press.ts';
import { HAND } from '../gfx/hand.ts';
import { loadCliffKit, loadRockKit } from './rocks.ts';
import { loadTrees } from './trees.ts';
import { loadCampKit } from './camp-kit.ts';
import { Bushes, loadBushKit } from './bushes.ts';
import { Cliffs } from './cliffs.ts';

export class World {
  readonly zone: Zone;
  readonly sky: Sky;
  readonly grass: Grass;
  readonly water: WaterBuild;
  readonly flora: Flora;
  readonly props: Props;
  readonly bushes: Bushes;
  /** (built when their file is in, after the title: src/world/rocks.ts loadCliffKit) */
  cliffs: Cliffs | null = null;
  private surfaceOn = true;
  readonly terrain: ReturnType<typeof buildTerrain>;
  private surf: SurfaceSample = newSurface();
  private pushN = 0;
  /** The pressed grass (the hand's; the plain look has none). */
  private pressed: Press | null = HAND ? new Press() : null;

  private constructor(engine: Engine, zone: Zone) {
    this.zone = zone;
    this.sky = new Sky();
    engine.scene.add(this.sky.mesh);
    this.terrain = buildTerrain(zone, engine.quality.grassRange);
    engine.scene.add(this.terrain.backdrop, this.terrain.mesh);
    this.grass = new Grass(zone, engine.quality);
    engine.scene.add(this.grass.group);
    this.water = buildWater(zone, engine.quality.name);
    engine.scene.add(this.water.group);
    this.flora = new Flora(zone, engine);
    engine.scene.add(this.flora.group);
    // the cliffs (faces over 52 degrees) and the scree below the rock (src/world/cliffs.ts), off the ways; their file
    // comes after the title
    void loadCliffKit().then((k) => {
      if (!k) return;
      this.cliffs = new Cliffs(zone, engine, (x, z) => zone.roadDistAt(x, z) < 5 || nearPad(x, z, 2) || nearLedgeTrack(x, z, 5.5) || skyRideDist(x, z) < 5 || nearCorner(x, z, 2), { top: this.water.fallTop, foot: this.water.fallFoot });
      this.cliffs.group.visible = this.surfaceOn;
      engine.scene.add(this.cliffs.group);
    });
    this.props = new Props(zone, engine);
    engine.scene.add(this.props.group);
    // the bushes and the wood's floor, clear of the trunks (src/world/bushes.ts)
    this.bushes = new Bushes(zone, engine, this.flora.placed);
    engine.scene.add(this.bushes.group);
  }

  /** Hide everything above ground while the rider is in the barrow. */
  setSurface(on: boolean): void {
    this.sky.mesh.visible = on;
    this.terrain.mesh.visible = on;
    this.terrain.backdrop.visible = on;
    this.grass.group.visible = on;
    this.water.group.visible = on;
    this.flora.group.visible = on;
    this.surfaceOn = on;
    if (this.cliffs) this.cliffs.group.visible = on;
    this.props.group.visible = on;
    this.bushes.group.visible = on;
  }

  /** Height you can stand on: the terrain, or a deck above it (the bridge). */
  ground(x: number, z: number): number {
    const h = this.zone.heightAt(x, z);
    const d = this.props.deckAt(x, z);
    return d !== undefined && d > h ? d : h;
  }

  /** Water depth to wade through: none while on a deck. */
  wade(x: number, z: number): number {
    return this.props.deckAt(x, z) !== undefined ? 0 : this.zone.waterDepthAt(x, z);
  }

  static async create(engine: Engine, onProgress?: (f: number) => void): Promise<World> {
    const zone = getZone();
    // the rocks built in Blender, fetched while the maps are made (src/world/rocks.ts)
    const rocks = loadRockKit();
    // and the trees and their maps (src/world/trees.ts)
    const trees = loadTrees(engine.quality.tier === 'phone');
    // and the camp's built things (src/world/camp-kit.ts)
    const camp = loadCampKit();
    // and the bushes (src/world/bushes.ts)
    const bushes = loadBushKit();
    let i = 0;
    for (const _ of bakeMaps(zone)) {
      onProgress?.(Math.min(0.9, ++i * 0.1));
      await new Promise((r) => setTimeout(r, 0));
    }
    await rocks;
    await trees;
    await camp;
    await bushes;
    return new World(engine, zone);
  }

  /** Reused sample: read it before the next call. */
  surface(x: number, z: number): SurfaceSample {
    return this.zone.surfaceAt(x, z, this.surf);
  }

  /** Something pressing the grass down this frame (feet, hooves, bodies). Up to 8. */
  push(x: number, y: number, z: number, radius: number, low = false): void {
    if (this.pushN >= G.uPushers.value.length) return;
    // (low: a beast's push. The grass under it lies nearly flat and dark, so it is seen in grass taller than it
    // is; the shader knows it by a width given negative)
    (G.uPushers.value[this.pushN++] as THREE.Vector4).set(x, y, z, low ? -radius : radius);
  }

  /**
   * Something trod the grass here and it stays trodden a while (a hoof, a foot, a body lying). r: how wide, metres;
   * dx, dz: the way it was going; k: how hard, 0..1.
   */
  press(x: number, z: number, r: number, dx = 0, dz = 0, k = 1): void {
    this.pressed?.stamp(x, z, r, dx, dz, k);
  }

  update(dt: number, cam: THREE.PerspectiveCamera, engine: Engine): void {
    G.uTime.value += dt;
    this.sky.update(dt);
    engine.fx.exposure = this.sky.exposure;
    // the eye in the dark (the engine's lift of the blacks): by night under the open sky, never under a mound
    engine.fx.night = this.surfaceOn ? G.uWeather.value.z : 0;
    this.grass.update(cam);
    this.pressed?.update(dt, cam.position.x, cam.position.z);
    this.flora.update(cam.position);
    this.cliffs?.update(cam.position);
    this.bushes.update(cam);
    this.props.update(dt);
    for (let i = this.pushN; i < G.uPushers.value.length; i++) (G.uPushers.value[i] as THREE.Vector4).set(0, -9999, 0, 0.001);
    this.pushN = 0;
  }
}
