import type { Geo } from '../../gfx/geo.ts';
import { T } from '../../gfx/textures.ts';
import type { Chunks } from '../chunks.ts';
import { face, Raw, slab, wallLantern } from '../props.ts';
import { brickColour, kilnBrickwork, stokeSpandrels } from './park-brickwork.ts';
import { stoneArch } from './millwork.ts';

type Point=[number,number,number];
const pi=Math.PI, gap=pi/7;
const stone={color:0xa9a18c,layer:T.FREESTONE,uvScale:.78,col:true};
const iron={color:0x525751,layer:T.METAL,uvScale:.76,col:false};
const rim={...iron,color:0x948a6e};
const oak={color:0x907955,layer:T.TIMBER,uvScale:.73,col:false};
const clay={color:0x938777,layer:T.FREESTONE,uvScale:.92,firebrick:true};
const tile={color:0x94634b,layer:T.ROOF,uvScale:.69};
const tau=pi*2;
export const KILN={x:-116.70,z:174.8,base:.77};
const shed={x:-118.45,z:190.28,deck:1.28,bay:4.80,half:3.05};

/** Circular masonry retains a level mortar bed; the shoulder draws in above
 * the iron bonds. The cut at the bottom is the actual open stoking mouth. */
function shell(g:Geo,y0:number,y1:number,r0:number,r1:number,material:{color:number;layer:number;uvScale:number;firebrick?:boolean},open=0) {
  const r=new Raw(g),segments=32,arc=tau-2*open;
  const pt=(a:number,rad:number,y:number):Point=>[rad*Math.sin(a),y,rad*Math.cos(a)];
  const width=.29;
  for(let i=0;i<segments;i++){
    const a=open+arc*i/segments,b=open+arc*(i+1)/segments;
    const a0=pt(a,r0,y0),b0=pt(b,r0,y0),b1=pt(b,r1,y1),a1=pt(a,r1,y1);
    r.mat(material.firebrick?brickColour(0,0,(y0+y1)/2):material.color,material.layer);
    const u=i*arc*(r0+r1)*.5/segments*material.uvScale;
    face(r,[a0,b0,b1,a1],material.uvScale,.98,u,y0*material.uvScale);
    face(r,[pt(b,r0-width,y0),pt(a,r0-width,y0),pt(a,r1-width,y1),pt(b,r1-width,y1)],material.uvScale,.67,u,y0*material.uvScale);
    face(r,[a1,b1,pt(b,r1-width,y1),pt(a,r1-width,y1)],.76,.96);
    if(open && (i===0||i===segments-1)){
      const t=i===0?a:b,pts=[pt(t,r0-width,y0),pt(t,r0,y0),pt(t,r1,y1),pt(t,r1-width,y1)];
      face(r,i===0?pts.reverse():pts,.76,.84);
    }
  }
  if(material.firebrick)kilnBrickwork(g,y0,y1,r0,r1,open);
  // A course of inclined staves hugs the shell without filling its mouth.
  const sides=16,step=arc/sides,mid=(r0+r1)/2-width/2;
  for(let i=0;i<sides;i++){
    const a=open+step*(i+.5);
    g.at(0,0,0,a,()=>g.colBox(2*mid*Math.tan(step/2)+.026,Math.hypot(y1-y0,r1-r0),width,
      {at:[0,(y1+y0)/2,mid],rot:[Math.atan2(r1-r0,y1-y0),0,0]}));
  }
}

function bond(g:Geo,r:number,y:number,wide:number) {
  g.lathe([[r-.04,-wide/2],[r+.045,-wide/2],[r+.065,-wide*.28],[r+.065,wide*.30],
    [r+.025,wide/2],[r-.04,wide/2]],40,{...iron,at:[0,y,0]});
  for(let i=0;i<8;i++){
    const a=i*pi/4+.19;
    g.at(r*Math.sin(a),y,r*Math.cos(a),a,()=>{
      g.box(.31,wide+.085,.13,{...iron,bevel:.025});
      g.cyl(.047,.047,.055,6,{...rim,at:[.080,0,.078],rot:[pi/2,0,0]});
    });
  }
}

function stokeDoor(g:Geo) {
  const spring=1.72,rx=1.42,ry=1.03,w=.31,depth=1.32;
  for(const s of [-1,1]){
    for(let j=0;j<4;j++)g.box(.42,.416,depth,{...stone,at:[s*1.58,.24+j*.43,.02],bevel:.019});
    g.box(.54,.19,depth+.09,{...stone,at:[s*1.58,1.70,.025],bevel:.022});
  }
  stoneArch(g,rx,ry,spring,w,depth,13);
  for(let j=0;j<13;j++){
    const a=j*pi/13,b=(j+1)*pi/13;
    const x0=(rx+w)*Math.cos(a),x1=(rx+w)*Math.cos(b);
    const y0=spring+(ry+w)*Math.sin(a),y1=spring+(ry+w)*Math.sin(b);
    const f=.38;
    slab(g,[[x0,y0,f],[x0,3.45,f],[x1,3.45,f],[x1,y1,f]],[0,0,-.65],clay,clay);
    g.colBox(x0-x1,3.45-(y0+y1)/2,.65,{at:[(x0+x1)/2,(3.45+(y0+y1)/2)/2,f-.325]});
  }
  stokeSpandrels(g,rx+w,ry+w,spring);
  // The closed lower firedoor bears against an outer cast frame. Looking
  // through its slotted damper reveals the hot throat behind the shutter.
  g.colBox(2.80,2.57,.18,{at:[0,1.28,-.94]});
  g.box(2.78,2.60,.13,{...iron,at:[0,1.29,-1.10],bevel:.050});
  for(const side of [-1,1]){
    g.box(.255,2.58,.31,{...iron,at:[side*1.28,1.29,-.96],bevel:.038});
    for(const y of [.27,.89,1.76,2.34])g.cyl(.043,.045,.037,6,{...rim,
      at:[side*1.28,y,-.788],rot:[pi/2,0,0]});
  }
  g.box(2.48,.20,.30,{...iron,at:[0,2.48,-.96],bevel:.029});
  g.box(2.29,.84,.18,{...iron,at:[0,.71,-.907],color:0x737066,bevel:.052});
  g.box(2.28,.66,.18,{...iron,at:[0,1.99,-.907],color:0x696a60,bevel:.041});
  for(const y of [.41,.97]){
    g.box(.42,.12,.075,{...rim,at:[-.88,y,-.787],bevel:.019});
    g.cyl(.073,.073,.24,8,{...iron,at:[-1.055,y,-.748]});
  }
  for(const y of [1.19,1.62])g.box(2.35,.12,.28,{...iron,at:[0,y,-.931],bevel:.025});
  g.box(2.24,.35,.035,{at:[0,1.405,-1.016],color:0xb8502a,emit:1.0,col:false});
  for(let j=0;j<13;j++){
    const x=(j-6)*.166;
    g.box(.124,.07+(j%3)*.038,.066,{at:[x,1.27+(j%2)*.025,-.977],color:j%3?0xd06a30:0xe89a44,emit:1.5,col:false,bevel:.014});
    g.box(.059,.335,.088,{...iron,at:[x,1.407,-.861],rot:[0,0,-.22],bevel:.012});
  }
  // Quarter-turn catch and the handwheel sit ahead of the hinged leaf.
  g.cyl(.082,.090,.20,12,{...rim,at:[.72,.84,-.737],rot:[pi/2,0,0]});
  g.torus(.213,.035,6,18,{...rim,at:[.72,.84,-.628]});
  for(let i=0;i<3;i++){
    const a=i*tau/3;
    g.beam([.72,.84,-.628],[.72+.19*Math.cos(a),.84+.19*Math.sin(a),-.628],.040,.042,iron);
  }
  g.box(.335,.071,.07,{...rim,at:[.94,.84,-.782]});
  g.box(3.05,.13,2.25,{...stone,at:[0,.018,-.035],color:0x78766a,bevel:.025});
  for(const x of [-.52,.52])g.box(.072,.045,2.36,{...rim,at:[x,.10,-.03],col:false});
}

function bottle(g:Geo) {
  const cut={color:0xa49b84,layer:T.FREESTONE,uvScale:.80};
  shell(g,-.45,.40,4.05,4.01,cut,gap);
  shell(g,.40,.64,4.06,3.95,cut,gap);
  shell(g,.64,3.45,3.93,3.85,clay,gap);
  g.at(0,0,3.47,0,()=>stokeDoor(g));
  shell(g,3.45,4.81,3.85,3.72,clay);
  shell(g,4.81,6.18,3.72,3.40,{...clay,color:0xa4a098});
  shell(g,6.18,7.86,3.40,2.70,clay);
  shell(g,7.86,9.65,2.70,1.70,{...clay,color:0x9b9a8f});
  shell(g,9.65,10.80,1.70,1.27,{...clay,color:0x898b81});
  shell(g,10.80,13.95,1.27,.96,{...clay,color:0x787d73});
  shell(g,13.95,14.25,.96,1.17,cut);
  shell(g,14.25,14.54,1.17,1.15,{color:0x6d7167,layer:T.FREESTONE,uvScale:.77});
  for(const [r,h,w] of [[3.84,3.61,.155],[3.73,4.71,.14],[3.40,6.18,.18],[2.71,7.81,.15],[1.70,9.65,.15],[1.24,11.08,.10],[.98,13.7,.12]])bond(g,r,h,w);
  for(const s of [-1,1])g.at(0,0,0,s*.73,()=>{
    g.box(.94,.29,.85,{...stone,at:[0,.08,3.88],bevel:.046});
    const front:Point[]=[[-.34,.24,4.23],[.34,.24,4.23],[.25,3.58,3.88],[-.25,3.58,3.88]];
    slab(g,front,[0,0,-.63],cut,cut);
    g.colBox(.65,3.45,.51,{at:[0,1.88,3.84],rot:[-.095,0,0]});
    g.box(.70,.18,.63,{...stone,at:[0,3.63,3.80],bevel:.023});
  });
}

// A tile dries on edge across the rack's two laths. The curved pan and
// raised roll show up in silhouette, especially against the open aisle.
function pantile(g:Geo,tint:number){
  const raw=new Raw(g),profile=[[-.27,.020],[-.22,-.013],[-.12,-.039],[0,-.047],[.095,-.036],[.153,-.004],[.19,.056],[.222,.079],[.25,.066],[.273,.034]];
  const sample=(i:number,y:number,back=false):Point=>[profile[i][1]-(back?.041:0),y,profile[i][0]];
  for(let k=1;k<profile.length;k++){
    const a=sample(k-1,0),b=sample(k,0),c=sample(k,.43),d=sample(k-1,.43);
    raw.mat(tint,T.FREESTONE);
    face(raw,[b,a,d,c],1.55,.98,k*.067);
    face(raw,[sample(k-1,0,true),sample(k,0,true),sample(k,.43,true),sample(k-1,.43,true)],1.55,.82,k*.067);
    face(raw,[d,sample(k-1,.43,true),sample(k,.43,true),c],1.2,1.10);
    if(k===1||k===profile.length-1){
      const end=k===1?k-1:k;
      const q=[sample(end,0),sample(end,0,true),sample(end,.43,true),sample(end,.43)];
      face(raw,k===1?q.reverse():q,1.25,.88);
    }
  }
  g.box(.075,.075,.11,{at:[-.074,.365,-.07],color:tint,layer:T.FREESTONE,uvScale:1.1,col:false});
}

function dryingRack(g:Geo,width:number) {
  for(const x of [-width*.46,width*.46])for(const z of [-.47,.47]){
    g.box(.13,2.66,.14,{...oak,at:[x,1.33,z],col:true});
    g.box(.24,.13,.27,{...iron,at:[x,.064,z]});
  }
  for(const y of [.38,.95,1.52,2.09]){
    for(const z of [-.47,.47])g.box(width,.11,.13,{...oak,at:[0,y,z]});
    for(let j=0;j<7;j++)g.box(.14,.073,.95,{...oak,at:[(j-3)*width/7,y+.080,0]});
    const n=Math.floor(width/.31)-1,shift=Math.round(y*6)%3;
    for(let j=0;j<n-shift;j++){
      const x=(j-n*.5+.75)*.30;
      const tint=[0xb18567,0xaf8062,0xb88e6d,0xa9785c][(j+shift)%4];
      g.push().translate(x,y+.123,0).rotateZ(-.15-(j%3)*.027);
      g.group(()=>pantile(g,tint));
      g.pop();
    }
  }
}

function dryingHouse(g:Geo) {
  const w=shed.half,b=shed.bay,eaves=4.45,peak=6.75,len=4*b;
  g.box(w*2+.57,1.12,len+.63,{...stone,at:[0,-.56,0],color:0x96917c});
  for(let j=0;j<4;j++)for(const s of [-1,1])g.box(w+.06,.09,b-.016,{...stone,
    at:[s*(w/2+.026),-.015,(j-1.5)*b],color:j%2?0xab9d85:0xb3a88e});
  for(let j=0;j<=4;j++){
    const z=(j-2)*b;
    for(const s of [-1,1]){
      const x=s*w;
      g.box(.72,.33,.78,{...stone,at:[x,.18,z],bevel:.037});
      g.box(.43,eaves-.31,.44,{...oak,at:[x,(eaves+.31)/2,z],col:true});
      for(const y of [.52,eaves-.30])g.box(.48,.13,.50,{...iron,at:[x,y,z]});
      g.beam([x,eaves-1.16,z],[s*(w-1.10),eaves-.12,z],.19,.22,oak);
      for(const dz of [-1,1])if(j+dz>=0&&j+dz<=4)
        g.beam([x,eaves-1.08,z],[x,eaves-.10,z+dz*1.13],.17,.18,oak);
      g.beam([s*(w+.46),eaves-.26,z],[0,peak,z],.19,.23,oak);
      g.beam([0,eaves,z],[s*1.36,peak-.98,z],.14,.16,oak);
    }
    g.box(w*2+.58,.26,.29,{...oak,at:[0,eaves-.07,z],col:true});
    g.box(.17,peak-eaves,.18,{...oak,at:[0,(eaves+peak)/2,z]});
  }
  for(const s of [-1,1]){
    g.box(.28,.32,len+.53,{...oak,at:[s*w,eaves+.004,0]});
    for(let j=0;j<4;j++){
      const za=(j-2)*b-(j===0?.45:0),zb=(j-1)*b+(j===3?.45:0),zc=(za+zb)/2;
      const opening=j===1||j===2,inner=opening?.75:0,pitch=(peak-eaves+.27)/(w+.49);
      const from:Point=[s*inner,peak+.13-inner*pitch,zc],to:Point=[s*(w+.49),eaves-.14,zc];
      g.beam(from,to,zb-za,.15,{...tile,color:[0x9b7154,0x9e7658,0x936b50,0xa57c5b][j],col:true});
      for(let k=opening?2:0;k<7;k++){
        const t=k/7;
        g.box(.091,.080,zb-za+.045,{...tile,at:[s*(w+.49)*t,peak+.20-(peak-eaves+.27)*t,zc],
          layer:T.FREESTONE,color:k%3?0xa27c60:0x986f52});
      }
    }
    g.box(.12,.18,len+.92,{...iron,at:[s*(w+.51),eaves-.19,0]});
  }
  for(const s of [-1,1]){
    g.cyl(.13,.13,b+.46,10,{...tile,at:[0,peak+.23,s*(1.5*b+.23)],rot:[pi/2,0,0]});
    // Warm air rises through the open middle bays. The louvres throw rain
    // onto the lower roof and the high clay cap closes the joint at each end.
    for(const z of [-b,0,b]){
      g.box(.16,1.26,.18,{...oak,at:[s*.75,peak+.129,z]});
      g.beam([s*.86,peak+.72,z],[0,peak+1.19,z],.16,.16,oak);
    }
    g.box(.18,.15,b*2+.21,{...oak,at:[s*.75,peak+.73,0]});
    for(let j=0;j<3;j++)g.box(.10,.18,b*2-.13,{...oak,at:[s*.77,peak-.20+j*.29,0],rot:[0,0,s*.36]});
    g.beam([0,peak+1.24,0],[s*.99,peak+.70,0],b*2+.55,.11,{...tile,col:true});
    for(const z of [-b,b])g.box(.20,1.04,.21,{...oak,at:[s*.41,peak+.24,z]});
  }
  g.cyl(.11,.11,2*b+.63,10,{...tile,at:[0,peak+1.29,0],rot:[pi/2,0,0]});
  // Timber back, open aisle on the park side. Different stock levels leave
  // daylight through the head bay and the kiln-to-rack transfer passage.
  for(const j of [-1.5,-.5,.5,1.5]){
    g.box(.25,.72,b-.41,{...stone,at:[-w,.37,j*b]});
    for(let k=0;k<4;k++)g.box(.105,.24,b-.42,{...oak,at:[-w,1.09+k*.45,j*b],color:0x8b785b});
    g.beam([-w,.78,(j-.43)*b],[-w,eaves-.25,(j+.43)*b],.15,.20,oak);
  }
  for(const z of [-6.95,-1.25,5.6])g.at(-1.47,.035,z,pi/2,()=>dryingRack(g,3.38));
  for(const z of [-b,b])g.at(w-.20,3.37,z,pi/2,()=>wallLantern(g,0xe5bf87,.80));
}

export const KILN_PASSAGE=shed.z-1.5*shed.bay;
export function kilnWorks(chunks:Chunks, ground:(x:number,z:number)=>number) {
  const k=KILN;
  const g=chunks.solid(k.x,k.z);
  g.at(k.x,k.base,k.z,pi/2,()=>bottle(g));
  const gate=chunks.solid(-110.6,KILN_PASSAGE);
  gate.at(-110.6,.86,KILN_PASSAGE,-pi/2,()=>{
    for(const side of [-1,1]){
      // The two leaves fold outward against the masonry returns.
      gate.box(.53,.26,.62,{...stone,at:[side*1.35,.12,0],bevel:.037});
      gate.box(.37,1.28,.39,{...stone,at:[side*1.35,.88,0],bevel:.029});
      gate.box(.51,.18,.53,{...stone,at:[side*1.35,1.59,0],bevel:.029});
      for(const z of [.32,1.78])gate.box(.065,.97,.068,{...iron,at:[side*1.35,.66,z],col:true});
      for(const y of [.24,1.08])gate.box(.075,.085,1.52,{...iron,at:[side*1.35,y,1.05]});
      for(let j=1;j<6;j++)gate.box(.045,.83,.049,{...iron,at:[side*1.35,.66,.32+j*.24]});
    }
  });
  const d=shed;
  const shop=chunks.solid(d.x,d.z);
  shop.at(d.x,d.deck,d.z,0,()=>dryingHouse(shop));
  // The three nosed treads meet the open centre of the first bay. The top
  // course covers the join at the floor and the bottom lands on the flags.
  const floorEdge=d.x+d.half+.285;
  for(let j=0;j<3;j++){
    const x=floorEdge+1.18-j*.45,top=d.deck-.29+j*.145;
    shop.box(.48,top-.61,2.22,{...stone,at:[x,(top+.61)/2,KILN_PASSAGE],bevel:.016});
  }
  shop.box(.30,.16,2.22,{...stone,at:[floorEdge+.10,d.deck-.08,KILN_PASSAGE]});
  // The transfer turn and the return to the kiln follow the existing verge.
  // Each flag spans four surveyed corners, with its own thin physical bed.
  function flag(x0:number,x1:number,z0:number,z1:number,tint:number) {
    const a=(x:number,z:number):Point=>[x,ground(x,z)+.043,z];
    slab(shop,[a(x0,z0),a(x0,z1),a(x1,z1),a(x1,z0)],[0,-.12,0],{...stone,color:tint},stone);
    const xc=(x0+x1)/2,zc=(z0+z1)/2;
    shop.colBox(x1-x0,.10,z1-z0,{at:[xc,ground(xc,zc)-.006,zc]});
  }
  const hues=[0xaba08a,0xb1a78e,0x9f9985,0xaca38c],lo=KILN_PASSAGE-1.10;
  for(let j=0;j<3;j++)for(let i=0;i<4;i++) {
    const x0=-113.85+i*.758,z0=lo+j*.735;
    flag(x0+.01,x0+.747,z0+.01,z0+.724,hues[(i+2*j)%4]);
  }
  for(let j=0;j<8;j++)for(let i=0;i<2;i++){
    const x0=-113.25+i*.675,z0=lo-(j+1)*.96;
    flag(x0+.01,x0+.663,z0+.01,z0+.949,hues[(i+j)%4]);
  }
}
