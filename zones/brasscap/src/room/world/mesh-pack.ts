// Lossless over the original byte patterns, including all float mantissas.
// Each channel gets its own byte planes so gzip sees the repeated high bytes
// and the short steps between successive indices, not interleaved x/y/z.
import type { TerrainManifest } from './terrain.ts';

export type Chunk = TerrainManifest['chunks'][number];
export type Buffers = Record<string, ArrayBuffer>;

const fields = [
  ['terrain.pos.bin', 3, 4],
  ['terrain.idx.bin', 1, 2],
  ['terrain.att.bin', 4, 1],
  ['terrain.west.bin', 1, 1],
] as const;

export function meshBytes(chunks: Chunk[]): number {
  return chunks.reduce((n, c) => n + c.v * 17 + c.i * 2, 0);
}

/** The same layout walk packs offline and unpacks into the original offsets at load. */
function transferMesh(c: Chunk, buffers: Buffers, packed: Uint8Array, encode: boolean): void {
  if (packed.byteLength !== meshBytes([c])) throw new Error('Incomplete ground data');
  let offset = 0;
  for (const [name, channels, width] of fields) {
    const data = buffers[name]!;
    const words = width === 4 ? new Uint32Array(data) : width === 2 ? new Uint16Array(data) : new Uint8Array(data);
    const size = width === 2 ? c.i : c.v;
    for (let k = 0; k < channels; k++) {
      let p = offset;
      const start = (width === 2 ? c.io : c.vo) * channels + k;
      const end = start + size * channels;
      if (start < 0 || end - channels >= words.length) throw new Error('Invalid ground offsets');
      let prev = 0;
      for (let i = start; i < end; i += channels, p++) {
        if (encode) {
          const delta = words[i]! - prev;
          for (let b = 0; b < width; b++) packed[p + b * size] = delta >>> (b * 8);
        } else {
          let delta = 0;
          for (let b = 0; b < width; b++) delta |= packed[p + b * size]! << (b * 8);
          words[i] = prev + delta;
        }
        prev = words[i]!;
      }
      offset += size * width;
    }
  }
}

export function packMesh(chunks: Chunk[], buffers: Buffers): Uint8Array {
  const data = new Uint8Array(meshBytes(chunks));
  let offset = 0;
  for (const c of chunks) {
    const end = offset + meshBytes([c]);
    transferMesh(c, buffers, data.subarray(offset, end), true);
    offset = end;
  }
  return data;
}

/** Yield between chunks, including on slower phones. Measure actual work, excluding waits. */
export async function unpackMesh(chunks: Chunk[], buffers: Buffers, data: Uint8Array): Promise<void> {
  if (data.byteLength !== meshBytes(chunks)) throw new Error('Incomplete ground data');
  let offset = 0;
  let start = performance.now();
  for (const c of chunks) {
    const end = offset + meshBytes([c]);
    transferMesh(c, buffers, data.subarray(offset, end), false);
    offset = end;
    if (performance.now() - start >= 5) {
      performance.measure('terrain:decode', { start });
      await new Promise(resolve => setTimeout(resolve, 0));
      start = performance.now();
    }
  }
  performance.measure('terrain:decode', { start });
}
