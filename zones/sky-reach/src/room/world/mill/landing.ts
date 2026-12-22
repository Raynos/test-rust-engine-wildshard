/** A two-way windmill gate. The shape of each of its wings points at
 * the road carrying the same paint, from either side of the wheel. */
import type { Group, Vector3 } from 'three';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { damp } from '../../util/noise.ts';
import { detail, tierAt } from '../artDistance.ts';
import type { TierSwitch, ViewTier } from '../artDistance.ts';
import { Kit } from '../kit.ts';
import { groundPatch } from '../groundPatch.ts';
import { P, PI, SIDES, V, bake, beam, brass, hemp, redwood, stay } from '../kitewick/craft.ts';
import { lantern, sack } from '../kitewick/fittings.ts';
import { MILLSTONE_START, KITEWICK_START } from '../millstoneRoutes.ts';
import { MILLSTONE_CACHE, MILLSTONE_RACE, MILLSTONE_RECEIPTS } from '../millstoneJob.ts';
import type { Zone } from '../zone.ts';
import { cream, gilt, honey, jade, millSeal, ochre, peacock, zinc } from './wheel.ts';
import { highCache, ledger, pennant } from './till.ts';

const { cos,sin }=Math;
const linen:Paint={color:0xffe9ad,sss:.57,finish:16};
const sunset:Paint={color:0xfb8326,sss:.61,finish:16};
const indigo:Paint={color:0x216b74,sss:.58,finish:16};
const mint:Paint={color:0x54e3d3,sss:.5,finish:16};

function standard(b:MeshBuilder,height:number,side:number,seed:number){
  const light=side>0?honey:jade;
  const wood=side>0?ochre:peacock;
  b.cyl(.493,.62,.77,8,beam,0,-.31);
  b.cyl(.518,.553,.116,8,brass,0,.373);
  b.cyl(.269,.427,1.146,9,wood,0,.43);
  b.cyl(.116,.231,height-.573,9,redwood,0,.871);
  b.cyl(.154,.172,.48,9,brass,0,height-.011);
  b.cyl(.082,.126,.85,7,cream,0,height+.422);
  b.sphere(.174,9,7,light,0,height+1.204);
  for(const sign of SIDES){
    b.push().translate(0,.987,.359*sign).rotateY(sign<0?PI:0);
    millSeal(b,.314,light);b.pop();
    b.beam(V(-.14*side,height-2.897,.111*sign),V(-1.321*side,height-.125,.111*sign),.129,redwood);
    b.pole(V(-1.383*side,height-.166,.153*sign),V(.634*side,height-.166,.153*sign),.067,7,brass);
    b.beam(V(.141*side,.489,.009),V(1.081*side,-.116,1.914*sign),.14,redwood);
  }
  const through=detail(b,'throughMid');
  for(const y of [1.435,1.539,height-2.77,height-1.772,height-.461,height-.258]){
    const r=y<2?.321:.223;
    b.cyl(r-.011,r,.111,9,gilt,0,y);
  }
  for(const s of SIDES){
    b.pole(V(.084*side,height-.7,.126*s),V(1.548*side,.216,s*2.64),.046,5,hemp);
    b.cyl(.159,.183,.937,7,peacock,1.548*side,-.411,s*2.64);
    b.cyl(.179,.183,.128,7,brass,1.548*side,.474,s*2.64);
    stay(b,V(.012,height-.451,.159*s),V(-1.549*side,height-1.571,.186*s),.191,.031,hemp);
  }
  const reach=-side*1.252;
  b.pole(V(reach,height-.125,0),V(reach,height-1.226,0),.055,7,hemp);
  lantern(b,reach,height-1.49,0,1.916,side>0?P.sail:0x7ffbfb);
  const fabric=side===1?sunset:indigo;
  b.pole(V(.117*side,height-2.33,0),V(2.237*side,height-2.196,0),.067,6,brass);
  b.pole(V(1.931*side,height-2.172,0),V(0,height+.174,0),.032,5,hemp);
  const flag=(u:number,t:number)=>V((.288+u*1.648)*side+.152*t*sin(8*t+seed),
    height-2.321+.111*u-(height-3.714-.812*Math.abs(u-.5)*2)*t,
    t*.644*sin(t*4+.611*u+seed)+.098*cos(u*5.4));
  for(let j=0;j<7;j++)for(let i=0;i<12;i++){
    const u=j/7,t=i/12,l=1/7,h=1/12;
    const p=j===0||j===6||i===1||i===10?linen:j===1||j===5?side>0?sunset:mint:fabric;
    b.quad(flag(u,t),flag(u+l,t),flag(u+l,t+h),flag(u,t+h),{...p,sway:.211*t},true);
  }
  for(const s of SIDES){
    b.push().translate(.894*side,0,s*1.654).rotateY(seed+s*.36);
    sack(b,1.11,P.sail);b.pop();
  }
  through();
}

/** An open frame with battened cloth. The fan spreads both halves
 * around one fixed sheave. The lower post-side wing flares blue. */
function wing(b:MeshBuilder,s:number,length:number){
  const blue=s===-1;
  const point=(u:number,t:number)=>{
    const height=.26+1.384*sin(u*PI*.925);
    const tip=u>.79?(u-.79)/.21:0;
    return V((length*u+.31-.231*tip**3*sin(t*PI))*s, .13+u*.783-t*height+.54*tip*tip,
      (.331+.044*cos(36*u))*sin(t*PI)*sin(u*PI)+.088*t);
  };
  for(let j=0;j<18;j++)for(let i=0;i<6;i++){
    const u=j/18,t=i/6,l=1/18,h=1/6;
    const p=i===0||i===5||j===3||j===14?linen:j<3||j>=15?blue?mint:sunset:blue?indigo:sunset;
    b.quad(point(u,t),point(u+l,t),point(u+l,t+h),point(u,t+h),p,true);
  }
  for(let j=0;j<12;j++){
    const u=j/12,l=1/12;
    b.pole(point(u,0),point(u+l,0),.071,6,ochre);
    b.pole(point(u,1),point(u+l,1),.047,6,brass);
    if(!(j%3))b.pole(point(u,0),point(u,1),.045,5,redwood);
  }
  const foot=point(1,0);
  b.sphere(.138,8,5,blue?jade:honey,foot.x,foot.y,foot.z);
  b.pole(V(0,0,0),point(.45,0),.137,8,brass);
  b.pole(V(0,0,0),point(.42,1),.087,6,peacock);
  for(const d of SIDES){
    b.push().translate(length*.562*s,-.219,d>0?.472:-.061).rotateY(d===1?0:PI);
    // Enamel wheat ear on one side and sealed envelope on the other.
    if(blue){
      b.box(1.023,.641,.047,linen);
      b.tri(V(-.486,.274,.029),V(.486,.274,.029),V(0,-.082,.131),indigo,true);
      b.sphere(.11,6,4,honey,0,-.121,.141);
    }else{
      b.beam(V(-.413,-.416,0),V(.392,.411,0),.064,brass);
      for(let j=-1;j<2;j++)for(const k of SIDES){
        b.push().translate(j*.189+.111*k,j*.189-.111*k,.051).rotateZ(k>0?-1.388:-.097);
        b.blob(.095,.168,.065,0,linen,0,0,0);b.pop();
      }
    }
    b.pop();
  }
}

/** The boards are laid along terrain samples so the foot contacts,
 * race start and soft board brakes keep their original line. */
function apron(z:Zone,b:MeshBuilder,at:Vector3,farm:boolean){
  const hill=z.isl(farm?'millstone':'kitewick');
  const w=farm?5.14:6.24,center=farm?-82:-103.72;
  const heading=farm?1:-1;
  const floor=groundPatch(hill,center,at.z,w+1,9);
  const pt=(u:number,v:number,h:number)=>{
    const x=center+w*u,zz=at.z+v;
    return V(x,floor(x,zz)+h,zz);
  };
  for(let j=0;j<21;j++){
    const left=(j-14)*.389*heading,right=left+.368*heading;
    const lim=.935+.012*sin(4.331*j);
    const plank:Paint={color:[0x9f6954,0xb17557,0xa66344,0xca9061,0x965143,0xb26b4d,0xc1885e][j%7],grain:'x'};
    for(let i=-11;i<11;i++){
      const u=(i/11)*lim,a=u+lim/11;
      const p=j===0||j===4||j===18?peacock:plank;
      b.quad(pt(u,left,.066),pt(a,left,.066),pt(a,right,.066),pt(u,right,.066),p,true);
    }
    for(const s of SIDES){
      const a=pt(s*lim,left,.063),d=pt(s*lim,right,.063);
      b.quad(a,d,d.clone().sub(V(0,.266,0)),a.clone().sub(V(0,.266,0)),beam,true);
      const x=s*.788;
      const stud=pt(s*.895,(left+right)*.5,.068);
      b.cyl(.043,.051,.019,6,zinc,stud.x,stud.y,stud.z);
      b.quad(pt(x-.092*s,left,.075),pt(x-.047*s,left,.075),pt(x-.047*s,right,.075),pt(x-.092*s,right,.075),brass,true);
      b.quad(pt(x,left,.082),pt(x+.076*s,left,.082),pt(x+.076*s,right,.082),pt(x,right,.082),s>0?linen:indigo,true);
      const u=(at.x-center)/w;
      if(j%7===1||j%7===2){
        const from=pt(u,left,.112),tip=pt(u,right,.112);
        b.quad(from,pt(u+.211*s,left-1.071*heading,.112),pt(u+.203*s,right-1.071*heading,.112),tip,j===8?mint:linen,true);
      }
    }
  }
}

function gate(zone:Zone,root:Group,farm:boolean){
  const steps:TierSwitch[]=[];
  const fixed=new Kit(),b=fixed.b;
  const at=farm?MILLSTONE_START:KITEWICK_START;
  const left=farm?-87.76:-111.17,right=farm?-76.24:-96.83;
  const height=farm?265.427:260.319;
  const mid=(left+right)/2,half=(right-left)/2,sign=farm?1:-1;
  const level=zone.isl(farm?'millstone':'kitewick');
  const foot=(x:number,z:number)=>level.topY(x,z)??at.y-2;
  const cross=at.z+.391*sign;
  for(const s of SIDES){
    const x=mid+s*half;
    const y=foot(x,cross);
    b.push().translate(x,y,cross);
    standard(b,height-y,s,s>0?2:6);
    b.pop();
    zone.h.physics.addBox(x,(y+height)/2,cross,.245,(height-y)*.5+.374,.247,0,{surface:'wood'});
    const post=V(x,height+.514,cross);
    stay(b,post,V(mid,height+.591,cross),.461,.043,hemp);
    stay(b,V(x,height+1.18,cross),V(mid,height+.461,cross),.127,.037,brass);
  }
  b.pole(V(left-.636,height,cross),V(right+.636,height,cross),.136,8,beam);
  b.pole(V(mid,height,cross-.787),V(mid,height,cross+.789),.226,9,zinc);
  for(const s of SIDES){
    b.push().translate(mid,height,cross+s*.588).rotateY(s===1?0:PI);millSeal(b,.72,farm?honey:jade,true);b.pop();
  }
  const trim=detail(b,'near');
  apron(zone,b,at,farm);
  trim();
  const wings=SIDES.map(s=>{
    const k=new Kit();
    wing(k.b,s,half*.732);
    const g=bake(root,k,'Millstone • split vane',true,steps);
    g.position.set(mid,height,cross);
    return g;
  });
  const counter=MILLSTONE_RECEIPTS[farm?'farm':'town'];
  const till=ledger(zone,root,b,steps,V(counter.x+(farm?1.29:1.491),0,counter.z),farm);
  const timeTrial=farm?pennant(zone,root,b,steps,MILLSTONE_RACE):undefined;
  const cache=farm?highCache(zone,root,b,steps,MILLSTONE_CACHE):undefined;
  bake(root,fixed,'Millstone • '+(farm?'departures':'the loading dock'),true,steps);
  let progress=0,clock=0;
  let last:ViewTier=0;
  zone.h.world.onView.push(eye=>{
    const next=tierAt(last,eye.distanceTo(at),38,88);
    if(next===last)return;
    last=next;
    for(const set of steps)set(next);
    for(const rig of wings)rig.visible=next!==2;
  });
  const arc=farm?'outbound':'return';
  zone.ticks.push((dt,{rpg,fx,player})=>{
    if(last===2)return;
    clock+=dt;
    const s=zone.windRoads.millstone.state;
    // Either traffic direction lifts the receiving wings before the
    // rider reaches them. Hold until the chase camera has cleared.
    const open=!!s.active||!!s.carrier||s.opened&&(s.vane===arc||at.distanceToSquared(player.pos)<31*31);
    progress=damp(progress,open?1:0,7,dt);
    for(const [i,d] of SIDES.entries()){
      wings[i].rotation.z=d*(-.87+progress*.914+.029*cos(clock*2+d)*progress);
      wings[i].rotation.x=sign*(.19*sin(clock*5+d)*progress-.191);
    }
    till(dt,rpg,fx);
    timeTrial?.(dt,clock,s.race,fx);
    cache?.(dt,s.cacheOpened,fx);
  });
}

export function landings(zone:Zone,root:Group){
  gate(zone,root,true);
  gate(zone,root,false);
}
