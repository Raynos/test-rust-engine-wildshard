import * as THREE from 'three';
import { clamp01, mulberry32 } from '../../core/math.ts';

type Point = THREE.Vector3;
type Ring = { p:Point; width:number; glass:number };
type Strip = { p:Point[]; clear:number };

const tau = Math.PI*2;
const up = new THREE.Vector3(0,1,0);
const bed = new THREE.Color(0x211822);
const glass = new THREE.Color(0x338b85);
const rim = new THREE.Color(0xc6f4e4);

/** The molten paths expand in steps. Each side of a fractured prism
 * has an independent normal and a coordinate across the facet. */
class Kiln {
  xyz:number[]=[];
  index:number[]=[];
  ink:number[]=[];
  uv:number[]=[];
  color=new THREE.Color();
  r:()=>number;

  constructor(seed:number) {
    this.r=mulberry32(seed);
  }

  join(a:Strip,b:Strip,shade:number) {
    const n=a.p.length;
    for(let i=0;i<n;i++){
      const j=(i+1)%n;
      const v=this.xyz.length/3;
      const tint=shade*(.73+.52*this.r());
      for(const row of [a,b]){
        this.color.copy(bed).lerp(glass,clamp01(row.clear*1.26))
          .lerp(rim,clamp01((row.clear-.77)/.23)).multiplyScalar(tint);
        for(const corner of [i,j]){
          const p=row.p[corner];
          this.xyz.push(p.x,p.y,p.z);
          this.ink.push(this.color.r,this.color.g,this.color.b);
          this.uv.push(corner===i?0:1,p.y);
        }
      }
      this.index.push(v,v+1,v+2,v+1,v+3,v+2);
    }
  }

  prism(chain:Ring[],sides:number,hollow=false) {
    const last=chain.length-1;
    let prev:Strip|undefined;
    const d=new THREE.Vector3().subVectors(chain[last].p,chain[0].p).normalize();
    const l=new THREE.Vector3().crossVectors(d,Math.abs(d.y)<.92?up:new THREE.Vector3(1,0,0)).normalize();
    const t=new THREE.Vector3().crossVectors(d,l).normalize();
    const skew=.65+.46*this.r(), angle=tau*this.r();
    const ridges=Array.from({length:sides},(_,i)=>{
      const a=angle+(i+.23*this.r())*tau/sides;
      return new THREE.Vector3().addScaledVector(l,Math.cos(a)).addScaledVector(t,Math.sin(a)*skew)
        .multiplyScalar(.83+.38*this.r());
    });
    for(let i=0;i<=last;i++) {
      const {p,width,glass:clear}=chain[i];
      const row={clear,p:ridges.map((v,j)=>{
        const chip = i===last ? (this.r()-.37)*.91+.71*Math.sin(angle+tau*j/sides) : 0;
        return p.clone().addScaledVector(v,width*(.92+.15*this.r())).addScaledVector(d,width*chip);
      })};
      if(prev)this.join(prev,row,1);
      prev=row;
    }
    const top=chain[last], w=top.width;
    const cut=(scale:number,depth:number,clear:number):Strip=>({
      p:prev!.p.map(q=>q.clone().sub(top.p).multiplyScalar(scale).add(top.p).addScaledVector(d,-w*depth)),
      clear,
    });
    // Return the split, milky skin over the rim. The hollow tapers
    // to a dark pinhole rather than looking clear through the branch.
    if(hollow) {
      const lip=cut(.63,.06,.99), well=cut(.39,2.8,.05);
      this.join(prev!,lip,1);
      this.join(lip,well,.39);
      this.join(well,cut(.011,3.1,.02),.2);
    } else this.join(prev!,cut(.015,-.25,.97),1);
  }

  geometry() {
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(this.xyz,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(this.ink,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(this.uv,2));
    g.setIndex(this.index);
    g.computeVertexNormals();
    return g;
  }
}

function ring(p:Point,width:number,glass:number) {
  return {p,width,glass};
}

function ray(p:Point,yaw:number,out:number,h:number) {
  return new THREE.Vector3(p.x+Math.cos(yaw)*out,p.y+h,p.z+Math.sin(yaw)*out);
}

/** Keep the original tree locations and crowns. The thin crack feeds
 * secondary forks only above the paths through the wood. */
export function crown(seed:number, path:Point[], limbs:{at:number;mid:Point;end:Point}[]) {
  const oven=new Kiln(seed), r=oven.r;
  const h=path[path.length-1].y, big=h>5, w=.21+h*.031;
  const spine=path.map((p,i)=>{
    const t=i/(path.length-1);
    const bend=t<.55&&big?.32:t;
    const pos=new THREE.Vector3(p.x*bend,p.y,p.z*bend);
    const radius=w*(1-.82*t+.14*Math.sin(t*9)+.16*r());
    return ring(pos,Math.max(radius,big&&t<.61?.31:0),Math.min(.89,.13+1.02*t));
  });
  spine[0].width*=1.54;
  spine[0].glass=0;
  const last=spine[spine.length-1];
  const broken=big&&r()<.34;
  if(broken) {
    last.width=w*.57;
    last.glass=.73;
    last.p.y-=h*.073;
  }
  oven.prism(spine,big?9:6,true);
  for(const arm of limbs){
    const p=spine[arm.at].p;
    const yaw=Math.atan2(arm.end.z-p.z,arm.end.x-p.x);
    const l=p.distanceTo(arm.end), root=w*(.45+.19*r());
    const elbow=ray(p,yaw-.4,l*.16,l*.31);
    const joint=ray(arm.mid,yaw+.39,l*.17,-l*.083);
    const tip=ray(arm.end,yaw+.48,l*(r()-.48)*.52,l*.18);
    const snapped=r()<.26;
    oven.prism([ring(p,root,.34),ring(elbow,root*.91,.48),ring(joint,root*.59,.7),
      ring(tip,root*(snapped?.4:.06),.95)],big?6:4,snapped);
    if(l<.84) continue;
    const offset=r()<.5?1:-1;
    const finger=ray(joint,yaw+1.2*offset,l*.24,l*.33);
    const hook=ray(finger,yaw+.61*offset,l*.18,l*(.12+.31*r()));
    oven.prism([ring(joint,root*.51,.53),ring(finger,root*.29,.69),ring(hook,.016,.98)],4);
    if(l>1.58) {
      const crook=ray(elbow,yaw-1.2*offset,l*.23,l*.12);
      oven.prism([ring(elbow,root*.62,.24),ring(crook,root*.51,.62),
        ring(ray(crook,yaw-1.8*offset,l*.13,l*.32),.018,.96)],5);
    }
  }
  for(let j=0;j<(big?6:3);j++){
    const yaw=j*2.39+r()*.52, d=w*(2.2+r()*2.1);
    const end=ray(new THREE.Vector3(),yaw,d,-.13);
    const knuckle=ray(end,yaw,-d*.44,.24+w*r());
    oven.prism([ring(spine[1].p,w*.73,.31),ring(knuckle,w*.36,.09),
      ring(end,w*.23,.02)],5);
    if(big&&j%2===0) {
      const top=ray(knuckle,yaw,w*.92,w*(1.7+r()));
      oven.prism([ring(knuckle,w*.39,.24),ring(top,.056,.91)],5,true);
    }
  }
  return oven.geometry();
}

export function outcrop(seed:number,width:number,h:number) {
  const oven=new Kiln(seed), r=oven.r;
  const p=new THREE.Vector3();
  const yaw=r()*tau;
  const knee=ray(p,yaw,width*.2,h*.37);
  const lip=ray(p,yaw+.58,width*.36,h*.91);
  oven.prism([ring(p,width,.06),ring(knee,width*.78,.43),ring(lip,width*.41,.85)],7,true);
  for(let j=0;j<4;j++){
    const a=yaw+1.57*j;
    const low=ray(p,a,width*.71,.05);
    const high=ray(p,a+.29,width*(1.37+r()),h*(.29+r()*.51));
    oven.prism([ring(low,width*.49,.09),ring(low.clone().lerp(high,.64),width*.29,.6),ring(high,.028,.96)],5);
  }
  return oven.geometry();
}

/** A length of lightning glass set into the eastern instrument. The cut
 * down the middle stays wide enough to see sky through at walking height.
 * The metal point above the splinters receives the stroke. */
export function conductorGlass(seed:number,tip:number) {
  const oven=new Kiln(seed);
  const q=(x:number,y:number,z:number,w:number,clear:number)=>ring(new THREE.Vector3(x,y,z),w,clear);
  oven.prism([q(0,1.15,0,.36,.1),q(.04,1.61,.018,.34,.39),
    q(0,2.19,0,.262,.63),q(-.04,2.72,.04,.24,.78),q(0,3.05,0,.17,.49)],8);
  for(const s of [-1,1]){
    const f=oven.r()-.5;
    oven.prism([q(0,2.32,0,.17,.43),q(.17*s,2.91,.04*s,.19,.65),
      q(.325*s,3.32+f*.21,.083*s,.15,.78),q(.26*s,3.99+f*.21,.056*s,.113,.47),
      q(.028*s,4.53,0,.105,.91)],6);
    const high=s>0?3.56:3.96;
    oven.prism([q(.27*s,3.24,.07*s,.115,.46),
      q(.44*s,3.39,.024,.09,.67),q(.49*s,high+f*.17,.014,.054,.91)],5,true);
  }
  oven.prism([q(0,4.36,0,.146,.38),q(0,4.61,0,.19,.71),
    q(-.028,4.98,.01,.152,.81),q(0,tip-.21,0,.07,.94)],7);
  return oven.geometry();
}
