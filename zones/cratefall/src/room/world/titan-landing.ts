import type { Geo } from '../gfx/geo.ts';
import { T } from '../gfx/textures.ts';
import { barrel, bench, pipeRun, pixelText, sack, workbench } from './props.ts';

const HAZARD = 0xd6a531, CREAM = 0xe6dcc4, RED = 0x8f2f25, OAK = 0x8a6a45, IRON = 0x3d4248, STEEL = 0xaab0b4;
const N = { col: 'none' } as const, TH = 0.02;

/**
 * What a crew leaves on the landing outside a test hall: a fitter's bench under its tool board, a waiting
 * bench under the test notices, steam lines along the wall, stores by the lift, and paint on the floor
 * where the hall begins. The passage's own frame: the hall door at z = 0, the lift at z = 14, the walls at
 * x = ±5.2. Everything keeps to the walls and nothing here has a collider, so the way through stays clear.
 */
export function landingStores(g: Geo) {
  // ---- the floor: a hazard band where the hall begins, and a word to the challenger walking in from the lift
  for (const z of [4.36, 5.24]) g.box(9.6, TH, 0.1, { at: [0, 0.03, z], color: HAZARD, layer: T.FLAT, ...N });
  for (let x = -4.5; x <= 4.5; x += 0.75) g.box(0.2, TH, 1.0, { at: [x, 0.03, 4.8], rot: [0, 0.62, 0], color: HAZARD, layer: T.FLAT, ...N });
  g.at(0, 0.03 + TH, 6.5, 0, () => { g.rotateX(-Math.PI / 2); pixelText(g, 'CHECK YOUR KIT', 0.11, { color: CREAM, layer: T.FLAT, depth: TH }); });

  // ---- west wall: two steam lines, the upper one live, with a drop to a valve wheel
  g.at(-5.08, 3.55, 4.6, -Math.PI / 2, () => pipeRun(g, 11.8, 0.11, 0x8a5a3a, { glow: 0xffb066 }));
  g.at(-5.08, 3.1, 4.6, -Math.PI / 2, () => pipeRun(g, 11.8, 0.085, 0x6f7479));
  g.cyl(0.07, 0.07, 1.5, 8, { at: [-5.0, 2.35, 11.0], color: 0x6f7479, layer: T.METAL, ...N });
  g.cyl(0.2, 0.2, 0.05, 12, { at: [-4.86, 1.62, 11.0], rot: [0, 0, Math.PI / 2], color: RED, layer: T.METAL, ...N });
  g.cyl(0.035, 0.035, 0.2, 6, { at: [-4.95, 1.62, 11.0], rot: [0, 0, Math.PI / 2], color: IRON, layer: T.METAL, ...N });

  // Last Light's kit locker hangs beside the tool board. A cut-out
  // bottle and two bronze catches read from the middle of the passage.
  g.at(-4.93,1.76,6.65,Math.PI/2,()=>{
    g.box(1.27,1.58,.36,{at:[0,0,.05],color:IRON,layer:T.METAL,bevel:.055,...N});
    g.box(1.12,1.4,.09,{at:[0,0,.25],color:0x225653,layer:T.METAL,bevel:.045,...N});
    for (const side of [-1,1]) {
      g.box(.11,.21,.12,{at:[side*.54,.1,.28],color:HAZARD,layer:T.METAL,...N});
      g.box(.9,.046,.08,{at:[0,side*.58,.309],color:0xaadfc5,emit:.52,...N});
    }
    g.cyl(.225,.225,.035,8,{at:[0,.07,.315],rot:[Math.PI/2,0,0],color:0x7effe2,emit:.55,...N});
    g.box(.17,.23,.032,{at:[0,.29,.314],color:0x7effe2,emit:.55,...N});
    g.box(.26,.065,.052,{at:[0,.411,.317],color:CREAM,emit:.42,...N});
    g.at(0,-.37,.321,0,()=>pixelText(g,'KITS',.042,{color:CREAM,depth:TH}));
  });

  // ---- west wall: the fitter's bench, and the tool board over it
  g.at(-4.6, 0, 8.7, Math.PI / 2, () => workbench(g, 2.4));
  g.box(0.07, 1.2, 2.5, { at: [-5.02, 2.05, 8.7], color: OAK, layer: T.PLANKS, uvScale: 0.9, ...N });
  // hammer, two spanners, a saw and a square, each on its pegs
  g.box(0.04, 0.5, 0.05, { at: [-4.96, 2.1, 7.75], color: OAK, layer: T.TIMBER, ...N });
  g.box(0.07, 0.11, 0.24, { at: [-4.96, 2.38, 7.75], color: IRON, layer: T.METAL, ...N });
  for (const [z, len] of [[8.1, 0.56], [8.33, 0.44]] as const) {
    g.box(0.03, len, 0.05, { at: [-4.97, 2.5 - len / 2, z], color: STEEL, layer: T.METAL, ...N });
    g.box(0.03, 0.09, 0.12, { at: [-4.97, 2.5, z], color: STEEL, layer: T.METAL, ...N });
  }
  g.box(0.02, 0.2, 0.74, { at: [-4.97, 2.2, 9.0], rot: [0.12, 0, 0], color: STEEL, layer: T.METAL, ...N });
  g.box(0.045, 0.16, 0.2, { at: [-4.96, 2.26, 9.43], color: OAK, layer: T.TIMBER, ...N });
  g.box(0.02, 0.5, 0.045, { at: [-4.97, 2.2, 9.72], color: STEEL, layer: T.METAL, ...N });
  g.box(0.02, 0.045, 0.3, { at: [-4.97, 1.97, 9.59], color: STEEL, layer: T.METAL, ...N });

  // ---- east wall: a bench to wait on, under the hall's notices
  g.at(4.72, 0, 9.3, -Math.PI / 2, () => bench(g, 2.4));
  g.box(0.07, 1.45, 2.7, { at: [5.02, 2.25, 9.3], color: 0x4a3b2c, layer: T.PLANKS, uvScale: 0.9, ...N });
  g.box(0.03, 0.24, 2.5, { at: [4.97, 2.8, 9.3], color: RED, layer: T.FLAT, ...N });
  g.at(4.95, 2.74, 9.3, -Math.PI / 2, () => pixelText(g, 'TEST IN PROGRESS', 0.024, { color: CREAM, layer: T.FLAT, depth: 0.012 }));
  // three sheets, pinned a little out of true, each with its lines of type
  for (const [z, w, h, tilt] of [[8.45, 0.56, 0.74, 0.03], [9.25, 0.62, 0.8, -0.025], [10.08, 0.5, 0.66, 0.04]] as const) {
    g.box(0.012, h, w, { at: [4.965, 2.14, z], rot: [tilt, 0, 0], color: CREAM, layer: T.FLAT, ...N });
    for (let i = 0; i < 5; i++) g.box(0.006, 0.022, w * (i === 4 ? 0.45 : 0.76), { at: [4.955, 2.14 + h * 0.3 - i * 0.1, z - (i === 4 ? w * 0.15 : 0)], rot: [tilt, 0, 0], color: 0x4b453c, layer: T.FLAT, ...N });
    g.cyl(0.014, 0.014, 0.02, 6, { at: [4.95, 2.14 + h * 0.44, z], rot: [0, 0, Math.PI / 2], color: RED, layer: T.METAL, ...N });
  }

  // ---- stores by the lift and under the arches
  barrel(g, 1, { x: -3.75, z: 15.7, col: false });
  barrel(g, 0.92, { x: -4.5, z: 14.9, color: 0x7d5a38, col: false });
  barrel(g, 0.95, { x: 4.3, z: 15.6, col: false, lying: true });
  for (const [x, z, s] of [[4.3, 10.9, 1], [4.62, 11.25, 0.9], [-4.5, 6.6, 1], [-4.2, 6.95, 0.85]] as const) sack(g, s, { x, z });
  sack(g, 0.9, { x: 4.42, z: 11.05, y: 0.34 });
}
