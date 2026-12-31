import * as THREE from 'three';
import { G } from '../../core/g.ts';
import type { Step } from '../../../cuts/types.ts';
import { Batch, latheGeo, M, makePropMaterial, S, sheetGeo } from './kit.ts';

const places = ['kite_egg_skull', 'kite_egg_ribs', 'kite_egg_hull', 'kite_egg_den'];
const shells = [0x387e85, 0x5986a2, 0x4f9390, 0x3e6d88];
const profile: [number, number][] = [
  [0,-.186], [.077,-.16], [.121,-.11], [.141,-.046], [.139,.012],
  [.12,.086], [.086,.149], [.046,.183], [0,.195],
];

/** The same four marked shells travel from the individual sites to the Roost. */
function shell(batch: Batch, index: number, at: THREE.Matrix4) {
  const body = latheGeo(profile, 16);
  batch.add(body, at, { color: shells[index], color2: 0x9dd4d4, surf: S.BONE, ground: null });
  body.dispose();
  const fleck = new THREE.IcosahedronGeometry(1, 0);
  for (let i = 0; i < 19; i++) {
    const a = i * 2.4 + index * .64, row = 2 + (i * 7 + index) % 6;
    const [r, h] = profile[row];
    const s = .004 + .007 * (.5 + .5 * Math.sin(i * 4.18 + index));
    const m = M(r * Math.sin(a), h, r * Math.cos(a), a, -.19 * (row - 3), a, [s, s * 1.48, s * .47]);
    batch.add(fleck, m.premultiply(at), { color: i % 5 ? 0x395965 : 0xebe3bb, surf:S.BONE, ground:null });
  }
  fleck.dispose();
}

export function lineNest(b: Batch) {
  const bed = latheGeo([[0,-.08],[.34,-.064],[.56,.05],[.60,.14],[.55,.206],[.46,.1],[.34,.06],[0,.053]], 21);
  b.add(bed, null, { color:0x432e24, color2:0x85613f, surf:S.WOOD, ground:null });
  bed.dispose();
  for (let i = 0; i < 58; i++) {
    const a = i * 2.399, r = .54 + .09 * Math.sin(3.2 * i);
    const h = .118 + .094 * Math.sin(i * 7.71);
    b.beam(Math.cos(a) * r, h, Math.sin(a) * r, Math.cos(a + 1.22) * .65, h + .062, Math.sin(a + 1.22) * .66,
      .013 + (i % 4) * .003, { color:i % 3 ? 0x846242 : 0xbd985d, color2:0xd4b176,
        surf:S.WOOD, round:true, t2:.006, ground:null });
  }
  for (const [i,[x,z]] of [[.186,.165],[-.171,.197],[.154,-.193],[-.205,-.158]].entries()) {
    shell(b, i, M(x,.245 + .012 * Math.sin(i),z,i * .6,z,-x));
  }
}

export function looseEgg(id: string, x: number, y: number, z: number) {
  const index = places.indexOf(id);
  if (index < 0) throw new Error('Unknown egg ' + id);
  const b = new Batch(281 + index);
  shell(b, index, M(x, y + .29, z, index * .6, .11, -.19));
  const mesh = b.build(makePropMaterial(), id);
  return () => {
    const q = G.quests;
    const step: Step | undefined = q?.currentStep?.('side_kite_eggs');
    const at = step?.objectives.findIndex((o: { type: string; id?: string }) => o.type === 'interact' && o.id === id) ?? -1;
    mesh.visible = !q?.isDone?.('side_kite_eggs') && step?.id !== 'return' &&
      !(at >= 0 && q?.objectiveDone('side_kite_eggs', at));
    return mesh;
  };
}

/** The cutout belongs to the Banner. Its last frayed strip stays on the pole. */
export function hollowStandard(x:number,y:number,z:number,yaw:number) {
  const b = new Batch(223);
  const V = (u:number, v:number) => new THREE.Vector3(.06 + u * 1.58, 6.86 - v * 3.4, .26 * v * Math.cos(u * 4));
  b.frame(x,y,z,yaw,() => {
    for (const [u,v,r,s] of [[0,0,1,.28],[0,.28,.27,.64],[.73,.28,1,.64],[0,.64,1,1]]) {
      const piece = sheetGeo(V(u,v),V(r,v),V(r,s),V(u,s),6,6,{sag:0,scallop:s === 1 ? .13 : 0});
      b.add(piece,null,{color:0x681911,color2:0xb6371e, surf:S.CLOTH, double:true, ground:null,
        sway:(_x,h) => .71 * Math.max(0,(6.86 - h) / 3.4)});
      piece.dispose();
    }
  });
  const mesh = b.build(makePropMaterial(), 'kestrel_banner');
  return () => {
    mesh.visible = !G.story?.has('banner_burned') && !G.quests?.isDone?.('side_hole_in_flag');
    return mesh;
  };
}
