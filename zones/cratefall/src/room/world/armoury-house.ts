import type { Rng } from '../core/util.ts';
import type { Geo } from '../gfx/geo.ts';
import { T } from '../gfx/textures.ts';
import type { HouseOut } from './props.ts';
import { face, gableRoof, lanternBody, pixelIcon, pixelText, Raw, slab } from './props.ts';

type Point = [number, number, number];
const pi = Math.PI;
const oak = { color: 0x76634c, layer: T.TIMBER, uvScale: .66, col: false };
const iron = { color: 0x4e544d, layer: T.METAL, uvScale: .83, col: false };
const bronze = { color: 0xad956e, layer: T.BRASS, uvScale: .80, col: false };
const stone = { color: 0xb5ac95, layer: T.FREESTONE, uvScale: .75, col: false };
const wall = { ...stone, color: 0xc4bba6 };
const slate = { color: 0x636963, layer: T.ROOF, uvScale: .66 };
const boards = [0x76644c,0x806d53,0x6c5e49,0x79694f,0x77654d,0x826e53];
const green = { ...oak, color: 0x647267 };

function light(g: Geo, w: number, h: number, lit: boolean, divisions: number) {
  // The oak bars stop on the sill and head of each separate casement.
  const panel = { color: lit ? 0x829591 : 0x546b6c, layer: T.TILE, emit: lit ? -.72 : 0, col: false };
  g.box(w+.045,h+.03,.08,{...panel,at:[0,0,-.23]});
  for (const side of [-1,1]) g.box(.09,h+.13,.22,{...oak,at:[side*w/2,0,-.11]});
  for (const side of [-1,1]) g.box(w+.12,.11,.27,{...oak,at:[0,side*h/2,-.07]});
  for (let i=1;i<divisions;i++)g.box(.043,h,.064,{...iron,at:[-w/2+w*i/divisions,0,-.161]});
  for (const sy of [-.19,.18])g.box(w,.034,.072,{...iron,at:[0,h*sy,-.15]});
}

function aisleWall(g: Geo, span: number, xs: number[], lights: boolean[]) {
  const lo=3.33, sill=4.15, head=5.65, top=6.34, half=.55;
  g.box(span,sill-lo,.38,{...wall,at:[0,(sill+lo)/2,-.19],col:true});
  g.box(span,top-head,.38,{...wall,at:[0,(head+top)/2,-.19],col:true});
  let start=-span/2;
  for(const [i,x] of xs.entries()){
    const end=x-half;
    g.box(end-start,head-sill,.38,{...wall,at:[(start+end)/2,(head+sill)/2,-.19],col:true});
    g.at(x,(head+sill)/2,.03,0,()=>light(g,2*half,head-sill,lights[i],2));
    start=x+half;
  }
  g.box(span/2-start,head-sill,.38,{...wall,at:[(span/2+start)/2,(head+sill)/2,-.19],col:true});
  for(const x of [-span/2+.12,0,span/2-.12]){
    g.box(.23,top-lo,.21,{...oak,at:[x,(top+lo)/2,-.05]});
  }
  for(const side of [-1,1])g.beam([side*(span/2-.20),5.99,.035],[side*(span/2-1.23),4.41,.035],.14,.10,oak);
  for(const y of [lo,top])g.box(span+.13,.22,.23,{...oak,at:[0,y,-.03]});
}

function bressummer(g: Geo) {
  const z=4.84;
  g.box(10,.13,2.87,{...stone,at:[0,-.025,3.65],col:true});
  for (let row=0;row<3;row++) {
    const edges=row%2 ? [-5,-4.18,-2.57,-.80,.87,2.51,4.17,5] : [-5,-3.35,-1.77,-.04,1.54,3.26,5];
    for(let i=1;i<edges.length;i++){
      const lo=edges[i-1],hi=edges[i];
      g.box(hi-lo-.012,.075,.942,{...stone,at:[(hi+lo)/2,.008,2.72+row*.955],color:i%3?0xb1a68e:0xa69c86,bevel:.012});
    }
  }
  // The long counter occupies the left bay. The two eastern posts take the
  // hoist gable and leave an open passage at the end of the selling bench.
  for(const x of [-4.73,.97,4.73]){
    g.box(.58,.22,.62,{...stone,at:[x,.12,z],bevel:.029,col:true});
    g.box(.45,.13,.51,{...iron,at:[x,.276,z],bevel:.018,col:true});
    g.box(.34,2.80,.40,{...oak,at:[x,1.72,z],bevel:.015,col:true});
    for(const side of [-1,1]){
      if(x*side>4)continue;
      const foot:Point=[x,2.29,z],head:Point=[x+side*.79,3.13,z];
      g.beam(foot,head,.166,.21,oak);
      g.cyl(.037,.037,.064,8,{...bronze,at:[x+side*.63,2.95,z+.12],rot:[pi/2,0,0]});
    }
    g.beam([x,2.57,z],[x,3.11,4.11],.16,.19,oak);
  }
  g.box(10.05,.32,.49,{...oak,at:[0,3.19,z],bevel:.019,col:true});
  for(const x of [-4.75,-3.23,-1.78,-.32,.99,2.39,3.64,4.76]){
    g.box(.18,.23,2.90,{...oak,at:[x,3.13,3.62]});
    g.box(.195,.24,.065,{at:[x,3.13,5.10],color:0x8c7453,layer:T.ENDGRAIN,col:false});
  }
  g.box(9.99,.13,2.92,{...oak,at:[0,3.325,3.61],col:true});
}

function bayWindow(g: Geo, lit: boolean[]) {
  // Three working lights and two canted cheeks share one overhanging sill.
  const x=-1.90, sill=4.25, head=5.92, z=5.34, width=4.73;
  g.at(x,0,0,0,()=>{
    const profile: Point[]=[[-2.78,sill,4.85],[-width/2,sill,z],[width/2,sill,z],[2.78,sill,4.85]];
    slab(g,profile,[0,-.23,0],green,oak);
    for(const px of [-2.23,-.79,.79,2.23]){
      g.beam([px,3.73,4.84],[px,4.13,5.25],.14,.18,oak);
      g.box(.14,head-sill+.09,.23,{...green,at:[px,(sill+head)/2,z-.095]});
    }
    for(let i=0;i<3;i++){
      const px=(i-1)*1.51;
      g.at(px,(sill+head)/2,z+.009,0,()=>light(g,1.41,head-sill,lit[i],3));
    }
    for(const side of [-1,1]){
      g.beam([side*2.22,sill,z],[side*2.71,sill,4.82],.13,.15,green);
      g.at(side*2.47,(sill+head)/2,5.07,side*.77,()=>light(g,.69,head-sill,lit[side>0?2:0],2));
    }
    const cap:Point[]=[[-2.83,6.16,4.76],[-2.42,6.01,5.48],[2.42,6.01,5.48],[2.83,6.16,4.76]];
    slab(g,cap,[0,-.095,0],{...iron,color:0x64716b},oak);
    g.box(5.61,.39,.31,{...green,at:[0,3.82,4.93],bevel:.023});
    g.at(0,3.82,5.104,0,()=>pixelText(g,'ARMOURY',.052,{color:0xe2d2ab,depth:.018}));
    for(const side of [-1,1])g.box(5.54,.042,.08,{...bronze,at:[0,3.82+side*.155,5.102]});
  });
}

function loadingDoors(g: Geo, width: number, low: number, high: number, z: number) {
  const h=high-low, half=width/2;
  // The right leaf stands against the inner cheek. A full-width wooden
  // backing would hide both this recess and the return of the open leaf.
  g.box(width+.03,h+.02,.10,{...oak,at:[0,(high+low)/2,z-.91],color:0x4b4234});
  for(const side of [-1,1]){
    g.at(side*half,0,z,side>0?-1.18:0,()=>{
      for(let j=0;j<4;j++)g.box(half/4-.012,h-.025,.13,{
        ...oak,at:[-side*(j+.5)*half/4,(high+low)/2,-.065],color:boards[(j+(side>0?2:0))%6],
      });
      for(const f of [.15,.79]){
        g.box(half*.91,.095,.047,{...iron,at:[-side*half*.47,low+f*h,.014]});
        for(const k of [.20,.50,.82])g.cyl(.023,.023,.032,6,{...bronze,at:[-side*half*k,low+f*h,.047],rot:[pi/2,0,0]});
      }
    });
    g.box(.10,h+.17,.25,{...oak,at:[side*(half+.045),(high+low)/2,z-.03]});
  }
  g.box(.85,.12,.68,{...oak,at:[.40,low+.04,z-.40]});
  for(const [i,r] of [.13,.17,.10].entries()){
    g.cyl(r,r,.44,12,{...oak,at:[.14+i*.23,low+.11+r,z-.45],rot:[pi/2,0,0],color:boards[i+2]});
    g.torus(r*.84,.012,4,14,{...iron,at:[.14+i*.23,low+.11+r,z-.221]});
  }
  g.box(width+.39,.17,.41,{...stone,at:[0,low-.055,z-.045],bevel:.018});
}

function hoistGable(g: Geo, lit: boolean) {
  const x=2.84, front=5.60, half=1.77, eave=7.16, ridge=9.34;
  g.at(x,0,0,0,()=>{
    // The headstock penetrates the front truss and returns to a second
    // bearing. Both lie below the ridge. The sheave clears the doorsills.
    for(const side of [-1,1])g.box(half-.95,3.80,.77,{...wall,at:[side*(half+.95)/2,5.25,front-.42],col:true});
    g.box(1.90,.33,.84,{...oak,at:[0,3.50,front-.39],col:true});
    g.box(1.90,.95,.74,{...wall,at:[0,6.72,front-.41],col:true});
    for(const side of [-1,1]){
      g.box(.24,eave-3.33,.36,{...oak,at:[side*(half-.11),(eave+3.33)/2,front-.08],col:true});
      g.box(.21,.18,3.42,{...oak,at:[side*(half-.11),eave-.06,front-1.56]});
    }
    for(const y of [3.45,6.44,eave])g.box(half*2+.10,.24,.35,{...oak,at:[0,y,front-.02]});
    for (const side of [-1,1]) {
      const px=side*(half-.15);
      g.box(.28,.30,1.14,{...oak,at:[px,3.32,front-.40],col:true});
      g.beam([px,2.83,4.84],[px,3.22,front-.04],.17,.21,oak);
    }
    loadingDoors(g,1.83,3.68,6.20,front+.04);
    for(const side of [-1,1]){
      g.box(.10,1.60,.09,{...green,at:[side*1.36,5.17,front+.051]});
      g.beam([side*1.03,6.53,front+.02],[side*1.63,7.03,front+.02],.11,.13,oak);
    }
    const pts:Point[]=[[-half,eave,front-.20],[half,eave,front-.20],[0,ridge,front-.20]];
    slab(g,pts,[0,0,-.27],{...green,color:0x776e57},oak);
    for(let i=-6;i<=6;i++){
      const px=i*.24,h=2.15*(1-Math.abs(px)/half);
      const intervals = Math.abs(i)<=1 ? [[eave,7.45],[8.37,eave+h]] : [[eave,eave+h]];
      for(const [a,b] of intervals)if(b>a)g.box(.228,b-a,.11,{...oak,at:[px,(a+b)/2,front+.045],color:boards[(i+6)%6]});
    }
    g.at(0,7.91,front+.18,0,()=>light(g,.66,.79,lit,2));
    for(const side of [-1,1])g.beam([side*(half+.10),eave-.06,front+.09],[0,ridge+.05,front+.09],.18,.19,oak);
    g.at(0,eave,front-1.85,0,()=>gableRoof(g,half*2,3.94,ridge-eave,{color:slate.color,trim:oak.color,tiles:true,ov:.23,ovG:.19}));
    g.box(.235,.27,2.53,{...oak,at:[0,8.58,front+.04],col:true});
    for(const side of [-1,1])g.beam([side*.81,7.27,front+.10],[0,8.46,front+.82],.145,.16,oak);
    g.box(.32,.31,.106,{...iron,at:[0,8.57,front+1.12]});
    for(const side of [-1,1])g.box(.07,.40,.18,{...iron,at:[side*.103,8.41,front+1.12],bevel:.016});
    g.cyl(.161,.161,.13,16,{...bronze,at:[0,8.30,front+1.12],rot:[0,0,pi/2],col:true});
    for(const [z,h] of [[front+.965,3.98],[front+1.275,.52]]){
      g.cylUp(.022,.022,h,6,{at:[0,8.30-h,z],color:0xa08c67,layer:T.CANVAS,col:false});
    }
    g.torus(.081,.023,6,13,{...iron,at:[0,4.25,front+.965]});
    g.beam([0,7.80,front+1.275],[.64,6.56,front+.12],.037,.037,{...oak,color:0x9c8968});
    g.box(.26,.10,.13,{...iron,at:[.64,6.55,front+.15]});
  });
}

/** The rain cloth belongs only over the selling bay. The open loading bay
 * has its own headstock and no canopy across the hoist line. */
function shopAwning(g: Geo) {
  const x0=-4.79, x1=.84, root=4.98, end=6.42;
  const arms=[x0,-2.92,-1.03,x1];
  for(const x of arms){
    g.beam([x,3.14,root],[x,2.73,end],.066,.087,iron);
    g.beam([x,2.73,root],[x,2.88,5.94],.049,.056,iron);
  }
  g.beam([x0,2.72,end],[x1,2.72,end],.072,.075,oak);
  const raw=new Raw(g);
  function at(x:number,t:number,bay:number):Point{
    const u=(x-arms[bay])/(arms[bay+1]-arms[bay]);
    return [x,3.16-.40*t-.095*Math.sin(pi*u)*(.27+.73*t)-.07*Math.sin(pi*t),root+(end-root)*t];
  }
  for(let bay=0;bay<3;bay++)for(let section=0;section<3;section++){
    const w=(arms[bay+1]-arms[bay])/3, x=arms[bay]+(section+.5)*w;
    for(let j=0;j<2;j++){
      const a=at(x,j/2,bay),b=at(x,(j+1)/2,bay),dy=a[1]-b[1],dz=b[2]-a[2];
      g.colBox(w,.036,Math.hypot(dy,dz),{at:[x,(a[1]+b[1])/2-.02,(a[2]+b[2])/2],rot:[Math.atan2(dy,dz),0,0]});
    }
  }
  for(let bay=0;bay<3;bay++)for(let k=0;k<7;k++){
    const a=arms[bay]+(arms[bay+1]-arms[bay])*k/7,b=arms[bay]+(arms[bay+1]-arms[bay])*(k+1)/7;
    const dye=k===0||k===6?0x756349:k===1||k===5?0xb0a080:0xc4af83;
    raw.mat(dye,T.CANVAS);
    for(let j=0;j<5;j++){
      const p=at(a,j/5,bay),q=at(b,j/5,bay),r=at(b,(j+1)/5,bay),s=at(a,(j+1)/5,bay);
      face(raw,[p,s,r,q],.76,1,a*.23,j*.18);face(raw,[q,r,s,p],.76,.84,a*.23,j*.18);
    }
    const p=at(a,1,bay),q=at(b,1,bay);
    face(raw,[[p[0],p[1]-.12,p[2]], [q[0],q[1]-.12,q[2]], q,p],.78,.92);
  }
}

function tradeSign(g: Geo) {
  const x=.98, wallZ=5.20, end=6.13, y=4.21;
  g.box(.16,.46,.08,{...iron,at:[x,y-.18,wallZ],bevel:.017});
  g.beam([x,y,wallZ],[x,y,end],.066,.071,iron);
  g.beam([x,y-.36,wallZ],[x,y-.015,end-.12],.043,.051,iron);
  g.at(x,y-.55,5.78,pi/2,()=>{
    const outline:Point[]=[[-.37,.22,.044],[.37,.22,.044],[.32,-.15,.044],[0,-.36,.044],[-.32,-.15,.044]];
    const raw=new Raw(g).mat(0x5f6e64,T.METAL);
    for(const side of [-1,1]){
      const faceZ=side*.045;
      for(let i=0;i<outline.length;i++){
        const [a,b]=outline[i],[c,d]=outline[(i+1)%outline.length];
        const tri:Point[]=[[0,0,faceZ],[c,d,faceZ],[a,b,faceZ]];
        if(side<0)tri.reverse();
        face(raw,tri,.72);
      }
      g.at(0,-.008,side*.052,side>0?0:pi,()=>pixelIcon(g,'sword',.055,{color:0xd7c597,depth:.019}));
    }
    for(let i=0;i<outline.length;i++){
      const [a,b]=outline[i],[c,d]=outline[(i+1)%outline.length];
      g.beam([a,b,0],[c,d,0],.053,.105,bronze);
    }
    for(const side of [-1,1])g.box(.035,.34,.04,{...iron,at:[side*.25,.386,0]});
  });
}

function stack(g: Geo) {
  // A return wall supports the stack below the roof. The two smoke pots
  // share a cap and meet the original world chimney source.
  const x=3.40,z=-2.50;
  g.box(.98,5.52,.94,{...stone,at:[x,8.25,z],layer:T.BRICK,uvScale:.58,col:true});
  for(const [y,w,h] of [[9.50,1.09,.13],[10.88,1.16,.18],[11.10,1.26,.23]]){
    g.box(w,h,w,{...stone,at:[x,y,z],bevel:.026,col:true});
  }
  for(const side of [-1,1]){
    const px=x+side*.26;
    g.cylUp(.17,.21,.48,8,{...stone,at:[px,11.20,z],color:0x8e7360,col:true});
    g.cylUp(.22,.185,.12,8,{...stone,at:[px,11.65,z],color:0xa38c73,col:true});
    g.cyl(.139,.139,.012,10,{...iron,at:[px,11.771,z],color:0x3b3b32});
  }
}

export function armouryHouse(g: Geo, rng: Rng): HouseOut {
  // The street's eleven existing window lights retain their seeded on/off
  // states when this house is built before Pim's, the inn and the dwellings.
  const lamps=Array.from({length:11},()=>rng.chance(.8));
  g.box(10,3.33,7.30,{...stone,at:[0,1.665,-1.35],layer:T.BRICK,uvScale:.53,col:true});
  for(const side of [-1,1])g.box(.45,.46,7.43,{...stone,at:[side*4.86,.23,-1.35],bevel:.036,col:true});
  g.box(9.19,2.98,9.08,{...oak,at:[0,4.82,-.02],color:0x514b3d,col:true});
  for(const side of [-1,1])g.at(side*5,0,0,side*pi/2,()=>aisleWall(g,10,[-2.20,2.20],side<0?lamps.slice(3,5):lamps.slice(5,7)));
  g.at(0,0,-5,pi,()=>aisleWall(g,10,[-2.50,2.50],lamps.slice(7,9)));
  g.box(6.03,.85,.37,{...wall,at:[-1.98,3.76,4.67],col:true});
  g.box(6.03,.45,.37,{...wall,at:[-1.98,6.13,4.67],col:true});
  for(const x of [-4.80,.83])g.box(.32,2.96,.38,{...oak,at:[x,4.82,4.70],col:true});
  g.box(10.05,.36,.24,{...oak,at:[0,6.30,4.90]});
  bressummer(g);bayWindow(g,lamps);hoistGable(g,lamps[9]);
  // Main slate ridge runs across the street elevation. Each verge carries
  // a timber truss, with limestone below and weatherboarding in its head.
  g.at(0,6.33,0,pi/2,()=>gableRoof(g,10,10.07,3.74,{color:slate.color,trim:oak.color,ov:.24,ovG:.19,tiles:true}));
  for(const side of [-1,1])g.at(side*5.035,6.33,0,side*pi/2,()=>{
    const inset=side>0?-.27:0;
    const shape:Point[]=[[-5,0,inset],[5,0,inset],[0,3.74,inset]];
    slab(g,shape,[0,0,-.21],wall,wall);
    for(const s of [-1,1]){
      g.beam([s*4.90,.02,.06],[0,3.68,.06],.22,.16,oak);
      g.beam([s*3.55,.09,.05],[s*1.24,1.90,.05],.16,.14,oak);
    }
    if(side>0){
      g.box(.17,1.96,.14,{...oak,at:[0,.98,.08]});
      g.box(.17,.85,.14,{...oak,at:[0,3.25,.08]});
    } else g.box(.17,3.67,.14,{...oak,at:[0,1.84,.08]});
    g.box(2.70,.14,.17,{...oak,at:[0,1.91,.078]});
    if(side>0)g.at(0,2.43,.19,0,()=>light(g,.83,.78,lamps[10],2));
  });
  stack(g);shopAwning(g);tradeSign(g);
  lanternBody(g,-1.2,3.05,3.62,0xffc993,1.18);
  return {lanterns:[[-1.2,2.76,3.62]],chimney:[3.66,11.78,-2.50],windows:11,wallH:6.33,ridgeY:10.07};
}
