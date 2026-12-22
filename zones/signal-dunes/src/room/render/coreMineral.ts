import * as THREE from 'three';
import { G } from '../core/g.ts';
import { clamp01 } from '../core/math.ts';
import type { CoreDef } from '../entities/sleeperRig.ts';
import { growQuartz, QUARTZ_PALETTE } from './quartz.ts';
import type { CrystalCut } from './quartz.ts';
import { quartzLight } from './quartzLight.ts';

const gravity=24;
const v=new THREE.Vector3(),q=new THREE.Quaternion(),up=new THREE.Vector3(0,1,0);
const parentInv=new THREE.Matrix4(),rotation=new THREE.Matrix4();

/** One closed piece. Continuously resolve the falling vertices against
 * terrain, independently of the parent limb once the piece is loose. */
class Flake {
  private readonly p=new THREE.Vector3();
  private readonly velocity=new THREE.Vector3();
  private readonly axis=new THREE.Vector3();
  private readonly orientation=new THREE.Quaternion();
  age=-1;
  private sink=0;
  private spin=0;
  private bounces=0;

  readonly cut: CrystalCut;
  readonly pose: THREE.Matrix4;
  readonly ordinal: number;
  constructor(cut:CrystalCut,pose:THREE.Matrix4,ordinal:number){ this.cut = cut; this.pose = pose; this.ordinal = ordinal;}

  reset(spent:boolean){
    this.age=spent?Infinity:-1;
    this.pose.identity().elements[3]=spent?-1:0;
  }

  seat(damage:number){
    // Separate along the existing break planes a few centimetres.
    const k=.005+.036*damage*damage;
    const c=this.cut.centre;
    this.pose.makeTranslation(c.x*k,c.y*k,c.z*k);
  }

  release(world:THREE.Matrix4,inherited:THREE.Vector3){
    const o=this.ordinal;
    this.p.copy(this.cut.centre).applyMatrix4(this.pose).applyMatrix4(world);
    this.velocity.set(this.cut.centre.x*1.53,this.cut.centre.y*1.36,-7-3*Math.cos(4.89*o))
      .transformDirection(world).multiplyScalar(10+3*Math.sin(o*1.88))
      .addScaledVector(inherited,.76).addScaledVector(up,2.6);
    this.axis.set(Math.cos(o*5.89),Math.sin(o*3.8),Math.cos(o*3.75)).normalize();
    this.orientation.setFromRotationMatrix(world);
    this.spin=(1+1.8/this.cut.extent)*(1.13+.37*Math.sin(2.2*o));
    this.age=this.sink=this.bounces=0;
  }

  fall(dt:number,radius:number){
    this.age+=dt;
    if(this.sink>0){
      this.sink+=dt;
      this.p.y-=dt*this.sink*(8+this.cut.extent*4);
    }else{
      q.setFromAxisAngle(this.axis,this.spin*dt);
      this.orientation.premultiply(q);
      this.p.addScaledVector(this.velocity,dt);
      this.p.y-=.5*gravity*dt*dt;
      this.velocity.y-=gravity*dt;
      // A stagger can thrust the socket outward faster than the
      // breaking tip. If it catches a chip, push off that moving face.
      if(dt>0&&this.age<.64){
        v.copy(this.p).applyMatrix4(parentInv);
        const into=v.z-this.cut.centre.z;
        if(into>0&&v.x*v.x+v.y*v.y<radius*radius*1.58){
          v.set(0,0,-1).applyQuaternion(q.setFromRotationMatrix(parentInv).invert());
          this.p.addScaledVector(v,into);
          this.velocity.addScaledVector(v,Math.min(17,.9*into/dt));
        }
      }
      const h=G.terrain?.heightAt(this.p.x,this.p.z)??-20;
      if(this.p.y<h+this.cut.extent*1.85){
        let clearance=Infinity;
        for(const point of this.cut.points){
          v.subVectors(point,this.cut.centre).applyQuaternion(this.orientation).add(this.p);
          clearance=Math.min(clearance,v.y-(G.terrain?.heightAt(v.x,v.z)??h));
        }
        if(clearance<0&&this.velocity.y<0){
          this.p.y-=clearance;
          if(++this.bounces>=2||this.velocity.y>-7)this.sink=.001;
          this.velocity.multiplyScalar(.36);
          this.velocity.y*=-.61;
          this.spin*=-.32;
        }
      }
    }
    if(this.sink>1.18||this.age>6||Math.max(Math.abs(this.p.x),Math.abs(this.p.z))>262){
      this.reset(true);
      return;
    }
    rotation.makeRotationFromQuaternion(this.orientation);
    v.copy(this.cut.centre).applyQuaternion(this.orientation);
    rotation.setPosition(v.negate().add(this.p));
    this.pose.multiplyMatrices(parentInv,rotation);
    this.pose.elements[3]=clamp01(Math.max(0,this.age-.085)*1.58);
  }
}

/** Lives on the same bone-local face as the logical target. The boss
 * drives open and alive. Local flash can be off at any point without
 * affecting the visible shape, actual openings or health thresholds. */
export class CoreMineral {
  readonly mesh=new THREE.Group();
  readonly facets:THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial>;
  readonly pieces:Flake[];
  readonly glow=new THREE.Vector4();
  readonly bed=new THREE.Vector4();
  readonly pressure=new THREE.Vector2(); // vent still open, sweep building
  private readonly velocity=new THREE.Vector3();
  private readonly last=new THREE.Vector3();
  private valid=false;
  private damage=0;
  private flash=0;
  private lit=0;
  private release=0;
  alive=true;
  open=false;

  readonly def: CoreDef;
  constructor(def:CoreDef,index:number) { this.def = def;
    const {geometry,cuts}=growQuartz(index,def.radius);
    const poses=Array.from({length:QUARTZ_PALETTE},()=>new THREE.Matrix4());
    this.pieces=cuts.map((cut,j)=>new Flake(cut,poses[j+1],j));
    this.facets=new THREE.Mesh(geometry,quartzLight(poses,this.glow,def.bone==='chest'?this.pressure:undefined));
    this.facets.receiveShadow=true;
    this.facets.name='Sleeper • '+def.id;
    this.mesh.add(this.facets);
    this.mesh.position.set(...def.pos);
    this.mesh.visible=false;
  }

  reset(alive:boolean){
    this.alive=alive;
    this.open=this.valid=false;
    this.velocity.set(0,0,0);
    this.pressure.set(0,0);
    this.lit=this.flash=0;
    this.release=this.damage=alive?0:1;
    for(const f of this.pieces)f.reset(!alive);
  }

  impact(fraction:number) {
    this.damage=clamp01(1-fraction);
    this.flash=1;
  }

  update(dt:number,time:number,awake:number,flashLevel:number){
    this.mesh.visible=awake>.02;
    const at=this.mesh.position;
    this.bed.set(at.x,at.y,at.z,this.mesh.visible&&this.facets.visible?1/this.def.radius:0);
    if(!this.mesh.visible)return;
    const world=this.mesh.matrixWorld;
    if(dt>0){
      v.setFromMatrixPosition(world);
      if(this.valid)this.velocity.subVectors(v,this.last).multiplyScalar(1/dt).clampLength(0,14);
      this.last.copy(v);
      this.valid=true;
    }
    if(!this.alive){
      this.release=clamp01(this.release+dt*1.57);
      this.damage=1;
    }
    const feed=awake*(1-this.release);
    this.lit+=((this.open||!this.alive?1:0)-this.lit)*(1-Math.exp(-dt*17));
    const pulse=1+flashLevel*.047*Math.sin(time*3.6);
    this.glow.set(feed*this.lit*pulse,feed,this.damage,this.flash*flashLevel*awake);
    this.flash=Math.max(0,this.flash-dt*9);
    let moving=false;
    for(const f of this.pieces) {
      if(f.age===Infinity)continue;
      if(f.age<0){
        if(this.damage<f.cut.threshold){
          f.seat(this.damage);
          continue;
        }
        f.release(world,this.velocity);
      }
      if(!moving)parentInv.copy(world).invert();
      moving=true;
      f.fall(dt,this.def.radius);
    }
    this.facets.frustumCulled=!moving;
  }
}
