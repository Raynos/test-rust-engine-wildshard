// Sample the local horizon along the accessible grid directions. Vertical
// scarp meshes wrap around the last column, the distant terrain does not.
// A tangent plane hides nothing. An overhang hides both the sky above a
// sample and, on the underside, the warm ground reflected back up at it.
import * as THREE from 'three';
import { clamp01 } from '../core/math.ts';

const directions=[-1,0, 1,0, 0,-1, 0,1, -1,-1, -1,1, 1,-1, 1,1];
const stride=[1,3,6,11,18];
export function bakeLedgeLight(g:THREE.BufferGeometry,nx:number,wrap:boolean){
  const pos=g.getAttribute('position'),normal=g.getAttribute('normal');
  const ny=pos.count/nx;
  const out=new Uint8Array(pos.count*2);
  const p=pos.array;
  for(let i=0;i<pos.count;i++){
    const x=i%nx,y=(i/nx)|0;
    const x0=p[i*3],y0=p[i*3+1],z0=p[i*3+2];
    const a=normal.getX(i),b=normal.getY(i),c=normal.getZ(i);
    let loss=0, edge=0;
    for(let j=0;j<directions.length;j+=2){
      let up=0, down=0;
      for(let k=0;k<stride.length;k++){
        let u=x+directions[j]*stride[k];
        const v=y+directions[j+1]*stride[k];
        if(v<0||v>=ny)break;
        if(wrap)u=(u+nx)%nx;
        else if(u<0||u>=nx)break;
        const id=(v*nx+u)*3;
        const dx=p[id]-x0,dy=p[id+1]-y0,dz=p[id+2]-z0;
        const dd=dx*dx+dy*dy+dz*dz;
        if(dd<.0001||dd>900)continue;
        const slope=(a*dx+b*dy+c*dz)/(Math.sqrt(dd)*(1+dd*.003));
        up=Math.max(up,slope);
        if(k<3)down=Math.max(down,-slope);
      }
      loss+=up;
      edge+=down;
    }
    out[2*i]=Math.round(255*clamp01((loss-.35)*.242));
    out[2*i+1]=Math.round(255*clamp01((edge-loss*.46-.4)*.26));
  }
  g.setAttribute('aHollow',new THREE.BufferAttribute(out,2,true));
}
