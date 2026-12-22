// Loads the baked rock of the zone and dresses it: layered red strata on the
// faces, sand on the flats, soot in the tunnels, raw silver in the deep.
import { fetch } from '../../cuts/files.ts';
import * as THREE from 'three';
import { noise2 } from '../core/noise.ts';
import type { RIVER_Y } from './layout.ts';
import { lighting } from '../render/lit.ts';
import { castsStatic } from '../render/shadows.ts';
import { Blocks, piece } from './blocks.ts';

export interface TerrainManifest {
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

export function strataTexture(): THREE.DataTexture {
  const N = 2048;
  const H = 512;
  const beds: [number, number][] = [
    [0, 0x33202b],
    [14, 0x4d2a30],
    [40, 0x62302f],
    [60, 0x7c382c],
    [92, 0x93402b],
    // (the cream bed lies 8 m lower than it did: at 119 to 127 it ran at the height of Perdition's
    // street, and the cliff foot behind the pale church was a white wall with nothing to stand off)
    [108, 0xa24a2e],
    [111, 0xdcb08a],
    [119, 0xd3a27a],
    [122, 0xae4a2a],
    [165, 0xb8552f],
    [182, 0xc46236],
    [200, 0xc96c3e],
    [218, 0xd4875a],
    [234, 0xcf7a4a],
    [237, 0x6f2e22],
    [251, 0x7c3524],
    [254, 0xb5522e],
    [300, 0xc4663a],
    // (the top sixty metres of the town's mesas stay red rock under one thin cream bed: run pale from
    // 334 up, half of every mesa over Main Street was a pink sheet where the targets paint orange)
    [334, 0xc96e3e],
    [358, 0xcf7c48],
    [361, 0xdfae86],
    [366, 0xdcaa80],
    [370, 0x74321f],
    [378, 0x80391f],
    [382, 0xc05c36],
    [436, 0xcc7748],
    [440, 0x8a3823],
    [470, 0xa8432a],
    [512, 0x9a3d28],
  ];
  const data = new Uint8Array(N * 4);
  const c0 = new THREE.Color();
  const c1 = new THREE.Color();
  for (let i = 0; i < N; i++) {
    const y = (i / N) * H;
    let b = 0;
    while (b < beds.length - 2 && beds[b + 1]![0] <= y) b++;
    const [ya, ca] = beds[b]!;
    const [yb, cb] = beds[b + 1]!;
    const t = Math.min(1, Math.max(0, (y - ya) / (yb - ya)));
    c0.setHex(ca, THREE.SRGBColorSpace);
    c1.setHex(cb, THREE.SRGBColorSpace);
    c0.lerp(c1, t);
    // fine bedding: thin darker and paler seams
    const fine = noise2(y / 1.3, 4.2);
    const mid = noise2(y / 4.7, 9.1);
    let k = 1 + 0.1 * fine + 0.1 * mid;
    const seam = noise2(y / 0.55, 17.7);
    if (seam > 0.62) k *= 0.8;
    const pale = noise2(y / 2.1, 31.3);
    if (pale > 0.7) c0.lerp(c1.setHex(0xe6c3a0, THREE.SRGBColorSpace), 0.5);
    c0.multiplyScalar(k);
    // store sRGB-encoded so the sampler decodes back to linear
    c0.convertLinearToSRGB();
    data[i * 4] = Math.round(Math.min(1, c0.r) * 255);
    data[i * 4 + 1] = Math.round(Math.min(1, c0.g) * 255);
    data[i * 4 + 2] = Math.round(Math.min(1, c0.b) * 255);
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, 1, N, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------- far blocks

/**
 * Set by the render base when it starts (src/base/gfx.ts): `far` (on the phone) gives each far
 * block's whole a coarser body: the error allowed, in metres, by how near the block may be drawn
 * whole (blocks-logic.ts LEVELS).
 */
export const terrainBase: { far: Record<number, number> | null } = { far: null };

/**
 * A coarser body for each far block of the rock: its triangles simplified (meshoptimizer) to within
 * `err` metres of the full one, with the block's edge held where it is, so it meets its neighbours,
 * whole or in pieces, without a crack. The pieces stay full: only what is drawn from afar changes.
 * The baked chunks repeat a vertex where two meet; welded first, so a seam inside a block is free to go.
 */
/**
 * The ground's rounded normals, one to a vertex (x, y, z in a signed byte each): the mean of the
 * faces that meet there, by area. The rock is drawn by its true facets; these are for what is not
 * faceted in life, loose sand and scree, and for telling ground from wall without the answer
 * jumping from one triangle to the next. The baked chunks repeat a vertex where two meet, so the
 * sums are pooled by place first: no seam shows at a chunk's edge.
 */
function roundedNormals(pos: Float32Array, idx: Uint16Array, chunks: { vo: number; v: number; io: number; i: number }[]): Int8Array {
  const n = pos.length / 3;
  const acc = new Float32Array(n * 3);
  for (const c of chunks) {
    for (let t = c.io; t < c.io + c.i; t += 3) {
      const a = c.vo + idx[t]!;
      const b = c.vo + idx[t + 1]!;
      const d = c.vo + idx[t + 2]!;
      const ax = pos[a * 3]!, ay = pos[a * 3 + 1]!, az = pos[a * 3 + 2]!;
      const ux = pos[b * 3]! - ax, uy = pos[b * 3 + 1]! - ay, uz = pos[b * 3 + 2]! - az;
      const vx = pos[d * 3]! - ax, vy = pos[d * 3 + 1]! - ay, vz = pos[d * 3 + 2]! - az;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const k of [a, b, d]) {
        acc[k * 3] += nx;
        acc[k * 3 + 1] += ny;
        acc[k * 3 + 2] += nz;
      }
    }
  }
  // pool the sums of vertices that stand at one place (to a sixteenth of a metre)
  const first = new Map<number, number>();
  const rep = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    const key = (Math.round(pos[i * 3]! * 16) + 8192) * 1073741824 + (Math.round(pos[i * 3 + 1]! * 16) + 4096) * 32768 + (Math.round(pos[i * 3 + 2]! * 16) + 8192);
    const j = first.get(key);
    if (j === undefined) {
      first.set(key, i);
      rep[i] = i;
    } else {
      rep[i] = j;
      acc[j * 3] += acc[i * 3]!;
      acc[j * 3 + 1] += acc[i * 3 + 1]!;
      acc[j * 3 + 2] += acc[i * 3 + 2]!;
    }
  }
  const out = new Int8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const j = rep[i]!;
    const x = acc[j * 3]!, y = acc[j * 3 + 1]!, z = acc[j * 3 + 2]!;
    const l = Math.hypot(x, y, z) || 1;
    out[i * 4] = Math.round((x / l) * 127);
    out[i * 4 + 1] = Math.round((y / l) * 127);
    out[i * 4 + 2] = Math.round((z / l) * 127);
  }
  return out;
}

async function coarsen(wholes: THREE.Object3D[], far: Record<number, number>): Promise<number> {
  // @ts-expect-error three ships the simplifier without types
  const { MeshoptSimplifier: S } = await import('three/addons/libs/meshopt_simplifier.module.js');
  await S.ready;
  const welds = new Map<ArrayLike<number>, Uint32Array>();
  const weld = (pos: Float32Array): Uint32Array => {
    let w = welds.get(pos);
    if (w) return w;
    w = new Uint32Array(pos.length / 3);
    const seen = new Map<string, number>();
    for (let i = 0; i < w.length; i++) {
      const k = `${pos[i * 3]},${pos[i * 3 + 1]},${pos[i * 3 + 2]}`;
      const j = seen.get(k);
      if (j === undefined) seen.set(k, (w[i] = i));
      else w[i] = j;
    }
    welds.set(pos, w);
    return w;
  };
  let saved = 0;
  for (const o of wholes) {
    const err = far[o.userData.block as number];
    if (!err) continue;
    const geo = (o as THREE.Mesh).geometry;
    const pos = geo.attributes.position!.array as Float32Array;
    const w = weld(pos);
    const src = geo.index!.array;
    const { start, count } = geo.drawRange;
    const idx = new Uint32Array(count);
    for (let i = 0; i < count; i++) idx[i] = w[src[start + i]!]!;
    const [out] = S.simplify(idx, pos, 3, 0, err, ['LockBorder', 'ErrorAbsolute']);
    saved += (count - out.length) / 3;
    geo.setIndex(new THREE.BufferAttribute(out, 1));
    geo.setDrawRange(0, Infinity);
  }
  return saved;
}

// ---------------------------------------------------------------- loading

export class Terrain {
  readonly group = new THREE.Group();
  readonly chunks: TerrainChunk[] = [];
  manifest!: TerrainManifest;
  private heights!: Float32Array;
  /** The outside chunks gathered by far block, each drawn whole when all far (blocks.ts). */
  readonly blocks = new Blocks(false);
  /** The baked sky visibility, 0..254 a probe (kept for culling: `skyAt`). */
  private sky: Uint8Array | null = null;
  material!: THREE.ShaderMaterial;

  /** Paint roads onto the ground (see world/roads.ts). */
  setRoadMask(tex: THREE.Texture): void {
    this.material.uniforms.tRoads!.value = tex;
  }

  async load(onProgress?: (f: number) => void): Promise<void> {
    const base = `${'/'}world/`;
    const bin = async (name: string) => (await fetch(base + name)).arrayBuffer();
    this.manifest = (await (await fetch(base + 'manifest.json')).json()) as TerrainManifest;
    onProgress?.(0.1);
    const [posBuf, attBuf, idxBuf, hBuf, probeBuf] = await Promise.all([
      bin('terrain.pos.bin'),
      bin('terrain.att.bin'),
      bin('terrain.idx.bin'),
      bin('height.bin'),
      bin('probe.bin'),
    ]);
    onProgress?.(0.6);
    const m = this.manifest;
    this.heights = new Float32Array(hBuf);

    // sky-visibility probes
    const p = m.probe;
    this.sky = new Uint8Array(probeBuf);
    const probe = new THREE.Data3DTexture(this.sky, p.nx, p.ny, p.nz);
    probe.format = THREE.RedFormat;
    probe.type = THREE.UnsignedByteType;
    probe.minFilter = THREE.LinearFilter;
    probe.magFilter = THREE.LinearFilter;
    probe.wrapS = probe.wrapT = probe.wrapR = THREE.ClampToEdgeWrapping;
    probe.unpackAlignment = 1;
    probe.needsUpdate = true;
    lighting.uProbe.value = probe;
    lighting.uProbeO.value.set(p.x0 - p.cell / 2, p.y0 - p.cell / 2, p.z0 - p.cell / 2);
    lighting.uProbeInv.value.set(1 / (p.nx * p.cell), 1 / (p.ny * p.cell), 1 / (p.nz * p.cell));

    // the rock's material is the render base's (loaded here, not imported, so the unit tests never load the base)
    const { terrainNode } = await import('../../cuts/rock.ts');
    this.material = terrainNode() as unknown as THREE.ShaderMaterial;
    const pos = new Float32Array(posBuf);
    const att = new Uint8Array(attBuf);
    const idx = new Uint16Array(idxBuf);
    const t0 = performance.now();
    const sn = roundedNormals(pos, idx, m.chunks);
    console.info(`terrain: rounded normals for ${pos.length / 3} vertices in ${Math.round(performance.now() - t0)} ms`);
    for (const c of m.chunks) {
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
      mesh.matrixAutoUpdate = false;
      mesh.userData.cost = c.g === 0 ? 'terrain' : 'terrain inside';
      // the rock outside casts in both ranges, and the near pass may skip a chunk whose shadow
      // cannot be seen (shadows.ts); the inside of the mines casts nothing: its walls see no sky,
      // and with no sky there is no sun to shadow (base/light.ts), while from outside the rock over them
      // is nearer the sun
      if (c.g === 0) castsStatic(mesh, geo.boundingSphere);
      if (c.g === 0) this.blocks.add('ground', piece(mesh, geo.boundingBox));
      this.group.add(mesh);
      this.chunks.push({ mesh, interior: c.g === 1, center, radius, positions, indices });
    }
    const wholes = this.blocks.build(() => ({ type: 'mesh', made: (o) => castsStatic(o, (o as THREE.Mesh).geometry.boundingSphere!) }));
    for (const whole of wholes) {
      whole.userData.cost = 'terrain';
      this.group.add(whole);
    }
    if (terrainBase.far) {
      const t0 = performance.now();
      const saved = await coarsen(wholes, terrainBase.far);
      console.info(`terrain: far blocks coarsened by ${Math.round(saved / 1000)}k triangles in ${Math.round(performance.now() - t0)} ms`);
    }
    onProgress?.(1);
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
    const at = (a: number, b: number, c: number) => S[((k + c) * p.ny + (j + b)) * p.nx + (i + a)]!;
    const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
    const v = lerp(
      lerp(lerp(at(0, 0, 0), at(1, 0, 0), tx), lerp(at(0, 1, 0), at(1, 1, 0), tx), ty),
      lerp(lerp(at(0, 0, 1), at(1, 0, 1), tx), lerp(at(0, 1, 1), at(1, 1, 1), tx), ty),
      tz,
    );
    return v / 255;
  }

  /** Hide underground chunks that the camera cannot be seeing; draw far blocks of the outside whole. */
  cull(cam: THREE.Vector3): void {
    for (const c of this.chunks) {
      if (!c.interior) continue;
      c.mesh.visible = c.center.distanceTo(cam) < c.radius + 150;
    }
    this.blocks.update(cam);
  }
}

/**
 * The desert beyond the baked apron: one great sheet of mesa-top sand running
 * out to the horizon so the zone never looks like an island. Its material is
 * the render base's (src/base/mat.ts `farGroundNode`).
 */
export async function createFarGround(apronMin: number, apronMax: number): Promise<THREE.Mesh> {
  const { farGroundNode } = await import('../../cuts/rock.ts');
  const R = 30000;
  const y = 248.5;
  const xs = [-R, apronMin + 6, apronMax - 6, R];
  const pos: number[] = [];
  for (let i = 0; i < 3; i++) {
    for (let k = 0; k < 3; k++) {
      if (i === 1 && k === 1) continue;
      const x0 = xs[i]!;
      const x1 = xs[i + 1]!;
      const z0 = xs[k]!;
      const z1 = xs[k + 1]!;
      pos.push(x0, y, z0, x0, y, z1, x1, y, z1, x0, y, z0, x1, y, z1, x1, y, z0);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  const mesh = new THREE.Mesh(geo, farGroundNode());
  mesh.frustumCulled = false;
  mesh.renderOrder = -900;
  return mesh;
}
