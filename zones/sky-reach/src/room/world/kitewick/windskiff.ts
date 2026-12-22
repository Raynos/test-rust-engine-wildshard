import type { Object3D } from 'three';
import { KIND } from '../../util/meshBuilder.ts';
import type { Paint } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import type { Zone } from '../zone.ts';
import { panel, PI, SIDES, TAU, V } from './craft.ts';

const gold: Paint = { color: [0xb65a1d, 0xffdc74], kind: KIND.metal };
const copper: Paint = { color: [0x7e3840, 0xdb794e], kind: KIND.metal };
const dark: Paint = { color: [0x211e30, 0x463553], kind: KIND.metal };
const pearl: Paint = { color: [0xd69c6e, 0xffefc6], grain: true };
const glass: Paint = { color: [0x2eaccc, 0x8cfcfa], kind: KIND.glow, emissive: 1.1 };
const stripe: Paint = { color: [0x0d3d51, 0x208b89], grain: 'z' };
const rose: Paint = { color: [0x572142, 0xb83b4c], grain: 'z' };
const rope: Paint = { color: 0x7d402a, grain: true };
const wood: Paint = { color: [0x81412f, 0xd18952], grain: 'z' };
const outrigger = 1.91;
const hubZ = -.69;

/** Bow +Z. The plank above overlaps the edge of the one below it.
 * The gunwale turns up towards the bow, the keel rises into both stems. */
function hull(k: Kit, race: boolean): void {
  const b = k.b, coat = race ? rose : stripe;
  const rim = (s: number, u: number, t: number) => {
    const width = .98 * (1 - .24*(1-u)**4 - .98*u**3);
    const curl = .31*(1-u)**6 + .58*u**5;
    return V(s * (.066 + width * (1-(1-t)**2.4)), -.947 + 1.54*t + curl*(1.55-.58*t), -2.29+5.48*u);
  };
  for (const side of SIDES) {
    for (let j = 0; j < 12; j++) {
      const u=j/12, v=(j+1)/12;
      for (let h=0;h<6;h++) {
        const a=h/6, c=(h+1)/6;
        const p=rim(side,u,a), q=rim(side,v,a);
        p.x+=.026*side; q.x+=.026*side;
        b.quad(p,q,rim(side,v,c),rim(side,u,c),[dark,wood,wood,coat,gold,coat][h],true);
      }
      const p=rim(side,u,1), q=rim(side,v,1);
      b.beam(p,q,.104,pearl,.075);
      b.beam(rim(side,u,.782),rim(side,v,.782),.055,gold);
      b.beam(rim(side,u,.29),rim(side,v,.29),.057,copper);
      const a=rim(side,u,.82), c=rim(side,v,.82);
      a.y=.292+Math.max(0,u-.676)**2*4.5;
      c.y=.292+Math.max(0,v-.676)**2*4.5;
      b.quad(a,c,V(0,c.y,c.z),V(0,a.y,a.z),j%3 ? wood : { color: 0xb8663b, grain:'z' },true);
      b.quad(a,c,q,p,wood,true);
      if (j%2===0) b.pole(a,p,.054,5,gold);
    }
    const inside=detail(b,'near');
    for(let j=0;j<7;j++) {
      const a=rim(side,(j+.35)/9,.938);
      b.cyl(.033,.033,.096,5,gold,a.x,.553,a.z);
      const x=(j-3)*.16;
      if(side===1)b.beam(V(x,.3,-1.99),V(x,.3,1.43),.012,rope);
    }
    inside();
    // Curled horn forward. The stern has its own two hinges and a forked rudder.
    b.beam(V(side*.096,.964,3.03),V(side*.096,1.45,3.3),.09,gold);
    b.beam(V(side*.64,.78,-2.22),V(side*.43,.32,-2.55),.104,coat);
    b.pole(V(side*.48,.55,-2.28),V(side*.62,.91,-2.61),.049,6,copper);
    b.pole(V(side*.62,.91,-2.61),V(side*.525,1.13,-2.7),.048,6,gold,.024);
    const rudder=[V(.09*side,.04,-2.26), V(.17*side,.61,-2.32), V(side*.674,.725,-3.34), V(side*.49,-.17,-2.82)];
    b.quad(rudder[0],rudder[1],rudder[2],rudder[3],coat,true);
    b.beam(rudder[1],rudder[2],.076,pearl);
    b.beam(rudder[2],rudder[3],.047,gold);
  }
  b.box(1.48,.49,.104,coat,0,.596,-2.306);
  b.box(1.46,.06,.143,gold,0,.85,-2.306);
  b.tri(V(-.735,.372,-2.341),V(.735,.372,-2.341),V(0,-.44,-2.29),wood,true);
  b.beam(V(0,-.36,-2.35),V(0,-.914,-.62),.13,copper);
  b.beam(V(0,-.914,-.62),V(0,-.74,1.61),.13,copper);
  b.beam(V(0,-.74,1.61),V(0,.03,3.21),.13,copper);
  b.torus(.225,.039,5,18,gold,0,.584,-2.392);
  for (let j=0;j<12;j++) {
    const a=TAU*j/12;
    b.pole(V(.114*Math.cos(a),.584+.114*Math.sin(a),-2.401),
      V(.31*Math.cos(a),.584+.31*Math.sin(a),-2.401),.014,4,gold,.029);
  }
  b.blob(.108,.108,.074,1,glass,0,.584,-2.41);
  b.blob(.272,.272,.196,1,gold,0,.617,3.187);
  k.lantern(0,1.51,3.26,.74);
  // Tiller within arm's reach of the pilot, twin cleats behind her.
  b.pole(V(0,.31,.82),V(0,1.08,.498),.069,8,wood);
  b.pole(V(-.42,1.07,.47),V(.42,1.07,.47),.049,8,copper);
  for (const s of SIDES) {
    b.pole(V(.223*s,1.07,.47),V(.443*s,1.07,.47),.058,8,rope);
    b.cyl(.081,.12,.269,7,gold,.548*s,.321,-1.62);
    b.ring(.136,.052,5,10,rope,.548*s,.412,-1.62);
  }
}

/** Seven sewn gores form each swept wing. Front spar stays pinned,
 * hems have different lengths so a banking skiff reads like a swallow. */
function sail(k: Kit, side: number, race: boolean): void {
  const { b, cloth }=k;
  const feather=(u: number,v: number)=>{
    const arc=Math.sin(PI*u);
    const notch=1-Math.abs((u*7)%1-.5)*2;
    const span=.118+u*(3.06+.26*v);
    const chord=3.71-1.47*u*u+.42*arc-.27*notch;
    return V(side*span,3.79+.28*arc-.73*u+.31*Math.sin(v*PI)-.47*v+.29*v*u,
      1.56-u*u*2.49-v*chord);
  };
  const inks=race ? [0x632643,0xd84432,0xf5943a] : [0x15435d,0x159695,0x6ad4b1];
  for(let j=0;j<14;j++) {
    const u=j/14, v=(j+1)/14;
    const edge=[0,.078,.124,.27,.43,.59,.71,.78,.9,.947,1];
    for(let h=0;h<edge.length-1;h++) {
      const start=edge[h], end=edge[h+1];
      const pale=0xffeac2, sun=0xffbc4d;
      const color=h===0||h===8 ? inks[0] : h===1||h===7 ? sun :
        h===6||j<2||j>11 ? pale : h===9 ? inks[1] : inks[(j+Math.floor(h*.5))%4===0?2:1];
      panel(cloth,feather(u,start),feather(u,end),feather(v,end),feather(v,start),
        color,start*start*.17,end*end*.17,.78);
    }
    b.pole(feather(u,0),feather(v,0),.042,5,j===12 ? gold : wood);
    if (j%2===0) {
      const a=feather(u,.43);
      b.pole(feather(u,0),a,.019,4,gold);
      b.pole(a,feather(u,1),.018,4,copper,.006);
    }
  }
  b.pole(V(side*.82,.38,1.026),feather(.11,.05),.08,7,wood,.055);
  b.pole(V(side*.82,.38,1.026),feather(.61,0),.047,6,gold,.029);
  b.pole(V(side*.86,.6,-1.75),feather(1,0),.019,4,rope);
  b.pole(V(side*1.815,.09,-.69),feather(.72,.17),.024,4,rope);
  b.pole(feather(0,0),feather(0,.72),.043,6,gold);
  b.pole(V(0,.41,2.646),feather(0,0),.018,5,rope);
  const tail=feather(1,0);
  b.blob(.109,.112,.168,1,gold,tail.x,tail.y,tail.z);
}

function nacelle(k: Kit, s: number): void {
  const b=k.b;
  for(const j of SIDES) {
    b.beam(V(s*.64,.174,hubZ+j*.861),V(s*1.8,.059,hubZ+j*.737),.132,wood,.159);
    b.pole(V(s*.522,-.39,hubZ+j*.52),V(s*1.853,-.12,hubZ+j*.642),.06,6,copper);
  }
  b.push().translate(outrigger*s,0,hubZ);
  b.lathe([[.508,-.435],[.673,-.304],[.726,-.093],[.83,.061],[.832,.143],
    [.802,.19],[.681,.18],[.652,.086],[.598,-.19],[.493,-.314],[.508,-.435]],18,dark);
  b.ring(.756,.055,5,18,gold,0,.183,0);
  b.ring(.673,.041,4,18,glass,0,-.24,0);
  b.ring(.506,.054,4,18,gold,0,-.415,0);
  b.cyl(.588,.49,.051,16,glass,0,-.128,0);
  for(let j=0;j<6;j++) {
    b.push().rotateY(TAU*j/6);
    b.beam(V(0,-.379,.572),V(0,.148,.842),.067,brassPaint);
    b.box(.127,.077,.155,pearl,0,.21,.761);
    b.pop();
  }
  b.pop();
  k.light(s*outrigger,-.45,hubZ,1.35,0x69eefa);
}

const brassPaint: Paint = { color: [0xb46c3b,0xffffaa], kind: KIND.metal };

function rotor(k:Kit):void {
  const b=k.b;
  for(let j=0;j<6;j++) {
    b.push().rotateY(j*PI/3).rotateZ(.245);
    b.quad(V(-.054,.07,.11),V(.054,.07,.11),V(.161,.031,.58),V(.01,.032,.61),brassPaint,true);
    b.pole(V(-.055,.081,.115),V(.009,.043,.615),.016,4,copper);
    b.pop();
  }
  b.cyl(.104,.203,.212,9,gold,0,-.055,0);
  b.ring(.119,.027,4,9,dark,0,.14,0);
  b.blob(.094,.134,.094,1,glass,0,.167,0);
}

export function windskiff(zone:Zone, race:boolean):{ node:Object3D; turnFans:(dt:number, speed:number, lift:number)=>void } {
  const node=zone.piece(k=>{
    hull(k,race);
    for(const s of SIDES) {
      sail(k,s,race);
      nacelle(k,s);
    }
  });
  node.name=race ? 'Kestrel' : 'Tidewing';
  const fans=SIDES.map(s=>{
    const fan=zone.piece(rotor,false);
    node.add(fan);
    fan.position.set(s*outrigger,.032,hubZ);
    return fan;
  });
  return {node, turnFans:(dt,speed,lift)=>{
    const delta=dt*(1.2+Math.min(18,speed*.461+Math.abs(lift)*.772));
    fans[0].rotation.y+=delta;
    fans[1].rotation.y-=delta;
  }};
}
