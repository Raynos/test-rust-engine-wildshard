import type { Geo } from '../gfx/geo.ts';
import { T } from '../gfx/textures.ts';
import { Raw } from './props.ts';

const stone = { color: 0xc5b79d, layer: T.FREESTONE, uvScale: .54 };
const iron = { color: 0x4b4943, layer: T.METAL };
const brass = { color: 0xaa8856, layer: T.METAL };
const ashlar = [0xbab09a, 0xaca493, 0xb1a691, 0xc2b49e, 0xb9aa92];

/** Cut drums with recessed beds. The outer surface follows the Warden's original cover cylinder. */
export function examinerColumn(g: Geo, index: number) {
  const courses = 12, start = .67, height = 12.44 / courses;
  for (let i=0; i<courses; i++) {
    const y = start + i*height, base = 1.2 - .3*y/14, top = base - .3*height/14;
    g.lathe([[base-.022,0],[base,.032],[top,height-.04],[top-.024,height-.012]],16,
      {at:[0,y,0],rot:[0,(index%2)*Math.PI/16,0],color:ashlar[(i+index*2)%5],layer:T.FREESTONE,uvScale:.64});
  }
  g.colCyl(1.2,14,{at:[0,7,0]});
}

/** The balance on each hanging is embroidery on the same folds as the fabric. */
function examinationStandard(g: Geo) {
  const width = 2.22, length = 5.85, rod = .32;
  const surface = (u:number,v:number,offset=0):[number,number,number] => [
    u*width/2, -v*(length-.5*Math.abs(u)),
    rod+(.085+.048*v)*Math.sin(u*Math.PI*2.3+.2*v)+.10*Math.sin(v*Math.PI)+offset,
  ];
  const raw = new Raw(g);
  function patch(u0:number,v0:number,u1:number,v1:number,colour:number,offset=0) {
    raw.mat(colour,T.CANVAS);
    const point = (u:number,v:number) => {
      const [x,y,z] = surface(u,v,offset);
      const slope = (surface(u+.001,v,offset)[2]-z)/(.001*width/2);
      return raw.v(x,y,z,-slope,0,1,u*1.4,v*3.6);
    };
    raw.quad(point(u0,v1),point(u1,v1),point(u1,v0),point(u0,v0));
  }
  for(let i=0;i<24;i++) for(let j=0;j<18;j++) {
    const border=i===1||i===22||j===16;
    patch(-1+i/12,j/18,-1+(i+1)/12,(j+1)/18,border?0xb49a65:0x783327);
  }
  const braid = 0xc2a16a;
  function stitch(u0:number,v0:number,u1:number,v1:number,half:number) {
    const n=18;
    for(let i=0;i<n;i++){
      const t=(i+.5)/n, u=u0+(u1-u0)*t, v=v0+(v1-v0)*t;
      patch(u-half,v-.009,u+half,v+.009,braid,.009);
    }
  }
  stitch(0,.24,0,.58,.022);
  stitch(-.48,.35,.48,.35,.036);
  for(const side of [-1,1]){
    stitch(side*.31,.35,side*.54,.49,.027);
    stitch(side*.31,.35,side*.16,.49,.027);
    stitch(side*.16,.49,side*.54,.49,.029);
    stitch(side*.16,.49,side*.34,.53,.027);
    stitch(side*.54,.49,side*.34,.53,.027);
    stitch(0,.59,side*.23,.64,.034);
  }
  // The rod passes through leather loops and is held in brackets at the masonry face.
  g.cyl(.058,.058,width+.58,12,{at:[0,.07,rod],rot:[0,0,Math.PI/2],...brass});
  for(const x of [-1.26,1.26]){
    g.box(.17,.44,.10,{at:[x,-.07,.045],...iron});
    g.beam([x,-.20,.06],[x,.07,rod],.08,.07,iron);
    g.torus(.072,.023,6,12,{at:[x,.07,rod],rot:[0,Math.PI/2,0],...iron});
  }
  for(const x of [-.91,-.45,0,.45,.91]){
    g.box(.115,.19,.06,{at:[x,.005,rod],color:0x6d4b36,layer:T.CANVAS});
  }
}

/** Lantern gallery above the exam doors. Local +Z faces into the fighting room. */
export function examinersLoft(g: Geo) {
  for(const side of [-1,1]){
    const x=side*5.15;
    // Solid stone corbels grow out of the jamb wall to the underside of the sill.
    g.extrude([[-.58,0],[.58,0],[.58,.88],[-.58,.88]],.58,{at:[x,6.42,.25],...stone});
    for(let i=0;i<3;i++) g.box(1.04+.12*i,.24,.60+.40*i,
      {at:[x,7.40+i*.22,.23+i*.20],...stone,bevel:.035});
  }
  g.box(12.6,.39,1.75,{at:[0,8.02,.68],...stone,bevel:.08});
  // Five bays project at the centre and return to the end corbels.
  for(let i=-2;i<=2;i++){
    const x=i*2.29, depth=1.31-.17*Math.abs(i);
    g.at(x,8.22,depth,0,()=>{
      g.box(2.31,.76,.38,{at:[0,.38,0],color:0x645744,layer:T.TIMBER,bevel:.035});
      g.box(2.08,1.66,.09,{at:[0,1.62,-.12],color:0x44372a,layer:T.METAL});
      for(let ix=0;ix<4;ix++)for(let iy=0;iy<3;iy++) {
        const shade=[0xdca065,0xe3b77c,0xba8e62,0xe6bf82][(ix+iy*3+i+2)%4];
        g.box(.475,.465,.043,{at:[(ix-1.5)*.50,.99+iy*.50,-.055],color:shade,emit:.83+.10*iy});
      }
      for(const j of [-.5,0,.5])g.box(.048,1.63,.10,{at:[j,1.62,.04],...iron});
      for(const y of [1.24,1.74])g.box(2.02,.046,.10,{at:[0,y,.04],...iron});
      for(const sx of [-1,1]) {
        g.box(.16,2.85,.29,{at:[sx*1.07,1.38,.085],color:0x766347,layer:T.TIMBER,bevel:.018});
        g.beam([sx*1.05,.13,.21],[sx*.38,.63,.21],.095,.065,iron);
      }
      g.box(2.29,.17,.45,{at:[0,.73,.08],...stone,bevel:.03});
      g.box(2.35,.24,.47,{at:[0,2.53,.06],color:0x725c43,layer:T.TIMBER,bevel:.025});
      g.box(2.36,.16,depth+.74,{at:[0,2.82,-depth/2+.16],rot:[.095,0,0],color:0x67685e,layer:T.ROOF});
    });
  }
  for(const x of [-7.32,7.32]){
    g.at(x,9.78,.12,0,()=>examinationStandard(g));
  }
}
