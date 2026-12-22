import type { Geo } from '../gfx/geo.ts';
import { T } from '../gfx/textures.ts';
import { cloth, hipRoof, pixelText, slab, wallLantern } from './props.ts';
import { landingPier, marketArch } from './landing-ashlar.ts';

type Point = [number, number, number];
const stone = { color: 0xb8ae98, layer: T.FREESTONE, uvScale: .76, col: false };
const oak = { color: 0x675443, layer: T.TIMBER, uvScale: .62, col: false };
const iron = { color: 0x4d5049, layer: T.METAL, uvScale: .7, col: false };
const bronze = { color: 0x9c8967, layer: T.BRASS, uvScale: .69, col: false };
const lime = [0xb4a88f,0xa9a18b,0xc0b69e,0xb4ad99,0xa19782];

/** The market passage runs between two arch ribs. The western flank is open
 * under the landing stair; the stone abutments take the wire's end load. */
function arcade(g: Geo, top: number) {
  const radius = 1.48, spring = 1.91, rise = .57, ring = .27;
  for (const z of [-1.85,1.85]) {
    const front = z > 0;
    for (const side of [-1,1]) landingPier(g, side, z, front);
    g.at(0,0,z,front?0:Math.PI,()=>{
      marketArch(g,radius,rise,spring,ring);
      const head=top-.28;
      for (let i=0; i<11; i++) {
        const a=i*Math.PI/11,b=(i+1)*Math.PI/11;
        const xa=(radius+ring)*Math.cos(a), xb=(radius+ring)*Math.cos(b);
        const ya=spring+(rise+ring)*Math.sin(a), yb=spring+(rise+ring)*Math.sin(b);
        if (Math.min(ya,yb)<head) {
          slab(g,[[xa,Math.min(ya,head),.26],[xa,head+.04,.26],
            [xb,head+.04,.26],[xb,Math.min(yb,head),.26]], [0,0,-.52],
            {...stone,color:lime[(i+2)%lime.length]},stone);
        }
        const low=spring+rise*Math.max(Math.sin(a),Math.sin(b));
        const left=radius*Math.cos(b),right=radius*Math.cos(a);
        g.colBox(right-left,top-.20-low,.62,{at:[(left+right)/2,(low+top-.20)/2,0]});
      }
    });
    // Long threshold stones bed the jambs into the market paving.
    const edges = front ? [-1.46,-.32,.54,1.46] : [-1.46,-.68,.41,1.46];
    for(let i=1;i<edges.length;i++){
      const a=edges[i-1],b=edges[i];
      g.box(b-a-.014,.085,.57,{...stone,at:[(a+b)/2,.027,z],color:[0,0x938a76,0x9b907d,0x8f8777][i],bevel:.015,col:true});
    }
    g.box(4.32,.24,.73,{...oak,at:[0,top-.28,z],bevel:.018,col:true});
  }
  for(const x of [-1.79,1.79]){
    g.box(.48,.32,4.36,{...oak,at:[x,top-.34,0],col:true});
    for(const z of [-1.36,1.36]){
      g.box(.54,.095,.15,{...iron,at:[x,top-.46,z]});
      g.beam([x,2.02,Math.sign(z)*1.84],[x,top-.49,Math.sign(z)*.97],.15,.19,oak);
    }
  }
  const pitch=4.30/14;
  for(let i=0;i<14;i++){
    const x=(i-6.5)*pitch;
    g.box(pitch-.012,.17,4.31,{...oak,at:[x,top-.085,0],color:i%5===0?0x8c7861:0x806e58});
    for(const z of [-1.75,1.75])g.cyl(.025,.03,.018,6,{...iron,at:[x,top+.002,z]});
  }
  g.colBox(4.30,.19,4.30,{at:[0,top-.095,0]});
}

function postShoe(g: Geo, x: number, y: number, z: number) {
  g.box(.59,.12,.58,{...iron,at:[x,y+.06,z]});
  for (const dx of [-.205,.205]) for(const dz of [-.20,.20])
    g.cyl(.036,.041,.065,6,{...bronze,at:[x+dx,y+.145,z+dz]});
}

/** The arrival side is padded. From the square the same wall shows the
 * cleats, boarded back and identification plate that fasten to the two posts. */
function catchWall(g: Geo, top: number) {
  const z=2.0;
  for(const y of [.31,1.58]){
    g.box(3.78,.25,.26,{...oak,at:[0,top+y,z],col:true});
  }
  for(let i=0;i<9;i++){
    const x=(i-4)*.392;
    g.box(.379,1.46,.15,{...oak,at:[x,top+.96,z+.16],color:i%3===1?0x726451:0x796955});
  }
  for(let i=0;i<3;i++){
    const x=(i-1)*1.13;
    g.box(1.10,1.43,.28,{at:[x,top+.96,z-.175],color:i===1?0x7b5644:0x81614e,
      layer:T.CANVAS,uvScale:.77,bevel:.10,col:true});
    for(const h of [-.52,.52]) {
      g.box(.90,.023,.022,{...oak,at:[x,top+.96+h,z-.316],color:0xab9273});
    }
  }
  for(const x of [-1.50,1.50]){
    g.box(.12,1.67,.075,{...iron,at:[x,top+.97,z+.26]});
    for(const y of [.27,1.04,1.67])g.cyl(.057,.063,.067,6,{...bronze,at:[x,top+y,z+.312],rot:[Math.PI/2,0,0]});
  }
  g.box(2.85,.67,.115,{...iron,at:[0,top+1.05,z+.275],bevel:.047});
  g.box(2.73,.56,.035,{at:[0,top+1.05,z+.337],color:0x50645d,layer:T.METAL,uvScale:.56,col:false});
  g.at(0,top+1.07,z+.366,0,()=>pixelText(g,'NORTH WIRE',.041,{color:0xe0d1ae,depth:.017}));
  for(const x of [-1.33,1.33])for(const y of [.83,1.27])
    g.cyl(.03,.033,.036,8,{...bronze,at:[x,top+y,z+.369],rot:[Math.PI/2,0,0]});
}

/** A pinned socket takes the cable at its surveyed end. The end frame bears
 * on the stone piers and its side ties run along the edge of the platform. */
function wireHead(g: Geo, top: number) {
  const end:Point=[0,top+3.95,2],pin:Point=[.07,top+3.87,2.55];
  for(const side of [-1,1]){
    const x=side*1.80;
    postShoe(g,x,top,1.84);
    g.box(.37,4.27,.40,{...oak,at:[x,top+2.185,1.84],col:true});
    for(const y of [.29,2.06,3.94])g.box(.42,.135,.45,{...iron,at:[x,top+y,1.84]});
    g.beam([x,top+2.91,1.84],[side*.81,top+4.14,1.84],.21,.24,oak);
    // The north posts stop below the head, opening the view to the market.
    postShoe(g,x,top,-1.78);
    g.box(.25,2.60,.28,{...oak,at:[x,top+1.36,-1.78],col:true});
    g.beam([x,top+2.58,-1.78],[x,top+4.11,1.84],.17,.19,{...oak,col:true});
    for(const z of [-1.11,1.11]) {
      const y=top+2.58+(z+1.78)*1.53/3.62;
      g.cyl(.067,.073,.29,8,{...bronze,at:[x,y,z],rot:[0,0,Math.PI/2]});
    }
    g.beam([x,top+3.92,1.86],[side*.34,top+3.96,2.56],.10,.105,iron);
    for(const z of [1.60,2.42])g.box(.37,.25,.72,{...oak,at:[x,top+4.36,z]});
  }
  g.box(4.20,.34,.48,{...oak,at:[0,top+4.20,1.85],col:true,bevel:.025});
  g.box(3.99,.23,.30,{...iron,at:[0,top+4.07,2.51],col:true});
  // A taper, two clevis cheeks and the crosspin leave the cable visibly seated.
  const sleeveLength = Math.hypot(.043,.05,.34);
  const sleeveTilt = Math.acos(-.05/sleeveLength), sleeveYaw = Math.atan2(.043,.34);
  g.cyl(.121,.064,sleeveLength,12,{...iron,at:[end[0]+.0215,end[1]-.025,end[2]+.17],
    rot:[sleeveTilt,sleeveYaw,0],col:true});
  for(const side of [-1,1]){
    g.beam([side*.085,top+3.93,2.15],[pin[0]+side*.115,pin[1],pin[2]],.082,.15,bronze);
    g.box(.092,.37,.21,{...iron,at:[pin[0]+side*.14,top+3.97,pin[2]]});
  }
  g.cyl(.084,.084,.48,10,{...bronze,at:pin,rot:[0,0,Math.PI/2]});
  g.at(0,top+4.54,2.04,0,()=>{
    hipRoof(g,4.63,1.54,.58,{color:0x71817a,layer:T.METAL,trim:0x5e5546,ridge:3.16,ov:.19,thick:.10});
    const pitch=Math.atan2(.58,.77), run=.96;
    for(const side of [-1,1]) {
      for(let i=0;i<3;i++){
        const t=(i+.5)/3, width=3.16+1.85*i/3;
        g.colBox(width,.10,run/3/Math.cos(pitch),{rot:[side*pitch,0,0],
          at:[0,.58-run*t*Math.tan(pitch)-.05*Math.cos(pitch),side*(run*t-.05*Math.sin(pitch))]});
      }
    }
  });
  // Eave straps tie the little lead roof down to each bent.
  for(const x of [-1.61,-.61,.61,1.61]){
    g.beam([x,top+4.44,2.94],[x,top+5.13,2.04],.049,.052,iron);
    g.beam([x,top+5.13,2.04],[x,top+4.44,1.14],.049,.052,iron);
  }
}

export function marketLanding(g: Geo, flags: Geo, top: number): Point {
  arcade(g,top);
  catchWall(g,top);
  wireHead(g,top);
  for(const z of [-1.82,-.02,1.82]){
    g.box(.135,1.04,.15,{...oak,at:[2.04,top+.52,z]});
  }
  for(const y of [.45,1.05])g.box(.12,.10,4.12,{...oak,at:[2.04,top+y,0]});
  g.colBox(.13,1.10,4.13,{at:[2.04,top+.55,0]});
  const x=1.77,z=2.03;
  g.cylUp(.035,.061,1.23,8,{...iron,at:[x,top+4.87,z]});
  flags.at(x,top+6.02,z,0,()=>cloth(flags,1.03,.57,0x895443,'flag',.34,0xb9aa86));
  // Wall eye at the stair side and a lamp close to the loading bay.
  let lamp:Point=[0,0,0];
  g.at(-1.80,top+2.46,2.06,0,()=>{
    const local=wallLantern(g,0xffd4a4,.83);
    lamp=[-1.80+local[0],top+2.46+local[1],2.06+local[2]];
  });
  return lamp;
}
