import { noLift } from '../../travel.ts';
import { Geo } from '../gfx/geo.ts';
import { T } from '../gfx/textures.ts';
import { worldMat } from '../gfx/material.ts';
import { flagFloor } from './flagstone.ts';
import { crateBox, lanternBody, pixelText } from './props.ts';
import { stoneArch } from './west/millwork.ts';

const iron = { color: 0x4c504c, layer: T.METAL };
const oak = { color: 0x80694d, layer: T.TIMBER };
const stone = { color: 0xad9e84, layer: T.FREESTONE, uvScale: 0.34 };

/** The gate travels in a slot between the lintel skins at local z = 0.4. */
export function receivingPassage(g: Geo, width: number, height: number) {
  const lintel = height - 8.6;
  for (const [z, depth] of [[-.16,.44],[2.37,3.26]]) {
    g.box(width,lintel,depth,{at:[0,8.6+lintel/2,z],color:0xab9d86,layer:T.BRICK,uvScale:.24,col:true});
  }
  g.box(13,2,18,{at:[0,-1,9],color:0x6b685d,layer:T.FREESTONE,col:true});
  flagFloor(g,-5.72,5.72,0,17.1,0,0xa69b84);
  for(const side of [-1,1]){
    const x=side*5.74;
    g.box(.94,8.6,2.8,{at:[x,4.3,.60],...stone,col:true});
    g.box(1.5,8.6,16.5,{at:[side*6.4,4.3,8.4],color:0xa59a84,layer:T.BRICK,uvScale:.31,col:true});
    for(const face of [-1,1])g.box(.34,8.65,.13,{at:[side*5.29,4.32,.4+face*.23],...iron});
  }
  for(const z of [-.82,5.65,12.6]){
    g.at(0,0,z,0,()=>{
      for(const side of [-1,1]){
        for(let i=0;i<6;i++)g.box(.79,1.05,1.05,{at:[side*5.29,i*1.07+.525,0],...stone});
        g.box(1.02,.28,1.26,{at:[side*5.29,6.48,0],...stone});
      }
      stoneArch(g,4.91,1.36,6.6,.59,1.06);
    });
  }
  for(const z of [2.4,9.1,15.3]){
    g.box(11.42,.34,.41,{at:[0,8.39,z],...oak});
    g.cyl(.045,.045,.95,6,{at:[0,7.75,z],...iron});
    lanternBody(g,0,7.00,z,0xffdaac,2);
  }
  if(noLift('arena')){for(const s of [-1,1])g.box(4.7,8.6,1.5,{at:[s*4.85,4.3,17.4],color:0xb1a28d,layer:T.BRICK,uvScale:.27,col:true});g.box(5,3.6,1.5,{at:[0,6.8,17.4],color:0xb1a28d,layer:T.BRICK,uvScale:.27,col:true});}
  else g.box(14.4,8.6,1.5,{at:[0,4.3,17.4],color:0xb1a28d,layer:T.BRICK,uvScale:.27,col:true});
  g.box(6.44,.99,.22,{at:[0,9.72,-.46],...oak});
  g.at(0,9.74,-.59,Math.PI,()=>pixelText(g,'TEST HALL',.12,{color:0xdccbaa}));
}

export function testGate(){
  const g=new Geo();
  for(let i=-7;i<=7;i++){
    const x=i*.72;
    g.box(.145,8.15,.18,{at:[x,4.33,0],...iron});
    g.cone(.14,.36,4,{at:[x,.16,0],rot:[0,0,Math.PI],...iron});
  }
  for(const y of [.53,2.66,5.22,7.89,8.48]){
    for(const side of [-1,1])g.box(10.74,.22,.085,{at:[0,y,side*.122],...iron});
    for(let i=-3;i<=3;i++)g.cyl(.077,.077,.37,8,{at:[i*1.44,y,0],rot:[Math.PI/2,0,0],color:0x8a7961,layer:T.METAL});
  }
  const mesh=g.mesh(worldMat());
  mesh.name='Test hall portcullis';
  return mesh;
}

/** Cambered lower chords carry each pair of principal rafters into the masonry seat. */
export function roofPrincipal(g:Geo,angle:number,h:number){
  g.at(0,0,0,angle,()=>{
    const lower=(r:number)=>h-1.25-(r-9)*.123;
    for(const x of [-.48,.48]){
      g.beam([x,h-.40,9],[x,h-.40,59],.53,.69,oak);
      for(let i=0;i<5;i++){
        const r=9+i*10;
        g.beam([x,lower(r),r],[x,lower(r+10),r+10],.55,.74,oak);
        g.beam([x,lower(r+10),r+10],[x,h-.55,r],.28,.38,oak);
        g.beam([x,lower(r+10),r+10],[x,h-.5,r+10],.22,.31,iron);
      }
    }
    g.box(2.25,.62,2.9,{at:[0,lower(59)-.64,58.61],...stone});
    g.box(1.87,1.42,1.40,{at:[0,lower(59)-1.64,58.93],...stone});
  });
}

/** The four sling legs pick up the skid bearers outside the load on both ends. */
export function suspendedStock(g:Geo, deck:number, ceiling:number){
  for(const x of [-1.03,1.03])g.box(.29,.33,3.5,{at:[x,deck-.27,0],...oak});
  for(let j=-2;j<=2;j++)g.box(3.44,.18,.55,{at:[0,deck-.09,j*.59],...oak});
  for(const [x,y,size] of [[-.80,0,1.58],[.80,0,1.58],[0,1.58,1.18]]){
    if (!crateBox(g,size,size,size,{at:[x,deck+y,0],color:0xb38c59}))
      g.box(size,size,size,{at:[x,deck+y+size/2,0],color:0xb38c59,layer:T.CRATE,uv:'fit'});
  }
  const eye=deck+5.05;
  for(const x of [-1.03,1.03])for(const z of [-1.59,1.59]){
    g.torus(.15,.036,5,12,{at:[x,deck-.18,z],...iron});
    g.beam([x,deck-.05,z],[0,eye-.17,0],.066,.066,iron);
  }
  g.torus(.23,.066,6,14,{at:[0,eye,0],...iron});
  g.beam([0,eye+.22,0],[0,ceiling,0],.11,.11,iron);
  g.box(.8,.36,.82,{at:[0,ceiling-.12,0],...iron});
}

/** The case pivots about the shackle until release. Straps pass under the skid and up both faces. */
export const CASE_PICKUP = 6.58;
export function riggedDrop(){
  const g=new Geo();
  g.push().translate(0,-CASE_PICKUP,0);
  crateBox(g,4.4,4.4,4.4,{color:0xae895f});
  for(const x of [-1.45,1.45]){
    g.box(.17,.07,4.55,{at:[x,0,0],...iron});
    for(const side of [-1,1]){
      const z=side*2.24;
      g.box(.17,4.46,.067,{at:[x,2.20,z],...iron});
      g.torus(.15,.045,5,12,{at:[x,4.50,z],...iron});
      g.beam([x,4.63,z],[0,CASE_PICKUP-.15,0],.093,.093,iron);
    }
  }
  g.torus(.18,.056,6,14,{at:[0,CASE_PICKUP,0],...iron});
  g.pop();
  const mesh=g.mesh(worldMat());mesh.name='Rigged test weight';
  return mesh;
}
