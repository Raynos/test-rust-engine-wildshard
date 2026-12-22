import type * as THREE from 'three';
import { clamp01, smoothstep } from '../core/math.ts';
import { field, survey } from './relief.ts';

const fract = (x:number)=>x-Math.floor(x);
const edge = (x:number)=>Math.abs(fract(x+.5)-.5);

/** Wind-cut cross beds in a 21 m square. Differential erosion deepens the
 * parting between two beds. The vertical splits stop or jog across it.
 * A separate varnish accumulates in thin streaks below each ledge. */
export function buildSandstone(n=512) {
  const H=new Float32Array(n*n), A=new Float32Array(n*n);
  const broad=field(4,5,511), fold=field(6,14,516), wave=field(14,11,531);
  const cut=field(29,23,74), worn=field(49,58,43), grit=field(212,216,23);
  const drip=field(49,5,45), mineral=field(5,14,72), flake=field(109,96,404);
  const band=field(4,39,503), block=field(13,9,353);
  const seams=field(83,6,904);
  for (let y=0;y<n;y++) for(let x=0;x<n;x++){
    const u=(x+.5)/n,v=(y+.5)/n,p=y*n+x;
    const b=broad(u,v), w=wave(u,v), f=fold(u,v), s=cut(u,v), chip=worn(u,v);
    const g=grit(u,v),c=flake(u,v);
    const rise = v+.015*b+.006*f+.003*w+.0016*s+.0009*chip+.00042*g;
    const col = u+.018*wave(v,u)+.006*s+.002*chip+.0015*c;
    const course = rise*11;
    const row = Math.floor(course);
    const bed = fract(course);
    const joint = col*13 + block(col,(row+.5)/11)*.44 + .37*Math.sin(row*6.2831853/11*3);
    const hard = mineral(u,(row+.5)/11);
    const slab = block((Math.floor(joint)+.51)/13,(row+.5)/11);
    const dry = smoothstep(.08,.66,s+.38*b+.21*g);
    const split = (1-smoothstep(.007,.051+.061*dry,edge(joint)))*(.61+.28*hard+.17*s);
    const line = (1-smoothstep(0,.031+.049*dry,edge(course)))*(.76+.24*slab);
    const chips = Math.max(0,-chip-.3*dry-.26)*(1-smoothstep(.05,.29,edge(joint)));
    const seat = smoothstep(.0,.06,bed)*(1-smoothstep(.74,.99,bed));
    const lam = rise*58 + .37*f+.16*s;
    const sub = (1-smoothstep(.0,.16,edge(lam)))*smoothstep(-.57,.5,band(u,rise)+hard*.4);
    const fine = .08*Math.cos(rise*6.2831853*144+1.8*w+chip*2);
    const stain = smoothstep(.08,.59,drip(col,rise)+.41*seams(col,v)+.2*c)*(.24+.55*bed+.15*b);
    const pit=Math.max(line,split);
    const terraces = 2.4*hard + 2.1*slab + (1.9+.9*hard)*seat;
    H[p]=(n/512)*(terraces + 1.9*b + 1.2*w+.78*f+.67*s+.49*chip+.25*c+.16*g+fine
        - pit*4.7 - chips*2.35 - sub*1.26 - stain*.4);
    A[p]=clamp01(.55+.105*b+.115*hard+.12*slab+.07*seat+.084*s+.038*chip
        +.048*c+.064*g+fine*.35-.078*sub-.24*pit-.235*stain);
  }
  return survey('Redwall • bedding, joints and desert varnish',n,H,A,1.08);
}

let rock: THREE.DataTexture | undefined;
export function sandstone() {
  return rock ??= buildSandstone();
}

export const LEDGES = /* glsl */ `
uniform sampler2D uBeds;
varying vec3 vEast;
varying vec3 vUp;
// UVs are in rest space for articulated stone. The gradient comes back
// through the piece transform, even when a slab turns over in the air.
vec2 layerRelief(vec3 p, vec3 b, vec3 n, out vec3 grad) {
  vec4 east = texture2D(uBeds,p.zy);
  vec4 up = texture2D(uBeds,p.xz+vec2(.27,.45));
  vec4 south = texture2D(uBeds,p.xy+vec2(.17,0.));
  vec3 slope = (vec3(0.,east.g-.5,east.r-.5)*b.x +
               vec3(up.r-.5,0.,up.g-.5)*b.y +
               vec3(south.r-.5,south.g-.5,0.)*b.z)*4.24;
  slope -= n*dot(n,slope);
  grad = slope;
  return east.ba*b.x + up.ba*b.y + south.ba*b.z;
}
vec3 orientRelief(vec3 slope) {
  return mat3(vEast,vUp,cross(vEast,vUp))*slope;
}
`;
