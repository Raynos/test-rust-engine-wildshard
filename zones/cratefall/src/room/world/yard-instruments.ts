import type { Geo } from '../gfx/geo.ts';
import { T } from '../gfx/textures.ts';

const iron = { color: 0x2e3b44, layer: T.METAL, col: false };
const enamel = { color: 0x173e54, layer: T.PANEL, col: false };
const copper = { color: 0xcf8245, layer: T.BRASS, col: false };
const brass = { color: 0xf2b654, layer: T.BRASS, col: false };
const chalk = { color: 0xf4e4b4, layer: T.FLAT, emit: .14, col: false };
const coil = { color: 0x739295, layer: T.TILE, col: false };
const arc = { color: 0x89eaff, layer: T.FLAT, emit: 1.05, col: false };

/** An inclinometer mounted beside the handholds, backed with survey blue.
 * The eye can follow the line from the winch down to the brass plumb bob. */
export function plumbLine(g: Geo) {
  const front = [Math.PI/2, 0, 0] as [number,number,number];
  g.box(1.48,6.1,.12,{...iron,at:[0,-3,.025]});
  g.box(1.32,5.96,.05,{...enamel,at:[0,-3,.1]});
  for (const side of [-1,1]) {
    g.box(.045,5.96,.04,{...brass,at:[side*.62,-3,.128]});
    for (let i=0;i<=10;i++) {
      const w = i%2 ? .12 : .24;
      g.box(w,.046,.032,{...chalk,at:[side*(.565-w/2),-5.63+i*.45,.139]});
    }
  }
  g.cyl(.49,.49,.12,12,{...copper,at:[0,-.63,.13],rot:front});
  g.cyl(.37,.37,.13,12,{...iron,at:[0,-.63,.148],rot:front});
  g.cyl(.126,.126,.165,8,{...brass,at:[0,-.63,.17],rot:front});
  g.box(.052,3.32,.043,{...chalk,at:[0,-2.28,.233]});
  g.cyl(.10,.365,.64,8,{...brass,at:[0,-4.21,.229]});
  g.cyl(.365,.012,.88,8,{...copper,at:[0,-4.97,.229]});
  g.cyl(.38,.38,.085,8,{...chalk,at:[0,-4.51,.229]});
  g.box(.87,.065,.046,{...brass,at:[0,-5.45,.144]});
}

/** Feed the court's furnace from the switchyard. Insulated drops on the
 * south face carry two rails and alternate with the lightning shields. */
export function courtFeed(g: Geo) {
  const pitch = 23/7;
  g.box(22.6,.26,.27,{...iron,at:[0,5.73,.11]});
  for (const h of [4.96,5.41]) {
    g.box(22.6,.115,.121,{...copper,at:[0,h,.47]});
    g.box(22.6,.028,.01,{...arc,at:[0,h+.027,.538]});
  }
  for (let i=-3; i<=3; ++i) {
    const x = i*pitch;
    g.box(.47,.24,.63,{...iron,at:[x,5.85,.28]});
    g.cyl(.11,.11,1.04,6,{...copper,at:[x,5.18,.46]});
    for(let j=0;j<5;j++) {
      g.cyl(.15,.264,.12,8,{...coil,at:[x,5.64-j*.19,.46]});
    }
    if (i%2) continue;
    for(const side of [-1,1]) {
      g.box(.117,2.68,.105,{...copper,at:[x+side*.32,3.40,.14]});
      g.box(.071,2.53,.025,{...arc,at:[x+side*.32,3.39,.198]});
      g.box(.154,.51,.16,{...iron,at:[x+side*.32,2.12,.133]});
    }
  }
  for(const x of [-2.5,-.5,1.5]) {
    g.push().translate(x*pitch,3.33,.09);
    g.box(2.12,2.54,.24,{...iron,bevel:.08});
    g.box(1.91,2.34,.05,{...enamel,at:[0,0,.125]});
    g.torus(.798,.042,4,16,{...copper,at:[0,0,.165]});
    g.extrude([[.14,.957],[-.54,-.116],[-.075,-.116],[-.264,-.968],[.565,.096],[.075,.096],[.376,.957]],
      .071,{...arc,at:[0,0,.18]});
    for(const y of [-.995,.995]) for (const s of [-1,1])
      g.ico(.061,0,{...brass,at:[.79*s,y,.16],flat:true});
    g.pop();
  }
}
