// Stone in the narrow clefts between the cliffs, where people couldn't get out again on foot. The room only draws those cliffs; here they are solid. The clefts look
// as they did: the stone isn't drawn, it only holds people. It is a smooth floor that one walks out over, and under a leaning rock it goes up to the rock.
// lids.json comes from tools/clefts/ramps.mjs, which looks only at the places where somebody was held.
import { BufferAttribute, BufferGeometry, Mesh, MeshBasicMaterial } from 'three';
import { solid, type Zone } from '@engine2/sdk';
import list from './lids.json' with { type: 'json' };

/** Lays it, and says how many flat pieces it has. A piece is x0, z0, x1, z1, and its height at (x0, z0), (x1, z0), (x0, z1), (x1, z1). */
export function lids(zone: Zone): number {
  let pieces = 0;
  for (const [name, stones] of Object.entries(list as Record<string, number[][]>)) {
    const pos: number[] = [], index: number[] = [];
    for (const [x0, z0, x1, z1, a, b, c, d] of stones) { const o = pos.length / 3; pieces++; pos.push(x0, a, z0, x1, b, z0, x0, c, z1, x1, d, z1); index.push(o, o + 3, o + 1, o, o + 2, o + 3); }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setIndex(index);
    const stone = solid(new Mesh(g, new MeshBasicMaterial({ name: 'unseen' })), { surface: 'stone', always: true }); stone.name = `lid ${name}`; stone.visible = false; zone.scene.add(stone);
  }
  return pieces;
}
