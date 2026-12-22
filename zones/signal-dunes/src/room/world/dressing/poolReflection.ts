// The water sees the other side of the bank. Reuse each grove's last cut,
// the larger triangles of the actual market and one low bank profile.
// The reflected copy owns no colliders, lights, animation mixer or shadows.
import * as THREE from 'three';
import { G } from '../../core/g.ts';
import { U, ATMO_PARS } from '../../render/atmosphere.ts';
import { VisibleTiles } from '../../render/visibility.ts';
import type { Table } from '../../render/visibility.ts';
import { MASSIFS } from '../zone.ts';
import { dateAtlas } from './pinnae.ts';
import { PoolFigures } from './poolFigures.ts';

const options=new URLSearchParams(globalThis.location?.search);
const study=options.get('poolStudy');
const margin=.84;
type Ground={heightAt:(x:number,z:number)=>number};
type Patch={list:number[],bounds:THREE.Box3};

export class ShoreCopy {
  private vertices:number[]=[];
  private light:number[]=[];
  private tint:number[]=[];
  private detail:number[]=[];
  private patches=new Map<number,Patch>();

  readonly x: number;
  readonly z: number;
  readonly y: number;
  readonly radius: number;
  constructor(x:number, z:number, y:number, radius:number) { this.x = x; this.z = z; this.y = y; this.radius = radius;}

  private point(x:number,y:number,z:number,nx:number,ny:number,nz:number,
    r:number,g:number,b:number,glow=0,u=0,v=0,leaf=0) {
    const i=this.vertices.length/3;
    this.vertices.push(x,y,z);
    this.light.push(nx,ny,nz);
    this.tint.push(r,g,b);
    this.detail.push(glow,u,v,leaf);
    return i;
  }

  private a=new THREE.Vector3();
  private b=new THREE.Vector3();
  private c=new THREE.Vector3();
  private tri(i:number,j:number,k:number){
    const a=this.a.fromArray(this.vertices,3*i),b=this.b.fromArray(this.vertices,3*j),c=this.c.fromArray(this.vertices,3*k);
    const cell=Math.floor((a.x+b.x+c.x)/12)+1024*Math.floor((a.z+b.z+c.z)/12);
    let entry=this.patches.get(cell);
    if(!entry)this.patches.set(cell,entry={list:[],bounds:new THREE.Box3()});
    entry.list.push(i,j,k);
    entry.bounds.expandByPoint(a).expandByPoint(b).expandByPoint(c);
  }

  // Static dressing uses world coordinates in each batch. Skip distant
  // flecks and fringe but retain the small emissive glass of an oil lamp.
  read(source:THREE.Object3D){
    source.traverse(obj=>{
      const mesh=obj as THREE.Mesh & {palmTiles?:Table['tiles']};
      if(!mesh.isMesh)return;
      const g=mesh.geometry;
      const p=g.getAttribute('position'),n=g.getAttribute('normal'),t=g.getAttribute('color');
      const palm=g.getAttribute('aPalm'),s=g.getAttribute('aSurf'),uv=g.getAttribute('uv');
      if(!p||!n||!t||(!s&&!mesh.palmTiles))return;
      const glow=(i:number)=>{
        if(!s)return 0;
        const type=s.getX(i)%16;
        return type===10||type===11?0:s.getY(i)/32;
      };
      const ids=new Int32Array(p.count);
      const copy=(i:number)=>{
        if(ids[i])return ids[i]-1;
        const leaf=palm&&palm.getX(i)===2;
        const rush=palm&&palm.getX(i)>6.5;
        const j=this.point(p.getX(i),p.getY(i),p.getZ(i),
          n.getX(i),n.getY(i),n.getZ(i),t.getX(i),t.getY(i),t.getZ(i),
          glow(i),leaf?uv.getX(i):rush?palm.getZ(i):0,leaf?uv.getY(i):rush?palm.getW(i):0,
          leaf?palm.getY(i):rush?2+palm.getY(i):0);
        ids[i]=j+1;
        return j;
      };
      const edge=new THREE.Vector3(),side=new THREE.Vector3();
      const keep=(i:number,j:number,k:number)=>{
        if(Math.max(p.getY(i),p.getY(j),p.getY(k))<this.y-.09)return;
        const dx=p.getX(i)-this.x,dz=p.getZ(i)-this.z,d2=dx*dx+dz*dz;
        if(d2>49*49)return;
        if(!palm&&!glow(i)){
          edge.fromBufferAttribute(p,j).sub(this.a.fromBufferAttribute(p,i));
          side.fromBufferAttribute(p,k).sub(this.a);
          const width=.017+.00036*d2;
          if(edge.cross(side).lengthSq()<width*width)return;
        }
        this.tri(copy(i),copy(j),copy(k));
      };
      if(mesh.palmTiles) {
        for(const patch of mesh.palmTiles){
          const cut=patch.cuts?.[2];
          if(cut)for(let i=0;i<cut.length;i+=3)keep(cut[i],cut[i+1],cut[i+2]);
        }
      }else if(g.index){
        const a=g.index.array;
        for(let i=0;i<a.length;i+=3)keep(a[i],a[i+1],a[i+2]);
      }
    });
  }

  land(terrain:Ground) {
    const rim=[.49,.73,.82,.93,1.03,1.18,1.49,2.4,3.9];
    const stride=rim.length;
    let prev=-1;
    for(let j=0;j<=72;j++){
      const a=2*Math.PI*j/72,s=Math.sin(a),c=Math.cos(a);
      let now=0;
      for(let i=0;i<stride;i++){
        const x=this.x+this.radius*s*rim[i],z=this.z+this.radius*c*rim[i];
        const y=terrain.heightAt(x,z);
        const f=Math.max(.1,Math.min(1,(y-this.y)*.8));
        const id=this.point(x,y,z,-s*(1-f),.71,-c*(1-f),.37*f,.217*f,.123*f);
        if(!i)now=id;
        if(j&&i){
          this.tri(id-1,id,prev+i);
          this.tri(id-1,prev+i,prev+i-1);
        }
      }
      prev=now;
    }
    for(const m of MASSIFS){
      if(Math.hypot(m.x-this.x,m.z-this.z)>85)continue;
      const cs=Math.cos(m.rot),sn=Math.sin(m.rot);
      for(let j=0;j<=32;j++){
        const a=2*Math.PI*j/32,dx=Math.cos(a),dz=Math.sin(a);
        const x=m.rx*dx*cs-m.rz*dz*sn,z=m.rx*dx*sn+m.rz*dz*cs;
        const nx=dx*cs-dz*sn,nz=dx*sn+dz*cs;
        const r=.85+.05*Math.sin(a*7)+.04*Math.cos(a*11);
        this.point(m.x+x,this.y-.2,m.z+z,nx,.06,nz,.266,.129,.074);
        const k=this.point(m.x+r*x,m.top+.64*Math.sin(a*13),m.z+r*z,nx,.17,nz,.35,.183,.113);
        if(j){
          this.tri(k,k-1,k-2);
          this.tri(k-3,k-1,k-2);
        }
      }
    }
  }

  build(moving=0){
    const base=this.vertices.length/3;
    for(let i=0;i<moving;i++)this.point(0,0,0,0,1,0,0,0,0,0,0,0,-1);
    const geom=new THREE.BufferGeometry();
    geom.setAttribute('position',new THREE.Float32BufferAttribute(this.vertices,3));
    geom.setAttribute('normal',new THREE.Float32BufferAttribute(this.light,3));
    geom.setAttribute('aPigment',new THREE.Float32BufferAttribute(this.tint,3));
    geom.setAttribute('aMark',new THREE.Float32BufferAttribute(this.detail,4));
    const indices:number[]=[],tiles:Table['tiles']=[];
    for(const {list,bounds} of this.patches.values()){
      const start=indices.length;
      for(const i of list)indices.push(i);
      tiles.push({bounds:bounds.expandByScalar(.46),start,end:indices.length});
    }
    const source=new Uint32Array(indices.length+moving*6);
    source.set(indices);
    const batch=new VisibleTiles({source,tiles});
    geom.setIndex(batch.attribute);
    const figures=moving?new PoolFigures(geom,base,source.length):undefined;
    return {geom,batch,figures};
  }
}

// The mirrored geometry and the selecting frustum use this same matrix.
// Keeping a guard band lets a short wave pull an object in from off-screen.
export function reflectionMatrix(y:number,out=new THREE.Matrix4()) {
  return out.makeScale(1,-1,1).setPosition(0,2*y,0);
}

const VERT=/* glsl */`
attribute vec3 aPigment;
attribute vec4 aMark;
varying vec3 vTint, vW, vN;
varying vec4 vMark;
uniform vec4 uWind;
uniform float uTime;
void main(){
  vec3 p=position;
  if(aMark.w>0.){
    bool rush=aMark.w>1.5;
    float w=rush?aMark.w-2.:aMark.w;
    float front=dot(position.xz,uWind.xz)*.215-uTime*1.59;
    float g=front+w*1.84;
    float beat=sin(g)*.65+sin(g*1.71+1.62)*.35;
    float bend=(.33+.49*uWind.y+uWind.w)*w;
    float loose=rush?sin(3.63*front+aMark.y+position.y*2.14):0.;
    p.xz+=uWind.xz*(.33+.29*beat+.057*loose*aMark.z)*bend;
    p.y+=bend*(.16*beat+.061*loose)*aMark.z;
  }
  vMark=aMark;
  vW=p;
  vN=normal;
  vTint=aPigment;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}`;
const FRAG=/* glsl */`
precision highp float;
${ATMO_PARS}
varying vec3 vTint,vW,vN;
varying vec4 vMark;
uniform float uLevel;
uniform sampler2D uCrown;
void main(){
  if(vW.y<uLevel)discard;
  if(vMark.w>0. && vMark.w<1.5 && texture2D(uCrown,vMark.yz).a<.31)discard;
  vec3 n=normalize(vN);
  if(vMark.w<0.)n=normalize(cross(dFdx(vW),dFdy(vW)));
  vec3 sun=max(0.,dot(uSunDir,n))*uSunColor*objectShadow(vW,n);
  vec3 c=vTint*(atmoAmbient(n)*.72+sun+vMark.x*1.7);
  if(vMark.w>0. && vMark.w<1.5)c*=.68;
  gl_FragColor=vec4(atmoFog(c,vW),1.);
}`;

export const mirrorMargin=margin;
export function attachReflection(mesh:THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial>,
  source:THREE.Object3D[],x:number,z:number,y:number,r:number) {
  if(!G.stage||study==='sky'||G.quality.tier===0)return;
  const bank=new ShoreCopy(x,z,y,r);
  for(const group of source)bank.read(group);
  bank.land(G.terrain);
  const {geom,batch,figures}=bank.build(study==='empty'?0:G.quality.isMobile?1050:2120);
  const material=new THREE.ShaderMaterial({side:THREE.DoubleSide,vertexShader:VERT,fragmentShader:FRAG,
    uniforms:{...U,uLevel:{value:y},uCrown:{value:dateAtlas()}}});
  const reflected=new THREE.Mesh(geom,material);
  reflected.name='bank and grove';
  reflected.frustumCulled=false;
  reflected.matrixAutoUpdate=false;
  reflectionMatrix(y,reflected.matrix);
  reflected.matrixWorldNeedsUpdate=true;
  const scene=new THREE.Scene();
  scene.add(reflected);
  const lens=new THREE.Camera(),matrix=new THREE.Matrix4(),frustum=new THREE.Frustum();
  const box=new THREE.Box3(new THREE.Vector3(x-r,y-.08,z-r),new THREE.Vector3(x+r,y+.08,z+r));
  const target=new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,generateMipmaps:false});
  target.texture.name='pool';
  const clear=new THREE.Color();
  const scale=study==='half'?.5:study==='third'?.35:G.quality.isMobile?.35:.5;
  const u=mesh.material.uniforms;
  G.stage.late.push(()=>{
    const cam=G.camera;
    u.uReach.value=0;
    if(!mesh.visible||!mesh.parent||cam.position.y<=y||U.uUnderground.value>.95)return;
    const d=box.distanceToPoint(cam.position);
    if(d>=49)return;
    cam.updateMatrixWorld();
    matrix.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
    if(!frustum.setFromProjectionMatrix(matrix).intersectsBox(box))return;
    lens.matrix.copy(cam.matrixWorld);
    lens.matrixAutoUpdate=false;
    lens.matrixWorldNeedsUpdate=true;
    lens.updateMatrixWorld();
    lens.projectionMatrix.copy(cam.projectionMatrix);
    lens.projectionMatrix.elements[0]*=margin;
    lens.projectionMatrix.elements[5]*=margin;
    lens.projectionMatrixInverse.copy(lens.projectionMatrix).invert();
    batch.select(lens,reflected.matrix);
    let count=batch.count;
    if(figures){
      figures.begin(lens,reflected.matrix,count);
      const rig=G.playerRig;
      const reaches=(p:THREE.Vector3)=>(p.x-x)**2+(p.z-z)**2<(r+8)**2&&Math.abs(p.y-y)<7;
      if(rig?.body&&rig.group.visible&&reaches(rig.group.position)&&figures.near(rig.group.position,1.62))
        figures.include(rig.body.mesh);
      for(const actor of G.actors?.list??[]){
        if(!actor.root.visible||!reaches(actor.pos)||!figures.near(actor.pos,2.74))continue;
        actor.root.traverseVisible(figures.include);
      }
      count=figures.end(count);
      mesh.userData.reflectedBodies=figures.bodies;
    }
    if(!count)return;
    geom.setDrawRange(0,count);
    const viewport=G.render.post.sceneTarget;
    target.setSize(Math.max(1,Math.round(scale*viewport.width)),Math.max(1,Math.round(scale*viewport.height)));
    const renderer=G.renderer,alpha=renderer.getClearAlpha(),dest=renderer.getRenderTarget();
    renderer.getClearColor(clear);
    try{
      renderer.setRenderTarget(target);
      renderer.setClearColor(0,0);
      renderer.clear(true,true,false);
      renderer.render(scene,lens);
    }finally{
      renderer.setRenderTarget(dest);
      renderer.setClearColor(clear,alpha);
    }
    u.uReach.value=1-THREE.MathUtils.smoothstep(d,31,49);
    u.uReflection.value=target.texture;
  });
}
