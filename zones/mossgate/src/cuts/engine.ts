// Cut: the room's renderer. The world asks it for a scene, the quality level and a few switches it sets every frame.
import { PerspectiveCamera, Scene, type Object3D } from 'three';

/** The room's own "high" level, which is what a desktop gets. */
export const HIGH = { name: 'high', dprCap: 2, msaa: 4, shadowSize: 2048, shadowRange: 70, bloomLevels: 5, grassDensity: 1, drawDistance: 1 } as const;
export const SHADOW_LAYER = 1;
export function castShadow<T extends Object3D>(o: T): T { o.traverse((c) => { c.userData.casts = true; }); return o; }

export class Engine {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(60, 16 / 9, .12, 2400);
  readonly quality = HIGH;
  readonly post: Record<string, number> = {};
  detail = 1;
  shadowsOn = true;
  prepareSurfaceReflection?: (dt: number) => void;
}
