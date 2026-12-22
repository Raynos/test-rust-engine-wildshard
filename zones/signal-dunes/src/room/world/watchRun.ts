import { smoothstep } from '../core/math.ts';

// Shared by the cliff, its sand surface, the route and collision. The
// first two marks clear the heightfield before the swept lid turns down.
export const WATCH_RUN = [
  [-29.9, 14.23, -13.65], [-26.8, 14.26, -15.48], [-22.4, 11.42, -17.39],
  [-17.4, 7.04, -18.83], [-12.3, 2.26, -19.20], [-7.2, -2.60, -19.17],
  [-2.3, -7.08, -18.71], [2.0, -10.52, -17.84], [6.3, -12.61, -16.27], [9.7, -13, -14.46],
] as const;

const [,lip,next]=WATCH_RUN;
const length=Math.hypot(next[0]-lip[0],next[2]-lip[2]);
const dx=(next[0]-lip[0])/length, dz=(next[2]-lip[2])/length;

/** Give the first bank a channel cut in the actual mesa cap. The roof of
 * the old cliff continued straight through the slide for almost 5 m. */
export function lowerWatchRim(x:number,y:number,z:number) {
  const across=Math.abs((x-lip[0])*dz-(z-lip[2])*dx);
  const along=(x-lip[0])*dx+(z-lip[2])*dz;
  if(across>=3.64 || along< -2.3 || y<5) return y;
  const target=lip[1]-.48+Math.min(0,along*(next[1]-lip[1])/length);
  const weight=(1-smoothstep(1.64,3.64,across))*smoothstep(-2.3,-.32,along);
  return y-Math.max(0,y-target)*weight;
}
