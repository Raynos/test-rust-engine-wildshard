import { smoothstep } from '../core/math.ts';
import { G } from '../core/g.ts';
import { DUNGEON } from './zone.ts';

// The lowest patch in the old funnel lies just east of the map pin.
// Its worn screen is still the walking surface after the sand runs out.
export const SINK_MOUTH={
  x:DUNGEON.entrance.x+1,
  z:DUNGEON.entrance.z+.5,
  grate:2.31,
  // Clipmap displacement and the fixed terrain visibility envelope.
  depth:7.4, edgeSq:8.4, maxCell:1,
};

export function sinkOpen(){
  return !!G.story?.has?.('sink_open')&&!G.dungeon?.inside;
}

export function onSinkScreen(x:number,z:number){
  const m=SINK_MOUTH;
  return (x-m.x)**2+(z-m.z)**2<=m.grate*m.grate && sinkOpen();
}

/** Continue goes straight to the exposed stair. Only the actual cue
 * pulls the edge of the sand down through the screen. */
export function sinkDraw(open:boolean,age:number,quiet=false){
  return !open?0:quiet?1:smoothstep(0,1.21,age);
}
