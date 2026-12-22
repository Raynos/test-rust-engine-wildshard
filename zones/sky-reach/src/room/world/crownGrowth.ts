/** Air-grown trees. Trunks and fork junctions are load-bearing silhouettes.
 * Shoots bend out from the last living twig instead of facing the viewer.
 * Each specimen's seed is spatial, independent of the scatter order. */
import type { Vector3 } from 'three';
import { canopy } from '../render/canopy.ts';
import { SPRIG } from '../render/leafAtlas.ts';
import { KIND } from '../util/meshBuilder.ts';
import type { MeshBuilder } from '../util/meshBuilder.ts';
import { Rng } from '../util/rng.ts';
import { detail } from './artDistance.ts';
import { blade, stem, V } from './growth.ts';

type P=Vector3;
type Paint={lo:number;hi:number};
const TAU=Math.PI*2;
const offset=(a:number,h:number,r:number)=>V(Math.cos(a)*r,h,Math.sin(a)*r);
const point=(p:P,a:number,h:number,r:number)=>offset(a,h,r).add(p);
export function season(x:number,y:number,z:number) {
  return new Rng(Math.imul(Math.floor(x*100),61153)^Math.imul(Math.floor(z*100),691)^Math.floor(y*49));
}
function mix(a:number,b:number,t:number){
  const c=(k:number)=>Math.min(255,Math.max(0,Math.round(((a>>k)&255)*(1-t)+((b>>k)&255)*t)));
  return (c(16)<<16)|(c(8)<<8)|c(0);
}
function bark(b:MeshBuilder,r:Rng,p:P,crook:P,tip:P,s:number,wood:Paint){
  const a=r.next()*TAU;
  const base=p.clone().add(V(0,-.47*s,0));
  const shoulder=point(p,a,.48*s,.087*s);
  const crown=crook.clone().lerp(tip,.41).add(offset(a+1.89,0,.12*s));
  stem(b,[base,shoulder,crook,crown,tip],{r:s*.405,end:s*.094,colour:wood.lo,tip:wood.hi,sides:8,twist:.47,grain:2,rib:.204});
  const mid=detail(b,'throughMid');
  for(let i=0;i<6;i++){
    const angle=a+i*1.047+r.range(-.32,.25);
    const tx=point(p,angle,-.38*s,r.range(.69,1.35)*s);
    stem(b,[crook.clone().lerp(shoulder,.76),point(p,angle,.26*s,.29*s),point(p,angle,.018,.53*s),tx],
      {r:s*.081,end:s*.16,sides:4,colour:wood.lo,twist:.48,grain:2});
  }
  mid();
  const end=detail(b,'near');
  for(let i=0;i<7;i++){
    const dir=a+i*.89;
    const path=[point(p,dir,.018,.421*s),point(shoulder,dir+.41,0,.31*s),
      point(crook,dir+.63,0,.19*s),point(crown,dir+.85,0,.14*s)];
    stem(b,path,{r:s*.045,end:s*.012,colour:mix(wood.lo,wood.hi,r.next()*.64),
      twist:.47,sides:4,ao:.91,grain:2});
  }
  end();
}

/** A low, denser fan of leaves underneath and finer new growth in the sun. */
export function tuft(b:MeshBuilder,r:Rng,c:P,size:number,pal:Paint,full:number=14,flat=.75,drift=0,forceTile?:number){
  const g=canopy(b);
  const spring=pal.lo===0xd9768e||pal.lo===0xdcb88a;
  const glossy=spring||pal.hi===0xc6dc58;
  const angle=r.next()*TAU;
  for(let j=0;j<full;j++){
    const high=j%4===0;
    const a=angle+j*2.39996+r.range(-.35,.31);
    const tilt=high?r.range(.78,1.45):r.range(-.32,.85);
    const normal=offset(a,tilt,.96).normalize();
    const root=point(c,a,-size*.32*flat,size*r.range(-.32,.36));
    const k=high?.71:1;
    const tip=point(c,a,(tilt+.12)*size*flat,r.range(.86,1.32)*size*k);
    tip.x+=size*drift;tip.z+=size*.32*drift;
    const broad=j%3===0;
    const width=size*r.range(1.02,1.65)*(broad?1.17:.84);
    const tint=high?r.range(.62,.93):r.range(.22,.74);
    const tile=forceTile??(spring?SPRIG.blossom:glossy&&j%3===2?SPRIG.apple:r.chance(.69)?SPRIG.oak:SPRIG.oakTip);
    const shade=high?.99:.85+r.next()*.14;
    const pigment=mix(pal.lo,pal.hi,tint);
    const tier=j<6?0:j<11?1:2;
    const bank=(j%2===0?r.range(-.83,.77):r.range(.89,2.03));
    g.spray(root,tip,width,bank,normal,pigment,shade,tile,.272,tier,spring?.83:.18,r.range(.91,1.11));
  }
}

function leavesAtEye(b:MeshBuilder,r:Rng,from:P,a:number,s:number,pal:Paint){
  const near=detail(b,'near');
  const end=point(from,a,.21*s,s);
  const k=from.clone().lerp(end,.39);
  k.y-=.17*s;
  stem(b,[from,k,end],{r:.043*s,end:.008,sides:3,colour:0x835031,flex:.13,grain:2});
  for(let i=0;i<7;i++){
    const origin=k.clone().lerp(end,i/7);
    const dir=i%2===0?1:-1;
    const tip=point(origin,a+dir*1.03,r.range(-.14,.25)*s,r.range(.21,.46)*s);
    blade(b,origin,tip,s*.171,-dir*.61,mix(pal.lo,pal.hi,r.range(.27,.88)),.188);
  }
  near();
}
export function broadTree(b:MeshBuilder,x:number,y:number,z:number,s:number,h:number,tip:P,radius:number,
  pal:Paint,wood:Paint,style:'round'|'running'|'willow',
  fruitSet?:(fork:P,top:P,radius:number,index:number)=>void){
  const r=season(x,y,z);
  const foot=V(x,y,z),angle=r.next()*TAU;
  const willow=style==='willow',swept=style==='running';
  const weight=willow?1.12:swept?.89:1;
  const crook=foot.clone().lerp(tip,swept?.52:.41).add(offset(angle,.1*s,.166*s));
  if(swept){crook.x-=s*.38;crook.z-=s*.22}
  bark(b,r,foot,crook,tip,s*weight,wood);
  const n=swept?4:willow?7:6;
  const radiusAt=radius*(swept?.82:1);
  for(let i=0;i<n;i++){
    const f=i/(n-1);
    const a=angle+i*2.39996+r.range(-.41,.33);
    const root=crook.clone().lerp(tip,.019+f*.81);
    const distance=radiusAt*(1.15-.57*f)*r.range(.86,1.19);
    const top=point(tip,a,(-.24+f*.76+r.range(-.15,.21))*radiusAt*(swept?.42:1),distance);
    if(swept){top.x+=s*1.13;top.z+=s*.55}
    const bend=point(root,a-.34,s*.36,distance*.58);
    bend.y+=(top.y-root.y)*.39;
    const fork=bend.clone().lerp(top,.63).add(offset(a+1.8,-.116*s,.236*s));
    stem(b,[root,bend,fork,top],{r:s*(.142-f*.055),end:.028*s,sides:5,colour:wood.hi,ao:.84,grain:2,twist:.66,flex:.078});
    const radius=radiusAt*r.range(.58,.88);
    fruitSet?.(fork,top,radius,i);
    tuft(b,r,top,radius,pal,swept?13:17,swept?.41:willow?.69:.91,swept?.83:.17);
    const mid=detail(b,'throughMid');
    const distal=point(fork,a+.98,.22*s,.51*radius);
    stem(b,[bend,distal,point(distal,a+.61,s*.23,.34*s)],
      {r:.075*s,end:.019,sides:4,colour:wood.hi,grain:2,flex:.18});
    mid();
    const layers=willow?5:3;
    const g=canopy(b);
    for(let j=0;j<layers;j++){
      const tipAngle=a+j*.83-1.17;
      const p=point(top,tipAngle,.12*s,radius*r.range(.28,.69));
      const d=point(p,tipAngle,willow?-s*r.range(2.13,4.16):s*r.range(-.82,.66),
        willow?.4*s:radius*.93);
      d.x+=radius*(willow?.18:swept?.85:.25);
      g.spray(p,d,radius*r.range(.88,1.35),r.range(-1.4,1.31),offset(tipAngle,.26,1),
        mix(pal.lo,pal.hi,r.range(.33,.87)),.99,willow?SPRIG.willow:SPRIG.oakTip,willow?.67:.31,j===0?0:1);
    }
    leavesAtEye(b,r,distal,a+.63,s*.71,pal);
    if((pal.hi===0xffd2d8||pal.hi===0xc6dc58)&&i<4){
      const end=detail(b,'throughMid');
      const q=distal.clone().add(V(0,-.38*s,0));
      b.pole(distal,q,.013,4,{color:0x6c4528});
      b.blob(.117*s,.112*s,.1*s,0,{color:[0xc73124,0xfaba42],kind:KIND.foliage,sway:.14,sss:.48},q.x,q.y,q.z);
      end();
    }
  }
  if(!swept)tuft(b,r,tip.clone().add(V(0,radiusAt*.6,0)),radiusAt*.86,pal,21,1.06,.15);
}
export function fir(b:MeshBuilder,x:number,y:number,z:number,s:number,h:number,pal:Paint){
  const r=season(x,y,z);
  const base=V(x,y,z),a0=r.next()*TAU,g=canopy(b);
  const tip=point(base,a0,h,.14*s);
  const hub=base.clone().lerp(tip,.41);
  bark(b,r,base,hub,tip,s*.91,{lo:0x543029,hi:0x845237});
  for(let j=0;j<12;j++){
    const rise=.205+j*.066;
    const hub=point(base,a0,h*rise,.14*rise*s);
    const count=j>8?4:6;
    for(let k=0;k<count;k++){
      const a=a0+j*1.583+(k+r.range(-.23,.24))*TAU/count;
      const len=(1.99-j*.125)*s*r.range(.68,1.31);
      const elbow=point(hub,a,-len*r.range(.14,.31),len*.57);
      const toe=point(hub,a+.12,len*r.range(-.1,.19),len);
      const trunk=r.range(.024,.052)*s;
      const tw=detail(b,'throughMid');
      stem(b,[hub,elbow,toe],{r:trunk,end:.014,sides:3,colour:0x5a392d,flex:.12});
      tw();
      const green=mix(pal.lo,pal.hi,.19+.27*rise+r.range(-.12,.23));
      const normal=offset(a,.33+rise*.32,1).normalize();
      const tip=point(toe,a+.11,len*.14,.21*len);
      const out=hub.clone().lerp(elbow,.26);
      g.spray(out,tip,len*1.06,r.range(-.71,.7),normal,green,.94,SPRIG.fir,.237,0,.35,1.12);
      for(const d of [-1,1]){
        const end=point(elbow,a+.68*d,len*r.range(.16,.4),len*.52);
        g.spray(out,end,len*.88,.88*d+r.range(-.21,.32),normal,green,.94,
          SPRIG.firTip,.26,k%3===0?2:1,.38,r.range(.97,1.24));
      }
    }
  }
  for(let i=0;i<6;i++){
    const a=a0+i*1.047;
    const origin=tip.clone().add(V(0,-.61*s,0));
    g.spray(origin,point(tip,a,r.range(.17,.75)*s,.31*s),.88*s,a,offset(a,1,1),pal.hi,.93,SPRIG.firTip,.27,0);
  }
}
