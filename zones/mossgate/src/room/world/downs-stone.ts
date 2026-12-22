// The Tumbledown's builders split the same thin-bedded sandstone that
// surrounds the Nine Wicks. A broken arris follows the grain across the cap.
import * as THREE from 'three';
import type { Geo } from '../art/geo.ts';

function splitFlag(chip: number): THREE.BufferGeometry {
  const rim = [[-.50, -.35], [-.34 + chip, -.50], [.50, -.46],
    [.48, .26 - chip], [.32, .50], [-.49, .45]];
  const pos: number[] = [], faces: number[] = [];
  for (const [i, [x, z]] of rim.entries()) {
    const nick = i === 1 || i === 4;
    pos.push(x * .98, 0, z * .98, x, nick ? .72 : .90, z,
      x * (nick ? .84 : .96) + .012, 1 - .06 * (x + .5), z * (nick ? .80 : .94));
    const a = 3 * i, b = 3 * ((i + 1) % rim.length);
    faces.push(a, a+1, b, b, a+1, b+1, a+1, a+2, b+1, b+1, a+2, b+2);
    if (i > 0 && i + 1 < rim.length) faces.push(0, a, b, 2, b+2, a+2);
  }
  const indexed = new THREE.BufferGeometry();
  indexed.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  indexed.setIndex(faces);
  const flag = indexed.toNonIndexed();
  flag.computeVertexNormals();
  indexed.dispose();
  return flag;
}

const flags = [splitFlag(-.085), splitFlag(.06), splitFlag(.13)];

export function downsFlag(stone: Geo, x: number, y: number, z: number, width: number, height: number,
  depth: number, shade: number, light: number, yaw: number, seed: number): void {
  stone.push().move(x, y, z).rot(0, yaw + (seed % 2) * Math.PI, 0).scale(width, height, depth);
  stone.add(flags[seed % flags.length], { color: shade, colorTop: light, plain: true });
  stone.pop();
}
