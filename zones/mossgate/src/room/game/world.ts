// Builds and owns the scenery: land, sky, water, plants, the Hollow, the fires.
import * as THREE from 'three';
import type { GameBus } from '../../cuts/types.ts';
import { smoothstep } from '../core/math.ts';
import type { FireId } from '../data/roster.ts';
import type { Collider, PropSet, Spot } from '../art/kit.ts';
import type { Engine } from '../../cuts/types.ts';
import { Flames, Particles } from '../render/fx.ts';
import { G, LightPool } from '../render/globals.ts';
import { Grass } from '../render/grass.ts';
import { Sky } from '../render/sky.ts';
import { buildWater, prepareLakeReflection, waterAt } from '../render/water.ts';
import { FireSystem } from '../world/fires.ts';
import { buildFlora } from '../world/flora.ts';
import type { TrunkCollider } from '../world/flora.ts';
import { Heights } from '../world/heights.ts';
import { SHAFTS, Under, WELL } from '../world/under.ts';

/** Where a tunnel breaks the surface (the Hollow's well-house, the barrow door): the caves show from here. */
const MOUTH_XZ: [number, number][] = [[WELL[0], WELL[1]], [-186, 178]];
const _throats = MOUTH_XZ.map(() => new THREE.Vector3());
import { buildDressing } from '../world/dressing.ts';
import { buildGiant, GIANT, GIANT_FIRES } from '../world/giant.ts';
import { buildStampedeWall } from '../world/stampede.ts';
import { buildSunkenMill } from '../world/mill.ts';
import { buildUndergrowth } from '../world/undergrowth.ts';
import { eveningSky } from '../world/evening-sky.ts';
import { travel } from '../../travel.ts';
import { buildHollow } from '../world/hollow.ts';
import { buildLandmarks } from '../world/landmarks.ts';
import { Contact } from '../render/contact.ts';
import { LampMap } from '../world/lampmap.ts';
import type { LampSource } from '../world/lampmap.ts';
import { buildCaveVolume, buildMaps, meadowShelter, shadeGroveFloor, WorldMap } from '../world/maps.ts';
import type { Maps } from '../world/maps.ts';
import { LOOK } from '../render/look.ts';
import { GroveShadows } from '../world/grove-shadows.ts';
import { buildTerrain } from '../world/terrainMesh.ts';

export class World {
  readonly H = new Heights();
  protected readonly told = (travel.height = (x: number, z: number): number => this.H.h(x, z));   // travel
  /** the land under the hills */
  readonly caves: Under;
  /** cave floors, roofs and shaft walls, for the physics */
  readonly caveColliders: { verts: Float32Array; idx: Uint32Array }[];
  readonly maps: Maps;
  readonly map: WorldMap;
  readonly lamps: LampMap;
  private lampFires: LampSource[] = [];
  readonly sky = new Sky();
  readonly grass: Grass;
  readonly particles = new Particles();
  readonly flames = new Flames();
  readonly lights = new LightPool();
  readonly fires: FireSystem;
  readonly colliders: Collider[] = [];
  readonly trunks: TrunkCollider[];
  readonly spots = new Map<string, Spot>();
  private flora: ReturnType<typeof buildFlora>;
  private groveShadows?: GroveShadows;
  readonly registerReflectingPatch: ReturnType<typeof prepareLakeReflection>;
  private smokeSpots: Spot[] = [];
  private smokeT = 0;
  /** everything that only shows from under the hills (or down a hole) */
  private underGroups: THREE.Object3D[] = [];
  private underSpheres = new Map<THREE.Object3D, THREE.Sphere>();
  private caveGroup!: THREE.Group;
  /** everything that lives up in the daylight: hidden when you are deep under it */
  private surfaceGroups: THREE.Object3D[] = [];
  /** the glowworms on the cave roofs: `material.uniforms.uSwirl` lifts them off */
  glowworms!: THREE.Points;
  /** the Sunken Mill's wheel: turn it about its x axis */
  millWheel!: THREE.Group;
  /** True while the camera is under the hills. */
  under = false;
  /** the wash of shadow under every living body */
  readonly contact: Contact;

  readonly engine: Engine;
  readonly bus: GameBus;
  constructor(engine: Engine, bus: GameBus) { this.engine = engine; this.bus = bus;
    const t0 = performance.now();
    this.H.bakeSurface();
    this.caves = new Under(this.H);
    this.maps = buildMaps(this.H);
    G.uCaveVolume.value = buildCaveVolume(this.H);
    this.map = new WorldMap(this.H);
    this.lamps = new LampMap(this.H);
    const scene = engine.scene;
    // (on a stair under the hills the wash lies on the tread a body is drawn on, not on the ramp under the steps)
    this.contact = new Contact(scene, (x, y, z) => { const gy = this.H.ground(x, y, z); return gy + this.caves.treadLift(x, gy, z); });
    scene.add(this.sky.mesh);
    this.flora = buildFlora(this.H);
    this.trunks = this.flora.trunks;
    if (LOOK === 'cel') G.uCopseTex.value = meadowShelter(this.H, this.flora.canopy);
    const rootCover = LOOK === 'cel' ? shadeGroveFloor(this.maps, this.trunks) : undefined;
    const terrain = buildTerrain(this.H, this.maps, rootCover);
    scene.add(terrain);
    const cv = this.caves.build();
    scene.add(cv.group);
    this.caveGroup = cv.group;
    this.caveColliders = cv.colliders;
    this.grass = new Grass(this.H, this.maps, engine.quality.grassDensity);
    scene.add(this.grass.group);
    const water = buildWater(this.H, this.grass.groundTex);
    scene.add(water);
    if (LOOK === 'cel') {
      this.groveShadows = new GroveShadows(this.maps, this.H, this.flora.canopy);
    }
    scene.add(this.flora.field.group);

    this.fires = new FireSystem(this.flames, this.particles, this.map, bus);
    this.surfaceGroups.push(terrain, water, this.grass.group, this.flora.field.group);
    const hollow = this.addProps(buildHollow(this.H), 'hollow');
    this.surfaceGroups.push(hollow, this.addProps(buildLandmarks(this.H), 'landmarks', false, 84), this.addProps(buildDressing(this.H), 'dressing', false, 64));
    this.surfaceGroups.push(this.addProps(buildGiant(this.H), 'giant', true, 48));
    this.surfaceGroups.push(this.addProps(buildStampedeWall(this.H), 'stampede'));
    // the Giant's five cold bowls, boots to crown: the last is the old beacon on his head
    GIANT_FIRES.forEach((id, i) => { const b = GIANT.braziers[i]; this.fires.add(id, b.x, b.y, b.z); });
    { const b = GIANT.braziers[4]; this.spots.set('beacontop:beacon_quarry', { x: b.x, y: GIANT.crown[1], z: b.z, ry: 0 }); }
    this.addProps(this.caves.buildProps(), 'underfires', true);
    const wellhouse = this.addProps(this.caves.buildWellHouse(), 'wellhouse');
    this.surfaceGroups.push(wellhouse);
    if (LOOK === 'cel') G.uEveningShelter.value = eveningSky(this.H,[hollow,wellhouse]);
    this.registerReflectingPatch = prepareLakeReflection(engine, water, [this.sky.mesh,
      ...this.surfaceGroups.filter(group => group !== water && group !== this.grass.group)]);
    const ug = buildUndergrowth(this.H, this.caves);
    for (const [zone, ps] of ug.sets) this.underGroups.push(this.addProps(ps, `under:${zone}`, true, 56));
    this.glowworms = ug.stars;
    const mill = buildSunkenMill(this.H);
    this.underGroups.push(this.addProps(mill.ps, 'under:mill', true));
    this.millWheel = mill.wheel;
    scene.add(mill.wheel);
    this.underGroups.push(mill.wheel);
    this.map.ambient.push(...ug.glows);
    scene.add(ug.stars);
    this.underGroups.push(ug.stars);
    this.map.ambient.push(...this.caves.ambientLights());
    scene.add(this.flames.mesh, this.particles.group);
    console.log(`world built in ${(performance.now() - t0).toFixed(0)}ms`);
  }

  private addProps(ps: PropSet, name: string, bare = false, cell = 0): THREE.Group {
    const group = ps.build(name, bare, cell);
    this.engine.scene.add(group);
    this.colliders.push(...ps.colliders);
    for (const [k, s] of ps.spots) {
      this.spots.set(k, s);
      if (k.startsWith('fire:')) {
        const id = k.slice(5);
        if (id.startsWith('ninewick')) this.flames.list.push(this.wick(s));
        else this.fires.add(id as FireId, s.x, s.y, s.z);
      } else if (k.startsWith('ufire:')) {
        this.fires.add(k.slice(6) as FireId, s.x, s.y, s.z, true);
      } else if (k.startsWith('smoke:')) this.smokeSpots.push(s);
      // a lantern on the surface lays an amber pool (the ones under the hills light the cave map)
      else if (k.startsWith('lamp:') && s.y > this.H.h(s.x, s.z) - 3) {
        // The village lanes have closely spaced lanterns; cool intervals distinguish each pool.
        const reach = name === 'hollow' ? 8.4 : 12;
        this.lamps.fixed.push({ x: s.x, y: s.y, z: s.z, r: 4.6, g: 2.5, b: 0.95, reach });
      } else if (k.startsWith('window:') && s.y > this.H.h(s.x, s.z) - 3) {
        this.lamps.fixed.push({
          x: s.x, y: s.y, z: s.z, r: 6.2, g: 2.87, b: 0.70, reach: 7.5, facing: [Math.sin(s.ry), Math.cos(s.ry)],
        });
      }
    }
    return group;
  }

  /** The nine little wicks burn with the Nine Wicks fire. */
  readonly wicks: ReturnType<Flames['add']>[] = [];
  private wick(s: Spot) {
    const f = { x: s.x, y: s.y, z: s.z, size: 0.9, heat: 0, tint: 0, lean: 0, phase: 0, on: false };
    this.wicks.push(f);
    return f;
  }

  update(dt: number, cam: THREE.Camera, playerPos: THREE.Vector3): void {
    const c = cam.position;
    this.sky.update(dt);
    this.groveShadows?.update(G.uSunDir.value);
    // gusts come and go
    const t = G.uTime.value;
    G.uWind.value.z = 0.75 + 0.35 * Math.sin(t * 0.21) + 0.2 * Math.sin(t * 0.53 + 1.3) + this.sky.overcast * 0.5;
    // Actors can occupy an open shaft while its camera still looks out through open sky.
    const inCut = this.H.isHole(c.x, c.z);
    this.under = this.caves.isUnder(c.x, c.y, c.z) && !inCut;
    G.uCameraCave.value = this.under ? 1 : 0;
    this.sky.cave += (G.uCameraCave.value - this.sky.cave) * Math.min(1, dt * 3);
    this.sky.veil += ((1 - this.map.wakeAt(c.x, c.z)) * 0.9 - this.sky.veil) * Math.min(1, dt * 0.8);
    this.engine.shadowsOn = !this.under;
    // the eye adapts to a view full of sunlit ground, but only in daylight: by night a fire should glare
    this.engine.post.adapt = Math.min(1, Math.max(0, G.uSunDir.value.y * 4)) * (1 - this.sky.cave);
    // the caves only draw when you could see them: from below, or looking down a hole
    const surf = this.H.h(c.x, c.z);
    let hole = false;
    for (const s of SHAFTS) if ((c.x - s.x) ** 2 + (c.z - s.z) ** 2 < 70 * 70) hole = true;
    // (and a mouth's own throat draws from as far off as the cut in the hill can be made out: with the caves away
    // the land's hole there showed the sky through the hill, a pale doorway on the Great Barrow from the Thornring)
    const throats: THREE.Vector3[] = [];
    let viewOfOutside = inCut ? 1 : 0;
    MOUTH_XZ.forEach((m, i) => {
      const d2 = (c.x - m[0]) ** 2 + (c.z - m[1]) ** 2;
      if (d2 < 50 * 50) {
        hole = true;
        if (this.under && d2 < 17 * 17) {
          const distance = Math.hypot(Math.sqrt(d2), c.y - this.H.h(m[0], m[1]));
          viewOfOutside = Math.max(viewOfOutside, 1 - smoothstep(9, 17, distance));
        }
      }
      else if (d2 < 340 * 340) throats.push(_throats[i].set(m[0], this.H.h(m[0], m[1]), m[1]));
    });
    // Opaque roof and bank geometry still occlude the sky while the camera crosses the cut.
    this.sky.revealCaveSky(viewOfOutside);
    const near = this.under || c.y < surf - 2 || hole;
    const see = near || throats.length > 0;
    const atThroat = (sp: THREE.Sphere): boolean => { for (const q of throats) if (sp.distanceToPoint(q) < 22) return true; return false; };
    this.caveGroup.visible = see;
    if (see) {
      const far = this.under ? 300 : near ? 130 : 0;
      for (const o of this.caveGroup.children) {
        const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
        if (!g) continue;
        if (!g.boundingSphere) g.computeBoundingSphere();
        o.visible = g.boundingSphere!.distanceToPoint(c) < far || atThroat(g.boundingSphere!);
      }
    }
    const reach = this.under ? 240 : near ? 105 : 0;
    for (const o of this.underGroups) {
      o.visible = see;
      if (!see) continue;
      // tile by tile: only what is near enough to matter
      const tiles = o.children.length ? o.children : [o];
      for (const t of tiles) {
        let sp = this.underSpheres.get(t);
        if (!sp) {
          const g = (t as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
          if (g && !g.boundingSphere) g.computeBoundingSphere();
          // (a tile with a place of its own, the mill wheel, has no world matrix until its first draw: without this
          // its sphere was measured at the world's origin, and it was culled for good)
          t.updateWorldMatrix(true, false);
          sp = g?.boundingSphere ? g.boundingSphere.clone().applyMatrix4(t.matrixWorld) : new THREE.Box3().setFromObject(t).getBoundingSphere(new THREE.Sphere());
          this.underSpheres.set(t, sp);
        }
        if (t !== o) t.visible = sp.distanceToPoint(c) < reach || atThroat(sp);
        else o.visible = sp.distanceToPoint(c) < reach + 60 || atThroat(sp);
      }
    }
    // deep under the hills nothing of the daylight world can be seen: do not draw it
    const deep = this.under && !hole && c.y < surf - 25;
    for (const o of this.surfaceGroups) o.visible = !deep;

    this.lights.begin();
    this.fires.update(dt, c, this.lights, G.uWind.value, t);
    const nine = this.fires.isLit('downs_ninewicks');
    for (const w of this.wicks) w.on = nine;

    // chimneys
    this.smokeT -= dt;
    if (this.smokeT <= 0) {
      this.smokeT = 0.22;
      for (const s of this.smokeSpots) {
        if ((s.x - c.x) ** 2 + (s.z - c.z) ** 2 > 130 * 130) continue;
        if (Math.random() < 0.6) this.particles.smoke(s.x, s.y, s.z, G.uWind.value.x * G.uWind.value.z, G.uWind.value.y * G.uWind.value.z, 0.75, 0xcfcac2);
      }
    }
    this.map.update();
    // lamp pools: redrawn when a fire is lit or put out; they count by night and in unwoken land, hardly by day
    let sig = '';
    this.lampFires.length = 0;
    for (const f of this.fires.all()) {
      if (!f.lit || f.under) continue;
      sig += f.id + ',';
      const big = f.kind === 'beacon';
      this.lampFires.push({ x: f.pos.x, y: f.pos.y + 0.8, z: f.pos.z, r: big ? 7 : 3.4, g: big ? 3.6 : 1.75, b: big ? 1.2 : 0.6, reach: big ? 40 : 15 });
    }
    this.lamps.update(this.lampFires, sig);
    this.contact.update(c, this.under);
    G.uLamp.value.x = 0.1 + 0.9 * (1 - Math.min(1, Math.max(0, (this.sky.elevation + 0.04) / 0.26)));
    // how much of the night's blue wash lies over the page: none until the sun is down, all of it soon after
    G.uLamp.value.y = Math.min(1, Math.max(0, (0.01 - this.sky.elevation) / 0.13));
    this.grass.update(cam, !this.under, this.engine.detail);
    this.flora.field.update(c, this.engine.quality.drawDistance);
    this.flames.gutter = this.sky.mistfall;
    this.flames.update(dt, c);
    this.particles.update(dt);
  }

  /** Water surface height at a point, or -Infinity. Pass `y` for a body that may be under the hills. */
  waterAt(x: number, z: number, y = 1e9): number {
    if (y < this.H.h(x, z) - 6) return this.caves.waterAt(x, z);
    return waterAt(this.H, x, z);
  }

  /** Call after gameplay has added its own lights for the frame. */
  endLights(): void { this.lights.end(); }
}
