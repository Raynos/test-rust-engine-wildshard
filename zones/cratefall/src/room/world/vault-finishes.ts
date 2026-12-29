import type { Geo } from '../gfx/geo.ts';
import { T } from '../gfx/textures.ts';
import { Raw, pixelText } from './props.ts';

const iron = { color: 0x34383c, layer: T.METAL };
const brass = { color: 0xcf9652, layer: T.BRASS };
const stone = { color: 0xbba88a, layer: T.FREESTONE, uvScale: .52 };

/** A woven standard, local +Z out. Both selvedges, the lozenge and the
 * double hem follow the same folds as the body of the cloth. */
export function standard(g: Geo, length: number, width: number, color: number, braid: number) {
  const raw = new Raw(g);
  const edge = [-1,-.91,-.85,-.63,-.36,0,.36,.63,.85,.91,1];
  const row = [0,.22,.38,.54,.89,.92,1];
  const vertices = new Map<number, number>();
  const point = (i: number, j: number, gold: boolean) => {
    const id = (i*row.length + j)*2 + Number(gold);
    const cached = vertices.get(id);
    if (cached !== undefined) return cached;
    const u = edge[i], v = row[j], a = u*7 + v*.7;
    const depth = .095*Math.sin(a) + .075*Math.sin(Math.PI*v);
    raw.mat(gold ? braid : color, T.CANVAS, gold ? .14 : .035);
    const vertex = raw.v(u*width/2, -v*length + .25*v*v*Math.abs(u), depth,
      -1.33*Math.cos(a)/width, 0, 1, u, v*length*.62, .83+.17*Math.cos(2*a));
    vertices.set(id, vertex);
    return vertex;
  };
  for (let i=0; i<edge.length-1; i++) for (let j=0; j<row.length-1; j++) {
    const hem = i===1 || i===8 || j===4;
    const a=point(i,j+1,hem), b=point(i+1,j+1,hem), c=point(i+1,j,hem), d=point(i,j,hem);
    // Split the four central cells on their diagonals. Each golden triangle
    // shares the centre of the lozenge and two neighbouring points.
    if ((i===4 || i===5) && (j===1 || j===2)) {
      if (i===4 && j===1) raw.tri(a,c,d);
      if (i===5 && j===1) raw.tri(b,c,d);
      if (i===4 && j===2) raw.tri(a,b,d);
      if (i===5 && j===2) raw.tri(a,b,c);
      const centre=point(5,2,true), side=point(i===4 ? 4 : 6,2,true), tip=point(5,j===1 ? 1 : 3,true);
      if ((i===4)===(j===1)) raw.tri(side,centre,tip);
      else raw.tri(tip,centre,side);
    } else raw.quad(a,b,c,d);
  }
  g.box(width+.37,.1,.15,brass);
  for(const s of [-1,1]) g.box(.12,.21,.68,{at:[s*(width/2+.09),0,-.25],...iron});
}

/** Enamel plates mounted on standoffs so the letters have a dark field on
 * both brick and slate. The progress lights sit in a separate brass bezel. */
export function orders(g: Geo, x: number, y: number, z: number, chamber: number, name: string) {
  g.at(x,y,z,0,()=>{
    g.box(3.58,1.46,.14,{...brass,bevel:.055});
    g.box(3.42,1.3,.09,{at:[0,0,.07],color:0x24303b,layer:T.METAL,bevel:.035});
    for (const s of [-1,1]) g.box(.17,.93,.92,{at:[s*1.4,0,-.46],...iron});
    g.at(0,.31,.13,0,()=>pixelText(g,'CHAMBER '+chamber,.068,{color:0xeac387,emit:.24}));
    g.at(0,-.26,.13,0,()=>pixelText(g,name,.087,{color:0xffdfaa,emit:.23}));
  });
}

/** The regulator room's brass instruments sit in a shadow box, with axles
 * running through the back. */
export function differential(g: Geo) {
  g.box(7.6,4.47,.22,{at:[-6.96,5.55,30.13],color:0x2f424a,layer:T.METAL,uvScale:.23});
  for(const y of [3.36,7.74]) g.box(7.8,.14,.36,{at:[-6.96,y,30.18],...brass});
  for(const [x,y] of [[-5,5.3],[-3.25,7.35],[-7.4,6.6],[-8.9,4.6]]) {
    g.cyl(.16,.16,1.12,8,{at:[x,y,30.57],rot:[Math.PI/2,0,0],...iron});
  }
  g.box(3.52,.89,.64,{at:[0,6.32,30.4],...iron,bevel:.07});
  for (const x of [-1.1,0,1.1]) g.cyl(.4,.42,.16,12,{at:[x,6.3,30.78],rot:[Math.PI/2,0,0],...brass});
}

/** A fluted iron air intake behind the counterweights. Split across levels
 * to leave the galleries, moving decks and travel corridors entirely clear. */
export function shaftWorks(g: Geo) {
  for (const s of [-1,1]) {
    g.at(0,0,s<0 ? -41.96 : -12.04,s<0 ? 0 : Math.PI,()=>{
      for (const side of [-1,1]) {
        const x=side*6.42;
        g.box(3.3,18.8,.18,{at:[x,9.45,0],...iron});
        for(const dx of [-1.58,1.58]) {
          g.box(.2,18.9,.32,{at:[x+dx,9.45,.12],color:0x4e615f,layer:T.METAL});
          g.box(.07,18.9,.045,{at:[x+dx,9.45,.30],...brass});
        }
        for(const y of [2,6,10,14,18]) {
          g.box(2.98,.22,.32,{at:[x,y,.14],...iron});
          g.box(2.48,.24,.1,{at:[x,y-.27,.12],color:0x99ecd1,emit:.62});
        }
        for(const dx of [-.95,0,.95]) g.box(.12,18.7,.23,{at:[x+dx,9.45,.16],...iron});
      }
    });
    // Painted diagonal stays make the direction of thrust legible from below.
    for(const z of [-32,-22]) g.at(s*9.94,0,z,-s*Math.PI/2,()=>{
      for(let i=0;i<4;i++) {
        const y=1.2+i*4.58, x=i%2 ? 4.5 : -4.5;
        g.beam([x,y,0],[-x,y+4.58,0],.21,.19,{color:0x366966,layer:T.METAL});
        g.box(9.26,.16,.21,{at:[0,y,.02],...iron});
      }
    });
  }
  g.at(0,4.35,-41.86,0,()=>{
    g.cyl(3.53,3.53,.25,32,{rot:[Math.PI/2,0,0],...iron});
    g.cyl(3.19,3.19,.1,32,{at:[0,0,.17],rot:[Math.PI/2,0,0],color:0x50968a,emit:.31});
    for(let i=0;i<12;i++) g.box(.23,6.57,.16,{at:[0,0,.31],rot:[0,0,i*Math.PI/12],...iron});
    g.cyl(1.2,1.32,.29,16,{at:[0,0,.48],rot:[Math.PI/2,0,0],...brass});
    g.cyl(.94,.94,.15,16,{at:[0,0,.69],rot:[Math.PI/2,0,0],...iron});
  });
}

/** A sunburst of amber and milk glass over the lift, carried on a pair of
 * stepped piers. Its voussoirs also frame the grille when seen from the pit. */
export function certification(g: Geo) {
  g.at(0,0,-87.84,0,()=>{
    g.box(10.7,4.62,.24,{at:[0,2.32,0],color:0x263039,layer:T.PLATE});
    for (const side of [-1,1]) {
      const x=side*5.73;
      g.box(.92,4.4,.93,{at:[x,2.2,.55],...stone,bevel:.065,grad:.6});
      for (const h of [.39,4.18]) g.box(1.23,.43,1.13,{at:[x,h,.53],...stone,bevel:.06});
      for(const dx of [3.34,4.44]) {
        g.box(.63,3.49,.18,{at:[side*dx,2.26,.22],color:0xffbc76,emit:.46,grad:.26});
        for(const y of [1.4,2.25,3.1]) g.box(.71,.095,.16,{at:[side*dx,y,.34],...iron});
      }
      for(const x of [10.85,14.42]) {
        g.at(side*x,0,0,0,()=>{
          g.box(3.1,9.5,.31,{at:[0,4.8,.03],color:0x454044,layer:T.FREESTONE});
          for (const dx of [-.82,0,.82]) {
            g.box(.61,6.33-Math.abs(dx)*1.4,.12,{at:[dx,5.48,.27],color:0xffbc76,emit:.45,grad:.14});
          }
          for(const y of [2.26,4,5.75,7.5,8.76]) g.box(2.75,.13,.21,{at:[0,y,.36],...iron});
          for(const sign of [-1,1]) {
            g.beam([0,8.72,.38],[sign*1.29,7.48,.38],.12,.12,brass);
            g.beam([0,2.28,.38],[sign*1.29,4,.38],.12,.12,brass);
          }
          for(const dx of [-1.44,1.44]) g.box(.24,9.46,.66,{at:[dx,4.8,.26],...stone,grad:.54});
        });
      }
    }
    const point = (a: number,k: number): [number,number] => [5.36*k*Math.cos(a),4.34+4.52*k*Math.sin(a)];
    for (let i=0;i<17;i++) {
      const a=i* Math.PI/17, b=(i+1)*Math.PI/17;
      g.extrude([point(a,.06),point(a,1),point(b,1),point(b,.06)],.1,
        {at:[0,0,.2],color:i%2 ? 0xffd694 : 0xe28a49,emit:i%2 ? .57 : .34});
      g.beam([0,4.34,.34],[...point(a,1),.34],.115,.17,iron);
    }
    g.box(10.96,.24,.46,{at:[0,4.34,.28],...brass});
    // Face the sign onto the gallery beam, clear of both the arch and the car.
    g.at(0,9.53,5.21,0,()=>{
      g.box(7.34,1.06,.19,{...brass,bevel:.06});
      g.box(7.1,.91,.1,{at:[0,0,.13],...iron});
      g.at(0,0,.20,0,()=>pixelText(g,'CERTIFICATION',.121,{color:0xffdda0,emit:.32}));
    });
  });
}

/** Inspection tags wired to the banding of the incoming cases. */
export function consignment(g: Geo, x: number, y: number, z: number, yaw: number) {
  // The outward face varies as the unloaders have turned each case.
  g.at(x,y,z,yaw+Math.round(-yaw/(Math.PI/2))*Math.PI/2,()=>{
    g.box(1.32,.103,1.32,{at:[0,.89,0],color:0x843525,layer:T.CANVAS});
    g.box(.44,.28,.028,{at:[.1,.8,.672],rot:[0,0,.08],color:0xf3d2a0,layer:T.CANVAS});
    for (let i=0;i<3;i++) g.box(.21-i*.03,.021,.015,{at:[.05,.88-i*.053,.69],rot:[0,0,.08],...iron});
    g.box(.093,.093,.018,{at:[.236,.739,.69],rot:[0,0,.85],color:0xb73920,layer:T.CANVAS});
  });
}
