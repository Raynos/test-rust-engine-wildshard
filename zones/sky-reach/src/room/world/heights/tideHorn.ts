import { audio } from '../../../cuts/audio.ts';
import type { Group } from 'three';
import type { MovingPlatform } from '../../../cuts/types.ts';
import { KIND } from '../../util/meshBuilder.ts';
import type { Paint } from '../../util/meshBuilder.ts';
import { PI, SIDES, TAU, brass, ease } from '../kitewick/craft.ts';
import { gilt, night, verde } from './palette.ts';
import type { Site } from '../sites.ts';
import { V } from '../zone.ts';
import type { Zone } from '../zone.ts';
import { mossbackBackY } from '../leviathan/back.ts';

const height = 31;
const crossing = 5.6;
const sea: [number, number, number] = [.34, 2.2, 2.75];

const scale: Paint = {color:[0x247582,0x97f6d5], kind:KIND.metal};
const cheek: Paint = {color:[0xff9651,0xffdc81], kind:KIND.metal};
const vein: Paint = {color:0xffeda1, kind:KIND.glow, emissive:1.68};
const silk: Paint = {color:[0xfa7145,0xffc856],sss:.82};
const {cos,sin} = Math;

/** Flying relatives of the silver fish drying at the Cove. Each
 * shoulder folds and the whole fork of the tail steers on its root. */
function shoal(z: Zone) {
  const spine = z.piece(({b}) => {
    for (let i=0;i<13;i++) {
      const u=PI*i/13,v=PI*(i+1)/13;
      const point=(a:number,r:number)=>V(.154*sin(a)*cos(r),.219*sin(a)*sin(r),.64*cos(a)+.052);
      for(let j=0;j<10;j++) {
        const a=j*TAU/10,d=(j+1)*TAU/10;
        const paint = j>=5 ? cheek : j===0||j===4 ? scale : verde;
        b.quad(point(u,a),point(v,a),point(v,d),point(u,d),paint,true);
      }
    }
    for (const s of SIDES){
      b.blob(.052,.072,.076,1,gilt,.112*s,.036,.413);
      b.blob(.047,.055,.055,1,night,.132*s,.039,.422);
      b.blob(.019,.019,.019,0,vein,.174*s,.056,.441);
      b.pole(V(.131*s,0,.38),V(.161*s,-.015,-.04),.015,5,vein,.026);
      b.pole(V(.161*s,-.015,-.04),V(.079*s,.012,-.55),.026,5,vein,.003);
    }
    b.tri(V(0,.16,.213),V(0,.382,-.246),V(0,.179,-.27),silk,true);
  },false);
  const fork = z.piece(({b})=>{
    b.pole(V(0,0,.14),V(0,0,-.206),.077,7,scale,.039);
    for(const s of SIDES){
      const a=V(0,0,-.028),tip=V(0,.314*s,-.625);
      b.tri(a,tip,V(0,.036*s,-.346),silk,true);
      b.pole(a,tip,.022,4,vein,.005);
    }
  },false);
  spine.add(fork);
  fork.position.z=-.49;
  for (const s of SIDES){
    const fin=z.piece(({b})=>{
      const root=V(0,.047,.05);
      const edge=(i:number)=>V(s*(.986-.149*i),.07+.116*cos(i*.81),-.297-.094*i);
      for(let i=0;i<6;i++){
        const tip=edge(i),next=edge(i+1);
        b.tri(root,tip,next,i===0?cheek:silk,true);
        b.pole(root,tip,i?.011:.024,5,i===0?vein:brass,.004);
      }
    },false);
    fin.position.set(.114*s,.01,.226);
    spine.add(fin);
  }
  const fish:Group[]=[spine];
  for(let i=1;i<8;i++){
    const copy=spine.clone();
    z.h.scene.add(copy);
    fish.push(copy);
  }
  return fish;
}

/** At the first call the whale holds at the column. A rider who has
 * made it all the way to the other pier can answer him from there. */
export function tideHorn(z: Zone, pier: Site, whale: MovingPlatform, calling: () => boolean, ready: () => boolean) {
  const canUse = () => {
    const p = z.ctx?.player;
    return calling() && !!p && !p.launched && (p.mode === 'foot' || p.mode === 'board');
  };
  let elapsed = -1;
  let unanswered = 0;
  let school: Group[] | undefined;
  let yaw = 0;
  let sparkle = 0;
  const at = V(0, 0, 0);
  const aim = V(0, 0, 0);
  z.h.sites.addInteractable({
    id: 'mossback_horn', name: 'Tide horn', verb: 'Sound', kind: 'object',
    pos: pier.pos.clone(), radius: 2.45, markerY: 1.35, canUse,
    onUse: () => {
      if (!canUse()) return;
      const {player, rpg, fx} = z.ctx!;
      audio.play('ferry_horn', {pos:pier.pos, pitch:1.24});
      fx.ring(pier.pos, .68, 3.43, .7, sea, .6);
      if (!ready()) {
        unanswered = 1;
        rpg.core.toast('Listen for his answer. Then sound the horn again.', 'info');
        return;
      }
      elapsed = 0;
      unanswered = 0;
      at.copy(player.pos);
      whale.object.localToWorld(aim.set(-4, mossbackBackY(-4,-11) + .31, -11));
      yaw = Math.atan2(aim.x - at.x, aim.z - at.z);
      school ??= shoal(z);
      sparkle = 0;
      player.rideGust(aim, height, crossing, false, whale);
    },
  });
  z.ticks.push((dt, {player, fx}) => {
    if (!calling() && unanswered) unanswered = 0;
    if (unanswered && ready()) {
      unanswered = 0;
      audio.play('whale_answer', {pitch:1.14});
      fx.ring(pier.pos, 1.2, 3.7, 1, sea, .59);
    }
    if (elapsed < 0 || !school) return;
    if (!player.launched) {
      elapsed = -1;
      for (const fish of school) fish.visible=false;
      return;
    }
    if (elapsed < .91 && elapsed + dt >= .91) audio.play('whale_answer', {pitch:1.17});
    elapsed += dt;
    sparkle-=dt;
    // A wave rises from under the pier. The two ranks pass at
    // different heights, bank away and dive beneath the flukes.
    const t=elapsed/crossing;
    for(let i=0;i<school.length;i++){
      const fish=school[i],s=i%2===0?1:-1,j=i>>1;
      const u=(t-.024*i)/.71;
      fish.visible=u>0&&u<1;
      if(!fish.visible)continue;
      const a=u*PI,flap=elapsed*11.8+i*2.651;
      const bank=ease(.69,1,u),breach=1-ease(0,.31,u);
      const across=s*(1.97+.841*j+.638*sin(a*2+j*.36)+6*bank);
      const along=1.17+3.4*j+5.91*u+1.1*sin(a*3+i);
      const lift=-11*breach+.98+j*.511+.81*sin(a*3+i*.8)-14*bank;
      fish.position.copy(player.pos);
      fish.position.x+=cos(yaw)*across+sin(yaw)*along;
      fish.position.z+=cos(yaw)*along-sin(yaw)*across;
      fish.position.y+=lift;
      fish.rotation.set((2*t-1)*.83-.84*breach+.89*bank-.095*cos(a*3+i),
        yaw+s*(.12*cos(a*2+j*.36)+.71*bank),s*(.39*cos(2*a)+.57*bank),'YXZ');
      fish.scale.setScalar(.96+.286*j);
      const [,tail,left,right]=fish.children;
      tail.rotation.y=.48*sin(flap);
      left.rotation.z=-.29-.37*sin(flap*.71);
      right.rotation.z=-left.rotation.z;
      if(sparkle<=0)fx.burst(fish.position,1,i%3?sea:[3,1.83,.31],1.4,.072,.56,-3);
    }
    if(sparkle<=0)sparkle=.065;
  });
}
