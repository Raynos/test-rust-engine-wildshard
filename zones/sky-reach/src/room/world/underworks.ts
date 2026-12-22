/** The wood under an inhabited ledge carries the local livelihood. A truss at
 * the wharf, a winch at the trees and wind instruments below the Heights.
 * The collar joints use the actual two ends of a break in the cliff. */
import { LatheGeometry, Vector2 } from 'three';
import type { Vector3 } from 'three';
import { KIND } from '../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../util/meshBuilder.ts';
import { Rng } from '../util/rng.ts';
import { clamp } from '../util/noise.ts';
import type { Island } from './island.ts';
import { detail } from './artDistance.ts';
import { stem, V } from './growth.ts';
import { cliffPoint } from './scarps.ts';
import { cliffMinerals } from './cliffMinerals.ts';
import { cliffHarbour } from './cliffHarbour.ts';
import { cliffGarden } from './cliffGarden.ts';
import { brass, beam, redwood, P, SIDES, TAU, panel } from './kitewick/craft.ts';

type P3=Vector3;
const iron:Paint={color:[0x433145,0x846861],kind:KIND.metal};
const lamp:Paint={color:[0xff791e,0xffda85],kind:KIND.glow,emissive:3.8,sss:.29};
const steel:Paint={color:[0x1e3842,0x447275],kind:KIND.metal};
const tooth:Paint={color:[0x66515a,0xd4af76],kind:KIND.rock,ao:[.5,.98]};
const vane:Paint={color:[0x9a3934,0xc64b3b],grain:true};
const beige:Paint={color:0xffca79,grain:true};
const timbered=new Set(['kitewick','westgate','millstone','sunken_belfry','fisher_cove','lanternwood',
  'eastmarch','driftwood','smugglers_hollow','kite_camp','heights_dock','southgate','anchorhold','northgate']);
const hues:Record<string,number>={
  shrine_gale:0x47bdbf,shrine_ember:0xea492f,shrine_echo:0xc888df,
  heights_dock:P.ivory,highmeadow:0xf39833,anchorhold:P.amber,sunken_belfry:P.gold,
};

/** Woven streamers split at the end, each strip tacking with the wind.
 * The fabric has two outward faces so the colour is present from below. */
function tassel(b:MeshBuilder,at:P3,width:number,length:number,color:number){
  function edge(t:number,i:number) {
    const w=width*(.5-.28*t);
    return V(at.x+w*i+length*(.27*t*t+.1*Math.sin(t*4.7)*t),at.y-t*length,
      at.z+length*(.26*t*t+.043*Math.sin(t*7))+i*w*t*.54);
  }
  // A short streamer only needs the three panels of its pattern.
  const steps=length<2.82?3:7;
  for(let i=0;i<steps;i++) {
    const t=i/steps,u=(i+1)/steps;
    const heel=edge(t,-1),tip=edge(u,-1),a=edge(u,1),c=edge(t,1);
    const dye=i===1||i===steps-2?P.ivory:color;
    panel(b,heel,tip,a,c,dye,t*.99,u*.99);
    panel(b,c,a,tip,heel,dye,t*.99,u*.99);
  }
}

// A few hundred signals share these four sets of rings. Only CPU
// geometry is reused, with paint and placement baked into each island.
const shell = (points: [number, number][], n = 6) =>
  new LatheGeometry(points.map(([x, y]) => new Vector2(x, y)), n);
const glass = shell([[.38,-.65],[.54,-.36],[.57,.23],[.435,.59]]);
const hood = shell([[.435,.59],[.71,.62],[.36,.90],[0,.90]]);
const finial = shell([[0,-.98],[.24,-.98],[.38,-.65]]);
const distant = shell([[0,-.98],[.55,-.37],[.55,.38],[0,.9]], 4);

function signal(b:MeshBuilder,p:P3,r:number){
  b.push().translate(p.x,p.y,p.z).scale(r);
  // One boundary at each seam. Keep the luminous shape at every
  // distance, with cage ribs and a separate cap on close passes.
  const close=detail(b,'throughMid');
  b.add(glass,lamp);
  b.add(hood,iron);
  b.add(finial,brass);
  close();
  const far=detail(b,'far');
  b.add(distant,lamp);
  far();
  const end=detail(b,'near');
  b.cyl(.66,.724,.074,6,brass,0,.616,0,true);
  // Follow alternate corners of the hexagon. The glass hides the back.
  for(let j=0;j<3;j++){
    b.push().rotateY(j*TAU/3);
    b.quad(V(-.044,.63,.62),V(-.044,-.37,.56),V(.044,-.37,.56),V(.044,.63,.62),iron);
    b.quad(V(-.044,-.37,.56),V(-.044,-.72,.31),V(.044,-.72,.31),V(.044,-.37,.56),iron);
    b.pop();
  }
  b.cyl(.13,.05,.63,4,vane,0,-1.55);
  end();
  b.pop();
}

function woodArc(b:MeshBuilder,isl:Island,r:Rng,s:number,length:number,scale:number,pigment:number) {
  const def=isl.def,w={...isl.flank,pos:isl.colliderVerts};
  const green=def.biome==='forest'||def.biome==='orchard';
  const low=def.tier==='low',town=def.id==='kitewick';
  const count=Math.max(2,Math.round(length/3.2));
  let prev:P3|undefined,last:P3|undefined;
  const line:P3[]=[];
  for(let j=0;j<=count;j++){
    const u=j/count;
    const v=s+length*u;
    const lip=cliffPoint(w,v,1.2);
    const base=cliffPoint(w,v,w.foot*.96+1.25);
    const normal=V(lip.x-def.x,0,lip.z-def.z).normalize();
    const across=V(-normal.z,0,normal.x);
    if(def.id==='kitewick'&&lip.x< -153&&lip.z<27&&lip.z> -18){prev=last=undefined;continue}
    const far=scale*(2.42+.73*Math.sin(u*Math.PI));
    const bracket=lip.clone().addScaledVector(normal,far);
    bracket.y-=scale*(1.4+.65*Math.sin(Math.PI*u));
    const heel=base.clone().addScaledVector(normal,scale*1.31);
    const stripe=bracket.clone().lerp(heel,.27);
    const pin=lip.clone().addScaledVector(normal,-.59);
    const peg=heel.clone().addScaledVector(normal,-2.55);
    b.beam(bracket,pin,.68*scale,redwood);
    b.beam(heel,peg,.61*scale,beam);
    b.beam(heel,bracket,.81*scale,beam,.7*scale);
    const ribs=detail(b,'throughMid');
    for(const t of SIDES) {
      const rib=t===1?redwood:beam;
      const lower=heel.clone().addScaledVector(across,t*.42*scale);
      const upper=bracket.clone().addScaledVector(across,t*.47*scale);
      b.beam(lower,upper,.19*scale,rib);
    }
    ribs();
    if(last&&prev){
      b.beam(heel,last,.42*scale,beam);
      b.beam(bracket,prev,.55*scale,redwood);
      b.beam(prev,heel,.33*scale,redwood);
      if(town||!green)b.beam(bracket,last,.21*scale,beam);
      const half=prev.clone().lerp(bracket,.5);
      const hook=half.clone().add(V(0,-scale*(low?3.6:2.2),0));
      if(!low&&j%2===0){
        b.beam(half,hook,.13*scale,iron);
        signal(b,hook,scale*.77);
      }
      const face=detail(b,'near');
      b.beam(half.clone().addScaledVector(normal,.18*scale),stripe,.122*scale,beige);
      b.beam(prev,bracket,.12*scale,brass,.63*scale);
      face();
    }
    b.push().translate(bracket.x,bracket.y,bracket.z).rotateY(Math.atan2(normal.x,normal.z));
    b.box(1.19*scale,1.18*scale,1.08*scale,iron);
    const stud=detail(b,'near');
    b.pole(V(0,0,.51*scale),V(0,0,.72*scale),.39*scale,5,brass);
    stud();
    b.pop();
    const chain=heel.clone().addScaledVector(normal,scale*.41);
    chain.y-=scale*(2.7+(low?4.1:2.52)*Math.sin(Math.PI*u));
    if(j===0||j===count||j%3===0){
      b.pole(heel,chain,.147*scale,5,iron);
      signal(b,chain,(low?1.36:1)*scale);
      line.push(chain.clone().add(V(0,scale*.92,0)));
      tassel(b,chain.clone().add(V(0,-scale*.96,0)),scale*.95,r.range(2.9,7.68)*scale,pigment);
    }
    const near=detail(b,'near');
    b.push().translate(heel.x,heel.y,heel.z).rotateY(Math.atan2(normal.x,normal.z));
    b.box(1.33*scale,.36*scale,1.09*scale,brass);
    b.box(1.18*scale,.77*scale,.96*scale,iron);
    b.pop();
    near();
    prev=bracket;last=heel;
  }
  for(let i=1;i<line.length;i++){
    const a=line[i-1],c=line[i];
    const points:P3[]=[];
    if(a.distanceTo(c)>39)continue;
    for(const k of [0,1,3,5,7,9]){
      const t=k/9;
      const p=a.clone().lerp(c,t);
      p.y-=4*t*(1-t)*scale*3.35;
      points.push(p);
    }
    stem(b,points,{r:.126*scale,end:.126*scale,colour:0xd0975a,sides:3});
    const extra=detail(b,'throughMid');
    for(let k=1;k<=4;k++){
      const p=points[k];
      tassel(b,p,scale*.58,scale*r.range(.92,2.11),k===2?P.ivory:pigment);
    }
    extra();
  }
}

/** The seat of the chime is on top. Its resonator hangs underneath. The
 * loose tongue, outer rim and hanging vanes read even against the sun. */
function resonance(b:MeshBuilder,isl:Island,tint:number) {
  const p=isl.colliderVerts;
  const w=isl.flank;
  let i=w.rings[w.rings.length-1]*3;
  for(let j=i;j<(w.rings[w.rings.length-1]+w.segments+1)*3;j+=3)if(p[j+1]<p[i+1])i=j;
  const x=p[i],y=p[i+1],z=p[i+2];
  const id=isl.def.id;
  const gale=id==='shrine_gale',ember=id==='shrine_ember',echo=id==='shrine_echo';
  const s=clamp(isl.def.r/26,.68,1.29);
  const color:Paint={color:[0x875233,tint],kind:KIND.metal};
  // Carry the weight back up into several separate shoulders of the rock.
  // Paired braces flare from the rim of the bell into masonry at each joint.
  const t={...w,pos:p};
  const c=isl.def;
  for(let j=0;j<7;j++){
    const at=cliffPoint(t,(j+.1)*w.segments/7,w.rings.length*(j%3===0?.56:.71));
    const n=V(at.x-c.x,0,at.z-c.z).normalize(),u=V(-n.z,0,n.x);
    const toe=V(x,y+.69*s,z).addScaledVector(n,3.85*s);
    const knee=toe.clone().lerp(at,.67).addScaledVector(n,2.59*s);
    b.beam(at.clone().addScaledVector(n,-1),knee,1.54*s,tooth);
    b.beam(knee,toe,1.26*s,steel);
    const home=knee.clone().addScaledVector(n,-3.25);
    b.beam(knee,home,.88*s,brass);
    for (const sign of SIDES){
      const off=u.clone().multiplyScalar(sign*.81*s);
      b.beam(knee.clone().add(off),toe.clone().add(off),.23*s,brass);
    }
    b.box(2.27*s,1.22*s,2.27*s,color,knee.x,knee.y,knee.z);
    b.box(2.07*s,.31*s,2.07*s,brass,knee.x,knee.y+.78*s,knee.z);
  }
  const bright:Paint={color:tint,kind:KIND.glow,emissive:2.1};
  b.push().translate(x,y,z).scale(s);
  const h=echo?7.4:ember?4.4:6.2;
  b.lathe([[0,-h],[2.1,-h],[2.43,-h*.68],[3.56,-1.32],[4.79,2.63],[3.3,4.3],[.04,5.8]],12,steel);
  b.cyl(4.36,4.73,1.14,12,iron,0,.9);
  b.cyl(4.56,4.56,.39,12,brass,0,1.48);
  b.lathe([[.001,-h-1.1],[1.9,-h-1.1],[3.64,-h-.38],[4.27,-h],[4.27,-h+.26],[3.64,-h+.61],[2.8,-h+1.25]],12,brass);
  b.cyl(2.96,3.02,.41,12,color,0,-h+1.38);
  b.cyl(2.65,2.71,.29,12,bright,0,-h+.74);
  b.pole(V(0,-h,0),V(0,-h-3.4,0),.44,8,iron);
  b.blob(1.24,1.43,1.24,1,bright,0,-h-3.54,0);
  const arms=echo?3:ember?8:5;
  for(let j=0;j<arms;j++){
    const a=j*TAU/arms;
    b.push().rotateY(a);
    const d=echo?7.44:ember?4.33:gale?5.63:6.46;
    const toe=V(gale?3.35:0,-h-(ember?j%2*3.6:1.15),d);
    const elbow=V(gale?2.54:0,-h*.41,d+.84);
    b.beam(V(0,4.23,3.31),elbow,.76,tooth,1.13);
    b.beam(elbow,toe,.81,color,1.12);
    b.beam(V(0,-h+.21,2.89),toe,.45,beam);
    b.box(1.05,.68,1.34,brass,toe.x,toe.y,toe.z);
    if(echo){
      b.torus(2.43,.36,6,16,brass,0,toe.y-2.45,toe.z);
      b.torus(1.95,.114,4,12,bright,0,toe.y-2.45,toe.z);
    }
    if(j%2===0)tassel(b,toe,1.33,gale?11:5.3+j*.47,tint);
    b.pop();
  }
  const middle=detail(b,'throughMid');
  for(let i=0;i<18;i++){
    b.push().rotateY(i*TAU/18);
    b.beam(V(0,.63,4.16),V(0,-h+.87,2.93),i%3===0?.31:.12,brass);
    b.box(.64,.28,.36,i%3===0?color:iron,0,-h-.13,4.22);
    b.pop();
  }
  for(const [level,r] of [[-.43,4.09],[-h+1.94,3.2],[-h+.34,4.06],[-h-.37,3.85]]){
    b.ring(r,.12,4,20,brass,0,level);
  }
  middle();
  b.pop();
}

export function underworks(b:MeshBuilder,isl:Island) {
  const d=isl.def;
  cliffMinerals(b,isl);
  cliffHarbour(b,isl);
  cliffGarden(b,isl);
  if(timbered.has(d.id)){
    const rng=new Rng(d.seed*2203+191);
    const n=isl.flank.segments;
    const scale=clamp(d.r*.04,.69,1.28);
    const count=d.id==='kitewick'?6:d.r>32?4:3;
    const offset=d.id==='kitewick'?.071:rng.next()*.23;
    for(let j=0;j<count;j++){
      const s=n*(offset+(j+rng.range(-.12,.17))/count);
      woodArc(b,isl,rng,s,n/count*rng.range(.43,.82),scale,hues[d.id]??(j%3===1?0x43868d:P.red));
    }
  }
  if(d.id.startsWith('shrine_')||d.id==='heights_dock')resonance(b,isl,hues[d.id]);
}
