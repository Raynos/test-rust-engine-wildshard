import { KIND } from '../../util/meshBuilder.ts';
import type { Paint } from '../../util/meshBuilder.ts';
import { Rng } from '../../util/rng.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { SIDES, V, beam, boards, brass, hemp, redwood, stay } from '../kitewick/craft.ts';
import type { P } from '../kitewick/craft.ts';

const iron: Paint = {color:[0x312838,0x775763],kind:KIND.metal};
const tar: Paint = {color:[0x322939,0x935642],grain:true};
const reed: Paint = {color:[0x7e4528,0xd89964]};
const tip: Paint = {color:[0x7c2c32,0xd64c28],grain:true};

/** The supports on a jetty run into the lake bed. At a floating berth
 * the same frame turns into a truss with tapered ends and rope fenders. */
export function pier(k: Kit, len: number, w: number, rail: boolean): void {
  const b = k.b;
  const jetty = w < 2;
  const rng = new Rng(264+Math.round(len*17));
  const count = Math.max(2, Math.round(len / 4));
  const bay = len/count;
  const half = w/2;
  const edge = half-.1;
  const height = rail ? 1.25 : jetty ? .364 : .259;
  const plank = Math.round(len/.346);
  const deck = detail(b,'throughMid');
  b.push().translate(0,0,len/2);
  boards(b,w,len,54212+count,jetty,len/plank);
  b.pop();
  deck();
  const solid = detail(b,'far');
  b.box(w,.17,len,redwood,0,-.085,len/2);
  solid();

  for (const s of SIDES) {
    const x = edge*s, h = (half-.23)*s;
    b.box(.263,.275,len,beam,h,-.297,len/2);
    b.box(.096,.163,len,tar,half*s,-.138,len/2);
    const close = detail(b,'near');
    for (let row=0; row<plank; row++) {
      const z = (row+.5)*len/plank;
      if (rng.chance(.138)) {
        b.push().translate(h,.003,z+count*.002).rotateY(rng.range(-.06,.06));
        b.box(.211,.014,.086,iron);
        b.pop();
      }
      b.cyl(.021,.027,.013,5,iron,h,rng.chance(.128) ? .003 : -.004,z+rng.range(-.042,.042));
    }
    close();
    for (let i=0; i<=count; i++) {
      const z = i*bay;
      const lower = jetty ? -4.6 : -2.4;
      const post = height+rng.range(-.035,.03);
      b.cyl(.136,.182,post-lower,8,tar,x,lower,z);
      if (i===0 || i===count) b.cyl(.146,.148,.16,8,tip,x,post-.167,z);
      if (i<count) {
        b.beam(V(x,-1.914,z),V(x,-.264,z+bay),.127,beam,.18);
        if (!jetty) b.beam(V(x-.105*s,-.264,z),V(x-.105*s,-1.914,z+bay),.102,beam,.161);
        if (rail) stay(b,V(x,1.041,z),V(x,1.041,z+bay),.243,.042,hemp,6);
      }
      const fitting = detail(b,'throughMid');
      b.cyl(.172,.178,.107,8,iron,x,-.217,z);
      b.cyl(.157,.158,.1,8,reed,x,post-.241,z);
      b.cyl(.152,.177,.057,8,beam,x,post,z);
      if (!jetty) {
        b.cyl(.162,.193,.3,8,iron,x,lower,z);
        b.cyl(.149,.027,.235,8,tar,x,lower-.235,z);
      }
      fitting();

      const finish = detail(b,'near');
      b.cyl(.151,.151,.021,8,brass,x,post+.04,z);
      b.cyl(.108,.109,.016,8,redwood,x,post+.059,z);
      for (let l=0; l<3; l++) b.ring(.151,.023,3,9,hemp,x,post-.238+l*.042,z);
      b.pole(V(x-s*.141,-.179,z),V(x+s*.176,-.179,z),.039,6,brass);
      if (rail && i<count) {
        const a=V(x,.596,z), c=V(x,.596,z+bay);
        stay(b,a,c,.153,.021,reed,5);
        for (let n=1; n<4; n++) {
          const d=n/4;
          const lo=.596-.153*Math.sin(Math.PI*d), hi=1.041-.243*Math.sin(Math.PI*d);
          b.pole(V(x,lo,z+d*bay),V(x,hi,z+d*bay),.013,4,hemp);
        }
      }
      finish();
    }
    if (rail) k.solid(x,.6,len/2,.08,.6,len/2,'wood');
  }
  for (let i=0; i<=count; i++) {
    const z = i*bay;
    b.box(w+.38,.204,.231,redwood,0,-.519,z);
    if (jetty) continue;
    b.box(w-.14,.124,.184,tar,0,-1.88,z);
    for (const s of SIDES) b.beam(V(edge*s,-1.88,z),V(0,-.47,z),.161,beam,.185);
  }
  k.solid(0,-.2,len/2,w/2,.2,len/2,'wood');
}
