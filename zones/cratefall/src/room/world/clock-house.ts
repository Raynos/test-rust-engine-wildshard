import type { Geo } from '../gfx/geo.ts';
import { T } from '../gfx/textures.ts';
import { face, lanternBody, Raw, slab } from './props.ts';
import { piece } from './pieces.ts';
import { CLOCK_CENTRE } from './clock-hands.ts';

type Point = [number, number, number];
const pi = Math.PI;
const bed = { color: 0xb7ad96, layer: T.FREESTONE, uvScale: .75, col: false };
const cope = { ...bed, color: 0xc3b9a1 };
const lead = { color: 0x737c77, layer: T.METAL, uvScale: .75, col: false };
const bronze = { color: 0x948968, layer: T.BRASS, uvScale: .70, col: false };
const iron = { color: 0x4a504a, layer: T.METAL, uvScale: .75, col: false };
const oak = { color: 0x70604c, layer: T.TIMBER, uvScale: .70, col: false };
const limestone = [0xb7ac93, 0xc1b69f, 0xb3aa96, 0xbab19b, 0xb0a68d, 0xbeb39b];
const clockFloor = 15.00, top = 20.80, bellFloor = 21.40;
export const CLOCK_EAVES = 26.64;

/** Part-width blocks bond around the circular opening. Keep a single grain
 * on each stone, including the tapered cuts that meet the ring. */
function spandrelCourses(raw: Raw, radius: number, w: number, h: number) {
  const levels = [-h, -2.35, -1.82, -1.27, -.70, -.12, .45, 1.04, 1.65, 2.18, h];
  for (let row = 1; row < levels.length; row++) {
    const lo = levels[row - 1] + .009, hi = levels[row] - .009;
    for (const side of [-1, 1]) {
      const edges = row % 2 ? [0, .84, 1.91, 2.76, w] : [0, 1.25, 2.31, w];
      for (let k = 1; k < edges.length; k++) {
        const a = edges[k-1] + .009, b = edges[k] - .009;
        const z = .095 + .007 * ((row + k * 2) % 4);
        const level = (y: number) => Math.min(b, Math.max(a, Math.sqrt(Math.max(0, radius * radius - y * y))));
        raw.mat(limestone[(row * 3 + k + (side > 0 ? 2 : 0)) % limestone.length], T.FREESTONE);
        for (let j = 0; j < 3; j++) {
          const y0 = lo + j * (hi - lo) / 3, y1 = lo + (j + 1) * (hi - lo) / 3;
          const x0 = level(y0), x1 = level(y1);
          if (x0 >= b && x1 >= b) continue;
          const v = (x: number, y: number) => raw.v(side * x, y, z, 0, 0, 1, .75 * x + .38 * k, .75 * y + .23 * row);
          const bl = v(x0, y0), br = v(b, y0), tr = v(b, y1), tl = v(x1, y1);
          if (x0 < b) side > 0 ? raw.tri(bl,br,tr) : raw.tri(bl,tr,br);
          if (x1 < b) side > 0 ? raw.tri(bl,tr,tl) : raw.tri(bl,tl,tr);
        }
        const x = level(lo);
        if (x < b) {
          const lower: Point[] = [[side*x,lo,z],[side*b,lo,z],[side*b,lo-.007,.081],[side*x,lo-.007,.081]];
          if(side>0)lower.reverse();
          face(raw,lower,.75,.78);
        }
      }
    }
  }
}

function dialBed(g: Geo) {
  // Cut the outside of each spandrel off square, leaving a circular throat
  // for the movement. The dial case enters from the inside of the tower.
  const bore = 2.10, outside = 2.49, w = 3.20, h = 2.78;
  const raw = new Raw(g), count = 32;
  const point = (a: number, r: number, z: number): Point => [r * Math.cos(a), r * Math.sin(a), z];
  const ring = (a: number, z: number): Point => {
    const r = Math.min(w / Math.max(.00001, Math.abs(Math.cos(a))), h / Math.max(.00001, Math.abs(Math.sin(a))));
    return point(a, r, z);
  };
  // Include each corner exactly once so the faces tile a rectangle.
  const corner = Math.atan2(h, w);
  const cuts = [...Array.from({length: count + 1}, (_, i) => i * 2 * pi / count), corner, pi - corner, pi + corner, 2 * pi - corner].sort((a,b) => a-b);
  for (let i = 1; i < cuts.length; i++) {
    const a = cuts[i-1], b = cuts[i];
    raw.mat(0xaaa189, T.FREESTONE);
    face(raw, [point(a, outside-.04, .08), ring(a,.08), ring(b,.08), point(b,outside-.04,.08)], .72, 1, Math.cos(a)*2, Math.sin(a)*2);
  }
  spandrelCourses(raw, outside - .026, w, h);
  for (let i = 0; i < 24; i++) {
    const a = (i+.022)*pi/12, b = (i+.978)*pi/12;
    const key = i % 6 === 0 || i % 6 === 5;
    const r = outside + (key ? .045 : 0), z = key ? .215 : .176;
    raw.mat(limestone[(i*3+Math.floor(i/2))%limestone.length], T.FREESTONE);
    const front = [point(a,bore+.036,z),point(a,r-.028,z),point(b,r-.028,z),point(b,bore+.036,z)];
    face(raw,front,.79,1,i*.19,i*.39);
    face(raw,[point(a,bore,.10),front[0],front[3],point(b,bore,.10)],.79,.92);
    face(raw,[point(b,r,.084),front[2],front[1],point(a,r,.084)],.79);
    face(raw,[point(a,bore,-.32),point(a,bore,.10),point(b,bore,.10),point(b,bore,-.32)],.79,.78);
  }
  // Quarter studs are seated in the dial surround rather than floating in
  // front of the case. The glass and brass print remain the original piece.
  for (const side of [-1, 1]) for (const sy of [-1, 1]) {
    const x = side * 2.63, y = sy * 2.17;
    g.box(.35,.35,.06,{...lead,at:[x,y,.119],rot:[0,0,pi/4],bevel:.035});
    g.cyl(.073,.088,.055,8,{...bronze,at:[x,y,.174],rot:[pi/2,0,0]});
  }
}

/** Enamelled chapter ring. All marks share a single LOD so the twelve
 * divisions still agree with the authored clock hands from the fountain. */
function chapters(g: Geo, radius: number, z: number) {
  g.group(() => {
    const raw = new Raw(g).mat(0x38382f, T.FLAT);
    const line = (x: number, y: number, u: number, v: number, w: number) => {
      const l = Math.hypot(u-x, v-y), dx = (v-y)*w/(2*l), dy = (x-u)*w/(2*l);
      face(raw, [[x+dx,y+dy,z],[u+dx,v+dy,z],[u-dx,v-dy,z],[x-dx,y-dy,z]], 1);
    };
    for(let i=0;i<60;i++) {
      if(i%5===0)continue;
      const a=i*pi/30, x=Math.sin(a), y=Math.cos(a);
      line(radius*.91*x,radius*.91*y,radius*.955*x,radius*.955*y,.015);
    }
    const letterHeight=.19*radius;
    for(const [word, angle] of [['XII',0],['III',pi/2],['VI',pi],['IX',-pi/2]] as const) {
      const cx=Math.sin(angle)*radius*.71, cy=Math.cos(angle)*radius*.71;
      const widths=[...word].map(c=>c==='I' ? letterHeight*.20 : letterHeight*.60);
      const gap=letterHeight*.13;
      let left=cx-(widths.reduce((a,b)=>a+b,0)+gap*(widths.length-1))/2;
      const top=cy+letterHeight/2,bottom=cy-letterHeight/2;
      for(const [i,c] of [...word].entries()) {
        const w=widths[i],mid=left+w/2,right=left+w;
        if(c==='I')line(mid,bottom,mid,top,.035);
        if(c==='X'){line(left,top,right,bottom,.035);line(left,bottom,right,top,.022);}
        if(c==='V'){line(left,top,mid,bottom,.035);line(mid,bottom,right,top,.022);}
        line(left-.012,top,right+.012,top,.017);
        if(c!=='V')line(left-.012,bottom,right+.012,bottom,.017);
        left=right+gap;
      }
    }
  });
}

function enamel(g: Geo) {
  // In the kit the frozen hands and backplate are one casting. Replace
  // that casting, retaining the enamel, brass arbor and raised indices.
  if (piece(g, 'clock-face', { at: [0,0,-.37], scale: 1.75, emit: {dial: .20},
    skip: (name,trim) => name === 'case' && !trim })) {
    g.cyl(1.9,1.94,.52,40,{...iron,at:[0,0,-.04],rot:[pi/2,0,0],color:0x213c40});
    g.torus(1.88,.042,5,40,{...bronze,at:[0,0,.21]});
    chapters(g, 1.55, .271);
    return;
  }
  g.cyl(2.02,2.02,.15,40,{...iron,at:[0,0,-.07],rot:[pi/2,0,0]});
  g.cyl(1.88,1.88,.10,40,{at:[0,0,.008],rot:[pi/2,0,0],color:0xdcd6bc,emit:.20,col:false});
  g.torus(1.93,.055,6,40,{...bronze,at:[0,0,.06]});
  for (let i = 0; i < 12; i++) {
    const a = i*pi/6;
    g.box(i%3 ? .067 : .105, i%3 ? .21 : .32, .037, { ...iron, at:[1.63*Math.sin(a),1.63*Math.cos(a),.076],rot:[0,0,-a] });
  }
  chapters(g,1.88,.064);
  g.cyl(.13,.13,.55,12,{...bronze,at:[0,0,.32],rot:[pi/2,0,0]});
}

function clockCase(g: Geo) {
  g.box(6.24,top-clockFloor,6.24,{...bed,at:[0,(clockFloor+top)/2,0],color:0x8c8978,col:true});
  for (let side=0; side<4; side++) {
    g.at(0,0,0,side*pi/2,()=>{
      g.at(0,CLOCK_CENTRE.height,CLOCK_CENTRE.depth,0,()=>{ dialBed(g); enamel(g); });
      // The projecting drip is returned into each of the four corner jambs.
      for (const [y,w,h,z,d] of [[15.10,6.77,.17,3.25,.37],[15.28,6.62,.09,3.27,.39],[20.62,6.72,.18,3.26,.42]]) {
        g.box(w,h,d,{...cope,at:[0,y,z],bevel:.021});
      }
    });
  }
  for (const sx of [-1,1]) for (const sz of [-1,1]) {
    const x=sx*3.08,z=sz*3.08;
    g.box(.66,.36,.66,{...bed,at:[x,15.22,z],bevel:.042,col:true});
    const rows=9,height=5.17/rows;
    for (let i=0;i<rows;i++) {
      const w=i%2 ? .55 : .69, d=i%2 ? .69 : .55;
      g.box(w,height-.009,d,{...bed,at:[x,15.40+(i+.5)*height,z],color:limestone[(i+(sx===sz?0:2))%6],bevel:.028});
    }
    g.box(.74,.27,.74,{...cope,at:[x,20.65,z],bevel:.038});
  }
  for (const [y,w,h] of [[20.84,7.04,.18],[21.00,7.33,.16],[21.22,7.63,.28]]) {
    g.box(w,h,w,{...cope,at:[0,y,0],bevel:.043,col:true});
  }
  g.box(7.74,.073,7.74,{...lead,at:[0,bellFloor-.015,0],bevel:.014,col:true});
}

/** A segmental sound opening bears on broad corner piers. Its shallow
 * haunches leave the yoke, wheel and bell visible against the sky. */
function bellArch(g: Geo) {
  const half=2.39, spring=24.93, rise=1.18, band=.32, depth=.75, cap=CLOCK_EAVES-.06;
  const point=(a:number,r:number,z:number):Point=>[(half+r)*Math.cos(a),spring+(rise+r)*Math.sin(a),z];
  for (let i=0;i<15;i++) {
    const a=(i+.013)*pi/15,b=(i+.987)*pi/15, z=i===7?.43:depth/2;
    const stone={...bed,color:limestone[(i+Math.floor(i/5))%6]};
    slab(g,[point(a,0,z),point(a,band,z),point(b,band,z),point(b,0,z)],[0,0,-z-depth/2],stone,bed);
    const p=point(i*pi/15,band-.02,.315),q=point((i+1)*pi/15,band-.02,.315);
    slab(g,[p,[p[0],cap,.315],[q[0],cap,.315],q],[0,0,-.64],bed,bed);
    const lo=point(a,0,0), hi=point(b,0,0), ceiling=Math.max(lo[1],hi[1]);
    g.colBox(lo[0]-hi[0],cap-ceiling,depth,{at:[(lo[0]+hi[0])/2,(cap+ceiling)/2,0]});
  }
}

// The lip returns into the waist: the hollow inside and its clapper are
// visible from the close approach. The timber stock pivots in iron bearings.
function strikeBell(g: Geo) {
  const raw=new Raw(g);
  const profile=[[.36,24.15],[.56,24.10],[.60,23.98],[.69,23.88],[.77,23.65],
    [.83,23.38],[.99,23.07],[1.21,22.83],[1.35,22.76],[1.37,22.66],
    [1.29,22.58],[1.16,22.65],[.95,22.90],[.76,23.25],[.65,23.62],[.47,23.88],[.22,23.91]];
  for(let j=1;j<profile.length;j++){
    const [r0,y0]=profile[j-1],[r1,y1]=profile[j];
    raw.mat(j===10?0xab9460:j>10?0x70664d:0x928564,T.BRASS);
    for(let i=0;i<32;i++){
      const a=i*pi/16,b=(i+1)*pi/16;
      const v=(r:number,y:number,t:number):Point=>[r*Math.sin(t),y,r*Math.cos(t)];
      face(raw,[v(r0,y0,a),v(r1,y1,a),v(r1,y1,b),v(r0,y0,b)],.80,j>10?.78:1,i*.11,j*.24);
    }
  }
  for(const [r,y] of [[.618,23.96],[.947,23.15],[1.30,22.79]])g.torus(r,.029,5,32,{...bronze,at:[0,y,0],rot:[pi/2,0,0]});
  // A visitor looking up can see into the bell mouth. The contact surface
  // follows its lip, waist and crown without filling that cavity.
  for (const [r, y, h, thickness] of [[1.265,22.76,.23,.18],[.97,23.02,.29,.20],[.79,23.41,.49,.16],[.57,23.85,.38,.15]]) {
    for (let i=0;i<12;i++) {
      const a=i*pi/6;
      g.colBox(2*r*Math.tan(pi/12),h,thickness,{at:[r*Math.sin(a),y,r*Math.cos(a)],rot:[0,a,0]});
    }
  }
  g.colCyl(.50,.20,{at:[0,24.02,0]});
  g.box(.15,1.49,.15,{...iron,at:[0,23.26,0],col:true});
  g.sphere(.21,12,8,{...iron,at:[0,22.48,0],scale:[1,1.20,1],col:true});
  g.box(3.0,.36,.43,{...oak,at:[0,24.38,0],bevel:.028,col:true});
  for(const x of [-.39,.39]){
    g.box(.105,.34,.53,{...iron,at:[x,24.25,0],bevel:.018});
    for(const z of [-.16,.16])g.cylUp(.052,.052,.058,6,{...bronze,at:[x,24.56,z]});
  }
  for(const x of [-1.45,1.45]){
    g.box(.27,.22,1.83,{...oak,at:[x,24.08,0],col:true});
    g.box(.35,.30,.37,{...iron,at:[x,24.28,0],bevel:.041});
    for(const s of [-1,1])g.beam([x,24.08,s*.72],[Math.sign(x)*2.68,24.50,s*2.68],.19,.24,oak);
  }
  g.cyl(.096,.096,3.70,12,{...iron,at:[0,24.38,0],rot:[0,0,pi/2]});
  g.at(1.70,24.38,0,pi/2,()=>{
    g.torus(.78,.072,6,32,oak);
    for(let i=0;i<6;i++){
      const a=i*pi/3;
      g.beam([0,0,0],[.76*Math.sin(a),.76*Math.cos(a),0],.059,.079,oak);
    }
    g.cyl(.13,.13,.17,12,{...iron,rot:[pi/2,0,0]});
  });
}

export function clockHouse(g: Geo) {
  clockCase(g);
  for(const sx of [-1,1])for(const sz of [-1,1]){
    const x=sx*2.88,z=sz*2.88;
    // The dressed courses are small enough to leave the far mesh piece
    // by piece. A continuous stone core still carries the belfry from town.
    g.box(.82,CLOCK_EAVES-bellFloor,.82,{...bed,at:[x,(CLOCK_EAVES+bellFloor)/2,z],col:'none'});
    for(const [i,[bottom,up,w]] of [[bellFloor,21.64,1.08],[21.64,22.09,.96],[22.09,22.60,.88],
      [22.60,23.12,.86],[23.12,23.66,.86],[23.66,24.20,.86],[24.20,24.69,.90],[24.69,24.96,1.04],
      [24.96,25.50,.96],[25.50,26.04,.96],[26.04,26.57,1.03]].entries()) {
      g.box(w,up-bottom,w,{...bed,at:[x,(up+bottom)/2,z],color:limestone[(i+(sx>0?2:0))%6],bevel:.035,col:true});
    }
  }
  for(let i=0;i<4;i++)g.at(0,0,0,i*pi/2,()=>{
    g.at(0,0,2.88,0,()=>bellArch(g));
    g.box(4.86,.19,.65,{...cope,at:[0,21.51,2.88],bevel:.037,col:true});
    for(const x of [-1.82,-.91,0,.91,1.82]){
      g.box(.105,.40,.11,{...iron,at:[x,21.80,2.92]});
    }
    g.box(4.9,.092,.14,{...iron,at:[0,22.00,2.92],bevel:.016,col:true});
  });
  g.at(0,1.43,0,0,()=>strikeBell(g));
  for (const side of [-1,1]) {
    const x=side*1.58, z=side*1.32;
    g.box(.18,.19,2.76,{...oak,at:[x,25.84,0]});
    g.cylUp(.020,.020,.41,6,{...iron,at:[x,25.38,z]});
    lanternBody(g,x,25.25,z,0xffc591,1.03);
  }
  g.box(7.54,.17,7.54,{...bed,at:[0,CLOCK_EAVES-.018,0],bevel:.03,col:true});
}
