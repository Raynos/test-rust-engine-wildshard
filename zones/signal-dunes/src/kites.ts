// The saltcutters' six great kites. The room works out every point of them each frame; here each is one stiff shape that swings on
// its peg as the room's does (its turn, its climb and its roll about the line), and its tails ripple in the shader.
import { BufferAttribute, BufferGeometry, Mesh, Object3D, Quaternion, Vector3 } from 'three';
import type { Zone } from '@engine2/sdk';
import { kiteMaterial } from '../shaders/kite.ts';
import { SALT_KITES, saltCloth, SaltKite } from './room/world/dressing/saltKites.ts';

const LOOP = 60, UP = new Vector3(0, 1, 0), turn = (times: number, t: number, start: number): number => Math.sin(2 * Math.PI * times * t + start) - Math.sin(start);
/** Points of the sheet, then two tails of 21 rows by 5: the order the room sews them in. */
const SHEET = 15 * 36, TAIL = 21 * 5;

export function kites(zone: Zone, floor: (x: number, z: number) => number): void {
  const cloth = saltCloth(), skin = kiteMaterial(cloth.map!); cloth.map!.flipY = false;
  SALT_KITES.forEach(([, , , , size], id) => {
    const made = new SaltKite(id, cloth, floor), from = made.mesh.geometry as BufferGeometry, n = from.getAttribute('position').count, g = new BufferGeometry(), C = from.getAttribute('color');
    for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, new BufferAttribute(Float32Array.from(from.getAttribute(k).array), from.getAttribute(k).itemSize));
    g.setAttribute('color', new BufferAttribute(Float32Array.from({ length: n * 4 }, (_, i) => (i % 4 === 3 ? 1 : C.getComponent(i >> 2, i % 4))), 4)); g.setIndex([...from.index!.array]);
    const tail = new Float32Array(n * 4); for (let i = 0; i < 2 * TAIL; i++) { const right = i < TAIL; tail.set([Math.floor((i % TAIL) / 5) / 20, right ? 1 : -1, (right ? 11.5 : 8.8) * size, (id * 3.6) % (2 * Math.PI)], (SHEET + i) * 4); }
    g.setAttribute('aTail', new BufferAttribute(tail, 4));
    const mesh = new Mesh(g, skin), line = made.bridle.clone().normalize(), across = new Vector3().crossVectors(line, UP).normalize(), start = id * 2.43, q = new Quaternion(), a = new Quaternion(); mesh.name = 'salt kite'; mesh.position.copy(made.mesh.position);
    zone.add(mesh);
    zone.mover(`salt kite ${id + 1}`, mesh, { seconds: LOOP, samples: 180, pose: (t: number, o: Object3D) => {
      q.setFromAxisAngle(UP, -(0.116 * turn(5, t, start * 0.67) + 0.042 * turn(12, t, start * 1.72)));
      q.multiply(a.setFromAxisAngle(across, 0.061 * turn(6, t, start * 0.87 + Math.PI / 2))).multiply(a.setFromAxisAngle(line, 0.23 * turn(7, t, start) + 0.07 * turn(19, t, start))); o.quaternion.copy(q);
    } });
  });
}
