// Cut: the room's renderer. The world asks it for the quality level, a scene, and who casts a shadow.
import { Scene, type Material, type Mesh, type Object3D } from 'three';

export interface Quality {
  name: 'phone' | 'low' | 'medium' | 'high' | 'ultra'; tier: 'phone' | 'desktop'; maxDpr: number; msaa: number;
  shadowSize: number; shadowRange: number; bloomLevels: number; grass: number; grassRange: number; herd: number;
  trees: number; herdDrawn: number; lod: number; fx: number; ao: number; shafts: number;
}
/** The room's own "high" level, which is what a desktop gets. */
export const HIGH: Quality = {
  name: 'high', tier: 'desktop', maxDpr: 2, msaa: 4, shadowSize: 2048, shadowRange: 56, bloomLevels: 5, grass: 1, grassRange: 150,
  herd: 200, trees: 1, herdDrawn: 150, lod: 1, fx: 2048, ao: 12, shafts: 24,
};
export const pickQuality = (): Quality => HIGH;

export class Engine {
  readonly scene = new Scene();
  readonly quality = HIGH;
  readonly fx: Record<string, number> = {};
  readonly culled = { add(_: Object3D): void { /* the engine culls */ } };
  castShadow(src: Mesh, _material?: Material, _sync?: (proxy: Mesh) => void): Mesh { src.userData.casts = true; return src; }
  removeShadow(src: Object3D): void { src.userData.casts = false; }
}
