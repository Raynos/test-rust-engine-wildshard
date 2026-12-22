// The sleeping summit uses the same surveyed points, diagonal and clipping
// threshold as the fracturing skin. One collider is removed from play as soon
// as the surface breaks. Loading a world after the wake skips it too.
import { G } from '../core/g.ts';
import { addStaticTrimesh } from '../core/physics.ts';
import { CELL, ridgeSurvey, ridgeYaw, surveyHeight, TOE, X0, Z0 } from '../entities/ridge.ts';
import { SLEEPER } from './zone.ts';

const C=Math.cos(ridgeYaw),S=Math.sin(ridgeYaw);
export function sleepingGround() {
  const {nx,nz,h} = ridgeSurvey();
  const {x,z}=SLEEPER;
  const y=G.terrain.heightAt(x,z);
  const remap=new Uint32Array(nx*nz);
  const pos:number[]=[], idx:number[]=[];
  function point(i:number) {
    if(!remap[i]) {
      const u=X0+(i%nx)*CELL, v=Z0+Math.floor(i/nx)*CELL;
      pos.push(x+u*C+v*S,y+Math.max(h[i],TOE-6),z-u*S+v*C);
      remap[i]=pos.length/3;
    }
    return remap[i]-1;
  }
  for(let j=0;j<nz-1;j++) for(let i=0;i<nx-1;i++) {
    const k=j*nx+i;
    if(Math.max(h[k],h[k+1],h[k+nx],h[k+nx+1])<TOE)continue;
    const a=point(k),b=point(k+1),c=point(k+nx),d=point(k+nx+1);
    idx.push(a,c,b,b,c,d);
  }
  const body=addStaticTrimesh(Float32Array.from(pos),Uint32Array.from(idx));
  let solid=true;
  return {
    x,y,z,yaw:ridgeYaw,handle:body.handle,
    get solid(){return solid;},
    solidWhileAsleep(sleeping:boolean){body.setEnabled(sleeping);solid=sleeping;},
    surface(wx:number,wz:number){
      if(!solid)return -Infinity;
      const dx=wx-x,dz=wz-z;
      if(dx*dx+dz*dz>66*66)return -Infinity;
      const local=surveyHeight(C*dx-S*dz,S*dx+C*dz);
      return local<TOE ? -Infinity : y+local;
    }
  };
}
