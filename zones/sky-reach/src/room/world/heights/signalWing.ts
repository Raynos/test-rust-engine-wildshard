/** The volunteer flight at Gale. From the wharf their kites read as
 * swallows. From the course you can see the bent battens through the
 * silk, the lamp under the beak and the two whistles on each keel. */
import type { Paint } from '../../util/meshBuilder.ts';
import { signalLeg } from '../../game/data/journey.ts';
import type { Kit } from '../kit.ts';
import { bell, beam, ease, hemp, panel, PI, SIDES, V } from '../kitewick/craft.ts';
import type { Zone } from '../zone.ts';
import { bronze, gilt, ink, light, night, verde } from './palette.ts';

const {sin, cos} = Math;
const bone = 0xffe5ab, scarlet = 0xe3492d, wine = 0x942a4d;
const flights = [
  [0x173b53, 0x0f938e, 0x78dfcb, bone, 0xfb6a24],
  [0x542c55, 0xaf2859, 0xff784d, bone, 0xffbf38],
  [0x2a3149, 0x315db6, 0x6fcce1, bone, 0xff5527],
];

/** Each batten is cut separately. In the upturn at the wrist the dark
 * leading edge narrows to a line and the three primaries separate. */
const ribs = [
  [0, .11, 1.32, -1.32], [.38, .21, 1.17, -.77], [.74, .31, .95, -.59],
  [1.04, .39, .83, -.69], [1.31, .425, .78, -.91], [1.57, .47, .666, -.88],
  [1.756, .511, .53, -1.17], [1.88, .535, .39, -.94], [2.08, .55, .186, -1.41],
  [2.19, .576, .047, -1.23], [2.395, .615, -.252, -1.72],
  [2.492, .664, -.485, -1.513], [2.63, .76, -.89, -1.98], [2.67, .79, -1.458, -1.83],
];
const bars = [0, .028, .108, .162, .22, .331, .48, .62, .665, .819, .93, .974, 1];

function sail(s:number, i:number, f:number, raise=0) {
  const [x,y,a,b] = ribs[i];
  return V(s*(x+.073*x*sin(f*PI)), y-.21*f+sin(f*PI)*(.138+.059*sin(x*3))+raise, a+(b-a)*f);
}

function tern(k:Kit, rank:number) {
  const b=k.b, cloth=k.cloth, palette=flights[rank];
  const lacquer:Paint={color:palette[0],finish:26};
  const head:Paint={color:[palette[1],palette[2]],finish:26};
  b.beam(V(0,.136,1.5),V(0,-.176,-1.492),.109,beam,.122);
  b.blob(.246,.19,.73,2,lacquer,0,.066,.69);
  b.blob(.226,.17,.282,2,head,0,.144,1.16);
  b.beam(V(0,.132,1.24),V(0,.153,1.547),.109,gilt,.066);
  b.beam(V(0,-.088,.815),V(0,-.342,.142),.084,bronze);
  b.beam(V(0,-.133,-.94),V(0,-.342,.142),.078,verde);
  b.ring(.132,.023,6,16,gilt,0,-.326,.14);
  b.blob(.093,.113,.178,1,light[1],0,-.376,.16);
  for (const s of SIDES) {
    b.sphere(.091,8,5,gilt,s*.188,.189,1.194);
    b.sphere(.057,8,5,night,s*.232,.203,1.212);
    b.sphere(.019,6,4,light[1],s*.271,.22,1.241);
    b.beam(V(0,-.339,.14),sail(s,4,.283),.016,hemp);
    b.beam(V(0,-.146,-1.38),sail(s,6,.873),.013,hemp);
    b.beam(V(s*.153,-.039,.542),V(s*.153,-.145,-.412),.07,bronze);
    b.beam(V(s*.153,-.133,-.357),V(s*.153,-.146,-.49),.097,gilt);
    b.beam(V(s*.153,-.146,-.492),V(s*.153,-.147,-.503),.072,night);
    for (let i=0;i<ribs.length-1;i++) {
      b.beam(sail(s,i,0),sail(s,i+1,0),.041,i<6?beam:gilt);
      const t = (i%2===0 ? .022 : .012);
      for(let q=0;q<bars.length-1;q++){
        const a=bars[q], d=bars[q+1];
        let tone=[4,0,3,1,2,1,1,3,0,1,0,4][q];
        if(i>6 && q>3 && q<9) tone = q%3===0 ? 2 : i%2===0 ? 0 : 1;
        // Three interrupted sunbursts, visible on both faces.
        if(i>=1 && i<6 && q>=3 && q<=8){
          const dist=Math.abs(i-3)+Math.abs(q-5.5);
          tone=dist>3?1:dist>2?3:dist>1?4:0;
        }
        panel(cloth,sail(s,i,a),sail(s,i,d),sail(s,i+1,d),sail(s,i+1,a),
          palette[tone],a*.028,d*.028,.61);
        if(q%2===0) b.beam(sail(s,i,a,-.012),sail(s,i,bars[Math.min(q+2,bars.length-1)],-.012),t,beam,.014);
      }
    }
    // Forked, counterweighted train. The two tails have different hems.
    const strand=(q:number,edge:number) => V(s*(.107+q*.857+edge*(.28-.163*q)+.066*sin(q*5)),
      -.012+.16*sin(q*5.41)-q*.428, -.71-q*(2.107+.27*s)+.128*edge);
    b.beam(strand(0,0),strand(.447,0),.03,gilt);
    for(let i=0;i<17;i++) {
      const a=i/17,d=(i+1)/17;
      for(let j=0;j<2;j++) {
        const lo=j?.26:0, hi=j?1:.26;
        panel(cloth,strand(a,lo),strand(d,lo),strand(d,hi),strand(a,hi),
          palette[j===0?4:i>14?0:i%6===4?3:1],a*a*.25,d*d*.25,.68);
      }
    }
  }
}

/** Each mark is an open lane, even for two boards abreast. Keep both
 * poles outside it. Wheels face oncoming riders. */
function marker(k:Kit, finish:boolean) {
  const b=k.b;
  b.cyl(.049,.079,3.58,8,beam,0,-.71,0);
  b.cyl(.168,.243,.45,8,verde,0,-.122,0);
  for(const y of [.22,1.56,2.648,2.79]) b.cyl(.084,.084,.076,8,gilt,0,y,0);
  b.torus(.287,.039,6,22,bronze,0,3.077,0);
  b.torus(.221,.024,5,20,light[1],0,3.077,0);
  b.push().translate(0,3.077,0).rotateZ(PI/4);
  b.box(.183,.183,.078,light[1]);
  b.pop();
  bell(b,0,1.468,0,.394);
  const p=(t:number,v:number)=>V(.052+.927*t-.241*v*t,2.636-.893*v+.065*sin(t*4)+.091*t,.161*sin(t*4.1)+v*.057);
  for(let i=0;i<9;i++)for(let j=0;j<7;j++){
    const a=i/9,c=(i+1)/9,d=j/7,e=(j+1)/7;
    const stripe=finish ? i===2||i===5 : i===4;
    panel(k.cloth,p(a,d),p(c,d),p(c,e),p(a,e),
      j===0||j===6?wine:stripe?bone:scarlet,a*.14,c*.14,.72);
  }
  b.beam(V(-.115,2.66,0),V(.284,2.67,.118),.04,ink[1]);
}

/** The flight banks from the vane to the two pennants and then hooks
 * over the shrine. Its position follows the rider's actual progress.
 * Pausing on the ground holds the kites in a headwind. */
export function signalWing(z:Zone) {
  const home=z.pt('shrine_gale',0,0);
  // Keep the first swoop and the rescue visible from the board. The
  // shrine's central clearing stops short of this arc on its south rim.
  for(const [x,d] of [[-14,4],[-13,10],[-9,14],[-3,15],[3,15],[8,13]])
    z.h.world.addClearing('shrine_gale',home.x+x,home.z+d,5.42);
  const marks=[false,true].map(finish=>{
    const node=z.piece(k=>marker(k,finish));
    node.name=finish?'Gale • second pennant':'Gale • first pennant';
    node.visible=false;
    z.onBind.push(()=>{
      const site=z.h.sites.pos(finish?'shrine_gale_finish':'shrine_gale_check');
      if(!site)return;
      const x=site.x+(finish?-.164:-1.95), d=site.z+(finish?2.96:2.53);
      node.position.set(x,z.isl('shrine_gale').topY(x,d)??site.y-1,d);
      node.rotation.y=finish?-PI*.52:-PI*.746;
    });
    return node;
  });
  const wings=flights.map((_,i)=>{
    const node=z.piece(k=>tern(k,i));
    node.name='Gale • swallow '+(i+1);
    node.visible=false;
    return node;
  });
  let u=0,age=0;
  z.ticks.push((dt,{rpg,player})=>{
    const leg=signalLeg(rpg);
    const ready=leg==='spent';
    const called=leg!=='vane';
    const near=home.distanceToSquared(player.pos)<136*136;
    const lit=!!rpg.flag('shrine_order:gale');
    for(const m of marks)m.visible=near&&!lit;
    if(ready)age+=dt;
    else age=0;
    const show=near&&!lit && age<4.8 && (called || rpg.quests.isActive('mq08'));
    for(const w of wings) w.visible=show;
    if(!show){u=0;return}
    const dx=player.pos.x-home.x,dz=player.pos.z-home.z;
    const check=leg==='finish';
    const travel=ready?1:check?.5+.5*ease(-9.5,8.4,dx):.5*ease(.7,13.4,dz);
    const target=called?.18+.82*travel:0;
    // Brake on a miss instead of flying back through the two gateposts.
    u+=Math.max(0,Math.min(dt*.92,target-u));
    for(let i=0;i<wings.length;i++){
      const w=wings[i],s=i-1;
      const t=z.time*1.741+i*2.915;
      const f=Math.min(1,Math.max(0,u-.063*Math.abs(s)));
      const a=.266+1.54*f;
      const r=16.7+4.86*s+.74*sin(t*.52)*(1-f);
      const turn=ease(0,1.33,age);
      const far=ease(.55,4.8,age);
      const x=-cos(a)*r+turn*(4.2+2*s)+far*(26*s-13);
      const y=3.21+Math.abs(s)*.841-s*.65+1.48*(1-ease(0,.31,f))+.436*sin(t)
        +turn*4.22+far*19;
      const d=sin(a)*r+2.971-38*turn-47*far;
      w.position.set(home.x+x,home.y+y,home.z+d);
      w.rotation.set(-.044-.116*cos(t)-.21*turn,a+turn*(1.54-.334*s),
        -.16-.073*s+.177*cos(t*.719)-sin(PI*turn)*.85,'YXZ');
      if(age>4.04)w.scale.setScalar(1-ease(4.04,4.8,age));
      else w.scale.setScalar(1);
    }
  });
}
