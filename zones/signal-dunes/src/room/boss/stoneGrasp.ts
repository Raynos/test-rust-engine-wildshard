// The long fingers of a worn fist uncurl as its weight leaves the flats.
// Metres in the current hand frame. The original three knuckles still carry
// the body. No added solid extends outside them in any planted attack.
import { Vector3 } from 'three';
import type { Mesh, Object3D } from 'three';
import { G } from '../core/g.ts';
import { TOWN, ZONE_HALF } from '../world/zone.ts';
import { lerp, smoothstep } from '../core/math.ts';
import type { BossSkeleton } from '../../cuts/types.ts';

type Wrist = 'handL'|'handR';
export interface JointStone {
  bone:Wrist;
  mesh:Mesh;
  points:Float32Array;
}
interface Finger {
  root:Vector3;
  first:Mesh;
  tip:Mesh;
  length:number;
  end:number;
  splay:number;
  delay:number;
  thumb:boolean;
}
type Maker = (parent:Object3D,w:number,h:number,d:number)=>Mesh;
const v=new Vector3();
// Includes the furthest corner of the longest terminal joint, plus room
// for the wrist to settle during the first heave.
const reach=43;
const palm=new Vector3();
const smooth=(t:number)=>smoothstep(0,1,t);

export class StoneGrasp {
  readonly stones:JointStone[]=[];
  private readonly hands:{bone:Wrist;fingers:Finger[];permitted:boolean}[]=[];
  private reaching=false;

  constructor(bones:Record<Wrist,Object3D>,make:Maker){
    for(const bone of ['handL','handR'] as const){
      const side=bone==='handL'?-1:1;
      const fingers:Finger[]=[];
      const joint=(w:number,l:number,d:number)=>{
        const m=make(bones[bone],w,l,d);
        m.visible=false;
        m.userData.finger=true;
        this.stones.push({bone,mesh:m,points:m.geometry.attributes.position.array as Float32Array});
        return m;
      };
      for(const k of [-1,0,1,2]){
        const thumb=k===2,outer=k===-1;
        const length=thumb?9.6:outer?10.3:k===0?13.05:11.9;
        const end=thumb?7.2:outer?7.15:k===0?9.3:8.25;
        const first=joint(thumb?7.8:7.2,length+2.5,thumb?8.3:7.7);
        const tip=joint(thumb?6.4:5.8,end+1.55,6.1);
        fingers.push({
          first,tip,length,end,thumb,
          root:thumb?new Vector3(-side*8.93,-8.12,-4.49):new Vector3(-side*k*7.35,-13.5,-6.55),
          splay:-side*(thumb?1.27:k*.53), delay:thumb?.25:k===1?0:k===0?.087:.18,
        });
      }
      this.hands.push({bone,fingers,permitted:false});
    }
  }

  clear(){
    this.reaching=false;
    for(const s of this.stones)s.mesh.visible=false;
  }

  update(skel:BossSkeleton,seconds:number){
    if(seconds<=0||seconds>=2.82){
      if(this.reaching)this.clear();
      return;
    }
    for(const hand of this.hands){
      const m=skel.bones[hand.bone].matrixWorld;
      v.setFromMatrixPosition(m);
      // Never unfurl onto someone descending to the low road. The full
      // reach also has to fit between the wrist and the edge of the world.
      if(!this.reaching){
        palm.set(0,-14,-7).applyMatrix4(m);
        const atTown=Math.hypot(palm.x-TOWN.x,palm.z-TOWN.z)<TOWN.r+27;
        const byPlayer=G.motor?.pos && v.distanceToSquared(G.motor.pos)<(reach+12)**2;
        hand.permitted=!atTown && !byPlayer;
      }
      if(Math.max(Math.abs(v.x),Math.abs(v.z))+reach>ZONE_HALF)hand.permitted=false;
      for(const finger of hand.fingers){
        const {root,first,tip,length,end,splay,delay,thumb}=finger;
        const t=seconds-delay;
        const lift=smooth(t/.88)*(1-smooth((t-1.65)/.86));
        const curl=smooth((t-.88)/.72);
        first.visible=tip.visible=hand.permitted&&lift>0;
        if(!first.visible)continue;
        // A delayed distal joint leaves a fan of lit gaps. The fingertips
        // gather first, then the stone closes from the base of the palm.
        const spread=splay*lift*(1-.48*curl);
        const proximal=lerp(4.053,(thumb?1.22:1.34)-.62*curl,lift);
        // The way back closes around the palm. Simply reversing the arc
        // here made the tips flash up a second time as the fist shut.
        const open=lerp(2.623,(thumb?1.56:1.09)-1.38*curl,smooth((t-.09)/.81));
        const distal=lerp(open,2.623-Math.PI*2,smooth((t-1.65)/.86));
        first.rotation.set(proximal,0,spread);
        tip.rotation.set(distal,0,spread*((thumb?.62:1.02)-.66*curl));
        v.set(0,-length,0).applyQuaternion(first.quaternion);
        first.position.copy(root).addScaledVector(v,.5);
        tip.position.copy(root).add(v);
        v.set(0,-end*.49,0).applyQuaternion(tip.quaternion);
        tip.position.add(v);
        first.updateMatrix();
        tip.updateMatrix();
      }
    }
    this.reaching=true;
  }
}
