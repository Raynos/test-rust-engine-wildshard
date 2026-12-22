import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { P, PI, SIDES, TAU, V, beam, brass, ease, hemp, panel, redwood, stay } from '../kitewick/craft.ts';
import type { Zone } from '../zone.ts';

const iron: Paint = { color: [0x302436,0x74425b], kind: KIND.metal };
const gilding: Paint = { color: [0xd67823,0xffed8c], kind: KIND.metal };
const tar: Paint = { color: [0x2d2135,0x624253], grain:true };
const red: Paint = { color: [0x932935,0xe44b28], grain:true };
const west = -1.247;

function capstan(b: MeshBuilder): void {
  b.pole(V(0,0,-.242),V(0,0,.084),.111,10,iron);
  b.torus(.352,.061,5,19,red);
  b.torus(.383,.017,4,19,gilding,0,0,.042);
  for(let j=0;j<8;j++) {
    b.push().rotateZ(j*PI/4);
    b.cyl(.031,.047,.421,6,redwood,0,.07,0);
    b.cyl(.051,.059,.089,7,brass,0,.311,0);
    b.cyl(.046,.037,.065,7,gilding,0,.461,0);
    b.pop();
  }
  b.pole(V(0,0,.069),V(0,0,.112),.134,8,brass);
  b.pole(V(0,0,.11),V(0,0,.137),.072,6,iron);
  const close=detail(b,'near');
  b.torus(.213,.016,4,16,brass,0,0,-.027);
  b.torus(.08,.011,4,9,gilding,0,0,.131);
  for(let j=0;j<24;j++) b.push().rotateZ(j*PI/12)
    .box(.017,.046,.019,brass,0,.352,.054).pop();
  close();
}

/** Radial seams in two wings. The starboard tip has lost a strip of
 * fabric. Its unsupported trailing edge carries two faded streamers. */
function squareRig(k:Kit):void {
  const b=k.b, c=k.cloth;
  const point=(s:number,u:number,t:number) => {
    const exposed=Math.sin(t*PI);
    const h=4.12*u-1.62*u*u;
    const rent=s===1 ? Math.max(0,1-Math.abs(u-.75)*16)*.46*t*t*t : 0;
    const x=s*(.079+u*(2.97-1.478*t)-.122*exposed);
    const y=7.435+.6*u+.38*u*u-(4.697-h)*t+.404*u*Math.sin(t*PI)+rent;
    const z=.226-.48*u*u+.739*exposed*(1-.44*u)+.054*Math.sin(t*8+u*16)*exposed;
    return V(x,y,z);
  };
  const weight=(t:number,u:number)=>.194*t*(.34+.66*u)+.092*Math.sin(t*PI);
  const colors=[0x862844,0xa52a3b,0xce3835,0xe45130];
  for (const s of SIDES) {
    const steps=16;
    for (let i=0;i<steps;i++) {
      const u=i/steps,v=(i+1)/steps;
      const course=[0,.034,.084,.133,.202,.277,.359,.426,.486,.557,.621,.704,.806,.887,.936,.976,1];
      // A negative-space feather in each red field. The kink where it
      // reaches each panel is cut into the cloth rather than overlaid.
      const pointOn=(r:number,j:number) => {
        const l=course[j];
        const delta=-.207*r+.071*Math.sin(r*PI);
        const time=l+delta*Math.sin(PI*l);
        return point(s,r,time);
      };
      for(let j=0;j<course.length-1;j++) {
        const a=pointOn(u,j),m=pointOn(v,j),n=pointOn(v,j+1),o=pointOn(u,j+1);
        let color=colors[(i+Number(s>0))%4];
        if(j===0||j===15||i===0||i===15)color=0x482139;
        else if(j===1||j===14||i===14)color=0xf89b40;
        else if(Math.abs(j-6)<=1&&i<13&&i>=2)color=P.ivory;
        else if(j===8&&i<12&&i>=3)color=0x6f2342;
        else if(j>8&&i>=2&&i<12&&i%3!==0&&j<13-i*.26)color=P.chalk;
        else if(j>=12)color=0x92203c;
        panel(c,a,o,n,m,color,weight(course[j],.726),weight(course[j+1],.726),.61);
      }
      if(i%4===0) {
        const a=point(s,u,0),m=point(s,u+.25,0);
        b.pole(a,m,.054,7,beam,.046);
        b.pole(a,a.clone().lerp(m,.183),.062,7,brass,.061);
      }
    }
    const head=point(s,1,0), foot=point(s,1,1);
    stay(b,V(0,6.146,-.092),head,.149,.026,hemp,8);
    stay(b,V(0,8.894,.011),head,.151,.022,hemp,8);
    b.pole(head,head.clone().add(V(.199*s,.073,.01)),.072,7,gilding,.041);
    for (let j=0;j<2;j++) {
      const ribbon=(t:number,n:number)=>foot.clone().add(V(
        s*(.106*j+.364*t-.031*n*t),-(j===0 ? .877 : 1.51)*t+.145*n,
        .643*t+.174*Math.sin(t*6.)+.094*n));
      for(let i=0;i<10;i++) {
        const u=i/10,v=(i+1)/10;
        panel(c,ribbon(u,0),ribbon(v,0),ribbon(v,1),ribbon(u,1),i===5?P.chalk:j===1?P.red:P.amber,
          .194+u*.393,.194+v*.393);
      }
    }
  }
  b.cyl(.097,.131,6.639,10,tar,0,2.316,0);
  b.cyl(.137,.138,.619,10,brass,0,2.692,0);
  b.cyl(.13,.154,.47,10,red,0,7.206,0);
  b.cyl(.031,.12,.391,8,gilding,0,8.919,0);
  b.pole(V(0,2.92,-.079),V(0,7.425,.29),.034,6,brass);
  b.torus(.179,.038,5,12,gilding,0,8.737,.066);
  for(const s of SIDES) b.pole(V(0,8.714,.053),V(s*.519,8.9,-.155),.105,6,brass,.014);
}

function mast(k:Kit):void {
  const b=k.b;
  b.cyl(.156,.294,4.17,10,tar,0,-1.753,0);
  b.cyl(.357,.461,.699,10,iron,0,-1.293,0);
  b.cyl(.308,.343,.462,10,redwood,0,-.597,0);
  for (const y of [-.75,-.221,.532,1.678,2.029]) {
    b.cyl(.271,.278,.147,10,iron,0,y,0);
    b.cyl(.281,.281,.028,10,brass,0,y+.104,0);
  }
  b.cyl(.46,.33,.127,16,iron,0,2.183,0);
  b.cyl(.412,.413,.129,16,red,0,2.319,0);
  b.cyl(.314,.449,.12,16,brass,0,2.449,0);
  b.push().rotateY(west);
  b.box(.565,.81,.396,beam,0,1.117,.187);
  for(const s of SIDES) {
    b.box(.118,.956,.426,iron,.244*s,1.11,.198);
    b.pole(V(s*.13,.456,-.09),V(s*.788,-1.796,-.623),.112,7,redwood,.14);
    b.pole(V(s*.244,.614,.182),V(s*.609,-1.673,.073),.076,7,beam);
  }
  b.pop();
  const end=detail(b,'near');
  for(let i=0;i<16;i++){
    b.push().rotateY(i*TAU/16);
    b.box(.083,.107,.049,gilding,0,2.365,.429);
    b.pop();
  }
  for(let i=0;i<5;i++) b.ring(.226,.021,4,10,hemp,0,.008+i*.037,0);
  end();
}

export function raiderSail(z: Zone): void {
  const post=z.piece(mast), wheel=z.piece(k=>capstan(k.b)), cloth=z.piece(squareRig);
  post.name='Windfall • site of the raid';
  wheel.name='Windfall • haul';
  cloth.name='Windfall • turn the sail';
  post.add(wheel,cloth);
  post.visible=false;
  wheel.position.set(.584*Math.sin(west),1.106,.584*Math.cos(west));
  const fit=(progress: number) => {
    const t=ease(0,1,progress);
    wheel.rotation.set(0,west,-1.76*PI*t,'YXZ');
    cloth.rotation.y=west+(.468*PI)*t+.093*Math.sin(t*TAU*1.75)*Math.sin(t*PI);
  };
  let progress=0, previous: object | null = null;
  z.onBind.push(({rpg})=>{
    const site=z.h.sites.interactable('windfall_raider_sail');
    if(!site)return;
    post.position.copy(site.pos).add(V(1.186,0,-.148));
    post.visible=true;
    previous=rpg.core.state;
    progress=rpg.flag(site.id)?1:0;
    fit(progress);
  });
  z.ticks.push((dt,{rpg})=>{
    const turned=rpg.flag('windfall_raider_sail');
    const target=turned?1:0;
    if (previous!==rpg.core.state) {
      previous=rpg.core.state;
      progress=target;
      fit(progress);
      return;
    }
    if(progress===target)return;
    progress=turned ? Math.min(1,progress+dt/1.2) : 0;
    fit(progress);
  });
}
