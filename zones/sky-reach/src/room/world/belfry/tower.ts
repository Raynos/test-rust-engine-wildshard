/** The tower is an instrument. All four courses have separate tracks,
 * snapped into a single bronze bell until the great tide returns. */
import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { PI, SIDES, TAU, V, hemp, panel } from '../kitewick/craft.ts';

export const bronze:Paint={color:[0x8a4332,0xf5a850],kind:KIND.metal};
export const gold:Paint={color:[0xe89b37,0xffebac],kind:KIND.metal};
export const soot:Paint={color:[0x392136,0x784034],kind:KIND.metal};
export const teal:Paint={color:[0x1b3c57,0x469b99],kind:KIND.metal};
export const sky:Paint={color:0x89e8ef,kind:KIND.glow,emissive:1.31};
const stone:Paint={color:[0x59425b,0xc6947b],kind:KIND.rock,ao:[.64,.96],jitter:.034};
const pale:Paint={color:[0x987872,0xffdfa8],kind:KIND.rock,ao:[.75,1],jitter:.022};
const foot:Paint={color:[0x463041,0x91636a],kind:KIND.rock};
const timber:Paint={color:[0x522d32,0x934b39],grain:true};
const {cos,sin}=Math;
// Neutral lift spirals out to 5.25 m. Leave another board length clear
// between that path and the underside of each raised casting.
export const SPAN=7.61;
const PIER=SPAN*Math.SQRT2;
const GROW=SPAN/3.741;

function pier(b:MeshBuilder,i:number){
  const h=[14.3,11.5,16.6,9.4][i];
  b.cyl(1.14,1.33,1.34,10,foot,0,-.44);
  b.cyl(1.17,1.21,.17,10,bronze,0,.83);
  b.cyl(1.05,1.19,.33,10,pale,0,1);
  for(let n=0;n<5;n++){
    b.cyl(.93,.957,.944,10,(n+i)%2?stone:foot,0,1.33+.957*n);
  }
  b.cyl(1.256,.88,.76,10,pale,0,6.06);
  b.cyl(1.198,1.25,.248,10,teal,0,6.82);
  b.box(2.08,.332,2.08,foot,0,7.15);
  for(const y of [1.36,5.82,6.81,7.35]){
    b.cyl(y>6?1.27:1.033,y>6?1.27:1.045,.073,10,gold,0,y);
  }
  // Bundled ribs, tide marks and rings worn by old mooring lines.
  const mid=detail(b,'throughMid');
  for(let j=0;j<5;j++){
    b.push().rotateY(j*TAU/5);
    b.cyl(.182,.248,4.53,6,pale,0,1.35,.869);
    b.cyl(.238,.172,.24,6,bronze,0,5.74,.872);
    b.push().rotateY(PI/5);
    b.box(.169,2.26,.068,teal,0,3.66,.911);
    b.box(.039,1.97,.089,gold,0,3.78,.922);
    b.push().translate(0,2.82,.952).rotateZ(.785);
    b.box(.314,.314,.055,bronze);
    b.box(.188,.188,.068,sky);
    b.pop().pop().pop();
  }
  mid();
  const close=detail(b,'near');
  for(const y of [1.51,1.62,1.73])b.ring(1.083,.059,5,15,hemp,0,y);
  b.torus(.247,.047,6,16,gold,0,1.448,-1.167);
  b.pole(V(0,1.673,-.86),V(0,1.673,-1.263),.088,7,soot);
  close();
  // The upper tower broke in the same storm as the lower arches.
  b.push().translate(0,7.48,0).rotateX(.068);
  const len=h-7.49;
  for(let j=0;j<3;j++){
    b.cyl(.849-.038*j,.892-.038*j,len/3-.031,9,j===1?foot:stone,0,j*len/3);
    b.cyl(.903-.038*j,.924-.038*j,.098,9,bronze,0,j*len/3);
  }
  b.cyl(.964,.739,.41,9,pale,0,len-.03);
  b.ring(.88,.056,5,12,gold,0,len+.428);
  for(let j=0;j<5;j++){
    b.push().rotateY(j*1.257);
    b.box(.546,.366+.493*sin(j+2)**2,.625,stone,0,len+.45,.493);
    b.pop();
  }
  b.pop();
}

function spindle(b:MeshBuilder){
  b.box(7.99,.343,.602,timber,0,7.422,3.741);
  b.box(7.99,.124,.66,bronze,0,7.243,3.741);
  b.box(7.85,.188,.74,foot,0,7.637,3.741);
  for(const s of SIDES){
    const low=V(s*3.11,5.132,3.743),elbow=V(s*2.009,6.591,3.743);
    b.beam(low,elbow,.288,timber,.44);
    b.beam(elbow,V(.36*s,7.276,3.743),.29,timber,.44);
    b.pole(V(elbow.x,elbow.y,3.433),V(elbow.x,elbow.y,4.025),.219,8,bronze);
    b.pole(V(elbow.x,elbow.y,3.399),V(elbow.x,elbow.y,4.073),.121,8,gold);
  }
  b.box(1.13,.786,.711,soot,0,7.45,3.74);
  b.torus(.422,.073,6,20,gold,0,7.45,4.17);
  b.torus(.417,.061,6,18,bronze,0,7.45,3.28);
  b.pole(V(0,7.45,3.141),V(0,7.45,4.321),.158,8,sky);
  b.cyl(.206,.51,.733,8,teal,0,7.773,3.74);
  b.cyl(.04,.31,.877,8,gold,0,8.5,3.74);
  const mid=detail(b,'throughMid');
  for(const s of SIDES){
    b.beam(V(1.079*s,7.72,3.723),V(2.58*s,9.11,3.679),.171,timber);
    b.beam(V(2.58*s,9.11,3.679),V(.481*s,7.84,3.749),.134,bronze);
    for(let i=0;i<5;i++){
      const x=s*(.799+i*.338);
      b.box(.119,.521,.703,teal,x,7.45,3.743);
      b.box(.053,.578,.713,gold,x,7.45,3.743);
    }
    if(s>0)for(let j=0;j<4;j++){
      b.push().translate(0,7.45,4.148).rotateZ(j*PI/4);
      b.box(.063,.834,.048,bronze);
      b.pop();
    }
  }
  mid();
}

function streamers(b: MeshBuilder,odd:boolean){
  for(const sign of SIDES){
    const point=(f:number,s:number)=>V(sign*(2.39+.412*f+s*.228*(1-f**5)),7.185-4.09*f+.24*f*s,3.368-.23*f+.115*sin(8*f));
    for(let j=0;j<13;j++){
      const a=j/13,c=(j+1)/13;
      const color=j===1||j===3||j===10?0xffd17d:odd?0xc54739:0x197081;
      for(const [l,r,col] of [[-1,-.84,0xf3a44d],[-.84,.84,color],[.84,1,0xf3a44d]]){
        panel(b,point(a,l),point(c,l),point(c,r),point(a,r),col,.54*a,.54*c,.58);
      }
    }
  }
}

function compass(b:MeshBuilder){
  b.cyl(3.41,3.44,.38,40,foot,0,-.373);
  b.ring(3.364,.04,5,52,bronze,0,.001);
  b.ring(2.917,.043,5,52,gold,0,.006);
  b.ring(1.54,.026,5,40,sky,0,.008);
  for(let j=0;j<32;j++){
    b.push().rotateY(j*TAU/32);
    b.box(.035,.027,j%2?.152:.261,gold,0,.016,3.143);
    if(j%2===0){
      const a=V(0,.012,1.553),p=V(.269,.012,2.29),q=V(-.269,.012,2.29);
      b.tri(a,q,p,j%4?bronze:teal,true);
      b.tri(q,V(0,.011,2.877),p,j%4?teal:bronze,true);
      b.push().translate(0,.024,2.24).rotateY(PI/4);
      b.box(.195,.027,.195,soot);
      b.box(.13,.033,.13,j%4?gold:sky);
      b.pop();
    }
    b.pop();
  }
  b.cyl(1.481,1.541,.024,28,teal,0,-.006);
  b.ring(.671,.022,5,28,bronze,0,.016);
  for(let j=0;j<12;j++){
    b.push().rotateY(j*TAU/12);
    b.tri(V(-.169,.022,.517),V(.169,.022,.517),V(-.131,.022,1.436),gold,true);
    b.pop();
  }
}

export const TOWER_TURN=.3;
export const SPINDLE=6.762;
export function buildTower(k:Kit){
  const b=k.b;
  for(let i=0;i<4;i++){
    const a=i*PI/2+PI/4;
    const x=sin(a)*PIER,z=cos(a)*PIER;
    b.push().translate(x,0,z).rotateY(a);
    pier(b,i);
    b.pop();
    k.solid(x,5,z,1,6,1,'stone');
    b.push().rotateY(i*PI/2).scale(GROW,1,GROW);
    spindle(b);
    b.pop();
    k.cloth.push().rotateY(i*PI/2).scale(GROW,1,GROW);
    streamers(k.cloth,!!(i%2));
    k.cloth.pop();
    k.light(sin(a)*(PIER-1.35),4.36,cos(a)*(PIER-1.35),1.91,0xf3aa64);
  }
  compass(b);
  k.light(0,2.79,0,3.276,0x75d5ff);
}
