// Not part of the world: the village with roads round it, bent as the cook should bend them, to look at and to lay beside the film.
// The neighbours are plain land: rolling to the north, a 60 m cliff to the east, a drop to the south, high ground to the west.
import { Color, Group, InstancedMesh, Mesh, MeshStandardMaterial } from 'three';
import { defineZone } from '@engine2/sdk';
import village from '../../village/zone.ts';
import { height } from '../../village/parts/land.ts';
import { bendCliff, bendRound, bendStrip, cornerOf, needsCliff, readEdge, SIDE, PITCH, type Beside, type Edge } from '../bend.ts';
import { cliff, fit, round, strip } from '../parts/pieces.ts';

const wave = (x: number, z: number): number => 3 * Math.sin(x * 0.021 + 1) * Math.cos(z * 0.017) + 1.5 * Math.sin(x * 0.05 + z * 0.04);
type Land = (x: number, z: number) => number | null;
/** Squares by their place in the grid. Heights are asked in the square's own metres. */
const LANDS: Record<string, { ground: Land; colour: string }> = {
  '0,0': { ground: height, colour: '#6f8032' }, '0,-1': { ground: wave, colour: '#7f8a40' }, '1,0': { ground: (x, z) => 60 + wave(x, z), colour: '#8a6a44' }, '0,1': { ground: () => null, colour: '#6c6860' }, '-1,0': { ground: (x, z) => 10 + wave(x, z), colour: '#4a4a22' },
};
const landAt = (i: number, j: number) => LANDS[`${i},${j}`] ?? { ground: wave, colour: '#7f8a40' };
type Side = 'north' | 'east' | 'south' | 'west';
const edgeOf = (i: number, j: number, side: Side): Edge => readEdge(landAt(i, j).ground, side);
/** The height four squares share. (i, j) is the square north-west of the roundabout; dx, dz pick one of the four. */
const corner = (i: number, j: number, dx: -1 | 1, dz: -1 | 1): number => { const I = dx < 0 ? i : i + 1, J = dz < 0 ? j : j + 1; return cornerOf(edgeOf(I, J, dx < 0 ? 'east' : 'west'), dz < 0 ? 1 : -1, edgeOf(I, J, dz < 0 ? 'south' : 'north'), dx < 0 ? 1 : -1); };
function tint(part: Group, name: RegExp, colour: string): void { part.traverse((o) => { if (name.test(o.name) && (o as InstancedMesh).isInstancedMesh) (o as InstancedMesh).setColorAt(0, new Color(colour)); }); }

export default defineZone({ ...village.identity, slug: 'road-demo', name: 'Road demo' }, async (zone) => {
  await village.build(zone);
  const PIECE = PITCH / 2;
  for (const [i, j, along] of [[0, 0, 'z'], [-1, 0, 'z'], [0, 0, 'x'], [0, -1, 'x']] as const) {
    // A strip beside the square (i, j): on its east side if it runs along z, on its south side if it runs along x.
    // Turned a quarter so that its z runs to the west: its low side is then the north square, and s runs from east to west.
    const part = new Group(), z = along === 'z', back = (e: Edge): Edge => [...e].reverse(), a = z ? edgeOf(i, j, 'east') : back(edgeOf(i, j, 'south')), b = z ? edgeOf(i + 1, j, 'west') : back(edgeOf(i, j + 1, 'north'));
    const low: Beside = { edge: a, corners: z ? [corner(i, j - 1, -1, 1), corner(i, j, -1, -1)] : [corner(i, j, -1, -1), corner(i - 1, j, 1, -1)] }, high: Beside = { edge: b, corners: z ? [corner(i, j - 1, 1, 1), corner(i, j, 1, -1)] : [corner(i, j, -1, 1), corner(i - 1, j, 1, 1)] };
    strip(zone, part); fit(part, bendStrip(low, high));
    tint(part, /verge low/, landAt(i, j).colour); tint(part, /verge high/, (z ? landAt(i + 1, j) : landAt(i, j + 1)).colour);
    for (const [side, land, colour] of [[-1, low, landAt(i, j).colour], [1, high, (z ? landAt(i + 1, j) : landAt(i, j + 1)).colour]] as const) if (needsCliff(land.edge, land.corners)) {
      // On the low side the cliff is the same piece turned half round, so its edge is read the other way.
      const face = new Group(), own: Beside = side > 0 ? land : { edge: back(land.edge), corners: [land.corners[1], land.corners[0]] };
      cliff(face); fit(face, bendCliff(own)); tint(face, /cliff/, colour); if (side < 0) face.rotation.y = Math.PI; part.add(face);
    }
    part.position.set(i * PITCH + (z ? PIECE : 0), 0, j * PITCH + (z ? 0 : PIECE)); if (!z) part.rotation.y = -Math.PI / 2;
    part.name = `strip ${i},${j} ${along}`; zone.scene.add(part);
  }
  for (const [i, j] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) {
    const part = new Group(); round(zone, part); fit(part, bendRound((x, z) => corner(i, j, x < 0 ? -1 : 1, z < 0 ? -1 : 1)));
    for (const [name, dx, dz] of [['north-west', 0, 0], ['north-east', 1, 0], ['south-west', 0, 1], ['south-east', 1, 1]] as const) tint(part, new RegExp(name), landAt(i + dx, j + dz).colour);
    part.position.set((i + 0.5) * PITCH, 0, (j + 0.5) * PITCH); part.name = `round ${i},${j}`; zone.scene.add(part);
  }
  for (const [i, j] of [[0, -1], [1, 0], [-1, 0], [1, -1], [-1, -1], [1, 1], [-1, 1]]) {
    const { ground, colour } = landAt(i, j), mesh = zone.ground((x, z) => ground(x, z) ?? 0, { name: `land ${i},${j}`, size: 2 * SIDE, step: 5, material: new MeshStandardMaterial({ name: 'plain land', color: colour, roughness: 1 }) }) as Mesh;
    mesh.position.x += i * PITCH; mesh.position.z += j * PITCH;
  }
});
