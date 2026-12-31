import { steady } from '../core/steady.ts';
import type { TerrainManifest } from './terrain.ts';
import type { FarManifest } from '../../cuts/types.ts';
import { MAP_N } from './far.ts';
import { unpackMesh } from './mesh-pack.ts';
import type { Buffers, Chunk } from './mesh-pack.ts';

/** The bake and the loader agree on byte lengths before making any typed views. */
export function groundSizes(m: TerrainManifest) {
  return {
    'terrain.pos.bin': m.verts * 12,
    'terrain.att.bin': m.verts * 4,
    'terrain.idx.bin': m.indices * 2,
    'height.bin': m.height.nx * m.height.nz * 4,
    'probe.bin': m.probe.nx * m.probe.ny * m.probe.nz * 4,
    'terrain.west.bin': m.verts,
  };
}

export function farSizes(f: FarManifest) {
  return {
    'far.pos.bin': f.verts * 16 + f.plain.v * 12,
    'far.att.bin': f.verts * 4,
    'far.idx.bin': (f.indices + f.plain.sectors.reduce((n: number, s: { i: number }) => n + s.i, 0)) * 2,
    'far.map.bin': MAP_N * MAP_N * 4,
  };
}

async function fetchWorld(name: string, packed: boolean): Promise<ArrayBuffer> {
  const url = `${'/'}world/${name}${packed ? '.gz.bin' : ''}`;
  return steady(url, (response) => {
    if (!response.body) throw new Error(`${url}: empty`);
    return packed ? new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : response.arrayBuffer();
  });
}

async function groundFile<T>(name: string, packed: boolean, read: (data: ArrayBuffer) => T): Promise<T> {
  try {
    return read(await fetchWorld(name, packed));
  } catch {
    return read(await fetchWorld(name, !packed));
  }
}

function check(name: string, bytes: number, data: ArrayBuffer): ArrayBuffer {
  if (!bytes || data.byteLength !== bytes) throw new Error(`Wrong length for ${name}`);
  return data;
}

/** Decode integer deltas over the exact IEEE words, including the low bits.
 * No resampling. Preserve the probe array already bound to the 3D texture. */
function decodeFields(data: ArrayBuffer, heights: number, probes: number) {
  const bytes = new Uint8Array(check('fields', heights + probes, data));
  const height = new Uint32Array(heights / 4);
  const h = height.length;
  let prev = 0;
  for (let i = 0; i < h; i++) {
    const delta = bytes[i]! | bytes[h + i]! << 8 | bytes[2 * h + i]! << 16 | bytes[3 * h + i]! << 24;
    prev = (prev + delta) >>> 0;
    height[i] = prev;
  }
  const probe = new Uint8Array(probes), n = probes / 4;
  for (let c = 0; c < 4; c++) {
    const plane = heights + c * n;
    for (let i = 0; i < n; i++) probe[4 * i + c] = bytes[plane + i]!;
  }
  const finish = async () => {
    try {
      const rest = new Uint8Array(check('bounce', n * 3, await fetchWorld('bounce.bin', true)));
      for (let c = 1; c < 4; c++) {
        const plane = (c - 1) * n;
        for (let i = 0; i < n; i++) probe[i * 4 + c]! |= rest[plane + i]!;
      }
    } catch {
      const full = await groundFile('probe.bin', true, data => check('probe', probes, data));
      probe.set(new Uint8Array(full));
    }
  };
  return { height: height.buffer, probe: probe.buffer, finish };
}

interface Ground {
  manifest: TerrainManifest;
  buffers: Buffers;
  chunks: Chunk[];
  track?: () => Promise<Chunk[]>;
  remainder?: () => Promise<Chunk[]>;
}

export async function loadGround(
  packed = typeof DecompressionStream !== 'undefined', opening: boolean | Promise<boolean> = false,
  onFields?: (manifest: TerrainManifest, height: ArrayBuffer, probe: ArrayBuffer) => void,
  stage = false,
): Promise<Ground> {
  const manifest = await groundFile('manifest.json', packed, (data) => {
    const m = JSON.parse(new TextDecoder().decode(data)) as TerrainManifest;
    if (!Array.isArray(m.chunks) || !Object.values(groundSizes(m)).every(n => n > 0)) throw new Error('Invalid terrain manifest');
    return m;
  });
  const buffers: Buffers = {};
  const sizes = groundSizes(manifest);
  const read = async (name: keyof typeof sizes) => {
    buffers[name] = await groundFile(name, packed, data => check(name, sizes[name], data));
  };
  const mesh = ['terrain.pos.bin', 'terrain.idx.bin', 'terrain.att.bin', 'terrain.west.bin'] as const;
  const all = manifest.chunks;
  const stream = packed && manifest.stream;
  let bounce: (() => Promise<void>) | undefined;
  const maps = (async () => {
    if (stage && stream) {
      try {
        const f = decodeFields(await fetchWorld('fields.bin', true), sizes['height.bin'], sizes['probe.bin']);
        buffers['height.bin'] = f.height;
        buffers['probe.bin'] = f.probe;
        bounce = f.finish;
      } catch { /* Missing or older transport. Use the complete baked fields. */ }
    }
    if (!bounce) await Promise.all([read('height.bin'), read('probe.bin')]);
    onFields?.(manifest, buffers['height.bin']!, buffers['probe.bin']!);
  })();
  if (!stream) {
    await Promise.all([maps, ...mesh.map(read)]);
    return { manifest, buffers, chunks: all };
  }

  for (const key of mesh) buffers[key] = new ArrayBuffer(sizes[key]);
  const first = new Set(stream.first);
  const near = all.filter((_, i) => first.has(i));
  const away = all.filter((_, i) => !first.has(i));
  const load = async (name: string, chunks: Chunk[]) => {
    const data = new Uint8Array(await fetchWorld(name, true));
    await unpackMesh(chunks, buffers, data);
  };
  // A missing transport file must leave the ordinary bake usable.
  let complete = false;
  const fallback = async () => {
    await Promise.all(mesh.map(read));
    complete = true;
  };
  const remainder = async () => {
    if (!complete) {
      try { await load('country.bin', away); }
      catch { await fallback(); }
    }
    return away;
  };
  const corridor = async () => {
    try { await load('opening.bin', near); }
    catch { await fallback(); }
  };
  const start = async () => {
    if (stage) {
      try {
        const data = new Uint8Array(await fetchWorld('ride.bin', true));
        const mask = data.subarray(0, near.length);
        if (mask.length !== near.length || !mask.includes(1) || mask.some(b => b > 1)) throw new Error('Invalid ride mask');
        const chunks = near.filter((_, i) => mask[i]);
        const rest = near.filter((_, i) => !mask[i]);
        await unpackMesh(chunks, buffers, data.subarray(mask.length));
        const track = async () => {
          try { await load('track.bin', rest); }
          catch { await corridor(); }
          return rest;
        };
        return { chunks, track };
      } catch { /* Retry with the intact corridor below. */ }
    }
    await corridor();
    return { chunks: near, track: undefined };
  };
  const [, { chunks, track: second }] = await Promise.all([maps, start()]);
  // With no second section (including recovery via the complete corridor)
  // there will be no later trigger to publish the remaining light.
  if (!second) await bounce?.();
  const track = second && (async () => (await Promise.all([second(), bounce?.()]))[0]);
  if (complete) return { manifest, buffers, chunks: all };
  if (await opening) return { manifest, buffers, chunks, track, remainder };
  await track?.();
  await remainder();
  return { manifest, buffers, chunks: all };
}

export async function farFile(name: string, bytes: number): Promise<ArrayBuffer> {
  return groundFile(name, typeof DecompressionStream !== 'undefined', data => check(name, bytes, data));
}
