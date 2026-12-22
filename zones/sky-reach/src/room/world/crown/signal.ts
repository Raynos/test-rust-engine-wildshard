import type { MeshBuilder } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import type { Island } from '../island.ts';
import type { Kit } from '../kit.ts';
import { P, PI, SIDES, V, beam, bell, hemp, panel, redwood } from '../kitewick/craft.ts';
import { lodestar } from '../rootvault/stonework.ts';
import { brass, clear, coal, edge, gilt, iron, ivory, patina, sea, slate, sun } from './palette.ts';

type Route = 'wake' | 'gale' | 'road';

/** Two pennants, a right and left hand. A stitched double chevron runs
 * through the entire folded sheet, even as it streams down the launch. */
function braid(b:MeshBuilder,side:number,color:number):void {
  const n=12;
  const at=(u:number,t:number)=>{
    const w=u-0.5;
    const fold=Math.sin(4*PI*t+w*1.18)*t;
    const notch=0.166*(1-Math.abs(w)*2)*Math.min(1,t*8);
    return V(-side*(0.768+w*0.756*(1-0.41*t)+0.147*fold),5.574-2.67*t+notch,
      0.326*fold+1.046*t*t+0.117*Math.sin(PI*2*u)*t);
  };
  for(let i=0;i<n;i++) {
    const t=i/n, d=(i+1)/n;
    for(let j=0;j<6;j++) {
      const u=j/6, v=(j+1)/6;
      panel(b,at(u,t),at(u,d),at(v,d),at(v,t),
        i===0||i===11?P.sail:i===7||i===9?P.ivory:j===0||j===5?P.gold:color,
        0.244*t*t,0.244*d*d);
    }
  }
}

/** The heavy stone gate uses the same bearings as the timber road posts.
 * The Wake diverges above the cliff, so its two hanging bells are warm. */
export function galePosts(k:Kit,route:Route,island:Island):void {
  const storm=route==='gale',burning=route==='wake';
  const w=storm?5.2:3, scale=storm?1.282:1;
  const b=k.b,c=k.cloth;
  for(const s of SIDES){
    const x=s*w;
    const foot=k.world(x,0,0);
    const top=island.topY(foot.x,foot.z);
    const rise=top===null ? 0 : top-foot.y;
    // Pin an outboard socket to the rock beneath the lip. The braces
    // remain below the path, including at the shallow Gale launch.
    if (top===null) {
      b.box(1.143,0.532,1.193,coal,x,-0.364,0);
      b.box(1.296,0.136,1.346,brass,x,-0.142,0);
      const inward=V(island.def.x-foot.x,0,island.def.z-foot.z).normalize();
      const along=k.world(1,0,0).sub(k.world(0,0,0));
      const across=k.world(0,0,1).sub(k.world(0,0,0));
      const rx=inward.dot(along)*6.041,rz=inward.dot(across)*6.041;
      for(const side of SIDES) {
        const start=V(x,-0.489,side*0.401);
        b.beam(start,V(x+rx,-0.868,rz+side*0.871),0.283,iron);
        b.beam(start,V(x+rx,-3.72,rz+side*0.871),0.244,patina);
      }
    }
    b.push().translate(x,rise,0).scale(scale);
    c.push().translate(x,rise,0).scale(scale);
    if(storm) {
      b.cyl(0.372,0.536,0.976,8,coal,0,-0.679,0);
      b.cyl(0.189,0.322,5.44,8,slate,0,0.181,0);
      b.cyl(0.296,0.397,0.28,8,patina,0,0.229,0);
      b.cyl(0.201,0.238,0.483,8,ivory,0,4.171,0);
      b.box(0.101,3.279,0.463,clear,0,2.814,0);
      b.box(0.059,3.113,0.58,brass,0,2.756,0);
      k.solid(x,3,0,0.4,3.4,0.4,'stone');
    } else {
      b.cyl(0.141,0.205,5.982,7,redwood,0,-0.391,0);
      b.cyl(0.203,0.249,0.587,7,iron,0,-0.083,0);
      if(!burning) k.solid(x,2.5,0,0.2,3,0.2);
    }
    const r=storm?0.274:0.192;
    b.cyl(r*1.18,r*1.24,0.124,8,gilt,0,0.461,0);
    b.cyl(r*0.831,r*1.231,0.367,8,patina,0,0.547,0);
    b.pole(V(-s*1.26,5.581,0),V(s*0.973,5.581,0),0.087,7,storm?sea:beam);
    b.pole(V(0,4.684,0),V(s*0.893,5.581,0),0.087,6,storm?iron:beam);
    b.pole(V(0,5.691,0),V(0,6.732,0),0.074,7,edge);
    b.torus(0.462,0.059,5,16,brass,0,6.157,0);
    b.blob(0.212,0.328,0.212,0,burning?sun:clear,0,6.147,0);
    b.blob(0.133,0.169,0.133,0,gilt,0,6.682,0);
    b.pole(V(s*0.769,5.562,0),V(s*0.769,5.107,0),0.032,5,hemp);
    braid(c,s,burning?P.red:storm?0x316473:0x358c94);
    const mid=detail(b,'throughMid');
    b.pole(V(-s*1.13,5.574,0),V(0,6.692,0),0.018,5,hemp);
    b.pole(V(s*0.924,5.574,0),V(0,6.692,0),0.018,5,hemp);
    b.cyl(0.261,0.233,0.461,8,brass,0,5.222,0);
    b.push().translate(0,5.435,-0.28).rotateY(PI);
    lodestar(b,0.359,burning?sun:clear);
    b.pop();
    b.pole(V(0,5.241,0),V(s*0.311,5.329,0),0.046,5,gilt);
    b.pole(V(s*0.31,5.293,0),V(s*0.31,4.871,0),0.017,5,hemp);
    bell(b,s*0.311,4.651,0,0.306);
    mid();
    b.pop(); c.pop();
    k.lantern(x+s*0.769*scale,rise+4.912*scale,0,scale*1.194,burning?0xffda72:0x8fece9);
  }
}
