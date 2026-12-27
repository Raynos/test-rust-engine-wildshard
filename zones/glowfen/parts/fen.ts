// Everything that stands in the fen. Ported from shard-glowfen/src/generators/world.ts, with copies kept as copies.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { far, kind, pulse, solid, surface, type LiveValue, type Zone } from '@engine2/sdk';
import { drift, rise, tree as treeShader, water as waterShader } from '../shaders/index.ts';
import { channelX, fenHeight, LANTERNS, lerp, mangroveSpots, SHRINE, SPAWN, stream, WATER_LEVEL, WATER_RADIUS, type Land } from './land.ts';

export function materials() {
  return {
    bark: new THREE.MeshStandardMaterial({ name: 'bark', color: '#2b2219', roughness: 0.9 }),
    leaf: new THREE.MeshStandardMaterial({ name: 'leaf', color: '#1f3d2a', roughness: 0.85, flatShading: true }),
    capCyan: new THREE.MeshStandardMaterial({ name: 'cap-cyan', color: '#3ff2e0', emissive: '#3ff2e0', emissiveIntensity: 2.2, roughness: 0.5 }),
    capPink: new THREE.MeshStandardMaterial({ name: 'cap-pink', color: '#ff4fd8', emissive: '#ff4fd8', emissiveIntensity: 2.2, roughness: 0.5 }),
    pad: new THREE.MeshStandardMaterial({ name: 'pad', color: '#2f6b3a', roughness: 0.6, side: THREE.DoubleSide }),
    lotus: new THREE.MeshStandardMaterial({ name: 'lotus', color: '#ffe9f6', emissive: '#ff9ad8', emissiveIntensity: 1.4, roughness: 0.5 }),
    plank: new THREE.MeshStandardMaterial({ name: 'plank', color: '#4a3826', roughness: 0.85 }),
    stone: new THREE.MeshStandardMaterial({ name: 'stone', color: '#4d5a63', roughness: 0.9, flatShading: true }),
    rune: new THREE.MeshStandardMaterial({ name: 'rune', color: '#7fe8ff', emissive: '#5fd8ff', emissiveIntensity: 1.6, roughness: 0.4 }),
    lantern: new THREE.MeshStandardMaterial({ name: 'lantern', color: '#ffcf7a', emissive: '#ffb347', emissiveIntensity: 4, roughness: 0.4 }),
    reed: new THREE.MeshStandardMaterial({ name: 'reed', color: '#2c4a2a', roughness: 0.8, side: THREE.DoubleSide }),
    litBark: surface(treeShader, { colour: '#2b2219', rough: 0.9 }, { name: 'bark' }), litLeaf: surface(treeShader, {}, { name: 'leaf' }),
  };
}
export type Materials = ReturnType<typeof materials>;

/** One shape of one material, such as a tree's six roots and trunk. */
const joined = (geos: THREE.BufferGeometry[]): THREE.BufferGeometry => mergeGeometries(geos);
/** The room's own solid shapes. `always`: nothing is drawn there that holds people by itself. */
const hiddenSolid = (geometry: THREE.BufferGeometry, material: THREE.Material, what: string, always = false): THREE.Mesh => {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.visible = false;
  return solid(mesh, { surface: what, always });
};
/**
 * The live engine wavers a lamp with two sines: (0.6 sin 2.1rt + 0.4 sin 5.3rt) x amount. A pulse has one, so it keeps the slow
 * one's speed and the whole swing, about the same middle brightness.
 */
const flicker = <T extends THREE.PointLight>(lamp: T, rate: number, amount: number): T => {
  lamp.intensity *= 1 + amount;
  return pulse(lamp, { period: (2 * Math.PI) / (rate * 2.1), min: (1 - amount) / (1 + amount) });
};

/** The caps at the trees' feet: which tree, where, and how large. */
function capRows(): { pink: boolean; tree: number; x: number; z: number; s: number; lift: number }[] {
  const rand = stream(19), spots = mangroveSpots();
  return Array.from({ length: 420 }, (_, i) => {
    const tree = Math.floor(rand() * spots.length), [sx, sz] = spots[tree]!, a = rand() * Math.PI * 2, r = 1 + rand() * 3, s = 0.5 + rand() * 1.4;
    const x = sx + Math.cos(a) * r, z = sz + Math.sin(a) * r;
    return { pink: i % 3 === 0, tree, x, z, s, lift: rand() * 0.7 };
  });
}
/**
 * The light of the caps on a tree, as colours of its points: each side gets what shines on it from below. Many times what so small
 * lamps would give; never more than MOST. The shader lets a trace of it through, or a crown before a bright neighbour would have no shape.
 */
const CAPLIGHT = 0.35, MOST = 0.028;
function litFromBelow(geometry: THREE.BufferGeometry, tree: THREE.Object3D, caps: readonly { at: THREE.Vector3; colour: THREE.Color; s: number }[], flat: boolean): THREE.BufferGeometry {
  const g = flat && geometry.index ? geometry.toNonIndexed() : geometry; if (flat) g.computeVertexNormals(); tree.updateMatrix();
  const pos = g.attributes.position!, nrm = g.attributes.normal!, out = new Float32Array(pos.count * 3), p = new THREE.Vector3(), n = new THREE.Vector3(), to = new THREE.Vector3(), sum = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i).applyMatrix4(tree.matrix); n.fromBufferAttribute(nrm, i); sum.setRGB(0, 0, 0);
    for (const c of caps) {
      const d2 = to.copy(c.at).sub(p).lengthSq(), k = Math.max(0, (to.divideScalar(Math.sqrt(d2)).dot(n) + 0.35) / 1.35);
      sum.r += c.colour.r * k * c.s * c.s / (d2 + 4); sum.g += c.colour.g * k * c.s * c.s / (d2 + 4); sum.b += c.colour.b * k * c.s * c.s / (d2 + 4);
    }
    const all = CAPLIGHT / 1.35, top = Math.max(sum.r, sum.g, sum.b) * all, ease = top > 0 ? all * (1 - Math.exp(-top / MOST)) * MOST / top : 0;
    out[i * 3] = sum.r * ease; out[i * 3 + 1] = sum.g * ease; out[i * 3 + 2] = sum.b * ease;
  }
  g.setAttribute('color', new THREE.BufferAttribute(out, 3));
  return g;
}

/** Mangroves: arched stilt roots, a leaning trunk, a dark canopy. Every tree is its own shape, as in the live zone. */
export function mangroves(part: THREE.Group, M: Materials, land: Land): void {
  const rand = stream(13), rows = capRows();
  kind(part, 'tree');
  mangroveSpots().forEach(([x, z, s], n) => {
    const top = new THREE.Vector3(lerp(-0.6, 0.6, rand()), 3.2, lerp(-0.6, 0.6, rand())), bark: THREE.BufferGeometry[] = [], leaf: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + rand() * 0.5, r = 1.6 + rand() * 1.2;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(a) * r, -0.4, Math.sin(a) * r), new THREE.Vector3(Math.cos(a) * r * 0.7, 1.4, Math.sin(a) * r * 0.7),
        new THREE.Vector3(Math.cos(a) * 0.3, 2.4, Math.sin(a) * 0.3), top]);
      bark.push(new THREE.TubeGeometry(curve, 8, 0.09, 4));
    }
    const trunk = new THREE.CatmullRomCurve3([top, top.clone().add(new THREE.Vector3(0.4, 2.5, 0.2)), top.clone().add(new THREE.Vector3(-0.2, 5, 0))]);
    bark.push(new THREE.TubeGeometry(trunk, 6, 0.28, 6));
    for (let i = 0; i < 5; i++) {
      const b = new THREE.IcosahedronGeometry(1.6 + rand() * 1.2, 1).scale(1, 0.6, 1);
      leaf.push(b.translate(top.x + lerp(-2.6, 2.6, rand()), 5 + rand() * 1.6, top.z + lerp(-2.6, 2.6, rand())));
    }
    const tree = new THREE.Group();
    tree.name = `mangrove-${n + 1}`;
    tree.position.set(x, land.height(x, z) - 0.1, z);
    tree.scale.setScalar(s);
    const mine = rows.filter((c) => c.tree === n).map((c) => ({ at: new THREE.Vector3(c.x, Math.max(WATER_LEVEL, land.height(c.x, c.z)) + c.lift, c.z), colour: new THREE.Color(c.pink ? '#ff4fd8' : '#3ff2e0'), s: c.s }));
    const lit = (g: THREE.BufferGeometry, flat: boolean): THREE.BufferGeometry => litFromBelow(g, tree, mine, flat);
    const trunkMesh = new THREE.Mesh(lit(joined(bark), false), M.litBark), crown = new THREE.Mesh(lit(joined(leaf), true), M.litLeaf);
    trunkMesh.name = 'bark'; crown.name = 'crown';
    tree.add(trunkMesh, crown);
    const post = hiddenSolid(new THREE.CylinderGeometry(1.2 * s, 1.2 * s, 3, 8), M.bark, 'wood', true);   // else one runs in between the roots and is held there
    post.name = `${tree.name}-post`;
    post.position.set(x, 1.5, z);
    part.add(tree, post);
  });
}

/** Glowing caps at the mangrove feet, two thirds cyan and one third pink. */
export function caps(zone: Zone, M: Materials, land: Land): void {
  const shape = new THREE.SphereGeometry(0.22, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), rows = capRows();
  for (const [name, pink, material] of [['caps-cyan', false, M.capCyan], ['caps-pink', true, M.capPink]] as const) {
    const mine = rows.filter((c) => c.pink === pink);
    zone.scatter(name, new THREE.Mesh(shape, material), mine.length, (at, i) => {
      const c = mine[i];
      at.position.set(c.x, Math.max(WATER_LEVEL, land.height(c.x, c.z)) + c.lift, c.z);
      at.scale.set(c.s, c.s * 0.7, c.s);
    }, { kind: 'plant' });
  }
}

/** The lamps among the caps. */
export function glows(part: THREE.Group, land: Land): void {
  const spots = mangroveSpots().filter(([x, z]) => Math.hypot(x - SPAWN.x, z - SPAWN.z) < 90).slice(0, 8);
  spots.forEach(([x, z], i) => {
    const lamp = new THREE.PointLight(i % 3 ? '#3ff2e0' : '#ff4fd8', 6, 14, 2);
    lamp.name = `glow-${i + 1}`;
    lamp.position.set(x + 1.5, 0.8, z + 1);
    part.add(flicker(lamp, 0.6 + i * 0.1, 0.25));
  });
}

/** Lily pads and lotus along the channel; reeds on its banks. */
export function pads(zone: Zone, M: Materials, land: Land): void {
  const rand = stream(29), pad: { x: number; z: number; s: number; turn: number }[] = [], reed: { x: number; z: number; h: number; lean: number; turn: number }[] = [];
  for (let i = 0; i < 220; i++) {
    const z = lerp(-60, 62, rand()), x = channelX(z) + lerp(-6, 6, rand()), s = 0.5 + rand() * 0.9;
    pad.push({ x, z, s, turn: rand() * 6 });
  }
  for (let i = 0; i < 260; i++) {
    const z = lerp(-80, 80, rand()), side = rand() < 0.5 ? -1 : 1, x = channelX(z) + side * lerp(7, 11, rand());
    reed.push({ x, z, h: 0.8 + rand() * 1.2, lean: (rand() - 0.5) * 0.4, turn: rand() * 3 });
  }
  const sheet = new THREE.CircleGeometry(0.6, 10, 0.3, Math.PI * 1.85).rotateX(-Math.PI / 2);
  zone.scatter('lily-pads', new THREE.Mesh(sheet, M.pad), pad.length, (at, i) => {
    const p = pad[i];
    at.position.set(p.x, WATER_LEVEL + 0.03, p.z); at.rotation.y = p.turn; at.scale.set(p.s, 1, p.s);
  }, { kind: 'plant' });
  const lotus = pad.filter((_, i) => i % 9 === 0);
  zone.scatter('lotus', new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.22, 6, 1, true), M.lotus), lotus.length, (at, i) => { at.position.set(lotus[i].x, WATER_LEVEL + 0.14, lotus[i].z); }, { kind: 'plant' });
  // One reed a metre tall, stretched to each height, leaned and then turned.
  const stalk = new THREE.ConeGeometry(0.06, 1, 3, 1, true).translate(0, 0.5, 0);
  zone.scatter('reeds', new THREE.Mesh(stalk, M.reed), reed.length, (at, i) => {
    const r = reed[i];
    at.position.set(r.x, Math.max(WATER_LEVEL, land.height(r.x, r.z)) - 0.05, r.z);
    at.rotation.set(0, r.turn, r.lean, 'YZX'); at.scale.set(1, r.h, 1);
  }, { kind: 'plant' });
}

/** The jetty by the spawn. */
export function jetty(part: THREE.Group, M: Materials): void {
  const plank = new THREE.BoxGeometry(2.2, 0.08, 0.32), pile = new THREE.CylinderGeometry(0.09, 0.09, 1.6, 6);
  const put = (geometry: THREE.BufferGeometry, name: string, x: number, y: number, z: number): void => {
    const mesh = new THREE.Mesh(geometry, M.plank);
    mesh.name = name; mesh.position.set(x, y, z);
    part.add(mesh);
  };
  for (let i = 0; i < 12; i++) put(plank, 'plank', 5.5, 0.55, 70 - i * 0.36);
  for (const [x, z] of [[4.5, 70], [6.5, 70], [4.5, 66.2], [6.5, 66.2]] as const) put(pile, 'pile', x, 0, z);
  const deck = hiddenSolid(new THREE.BoxGeometry(2.2, 0.5, 4.4), M.plank, 'wood');
  deck.position.set(5.5, 0.3, 68);
  part.add(deck);
}

/** The raft by the jetty: six logs. It rides the channel to the shrine island in 45 s, waits, and comes back. */
export function raft(zone: Zone, M: Materials): void {
  const home = { x: 8.6, y: WATER_LEVEL + 0.18, z: 64.5 }, body = new THREE.Group(), log = new THREE.CylinderGeometry(0.16, 0.16, 3.2, 8).rotateZ(Math.PI / 2);
  for (let i = 0; i < 6; i++) {
    const mesh = new THREE.Mesh(log, M.plank);
    mesh.name = 'log'; mesh.position.set(0, 0, (i - 2.5) * 0.33);
    body.add(mesh);
  }
  body.add(hiddenSolid(new THREE.BoxGeometry(3.2, 0.32, 2), M.plank, 'wood'));
  body.position.set(home.x, home.y, home.z);
  body.rotation.y = 0.25;
  const channel = [50, 30, 10, -10, -30, -54].map((z) => [Math.round(channelX(z) * 100) / 100, home.y, z] as const);
  zone.mover('raft', body, { seconds: 2 * 45 + 2 * 10, wait: 10, back: true, path: [[home.x, home.y, home.z], ...channel] });
}

/** The lantern shrine: a stone ring of six posts round a rune stone with the great bowl. */
export function shrine(part: THREE.Group, M: Materials, zone: Zone, glow: LiveValue): void {
  const put = (geometry: THREE.BufferGeometry, material: THREE.Material, name: string, x: number, y: number, z: number): void => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name; mesh.position.set(x, y, z);
    part.add(mesh);
  };
  const floor = new THREE.Mesh(new THREE.CylinderGeometry(7, 7.6, 0.6, 24), M.stone);
  floor.name = 'platform'; floor.position.set(SHRINE.x, 0.55, SHRINE.z);
  part.add(solid(floor, { surface: 'stone' }));
  put(new THREE.CylinderGeometry(1.2, 1.5, 2.4, 8), M.stone, 'rune-stone', SHRINE.x, 2, SHRINE.z);
  put(new THREE.SphereGeometry(1.3, 14, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), M.stone, 'bowl', SHRINE.x, 3.9, SHRINE.z);
  const post = new THREE.BoxGeometry(0.7, 2.2, 0.7), ring = new THREE.TorusGeometry(0.3, 0.06, 6, 16).rotateX(Math.PI / 2);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2, x = SHRINE.x + Math.cos(a) * 5.4, z = SHRINE.z + Math.sin(a) * 5.4;
    put(post, M.stone, 'post', x, 1.9, z);
    put(ring, M.rune, 'post-rune', x, 3.05, z);
    const block = hiddenSolid(new THREE.BoxGeometry(0.8, 2.4, 0.8), M.stone, 'stone');
    block.position.set(x, 1.9, z);
    part.add(block);
  }
  put(new THREE.TorusGeometry(1.25, 0.07, 6, 32).rotateX(Math.PI / 2), M.rune, 'bowl-rune', SHRINE.x, 3.95, SHRINE.z);
  const core = hiddenSolid(new THREE.CylinderGeometry(1.4, 1.6, 2.6, 8), M.stone, 'stone');
  core.position.set(SHRINE.x, 2.1, SHRINE.z);
  part.add(core);
  // The live zone brightens this lamp as lanterns are gathered: the glow is 0.2 at rest and 1 when the shrine is lit.
  const amount = 0.15, rate = 0.4;
  zone.light({
    name: 'shrine-light', at: [SHRINE.x, 4.6, SHRINE.z], colour: '#7fe8ff', intensity: 70 * (1 + amount), range: 30, live: glow,
    pulse: { period: (2 * Math.PI) / (rate * 2.1), min: (1 - amount) / (1 + amount) },
  });
}

/** The spirit lanterns: a glowing globe in a small cage on a reed float, each with its warm lamp. */
export function lanterns(part: THREE.Group, M: Materials, land: Land): void {
  const cage = joined([
    new THREE.TorusGeometry(0.3, 0.025, 4, 16).translate(0, 1.3, 0), new THREE.TorusGeometry(0.3, 0.025, 4, 16).rotateY(Math.PI / 2).translate(0, 1.3, 0),
    new THREE.CylinderGeometry(0.04, 0.05, 1.1, 6).translate(0, 0.55, 0), new THREE.CylinderGeometry(0.45, 0.5, 0.12, 10).translate(0, 0.02, 0)]);
  const globe = new THREE.SphereGeometry(0.28, 16, 12).translate(0, 1.3, 0);
  LANTERNS.forEach((l, i) => {
    const one = new THREE.Group(), glass = new THREE.Mesh(globe, M.lantern), frame = new THREE.Mesh(cage, M.plank), lamp = new THREE.PointLight('#ffb347', 8, 12, 2);
    one.name = `lantern-${i + 1}`; glass.name = 'globe'; frame.name = 'cage'; lamp.name = 'lamp';
    lamp.position.y = 1.5;
    one.position.set(l.x, Math.max(WATER_LEVEL, land.height(l.x, l.z)), l.z);
    one.add(glass, frame, flicker(lamp, 1 + i * 0.13, 0.12));
    part.add(one);
  });
}

/** Fireflies over the channel, and spores rising out of the trees. */
export function motes(zone: Zone): void {
  // The shader opens each square towards the eye, as wide as the room's dots look. three.js leaves the camera's angle out when it sizes a point: at the room's
  // 60 degrees its 0.22 m and 0.3 m are 0.127 m and 0.173 m. Out of the shader's reach they are specks and stay as they are.
  const square = new THREE.PlaneGeometry(2, 2), clouds = [
    { name: 'fireflies', count: 900, box: [-40, 0.3, -90, 40, 6, 80], seed: 61, size: 0.1, lift: 0, material: surface(drift, {}, { alpha: 'add', side: 'double', name: 'fireflies' }) },
    { name: 'spores', count: 300, box: [-60, 2, -120, 60, 18, 60], seed: 67, size: 0.1, lift: 1.5, material: surface(rise, {}, { alpha: 'add', side: 'double', name: 'spores' }) },
  ];
  for (const { name, count, box, seed, size, lift, material } of clouds) {
    const rand = stream(seed);
    far(zone.scatter(name, new THREE.Mesh(square, material), count, (at) => {
      at.position.set(lerp(box[0], box[3], rand()), lerp(box[1], box[4], rand()) + lift, lerp(box[2], box[5], rand()));
      at.scale.setScalar(size);
    }), 'none');
  }
}

/** One round sheet of water over the fen. */
export function water(part: THREE.Group): void {
  const sheet = new THREE.Mesh(new THREE.CircleGeometry(WATER_RADIUS, 96).rotateX(-Math.PI / 2), surface(waterShader, {}, { screen: 'mirror', name: 'water' }));
  sheet.name = 'water';
  sheet.position.y = WATER_LEVEL;
  part.add(sheet);
}

/** A hoverboard. It looks to -z. */
function hoverboard(M: Materials): THREE.Group {
  const g = new THREE.Group(), plank = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.08, 1.9), M.plank), glow = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.05, 1.6).translate(0, -0.07, 0), M.capCyan);
  plank.name = 'board'; glow.name = 'glow';
  g.add(plank, glow);
  return g;
}
/** Boards to ride: on the spawn bank, by the shrine, and on the dry rim near each border. Each looks into the zone. */
export function boards(zone: Zone, M: Materials): void {
  const at = [['north', 4, -226, Math.PI], ['south', 4, 226, 0], ['east', 226, 4, Math.PI / 2], ['west', -226, 4, -Math.PI / 2], ['middle', 3.5, 74, 0], ['shrine', 5, -64, Math.PI]] as const;
  for (const [name, x, z, facing] of at) zone.ride(`board-${name}`, { kind: 'board', at: [x, Math.max(WATER_LEVEL, fenHeight(x, z)) + 0.45, z], facing, craft: hoverboard(M) });
}
