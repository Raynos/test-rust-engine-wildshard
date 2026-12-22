import type { Vector3 } from 'three';
import { audio } from '../../../cuts/audio.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import { ease, PI, SIDES, V } from '../kitewick/craft.ts';
import type { Zone } from '../zone.ts';
import { bronze, gold, sky, soot, SPAN, SPINDLE, teal, TOWER_TURN } from './tower.ts';

const {sin,cos,exp}=Math;
const shell:Paint={color:[0xac5434,0xffc76b],kind:7,ao:[.84,1]};
const deep:Paint={color:[0x321d33,0x915046],kind:7,ao:[.68,.93]};
const sill=.34;
const mouth=-4.114;
const half=PI/4-.0031;

// A matching compass mark on the lips lines up with the ones on the
// ground. The four bronze castings separate along the four bright seams.
function casting(b:MeshBuilder){
  const pt=(a:number,y:number,r:number)=>V(r*sin(a),y,r*cos(a)-sill);
  const band=(y0:number,r0:number,y1:number,r1:number,p:Paint)=>{
    for(let i=0;i<16;i++){
      const a=(i/8-1)*half,c=a+half/8;
      b.quad(pt(a,y0,r0),pt(c,y0,r0),pt(c,y1,r1),pt(a,y1,r1),p);
    }
  };
  const profile:[number,number,Paint][]=[
    [mouth,2.036,gold],[mouth+.088,2.08,gold],[-3.954,2.042,soot],[-3.922,2.026,sky],
    [-3.871,2.004,bronze],[-3.793,1.937,shell],[-3.526,1.723,gold],[-3.49,1.738,gold],
    [-3.423,1.711,teal],[-3.109,1.556,gold],[-3.046,1.576,bronze],[-2.995,1.508,shell],
    [-2.38,1.294,shell],[-1.51,1.151,shell],[-1.127,1.086,gold],[-1.04,1.107,teal],
    [-.83,1.044,gold],[-.782,1.063,bronze],[-.536,.892,shell],[-.388,.567,soot],
    [-.342,.211,soot],[-.582,.207,deep],[-.746,.735,deep],[-1.006,.833,deep],
    [-2.23,1.033,deep],[-3.11,1.321,bronze],[-3.48,1.478,deep],[-3.774,1.676,teal],
    [-3.882,1.722,sky],[-3.939,1.755,gold],[mouth,1.879,bronze],
  ];
  for(let j=0;j<profile.length;j++){
    const [y,r,col]=profile[j];
    const [ny,nr]=profile[(j+1)%profile.length];
    band(y,r,ny,nr,col);
  }
  for(const s of SIDES){
    // The edges are solid metal, visible from the open airshaft.
    const pairs=[[0,30],[5,28],[8,26],[10,25],[12,24],[15,23],[18,22],[20,21]];
    for(let j=1;j<pairs.length;j++){
      const point=(i:number)=>pt(s*half,profile[i][0],profile[i][1]);
      const [a,d]=pairs[j-1], [p,q]=pairs[j];
      b.quad(point(a),point(p),point(q),point(d),j%2?bronze:gold,true);
    }
    for(const a of [s*(half-.03),s*.381]){
      const rim=(j:number)=>pt(a,profile[j][0],profile[j][1]+.017);
      for(let j=11;j<14;j++)b.beam(rim(j),rim(j+1),.036,gold);
    }
  }
  // Cypress and a whale tail in fired blue enamel run around the waist.
  const mid=detail(b,'throughMid');
  for(let k=-1;k<=1;k++){
    const a=k*.517;
    const at=(dx:number,y:number,pad=0)=>pt(a+dx,y,1.086+(-y-1.127)*.171+pad+.038);
    const top=at(0,-1.16),bottom=at(0,-2.493);
    for(const s of SIDES){
      const corner=at(.203*s,-1.812,.031);
      const knot=at(0,-1.866,.12);
      b.tri(top,corner,knot,teal,true);
      b.tri(bottom,corner,knot,deep,true);
      b.pole(corner,top,.029,5,gold);
      b.pole(corner,bottom,.029,5,gold);
      b.tri(at(s*.177,-1.673,.062),at(s*.119,-1.838,.127),at(0,-1.902,.153),gold,true);
      b.tri(at(s*.09,-1.804,.13),at(0,-2.136,.14),at(0,-1.882,.167),sky,true);
    }
    const jewel=at(0,-1.587,.184);
    b.blob(.061,.092,.072,1,sky,jewel.x,jewel.y,jewel.z);
  }
  mid();
  const close=detail(b,'near');
  for(let j=0;j<8;j++){
    const a=(j-3.5)*.194;
    const A=pt(a,-3.467,1.748),B=pt(a-.09,-3.286,1.68);
    const C=pt(a,-3.105,1.597),D=pt(a+.09,-3.286,1.68);
    b.quad(A,B,C,D,gold,true);
    const gem=pt(a,-3.287,1.716);
    b.blob(.047,.071,.053,0,j%2?teal:sky,gem.x,gem.y,gem.z);
    for(const y of [-4.138,-3.717]){
      const q=pt(a,y,y<-4?1.96:1.912);
      b.blob(.041,.043,.043,0,soot,q.x,q.y,q.z);
    }
  }
  close();
  // Trunnion on the travelling carriage. The rail disappears into the
  // four holes in the overhead frame as its casting travels out.
  b.box(.272,.4,.237,soot,0,-.237,0);
  b.pole(V(-.311,0,0),V(.311,0,0),.177,10,bronze);
  for(const s of SIDES)b.pole(V(s*.263,0,0),V(s*.371,0,0),.132,8,gold);
}

function tongue(b:MeshBuilder){
  b.cyl(.049,.088,3.144,10,soot,0,-3.154);
  b.cyl(.111,.098,.623,8,bronze,0,-2.532);
  for(const y of [-.15,-1.88,-2.04,-2.28,-2.43,-3.102])b.cyl(.113,.119,.069,8,gold,0,y);
  b.lathe([[0,-3.677],[.14,-3.58],[.269,-3.464],[.312,-3.327],[.288,-3.214],
    [.118,-3.064],[0,-3.059]],14,bronze);
  b.ring(.295,.033,6,18,gold,0,-3.337,0);
  b.ring(.223,.041,6,18,sky,0,-3.189,0);
  b.torus(.116,.033,6,12,soot,0,-3.693,0);
}

function carriage(b:MeshBuilder){
  b.box(.169,.281,SPAN+.32,soot,0,.52,SPAN*.5-.063);
  for(const s of SIDES){
    b.box(.116,.212,.215,bronze,s*.231,.155,.015);
    b.box(.058,.084,SPAN+.31,gold,.088*s,.526,SPAN*.5-.063);
  }
  b.cyl(.153,.284,.221,10,teal,0,.184,0);
}

export function instrument(z:Zone,c:Vector3){
  const petals=Array.from({length:4},(_,i)=>{
    const yaw=TOWER_TURN+i*PI*.5;
    const sled=z.piece(k=>carriage(k.b));
    const hood=z.piece(k=>casting(k.b));
    const clapper=i%2===0?z.piece(k=>tongue(k.b)):null;
    sled.name='Belfry • carriage '+i;
    hood.name='Belfry • shell '+i;
    sled.rotation.y=yaw;
    sled.add(hood);
    if(clapper){
      hood.add(clapper);
      clapper.position.set(0,-.579,.045);
      clapper.name='Belfry • heart '+i;
    }
    return {yaw,sled,hood,clapper};
  });
  const place=(t:number,open:boolean)=>{
    const travel=open?ease(.137,1.097,t):0;
    const sweep=open?ease(.239,1.14,t):0;
    const recoil=t>1.05?.068*sin((t-1.05)*10.4)*exp(-3.12*(t-1.05)):0;
    const pulse=t>.156?.018*sin((t-.156)*66)*exp(-6.43*(t-.156)):0;
    for(const {yaw,sled,hood,clapper} of petals){
      const r=sill+travel*(SPAN-sill);
      sled.position.set(c.x+sin(yaw)*r,c.y+SPINDLE,c.z+cos(yaw)*r);
      hood.rotation.x=-.81*sweep-recoil+pulse;
      if(clapper){
        const strike=t<.157?.359*ease(0,.157,t):.359*cos((t-.157)*6.21)*exp(-2.48*(t-.157));
        clapper.rotation.x=-strike+.61*sweep-recoil;
      }
    }
  };
  let age=-1,wasAwake=false;
  place(0,false);
  const at=c.clone();
  z.ticks.push((dt,ctx)=>{
    if(age>=0&&!ctx.rpg.flag('belfry_bell_rung')){
      age=-1;
      wasAwake=false;
      place(0,false);
    }
    if(age>=0){
      const prev=age;
      age+=dt;
      if(prev<.157&&age>=.157){
        at.set(c.x,c.y+3.012,c.z);
        audio.play('bell_toll',{pos:at,volume:1.49,pitch:.879});
        for(const side of SIDES){
          at.set(c.x+1.76*side*sin(TOWER_TURN),c.y+3.059,c.z+1.76*side*cos(TOWER_TURN));
          ctx.fx.burst(at,31,[1.47,1.93,2.6],5.45,.076,.548,-3.9);
          ctx.fx.ring(at,.106,2.903,.47,[1.63,2.55,2.93],.117);
        }
      }
      place(age,true);
      if(age>=4){place(10,true);age=-1;wasAwake=true;}
      return;
    }
    const awake=ctx.rpg.unlocked('great_updraft');
    if(awake!==wasAwake){
      wasAwake=awake;
      place(awake?10:0,awake);
    }
  });
  return ()=>{age=0;};
}
