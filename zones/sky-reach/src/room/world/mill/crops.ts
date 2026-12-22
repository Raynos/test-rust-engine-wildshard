import type { Vector3 } from 'three';
import { KIND, hexRgb } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { Rng } from '../../util/rng.ts';
import { detail } from '../artDistance.ts';
import { PI, SIDES, TAU, V } from '../kitewick/craft.ts';
import type { Zone } from '../zone.ts';
import { enclosure, slope } from './pasture.ts';
import type { Ground } from './pasture.ts';

const dry:Paint={color:[0x72402e,0xb36c38],ao:[.775,1],kind:KIND.rock,jitter:.071};
const furrow:Paint={color:[0x4d2b31,0x87432d],ao:[.734,.956],kind:KIND.rock,jitter:.078};
const straw=[0xf3ad32,0xffdb5c,0xf1bc3c,0xffd66a,0xffcb54];
const leaves=[0x578049,0x6d8d45,0x689433,0x849837,0x91ad3a];
const husk=[0xe59c2e,0xe88729,0xcc531e,0xe46124,0xffb82f,0xff9441];

/** A rounded ridge of torn soil at every row. Each end runs back into
 * the bank. Pick the plant base on the same slope under the ridge. */
function ridge(b:MeshBuilder,ground:Ground,x:number,d:number,w:number):void {
  const n=19;
  const edge=(i:number,s:number)=>{
    const u=i/n,high=i===0||i===n?-.038:.077;
    return ground(x+s*w,-d*.5+u*d,Math.abs(s)===1?-.079:high);
  };
  for(let j=0;j<n;j++) {
    const a=edge(j,-.491),c=edge(j,.491),e=edge(j+1,-.491),f=edge(j+1,.491);
    b.quad(a,e,f,c,dry);
    b.quad(edge(j,-1),edge(j+1,-1),e,a,furrow);
    b.quad(c,f,edge(j+1,1),edge(j,1),furrow);
  }
}

// Cross sections are rooted at the coordinates of the row. Sway rises
// with height across both edges so the head stays attached to the straw.
type Sample=[number,number,number,number,number];
function blade(b:MeshBuilder,p:Vector3,a:number,samples:Sample[]):void {
  const side=V(Math.cos(a),0,-Math.sin(a));
  const normal=V(Math.sin(a),.739,Math.cos(a)).transformDirection(b.m);
  for(let i=0;i<samples.length;i++){
    const [y,reach,w,tint,wind]=samples[i];
    const away=V(Math.sin(a)*reach,y,Math.cos(a)*reach).add(p);
    const tintRgb=hexRgb(tint);
    const v=b.vertexCount;
    for(const s of SIDES){
      const stem=away.clone().addScaledVector(side,s*w).applyMatrix4(b.m);
      b.rawVertex(stem.x,stem.y,stem.z,normal.x,normal.y,normal.z,
        tintRgb[0],tintRgb[1],tintRgb[2],.669+Math.min(.331,y*.62),KIND.foliage,wind,0,.467);
    }
    if(i){b.rawTri(v-2,v-1,v+1);b.rawTri(v-2,v+1,v);}
  }
}

function wheat(c:MeshBuilder,ground:Ground,rng:Rng,x:number,z:number):void {
  const p=ground(x,z,.037),h=rng.range(.749,1.148);
  const a=rng.range(0,TAU),shade=rng.pick(straw);
  const stem=(r:number,angle:number,H:number,d:number)=>{
    const tip=H+r*.099;
    const dx=Math.sin(angle)*r,dz=Math.cos(angle)*r;
    const root=V(p.x+dx,p.y,p.z+dz);
    blade(c,root,angle,[
      [-.041,0,.03,0x646c22,0],[H*.411,.03,.021,0x989334,.042],
      [H*.801,d*.583,.011,0xd9ad3f,.087],[H*.891,d*.751,.053,0xd69426,.117],
      [tip,d,.041,shade,.142],[tip+.1,d+.038,.001,0xffe57d,.161],
    ]);
    return root;
  };
  stem(0,a,h,.111);
  stem(.087,a+PI*.487,h*.887,.163);
  const close=detail(c,'near');
  const leaf=stem(.116,a+4.771,h*.861,.136);
  blade(c,p,a+PI,[
    [h*.284,-.027,.021,0x75812c,.034],[h*.492,.096,.047,0x93a232,.082],
    [h*.546,.211,.026,0xc6b73d,.116],[h*.472,.32,.002,0xe4ca56,.161],
  ]);
  blade(c,leaf,a+4.717,[
    [h*.152,.014,.027,0x547122,.016],[h*.44,.121,.043,0x8e9831,.047],
    [h*.627,.263,.002,0xd6b43e,.139],
  ]);
  for(let i=0;i<4;i++){
    const s=i%2===0?-1:1,y=.851+.039*i;
    blade(c,p,a+s*PI/3,[
      [h*y,.047,.01,0xc77b28,.116+i*.004],[h*y+.07,.083,.017,shade,.124+i*.005],
      [h*y+.174,.132,.003,0xffdb6e,.143+i*.005],
    ]);
  }
  close();
}

function squash(b:MeshBuilder,c:MeshBuilder,ground:Ground,rng:Rng,x:number,z:number):void {
  const p=ground(x,z,.033),h=rng.range(.166,.316);
  const shade=rng.pick(leaves);
  const a=rng.range(0,TAU);
  const r=rng.range(.271,.433);
  const body:Paint={color:[rng.pick(husk),0xffc343],ao:[.638,1],jitter:.054};
  for(let j=0;j<7;j++) {
    const d=a+j*2.4;
    const s=detail(c,j<3?'throughMid':'near');
    blade(c,p,d,[
      [-.069,0,.023,0x4d6639,0],[h+.06,.117,.019,0x688b42,.056],
      [h+.185,.273,.122,shade,.094],[h+.15,.414,.173,shade,.136],
      [h+.068,.61,.013,0xb8c953,.18],
    ]);
    s();
  }
  const end=detail(b,'near');
  b.push().translate(p.x,p.y+h*.719,p.z).rotateY(a).rotateZ(.138);
  for(let i=0;i<8;i++){
    b.push().rotateY(i*PI/4);
    b.blob(r*.358,h,r*.581,0,body,0,0,r*.425);
    b.pop();
  }
  b.pole(V(0,.681*h,0),V(.026,1.146*h,.033),.074,7,{color:0x574f27},.043);
  b.pole(V(.026,1.146*h,.033),V(.092,1.33*h,.047),.043,7,{color:0x977534},.031);
  b.pop();
  end();
  const far=detail(b,'beyondNear');
  b.blob(r,h,r,0,body,p.x,p.y+h*.767,p.z);
  far();
}

export function fields(z:Zone):void {
  const rng=new Rng(15417);
  for(let f=0;f<2;f++) {
    const k=z.put('millstone',-4+f*13,11+f*2,.2+f*.3,6.5);
    const ground=slope(k,z.isl('millstone'));
    // Leave a lane to the west for the signing desk and Dell's turn.
    const left=f===0?-3.131:-5;
    const center=(5+left)/2;
    enclosure(k,ground,center,0,5-left,7.2,.485,2.687);
    const n=f===0?11:8;
    const step=(5-left-.719)/n;
    const end=detail(k.cloth,'throughMid');
    for(let row=0;row<n;row++){
      const x=left+.356+(row+.5)*step;
      ridge(k.b,ground,x,6.624,step*.49);
      if(f===0){
        for(let i=0;i<26;i++) {
          const dx=x+rng.range(-.121,.121),d=(i-12.5)*.242+rng.range(-.088,.088);
          wheat(k.cloth,ground,rng,dx,d);
        }
      } else {
        for(let i=0;i<6;i++){
          squash(k.b,k.cloth,ground,rng,x+rng.range(-.153,.153),(i-2.5)*1.083+rng.range(-.19,.19));
        }
      }
    }
    end();
  }
}
