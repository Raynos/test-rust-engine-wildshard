/** Each tile is a whole leafy shoot with a real branch hierarchy. The
 * channels carry vein light, hue, blossom/bark and coverage. The hue of a
 * particular tree is supplied by the grove, not baked into the atlas. */
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, UnsignedByteType } from 'three';
import { Rng } from '../util/rng.ts';
import { clamp } from '../util/noise.ts';
export const SPRIG={oak:0,oakTip:1,blossom:2,apple:3,fir:4,firTip:5,willow:6,ivy:7} as const;
const N=320,W=N*4;
const byte=(t:number)=>Math.max(0,Math.min(255,Math.round(t*255)));
let atlas:DataTexture|undefined;
export function leaves(){
  if(atlas)return atlas;
  const pixels=new Uint8Array(W*N*2*4);
  for(let tile=0;tile<8;tile++){
    const r=new Rng(71+tile*18271),offX=(tile%4)*N,offY=(tile>>2)*N;
    // A pointed leaf drawn in its own venation frame. Cross veins use
    // distance to the midrib so both sides meet in a V.
    function leaf(x:number,y:number,a:number,l:number,w:number,light:number,hue:number,dye:number,
      shape=1,bend=0){
      const co=Math.cos(a),si=Math.sin(a);
      const dx=x+l*co,dy=y+l*si;
      const x0=Math.max(4,Math.floor(Math.min(x,dx)-w-1)),x1=Math.min(N-5,Math.ceil(Math.max(x,dx)+w+1));
      const y0=Math.max(4,Math.floor(Math.min(y,dy)-w-1)),y1=Math.min(N-5,Math.ceil(Math.max(y,dy)+w+1));
      for(let j=y0;j<=y1;j++){
        const row=(j+offY)*W+offX;
        for(let i=x0;i<=x1;i++){
          const u=(i-x)*co+(j-y)*si;
          if(u<0||u>l)continue;
          const t=u/l;
          const f=4*t*(1-t);
          const side=((j-y)*co-(i-x)*si)/w-bend*f;
          const m=Math.abs(side);
          let edge=shape===0?1:shape===1?f*(1.27-.49*t):Math.sqrt(f)*(.75+t*.36);
          if(l>17&&shape===1)edge*=.963+.037*Math.sin(t*51+side*2);
          const coverage=clamp((edge-m)*w+.34,0,1);
          if(coverage<=.01)continue;
          const p=(row+i)*4,prev=pixels[p+3]/255;
          const mix=prev>.05?coverage:1;
          const vein=shape===0?.0:m<.077?.18:.058*Math.max(0,Math.sin(32*t-m*6.4));
          const sun=light*(.78+.28*t+.103*side+vein-.086*m);
          pixels[p]=byte(sun*mix+pixels[p]*(1-mix)/255);
          pixels[p+1]=byte((hue+.095*t)*mix+pixels[p+1]*(1-mix)/255);
          pixels[p+2]=byte(dye*mix+pixels[p+2]*(1-mix)/255);
          pixels[p+3]=byte(coverage+(1-coverage)*prev);
        }
      }
    }
    function bud(x:number,y:number,size:number){
      const a=r.next()*6.28;
      for(let i=0;i<5;i++)leaf(x,y,a+i*1.2566,size,size*.39,r.range(.75,1),.42,.93,2);
      leaf(x-size*.2,y,0,size*.4,size*.19,1,.86,1,2);
    }
    const twig=(x:number,y:number,a:number,l:number,w:number)=>
      leaf(x,y,a,l,w,.42,.18,.015,0);
    function broad(x:number,y:number,a:number,length:number,depth:number){
      const count=depth===2?8:depth===1?5:4;
      const bloom=tile===SPRIG.blossom;
      const step=length/count;
      let turn=r.range(-.16,.16);
      for(let i=0;i<count;i++){
        const t=(i+1)/count;
        turn+=r.range(-.08,.08);
        const dir=a+turn;
        twig(x,y,dir,step+.78,(.83+depth*1.46)*(1-t*.59));
        x+=Math.cos(dir)*step;y+=Math.sin(dir)*step;
        const sign=i%2?1:-1;
        if(depth>0){
          const side=dir+sign*r.range(.45,.96)*(1.32-t*.54);
          broad(x,y,side,length*(depth===2?.46:.51)*r.range(.73,1.15)*(1.21-.44*t),depth-1);
        }
        if(depth===0||depth===1&&i%2===1) {
          const bright=clamp(.37+y/N*.46+r.range(-.19,.15),.25,.92);
          const small=tile===SPRIG.oakTip;
          const size=r.range(10.8,24.3)*(small?1.08:.94);
          const w=size*(tile===SPRIG.ivy?.42:bloom?.29:.255);
          const tilt=r.range(.49,1.18);
          for(const hand of [-1,1]){
            const aa=dir+tilt*hand;
            leaf(x,y,aa,size,w,bright,r.next()*.85,.39,1,hand*.19);
            if(bloom&&r.chance(.62)||tile===3&&r.chance(.115)){
              bud(x+Math.cos(aa)*size*.65,y+Math.sin(aa)*size*.65,r.range(4.3,9.4));
            }
          }
          if(i===count-1)leaf(x,y,dir,size*1.1,w*1.12,bright+.12,.66,.33,1);
        }
      }
    }
    if(tile===4||tile===5){
      function needles(x:number,y:number,a:number,length:number,hue:number){
        twig(x,y,a,length,1.42);
        for(let j=0;j<23;j++){
          const t=(j+r.next())/23;
          const m=length*t,sign=j%2?1:-1;
          const l=(1.19-t*.59)*r.range(9,19.5);
          leaf(x+m*Math.cos(a),y+m*Math.sin(a),a+sign*r.range(.47,1.22),l,l*r.range(.056,.148),.51+t*.29+r.range(-.16,.12),hue,.4,1,.15);
        }
      }
      const side=tile===4?1:-1;
      const top=146+23*side;
      let last=160;
      for(let j=0;j<28;j++){
        const t=(j+1)/28,sign=j%2?1:-1;
        const x=160+(top-160)*t*t,y=16+250*t;
        twig(last,y-9,Math.atan2(9,x-last),10,3.4-2.65*t);
        last=x;
        const l=(1.14-.72*t)*r.range(78,142);
        const a=1.57+sign*(1.27-.66*t+r.range(-.19,.16));
        const hue=r.range(.15,.81);
        needles(x,y,a,l,hue);
        for(let i=0;i<(tile===4?5:3);i++){
          const m=l*(.18+.13*i);
          needles(x+Math.cos(a)*m,y+Math.sin(a)*m,a+r.range(-.89,.8),l*r.range(.31,.49),hue);
        }
      }
      needles(top,249,1.58,47,.74);
    }else if(tile===6){
      for(let j=0;j<9;j++) {
        let x=160+r.range(-37,37),y=11;
        const length=r.range(18,28);
        for(let i=0;i<length;i++){
          const a=1.57+(j-4)*.079+Math.sin(j+i*.35)*.21;
          twig(x,y,a,10,1.42-i*.029);
          x+=Math.cos(a)*9.7;y+=Math.sin(a)*9.7;
          const k=i%2?1:-1;
          leaf(x,y,a+k*r.range(.41,.84),r.range(21,35),r.range(2.1,4.8),r.range(.42,.86),r.next()*.9,.37,1,k*.3);
        }
      }
    }else{
      broad(160,10,1.57,248,2);
      for(const k of [-1,1])broad(160,24,1.57+k*r.range(.38,.66),163,2);
      if(tile===0||tile===7)broad(151,81,1.18,154,2);
    }
  }
  atlas=new DataTexture(pixels,W,N*2,RGBAFormat,UnsignedByteType);
  atlas.name='Reach • eight leaf families';
  atlas.generateMipmaps=true;
  atlas.minFilter=LinearMipmapLinearFilter;atlas.magFilter=LinearFilter;
  atlas.needsUpdate=true;
  return atlas;
}
