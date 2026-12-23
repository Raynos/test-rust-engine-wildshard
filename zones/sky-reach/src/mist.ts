// The islands float over nothing, so from a neighbour's land one saw between them, under the far side's edge, and out into empty sky.
// In the travel version a wall of mist closes the zone's square below the roads, down to the sea of cloud. It has the colour the zone's own sky
// has there, so from the islands it is hardly to be told from it. The sea itself stays open: it is seen only from above, where that sky shows it.
import { BufferAttribute, BufferGeometry, Group, Mesh, type Material } from 'three';
import { throwsShade } from '@engine2/sdk';

/**
 * Two metres outside the square, in metres from its middle. The ring road's own cliffs stand on the line at 250 m and stay to be seen from the
 * islands; the mist only shows where they have a gap (under a gate, and beside it where land meets the road) or end.
 */
const AT = 252;
/** From just under the road's land to the sea of cloud. Under a gate, where that land is level, it starts where the sill ends. */
const TOP = -12, GATE = 8.5, UNDER_GATE = -3.9, FOOT = -238, ROWS = 6;

export function mistWalls(material: Material): Group {
  const out = new Group(), along = [-AT, -190, -130, -70, -GATE, GATE, 70, 130, 190, AT]; out.name = 'mist';
  for (const [axis, sign] of [['x', -1], ['x', 1], ['z', -1], ['z', 1]] as const) {
    const pos: number[] = [], nor: number[] = [], index: number[] = [];
    const wall = (from: number, to: number, top: number): void => {
      const first = pos.length / 3;
      for (let r = 0; r <= ROWS; r++) for (const a of [from, to]) { const y = top + (FOOT - top) * r / ROWS; pos.push(axis === 'x' ? sign * AT : a, y, axis === 'x' ? a : sign * AT); nor.push(axis === 'x' ? -sign : 0, 0, axis === 'z' ? -sign : 0); }
      for (let r = 0; r < ROWS; r++) { const i = first + r * 2, turned = (axis === 'x') !== (sign > 0); index.push(...(turned ? [i, i + 1, i + 2, i + 1, i + 3, i + 2] : [i, i + 2, i + 1, i + 1, i + 2, i + 3])); }
    };
    along.slice(1).forEach((to, k) => wall(along[k], to, to === GATE ? UNDER_GATE : TOP));
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3)); g.setAttribute('normal', new BufferAttribute(Float32Array.from(nor), 3)); g.setIndex(index);
    const mesh = throwsShade(new Mesh(g, material), false); mesh.name = 'mist wall'; out.add(mesh);
  }
  return out;
}

/** The same mist where the sea of cloud lies. Only for a material that shows it to eyes outside the zone: from the islands the living sea must stay to be seen. */
export function mistFloor(material: Material): Mesh {
  const N = 8, pos: number[] = [], nor: number[] = [], index: number[] = [];
  for (let i = 0; i <= N; i++) for (let k = 0; k <= N; k++) { pos.push(-AT + 2 * AT * i / N, FOOT, -AT + 2 * AT * k / N); nor.push(0, 1, 0); }
  for (let i = 0; i < N; i++) for (let k = 0; k < N; k++) { const a = i * (N + 1) + k, c = a + N + 1; index.push(a, a + 1, c, a + 1, c + 1, c); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3)); g.setAttribute('normal', new BufferAttribute(Float32Array.from(nor), 3)); g.setIndex(index);
  const mesh = throwsShade(new Mesh(g, material), false); mesh.name = 'mist floor'; return mesh;
}
