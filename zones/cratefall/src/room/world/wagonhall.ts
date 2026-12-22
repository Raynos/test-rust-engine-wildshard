import type { Geo } from '../gfx/geo.ts';
import { T } from '../gfx/textures.ts';
import type { Chunks } from './chunks.ts';
import { wagonEntrances } from './wagon-entrances.ts';
import { wagonTracks } from './wagon-track.ts';
import { wagonRoof } from './wagon-roof.ts';
import { buildWagonCrane } from './wagon-crane.ts';
import { WAGON_HALL } from './layout.ts';
import { crate, slab, wallLantern, workbench } from './props.ts';
import { stoneArch } from './west/millwork.ts';

type Point = [number, number, number];
const stone = 0xb7ad98, sill = 0xc3bba6, iron = 0x535853, oak = 0x635140;
const bay = 5.5, bays = 5, halfLength = bays*bay/2, halfWidth = 6.8;
const eave = 21.0;
// Keep the wheelwright's two workshops under cover. The lifting well and
// receiving end have to be open from the crane rail down to the wagon beds.
const coverStart = 1, coverEnd = 3;
const frontCut = -halfLength + coverEnd*bay, backCut = -halfLength + coverStart*bay;
function masonry(g: Geo, w: number, h: number, d: number, at: Point, color = stone, solid = false) {
  g.box(w,h,d,{at,color,layer:T.BRICK,uvScale:.44,col:solid,grad:.86});
}
function ironwork(g: Geo, a: Point, b: Point, w: number, d: number) {
  g.beam(a,b,w,d,{color:iron,layer:T.METAL,uvScale:.8,col:false});
}

// A masonry arch carries the wall above the opening. Its infill follows the
// extrados so daylight reaches the aisle through the actual opening.
function archWall(g: Geo, radius: number, spring: number, lift: number, ring: number, top: number, depth: number) {
  const segments = 11;
  stoneArch(g,radius,lift,spring,ring,depth+.08,segments);
  for (let j=0; j<segments; j++) {
    const a=Math.PI*j/segments, b=Math.PI*(j+1)/segments;
    const x0=(radius+ring)*Math.cos(a), x1=(radius+ring)*Math.cos(b);
    const y0=spring+(lift+ring)*Math.sin(a), y1=spring+(lift+ring)*Math.sin(b);
    const z=depth/2;
    slab(g,[[x0,y0,z],[x0,top,z],[x1,top,z],[x1,y1,z]],[0,0,-depth],
      {color:stone,layer:T.BRICK,uvScale:.44},{color:stone,layer:T.BRICK});
    g.colBox(x0-x1,top-(y0+y1)/2,depth,{at:[(x0+x1)/2,top/2+(y0+y1)/4,0]});
  }
}

function wallBay(g: Geo, loading: boolean, covered: boolean) {
  const radius = 2.02, ring = .27, depth = .72;
  // The central western arch accepts a loaded cart from the north road.
  if (!loading) {
    masonry(g,radius*2,1.48,depth,[0,.74,0],stone,true);
    g.box(radius*2+.12,.17,depth+.20,{at:[0,1.53,0],color:sill,layer:T.ROCK,col:false});
  }
  for (const side of [-1,1]) masonry(g,ring,4.6,depth,[side*(radius+ring/2),2.3,0],sill,true);
  archWall(g,radius,4.6,1.56,ring,7.25,depth);
  // The upper fabric is narrow brick between two limestone dressings.
  const panelWidth = 2*(radius+ring), ventBottom = 9.74, ventTop = 11.46;
  masonry(g,panelWidth,ventBottom-7.25,depth,[0,(ventBottom+7.25)/2,0],0x9d927e,true);
  masonry(g,panelWidth,12.85-ventTop,depth,[0,(12.85+ventTop)/2,0],0x9d927e,true);
  for (const [x,width] of [[-1.90,.78],[0,1.24],[1.90,.78]]) {
    masonry(g,width,ventTop-ventBottom,depth,[x,(ventTop+ventBottom)/2,0],0x9d927e,true);
  }
  for(const x of [-1.065,1.065]) {
    for(let j=0;j<5;j++) g.box(.90,.13,.30,{at:[x,9.96+.29*j,0],rot:[-.37,0,0],
      color:0x756855,layer:T.TIMBER,col:false});
    g.box(1.14,.16,.92,{at:[x,ventBottom,0],color:sill,layer:T.ROCK,col:false});
  }
  g.box(2*(radius+ring),.32,depth+.26,{at:[0,12.86,0],color:sill,layer:T.ROCK,col:false});
  if (!covered) {
    g.box(panelWidth+.08,.20,depth+.15,{at:[0,13.08,0],color:iron,layer:T.METAL,col:true});
    return;
  }
  for (const side of [-1,1]) masonry(g,ring,5.18,depth,[side*(radius+ring/2),15.61,0],sill,true);
  archWall(g,radius,18.20,1.86,ring,eave,depth);
  // Cast-iron glazing bars divide the high lights. Leave the panes clear.
  for (const x of [-1.01,0,1.01]) {
    const head=18.20+1.86*Math.sqrt(1-(x/radius)**2);
    ironwork(g,[x,13.02,0],[x,head,0],.085,.12);
  }
  ironwork(g,[-radius,17.1,0],[radius,17.1,0],.10,.13);
}

// The through arch is lower than the covered shop. Its stone coping is
// exposed on both faces alongside the open lifting and receiving bays.
function endWall(g: Geo) {
  const mouth=3.22, ring=.47, depth=.86;
  for (const side of [-1,1]) {
    const inner=mouth+ring, outer=halfWidth-.46;
    masonry(g,outer-inner,12.86,depth,[side*(inner+outer)/2,6.43,0],stone,true);
    masonry(g,ring,5.85,depth,[side*(mouth+ring/2),5.85/2,0],sill,true);
  }
  archWall(g,mouth,5.85,2.56,ring,10.14,depth);
  masonry(g,(mouth+ring)*2,1.86,depth,[0,11.07,0],stone,true);
  masonry(g,(mouth+ring)*2,.86,depth,[0,12.43,0],stone,true);
  g.box(2*halfWidth,.32,depth+.25,{at:[0,12.87,0],color:sill,layer:T.FREESTONE,col:true});
  g.box(2*halfWidth,.14,depth+.12,{at:[0,13.10,0],color:iron,layer:T.METAL,col:true});
}

function repairBay(g: Geo) {
  // A travelling bridge rests on two runways with shoes seated on the pier corbels.
  for (const side of [-1,1]) {
    const x=side*(halfWidth-.86);
    for(let i=0;i<=bays;i++) masonry(g,1.7,.55,1.20,[side*(halfWidth-.42),8.74,-halfLength+bay*i],sill);
    g.box(.38,.58,2*halfLength+.66,{at:[x,9.29,0],color:iron,layer:T.METAL,col:true});
    g.box(.57,.12,2*halfLength+.66,{at:[x,9.62,0],color:iron,layer:T.METAL,col:false});
  }
  const z=-bay;
  for(const offset of [-.65,.65]) {
    g.box(2*(halfWidth-.86),.72,.22,{at:[0,10.27,z+offset],color:iron,layer:T.METAL,col:true});
    for(const side of [-1,1]) g.cyl(.24,.24,.14,12,{at:[side*(halfWidth-.86),9.92,z+offset],rot:[0,0,Math.PI/2],color:iron,layer:T.METAL,col:false});
  }
  // The lifting belt runs from the trolley down around a spare axle on cribbing.
  const loadX=-3.34;
  g.box(1.4,.39,1.65,{at:[loadX,10.65,z],color:0x77684c,layer:T.PLATE,col:false});
  for(const d of [-.43,.43]) g.box(.20,.66,1.30,{at:[loadX+d,10.21,z],color:iron,layer:T.METAL,col:false});
  g.cyl(.43,.43,.76,16,{at:[loadX,10.07,z],rot:[0,0,Math.PI/2],color:iron,layer:T.METAL,col:false});
  // Both falls of the strop run round the actual shaft. Use straight sections
  // for the long fall so distance sampling cannot erase the much smaller bight.
  const strop:Point[]=[[loadX,10.07,z+.43],[loadX,1.72,z+.185]];
  for (let j=1;j<=8;j++) {
    const a=Math.PI*j/8;
    strop.push([loadX,1.72-.185*Math.sin(a),z+.185*Math.cos(a)]);
  }
  strop.push([loadX,10.07,z-.43]);
  for (let j=1;j<strop.length;j++) g.beam(strop[j-1],strop[j],.115,.042,
    {color:0x836b50,layer:T.CANVAS,col:false});
  for(const x of [-.95,.95]) {
    g.box(.64,.69,2.10,{at:[loadX+x,.45,z],color:oak,layer:T.TIMBER,col:true});
    for(const d of [-.76,.76]) g.box(.51,.44,.28,{at:[loadX+x,1.01,z+d],rot:[d>0?-.30:.30,0,0],color:oak,layer:T.TIMBER,col:true});
    g.push().translate(loadX+x,1.72,z).rotateZ(-Math.PI/2);
    g.lathe([[.80,-.107],[.94,-.107],[.98,-.07],[.98,.075],[1.014,.09],[1.014,.12],[.80,.12],[.80,-.107]],28,
      {color:0x74746a,layer:T.METAL,uvScale:.8,col:false});
    for(let j=0;j<8;j++) {
      const a=j*Math.PI/4;
      ironwork(g,[.22*Math.cos(a),0,.22*Math.sin(a)],[.84*Math.cos(a+.13),0,.84*Math.sin(a+.13)],.115,.105);
    }
    g.cyl(.28,.28,.31,16,{color:iron,layer:T.METAL,col:false});
    g.pop();
  }
  g.cyl(.16,.16,2.82,12,{at:[loadX,1.72,z],rot:[0,0,Math.PI/2],color:iron,layer:T.METAL,col:false});
  g.colBox(2.35,1.91,1.54,{at:[loadX,1.14,z]});
}

export function buildWagonHall(chunks: Chunks) {
  const pad=WAGON_HALL, cx=(pad.x0+pad.x1)/2, cz=(pad.z0+pad.z1)/2;
  const g=chunks.solid(cx,cz);
  g.at(cx,pad.y,cz,0,()=>{
    g.box(halfWidth*2+.92,.13,halfLength*2+1.22,{at:[0,.035,0],color:0xa79d85,layer:T.PAVER,uvScale:.76,col:true});
    wagonTracks(g,halfLength);
    for(const side of [-1,1]) {
      for(let i=0;i<=bays;i++) {
        const x=side*halfWidth,z=-halfLength+bay*i;
        const pierTop=i>=coverStart&&i<=coverEnd?eave:13.23;
        masonry(g,1.23,pierTop,.97,[x,pierTop/2,z],stone,true);
        masonry(g,1.74,1.47,1.5,[x,.735,z],0x9b947f,true);
        for(const y of [1.52,7.18,pierTop-.38]) g.box(1.46,.32,1.25,{at:[x,y,z],color:sill,layer:T.ROCK,col:false});
      }
      for(let i=0;i<bays;i++) g.at(side*halfWidth,0,-halfLength+(i+.5)*bay,side*Math.PI/2,
        ()=>wallBay(g,side<0 && i===2,i>=coverStart && i<coverEnd));
      g.at(0,0,side*halfLength,side>0?0:Math.PI,()=>endWall(g));
      g.at(side*(halfWidth-1.38),.10,side<0?-2.75:6.4,-side*Math.PI/2,()=>workbench(g,2.85));
      g.at(side*(halfWidth-.47),3.65,bay*1.5,-side*Math.PI/2,()=>wallLantern(g,0xd6b67e,.95));
    }
    crate(g,1.02,{x:4.8,y:.10,z:10.2,col:true});
    repairBay(g);
    wagonRoof(g,backCut,frontCut,bay);
    buildWagonCrane(g);
    wagonEntrances(g,halfLength,halfWidth);
  });
}
