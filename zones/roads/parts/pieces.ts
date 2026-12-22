// The three pieces. Things past |x| = 10 lie as if every land were level; `fit` puts them where bend.ts says, for a demo and for tests.
import { BufferAttribute, Color, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Object3D, PlaneGeometry, type BufferGeometry } from 'three';
import { solid, type Zone } from '@engine2/sdk';
import { FLAT, GAP, SIDE, slope } from '../bend.ts';
import { cliffMaterial, tarMaterial, vergeMaterial } from './shaders.ts';
import { ACROSS, ISLAND, KERB, kerbStone, lamp, LAMP_AT, outside, RING, ROAD, Sheet, steps, stonesAlong, TURN, uneven, type Spot, type Stone } from './shape.ts';

/** What a verge looks like beside no land in particular. The cook gives each side its land's edge colour as the copy's tint. */
const LAND = new Color(0.14, 0.17, 0.05);

/** One copy that carries a tint, so the pack has a place to write the land's colour. */
function tinted(name: string, geometry: BufferGeometry, material: ConstructorParameters<typeof Mesh>[1], colour = LAND): InstancedMesh {
  const mesh = new InstancedMesh(geometry, material, 1); mesh.name = name; mesh.setMatrixAt(0, new Matrix4()); mesh.setColorAt(0, colour);
  return mesh;
}
function kerbs(zone: Zone, part: Object3D, stones: Stone[]): void {
  const geometry = kerbStone(), grey = new MeshStandardMaterial({ name: 'kerb', color: '#9a9c98', roughness: 0.9 }), mesh = new InstancedMesh(geometry, grey, stones.length), at = new Object3D(), r = zone.random('kerbs'), shade = new Color();
  stones.forEach((s, i) => { at.position.set(s.x, (r.next() - 0.5) * 0.02, s.z); at.rotation.y = s.turn; at.scale.set(1, 1, s.long); at.updateMatrix(); mesh.setMatrixAt(i, at.matrix); const k = 0.72 + 0.4 * r.next(); mesh.setColorAt(i, shade.setRGB(k, k, k)); });
  mesh.name = 'kerbs'; part.add(mesh);
}
function lamps(part: Object3D, places: { x: number; z: number; turn: number }[], name = 'lamps'): void {
  const one = lamp(5), group = new Group(), at = new Object3D(); group.name = name;
  one.traverse((o) => { const m = o as Mesh; if (!m.isMesh) return; const copies = new InstancedMesh(m.geometry, m.material, places.length); copies.name = m.name; places.forEach((p, i) => { at.position.set(p.x, 0, p.z); at.rotation.y = p.turn; at.updateMatrix(); copies.setMatrixAt(i, at.matrix); }); if (m.name === 'lamp foot' || m.name === 'lamp post') solid(copies, { surface: 'metal' }); group.add(copies); });
  part.add(group);
}

export function strip(zone: Zone, part: Object3D): void {
  // Asphalt: the road, and an 8 m turn-in to the gate of each square.
  const along = steps(-SIDE, SIDE, 2.5), tar = new Sheet();
  tar.grid([-ROAD - KERB, 0, ROAD + KERB], [-SIDE, ...along.filter((z) => Math.abs(z) < SIDE && Math.abs(z) % 10 === 0 && z !== 0), -TURN, TURN, SIDE].sort((a, b) => a - b));
  for (const side of [-1, 1]) tar.grid(ACROSS.map((x) => x * side), [-TURN, 0, TURN]);
  const road = new Mesh(tar.geometry('asphalt'), tarMaterial(false)); road.name = 'asphalt'; part.add(solid(road, { surface: 'asphalt' }));

  const material = vergeMaterial(false), rows = [along.filter((z) => z < -TURN).concat(-TURN), [TURN, ...along.filter((z) => z > TURN)]];
  for (const side of [-1, 1]) {
    const sheet = new Sheet(uneven);
    for (const zs of rows) sheet.grid(ACROSS.map((x) => x * side), zs);
    part.add(solid(tinted(side < 0 ? 'verge low' : 'verge high', sheet.geometry(side < 0 ? 'verge low' : 'verge high'), material), { surface: 'grass' }));
  }
  const mid = ROAD + 0.14, stones: Stone[] = [];
  for (const side of [-1, 1]) for (const end of [-1, 1]) stones.push(...stonesAlong([[side * mid, end * SIDE], [side * mid, end * (TURN + 0.14)]]), ...stonesAlong([[side * (mid + 0.13), end * (TURN + 0.14)], [side * (GAP - 0.4), end * (TURN + 0.14)]]));
  kerbs(zone, part, stones);
  lamps(part, [-1, 1].flatMap((side) => Array.from({ length: 10 }, (_, i) => ({ x: side * LAMP_AT, z: -225 + i * 50, turn: side < 0 ? 0 : Math.PI }))));
}

export function round(zone: Zone, part: Object3D): void {
  // Asphalt: a ring with four arms, round a low green island.
  const tar = new Sheet(), edge = ROAD + KERB, ring = RING + KERB, open = Math.asin(edge / ring), reach = ring * Math.cos(open), arc = (r: number, a: number, b: number, n: number): Spot[] => Array.from({ length: n + 1 }, (_, i) => { const t = a + ((b - a) * i) / n; return [Math.cos(t) * r, Math.sin(t) * r]; });
  for (let q = 0; q < 4; q++) {
    const a = (q * Math.PI) / 2, turn = ([x, z]: Spot): Spot => [Math.cos(a) * x - Math.sin(a) * z, Math.sin(a) * x + Math.cos(a) * z];
    tar.fan(([[reach, -edge], [GAP, -edge], [GAP, 0], [GAP, edge], [reach, edge], [reach, 0]] as Spot[]).map(turn));
    const inner = [...arc(ISLAND, -open, open, 6), ...arc(ISLAND, open, Math.PI / 2 - open, 5).slice(1)], outer = [...Array.from({ length: 7 }, (_, i): Spot => [reach, -edge + (2 * edge * i) / 6]), ...arc(ring, open, Math.PI / 2 - open, 5).slice(1)];
    for (let k = 1; k < inner.length; k++) { tar.tri(turn(inner[k - 1]), turn(inner[k]), turn(outer[k])); tar.tri(turn(inner[k - 1]), turn(outer[k]), turn(outer[k - 1])); }
  }
  const road = new Mesh(tar.geometry('ring'), tarMaterial(true)); road.name = 'ring'; part.add(solid(road, { surface: 'asphalt' }));
  const dome = new Sheet((x, z) => 0.45 * Math.max(0, 1 - (x * x + z * z) / (ISLAND * ISLAND)));
  const circle = arc(1, 0, Math.PI * 2, 32).slice(0, -1);
  for (const [a, b] of [[0, 2], [2, 4], [4, ISLAND]]) circle.forEach((c, k) => { const d = circle[(k + 1) % 32], P = (p: Spot, r: number): Spot => [p[0] * r, p[1] * r]; if (a) dome.tri(P(c, a), P(d, a), P(d, b)); dome.tri(P(c, a), P(d, b), P(c, b)); });
  const island = tinted('island', dome.geometry('island'), new MeshStandardMaterial({ name: 'island', color: '#ffffff', roughness: 0.95 }), new Color(0.13, 0.15, 0.045)); part.add(solid(island, { surface: 'grass' }));

  const material = vergeMaterial(true);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const sheet = new Sheet(), name = `verge ${sz < 0 ? 'north' : 'south'}-${sx < 0 ? 'west' : 'east'}`;
    sheet.grid(ACROSS.map((v) => v * sx), ACROSS.map((v) => v * sz), outside(ring));
    part.add(solid(tinted(name, sheet.geometry(name), material), { surface: 'grass' }));
  }
  const mid = ROAD + 0.14, r = RING + 0.14, gap = Math.asin(mid / r), stones: Stone[] = [...stonesAlong(arc(ISLAND, 0, Math.PI * 2, 30))];
  for (let q = 0; q < 4; q++) stones.push(...stonesAlong(arc(r, (q * Math.PI) / 2 + gap, ((q + 1) * Math.PI) / 2 - gap, 12)));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) stones.push(...stonesAlong([[sx * r * Math.cos(gap), sz * mid], [sx * GAP, sz * mid]]), ...stonesAlong([[sx * mid, sz * r * Math.cos(gap)], [sx * mid, sz * GAP]]));
  kerbs(zone, part, stones);
  lamps(part, [0, 1, 2, 3].map((k) => ({ x: 0, z: 0, turn: (k * Math.PI) / 2 + Math.PI / 4 })));
}

export function cliff(part: Object3D): void {
  // Rough in plan, straight at both ends of each upright, so it meets the verge and the land.
  const g = new PlaneGeometry(2 * SIDE, 1, 200, 8).rotateY(-Math.PI / 2).translate(GAP, 0.5, 0), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) { const y = p.getY(i), z = p.getZ(i), rough = Math.sin(Math.PI * Math.min(1, Math.max(0, y))) * Math.min(1, (SIDE - Math.abs(z)) / 5); p.setX(i, GAP + rough * (0.7 * Math.sin(z * 0.9 + y * 9) + 0.5 * Math.sin(z * 0.37 - y * 17))); }
  g.computeVertexNormals(); g.name = 'cliff';
  g.setAttribute('uv', new BufferAttribute(Float32Array.from({ length: p.count * 2 }, (_, i) => (i % 2 ? p.getY(i >> 1) : p.getZ(i >> 1))), 2));
  part.add(solid(tinted('cliff', g, cliffMaterial()), { surface: 'rock' }));
}

/** Bends a piece in place, as the cook does: points of the ground, and whole copies of what stands on it. */
export function fit(part: Object3D, bend: (x: number, y: number, z: number) => number): void {
  part.updateMatrixWorld(true);
  part.traverse((o) => {
    const mesh = o as InstancedMesh;
    if (!mesh.isMesh) return;
    if (mesh.isInstancedMesh && mesh.count > 1) { const m = new Matrix4(); for (let i = 0; i < mesh.count; i++) { mesh.getMatrixAt(i, m); m.elements[13] = bend(m.elements[12], m.elements[13], m.elements[14]); mesh.setMatrixAt(i, m); } return; }
    const g = mesh.geometry = mesh.geometry.clone(), p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) p.setY(i, bend(p.getX(i), p.getY(i), p.getZ(i)));
    g.computeVertexNormals();
  });
}
export { FLAT, slope };
