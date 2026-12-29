import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { refineScan } from '../gfx/paint-stream.ts';
import { loadstats } from '../core/loadstats.ts';
import { Rng, lerp, smooth } from '../core/util.ts';
import type { Game } from '../../cuts/types.ts';
import { loadGeometry, modelUrl } from '../gfx/models.ts';
import { CAMPS, ELITES } from '../data/enemies.ts';
import { FLORA_KEEPOUT, freeGround } from './flora.ts';
import { HALF, bandAt, ridgeAt, roadDist } from './layout.ts';
import type { Terrain } from './terrain.ts';

interface Site {
  x: number;
  z: number;
  nx: number;
  nz: number;
  length: number;
  depth: number;
  height: number;
  slope: number;
  /** not built: the ground under it is stepped */
  skip?: boolean;
}

/** Use the exposed downhill face. The apron and the back of the scan return
 * beneath the actual heightfield, including at both ends of a dipping bed. */
function fitFace(source: THREE.BufferGeometry, site: Site, terrain: Terrain) {
  const geo = source.clone(),
    position = geo.getAttribute('position');
  const { x, z, nx, nz, length, depth, height } = site;
  // Reflection varies which end of the coastal exposure comes first. Reverse
  // the winding as well so each reflected cliff still faces out of the hill.
  if (length < 0 && geo.index) {
    const index = geo.index;
    for (let i = 0; i < index.count; i += 3) {
      const b = index.getX(i + 1);
      index.setX(i + 1, index.getX(i + 2));
      index.setX(i + 2, b);
    }
  }
  const edgeWeight = geo.getAttribute('_edge');
  const horizontal = Math.sqrt(1 - site.slope * site.slope);
  for (let i = 0; i < position.count; i++) {
    const u = position.getX(i),
      h = position.getY(i),
      v = position.getZ(i);
    // The surveyed vertical axis follows the receiving slope, so a hollow in
    // the terrain can never leave the back of an entire panel hanging in air.
    const up = (h - 4.5) * height,
      uphill = (up * site.slope) / Math.max(0.35, horizontal);
    const wx = x + nz * u * length - nx * uphill,
      wz = z - nx * u * length - nz * uphill;
    const relief = 0.2 + (v - 0.45) * 0.25 * depth + 0.17 * Math.sin(u * 0.38 + h * 0.46);
    const margin = smooth(0, 1, edgeWeight.getX(i));
    const offset = lerp(-0.54, Math.max(-0.36, Math.min(0.94, relief)), margin);
    position.setXYZ(
      i,
      wx + nx * horizontal * offset,
      terrain.h(wx, wz) + site.slope * offset,
      wz + nz * horizontal * offset,
    );
  }
  geo.computeVertexNormals();
  geo.deleteAttribute('tangent');
  return geo;
}

function exposures(terrain: Terrain) {
  const rng = new Rng(337093),
    normal = new THREE.Vector3(),
    sites: Site[] = [];
  for (let z = -HALF + 13; z < HALF - 8; z += 12)
    for (let x = -HALF + 13; x < HALF - 8; x += 12) {
      const wx = x + rng.range(-3, 3),
        wz = z + rng.range(-3, 3);
      const edge = HALF - Math.max(Math.abs(wx), Math.abs(wz));
      if (edge > 31 && ridgeAt(wx, wz) < 1.5) continue;
      if (bandAt(wx, wz)?.id === 3 || terrain.h(wx, wz) < 3.8) continue;
      terrain.normal(wx, wz, normal);
      if (normal.y > 0.88 || normal.y < 0.26) continue;
      const hyp = Math.hypot(normal.x, normal.z),
        nx = normal.x / hyp,
        nz = normal.z / hyp;
      const length = rng.range(0.38, 0.69),
        depth = rng.range(0.68, 1.04),
        height = rng.range(0.69, 1.04);
      // Keep the complete exposure away from paths, buildings and encounters.
      const clear = [-0.89, 0, 0.89].every((t) => {
        const a = wx + t * 20 * length * nz,
          b = wz - t * 20 * length * nx;
        return (
          freeGround(a, b, 3.8) &&
          roadDist(a, b) > 7 &&
          !FLORA_KEEPOUT.some(([cx, cz, r]) => Math.hypot(a - cx, b - cz) < r + 3.4) &&
          !CAMPS.some((c) => Math.hypot(a - c.x, b - c.z) < c.r + 4.8) &&
          !ELITES.some((e) => Math.hypot(a - e.x, b - e.z) < 9)
        );
      });
      if (!clear || sites.some((s) => Math.hypot(wx - s.x, wz - s.z) < 13)) continue;
      // A panel is draped on the ground point by point. Where the ground is cut into ledges (world/ledges.ts) its
      // triangles span a riser and stand out of the face as blades, so stepped ground gets none. (Such a site keeps
      // its place in the list and its throw of the dice, so every other panel stays where it was.)
      const stepped = [-0.89, 0, 0.89].some((t) => {
        const a = wx + t * 20 * length * nz,
          b = wz - t * 20 * length * nx,
          h0 = terrain.h(a, b);
        return [3, 6, 9].some((d) => Math.abs(terrain.h(a + nx * d, b + nz * d) + terrain.h(a - nx * d, b - nz * d) - 2 * h0) > 2.4);
      });
      sites.push({
        x: wx,
        z: wz,
        nx,
        nz,
        slope: normal.y,
        length: rng.chance(0.5) ? length : -length,
        depth,
        height,
        skip: stepped,
      });
    }
  return sites.filter((s) => !s.skip);
}

let scan: Promise<THREE.Group | undefined> | undefined;
export function loadCliffs() {
  return (scan ??= fetchCliffs());
}

async function fetchCliffs() {
  const path = modelUrl(new URL('models/world/coastal-cliff.glb', document.baseURI).href);
  const job = loadstats.begin(path, 'models', 'coastal cliff');
  try {
    const { scene } = await loadGeometry(path, (e) => job.progress(e.loaded, e.total));
    const near = scene.getObjectByName('Cliff') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    refineScan(near.material, path);
    job.end(true);
    return scene;
  } catch (err) {
    job.end(false);
    console.warn('Could not load the coastal exposures', err);
  }
}

/** Group the fitted scans by cell. The near model and walkable surface share
 * the same triangles. A 245-triangle scarp carries the outline at distance. */
export async function placeEscarpments(game: Game) {
  const scene = await loadCliffs();
  if (!scene) return;
  type Cliff = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  const near = scene.getObjectByName('Cliff') as Cliff,
    far = scene.getObjectByName('Scarp') as Cliff;
  const color = near.material.map!,
    normals = near.material.normalMap!;
  color.anisotropy = 4;
  const terrain = game.terrain.material,
    mat = terrain.clone();
  mat.defines = { ...mat.defines, HIGHLAND_EXPOSURE: 1 };
  mat.onBeforeCompile = (shader, renderer) => {
    terrain.onBeforeCompile(shader, renderer);
    shader.uniforms.uExposureColor = { value: color };
    shader.uniforms.uExposureNormal = { value: normals };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float _edge; varying vec2 vExposureUv; varying float vExposureEdge;',
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvExposureUv=uv; vExposureEdge=_edge;');
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      '#include <common>\nuniform sampler2D uExposureColor, uExposureNormal; varying vec2 vExposureUv; varying float vExposureEdge;',
    );
  };
  mat.customProgramCacheKey = () => 'coastal-limestone';
  const cells = new Map<number, Site[]>();
  for (const site of exposures(game.terrain)) {
    const cell = Math.floor((site.x + HALF) / 55) + 16 * Math.floor((site.z + HALF) / 55);
    if (!cells.has(cell)) cells.set(cell, []);
    cells.get(cell)!.push(site);
  }
  const group = new THREE.Group();
  group.name = 'Coastal limestone exposures';
  for (const sites of cells.values()) {
    const lod = new THREE.LOD();
    for (const s of sites) lod.position.add(new THREE.Vector3(s.x, game.terrain.h(s.x, s.z), s.z));
    lod.position.divideScalar(sites.length);
    for (const [shape, distance] of [
      [near.geometry, 0],
      [far.geometry, 78],
    ] as const) {
      const parts = sites.map((s) => fitFace(shape, s, game.terrain));
      const geometry = mergeGeometries(parts);
      parts.forEach((p) => p.dispose());
      if (!distance)
        game.physics.addTrimesh(
          new Float32Array(geometry.getAttribute('position').array),
          new Uint32Array(geometry.index!.array),
        );
      geometry.translate(-lod.position.x, -lod.position.y, -lod.position.z);
      const mesh = new THREE.Mesh(geometry, mat);
      mesh.castShadow = !distance;
      mesh.receiveShadow = true;
      lod.addLevel(mesh, distance, 0.14);
    }
    group.add(lod);
  }
  game.scene.add(group);
  game.addSystem({
    update() {
      group.visible = !game.interior;
    },
  });
}
