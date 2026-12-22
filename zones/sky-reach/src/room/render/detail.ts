import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, UnsignedByteType } from 'three';
import { Rng } from '../util/rng.ts';

const TAU = Math.PI*2;
const size = 512;
const byte = (n:number)=>Math.max(0,Math.min(255, Math.round(n*255)));
const wrap = (n:number)=>n & (size-1);
const at = (x:number,y:number)=>wrap(x)+wrap(y)*size;

// Generate one tiling four-channel plate. R = broad changes of tone, G = stone
// fissures and sediment, B = chips in the road, A = split cedar and knots.
// Build in texture space once. Mipmaps do the distance filtering for us.
function bakePlate(){
  const rng = new Rng(0x455848);
  const plate = new Uint8Array(size*size*4);
  const field = new Float32Array(size*size);
  const noise = new Float32Array(size*size);
  const lattice = new Float32Array(256*256);
  for(let i=0;i<lattice.length;i++)lattice[i]=rng.next()-.5;
  const fade = (f:number)=>f*f*(3-2*f);
  for (let n=4;n<=256;n*=2) {
    const scale=n/size,mask=n-1;
    const weight = Math.pow(4/n,.58);
    for(let y=0;y<size;y++){
      const j = (y*scale)|0, ay=fade(y*scale-j);
      const a = j*n,b = ((j+1)&mask)*n;
      for(let x=0;x<size;x++){
        const i=(x*scale)|0, ax=fade(x*scale-i), k=(i+1)&mask;
        const v=(lattice[a+i]*(1-ax)+lattice[a+k]*ax)*(1-ay)+(lattice[b+i]*(1-ax)+lattice[b+k]*ax)*ay;
        const p=y*size+x;
        field[p] += v*weight;
        noise[p] += v*Math.min(.33,n*.006);
      }
    }
  }
  // Sediment and chips. A pair of lobes prevents the telltale round edge
  // of a noise threshold when running across a broad patch of bare earth.
  for(let p=0;p<field.length;p++){
    const nx=field[p], grain=rng.next()-.5;
    plate[4*p]=byte(.5+.73*nx+.09*noise[p]);
    const fault = Math.max(0,1-Math.abs(nx+.09*noise[p]-.03)*41);
    const ash = Math.max(0,1-Math.abs(nx+.13*noise[p]+.18)*26);
    plate[4*p+1]=byte(.54+.73*noise[p]+.13*nx+.17*grain-.26*fault+.19*ash);
    plate[4*p+2]=byte(.50+.066*grain+.048*noise[p]);
  }
  for(let k=0;k<3900;k++){
    const x=rng.int(0,size-1),y=rng.int(0,size-1);
    const r=1.1+6*Math.pow(rng.next(),4);
    const theta=rng.next()*TAU,c=Math.cos(theta),s=Math.sin(theta);
    const t=r*rng.range(.44,.87);
    const tone=(rng.chance(.58)?1:-1)*rng.range(.15,.43);
    const reach=Math.ceil(r);
    for(let i=-reach;i<=reach;i++)for(let j=-reach;j<=reach;j++){
      const u=(i*c+j*s)/r, v=(j*c-i*s)/t, p=at(x+i,y+j);
      const d=u*u+v*v+u*u*v*v+noise[p]*.54;
      if(d<1)plate[p*4+2]=byte(.50+tone*Math.min(1,1.55-1.15*d)+noise[p]*.055);
    }
  }
  // Fibres run along U. Annual rings bend around the darker heart of a knot.
  const knots=new Float32Array(field.length);
  const heart=new Float32Array(field.length);
  for(let k=0;k<10;k++){
    const x=rng.int(0,size-1),y=rng.int(0,size-1);
    const w=rng.range(20,52),h=rng.range(9,23);
    for(let i=-100;i<=100;i++)for(let j=-55;j<=55;j++){
      const p=at(x+i,y+j), u=i/w,v=j/h+.14*Math.sin(i*.046);
      const d=u*u+v*v;
      if(d>4)continue;
      knots[p]+=v*Math.exp(-1.3*d)*h*1.35;
      heart[p]+=Math.max(0,1-3*d)*.42+Math.max(0,1-Math.abs(d-.43)*11)*.18;
    }
  }
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const p=at(x,y);
    const drift=field[p]*6.5+1.25*Math.sin(TAU*x/size+.09*y+field[p]*2);
    const v=y+drift-knots[p]+.26*noise[p];
    const bands=Math.sin(v*TAU*18/size+field[p]*1.1);
    const stripe=Math.sin(v*TAU*63/size+bands*2.76+noise[p]*.72);
    const fibre=Math.sin(v*TAU*135/size+bands*5.13);
    const vein=Math.pow(Math.max(0,stripe),5);
    const fleck=rng.next()-.5;
    plate[p*4+3]=byte(.55+.098*bands-.152*vein+.052*fibre+.088*noise[p]+.104*fleck-heart[p]);
  }
  const tex=new DataTexture(plate,size,size,RGBAFormat,UnsignedByteType);
  tex.name='Cedar, scree and feldspar';
  tex.generateMipmaps=true;
  tex.wrapS=tex.wrapT=RepeatWrapping;
  tex.magFilter=LinearFilter;
  tex.minFilter=LinearMipmapLinearFilter;
  tex.anisotropy=4;
  tex.needsUpdate=true;
  return tex;
}
let plate:DataTexture|undefined;
export const detailPlate=()=>plate??=bakePlate();

export const SURFACE = /* glsl */`
uniform sampler2D uDetailPlate;
vec3 bumped(vec3 N,vec3 wp,float h,float amp){
  // Screen-space surface gradient, valid on skin, the rotating ship and
  // instanced plants. Filter the derivative as the footprint gets large.
  vec3 dx=dFdx(wp), dy=dFdy(wp);
  vec3 t=cross(dy,N),b=cross(N,dx);
  float d=dot(dx,t);
  vec3 g=sign(d)*(dFdx(h)*t+dFdy(h)*b);
  return normalize(N-clamp(g*amp/max(1e-7,abs(d)),vec3(-.28),vec3(.28)));
}
float stoneField(vec3 lp,vec3 n){
  vec3 a=n*n; a*=a;
  a/=max(.001,a.x+a.y+a.z);
  vec3 field=vec3(texture2D(uDetailPlate,lp.zy).g,texture2D(uDetailPlate,lp.xz).g,texture2D(uDetailPlate,lp.xy).g);
  return dot(field,a);
}
// White light on varnish. Metal takes the tint of its albedo and reflects
// distinct strips of cool sky, bright horizon and dark deck at grazing angles.
vec3 finishSurface(vec3 N,vec3 V,vec3 base,float shadow,float ambient,float metal,float roughness,float gloss){
  vec3 h=normalize(V+uSunDir);
  float nl=max(0.,dot(N,uSunDir));
  float nh=max(0.,dot(N,h));
  float nv=max(.02,dot(N,V));
  float vh=max(0.,dot(h,V));
  float geom=min(.32,dot(fwidth(N),vec3(.36)));
  float r=min(1.,roughness+geom);
  float a2=r*r; a2*=a2;
  float t=nh*nh*(a2-1.)+1.;
  float D=a2/(3.14159*t*t+.00001);
  float G=0.5/max(1e-3,mix(2.*nl*nv,nl+nv,r*r));
  vec3 f0=mix(vec3(.035),mix(base,sqrt(base),.46),metal);
  vec3 fres=f0+(1.-f0)*pow(max(0.,1.-vh),5.);
  vec3 spec=min(vec3(5.),D*G*fres*nl*uSunColor)*shadow;
  vec3 R=reflect(-V,N);
  float horizon=1.-smoothstep(.05,.21+r*.22,abs(R.y-.10));
  vec3 room=mix(uAmbGround*.62,uAmbSky*1.16,smoothstep(-.19,.28,R.y));
  room+=horizon*mix(uFogAway*.47,uFogSun*.91,max(dot(R,uSunDir),0.));
  vec3 env=room*(f0+(max(vec3(1.-r),f0)-f0)*pow(1.-min(1.,nv),5.));
  return (spec+env*ambient*.92)*gloss;
}
`;
