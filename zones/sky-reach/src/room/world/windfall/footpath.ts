import { smoothstep } from '../../util/noise.ts';
import type { Trail } from '../trails/routes.ts';

/** From the reed bed, bend around the Wind Cup and meet the painted
 * post on the summit. The first stones sit below the waterline. */
const climb:[number,number][]=[
  [4.2,-10],[6.7,-11.3],[10.4,-13.2],[13.2,-16.1],[16.8,-18],
  [18.19,-18.28],[18.9,-18.2],[19.34,-17.59],[19.65,-15.9],
  [20.46,-15.36],[21.9,-15.1],[23.55,-14.45]
];
export const lookoutClimb:Trail={w:1.86,pts:climb.slice(1,-1)};

/** One plane across the inside and outside of the turn. A height
 * interpolated along the centreline makes the short inside lane too
 * steep. Ease up out of the water and cap the slope at 30.1 degrees. */
export function walkUp(x:number,z:number,h:number){
  if(x<1||x>24||z< -22||z> -6)return h;
  let near=16;
  for(let i=1;i<climb.length;i++){
    const [a,b]=climb[i-1], [u,v]=climb[i];
    const dx=u-a,dz=v-b;
    const t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz)));
    const px=a+t*dx-x,pz=b+t*dz-z;
    near=Math.min(near,px*px+pz*pz);
  }
  if(near>=16)return h;
  const u=Math.max(0,x-3.68);
  const grade=Math.min(9.83,-.99+.22*u+.359*(u<1.25?u*u/2.5:u-.625));
  const cut=(1-smoothstep(1.68,3.74,Math.sqrt(near)))*(1-smoothstep(22.36,23.55,x));
  return h+(grade-h)*cut;
}
