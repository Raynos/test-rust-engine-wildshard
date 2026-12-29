import type { Material } from 'three';
import { Geo } from '../gfx/geo.ts';
import { T } from '../gfx/textures.ts';

export const CLOCK_CENTRE = { x: -72.5, height: 17.90, depth: 3.30 } as const;
const STOPPED = 4 * 60 + 12;

/** One draw for the four dials. The two local outlines rotate about the
 * arbor, so the time reads clockwise even looking back from the west. */
export function clockHands(material: Material) {
  const g = new Geo();
  const pointers: { start: number; end: number; minute: boolean; c: number; s: number }[] = [];
  for (let side = 0; side < 4; side++) {
    const theta = side * Math.PI / 2;
    for (const minute of [false, true]) {
      const start = g.vertexCount;
      const ink = { color: 0x17242d, layer: T.FLAT, col: false, grad: 1, jit: 0 };
      const length = minute ? 1.41 : .99, z = CLOCK_CENTRE.depth + (minute ? .502 : .424);
      const w = minute ? .061 : .097;
      g.extrude([
        [-w,-.28], [w,-.28], [w * .58, .23], [w * .78,length - .32],
        [w * 1.47, length - .25], [0,length], [-w * 1.47, length - .25],
        [-w * .78,length - .32], [-w * .58,.23],
      ],.048,{...ink,at:[0,0,z]});
      if (!minute) g.box(.035,.39,.016,{ ...ink, color:0xcda151, at:[0,.5,z + .024] });
      pointers.push({ start, end: g.vertexCount, minute, c: Math.cos(theta), s: Math.sin(theta) });
    }
  }
  const mesh = g.mesh(material, false);
  mesh.name = 'Brasswick clock hands';
  mesh.position.set(CLOCK_CENTRE.x, CLOCK_CENTRE.height, 0);
  const geo = mesh.geometry, pos = geo.getAttribute('position'), nor = geo.getAttribute('normal');
  const box = geo.boundingBox!, sphere = geo.boundingSphere!;
  box.min.set(-4,-1.5,-4); box.max.set(4,1.5,4);
  sphere.center.set(0,0,0); sphere.radius = 4.2;
  let shown = -1;
  function setTime(hour: number, powered: boolean) {
    const minutes = powered ? Math.floor(hour * 480) / 8 % 720 : STOPPED;
    if (minutes === shown) return;
    shown = minutes;
    for (const { start, end, minute, c, s } of pointers) {
      const a = minutes * Math.PI / (minute ? 30 : 360);
      const cos = Math.cos(a), sin = Math.sin(a);
      for (let i = start; i < end; i++) {
        const j = i * 3, p = g.pos, n = g.nor;
        const x = p[j] * cos + p[j + 1] * sin, nx = n[j] * cos + n[j + 1] * sin;
        pos.setXYZ(i, x * c + p[j + 2] * s, p[j + 1] * cos - p[j] * sin, p[j + 2] * c - x * s);
        nor.setXYZ(i, nx * c + n[j + 2] * s, n[j + 1] * cos - n[j] * sin, n[j + 2] * c - nx * s);
      }
    }
    pos.needsUpdate = nor.needsUpdate = true;
  }
  return { mesh, setTime };
}
