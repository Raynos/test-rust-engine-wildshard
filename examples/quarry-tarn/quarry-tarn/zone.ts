import * as THREE from 'three';
import { defineZone, solid, surface, wgsl } from '@engine2/sdk';

// An old slate quarry in the evening. Rain has filled its floor, a hoist still goes up its three steps, and somebody looks after it.

/** The tarn: its middle and how wide it is. Round it, towards UP, the slate was cut away in steps. */
const TARN = { x: -34, z: -30, round: 34 }, WATER = -0.6;
const UP = { x: -0.6, z: -0.8 };
/** The keeper's hut. Its door looks south. */
const HUT = { x: 18, z: 6 };
/** Metres from the tarn's middle, towards UP: where the hoist stands at the bottom, and where it lands. */
const FOOT = 40, HEAD = 82;

const smooth = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const box = (sx: number, sy: number, sz: number, x: number, y: number, z: number, m: THREE.Material): THREE.Mesh => { const b = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m); b.position.set(x, y, z); return b; };

// Turf where the land is flat, slate in beds where it is steep, and wet stones along the water.
const land = wgsl({ name: 'tarn_ground', params: { slate: '#4c555c', pale: '#7f878a', grass: '#5d6b36', dry: '#8b8048' }, code: /* wgsl */ `
fn surface_tarn_ground(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let big = ws_noise2(p.pos.xz * 0.05);
  let fine = ws_noise2(p.pos.xz * 1.3);
  let bed = ws_noise2(vec2f(p.pos.y * 2.2 + big * 1.5, big * 3.0));
  let steep = 1.0 - smoothstep(0.72, 0.9, p.nrm.y);
  let wet = 1.0 - smoothstep(-0.6, 0.4, p.pos.y);
  let turf = mix($grass, $dry, smoothstep(0.35, 0.75, big * 0.7 + fine * 0.3));
  let colour = mix(turf, mix($slate, $pale, bed), max(steep, wet)) * (0.85 + 0.3 * fine) * (1.0 - 0.45 * wet);
  return Surface(colour, 1.0, p.nrm, 0.95, vec3f(0.0), 0.0, 0.0);
}` });

const ripple = wgsl({ name: 'tarn_water', params: { deep: '#16353a', light: '#a9b8b0' }, code: /* wgsl */ `
fn surface_tarn_water(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let a = sin(p.pos.x * 1.1 + p.time * 0.5) * sin(p.pos.z * 0.9 - p.time * 0.4);
  let graze = pow(1.0 - clamp(p.view.y, 0.0, 1.0), 3.0);
  return Surface(mix($deep, $light, 0.08 + 0.05 * a + 0.45 * graze), 0.88, p.nrm, 0.1, vec3f(0.0), 0.0, 0.0);
}` });

export default defineZone({ slug: 'quarry-tarn', name: 'Quarry Tarn', seed: 41 }, (zone) => {
  zone.sun({ azimuth: 228, elevation: 24, colour: '#ffd6a0', intensity: 3.2 });
  zone.sky({ zenith: '#3e64a0', horizon: '#ecd2ae', ground: '#5f5c50' });
  zone.ambient('#9db4dd', '#5b5546', 1.15);
  zone.fog({ colour: '#dccbb0', density: 0.0016, low: { density: 0.004, height: 5 } });
  zone.look({ shade: 'sky', sunShadows: true, crowns: 0.7, frame: { dark: 0.18, from: 0.35 } });
  zone.glow(0.3);
  zone.inside('at the quarry');
  zone.underfoot('tarn_ground');
  zone.view([28, 11, 34], 0.75, -0.08);
  zone.hero('slate-splitter', { called: 'Slate Splitter' });
  zone.music(96);
  zone.mount('elk', { where: ['land'] });

  // ---- the land
  const hills = zone.noise('hills'), bank = zone.noise('bank');
  /** Metres from the water's edge, less than 0 over the water. */
  const shore = (x: number, z: number): number => Math.hypot(x - TARN.x, z - TARN.z) - TARN.round - (bank.fbm(x / 22, z / 22) * 2 - 1) * 8;
  /** How much of the cut slope there is: all of it towards UP, none on the other side. */
  const cut = (x: number, z: number): number => { const dx = x - TARN.x, dz = z - TARN.z; return smooth(0.05, 0.55, (dx * UP.x + dz * UP.z) / (Math.hypot(dx, dz) || 1)); };
  const hut = (x: number, z: number): number => Math.hypot(x - HUT.x, z - HUT.z);
  const height = (x: number, z: number): number => {
    const d = shore(x, z); if (d < 0) return -4.2 * smooth(0, 9, -d);
    // It lies flat at height 0 along the edges, where the world's own roads run past.
    const edge = smooth(0, 70, 240 - Math.max(Math.abs(x), Math.abs(z))), c = cut(x, z), steps = 8 * (smooth(12, 16, d) + smooth(24, 28, d) + smooth(36, 40, d));
    const hill = Math.max(0, hills.fbm(x / 75, z / 75) - 0.4) * 24 * smooth(8, 50, d) * smooth(9, 26, hut(x, z)) * (1 - c);
    return edge * (hill + c * steps);
  };
  const gravel = new THREE.MeshStandardMaterial({ color: '#8f8674', roughness: 1 });
  zone.road('quarry road', { points: [[0, 0, 250], [6, 0, 160], [16, 0, 80], [12, 0, 28]], width: 4, verge: 1, slope: 16, material: gravel });
  zone.ground(height, { material: surface(land) });

  // ---- the tarn: what one sees, and what one swims in
  const water = new THREE.Mesh(new THREE.CircleGeometry(TARN.round + 9, 72).rotateX(-Math.PI / 2), surface(ripple, {}, { alpha: 'blend' }));
  water.name = 'tarn water'; water.position.set(TARN.x, WATER, TARN.z);
  zone.part('tarn', (part) => part.add(solid(water, false)));
  zone.water.add({ high: (x, z) => (shore(x, z) < 0 ? WATER : undefined), bed: (x, z) => zone.heightAt(x, z) });

  const stone = new THREE.MeshStandardMaterial({ color: '#6d7478', roughness: 0.95 }), slate = new THREE.MeshStandardMaterial({ color: '#434a52', roughness: 0.75 });
  const wood = new THREE.MeshStandardMaterial({ color: '#6b5138', roughness: 0.85 }), glass = new THREE.MeshStandardMaterial({ color: '#c99b4a', emissive: '#ffb45c', emissiveIntensity: 3 });
  const lantern = (at: readonly [number, number, number], name: string): void => { zone.light({ name, at, range: 13, colour: '#ffb860', intensity: 15 }); };

  // ---- the hut: a door to walk through, a window over the water, a table with a lamp
  const floor = zone.heightAt(HUT.x, HUT.z) + 0.15;
  zone.part('hut', (part) => {
    const house = new THREE.Group(); house.position.set(HUT.x, floor, HUT.z);
    house.add(box(6, 0.4, 5, 0, -0.2, 0, stone), box(6, 2.6, 0.3, 0, 1.3, -2.35, stone), box(0.3, 2.6, 4.4, 2.85, 1.3, 0, stone));
    house.add(box(2.7, 2.6, 0.3, -1.65, 1.3, 2.35, stone), box(2.1, 2.6, 0.3, 1.95, 1.3, 2.35, stone), box(1.2, 0.5, 0.3, 0.3, 2.35, 2.35, stone));
    house.add(box(0.3, 0.95, 4.4, -2.85, 0.475, 0, stone), box(0.3, 0.7, 4.4, -2.85, 2.25, 0, stone), box(0.3, 0.95, 1.6, -2.85, 1.425, -1.4, stone), box(0.3, 0.95, 1.6, -2.85, 1.425, 1.4, stone));
    for (const x of [-3, 2.7]) {
      const gable = new THREE.Mesh(new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-2.5, 0), new THREE.Vector2(2.5, 0), new THREE.Vector2(0, 1.5)]), { depth: 0.3, bevelEnabled: false }).rotateY(Math.PI / 2), stone);
      gable.position.set(x, 2.6, 0); house.add(gable);
    }
    for (const side of [1, -1]) { const roof = box(7, 0.14, 3.5, 0, 3.38, side * 1.45, slate); roof.rotation.x = side * 0.55; house.add(roof); }
    house.add(box(1.5, 0.08, 0.8, -1.9, 0.78, -1.5, wood), box(0.1, 0.74, 0.7, -2.5, 0.37, -1.5, wood), box(0.1, 0.74, 0.7, -1.3, 0.37, -1.5, wood), box(0.2, 0.3, 0.2, -1.9, 0.97, -1.5, glass), box(1.6, 0.45, 0.4, 1.7, 0.225, -1.9, wood));
    part.add(solid(house, { surface: 'stone' }));
  });
  zone.light({ name: 'table lamp', at: [HUT.x - 1.9, floor + 1.4, HUT.z - 1.2], range: 8, colour: '#ffb860', intensity: 8 });

  // ---- a jetty with a lamp at its end
  zone.part('jetty', (part) => {
    const jetty = new THREE.Group(); jetty.position.set(-4, 0, TARN.z);
    jetty.add(box(16, 0.16, 2.2, 0, 0, 0, wood), box(0.14, 3, 0.14, -7.6, 1.5, -0.95, wood), box(0.28, 0.36, 0.28, -7.6, 3.1, -0.95, glass));
    for (const x of [-7, -3.5, 0]) for (const z of [-1, 1]) jetty.add(box(0.18, 4.4, 0.18, x, -2.25, z, wood));
    part.add(solid(jetty, { surface: 'wood' }));
  });
  lantern([-11.6, 3.1, TARN.z - 0.95], 'jetty lamp');

  // ---- the hoist: straight up in front of the slope, and then over its steps to the top
  const place = (r: number): [number, number] => [TARN.x + UP.x * r, TARN.z + UP.z * r];
  const [foot, head] = [place(FOOT), place(HEAD)], low = zone.heightAt(...foot) + 0.2, high = zone.heightAt(...head) + 0.1, turn = Math.atan2(-UP.z, UP.x);
  const deck = new THREE.Group(), floorboards = new THREE.Group(); floorboards.rotation.y = turn; deck.add(floorboards);
  floorboards.add(solid(box(3, 0.2, 3, 0, 0, 0, wood), { surface: 'wood' }));
  for (const side of [-1.42, 1.42]) floorboards.add(box(3, 0.08, 0.08, 0, 1, side, wood), box(0.08, 0.9, 0.08, -1.42, 0.55, side, wood), box(0.08, 0.9, 0.08, 1.42, 0.55, side, wood));
  zone.mover('hoist', deck, { seconds: 80, path: [[foot[0], low, foot[1]], [foot[0], high, foot[1]], [head[0], high, head[1]]], wait: 6, back: true });
  zone.part('gantry', (part) => {
    for (const r of [FOOT, 62, HEAD - 6]) {
      const [x, z] = place(r), y = zone.heightAt(x, z) - 0.5, top = high + 0.1, frame = new THREE.Group();
      frame.position.set(x, 0, z); frame.rotation.y = turn;
      for (const side of [-2, 2]) frame.add(box(0.3, top - y, 0.3, 0, (top + y) / 2, side, wood));
      // Not under the deck's way up.
      if (r !== FOOT) frame.add(box(0.24, 0.24, 4.3, 0, high - 0.6, 0, wood));
      part.add(solid(frame, { surface: 'wood' }));
    }
    const [x, z] = place((FOOT + HEAD) / 2), rails = new THREE.Group(); rails.position.set(x, high - 0.25, z); rails.rotation.y = turn;
    for (const side of [-1.75, 1.75]) rails.add(box(HEAD - FOOT, 0.2, 0.16, 0, 0, side, wood));
    part.add(solid(rails, { surface: 'wood' }));
  });
  const lamp = new THREE.Group(); lamp.position.set(foot[0] - UP.z * 3.6, low - 0.3, foot[1] + UP.x * 3.6); lamp.add(box(0.14, 3, 0.14, 0, 1.5, 0, wood), box(0.28, 0.36, 0.28, 0, 3.1, 0, glass));
  zone.part('hoist lamp post', (part) => part.add(solid(lamp, { surface: 'wood' })));
  lantern([foot[0] - UP.z * 3.6, low + 2.8, foot[1] + UP.x * 3.6], 'hoist lamp');

  // ---- what grows, and what was left lying about
  /** Where people walk and work, and nothing may stand. */
  const inUse = (x: number, z: number): boolean => hut(x, z) < 9 || (x > -14 && x < 22 && z > -35 && z < 34) || (Math.abs(x - 8) < 14 && z > 20) || (cut(x, z) > 0 && Math.abs((x - TARN.x) * UP.z - (z - TARN.z) * UP.x) < 5);
  const steep = (x: number, z: number): boolean => Math.hypot(height(x + 1, z) - height(x - 1, z), height(x, z + 1) - height(x, z - 1)) > 0.9;
  const block = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.6, 1.05, 2, 1, 2), slate), stones = zone.random('blocks'); block.name = 'slate block';
  zone.scatter('slate blocks', block, 260, (at) => {
    const angle = stones.range(0, Math.PI * 2), r = TARN.round + stones.range(3, 46), x = TARN.x + Math.cos(angle) * r, z = TARN.z + Math.sin(angle) * r;
    if (shore(x, z) < 1 || inUse(x, z) || steep(x, z) || stones.chance(1 - cut(x, z))) return false;
    at.position.set(x, zone.heightAt(x, z) + 0.12, z); at.rotation.set(stones.range(-0.15, 0.15), stones.range(0, 6.28), stones.range(-0.15, 0.15)); at.scale.setScalar(stones.range(0.5, 1.5));
  }, { kind: 'rock', solid: { shape: 'mesh', surface: 'stone' } });

  const bark = new THREE.MeshStandardMaterial({ color: '#594536', roughness: 0.95 }), needles = new THREE.MeshStandardMaterial({ color: '#3f5a3a', roughness: 1 });
  const pine = new THREE.Group(); pine.name = 'pine';
  pine.add(new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.28, 3, 7).translate(0, 1.5, 0), bark));
  for (const [y, r, h] of [[3, 2, 3], [4.8, 1.5, 2.7], [6.4, 1, 2.4]] as const) pine.add(new THREE.Mesh(new THREE.ConeGeometry(r, h, 10, 1).translate(0, y, 0), needles));
  const random = zone.random('pines'), woods = zone.noise('woods');
  zone.scatter('pines', pine, 1100, (at) => {
    const x = random.range(-236, 236), z = random.range(-236, 236);
    if (shore(x, z) < 5 || inUse(x, z) || steep(x, z) || woods.fbm(x / 45, z / 45) < 0.47) return false;
    at.position.set(x, zone.heightAt(x, z) - 0.1, z); at.rotation.y = random.range(0, 6.28); at.scale.setScalar(random.range(0.7, 1.4));
  }, { kind: 'tree' });

  const straw = new THREE.MeshStandardMaterial({ color: '#ffffff', side: THREE.DoubleSide, roughness: 1 });
  const blade = (lean: number): THREE.Mesh => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.03, 0, 0, 0.03, 0, 0, lean, 1, 0.05], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    return new THREE.Mesh(g, straw);
  };
  const near = { centre: [TARN.x, TARN.z], size: [100, 100] } as const;
  zone.field('sedge', [blade(0.12), blade(-0.2)], { density: (x, z) => { const d = shore(x, z); return d > -1.8 && d < 1.8 && !(Math.abs(z - TARN.z) < 2 && x > TARN.x) ? 1 : 0; }, perM2: 20, size: [0.7, 1.6], tint: () => '#8a8a48', reach: 110, step: 1, area: near });
  zone.field('grass', [blade(0.3), blade(-0.25)], { density: (x, z) => (shore(x, z) < 2 || steep(x, z) || hut(x, z) < 5 ? 0 : 0.8), perM2: 14, size: [0.15, 0.45], tint: () => '#7b8042', reach: 80, onPhones: { reach: 30 } });

  // A little left of north: over the water to the hoist.
  zone.spawn([15, zone.heightAt(15, 46), 46], 0.5);
});
