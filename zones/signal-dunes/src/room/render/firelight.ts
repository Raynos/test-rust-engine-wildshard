// Local spill from a real burning pile. Static geometry gets a short range
// radial depth field, baked once. A skinned receiver reads exactly the same
// visibility as the stone behind it. No dynamic three lights or new passes.
import * as THREE from 'three';
import type { raycastWorld } from '../core/physics.ts';
import { smoothstep } from '../core/math.ts';

const arc = 80, rows = 23;
const range = 6.8;
const campSlots = 2, oilSlots = 4;
const slots = campSlots + oilSlots;
const points = Array.from({length:slots},()=>new THREE.Vector4(0,-1000,0,0));
const shadowBytes = new Uint8Array(arc*rows*slots);
const masks = new THREE.DataTexture(shadowBytes,arc,rows*slots,THREE.RedFormat);
masks.name = 'Campfire • first obstruction';
masks.wrapS = THREE.RepeatWrapping;
masks.magFilter = masks.minFilter = THREE.LinearFilter;
masks.needsUpdate = true;
export const FIRE_LIGHT = {
  uHearth: {value:points},
  // The channel is short lived and has no baked occlusion texture.
  uDischarge: {value:new THREE.Vector4(0,0,0,0)},
  uFireRange: {value:masks},
  uHearthCount: {value:0},
  uOilCount: {value:0},
  uOilSpread: {value:new THREE.Vector4(0,0,0,0)},
};

export const HEARTH_PARS = /* glsl */ `
uniform vec4 uDischarge;
uniform vec4 uHearth[${slots}];
uniform sampler2D uFireRange;
uniform int uHearthCount;
uniform int uOilCount;
uniform vec4 uOilSpread;
vec3 firelight(vec3 p, vec3 n){
  vec3 light = vec3(0.);
  if(uDischarge.w>0.){
    vec3 toArc=uDischarge.xyz-p;
    float d2=dot(toArc,toArc);
    if(d2<25.){
      float fall=1.-smoothstep(1.,25.,d2);
      float face=clamp(.19+.81*dot(n,toArc)*inversesqrt(.04+d2),0.,1.);
      light+=vec3(.28,.68,1.41)*(fall*face*uDischarge.w/(d2+.74));
    }
  }
  for(int k=0;k<${slots};k++){
    if(k>=uHearthCount+uOilCount) break;
    bool lamp=k>=uHearthCount;
    int i=lamp ? k-uHearthCount+${campSlots} : k;
    vec3 d=p-uHearth[i].xyz;
    float r2=dot(d,d);
    // The two high-output gate lamps throw a broad pool across the
    // charge. A larger effective source softens the hot spot under it.
    // Use the wick size before flicker, dusk or distance dim the light.
    float broad=lamp ? uOilSpread[i-${campSlots}] : 0.;
    float reach=lamp?4.8+1.87*broad:${range};
    if(r2>=reach*reach)continue;
    float r=sqrt(max(.0001,r2));
    vec3 ray=d/r;
    float row=clamp(asin(clamp(ray.y,-1.,1.))/3.14159265+.5,.5/${rows}.,1.-.5/${rows}.);
    float az=atan(ray.z,ray.x+1.e-6);
    vec2 uv=vec2(az/6.2831853+.5, (float(i)+row)/${slots}.);
    float depth=texture2D(uFireRange,uv).r*${range};
    float bias=.074+.019*r2;
    float vis=1.-smoothstep(depth+bias,depth+bias+.14+.038*r,r);
    float envelope=1.-smoothstep(lamp ? 1.25+1.27*broad : 2.1,reach,r);
    float wrap=clamp((dot(n,-ray)+.27)*.86,0.,1.);
    // A small bounce survives under an arm. Starve the blue channel
    // close to the bed, keep the core itself pale.
    float energy=vis*envelope*(.08+.92*wrap)*uHearth[i].w/(r2+.46+3.41*broad);
    if(lamp){
      // Light through the amber panes. The brass foot leaves a softer,
      // dimmer spot straight below, with six broad lobes around it.
      float cage=1.-.71*smoothstep(.86,.99,abs(ray.y));
      cage*=1.-.16*(1.-ray.y*ray.y)*pow(.5+.5*cos(az*6.),5.);
      light+=vec3(1.,.454,.155)*energy*cage;
    } else {
      light += mix(vec3(1.,.39,.105),vec3(1.,.25,.057),smoothstep(.4,3.6,r))*energy;
    }
  }
  return light;
}
`;

type Centre = {x:number;y:number;z:number};
interface Source { pos: THREE.Vector3; seed:number; depth?:Uint8Array; }
interface Wick extends Source { power:number; distance:number; }

export function bakeEmber(pos:Centre, cast:typeof raycastWorld) {
  const data = new Uint8Array(rows*arc);
  for(let j=0;j<rows;j++) {
    const a=((j+.5)/rows-.5)*Math.PI, c=Math.cos(a), dy=Math.sin(a);
    for(let i=0;i<arc;i++) {
      const b=((i+.5)/arc-.5)*2*Math.PI;
      const ray=cast(pos.x,pos.y,pos.z,c*Math.cos(b),dy,c*Math.sin(b),range);
      data[j*arc+i]=ray.hit ? Math.round(255*ray.t/range) : 255;
    }
  }
  return data;
}

export function burnStrength(t:number,seed:number) {
  return .92+.053*Math.sin(t*7.1+seed)+.043*Math.cos(t*12.7-seed*.53)
    +.036*Math.sin(18.1*t+seed*1.9)*Math.cos(t*3.6);
}

/** The burning oil shares the occlusion atlas but never displaces a
 * campfire. Cache each wick's radial visibility once, amortised over
 * the approach. Fade out before the fifth closest wick takes its place. */
export class OilSpill {
  private readonly sources:Wick[]=[];
  private readonly active:(Wick|undefined)[]=[];
  private cast: typeof raycastWorld;
  constructor(wicks:readonly THREE.Vector4[],cast:typeof raycastWorld) { this.cast = cast;
    for(const {x,y,z,w} of wicks){
      const pos=new THREE.Vector3(x,y,z);
      if(this.sources.some(q=>q.pos.distanceToSquared(pos)<.01))continue;
      this.sources.push({pos,seed:2.1*x-1.3*z,power:w,distance:Infinity});
    }
    FIRE_LIGHT.uOilCount.value=0;
  }
  update(eye:THREE.Vector3,t:number,darkness:number){
    FIRE_LIGHT.uOilCount.value=0;
    if(darkness<=0)return;
    let nearest=Infinity;
    for(const s of this.sources) {
      s.distance=s.pos.distanceToSquared(eye);
      nearest=Math.min(s.distance,nearest);
    }
    if(nearest>=32*32)return;
    this.sources.sort((a,b)=>a.distance-b.distance);
    const limit=Math.min(32,Math.sqrt(this.sources[oilSlots]?.distance??Infinity));
    let baked=false;
    for(let k=0;k<oilSlots;k++){
      const wick=this.sources[k];
      if(!wick || wick.distance>=limit*limit)break;
      if(!wick.depth) {
        if(baked)continue;
        wick.depth=bakeEmber(wick.pos,this.cast);
        baked=true;
      }
      const slot=FIRE_LIGHT.uOilCount.value++;
      const i=campSlots+slot;
      FIRE_LIGHT.uOilSpread.value.setComponent(slot,smoothstep(1.8,3.5,wick.power));
      if(this.active[i]!==wick) {
        shadowBytes.set(wick.depth,i*arc*rows);
        this.active[i]=wick;
        masks.needsUpdate=true;
      }
      const p=wick.pos;
      const dist=Math.sqrt(wick.distance);
      const fade=(1-smoothstep(15,32,dist))*(1-smoothstep(limit-5,limit,dist));
      const flicker=.74+.27*burnStrength(t,wick.seed);
      points[i].set(p.x,p.y,p.z,1.72*wick.power*darkness*fade*flicker);
    }
  }
}

/** Up to two nearby camps. Retain their bakes as the camera moves.
 * A ring of light can only reach as far as its first static blocker. */
export class HearthLight {
  readonly fires:Source[];
  private readonly active:(Source|undefined)[] = [];
  private cast: typeof raycastWorld;
  constructor(roots:readonly Centre[],cast:typeof raycastWorld) { this.cast = cast;
    this.fires = roots.map(p=>({pos:new THREE.Vector3(p.x,p.y+.54,p.z),seed:p.x*2.3+p.z*7.2}));
    FIRE_LIGHT.uHearthCount.value=0;
  }
  update(eye:THREE.Vector3,t:number) {
    let near:Source|undefined, far:Source|undefined;
    let d0=65*65, d1=d0;
    for(const source of this.fires){
      const d=source.pos.distanceToSquared(eye);
      if(d<d0) {
        far=near; d1=d0;
        near=source; d0=d;
      } else if(d<d1) {far=source; d1=d;}
    }
    FIRE_LIGHT.uHearthCount.value=far?2:near?1:0;
    for(let i=0;i<FIRE_LIGHT.uHearthCount.value;i++){
      const f=(i?far:near)!;
      if(f!==this.active[i]){
        this.active[i]=f;
        f.depth ??= bakeEmber(f.pos,this.cast);
        shadowBytes.set(f.depth,i*arc*rows);
        masks.needsUpdate=true;
      }
      const p=f.pos;
      const fade=1-smoothstep(41,65,Math.sqrt(i?d1:d0));
      points[i].set(p.x,p.y,p.z,2.61*fade*burnStrength(t,f.seed));
    }
  }
}
