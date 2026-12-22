/** A sunlit cloud deck fills the entire lower half of the sky. Towers are
 * world volumes, so the rider sees their far and near shoulders slide apart
 * as the Plank dives. Only the solar disc needs full pixel resolution. */
import { BackSide, HalfFloatType, LinearFilter, LessEqualDepth, Mesh, Object3D, ShaderMaterial, SphereGeometry, Vector3, WebGLRenderTarget } from 'three';
import type { Scene, PerspectiveCamera } from 'three';
import { GLSL_UNIFORMS, shared, withShared } from './shared.ts';
import { cloudBanks, cloudCurl, cloudFloor } from './cloudField.ts';
import { CLOUD_LIGHT } from './cloudLight.ts';
import { SKY_LIGHTS } from './transit.ts';
import type { Quality } from '../../cuts/types.ts';

const SCREEN=/* glsl */ `
varying vec2 vUv;
void main(){
  gl_Position=vec4(position.xy,0.,1.);
  vUv=position.xy*.5+.5;
}
`;
const DOME=/* glsl */ `
varying vec3 vDir;
void main(){
  vDir=position;
  vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
  gl_Position=p.xyww;
}
`;
const SKY=/* glsl */ `
${GLSL_UNIFORMS}
${SKY_LIGHTS}
uniform sampler2D tCloud;
uniform vec3 uEast;
uniform vec3 uNorth;
uniform vec3 uForward;
varying vec3 vDir;
void main(){
  vec3 ray=normalize(vDir);
  float sa=max(0.,dot(ray,uSunDir));
  // Project this pixel into the last volume integration. An overscan
  // margin lets a small look input move the sky at display frequency.
  vec2 uv=.5+.5*vec2(dot(ray,uEast),dot(ray,uNorth))/dot(ray,uForward);
  vec4 sky=texture2D(tCloud,uv);
  float disc=smoothstep(.99964,.99977,sa);
  float glare=1.64*pow(sa,520.)+1.34*pow(sa,2230.);
  vec3 color=uTide.x>.0001 ? transit(ray,sa,sky) : sky.rgb+sky.a*uSunColor*(disc*8.1+glare);
  gl_FragColor=vec4(color,1.);
}
`;

export class Sky {
  readonly group=new Object3D();
  private dome:Mesh;
  readonly light:ShaderMaterial;
  readonly skyTarget:WebGLRenderTarget;

  private readonly eye=new Vector3();
  private readonly forward=new Vector3();
  private readonly x=new Vector3();
  private readonly y=new Vector3();
  private readonly ray=new Vector3();
  private readonly east=new Vector3();
  private readonly north=new Vector3();
  private last=-1;
  private paint=-1;
  constructor(scene:Scene, opts:{cloudY:number;seed?:number}){
    shared.uCloudY.value=opts.cloudY;
    const seed=opts.seed??20261;
    this.skyTarget=new WebGLRenderTarget(4,4,{
      type:HalfFloatType,depthBuffer:false,minFilter:LinearFilter,magFilter:LinearFilter,
    });
    this.skyTarget.texture.name='Kitewick • scattering';
    this.light=new ShaderMaterial({
      vertexShader:SCREEN,fragmentShader:CLOUD_LIGHT,
      depthTest:false,depthWrite:false,
      uniforms:withShared({
        uTower:{value:cloudBanks(seed)},uSea:{value:cloudFloor(seed)},uCurl:{value:cloudCurl(seed)},
        uEye:{value:new Vector3()},uForward:{value:new Vector3()},
        uHoriz:{value:new Vector3()},uUp:{value:new Vector3()},uQuality:{value:1},
      }),
    });
    this.dome=new Mesh(new SphereGeometry(1,32,18),new ShaderMaterial({
      vertexShader:DOME,fragmentShader:SKY,uniforms:withShared({
        tCloud:{value:this.skyTarget.texture},uEast:{value:this.east},uNorth:{value:this.north},
        uForward:this.light.uniforms.uForward,
      }),
      side:BackSide,depthWrite:false,depthFunc:LessEqualDepth,
    }));
    this.dome.frustumCulled=false;
    this.dome.renderOrder=1000;
    this.group.add(this.dome);
    scene.add(this.group);
  }
  prepare(cam:PerspectiveCamera,q:Quality,tier:number){
    const u=this.light.uniforms;
    cam.updateWorldMatrix(true,false);
    const frame=cam.matrixWorld;
    const p=cam.projectionMatrix.elements;
    const eye=this.eye.setFromMatrixPosition(frame);
    const f=this.forward.setFromMatrixColumn(frame,2).negate();
    const x=this.x.setFromMatrixColumn(frame,0).multiplyScalar(1/p[0]);
    const y=this.y.setFromMatrixColumn(frame,1).multiplyScalar(1/p[5]);
    const quality=Math.max(0,(q.name==='high'?1:q.name==='mid'?.55:.18)-tier*.34);
    const res=shared.uResolution.value;
    const s=Math.min(.33+.25*quality,(512+552*quality)/Math.max(res.x,res.y));
    const w=Math.max(2,Math.round(res.x*s)),h=Math.max(2,Math.round(res.y*s));
    const age=shared.uTime.value-this.last;
    const range=eye.y-shared.uCloudY.value;
    // Reuse only while ALL four lens corners remain inside the old image.
    // Translation tolerance vanishes in the sea, where parallax is strong.
    const travel=Math.max(.002,Math.min(.66,(range-22)*.0024));
    if(this.last>=0 && age>=0 && age<(range<57?.033:.079)
      && this.paint===shared.uPaint.value && quality===u.uQuality.value
      && w===this.skyTarget.width && h===this.skyTarget.height
      && eye.distanceToSquared(u.uEye.value)<travel*travel){
      let fits=true;
      for(let i=-1;i<=1;i+=2)for(let j=-1;j<=1;j+=2){
        const r=this.ray.copy(f).addScaledVector(x,i).addScaledVector(y,j);
        const z=r.dot(u.uForward.value)*.986;
        if(Math.abs(r.dot(this.east))>z || Math.abs(r.dot(this.north))>z)fits=false;
      }
      if(fits)return false;
    }
    this.last=shared.uTime.value;this.paint=shared.uPaint.value;
    u.uEye.value.copy(eye);
    u.uForward.value.copy(f);
    u.uHoriz.value.copy(x).multiplyScalar(1.075);
    u.uUp.value.copy(y).multiplyScalar(1.075);
    this.east.copy(x).multiplyScalar(1/(x.lengthSq()*1.075));
    this.north.copy(y).multiplyScalar(1/(y.lengthSq()*1.075));
    this.skyTarget.setSize(w,h);
    u.uQuality.value=quality;
    return true;
  }
  update(pos:Vector3){
    this.dome.position.copy(pos);
    this.dome.updateMatrixWorld();
  }
}
