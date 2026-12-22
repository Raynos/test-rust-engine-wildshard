import { lerp, smoothstep } from '../core/math.ts';
import type { UndercroftLayout } from '../../cuts/types.ts';

// The rooms step sideways down the hillside. The grooves are in the
// east wall, the gallery, the parapet and the back of the last flight.
// All four mouths are above head height. The return track is enclosed.
export function balanceGates(L:UndercroftLayout) {
  const hall=L.points.counterweight;
  return [
    {x:hall.x,y:hall.y,z:hall.z,yaw:hall.yaw,room:hall.room},
    {x:75.14,y:-49.5,z:136.7,yaw:Math.PI/2,room:'stair'},
    {x:80.7,y:-64.3,z:161.09,yaw:0,room:'loft'},
    {x:81.22,y:-79.2,z:170.55,yaw:0,room:'chamber'},
  ] as const;
}

// Track distance is in storeys. The two shoes run inside the flared
// bronze recess before the enclosed part of the descent.
export class Counterweight {
  readonly stops:ReturnType<typeof balanceGates>;
  level=0;
  x=0;y=0;z=0;yaw=0;
  station=0;
  travel=0;
  visible=true;
  constructor(L:UndercroftLayout){
    this.stops=balanceGates(L);
    this.set(0);
  }
  set(level:number) {
    this.level=this.travel=level;
    this.locate();
  }
  update(level:number,dt:number) {
    this.level=level;
    const diff=level-this.travel;
    if(!diff)return;
    this.travel+=Math.sign(diff)*Math.min(Math.abs(diff),Math.max(0,dt)/3.65);
    this.locate();
  }
  private locate() {
    const i=Math.min(2,Math.floor(this.travel));
    const a=this.stops[i],b=this.stops[i+1],u=this.travel-i;
    const run=smoothstep(.285,.685,u);
    this.station=u<.5?i:i+1;
    this.visible=u<=.285||u>=.685;
    const drop=smoothstep(0,.28,u),catchUp=smoothstep(.69,1,u);
    const back=.94*(smoothstep(.065,.275,u)-smoothstep(.695,.918,u));
    this.yaw=lerp(a.yaw,b.yaw,run);
    this.x=lerp(a.x,b.x,run)+Math.sin(this.yaw)*back;
    this.z=lerp(a.z,b.z,run)+Math.cos(this.yaw)*back;
    this.y=lerp(a.y-.51*drop,b.y+1.44*(1-catchUp),run);
  }
}
