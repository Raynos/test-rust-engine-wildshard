import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import { PI, SIDES, TAU, V, panel } from '../kitewick/craft.ts';
import { bronze, enamel, gilt, ink, marble, night, rose, salt, slate, verde, white } from './palette.ts';
import type { Temple } from './palette.ts';

const drum:Paint={color:[0x835261,0xc18d71],kind:KIND.rock,ao:[.72,.97],jitter:.044};
const deep:Paint={color:[0x544357,0x967976],kind:KIND.rock,jitter:.058};

/** A fired clay pinnacle, the eight burning feathers of a smith's bellows
 * and the backs of the sheaths that hold them. */
export function brazier(b:MeshBuilder,n=8):void {
  b.cyl(.661,.841,.199,12,slate);
  b.cyl(.963,.568,.307,12,bronze,0,.194,0);
  b.cyl(1.104,.928,.128,12,ink[0],0,.498,0);
  b.cyl(1.14,1.077,.071,12,gilt,0,.624,0);
  b.cyl(1.01,1.116,.046,12,night,0,.691,0);
  const trim=detail(b,'throughMid');
  for(let i=0;i<n;i++) {
    b.push().rotateY(i*TAU/n);
    const root=V(0,.322,.821), hip=V(0,.826,1.27);
    const tip=V(.102,1.691,1.484);
    for(const s of SIDES){
      const p=V(.14*s,.756,1.106);
      const q=V(.111*s,1.123,1.222);
      b.tri(root,hip,p,bronze,true);
      b.quad(p,hip,tip,q,s===1?gilt:bronze,true);
    }
    b.pop();
  }
  trim();
  const close=detail(b,'near');
  for(let i=0;i<13;i++){
    const a=i*2.399, r=.173+.644*Math.sqrt(i/13);
    b.blob(.188,.144,.229,0,i%4?slate:ink[0],Math.sin(a)*r,.737,Math.cos(a)*r);
  }
  close();
}

/** Curved on three axes. The lifted leading edge forms a bright rib,
 * then each panel drops back into the shadow of its neighbour. */
export function pinion(b: MeshBuilder, length:number, width:number, offset:number,
  curl:number,back:number,skin:Paint,hem:Paint):void {
  const corner=(u:number,d:number)=>{
    const chord=width*Math.pow(Math.sin(PI*(u*.873+.114)),.63);
    return V(offset*u+curl*u*u+(d-.5)*chord,
      length*(u-.026*Math.sin(PI*u)*d),back*u-.137*chord*Math.sin(PI*d)+.318*d*u);
  };
  const n=7;
  for(let j=0;j<n;j++){
    const u=j/n,v=(j+1)/n;
    const base=corner(u,0), tip=corner(v,0);
    b.quad(base,tip,corner(v,.313),corner(u,.313),hem,true);
    b.quad(corner(u,.313),corner(v,.313),corner(v,1),corner(u,1),j===4?gilt:skin,true);
    b.beam(base,tip,.071,bronze,.092);
  }
}

function galeFin(b:MeshBuilder,c:MeshBuilder,tall:boolean):void{
  b.cyl(.231,.571,.761,8,verde);
  b.push().translate(-.044,.294,.037);
  const scale=tall?1.16:.806;
  b.scale(scale);
  for(let i=0;i<3;i++) {
    b.push().translate(.171*i,0,i*.126);
    pinion(b,5.31-.672*i,.776-.089*i,-1.144+.934*i,2.374,-.376,ink[1],i===1?white:enamel[1]);
    b.pop();
  }
  b.pop();
  const end=detail(c,'throughMid');
  for (let j=0;j<2;j++){
    const length=(j?3.15:4.571)*scale;
    const strip=(t:number,w:number)=>V(-.044+1.193*scale+t*length,
      .294+5.211*scale-.986*t+t*.72*Math.sin(5.58*t)+w*.14-.203*j,
      -.29*scale+.217*Math.sin(t*TAU)+.273*j);
    for (let i=0;i<13;i++) {
      const u=i/13,v=(i+1)/13;
      panel(c,strip(u,0),strip(v,0),strip(v,1),strip(u,1),j===0?0xf2c263:0x71dcd7,.429*u,.429*v);
    }
  }
  end();
}

export function organPipe(b: MeshBuilder, h:number,r:number,style:Temple=2):void {
  // The inner cavity continues behind the angled flue mouth.
  b.cyl(r*.82,r*.669,.394,9,night);
  b.cyl(r,r*.777,.196,9,gilt,0,.288,0);
  b.cyl(r,r,h-.656,9,bronze,0,.481,0,true);
  b.cyl(r*.88,r*.88,.013,9,night,0,h-.473,0);
  b.cyl(r*1.129,r*.989,.197,9,gilt,0,h-.178,0,true);
  const end=detail(b,'throughMid');
  b.cyl(r*1.082,r*1.068,.187,9,ink[style],0,h-.473,0);
  b.cyl(r*1.179,r*1.164,.069,9,gilt,0,h-.257,0,true);
  b.box(r*.817,r*.64,.031,night,0,.743,r);
  b.box(r*.953,r*.177,.098,gilt,0,.743+r*.39,r);
  b.ring(r,.025,3,9,gilt,0,.494,0);
  end();
}

function chimes(b:MeshBuilder,tall:boolean):void {
  const base=tall?3.876:2.581;
  for(let i=0;i<3;i++) {
    b.push().translate((i-1)*.459,.029,Math.abs(i-1)*.314);
    organPipe(b,base-(i===0 ? .88 : i===2 ? .493 : 0),.234);
    b.pop();
  }
  b.torus(1.091,.079,5,19,bronze,0,1.268,0);
  const close=detail(b,'near');
  b.torus(1.179,.029,4,19,gilt,0,1.268,.031);
  for (const s of SIDES) b.pole(V(.626*s,1.899,.356),V(.894*s,.168,.352),.034,5,gilt);
  close();
}

export function spire(b:MeshBuilder,c:MeshBuilder,style:Temple,h:number,tall:boolean):void {
  // Bury the lowest courses in the slope. The stair is lower on the
  // cliff side of the old drum, which used to leave a post hanging.
  const sides=style===0?8:10;
  b.cyl(.907,1.082,2.582,sides,slate,0,-2.44,0);
  b.cyl(.976,.841,.297,sides,marble,0,.12,0);
  b.cyl(.784,1.013,.358,sides,white,0,.407,0);
  b.cyl(.609,.766,h-1.691,sides,style===0?drum:style===1?white:deep,0,.747,0);
  b.cyl(.884,.604,.632,sides,marble,0,h-.981,0);
  b.cyl(.928,.982,.327,sides,salt,0,h-.357,0);
  const mid=detail(b,'throughMid');
  b.cyl(.746,.779,.396,sides,ink[style],0,.796,0);
  b.cyl(.813,.787,.059,sides,bronze,0,.763,0);
  b.cyl(.788,.792,.078,sides,gilt,0,1.162,0);
  b.cyl(.671,.672,.242,sides,ink[style],0,h-1.279,0);
  b.cyl(.708,.701,.085,sides,gilt,0,h-1.084,0);
  b.cyl(.979,.934,.087,sides,bronze,0,h-.086,0);
  for(const s of SIDES) {
    b.push().rotateY(s*PI/2);
    b.beam(V(0,1.222,.731),V(0,h-1.241,.582),.274,slate,.078);
    b.beam(V(0,1.184,.757),V(0,h-1.237,.616),.13,enamel[style],.046);
    b.pop();
  }
  for (let j=0;j<3;j++){
    const d=j*TAU/3;
    b.push().rotateY(d+PI);
    b.beam(V(0,.329,.851),V(0,1.892,.641),.206,rose);
    b.pop();
  }
  mid();

  const close=detail(b,'near');
  for(let i=0;i<5;i++) {
    const y=1.869+i*(h-3.56)/5;
    const rad=.773-.145*(y-.741)/(h-1.69);
    b.cyl(rad,rad,.027,sides,slate,0,y,0,true);
    if (i===1) b.cyl(rad+.024,rad+.018,.074,sides,bronze,0,y-.071,0,true);
  }
  for(let j=0;j<sides;j++){
    b.push().rotateY((j+.5)*TAU/sides);
    b.push().translate(0,.973,.758).rotateZ(PI/4);
    b.box(.124,.124,.034,gilt);
    b.pop();
    b.box(.157,.171,.143,bronze,0,h-.407,.884);
    b.pop();
  }
  close();
  b.push().translate(0,h,0);
  c.push().translate(0,h,0);
  if(style===0) {
    b.scale(tall ? .994 : .692);
    brazier(b);
  } else if(style===1) galeFin(b,c,tall);
  else chimes(b,tall);
  c.pop();
  b.pop();
}
