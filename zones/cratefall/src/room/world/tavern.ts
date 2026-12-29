import type { Geo } from '../gfx/geo.ts';
import { T } from '../gfx/textures.ts';
import { barrel, Raw } from './props.ts';

const oak = { color: 0xbc8553, layer: T.PLANKS, col: false };
const iron = { color: 0x3c3940, layer: T.METAL, col: false };
const copper = { color: 0xcb8343, layer: T.BRASS, col: false };
const cream = 0xf6e6bb;
const enamel = 0x39737b;
const Y = 1.135;

/** The red bands on the mugs match the pattern Marta stitched into the bar cloth. */
function tankard(g: Geo, x: number, z: number, yaw: number, color: number, full: boolean) {
  g.at(x, Y, z, yaw, () => {
    const pot = { color, grad: .53, col: false, open: true };
    g.cylUp(.088, .098, .178, 10, pot);
    g.cylUp(.1, .096, .022, 10, copper);
    g.cylUp(.092, .093, .021, 10, { at: [0,.121,0], color: 0xb64a2a, col: false, open: true });
    g.cylUp(.094, .091, .018, 10, { at: [0,.17,0], ...copper });
    g.torus(.06, .015, 5, 10, { at: [.109,.099,0], scale: [.94,1.08,1], color, col: false });
    g.cylUp(.081, .081, .003, 10, { at: [0,.188,0], color: full ? 0xbd6426 : 0x422925, col: false });
    if (full) {
      g.sphere(.078, 9, 4, { at: [0,.193,0], color: cream, scale: [1,.26,1], col: false });
      g.ico(.024, 0, { at: [-.014,.188,.076], scale: [.87,1.18,1], color: cream, col: false });
    }
  });
}

/** Hang a striped runner over the street-facing edge of the round table.
 * Sample the actual rim. The drop curls back under the oak towards the barrel. */
function runner(g: Geo, color: number) {
  const cloth = new Raw(g);
  const side = Math.PI / 8;
  const arc = (x: number) => .62 - Math.abs(x) * Math.tan(side / 2) + .016;
  const stripe = (a: number, b: number, paint: number) => {
    cloth.mat(paint, T.CANVAS);
    const corner = (x: number, y: number, z: number): [number, number, number] =>
      [x, Y + y + .008, z];
    cloth.flatQuad(corner(a,0,-.28),corner(a,0,arc(a)),corner(b,0,arc(b)),corner(b,0,-.28),1);
    const folds = (x: number) => .014*Math.cos(x*48);
    const hang = (x: number, t: number): [number, number, number] =>
      corner(x, -t*(.35 + .035*Math.cos(x*17)), arc(x) + t*folds(x) - .083*Math.max(0,t-.28));
    for (const [u,v,ink] of [[0,.28,paint],[.28,.76,paint],[.76,.81,cream],[.81,.89,paint],[.89,1,paint]]) {
      cloth.mat(ink,T.CANVAS);
      cloth.flatQuad(hang(a,u),hang(a,v),hang(b,v),hang(b,u),1,1-u*.35);
    }
  };
  for (const s of [-1,1]) {
    let x=0;
    for (const [w,paint] of [[.06,color],[.06,color],[.02,cream],[.035,0xad432a],[.012,cream],[.026,color]]) {
      const y=x+s*w;
      stripe(Math.min(x,y),Math.max(x,y),paint);
      x=y;
    }
  }
}

function stool(g: Geo, x: number, z: number, yaw: number) {
  g.at(x,0,z,yaw,()=>{
    g.cylUp(.228,.209,.069,10,{at:[0,.468,0],...oak,grad:.54});
    g.cylUp(.203,.208,.031,10,{at:[0,.453,0],...iron,open:true});
    for (let n=0;n<3;n++) g.at(0,0,0,n*Math.PI*2/3,()=>{
      g.box(.058,.48,.064,{at:[.15,.244,0],rot:[0,0,.19],...oak,grad:.46});
      g.box(.06,.049,.066,{at:[.19,.056,0],rot:[0,0,.19],...iron});
    });
  });
}

function breakfast(g: Geo) {
  g.at(-.035,Y+.01,.053,-.29,()=>{
    // Flour cuts on a split loaf, one wedge of cheese and a bright orchard apple.
    g.cylUp(.26,.24,.031,12,{...oak, color:0x764027,grad:.45});
    g.box(.13,.03,.164,{at:[0,.015,.253],...oak,color:0x764027});
    g.sphere(.14,10,5,{at:[-.03,.081,-.063],scale:[1.22,.51,.66],rot:[0,.18,0],color:0xd68a34,grad:.42,col:false});
    for (const x of [-.105,-.036,.033]) {
      const t = (x+.03)/.17;
      g.sphere(.053,6,4,{at:[x,.143-.04*t*t,-.063-.03*t],scale:[.25,.22,1],rot:[0,.42,-.55*t],color:0xf4bc61,col:false});
    }
    g.prism(.146,.092,.098,{at:[-.077,.034,.081],rot:[0,-.25,0],color:0xffca59,grad:.65,col:false});
    g.ico(.072,1,{at:[.087,.099,.082],scale:[1,.91,1],color:0xd13c24,grad:.51,col:false});
    g.ico(.04,0,{at:[.115,.17,.084],scale:[1,.17,.55],rot:[0,.4,.48],color:0x89a244,col:false});
  });
}

/** The upper cask pours onto the street side of the stack. Its two
 * supporting barrels keep their original collision cylinders. */
export function innCasks(g: Geo, zf: number) {
  g.at(-5.4,0,zf+.5,0,()=>{
    for (const [x,y,z,s] of [[0,0,0,1],[.3,0,.75,1],[.15,1.08,.35,.9]]) {
      g.at(x,y,z,0,()=>{
        barrel(g,s,{ col:y===0 });
        g.cyl(.355*s,.366*s,.044*s,10,{...iron,at:[0,1.055*s,0],open:true});
        if (y === 0) return;
        // An enamel belly band, stopper and short brass tap on the raised tun.
        g.cyl(.423*s,.423*s,.082*s,10,{at:[0,.586*s,0],color:enamel,open:true,col:false});
        g.cylUp(.072,.058,.044,8,{at:[-.064,1.096*s,0],...oak});
        g.at(0,.53*s,0,-.3*Math.PI,()=>{
          g.cyl(.071,.071,.03,8,{at:[0,0,.36],rot:[Math.PI/2,0,0],...iron});
          g.cyl(.033,.038,.129,8,{at:[0,0,.423],rot:[Math.PI/2,0,0],...copper});
          g.cyl(.027,.035,.155,8,{at:[0,-.032,.47],...copper});
          g.cyl(.016,.016,.05,6,{at:[0,.057,.47],...iron});
          g.box(.134,.032,.044,{at:[0,.094,.47],rot:[0,.24,0],...oak,color:0x9c3326});
        });
      });
    }
  });
}

/** House-local coordinates, +Z faces the road. Keep the two original
 * barrel bases for collision. Marta's broom needs the west seat clear. */
export function innTables(g: Geo, zf: number) {
  for (const x of [-3.6,3.7]) {
    const east = x < 0;
    g.at(x,0,zf+1.15,0,()=>{
      barrel(g,.95);
      g.cylUp(.6,.36,.056,12,{ at:[0,1.04,0], ...iron });
      g.cylUp(.62,.62,.07,16,{ at:[0,Y-.07,0], ...oak, uvScale:.96,grad:.62 });
      g.cylUp(.624,.624,.016,16,{ at:[0,Y-.052,0], ...copper,open:true });
      runner(g,east?enamel:0x913d32);
      if (east) {
        breakfast(g);
        tankard(g,-.343,-.084,2.73,cream,true);
        tankard(g,.348,-.04,-.94,enamel,false);
        stool(g,-.675,-.43,-.3);
      } else {
        tankard(g,-.324,.106,2.55,enamel,true);
        tankard(g,.331,-.111,1,cream,true);
        // The empty seats stay tucked against the inn and clear of the door.
        stool(g,-.63,-.46,.32);
        stool(g,.66,-.39,-.66);
      }
    });
  }
}
