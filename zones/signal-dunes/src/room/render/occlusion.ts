import * as THREE from 'three';

// The view hidden by a convex solid is bounded by its near faces and
// the planes through the eye and the silhouette edges. Test whole bounds
// against every plane. One exposed corner is enough to keep the draw.
const a=new THREE.Vector3(),b=new THREE.Vector3(),n=new THREE.Vector3();
export class Solid {
  private readonly axes:THREE.Vector3[];
  private readonly h:number[];
  private readonly side=new Int8Array(3);
  private readonly faces=Array.from({length:9},()=>new THREE.Plane());
  private count=0;
  readonly centre:THREE.Vector3;
  constructor(x:number,y:number,z:number,hx:number,hy:number,hz:number,yaw=0) {
    this.centre=new THREE.Vector3(x,y,z);
    this.h=[hx,hy,hz];
    const c=Math.cos(yaw),s=Math.sin(yaw);
    this.axes=[new THREE.Vector3(c,0,-s),new THREE.Vector3(0,1,0),new THREE.Vector3(s,0,c)];
  }

  project(eye:THREE.Vector3,near:number) {
    this.count=0;
    a.subVectors(eye,this.centre);
    const {side,h,axes,faces}=this;
    let outside=0;
    for(let i=0;i<3;i++){
      const d=a.dot(axes[i]);
      side[i]=d>h[i]?1:d<-h[i]?-1:0;
      if(!side[i])continue;
      outside=Math.max(outside,Math.abs(d)-h[i]);
      // An inward normal puts the far half-space at positive distance.
      n.copy(axes[i]).multiplyScalar(-side[i]);
      faces[this.count++].set(n,h[i]-n.dot(this.centre));
    }
    if(outside<near+.15){this.count=0;return false;}
    for(let i=0;i<3;i++){
      const j=(i+1)%3,k=(i+2)%3;
      for(let u=-1;u<=1;u+=2)for(let v=-1;v<=1;v+=2){
        if((side[j]===u)===(side[k]===v))continue;
        b.copy(a).negate().addScaledVector(axes[j],u*h[j]).addScaledVector(axes[k],v*h[k]);
        n.crossVectors(axes[i],b).normalize();
        if(n.dot(a)>0)n.negate();
        faces[this.count++].setFromNormalAndCoplanarPoint(n,eye);
      }
    }
    return true;
  }

  hides({min,max}:THREE.Box3) {
    for(let i=this.count-1;i>=0;i--){
      const {normal:v,constant:c}=this.faces[i];
      const lo=v.x*(v.x<0?max.x:min.x)+v.y*(v.y<0?max.y:min.y)+v.z*(v.z<0?max.z:min.z);
      if(lo+c<.025)return false;
    }
    return this.count>0;
  }
}

const registered=new WeakMap<THREE.Object3D,{owner:THREE.Group; solids:Solid[]}>();
export function registerBuildings(parent:THREE.Object3D,owner:THREE.Group,solids:Solid[]){
  if(solids.length)registered.set(parent,{owner,solids});
}
const enabled=new WeakMap<THREE.Camera,Solid[]>();
export function projectBuildings(scene:THREE.Scene,cam:THREE.PerspectiveCamera){
  const site=registered.get(scene);
  let list=enabled.get(cam);
  if(!list)enabled.set(cam,list=[]);
  list.length=0;
  if(!site || !site.owner.visible || site.owner.parent!==scene)return;
  // The square is static. Protect the continuous high-detail part of
  // the kit even if the camera zooms out and the props change level.
  for(const box of site.solids)if(box.centre.distanceToSquared(cam.position)<18*18 && box.project(cam.position,cam.near))list.push(box);
}
export function blockers(camera:THREE.Camera){return enabled.get(camera);}
export function hidden(bounds:THREE.Box3,volumes:Solid[]) {
  for(let i=0;i<volumes.length;i++)if(volumes[i].hides(bounds))return true;
  return false;
}
