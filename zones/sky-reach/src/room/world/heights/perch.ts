/** The watch fire at Crow’s Perch. At the signal the old bird raises
 * its wings. When the wall falls its line of lamps goes all the way
 * up the steps, right to the first metre of the high road home. */
import type { Group, Vector3 } from 'three';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import type { Kit } from '../kit.ts';
import { V, TAU, PI, SIDES, ease } from '../kitewick/craft.ts';
import { crowGate } from './crowgate.ts';
import { SIGNAL, rise } from './approach.ts';
import { detail } from '../artDistance.ts';
import type { Zone } from '../zone.ts';
import { bronze, enamel, gilt, ink, marble, night, rose, salt, slate, verde, white } from './palette.ts';

const {cos,sin}=Math;
const {yaw:azimuth,length}=SIGNAL;
const eye:Paint={color:[0xf97112,0xffec8f],kind:4,emissive:2.051};
const feather:Paint={color:[0x212038,0x404672],kind:7};
const ash:Paint={color:[0x2a2134,0x683a36],kind:2,ao:[.68,.89]};
const point=(x:number,y:number,d:number)=>V(x*cos(azimuth)+d*sin(azimuth),y,d*cos(azimuth)-x*sin(azimuth));

function base(b:MeshBuilder){
  b.cyl(2.493,2.68,1.023,24,slate,0,-.806,0);
  b.cyl(2.248,2.344,.814,24,marble,0,.208,0);
  b.cyl(2.511,2.283,.153,24,salt,0,1.011,0);
  b.cyl(2.47,2.542,.079,24,night,0,1.164,0);
  b.cyl(2.468,2.503,.036,24,gilt,0,1.24,0);
  const mid=detail(b,'throughMid');
  for(let i=0;i<24;i++){
    b.push().rotateY(TAU*(i+.5)/24);
    b.box(.63,.235,.144,i%2?salt:white,0,.094,2.489);
    b.box(.56,.657,.282,i%3?rose:slate,0,.59,2.239);
    b.box(.639,.155,.264,white,0,.989,2.317);
    b.box(.029,.648,.057,bronze,.287,.621,2.352);
    b.push().translate(0,.609,2.393).rotateZ(PI/4);
    b.box(.304,.304,.068,bronze);
    b.box(.231,.231,.073,enamel[2]);
    b.box(.107,.107,.086,gilt);
    b.pop();
    b.pop();
  }
  mid();
  b.lathe([[.01,1.263],[.93,1.26],[1.141,1.359],[1.497,1.907],[1.598,2.048],[1.628,2.146],
    [1.322,2.141],[1.097,1.839],[.011,1.796]],32,bronze);
  b.ring(1.559,.102,8,32,gilt,0,2.108,0);
  b.ring(1.336,.113,8,32,night,0,1.775,0);
  b.cyl(1.205,1.135,.062,24,ash,0,1.812,0);
  const near=detail(b,'near');
  for(let i=0;i<21;i++){
    b.push().rotateY(TAU*i/21);
    b.pole(V(0,1.321,.923),V(0,2.181,1.512),.147,7,i%3===0?gilt:verde,.052);
    b.blob(.126,.149,.093,1,bronze,0,1.884,1.485);
    b.blob(.079,.071,.074,0,gilt,0,1.884,1.545);
    b.blob(.284,.139,.343,0,ash,0,1.895,.516+.287*sin(i*13));
    b.pop();
  }
  near();
}

/** Hollow cheeks, a long curved bill and three chased gold quills.
 * The beak always points to the beginning of Hesk's road. */
function head(b:MeshBuilder){
  b.pole(V(0,1.359,1.016),V(0,2.456,1.86),.483,10,night,.417);
  b.blob(.482,.489,.636,2,feather,0,2.533,1.864);
  b.blob(.437,.355,.527,1,verde,0,2.38,1.868);
  for(const s of SIDES){
    const root=V(.346*s,2.74,2.218),lower=V(.229*s,2.353,2.285);
    const ridge=V(0,2.807,2.546),tip=V(0,2.333,3.041),lip=V(0,2.426,2.841);
    const apex=V(0,2.849,2.06);
    b.tri(root,lower,ridge,gilt,true);
    b.tri(apex,ridge,root,bronze,true);
    b.tri(lower,tip,ridge,bronze,true);
    b.tri(lower,lip,V(0,2.29,2.325),night,true);
    b.blob(.068,.197,.226,2,bronze,.393*s,2.61,2.004);
    b.blob(.063,.137,.151,2,gilt,.424*s,2.616,2.015);
    b.blob(.057,.095,.116,2,night,.452*s,2.61,2.015);
    b.beam(V(.439*s,2.689,2.209),V(.513*s,2.852,1.681),.082,gilt,.114);
    for(let i=0;i<4;i++){
      const u=i*.091;
      b.tri(V(.367*s,2.714-u,1.986),V(.471*s,2.568-u,1.929),V(.711*s,2.379-u,1.391),i%2?enamel[2]:verde,true);
    }
    for(let i=0;i<3;i++){
      const x=.076+i*.117;
      b.pole(V(x*s,2.849,1.868),V((x+.144)*s,3.311-.137*i,1.309),.102,7,gilt,.022);
    }
  }
}

function vanes(b:MeshBuilder,side:number){
  // Primary feathers overlap like shingles. A raised brass quill
  // runs between the blue and violet halves of every feather.
  for(let i=0;i<9;i++){
    const t=i/8,bend=sin(t*PI),reach=1.744+1.199*bend+.125*cos(t*TAU);
    function pointAt(u:number,v:number){
      const width=(.315+.094*bend)*Math.pow(Math.max(.0001,sin(.094+u*(PI-.094))),.56);
      const tip=v*u*(1-u)*.218;
      return V(side*(.074*t+u*(.479+.186*t)+.271*sin(PI*u)+.152*v*v*width+.027*v),
        reach*u-.067*v*v*width,1.09-2.154*t+u*(.739-1.947*t)-.538*u*u+width*v-tip);
    }
    for(let j=0;j<9;j++){
      const u=j/9,U=(j+1)/9;
      const a=pointAt(u,0),c=pointAt(U,0);
      for(const s of SIDES){
        const bevel=pointAt(u,s*.863),rim=pointAt(U,s*.863);
        b.quad(a,c,rim,bevel,j===6?gilt:s===1?feather:i%2?enamel[2]:verde,true);
        b.quad(bevel,rim,pointAt(U,s),pointAt(u,s),j>6?bronze:night,true);
      }
      b.pole(a,c,.024-.012*u,5,bronze,.024-.012*U);
    }
    const quill=pointAt(.484,0);
    b.blob(.064,.168,.098,1,gilt,quill.x,quill.y,quill.z);
    b.blob(.074,.123,.067,1,ink[2],quill.x,quill.y,quill.z);
  }
  b.pole(V(0,0,-1.167),V(0,0,1.158),.183,10,night);
  for(const end of [-1,1]){
    b.pole(V(0,0,1.032*end),V(0,0,1.189*end),.241,14,bronze);
    b.blob(.169,.169,.101,1,gilt,0,0,1.211*end);
  }
}

function stairs(z:Zone,k:Kit,c:Vector3){
  // The ground drops away immediately in front of the bird. Span
  // the hollow on struts. The collision surface uses the same rise.
  const top=z.pt('crows_perch',13,-7).y-c.y+.063;
  const start=SIGNAL.first,count=36,slope=length-start,w=1.492;
  const step=(j:number)=>start+slope*j/count;
  const y=(j:number)=>rise(j/count);
  const b=k.b;
  k.walkSurface='stone';
  for(let j=1;j<=5;j++){
    const foot=point(0,0,step(6*j)).add(c);
    z.h.world.addClearing('crows_perch',foot.x,foot.z,2.54);
  }
  for(let j=0;j<count;j++){
    const low=y(j),high=y(j+1),u=step(j),v=step(j+1);
    k.walk.quad(V(-w,low,u),V(-w,high,v),V(w,high,v),V(w,low,u),slate);
    b.box(w*2,.293,v-u-.011,j%6?salt:rose,0,low-.067,(u+v)/2);
    b.box(w*2+.078,.037,.049,j%6?slate:bronze,0,low+.014,u);
    for(const s of SIDES){
      b.box(.281,.309,v-u,j%6?marble:enamel[2],s*(w-.141),low-.06,(u+v)/2);
      b.beam(V(s*w,low-.303,u),V(s*w,high-.303,v),.207,bronze);
      if(j%6!==0)continue;
      b.cyl(.231,.329,8.632,9,slate,s*w,low-8.7,u);
      b.cyl(.286,.21,.158,9,bronze,s*w,low-.176,u);
      b.box(.297,.453,.301,night,s*w,low+.132,u);
      b.box(.353,.089,.356,gilt,s*w,low+.353,u);
      b.ring(.143,.04,5,10,verde,s*w,low+.442,u);
      b.beam(V(s*w,low-1.354,u),V(s*(w-.233),low+.057,u+1.029),.126,night);
    }
  }
  crowGate(k,top);
  return {step,y,w,top};
}

export function homeSignal(z:Zone,c:Vector3,k:Kit){
  k.at(c.x,c.y,c.z,azimuth);
  base(k.b);
  head(k.b);
  const s=stairs(z,k,c);
  const wings:Group[]=SIDES.map(side=>{
    const g=z.piece(({b})=>vanes(b,side));
    g.name='The signal crow • '+side;
    g.rotation.order='YXZ';
    g.rotation.y=azimuth;
    g.position.copy(c).add(point(side*1.607,1.977,0));
    return g;
  });
  const lights=z.piece(({b})=>{
    for(const side of SIDES){
      b.blob(.057,.083,.095,2,eye,.473*side,2.61,2.015);
      for(let i=0;i<36;i+=6){
        const x=s.w*side,y=s.y(i),d=s.step(i);
        b.blob(.136,.274,.136,1,eye,x,y+.599,d);
        b.beam(V(side*1.073,y+.095,d+.12),V(side*.151,y+.095,d+.275),.062,eye);
      }
      b.box(.412,.207,.412,eye,2.31*side,s.top+1.636,length);
      b.pole(V(2.31*side,s.top+3.114,length),V(2.732*side,s.top+4.661,length),.088,8,eye,.012);
    }
  },false);
  lights.name='Crow’s Perch • the high road';
  lights.position.copy(c);
  lights.rotation.y=azimuth;
  lights.visible=false;
  let spread=0;
  z.onBind.push(({rpg})=>{
    if(rpg.flag('hesk_home_light')>0)spread=rpg.quests.isComplete('mq09')?1:.59;
  });
  z.ticks.push((dt,{rpg})=>{
    const done=rpg.flag('hesk_home_light')>0;
    const open=done&&rpg.quests.isComplete('mq09');
    lights.visible=open;
    const target=open?1:done?.59:0;
    spread+=Math.sign(target-spread)*Math.min(dt*.781,Math.abs(target-spread));
    for(let i=0;i<2;i++){
      const arc=.061+.974*ease(0,1,spread);
      wings[i].rotation.z=(i? -1:1)*arc;
    }
  });
}
