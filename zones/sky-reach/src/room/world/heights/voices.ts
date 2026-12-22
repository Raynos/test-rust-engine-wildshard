import { audio } from '../../../cuts/audio.ts';
import type { SfxName } from '../../../cuts/types.ts';
import type { Kit } from '../kit.ts';
import { PI } from '../kitewick/craft.ts';
import type { ZoneCtx } from '../zone.ts';
import { tower } from './arcades.ts';
import type { Temple } from './palette.ts';

const tone:SfxName[]=['ember_hush','gale_strings','echo_whisper'];
const beat=60/76;
const phrases=[
  { notes:[.8,.6,.9,.3], waits:[1.5,2.5,2,5], source:[3,1,3,2] },
  { notes:[0,.25,.5,.75,1], waits:[.25,.5,.375,.5,10.375], source:[0,0,1,2,2] },
  { notes:[1,.5,0], waits:[.75,1.25,12], source:[1,2,3] },
];

/** Register the position of each resonating object before the island
 * builder moves to the next kit. Each phrase comes round a third of
 * a turn farther. The last few beats of every phrase fall silent. */
export function courtMusic(k:Kit,style:Temple) {
  const center=k.world(0,0,0);
  const sources=[0,1,2].map(i=>{
    const t=tower(style,i*3+(style===1?0:2));
    if(style===1){
      const angle=t.a+PI/9;
      const r=10.6*Math.cos(PI/9);
      return k.world(r*Math.cos(angle),9.57,r*Math.sin(angle));
    }
    return k.world(t.x,t.h+(style===0 ? .842 : 2.564),t.z);
  });
  sources.push(k.world(0,style===0?3.576:4.938,0));
  const phrase=phrases[style];
  let left=0,index=0,start=0;
  return (dt:number,ctx:ZoneCtx,lit:boolean,fresh:boolean)=>{
    const {player,rpg,combat}=ctx;
    if(!lit||fresh||player.pos.distanceToSquared(center)>39**2) {
      left=style===0 ? .381 : style===1 ? .712 : .174;
      index=0;
      start=0;
      return;
    }
    left-=dt;
    if(left>0)return;
    if(!player.alive||player.frozen||rpg.dialog.current||combat.inCombat()){
      left=beat*2;
      index=0;
      return;
    }
    const i=phrase.source[index];
    const pos=sources[i===3?i:(i+start)%3];
    audio.play(tone[style],{pos,power:phrase.notes[index]});
    left+=beat*phrase.waits[index++];
    if(index===phrase.notes.length){
      index=0;
      start=(start+1)%3;
    }
  };
}
