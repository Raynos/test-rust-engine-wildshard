import type { Geo } from '../gfx/geo.ts';
import { T } from '../gfx/textures.ts';

type Point = [number,number,number];
const iron={color:0x555f59,layer:T.METAL,uvScale:.74,col:false};
const lip={...iron,color:0x8a8d7b};
const wood={color:0x8a7257,layer:T.TIMBER,uvScale:.68,col:false};
const zinc={color:0x839088,layer:T.PLATE,uvScale:.59,col:true};
const curb=23.48, eave=21.00, lightWidth=4.62, edge=7.56;
const seamColors=[0x88968a,0x7e8e84,0x91998b,0x849389,0x89988d];

/** Each bay admits light from the steep north face. The opposite pitch,
 * side aisles and valley discharge to the two outside gutters. */
function northlight(g: Geo, z: number, bay: number, crest: number, index: number) {
  const end=z+bay, peak=z+.72, panes=8, panel=lightWidth*2/panes;
  for(let i=0;i<panes;i++){
    const x=-lightWidth+(i+.5)*panel;
    g.beam([x,crest,peak],[x,curb,end],panel+.014,.14,{...zinc,color:seamColors[(index*3+i)%5]});
    // Tilted upper ventilators stand off the running lights on two outriggers.
    const vent=i===1||i===6;
    const at=(t:number):Point=>[x,curb+(crest-curb)*t,z+.72*t];
    g.beam(at(.024),at(.48),panel-.075,.052,{...iron,layer:T.FLAT,
      color:i%3===0?0x788881:0x73847e,emit:-.48,col:true});
    if(vent){
      const cap=at(.96),toe=at(.64);
      g.beam([x,toe[1],toe[2]-.38],cap,panel-.08,.076,{...iron,layer:T.FLAT,color:0x93a096,col:true});
      for(const dx of [-.40,.40])g.beam([x+dx,toe[1],toe[2]],[x+dx,toe[1],toe[2]-.38],.045,.045,lip);
    }else{
      g.beam(at(.51),at(.96),panel-.077,.052,{...iron,layer:T.FLAT,color:i%2?0x86938a:0x8e998f,emit:-.36,col:true});
    }
  }
  for(let i=0;i<=panes;i++){
    const x=i*panel-lightWidth;
    g.beam([x,curb,z-.014],[x,crest+.019,peak],.084,.119,iron);
    g.beam([x,crest+.099,peak],[x,curb+.087,end],.054,.095,lip);
  }
  for(const t of [0,.49,1])
    g.box(2*lightWidth+.22,.102,.13,{...iron,at:[0,curb+t*(crest-curb),z+t*.72]});
  g.box(2*lightWidth+.37,.155,.31,{...lip,at:[0,crest+.10,peak],bevel:.029});
  for(const s of [-1,1]){
    const x=s*lightWidth;
    const a:Point=[x,curb,z],b:Point=[x,crest,peak],d:Point=[x,curb,end];
    g.beam(a,b,.18,.19,iron);g.beam(b,d,.20,.21,iron);g.beam(a,d,.19,.19,iron);
    // A shallow upstand and subdivided opening in the triangular end.
    g.box(.14,.38,bay-.3,{...zinc,at:[x,curb+.18,z+bay*.49]});
    for(const t of [.16,.48,.78]){
      const footZ=peak+(end-peak)*t,top=crest+(curb-crest)*t;
      g.beam([x,curb+.16,footZ],[x,top-.075,footZ],.094,.12,iron);
    }
    g.beam([x,curb+.24,z+bay*.47],[x,crest-.10,peak],.10,.10,lip);
    // Lead capping folded round the flying rafter.
    g.beam([x+s*.03,crest+.04,peak],[x+s*.03,curb+.04,end],.25,.11,lip);
  }
  // Two queen-post trusses sit directly on the exposed pier heads.
  for(const s of [-1,1]){
    g.beam([s*6.82,eave-.17,z],[s*lightWidth,curb-.14,z],.27,.26,iron);
    g.beam([s*6.82,eave-.17,z],[s*3.07,eave-.17,z],.17,.22,iron);
    g.beam([s*3.07,eave-.17,z],[s*lightWidth,curb-.14,z],.14,.18,iron);
    g.beam([s*3.07,eave-.17,z],[s*3.07,curb-.14,z],.10,.13,iron);
    g.box(.83,.32,.82,{...iron,at:[s*6.82,eave-.035,z],col:true});
  }
  g.beam([-lightWidth,curb-.12,z],[lightWidth,curb-.12,z],.27,.25,iron);
  g.beam([-3.07,eave-.17,z],[3.07,eave-.17,z],.14,.16,iron);
  g.beam([0,eave-.17,z],[0,curb-.12,z],.09,.11,lip);
}

function edgeDrain(g: Geo, side: number, back: number, front: number) {
  const x=side*edge,z=(back+front)/2;
  g.box(.32,.22,front-back+.7,{...iron,at:[x,eave-.105,z],bevel:.03});
  g.box(.075,.10,front-back+.74,{...lip,at:[x+side*.15,eave+.032,z]});
  // Gutter brackets wrap the eaves and land on the wall plate.
  for(let i=0;i<=8;i++){
    const station=back+(front-back)*i/8;
    g.beam([side*6.96,eave-.37,station],[x,eave-.21,station],.10,.10,iron);
  }
  const zz=front-.20,wall=side*7.39;
  const pipe:Point[]=[[x,eave-.12,zz],[x,eave-.65,zz],[wall,eave-1.02,zz],
    [wall,1.00,zz],[wall+side*.28,.72,zz],[wall+side*.43,.61,zz]];
  g.tube(pipe,.095,9,{...iron,curve:false,div:5});
  for(const h of [1.27,5.00,8.80,12.74,17.1]){
    g.box(.33,.13,.17,{...iron,at:[side*7.24,h,zz]});
    g.cyl(.128,.128,.13,12,{...lip,at:[wall,h,zz]});
  }
}

export function wagonRoof(g: Geo, back: number, front: number, bay: number) {
  const length=front-back,mid=(front+back)/2;
  for(const side of [-1,1]){
    for(let i=0;i<10;i++){
      const z=back+(i+.5)*length/10;
      g.beam([side*lightWidth,curb,z],[side*edge,eave,z],length/10+.016,.15,
        {...zinc,color:seamColors[(i+2)%5]});
      const seam=z-length/20;
      g.beam([side*lightWidth,curb+.088,seam],[side*edge,eave+.088,seam],.054,.093,lip);
    }
    g.box(.26,.35,length+.28,{...wood,at:[side*lightWidth,curb-.13,mid],col:true});
    g.box(.75,.33,length+.77,{color:0xb5b199,layer:T.FREESTONE,uvScale:.77,
      at:[side*6.86,eave-.25,mid],col:true});
    edgeDrain(g,side,back,front);
  }
  northlight(g,back,bay,27.17,0);
  northlight(g,back+bay,bay,28.26,1);
  // The southern valley ends in the open machinery well. Glazing bars span
  // the face here; the main tie crosses the track well above the crane rail.
  for(const z of [back,front]){
    g.box(2*lightWidth+.23,.17,.26,{...iron,at:[0,curb,z],col:true});
    g.box(13.7,.20,.23,{...iron,at:[0,eave-.15,z],col:true});
    for(const s of [-1,1]){
      g.beam([s*edge,eave,z],[s*lightWidth,curb,z],.18,.20,iron);
      g.beam([s*5.31,eave-.10,z],[s*4.61,curb-.12,z],.11,.11,iron);
    }
    for(const x of [-4.62,-3.08,-1.54,0,1.54,3.08,4.62])
      g.box(.093,curb-eave,.14,{...iron,at:[x,(curb+eave)/2,z]});
    g.box(2*lightWidth,.095,.12,{...lip,at:[0,22.15,z]});
  }
}
