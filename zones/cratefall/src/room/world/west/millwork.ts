import type { Geo } from '../../gfx/geo.ts';
import { T } from '../../gfx/textures.ts';
import { gableRoof, hipRoof, slab } from '../props.ts';

export const IRON = 0x444942, OAK = 0x625143, BRASS = 0xad9167, ASHLAR = 0xb6ae98;
export const VERDIGRIS = 0x61766a, SLATE = 0x626867, CHALK = 0xe0cfac, OXIDE = 0x9c6048;
type Point = [number, number, number];
const stone = [ASHLAR, 0xa39e8b, 0xbcb29c, 0xa9a38f, 0xb1a58e];

/** Each wedge has its own front, soffit and projecting key. Opening faces local +Z. */
export function stoneArch(g: Geo, radius: number, rise: number, spring: number, ring: number, depth: number, count = 13) {
  for (let i = 0; i < count; i++) {
    const a = Math.PI * (i + 0.014) / count, b = Math.PI * (i + 0.986) / count;
    const key = i === (count - 1) / 2, dz = key ? 0.08 : 0;
    const corner = (angle: number, w: number): Point => [(radius + w) * Math.cos(angle), spring + (rise + w) * Math.sin(angle), depth / 2 + dz];
    const w = key ? ring * 1.22 : ring;
    slab(g, [corner(a, 0), corner(a, w), corner(b, w), corner(b, 0)], [0, 0, -depth - dz], {color: stone[(i * 3) % 5], layer: T.ROCK, uvScale: 0.55}, {color: 0x958e7a, layer: T.ROCK});
  }
}

/** A crown-post truss: the aisle is open between the two existing gateposts. */
export function trussCrown(g: Geo, w: number, y: number, deep: number, rise: number) {
  const half = w / 2;
  for (const end of [-1, 1]) {
    const z = end * deep / 2;
    g.box(w, 0.19, 0.22, {at:[0,y,z],color:OAK,layer:T.TIMBER,col:'none'});
    g.box(0.17,rise,0.2,{at:[0,y+rise/2,z],color:OAK,layer:T.TIMBER,col:'none'});
    for (const side of [-1, 1]) {
      g.box(Math.hypot(half, rise), 0.2, 0.24, {at:[side * half/2,y + rise/2,z],rot:[0,0,-side*Math.atan2(rise,half)],color:OAK,layer:T.TIMBER,col:'none'});
      g.box(Math.hypot(half/2,rise/2), 0.12, 0.18, {at:[side*half/4,y+rise/4,z],rot:[0,0,side*Math.atan2(rise,half)],color:OAK,layer:T.TIMBER,col:'none'});
    }
    g.cyl(0.13,0.13,0.06,8,{at:[0,y+0.05,z+end*0.12],rot:[Math.PI/2,0,0],color:BRASS,layer:T.BRASS,col:'none'});
  }
  g.at(0,y+0.13,0,0,()=>gableRoof(g,w,deep,rise,{color:SLATE,trim:OAK,ov:0.36,ovG:0.23,uvScale:0.58}));
}

/** A pulley with relieved spokes, two cheeks and a collar around the actual axle. */
export function sheave(g: Geo, radius: number) {
  const r=radius;
  for (const side of [-1,1]) {
    g.torus(r*0.91,r*0.075,5,24,{at:[0,0,side*r*0.095],color:IRON,layer:T.METAL,col:'none'});
  }
  g.torus(r*0.88,r*0.092,6,24,{color:BRASS,layer:T.METAL,col:'none'});
  for(let i=0;i<3;i++)g.box(1.78*r,0.095*r,0.14*r,{rot:[0,0,i*Math.PI/3],color:IRON,layer:T.METAL,col:'none'});
  g.cyl(r*0.2,r*0.21,r*0.6,12,{rot:[Math.PI/2,0,0],color:BRASS,layer:T.METAL,col:'none'});
}

export function weighStand(g: Geo) {
  g.box(0.83,0.44,0.75,{at:[0,0.22,0],color:ASHLAR,layer:T.ROCK,col:'none'});
  g.cylUp(0.24,0.50,1.63,8,{at:[0,0.39,0],color:IRON,layer:T.METAL,col:'none'});
  g.cyl(0.16,0.16,0.37,10,{at:[0,1.93,0],rot:[Math.PI/2,0,0],color:VERDIGRIS,layer:T.METAL,col:'none'});
}

export function weighingPan(g: Geo) {
  for (const lip of [-1,1]) g.tube([[0,-0.09,0],[lip*0.62,-1.20,0]],0.034,5,{color:IRON,col:'none',curve:false});
  g.cyl(0.65,0.28,0.16,16,{at:[0,-1.28,0],color:VERDIGRIS,layer:T.METAL,col:'none'});
}

export function millStack(g: Geo,h: number) {
  // An old brick draft stack capped in worked limestone. The inner throat is visible from above.
  const bands=[[0,0.68,1.64,1.64],[0.68,0.34,1.63,1.38],[1.02,h-2.02,1.32,0.86],[h-1,0.24,0.86,1.02],[h-0.76,0.48,1.02,1.03],[h-0.28,0.28,1.11,1.11]];
  for (const [y,height,bot,top] of bands)g.cylUp(top,bot,height,12,{at:[0,y,0],color:y<=1||y>h-1?ASHLAR:0x876f5c,layer:y<=1||y>h-1?T.ROCK:T.BRICK,uvScale:0.44,col:'none'});
  g.cyl(0.81,0.81,0.03,12,{at:[0,h+0.018,0],color:0x383932,layer:T.FLAT,col:'none'});
  for(const u of [0.32,0.52,0.72]){
    const y=1.02+(h-2.02)*u, r=1.32-0.46*u;
    g.cyl(r+0.035,r+0.045,0.105,12,{at:[0,y,0],color:IRON,layer:T.METAL,col:'none'});
  }
}

export function surveyLantern(g: Geo) {
  // Weather head for the summit flagstaff. Narrow louvres catch the sun across the valley.
  for (const [y,bot,top,h] of [[0,0.24,0.61,0.32],[0.32,0.61,0.55,0.20],[0.52,0.48,0.48,0.7],[1.22,0.58,0.62,0.10],[1.32,0.62,0.09,0.49]]) {
    g.cylUp(top,bot,h,8,{at:[0,y,0],color:y===0.52?IRON:VERDIGRIS,layer:T.METAL,col:'none'});
  }
  for(let i=0;i<8;i++)g.at(0,0,0,Math.PI*i/4,()=>{
    for(let j=0;j<3;j++)g.box(0.36,0.060,0.10,{at:[0,0.61+0.21*j,0.455],rot:[-0.3,0,0],color:BRASS,layer:T.METAL,col:'none'});
  });
  g.cylUp(0.022,0.058,0.87,8,{at:[0,1.76,0],color:IRON,layer:T.METAL,col:'none'});
  g.box(0.72,0.16,0.05,{at:[0.19,2.37,0],color:BRASS,layer:T.METAL,col:'none'});
}

export function summitRoof(g: Geo) {
  g.at(0,3.28,0,0,()=>hipRoof(g,1.90,2.65,1.34,{color:VERDIGRIS,layer:T.METAL,trim:OAK,ov:0.14}));
  g.at(0,4.57,0,0,()=>surveyLantern(g));
}
