import type { Geo } from '../gfx/geo.ts';
import { T } from '../gfx/textures.ts';
import { face, Raw, slab } from './props.ts';

type Point = [number, number, number];
const bed = { color: 0xada48e, layer: T.FREESTONE, uvScale: .73, col: false };
const oak = { color: 0x69523d, layer: T.TIMBER, uvScale: .61, col: false };
const strap = { color: 0x4f4e45, layer: T.METAL, uvScale: .75, col: false };
const rubble = [0xbab099, 0xa69e8b, 0xb6ad98, 0xc2b69e, 0xada38a];
const brick = { color: 0x806955, layer: T.FREESTONE, uvScale: .88, col: false };

/** The hearth bay is fireproof masonry. Its lower, flatter arch leaves the
 * heat and the work visible from the square, with a clear way in either side. */
function fireArch(g: Geo) {
  const spring = 2.36, rise = .89, radius = 2.08, ring = .37, depth = .61;
  for (const side of [-1, 1]) {
    const x = side * (radius + ring / 2), beds = [0,.25,.75,1.17,1.62,2.03,2.23,spring];
    for (let i = 0; i < beds.length - 1; i++) {
      const h = beds[i+1] - beds[i], w = i === 0 || i === beds.length - 2 ? .70 : .57;
      g.box(w,h-.009,depth+(i===0?.19:.07),{...bed,at:[x,beds[i]+h/2,0],
        color:rubble[(i+(side+1))%rubble.length],bevel:.021,col:true});
    }
  }
  const count=13;
  for(let i=0;i<count;i++) {
    const a=(i+.015)*Math.PI/count,b=(i+.985)*Math.PI/count;
    const key=i===Math.floor(count/2), lip=key?.075:0, outer=key?ring+.065:ring;
    const point=(angle:number,add:number):Point=>[(radius+add)*Math.cos(angle),spring+(rise+add)*Math.sin(angle),depth/2+lip];
    const mat={...bed,color:rubble[(i*3)%rubble.length]};
    slab(g,[point(a,0),point(a,outer),point(b,outer),point(b,0)],[0,0,-depth-lip],mat,bed);
    const lo=point(a,0),hi=point(b,0),highest=Math.max(lo[1],hi[1]),cap=3.74;
    g.colBox(lo[0]-hi[0],cap-highest,depth,{at:[(lo[0]+hi[0])/2,(cap+highest)/2,0]});
    // Spandrel stones fill the saddle between the arch ring and the floor beam.
    const p=point(a,outer),q=point(b,outer);
    slab(g,[[p[0],p[1],.245],[p[0],cap,.245],[q[0],cap,.245],[q[0],q[1],.245]],[0,0,-.48],
      {...bed,color:rubble[(i+2)%rubble.length]},bed);
  }
}

function porchFrame(g: Geo) {
  g.at(-2.40,0,4.86,0,()=>fireArch(g));
  // The lighter bench bay shares the arch pier at its west end.
  g.box(9.94,.36,.52,{...oak,at:[0,3.75,4.85],bevel:.027,col:true});
  g.box(.60,.28,.60,{...bed,at:[4.80,.14,4.85],bevel:.026,col:true});
  g.box(.38,3.34,.43,{...oak,at:[4.80,1.95,4.85],col:true});
  for(const end of [0,4.8]) {
    const dir=end===0?1:-1;
    g.beam([end,2.73,4.86],[end+dir*.98,3.57,4.86],.19,.26,oak);
    g.beam([end,2.86,4.84],[end,3.56,3.88],.17,.22,oak);
    g.cyl(.049,.049,.35,8,{...strap,at:[end+dir*.75,3.39,4.91],rot:[Math.PI/2,0,0]});
  }
  for(const x of [-4.72,-2.99,-1.14,.22,1.93,3.48,4.8]) {
    g.box(.18,.22,2.95,{...oak,at:[x,3.55,3.49]});
    g.box(.20,.235,.09,{at:[x,3.55,5.01],color:0x89725b,layer:T.ENDGRAIN,col:false});
  }
}

/** Short headers turn at the corners on alternate courses; the sooted
 * clinkers stand just proud of the lime bed beneath their lower arris. */
function flueBrickwork(g: Geo, width: number, height: number) {
  const raw = new Raw(g), clay = [0x8f7260,0x836a58,0x937561,0x8a6c59,0x776457];
  const rows = 25, h = height / rows;
  for (let row = 0; row < rows; row++) {
    let x = -width/2, index = 0;
    while (x < width/2-.025) {
      const end = Math.min(width/2, x + (index === 0 && row % 2 ? .24 : .48));
      const a=x+.008, b=end-.008, y=row*h+.009, top=(row+1)*h-.007;
      const proud=.018+((index+row*3)%5)*.005;
      raw.mat(clay[(row*2+index*3)%clay.length],T.FREESTONE);
      face(raw,[[a,y,proud],[b,y,proud],[b,top,proud],[a,top,proud]],1.28,1,x*.73,row*.17);
      face(raw,[[b,y,proud],[a,y,proud],[a,y-.007,0],[b,y-.007,0]],1.28,.73);
      x=end; index++;
    }
  }
}

/** A corbelled offset moves the flue clear of the clerestory glazing and
 * through the front roof slope; the stone hood below is on this same axis. */
function chimney(g: Geo) {
  const x=-3.30, baseZ=2.60, shaftZ=3.71;
  for(let i=0;i<6;i++) {
    const z=baseZ+(shaftZ-baseZ)*i/5, y=6.12+i*.32;
    g.box(1.28,.34,1.35,{...brick,at:[x,y+.17,z],col:true});
  }
  const low=7.96,neck=13.32;
  g.box(1.24,neck-low,1.32,{...bed,at:[x,(low+neck)/2,shaftZ],color:0x9a8c77,col:true});
  for(const side of [-1,1]) {
    g.at(x+side*.622,low,shaftZ,side*Math.PI/2,()=>flueBrickwork(g,1.32,neck-low));
    g.at(x,low,shaftZ+side*.662,side>0?0:Math.PI,()=>flueBrickwork(g,1.24,neck-low));
  }
  // Weathering steps and a short octagonal flue break the square shaft at the sky.
  for(const [y,w,h] of [[8.03,1.43,.15],[11.38,1.34,.16],[13.20,1.40,.16],[13.36,1.54,.21]]) {
    g.box(w,h,w+.10,{...bed,at:[x,y+h/2,shaftZ],bevel:.025,col:true});
  }
  g.cylUp(.56,.73,.31,8,{...brick,at:[x,13.57,shaftZ],rot:[0,Math.PI/8,0],col:true});
  g.cylUp(.43,.55,1.29,8,{...brick,at:[x,13.88,shaftZ],rot:[0,Math.PI/8,0],col:true});
  for(const [y,r,h] of [[14.12,.565,.085],[15.08,.52,.13],[15.22,.54,.09]]) {
    g.cylUp(r,r+.012,h,8,{...bed,at:[x,y,shaftZ],rot:[0,Math.PI/8,0],color:0x8d806c});
  }
  g.cyl(.388,.388,.018,12,{at:[x,15.309,shaftZ],color:0x302f29,layer:T.FLAT,col:false});
  for(const y of [10.78,12.74])g.box(1.28,.075,1.36,{...strap,at:[x,y,shaftZ]});
  // A lead apron follows the pitch of the host roof, with a step flashing at each cheek.
  const roofY=(xx:number)=>10.60-.84*Math.abs(xx);
  const x0=x-.85,x1=x+.85,z0=shaftZ-.87,z1=shaftZ+.87;
  slab(g,[[x0,roofY(x0)+.092,z1],[x1,roofY(x1)+.092,z1],[x1,roofY(x1)+.092,z0],[x0,roofY(x0)+.092,z0]],
    [0,-.048,0],strap,strap);
  return [x,15.32,shaftZ] as Point;
}

export function forgePorch(g: Geo) {
  porchFrame(g);
  return chimney(g);
}
