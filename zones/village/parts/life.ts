// What flies: two flocks of birds that wheel over the village, and butterflies over the flowers. Numbers and dice are the film's (hub/modules/life at shard-showcase@65485a9eae81).
import { BufferAttribute, BufferGeometry, Group, InstancedMesh, Matrix4, type Material } from 'three';
import { far, throwsShade, type Zone } from '@engine2/sdk';
import { PLACES } from '../trailer/ground.js';
import { rng } from '../trailer/rng.js';
import { birdMaterial, flyMaterial } from '../shaders/index.ts';
import { height } from './land.ts';

const thing = (name: string, pos: number[]): BufferGeometry => {
  const g = new BufferGeometry(), n = pos.length / 3;
  g.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3)); g.setAttribute('normal', new BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.name = name;
  return g;
};
const copies = (name: string, g: BufferGeometry, material: Material, places: readonly (readonly [number, number, number])[], turn: (i: number) => number): InstancedMesh => {
  const m = new InstancedMesh(g, material, places.length), at = new Matrix4();
  places.forEach(([x, y, z], i) => m.setMatrixAt(i, at.makeRotationY(turn(i)).setPosition(x, y, z)));
  m.name = name; return m;
};

/** `chimneys`: of all houses, also those without a fire. The film's one row of dice passes their smoke first. */
export function life(zone: Zone, chimneys: number): void {
  const r = rng('life') as (() => number) & { range(a: number, b: number): number; pick<T>(list: readonly T[]): T };
  for (let i = 0; i < chimneys * 46 * 4; i++) r();
  // A flock turns as one body: each bird keeps its own way round, at its own height. The film's flocks fly in an oval, 0.7 as deep as wide; here it is the circle between.
  const wings = [0.32, 0, 0, -0.3, 0, 0.06, -0.3, 0, -0.06, 0.1, 0, 0, -0.12, 0, 0, -0.02, 0, 0.5, 0.1, 0, 0, -0.12, 0, 0, -0.02, 0, -0.5, -0.02, 0, 0.5, -0.12, 0, 0, -0.22, 0, 0.95, -0.02, 0, -0.5, -0.12, 0, 0, -0.22, 0, -0.95].map((v) => v * 0.62);
  const dice = Array.from({ length: 46 }, () => [r(), r(), r(), r()] as const), bird = thing('bird', wings), dark = birdMaterial();
  for (const [name, distant, at, radius, spread, turns] of [['near', false, [-12, 27, 4], 48, 1.6, 0.17], ['far', true, [60, 46, -40], 95, 1.1, 0.11]] as const) {
    const own = dice.filter((d) => d[3] > 0.6 === distant), angle = (i: number): number => own[i]![0] * spread, R = (i: number): number => (radius + own[i]![1] * 16) * 0.85;
    const flock = new Group(), home = new Group();
    // It flies towards growing angles, and its beak is +x.
    flock.add(far(throwsShade(copies(`birds ${name}`, bird, dark, own.map((d, i) => [Math.cos(angle(i)) * R(i), (d[2] - 0.5) * 11, Math.sin(angle(i)) * R(i)]), (i) => -angle(i) - Math.PI / 2), false), 'none'));
    home.position.set(...(at as unknown as [number, number, number])); home.add(flock); zone.scene.add(home);
    zone.mover(`flock ${name}`, flock, { seconds: (2 * Math.PI) / turns, spin: { axis: [0, -1, 0], turns: 1 } });
  }
  const wing = [0, 0, 0, 0.02, 0, 0.032, -0.004, 0, 0.026, 0, 0, 0, -0.004, 0, 0.026, -0.02, 0, 0.018, 0, 0, 0, 0.02, 0, -0.032, -0.004, 0, -0.026, 0, 0, 0, -0.004, 0, -0.026, -0.02, 0, -0.018].map((v) => v * 1.25);
  for (let i = 0; i < 90 * 4; i++) r();
  const over: [number, number, number][] = [];
  for (let i = 0; i < 90; i++) {
    let p: [number, number]; if (i < 46) p = [PLACES.waking[0]! + r.range(-9, 12), PLACES.waking[1]! + r.range(-12, 6)]; else { const q = r.pick(PLACES.walkIn) as number[]; p = [q[0]! + r.range(-6, 6), q[1]! + r.range(-6, 6)]; }
    over.push([p[0], height(...p) + r.range(0.6, 1.5), p[1]]); r();
  }
  zone.scene.add(far(throwsShade(copies('butterflies', thing('butterfly', wing), flyMaterial(), over, (i) => i * 2.4), false), 'none', { gone: 60, thin: 40 }));
}
