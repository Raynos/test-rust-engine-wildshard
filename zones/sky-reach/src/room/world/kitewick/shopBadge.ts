import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import { brass, hemp, PI, redwood, SIDES, TAU, V } from './craft.ts';
import type { P } from './craft.ts';
import { caption } from './lettering.ts';

// A painted pierced sign, hung just below the front spar. Each shares
// its large mark with the object passed to the next counter.
const lacquer=[0x665334,0xa83832,0x225376,0x70375a];
const legends=['PICKED TODAY','PELL’S','POST','LIN’S SILKS'];
const sun:Paint={color:[0xffba49,0xffefb0],emissive:.46,finish:17};
const cream:Paint={color:0xffebb1,emissive:.23,sss:.56};

function seal(b:MeshBuilder,id:number) {
  b.pole(V(0,0,-.11),V(0,0,.032),.353,12,brass);
  b.pole(V(0,0,.032),V(0,0,.071),.317,12,{color:0x60273d});
  b.push().translate(0,0,.096);
  if(id===0) {
    b.blob(.177,.168,.118,1,{color:[0xcf2444,0xff7867],emissive:.38},0,-.035,0);
    b.beam(V(0,.07,0),V(-.085,.221,0),.029,sun);
    b.push().translate(.052,.162,.013).rotateZ(.358);
    b.blob(.116,.057,.038,0,{color:0xcadc45,emissive:.38});
    b.pop();
    b.blob(.052,.021,.012,0,cream,.061,.03,.101);
  }else if(id===1) {
    b.cyl(.074,.157,.22,8,{color:0x4dada0,emissive:.42},0,-.163,0);
    b.cyl(.065,.054,.145,8,cream,0,.047,0);
    b.cyl(.098,.094,.053,8,sun,0,.143,0);
    b.box(.076,.186,.038,cream,0,-.063,.122);
    b.box(.175,.073,.038,cream,0,-.063,.122);
  }else if(id===2) {
    b.box(.396,.238,.061,cream);
    for(const s of SIDES)b.beam(V(.184*s,.108,.033),V(0,-.032,.033),.029,redwood);
    b.box(.097,.087,.038,{color:0xef5439},0,-.014,.064);
  }else {
    b.push().rotateZ(-.52);
    b.cyl(.108,.108,.328,9,{color:0x56c0b3,emissive:.3},0,-.164,0);
    for(const s of SIDES)b.cyl(.151,.147,.042,9,cream,0,s*.167-.021,0);
    b.ring(.11,.017,4,9,cream);
    b.pop();
  }
  b.pop();
}

export function shopBadge(b:MeshBuilder,s:number,d:number):void {
  const id=(s>0?2:0)+(d>0?1:0),side=s*d;
  const painted:Paint={color:[0x59283a,lacquer[id]],grain:'x'};
  const middle=detail(b,'throughMid');
  b.push().translate(side*1.28,2.931,2.036);
  for(const q of SIDES) {
    b.box(2.41,.058,.134,brass,0,q*.232,.01);
    b.pole(V(q*.838,0,0),V(q*.838,.665,-.104),.025,5,hemp);
  }
  b.box(2.39,.438,.114,painted);
  b.pop();
  middle();
  const close=detail(b,'near');
  b.push().translate(side*1.28,2.931,2.036);
  b.push().translate(-side*.121,0,.071);
  caption(b,legends[id],.22,1.68,cream);
  b.pop();
  for(const q of SIDES) {
    b.push().translate(q*.838,.401,-.063).rotateX(PI/2);
    b.ring(.085,.023,5,9,brass);
    b.pop();
  }
  b.push().translate(side*1.033,0,.106);
  for(let i=0;i<8;i++){
    b.push().rotateZ(i*TAU/8);
    b.box(.091,.108,.065,sun,0,.33,0);
    b.pop();
  }
  seal(b,id);
  b.pop().pop();
  close();
}
