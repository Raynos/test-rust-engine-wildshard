import { Rng, TAU } from '../core/util.ts';
import type { Geo } from '../gfx/geo.ts';
import { T } from '../gfx/textures.ts';
import { pixelText, Raw } from './props.ts';

type Point = [number,number,number];
const iron=0x625e55, brass=0xb29a71, joint=0x47443e;
const radiusPoint=(r:number,a:number,y:number):Point=>[r*Math.sin(a),y,r*Math.cos(a)];

/** Machined rings are cast in sectors. Their joints line up with the eight furnace ducts. */
function seatRing(g:Geo,r:number,width:number,material:number,tone:number){
  const raw=new Raw(g), count=r>30?128:64;
  raw.mat(tone,material);
  for(let i=0;i<count;i++){
    const a=TAU*i/count,b=TAU*(i+1)/count;
    raw.flatQuad(radiusPoint(r-width/2,a,.039),radiusPoint(r+width/2,a,.039),
      radiusPoint(r+width/2,b,.039),radiusPoint(r-width/2,b,.039),.56,i%8===0?.83:1);
  }
}

export const ductStart = 12, ductEnd = 54;
const panelCount = 16;
const panelLength = (ductEnd - ductStart) / panelCount;
const slats = 9, slatSpacing = (panelLength - .12) / slats;

/** Midpoint of a clear slot behind a louvre, measured radially from the hall centre. */
export function furnaceSlot(): number {
  const panel = Math.floor(Math.random() * panelCount);
  const slat = Math.floor(Math.random() * (slats - 1));
  return ductStart + panelLength * panel + .18 + slatSpacing * slat + (.121 + slatSpacing) / 2;
}

/** Two banks of slats sit on three continuous ledges. The space between them opens into the duct. */
function ventRun(g:Geo){
  const start=ductStart,end=ductEnd,panels=panelCount,length=panelLength;
  const raw=new Raw(g);
  const rail=(x:number,w:number,y:number,h:number,tone:number)=>{
    g.box(w,h,end-start,{at:[x,y,(end+start)/2],color:tone,layer:T.METAL,uvScale:.5,col:'none'});
  };
  for(const sx of [-1,1]){
    rail(sx*1.05,.14,-.09,.23,iron);
    rail(sx*1.15,.07,-.01,.075,brass);
  }
  rail(0,.17,-.076,.24,iron);
  for(let n=0;n<panels;n++){
    const z0=start+length*n;
    g.box(2.17,.15,.095,{at:[0,-.052,z0+.056],color:iron,layer:T.METAL,col:'none'});
    raw.mat(n%3===0?0x756e60:iron,T.METAL);
    for(let j=0;j<slats;j++){
      const z=z0+.18+j*slatSpacing;
      for(const side of [-1,1]){
        const left=side<0?-1.03:.072,right=side<0?-.072:1.03;
        raw.flatQuad([left,.018,z],[left,.027,z+.121],[right,.027,z+.121],[right,.018,z],.64);
        raw.flatQuad([left,-.13,z],[left,.018,z],[right,.018,z],[right,-.13,z],.64,.75);
      }
    }
    for(const x of [-1.05,1.05])g.cyl(.049,.054,.018,6,{at:[x,.033,z0+.16],color:brass,layer:T.METAL,col:'none'});
  }
}

export function furnaceFloor(g:Geo){
  g.cyl(62,62,.65,64,{at:[0,-.66,0],color:joint,layer:T.FREESTONE,uv:'world',uvScale:.5,col:'none'});
  g.colBox(128,4,128,{at:[0,-2,0]});
  const raw=new Raw(g),rng=new Rng(73511);
  const bands=[10,12,14,16.1,18.6,21.3,23.7,26,28.8,31.3,34.3,37,39.7,42,44.7,47.3,50,52,54,56.6,59.2,62];
  for(let row=0;row<bands.length-1;row++){
    const lo=bands[row]+.014,hi=bands[row+1]-.014;
    const vent=lo>=12 && hi<=54, innerCut=vent?Math.asin(1.18/lo):0,outerCut=vent?Math.asin(1.18/hi):0;
    const count=Math.max(3,Math.round((lo+hi)*.5*(Math.PI/4)/3.3));
    for(let wedge=0;wedge<8;wedge++){
      const base=wedge*Math.PI/4, span=Math.PI/4, offset=(row%2)*.5;
      for(let col=0;col<count+(offset?1:0);col++){
        const f0=Math.max(0,(col-offset)/count),f1=Math.min(1,(col+1-offset)/count);
        const a=base+innerCut+(span-2*innerCut)*f0+.014/lo, b=base+innerCut+(span-2*innerCut)*f1-.014/lo;
        const c=base+outerCut+(span-2*outerCut)*f0+.014/hi, d=base+outerCut+(span-2*outerCut)*f1-.014/hi;
        const tone=rng.pick([0x968d7e,0x8c867c,0x9e9587,0xa0988a,0x8e887e]), y=rng.range(.004,.017);
        raw.mat(tone,T.FREESTONE);
        // Eight corners leave a small nick at each radial joint.
        const r=[lo,lo+.09,hi-.07,hi,hi,hi-.10,lo+.06,lo];
        const angles=[a+.09/lo,a,c,c+.08/hi,d-.08/hi,d,b,b-.08/lo];
        const u=rng.next(),v=rng.next(), top:number[]=[],foot:number[]=[];
        for(let j=0;j<8;j++){
          const [x,,z]=radiusPoint(r[j],angles[j],0);
          top.push(raw.v(x,y,z,0,1,0,x*.39+u,z*.39+v));
          foot.push(raw.v(x,-.34,z,0,1,0,x*.39+u,z*.39+v,.55));
        }
        for(let j=1;j<7;j++)raw.tri(top[0],top[j],top[j+1]);
        for(let j=0;j<8;j++){const k=(j+1)%8;raw.quad(top[j],foot[j],foot[k],top[k]);}
      }
    }
  }
  g.cyl(10,10,.36,64,{at:[0,-.159,0],color:0x817967,layer:T.PLATE,uv:'world',uvScale:.46,col:'none'});
  for(const [r,w] of [[9.8,.28],[26,.15],[42,.22],[56.6,.33]])seatRing(g,r,w,T.BRASS,brass);
  for(let i=0;i<8;i++){
    g.push().rotateY(i*Math.PI/4);
    ventRun(g);
    g.rotateY(Math.PI/8);
    // A narrow inlaid line identifies the boundary of each burn sector throughout combat.
    g.box(.13,.035,44,{at:[0,.024,34],color:0xc0ad8e,layer:T.METAL,uvScale:.46,col:'none'});
    g.box(1.65,.045,.86,{at:[0,.045,24.2],color:0x4a4b45,layer:T.METAL,col:'none'});
    g.push().translate(0,.072,24.2).rotateY(Math.PI).rotateX(-Math.PI/2);
    pixelText(g,String((i+1)*10),.12,{color:0xcbbb93,depth:.009});g.pop();
    g.pop();
  }
}
