import type { Geo } from '../gfx/geo.ts';
import { T } from '../gfx/textures.ts';
import { barrel, face, pixelText, Raw, wallLantern } from './props.ts';

type Point = [number, number, number];
const pi = Math.PI;
const oak = { color: 0x76604a, layer: T.TIMBER, uvScale: .62, col: false };
const green = { ...oak, color: 0x566259 };
const iron = { color: 0x53584f, layer: T.METAL, uvScale: .7, col: false };
const brass = { color: 0xb39869, layer: T.BRASS, uvScale: .79, col: false };
const leather = { color: 0x8b6c51, layer: T.CANVAS, uvScale: .94, col: false };
const wood = [0x72604a,0x7f6a50,0x776448,0x806d54,0x74654f,0x80664c];

function weighingScale(g: Geo) {
  g.cylUp(.19,.245,.082,12,{...iron,col:true});
  g.cylUp(.059,.105,.51,10,{...brass,at:[0,.082,0]});
  for(const side of [-1,1]) {
    g.box(.057,.20,.056,{...iron,at:[0,.605,side*.069]});
    const x=side*.314;
    g.beam([0,.66,0],[x,.642,0],.044,.06,brass);
    g.torus(.038,.009,5,10,{...iron,at:[x,.612,0]});
    const y=side>0?.348:.374;
    for(let j=0;j<3;j++) {
      const a=2*pi*j/3;
      g.tube([[x,.59,0],[x+.167*Math.sin(a),y,.167*Math.cos(a)]],.008,4,{...iron,curve:false,div:1});
    }
    g.cylUp(.169,.089,.057,16,{...brass,at:[x,y-.060,0]});
    g.torus(.166,.011,5,18,{...brass,at:[x,y-.006,0],rot:[pi/2,0,0]});
    if(side>0)g.cylUp(.039,.049,.067,8,{...iron,at:[x,y-.002,0]});
  }
  g.cyl(.046,.046,.21,10,{...brass,at:[0,.664,0],rot:[pi/2,0,0]});
}

function ledger(g: Geo) {
  g.box(.66,.048,.406,{...leather,bevel:.018});
  for(const side of [-1,1]){
    g.push().translate(side*.153,.044,0).rotateZ(-side*.057);
    g.box(.293,.034,.367,{at:[0,0,0],color:0xc9b998,layer:T.FLAT,col:false});
    for(let row=0;row<6;row++) {
      const z=-.117+row*.043;
      g.box(.23,.005,.006,{...iron,at:[0,.019,z],color:0x85785e});
      if(row<4)g.box(.075+.023*(row%3),.006,.009,{...iron,at:[-.044,.021,z-.008],color:0x5b594e});
    }
    g.pop();
  }
}

function counter(g: Geo) {
  const z=4.25, top=1.055;
  const posts=[-4.45,-2.65,-.88,.74,2.03];
  for(const x of posts){
    for(const zz of [z-.31,z+.32]){
      g.box(.17,.93,.17,{...oak,at:[x,.52,zz],bevel:.013,col:true});
      g.box(.19,.09,.19,{...iron,at:[x,.13,zz],bevel:.011});
    }
  }
  for(const y of [.24,.86]) g.box(6.64,.16,.14,{...oak,at:[-1.21,y,z+.32]});
  for(let i=1;i<posts.length;i++){
    const a=posts[i-1]+.083,b=posts[i]-.083;
    g.box(b-a,.64,.048,{...green,at:[(a+b)/2,.54,z+.282],color:0x4d584d});
    for(let k=0;k<6;k++){
      const w=(b-a)/6;
      g.box(w-.012,.56,.071,{...green,at:[a+(k+.5)*w,.55,z+.304],color:k%3===0?0x626c5c:0x68705e,bevel:.010});
    }
    g.box(b-a-.03,.045,.09,{...brass,at:[(a+b)/2,.80,z+.32],color:0x958468});
  }
  g.colBox(6.64,.79,.14,{at:[-1.21,.53,z+.32]});
  for(const x of [posts[0],posts[posts.length-1]]) {
    g.box(.12,.75,.65,{...oak,at:[x,.56,z]});
  }
  for(let i=0;i<3;i++) {
    g.box(6.82,.12,.282,{...oak,at:[-1.22,top-.06,z+(i-1)*.28],color:wood[i+2],bevel:.016});
  }
  g.colBox(6.82,.13,.85,{at:[-1.22,top-.06,z]});
  g.box(1.20,.016,.59,{...leather,at:[.63,top+.008,z],bevel:.012});
  g.at(.64,top+.016,z,.05,()=>weighingScale(g));
  g.at(-2.52,top+.026,z,-.13,()=>ledger(g));
  g.box(.52,.066,.28,{...oak,at:[1.66,top+.033,z+.03],bevel:.023});
  for(let i=0;i<3;i++){
    const r=.046+i*.010;
    g.cylUp(r,r+.007,.08+i*.021,8,{...brass,at:[1.50+i*.15,top+.067,z+.03]});
  }
  g.box(1.19,.014,.080,{...brass,at:[-3.64,top+.008,z+.29]});
  for(let i=0;i<24;i++)g.box(.006,.007,i%4?.028:.056,{...iron,at:[-4.19+i*.048,top+.018,z+.311-(i%4?0:.014)]});
}

/** A domed targe with a hide covering and a turned rim on the front of the
 * display. Separate back straps fit over two wall pegs. */
function targe(g: Geo, r: number, cover: number) {
  const raw=new Raw(g), rings=[[.06,.139],[.34,.119],[.74,.069],[1,.010]];
  for(let j=1;j<rings.length;j++){
    const [r0,z0]=rings[j-1],[r1,z1]=rings[j];
    raw.mat(cover,T.CANVAS);
    for(let i=0;i<24;i++){
      const a=i*pi/12,b=(i+1)*pi/12;
      const p=(rad:number,z:number,t:number):Point=>[r*rad*Math.cos(t),r*rad*Math.sin(t),z];
      face(raw,[p(r0,z0,a),p(r1,z1,a),p(r1,z1,b),p(r0,z0,b)],.82,1,.31*i,.23*j);
    }
  }
  g.torus(r,.027,5,26,{...iron,at:[0,0,.016]});
  g.sphere(r*.22,12,6,{...brass,at:[0,0,.145],scale:[1,1,.57]});
  for(let i=0;i<16;i++){
    const a=i*pi/8;
    g.cyl(.018,.021,.021,7,{...brass,at:[r*.84*Math.cos(a),r*.84*Math.sin(a),.069],rot:[pi/2,0,0]});
  }
  for(const side of [-1,1]){
    g.box(.075,r*.87,.07,{...leather,at:[side*r*.32,.08,-.05]});
    g.cyl(.040,.042,.25,8,{...oak,at:[side*r*.32,.18,-.118],rot:[pi/2,0,0]});
  }
}

function rack(g: Geo) {
  const z=2.31;
  for(const x of [-4.36,-2.74,-.72,1.06,2.63]){
    g.box(.14,1.87,.14,{...oak,at:[x,2.01,z+.066]});
  }
  for(const [y,h] of [[1.48,.15],[2.27,.21],[2.75,.17]]){
    g.box(7.19,h,.16,{...oak,at:[-.85,y,z+.165]});
  }
  // Sheathed stock and belt hangers keep the wall above Voss clear for
  // the maker's plate when the player turns to the conversation camera.
  for(const [i,x] of [-4.05,-3.54,-3.01].entries()){
    g.at(x,1.19,z+.32,0,()=>{
      g.push().rotateZ([-.09,.06,-.035][i]);
      const h=1.10+i*.084;
      const shape:Point[]=[[-.064,.08,.035],[0,0,.035],[.075,.085,.035],[.081,h,.035],[-.084,h,.035]];
      const raw=new Raw(g).mat([0x74543f,0x53635a,0x694f41][i],T.CANVAS);
      for(let j=1;j<shape.length-1;j++)face(raw,[shape[0],shape[j],shape[j+1]],.83);
      for(let j=0;j<shape.length;j++){
        const p=shape[j],q=shape[(j+1)%shape.length];
        face(raw,[p,[p[0],p[1],-.039],[q[0],q[1],-.039],q],.82,.81);
      }
      g.box(.22,.075,.097,{...brass,at:[0,h,.005],bevel:.016});
      g.box(.36,.066,.098,{...iron,at:[0,h+.057,.005],bevel:.014});
      g.box(.079,.25,.078,{...leather,at:[0,h+.209,0],bevel:.014});
      g.sphere(.055,8,5,{...brass,at:[0,h+.348,0]});
      g.pop();
      g.cyl(.037,.044,.24,8,{...oak,at:[0,1.10,-.075],rot:[pi/2,0,0]});
    });
  }
  g.box(1.52,.43,.105,{...green,at:[-1.25,2.66,z+.263],bevel:.020});
  g.at(-1.25,2.66,z+.321,0,()=>pixelText(g,'VOSS',.047,{color:0xd6c49c,depth:.014}));
  for(const [x,y,r,color] of [[.03,2.13,.46,0x796752],[1.17,2.21,.51,0x56695e]])g.at(x,y,z+.43,0,()=>targe(g,r,color));
}

function armourStand(g: Geo) {
  g.box(.65,.12,.48,{...oak,at:[0,.105,0],bevel:.025,col:true});
  g.box(.105,1.51,.125,{...oak,at:[0,.90,0],col:true});
  const raw=new Raw(g);
  const rings=[[.31,1.04,.18],[.26,1.29,.17],[.39,1.57,.23],[.35,1.77,.19],[.14,1.88,.105]];
  for(let j=1;j<rings.length;j++){
    const [a,y0,b]=rings[j-1],[c,y1,d]=rings[j];
    raw.mat(j===1?0x786e5c:0x87908b,T.METAL);
    for(let i=0;i<16;i++){
      const p=i*pi/8,q=(i+1)*pi/8;
      face(raw,[[a*Math.sin(p),y0,b*Math.cos(p)],[a*Math.sin(q),y0,b*Math.cos(q)],
        [c*Math.sin(q),y1,d*Math.cos(q)],[c*Math.sin(p),y1,d*Math.cos(p)]],.83,.97,j*.24,i*.30);
    }
  }
  g.colCyl(.32,.80,{at:[0,1.46,0]});
  g.cylUp(.16,.19,.16,12,{...leather,at:[0,1.84,0]});
  g.sphere(.195,14,8,{...iron,at:[0,2.04,0],scale:[1,.83,.89]});
  g.cylUp(.229,.238,.048,14,{...iron,at:[0,2.015,0]});
}

export function armouryCounter(g: Geo): Point[] {
  counter(g);rack(g);
  g.at(4.09,0,2.88,-.12,()=>armourStand(g));
  barrel(g,.74,{x:4.05,z:4.06,y:.049});
  // The long stock sits in an open timber rack behind the barrel.
  for(const x of [3.67,4.40]){
    g.box(.105,2.08,.11,{...oak,at:[x,1.10,2.47],col:true});
  }
  for(const y of [.48,1.68])g.box(.89,.13,.17,{...oak,at:[4.035,y,2.49]});
  for(let i=0;i<4;i++)g.box(.063,2.25-i*.09,.071,{...oak,at:[3.74+i*.18,1.22-i*.045,2.66],
    rot:[.043,0,0],color:wood[i],bevel:.01});
  const lamps:Point[]=[];
  for(const side of [-1,1]){
    const x=side<0?-3.61:3.48, y=3.0, z=2.31;
    g.at(x,y,z,0,()=>{
      const [dx,dy,dz]=wallLantern(g,0xffc88f,.84);
      lamps.push([x+dx,y+dy,z+dz]);
    });
  }
  g.cylUp(.020,.020,.17,6,{...iron,at:[-1.20,3.18,3.62]});
  return lamps;
}
