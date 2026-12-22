import { audio } from '../../../cuts/audio.ts';
import { COL } from '../../../cuts/fx.ts';
import { gustDrop } from '../../player/gustDrop.ts';
import type { Paint } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import { beam, brass, hemp, PI, SIDES, TAU, V } from '../kitewick/craft.ts';
import { updraftVisual } from '../skyways.ts';
import type { Zone } from '../zone.ts';

const ID = 'shrine_echo';
const height = 16;
const time = 2.24;
const holes = [
  // mouth, bend beyond the overhang, pitch
  [V(-96.3, 410.5, 76.3), V(-105, 428, 68), .72, 5.12],
  [V(-89.4, 409.1, 68.3), V(-98, 427, 59), .96, 5.12],
  [V(-76.1, 410.7, 62.3), V(-87, 427, 52), 1.08, 6.3],
] as const;

/** The high pipes are played by the pilgrim. These answer from below.
 * A blown turn ends in a rising chord over the rock. The crossing above
 * and the clear air between Echo and the clouds stay open to diving. */
export function echoCatch(zone: Zone): void {
  const k = zone.kit(ID);
  const to = zone.pt(ID, -11, -14, .31);
  zone.h.world.addClearing(ID, to.x, to.z, 2.6);
  for (const [mouth, bend, pitch] of holes) {
    const { x, y, z } = mouth;
    const yaw = Math.atan2(-70-x, 96-z);
    const b = k.at(x, y-3.1, z, yaw).b;
    // The rim is a curled sheet. Inside, the flue tapers all the way
    // down to the blue throat. Hoops tie it to twin ledgers in the cliff.
    const age: Paint = { color: [0x386365, 0x80b5ac], kind: 7 };
    const fire: Paint = { color: 0x70efff, kind: 4, emissive: 1.46 };
    b.lathe([[.1,-2.8],[.79,-2.65],[.91,-1.52],[1.28,-.7],[2.32,-.16],
      [2.41,.04],[2.1,.18],[1.14,-.29],[.68,-1.34],[.12,-1.48]], 18, age);
    b.ring(2.3,.148,5,18,brass,0,.088,0);
    b.ring(1.75,.094,5,18,fire,0,.027,0);
    b.cyl(.89,.41,.44,12,fire,0,-1.29,0);
    for (const s of SIDES) {
      b.beam(V(s*1.76,-.41,-.24),V(s*1.62,-.41,17),.39,beam);
      b.beam(V(s*.64,-2.33,0),V(s*1.62,-.52,7),.26,brass);
      b.beam(V(s*1.78,-.14,1.05),V(s*2.81,6.13,13.84),.16,hemp);
    }
    const fine = detail(b,'throughMid');
    for (let i=0;i<12;i++) {
      b.push().rotateY(TAU*i/12);
      b.pole(V(0,-2.52,.74),V(0,-.61,1.26),.074,5,brass,.122);
      b.pole(V(0,-.61,1.26),V(0,-.19,2.27),.118,5,brass,.083);
      b.push().translate(0,.063,2.33).rotateZ(PI/4);
      b.box(.275,.275,.284,i%3?brass:fire);
      b.pop().pop();
    }
    b.ring(.864,.117,5,12,brass,0,-2.18,0);
    fine();
    const air=updraftVisual(zone.h.scene,x,z,y-2.9,y+8.5,3.95,12,Math.floor(pitch*100));
    air.mesh.name='Echo • a singing pipe';
    const path=Array.from({length:25},(_,i)=>gustDrop(V(0,0,0),mouth,to,bend,height,i/24));
    zone.h.world.clearFlyingRocks(path,3.8);
  }
  const passage = V(-80.3,408.97,69.37);
  const overtones = [[1.83,1.28],[1.56,1.44]] as const;
  let answer=0, leaving=false;
  zone.ticks.push((dt, { player:p, fx })=>{
    const v=p.pos;
    if(leaving&&!p.launched) {
      // The narrow flue under the final overhang opens to the west.
      // Clear the shelf at walking height before the upward note.
      leaving=false;
      if(v.distanceToSquared(passage)<1) {
        p.rideGust(to,height,time,false,undefined,V(-97,427,59));
        answer=time;
      }
    }
    if(answer>0){
      const old=answer;
      answer=Math.max(0,answer-dt);
      for(const [beat,pitch] of overtones) if(answer<beat&&old>=beat)
        audio.play('bell_toll',{pos:v,pitch,volume:.42});
    }
    if(answer>0||p.launched||p.ridingSkiff||v.y>414||v.y<404||v.x< -102||v.x> -72||v.z>82||v.z<59)return;
    if(p.mode!=='foot'&&p.mode!=='board'&&p.mode!=='dive')return;
    for(const [mouth,bend,pitch,radius] of holes) {
      if(Math.abs(v.y-mouth.y)>3.95||(v.x-mouth.x)**2+(v.z-mouth.z)**2>radius**2)continue;
      if(v.z>67 && v.x>passage.x && v.y<410.8) {
        p.rideGust(passage,0,.51);
        leaving=true;
      } else {
        answer=time;
        p.rideGust(to,height,time,false,undefined,bend);
      }
      audio.play('bell_toll',{pos:v,pitch,volume:.67});
      fx.ring(v,.42,5,.6,COL.cyan,.45);
      fx.burst(v,24,COL.cyan,8,.075,.65,-3.5);
      break;
    }
  });
}
