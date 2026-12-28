// Loads the baked rock of the zone and dresses it: layered red strata on the
// faces, sand on the flats, soot in the tunnels, raw silver in the deep.
import * as THREE from 'three';
import { noise2 } from '../core/noise.ts';
import { BEDS, BEDS_TOP, COURSES, bedAt, bedTop, isHard } from './beds.ts';
import type { RIVER_Y } from './layout.ts';
import { SUN_DIR } from '../render/atmosphere.ts';
import { lighting } from '../render/lit.ts';
import { sunLine } from './haze.ts';
import { castsStatic } from '../render/shadows.ts';
import { Blocks, piece } from './blocks.ts';
import type { Piece } from './blocks.ts';
import { coarsen } from './coarse.ts';
import { breather, roundedNormals } from './round-normals.ts';
import { holdsStanding, stands } from '../render/standing.ts';

import type { FarManifest } from '../../cuts/types.ts';
import { loadGround } from './world-files.ts';

export interface TerrainManifest {
  far?: FarManifest;
  stream?: { first: number[]; rock: string; sizes: number[] };
  cell: number;
  origin: [number, number, number];
  dims: [number, number, number];
  verts: number;
  indices: number;
  chunks: { g: number; v: number; i: number; vo: number; io: number; min: number[]; max: number[] }[];
  height: { nx: number; nz: number; cell: number; x0: number; z0: number };
  probe: { nx: number; ny: number; nz: number; cell: number; x0: number; y0: number; z0: number };
}

export interface TerrainChunk {
  mesh: THREE.Mesh;
  interior: boolean;
  center: THREE.Vector3;
  radius: number;
  /** Views into the shared buffers, for building colliders. */
  positions: Float32Array;
  indices: Uint16Array;
}

// ---------------------------------------------------------------- strata palette

/**
 * The beds' colours up the rock, 512 m in 2048 texels: beds.ts, which carves the
 * ledges from the same rows. Within a bed each course (what one length of a
 * block's face runs through) has its own tone, with a dark parting at its foot.
 */
export function strataTexture(): THREE.DataTexture {
  const N = 2048;
  const H = BEDS_TOP;
  const data = new Uint8Array(N * 4);
  const c = new THREE.Color();
  const w = new THREE.Color();
  for (let i = 0; i < N; i++) {
    const y = ((i + 0.5) / N) * H;
    const b = bedAt(y);
    c.setHex(BEDS[b]!.c, THREE.SRGBColorSpace);
    // a bed grades a little into the next over its last metre
    const up = bedTop(b) - y;
    if (up < 1 && b + 1 < BEDS.length) c.lerp(w.setHex(BEDS[b + 1]!.c, THREE.SRGBColorSpace), 0.5 * (1 - up));
    let co = 0;
    while (co + 1 < COURSES.length && COURSES[co + 1]!.y <= y) co++;
    const inC = y - COURSES[co]!.y;
    let k = 1 + 0.16 * (noise2(co * 3.7, 5.2)) + 0.07 * noise2(y / 1.3, 4.2);
    if (isHard(b) && inC < 0.45) k *= 0.72;
    c.multiplyScalar(k);
    // store sRGB-encoded so the sampler decodes back to linear
    c.convertLinearToSRGB();
    data[i * 4] = Math.round(Math.min(1, c.r) * 255);
    data[i * 4 + 1] = Math.round(Math.min(1, c.g) * 255);
    data[i * 4 + 2] = Math.round(Math.min(1, c.b) * 255);
    // how far the nearest parting of the courses is, below (+) or above (-), to two metres: the rock's lips are drawn by it
    const over = co + 1 < COURSES.length ? COURSES[co + 1]!.y - y : 99;
    data[i * 4 + 3] = Math.round((Math.max(-2, Math.min(2, inC < over ? inC : -over)) / 4 + 0.5) * 255);
  }
  const tex = new THREE.DataTexture(data, 1, N, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  // (a parting is a third of a metre: from across the canyon it is the mean of its course, not a flicker)
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------- far blocks

/**
 * Set by the render base when it starts (src/base/gfx.ts): `far` (on the phone) gives each far
 * block's whole a coarser body: the error allowed, in metres, by how near the block may be drawn
 * whole (blocks-logic.ts LEVELS).
 */
export const terrainBase: { far: Record<number, number> | null; make?: () => THREE.Material } = { far: null };

// ---------------------------------------------------------------- loading

export class Terrain {
  readonly group = new THREE.Group();
  readonly chunks: TerrainChunk[] = [];
  manifest!: TerrainManifest;
  private heights!: Float32Array;
  /** The outside chunks gathered by far block, each drawn whole when all far (blocks.ts). */
  readonly blocks = new Blocks(false);
  /** The baked probes, four bytes each, sky visibility first (kept for culling: `skyAt`). */
  private sky: Uint8Array | null = null;
  material!: THREE.ShaderMaterial;

  /** The two fields used for placing props. No terrain meshes or GPU objects cross threads. */
  fields() {
    return { manifest: this.manifest, heights: this.heights, sky: this.sky };
  }

  static fromFields(fields: ReturnType<Terrain['fields']>): Terrain {
    const t = new Terrain();
    t.manifest = fields.manifest;
    t.heights = fields.heights;
    t.sky = fields.sky;
    return t;
  }

  /** Paint roads onto the ground (see world/roads.ts). */
  setRoadMask(tex: THREE.Texture): void {
    this.material.uniforms.tRoads!.value = tex;
  }

  /** Only a new game on the train can start before the rest of the rock arrives. */
  finishTrack?: () => Promise<void>;
  finishGround?: () => Promise<void>;

  private requested?: ReturnType<typeof loadGround>;

  /** Both title choices need the same fields and first mesh. Let placement
   * use the fields as soon as they arrive, without waiting for the mesh. */
  prime(opening: Promise<boolean>): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      this.requested = loadGround(undefined, opening, (m, height, probe) => {
        this.manifest = m;
        this.heights = new Float32Array(height);
        this.sky = new Uint8Array(probe);
        resolve();
      }, false);
      // Free a waiting worker if the fields fail. load() still awaits the
      // original request, including a possible later failure of the mesh.
      void this.requested.catch(reject);
    });
  }

  async load(onProgress?: (f: number) => void): Promise<void> {
    onProgress?.(0.1);
    const { manifest: m, buffers, chunks, track, remainder } = await (this.requested ?? loadGround());
    this.requested = undefined;
    this.manifest = m;
    const hBuf = buffers['height.bin']!;
    const probeBuf = buffers['probe.bin']!;
    onProgress?.(0.6);
    this.heights = new Float32Array(hBuf);
    this.sky = new Uint8Array(probeBuf);
    {
      const { nx, nz, cell, x0, z0 } = m.height;
      const line = sunLine(this.heights, nx, nz, cell, SUN_DIR);
      const two = new Uint16Array(nx * nz * 2);
      for (let i = 0; i < line.length; i++) {
        two[i * 2] = THREE.DataUtils.toHalfFloat(line[i]!);
        // (the ground there for sand to run over, or far below where it is a wall)
        const h = this.heights[i]!;
        let steep = 0;
        for (const j of [i - 1, i + 1, i - nx, i + nx]) steep = Math.max(steep, Math.abs((this.heights[j] ?? h) - h));
        two[i * 2 + 1] = THREE.DataUtils.toHalfFloat(steep > 1.6 ? -1000 : h);
      }
      const map = new THREE.DataTexture(two, nx, nz, THREE.RGFormat, THREE.HalfFloatType);
      map.minFilter = map.magFilter = THREE.LinearFilter;
      map.needsUpdate = true;
      lighting.uSunLine.value = map;
      lighting.uSunLineO.value.set(x0 - cell / 2, z0 - cell / 2);
      lighting.uSunLineInv.value.set(1 / (nx * cell), 1 / (nz * cell));
    }

    // the probes: sky seen, and sunlight bounced three ways (base/light.ts reads them)
    const p = m.probe;
    const probe = new THREE.Data3DTexture(this.sky, p.nx, p.ny, p.nz);
    probe.format = THREE.RGBAFormat;
    probe.type = THREE.UnsignedByteType;
    probe.minFilter = THREE.LinearFilter;
    probe.magFilter = THREE.LinearFilter;
    probe.wrapS = probe.wrapT = probe.wrapR = THREE.ClampToEdgeWrapping;
    probe.unpackAlignment = 1;
    probe.needsUpdate = true;
    lighting.uProbe.value = probe;
    lighting.uProbeO.value.set(p.x0 - p.cell / 2, p.y0 - p.cell / 2, p.z0 - p.cell / 2);
    lighting.uProbeInv.value.set(1 / (p.nx * p.cell), 1 / (p.ny * p.cell), 1 / (p.nz * p.cell));

    // installBase already has the material. A second import made startup depend on a 48-byte re-export.
    this.material = terrainBase.make!() as THREE.ShaderMaterial;
    await this.addGround(buffers, chunks, Infinity);
    if (track) this.finishTrack = async () => {
      const rest = await track();
      probe.needsUpdate = true;
      await this.addGround(buffers, rest, 4);
      this.finishTrack = undefined;
    };
    if (remainder) this.finishGround = async () => {
      await this.finishTrack?.();
      const rest = await remainder();
      await this.addGround(buffers, rest, 4);
      this.chunks.sort((a, b) => a.positions.byteOffset - b.positions.byteOffset);
      this.finishGround = undefined;
    };
    onProgress?.(1);
  }

  /** `slice`: the most ms to work before a frame is let through. The country comes in while he plays. */
  private async addGround(buffers: Record<string, ArrayBuffer>, chunks: TerrainManifest['chunks'], slice: number): Promise<void> {
    const breathe = breather(slice);
    const pos = new Float32Array(buffers['terrain.pos.bin']!);
    const att = new Uint8Array(buffers['terrain.att.bin']!);
    const idx = new Uint16Array(buffers['terrain.idx.bin']!);
    const t0 = performance.now();
    const sn = await roundedNormals(pos, idx, chunks, breathe);
    // the fourth byte of the normal: how much of the bright quarter of the sky the point sees
    const west = new Uint8Array(buffers['terrain.west.bin']!);
    for (const c of chunks) for (let i = c.vo; i < c.vo + c.v; i++) sn[i * 4 + 3] = west[i]!;
    console.info(`terrain: rounded normals for ${chunks.reduce((n, c) => n + c.v, 0)} vertices in ${Math.round(performance.now() - t0)} ms`);
    const made: { c: TerrainManifest['chunks'][number]; mesh: THREE.Mesh; positions: Float32Array; indices: Uint16Array; center: THREE.Vector3; radius: number }[] = [];
    const inner: Piece[] = [];
    for (const c of chunks) {
      const positions = pos.subarray(c.vo * 3, (c.vo + c.v) * 3);
      const indices = idx.subarray(c.io, c.io + c.i);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('att', new THREE.BufferAttribute(att.subarray(c.vo * 4, (c.vo + c.v) * 4), 4, true));
      geo.setAttribute('sn', new THREE.BufferAttribute(sn.subarray(c.vo * 4, (c.vo + c.v) * 4), 4, true));
      geo.setIndex(new THREE.BufferAttribute(indices, 1));
      const min = new THREE.Vector3().fromArray(c.min);
      const max = new THREE.Vector3().fromArray(c.max);
      geo.boundingBox = new THREE.Box3(min, max);
      const center = min.clone().add(max).multiplyScalar(0.5);
      const radius = min.distanceTo(max) / 2;
      geo.boundingSphere = new THREE.Sphere(center, radius);
      const mesh = new THREE.Mesh(geo, this.material);
      made.push({ c, mesh, positions, indices, center, radius });
      // (what the land may hide of it is looked for here, a chunk at a time)
      const own = piece(mesh, geo.boundingBox);
      if (c.g === 0) this.blocks.add('ground', own);
      else this.blocks.alone(own), inner.push(own);
      const wait = breathe();
      if (wait) await wait;
    }
    // (these join all at once: what is in the scene but in no block yet is drawn by itself, and that is another program)
    for (const { c, mesh, positions, indices, center, radius } of made) {
      const sphere = mesh.geometry.boundingSphere!;
      mesh.matrixAutoUpdate = false;
      mesh.userData.cost = c.g === 0 ? 'terrain' : 'terrain inside';
      if (c.g === 1) mesh.userData.deep = true; // (render/letgo.ts)
      // the rock outside casts in both ranges, and the near pass may skip a chunk whose shadow
      // cannot be seen (shadows.ts); the inside of the mines casts nothing: its walls see no sky,
      // and with no sky there is no sun to shadow (base/light.ts), while from outside the rock over them
      // is nearer the sun
      if (c.g === 0) castsStatic(mesh, sphere);
      stands(mesh);
      this.group.add(mesh);
      this.chunks.push({ mesh, interior: c.g === 1, center, radius, positions, indices });
    }
    this.inside.push(...inner);
    const wholes = this.blocks.build(() => ({ type: 'mesh', made: (o) => castsStatic(o, (o as THREE.Mesh).geometry.boundingSphere!) }));
    // (`?nohide` draws what the land hides all the same, to check that nothing seen is ever hidden)
    if (!new URLSearchParams(location.search).has('nohide')) Blocks.land = (x, z) => this.heightAt(x, z);
    for (const whole of wholes) {
      whole.userData.cost = 'terrain';
      stands(whole);
      this.group.add(whole);
    }
    holdsStanding(this.group);
    // (and what is done with them, their colliders first, has a frame to itself)
    if (slice < Infinity) await new Promise((r) => setTimeout(r));
    if (terrainBase.far) {
      const t0 = performance.now();
      // (not waited for: the full blocks do till then)
      void coarsen(wholes, terrainBase.far).then(
        (saved) => console.info(`terrain: far blocks coarsened by ${Math.round(saved / 1000)}k triangles in ${Math.round(performance.now() - t0)} ms`),
        (error) => console.warn('Terrain simplifier unavailable. Keeping full blocks.', error),
      );
    }
  }

  /** Height of the highest surface at x, z (bilinear over the baked map). */
  heightAt(x: number, z: number): number {
    const h = this.manifest.height;
    const fx = Math.min(h.nx - 1.001, Math.max(0, (x - h.x0) / h.cell));
    const fz = Math.min(h.nz - 1.001, Math.max(0, (z - h.z0) / h.cell));
    const ix = Math.floor(fx);
    const iz = Math.floor(fz);
    const tx = fx - ix;
    const tz = fz - iz;
    const H = this.heights;
    const a = H[iz * h.nx + ix]!;
    const b = H[iz * h.nx + ix + 1]!;
    const c = H[(iz + 1) * h.nx + ix]!;
    const d = H[(iz + 1) * h.nx + ix + 1]!;
    return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
  }

  /**
   * How much sky a point sees, 0..1, from the baked probes (as the shaders
   * read it: trilinear between probes 10 m apart). 1 before the world loads.
   */
  skyAt(x: number, y: number, z: number): number {
    const S = this.sky;
    if (!S) return 1;
    const p = this.manifest.probe;
    const fx = Math.min(p.nx - 1.001, Math.max(0, (x - p.x0) / p.cell));
    const fy = Math.min(p.ny - 1.001, Math.max(0, (y - p.y0) / p.cell));
    const fz = Math.min(p.nz - 1.001, Math.max(0, (z - p.z0) / p.cell));
    const i = Math.floor(fx);
    const j = Math.floor(fy);
    const k = Math.floor(fz);
    const tx = fx - i;
    const ty = fy - j;
    const tz = fz - k;
    const at = (a: number, b: number, c: number) => S[(((k + c) * p.ny + (j + b)) * p.nx + (i + a)) * 4]!;
    const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
    const v = lerp(
      lerp(lerp(at(0, 0, 0), at(1, 0, 0), tx), lerp(at(0, 1, 0), at(1, 1, 0), tx), ty),
      lerp(lerp(at(0, 0, 1), at(1, 0, 1), tx), lerp(at(0, 1, 1), at(1, 1, 1), tx), ty),
      tz,
    );
    return v / 255;
  }

  /** The inside of the mines, chunk by chunk. */
  private readonly inside: Piece[] = [];
  /** Hide underground chunks that the camera cannot be seeing; draw far blocks of the outside whole. */
  cull(cam: THREE.Vector3): void {
    for (const p of this.inside) {
      const s = (p.o as THREE.Mesh).geometry.boundingSphere!;
      p.want = s.center.distanceTo(cam) < s.radius + 150;
    }
    this.blocks.update(cam);
  }
}
