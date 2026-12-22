// Chunked surface extraction for SDF cave levels (see sdf.ts for the scene description).
//
//   const field = scene.build();
//   const chunks = await meshField(field, { cell: 1, chunk: 24, ao: true });
//   for (const c of chunks) group.add(new THREE.Mesh(chunkGeometry(c), caveMaterial));
//
// Meshing runs on a pool of module Workers (cavemesh.worker.ts) when available, otherwise
// time-sliced on the main thread (yielding every budgetMs). Only chunks whose region touches a
// carved acceleration-grid cell are visited; inside a chunk, blocks the SDF proves single-signed
// are skipped hierarchically, so cost scales with surface area, not volume.
//
// Output conventions: positions are WORLD space; front faces (CCW) and normals face the AIR;
// chunks overlap by exactly their shared border vertices, so the union is watertight.

import * as THREE from 'three';
import type { SdfField } from './sdf.ts';
import { ChunkMesher, candidateChunks, makeLattice } from './cavemesh.worker.ts';
import type { CaveChunk, Lattice, WorkerIn, WorkerOut } from './cavemesh.worker.ts';

export type { CaveChunk } from './cavemesh.worker.ts';
export { heightUnder } from './sdf.ts';

export interface MeshOpts {
  /** lattice spacing in metres (default 1.0) */
  cell?: number;
  /** Select lattice chunks by vertical extent before sending work to the pool. */
  heights?: (bottom: number, top: number) => boolean;
  /** cells per chunk side (default 24) */
  chunk?: number;
  /** bake SDF-probe ambient occlusion into attrs.y (default true) */
  ao?: boolean;
  onProgress?: (done: number, total: number) => void;
  /** main-thread slice length before yielding (default 6 ms) */
  budgetMs?: number;
  /** worker count; 0 forces main-thread meshing (default: hardwareConcurrency - 1, max 12) */
  workers?: number;
}

export interface MeshStats { candidates: number; chunks: number; triangles: number; ms: number; workers: number; /** longest main-thread slice (main-thread mode) */ maxSliceMs: number }
/** stats of the most recent meshField() call */
export let lastMeshStats: MeshStats = { candidates: 0, chunks: 0, triangles: 0, ms: 0, workers: 0, maxSliceMs: 0 };
let maxSlice = 0;

export async function meshField(field: SdfField, o: MeshOpts = {}): Promise<CaveChunk[]> {
  const t0 = performance.now();
  const cell = o.cell ?? 1, chunk = Math.max(4, Math.round(o.chunk ?? 24));
  const L = makeLattice(field, cell, chunk, o.ao ?? true);
  let cand = candidateChunks(field, L);
  if (o.heights) {
    const kept: number[] = [];
    for (let i = 0; i < cand.length; i += 3) {
      const bottom = L.min[1] + cand[i+1] * L.chunk * L.cell;
      if (o.heights(bottom,bottom+(L.chunk+1)*L.cell))
        kept.push(cand[i],cand[i+1],cand[i+2]);
    }
    cand = Int32Array.from(kept);
  }
  const total = cand.length / 3;
  const hc = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
  const nw = Math.min(o.workers ?? Math.min(12, Math.max(1, hc - 1)), Math.ceil(total / 4));
  let out: CaveChunk[] | null = null;
  let used = 0;
  maxSlice = 0;
  if (nw > 0 && typeof Worker !== 'undefined') {
    try { out = await meshInWorkers(field, L, cand, nw, o.onProgress); used = nw; }
    catch (e) { console.warn('cavemesh: worker meshing failed, falling back to main thread', e); out = null; }
  }
  if (!out) out = await meshOnMainThread(field, L, cand, o.budgetMs ?? 6, o.onProgress);
  // deterministic order regardless of worker scheduling
  out.sort((a, b) => keyOrder(a.key, b.key));
  let tris = 0;
  for (const c of out) tris += c.indices.length / 3;
  lastMeshStats = { candidates: total, chunks: out.length, triangles: tris, ms: performance.now() - t0, workers: used, maxSliceMs: maxSlice };
  return out;
}

function keyOrder(a: string, b: string): number {
  const pa = a.split(',').map(Number), pb = b.split(',').map(Number);
  return pa[2] - pb[2] || pa[1] - pb[1] || pa[0] - pb[0];
}

function yieldMain(): Promise<void> {
  return new Promise((res) => {
    if (typeof MessageChannel !== 'undefined') {
      const ch = new MessageChannel();
      ch.port1.onmessage = (): void => { ch.port1.close(); res(); };
      ch.port2.postMessage(0);
    } else setTimeout(res, 0);
  });
}

async function meshOnMainThread(field: SdfField, L: Lattice, cand: Int32Array, budget: number, onProgress?: (d: number, t: number) => void): Promise<CaveChunk[]> {
  const m = new ChunkMesher(field, L);
  const out: CaveChunk[] = [];
  const total = cand.length / 3;
  let slice = performance.now();
  for (let q = 0; q < cand.length; q += 3) {
    // step the chunk's resumable mesher so no single task exceeds the budget
    const g = m.steps(cand[q], cand[q + 1], cand[q + 2]);
    let r = g.next();
    while (!r.done) {
      const el = performance.now() - slice;
      if (el > budget) {
        if (el > maxSlice) maxSlice = el;
        onProgress?.(q / 3, total);
        await yieldMain();
        slice = performance.now();
      }
      r = g.next();
    }
    if (r.value) out.push(r.value);
  }
  onProgress?.(total, total);
  return out;
}

function meshInWorkers(field: SdfField, L: Lattice, cand: Int32Array, n: number, onProgress?: (d: number, t: number) => void): Promise<CaveChunk[]> {
  return new Promise((resolve, reject) => {
    const total = cand.length / 3;
    const out: CaveChunk[] = [];
    if (!total) { resolve(out); return; }
    // small batches keep every worker busy until the end; interleaved order spreads dense regions
    const batch = Math.max(1, Math.min(8, Math.floor(total / (n * 6))));
    let next = 0, done = 0, jobId = 0, outstanding = 0, finished = false;
    const workers: Worker[] = [];
    const json = field.toJSON();
    const finish = (err?: unknown): void => {
      if (finished) return;
      finished = true;
      for (const w of workers) w.terminate();
      if (err) reject(err); else resolve(out);
    };
    const feed = (w: Worker): void => {
      if (next >= total) return;
      const cnt = Math.min(batch, total - next);
      const list = cand.slice(next * 3, (next + cnt) * 3);
      next += cnt;
      outstanding++;
      const msg: WorkerIn = { type: 'job', id: jobId++, chunks: list };
      w.postMessage(msg, [list.buffer]);
    };
    for (let i = 0; i < n; i++) {
      const w = new Worker(new URL('./cavemesh.worker.ts', import.meta.url), { type: 'module' });
      workers.push(w);
      w.onerror = (e): void => finish(new Error(e.message || 'worker error'));
      w.onmessage = (e: MessageEvent<WorkerOut>): void => {
        const m = e.data;
        if (m.type === 'error') { finish(new Error(m.message)); return; }
        for (const c of m.chunks) out.push(c);
        outstanding--;
        done += m.count;
        onProgress?.(done, total);
        feed(w);
        if (outstanding === 0 && next >= total) finish();
      };
      const init: WorkerIn = { type: 'init', field: json, lattice: L };
      w.postMessage(init);
    }
    // each worker keeps two jobs in flight to hide message latency
    for (let r = 0; r < 2; r++) for (const w of workers) feed(w);
  });
}

/** BufferGeometry with position, normal and `aCave` (vec2: material id, AO), indexed, with bounds */
export function chunkGeometry(c: CaveChunk): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(c.positions, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(c.normals, 3));
  g.setAttribute('aCave', new THREE.BufferAttribute(c.attrs, 2));
  g.setIndex(new THREE.BufferAttribute(c.indices, 1));
  g.boundingBox = new THREE.Box3(new THREE.Vector3(...c.bounds.min), new THREE.Vector3(...c.bounds.max));
  g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
  return g;
}

/** per-chunk trimesh data for Rapier (`ColliderDesc.trimesh(vertices, indices)`); shares the
 *  chunk's arrays (no copy) */
export function colliderData(chunks: CaveChunk[]): { vertices: Float32Array; indices: Uint32Array }[] {
  return chunks.map((c) => ({ vertices: c.positions, indices: c.indices }));
}
