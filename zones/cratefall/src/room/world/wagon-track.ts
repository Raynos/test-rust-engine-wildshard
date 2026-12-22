import type { Geo } from '../gfx/geo.ts';
import { T } from '../gfx/textures.ts';
import { landingPoint, WAGON_CRANE } from './wagon-crane.ts';

type Plan = [number,number];
const gauge=.83, blade=10.92, heel=-1.60;
const head={color:0xa4a799,layer:T.METAL,uvScale:.76,col:true};
const web={...head,color:0x64675d,col:false};
const foot={...web,color:0x55594f};
const timber={color:0x816d50,layer:T.TIMBER,uvScale:.67,col:false};

function rail(g: Geo, a: Plan, b: Plan, width=.096) {
  g.beam([a[0],.138,a[1]],[b[0],.138,b[1]],width+.065,.04,foot);
  g.beam([a[0],.194,a[1]],[b[0],.194,b[1]],width*.60,.092,web);
  g.beam([a[0],.262,a[1]],[b[0],.262,b[1]],width,.056,head);
}

function chair(g: Geo,x: number,z: number,yaw: number) {
  g.at(x,0,z,yaw,()=>{
    g.box(.31,.045,.24,{...web,at:[0,.13,0]});
    for(const side of [-1,1]){
      g.box(.067,.073,.137,{...web,at:[side*.094,.167,0],rot:[0,0,side*.16]});
      g.cyl(.04,.04,.032,6,{...head,at:[side*.118,.163,.058],col:false});
    }
  });
}

function switchStand(g: Geo) {
  g.box(.83,.075,.67,{...web,at:[0,.155,0],bevel:.021});
  for(const z of [-.20,.20])g.box(.41,.36,.10,{...web,at:[0,.374,z],bevel:.043,col:true});
  g.cyl(.10,.10,.63,12,{...head,at:[0,.485,0],rot:[Math.PI/2,0,0]});
  g.beam([.21,.35,0],[-.39,1.29,0],.09,.113,{...head,color:0x7a8072});
  g.box(.34,.23,.24,{...web,at:[.13,.47,0],rot:[0,0,-.52],bevel:.04,col:true});
  g.sphere(.10,8,6,{...web,at:[-.39,1.29,0]});
  g.box(.043,.62,.047,{...web,at:[.31,.55,.19]});
  g.cyl(.157,.157,.042,12,{color:0xb18858,layer:T.METAL,at:[.31,.89,.19],rot:[Math.PI/2,0,0],col:false});
}

/** The turnout lets a dray enter from the south on the original gauge,
 * run past the wheelwright's bridge and stop over its own receiving siding. */
export function wagonTracks(g: Geo, halfLength: number) {
  const [offset,berthZ]=landingPoint(WAGON_CRANE.wagonAngle);
  const length=blade-heel;
  function branch(t: number, s: number): Plan {
    const x=offset*t*t*(3-2*t),z=blade-t*length;
    const dx=offset*6*t*(1-t),norm=Math.hypot(length,dx);
    return [x+s*gauge*length/norm,z+s*gauge*dx/norm];
  }
  // Open the flangeway where the inner branch rail crosses the straight stock rail.
  let lo=0,hi=1;
  for(let i=0;i<18;i++){
    const t=(lo+hi)/2;
    if(branch(t,-1)[0]<gauge)lo=t;else hi=t;
  }
  const frog=(lo+hi)/2,crossZ=branch(frog,-1)[1];
  const end=halfLength+.55, buffer=berthZ-2.48;
  rail(g,[-gauge,-end],[-gauge,end]);
  rail(g,[gauge,-end],[gauge,crossZ-.11]); rail(g,[gauge,crossZ+.11],[gauge,end]);
  for(const s of [-1,1]){
    // Thin planed blades emerge cleanly beside the stock rail. Their heads
    // grow to full width before the crossing and continue to the buffer.
    const stops=[.085,.15,.23,.31,.40,frog-.016,frog+.016,.61,.71,.81,.91,1];
    for(let i=1;i<stops.length;i++){
      if(s===-1 && stops[i]===frog+.016)continue;
      rail(g,branch(stops[i-1],s),branch(stops[i],s),i===1?.035:i===2?.065:.096);
    }
    rail(g,[offset+s*gauge,heel],[offset+s*gauge,buffer]);
    for(let j=0;j<=12;j++) chair(g,s*gauge,-halfLength+.33+2.14*j,0);
    for(let j=0;j<6;j++){
      const t=.30+j*.125;
      const [x,z]=branch(t,s);
      chair(g,x,z,-Math.atan(offset*6*t*(1-t)/length));
    }
    for(let j=0;j<5;j++)chair(g,offset+s*gauge,heel-.56-j*2.33,0);
  }
  // Check rail, stretcher and fishplates are at wheel-following height.
  for(const x of [-gauge+.19,gauge+.20]){
    g.beam([x-.09,.232,crossZ-1.26],[x,.232,crossZ-.90],.073,.082,web);
    g.beam([x,.232,crossZ-.90],[x,.232,crossZ+.90],.073,.082,web);
    g.beam([x,.232,crossZ+.90],[x-.09,.232,crossZ+1.26],.073,.082,web);
  }
  g.box(2.85,.038,.095,{...web,at:[.39,.145,blade-1.12]});
  g.at(1.72,0,blade-1.12,0,()=>switchStand(g));
  for(const z of [-8.5,-2.4,4.1,11.74])for(const s of [-1,1])
    g.box(.057,.09,.44,{...web,at:[s*(gauge+.057),.203,z]});
  // The wagon stands clear of the stock road, against a single rail-built stop.
  for(const s of [-1,1]){
    const x=offset+s*gauge;
    g.beam([x,.24,buffer-.14],[x,.96,buffer+.21],.16,.19,{...web,col:true});
    g.beam([x,.24,buffer+.83],[x,.91,buffer+.21],.14,.16,web);
  }
  g.box(2.18,.27,.26,{...timber,at:[offset,.90,buffer+.19],bevel:.034,col:true});
  for(const s of [-1,1])g.box(.16,.29,.29,{...web,at:[offset+s*.92,.90,buffer+.19]});
}
