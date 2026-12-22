/** The harbour's four lifting bows are the big shape under the village.
 * Follow their eyelets down to the counterweight, or the striped sails
 * round to the mill. All the joinery lives in the existing island batch. */
import { KIND } from '../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../util/meshBuilder.ts';
import { detail } from './artDistance.ts';
import { V } from './growth.ts';
import type { Island } from './island.ts';
import { beam, brass, hemp, laundry, P, redwood, SIDES, TAU } from './kitewick/craft.ts';
import { cliffPoint } from './scarps.ts';

const enamel: Paint = { color: [0x244553,0x528989], kind: KIND.metal, ao: [.81,1] };
const bronze: Paint = { color: [0x86412d,0xffae45], kind: KIND.metal };
const beacon: Paint = { color: [0xe55a25,0xffda76], kind: KIND.glow, emissive: 2.8 };

/** A half sun of pieced linen marks the homeward road. The brass pivot
 * sits under the east bridge, between two knees sunk in the wall. */
function westgate(b: MeshBuilder, island: Island) {
  const w = { ...island.flank, pos:island.colliderVerts };
  const a = cliffPoint(w,0,w.foot+1.83);
  const x=a.x+4.07,y=a.y-1.88;
  const span=8.25;
  const centre = V(x,y,a.z);
  for(const side of SIDES) {
    const point=V(x,y,a.z+side*span);
    const socket=cliffPoint(w,side*4.24,w.foot+1.52);
    const foot=cliffPoint(w,side*3.21,w.foot+4.3);
    b.beam(point,socket,.57,redwood);
    b.beam(point,foot,.41,beam);
    b.beam(point,centre,.51,beam);
    b.pole(point.clone().add(V(-.34,0,0)),point.clone().add(V(.47,0,0)),.47,6,brass);
    b.beam(centre,socket,.28,bronze);
  }
  b.beam(centre,a,.78,redwood);
  const n=12;
  const ray = (i: number,radius: number) => {
    const angle=i*Math.PI/n;
    const fold=Math.sin(Math.PI*i/2);
    const bow=Math.sin(angle);
    const q=radius*(1+.042*fold);
    return V(x+.22+(.054*fold+.051*bow)*radius,y-q*bow,a.z-q*Math.cos(angle));
  };
  const courses=[.94,2.12,2.41,4.95,5.62,6.93,7.16,7.69];
  for(let i=0;i<n;i++) {
    const cloth=[P.amber,P.ivory,i%3 ? P.red : P.brick,P.sail,P.red,P.ivory,P.brick];
    for(let j=0;j<courses.length-1;j++) {
      const r=courses[j],s=courses[j+1];
      laundry(b,ray(i,r),ray(i,s),ray(i+1,s),ray(i+1,r),cloth[j],0,0);
    }
    if(i%2===0) b.beam(ray(i,.91),ray(i,7.94),.145,redwood);
    b.beam(ray(i,7.69),ray(i+1,7.69),.14,hemp);
  }
  b.pole(centre,centre.clone().add(V(.52,0,0)),1.54,12,redwood);
  b.pole(centre.clone().add(V(.47,0,0)),centre.clone().add(V(.62,0,0)),1.36,12,brass);
  b.pole(centre.clone().add(V(.62,0,0)),centre.clone().add(V(.79,0,0)),.98,8,enamel);
  b.pole(centre.clone().add(V(.76,0,0)),centre.clone().add(V(1.01,0,0)),.42,8,brass);
}

function windmill(b: MeshBuilder, island: Island, angle: number, r: number, drive: boolean) {
  const d = island.def;
  const n = V(Math.cos(angle),0,Math.sin(angle));
  const u = V(n.z,0,-n.x);
  const wall = { ...island.flank, pos: island.colliderVerts };
  const s = island.angleTo(d.x+n.x,d.z+n.z) * wall.segments / TAU;
  const pin = cliffPoint(wall,s,wall.foot);
  const hub = pin.clone().addScaledVector(n,3.9);
  hub.y -= r + 1.8;
  const axle = hub.clone().addScaledVector(n,-2.7);
  for (const sign of SIDES) {
    const a = cliffPoint(wall,s+sign*4,wall.foot*.92);
    const c = cliffPoint(wall,s+sign*2,wall.foot+3);
    b.beam(a,axle,1.2,redwood);
    b.beam(c,axle,.83,beam);
    b.beam(a,c,.59,bronze);
  }
  b.pole(axle.clone().addScaledVector(n,-8),hub,1.21,7,beam);
  b.push().translate(hub.x,hub.y,hub.z).rotateY(Math.atan2(n.x,n.z)).scale(r);
  // The hoop and the radial spars read against the clouds. Twisted
  // canvas is held to one side of each spar with a clear gap to the next.
  b.torus(.92,.035,4,32,redwood);
  const farSide = detail(b,'throughMid');
  b.torus(.89,.014,4,24,brass,0,0,.035);
  b.torus(.55,.019,4,24,bronze,0,0,-.022);
  farSide();
  const blades = drive ? 6 : 8;
  for (let j = 0; j < blades; j++) {
    b.push().rotateZ(j*TAU/blades+.135);
    if (drive) {
      // The opposite side of the shelf has the open iron flywheel.
      // The driving belt and crown teeth are visible through its spokes.
      b.beam(V(-.056,.14,.03),V(0,.93,.03),.068,enamel);
      b.beam(V(.104,.74,.022),V(-.061,.22,.022),.024,bronze);
      for (let tooth=0; tooth<4; tooth++) {
        b.push().rotateZ(tooth*TAU/24);
        b.box(.105,.12,.087,bronze,0,.958,0);
        b.pop();
      }
    } else {
      b.beam(V(0,.14,.031),V(0,1.09,.031),.038,beam);
      // Curve the sail battens round the hoop, cant the outside edge
      // into the wind and leave the last course of lacing exposed.
      const hem = (x: number, t: number) => {
        const a = x * (.235 + .20*t);
        return V(Math.sin(a)*t,Math.cos(a)*t,.04+x*t*.165+Math.sin(x*Math.PI)*.045);
      };
      const rows = [.271,.38,.71,.79,.963,1.01];
      const cloth = j%2 ? [P.brick,P.sail,P.ivory,0xe79b54,P.brick] : [P.amber,P.red,P.sail,P.red,P.brick];
      for (let k = 0; k < rows.length-1; k++) {
        const lo=rows[k],hi=rows[k+1];
        for (let i=0; i<3; i++) {
          const left = [0,.14,.68][i],right = [.14,.68,1][i];
          const dye = i===0 ? P.brick : i===2 && k===3 ? P.ivory : cloth[k];
          laundry(b,hem(left,lo),hem(left,hi),hem(right,hi),hem(right,lo),dye,0,0);
        }
      }
      b.beam(hem(0,1.01),hem(1.1,1.01),.024,redwood);
      b.beam(hem(1,.271),hem(1,1.01),.019,beam);
      const spar = detail(b,'throughMid');
      for (const row of [.38,.71,.79]) b.beam(hem(0,row),hem(1.09,row),.014,hemp);
      b.beam(hem(0,.147),hem(1,.271),.011,hemp);
      b.box(.067,.085,.069,brass,0,.928,.043);
      spar();
    }
    b.pop();
  }
  b.push().rotateX(Math.PI/2);
  b.cyl(.175,.225,.181,12,redwood,0,-.02);
  b.cyl(.194,.194,.041,12,brass,0,.145);
  b.cyl(.131,.173,.084,12,enamel,0,.185);
  b.cyl(.061,.078,.065,8,bronze,0,.255);
  const pins = detail(b,'throughMid');
  for(let i=0; i<8; i++) {
    const t=i*TAU/8;
    b.cyl(.018,.022,.028,5,brass,.105*Math.cos(t),.267,.105*Math.sin(t));
  }
  pins();
  b.pop();
  b.pop();
  if (drive) {
    for (const side of SIDES) {
      const shoulder = cliffPoint(wall,s+side*3,wall.foot*.45);
      const pulley = hub.clone().addScaledVector(u,r*side*.89);
      b.beam(pulley,shoulder,.46,beam);
      b.beam(pulley.clone().addScaledVector(n,.18),shoulder,.14,bronze);
    }
  }
}

function harbour(b: MeshBuilder, island: Island) {
  const w = { ...island.flank, pos: island.colliderVerts };
  const bottom = cliffPoint(w,0,w.rings.length-1);
  bottom.y = island.bottomY + 2.6;
  const d = island.def;
  // The lower iron hangs from the split keel. The wings sweep out
  // around it, paired to leave open sky between timber and stone.
  for (const azimuth of [.084,.311,.583,.813]) {
    const s = azimuth*w.segments;
    const knee = cliffPoint(w,s,w.foot+1.5);
    const n = V(knee.x-d.x,0,knee.z-d.z).normalize();
    const u = V(n.z,0,-n.x);
    const toe = bottom.clone().addScaledVector(n,5.4);
    const hinge = knee.clone().addScaledVector(n,3.8);
    const arc = (t: number, offset: number, relief = 0) => {
      const bend = Math.sin(Math.PI*t);
      const p = hinge.clone().lerp(toe,t).addScaledVector(n, (16+9*t)*bend+relief);
      p.y -= 10*bend;
      return p.addScaledVector(u,offset*(.37+1.18*bend+.37*(1-t)));
    };
    const steps = 8;
    for (const side of SIDES) {
      const at = cliffPoint(w,s+side*2,w.foot+1);
      b.beam(at.clone().addScaledVector(n,-2),arc(0,side*3),1.68,bronze);
      // Carry the loads in the pair of curved timber knees. A second
      // rail and diagonal ties frame the pierced truss at middle range.
      for (let j = 0; j < steps; j++) {
        const t=j/steps,q=(j+1)/steps;
        const p=arc(t,side*3), k=arc(q,side*3);
        b.beam(p,k,1.25,redwood);
        if (j && j!==2 && j!==6) {
          // Overlap the mitres at each change of pitch.
          b.beam(arc(t-.008,side*3),arc(t+.008,side*3),1.47,bronze);
        }
        const trim = detail(b,'throughMid');
        b.beam(arc(t,side*3,.69),arc(q,side*3,.69),.21,brass);
        b.beam(p,arc(q,side*3,-2.3),.46,bronze);
        b.beam(arc(t,side*3,-2.3),arc(q,side*3,-2.3),.68,beam);
        trim();
      }
      b.beam(arc(.38,side*3),cliffPoint(w,s+side*5,w.foot+9),.64,enamel);
    }
    for (const t of [0,.25,.75,1]) {
      b.pole(arc(t,-3.4),arc(t,3.4),.81,6,enamel);
      const clips = detail(b,'throughMid');
      for (const sign of SIDES) b.pole(arc(t,sign*2.84),arc(t,sign*3.23),1.05,7,brass);
      clips();
    }
    // Dyed linen, ivory flashes and a split swallowtail. Sway grows
    // towards the loose ends, leaving the spar pinned.
    const ranks = [.25,.284,.304,.353,.42,.481,.55,.604,.628,.66,.724];
    const widths = [.082,.082,.082,.38,.72,.44,.082,.082,.082,.082,.082];
    for (let j=0; j<ranks.length-1; j++) {
      for (const side of SIDES) {
        const sheet = (k: number, edge: number) => {
          const row = ranks[k];
          const x = [0,widths[k]*.72,widths[k],.79,.878,1][edge];
          const width = 2.79 - (row-.25)*1.69;
          const split = (1-x) * Math.max(0,row-.65) * .72;
          return arc(row-split,x*side*width,.47+(1-x*x)*1.22);
        };
        for (let i=0; i<5; i++) {
          const chevron = j===1 || j===8;
          const colour = i===4 ? P.brick : i===3 ? P.sail : chevron ? P.ivory :
            i===1 ? P.gold : i===0 ? (j===3 || j===4 ? P.ivory : P.red) : j===0 ? P.amber : P.red;
          laundry(b,sheet(j,i),sheet(j+1,i),sheet(j+1,i+1),sheet(j,i+1),
            colour,(ranks[j]-.25)*1.5,(ranks[j+1]-.25)*1.5);
        }
      }
    }
    // A brass eye is suspended in the opening above each bow.
    const badge = arc(.145,0,.84);
    b.beam(arc(0,0),badge,.22,hemp);
    b.beam(arc(.25,0),badge,.22,hemp);
    b.push().translate(badge.x,badge.y,badge.z).rotateY(Math.atan2(n.x,n.z));
    b.torus(2.22,.28,5,12,brass);
    b.push().rotateZ(Math.PI*.25);
    b.box(2.92,2.92,.49,redwood);
    b.box(2.42,2.42,.56,enamel);
    b.box(1.36,1.36,.638,brass);
    b.pop();
    b.pop();
  }
  b.push().translate(bottom.x,bottom.y,bottom.z);
  b.lathe([[0,-6],[3.4,-4],[5.7,-.8],[5.7,2.1],[3.6,5.8],[1,9]],12,enamel);
  b.cyl(6.1,6.1,1.1,12,brass,0,-1.22);
  b.ring(5.7,.45,5,12,bronze,0,1.98);
  b.lathe([[0,-15.2],[1.9,-11.3],[2.6,-7.3],[2.1,-4],[0,-3]],10,beacon);
  b.cyl(3.5,3.5,.58,10,bronze,0,-5.08);
  b.cyl(2.81,2.62,.37,10,brass,0,-9.52);
  for(let i=0;i<6;i++){
    b.push().rotateY(i*TAU/6);
    b.beam(V(0,-1,5.3),V(0,-7.1,3.43),.55,beam);
    b.beam(V(0,-7.1,3.43),V(0,-15.1,.43),.48,brass);
    b.pop();
  }
  b.pop();
}

export function cliffHarbour(b: MeshBuilder, island: Island) {
  if (island.def.id === 'westgate') westgate(b,island);
  if (island.def.id === 'kitewick') harbour(b,island);
  if (island.def.id === 'millstone') {
    windmill(b,island,1.53,11.3,false);
    windmill(b,island,3.77,8.25,true);
  }
}
