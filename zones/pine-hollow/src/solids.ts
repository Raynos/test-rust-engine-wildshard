// What the room gives its physics, as unseen solid shapes: walk surfaces, walls and posts that are simpler than what is drawn.
import { BufferAttribute, BufferGeometry, Group, Mesh } from 'three';
import { solid } from '@engine2/sdk';
import type { Solid } from './cuts/solids.ts';

export function solidsOf(list: readonly Solid[], name: string, surfaces: (s: Solid) => string = (s) => (typeof s.tag === 'string' ? s.tag : 'stone')): Group {
  const group = new Group(); group.name = name;
  for (const [surface, some] of Map.groupBy(list.filter((s) => s.on && !s.moves), surfaces)) {
    const v = new Float32Array(some.reduce((n, s) => n + s.verts.length, 0)), idx: number[] = []; let at = 0;
    for (const s of some) { v.set(s.verts, at); for (const i of s.index) idx.push(at / 3 + i); at += s.verts.length; }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(v, 3)); g.setIndex(idx); g.computeVertexNormals();
    const one = solid(new Mesh(g), { surface }); one.name = g.name = `${name} ${surface}`; one.visible = false; group.add(one);
  }
  return group;
}
