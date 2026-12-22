import type { BufferGeometry, Vector3 } from 'three';
import { smoothstep } from '../../util/noise.ts';

/** Build a skin fitting from the very triangles that carry a runner.
 * The physics shell has twelve sides. A rounder approximation at the
 * tail hides both heels. Work once in the bind pose, before normals. */
export function tailFit(shell:BufferGeometry) {
  const v=shell.getAttribute('position'),ix=shell.getIndex()!;
  const plates:Array<{from:number,to:number,x:number,y:number,z:number,
    u:number,h:number,w:number,r:number,t:number,s:number,inv:number}>=[];
  for(let i=0;i<ix.count;i+=3){
    const a=ix.getX(i),b=ix.getX(i+1),c=ix.getX(i+2);
    const x=v.getX(a), y=v.getY(a), z=v.getZ(a);
    const u=v.getX(b)-x,h=v.getY(b)-y,w=v.getZ(b)-z;
    const r=v.getX(c)-x,t=v.getY(c)-y,s=v.getZ(c)-z;
    const det=u*s-r*w;
    const from=z+Math.min(0,w,s),to=z+Math.max(0,w,s);
    if(from>-19||Math.abs(det)<1e-6||y+Math.max(0,h,t)<-15)continue;
    plates.push({from,to,x,y,z,u,h,w,r,t,s,inv:1/det});
  }
  return function fit(p:Vector3,latitude:number) {
    if(p.z>-19||latitude<.397)return;
    let roof=-Infinity;
    for(const f of plates){
      if(p.z<f.from-1e-4||p.z>f.to+1e-4)continue;
      const x=p.x-f.x,z=p.z-f.z;
      const a=(x*f.s-z*f.r)*f.inv;
      const b=(z*f.u-x*f.w)*f.inv;
      if(a<-1e-5||b<-1e-5||a+b>1.00001)continue;
      roof=Math.max(roof,f.y+f.h*a+f.t*b);
    }
    if(roof===-Infinity)return;
    const weight=smoothstep(.397,1.09,latitude)*smoothstep(19,34,-p.z);
    p.y+=weight*(roof-.009-p.y);
  };
}

/** The whale steadies the tail as you land. Carry the hinge behind
 * the rider instead of winding down the swim clock. The tips still
 * scull, and the whole stock resumes its stroke as you walk uphill. */
export function steadyHinge(p:Vector3) {
  const reach=Math.min(61,Math.max(0,-p.z-26));
  const side=1-smoothstep(12,35,Math.abs(p.x));
  const air=1-smoothstep(7.5,29,Math.abs(p.y+9));
  return reach*side*air*(1-smoothstep(95,130,-p.z));
}
