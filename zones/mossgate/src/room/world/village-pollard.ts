// The old boundary oaks have short, twisted boles and long scaffold limbs.
// Each leaf mass is centred on the fork which supports it at both distances.
import { Geo } from '../art/geo.ts';
import { oldOakBough } from './oak-crown.ts';

type Knot = [number, number, number, number];
const groups: { stem: Knot[]; reach: number; lift: number; twist: number }[] = [
  { stem: [[-.68,3.15,.06,.68],[-1.83,4.50,.08,.52],[-3.53,5.41,.66,.39],[-4.74,7.34,1.08,.25],[-5.29,8.72,1.13,.12]], reach:3.35,lift:.74,twist:.32 },
  { stem: [[-1.83,4.50,.08,.49],[-2.70,6.08,-.90,.37],[-2.48,8.12,-1.80,.25],[-3.06,10.71,-2.10,.11]], reach:3.68,lift:.87,twist:-1.15 },
  { stem: [[-.40,3.50,.09,.67],[.31,5.28,-.82,.54],[1.44,6.61,-1.58,.38],[2.50,8.72,-1.80,.24],[2.25,10.87,-2.14,.12]], reach:3.86,lift:.85,twist:.69 },
  { stem: [[.31,5.28,-.82,.43],[1.48,6.23,.67,.36],[3.16,6.81,1.24,.26],[4.64,8.06,1.02,.19],[5.02,9.30,.93,.11]], reach:3.31,lift:.68,twist:.12 },
  { stem: [[1.48,6.23,.67,.29],[1.14,8.04,2.32,.22],[1.58,10.06,2.76,.13]], reach:3.70,lift:.74,twist:-.66 },
  { stem: [[-2.48,8.12,-1.80,.32],[-1.59,9.86,-1.03,.25],[-1.72,11.54,-.37,.18],[-.94,12.68,.09,.09]], reach:3.46,lift:.86,twist:1.08 },
];
export function villagePollard(near: boolean) {
  const g = new Geo(), sides = near ? 9 : 6;
  const bark = { color:0x47372e, colorTop:0x795c42, speckle:.075 };
  g.sweep([[0,-.21,0,1.03],[.19,.63,.09,.92],[-.22,1.67,.24,.73],
    [-.70,2.89,.12,.72],[-.58,3.73,.02,.80],[-.92,4.34,-.12,.55]],sides,bark,.88,
    (t,a)=>1+.08*Math.cos(3*a+1.3*t)+.06*Math.sin(5*a-t));
  for(let i=0;i<6;i++) {
    const a=i*2.399+.21, dx=Math.cos(a), dz=Math.sin(a);
    g.sweep([[dx*.27,1.35,dz*.27,.37],[dx*.68,.42,dz*.64,.40],
      [dx*1.23,.14,dz*1.34,.25],[dx*(1.7+.18*(i%3)),-.20,dz*1.93,.09]], near?6:4,bark);
  }
  // The raised ribs wind toward the high fork; the recessed bark shows
  // between them even below the canopy in the early light.
  for(let i=0;i<(near?5:3);i++) {
    const a=i*2.399+.35;
    const rib: Knot[]=[];
    for(const [h,cx,cz,rad] of [[.12,.10,.06,.91],[.82,.11,.14,.81],[1.80,-.30,.20,.69],[2.74,-.64,.12,.62],[3.54,-.60,.02,.70]]) {
      const turn=a+h*.17;
      rib.push([cx+rad*Math.cos(turn),h,cz+.88*rad*Math.sin(turn),.08+h*.010]);
    }
    g.sweep(rib,near?5:4,{color:0x533d31,colorTop:0x977349});
  }
  const dyes = [0x78934f,0xa3ad51,0xa5af56,0x77974f,0x97a751,0xc0b854];
  for(const [i,group] of groups.entries()) {
    g.sweep(group.stem,sides-1,bark,.91);
    const [x,y,z] = group.stem[group.stem.length-1];
    oldOakBough(g,x,y,z,group.reach,group.lift,group.twist,181+i*11,0x214d43,dyes[i],near,[.08,.44]);
  }
  return g.build();
}
