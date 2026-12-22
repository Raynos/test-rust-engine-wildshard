import type { PMREMGenerator, Texture, WebGLRenderTarget } from 'three';

export type RoomReflection = 'vault-works' | 'vault-exam' | 'titan-hall';

/** Pre-filter the captured room once on entry. The three small targets can be reused on the return walk. */
export class InteriorReflections {
  private maps = new Map<RoomReflection, WebGLRenderTarget>();
  private loading = new Set<RoomReflection>();
  private retryAt = new Map<RoomReflection, number>();

  get(room: RoomReflection, pmrem: PMREMGenerator): Texture | null {
    const target = this.maps.get(room);
    if (target) return target.texture;
    if (this.loading.has(room) || performance.now() < (this.retryAt.get(room) ?? 0)) return null;
    this.loading.add(room);
    void this.load(room, pmrem).catch(error => {
      console.warn('Room reflection unavailable', room, error);
      this.retryAt.set(room, performance.now() + 30_000);
    }).finally(() => this.loading.delete(room));
    return null;
  }

  private async load(room: RoomReflection, pmrem: PMREMGenerator) {
    const { HDRLoader } = await import('three/examples/jsm/loaders/HDRLoader.js');
    const source = await new HDRLoader().loadAsync('tex/' + room + '-radiance.hdr');
    try {
      const target = pmrem.fromEquirectangular(source);
      target.texture.name = room;
      this.maps.set(room, target);
    } finally {
      source.dispose();
    }
  }
}
