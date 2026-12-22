/**
 * Builds the zone: islands, the rocks drifting between them, and everything
 * that grows on them.
 */
import { travelLayout } from '../../travel.ts';
import { Box3, Group, Mesh, Vector3 } from 'three';
import type { BufferGeometry, InstancedBufferGeometry, Scene, ShaderMaterial } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Island } from './island.ts';
import type { Biome } from './island.ts';
import { ledgePlant, stoneDef } from './remnant.ts';
import { colonise, gardensOfTheAir } from './driftGarden.ts';
import type { Colony } from './driftGarden.ts';
import { buildLayout, ZONE } from './layout.ts';
import type { ZoneLayout } from './layout.ts';
import { makeTerrainMaterial, propMaterial } from '../render/materials.ts';
import { growLeaves } from '../render/canopy.ts';
import { LAYER_SHADOW } from '../../cuts/engine.ts';
import { underworks } from './underworks.ts';
import { gardens } from './hangingGardens.ts';
import { SceneryBuilder } from './skyline.ts';
import { stageIslandArt, tierAt } from './artDistance.ts';
import type { ViewTier } from './artDistance.ts';
import { MeshBuilder } from '../util/meshBuilder.ts';
import { Rng } from '../util/rng.ts';
import { dressIsland, bush } from './flora.ts';
import type { Clearing, TrunkCollider } from './flora.ts';
import { tread } from './trails/ruts.ts';
import { roads } from './trails/routes.ts';
import { buildGrass, grassFade, grassLod } from '../render/grass.ts';
import type { GrassTuft } from '../render/grass.ts';
import { fbm2, noise2 } from '../util/noise.ts';

export interface IslandView {
  island: Island;
  terrain: Mesh;
  props: Mesh | null;
  /** Grass cells (instanced meshes) for this island. */
  grass: Group | null;
}

interface TerrainCollider {
  vertices: Float32Array;
  indices: Uint32Array;
}

const _n = new Vector3();

export class World {
  readonly group = new Group();
  readonly layout: ZoneLayout;
  readonly islands: Island[] = [];
  readonly byId = new Map<string, Island>();
  readonly views: IslandView[] = [];
  /** Update distance-based art once from the viewer before either render pass. */
  readonly onView: ((cameraPosition: Vector3) => void)[] = [];
  /** Tree trunks, boulders: simple cylinders for physics. */
  readonly trunkColliders: TrunkCollider[] = [];
  /** Per-island no-grow zones registered by structures before dressing. */
  readonly clearings = new Map<string, Clearing[]>();
  private terrainMats = new Map<string, ShaderMaterial>();
  grassDensity = 1;
  /** Every grass cell, island and rock alike: shown only when within the fade distance. */
  private grassCells: Mesh[] = [];
  private grassThin = 1;

  constructor(scene: Scene, opts: { grassDensity?: number } = {}) {
    // Island geometry is baked in world space and this group stays at the origin.
    this.group.matrixAutoUpdate = false;
    this.grassDensity = opts.grassDensity ?? 1;
    this.layout = travelLayout(buildLayout());
    for (const def of this.layout.islands) {
      const isl = new Island(def);
      isl.build();
      this.islands.push(isl);
      this.byId.set(def.id, isl);
    }
    scene.add(this.group);
  }

  private terrainMat(biome: Biome, isl: Island): ShaderMaterial {
    const key = roads[isl.def.id]?.some(path => path.cart) ? isl.def.id : biome;
    let mat = this.terrainMats.get(key);
    if (!mat) {
      mat = makeTerrainMaterial(isl.pal, tread(isl.def));
      this.terrainMats.set(key, mat);
    }
    return mat;
  }

  addClearing(islandId: string, x: number, z: number, r: number): void {
    let list = this.clearings.get(islandId);
    if (!list) this.clearings.set(islandId, (list = []));
    list.push({ x, z, r });
  }

  /** Reserve an authored flight lane before the drifting rocks are built. */
  clearFlyingRocks(points: readonly Vector3[], clearance: number): void {
    this.layout.rocks = this.layout.rocks.filter((rock) => !points.some((p) =>
      Math.hypot(p.x - rock.x, p.y - (rock.y - rock.r), p.z - rock.z) < clearance + rock.r * 1.9,
    ));
  }

  /** Create meshes after structures register their clearings, and return the rock colliders for physics. */
  dress(): TerrainCollider[] {
    for (const isl of this.islands) {
      const def = isl.def;
      const terrain = new Mesh(isl.geometry, this.terrainMat(def.biome, isl));
      terrain.layers.enable(LAYER_SHADOW);
      terrain.matrixAutoUpdate = false;
      this.group.add(terrain);
      const bounds=isl.geometry.boundingSphere!;
      let level:ViewTier=0;
      this.onView.push(eye=>{
        const meters=eye.distanceTo(bounds.center)-bounds.radius;
        const next=tierAt(level,meters,65,205);
        if(next!==level)isl.detail(level=next);
      });

      const rng = new Rng(def.seed * 31 + 7);
      const clear = this.clearings.get(def.id) ?? [];
      let props: Mesh | null = null;
      if (!def.bare) {
        const b = new SceneryBuilder();
        dressIsland(isl, b, rng, clear, this.trunkColliders);
        b.reset();
        gardens(b,isl);
        underworks(b,isl);
        growLeaves(b,this.group,this);
        if (!b.isEmpty()) {
          props = new Mesh(b.build(), propMaterial());
          stageIslandArt(this, def.id, b, props.geometry);
          props.layers.enable(LAYER_SHADOW);
          props.matrixAutoUpdate = false;
          this.group.add(props);
        }
      }
      const grass = def.bare ? null : this.growGrass(isl, rng, clear);
      if (grass) this.addGrass(grass);
      this.views.push({ island: isl, terrain, props, grass });
    }
    return this.buildRocks();
  }

  private addGrass(g: Group): void {
    this.group.add(g);
    for (const c of g.children) this.grassCells.push(c as Mesh);
  }

  private growGrass(isl: Island, rng: Rng, clear: Clearing[]): Group | null {
    const d = isl.def;
    const lush = d.biome === 'storm' ? 0.35 : d.biome === 'crag' || d.biome === 'pirate' ? 0.6 : 1;
    const area = Math.PI * d.r * d.r;
    const count = Math.round(area * 3.4 * this.grassDensity * lush);
    const tufts: GrassTuft[] = [];
    for (let i = 0; i < count; i++) {
      const p = isl.randomFootprint(rng, 0.985);
      const x = p ? d.x + p.lx : d.x;
      const z = p ? d.z + p.lz : d.z;
      const lx = x - d.x;
      const lz = z - d.z;
      if (isl.pathMask(lx, lz, true) > 0.25) continue;
      let skip = false;
      for (const c of clear) {
        const dx = c.x - x, dz = c.z - z;
        if (Math.abs(dx) < c.r && Math.abs(dz) < c.r && Math.hypot(dx, dz) < c.r) {
          skip = true;
          break;
        }
      }
      if (skip) continue;
      if (d.ponds) {
        for (const pd of d.ponds) if (Math.hypot(d.x + pd.x - x, d.z + pd.z - z) < pd.r * 0.98) skip = true;
        if (skip) continue;
      }
      isl.normalAt(x, z, _n);
      if (_n.y < 0.8) continue; // steep = bare rock
      const tall = 0.5 + 0.5 * noise2(x * 0.11, z * 0.11, d.seed + 2);
      // The watch shifts trample the brow between Pim and the stairs.
      // Keep every root in place so the seeded verge stays intact.
      const tread=d.id==='windfall'?Math.min(1,.164+.316*Math.max(0,Math.hypot(lx-26,lz+14)-3.23)):1;
      const y = p ? isl.heightLocal(p.lx, p.lz, p.r01) : d.y;
      tufts.push({
        x,
        y: y - 0.04,
        z,
        scale: tread * (0.36 + tall * 0.4) * rng.range(0.8, 1.25) * ((p?.r01 ?? 0) > 0.9 ? 0.75 : 1),
        rot: rng.range(0, Math.PI * 2),
        tint: 0.5 + fbm2(lx * 0.045 + d.seed, lz * 0.045, d.seed + 40, 3) * 0.5,
        nx: _n.x * 0.8,
        nz: _n.z * 0.8,
      });
    }
    return buildGrass(tufts, isl.pal);
  }

  /** The loose rocks: tiny islands merged into a few meshes per tier. */
  private buildRocks(): TerrainCollider[] {
    const colliders: TerrainCollider[] = [];
    const growth: Colony = { b: new MeshBuilder(), samples: [] };
    const buckets = new Map<string, { geos: BufferGeometry[]; biome: Biome; isl: Island }>();
    const propB = new Map<string, MeshBuilder>();
    const grassT = new Map<string, { tufts: GrassTuft[]; isl: Island }>();
    for (const r of this.layout.rocks) {
      const def = stoneDef(r);
      const biome = def.biome;
      const isl = new Island(def);
      isl.build();
      colliders.push({ vertices: isl.colliderVerts, indices: isl.colliderIndices });
      const key = `${r.tier}:${r.x > 0 ? 1 : 0}:${r.z > 0 ? 1 : 0}`;
      let bk = buckets.get(key);
      if (!bk) buckets.set(key, (bk = { geos: [], biome, isl }));
      bk.geos.push(isl.geometry);

      // a tuft of life on most of them
      const rng = new Rng(r.seed * 97 + 3);
      let pb = propB.get(key);
      if (!pb) propB.set(key, (pb = new MeshBuilder()));
      colonise(growth, isl, pb);
      if (r.r > 2 && rng.chance(0.5)) {
        const p = ledgePlant(isl, rng, 0.61);
        bush(pb, rng, p.x, p.y, p.z, rng.range(0.6, 1.1), { lo: 0x4f8f3a, hi: 0xb4d254 });
      }
      let gt = grassT.get(key);
      if (!gt) grassT.set(key, (gt = { tufts: [], isl }));
      const n = Math.round(Math.PI * r.r * r.r * 1.3 * this.grassDensity);
      for (let i = 0; i < n; i++) {
        const p = ledgePlant(isl, rng, 0.84);
        gt.tufts.push({ x: p.x, y: p.y - 0.093, z: p.z, scale: rng.range(0.34, 0.71), rot: rng.range(0, 6.28), tint: rng.range(0.3, 0.8), nx: 0, nz: 0 });
      }
    }
    for (const [key, bk] of buckets) {
      const merged = mergeGeometries(bk.geos, false);
      if (!merged) continue;
      merged.computeBoundingSphere();
      // Reuse the source islands' boxes for the merged shadow batch.
      merged.boundingBox = new Box3();
      for (const geo of bk.geos) merged.boundingBox.union(geo.boundingBox!);
      const mesh = new Mesh(merged, this.terrainMat(bk.biome, bk.isl));
      mesh.layers.enable(LAYER_SHADOW);
      mesh.matrixAutoUpdate = false;
      this.group.add(mesh);
      for (const g of bk.geos) g.dispose();
      const pb = propB.get(key);
      if (pb) growLeaves(pb,this.group,this);
      if (pb && !pb.isEmpty()) {
        const pm = new Mesh(pb.build(), propMaterial());
        pm.layers.enable(LAYER_SHADOW);
        pm.matrixAutoUpdate = false;
        this.group.add(pm);
      }
      const gt = grassT.get(key);
      if (gt && gt.tufts.length) {
        const gm = buildGrass(gt.tufts, gt.isl.pal);
        if (gm) this.addGrass(gm);
      }
    }
    gardensOfTheAir(growth, this);
    return colliders;
  }

  /** Per-frame: hide grass cells wholly beyond the fade distance (the shader has shrunk them to nothing). */
  update(camPos: Vector3): void {
    for (const view of this.onView) view(camPos);
    const far = grassFade.value.y;
    const thin = grassLod.density;
    const rethin = thin !== this.grassThin;
    this.grassThin = thin;
    for (const m of this.grassCells) {
      const geo = m.geometry as InstancedBufferGeometry;
      const s = geo.boundingSphere!;
      m.visible = s.center.distanceTo(camPos) - s.radius < far;
      if (rethin) geo.instanceCount = Math.max(1, Math.round((geo.userData.tufts as number) * thin));
    }
  }

  get cloudY(): number {
    return ZONE.cloudY;
  }

  /** Island whose top is under (x,z), nearest below y. */
  islandAt(x: number, z: number, y: number): Island | null {
    let best: Island | null = null;
    let bestY = -Infinity;
    for (const isl of this.islands) {
      const d = isl.def;
      if (Math.abs(x - d.x) > d.r * 1.6 || Math.abs(z - d.z) > d.r * 1.6) continue;
      const ty = isl.topY(x, z);
      if (ty !== null && ty <= y + 2 && ty > bestY) {
        best = isl;
        bestY = ty;
      }
    }
    return best;
  }
}
