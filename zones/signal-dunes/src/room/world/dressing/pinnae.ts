// One chart for a whole curved frond. Red stores light across a fold,
// green the sun-dried edge, blue the turn of the fold. Store all three
// times coverage so filtered edges don't pick up a coloured fringe.
import * as THREE from 'three';
import { mulberry32 } from '../../core/math.ts';

export const frondCharts=4;
export const bladeWidth=256, bladeLength=1024;
const stride=frondCharts*bladeWidth;

export interface Leaflet {
  side:number;
  start:number;
  reach:number;
  width:number;
  sweep:number;
  turn:number;
  twist:number;
  sun:number;
  warmth:number;
}

/** Generator in chart space. Share each lean, missing tooth and split tip
 * with the individual leaflets seen from a ledge beside a crown. */
export function makeSpray(index:number) {
  const rng=mulberry32(4311+index*133);
  const spray:Leaflet[]=[];
  const count=[61,68,58,56][index];
  for(const side of [-1,1]) {
    const warm=rng()*.12;
    for(let j=0;j<count;j++){
      if(rng()<.046)continue;
      const k=(j+rng()*.54)/count;
      const start=.151+k*.796;
      const fan=Math.pow(Math.sin(Math.PI*(.098+k*.902)),.58);
      const reach=(.698+.254*rng())*fan*(1.-.21*k);
      const sweep=(.051+.109*k+.039*rng())*fan;
      const width=(.318+rng()*.42)*.91/count;
      const turn=(-.034+(rng()-.54)*.027)*fan;
      const twist=(rng()-.5)*.09;
      spray.push({side,start,reach,width,sweep:Math.min(sweep,.99-start),turn,twist,
        sun:.48+.49*rng(),warmth:warm+rng()*.24+(j<5?.144:0)});
    }
  }
  return spray;
}

export const sprays=Array.from({length:frondCharts},(_,i)=>makeSpray(i));

export function leafletAt(l:Leaflet,t:number) {
  const y=l.start+t*l.sweep+l.turn*(4*t*(1.-t));
  const w=l.width*(.94-.48*t)*(1.-Math.pow(t,4));
  return [l.side*(.009+t*l.reach),y,w] as const;
}

let atlas:THREE.DataTexture|undefined;
export function dateAtlas() {
  if(atlas)return atlas;
  const bytes=new Uint8Array(stride*bladeLength*4);
  for(let i=0;i<frondCharts;i++){
    const offset=i*bladeWidth+bladeWidth*.5;
    const ink=(x:number,y:number,light:number,dry:number,fold:number,cover:number)=>{
      if(y<1 || y>=bladeLength-1 || Math.abs(x)>=bladeWidth*.5-2)return;
      const p=4*(offset+x+stride*y);
      const a=Math.min(1,cover);
      if(a<=0)return;
      const c=a*255,b=1-a;
      bytes[p]  =Math.min(255,c*light + b*bytes[p]);
      bytes[p+1]=Math.min(255,c*dry   + b*bytes[p+1]);
      bytes[p+2]=Math.min(255,c*fold  + b*bytes[p+2]);
      bytes[p+3]=Math.min(255,c       + b*bytes[p+3]+.5);
    };
    for(const l of sprays[i]) {
      const n=l.reach*.5*bladeWidth;
      for(let j=0;j<n;j++){
        const t=j/n;
        const [,mid,w]=leafletAt(l,t);
        const x=l.side*(j+1);
        const centre=mid*bladeLength;
        const radius=Math.max(w*bladeLength,.51);
        const rolled=l.twist*t*4.;
        const top=Math.ceil(centre+radius);
        const sun=l.sun*(.67+.33*t);
        const dry=l.warmth+.41*t*t*t;
        for(let y=Math.floor(centre-radius);y<=top;y++){
          const p=(y-centre)/radius;
          const crease=Math.abs(p-rolled);
          const edge=Math.min(1,Math.pow(Math.abs(p),4));
          ink(x,y,sun*((p>rolled?1.09:.74)+.17*edge+.21*Math.max(0.,1-crease*4)),
            dry+.15*edge,p<rolled?.12:.86,radius-Math.abs(y-centre)+.48);
        }
      }
    }
    // A bare triangular rib enters the crown. The upper two blades
    // finish in a fork without the large notch at the tip of a fan palm.
    for(let j=0;j<bladeLength-3;j++) {
      const t=j/bladeLength;
      const w=.85+6.6*(1.-t)*(1.-t);
      for(let k=-Math.ceil(w);k<=w;k++){
        const p=k/w;
        ink(k,j,.8+.18*p,.87-.5*t,.5+p*.4,w-Math.abs(k)+.6);
      }
    }
  }
  atlas=new THREE.DataTexture(bytes,stride,bladeLength,THREE.RGBAFormat);
  atlas.name='Date palm · rachis and pinnate leaves';
  atlas.generateMipmaps=true;
  atlas.minFilter=THREE.LinearMipmapLinearFilter;
  atlas.magFilter=THREE.LinearFilter;
  atlas.anisotropy=4;
  atlas.needsUpdate=true;
  return atlas;
}
