import { MAT_ID as M } from './undercroftStone.ts';
import type { Builder } from './undercroftStone.ts';
import { Relief } from './embossing.ts';
import type { CylShape } from '../dungeon/layout.ts';
const B=M.bronze, G=M.gilt,N=M.cavity,J=M.jade,D=M.lapis,S=M.signal_glass;

// Hollow feet under the four great resonators and the brazed collar of
// the signal. Low gilt lines pick up on adjacent ledges. The black enamel
// inside the setting stops the shaft of light at the foot of its reflector.
export function foot(g:Builder,x:number,y:number,z:number,scale:number,heart=false) {
  const n=heart?16:12;
  g.lathe(x,y,z,[
    [0,.818,N,.31],[.061,.814,B,.87],[.138,.801,G],[.159,.817,G],[.194,.813,B],
    [.207,.767,N,.51],[.254,.755,B,.79],[.289,.735,J,.79],[.338,.724,G],[.364,.714,D,.73],
    [.73,.675,B,.65],[.793,.687,G],[.839,.732,N,.83],[.861,.739,B,.4],
    [.88,.771,G],[.904,.784,B],[.932,.765,B],[.972,.796,G],[.998,.781,B],
    [1.009,.66,J,.76],[1.01,.597,G],[1.025,.546,B],[1.031,.51,N,.55],
    [.976,.456,N,.34],[.943,.402,G,.64],[.91,.399,N],[.905,0,N,.17],
  ],n*3,0,scale);
  const s=scale;
  for(let i=0;i<n;i++){
    const a=i*2*Math.PI/n,c=Math.sin(a),d=Math.cos(a);
    // Copper ribs form an arcade around the vessel. Let each jamb
    // continue past the spring line into the recess under the rim.
    const r=new Relief(g,x-c*.723*s,y,z-d*.723*s,a);
    const w=.723*Math.tan(Math.PI/n)*.92;
    for(const q of [-1,1]){
      r.rib([[s*q*w,.279*s],[s*q*w,.583*s],[s*q*w*.67,.665*s],[0,.756*s]],.026*s,.005*s,B);
      r.rib([[s*q*w*.7,.344*s],[s*q*w*.7,.56*s],[s*q*w*.39,.626*s],[0,.678*s]],.01*s,.017*s,G);
    }
    r.gem(0,.45*s,.035*s,.071*s,i%4===0?J:B,.018*s,4,.012*s);
    r.gem(0,.222*s,.022*s,.015*s,G,.046*s,6,0);
    if(heart&&i%4===0){
      g.lathe(x-c*.41,y,z-d*.41,[[.977,.081,B],[1.099,.089,G],[1.24,.028,J],[1.275,0,B]],8);
    }
  }
}

export function resonator(g:Builder,p:CylShape) {
  const x=p.cx,y=p.cy-p.hh,z=p.cz,h=2*p.hh,r=p.r;
  // The crystal occupies the full nominal volume. Long flutes break up
  // a uniform bright cylinder into distinct dull and brilliant faces.
  const a=1.13*r;
  g.lathe(x,y,z,[
    [.932*a,.719*r,S],[1.125*a,.912*r,S,1,.041],[h*.51,.824*r,S,1,.049],
    [h-.85,.681*r,S,1,.037],[h-.32,.659*r,B],[h,.001*r,B],
  ],32,8);
  foot(g,x,y,z,a);
  const band=(t:number,d:number,u:number)=>{
    g.lathe(x,y+t,z,[
      [-.223,d-.16,N,.41],[-.157,d+.055,G],[-.13,d+.066,B],[-.085,d+.06,J],
      [-.061,d+.023,N,.75],[.029,d+.021,G],[.047,d+.064,B],[.097,d+.065,G],
      [.119,d+.023,B],[.137,d+.06,N,.62],[.191,d-.141,B],
    ],u);
  };
  band(a, .95*r,32);
  band(h-.938,.748*r,24);
  g.lathe(x,y,z,[
    [h-1.130,.68*r,N],[h-.931,.749*r,B],[h-.761,.801*r,G],
    [h-.739,.818*r,B],[h-.418,.904*r,D],[h-.298,.939*r,G],[h-.25,.958*r,B],
    [h-.19,1.*r,G],[h-.11,1.045*r,B],[h,1.001*r,N],[h,0,N],
  ],32);
  for(let i=0;i<8;i++){
    const w=2*i*Math.PI/8;
    const s=Math.sin(w),c=Math.cos(w);
    const rib=(i%2===0?1.26:.67)*Math.min(1,h/8);
    const low=r*.921;
    g.lathe(x+s*low,y+a,z+c*low,[
      [0,.081,B],[.161,.088,G],[.196,.058,D],[.56*rib,.049,B],
      [.74*rib,.066,J],[.79*rib,.071,G],[rib,.012,B],
    ],7);
    const high=r*.759;
    g.lathe(x+s*high,y+h-.946,z+c*high,[
      [-.84*rib,.002,G],[-.752*rib,.043,B],[-.651*rib,.027,G],
      [-.32,.022,G],[-.153,.131,B],[.16,.107,J],[.42,.126,G],
    ],7);
  }
}
