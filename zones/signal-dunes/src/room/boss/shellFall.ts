// Each piece of the sleeping shell has vertices in the old summit's frame.
// Pitch around the piece itself, independent of the rising animal underneath.
import { Vector3 } from 'three';
import type { Mesh, Quaternion } from 'three';
import { G } from '../core/g.ts';
import { smoothstep } from '../core/math.ts';
import { ridgeYaw } from '../entities/ridge.ts';
import { SLEEPER, ZONE_HALF } from '../world/zone.ts';

const cosine=Math.cos(ridgeYaw),sine=Math.sin(ridgeYaw);
const point=new Vector3();
const margin=ZONE_HALF-2;
const axes=new WeakMap<Mesh,ReturnType<typeof measure>>();

function measure(mesh:Mesh,inside:Mesh,out:Vector3) {
  const top=mesh.geometry.getAttribute('position');
  const surfaces=[top,inside.geometry.getAttribute('position')];
  const centre=new Vector3();
  const axis=new Vector3(out.z,0,-out.x).normalize();
  let lowX=Infinity,highX=-Infinity,lowZ=Infinity,highZ=-Infinity;
  for(const pos of surfaces)for(let i=0;i<pos.count;i++){
    point.fromBufferAttribute(pos,i);
    if(pos===top)centre.add(point);
    const x=SLEEPER.x+cosine*point.x+sine*point.z;
    const z=SLEEPER.z+cosine*point.z-sine*point.x;
    lowX=Math.min(lowX,x); highX=Math.max(highX,x);
    lowZ=Math.min(lowZ,z); highZ=Math.max(highZ,z);
  }
  centre.multiplyScalar(1/top.count);
  let radius=0;
  for(const pos of surfaces)for(let i=0;i<pos.count;i++)radius=Math.max(radius,point.fromBufferAttribute(pos,i).distanceTo(centre));
  const dx=cosine*out.x+sine*out.z, dz=cosine*out.z-sine*out.x;
  const room=[
    [margin-highX,Math.max(0,dx)],[margin+lowX,Math.max(0,-dx)],
    [margin-highZ,Math.max(0,dz)],[margin+lowZ,Math.max(0,-dz)],
  ];
  // Three real escarpment points travel with the fracture. Follow the
  // central peak all the way to contact, and each flank into the air.
  const lips=[0,1,-1].map(side=>{
    const local=new Vector3();
    let high=-Infinity;
    for(let i=0;i<top.count;i++){
      point.fromBufferAttribute(top,i);
      const score=point.y+side*point.dot(axis)*2.25;
      if(score>high){high=score;local.copy(point);}
    }
    return local;
  });
  const data={centre,axis,room,radius,surfaces,lips,dx,dz,step:-1,air:false};
  axes.set(mesh,data);
  return data;
}

function fracture(part:ReturnType<typeof measure>,age:number,p:Vector3,turn:Quaternion,yBase:number) {
  const {lips,dx,dz}=part;
  if(!G.events || !G.terrain || lips[0].y<9)return;
  const step=Math.floor(age*6.74);
  const release=step!==part.step;
  if(step<part.step)part.air=false;
  part.step=step;
  for(let i=0;i<3;i++){
    if(i && (!release || (step%2)+1!==i))continue;
    point.copy(lips[i]).applyQuaternion(turn).add(p);
    const x=SLEEPER.x+cosine*point.x+sine*point.z;
    const z=SLEEPER.z+cosine*point.z-sine*point.x;
    const y=point.y+yBase;
    const floor=G.terrain.heightAt(x,z);
    if(Math.max(Math.abs(x),Math.abs(z))>ZONE_HALF-19)continue;
    if(!i){
      if(part.air && y<=floor){
        G.events.emit('fx:spawn',{kind:'uzur_scree',x,y:floor,z,scale:1.36+Math.min(1,lips[0].y*.01)});
      }
      part.air=y>floor;
      if(step%3!==0)continue;
    }
    if(release && y>floor+3)G.events.emit('fx:spawn',{kind:'uzur_shale',x,y,z,dx,dz,scale:Math.min(1,age*.24)});
  }
}

export function shedSlab(mesh:Mesh,inside:Mesh,out:Vector3,speed:number,spin:number,delay:number,t:number){
  const age=t-delay;
  const shake=Math.sin(t*47+delay*9)*.25;
  if(age<0){
    mesh.position.y=shake*smoothstep(-1.2,0,age);
    return false;
  }
  const part=axes.get(mesh)??measure(mesh,inside,out);
  const {centre,axis,room,radius,surfaces}=part;
  // Integrate the old velocities directly. No per-frame drift and no hard
  // stop on the north wall. An arc of length r*angle bounds every vertex.
  const distance=speed*age*(.4+.25*age);
  const angle=age*spin;
  let ratio=0;
  for(const [clearance,direction] of room) {
    ratio=Math.max(ratio,(radius*Math.abs(angle)+distance*direction)/Math.max(.001,clearance));
  }
  const gain=ratio<=.2?1:(.2+.8*Math.tanh((ratio-.2)/.8))/ratio;
  const turn=mesh.quaternion.setFromAxisAngle(axis,angle*gain);
  const p=mesh.position;
  p.copy(centre).sub(point.copy(centre).applyQuaternion(turn));
  p.addScaledVector(out,distance*gain);
  p.y+=shake*(1-smoothstep(0,.18,age))-age*(2+6.5*age);
  // Keep the tallest part of the summit until every vertex is under the
  // field. The mesh origin can be buried while its top still cuts the sky.
  const terrain=G.terrain;
  const yBase=terrain?.heightAt(SLEEPER.x,SLEEPER.z)??0;
  fracture(part,age,p,turn,yBase);
  for(const pos of surfaces)for(let i=0;i<pos.count;i++){
    point.fromBufferAttribute(pos,i).applyQuaternion(turn).add(p);
    const x=SLEEPER.x+cosine*point.x+sine*point.z;
    const z=SLEEPER.z+cosine*point.z-sine*point.x;
    if(point.y+yBase>(terrain?.heightAt(x,z)??0)-6)return false;
  }
  return true;
}
