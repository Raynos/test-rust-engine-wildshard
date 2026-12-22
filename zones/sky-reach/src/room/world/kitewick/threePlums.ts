import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { beam, brass, redwood, PI, SIDES, TAU, V } from './craft.ts';
import type { P } from './craft.ts';
import { caption } from './lettering.ts';

const {sin,cos}=Math;
const sun:Paint={color:[0xf2a13e,0xffefab],emissive:.294,finish:17};
const lacquer:Paint={color:[0x76233f,0xc13c46],finish:16};
const green:Paint={color:[0x26675d,0x65a36b],sss:.53};
const cream:Paint={color:[0xe1ac67,0xffffda],sss:.4};
const jam:Paint={color:[0x631a4a,0xf55555],finish:17,sss:.43};
const glaze:Paint={color:[0x164661,0x42959a],finish:13};

// Plum blossom, five split petals, the rosette painted on the cups.
function flower(b:MeshBuilder,x:number,y:number,z:number,s:number) {
  b.push().translate(x,y,z).scale(s);
  for(let i=0;i<5;i++){
    const a=i*TAU/5;
    const p=V(0,0,.029);
    const tip=(t:number,r:number)=>V(sin(a+t)*r,cos(a+t)*r,.012+.216*r);
    b.quad(p,tip(-.607,.109),tip(-.364,.181),tip(0,.162),cream,true);
    b.quad(p,tip(0,.162),tip(.364,.181),tip(.607,.109),{color:0xfba49c,sss:.74},true);
  }
  b.pole(V(0,0,.024),V(0,0,.089),.064,6,sun);
  b.pop();
}

function tree(b:MeshBuilder,s:number){
  // Twisted espaliers run up either side of the house from matched jars.
  b.push().translate(2.829*s,0,.312);
  b.lathe([[.02,0],[.241,.009],[.321,.134],[.359,.427],[.249,.582],[.28,.671],[.217,.698],[.021,.636]],10,glaze);
  b.ring(.262,.037,5,10,brass,0,.68,0);
  b.ring(.349,.045,4,10,cream,0,.31,0);
  flower(b,0,.323,.37,.88);
  const point=(t:number)=>V(s*(.191*sin(6*t)-.12*t-.88*t**4),.64+3.736*t,.067*cos(10*t));
  for(let i=0;i<12;i++){
    const u=i/12;
    const v=point(u);
    b.pole(v,point((i+1)/12),.103-.087*u,6,beam,.096-.086*u);
    if(!i||i===3||i===7)continue;
    const q=i%2?1:-1;
    const next=V(v.x+q*.272,v.y+.192,v.z+.19);
    b.pole(v,next,.032,5,redwood,.017);
    for(let j=0;j<3;j++){
      const h=(j-1)*1.18;
      const tip=V(next.x+.303*sin(h),next.y+.32*cos(h),next.z+.039);
      const mid=next.clone().lerp(tip,.445);
      const rest=mid.clone().add(V(.104*cos(h),-.104*sin(h),0));
      const spine=mid.clone().add(V(0,0,.134));
      b.quad(next,spine,tip,rest,green,true);
      rest.sub(mid).negate().add(mid);
      b.quad(next,spine,tip,rest,{color:0x7eab45,sss:.77},true);
    }
    if(i%3)flower(b,next.x,next.y+.108,next.z+.12,.73);
    else {
      b.pole(next,next.clone().add(V(0,-.12,0)),.014,5,brass);
      b.blob(.105,.123,.111,0,jam,next.x,next.y-.177,next.z);
    }
  }
  b.pop();
}

function lunch(b:MeshBuilder){
  b.push().translate(1.566,0,1.091);
  for(const s of SIDES)for(const q of SIDES) {
    b.boxOn(.088,.852,.089,beam,.756*s,0,.209*q);
    b.box(.129,.151,.117,brass,.756*s,.084,.209*q);
  }
  b.box(1.743,.11,.588,redwood,0,.842,0);
  // A scalloped cloth falls down the customer side, leaving space
  // between its ends for the painted plum cakes on the top.
  for(let i=0;i<12;i++){
    const x=(i-5.5)*.143;
    const silk=i%2?cream:lacquer;
    b.box(.145,.026,.598,silk,x,.909,0);
    b.box(.145,.274,.038,silk,x,.776,.289);
    b.pole(V(x,.644,.282),V(x,.644,.310),.073,8,silk);
  }
  b.box(1.76,.038,.043,sun,0,.841,.305);
  for(const s of SIDES) {
    const x=s*.631;
    b.cyl(.197,.134,.042,9,cream,x,.925,.007);
    for(let i=0;i<4;i++){
      const a=i*TAU/3;
      b.blob(.086,.078,.101,0,{color:[0xb43e22,0xffc550],sss:.55},
        x+(i===3?0:cos(a)*.1),i===3?1.133:1.03,i===3?0:sin(a)*.107);
    }
    b.blob(.043,.018,.038,0,jam,x,1.208,0);
  }
  b.pop();
}

/** Three loose chalk plums, two small heel marks and a place to join.
 * Nothing on the boards projects far enough to catch a runner. */
function chalk(b:MeshBuilder) {
  b.push().translate(.14,.022,2.56);
  const wash:Paint={color:[0xe2944c,0xe3b466],ao:[.81,1]};
  for(const r of [1.13,1.24,1.46])for(let i=0;i<36;i++){
    if((i*7+Math.round(r*10))%13===6)continue;
    const a=i*TAU/36;
    const point=(theta:number)=>V(r*sin(theta),0,r*cos(theta));
    b.beam(point(a),point(a+.154+.024*sin(11*i)),r===1.24?.032:.018,r===1.46?wash:cream);
  }
  for(let j=0;j<3;j++){
    b.push().rotateY(j*TAU/3).translate(0,.001,.57);
    b.ring(.286,.021,4,15,cream,0,.003,0);
    b.beam(V(.177,0,.208),V(.19,0,.403),.032,cream);
    b.beam(V(.186,0,.33),V(.31,0,.26),.021,cream);
    b.pop();
  }
  for(const s of SIDES){
    b.ring(.358,.022,4,14,wash,2.031*s,0,-.09);
    for(const q of SIDES){
      b.push().translate(2.031*s+.117*q,.002,-.09).rotateY(s*1.28+q*.14);
      b.box(.109,.017,.199,cream);
      b.box(.087,.017,.061,cream,0,0,-.154);
      b.pop();
    }
  }
  b.pop();
}

export function threePlums(k:Kit) {
  const b=k.at(-15,0,5.46,PI).b;
  // The worktop is solid like the other counters. The centre of
  // the game, the inn entrance and its gallery stay open.
  k.solid(1.566,.459,1.091,.868,.459,.302);
  const common=detail(b,'throughMid');
  b.box(1.66,.213,.493,beam,1.566,.782,1.091);
  b.box(4.42,.622,.202,redwood,0,4.041,.276);
  b.box(4.27,.585,.213,lacquer,0,4.071,.307);
  for(const s of SIDES){
    b.box(4.32,.062,.241,brass,0,4.071+s*.294,.31);
    b.pole(V(s*2.098,4.071,.14),V(s*2.098,4.071,.458),.344,10,brass);
    b.pole(V(s*2.098,4.071,.447),V(s*2.098,4.071,.48),.29,10,lacquer);
  }
  common();
  const near=detail(b,'near');
  b.push().translate(0,4.071,.428);
  caption(b,'THREE PLUMS',.346,3.361,sun);
  b.pop();
  for(const s of SIDES){
    flower(b,s*2.098,4.071,.49,1.32);
    tree(b,s);
    b.beam(V(s*2.703,3.23,.081),V(s*2.703,3.24,1.024),.079,redwood);
    b.pole(V(s*2.703,3.24,1.024),V(s*2.703,2.98,1.024),.016,5,brass);
    k.lantern(s*2.703,2.778,1.024,1.256);
  }
  // Opening in the old shutter, a bronze oven throat and the row
  // of warm loaves. A baker works between the oven and the tea board.
  b.push().translate(1.377,1.745,.293);
  b.box(1.357,1.176,.132,beam);
  b.box(1.271,1.088,.093,{color:[0x953a25,0x4b2435],emissive:.56},0,0,.08);
  for(let j=0;j<12;j++) {
    const a=(j+.5)*PI/12;
    b.push().translate(.557*cos(a),-.124+.579*sin(a),.136).rotateZ(a);
    b.box(.156,.133,.199,j%2?brass:redwood);
    b.pop();
  }
  b.box(1.06,.127,.19,glaze,0,-.438,.141);
  for(let j=-2;j<=2;j++) {
    b.blob(.118,.137,.109,0,{color:[0xbe4229,0xffcc70],emissive:.839},j*.207,-.294,.185);
    b.blob(.044,.17,.037,0,{color:0xffc955,emissive:1.71},j*.204,-.256,.036);
  }
  b.pop();
  lunch(b);
  chalk(b);
  near();
}
