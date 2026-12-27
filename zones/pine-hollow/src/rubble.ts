// Rubble that has slid in behind the cliff at the pond. The cliff is a shell that leans on the hill, and whoever fell in between didn't get
// out again on foot. The stone reaches from the hill to the shell, so high that one steps out over the rim.
import { BufferAttribute, BufferGeometry, Mesh, type Material } from 'three';
import { solid } from '@engine2/sdk';

/** Across the cleft, one line after another: x, then where the line begins and ends in z, and how high it lies. */
type Line = [x: number, from: number, to: number, y: number];
const HEAPS: Record<string, Line[]> = {
  // Open to the sky, 7 m long. Its east end is so steep that one slides out.
  'rubble behind the cliff': [
    [-74, 134.2, 137.5, 4.75], [-73, 134.4, 137.6, 4.95], [-72, 134.9, 137.9, 4.95], [-71, 135.2, 138.6, 4.85], [-70, 136.1, 139.1, 4.75], [-69, 136.6, 139.1, 4.4], [-68.3, 137, 139.1, 2.9], [-67.4, 137.6, 139.2, 0.7],
  ],
  // The hole beside it, which one drops into from the ledge at its west end.
  'rubble in the hole': [[-78.6, 135, 136.6, 1.3], [-77.5, 135, 137.3, 1.3], [-76.5, 135, 137.6, 1.3], [-75, 135.4, 137.7, 1.25], [-73.6, 135.8, 137.7, 1.2]],
};
const STEP = 0.5, ACROSS = 8;
/** Lumps as large as a head and as a barrel. Steep ones would be steps that nobody gets up. */
const lump = (x: number, z: number): number => 0.17 * Math.sin(2.3 * x + 1.1 * z) * Math.sin(2.9 * z - 0.7 * x) + 0.09 * Math.sin(5.3 * x - 1.7 * z) * Math.sin(4.7 * z + 2.1 * x);

export function rubble(material: Material): Mesh[] {
  return Object.entries(HEAPS).map(([name, ends]) => {
    const lines = ends.slice(1).flatMap((b, i) => {
      const a = ends[i]!, n = Math.ceil((b[0] - a[0]) / STEP);
      return Array.from({ length: n }, (_, k) => a.map((v, j) => v + (b[j]! - v) * k / n) as Line);
    }).concat([ends.at(-1)!]);
    const pos: number[] = [], index: number[] = [];
    lines.forEach(([x, from, to, y], i) => {
      for (let k = 0; k < ACROSS; k++) {
        const z = from + (to - from) * k / (ACROSS - 1);
        // It falls off towards the shell, or its edge would look out of the cliff's face.
        pos.push(x, y + lump(x, z) - (k === ACROSS - 1 ? 0.35 : 0), z);
        // Seen from above they go round against the clock.
        if (i && k) { const n = i * ACROSS + k; index.push(n - ACROSS - 1, n - ACROSS, n, n - ACROSS - 1, n, n - 1); }
      }
    });
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setIndex(index); g.computeVertexNormals();
    const stone = solid(new Mesh(g, material), { surface: 'stone' }); stone.name = name; return stone;
  });
}
