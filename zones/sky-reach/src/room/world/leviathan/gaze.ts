import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, ShaderMaterial, Vector3 } from 'three';
import type { Group } from 'three';
import { GLSL_COMMON, withShared } from '../../render/shared.ts';
import { LAYER_SHADOW } from '../../../cuts/engine.ts';
import { damp, smoothstep } from '../../util/noise.ts';
import { skinPoint } from './shape.ts';
import type { World } from '../world.ts';

const VERT = /* glsl */ `
uniform float uBlink;
attribute vec3 aRadial;
varying vec2 vEye;
varying vec3 vNormal;
varying vec3 vWorld;
void main(){
  float x=uv.x;
  float y=uv.y;
  // The eye surface grows straight out of the facial loft. The lower lid
  // follows a little way up when the heavier upper lid comes down.
  float r=length(uv*vec2(1.08,1.12));
  float slope=-.191*x-.078;
  float h=.75*sqrt(max(0.,1.-2.36*x*x));
  float upper=slope+mix(-.046,.489*h+.026,uBlink);
  float lower=slope+mix(-.046,-.401*h-.025,uBlink);
  float blend=1.-smoothstep(.59,1.,r);
  float cornea=max(0.,1.-dot(uv*vec2(1.41,1.52),uv*vec2(1.41,1.52)));
  float ridge=exp(-34.*pow(abs(y-upper-.18),2.))*.82*blend;
  float rim=exp(-117.*pow(abs(y-lower+.063),2.))*.14*blend;
  vec3 p=position+aRadial*(.24*blend+ridge+rim+1.04*cornea-.105);
  vec4 world=modelMatrix*vec4(p,1.);
  vWorld=world.xyz;
  vNormal=mat3(modelMatrix)*aRadial;
  vEye=uv;
  gl_Position=projectionMatrix*viewMatrix*world;
}
`;
const FRAG = /* glsl */ `
${GLSL_COMMON}
uniform float uBlink;
uniform float uSide;
uniform vec2 uAim;
varying vec2 vEye;
varying vec3 vNormal;
varying vec3 vWorld;

void main(){
  vec2 q=vEye;
  float x=q.x;
  float y=q.y;
  float slope=-.191*x-.078;
  float h=.75*sqrt(max(0.,1.-2.36*x*x));
  float upper=slope+mix(-.046,.489*h+.026,uBlink);
  float lower=slope+mix(-.046,-.401*h-.025,uBlink);
  float edge=min(upper-y,y-lower);
  float lid=min(edge,.61-abs(x));
  float sclera=smoothstep(-.009,.009,lid)*smoothstep(.007,.09,uBlink);
  float crease=abs(y-upper);
  float r=length(q);
  float l=length(vec2(q.x,q.y*.91));
  float groove=exp(-1100.*pow(abs(y-upper-.248),2.))*.62;
  float weight=1.-smoothstep(.68,.94,abs(x));
  vec3 N=normalize(cross(dFdx(vWorld),dFdy(vWorld)));
  vec3 V=normalize(cameraPosition-vWorld);
  vec3 n=normalize(mix(N,normalize(vNormal),.39));
  float shadow=getShadow(vWorld,n);
  float vein=vnoise(22.*q+vnoise(3.*q));
  float mottle=vnoise3(vec3(q*4.7,3.1+vein*.23));
  vec3 skin=mix(vec3(.023,.107,.152),vec3(.067,.315,.334),mottle);
  skin*=.83+vein*.31;
  float mid=1.-smoothstep(.41,.71,r);
  skin=mix(skin,vec3(.028,.044,.08),mid*.65);
  skin*=1.-groove*weight;
  float water=1.-smoothstep(.021,.034,abs(edge+.058));
  float rim=water*weight*(1.-smoothstep(.53,.655,abs(x)));
  skin=mix(skin,vec3(.71,.368,.143),rim*.71);
  float arc=length(vec2(x*.95,(y+.04)*1.06));
  float line=1.-smoothstep(.009,.026,abs(arc-.685));
  float gold=1.-smoothstep(.008,.015,abs(arc-.79));
  float fleck=(1.-smoothstep(.012,.042,abs(arc-.757)))*smoothstep(.39,.88,cos(atan(y+.04,x)*35.));
  float fold=1.-smoothstep(.013,.023,abs(y-.48-.24*sqrt(max(0.,1.-x*x))+.2*x));
  skin*=1.-fold*.52*weight;
  float adorn=smoothstep(-.24,.17,x-y*.73)*(line+fleck);
  skin=mix(skin,vec3(.8,.43,.13),gold*smoothstep(.13,.63,x-y*.7));
  skin=mix(skin,vec3(.014,.007,.022),(1.-smoothstep(.02,.091,abs(lid)))*weight);
  vec3 face=shadeToon(skin,n,vWorld,1.,.22,0.,shadow)+vec3(.09,1.22,1.43)*adorn;
  vec2 p=(q-uAim)*vec2(1.07,.831);
  float d=length(p);
  float angle=atan(p.y,p.x);
  float radial=vnoise(vec2(angle*28.,d*7.));
  float ripple=sin(angle*61.+vnoise(p*29.)*.67);
  vec3 iris=mix(vec3(.24,.037,.006),vec3(.98,.501,.068),radial*.62+ripple*.084+.23);
  float ring=1.-smoothstep(.018,.047,abs(d-.369));
  iris*=.71+.46*ring-.72*smoothstep(.419,.477,d);
  iris+=vec3(.84,.42,.079)*(.12+.48*ring)*smoothstep(.04,.37,-p.y);
  vec3 white=mix(vec3(.05,.019,.028),vec3(.535,.326,.167),smoothstep(.008,.13,edge));
  vec3 orb=mix(iris,white,smoothstep(.473,.481,d));
  float pupil=length(p*vec2(1.,.93));
  orb=mix(vec3(.005,.004,.016),orb,smoothstep(.292,.309,pupil));
  float dim=.4+.6*smoothstep(.04,.25,upper-y);
  vec3 eye=orb*(uSunColor*shadow*.22+.65)*dim;
  float waterline=1.-smoothstep(.0,.018,abs(y-lower-.028));
  eye+=vec3(.54,.69,.63)*waterline*.65;
  // Two broad windows of sky and a sharper reflection of the sun.
  float sky=smoothstep(-.07,.23,p.y+.26*p.x*uSide);
  eye+=vec3(.076,.132,.185)*sky*dim;
  vec3 R=reflect(-V,n);
  eye+=vec3(2.14,1.78,.91)*pow(max(0.,dot(R,uSunDir)),107.)*shadow;
  vec2 glint=p-vec2(-.142*uSide,.082);
  float flash=length(glint*vec2(.86,1.2));
  eye+=vec3(2.98,2.67,2.08)*(1.-smoothstep(.052,.065,flash));
  eye+=vec3(.8,1.21,1.41)*(1.-smoothstep(.035,.044,length(p-vec2(.186*uSide,-.142))));
  vec3 c=mix(face,eye,sclera);
  gl_FragColor=vec4(applyFog(c,vWorld),1.);
}
`;

const latitude=.135, fraction=.125;
const V = (x: number, y: number, z: number) => new Vector3(x,y,z);

/** A curved patch for each socket, seated on the actual cheek. */
function socket(side: number) {
  const g = new BufferGeometry();
  const pos: number[] = [], uv: number[] = [], indices: number[] = [], radial: number[] = [];
  const cols=48, rows=38;
  for(let i=0;i<=rows;i++) for(let j=0;j<=cols;j++){
    const x=2*j/cols-1, y=2*i/rows-1;
    const s=fraction+x*.032;
    const angle=latitude+y*.328;
    const p=skinPoint(s,angle,side);
    const horizontal=skinPoint(s+.002,angle,side).sub(p);
    const up=skinPoint(s,angle+.016,side).sub(p);
    const outward=horizontal.cross(up).normalize().multiplyScalar(side);
    radial.push(...outward.toArray());
    pos.push(...p.toArray());
    uv.push(x,y);
    const k=i*(cols+1)+j;
    if(i<rows && j<cols) indices.push(k,k+1,k+cols+1,k+1,k+cols+2,k+cols+1);
  }
  g.setIndex(indices);
  g.setAttribute('position',new BufferAttribute(new Float32Array(pos),3));
  g.setAttribute('uv',new BufferAttribute(new Float32Array(uv),2));
  g.setAttribute('aRadial',new BufferAttribute(new Float32Array(radial),3));
  g.computeBoundingSphere();
  g.boundingSphere!.radius+=2;
  return g;
}

export function letHimSee(parent: Group, world: World) {
  const eyes=[-1,1].map(side=>{
    const anchor=skinPoint(fraction,latitude,side);
    const aim={x:-.11,y:.005};
    const open={value:1};
    const geometry=socket(side);
    const surface=new ShaderMaterial({
      vertexShader:VERT,fragmentShader:FRAG,side:DoubleSide,
      uniforms:withShared({uSide:{value:side},uBlink:open,uAim:{value:aim}}),
    });
    const eye=new Mesh(geometry,surface);
    eye.name='Old Mossback • amber eye';
    eye.layers.enable(LAYER_SHADOW);
    parent.add(eye);
    return {anchor,eye,aim,open,side};
  });
  const player=V(0,0,0),centre=V(0,0,0);
  world.onView.push(camera=>{
    centre.set(0,-16,51).applyMatrix4(parent.matrixWorld);
    for(const {eye} of eyes) eye.visible=camera.distanceToSquared(centre)<350**2;
  });
  return (dt: number,t: number,rider: Vector3)=>{
    player.copy(rider);
    parent.worldToLocal(player);
    for(const {anchor,aim,open,side} of eyes){
      const d=player.distanceTo(anchor);
      const turns=smoothstep(57,13,d)*smoothstep(-6,3,(player.x-anchor.x)*side);
      const x=-(player.z-anchor.z)/Math.max(1,d);
      const y=(player.y-anchor.y)/Math.max(1,d);
      aim.x=damp(aim.x,-.08+.205*turns*x+.016*Math.sin(t*.57),3.2,dt);
      aim.y=damp(aim.y,-.078+.151*turns*y+.02*Math.cos(t*.42),3.2,dt);
      const blink=(t+side*.057+4.9)%11.34;
      open.value=1-smoothstep(.03,.46,blink)*(1-smoothstep(.56,1.16,blink));
    }
  };
}
