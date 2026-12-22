// Two periodic surfaces in the prevailing wind frame. The wavelengths are in
// metres at the call site. Mips average signed slopes and cavity visibility.
// Roughness and shape remain fixed in the earth, even when the wind gusts.
import { field, survey } from './relief.ts';
import { clamp01, mulberry32 } from '../core/math.ts';
import type { DataTexture } from 'three';

const tau = 2*Math.PI;
const N = 512;
let comb: DataTexture;
let mineral: DataTexture;

/** Interfere three trains of different lengths. Their beat produces bifurcations
 * and soft sand between families of short, steep downwind lips. */
export function sandCombs() {
  if (comb) return comb;
  const h = new Float32Array(N*N);
  const crest = new Float32Array(N*N);
  const sweep = field(5,4,7111), scallop = field(11,14,902);
  const flow = field(29,17,44), pock = field(92,106,355);
  for(let y=0;y<N;y++) for(let x=0;x<N;x++) {
    const u=x/N, v=y/N, i=y*N+x;
    const bend=.023*sweep(u,v)+.0048*scallop(u,v)+.0017*flow(u,v);
    const a=tau*(23*(u+bend)+v);
    const b=tau*(17*(u+bend*.56)-2*v);
    const c=tau*(29*(u+bend*.74)-v);
    // Work in the complex plane to avoid a cut through the branch of atan.
    const s=Math.sin(a)+.68*Math.sin(b)+.47*Math.sin(c);
    const t=Math.cos(a)+.68*Math.cos(b)+.47*Math.cos(c);
    const q=Math.sqrt(s*s+t*t+.12);
    const skew=.82*(t/q-.08);
    const wave=(t*Math.cos(skew)+s*Math.sin(skew))/q;
    const amp=Math.min(1,q*.72);
    const r=wave*(.67+.33*wave)*amp;
    h[i]=1.12*r+.25*t+.06*pock(u,v);
    crest[i]=clamp01(.29+.59*r+.045*t+.046*flow(u,v));
  }
  comb=survey('Salt Road • moving air, fixed combs',N,h,crest,.89);
  return comb;
}

/** Clay, mica, chipped gravel and spherical fines in the same lamina.
 * One random stream, wrapped index for grains which straddle the edge. */
export function sandMinerals() {
  if (mineral) return mineral;
  const h = new Float32Array(N*N), color = new Float32Array(N*N);
  const r=mulberry32(8812140);
  const grit=field(230,208,104), clods=field(92,79,411);
  const fan=field(12,7,236), band=field(36,23,511);
  for(let y=0;y<N;y++) for(let x=0;x<N;x++) {
    const u=x/N,v=y/N,i=y*N+x;
    const g=grit(u,v), p=clods(u,v), f=fan(u,v), b=band(u,v);
    const fleck=r()-.5;
    h[i]=.31*g+.55*p+.64*b+1.1*f+.36*fleck;
    color[i]=clamp01(.52+.14*g+.095*p+.105*b+.10*f+.56*fleck);
  }
  for(let k=0;k<3200;k++) {
    const cx=r()*N,cy=r()*N;
    const spread=fan(cx/N,cy/N);
    const size=1.15+(k<187 ? 7 : 2.5)*r();
    if(spread*1.3+band(cx/N,cy/N)+r()*.55 < .18) continue;
    const tilt=r()*tau, sn=Math.sin(tilt), cs=Math.cos(tilt);
    const stretch=1+.98*r(), tint=r()<.22 ? .91 : .04+r()*.34;
    const fall=r()*.24-.12, rise=.22+r()*.49;
    const x0=Math.floor(cx-size*1.42), x1=Math.ceil(cx+size*1.42);
    const y0=Math.floor(cy-size*1.42), y1=Math.ceil(cy+size*1.42);
    for(let j=y0;j<=y1;j++)for(let i=x0;i<=x1;i++){
      const xx=(i-cx)/size, yy=(j-cy)/size;
      const u=cs*xx+sn*yy, v=(cs*yy-sn*xx)*stretch;
      const d=Math.max(Math.abs(v),Math.abs(u),.78*Math.abs(u-.91*v),.65*Math.abs(u+v));
      if(d>1.25) continue;
      const at=(j&511)*N+(i&511);
      const edge=clamp01((1.28-d)*4);
      const crown=Math.min(.82+fall*u,1.86*(1-d));
      h[at]+=size*edge*(rise*crown-.105);
      const base=d>.96 ? .13 : tint+.15*crown;
      color[at]+=(base-color[at])*.94*edge;
    }
  }
  mineral=survey('Salt Road • ferric grit, quartz and mica',N,h,color);
  return mineral;
}
