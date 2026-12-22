import type { Group } from 'three';
import { KIND } from '../../util/meshBuilder.ts';
import type { Paint, MeshBuilder } from '../../util/meshBuilder.ts';
import { Rng } from '../../util/rng.ts';
import { detail } from '../artDistance.ts';
import type { TierSwitch } from '../artDistance.ts';
import { Kit } from '../kit.ts';
import { P, PI, SIDES, TAU, V, bake, bell, boards, brass, beam, hemp, redwood, stay } from '../kitewick/craft.ts';
import { lantern, cask, sack } from '../kitewick/fittings.ts';
import { ashlar, foundation, limestone } from '../kitewick/masonry.ts';
import type { voussoirs } from '../kitewick/masonry.ts';
import type { Zone } from '../zone.ts';
import { MILLSTONE_RECOVERY } from '../millstoneRoutes.ts';
import { AXLE, FREIGHT, cream, gilt, honey, jade, millSeal, ochre, peacock, zinc } from './wheel.ts';

const {sin,cos}=Math;
const silk:Paint={color:[0x204b5a,0x358790],finish:16,sss:.61};
const yellow:Paint={color:[0xf6a929,0xffea89],finish:16,sss:.58};
const linen:Paint={color:0xffedc6,finish:16,sss:.62};
const orange:Paint={color:0xf97122,finish:16,sss:.52};
const moss:Paint={color:[0x4a613e,0xaeae47],kind:KIND.foliage,sss:.37,sway:.14};
const shadow:Paint={color:[0x322644,0x56405c],kind:KIND.rock,ao:[.48,.83]};

/** Teardrop of bedrock held under each landing by sprung iron straps. */
function keel(b:MeshBuilder,x:number,y:number,z:number,rx:number,rz:number,h:number,seed:number){
  b.push().translate(x,y,z);
  const rng=new Rng(seed);
  b.blob(rx,.38*h,rz,1,foundation,0,-h*.129,0);
  for(let j=0;j<12;j++){
    const a=j*TAU/12,t=rng.range(.35,.61),f=rng.range(.34,.62);
    b.push().translate(rx*.576*sin(a),-h*t*.42,rz*.587*cos(a)).rotateZ(-.18*sin(a)).rotateX(.21*cos(a));
    b.blob(f*rx,t*h*.531,f*rz,0,j%3?foundation:shadow);
    b.pop();
  }
  b.blob(.56*rx,.417*h,.66*rz,1,shadow,.11*rx,-h*.471,0);
  b.blob(.245*rx,.276*h,.34*rz,0,foundation,-.091*rx,-h*.737,0);
  const mid=detail(b,'throughMid');
  for(let j=0;j<9;j++){
    const a=j*TAU/9,s=sin(a),c=cos(a);
    const top=V(rx*.988*s,.15,rz*1.035*c),joint=V(rx*.805*s,-h*.34,rz*.763*c);
    const foot=V(rx*.4*s,-h*.671,rz*.415*c),tip=V(-.05*rx,-h*.94,.05*rz);
    b.beam(top,joint,.2,zinc);b.beam(joint,foot,.2,zinc);b.beam(foot,tip,.193,brass);
    b.sphere(.174,7,4,brass,joint.x,joint.y,joint.z);
  }
  b.ring(.548*rx,.178,5,16,brass,0,-h*.575,0);
  const q=Math.min(1.55,rx*.371);
  b.cyl(q*.75,q*.44,h*.087,9,peacock,-.05*rx,-h,0);
  b.cyl(q*.51,q*.38,.25,10,gilt,-.05*rx,-h-.168,0);
  b.push().translate(-.05*rx,-h-.13,0).rotateX(PI);
  b.cone(q*.406,q*1.1,7,jade);
  b.pop();mid();b.pop();
}

function growth(b:MeshBuilder,w:number,seed:number){
  const rng=new Rng(seed);
  const mid=detail(b,'throughMid');
  const count=Math.round(w*2.3);
  for(let j=0;j<count;j++){
    const x=(j/count-.5)*w;
    if(rng.chance(.25))continue;
    const h=rng.range(.4,1.26);
    b.blob(rng.range(.344,.591),.242,.42,0,moss,x,.132,0);
    const d=rng.range(-.42,.42);
    b.beam(V(x,.14,0),V(x+d,-h,.11),.035,{color:0x59633a});
    for(let k=0;k<5;k++){
      const t=k/5;
      const root=V(x+d*t,-h*t,.1);
      b.tri(root,V(root.x+(k%2?.26:-.26),root.y-.12,.34),V(root.x+d*.18,root.y-.51,.31),moss,true);
    }
    if(j%4===1)b.sphere(.134,6,4,{color:0xe55536},x,-.24,.309);
  }
  mid();
}

/** The mill's split tail. Each panel has its own bow between the seams,
 * different colours above each way, and a floating swallow at the hem. */
function swallow(b:MeshBuilder,x:number,y:number,z:number,height:number,w:number,freight:boolean){
  b.push().translate(x,y,z);
  const u=freight?yellow:silk,hem=freight?orange:linen;
  const point=(a:number,t:number)=>{
    const tail=1-.217*(1-Math.abs(a))*(t**5);
    return V(a*w*.5+.082*sin(t*4.7),-t*height*tail,t*.41+.12*cos(4*a+.7*t)+.26*sin(6*t+a));
  };
  for(let i=0;i<6;i++)for(let j=0;j<12;j++){
    const a=(i-3)/3,t=j/12,h=1/3,l=1/12;
    const p=j===1||j===9?hem:i===0||i===5?freight?orange:linen:u;
    const sway=j<2?0:.08+j*.009;
    b.quad(point(a,t),point(a+h,t),point(a+h,t+l),point(a,t+l),{...p,sway},true);
  }
  // The small square in the post road is a folded envelope.
  const mark=(a:number,t:number)=>point(a,t).add(V(0,0,.045));
  b.quad(mark(0,.292),mark(.525,.508),mark(0,.715),mark(-.525,.508),freight?linen:jade,true);
  b.tri(mark(-.5,.508).add(V(0,0,.025)),mark(.5,.508).add(V(0,0,.025)),mark(0,.585).add(V(0,0,.086)),freight?orange:peacock,true);
  b.pole(V(-w*.613,0,0),V(w*.613,0,0),.084,8,brass);b.pop();
}

function postFloor(zone:Zone,b:MeshBuilder){
  const p=MILLSTONE_RECOVERY.floor;
  b.push().translate(p.x,p.y,p.z);
  boards(b,10,12,447,true,.362);
  for(const s of SIDES){
    b.box(.273,.57,12.077,redwood,s*4.865,-.312,0);
    b.box(.154,.476,12.136,brass,s*4.819,-.309,0);
    b.box(9.822,.59,.284,beam,0,-.302,s*5.891);
    b.box(10.09,.096,.105,brass,0,-.165,s*6.021);
    for(let j=0;j<4;j++)b.box(.271,.477,12.347,beam,s*(.666+1.171*j),-.528,0);
    b.push().translate(0,-.441,6.1*s).rotateY(s===1?0:PI);growth(b,8.81,237+s);b.pop();
    b.push().translate(0,.027,3.4*s);
    b.ring(1.42,.049,4,26,brass,-3.33,0,0);
    b.ring(1.258,.024,4,26,jade,-3.33,0,0);
    for(let k=0;k<6;k++){
      b.push().translate(-3.33,0,0).rotateY(k*PI/3);
      b.tri(V(-.12,0,.694),V(.12,0,.821),V(-.33,.014,1.13),jade,true);
      b.pop();
    }
    b.pop();
    // Outriggers tie the apron to both piers without crossing a rescue arc.
    const end=s>0?9.15:-14.15;
    for(const t of SIDES){
      b.beam(V(end,1.981,t*1.326),V(4.51*s,-.293,t*4.81),.382,beam);
      stay(b,V(end,1.959,t*1.326),V(4.51*s,-.312,t*4.81),.65,.073,hemp);
    }
  }
  b.pop();
  keel(b,p.x,p.y-1.96,p.z,4.887,5.783,7.927,9663);
  zone.h.physics.addBox(p.x,p.y-2.84,p.z,3.737,2.515,4.393,0,{surface:'stone'});
}

function pier(b:MeshBuilder,x:number,h:number,seed:number){
  b.push().translate(x,253,-66);
  ashlar(b,2.496,5.36,4.482,seed,6);
  for(const s of SIDES){
    b.box(2.969,.432,4.946,limestone,0,s<0?.34:4.87,0);
    b.box(2.855,.176,4.765,gilt,0,s<0?.646:4.54,0);
    for(const sign of SIDES){
      b.boxOn(.51,h-5.05,.548,redwood,s*.841,5.08,1.477*sign);
      for(const y of [5.24,8.926,13.137,h-4.59,h-1.275]){
        b.box(.56,.204,.604,brass,.841*s,y,1.477*sign);
      }
    }
    b.boxOn(1.491,h-5.19,.187,peacock,0,5.241,s*1.249);
    for(let i=0;i<5;i++)b.boxOn(.141,h-5.211,.049,i%2?beam:redwood,(i-2)*.322,5.183,1.358*s);
    b.push().translate(0,7.94,s*1.676).rotateY(s>0?0:PI);
    millSeal(b,.86,jade);b.pop();
  }
  for(let j=0;j<4;j++){
    const y=5.29+j*(h-5.606)/4;
    b.box(2.35,.251,3.71,beam,0,y,0);
    for(const s of SIDES){
      b.beam(V(s*.802,y,-1.526),V(s*.802,y+(h-5.606)/4,1.504),.198,ochre);
      b.beam(V(s*.802,y,1.526),V(s*.802,y+(h-5.606)/4,-1.53),.192,ochre);
    }
  }
  b.box(3.49,.51,5.719,beam,0,h-.323,0);
  b.box(3.314,.126,5.957,gilt,0,h-.274,0);
  b.pop();
}

/** A four-sided copper cap. The pitch gets steeper towards the cupola. */
function lanternHouse(b:MeshBuilder,x:number,foot:number,z:number,scale:number){
  b.push().translate(x,foot,z).scale(scale);
  b.box(4.44,.32,4.44,redwood,0,.116,0);
  for(const s of SIDES){
    for(const d of SIDES)b.boxOn(.281,2.391,.281,ochre,1.474*s,0,1.474*d);
    b.beam(V(1.484*s,.917,-1.495),V(0,2.417,-1.495),.184,redwood);
    b.beam(V(1.484*s,.917,1.495),V(0,2.417,1.495),.184,redwood);
  }
  bell(b,0,.83,0,1.72);
  b.cyl(.083,.083,.64,6,brass,0,2.169,0);
  const corners=[[3.042,2.289],[2.917,2.471],[1.613,2.913],[.906,3.838],[.312,4.741]];
  for(let j=1;j<corners.length;j++){
    const [lo,y]=corners[j-1],[hi,ty]=corners[j];
    b.push().rotateY(PI/4);
    b.cyl(hi,lo,ty-y,4,j===1?gilt:j%2?peacock:zinc,0,y);
    b.cyl(lo+.024,lo+.048,.072,4,j===1?brass:peacock,0,y);
    b.pop();
    for(const s of SIDES)for(const d of SIDES){
      b.beam(V(lo*s*.707,y,lo*d*.707),V(hi*s*.707,ty,hi*d*.707),.116,gilt);
    }
  }
  b.cyl(.068,.231,2.41,9,brass,0,4.711);
  b.sphere(.241,9,6,honey,0,6.312,0);
  b.tri(V(0,6.619,0),V(3.344,6.438,0),V(0,5.733,0),{...orange,sway:.45},true);
  b.pop();
}

function lintel(b:MeshBuilder){
  // The rolling socket lives between the piers. A second wheel below it
  // drives the lifting sail on the other side of the wall.
  b.push().translate(AXLE.x,AXLE.y,AXLE.z);
  b.box(24.92,.639,4.687,beam,0,11.071,0);
  b.box(25.491,.181,5.041,peacock,0,11.417,0);
  for(const s of SIDES){
    b.push().rotateY(s===1?0:PI);
    for(const d of SIDES){
      b.beam(V(d*11.72,5.621,1.95),V(d*6.08,10.989,1.95),.471,redwood);
      b.beam(V(d*12.5,5.531,1.91),V(d*6.38,11.429,1.91),.159,brass);
      lantern(b,d*8.51,9.702,2.023,2.104,0xffdb76);
      b.pole(V(8.51*d,10.91,2.023),V(8.51*d,9.826,2.023),.05,6,hemp);
    }
    for(let j=-5;j<=5;j++){
      b.boxOn(.128,1.265,.139,redwood,1.923*j,11.201,2.238);
      b.sphere(.125,6,4,brass,1.923*j,12.461,2.238);
    }
    b.box(20.53,.129,.141,beam,0,12.351,2.238);
    b.box(20.53,.062,.144,brass,0,12.441,2.238);
    stay(b,V(-11.21,15.174,0),V(11.423,18.53,0),2.4,.066,hemp,15);
    for(let i=0;i<10;i++){
      const t=.09+i*.089,x=-11.21+t*22.633,y=15.174+t*3.356-9.6*t*(1-t);
      b.tri(V(x-.556,y,0),V(x+.541,y,0),V(x+.364,y-1.412,.471),{...(i%3===0?orange:i%2?linen:yellow),sway:.261},true);
    }
    b.push().translate(0,11.375,2.564);millSeal(b,1.194,jade,true);b.pop();
    b.push().translate(0,10.719,2.526);
    growth(b,19,205+s);b.pop();
    b.pop();
  }
  b.pop();
}

function freightLoft(b:MeshBuilder,zone:Zone){
  const {x,y,z}=FREIGHT;
  b.push().translate(x,y,z);
  boards(b,18.594,8.074,82,true);
  for(const s of SIDES){
    b.box(19.046,.581,.39,beam,0,-.383,3.885*s);
    b.box(19.212,.129,.147,gilt,0,-.512,4.142*s);
    b.box(19.967,.45,.39,beam,0,18.611,2.411*s);
    b.box(20.314,.111,.44,brass,0,18.833,2.411*s);
    for(const d of SIDES){
      b.beam(V(1.64*d,-.461,s*3.865),V(8.716*d,-6.874,s*1.874),.384,redwood);
      b.beam(V(4.91*d,-.461,s*3.865),V(8.716*d,-4.124,s*1.874),.274,peacock);
      b.beam(V(d*8.989,13.261,s*1.81),V(d*4.266,18.544,s*2.323),.427,redwood);
      b.beam(V(d*8.743,12.721,s*1.81),V(d*3.291,18.413,s*2.323),.139,brass);
      b.beam(V(d*8.989,17.718,s*1.81),V(d*2.647,18.514,s*2.323),.156,brass);
    }
    b.push().rotateY(s<0?PI:0);
    b.push().translate(0,-.337,4.24);growth(b,17,134+s);b.pop();
    for(const d of SIDES)swallow(b,7.916*d,17.411,2.553,7.174,2.197,true);
    b.push().translate(0,18.011,2.516);
    millSeal(b,1.489,honey,true);b.pop();
    b.pop();
  }
  for(let j=-3;j<=3;j++){
    b.box(.357,.476,8.63,redwood,2.67*j,-.352,0);
    b.box(.237,.227,5.64,redwood,2.67*j,18.411,0);
    b.box(.221,.249,5.849,brass,2.67*j,18.516,0);
  }
  // The canvas roof is pinned to the two spires. Its low point sits
  // above both freight lines and the return camera.
  const roof=(u:number,t:number)=>{
    const x=(u-.5)*19;
    return V(x,18.797+1.77*sin(PI*u)+1.611*(t-.5)**2+.092*sin(20*PI*u),5.772*(t-.5));
  };
  for(let j=0;j<40;j++)for(let k=0;k<6;k++){
    const u=j/40,t=k/6;
    b.quad(roof(u,t),roof(u+.025,t),roof(u+.025,t+1/6),roof(u,t+1/6),
       (j%8<3?orange:j%8===3||j%8===7?linen:yellow),true);
  }
  const end=detail(b,'throughMid');
  for(const s of SIDES){
    for(let j=0;j<3;j++){
      const x=(6.478-j*.409)*s;
      b.push().translate(x,0,2.29-j*1.74).rotateY(j*.63);
      if(j%2)cask(b);else sack(b,1.42,j===0?P.sail:P.ivory);
      b.pop();
    }
    lantern(b,s*5.744,17.215,2.223,1.83,P.sail);
    b.pole(V(5.744*s,18.348,2.223),V(5.744*s,17.412,2.223),.047,5,hemp);
    for(let k=0;k<8;k++)b.box(.311,.024,7.92,k%2?cream:ochre,s*(1.334+.364*k),.009,0);
  }
  end();
  b.pop();
  zone.h.physics.addBox(x,y-.324,z,9.22,.324,4.041,0,{surface:'wood'});
  zone.h.physics.addBox(x,y+18.92,z,9.58,.44,2.63,0,{surface:'wood'});
  keel(b,x,y-2.746,z,6.67,3.929,11.77,281);
  zone.h.physics.addBox(x,y-4.618,z,4.176,3.844,2.775,0,{surface:'stone'});
}

export function loft(zone:Zone,root:Group,levels:TierSwitch[]){
  const k=new Kit(),b=k.b;
  const towers=[[-117.55,26.15],[-93.287,32.092],[-75.33,32.092]];
  for(const [j,[x,h]] of towers.entries()){
    pier(b,x,h,70+j);
    keel(b,x,251.71,-66,2.643,3.282,j===1?13.34:8.433,106+j);
    zone.h.physics.addBox(x,253+h/2,-66,1.141,h/2,1.979,0,{surface:'wood'});
    zone.h.physics.addBox(x,249,-66,1.848,4.033,2.411,0,{surface:'stone'});
    lanternHouse(b,x,253+h,-66,j===1?1.369:.948);
    zone.h.physics.addBox(x,255.291+h,-66,1.433,2.291,1.879,0,{surface:'wood'});
    for(const s of SIDES){
      b.push().translate(x,273.41,-66).rotateY(s<0?PI:0);
      if(!j)swallow(b,0,1.714,2.151,9.442,2.171,false);
      if(j===1)swallow(b,0,8.706,2.151,6.461,2.059,false);
      b.pop();
    }
  }
  postFloor(zone,b);
  lintel(b);
  zone.h.physics.addBox(AXLE.x,AXLE.y+11.221,AXLE.z,12.52,.383,2.343,0,{surface:'wood'});
  freightLoft(b,zone);
  bake(root,k,'Millstone • the two granaries',true,levels);
}

