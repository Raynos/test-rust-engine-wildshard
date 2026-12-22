import type { Box3, Vector3 } from 'three';
import { SINK_MOUTH } from '../world/sinkMouth.ts';

interface Bed { heightAt(x:number,z:number):number }

// Use rows of the rendered sand mesh itself. Within a clipmap ring,
// vertices 32..49 are outside the hole and before the morph band.
// If the entire projected box is below one such row, its sightlines
// must cross the surface. A single low saddle keeps the whole actor.
export function behindDune(eye:Vector3,bounds:Box3,bed:Bed):boolean{
  const {min,max}=bounds;
  const dx=(min.x+max.x)*.5-eye.x,dz=(min.z+max.z)*.5-eye.z;
  const alongX=Math.abs(dx)>Math.abs(dz);
  const u=alongX?eye.x:eye.z,v=alongX?eye.z:eye.x;
  const sign=(alongX?dx:dz)>0?1:-1;
  const a=((alongX?min.x:min.z)-u)*sign,b=((alongX?max.x:max.z)-u)*sign;
  const near=Math.min(a,b),far=Math.max(a,b);
  // A western camera can reach x = −233 during a normal turn.
  // Stay four metres inside the survey and reject outlying samples below.
  if(near<26 || Math.max(Math.abs(u),Math.abs(v))>246)return false;
  // Leave room for the near plane and the small local track depression.
  if(eye.y<bed.heightAt(eye.x,eye.z)+.7)return false;
  const left=(alongX?min.z:min.x)-v,right=(alongX?max.z:max.x)-v;
  const up=max.y-eye.y;
  for(let cell=.5;cell<=4;cell*=2) {
    const step=cell*2;
    const centre=Math.floor(u/step)*step;
    const cross=Math.floor(v/step)*step;
    for(let i=33;i<=48;i+=5) {
      const row=centre+sign*i*cell, depth=(row-u)*sign;
      if(depth>=near-.6)return false;
      if(Math.abs(row)>248)continue;
      const start=Math.floor((v-cross+left*depth/(left<0?near:far))/cell);
      const end=Math.ceil((v-cross+right*depth/(right<0?far:near))/cell);
      if(start< -49 || end>49 || end-start>20)continue;
      const top=eye.y+up*depth/(up>0?near:far)+.12;
      let covered=true;
      for(let j=start;j<=end;j++){
        const other=cross+j*cell;
        const x=alongX?row:other,z=alongX?other:row;
        if(Math.abs(other)>248 || bed.heightAt(x,z)<=top ||
          (Math.abs(x-SINK_MOUTH.x)<4&&Math.abs(z-SINK_MOUTH.z)<4)) {
          covered=false;
          break;
        }
      }
      if(covered)return true;
    }
  }
  return false;
}
