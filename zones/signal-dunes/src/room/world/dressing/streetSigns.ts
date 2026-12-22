import { NPC } from '../cast.ts';
import { S, M, boxGeo } from './kit.ts';
import type { Area } from './kit.ts';

const x=-1.2,z=9.2;
export const signs=[
  { text:'PENS', target:NPC.hask, ink:'#933820', stain:0x762e1e },
  { text:'WARDEN', target:NPC.rahe, ink:'#293b62', stain:0x1d3047 },
  { text:'MARKET', target:NPC.fenn, ink:'#995623', stain:0x743f29 },
  { text:'WELL', target:{x:-11.2,z:13.4}, ink:'#15535b', stain:0x194347 },
].map((s,i)=>({...s,h:2.37-.337*i,yaw:Math.atan2(z-s.target.z,s.target.x-x)}));

/** Four individually angled fingers have names on both sides. All
 * eight enamel faces share the bottom strip of the notice texture. */
export function printSigns(c:CanvasRenderingContext2D, top:number) {
  for(const [i,s] of signs.entries()){
    c.save();
    c.translate(i%2*288,top+Math.floor(i/2)*64);
    c.fillStyle=s.ink;
    c.fillRect(0,0,288,64);
    c.strokeStyle='#f3c475';
    c.lineWidth=2;
    c.strokeRect(8,7,272,50);
    c.fillStyle='#ffdfa0';
    for(let i=0;i<83;i++) {
      c.globalAlpha=.16;
      c.fillRect((i*59)%283,(i*17)%61,4,1);
    }
    c.globalAlpha=1;
    c.textAlign='center';
    c.font='bold 40px Georgia,serif';
    c.fillText(s.text,144,46,201);
    for(const side of [-1,1]){
      c.beginPath();
      const cx=144+side*115;
      c.moveTo(cx-8,32);
      c.lineTo(cx,20);c.lineTo(cx+8,32);c.lineTo(cx,44);
      c.fill();
    }
    c.restore();
  }
}

export function signFaces(A:Area,origin:{x:number;y:number;z:number},points:number[],uv:number[],
  tone:number[],faces:number[],height:number){
  const base=A.h(x,z)-origin.y;
  for(const [i,s] of signs.entries())for(const side of [1,-1]){
    const c=Math.cos(s.yaw),d=Math.sin(s.yaw),start=points.length/3;
    for(const v of [-1,1])for(const u of [-1,1]){
      const run=.583+side*u*.458;
      points.push(x-origin.x+c*run+d*side*.041,base+s.h-.099*v,z-origin.z-d*run+c*side*.041);
      uv.push((i%2+.5+u*.489)/2,(128-Math.floor(i/2)*64-32-v*30)/height);
      tone.push(.98,.97,.96);
    }
    faces.push(start,start+2,start+1,start+2,start+3,start+1);
  }
}

export function townSign(A:Area) {
  const b=A.props,y=A.h(x,z);
  const bronze={surf:S.METAL,color:0x995429,color2:0xe2ae64,ground:null,cutaway:true};
  const wood={surf:S.WOOD,color:0x492d1c,color2:0xa47849,ground:null,cutaway:true};
  b.cyl(x,y-.4,z,.074,.094,3.16,{...wood,seg:7,ground:y});
  b.cyl(x,y-.2,z,.127,.177,.45,{surf:S.STONE,color:0x60422d,color2:0xc09e6e,seg:7,ground:y,cutaway:true});
  b.cyl(x,y+2.71,z,0,.104,.195,{...bronze,seg:6});
  for(const h of [.24,.45,1.147,1.845,2.569,2.69])b.cyl(x,y+h,z,.107,.111,.047,{...bronze,seg:8});
  const end=boxGeo(.185,.185,.069).clone().translate(0,-.0925,0);
  for(const s of signs)b.frame(x,y+s.h,z,s.yaw,()=>{
    b.box(.471,-.136,0,1.21,.272,.071,{...wood,tint:.12});
    b.add(end,M(1.072,0,0,0,0,-Math.PI/4),{...wood,color:s.stain,color2:0xd3a66e});
    for(const side of [1,-1]){
      b.cyl(.011,0,side*.06,.021,.024,.044,{...bronze,seg:7,rx:side*Math.PI/2});
      for(const dy of [-1,1])b.beam(1.067,.09*dy,side*.037,1.154,0,side*.037,.024,bronze);
    }
  });
  end.dispose();
  A.post(x,y,z,2.6,.09);
}
