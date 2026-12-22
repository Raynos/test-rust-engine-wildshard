import type { Vector3 } from 'three';

export const CORE_DURATION=.85, LEVER_DURATION=2.4;

export interface Circuit {
  from:Vector3;
  to:Vector3;
  active:boolean;
  age:number;
}

/** The charge leaves the saddle, clears the two stone steps and enters
 * the lower sleeve. Keep the flying sparks and the luminous wire together. */
export function circuitPoint(p:Vector3,c:Circuit,t:number){
  const {from,to}=c,dx=to.x-from.x,dz=to.z-from.z;
  const r=Math.hypot(dx,dz), end=1-1.75/Math.max(1.75,r);
  const u=t*end;
  const arch=Math.sin(t*Math.PI);
  p.set(from.x+dx*u,from.y+(to.y-from.y)*t+arch*(1.15-.97*t),from.z+dz*u);
  return p;
}
