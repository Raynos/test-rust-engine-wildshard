// Small, seamless height surveys. R,G store signed slopes, B stores ambient
// visibility and A pigment. Slopes add under a change of scale and average to
// level in the mip chain. Nothing in the map bakes in one lighting direction.
import * as THREE from 'three';
import { clamp01, mulberry32 } from '../core/math.ts';

/** Periodic smooth noise in [-1,1]. Coordinates in texture repeats. */
export function field(xCells: number, yCells: number, seed: number) {
  const r = mulberry32(seed);
  const n = xCells+1;
  const lattice = new Float32Array(n*(yCells+1));
  for(let j=0;j<yCells;j++) {
    for(let i=0;i<xCells;i++) lattice[j*n+i]=2*r()-1;
    lattice[j*n+xCells]=lattice[j*n];
  }
  lattice.set(lattice.subarray(0,n),yCells*n);
  return (x:number, y:number)=>{
    const u = (x-Math.floor(x))*xCells, v = (y-Math.floor(y))*yCells;
    const i = Math.floor(u), j = Math.floor(v);
    const a = u-i, b = v-j;
    const sx = a*a*(3-2*a), sy = b*b*(3-2*b);
    const p=j*n+i;
    const top=lattice[p]+sx*(lattice[p+1]-lattice[p]);
    const base=lattice[p+n]+sx*(lattice[p+n+1]-lattice[p+n]);
    return top+sy*(base-top);
  };
}

export function survey(name:string, n:number, height:Float32Array, pigment:Float32Array, strength=1) {
  if (n<16 || (n&(n-1))!==0 || height.length!==n*n || pigment.length!==height.length)
    throw Error('Relief requires a square power of two');
  const mask=n-1;
  const data=new Uint8Array(n*n*4);
  const at=(x:number,y:number)=>height[(y&mask)*n+(x&mask)];
  const pack=(s:number)=>Math.round(255*clamp01(s));
  for(let y=0;y<n;y++)for(let x=0;x<n;x++) {
    const i=y*n+x;
    const h=height[i];
    const left=at(x-1,y),right=at(x+1,y),low=at(x,y-1),high=at(x,y+1);
    const dx=(right-left)*.5*strength, dy=(high-low)*.5*strength;
    const concavity=Math.max(0,(left+right+low+high)*.25-h);
    // Four undirected horizons at three scales. A level or tipped plane
    // contributes zero. A deep vertical fissure occludes across just one axis.
    let pit=0;
    for(let d=2;d<=18;d*=3) {
      const axisX=at(x-d,y)+at(x+d,y)-h*2;
      const axisY=at(x,y-d)+at(x,y+d)-h*2;
      const axisP=at(x-d,y+d)+at(x+d,y-d)-h*2;
      const axisM=at(x+d,y+d)+at(x-d,y-d)-h*2;
      pit+=(Math.max(0,axisX)+Math.max(0,axisY)+.707*(Math.max(0,axisP)+Math.max(0,axisM)))/d;
    }
    data[4*i]=pack(.5+dx*.235);
    data[4*i+1]=pack(.5+dy*.235);
    data[4*i+2]=pack(.07+.93/(1+strength*(.089*pit+.34*concavity)));
    data[4*i+3]=pack(pigment[i]);
  }
  const texture=new THREE.DataTexture(data,n,n,THREE.RGBAFormat);
  texture.name=name;
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
  texture.generateMipmaps=true;
  texture.minFilter=THREE.LinearMipmapLinearFilter;
  texture.magFilter=THREE.LinearFilter;
  texture.anisotropy=4;
  texture.needsUpdate=true;
  return texture;
}
