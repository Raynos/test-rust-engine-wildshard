import type { Group, Vector3 } from 'three';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import type { Kit } from '../kit.ts';
import type { Zone } from '../zone.ts';
import { detail } from '../artDistance.ts';
import { PI, SIDES, TAU, V, ease } from '../kitewick/craft.ts';
import { band } from '../rootvault/mosaic.ts';
import { chime } from '../rootvault/chimes.ts';
import { lodestar } from '../rootvault/stonework.ts';
import { brass, chalk, clear, coal, edge, gilt, iron, ivory, patina, sea, sky, slate, sun } from './palette.ts';
import type { black } from './palette.ts';

const pivot = 8.837;
const colors = [0x8af4ff,0xbaec81,0xffb060];
const rack = (i: number) => V((i-1)*0.822, i===1 ? 2.891 : 2.643, i===1 ? 1.481 : 1.293);

/** Raised quatrefoil on a bowed piece of bronze. */
function foil(b:MeshBuilder, width:number, paint:Paint):void {
  const a = V(0,0.421*width,0.002), c = V(-0.263*width,0,0.018);
  const d = V(0,-0.54*width,0.046), e = V(0.273*width,0,0.018);
  const p = V(0,0,0.128*width);
  b.tri(c,p,a,paint);
  b.tri(a,p,e,gilt);
  b.tri(p,c,d,brass);
  b.tri(p,d,e,paint);
}

/** Origin on the real trunnion at the top of the bell, clear of the
 * roof beams. Two walls join at the lip so the interior reads on foot. */
function bell(b:MeshBuilder):void {
  b.pole(V(-0.672,0,0),V(0.672,0,0),0.331,12,edge);
  for (const s of SIDES) {
    b.beam(V(s*0.413,0,0),V(s*0.693,-0.732,0),0.273,iron);
    b.push().translate(s*0.416,0,0).rotateZ(PI/2);
    b.ring(0.341,0.059,6,12,gilt);
    b.pop();
  }
  b.cyl(0.738,0.896,0.249,16,patina,0,-0.764,0);
  b.lathe([[0,-1.097],[0.776,-1.161],[0.985,-1.677],[1.057,-2.474],[1.313,-3.361],
    [1.736,-4.141],[1.788,-4.511],[2.018,-4.582],[2.09,-4.481],[2.078,-4.314],
    [1.972,-4.241],[1.851,-4.212],[1.557,-3.549],[1.347,-2.697],[1.246,-1.761],
    [1.191,-1.331],[0.971,-0.903],[0.724,-0.732],[0.11,-0.692],[0,-0.692]],28,brass);
  b.lathe([[2.013,-4.496],[2.151,-4.457],[2.101,-4.319],[1.921,-4.162],
    [1.869,-4.051],[1.862,-3.994],[1.739,-3.955]],28,iron);
  b.ring(2.009,0.081,6,28,gilt,0,-4.55,0);
  b.ring(2.116,0.039,5,28,sky,0,-4.382,0);
  b.ring(1.873,0.049,5,28,gilt,0,-3.988,0);
  b.ring(1.411,0.051,5,28,iron,0,-2.889,0);
  b.ring(1.307,0.049,5,28,gilt,0,-1.796,0);
  b.ring(1.276,0.117,5,28,patina,0,-1.419,0);
  b.ring(1.219,0.059,5,28,gilt,0,-1.241,0);
  const mid = detail(b,'throughMid');
  for (let i=0;i<12;i++) {
    b.push().rotateY(i*PI/6);
    b.beam(V(0,-0.674,0.723),V(0,-0.999,1.064),0.093,gilt);
    b.beam(V(0,-0.998,1.061),V(0,-1.371,1.249),0.093,gilt);
    b.blob(0.111,0.116,0.138,0,gilt,0,-1.423,1.36);
    if (i%3===0) {
      b.push().translate(0,-2.322,1.347).rotateX(-0.132);
      lodestar(b,0.663,clear);
      b.pop();
    } else {
      b.push().translate(0,-2.323,1.317).rotateX(-0.117);
      foil(b,0.912,sea);
      b.pop();
    }
    b.quad(V(-0.214,-3.966,1.818),V(0,-3.067,1.441),V(0.214,-3.966,1.818),V(0,-3.999,1.877),patina,true);
    b.push().translate(0,-3.707,1.706).rotateX(-0.412);
    foil(b,0.573,ivory);
    b.pop().pop();
  }
  mid();
  const close = detail(b,'near');
  for (let i=0;i<36;i++) {
    b.push().rotateY(i*PI/18);
    b.beam(V(0,-4.306,2.119),V(0,-4.134,1.934),0.047,gilt);
    b.blob(0.048,0.052,0.072,0,gilt,0,-4.098,1.936);
    if(i%3===0)b.beam(V(0,-2.56,1.082),V(0,-4.294,1.743),0.056,edge);
    b.pop();
  }
  b.ring(1.721,0.051,5,28,patina,0,-4.215,0);
  b.ring(1.756,0.043,5,28,gilt,0,-4.409,0);
  close();
}

function tongue(b:MeshBuilder):void {
  b.cyl(0.137,0.098,2.932,8,iron,0,-2.931,0);
  for (const y of [-0.799,-1.123,-2.514]) b.ring(0.167,0.049,4,10,gilt,0,y,0);
  b.lathe([[0,-3.719],[0.274,-3.608],[0.386,-3.267],[0.326,-2.842],[0.167,-2.667],[0,-2.661]],10,clear);
  for (const y of [-3.404,-3.237]) b.ring(0.389,0.052,6,10,brass,0,y,0);
  b.cyl(0.291,0.121,0.174,8,edge,0,-3.751,0);
}

/** The altar fills the existing solid under the bell. The upper face
 * slopes away from the front so the three hanging notes show against it. */
function altar(b:MeshBuilder):void {
  b.cyl(1.781,1.939,0.174,12,iron,0,1.291,0);
  b.cyl(1.686,1.841,0.097,12,brass,0,1.461,0);
  b.cyl(1.314,1.598,0.283,12,sea,0,1.542,0);
  b.cyl(1.061,1.376,1.343,12,coal,0,1.814,0);
  b.cyl(1.373,1.111,0.283,12,patina,0,3.141,0);
  b.cyl(1.271,1.438,0.109,12,gilt,0,3.421,0);
  b.cyl(0.953,1.252,0.076,12,iron,0,3.526,0);
  b.ring(0.761,0.057,5,16,sky,0,3.611,0);
  for(let i=0;i<3;i++) {
    const at=rack(i);
    const y = at.y + 0.531;
    b.pole(V(at.x,3.258,0.496),V(at.x,y,at.z),0.071,7,brass);
    b.cyl(0.096,0.148,0.137,8,gilt,at.x,y-0.089,at.z);
    b.torus(0.106,0.025,5,9,iron,at.x,y-0.123,at.z);
    b.pole(V(at.x,1.734,at.z-0.471),V(at.x,1.981,at.z),0.069,6,edge);
    b.cyl(0.218,0.099,0.116,10,gilt,at.x,1.901,at.z);
    b.cyl(0.194,0.203,0.032,10,patina,at.x,2.011,at.z);
    b.ring(0.111,0.027,4,9,ivory,at.x,2.04,at.z);
  }
  const close=detail(b,'near');
  for (let j=0;j<12;j++) {
    b.push().rotateY(PI*j/6);
    b.beam(V(0,1.705,1.486),V(0,3.216,1.031),0.121,brass);
    b.push().translate(0,1.641,1.534).rotateX(-0.548).rotateZ(PI/4);
    b.box(0.108,0.108,0.129,gilt);
    b.pop().pop();
  }
  close();
}

function dais(k:Kit):void {
  const b = k.b;
  // Keep the existing walkable stages, including the bevel into the arena.
  k.walkSurface='stone';
  k.walk.cyl(5.4,6,1,12,{color:0},0,-0.3,0).cyl(3.6,4,0.6,10,{color:0},0,0.7,0);
  b.cyl(5.469,5.973,0.918,24,slate,0,-0.301,0);
  b.cyl(5.394,5.491,0.093,24,iron,0,0.611,0);
  b.cyl(3.689,4.039,0.529,20,coal,0,0.703,0);
  b.cyl(3.597,3.731,0.071,20,chalk,0,1.229,0);
  b.ring(3.762,0.087,4,20,brass,0,1.124,0);
  const mid=detail(b,'throughMid');
  band(b,5.164,0.117,0.709,48,gilt);
  band(b,4.191,0.061,0.71,48,edge);
  band(b,2.319,0.217,1.307,36,patina);
  for(let j=0;j<20;j++) {
    b.push().rotateY(TAU*j/20);
    b.push().translate(0,0.962,3.828).rotateX(-0.509);
    b.box(0.093,0.487,0.093,j%2?brass:iron);
    b.pop();
    b.push().translate(0,1.311,2.317).rotateY(PI/4);
    b.box(0.111,0.018,0.111,gilt);
    b.pop().pop();
  }
  for(let j=0;j<24;j++) {
    b.push().rotateY(TAU*j/24);
    b.box(0.053,0.02,0.941,edge,0,0.714,4.639);
    b.push().translate(0,0.327,5.712).rotateX(-0.534);
    b.box(0.791,0.209,0.146,patina);
    b.box(0.619,0.052,0.161,ivory);
    b.pop().pop();
  }
  mid();
  altar(b);
  k.solid(0,2.2,0,1.6,1.6,1.6,'stone');
  k.light(0,4.931,0,5,0x80e4df);
}

/** A rib rises from one of four mortised sockets. The leading pair
 * stop at the belfry axle. The pair at the rear carry the diverted chain. */
function cage(b:MeshBuilder):void {
  for (const s of SIDES) {
    const x=s*3.068;
    b.cyl(0.573,0.719,0.612,8,coal,x,1.257,0);
    b.cyl(0.471,0.573,0.229,8,brass,x,1.863,0);
    b.pole(V(x,2.047,0),V(s*3.367,6.886,0),0.346,8,patina,0.289);
    b.pole(V(s*3.367,6.886,0),V(s*3.091,pivot,0),0.289,8,sea,0.421);
    b.pole(V(x,1.813,0.332),V(s*3.367,6.901,0.271),0.053,6,brass);
    b.pole(V(s*3.367,6.901,0.271),V(s*3.091,pivot,0.369),0.053,6,gilt);
    b.pole(V(s*3.071,pivot,0),V(s*1.916,10.131,0),0.429,8,sea,0.327);
    b.pole(V(s*1.916,10.131,0),V(0,10.682,0),0.327,8,patina,0.276);
    for (const y of [2.429,6.844,7.148]) b.cyl(0.419,0.461,0.149,8,brass,y<3?x:s*3.36,y,0);
    b.push().translate(s*3.107,pivot,0);
    b.pole(V(0,0,-0.51),V(0,0,0.494),0.754,12,iron,0.732);
    b.torus(0.716,0.093,6,16,brass,0,0,0.52);
    b.translate(0,0,0.574);
    lodestar(b,0.747,sun);
    b.pop();
  }
  b.pole(V(-3.419,pivot,0),V(3.419,pivot,0),0.221,10,iron);
  b.ring(3.192,0.139,5,32,brass,0,pivot+0.073,0);
  b.ring(3.212,0.182,6,32,patina,0,pivot-0.213,0);
  for(let i=0;i<4;i++) {
    const a=(i/3-0.5)*1.943;
    b.push().rotateY(a);
    b.cyl(0.361,0.593,0.293,8,brass,0,1.234,-3.104);
    b.pole(V(0,1.429,-3.104),V(0,5.571,-3.714),0.299,8,iron,0.172);
    b.pole(V(0,5.571,-3.714),V(0,pivot,-3.209),0.172,8,edge,0.224);
    b.pole(V(0,pivot,-3.209),V(0,pivot+1.272,-1.941),0.212,7,patina,0.188);
    b.pole(V(0,pivot+1.272,-1.941),V(0,10.685,0),0.188,7,brass,0.091);
    b.blob(0.374,0.539,0.336,0,gilt,0,5.571,-3.714);
    b.pop();
  }
  b.torus(0.443,0.162,6,14,brass,0,8.981,-3.211);
  b.pole(V(0,8.981,-3.211),V(0,10.674,0),0.201,8,iron,0.118);
  b.cyl(0.852,1.082,0.418,12,brass,0,10.552,0);
  b.cyl(0.741,0.902,0.231,12,iron,0,10.953,0);
  b.blob(0.731,1.201,0.731,0,sky,0,11.659,0);
}

function vane(b:MeshBuilder):void {
  const profile=[[0,0.089,0.198],[0.432,0.183,0.476],[1.477,0.411,0.733],[2.316,0.817,0.408],[3.241,1.469,0.027]];
  for (let i=0;i<profile.length-1;i++) {
    const [y,r,w] = profile[i], [ny,nr,nw] = profile[i+1];
    const a=V(0,y,r+0.187), d=V(0,ny,nr+0.187);
    for(const s of SIDES) {
      const c=V(s*w,y,r),e=V(s*nw,ny,nr);
      b.quad(a,c,e,d,s<0?patina:sea,true);
      b.pole(c,e,0.047,5,gilt);
    }
    b.pole(a,d,0.038,5,brass);
  }
  b.pole(V(0,1.635,0.722),V(0,1.607,0.971),0.161,8,brass,0.249);
  b.push().translate(0,1.606,0.959).rotateX(0.117);
  lodestar(b,0.439,sun);
  b.pop();
}

/** Three arrivals load the seats in turn. On Continue the rack, bell and
 * six vents skip the introduction and settle directly at their saved state. */
export function windheart(z:Zone,k:Kit,at:Vector3):void {
  dais(k);
  cage(k.b);
  const bronze = z.piece(({b})=>bell(b));
  bronze.name='Windheart • bell';
  bronze.position.copy(at);
  bronze.position.y+=pivot;
  const clapper = z.piece(({b})=>tongue(b));
  clapper.name='Windheart • clapper';
  bronze.add(clapper);
  clapper.position.y=-1.249;
  const notes=colors.map((color,i) => {
    const note=z.piece(k=>chime(k,color),false);
    note.name='Windheart • '+['Depths','Tides','Gales'][i];
    note.visible=false;
    return {note,spot:rack(i).add(at)};
  });
  const vanes:Group[]=[];
  for(let i=0;i<6;i++) {
    const a=(i+0.5)*TAU/6;
    const leaf=z.piece(({b})=>vane(b));
    leaf.name='Windheart • petal '+(i+1);
    leaf.position.copy(at).add(V(0.789*Math.sin(a),10.864,0.789*Math.cos(a)));
    leaf.rotation.order='YXZ';
    leaf.rotation.y=a;
    vanes.push(leaf);
  }
  let previous:object|undefined;
  let strike=0, opening=0;
  z.ticks.push((dt,{player,rpg})=>{
    const fresh=previous!==rpg.core.state;
    if(!fresh && player.pos.distanceToSquared(at)>180**2) return;
    previous=rpg.core.state;
    const stage=rpg.crownCheckpoint;
    const set=rpg.flag('chimes_set') || stage.phase==='cleared';
    strike=set ? fresh ? 14 : Math.min(14,strike+dt) : 0;
    const freed=stage.phase==='final'||stage.phase==='cleared';
    opening=freed ? fresh ? 1 : Math.min(1,opening+dt*0.764) : 0;
    const ringing=Math.max(0,strike-0.579);
    bronze.rotation.x=0.278*Math.sin(2.684*ringing)*Math.exp(-0.461*ringing);
    clapper.rotation.x=-0.385*Math.sin(4.126*ringing)*Math.exp(-0.397*ringing);
    notes.forEach(({note,spot},i)=>{
      const t=ease(i*0.161,i*0.161+0.337,strike);
      note.visible=t>0;
      if(note.visible){
        note.position.copy(spot);
        note.position.z+=0.513*(1-t);
        note.position.y+=0.338*Math.sin(PI*t);
        note.rotation.z=0.139*Math.sin(ringing*4.171+i)*Math.exp(-0.429*ringing);
        note.scale.setScalar(0.548*t);
      }
    });
    vanes.forEach((v,i)=>v.rotation.x=-0.158+0.977*ease(i*0.071,0.626+i*0.071,opening));
  });
}
