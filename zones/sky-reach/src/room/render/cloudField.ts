/**
 * Work in the sun's frame. The field stores signed distance to a rolling
 * shoulder, the remaining sunlight there, and the amount of open sky. The
 * fixed sun lets the device integrate both light paths once when it builds
 * the islands. The camera still travels through a real volume.
 */
import { Data3DTexture, LinearFilter, RepeatWrapping, RGBAFormat, UnsignedByteType } from 'three';
import { Rng } from '../util/rng.ts';
import { smoothstep } from '../util/noise.ts';

function texture(data:Uint8Array,n:number,h:number,tile:boolean,name:string) {
  const tex=new Data3DTexture(data,n,n,h);
  tex.name=name;
  tex.format=RGBAFormat;
  tex.type=UnsignedByteType;
  tex.minFilter=LinearFilter;
  tex.magFilter=LinearFilter;
  if(tile)tex.wrapS=tex.wrapT=RepeatWrapping;
  tex.unpackAlignment=1;
  tex.needsUpdate=true;
  return tex;
}
const byte=(v:number)=>Math.min(255,Math.max(0,Math.round(v*255)));
const square=(n:number)=>n*n;

class Mass {
  readonly density:Float32Array;
  readonly n: number;
  readonly h: number;
  readonly tile: boolean;
  constructor(n:number,h:number,tile:boolean){ this.n = n; this.h = h; this.tile = tile;
    this.density=new Float32Array(n*n*h).fill(-5);
  }
  lobe(x:number,z:number,y:number,rx:number,rz:number,ry:number,soft:number){
    const {n,h,density:f,tile}=this;
    const min=Math.min(rx,ry,rz), reach=1+Math.min(2,3.4/min);
    const lX=Math.max(tile?-n:0,Math.floor(x-rx*reach));
    const hX=Math.min(tile?2*n:n,Math.ceil(x+rx*reach));
    const lZ=Math.max(tile?-n:0,Math.floor(z-rz*reach));
    const hZ=Math.min(tile?2*n:n,Math.ceil(z+rz*reach));
    const lY=Math.max(0,Math.floor(y-ry*reach)),hY=Math.min(h,Math.ceil(y+ry*reach));
    for(let j=lY;j<hY;j++){
      const dy=square((j-y)/ry);
      for(let k=lZ;k<hZ;k++){
        const yz=square((k-z)/rz)+dy;
        if(yz>reach*reach)continue;
        const index=j*n*n+((k+n)%n)*n;
        for(let i=lX;i<hX;i++){
          const nd=square((i-x)/rx)+yz;
          const p=index+(i+n)%n;
          const q=(1-Math.sqrt(nd))*min;
          // A soft union preserves the deep bays between neighbouring banks.
          const d=f[p],t=Math.max(0,soft-Math.abs(q-d));
          f[p]=Math.max(d,q)+.25*t*t/soft;
        }
      }
    }
  }
  light(seed:number,extinction:number,aspect:number){
    const {n,h,density:f,tile}=this;
    const layer=n*n,rng=new Rng(seed);
    const data=new Uint8Array(f.length*4);
    const ray=new Float32Array(f.length),over=new Float32Array(layer);
    const dy=.245*aspect;
    // A single downwind sweep. The next point is one sample nearer the
    // sun and a quarter sample higher. Integrate optical depth up to it.
    for(let y=h-1;y>=0;y--){
      for(let z=0;z<n;z++){
        const row=z*n;
        for(let x=n-1;x>=0;x--){
          const i=y*layer+row+x,offset=i*4;
          const above=i+layer;
          const far=x+1<n&&y+1<h?ray[i+1]*(1-dy)+ray[above+1]*dy:0;
          const amount=smoothstep(-.76,1.32,f[i]);
          const v=over[row+x];
          ray[i]=Math.min(22,far+amount);
          over[row+x]=Math.min(19,v+amount);
          data[offset]=byte(.5+f[i]*.136);
          data[offset+1]=byte(Math.exp(-extinction*(far+.30*amount)));
          data[offset+2]=byte(Math.exp(-.205*(v+.28*amount)));
          data[offset+3]=byte(.5+.38*(rng.next()-.5));
        }
      }
    }
    // The tiled sea receives light across its western edge as well.
    if(tile)for(let y=0;y<h;y++)for(let z=0;z<n;z++){
      const p=z*n;
      for(let x=n-27;x<n;x++){
        const here=y*layer+p+x;
        const q=y+(n-x)*dy;
        const a=Math.floor(q);
        if(a+1>=h)continue;
        const far=ray[a*layer+p]*(1-(q-a))+ray[(a+1)*layer+p]*(q-a);
        data[here*4+1]*=Math.exp(-extinction*far);
      }
    }
    return texture(data,n,h,tile,tile?'Cloud sea • sunglow':'Cumulus • evening light');
  }
}

// X points toward the sun. Leave an open lane behind the market's lifted
// sail. The tall heads break the horizon to both sides of the sun.
export function cloudBanks(seed:number) {
  const n=160,h=64;
  const m=new Mass(n,h,false);
  const r=new Rng(seed);
  function bank(angle:number,range:number,span:number,height:number,base:number){
    const x=80+Math.cos(angle)*range,z=80+Math.sin(angle)*range;
    const wind=r.range(-.24,.25);
    const side=r.range(-.22,.19);
    const tiers=Math.max(2,Math.round(height/(span*.52)));
    for(let j=0;j<=tiers;j++){
      const t=j/tiers;
      const dx=x+wind*t*height,dz=z+side*t*height;
      const y=base+t*height;
      const size=span*(1-.42*t)*r.range(.85,1.12);
      const rad=size*(j===0?.80:.66);
      m.lobe(dx,dz,y,rad*1.12,rad,j===0?rad*.48:rad*1.12,1.44);
      const lobes=j===0?10:6;
      for(let i=0;i<lobes;i++){
        const a=(i+r.next())*Math.PI*2/lobes,c=Math.cos(a),s=Math.sin(a);
        const f=size*r.range(.34,.81);
        const radius=size*r.range(.24,.53),cy=y+r.range(-.23,.46)*radius;
        const cx=dx+f*c,cz=dz+f*s;
        m.lobe(cx,cz,cy,radius*1.19,radius*(.98-.18*s),radius*(j===0?.56:1.12),1.18);
        for(let l=0;l<3;l++){
          const off=r.range(-1.08,1.06)+a;
          const sr=radius*r.range(.37,.62);
          m.lobe(cx+Math.cos(off)*radius*.81,cz+Math.sin(off)*radius*.81,cy+radius*r.range(-.23,.82),sr*1.12,sr,sr*.95,.64);
        }
      }
    }
  }
  // Broad lower foundations and a small number of taller choreographed banks.
  for(let i=0;i<24;i++){
    const a=(i+r.next()*.55)*Math.PI/12;
    bank(a,r.range(47,69),r.range(6.6,12.5),r.range(2.2,6.4),r.range(1.28,4.4));
  }
  const signature=[
    [.49,59,12.8,22,4.4],[.68,56,10,12,3.1],[1.17,44,10.2,28,3.5],
    [1.82,62,16.5,10,2],[2.25,48,10,18,3],[2.50,61,10,25,5],
    [2.95,49,11.5,8.3,4],[3.54,62,13,22,4],[3.93,54,14,28,3],
    [4.42,49,9,11,2],[4.94,54,13.4,32,4],[5.31,58,10.5,12.9,4],
    [5.8,53,10.6,17,3.6],[5.67,61,11,8.5,3.1],
  ];
  for(const [a,d,w,h,y] of signature)bank(a,d,w*.92,h*.87,y);
  for(let i=0;i<9;i++){
    const a=1.4+i*.49;
    const cx=80+Math.cos(a)*r.range(41,67),cz=80+Math.sin(a)*r.range(41,67);
    const height=r.range(18,32);
    for(let j=0;j<7;j++){
      const spread=r.range(1.3,3.7);
      m.lobe(cx+r.range(-5,5),cz+r.range(-4,4),height+r.range(-.8,.9),spread*1.65,spread,spread*.66,.66);
    }
  }
  return m.light(seed+44,.57,1);
}

export function cloudFloor(seed:number) {
  const n=128,h=32;
  const m=new Mass(n,h,true);
  const r=new Rng(seed+389);
  for(let j=0;j<h;j++)for(let x=0;x<n*n;x++)m.density[j*n*n+x]=9-j;
  for(let i=0;i<118;i++){
    const x=r.range(0,n),z=r.range(0,n);
    const f=r.range(2.6,8.3);
    const y=8+r.next()*3.3;
    m.lobe(x,z,y,f*1.52,f*.97,f*r.range(.68,1.04),1.19);
    for(let j=0;j<7;j++){
      const a=r.range(0,6.283),t=f*r.range(.23,1.18),s=f*r.range(.22,.66);
      const xx=x+Math.cos(a)*t*1.37,zz=z+Math.sin(a)*t;
      m.lobe(xx,zz,y+r.range(-.22,.47)*f,s*1.13,s,s*r.range(.7,1.3),.82);
    }
  }
  return m.light(seed+73,.61,1.55);
}

/** Periodic distortion sampled in world metres. Each channel has its own
 * phase. Two scales of this field break up the macro silhouette. */
export function cloudCurl(seed:number) {
  const n=48;
  const rng=new Rng(seed+6410);
  const out=new Float32Array(n*n*n*4);
  const data=new Uint8Array(out.length);
  for(const step of [12,6,3,2]){
    const grid=n/step,plane=grid*grid;
    const base=new Float32Array(4*grid*plane);
    for(let i=0;i<base.length;i++)base[i]=(rng.next()-.5)*Math.pow(step/12,.75);
    for(let z=0;z<n;z++){
      const k=Math.floor(z/step),c=smoothstep(0,step,z%step);
      const ka=k*plane,kb=((k+1)%grid)*plane;
      for(let y=0;y<n;y++){
        const j=Math.floor(y/step),b=smoothstep(0,step,y%step);
        const ja=j*grid,jb=((j+1)%grid)*grid;
        for(let x=0;x<n;x++){
          const i=Math.floor(x/step),a=smoothstep(0,step,x%step),right=(i+1)%grid;
          const p=4*(x+n*(y+z*n));
          for(let q=0;q<4;q++){
            const near=(base[(ka+ja+i)*4+q]*(1-a)+base[(ka+ja+right)*4+q]*a)*(1-b)
              +(base[(ka+jb+i)*4+q]*(1-a)+base[(ka+jb+right)*4+q]*a)*b;
            const far=(base[(kb+ja+i)*4+q]*(1-a)+base[(kb+ja+right)*4+q]*a)*(1-b)
              +(base[(kb+jb+i)*4+q]*(1-a)+base[(kb+jb+right)*4+q]*a)*b;
            out[p+q]+=near*(1-c)+far*c;
          }
        }
      }
    }
  }
  for(let i=0;i<out.length;i++)data[i]=byte(.5+out[i]*.76);
  const tex=texture(data,n,n,true,'Wind shear');
  tex.wrapR=RepeatWrapping;
  return tex;
}
