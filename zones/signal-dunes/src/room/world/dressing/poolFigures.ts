// Short reflected silhouettes share the bank draw. Read a sparse set of
// the actual bind samples after animation. Only the changing tail of each
// attribute is sent again, including on a change of clothes or a dismount.
import * as THREE from 'three';
import { reducedSkin } from '../../render/crowd.ts';

type Skin={samples:number[],indices:number[]};
const shapes=new WeakMap<THREE.BufferAttribute|THREE.InterleavedBufferAttribute,Skin>();

function silhouette(g:THREE.BufferGeometry) {
  const key=g.getAttribute('position');
  let proxy=shapes.get(key);
  if(proxy)return proxy;
  const sample=(pitch:number)=>{
    const cut=reducedSkin(g,pitch,false);
    const list=cut.index!.array;
    const ids=new Map<number,number>(),samples:number[]=[],indices:number[]=[];
    const faces=new Set<number>();
    for(let j=0;j<list.length;j+=3){
      // Suppress duplicate triangles between adjacent stitches collapsed
      // to one cell. Either winding contributes to a two-sided reflection.
      const a=list[j],b=list[j+1],c=list[j+2];
      const x=Math.min(a,b,c),z=Math.max(a,b,c),y=a+b+c-x-z;
      const code=(z*262144+y)*262144+x;
      if(faces.has(code))continue;
      faces.add(code);
      for(let k=j;k<j+3;k++){
        const s=list[k];
        let id=ids.get(s);
        if(id===undefined){
          id=samples.length;
          samples.push(s);
          ids.set(s,id);
        }
        indices.push(id);
      }
    }
    return {samples,indices};
  };
  proxy=sample(.119);
  if(proxy.indices.length>2250)proxy=sample(.228);
  shapes.set(key,proxy);
  return proxy;
}

type Buffer=THREE.BufferAttribute;
const scratch=new THREE.Vector3();

export class PoolFigures {
  private p:Buffer;
  private tint:Buffer;
  private i:Buffer;
  private next=0;
  private count=0;
  private readonly frustum=new THREE.Frustum();
  private readonly m=new THREE.Matrix4();
  private readonly sphere=new THREE.Sphere();
  bodies=0;

  private base: number;
  private max: number;
  constructor(geom:THREE.BufferGeometry,base:number,max:number){ this.base = base; this.max = max;
    this.p=geom.getAttribute('position') as Buffer;
    this.tint=geom.getAttribute('aPigment') as Buffer;
    this.i=geom.index!;
    this.p.setUsage(THREE.DynamicDrawUsage);
    this.tint.setUsage(THREE.DynamicDrawUsage);
  }

  begin(lens:THREE.Camera,flip:THREE.Matrix4,count:number) {
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(lens.projectionMatrix,lens.matrixWorldInverse).multiply(flip));
    this.next=this.base;
    this.count=count;
    this.bodies=0;
  }

  near(pos:THREE.Vector3,radius:number) {
    this.sphere.center.copy(pos);
    this.sphere.center.y+=radius*.4;
    this.sphere.radius=radius;
    return this.frustum.intersectsSphere(this.sphere);
  }

  readonly include=(node:THREE.Object3D)=>{
    const body=node as THREE.SkinnedMesh;
    if(!body.isSkinnedMesh || this.bodies>=7)return;
    const g=body.geometry;
    if(!g.index||!g.attributes.color||!g.attributes.skinWeight||g.groups.length||g.index.count<156)return;
    const shape=silhouette(g);
    if(this.next+shape.samples.length>this.p.count || this.count+shape.indices.length>this.max)return;
    body.updateWorldMatrix(true,false);
    body.updateMatrixWorld(true);
    const col=g.getAttribute('color');
    for(const i of shape.indices)this.i.array[this.count++]=this.next+i;
    for(const i of shape.samples){
      body.getVertexPosition(i,scratch).applyMatrix4(body.matrixWorld);
      this.p.setXYZ(this.next,scratch.x,scratch.y,scratch.z);
      this.tint.setXYZ(this.next,col.getX(i),col.getY(i),col.getZ(i));
      this.next++;
    }
    this.bodies++;
  };

  end(staticCount:number) {
    if(this.count===staticCount)return this.count;
    // A newly visible static cell may also have dirtied the start of
    // the index stream. Preserve that range when adding this one.
    this.i.addUpdateRange(staticCount,this.count-staticCount);
    this.i.needsUpdate=true;
    for(const attr of [this.p,this.tint]){
      attr.clearUpdateRanges();
      attr.addUpdateRange(this.base*3,(this.next-this.base)*3);
      attr.needsUpdate=true;
    }
    return this.count;
  }
}
