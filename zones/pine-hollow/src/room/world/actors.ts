// Everything the director knows about that needs a body: NPC figures, quest props, collectibles and
// ride vehicles. Positions are read live from the director's interactables.
import * as THREE from 'three';
import type { Director, Interactable } from '../../cuts/types.ts';
import { Avatar } from '../../cuts/people.ts';
import type { AvatarPose } from '../../cuts/types.ts';
import { MAREN, NPC_LOOKS, varyLook } from '../../cuts/people.ts';
import type { Look, NpcLook } from '../../cuts/types.ts';
import { speech } from '../../cuts/audio.ts';
import { NPC_SHORT } from '../game/data/npcs.ts';
import { speakerTurn } from '../game/talkpick.ts';
import { smoothstep, wrapAngle } from '../core/noise.ts';
import { Terrain } from './terrain.ts';
import { Kit, bakePlaced, ANCHORS } from './kit.ts';
import { folkAnchors } from '../game/life/hubs.ts';
import { canoe } from './sites.ts';
import { WardenHandoff, trackSketch } from './warden.ts';
import { FitTack } from './tack.ts';
import { Rescue } from './rescue.ts';
import type { Fx } from '../../cuts/types.ts';
import { Layer } from '../../cuts/solids.ts';
import type { Physics } from '../../cuts/types.ts';

// lane R4-C: the hubs' townsfolk stand at their homes from the first frame, as the site builders' NPCs do
// (src/game/life/townsfolk.ts); main.ts places every anchor, and each realm's again when it is built
Object.assign(ANCHORS, folkAnchors());

/** an NPC nearer the camera than this is drawn as the full person; farther, at the phone level */
const NPC_NEAR = 14;

/** Quest props, built around the origin (y = 0 is the floor). Exported for the hobbies (src/game/hobby/view.ts). */
export function prop(name: string, ground?: {x:number,y:number,z:number}, yaw=0): THREE.Group {
  const k = new Kit(0, 0, 0, 0);
  let lid: THREE.Group | null = null;
  switch (name) {
    case 'quiet-root':
    case 'root': {
      // An exposed fork follows the sloping bank. All points are authored
      // in metres above the actual ground, including the buried ends.
      const point=(x:number,h:number,z:number,r:number) => {
        const y = ground ? Terrain.heightAt(ground.x+x,ground.z+z)-ground.y : 0;
        return [x*Math.cos(yaw)-z*Math.sin(yaw),y+h,x*Math.sin(yaw)+z*Math.cos(yaw),r];
      };
      const limb=(pts:number[][],material:'bark'|'molten'|'ember'='bark',seg=9,gnarl=.17)=>{
        k.limb(material,pts.map(([x,h,z,r])=>point(x,h,z,r)),{seg,gnarl,steps:(pts.length-1)*4});
      };
      const trunk = [[-2.46,-.24,1.33,.086],[-1.62,.06,1.03,.146],[-1.08,.085,.54,.193],[-.64,.27,.28,.274],[-.18,.51,.16,.34],
        [.23,.46,-.04,.397],[.59,.23,-.41,.343],[.83,.14,-.79,.26],[1.61,.05,-1.04,.185],[2.52,-.22,-1.22,.12]];
      limb(trunk,'bark',14,.21);
      // Bark curls over the two edges of the wound, leaving a torn lip.
      limb([[-1.36,.09,.85,.092],[-.86,.319,.48,.105],[-.28,.61,.422,.135],[.08,.667,.315,.122],[.47,.41,.196,.15],[.94,.104,.18,.137],[1.48,-.16,.48,.055]]);
      limb([[-1.32,-.11,.42,.077],[-.9,.27,.194,.128],[-.45,.59,.015,.13],[-.12,.69,-.16,.158],[.03,.44,-.4,.18],[-.37,.21,-.78,.127],[-.95,-.14,-1.49,.07]]);
      limb([[-.64,.24,.23,.133],[-.83,.135,-.12,.095],[-1.3,.088,-.55,.081],[-1.79,-.14,-.48,.03]]);
      limb([[.39,.46,-.29,.183],[.9,.23,-.22,.143],[1.22,.102,-.13,.12],[1.66,.12,-.45,.098],[2.43,-.13,-.32,.044]]);
      limb([[-.31,.36,.461,.121],[-.48,.22,.74,.103],[-.39,.12,1.22,.062],[-.84,-.09,1.64,.029]]);
      for(let i=0;i<5;i++) {
        const dx=.064*i, h=i*.014, side=i%2?1:-1;
        limb([[.51+dx,.135,-.22,.08],[.7+dx,.096,.13+h,.068],[.85+dx,.04,.42+dx,.049],
          [.69+dx*2,.027,.76+side*dx,.032],[.72+dx*3,-.16,1.36+dx,.01]],'bark',6);
      }
      // The weathered seam and its grey callus remain when the sap recedes.
      const seam=[[-1.05,.249,.485,.01],[-.79,.414,.344,.035],[-.54,.625,.296,.014],[-.42,.685,.242,.047],
        [-.24,.834,.16,.038],[-.102,.845,.184,.061],[.036,.814,.11,.045],[.195,.83,-.035,.036],
        [.32,.792,-.083,.064],[.36,.757,-.176,.013],[.543,.55,-.37,.047],[.71,.448,-.49,.022],[.97,.247,-.88,.013]];
      limb(seam.map(([x,h,z,r])=>[x,h-.047,z-.046,r+.059]),'bark',8);
      if (name==='quiet-root') break;
      limb(seam,'molten',7,.28);
      const split = [[-1.18,.257,.61,.012],[-.82,.455,.423,.042],[-.77,.51,.438,.024],[-.59,.63,.414,.067],
        [-.44,.748,.448,.037],[-.389,.787,.404,.055],[-.24,.814,.391,.034],[-.147,.805,.364,.037],
        [-.089,.798,.309,.023],[.119,.79,.337,.006]];
      limb(split,'molten',7,.46);
      limb(split.map(([x,h,z,r],i)=>[x-.75*r,h+.53*r,z+(i%2?.38:.16)*r,r*.42]),'ember',6,.48);
      limb([[-.445,.735,.409,.024],[-.598,.689,.301,.035],[-.71,.541,.246,.014],[-.887,.4,.184,.004]],'ember',6);
      limb([[-.24,.812,.16,.03],[-.346,.758,.328,.024],[-.238,.667,.442,.034],[-.311,.618,.536,.013],[-.365,.426,.559,.025],[-.427,.4,.597,.005]],'ember',6);
      limb([[.301,.81,-.088,.036],[.133,.76,.095,.025],[.233,.691,.219,.029],[.084,.59,.387,.028],
        [.242,.431,.376,.023],[.17,.315,.334,.025],[.248,.177,.377,.005]],'molten',6,.24);
      break; }
    case 'tracks': for (let i = 0; i < 4; i++) { const x = (i % 2 ? 0.2 : -0.2), z = i * 0.5 - 0.8; k.box('ember', x, 0.03, z, 0.13, 0.02, 0.16, { yaw: 0.2 }); k.box('ember', x - 0.07, 0.03, z - 0.13, 0.05, 0.02, 0.06); k.box('ember', x + 0.07, 0.03, z - 0.13, 0.05, 0.02, 0.06); } break;
    case 'ledger': {
      // a standing desk, the ledger open on its slope, an inkpot with its quill, a candle burnt low
      for (const [x, z] of [[-0.34, -0.2], [0.34, -0.2], [-0.34, 0.2], [0.34, 0.2]]) k.log('old', x, 0, z, x * 0.94, 0.9, z * 0.9, 0.035, { seg: 6 });
      k.box('old', 0, 0.3, 0, 0.7, 0.04, 0.42, { solid: false }); k.box('old', 0, 0.86, 0, 0.78, 0.06, 0.5); k.box('old', 0, 0.96, 0.02, 0.84, 0.04, 0.58, { pitch: 0.26 }); k.box('old', 0, 0.9, 0.3, 0.84, 0.05, 0.03, { solid: false });
      k.box('hide', 0, 0.99, 0.02, 0.52, 0.016, 0.37, { pitch: 0.26, solid: false });
      for (const s of [-1, 1]) { k.box('pale', s * 0.127, 1.008, 0.02, 0.24, 0.026, 0.33, { pitch: 0.26, roll: -s * 0.05, solid: false }); for (let i = 0; i < 6; i++) k.box('black', s * 0.127 + (i % 2) * 0.012, 1.026 - (i - 2.5) * 0.0105, 0.02 + (i - 2.5) * 0.041, 0.17 - (i % 3) * 0.03, 0.003, 0.006, { pitch: 0.26, solid: false }); }
      k.log('black', 0.33, 0.89, -0.13, 0.33, 0.95, -0.13, 0.035, { seg: 8, r2: 0.025 }); k.log('pale', 0.33, 0.94, -0.13, 0.4, 1.24, -0.2, 0.004, { seg: 4, r2: 0.012 });
      k.log('pale', -0.32, 0.89, -0.13, -0.32, 0.99, -0.13, 0.022, { seg: 7 }); k.log('bronze', -0.32, 0.885, -0.13, -0.32, 0.9, -0.13, 0.05, { seg: 8 }); k.box('glow', -0.32, 1.015, -0.13, 0.014, 0.04, 0.014, { solid: false });
      break; }
    case 'strongbox': case 'cache': case 'vault': {
      // an oak chest with a barrel lid, bound in iron: three straps, a lock plate with its hasp, a ring at each end
      const s = name === 'vault' ? 1.5 : 1;
      k.box('old', 0, 0.25 * s, 0, 0.9 * s, 0.5 * s, 0.56 * s);
      for (const x of [-0.33, 0, 0.33]) k.box('rust', x * s, 0.25 * s, 0, 0.07 * s, 0.5 * s, 0.585 * s, { solid: false });
      // The lid is its own piece on a hinge along the back edge (the hobby view swings it open: `lid` by name).
      // A half barrel, hollow underneath; its coordinates are from the hinge. Under it: the dark of the box and
      // what it holds, which nobody sees until it opens.
      { const L = new Kit(0, 0, 0, 0), R = 0.28 * s, NS = 9;
        const q = (x: number, t: number, r: number): number[] => [x * s, Math.sin(t) * r, R + Math.cos(t) * r];
        for (let i = 0; i < NS; i++) {
          const t0 = (i / NS) * Math.PI, t1 = ((i + 1) / NS) * Math.PI;
          L.quad('old', [q(-0.45, t0, R), q(0.45, t0, R), q(0.45, t1, R), q(-0.45, t1, R)], true);
          for (const e of [-1, 1]) L.tri('old', [[e * 0.45 * s, 0, R], q(e * 0.45, t0, R), q(e * 0.45, t1, R)]);
          for (const [x, w] of [[-0.447, 0.016], [-0.33, 0.035], [0, 0.035], [0.33, 0.035], [0.447, 0.016]]) L.quad('rust', [q(x - w, t0, R * 1.04), q(x + w, t0, R * 1.04), q(x + w, t1, R * 1.04), q(x - w, t1, R * 1.04)], true);
        }
        L.box('rust', 0, -0.02 * s, 2 * R + 0.02 * s, 0.05 * s, 0.12 * s, 0.014 * s, { solid: false });   // the hasp hangs from the lid
        lid = L.finish(null, 'lid'); lid.position.set(0, 0.5 * s, -R); }
      k.box('black', 0, 0.5 * s, 0, 0.82 * s, 0.012, 0.48 * s, { solid: false });
      k.stone('bronze', 0, 0.5 * s, 0, 0.66 * s, 0.2 * s, 0.36 * s, 0.7); k.stone('bronze', 0.16 * s, 0.53 * s, 0.03 * s, 0.3 * s, 0.16 * s, 0.24 * s, 2.1);
      for (const [x, y, z] of [[-0.14, 0.6, 0.05], [0.2, 0.61, -0.04], [0.02, 0.6, -0.1], [-0.24, 0.575, -0.06], [0.1, 0.61, 0.08], [0.27, 0.585, 0.07], [-0.05, 0.605, 0.0]]) k.box('glow', x * s, y * s, z * s, 0.022, 0.012, 0.022, { solid: false, yaw: x * 9 });
      for (const e of [-1, 1]) { k.box('rust', e * 0.46 * s, 0.25 * s, 0, 0.02 * s, 0.5 * s, 0.57 * s, { solid: false }); k.log('rust', e * 0.47 * s, 0.36 * s, -0.07 * s, e * 0.5 * s, 0.26 * s, 0, 0.012 * s, { seg: 4 }); k.log('rust', e * 0.47 * s, 0.36 * s, 0.07 * s, e * 0.5 * s, 0.26 * s, 0, 0.012 * s, { seg: 4 }); }
      for (const [x, y] of [[-0.42, 0.04], [0.42, 0.04], [-0.42, 0.46], [0.42, 0.46], [-0.17, 0.04], [0.17, 0.04]]) k.log('rust', x * s, y * s, 0.28 * s, x * s, y * s, 0.298 * s, 0.022 * s, { seg: 6 });
      k.box('rust', 0, 0.4 * s, 0.288 * s, 0.15 * s, 0.17 * s, 0.018 * s, { solid: false }); k.box('ember', 0, 0.39 * s, 0.299 * s, 0.022 * s, 0.045 * s, 0.006, { solid: false });
      break; }
    case 'lock': case 'seal': k.log('stone', 0, 1.4, -0.15, 0, 1.4, 0.15, 1.3, { seg: 16 }); k.log('bronze', 0, 1.4, 0.12, 0, 1.4, 0.2, 0.9, { seg: 16 }); k.log('stone', 0, 1.4, 0.14, 0, 1.4, 0.23, 0.7, { seg: 12 }); k.box(name === 'seal' ? 'moon' : 'ember', 0, 1.4, 0.24, 0.08, 0.7, 0.02); k.box(name === 'seal' ? 'moon' : 'ember', 0, 1.4, 0.24, 0.5, 0.08, 0.02); break;
    case 'valve': k.log('rust', 0, 0, 0, 0, 1.1, 0, 0.09, { seg: 7 }); k.log('rust', 0, 1.1, -0.05, 0, 1.1, 0.05, 0.36, { seg: 12 }); k.log('bronze', 0, 1.1, -0.08, 0, 1.1, 0.1, 0.08, { seg: 7 }); k.box('ember', 0, 0.5, 0.1, 0.1, 0.1, 0.03); break;
    case 'switch': case 'wheel': k.box('rust', 0, 0.12, 0, 0.5, 0.24, 0.7); k.log('rust', 0, 0.2, 0, 0.12, 1.25, -0.35, 0.04, { seg: 6 }); k.log('bronze', 0.12, 1.25, -0.35, 0.14, 1.42, -0.4, 0.07, { seg: 7 }); k.box('ember', 0, 0.26, 0.2, 0.12, 0.03, 0.12); break;
    case 'bellows': k.box('planks', 0, 0.5, 0, 1.3, 0.1, 1.8); k.box('old', 0, 0.85, 0, 1.2, 0.6, 1.6, { pitch: 0.12 }); k.box('planks', 0, 1.2, 0.1, 1.3, 0.1, 1.8, { pitch: 0.24 }); k.log('rust', 0, 0.6, -0.9, 0, 0.6, -1.7, 0.12, { r2: 0.05, seg: 7 }); k.log('dark', -0.5, 0, 0.6, -0.5, 0.5, 0.6, 0.06); k.log('dark', 0.5, 0, 0.6, 0.5, 0.5, 0.6, 0.06); break;
    // a scrying bowl of the well's water on a silver stem (it was a stone tub with a flat white lid, beside the well itself)
    case 'well': k.log('silver', 0, 0, 0, 0, 0.06, 0, 0.42, { seg: 14, r2: 0.34 }); k.log('silver', 0, 0.06, 0, 0, 0.84, 0, 0.13, { seg: 10, r2: 0.07 }); k.log('silver', 0, 0.84, 0, 0, 0.9, 0, 0.07, { seg: 10, r2: 0.16 });
      k.log('bronze', 0, 0.9, 0, 0, 1.02, 0, 0.2, { seg: 20, r2: 0.56 }); k.log('bronze', 0, 1.02, 0, 0, 1.05, 0, 0.56, { seg: 20, r2: 0.58 }); k.log('moonpool', 0, 1.03, 0, 0, 1.056, 0, 0.52, { seg: 20 });
      for (let i = 0; i < 3; i++) { const a = i * 2.094; k.box('moon', Math.sin(a) * 0.57, 1.0, Math.cos(a) * 0.57, 0.05, 0.07, 0.02, { yaw: a, solid: false }); } break;
    case 'stone': {
      // a listening stone: a leaning menhir footed with smaller stones, three moon-lit marks down its face
      k.stone('rock', 0, 0.95, 0, 0.82, 2.1, 0.5, 0.2); k.stone('rock', 0.42, 0.14, 0.16, 0.5, 0.34, 0.4, 1.1); k.stone('rock', -0.4, 0.1, -0.12, 0.42, 0.26, 0.36, 2.3); k.stone('rock', -0.1, 0.08, 0.3, 0.34, 0.2, 0.3, 0.6);
      for (let j = 0; j < 3; j++) {
        // three cut marks: a stem with two rising arms, a chevron, a stem with two falling arms
        const y = 0.72 + j * 0.4, z = 0.258 - j * 0.014, m = (x: number, dy: number, w: number, h: number, roll: number): void => { k.box('moon', x, y + dy, z, w, h, 0.012, { roll, solid: false }); };
        if (j !== 1) { m(0, 0, 0.026, 0.22, 0); for (const d of [-1, 1]) m(d * 0.04, (j ? -1 : 1) * 0.045, 0.024, 0.12, d * (j ? 0.75 : -0.75)); }
        else for (const d of [-1, 1]) m(0, d * 0.045, 0.024, 0.14, d * 0.85);
      }
      break; }
    case 'cradle': for (let i = 0; i < 5; i++) { const a = i * 1.257; k.log('bark', Math.sin(a) * 1.1, 0, Math.cos(a) * 1.1, Math.sin(a + 0.5) * 0.5, 1.5, Math.cos(a + 0.5) * 0.5, 0.11, { r2: 0.04, seg: 6 }); } k.log('ember', 0, 0.9, 0, 0, 1.25, 0, 0.2, { seg: 8, r2: 0.12 }); break;
    case 'sluice': for (const s of [-0.7, 0.7]) k.log('old', s, 0, 0, s, 2.0, 0, 0.08, { seg: 6 }); k.box('old', 0, 2.0, 0, 1.7, 0.12, 0.14); k.box('dark', 0, 0.7, 0, 1.3, 1.1, 0.07); k.log('rust', 0, 1.3, 0, 0, 2.3, 0, 0.03, { seg: 5 }); k.log('rust', 0, 2.3, -0.04, 0, 2.3, 0.04, 0.26, { seg: 10 }); break;
    case 'log': k.log('pale', -0.9, 0.2, 0, 0.9, 0.24, 0.2, 0.2, { seg: 8 }); k.box('ember', 0.2, 0.42, 0.06, 0.22, 0.16, 0.18, { yaw: 0.6 }); break;
    case 'anchor': k.log('logs', 0, 0, 0, 0, 2.6, 0, 0.14, { seg: 7 }); k.box('rust', 0, 2.4, 0.18, 0.12, 0.3, 0.2); k.log('rope', 0, 1.0, 0, 0, 1.3, 0, 0.24, { seg: 9 }); k.box('ember', 0, 2.4, 0.3, 0.05, 0.1, 0.02); break;
    case 'lantern': k.log('rust', 0, 0, 0, 0, 1.3, 0, 0.05, { seg: 6 }); k.box('rust', 0, 1.42, 0, 0.26, 0.04, 0.26); k.box('moon', 0, 1.56, 0, 0.16, 0.24, 0.16); k.box('rust', 0, 1.7, 0, 0.26, 0.04, 0.26); break;
    case 'loom': for (const s of [-0.9, 0.9]) k.log('pale', s, 0, 0, s, 2.2, 0, 0.06, { seg: 6 }); k.box('pale', 0, 2.2, 0, 2.0, 0.1, 0.1); k.box('pale', 0, 0.5, 0, 2.0, 0.1, 0.1); for (let i = 0; i < 9; i++) k.box('moon', -0.7 + i * 0.175, 1.35, 0, 0.012, 1.6, 0.012); break;
    case 'nest': for (let i = 0; i < 16; i++) { const a = i * 0.4; k.log('bark', Math.sin(a) * 0.7, 0.1 + (i % 3) * 0.08, Math.cos(a) * 0.7, Math.sin(a + 0.9) * 0.75, 0.16 + (i % 2) * 0.1, Math.cos(a + 0.9) * 0.75, 0.035, { seg: 5 }); } k.log('pale', -0.1, 0.12, 0, -0.1, 0.34, 0, 0.11, { seg: 7, r2: 0.07 }); k.log('moon', 0.16, 0.12, 0.1, 0.16, 0.3, 0.1, 0.09, { seg: 7, r2: 0.05 }); break;
    case 'tag': k.log('dark', 0, 0, 0, 0, 0.9, 0, 0.04, { seg: 5 }); k.box('bronze', 0, 0.95, 0.03, 0.2, 0.28, 0.02); k.box('ember', 0, 0.95, 0.045, 0.1, 0.03, 0.01); break;
    case 'scroll':
      // a rolled scroll on its rod, tied with a red band, a wax seal on the band
      k.log('pale', -0.17, 1.0, 0, 0.17, 1.0, 0, 0.048, { seg: 10 }); k.log('pale', -0.16, 0.99, 0.03, 0.16, 0.975, 0.075, 0.012, { seg: 5 });
      for (const e of [-1, 1]) { k.log('bronze', e * 0.17, 1.0, 0, e * 0.21, 1.0, 0, 0.018, { seg: 7 }); k.log('bronze', e * 0.21, 1.0, 0, e * 0.235, 1.0, 0, 0.03, { seg: 8, r2: 0.012 }); }
      k.log('dyeR', -0.025, 1.0, 0, 0.025, 1.0, 0, 0.051, { seg: 10 }); k.log('ember', 0, 1.0, 0.048, 0, 1.0, 0.058, 0.02, { seg: 8 }); break;
    case 'rune':
      // a hand-sized stone tablet, worn round, its rune cut deep and still warm
      k.stone('rock', 0, 1.0, 0, 0.3, 0.42, 0.11, 0); k.box('ember', 0, 1.0, 0.052, 0.022, 0.22, 0.012, { solid: false }); k.box('ember', 0.04, 1.055, 0.052, 0.1, 0.02, 0.012, { roll: 0.6, solid: false }); k.box('ember', -0.04, 0.955, 0.052, 0.1, 0.02, 0.012, { roll: 0.6, solid: false }); break;
    case 'leaf':
      // a songleaf: a long silver leaf, cupped along its midrib, a stalk at its base
      for (const s of [-1, 1]) for (let i = 0; i < 5; i++) { const z0 = -0.2 + i * 0.08, z1 = z0 + 0.08, w = (t: number): number => 0.105 * Math.sin(Math.PI * Math.min(1, (t + 0.2) / 0.42)) ** 0.8; k.quad('silk', [[0, 1.0, z0], [0, 1.0, z1], [s * w(z1), 1.0 + 0.035 * w(z1) / 0.105, z1], [s * w(z0), 1.0 + 0.035 * w(z0) / 0.105, z0]], true); }
      k.log('pale', 0, 1.002, -0.27, 0, 1.002, -0.2, 0.006, { seg: 4 }); k.log('moon', 0, 1.003, -0.2, 0, 1.003, 0.2, 0.006, { seg: 4, r2: 0.002 }); for (const s of [-1, 1]) for (let i = 0; i < 4; i++) k.log('moon', 0, 1.004, -0.13 + i * 0.08, s * 0.06, 1.022, -0.08 + i * 0.08, 0.0025, { seg: 3 }); break;
    default: break;
  }
  const g = k.finish(null, 'prop:' + name);
  if (lid) g.add(lid);
  return g;
}

function vehicle(kind: string, deep = false): THREE.Group {
  const k = new Kit(0, 0, 0, 0);
  if (kind === 'cart') {
    k.box('rust', 0, -0.06, 0, 1.3, 0.1, 2.3);
    for (const s of [-1, 1]) { k.box('rust', s * 0.68, 0.36, 0, 0.07, 0.8, 2.3, { roll: -s * 0.1 }); k.box('bronze', s * 0.72, 0.76, 0, 0.1, 0.08, 2.4); for (const z of [-0.75, 0.75]) k.log('plate', s * 0.56, -0.34, z, s * 0.66, -0.34, z, 0.26, { seg: 12 }); }
    k.box('rust', 0, 0.36, 1.15, 1.3, 0.8, 0.07); k.box('rust', 0, 0.3, -1.15, 1.3, 0.7, 0.07); k.box('dark', 0, -0.2, 0, 0.9, 0.16, 2.0);
    k.log('rust', 0, 0.3, -1.2, 0, 1.2, -1.45, 0.035, { seg: 5 }); k.box('rust', 0, 1.22, -1.5, 0.2, 0.05, 0.2); k.box('glow', 0, 1.34, -1.5, 0.13, 0.18, 0.13);
  } else if (kind === 'lift') {
    k.box('planks', 0, -0.08, 0, 3.4, 0.14, 3.4); k.box('dark', 0, -0.22, 0, 3.6, 0.14, 0.3); k.box('dark', 0, -0.22, 1.4, 3.6, 0.14, 0.24); k.box('dark', 0, -0.22, -1.4, 3.6, 0.14, 0.24);
    for (const [x, z] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) { k.log('pale', x, 0, z, x, 2.7, z, 0.07, { seg: 6 }); k.rope(x, 2.7, z, 0, 4.4, 0, 0.05, 0.03);
      // a cut crystal in a bronze collar on each post (amber glass on the dwarven lift), not a bare block of light
      const lm = deep ? 'glow' : 'moon'; k.log('bronze', x, 2.12, z, x, 2.18, z, 0.11, { seg: 6 }); k.log(lm, x, 2.18, z, x, 2.3, z, 0.085, { seg: 6, r2: 0.13 }); k.log(lm, x, 2.3, z, x, 2.46, z, 0.13, { seg: 6, r2: 0.08 }); k.log('bronze', x, 2.46, z, x, 2.5, z, 0.1, { seg: 6 }); }
    k.fence('pale', [[-1.6, 0, 1.6], [-1.6, 0, -1.6], [1.6, 0, -1.6], [1.6, 0, 1.6]], 1.05); k.box('pale', 0, 2.7, -1.6, 3.3, 0.08, 0.1); k.box('pale', 0, 2.7, 1.6, 3.3, 0.08, 0.1); k.box('pale', -1.6, 2.7, 0, 0.1, 0.08, 3.3); k.box('pale', 1.6, 2.7, 0, 0.1, 0.08, 3.3);
    k.rope(0, 4.4, 0, 0, 60, 0, 0, 0.05);
  } else if (kind === 'canoe') {
    canoe(k, 0, -0.3, 0, 0, 4.8);
  } else if (kind === 'zip') {
    k.log('rust', -0.3, 2.05, 0, 0.3, 2.05, 0, 0.025, { seg: 6 }); k.log('rust', 0, 2.05, 0, 0, 2.5, 0, 0.02, { seg: 5 }); k.log('plate', -0.03, 2.56, 0, 0.03, 2.56, 0, 0.09, { seg: 10 });
  }
  return k.finish(null, 'ride:' + kind);
}

const _p = new THREE.Vector3();
interface Npc {
  it: Interactable; kind: NpcLook; look: Look;
  near: Avatar | null; far: Avatar | null; cur: Avatar | null;
  yaw: number; speed: number; stride: number; feet: THREE.Vector3; seen: boolean; stagger: number;
}
/** Fixed footprints at the prop's placed floor and yaw. Collectibles float freely. */
function placeFootprint(physics: Physics, name: string, x: number, y: number, z: number, yaw: number): void {
  const desk = name === 'ledger', stone = name === 'stone';
  if (!desk && !stone && !['strongbox', 'cache', 'vault'].includes(name)) return;
  const scale = name === 'vault' ? 1.5 : 1;
  const hx = (desk ? 0.42 : stone ? 0.36 : 0.45) * scale;
  const hy = (desk ? 0.49 : stone ? 0.98 : 0.38) * scale;
  const hz = (desk ? 0.29 : stone ? 0.23 : 0.28) * scale;
  physics.addBox(x, y + hy, z, hx, hy, hz,
    { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) },
    stone ? 'stone' : 'wood', Layer.Prop);
}

/** Props set in a ring, for looking at them alone (`?props=ledger,strongbox` on the hunter turntable). */
export function propRing(names: string[], r = 1.7, physics?: Physics, origin = new THREE.Vector3()): THREE.Group {
  const g = new THREE.Group();
  g.position.copy(origin);
  names.forEach((name, i) => {
    const o = prop(name), yaw = (i / names.length) * Math.PI * 2;
    o.position.set(Math.sin(yaw) * r, 0, Math.cos(yaw) * r);
    o.rotation.y = yaw;
    g.add(o);
    if (physics) placeFootprint(physics, name, origin.x + o.position.x, origin.y, origin.z + o.position.z, yaw);
  });
  return g;
}

export class Actors {
  readonly group = new THREE.Group();
  private readonly npcs: Npc[] = [];
  private frame = 0;
  private readonly things: { it: Interactable; obj: THREE.Group; float: boolean }[] = [];
  private readonly rides: { it: Interactable; obj: THREE.Group }[] = [];
  private t = 0; private moteT = 0;
  /** lane F hook: an NPC on its rounds (src/game/life/town.ts) gives its facing and pace here */
  walk: ((ref: string) => import('../game/life/stations').WorkPose | null) | null = null;
  /** lane R: the NPC the player is talking with (ref): faces the player and talks with a hand */
  talking: string | null = null;
  restored = false;
  private dryRoot?: THREE.Group;
  private sketch?: THREE.Mesh;
  readonly handoff = new WardenHandoff();
  readonly rescue = new Rescue();
  hunter?: Avatar;
  private readonly fitting = new FitTack();
  private talkK = 0;
  private glance: Npc | null = null;
  private nextGlance = 0;
  private glanceEnd = 0;
  private take = -1;
  private phrase = 0;
  private listening = false;
  private readonly expression = new THREE.Vector4();
  /** Hold the pose in the silences. A player response gets a listening beat
   * even when the line has no recording or the player has muted speech. */
  private readonly gesture = (b: Record<string, THREE.Bone>): void => {
    const k=this.talkK, t=this.phrase, cue=speech.cue;
    const assent=cue==='warden' ? 2.81 : this.listening ? 1.32 : .74;
    const nod=smoothstep(assent-.13,assent+.12,t)-smoothstep(assent+.12,assent+.44,t);
    const offerAt=cue==='warden' ? 3.86 : cue==='fire' ? 2.52 : .44;
    const offer=this.listening || cue==='welcome' ? 0 :
      k*(smoothstep(offerAt-.36,offerAt+.24,t)-smoothstep(offerAt+.98,offerAt+1.68,t));
    b.upperR.rotateX(-.32*offer); b.upperR.rotateZ(.08*offer);
    b.foreR.rotateX(-(1.05+.16*nod)*offer); b.foreR.rotateY(.18*offer);
    b.handR.rotateY(-.86*offer); b.handR.rotateZ(-.15*offer);
    b.chest.rotation.x+=k*(this.listening ? .075 : .03);
    b.chest.rotation.y+=.06*offer;
    b.head.rotation.x+=k*(.1*nod-.035*offer);
    b.head.rotation.z+=k*(this.listening ? -.08 : .032*nod);
  };

  private performLine(a: Avatar, dt: number): void {
    if(this.take!==speech.takeNumber) { this.take=speech.takeNumber; this.phrase=0; }
    const cue=speech.cue, t=this.phrase=speech.elapsed ?? this.phrase+dt;
    this.listening=speech.speaking('You');
    const welcome=cue==='grey'||cue==='welcome'||cue==='blanket'||cue==='market';
    const question=cue==='warden' ? smoothstep(.45,1.58,t)-smoothstep(2,2.52,t) : 0;
    const good=cue==='warden' ? smoothstep(2.63,2.85,t)-smoothstep(3.36,3.8,t) : 0;
    const stress=cue==='amber'||cue==='heartpine'||cue==='wolves'||cue==='willem1-3';
    const mouth=a.person.u.uSpeech.value;
    const round=cue==='warden' ? good : cue==='wolves' ? 1-smoothstep(.15,.42,t) : .24;
    this.expression.set(this.listening ? .46 : stress ? -.57 : .82*question+.15,
      welcome ? .84 : stress ? .44 : .3*good,
      welcome ? .87 : this.listening ? .09 : good*.5-(stress ? .34 : 0),mouth*round);
    a.person.u.uFace.value.lerp(this.expression,1-Math.exp(-dt*12));
  }

  private readonly director: Director;
  private readonly fx: Fx;
  private readonly physics: Physics;
  constructor(director: Director, fx: Fx, physics: Physics,
    ready: (realm: Interactable['realm']) => boolean = () => true) { this.director = director; this.fx = fx; this.physics = physics;
    const cache = new Map<string, THREE.Group>();
    let i = 0;
    for (const it of director.interactables) {
      i++;
      if (it.kind === 'npc' || it.kind === 'vendor') {
        // a person of their trade, built when first seen (src/chars/person.ts NPC_LOOKS)
        const kind = NPC_LOOKS[it.prop] ?? NPC_LOOKS.hunter;
        const look = it.ref === 'warden' ? MAREN : varyLook(kind.look, i * 7 + it.ref.length * 131 + it.ref.charCodeAt(0), it.prop === 'miller' || it.prop.startsWith('elf') || it.prop === 'dwarf_thane');
        if (it.ref === 'tanner') {
          look.garb = 'apron'; look.beard = 0.46; look.hairStyle = 'shag'; look.hair = 0x665142;
          look.tunic = 0x31595c; look.jerkin = 0x7b492a;
        }
        this.npcs.push({ it, kind, look, near: null, far: null, cur: null, yaw: i * 2.4, speed: 0, stride: 0, feet: new THREE.Vector3(), seen: false, stagger: i });
      } else if (it.kind === 'ride') {
        const obj = vehicle(it.prop, it.id.includes('deep')); obj.visible = false; this.group.add(obj); this.rides.push({ it, obj });
      } else if (it.kind !== 'board') {
        let src = cache.get(it.prop); if (!src) { src = it.prop==='roadcart'?vehicle('cart'):prop(it.prop,it.pos,i*1.9); cache.set(it.prop, src); }
        const obj = src.clone(); obj.visible = false; obj.rotation.y = i * 1.9; this.group.add(obj);
        if (it.kind !== 'collectible' && ready(it.realm)) placeFootprint(physics, it.prop, it.pos.x, it.pos.y, it.pos.z, obj.rotation.y);
        this.things.push({ it, obj, float: it.kind === 'collectible' });
      }
    }
  }

  /** The light of the props that glow (the amber root of the first quest): lamps for the world's pool, so the
   *  root lights the bank it lies on and is seen from the road. */
  glows(): { x: number; y: number; z: number; color: number; intensity: number; dist: number; flicker: number }[] {
    return this.things.filter((t) => t.it.prop === 'root').map((t) => ({ x: t.it.pos.x-.48, y: t.it.pos.y+1.19, z: t.it.pos.z+.42, color: 0xff9236, intensity: 22, dist: 12, flicker: 0.4, bare: true }));
  }

  placeRealm(realm: string): void {
    for (const {it,obj} of this.things) {
      if (it.realm === realm && it.kind !== 'collectible')
        placeFootprint(this.physics,it.prop,it.pos.x,it.pos.y,it.pos.z,obj.rotation.y);
    }
  }

  /** The lamps of a realm baked into its props where they stand: a prop is built at the origin and moved,
   *  so it had no lamp light and drew black in the mines and indoors. (Collectibles bob, and glow.) */
  bakeRealm(realm: string, lamps: Parameters<typeof bakePlaced>[1]): void {
    for (const { it, obj, float } of this.things) {
      if (it.realm !== realm || float) continue;
      obj.position.set(it.pos.x, it.pos.y, it.pos.z); bakePlaced(obj, lamps);
    }
  }

  private body(n: Npc, near: boolean): Avatar {
    let a = near ? n.near : n.far;
      if (!a) {
        a = new Avatar({ phone: !near, look: n.look, cloak: n.kind.cloak, scale: n.kind.scale,
          ground:n.it.ref==='tanner' ? this.rescue.ground : undefined });
        if (n.look.warden) a.setCarry([], null, [], true);
        a.group.name = 'npc:' + n.it.ref + (near ? ':near' : ':far');
        if (!near) a.group.traverse((o) => { o.castShadow = false; });
        a.group.visible = false; this.group.add(a.group); if (near) n.near = a; else n.far = a;
      }
    return a;
  }

  warm(feet: THREE.Vector3, realm: string): void {
    for (const n of this.npcs) {
      if (n.it.realm !== realm) continue;
      const p = n.it.pos, d = Math.hypot(p.x-feet.x,p.y-feet.y,p.z-feet.z);
      if (d < 100) this.body(n,false);
      if (d < NPC_NEAR + 8) this.body(n,true);
    }
  }

  update(dt: number, cam: THREE.Vector3, player: { x: number; y: number; z: number }): void {
    this.t += dt; this.moteT -= dt;
    this.talkK += ((this.talking ? 1 : 0) - this.talkK) * Math.min(1, dt * 3); const mote = this.moteT <= 0; if (mote) this.moteT = 0.22;
    const realm = this.director.area.realm;
    const desk = ANCHORS['sketch:warden'];
    if (this.restored && desk && !this.sketch && Math.hypot(player.x - desk.x, player.z - desk.z) < 50) {
      this.sketch = trackSketch(desk);
      this.group.add(this.sketch);
    }
    if (this.sketch) this.sketch.visible = this.restored;
    this.frame++;
    if (this.t >= this.nextGlance) {
      let nearest: Npc | null = null, best = 9;
      for (const n of this.npcs) {
        if (n.it.realm !== realm || n.speed > 0.25 || this.talking === n.it.ref) continue;
        const p = n.it.pos, d = (p.x-player.x)**2+(p.y-player.y)**2+(p.z-player.z)**2;
        if (d < best) { best = d; nearest = n; }
      }
      this.glance = nearest;
      this.glanceEnd = this.t + 1.1;
      this.nextGlance = this.t + (nearest ? 2.2 + (nearest.stagger%5)*0.18 : 0.24);
    }
    for (const n of this.npcs) {
      const tanner=n.it.ref==='tanner';
      if(tanner) {
        this.rescue.towardCamp(dt,n.it.pos,player);
        n.it.active=!this.rescue.active;
      }
      const onTrail=tanner && this.rescue.active;
      const p = onTrail ? this.rescue.pos : n.it.pos;
      const d2 = (p.x - cam.x) ** 2 + (p.y - cam.y) ** 2 + (p.z - cam.z) ** 2;
      const vis = n.it.realm === realm && d2 < 90 * 90;
      if (!vis) { if (n.cur) { n.cur.group.visible = false; n.cur = null; } n.seen = false; continue; }
      // the full person close by, the phone level beyond (with a band between, so it does not flicker)
      const near = d2 < (n.cur && n.cur === n.near ? (NPC_NEAR + 3) ** 2 : NPC_NEAR ** 2);
      const a = this.body(n,near);
      if (n.cur !== a) { if (n.cur) n.cur.group.visible = false; a.group.visible = true; n.cur = a; n.seen = false; }
      // far ones move at a quarter of the frames
      const slow = d2 > 45 * 45, step = slow ? 4 : 1;
      if (slow && n.seen && (this.frame + n.stagger) % 4 !== 0) continue;
      if(onTrail) {
        this.rescue.perform(a,n.seen?dt*step:.016,player);
        n.seen=true;
        continue;
      }
      const dx = player.x - p.x, dz = player.z - p.z, pd2 = dx * dx + dz * dz;
      const w = this.walk ? this.walk(n.it.ref) : null; // lane F hook: rounds set facing and gait
      n.speed = w ? w.speed : 0;
      const talk = this.talking === n.it.ref;
      if (talk) { const want = Math.atan2(dx, dz); n.yaw = speakerTurn(n.yaw,want,dt); n.speed = 0; }
      else if (w) { const dy = wrapAngle(w.yaw - n.yaw); n.yaw += dy * Math.min(1, dt * step * 5); n.stride += w.speed * dt * step * 1.7; }
      n.feet.set(p.x, p.y, p.z);
      const moving = n.speed > 0.25, look = talk || (n === this.glance && this.t < this.glanceEnd && pd2 < 9) ? Math.atan2(dx, dz) : n.yaw;
      const P: AvatarPose = { speed: n.speed, moveYaw: n.yaw + Math.PI, grounded: true, crouch: false, swimming: false, vy: 0, stride: n.stride };
      if (!moving) P.face = n.yaw + Math.PI;
      const jaw = a.person.u.uSpeech;
      jaw.value += ((talk ? speech.mouth(NPC_SHORT[n.it.ref]) : 0) - jaw.value) * (1 - Math.exp(-dt * 24));
      if (jaw.value < 0.001) jaw.value = 0;
      const watching=talk || look!==n.yaw;
      const eye=a.person.skel.at('eyeL').y*a.person.root.scale.y;
      const pitch=watching ? Math.atan2(player.y+1.635-p.y-eye,Math.sqrt(pd2)) : 0;
      a.pitch+=(pitch-a.pitch)*(1-Math.exp(-dt*7));
      if (talk) { this.performLine(a,dt); P.post = this.gesture; }
      else a.person.u.uFace.value.multiplyScalar(Math.exp(-dt*10));
      if (!talk && w && (w.serving || w.pose==='work' || w.pose==='talk' || w.activity==='carry' && moving)) {
        P.post = b => {
          const beat=Math.sin(w.phase*2.5);
          switch(w.activity) {
            case 'carry': b.upperL.rotateX(-.55);b.upperR.rotateX(-.55);b.foreL.rotateX(-1);b.foreR.rotateX(-1);break;
            case 'bench': b.chest.rotateX(.17);b.upperR.rotateX(-.65);b.foreR.rotateX(-.75+.32*beat);break;
            case 'fire': b.chest.rotateX(.22);b.upperL.rotateX(-.64);b.upperR.rotateX(-.68+.14*beat);break;
            case 'sweep': b.chest.rotateY(.24*beat);b.upperR.rotateX(-.63);b.foreL.rotateX(-.8);break;
            case 'sit': b.hips.position.y-=.23;b.thighL.rotateX(-.85);b.thighR.rotateX(-.85);b.shinL.rotateX(1.12);b.shinR.rotateX(1.12);break;
            case 'lean': b.chest.rotateZ(.14);b.foreL.rotateX(-.8);break;
            case 'talk': b.foreR.rotateX(-.61+.2*beat);b.head.rotateX(.07*beat);break;
          }
        };
      }
      if (n.look.warden) {
        this.handoff.pose(a, P, dt, talk, speech.cue, speech.elapsed);
        this.handoff.approach(n.feet, this.hunter, P, dt);
      }
      if (tanner && w?.pose==='tack') {
        a.pitch = this.fitting.fit(dt,P,n.yaw-w.yaw,talk);
      }
      a.update(n.seen ? dt * step : 0.016, n.feet, look + Math.PI, P, false);
      if (n.look.warden) {
        this.handoff.lightFace(a);
        this.handoff.receive(this.hunter);
      }
      n.seen = true;
    }
    if(this.dryRoot) this.dryRoot.visible=false;
    for (const th of this.things) {
      const it = th.it, p = it.pos; const d2 = (p.x - cam.x) ** 2 + (p.y - cam.y) ** 2 + (p.z - cam.z) ** 2;
      const event = it.ref==='road_cart'?'hp_road_cart':it.ref==='mill_shutters'?'hp_mill_shutters':null;
      const vis = (!event || this.director.happeningId===event) && it.realm === realm && d2 < 80 * 80 && !(th.float && it.spent); th.obj.visible = vis; if (!vis) continue;
      th.obj.position.set(p.x, p.y - (it.ref==='mill_shutters' && it.spent ? .65 : 0) + (th.float ? Math.sin(this.t * 1.8 + p.x) * 0.12 : 0), p.z);
      if (it.prop==='root') {
        if(this.restored && !this.dryRoot) {
          this.dryRoot=prop('quiet-root',it.pos,th.obj.rotation.y);
          this.dryRoot.rotation.copy(th.obj.rotation);
          this.dryRoot.position.copy(th.obj.position);
          this.group.add(this.dryRoot);
        }
        if(this.dryRoot) this.dryRoot.visible=this.restored;
        th.obj.visible=!this.restored;
      }
      if (th.float) th.obj.rotation.y += dt * 1.2;
      if (mote && it.active && !it.spent && d2 < 45 * 45) this.fx.glow(_p.set(p.x + (Math.random() - 0.5) * 0.7, p.y + 0.3 + Math.random() * 0.8, p.z + (Math.random() - 0.5) * 0.7), 0.16, 0.02, 1.5, th.float ? [0.7, 1.6, 2.2] : [2.4, 1.5, 0.45], 0.7);
    }
    const ride = this.director.ride;
    for (const r of this.rides) {
      const it = r.it, p = it.pos;
      if (ride && ride.id === it.ref) { r.obj.visible = true; r.obj.position.set(ride.pos.x, ride.pos.y, ride.pos.z); r.obj.rotation.set(ride.kind === 'lift' ? 0 : ride.pitch, ride.kind === 'lift' ? 0 : ride.yaw, 0, 'YXZ'); continue; }
      const d2 = (p.x - cam.x) ** 2 + (p.y - cam.y) ** 2 + (p.z - cam.z) ** 2;
      let vis = it.realm === realm && d2 < 120 * 120 && it.prop !== 'zip';
      if (vis && ride && (ride.pos.x - p.x) ** 2 + (ride.pos.y - p.y) ** 2 + (ride.pos.z - p.z) ** 2 < 100) vis = false;
      r.obj.visible = vis; if (vis) { r.obj.position.set(p.x, p.y, p.z); if (mote && it.active && d2 < 45 * 45) this.fx.glow(_p.set(p.x + (Math.random() - 0.5), p.y + 0.4 + Math.random(), p.z + (Math.random() - 0.5)), 0.16, 0.02, 1.5, [2.4, 1.5, 0.45], 0.7); }
    }
  }
}
