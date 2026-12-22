import type { Kit } from '../kit.ts';
import { TAU, V } from '../kitewick/craft.ts';

export const stair = [
  [0,1.05],[4.067,1.05],[5.167,.65],[6.517,.65],[7.627,.2],[7.992,.2],[14.432,-2.768],[14.968,-3.139],
] as const;

export const at = (r:number,angle:number,y:number)=>V(r*Math.sin(angle),y,r*Math.cos(angle));

export function stairSupport(k: Kit): void {
  k.walkSurface='stone';
  const walk=k.walk;
  const n=36;
  const cap=V(0,stair[0][1],0), low=V(0,stair[stair.length-1][1],0);
  const clear={color:0};
  for(let i=0;i<n;i++){
    const a=i*TAU/n, b=(i+1)*TAU/n;
    let p=at(stair[1][0],a,cap.y), q=at(stair[1][0],b,cap.y);
    walk.tri(cap,p,q,clear);
    for(let j=2;j<stair.length;j++){
      const [r,y]=stair[j];
      const t=at(r,a,y),v=at(r,b,y);
      walk.quad(p,t,v,q,clear);
      p=t; q=v;
    }
    walk.tri(low,q,p,clear);
  }
}
