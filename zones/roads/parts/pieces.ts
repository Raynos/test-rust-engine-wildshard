// The three pieces. Things past |x| = 10 lie as if every land were level; `fit` puts them where bend.ts says, for a demo and for tests.
import { BufferAttribute, Color, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Object3D, PlaneGeometry, type BufferGeometry } from 'three';
import { solid } from '@engine2/sdk';
import { FLAT, GAP, SIDE, slope } from '../bend.ts';
import { cliffMaterial, tarMaterial, vergeMaterial } from './shaders.ts';
import { ACROSS, ISLAND, Kerb, KERB, lamp, LAMP_AT, outside, RING, ROAD, Sheet, steps, TURN, uneven, zip, type Spot } from './shape.ts';

/** What a verge looks like beside no land in particular. The cook gives each side its land's edge colour as the copy's tint. */
const LAND = new Color(0.14, 0.17, 0.05);

/** One copy that carries a tint, so the pack has a place to write the land's colour. */
function tinted(name: string, geometry: BufferGeometry, material: ConstructorParameters<typeof Mesh>[1], colour = LAND): InstancedMesh {
  const mesh = new InstancedMesh(geometry, material, 1); mesh.name = name; mesh.setMatrixAt(0, new Matrix4()); mesh.setColorAt(0, colour);
  return mesh;
}
function kerbs(part: Object3D, kerb: Kerb, tar: ReturnType<typeof tarMaterial>): void { const mesh = new Mesh(kerb.geometry(), tar); mesh.name = 'kerb'; part.add(mesh); }
function lamps(part: Object3D, places: { x: number; z: number; turn: number }[], name = 'lamps'): void {
  const one = lamp(5), group = new Group(), at = new Object3D(); group.name = name;
  one.traverse((o) => { const m = o as Mesh; if (!m.isMesh) return; const copies = new InstancedMesh(m.geometry, m.material, places.length); copies.name = m.name; places.forEach((p, i) => { at.position.set(p.x, 0, p.z); at.rotation.y = p.turn; at.updateMatrix(); copies.setMatrixAt(i, at.matrix); }); if (m.name === 'lamp foot' || m.name === 'lamp post') solid(copies, { surface: 'metal' }); group.add(copies); });
  part.add(group);
}

export function strip(part: Object3D): void {
  // Asphalt: the road, and an 8 m turn-in to the gate of each square. Its edge lies under the kerb, on the verge's own points.
  const along = steps(-SIDE, SIDE, 2.5), tens = along.filter((z) => z % 10 === 0 && z > TURN), edge = ACROSS[0], land = TURN + KERB, tar = new Sheet(), kerb = new Kerb(), flat = tarMaterial(false);
  tar.grid([-edge, 0, edge], [...tens.map((z) => -z).reverse(), -land, 0, land, ...tens]);
  for (const side of [-1, 1]) tar.grid(ACROSS.map((x) => x * side), [-land, 0, land]);
  const road = new Mesh(tar.geometry('asphalt'), flat); road.name = 'asphalt'; part.add(solid(road, { surface: 'asphalt' }));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const at = (x: number, z: number): Spot => [x * sx, z * sz];
    // Down the turn-in from just before the gate of the square, then down the road.
    for (const [a, b] of [[GAP - 0.4, 20], [20, ROAD]]) kerb.block([at(a, TURN), at(b, TURN)], [at(a, land), at(b, land)], a);
    [land, ...tens].slice(0, -1).forEach((z, k) => kerb.block([at(ROAD, z), at(ROAD, tens[k])], [at(edge, z), at(edge, tens[k])], z));
  }
  kerbs(part, kerb, flat);

  const material = vergeMaterial(false);
  for (const side of [-1, 1]) {
    const sheet = new Sheet(uneven);
    for (const end of [-1, 1]) {
      const fine = [land, ...along.filter((z) => z > land)], at = (x: number, z: number): Spot => [x * side, z * end];
      zip(sheet, [land, ...tens].map((z) => at(ACROSS[0], z)), fine.map((z) => at(ACROSS[1], z)));
      sheet.grid(ACROSS.slice(1).map((x) => x * side), fine.map((z) => z * end));
    }
    part.add(solid(tinted(side < 0 ? 'verge low' : 'verge high', sheet.geometry(side < 0 ? 'verge low' : 'verge high'), material), { surface: 'grass' }));
  }
  lamps(part, [-1, 1].flatMap((side) => Array.from({ length: 10 }, (_, i) => ({ x: side * LAMP_AT, z: -225 + i * 50, turn: side < 0 ? 0 : Math.PI }))));
}

export function round(part: Object3D): void {
  // The verge decides where the asphalt has the points of its edge.
  const material = vergeMaterial(true), ring = RING + KERB, edge = ROAD + KERB, corner = new Sheet();
  corner.grid(ACROSS, ACROSS, outside(ring));
  const angle = ([x, z]: Spot): number => Math.atan2(z, x), points = Array.from({ length: corner.p.length / 3 }, (_, i): Spot => [corner.p[i * 3], corner.p[i * 3 + 2]]);
  const bend = points.filter((p) => Math.abs(Math.hypot(...p) - ring) < 1e-3).sort((a, b) => angle(a) - angle(b)), mouth = bend[0][0], arm = points.filter((p) => Math.abs(p[1] - edge) < 1e-6 && p[0] > mouth + 1e-3).sort((a, b) => b[0] - a[0]);

  const tar = new Sheet(), kerb = new Kerb(), flat = tarMaterial(true), rim = ISLAND - KERB / 2, centre: Spot[] = [[GAP, 0], [mouth, 0]], swap = ([x, z]: Spot): Spot => [z, x], down = ([x, z]: Spot): Spot => [x, -z];
  const circle = (r: number): Spot[] => Array.from({ length: 33 }, (_, i) => { const t = ((i % 32) * Math.PI) / 16; return [Math.cos(t) * r, Math.sin(t) * r]; });
  const inner = Math.sqrt(RING * RING - ROAD * ROAD), curve = bend.map((p, i): Spot => (i === 0 ? [inner, ROAD] : i === bend.length - 1 ? [ROAD, inner] : [p[0] * RING / ring, p[1] * RING / ring]));
  for (let q = 0; q < 4; q++) {
    const turn = ([x, z]: Spot): Spot => ([[x, z], [-z, x], [-x, -z], [z, -x]] as const)[q], bank = [...arm, bend[0]];
    zip(tar, centre.map(turn), bank.map(turn)); zip(tar, centre.map(turn), bank.map(down).map(turn));
    // From the middle of one arm to the middle of the next.
    zip(tar, circle(rim).slice(0, 9).map(turn), [centre[1], ...bend, swap(centre[1])].map(turn));
    const way: [Spot[], Spot[]][] = [[[[GAP, ROAD], [20, ROAD]], [[GAP, edge], [20, edge]]], [[[20, ROAD], curve[0]], [[20, edge], bend[0]]]];
    for (const [r, l] of way) { kerb.block(r.map(turn), l.map(turn), r[0][0]); kerb.block(r.map(swap).map(turn), l.map(swap).map(turn), r[0][0]); }
    kerb.block(curve.map(turn), bend.map(turn));
    kerb.block(circle(ISLAND + KERB / 2).slice(q * 8, q * 8 + 9), circle(rim).slice(q * 8, q * 8 + 9));
  }
  const road = new Mesh(tar.geometry('ring'), flat); road.name = 'ring'; part.add(solid(road, { surface: 'asphalt' }));
  kerbs(part, kerb, flat);

  // Flat, like all that lies on the line between two zones: coarse steps draw a straight line from
  // the top of any hill there far out along the road, and the neighbour's road lies lower.
  const lawn = new Sheet(), unit = circle(1).slice(0, -1);
  unit.forEach((c, k) => { const d = unit[(k + 1) % 32], P = ([x, z]: Spot): Spot => [x * rim, z * rim]; lawn.tri([0, 0], P(d), P(c)); });
  const island = new Mesh(lawn.geometry('island'), new MeshStandardMaterial({ name: 'island', color: new Color(0.13, 0.15, 0.045), roughness: 0.95 })); island.name = 'island'; part.add(solid(island, { surface: 'grass' }));

  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const sheet = new Sheet(), name = `verge ${sz < 0 ? 'north' : 'south'}-${sx < 0 ? 'west' : 'east'}`;
    sheet.grid(ACROSS.map((v) => v * sx), ACROSS.map((v) => v * sz), outside(ring));
    part.add(solid(tinted(name, sheet.geometry(name), material), { surface: 'grass' }));
  }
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
