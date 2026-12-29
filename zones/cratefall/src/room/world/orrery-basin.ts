import type { Geo } from '../gfx/geo.ts';
import { T } from '../gfx/textures.ts';
import { piece } from './pieces.ts';
import { face, Raw, slab } from './props.ts';

type Point = [number, number, number];
const pi = Math.PI;
const bed = { color: 0xaaa591, layer: T.FREESTONE, uvScale: .79, col: false };
const cut = { ...bed, color: 0xb9b19a };
const bronze = { color: 0x978765, layer: T.BRASS, uvScale: .76, col: false };
const iron = { color: 0x56605a, layer: T.METAL, uvScale: .76, col: false };
const damp = [0x76827a,0x858a78,0x7d897e,0x908f7d,0x768279,0x858978];
const stones = [0xada894,0xb6ac97,0xb1aa97,0xbab49f,0xa7a492,0xb7ad96];

/** A ring of individually cut stones, battered between its two beds. The
 * top and visible ends use the same metre scale as the dressed face. */
function stoneCourse(g: Geo, inner: number, foot: number, head: number, low: number, high: number, count: number, turn: number) {
  const raw = new Raw(g);
  const pt = (r: number, a: number, y: number): Point => [r*Math.sin(a),y,r*Math.cos(a)];
  for(let i=0;i<count;i++){
    const start=(i+turn+.013)*2*pi/count, end=(i+turn+.987)*2*pi/count;
    const palette = foot < 3 && low < 1.45 ? damp : stones;
    raw.mat(palette[(i*3+Math.floor(i/2)+Math.floor(low*13))%palette.length],T.FREESTONE);
    for(let j=0;j<3;j++){
      const a=start+(end-start)*j/3,b=start+(end-start)*(j+1)/3;
      const trim=.021,front=[pt(foot,a,low),pt(foot,b,low),pt(head+.008,b,high-trim),pt(head+.008,a,high-trim)];
      face(raw,front,.83,.94,i*.47,j*.31);
      face(raw,[front[3],front[2],pt(head-.021,b,high),pt(head-.021,a,high)],.83,1.06,i*.47,j*.31);
      face(raw,[pt(head-.021,a,high),pt(head-.021,b,high),pt(inner,b,high),pt(inner,a,high)],.83,1,i*.47,j*.31);
      face(raw,[pt(inner,b,low),pt(inner,a,low),pt(inner,a,high),pt(inner,b,high)],.83,.84,i*.47,j*.31);
    }
    for(const [a,reverse] of [[start,0],[end,1]]){
      const ends=[pt(inner,a,low),pt(foot,a,low),pt(head,a,high),pt(inner,a,high)];
      face(raw,reverse?ends.reverse():ends,.83,.80,i*.47);
    }
  }
}

function outlet(g: Geo) {
  // A shallow bronze grate sits inside the return of two coping blocks.
  // Its lower edge discharges onto a pitched sill, clear of the footings.
  g.box(.89,.15,.41,{...bed,at:[0,.11,.035],bevel:.024,col:true});
  for(const side of [-1,1]){
    g.box(.164,.45,.32,{...bed,at:[side*.335,.405,.055],bevel:.024,col:true});
    g.box(.134,.19,.32,{...cut,at:[side*.328,.705,.057],bevel:.016});
  }
  const sill:Point[]=[[-.27,.222,.264],[.27,.222,.264],[.27,.296,.146],[-.27,.296,.146]];
  slab(g,sill,[0,-.065,0],bed,bed);
  g.box(.55,.36,.042,{...iron,at:[0,.465,.130],color:0x353c37});
  for(const x of [-.20,-.10,0,.10,.20])g.box(.025,.311,.047,{...bronze,at:[x,.46,.171],color:0x857d62});
  for(const y of [.302,.621])g.box(.58,.044,.064,{...bronze,at:[0,y,.169]});
  g.box(.88,.135,.43,{...cut,at:[0,.807,.035],bevel:.024,col:true});
  for(const side of [-1,1])g.cyl(.031,.031,.034,8,{...bronze,at:[side*.335,.722,.229],rot:[pi/2,0,0]});
}

function basinButtress(g: Geo, index: number) {
  g.box(.63,.14,.35,{...bed,at:[0,.10,.032],bevel:.023,col:true});
  const front:Point[]=[[-.247,.18,.19],[.247,.18,.19],[.211,.72,.138],[-.211,.72,.138]];
  slab(g,front,[0,0,-.25],{...bed,color:stones[index%6]},bed);
  g.colBox(.48,.54,.29,{at:[0,.45,.035]});
  g.box(.58,.122,.38,{...cut,at:[0,.774,.036],bevel:.019,col:true});
  g.cyl(.152,.164,.064,12,{...bed,at:[0,.481,.183],rot:[pi/2,0,0]});
  g.torus(.112,.012,5,18,{...bronze,at:[0,.481,.22],color:0x8e8a72});
  for(let j=0;j<4;j++){
    const a=j*pi/2+pi/4;
    g.sphere(.048,7,5,{...cut,at:[.052*Math.cos(a),.481+.052*Math.sin(a),.224],rot:[0,0,a],scale:[1,.48,.34]});
  }
}

function perimeter(g: Geo) {
  // The kit supplies the chipped coping, base and bonded infill as distinct
  // stones. Use a fine quarry surface on them without a second painted bond.
  const authored=piece(g,'fountain-basin',{
    scale:[1.235,.98,1.235],
    colors:{stone:0xbcb59e,course:0xa5a18c,mortar:0x827f70},
    layers:{stone:T.FREESTONE,course:T.FREESTONE,mortar:T.CONCRETE},uvScale:1.14,
  });
  if(!authored){
    stoneCourse(g,4.55,5.20,5.17,.025,.25,28,0);
    stoneCourse(g,4.59,5.12,5.10,.25,.67,28,.5);
    stoneCourse(g,4.48,5.19,5.25,.67,.90,24,0);
  }
  g.lathe([[4.56,.69],[5.11,.69],[5.11,.794],[4.56,.794],[4.56,.69]],60,
    {...bed,color:0x747c70,layer:T.CONCRETE});
  // The water is at .71. A shallow stone bed belongs under it; only the
  // coping reaches .90. Individual sectors leave the middle of the pool open.
  g.cylUp(4.62,4.62,.55,64,{...bed,color:0x79847b,col:true});
  const radius=(4.48+5.25)/2, segments=48;
  for(let i=0;i<segments;i++){
    const a=i*2*pi/segments;
    g.colBox(2*radius*Math.tan(pi/segments)+.013,.90,.77,{at:[radius*Math.sin(a),.45,radius*Math.cos(a)],rot:[0,a,0]});
  }
  for(let i=0;i<12;i++){
    const a=i*pi/6;
    g.at(5.15*Math.sin(a),0,5.15*Math.cos(a),a,()=>{
      if(i%3===0)outlet(g);else basinButtress(g,i);
    });
  }
}

function bowlSupport(g: Geo) {
  // The bronze bowl bears on this stone drum and eight radial brackets.
  // Its lip and both levels of living water retain their original elevations.
  const courses=[
    [.50,.72,2.22,2.22,16,0],[.72,.88,2.23,2.10,16,.5],
    [.88,1.10,2.08,1.84,14,0],[1.10,1.44,1.76,1.45,12,.5],
    [1.44,1.62,1.48,1.55,12,0],
  ];
  for(const [lo,hi,r0,r1,n,turn] of courses){
    stoneCourse(g,.43,r0,r1,lo,hi,n,turn);
    g.colCyl((r0+r1)/2,hi-lo,{at:[0,(hi+lo)/2,0]});
  }
  for(let i=0;i<8;i++){
    g.at(0,0,0,i*pi/4,()=>{
      const cheek:Point[]=[[-.084,1.18,1.65],[-.084,1.61,1.48],[-.084,2.01,2.32],[-.084,1.93,2.34]];
      slab(g,cheek.reverse(),[.168,0,0],bronze,bronze);
      g.box(.28,.16,.20,{...bronze,at:[0,1.26,1.68],bevel:.022});
      g.cyl(.037,.037,.044,8,{...iron,at:[0,1.26,1.79],rot:[pi/2,0,0]});
    });
  }
  g.colCyl(1.67,.25,{at:[0,1.69,0]});
  g.colCyl(2.02,.22,{at:[0,1.87,0]});
  g.colCyl(2.42,.164,{at:[0,2.075,0]});
}

/** Transform a seat from the plane of the fixed outer wheel to the bracket
 * below it. Only the inner instrument revolves in the running scene. */
function dialPoint(x: number, y: number, z: number): Point {
  const u=x*Math.cos(-.14)-y*Math.sin(-.14), v=x*Math.sin(-.14)+y*Math.cos(-.14);
  const w=-u*Math.sin(1.22)+z*Math.cos(1.22);
  return [u*Math.cos(1.22)+z*Math.sin(1.22),6.25+v*Math.cos(.08)-w*Math.sin(.08),v*Math.sin(.08)+w*Math.cos(.08)];
}

function instrumentPier(g: Geo) {
  const profile=[
    [2.06,2.18,1.03,1.03],[2.18,2.31,.96,.85],[2.31,2.42,.84,.77],
    [2.42,3.09,.74,.60],[3.09,3.18,.66,.69],[3.18,3.32,.72,.73],[3.32,3.44,.73,.61],
  ];
  for(const [lo,hi,rb,rt] of profile){
    g.cylUp(rt,rb,hi-lo,32,{...bronze,at:[0,lo,0],layer:T.METAL,color:lo<2.30?0x8e8165:0x96896b,col:true});
  }
  for(let i=0;i<12;i++){
    const a=i*pi/6;
    g.at(0,0,0,a,()=>{
      g.beam([0,2.39,.743],[0,3.11,.60],.062,.061,{...bronze,color:0xb19a70});
      g.cyl(.033,.033,.035,6,{...iron,at:[0,3.25,.742],rot:[pi/2,0,0]});
    });
  }
  for(const [r,y] of [[.852,2.29],[.747,2.43],[.695,3.15],[.735,3.34]]) {
    g.torus(r,.026,6,36,{...bronze,at:[0,y,0],rot:[pi/2,0,0],color:0xb29a6b});
  }
  for(const side of [-1,1]){
    for(const z of [-.090,.254]){
      const head=dialPoint(side*.74,-2.48,z);
      const foot:Point=[head[0]*.60,3.33,head[2]*.61];
      g.beam(foot,head,.16,.145,{...bronze,col:true});
    }
    g.push().translate(0,6.25,0).rotateX(.08).rotateY(1.22).rotateZ(-.14);
    for(const depth of [-.093,.256]){
      g.box(.23,.34,.089,{...bronze,at:[side*.74,-2.48,depth],rot:[0,0,side*.26],bevel:.032,col:true});
    }
    g.cyl(.081,.081,.50,12,{...iron,at:[side*.74,-2.44,.079],rot:[pi/2,0,0],col:true});
    g.pop();
  }
}

export function orreryBasin(g: Geo) {
  perimeter(g);
  bowlSupport(g);
  instrumentPier(g);
}

/** Glass sections are bedded in bronze directly below each of the four outlets. */
export function orreryMeridians(g: Geo, radius: number) {
  const start = 5.47, end = radius-.90, span = end-start;
  for(let i=0;i<4;i++) g.at(0,0,0,i*pi/2,()=>{
    g.box(.39,.028,span,{...iron,at:[0,.064,(end+start)/2]});
    for(const side of [-1,1])
      g.box(.054,.029,span,{...bronze,at:[side*.158,.069,(end+start)/2]});
    const sections = Math.round(span/1.10), step = span/sections;
    for(let k=0;k<sections;k++){
      const z=start+(k+.5)*step;
      g.box(.239,.018,step-.048,{at:[0,.079,z],color:k%3===0?0x486d6b:0x5d817d,layer:T.TILE,uvScale:.72,emit:.13,col:false});
      g.box(.269,.022,.046,{...bronze,at:[0,.081,z-step/2]});
    }
    g.box(.40,.034,.125,{...bronze,at:[0,.070,end]});
  });
}
