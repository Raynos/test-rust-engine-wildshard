/** The underside of a garden is a canopy, seen from the opposite shore.
 * Main roots go down to the first shelf, divide over a shoulder of stone,
 * then become long fine feelers in the wind. Every root starts in a facet. */
import type { Vector3 } from 'three';
import { KIND } from '../util/meshBuilder.ts';
import type { MeshBuilder } from '../util/meshBuilder.ts';
import { Rng } from '../util/rng.ts';
import { clamp } from '../util/noise.ts';
import { cliffPoint } from './scarps.ts';
import { blade, stem, V } from './growth.ts';
import { detail } from './artDistance.ts';
import { SLIM } from '../../slim.ts';
import type { Island } from './island.ts';
import { Matrix4 } from 'three';
import { pickAt, stamp } from '../../stamps.ts';

const TAU=Math.PI*2;
type P=Vector3;
type Anchor=ReturnType<typeof attachments>;
function attachments(isl:Island,s:number,row:number){
  const wall={...isl.flank,pos:isl.colliderVerts};
  const point=cliffPoint(wall,s,row);
  const normal=V(point.x-isl.def.x,0,point.z-isl.def.z).normalize();
  const tangent=V(-normal.z,0,normal.x);
  const offset=(run:number,up:number,out:number)=>point.clone().addScaledVector(tangent,run)
    .addScaledVector(normal,out).addScaledVector(V(0,1,0),up);
  return {point,normal,tangent,offset};
}
function clear(isl:Island,p:P){
  if(isl.def.id==='orchard1'||isl.def.id==='orchard2')return false;
  if(isl.def.id==='kitewick'&&p.x< -154&&p.z<31&&p.z> -13)return false;
  if(p.y<23)return false;
  return true;
}
function rootCluster(b:MeshBuilder,isl:Island,a:Anchor,r:Rng,size:number,length:number,hue:number,flower:number) {
  const {normal,tangent,offset}=a;
  const side=r.chance(.5)?-1:1,spread=length*r.range(.14,.28);
  const drift=r.range(.5,1.3),bend=r.range(.9,2.6),tick=r.next()*TAU;
  const bark=r.pick([0x805736,0x6a4136,0x4b3431,0x604033]);
  const path:P[]=[];
  for(let i=0;i<=11;i++){
    const t=i/11;
    const bow=Math.sin(t*2.97);
    const p=offset(side*spread*(.78*bow+.48*Math.sin(t*6.8))+.63*Math.sin(tick+t*9)*t,
      -t*length,(i===0?-size*.8:1)*size+bow*bend+.52*Math.sin(8*t+tick));
    p.x+=drift*t*t*2.4;
    p.z+=drift*t*t;
    path.push(p);
  }
  stem(b,path,{r:size,end:.055*size,sides:7,colour:bark,tip:0xad7e4a,twist:1.38,grain:2,rib:.175,flex:.36});
  const middle=detail(b,'throughMid');
  for(let j=0;j<3;j++){
    const off=TAU*j/3,limb=splitRoot(path,r,off,normal,tangent,size,j===2);
    stem(b,limb,{r:size*.47,end:.014,sides:4,colour:j===0?0x916540:bark,twist:1.1,grain:2,flex:.44});
  }
  // The fringe follows an older branch halfway out and divides under it.
  const end=r.int(4,7);
  for(let i=0;i<end;i++){
    const start=path[r.int(2,7)].clone();
    const l=r.range(.23,.59)*length;
    const run=r.range(-1.9,1.9)*size;
    const points=[start,start.clone().addScaledVector(tangent,run).add(V(.6,-l*.26,.3)),
      start.clone().addScaledVector(tangent,run*1.7).add(V(1,-l*.68,.62)),start.clone().addScaledVector(tangent,run*1.74).add(V(2.4,-l,.9))];
    stem(b,points,{r:.082*size+.029,end:.012,sides:3,colour:0x606838,flex:.74,kind:KIND.foliage});
    for(let k=0;k<4;k++){
      const s=k&1?-1:1;
      const from=points[k%3].clone().lerp(points[k%3+1],r.next()*.72);
      const tip=from.clone().addScaledVector(tangent,s*size*r.range(.53,1.6)).addScaledVector(normal,r.range(.28,.97));
      tip.y-=r.range(.18,.75);
      blade(b,from,tip,.53*size+.21,r.range(-1.36,.75),hue,.35,1.03);
    }
    if(i%3===1){
      const p=points[2];
      b.blob(.14,.245,.14,0,{color:[flower,0xffd578],kind:KIND.glow,emissive:.72,sway:.36},p.x,p.y,p.z);
    }
  }
  middle();
  const near=detail(b,'near');
  for(let i=0;i<3;i++){
    const line=[];
    for(let j=0;j<path.length-2;j++){
      const a=tick+i*2.07+j*.31;
      const off=size*(1-j/11)*.89;
      line.push(path[j].clone().addScaledVector(tangent,Math.cos(a)*off).addScaledVector(normal,Math.sin(a)*off));
    }
    stem(b,line,{r:size*.17,end:.019,sides:SLIM?3:5,colour:i===1?0x4e502d:0xac7443,twist:1.14,grain:2,flex:.16});
  }
  for(let j=0;j<8;j++){
    const t=r.range(0,.77);
    const pos=path[1].clone().lerp(path[2],t).addScaledVector(tangent,(r.next()-.5)*size*2).addScaledVector(normal,size*.91);
    const len=r.range(.4,1.57);
    const tip=pos.clone().addScaledVector(tangent,r.range(-.89,.84)).addScaledVector(normal,len);
    tip.y+=r.range(-.43,.72);
    blade(b,pos,tip,len*.7,r.range(-.6,.7),hue,.15,r.range(.81,1.13));
    if(j===4&&isl.def.tier==='low')b.blob(.22,.43,.22,1,{color:[0xffdda2,0xd37225],kind:KIND.glow,emissive:.81},pos.x,pos.y-.25,pos.z);
  }
  near();
}

/** engine2: roots come in three lengths, two shapes of each, for each colour of leaf. They hang on the cliff as the grown ones do. */
function stampedRoots(b:MeshBuilder,isl:Island,a:Anchor,size:number,length:number,hue:number,flower:number){
  const ratio=length/size,long=ratio<15?12:ratio<24?19:30,n=pickAt(a.point.x,a.point.z,2);
  // its own axes: along the cliff, up, and out
  // how far they swing out is in metres, whatever their size, or big ones would leave the rock
  const m=new Matrix4().makeBasis(a.tangent.clone().multiplyScalar(-size),V(0,length/long,0),a.normal.clone().multiplyScalar((size+1.6)/2.6)).setPosition(a.point);
  return stamp(b,`roots ${hue} ${flower} ${isl.def.tier==='low'} ${long} ${n}`,m,(own)=>{
    const point=V(),normal=V(0,0,1),tangent=V(-1,0,0),offset=(run:number,up:number,out:number)=>V(-run,up,out);
    // of the room's chances, one that swings little, in one of its lighter barks
    let seed=long*31+n*7+hue%97;
    for(;;seed+=101){const t=new Rng(seed);t.chance(.5);t.range(0,1);t.range(0,1);const bend=t.range(.9,2.6);t.next();const bark=t.pick([0,1,2,3]);if(bend<1.4&&bark===(n?3:0))break;}
    rootCluster(own,isl,{point,normal,tangent,offset} as Anchor,new Rng(seed),1,long,hue,flower);
  });
}
function splitRoot(path:P[],r:Rng,phase:number,n:P,tan:P,size:number,cross:boolean){
  const curve:P[]=[];
  const m=r.int(4,7);
  const f=r.range(.21,.61);
  for(let i=0;i<=10;i++){
    const t=i/10;
    const x=path[Math.min(path.length-1,i)].clone();
    const a=phase+t*7;
    x.addScaledVector(n,size*(.77-.42*t)*Math.sin(a)).addScaledVector(tan,size*(.78-.44*t)*Math.cos(a));
    if(i>m){
      x.addScaledVector(tan,(i-m)*Math.cos(phase)*f*1.8);
      x.addScaledVector(n,(i-m)*f*.72);
      if(cross)x.y+=(i-m)*f*.95;
    }
    curve.push(x);
  }
  return curve;
}

type Garden={clusters:number; branches:number; hue:number; flower:number};
function choosePalette(isl:Island):Garden {
  const {tier,biome,id,r}=isl.def;
  let clusters=Math.round(r*.34),branches=1,hue=0x7caf49,flower=0xe57125;
  if(biome==='crag'||biome==='storm')clusters=0;
  if(biome==='orchard'){hue=0x779e3d;flower=0xff7d67}
  if(biome==='forest'||biome==='mushroom'){branches=3;hue=0x57903f;clusters=Math.round(r*.44)}
  if(biome==='shrine'||tier==='high'){hue=0xc7a044;flower=0xff8864;clusters=Math.floor(clusters*.62)}
  if(tier==='low'){hue=0x51a579;flower=0xffbe42;branches=3}
  if(id==='anchorhold'||id==='windfall'||id==='kitewick'){branches=2;clusters=Math.round(r*.38)}
  return {clusters,branches,hue,flower};
}

/** Below the sunlit lip. A separate seed keeps the apple crop and catwalks
 * steady as the lower forest grows. */
export function gardens(b:MeshBuilder,isl:Island){
  const {def:d,flank:w}=isl;
  if(d.r<9)return;
  const rng=new Rng(d.seed*607+45);
  const {clusters,branches,hue,flower}=choosePalette(isl);
  for(let i=0;i<clusters;i++){
    const s=(i+rng.next())*w.segments/clusters;
    const ledge=i%4===2||i%5===0;
    const course=ledge?rng.range(.34,.72)*w.rings.length:rng.range(.08,.61)*w.foot;
    const a=attachments(isl,s,course);
    if(!clear(isl,a.point))continue;
    const size=clamp(Math.sqrt(d.r)*.19,.52,1.48)*rng.range(.55,1.27);
    const factor=(branches===3?1.65:branches===2?1.46:1.15)*(ledge?1.19:1);
    const length=Math.min(a.point.y-15,size*factor*rng.range(9,22.5));
    const count=rng.int(1,branches);
    for(let j=0;j<count;j++) {
      const scale=j===0?1:rng.range(.35,.76);
      const root=j===0?a:attachments(isl,s+rng.range(-2.6,2.6),course);
      if(clear(isl,root.point)&&!stampedRoots(b,isl,root,size*scale,length*scale,hue,flower))rootCluster(b,isl,root,rng,size*scale,length*scale,hue,flower);
    }
  }
}
