import { Color } from 'three';
import type { Vector3, Object3D } from 'three';
import { smoothstep } from '../util/noise.ts';
import { shared } from './shared.ts';

interface Bulb {
  pos:Vector3;
  size:number;
  color:number;
}
interface Practical {
  anchor?:Object3D;
  local:Vector3;
  now:Vector3;
  color:Color;
  radius:number;
  fire:boolean;
  score:number;
}

const slots=4;
/** Select a handful of lights once per world frame. Lamps stay attached to
 * their actual deck. The fifth neighbour determines the boundary fade. */
export class Lamps {
  private all:Practical[]=[];
  private order:Practical[]=[];
  add(list:readonly Bulb[],anchor?:Object3D){
    for(const l of list){
      if(!(l.size>.5))continue;
      const fire=l.color===0xffb060&&l.size===3;
      const radius=fire?4.55:Math.max(1.88,Math.min(4.66,l.size*1.68));
      const power=fire?3.6:l.color===0xffdb92?1.94:1.48;
      this.all.push({anchor,local:l.pos.clone(),now:l.pos.clone(),color:new Color(l.color).multiplyScalar(power),radius,fire,score:0});
    }
  }
  update(eye:Vector3,time:number){
    const chosen=this.order;
    chosen.length=0;
    let lastAnchor:Object3D|undefined;
    for(const lamp of this.all){
      const parent=lamp.anchor;
      if(parent){
        if(!parent.visible || !parent.parent)continue;
        if(parent!==lastAnchor)parent.updateWorldMatrix(true,false);
        lamp.now.copy(lamp.local).applyMatrix4(parent.matrixWorld);
        lastAnchor=parent;
      }
      const d2=lamp.now.distanceToSquared(eye);
      if(d2>32*32)continue;
      const priority=(lamp.fire?1.54:1)*Math.min(1,lamp.radius*.31);
      const score=priority*(1-smoothstep(18*18,32*32,d2))/(10+d2);
      if(score<=0||chosen.length>slots&&score<=chosen[slots].score)continue;
      lamp.score=score;
      let i=chosen.length;
      if(i>slots)i=slots;
      while(i>0&&chosen[i-1].score<score){chosen[i]=chosen[i-1];i--;}
      chosen[i]=lamp;
    }
    const cut=chosen[slots]?.score??0;
    const pos=shared.uLampPos.value,tint=shared.uLampColor.value;
    shared.uLampCount.value=Math.min(chosen.length,slots);
    for(let i=0;i<slots;i++){
      const v=chosen[i];
      if(!v){tint[i].set(0,0,0);pos[i].set(0,0,0,0);continue;}
      const p=v.now;
      const t=time+p.x*.32+p.z*.171;
      const flicker=v.fire?1+.14*Math.sin(16.2*t)+.08*Math.cos(t*23.7)+.06*Math.sin(t*9.2):1+.025*Math.sin(t*4.7);
      const blend=smoothstep(0,.39,1-cut/v.score)*smoothstep(0,.0005,v.score);
      const c=v.color;
      tint[i].set(c.r,c.g,c.b).multiplyScalar(blend*flicker);
      pos[i].set(p.x,p.y+(v.fire?.058*Math.sin(10.4*t):0),p.z,1/(v.radius*v.radius));
    }
  }
}
