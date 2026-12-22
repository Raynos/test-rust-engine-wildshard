import { TAU } from '../../core/util.ts';
import type { Geo } from '../../gfx/geo.ts';
import { T } from '../../gfx/textures.ts';
import { Raw, gableRoof, hipRoof, pixelText } from '../props.ts';
import { ASHLAR, CHALK, IRON, OAK, SLATE, VERDIGRIS, stoneArch } from '../west/millwork.ts';
import type { BRASS } from '../west/millwork.ts';

type Point = [number, number, number];
const iron = { color: IRON, layer: T.METAL, col: 'none' } as const;
const copper = { color: 0xa56c42, layer: T.BRASS, col: 'none' } as const;
const stone = { color: ASHLAR, layer: T.FREESTONE, uvScale: 0.58, col: 'none' } as const;
const porcelain = { color: 0xc4c4ac, layer: T.TILE, col: 'none' } as const;
const live = { color: 0x81c4ca, layer: T.FLAT, emit: 0.72, col: 'none' } as const;

/** Wound sections sit on an octagonal switching chamber. Its four feed heads line up with the apron. */
export function greatInductionCoil(g: Geo) {
  g.cylUp(4.08,4.32,0.36,8,{...stone,col:true});
  g.cylUp(3.71,3.94,3.15,8,{at:[0,0.36,0],color:0x947f69,layer:T.BRICK,uvScale:0.43,col:true});
  g.cylUp(4.03,3.74,0.43,8,{at:[0,3.51,0],...stone});
  g.cylUp(3.84,4.00,0.36,16,{at:[0,3.94,0],...iron});
  for(const yaw of [2.16,0.11,-1.53,-2.97]) g.at(0,0,0,yaw,()=>{
    g.at(0,0.36,3.59,0,()=>{
      g.box(1.61,1.93,0.18,{at:[0,0.965,0],...iron});
      for(const side of [-1,1]) g.box(0.29,1.70,0.56,{at:[side*0.97,0.85,0.03],...stone});
      stoneArch(g,0.83,0.62,1.67,0.32,0.52,9);
      for(let j=0;j<5;j++)g.box(1.18,0.07,0.11,{at:[0,0.69+j*0.21,0.14],...copper});
      g.box(1.21,0.12,0.08,{at:[0,1.71,0.12],...live});
    });
  });
  g.at(0,0,0,2.16,()=>{
    g.box(3.08,0.55,0.13,{at:[0,3.05,3.64],...iron});
    g.at(0,3.05,3.715,0,()=>pixelText(g,'GREAT COIL',0.056,{color:CHALK,emit:0.14}));
  });
  const bottom=4.30, pitch=4.75, sections=8;
  for(let i=0;i<sections;i++){
    const y=bottom+i*pitch, r=2.95-i*0.162;
    // Cast ring, insulating throat, three turns of copper, then a weather hood and its sight glass.
    g.cylUp(r+0.36,r+0.40,0.30,24,{at:[0,y,0],...iron});
    g.cylUp(r*0.87,r*0.89,3.12,24,{at:[0,y+0.30,0],...porcelain});
    for(let j=0;j<3;j++){
      const h=y+0.55+j*1.07;
      g.cylUp(r*0.99,r*0.88,0.12,24,{at:[0,h,0],...porcelain});
      g.cylUp(r*0.89,r*0.99,0.32,24,{at:[0,h+0.12,0],...porcelain});
    }
    const wire:Point[]=[];
    for(let j=0;j<=52;j++){
      const a=TAU*3*j/52;
      wire.push([Math.sin(a)*(r+0.046),y+0.53+j*2.66/52,Math.cos(a)*(r+0.046)]);
    }
    g.tube(wire,0.155,6,{...copper,curve:false,div:52});
    g.cylUp(r+0.18,r-0.08,0.21,24,{at:[0,y+3.42,0],...copper});
    g.cylUp(r+0.16,r+0.16,0.44,24,{at:[0,y+3.63,0],...live});
    g.cylUp(r+0.58,r+0.19,0.18,24,{at:[0,y+4.07,0],...iron});
    g.cylUp(r+0.03,r+0.58,0.50,24,{at:[0,y+4.25,0],color:VERDIGRIS,layer:T.METAL,col:'none'});
    for(let j=0;j<8;j++){
      const a=(j+i%2*0.5)*TAU/8,x=Math.sin(a),z=Math.cos(a);
      g.cylUp(0.105,0.105,3.28,7,{at:[x*(r+0.23),y+0.18,z*(r+0.23)],...iron});
      g.cylUp(0.15,0.15,0.14,6,{at:[x*(r+0.23),y+0.30,z*(r+0.23)],...copper});
      g.box(0.14,0.51,0.21,{at:[x*(r+0.17),y+3.86,z*(r+0.17)],rot:[0,a,0],...iron});
    }
  }
  // The fourth joint has a copper lug for each possible overhead lead.
  for(let j=0;j<6;j++){
    const a=j*TAU/6+0.2,x=Math.cos(a),z=Math.sin(a);
    g.beam([x*2.35,23.51,z*2.35],[x*3.48,23.51,z*3.48],0.19,0.20,copper);
    g.sphere(0.15,8,6,{at:[x*3.48,23.51,z*3.48],...copper});
  }
  g.colCyl(2.7,19,{at:[0,bottom+9.5,0]});
  g.colCyl(2.16,19,{at:[0,bottom+28.5,0]});
  const crown=bottom+sections*pitch;
  g.cylUp(2.67,1.94,0.78,24,{at:[0,crown,0],...porcelain});
  g.torus(2.49,0.29,8,28,{at:[0,crown+0.81,0],rot:[Math.PI/2,0,0],...copper});
  g.cylUp(0.28,0.52,1.92,12,{at:[0,crown+0.78,0],...copper});
  g.sphere(0.35,12,8,{at:[0,45.0,0],...live});
  return 45.35;
}

/** Field spare, laid along local X in two chocked saddles. */
export function spareBushing(g: Geo) {
  for(const x of [-0.54,0.54]){
    g.box(0.30,0.18,0.94,{at:[x,0.09,0],color:OAK,layer:T.TIMBER,col:'none'});
    for(const side of [-1,1])g.box(0.25,0.28,0.18,{at:[x,0.25,side*0.30],rot:[side*0.36,0,0],...iron});
  }
  const shaft={rot:[0,0,Math.PI/2] as Point};
  g.cyl(0.24,0.24,1.69,12,{at:[0,0.51,0],...shaft,...porcelain});
  for(let j=0;j<6;j++)g.cyl(0.23,0.37,0.16,12,{at:[-.42+j*.17,0.51,0],...shaft,...porcelain});
  for(const side of [-1,1]){
    g.cyl(0.30,0.30,0.24,12,{at:[side*.73,0.51,0],...shaft,...copper});
    g.cyl(0.12,0.12,0.17,8,{at:[side*.93,0.51,0],...shaft,...iron});
  }
}

/** Last Light's relay desk in the existing insulator rack footprint. Its switchgear faces the camp. */
export function relayHouse(g:Geo) {
  for(const side of [-1,1]){
    g.box(0.42,0.26,2.13,{at:[side*1.34,0.13,0],...stone});
    for(const z of [-0.82,0.82])g.box(0.16,2.68,0.18,{at:[side*1.34,1.60,z],color:OAK,layer:T.TIMBER,col:true});
    g.box(0.22,0.21,2.18,{at:[side*1.34,2.97,0],color:OAK,layer:T.TIMBER,col:'none'});
  }
  g.at(0,3.08,0,0,()=>gableRoof(g,3.05,2.35,0.78,{color:SLATE,trim:OAK,ov:0.17,ovG:0.18}));
  g.box(2.42,1.01,0.65,{at:[0,0.505,-0.36],...iron,col:true});
  g.box(2.62,0.13,0.91,{at:[0,1.075,-0.32],color:OAK,layer:T.TIMBER,col:'none'});
  g.box(2.30,1.29,0.20,{at:[0,1.785,-0.58],color:VERDIGRIS,layer:T.PANEL,col:'none'});
  for(const x of [-0.69,0,0.69]){
    g.cyl(0.21,0.21,0.10,14,{at:[x,2.09,-0.435],rot:[Math.PI/2,0,0],...copper});
    g.cyl(0.17,0.17,0.045,14,{at:[x,2.09,-0.368],rot:[Math.PI/2,0,0],color:CHALK,emit:0.18,col:'none'});
    g.beam([x,2.09,-0.338],[x+0.095,2.18,-0.338],0.022,0.022,iron);
    g.beam([x,1.30,-0.42],[x,1.62,-0.13],0.09,0.10,copper);
    g.box(0.25,0.10,0.10,{at:[x,1.63,-0.13],...iron});
  }
  g.box(2.56,0.38,0.12,{at:[0,2.78,0.88],...iron});
  g.at(0,2.78,0.95,0,()=>pixelText(g,'RELAY HOUSE',0.041,{color:CHALK,emit:0.14}));
  for(const x of [-0.82,0,0.82]){
    g.cylUp(0.09,0.16,0.67,8,{at:[x,2.44,-0.58],...porcelain});
    for(let i=0;i<3;i++)g.cylUp(0.09,0.20,0.09,10,{at:[x,2.56+i*.14,-0.58],...porcelain});
  }
}

/** A length of cable race. The lids ramp down on both sides at crossings. */
export function feederBed(g: Geo, a: Point, b: Point, height: (x: number, z: number) => number,
  paved: boolean, covered: boolean, index: number, skin: { vertices: number[]; indices: number[] }, ox: number, oz: number) {
  const dx=b[0]-a[0], dz=b[2]-a[2], len=Math.hypot(dx,dz), nx=-dz/len, nz=dx/len;
  const raw = new Raw(g);
  // Lay surface courses perpendicular to the cable. Each corner bears on its own spot of ground.
  const point=(t:number,side:number,lift:number):Point=>{
    const x=a[0]+dx*t+nx*side, z=a[2]+dz*t+nz*side;
    return [x,height(x,z)+lift,z];
  };
  const course=(t0:number,t1:number,lo:number,hi:number,h0:number,h1:number,color:number,layer:number)=>{
    raw.mat(color,layer);
    const corners=[point(t0,lo,h0),point(t0,hi,h1),point(t1,hi,h1),point(t1,lo,h0)];
    raw.flatQuad(corners[0],corners[1],corners[2],corners[3],0.69);
    for(let k=0;k<4;k++){
      const p=corners[k],q=corners[(k+1)%4];
      raw.flatQuad([p[0],p[1]-.09,p[2]],[q[0],q[1]-.09,q[2]],q,p,.69,.65);
    }
  };
  const support=(lo:number,hi:number,h0:number,h1:number,t0=0,t1=1)=>{
    const i=skin.vertices.length/3;
    for(const p of [point(t0,lo,h0),point(t0,hi,h1),point(t1,hi,h1),point(t1,lo,h0)])skin.vertices.push(ox+p[0],p[1],oz+p[2]);
    skin.indices.push(i,i+1,i+2,i,i+2,i+3);
  };
  if(covered){
    course(.008,.992,-.72,.72,.30,.30,0x726857,T.METAL);
    for(const side of [-1,1]){
      const lo=side<0?-1.58:.72, hi=side<0?-.72:1.58, yl=side<0?.04:.30, yh=side<0?.30:.04;
      course(.006,.994,lo,hi,yl,yh,0x908778,T.FREESTONE);
      support(lo,hi,yl,yh);
    }
    support(-.72,.72,.30,.30);
    for(const t of [.17,.83])for(const off of [-.58,.58]){
      const p=point(t,off,.303);
      g.cylUp(.046,.066,.021,6,{at:p,...copper});
    }
  }else{
    course(.004,.996,-.67,.67,.016,.016,0x585b54,T.GRAVEL);
    for(const side of [-1,1]){
      const lo=side<0?-.83:.62, hi=side<0?-.62:.83;
      course(.008,.992,lo,hi,.116,.116,0x827967,T.FREESTONE);
    }
    // A boot spans adjacent round cables. Taper the walk surface into the two kerbs.
    support(-.83,-.42,.116,.279);
    support(-.42,.42,.279,.279);
    support(.42,.83,.279,.116);
    if(index%3===1){
      g.beam(point(.5,-.66,.20),point(.5,.66,.20),.13,.12,iron);
      for(const side of [-1,1])g.cylUp(.06,.077,.045,6,{at:point(.5,side*.60,.26),...copper});
    }
  }
  if(!paved)return;
  const tones=[0xa89e8b,0xa19480,0x928b7b,0xb2a38a,0xa79e8f];
  for(const side of [-1,1])for(let row=0;row<3;row++){
    const inner=1.60+row*.86, outer=inner+.84;
    const lo=side<0?-outer:inner, hi=side<0?-inner:outer;
    const split=(index+row)%2===0?.32:.66;
    course(.008,split-.008,lo,hi,.045,.045,tones[(index+row)%5],T.FREESTONE);
    course(split+.008,.992,lo,hi,.045,.045,tones[(index*3+row)%5],T.FREESTONE);
    support(lo-.01,hi+.01,.045,.045,0,split);
    support(lo-.01,hi+.01,.045,.045,split,1);
  }
}

/** A lantern below the mast lets a rider find the relay terminal from the charge path. */
export function signalRoom(g: Geo) {
  g.box(3.18,.31,2.03,{at:[0,.155,0],...stone,col:true});
  g.box(2.98,1.00,1.91,{at:[0,.81,0],color:0x9c856e,layer:T.BRICK,col:true});
  g.box(3.11,.16,2.03,{at:[0,1.39,0],...stone});
  g.box(2.70,1.14,1.69,{at:[0,2.04,0],color:0xe8bb70,emit:.68,col:'none'});
  for(const x of [-1.40,0,1.40])for(const z of [-.87,.87])
    g.box(.13,1.18,.13,{at:[x,2.06,z],color:OAK,layer:T.TIMBER,col:'none'});
  for(const z of [-.88,.88])g.box(2.86,.075,.088,{at:[0,2.22,z],...iron});
  for(const x of [-1.38,1.38]){
    g.box(.10,1.15,.10,{at:[x,2.04,0],...iron});
    g.box(.10,.07,1.78,{at:[x,2.22,0],...iron});
  }
  g.box(3.20,.17,2.09,{at:[0,2.68,0],color:OAK,layer:T.TIMBER,col:'none'});
  g.at(0,2.765,0,0,()=>hipRoof(g,3.35,2.20,.47,{ridge:1.58,color:VERDIGRIS,ov:.10,trim:IRON}));
  g.colBox(2.96,1.46,1.92,{at:[0,2.04,0]});
}
