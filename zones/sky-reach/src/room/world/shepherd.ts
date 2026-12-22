/** The shepherd's red rails and the chest below Goatfell. The visible
 * gap opens on the same flag as the gameplay collider. Keep the spent
 * halves at the sides so the way through is easy to find on a return. */
import { KIND } from '../util/meshBuilder.ts';
import type { Paint } from '../util/meshBuilder.ts';
import { clamp, damp } from '../util/noise.ts';
import { P, PI, SIDES, beam, brass, hemp, redwood, V } from './kitewick/craft.ts';
import type { Zone } from './zone.ts';

const rail:Paint={color:[0x8c302c,0xe24a28],grain:true,ao:[.78,.98]};
const end:Paint={color:[0xac582e,0xffc178],grain:true};
const binding:Paint={color:[0x482a38,0x846469],kind:KIND.metal};
const cream:Paint={color:P.ivory,finish:16};
const key:Paint={color:0xffbb38,kind:KIND.glow,emissive:1};

export function buildShepherdRail(z:Zone){
  const {sites,physics}=z.h;
  const fence=sites.pos('butterhorn_fence')?.clone();
  const cache=sites.pos('butterhorn_cache')?.clone();
  if(!fence||!cache)return;
  const fixed=z.piece(({b,cloth})=>{
    for(const s of SIDES){
      const x=s*2.149;
      const floor=physics.groundY(fence.x+x,fence.z,fence.y+1.17,3);
      const base=Math.min(-.261,floor===null?-.5:floor-fence.y-.144);
      b.box(.215,1.542-base,.248,redwood,x,(base+1.542)*.5,0);
      b.box(.246,.126,.261,binding,x,1.451,0);
      b.box(.266,.077,.294,brass,x,1.514,0);
      b.push().translate(x,1.641,0).rotateY(PI/4).cone(.17,.222,4,rail).pop();
      for(const h of [.429,1.169])for(let j=-1;j<=1;j++){
        b.push().translate(x,h+j*.038,0).scale(1,1,1.21).rotateY(.785).ring(.181,.024,6,4,hemp).pop();
      }
      // Two torn ribbon ends at each post remain after the break.
      for(let i=0;i<2;i++){
        const a=x+s*(.229+i*.07),u=1.436-i*.081;
        const silk={color:i?P.red:P.sail,finish:16,sway:.217,sss:.46};
        cloth.quad(V(x,u,.078),V(x,u-.092,.081),V(a,u-.132,.182),V(a,u+.041,.17),silk,true);
        cloth.quad(V(a,u+.041,.17),V(a,u-.132,.182),V(a+s*.312,u-.119,.245),V(a+s*.241,u-.045,.218),silk,true);
      }
    }
  });
  fixed.name='Goatfell • shepherd’s posts';
  fixed.position.copy(fence);
  const halves:{s:number;planks:ReturnType<Zone['piece']>;y:number}[]=[];
  for(const s of SIDES){
    const planks=z.piece(({b})=>{
      for(const h of [.403,.772,1.149]){
        const x=s*1.062,length=2.117;
        b.box(length,.239,.112,rail,x,h,.008);
        for(const t of SIDES){
          b.box(length,.024,.012,end,x,h+.078,t*.056+.008);
          b.box(.252,.224,.035,binding,s*2.069,h,t*.087);
          b.sphere(.041,7,5,brass,s*2.063,h,t*.113);
          // A pair of flank stripes around the central split.
          for(let i=0;i<2;i++){
            b.push().translate(s*(.481+i*.229),h,t*.068+.008).rotateZ(s*(h<.7?-.621:.621));
            b.box(.094,.258,.009,cream);b.pop();
          }
        }
        for(let j=-1;j<=1;j++){
          const dx=(j===0?.019:.111)*s;
          b.push().translate(dx,h+j*.051,.067).rotateZ(-s*(j*.873+.217));
          b.box(.173,.032,.024,end);
          b.pop();
        }
      }
      b.beam(V(.052*s,.292,-.087),V(2.071*s,1.365,-.087),.123,redwood,.092);
      for(const t of SIDES){
        b.box(.178,1.042,.083,beam,1.472*s,.76,.099*t);
        b.push().translate(.044*s,.737,.149*t).rotateZ(s*.7854);
        b.box(.24,.24,.048,brass,.12*s,-.12,0);
        b.box(.179,.179,.059,binding,.12*s,-.12,0);
        b.box(.088,.088,.064,key,.12*s,-.12,0);
        b.pop();
      }
    });
    planks.name='Shepherd’s rails';
    const x=fence.x+s*.376,zRest=fence.z+1.237;
    const y=physics.groundY(x+s*1.23,zRest,fence.y+1.6,5)??fence.y;
    halves.push({s,planks,y});
  }
  // Hand rivets, separate lid and a little roll of coloured wool.
  const body=z.piece(({b})=>{
    for(let i=0;i<4;i++)b.box(1.168,.114,.741,redwood,0,.143+.106*i,0);
    for(const s of SIDES){
      b.box(.159,.566,.814,binding,.391*s,.306,0);
      for(const t of SIDES){
        b.box(1.259,.082,.114,brass,0,.071,.372*t);
        for(let i=0;i<3;i++)b.sphere(.027,7,5,brass,s*.392,.183+.17*i,t*.409);
      }
    }
    b.box(.227,.181,.049,brass,0,.462,-.408);
    b.box(.147,.125,.052,binding,0,.449,-.42);
    b.box(.046,.079,.052,key,0,.462,-.435);
    b.box(1.06,.07,.694,{color:P.soot},0,.547,0);
    for(let i=-2;i<=2;i++){
      b.push().translate(i*.187,.591,0).rotateX(PI/2);
      b.cyl(.114,.114,.594,12,{color:i%2?0xda5041:0xffb551,finish:16});
      b.ring(.116,.012,5,10,cream);b.pop();
    }
  });
  const lid=z.piece(({b})=>{
    for(let i=0;i<9;i++){
      const a=(i-4)*.357;
      b.push().translate(0,.21*Math.cos(a),-.387+.384*Math.sin(a)).rotateX(a*.671);
      b.box(1.223,.085,.151,rail);b.pop();
    }
    for(const s of SIDES){
      b.push().translate(s*.391,0,-.389).scale(1,.564,1).rotateY(PI/2);
      b.torus(.42,.056,6,17,brass,0,0,0,PI);b.pop();
      b.push().translate(s*.599,0,-.389).scale(1,.563,1).rotateZ(PI/2);
      b.cyl(.383,.383,.071,18,redwood);b.pop();
    }
  });
  body.position.copy(cache);
  lid.position.copy(cache).y+=.557;
  lid.name='Shepherd’s cache • lid';
  let wasBroken:boolean|undefined;
  let t=0,open=0;
  const debris=fence.clone().add(V(0,.914,0));
  z.ticks.push((dt,{rpg,fx})=>{
    const broken=!!rpg.flag('butterhorn_fence_broken'),looted=!!rpg.flag('butterhorn_cache_open');
    if(broken&&wasBroken===false){
      fx.dust(debris,14,1.75,[.811,.426,.221],1.16);
      fx.flutter(debris,34,[1,.493,.134],5.3,.611);
      fx.burst(debris,11,[1,.673,.133],5,.086,.7,10);
    }
    if(broken)t=wasBroken===undefined?1.4:Math.min(1.4,t+dt);else t=0;
    if(wasBroken===undefined||!broken)open=looted?1:0;
    wasBroken=broken;
    for(const {planks,y,s} of halves){
      const u=clamp(t/(s>0?.783:.651),0,1),v=1-(1-u)**2;
      planks.position.set(fence.x+s*.514*v,fence.y*(1-u)+u*(y+.123)+4*u*(1-u)*.91,fence.z+v*.918);
      planks.rotation.set((1.553+.027*s)*v,.396*s*v,s*.177*v,'YXZ');
    }
    open=damp(open,looted?1:0,8,dt);
    lid.rotation.x=1.93*open;
  });
}
