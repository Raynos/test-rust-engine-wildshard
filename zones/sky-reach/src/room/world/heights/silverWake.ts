import { BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Mesh, ShaderMaterial, Vector3 } from 'three';

/** The train sheds a fine glowing trace at each light in the fork.
 * Keep a short history in world space so it follows the arc the tail
 * actually took, including the tip's little sideways figure eight. */
const samples=24, threads=6, step=1/37;
const vert=/* glsl */`
attribute vec3 aFlow;
attribute vec3 aKnot;
varying vec3 vKnot;
varying float vAlpha;
void main(){
  vec3 d=cameraPosition-position;
  vec3 side=normalize(cross(d,aFlow)+vec3(.001));
  float age=aKnot.x;
  float width=aKnot.z*(.131+.246*age);
  vec3 wp=position+side*(aKnot.y*width);
  vKnot=aKnot;
  vAlpha=smoothstep(2.9,7.2,length(d))*(1.-smoothstep(44.,70.,length(d)));
  gl_Position=projectionMatrix * viewMatrix * vec4(wp,1.);
}
`;
const frag=/* glsl */`
varying vec3 vKnot;
varying float vAlpha;
uniform float uAge;
uniform float uStrength;
void main(){
  float along=vKnot.x;
  float side=abs(vKnot.y);
  float fine=1.-smoothstep(.024,.178,side);
  float glitter=pow(max(0.,sin(43.*along-uAge*61.)),6.);
  float glow=.41*(1.-smoothstep(.01,1.,side));
  float ink=(.69+.31*glitter)*fine+glow;
  float opacity=vAlpha*uStrength*(1.-smoothstep(.10,.992,along))*min(1.,ink);
  vec3 col=mix(vec3(.032,1.81,1.54),vec3(3.55,2.74,1.57),fine*glitter*.78+fine*.14);
  gl_FragColor=vec4(col,opacity*.81);
}
`;

export class SilverWake {
  private readonly pos=new BufferAttribute(new Float32Array(samples*threads*6),3).setUsage(DynamicDrawUsage);
  private readonly tan=new BufferAttribute(new Float32Array(samples*threads*6),3).setUsage(DynamicDrawUsage);
  private readonly last=new Float32Array(threads).fill(-1);
  private readonly trail=Array.from({length:samples*threads},()=>new Vector3());
  private readonly tip=new Vector3();
  private readonly d=new Vector3();
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  constructor(){
    const geo=new BufferGeometry();
    const knot=new BufferAttribute(new Float32Array(samples*threads*6),3);
    const idx:number[]=[];
    for(let i=0;i<samples*threads;i++){
      const s=i%samples,at=2*i;
      const width=i<2*samples?1.24:.66;
      knot.setXYZ(at,s/(samples-1),-1,width);
      knot.setXYZ(at+1,s/(samples-1),1,width);
      if(s)idx.push(at-2,at-1,at,at-1,at+1,at);
    }
    geo.setIndex(idx);
    geo.setAttribute('position',this.pos);
    geo.setAttribute('aFlow',this.tan);
    geo.setAttribute('aKnot',knot);
    this.mesh=new Mesh(geo,new ShaderMaterial({
      vertexShader:vert,fragmentShader:frag,side:DoubleSide,transparent:true,depthWrite:false,
      uniforms:{uAge:{value:0},uStrength:{value:0}},
    }));
    this.mesh.frustumCulled=false;
    this.mesh.renderOrder=3;
    this.mesh.name='Bellwing • silver thread';
  }
  dispose(){
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
  before(t:number,strength:number){
    if(t<this.mesh.material.uniforms.uAge.value)this.last.fill(-1);
    this.mesh.material.uniforms.uAge.value=t;
    this.mesh.material.uniforms.uStrength.value=strength;
    this.mesh.visible=strength>.015;
  }

  pair(f:Mesh,index:number,t:number,beat:number){
    const {tip,d,trail,pos,tan}=this;
    const fraction=1.005;
    const x=.178+.482*fraction+.085*Math.sin(3.83*Math.PI*fraction);
    const z=-2.169-6.239*fraction;
    const u=(-z-2.38)/6.7;
    const phase=beat*1.56-(-z-2.38)*.84;
    const y=.079-.386*fraction-.114*Math.sin(fraction*7)+u*(.83*Math.sin(phase)-.32);
    for(let j=0;j<2;j++){
      const id=index*2+j,a=id*samples;
      tip.set((j?x:-x)+u*(.72*Math.cos(phase*.81)+.32*Math.sin(phase*1.23)),y,z);
      tip.multiplyScalar(f.scale.x).applyQuaternion(f.quaternion).add(f.position);
      if(!f.visible||this.last[id]<0||t-this.last[id]>.121||tip.distanceToSquared(trail[a])>3.8**2){
        for(let k=0;k<samples;k++)trail[a+k].copy(tip);
        this.last[id]=t;
      }else if(t-this.last[id]>=step){
        for(let k=samples-1;k>0;k--)trail[a+k].copy(trail[a+k-1]);
        this.last[id]=t;
      }
      trail[a].copy(tip);
      for(let k=a;k<a+samples;k++){
        d.subVectors(trail[Math.max(a,k-1)],trail[Math.min(a+samples-1,k+1)]).normalize();
        const p=trail[k];
        for(let ix=k*2;ix<k*2+2;ix++){
          pos.setXYZ(ix,p.x,p.y,p.z);
          tan.setXYZ(ix,d.x,d.y,d.z);
        }
      }
    }
    pos.needsUpdate=tan.needsUpdate=true;
  }
}
