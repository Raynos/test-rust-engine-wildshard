import type { Geo } from '../gfx/geo.ts';
import { T } from '../gfx/textures.ts';
import { pixelText, slab, wallLantern } from './props.ts';

type Point=[number,number,number];
const pi=Math.PI;
const cast={color:0x4a5350,layer:T.METAL,uvScale:.71,col:false};
const bronze={...cast,color:0xaaa082};
const wood={color:0x8d785c,layer:T.TIMBER,uvScale:.71,col:false};
const stone={color:0xb5ac95,layer:T.FREESTONE,uvScale:.75,col:true};
const paint=[0x697b6d,0x778576,0x708071,0x79877a,0x737e70,0x657968];

function wheelBadge(g: Geo, r: number) {
  g.torus(r,.080*r,6,28,{...bronze});
  g.torus(r*.82,.041*r,5,28,{...cast});
  for(let i=0;i<8;i++){
    const a=i*pi/4;
    g.beam([r*.20*Math.cos(a),r*.20*Math.sin(a),0],
      [r*.93*Math.cos(a+.10),r*.93*Math.sin(a+.10),0],r*.086,r*.115,bronze);
  }
  g.cyl(.235*r,.26*r,.14*r,12,{...cast,rot:[pi/2,0,0]});
  g.cyl(.119*r,.13*r,.19*r,8,{...bronze,at:[0,0,.07*r],rot:[pi/2,0,0]});
}

/** A parked door on two flange wheels, with a separate lower retaining guide.
 * The wicket in the east leaf gives the closed shop a pedestrian entrance. */
function door(g: Geo, side: number) {
  const w=3.12,h=5.12,z=.68,y=.19;
  for(let j=0;j<11;j++)g.box(w/11-.011,h,.14,{...wood,at:[(j-5)*w/11,y+h/2,z],
    color:paint[(j*3+(side>0?1:0))%paint.length],bevel:.012});
  g.colBox(w,h,.19,{at:[0,y+h/2,z+.01]});
  for(const x of [-1.47,1.47])
    g.box(.163,h+.055,.20,{...wood,at:[x,y+h/2,z+.028],color:0x5f6a5c,bevel:.015});
  for(const h0 of [.31,2.45,5.18])g.box(w+.022,.17,.22,{...wood,at:[0,h0,z+.041],color:0x677364,bevel:.015});
  const brace=(a:Point,b:Point)=>g.beam(a,b,.12,.134,{...wood,color:0x818672});
  brace([-side*1.39,2.53,z+.118],[side*1.39,5.08,z+.118]);
  if(side<0)brace([side*1.39,.42,z+.118],[-side*1.39,2.35,z+.118]);
  else{
    const cx=-.77;
    for(const x of [cx-.44,cx+.44])g.box(.064,1.94,.065,{...cast,at:[x,1.21,z+.134]});
    g.box(.94,.09,.066,{...cast,at:[cx,2.22,z+.134]});
    g.box(.24,.052,.09,{...bronze,at:[cx+.29,1.09,z+.176]});
    g.box(.47,.17,.063,{...cast,at:[cx-.15,.48,z+.14]});
    brace([.016,.40,z+.118],[1.39,2.36,z+.118]);
  }
  for(const x of [-1.12,1.12]){
    g.box(.14,.77,.113,{...cast,at:[x,5.44,z+.092],bevel:.016});
    g.cyl(.156,.156,.115,14,{...cast,at:[x,5.86,z+.037],rot:[pi/2,0,0]});
    g.cyl(.063,.063,.165,8,{...bronze,at:[x,5.86,z+.037],rot:[pi/2,0,0]});
    for(const y0 of [.32,2.46,5.17])g.cyl(.046,.046,.039,6,{...bronze,at:[x,y0,z+.17],rot:[pi/2,0,0]});
  }
  const handle=-side*1.26;
  for(const y0 of [1.11,1.41])g.box(.065,.06,.137,{...cast,at:[handle,y0,z+.177]});
  g.box(.054,.34,.053,{...bronze,at:[handle,1.26,z+.239],bevel:.008});
}

function southMouth(g: Geo) {
  for(const side of [-1,1]){
    g.at(side*4.97,0,0,0,()=>door(g,side));
    // Rubbed jamb stone and trolley rail clips are socketed into the masonry.
    for(let j=0;j<7;j++){
      const h0=.22+j*.80;
      g.box(.44,.765,.13,{...stone,at:[side*3.475,h0+.383,.449],bevel:.018,
        color:j%3?0xafa38c:0xbfb49b});
    }
    g.box(.62,.18,.31,{...stone,at:[side*3.475,5.88,.46],bevel:.02});
    g.box(3.32,.14,.23,{...cast,at:[side*4.94,.20,.76],col:true});
    for(const x of [side*3.59,side*6.29]){
      g.box(.25,.68,.13,{...cast,at:[x,5.94,.52],bevel:.023});
      g.beam([x,5.75,.56],[x,6.13,1.12],.11,.125,cast);
      for(const y of [5.71,6.19])g.cyl(.046,.046,.05,6,{...bronze,at:[x,y,.595],rot:[pi/2,0,0]});
    }
    g.box(3.65,.13,.88,{...cast,at:[side*4.93,6.29,.78],rot:[.09,0,0],col:true});
    g.box(3.68,.084,.07,{...bronze,at:[side*4.93,6.19,1.22]});
    g.at(side*3.25,3.98,1.08,0,()=>wallLantern(g,0xf1cb94,.77));
    g.beam([side*3.45,4.02,.55],[side*3.25,4.02,1.11],.094,.10,cast);
  }
  g.box(13.10,.13,.15,{...cast,at:[0,5.623,.742],col:true});
  g.box(13.13,.055,.208,{...bronze,at:[0,5.686,.742],col:true});
  // The arch key carries the lettered cast fascia, with its wheelmark under
  // the coping. Both tails sit in shallow consoles rather than on the doors.
  for(const side of [-1,1]){
    g.box(.62,.48,.49,{...stone,at:[side*2.94,9.65,.58],bevel:.042});
    g.box(.81,.15,.61,{...stone,at:[side*2.94,9.94,.60],bevel:.022});
  }
  g.box(7.20,.89,.19,{...cast,at:[0,10.44,.55],bevel:.06,col:true});
  for(const y of [10.03,10.86])g.box(7.26,.075,.254,{...bronze,at:[0,y,.56],bevel:.012});
  for(const x of [-3.48,3.48])g.box(.083,.79,.25,{...bronze,at:[x,10.44,.56]});
  g.at(0,10.44,.661,0,()=>pixelText(g,'WHEEL WORKS',.110,{color:0xe0d5b2,emit:.13,depth:.042}));
  g.box(2.02,1.58,.15,{...stone,at:[0,11.72,.48],bevel:.065});
  g.at(0,11.72,.61,0,()=>wheelBadge(g,.62));
}

/** Pass under the ironwork onto a descending freestone threshold. Its three
 * segments stop at the lot edge and meet the height of the existing yard. */
function threshold(g: Geo, width: number, from: number, to: number, split: boolean) {
  const n=split?5:3,cell=width/n;
  for(let i=0;i<n;i++){
    const x=(i-(n-1)/2)*cell;
    g.beam([x,.055,from],[x,-.005,to],cell-.018,.11,{...stone,
      color:[0xb9b09a,0xa7a38e,0xb1a993,0xc0b59b,0xaca58e][i]});
  }
}

function sideEntrance(g: Geo) {
  // Three thin rain sheets land on two curved cast brackets with a central tie.
  for(const x of [-2.10,2.10]){
    g.box(.22,1.02,.17,{...cast,at:[x,3.50,.442],bevel:.024});
    g.beam([x,4.00,.42],[x,3.83,1.85],.16,.16,cast);
    const pts:Point[]=[];
    for(let k=0;k<=6;k++){
      const a=k*pi/12;
      pts.push([x,3.05+.80*Math.sin(a),.49+1.30*(1-Math.cos(a))]);
    }
    g.tube(pts,.084,6,{...cast,curve:false,div:6});
    for(const y of [3.12,3.86])g.cyl(.067,.067,.056,6,{...bronze,at:[x,y,.55],rot:[pi/2,0,0]});
  }
  const cover:Point[]=[[-2.58,4.18,.34],[-2.58,3.94,1.98],[2.58,3.94,1.98],[2.58,4.18,.34]];
  slab(g,cover,[0,-.085,0],{color:0x899489,layer:T.PLATE,uvScale:.69},{color:0x766c59,layer:T.TIMBER});
  g.colBox(5.15,.086,1.65,{at:[0,4.01,1.16],rot:[.145,0,0]});
  g.box(5.18,.14,.10,{...cast,at:[0,3.91,1.96],col:true});
  for(const x of [-2.50,-1.26,0,1.26,2.50])g.beam([x,4.22,.34],[x,3.98,1.97],.051,.063,bronze);
  for(const x of [-1.24,1.24])g.box(.051,.32,.06,{...cast,at:[x,3.73,1.75]});
  g.box(3.23,.44,.10,{...cast,at:[0,3.40,1.75],bevel:.043,col:true});
  g.at(0,3.41,1.812,0,()=>pixelText(g,'RECEIVING',.061,{color:0xe2d5b0,emit:.14,depth:.025}));
  g.at(-1.74,2.60,.62,0,()=>wallLantern(g,0xeac389,.68));
  threshold(g,3.66,.50,1.65,false);
}

export function wagonEntrances(g: Geo,halfLength: number,halfWidth: number) {
  g.at(0,0,halfLength,0,()=>{
    southMouth(g);threshold(g,6.63,.58,1.62,true);
  });
  g.at(-halfWidth,0,0,-pi/2,()=>sideEntrance(g));
}
