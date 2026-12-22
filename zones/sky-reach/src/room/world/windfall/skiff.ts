import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import type { Zone } from '../zone.ts';
import { P, PI, SIDES, TAU, V, beam, brass, hemp, panel, redwood, stay } from '../kitewick/craft.ts';
import { skiff, waterLevel } from './water.ts';

const { halfLength: len, halfBeam: beamRadius, deck } = skiff;
const bright: Paint = { color: [0xa65e35,0xf5c383], grain: true };
const iron: Paint = { color: [0x402d41,0x826867], kind: KIND.metal };
const wash: Paint = { color: [0x117080,0x339999], grain: true };
const stripe: Paint = { color: [0x952f29,0xdc5531], grain: true };
const rope: Paint = { color: [0x8d4d2d,0xe8aa61] };
const tar: Paint = { color: [0x24203a,0x52404b], grain: true };
const rise = (t: number) => Math.pow(t,4)*(.275+.114*t);
const half = (t: number) => .033+(beamRadius-.033)*Math.pow(1.-t*t,.78)*(1.-.12*t);

function hull(k: Kit): void {
  const b = k.b;
  // Clinker planks overlap. The ends curve up towards the stem.
  const profile: [number,number,number,Paint][] = [
    [.15,-.324,.035,tar],[.644,-.189,.228,beam],[.805,-.096,.522,wash],
    [.903,.034,.651,wash],[.947,.16,.84,{color:0x509e91,grain:true}],
    [.985,.204,.981,bright],[1,.301,1,stripe],[.938,.299,1,redwood],
  ];
  const section = (t: number, s: number, row: number) => {
    const [w,h,up] = profile[row];
    return V(s*half(t)*w,h+rise(t)*up,t*len);
  };
  const stations = 18;
  for (let i=0; i<stations; i++) {
    const u=i/stations*2-1, v=(i+1)/stations*2-1;
    const a=half(u)*.948, c=half(v)*.948;
    const plank = {color:[0xcc7642,0xd7814b,0xe3975f,0xbb7147][i%4],grain:'x' as const};
    b.quad(V(-a,deck,len*u),V(-c,deck,len*v),V(c,deck,len*v),V(a,deck,len*u),plank);
    for (const s of SIDES) {
      for (let j=0; j<profile.length-1; j++) {
        const x=section(u,s,j), y=section(v,s,j), z=section(v,s,j+1), w=section(u,s,j+1);
        if (j>0 && j<6) { x.x+=s*.016; y.x+=s*.016; x.y-=.023; y.y-=.023; }
        if(s===-1) b.quad(x,y,z,w,profile[j][3]); else b.quad(w,z,y,x,profile[j][3]);
      }
      const m=section(u,s,6), n=section(v,s,6);
      b.beam(m,n,.066,bright,.091);
      const fine=detail(b,'near');
      b.quad(V(s*a,deck,len*u),V(s*c,deck,len*v),n,m,beam,true);
      b.pole(section(u,s,4),section(v,s,4),.011,4,brass);
      if (i>0 && i<stations-1) {
        const z=len*u;
        b.box(a*1.864,.007,.012,beam,0,deck+.001,z);
        b.cyl(.013,.018,.013,6,iron,s*a*.804,deck-.004,z+.047);
        if (i%2===0) b.beam(V(s*a*.892,deck-.033,z),m,.054,redwood);
      }
      fine();
    }
  }
  b.box(.081,.072,len*1.96,tar,0,-.32,0);
  for (const s of SIDES) {
    const h=rise(s)+.33;
    b.pole(V(0,-.316,s*(len-.115)),V(0,h+.061,s*(len+.106)),.061,7,beam,.092);
    b.cyl(.081,.113,.121,8,brass,0,h,s*(len+.106));
    b.push().translate(0,.328,s*1.54).rotateX(s*-.06);
    b.box(half(.74)*1.878,.064,.292,bright);
    b.box(half(.79)*1.878,.064,.053,stripe,0,0,s*.162);
    b.pop();
  }
  // Main planked landing and the two raised thwarts.
  k.solid(0,deck-.243,0,.677,.243,1.381);
  for (const s of SIDES) k.solid(0,.114,s*1.591,.394,.243,.21);
}

/** Willow ribs under a woven trap. */
function trap(b: MeshBuilder): void {
  b.push().translate(-.32,deck+.221,.872).rotateY(.194).rotateX(PI*.5);
  const end=detail(b,'near');
  b.cyl(.208,.142,.644,10,{color:[0xb2713f,0x865632]},0,-.31,0,true);
  b.cyl(.107,.212,.243,10,beam,0,.094,0,true);
  for (let i=0;i<13;i++) b.ring(.153+i*.005,.012,3,12,i%3===0?hemp:rope,0,i*.052-.31,0);
  for (let i=0;i<9;i++) {
    b.push().rotateY(i*TAU/9);
    b.pole(V(0,-.323,.147),V(.071,.331,.194),.012,4,redwood);
    b.pop();
  }
  end();
  b.pop();
}

function fishing(k: Kit): void {
  const b=k.b;
  // Oars are shipped to port. Starboard stays open by the jetty.
  for (const s of SIDES) {
    b.push().translate(-.644,deck+.157,.04).rotateY(s*.079).rotateX(-s*.076);
    b.pole(V(0,0,-1.33),V(0,0,1.218),.025,7,bright,.037);
    b.pole(V(0,0,.277),V(0,0,.566),.037,7,tar,.041);
    b.blob(.114,.031,.376,1,s===1?wash:stripe,0,0,-1.19);
    b.box(.18,.049,.048,{ color:P.ivory },0,0,-1.355);
    b.pop();
  }
  b.cyl(.033,.056,2.473,8,redwood,-.361,.22,-1.296);
  b.cyl(.043,.049,.066,8,brass,-.361,2.69,-1.296);
  b.pole(V(-.934,2.307,-1.296),V(.074,2.564,-1.296),.034,6,beam);
  k.lantern(-.784,1.96,-1.296,.914,0xffb75d);
  b.pole(V(-.784,2.217,-1.296),V(-.784,2.37,-1.296),.012,4,iron);
  b.pole(V(-.371,1.962,-1.296),V(-.672,2.358,-1.296),.023,5,bright);
  stay(b,V(-.361,2.504,-1.296),V(.034,.575,-2.183),.075,.017,rope,7);
  const end=detail(b,'near');
  for (let n=0;n<4;n++) {
    b.ring(.051,.013,3,7,hemp,-.361,2.401+n*.02,-1.296);
    b.ring(.102+n*.032,.018,4,11,hemp,.012,.38,-1.564);
  }
  for (let i=0;i<3;i++) {
    b.push().translate(.301,.374,-1.363+i*.098).rotateZ(.19);
    b.blob(.048,.094,.047,1,{color:i===2?P.ivory:P.red});
    b.ring(.045,.011,3,8,hemp);
    b.pop();
  }
  end();
  // Two tails, the second one cut short.
  for(let i=0;i<8;i++) {
    const u=i/8,v=(i+1)/8;
    const banner=(t:number,a:number)=>V(-.361-.93*t,2.632-.207*t+.273*t*t-a*(.198-.075*t),
      -1.296+.079*Math.sin(t*8)+.173*t);
    const ink=i===1||i===4?P.ivory:i===2||i===3?P.amber:P.red;
    const stop=v<=.75?1:.54-(v-.75)*.76;
    const start=u<.75?1:.54-(u-.75)*.76;
    panel(k.cloth,banner(u,0),banner(v,0),banner(v,stop),banner(u,start),ink,.21*u,.21*v);
    if(i>=6) panel(k.cloth,banner(u,1-start+.08),banner(v,1-stop+.08),banner(v,1),banner(u,1),ink,.21*u,.21*v);
  }
  trap(b);
}

function shoreGear(k: Kit): void {
  const b=k.b;
  const line=detail(b,'near');
  // A coiled painter and a jig at the end, clear of the middle boards.
  b.push().translate(.472,.033,6.445).scale(1,1,1.24);
  for(let i=0;i<5;i++) b.ring(.069+i*.037,.021,4,14,hemp,i*.005,.004*i,0);
  b.pop();
  stay(b,V(.657,.034,6.383),V(.739,.212,6.93),.044,.023,hemp);
  for (let i=0;i<4;i++) b.ring(.155,.021,4,9,hemp,.8,.117+.038*i,7);
  b.pole(V(.65,.038,4.549),V(.912,.417,7.772),.024,7,redwood,.009);
  b.pole(V(.648,.038,4.532),V(.671,.068,4.821),.035,6,iron);
  b.push().translate(.724,.12,4.93).rotateY(PI/2);
  b.torus(.056,.022,4,10,brass);
  b.pop();
  b.pole(V(.912,.417,7.772),V(.971,-.504,8.321),.004,3,hemp);
  b.blob(.033,.076,.033,1,stripe,.971,-.49,8.321);
  line();
  // Port and starboard are different working spaces.
  b.box(.294,.067,1.467,beam,1.052,-.082,2.162);
  b.cyl(.12,.18,1.73,8,redwood,1.074,-.35,2.369);
  b.cyl(.151,.168,.116,8,iron,1.074,1.167,2.369);
  b.pole(V(1.063,1.346,2.369),V(1.789,1.539,2.369),.044,7,beam);
  b.pole(V(1.117,1.003,2.369),V(1.46,1.428,2.369),.027,6,redwood);
  k.lantern(1.694,1.12,2.369,1.08,0xffb458);
  for (const z of [1.678,2.65]) b.beam(V(.789,-.667,z),V(1.172,-.076,z),.1,redwood);
}

// A single boarding plank drops from the edge of the pier over the
// gunwale. The low end sits inside the bobbing deck at its lowest tide.
function stepAcross(k: Kit, drop: number): void {
  const run=.845, width=1.129;
  const size=Math.hypot(run,drop);
  for (const b of [k.b,k.walk]) {
    b.push().translate(-.912,.036,skiff.z).rotateZ(Math.atan2(drop,run));
    if (b===k.walk) b.box(size,.082,width,beam,-size*.5,-.041,0);
    else {
      for(let i=0;i<5;i++) {
        const d=width*(i-2)/5;
        b.box(size,.083,width/5-.008,i%2===1?bright:redwood,-size*.5,-.041,d);
        for(const u of [.075,size-.098]) b.cyl(.016,.024,.011,5,iron,-u,0,d);
      }
      for (const s of SIDES) b.box(size,.047,.037,{color:P.amber},-size*.5,.004,s*width/2);
      b.box(.071,.043,width+.11,iron,-.048,.006,0);
    }
    b.pop();
  }
}

export function moor(z: Zone, jetty: Kit, yaw: number): void {
  shoreGear(jetty);
  const { node, plat } = z.mover('windfall_dory', k => {
    hull(k);
    fishing(k);
  });
  node.name='Windfall • the night fisher';
  const anchor = jetty.world(skiff.x,0,skiff.z);
  const h = waterLevel.windfall;
  stepAcross(jetty,anchor.y-h-deck+.055);
  const line = (at:number, x:number, y:number, zz:number) => {
    // Lines are made fast short of the seats. Both ends breathe inside
    // the turns of rope on each post as the hull rises.
    stay(jetty.b,V(-.8,.17,at),V(skiff.x+x,h-anchor.y+y,skiff.z+zz),.23,.019,hemp,9);
  };
  line(3.5,.276,.381,-1.69);
  line(7,.32,.434,1.77);
  const settle = (t:number) => {
    node.position.set(anchor.x,h+.017*Math.sin(t*2.1)+.009*Math.sin(t*1.73),anchor.z);
    node.rotation.set(.009*Math.sin(t*1.78),yaw+.008*Math.sin(t*.95),.026*Math.cos(t*1.72),'YXZ');
  };
  settle(0);
  plat.sync(1/60,false);
  z.ticks.push(dt=>{
    settle(z.time);
    plat.sync(Math.max(.001,dt));
  });
}
