// Close to a crown, a fixed chart cannot put a sunlit nick in front of a
// dark leaflet behind it. Grow the same leaflets along the same eight spans.
// Only a near spray gets a slot. The sun retains the original masked proxy.
import * as THREE from 'three';
import { bladeWidth, leafletAt, sprays } from './pinnae.ts';
import type { Table } from '../../render/visibility.ts';

type Tile=Table['tiles'][number];
export type Frond={root:number;chart:number;tile:Tile;distance:number};
const V=THREE.Vector3;

// A rib is nine rings of three. Five bent sections of two planes meet
// at the crease in the blade, followed by the single sharp tip.
const stations=[0,.154,.335,.546,.777,1];
const tip=3*(stations.length-1);
const maxBlades=Math.max(...sprays.map(s=>s.length));
const width=27+(tip+1)*maxBlades;
const triangles=48+(4*(stations.length-2)+2)*maxBlades;
const forward=new V(),cross=new V(),normal=new V(),edge=new V(),point=new V();
const left=new V(),right=new V(),a=new V(),b=new V(),dir=new V(),test=new V();
const pigment=new THREE.Color();
const order=(x:Frond,y:Frond)=>x.distance-y.distance;

// Topology is always the same on each chart, even when the direction of
// the pinna reverses. Keep winding aligned with the source for two-sided light.
const charts=sprays.map(blades=>{
  const out:number[]=[];
  for(let row=0;row<8;row++)for(let j=0;j<3;j++){
    const i=row*3+j,k=row*3+(j+1)%3;
    out.push(i,i+3,k, k,i+3,k+3);
  }
  let start=27;
  const data=blades.map(leaf=>{
    const tri=(i:number,j:number,k:number)=>{
      if(leaf.side>0)out.push(i,j,k);else out.push(i,k,j);
    };
    for(let k=0;k<tip-3;k++){
      if(k%3===2)continue;
      const i=start+k;
      tri(i,i+1,i+3);tri(i+1,i+4,i+3);
    }
    const end=start+tip;
    tri(end-3,end-2,end);tri(end-2,end-1,end);
    start=end+1;
    return {leaf,rows:stations.map(t=>{
      const [s,y,w]=leafletAt(leaf,t);
      return {s,t,y,w,light:leaf.sun*(.67+.33*t),warm:leaf.warmth+.41*t*t*t};
    })};
  });
  return {triangles:new Uint16Array(out),data};
});

class Pool {
  private readonly mesh:THREE.Mesh;
  private readonly position:THREE.BufferAttribute;
  private readonly normal:THREE.BufferAttribute;
  private readonly color:THREE.BufferAttribute;
  private readonly uv:THREE.BufferAttribute;
  private readonly motion:THREE.BufferAttribute;
  private readonly index:THREE.BufferAttribute;
  private readonly slots:(Frond|undefined)[];
  private readonly source:THREE.BufferAttribute;
  private readonly pigment:THREE.BufferAttribute;
  private readonly wind:THREE.BufferAttribute;
  private readonly selected=new Set<Frond>();

  constructor(grove:THREE.Mesh,capacity:number){
    const geo=new THREE.BufferGeometry();
    const buffer=(name:string,size:number)=>{
      const attr=new THREE.BufferAttribute(new Float32Array(width*capacity*size),size).setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute(name,attr);
      return attr;
    };
    this.position=buffer('position',3);
    this.normal=buffer('normal',3);
    this.color=buffer('color',3);
    this.uv=buffer('uv',2);
    this.motion=buffer('aPalm',4);
    const Index=width*capacity>65535?Uint32Array:Uint16Array;
    this.index=new THREE.BufferAttribute(new Index(3*triangles*capacity),1).setUsage(THREE.DynamicDrawUsage);
    geo.setIndex(this.index);
    geo.setDrawRange(0,0);
    geo.boundingSphere=grove.geometry.boundingSphere;
    this.mesh=new THREE.Mesh(geo,grove.material);
    this.mesh.name=grove.name+' · rolled leaflets';
    this.mesh.matrixAutoUpdate=false;
    this.mesh.receiveShadow=true;
    this.mesh.visible=false;
    this.slots=Array(capacity).fill(undefined);
    this.source=grove.geometry.getAttribute('position') as THREE.BufferAttribute;
    this.pigment=grove.geometry.getAttribute('color') as THREE.BufferAttribute;
    this.wind=grove.geometry.getAttribute('aPalm') as THREE.BufferAttribute;
    grove.add(this.mesh);
  }

  update(near:Frond[]){
    this.selected.clear();
    for(const branch of near)this.selected.add(branch);
    let dirty=false;
    for(let i=0;i<this.slots.length;i++){
      const last=this.slots[i];
      if(!last||this.selected.delete(last))continue;
      last.tile.hidden=false;
      this.slots[i]=undefined;
      dirty=true;
    }
    for(const branch of this.selected){
      const i=this.slots.indexOf(undefined);
      this.slots[i]=branch;
      this.write(branch,i);
      branch.tile.hidden=true;
      dirty=true;
    }
    if(!dirty)return;
    let count=0;
    for(let i=0;i<this.slots.length;i++){
      const frond=this.slots[i];
      if(!frond)continue;
      const indices=charts[frond.chart].triangles;
      for(let k=0;k<indices.length;k++)this.index.array[count++]=width*i+indices[k];
    }
    this.mesh.visible=!!count;
    this.mesh.geometry.setDrawRange(0,count);
    if(count){
      this.index.clearUpdateRanges();
      this.index.addUpdateRange(0,count);
      this.index.needsUpdate=true;
    }
  }

  // Linear interpolation between the nine actual stations follows the
  // stem even where the uppermost point bends over and back towards the soil.
  private frame(root:number,t:number){
    const j=Math.min(7,Math.floor(8*t)),i=root+j*3+1,f=t*8-j;
    a.fromBufferAttribute(this.source,i);
    b.fromBufferAttribute(this.source,i+3);
    forward.subVectors(b,a).normalize();
    point.lerpVectors(a,b,f);
    left.fromBufferAttribute(this.source,i-1).lerp(edge.fromBufferAttribute(this.source,i+2),f);
    right.fromBufferAttribute(this.source,i+1).lerp(edge.fromBufferAttribute(this.source,i+4),f);
    cross.subVectors(right,left).multiplyScalar(.5);
    normal.crossVectors(forward,cross).normalize();
    pigment.fromBufferAttribute(this.pigment,i);
    const ci=i+3;
    pigment.r+=(this.pigment.getX(ci)-pigment.r)*f;
    pigment.g+=(this.pigment.getY(ci)-pigment.g)*f;
    pigment.b+=(this.pigment.getZ(ci)-pigment.b)*f;
  }

  private write(branch:Frond,slot:number){
    const {root,chart}=branch;
    const base=slot*width,phase=this.wind.getZ(root);
    let next=base;
    const vertex=(p:THREE.Vector3,n:THREE.Vector3,t:number,light:number,warm:number,weight:number,u:number,v:number)=>{
      this.position.setXYZ(next,p.x,p.y,p.z);
      this.normal.setXYZ(next,n.x,n.y,n.z);
      weight*=.38+1.08*light;
      this.color.setXYZ(next,pigment.r*weight*(1.+.46*warm),pigment.g*weight*(1.+.05*warm),pigment.b*weight*(1.-.39*warm));
      this.uv.setXY(next,u,v);
      this.motion.setXYZW(next++,4,.083+.61*t*t,phase,t);
    };
    for(let j=0;j<=8;j++){
      const t=j/8;
      this.frame(root,t);
      const half=(.85+6.6*(1.-t)*(1.-t))*2/bladeWidth;
      for(let k=0;k<3;k++){
        const side=k-1;
        const rib=(side?-.37:.77)*half*cross.length();
        edge.copy(point).addScaledVector(cross,side*half).addScaledVector(normal,rib);
        dir.copy(normal).addScaledVector(cross,side*1.55).normalize();
        vertex(edge,dir,t,.8+.13*side,.93-.49*t,1.12,side,t*6.);
      }
    }
    for(const {leaf,rows} of charts[chart].data) {
      const split=leaf.twist*1.67;
      for(const {t,s,y,w,light,warm} of rows) {
        this.frame(root,y);
        const lean=Math.abs(s);
        const lift=split*t*t+.046*Math.sin(Math.PI*t)*(leaf.sun-.3);
        point.lerp(s<0?left:right,lean).addScaledVector(normal,lift);
        normal.addScaledVector(cross,s*1.05).normalize();
        const span=8*w*a.distanceTo(b);
        const roll=(.19+leaf.twist*2.2)*span;
        const bias=leaf.twist*t*4.;
        const value=1.+.299*lean;
        const v=leaf.start*87+t;
        if(t===1) {
          vertex(point,normal,y,light,warm,value,0,v);
          continue;
        }
        for(let sign=-1;sign<=1;sign++){
          const x=sign?sign*(.93+.07*Math.cos(leaf.sun*717+12*t)):bias;
          edge.copy(point).addScaledVector(forward,span*x)
            .addScaledVector(normal,sign?span*sign*split*t*5:roll);
          dir.copy(normal).addScaledVector(forward,sign*.27-split*t*4.).normalize();
          vertex(edge,dir,y,light*(sign<0?.82:sign?1.18:1.07),warm+(sign?.12:0),value,x,v);
        }
      }
    }
    for(const attr of [this.position,this.normal,this.color,this.uv,this.motion]){
      attr.addUpdateRange(base*attr.itemSize,(next-base)*attr.itemSize);
      attr.needsUpdate=true;
    }
  }
}

export class CloseFronds {
  private pool?:Pool;
  private readonly near:Frond[]=[];
  private grove: THREE.Mesh;
  private fronds: Frond[];
  private capacity: number;
  constructor(grove:THREE.Mesh,fronds:Frond[],capacity:number){ this.grove = grove; this.fronds = fronds; this.capacity = capacity;}

  select(eye:THREE.Vector3){
    const {geometry:g}=this.grove;
    if(g.boundingBox!.distanceToPoint(eye)>4.){
      if(this.near.length){this.near.length=0;this.pool?.update(this.near);}
      return;
    }
    this.near.length=0;
    const p=g.getAttribute('position');
    for(const frond of this.fronds){
      if(frond.tile.bounds.distanceToPoint(eye)>3.12)continue;
      // Range to the bowed midrib, not to the middle of its wide box.
      let best=Infinity;
      a.fromBufferAttribute(p,frond.root+1);
      for(let k=1;k<=8;k++){
        b.fromBufferAttribute(p,frond.root+1+3*k);
        dir.subVectors(b,a);
        const f=test.subVectors(eye,a).dot(dir)/dir.lengthSq();
        const d=test.addScaledVector(dir,-Math.max(0,Math.min(1,f))).lengthSq();
        if(d<best)best=d;
        a.copy(b);
      }
      // Soft hysteresis at the boundary of the crown.
      frond.distance=Math.sqrt(best)-(frond.tile.hidden?.28:0);
      if(frond.distance<2.87)this.near.push(frond);
    }
    if(this.near.length>this.capacity){
      this.near.sort(order);
      this.near.length=this.capacity;
    }
    if(this.near.length&&!this.pool)this.pool=new Pool(this.grove,this.capacity);
    this.pool?.update(this.near);
  }
}
