import * as THREE from 'three';
import { G } from '../../core/g.ts';

const N=128,COUNT=N*N;
const STEP=1/60;
type Ground={heightAt:(x:number,z:number)=>number};

// One fixed field per pool. The player can turn the camera away without
// moving or erasing a wave. Only an active pool advances or uploads.
export class FootWaves {
  private field=new Float32Array(COUNT);
  private last=new Float32Array(COUNT);
  private foam=new Float32Array(COUNT);
  private wet=new Float32Array(COUNT);
  private pixels=new Uint8Array(4*COUNT);
  private readonly cell:number;
  private readonly k:number;
  private x0:number;
  private z0:number;
  private remain=0;
  private carry=0;
  readonly map=new THREE.DataTexture(this.pixels,N,N,THREE.RGBAFormat);
  readonly rect:THREE.Vector3;
  hits=0;
  brushes=0;
  private sampled=false;

  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly level: number;
  private floor: Ground;
  constructor(x:number,z:number,radius:number,level:number,
    floor:Ground) { this.x = x; this.z = z; this.radius = radius; this.level = level; this.floor = floor;
    this.x0=x-radius;
    this.z0=z-radius;
    this.cell=2*radius/N;
    this.rect=new THREE.Vector3(this.x0,this.z0,1/(2*radius));
    // Courant number squared for the five-point stencil. Keep a reserve
    // under the 2D stability limit even in the smaller hilltop basin.
    this.k=Math.min(.39,(3.84*STEP/this.cell)**2);
    this.map.minFilter=this.map.magFilter=THREE.LinearFilter;
    this.map.name='water underfoot';
    this.map.generateMipmaps=false;
    for(let j=1;j<N-1;j++)for(let i=1;i<N-1;i++){
      const px=this.x0+(i+.5)*this.cell,pz=this.z0+(j+.5)*this.cell;
      const head=level-floor.heightAt(px,pz);
      if(head>.001)this.wet[i+j*N]=Math.min(1,.62+head*.89);
    }
  }

  // A central trough and a raised rim. Inject into displacement at both
  // time levels so a single tread has no permanent source of momentum.
  tap(x:number,y:number,z:number,width:number,power:number) {
    if((x-this.x)**2+(z-this.z)**2>=this.radius**2||this.level-y<-.07||this.level-y>4.5)return false;
    if(this.floor.heightAt(x,z)>=this.level||power<=0)return false;
    const cx=(x-this.x0)/this.cell-.5,cz=(z-this.z0)/this.cell-.5;
    const spread=Math.max(1.08,width/this.cell);
    const reach=spread*2.87;
    const highX=Math.min(N-2,cx+reach),highZ=Math.min(N-2,cz+reach);
    let applied=false;
    for(let j=Math.max(1,Math.ceil(cz-reach));j<=highZ;j++)for(let i=Math.max(1,Math.ceil(cx-reach));i<=highX;i++){
      const index=j*N+i;
      if(!this.wet[index])continue;
      const distance=((i-cx)**2+(j-cz)**2)/(spread*spread);
      const amount=(distance-1)*Math.exp(-distance)*power;
      this.field[index]+=amount;
      this.last[index]+=amount;
      this.foam[index]=Math.min(1.2,this.foam[index]+Math.abs(amount)*16);
      applied=true;
    }
    if(applied){
      this.remain=180;
      this.hits++;
    }
    return applied;
  }

  private advance(){
    const a=this.field,b=this.last,k=this.k;
    for(let i=N+1;i<COUNT-N-1;i++){
      const factor=this.wet[i];
      if(!factor)continue;
      const u=a[i];
      const laplace=a[i-1]+a[i+1]+a[i-N]+a[i+N]-4*u;
      b[i]=(u+.965*(u-b[i])+k*laplace)*factor;
      this.foam[i]*=.907;
    }
    this.last=a;
    this.field=b;
    if(--this.remain===0){
      this.field.fill(0);
      this.last.fill(0);
      this.foam.fill(0);
      this.carry=0;
      this.sampled=false;
    }
  }

  get active(){return this.remain>0;}
  get ready(){return this.active&&this.sampled;}
  update(dt:number) {
    if(!this.remain || dt<=0)return;
    this.carry+=Math.min(.1,dt);
    if(this.carry<STEP-1.e-8)return;
    while(this.carry>=STEP-1.e-8&&this.remain){
      this.carry-=STEP;
      this.advance();
    }
    if(!this.remain)return;
    const a=this.field,p=this.pixels;
    const gain=127/(.76*this.cell);
    for(let i=0;i<COUNT;i++){
      const offset=i*4;
      if(!this.wet[i]){
        p[offset]=p[offset+1]=128;
        continue;
      }
      const x=(a[i-1]-a[i+1])*gain,z=(a[i-N]-a[i+N])*gain;
      p[offset]=128+Math.round(Math.max(-127,Math.min(127,x)));
      p[offset+1]=128+Math.round(Math.max(-127,Math.min(127,z)));
      p[offset+2]=Math.min(255,this.foam[i]*255);
      p[offset+3]=Math.min(255,Math.abs(a[i])*2900);
    }
    this.sampled=true;
    this.map.needsUpdate=true;
  }
}

export function coupleWaves(w:FootWaves,weight:{value:number}){
  if(!G.stage||!G.events)return;
  G.events.on('player:footstep',e=>{
    if(e.surface!=='water')return;
    const yaw=G.motor.yaw,width=e.foot?.108:-.108;
    w.tap(e.x+Math.cos(yaw)*width,e.y,e.z-Math.sin(yaw)*width,.164,.062+Math.min(.06,e.speed*.0075));
  });
  let lastKick=-Infinity;
  const enter=(x:number,z:number,impact:number)=>{
    if(G.time.now-lastKick<.26)return;
    const m=G.motor,scale=Math.min(1,impact/12);
    let wet=false;
    for(const side of [-.148,.148]){
      const hit=w.tap(x+side*Math.cos(m.yaw),w.level,z-side*Math.sin(m.yaw),
        .15+.102*scale,.085+.128*scale);
      if(hit)wet=true;
    }
    if(!wet)return;
    G.events.emit('fx:spawn',{kind:'pool_entry',x,y:w.level,z,scale});
    lastKick=G.time.now;
  };
  G.events.on('player:land',e=>{
    if(e.surface!=='water'||e.impact<.6)return;
    const p=G.motor.pos;
    if(Math.abs(p.y-w.level)<2)enter(p.x,p.z,e.impact);
  });
  G.events.on('camel:step',e=>{
    if(e.surface==='water')w.tap(e.x,e.y,e.z,.193,.084+.063*Math.min(1,e.strength));
  });
  // The bottom may be several animation frames below the surface.
  // A fast fall should throw water before the boots land on the bed.
  const previous=new THREE.Vector3(),hand=new THREE.Vector3();
  const last=[new THREE.Vector3(),new THREE.Vector3()];
  const distance=[0,0];
  let present=false;
  const brush=(socket:THREE.Object3D,id:number,dt:number)=>{
    socket.getWorldPosition(hand);
    const old=last[id],length=old.distanceTo(hand);
    if(present&&length<.46&&length>.27*dt&&Math.abs(hand.y-w.level)<.21) {
      distance[id]+=length;
      const entry=old.y>w.level&&hand.y<=w.level;
      if(entry||distance[id]>.185&&hand.y<w.level){
        if(w.tap(hand.x,hand.y,hand.z,.115,entry?.042:.024))w.brushes++;
        distance[id]=0;
      }
    } else distance[id]=0;
    old.copy(hand);
  };
  G.stage.late.push((dt:number)=>{
    const m=G.motor,p=m?.pos,rig=G.playerRig;
    if(dt>0 && p && (p.x-w.x)**2+(p.z-w.z)**2<(w.radius+1)**2 && Math.abs(p.y-w.level)<4 && m.state!=='external'){
      if(present&&previous.y>w.level&&p.y<=w.level&&m.vel.y< -1.5&&p.distanceToSquared(previous)<2.25){
        const k=(previous.y-w.level)/(previous.y-p.y);
        enter(previous.x+k*(p.x-previous.x),previous.z+k*(p.z-previous.z),-m.vel.y);
      }
      if(rig?.handL&&rig?.handR){
        brush(rig.handL,0,dt);
        brush(rig.handR,1,dt);
      }
      previous.copy(p);
      present=true;
    }else if(dt>0)present=false;
    w.update(dt);
    weight.value=w.ready?1:0;
  });
}
