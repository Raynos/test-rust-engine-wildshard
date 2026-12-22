// The same two water surfaces for terrain, travel, placement and rendering.
// Heights on the rim can exceed the plane, so compare against the actual
// feet or floor before treating a location as wet.
import { POOL, POI } from './zone.ts';

type Floor={heightAt(x:number,z:number):number};
export const WELL_RADIUS=POOL.r+2.5;
export const MIRROR_RADIUS=7;
export function mirrorLevel(terrain:Floor) {
  const p=POI.mirror_pool;
  return terrain.heightAt(p.x,p.z)+1.25;
}
export function waterLevel(x:number,z:number,terrain?:Floor) {
  if((x-POOL.x)**2+(z-POOL.z)**2<WELL_RADIUS**2)return POOL.waterY;
  const p=POI.mirror_pool;
  return terrain && (x-p.x)**2+(z-p.z)**2<MIRROR_RADIUS**2?mirrorLevel(terrain):-Infinity;
}
export function immersion(x:number,y:number,z:number,terrain?:Floor) {
  const depth=waterLevel(x,z,terrain)-y;
  return depth>4.5?0:Math.max(0,depth);
}
