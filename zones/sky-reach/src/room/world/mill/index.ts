import { audio } from '../../../cuts/audio.ts';
import { Group } from 'three';
import { tierAt } from '../artDistance.ts';
import type { TierSwitch, ViewTier } from '../artDistance.ts';
import type { Zone } from '../zone.ts';
import { AXLE, FREIGHT, wheel } from './wheel.ts';
import { loft } from './loft.ts';
import { landings } from './landing.ts';

/** Both rides go through a single building. The mill keeps working
 * after you've left the wind and can be seen from the crew's deck. */
export function installMillstone(z:Zone){
  const root = new Group();
  root.name = 'Millstone • the hanging mill';
  z.h.scene.add(root);
  const levels:TierSwitch[]=[];
  const spin=wheel(z,root,levels);
  loft(z,root,levels);
  landings(z,root);
  z.h.world.clearFlyingRocks([AXLE,FREIGHT],16);
  z.h.world.addClearing('millstone',-82,-99,7);
  z.h.world.addClearing('millstone',-80,-105,3.8);
  z.h.world.addClearing('kitewick',-103,-23,7);
  let last:ViewTier=0,range=0;
  z.h.world.onView.push(eye=>{
    range=eye.distanceTo(AXLE);
    const next=tierAt(last,range,51,119);
    if(next===last)return;
    last=next;
    for(const set of levels)set(next);
  });
  const bearing=AXLE.clone();
  bearing.x+=10.79;
  let engaged=0;
  z.ticks.push((dt,{player,combat,rpg})=>{
    const s=z.windRoads.millstone.state;
    const back=s.vane==='return';
    const angle=spin(dt,s.opened,back,range<111);
    // Sixteen bearing faces carry four slings. The day side clunks
    // under load just as each of the four passes the pinion.
    const tooth=Math.round(angle*8/Math.PI);
    if(tooth===engaged)return;
    engaged=tooth;
    if(s.opened&&tooth%4===0&&player.pos.distanceToSquared(bearing)<44**2
      &&player.alive&&!player.frozen&&!combat.inCombat()&&!rpg.dialog.current){
      audio.play('mill_cradle',{pos:bearing,power:back?1:0});
    }
  });
}
