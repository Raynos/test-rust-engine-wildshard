import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { Rng } from '../../util/rng.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { P, PI, SIDES, TAU, V, beam, brass, hemp, panel, redwood } from '../kitewick/craft.ts';
import { caption } from '../kitewick/lettering.ts';
import type { Zone } from '../zone.ts';

const stone:Paint = {color:[0x71566a,0xc79972],ao:[.63,1],kind:KIND.rock,jitter:.044};
const chalk:Paint = {color:[0x8e6662,0xedd7a3],ao:[.58,1],kind:KIND.rock};
const green:Paint = {color:[0x2e4a60,0x268c8b],grain:true};
const sea:Paint = {color:[0x317268,0x90c4ae],finish:26};
const red:Paint = {color:[0x852c36,0xda673c],grain:true};
const dark:Paint = {color:[0x392f43,0x71526a],kind:KIND.metal};
const path='windfall';

function post(k: Kit, direction: number, sign: boolean): void {
  const b=k.b;
  b.cyl(.131,.174,1.477,7,redwood,0,-.214,0);
  b.cyl(.161,.248,.372,7,stone,0,-.121,0);
  b.cyl(.159,.157,.144,7,green,0,.991,0);
  b.cyl(.044,.163,.137,7,brass,0,1.263,0);
  const upper=sign?2.283:1.357;
  if(sign){
    b.cyl(.076,.112,1.187,7,beam,0,1.14,0);
    b.box(1.734,.366,.103,green,.19,1.739,.092);
    b.box(1.773,.073,.163,redwood,.19,1.953,.092);
    b.box(1.612,.043,.153,brass,.19,1.544,.092);
    b.push().translate(.024,1.732,.148);
    caption(b,'KITEWICK',.218,1.193);
    b.pop();
    for(const s of SIDES) b.beam(V(.841+.118*s,1.697,.168),V(.841,1.848,.168),.045,{color:P.gold});
    b.box(.048,.165,.04,{color:P.gold},.841,1.719,.168);
  }
  if (direction===1) {
    b.pole(V(-.091,upper,0),V(.675,upper+.155,0),.049,6,beam);
    b.pole(V(.069,upper-.27,0),V(.427,upper+.095,0),.034,6,redwood);
    k.lantern(.601,upper-.217,0,.972);
  }
  const end=detail(b,'near');
  for (let i=0;i<4;i++) b.ring(.144,.018,4,8,hemp,0,.623+i*.035,0);
  b.cyl(.178,.178,.037,8,brass,0,.274,0);
  end();

  for(const side of SIDES) {
    const fly=(t:number,d:number)=>V((sign?1:-1)*t*(side===1?1.25:.857),
      upper-.373+.106*d+Math.sin(t*4.47)*.127+t*side*.15,side*.123+Math.sin(t*8)*.084);
    for (let i=0;i<8;i++) {
      const u=i/8,v=(i+1)/8;
      panel(k.cloth,fly(u,0),fly(v,0),fly(v,1),fly(u,1),i===5?P.ivory:side===1?P.amber:P.red,u*.316,v*.316);
    }
  }
}

function shoulder(b: MeshBuilder, rng:Rng, size:number):void {
  b.push().rotateY(rng.gauss()*.419).rotateZ(rng.gauss()*.184);
  b.blob(size*.712,size*.279,size,1,rng.chance(.258)?chalk:stone);
  if (rng.chance(.36)) b.blob(size*.329,size*.216,size*.72,0,{color:0x929347,kind:KIND.foliage},size*.46,size*.111,size*.24);
  b.pop();
  const small=detail(b,'near');
  for(let i=0;i<3;i++) {
    const r=rng.range(.11,.47)*size;
    b.blob(r,r*.512,r*.728,0,stone,rng.gauss()*size,0,rng.gauss()*size*1.5);
  }
  small();
}

/** Follow the exact curved path that cuts the turf. Stone edging and
 * three worn flags cross it where it bends back towards Kitewick. */
export function homeward(z: Zone): void {
  const land=z.isl(path);
  const points=land.def.paths![0].pts;
  const rng=new Rng(1623);
  for(let i=0;i<points.length-1;i++) {
    const [x,d]=points[i], [u,v]=points[i+1];
    const yaw=Math.atan2(u-x,v-d);
    const length=Math.hypot(x-u,d-v);
    const step=(f:number,h:number)=>z.put(path,x+(u-x)*f+Math.cos(yaw)*h,d+(v-d)*f-Math.sin(yaw)*h,yaw);
    for(let j=0;j<length/.409;j++) {
      if (rng.chance(i===0 ? .75 : .32)) continue;
      const s=rng.chance(.58)?1:-1;
      const k=step(j*.409/length,s*rng.range(1.006,1.403));
      shoulder(k.b,rng,rng.range(.138,.422));
    }
    if (i===1 || i===3 || i===4) {
      const sign=i===3, f=sign ? .571 : i===1 ? .284 : .228;
      const side=i===1?1:-1;
      const setback=side*(sign?1.368:1.779);
      const k=z.put(path,x+(u-x)*f+Math.cos(yaw)*setback,
        d+(v-d)*f-Math.sin(yaw)*setback,yaw+PI+side*.32);
      post(k,i===4?-1:1,sign);
    }
    if (i<3) continue;
    for (let j=0;j<3;j++) {
      for(const h of [-.679,0,.679]) {
        const k=step(.51+j*.407/length,rng.gauss()*.063+h);
        const b=k.b;
        b.push().rotateY(rng.gauss()*.103).rotateX(.053);
        b.box(rng.range(.43,.648),.18,.331,j===1?chalk:stone,0,-.065,0);
        b.pop();
      }
    }
  }
}

/** The updraft rises between four broken ceramic lips with streamers
 * pulled into the column. Low on the lake side, tipped up on the hill. */
export function windCup(z: Zone, x: number, d: number): void {
  const rng=new Rng(523);
  for(let i=0;i<24;i++) {
    if (i%6===0) continue;
    const a=i*TAU/24;
    const r=2.819;
    const k=z.put(path,x+Math.sin(a)*r,d+Math.cos(a)*r,a);
    const b=k.b;
    const high=.067+.056*(i%6);
    b.push().rotateX(-.139);
    b.box(.739,.61,.374,stone,0,high-.439,0);
    b.box(.717,.174,.439,sea,0,high-.087,0);
    b.box(.624,.041,.075,brass,0,high,.074);
    b.box(.699,.057,.108,brass,0,high-.074,.224);
    b.box(.732,.1,.014,green,0,high-.158,.231);
    b.pop();
    if(i%6===5){
      b.cyl(.081,.129,.862,7,red,0,high-.176,0);
      b.cyl(.112,.117,.095,7,brass,0,high+.584,0);
      b.cyl(.052,.109,.234,6,{color:0xa5f2dc,kind:KIND.glow,emissive:.846},0,high+.679,0);
      b.pole(V(-.29,high+.114,.11),V(.337,high+.623,.11),.03,5,brass);
      b.pole(V(-.341,high+.657,.11),V(.265,high+.116,.11),.03,5,brass);
      b.box(.061,.638,.082,brass,0,high+.342,.117);
      for (const s of SIDES) {
        b.beam(V(s*.214,high+.61,.114),V(0,high+.854,.114),.054,brass);
        b.beam(V(s*.154,high+.847,.114),V(0,high+1.049,.114),.044,brass);
      }
      const rise=rng.range(1.623,2.823);
      for(const s of SIDES){
        const fly=(t:number,h:number)=>V(s*.044+t*.867+.164*Math.sin(t*6.19),high+.491+rise*t+.176*s*t,
          (h-.5)*.178+.047*Math.sin(t*9.6)-.781*t);
        for(let j=0;j<10;j++) {
          const u=j/10,v=(j+1)/10;
          panel(k.cloth,fly(u,0),fly(v,0),fly(v,1),fly(u,1),j===7?P.gold:s===1?P.ivory:0x409a9f,.29*u,.29*v);
        }
      }
    }
  }
}

/** Quill left a travelling box strapped to a heavier freight crate.
 * Keep the old solid stack in place when the smaller box leaves. */
export function unmarked(z: Zone): void {
  const spot=z.pt(path,-30,20);
  const k=z.put(path,-30,20,.7,1.5);
  k.crate(.9).crate(.6,.9,0,.3,.4);
  const b=k.b;
  const ink:Paint={color:[0x4a2642,0x833454],finish:16};
  const near=detail(b,'near');
  // The label was scraped off. Two corners cling on with their nails.
  for (const s of SIDES) {
    b.box(.029,.832,.056,dark,.302*s,.458,.471);
    b.box(.032,.034,.952,dark,.302*s,.92,0);
    b.tri(V(s*.318,.423,.51),V(s*.132,.448,.512),V(s*.319,.576,.514),{color:P.chalk},true);
    b.pole(V(.294*s,.469,.51),V(.294*s,.469,.531),.021,5,brass);
    b.push().translate(.319*s,.946,.013).rotateY(s*.274);
    b.box(.201,.037,.151,ink);
    b.pop();
  }
  near();
  const caseNode=z.piece(kit=>{
    const m=kit.b;
    m.box(.628,.293,.422,ink,0,.165,0);
    m.box(.668,.059,.464,redwood,0,.31,0);
    m.box(.669,.044,.469,beam,0,.033,0);
    for (const s of SIDES) {
      m.box(.094,.334,.462,{color:0x62362d,finish:20},s*.207,.176,0);
      m.box(.109,.081,.039,brass,s*.207,.232,.24);
      m.box(.064,.041,.041,beam,s*.207,.232,.244);
      m.box(.086,.031,.027,brass,s*.207,.21,.257);
      m.box(.021,.055,.033,brass,s*.207,.227,.273);
      m.box(.102,.046,.074,brass,s*.278,.306,.208);
    }
    m.pole(V(0,.229,.222),V(0,.229,.267),.056,9,red);
    m.torus(.035,.009,3,9,brass,0,.229,.268);
    m.torus(.086,.017,4,13,hemp,0,.349,0,PI);
  });
  caseNode.name='Windfall • the unmarked crate';
  caseNode.position.copy(k.world(-.022,.929,.025));
  caseNode.rotation.y=.533;
  z.questObject('quill_crate',spot.clone().add(V(0,.6,0)),"Quill's Crate",'Take');
  z.ticks.push((_dt,{rpg})=>{
    caseNode.visible=!rpg.flag('quill_friend') && !rpg.inventory.count('quill_crate');
  });
}
