import type { Geo } from '../gfx/geo.ts';
import { addPool } from '../gfx/lighting.ts';
import { T } from '../gfx/textures.ts';
import { STATIONS } from '../data/shift.ts';
import type { Ctx } from './dressing/kit.ts';
import { cloth, pixelText } from './props.ts';
import type { Terrain } from './terrain.ts';

const brass = { color: 0xc98d47, layer: T.BRASS };
const iron = { color: 0x354547, layer: T.METAL };
const cream = { color: 0xffdfa3, emit: .14 };
const half = Math.PI / 2;
const lamp = { x: .76, y: 2.57, z: 1.23 };

/** The inspection station is spawned after chunks bake. Register just the pool here,
 * without adding a point light, lens flare or reflection streak. */
export function galleryLight(terrain: Terrain) {
  const { x, z, yaw } = STATIONS.find(s => s.flag === 'shift_stack')!;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  addPool(x + lamp.x*c + lamp.z*s, terrain.h(x,z) + lamp.y, z - lamp.x*s + lamp.z*c,
    1, .62, .32, 1.65, 3.9);
}

/** A bent stay bolted to the head timber carries a downturned enamel shade. */
export function inspectionLamp(g: Geo) {
  g.push().translate(lamp.x, lamp.y, lamp.z);
  g.box(.25,.26,.09,{...iron,at:[0,-.05,-.69]});
  g.beam([0,-.09,-.68],[0,.28,-.39],.087,.085,brass);
  g.box(.087,.084,.47,{...brass,at:[0,.28,-.19]});
  g.box(.10,.19,.09,{...iron,at:[0,.22,0]});
  g.rotateX(.18);
  g.cyl(.12,.32,.20,10,{...iron,at:[0,.085,0]});
  g.cyl(.32,.325,.04,10,{...brass,at:[0,-.03,0]});
  g.cyl(.25,.16,.145,10,{at:[0,-.093,0], color:0xffce7b, emit:2.2});
  g.pop();
}

/** Two pours of vermilion wax, with a square die on the face. Local +Z is out. */
function stockSeal(g: Geo) {
  g.cyl(.148,.16,.035,10,{at:[0,0,.016],rot:[half,0,0],color:0xb52a17,emit:.18});
  g.cyl(.112,.132,.024,10,{at:[0,0,.044],rot:[half,0,0],color:0xff4221,emit:.32});
  g.box(.115,.115,.011,{...cream,at:[0,0,.06],rot:[0,0,.785]});
  g.box(.058,.058,.009,{at:[0,0,.068],color:0x832419,rot:[0,0,.785]});
}

/** Customs selvage wraps over the lid. A continuous band under the seal means unopened. */
export function bandSeal(g: Geo, h: number, tilt: number) {
  g.box(.143,h*.71,.014,{...cream,at:[0,h*.647,0]});
  g.box(.143,.012,.21,{...cream,at:[0,h,-.098]});
  g.box(.074,h*.71,.008,{at:[0,h*.647,.01],color:0x942d19,emit:.1});
  g.push().translate(0,h*.55,.013).rotateZ(tilt);
  stockSeal(g);
  g.pop();
}

const oak = { color: 0x986440, layer: T.TIMBER };
const endGrain = { color: 0xe0b278, layer: T.PLANKS };

/** Wheelwright's laydown. The iron tyre is off the wooden felloe and the
 * replacement spoke is still in the square, beside the mallet. */
function wheelRepair(g: Geo) {
  g.torus(.76,.092,5,16,{...oak,at:[-.24,.102,0],rot:[half,0,0]});
  for (let i=0; i<10; i++) {
    if (i === 3) continue;
    g.push().translate(-.24,.096,0).rotateY(i*Math.PI/5);
    g.box(.079,.077,.6,{...endGrain,at:[.41,0,0]});
    g.box(.091,.103,.077,{...iron,at:[.65,0,0]});
    g.pop();
  }
  g.cyl(.155,.18,.21,10,{...oak,at:[-.24,.11,0]});
  g.cyl(.124,.151,.045,10,{...brass,at:[-.24,.219,0]});
  g.cyl(.067,.067,.01,8,{...iron,at:[-.24,.245,0]});
  g.torus(.86,.044,4,16,{...iron,at:[-.55,.178,.28],rot:[half,.05,.1]});
  for (const x of [.74,.98]) g.box(.084,.075,1.04,{...endGrain,at:[x,.047,0],rot:[0,-.12,0]});
  g.at(.76,.13,.22,.62,()=>{
    g.box(.64,.045,.048,{...oak});
    g.box(.12,.12,.265,{...iron,at:[.22,0,0]});
  });
}

/** The south-bound load is being re-strapped. The crooked cleats are
 * pegged through a laid-out lid, with fresh oak showing on a split board. */
function packingBed(g: Geo) {
  for (let i=-2; i<=2; i++) {
    const chipped = i===1;
    g.box(chipped?1.81:2.1,.085,.232,{...oak,color:[0x886042,0x9c734e,0xbd8951,0x89603e,0xa6764e][i+2],
      at:[chipped?-.145:0,.043,i*.24]});
  }
  g.box(.25,.078,.059,{...endGrain,at:[.862,.04,.285],rot:[0,-.16,0]});
  for (const s of [-1,1]) {
    g.box(.158,.072,1.23,{...endGrain,at:[s*.681,.116,0]});
    for (const z of [-.48,.48]) g.box(.056,.018,.056,{...iron,at:[s*.681,.154,z]});
  }
  g.box(1.39,.069,.136,{...oak,at:[0,.113,0],rot:[0,-.56,0]});
  for (const [x,z,y,a] of [[-.905,.1,.09,-.08],[.1,.21,.154,.18]]) {
    g.box(.14,.009,1.27,{...cream,at:[x,y,z],rot:[0,a,0]});
    g.box(.065,.011,1.27,{at:[x,y+.003,z],rot:[0,a,0],color:0xb62e20});
  }
  for (const r of [.22,.32,.42]) g.torus(r,.054,4,12,{at:[-1.62,.053,.02],rot:[half,0,0],color:0xc69052,layer:T.CANVAS});
  g.beam([-1.62,.053,.44],[-.93,.05,.87],.077,.079,endGrain);
}

/** Narrow route pennants at the two trail mouths. All stock lies flat on
 * the verge, clear of the road and its kerb. No solid scenery on either turn. */
export function freightTurnouts(ctx: Ctx) {
  function bay(x: number, z: number, yaw: number, south: boolean) {
    ctx.paint(x,z,2.36,{grass:.02,dirt:.8,gravel:.24,color:0x926d47,k:.45});
    ctx.put(x,z,yaw,g=>{
      const trim = g.trim;
      g.trim = true;
      g.group(()=>south ? packingBed(g) : wheelRepair(g));
      // Keep the post and its board in one LOD primitive.
      g.group(()=>{
        g.push().translate(.34,0,-1.04);
        g.cylUp(.046,.065,3.3,6,oak);
        g.box(1.28,.08,.075,{...oak,at:[.44,3.16,0]});
        g.beam([0,2.62,0],[.52,3.16,0],.062,.064,brass);
        for (const y of [.24,.36,3.16]) g.cyl(.072,.072,.06,6,{...brass,at:[0,y,0]});
        const dye = south ? 0xb43e21 : 0x226457;
        g.at(.61,3.12,.06,0,()=>cloth(g,1.44,.78,dye,'banner',.15,0xffdda0));
        g.box(.18,.35,.133,{...iron,at:[0,2.68,.076]});
        g.box(2.38,.48,.067,{at:[.25,2.68,.167],color:0x342f27,layer:T.TIMBER});
        g.box(2.35,.058,.073,{at:[.25,2.43,.167],color:dye,emit:.28});
        g.pop();
      });
      g.at(.59,2.69,-.833,0,()=>pixelText(g,south?'GALLERY 1':'TALLYLINE',.055,{color:0xffdfac,emit:.43,depth:.008}));
      g.trim = trim;
    });
  }
  bay(42.35,-4.83,-.93,false);
  bay(67.6,12.43,-2.21,true);
}

/** A wax sample on the counter matches the stamped cases at Gallery 1. */
export function counterSeal(g: Geo) {
  // A smaller enamel lamp hangs from the stock office lintel.
  g.push().translate(-.69,2.13,.47);
  g.cyl(.033,.033,.23,6,{...brass,at:[0,.14,0]});
  g.cyl(.064,.18,.126,8,{...iron});
  g.cyl(.166,.138,.055,8,{at:[0,-.079,0],color:0xffcf84,emit:.44});
  g.pop();
  g.push().translate(.239,1.006,.204).rotateY(-.14);
  g.box(.24,.012,.312,{...cream});
  g.box(.054,.007,.31,{at:[0,.009,0],color:0xab3124});
  g.translate(0,.012,.05).rotateX(-half).scale(.46,.46,.46);
  stockSeal(g);
  g.pop();
  for (const s of [-1,1]) {
    g.box(.132,.117,.27,{...iron,at:[s*.89,.945,.293]});
    g.box(.049,.049,.023,{...brass,at:[s*.89,.947,.434]});
  }
}
