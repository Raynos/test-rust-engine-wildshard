// Two lengths from the same loom. The same dyed yarn makes the five
// steps on a sleeping mat and the trim on the windward face of a fly.
// Store dye coverage, not RGB, so the carts can carry cloth in the
// colours of their home camps. Texels blend as thread, never as IDs.
import * as THREE from 'three';
import { mulberry32 } from '../core/math.ts';

let cloth: THREE.DataTexture | undefined;
const size = 512;
const PLAIN=0, DYE=1, BONE=2, INK=3;

function tooth(x:number) {
  return Math.abs((x-Math.floor(x))-.5)*2;
}

function rug(x:number,y:number) {
  // Paired combs, fine running cord, two rows of hooked eyes.
  const X=Math.abs(x-.5), Y=Math.abs(y-.5);
  const d=Math.min(.5-X,.72-Y*1.44);
  const t=X-.04<Y*1.44-.26?x*.7:y;
  if(d<.014)return INK;
  if(d<.022)return BONE;
  if(d<.037)return (tooth(t*42)>.48)?DYE:INK;
  if(d<.046)return PLAIN;
  if(d<.108) {
    const eye=tooth(t*19)+Math.abs(d-.077)*31;
    if(eye<.24)return INK;
    if(eye<.72)return BONE;
    if(eye<1.05)return DYE;
    return INK;
  }
  if(d<.122)return PLAIN;
  if(d<.128)return BONE;
  if(d<.142)return INK;
  // Each stepped lozenge is woven on a repeating six-course grid.
  const row=Math.abs((Math.floor(72*y)+.5)/72-.5);
  const col=Math.abs((Math.floor(56*x)+.5)/56-.5);
  const radius=col+Math.abs(row-.174)*1.65;
  if(radius<.05)return BONE;
  if(radius<.112)return INK;
  if(radius<.151)return (col<.056||Math.abs(row-.174)<.034)?DYE:BONE;
  if(radius<.219)return DYE;
  if(radius<.259)return INK;
  if(radius<.28)return BONE;
  if(col>.18&&tooth(row*8.5)+Math.abs(col-.28)*17<1.04)return DYE;
  if(Y>.344&&tooth(X*16)+Math.abs(Y-.368)*43<1.1)return INK;
  return PLAIN;
}

function fly(x:number,y:number) {
  const end=.5-Math.abs(x-.5), hem=.5-Math.abs(y-.5);
  if(end<.014||hem<.017)return INK;
  if(end<.017||hem<.022)return BONE;
  if(end<.04||hem<.049)return DYE;
  if(end<.05||hem<.064)return INK;
  if(end<.107) {
    const teeth = tooth(y*13);
    if(Math.abs((end-.055)*26-teeth)<.21)return BONE;
    return DYE;
  }
  if(end<.117||hem<.076)return BONE;
  if(end<.131||hem<.092)return INK;
  if(hem<.13)return DYE;
  if(hem<.136)return BONE;
  // Dark seams run down five panels. The embroidered eyes vary with
  // the width of the panel. Leave most of this length plain.
  const panel=tooth((x-.5)*5.4), band=Math.abs(y-.69);
  if(band<.082) {
    const d=tooth(x*19)+band*13;
    if(d<.25)return DYE;
    if(d<.68)return BONE;
    if(d<.94)return INK;
    return DYE;
  }
  if(band<.089||panel>.963)return INK;
  if(band<.094||panel>.94)return DYE;
  return PLAIN;
}

export function weaving() {
  if(cloth)return cloth;
  const r=mulberry32(0x52ac);
  const data=new Uint8Array(size*size*8);
  const warp=Float32Array.from({length:size},(_,i)=>r()*.12+.024*Math.sin(i*.17));
  for(let j=0;j<size;j++) {
    const weft=.72+r()*.13-(j%2)*.089;
    const slip=(r()-.5)*.002+.002*Math.sin(23*j/size);
    for(let i=0;i<size;i++)for(let k=0;k<2;k++) {
      const x=(i+.5)/size+slip;
      const y=(j+.5)/size+.0024*Math.cos(x*13+j*.008);
      const thread=k?fly(x,y):rug(x,y);
      const p=4*(j*(2*size)+size*k+i);
      if(thread) data[p+thread-1]=255;
      const wear=(r()-.5)*.171 + (k ? .047*Math.cos(34*x) : 0);
      data[p+3]=Math.min(255,255*(weft+warp[i]+wear));
    }
  }
  cloth=new THREE.DataTexture(data,2*size,size,THREE.RGBAFormat);
  cloth.name='Lastwater • mat and shelter yarns';
  cloth.generateMipmaps=true;
  cloth.anisotropy=4;
  cloth.minFilter=THREE.LinearMipmapLinearFilter;
  cloth.magFilter=THREE.LinearFilter;
  cloth.needsUpdate=true;
  return cloth;
}
