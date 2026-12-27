// Plain typed arrays cross the thread boundary. No renderer, GPU handles or
// copies of a cell's vertex data are needed in the worker.
import * as THREE from 'three';
import type { BoxReach } from './blocks.ts';

export function packGeometry(g: THREE.BufferGeometry) {
  return {
    attributes: Object.entries(g.attributes).map(([name, a]) => ({ name, data: a.array, size: a.itemSize, normalized: a.normalized })),
    indices: g.index!.array,
    box: g.boundingBox!,
    sphere: g.boundingSphere!,
  };
}

export function unpackGeometry(packet: ReturnType<typeof packGeometry>): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const a of packet.attributes) g.setAttribute(a.name, new THREE.BufferAttribute(a.data, a.size, a.normalized));
  g.setIndex(new THREE.BufferAttribute(packet.indices, 1));
  g.boundingBox = new THREE.Box3().copy(packet.box);
  g.boundingSphere = new THREE.Sphere().copy(packet.sphere);
  return g;
}

export function unpackReach(r: BoxReach): BoxReach {
  return {
    base: r.base, box: new THREE.Box3().copy(r.box), sphere: new THREE.Sphere().copy(r.sphere),
    bands: r.bands.map(b => ({ ...b, box: new THREE.Box3().copy(b.box) })),
  };
}

/** Transfer only the result, never the original fields or pack downloads. */
export function buffersOf(data: unknown): ArrayBuffer[] {
  const buffers = new Set<ArrayBuffer>();
  function visit(value: unknown): void {
    if (!value || typeof value !== 'object') return;
    if (ArrayBuffer.isView(value)) {
      if (value.buffer instanceof ArrayBuffer) buffers.add(value.buffer);
    } else if (value instanceof Map || Array.isArray(value)) {
      for (const v of value.values()) visit(v);
    } else {
      for (const v of Object.values(value)) visit(v);
    }
  }
  visit(data);
  return [...buffers];
}
