// From the trailer: hub/modules/village/index.js at shard-showcase@65485a9eae81. Changed: the list of houses and a lighter windmill; setting things about is in parts/village.ts.
import * as THREE from 'three';
import { PLACES, heightAt } from './ground.js';
import { Mesher, hex, tint } from './mesh.js';

/** where each house stands and the point its door looks at */
export const HOUSES = [
  { at: [-17, -15.5], to: [-5, 0], w: 8.4, d: 5.6, door: 0.6, wing: 4.2 },
  { at: [16, -15.5], to: [4, -2], w: 7.6, d: 5.4, door: -0.8 },
  { at: [20, 14], to: [6, 2], w: 8.8, d: 5.8, door: 0.4, wing: 4.6, wingAt: 1.6 },
  { at: [-37, 11], to: [-16, 13], w: 7.8, d: 5.4, door: -0.5, lean: 1 },
  { at: [-9, 37], to: [-13, 22], w: 8.0, d: 5.4, door: 0.7 },
  { at: [-52, 41], to: [-38, 44], w: 7.2, d: 5.2, door: 0, lean: -1 },
  { at: [33, -13.5], to: [33, 0], w: 8.2, d: 5.4, door: -0.6 },
  { at: [37, 13.5], to: [36, 0], w: 7.4, d: 5.2, door: 0.6, lean: 1 },
  { at: [-36, -14], to: [-36, 0], w: 8.0, d: 5.4, door: 0.5 },
  { at: [17, -34], to: [0, -34], w: 7.4, d: 5.2, door: 0.2 },
  { at: [-17, -36], to: [0, -34], w: 7.8, d: 5.4, door: -0.6, wing: 4 },
  { at: [17, 42], to: [2, 40], w: 7.8, d: 5.4, door: 0.5, lean: 1 },
  { at: [-57, -13], to: [-57, 2], w: 7.2, d: 5.2, door: 0.3 },
];

export function windmill(m, r) {
  const [x, z] = PLACES.windmill, y = heightAt(x, z) - 0.3, facing = Math.atan2(104, 108); // the sails look at the village
  const stone = hex(0xc9b999);
  m.turn(x, y, z, facing, () => {
    const n = 14, rows = 13; for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) { const t = j / rows, R = 3.4 - 1.25 * t + 0.25 * Math.max(0, 0.15 - t) * 6, a0 = (i + (j % 2) * 0.5) / n * 6.283, a = a0 + r.range(-0.02, 0.02); m.stone.tilt([0, -a, 0], () => m.stone.box(R, j * 0.68 + 0.34, 0, 0.16, 0.33, R * 3.1416 / n * 0.97, tint(stone, r.range(0.75, 1.12)), { bevel: 0.035, wobble: 0.05, seed: i * 3 + j })); }
    m.wall.tube([[0, 0, 0, 3.35], [0, 8.9, 0, 2.1]], 24, tint(stone, 0.6));
    // straw cap
    m.straw.tube([[0, 8.6, 0, 2.75], [0, 8.9, 0, 2.8], [0, 9.7, 0, 2.35], [0, 10.6, 0, 1.45], [0, 11.3, 0, 0.5], [0, 11.5, 0, 0.1]], 26, hex(0x8a6e44));
    for (let i = 0; i < 600; i++) { const t = r() ** 0.7, a = r() * 6.283, at = (q) => { const k = 1 - q, rr = 2.82 * Math.sqrt(1 - k * k * 0.998), yy = 8.75 + 2.8 * k; return [Math.cos(a) * rr, yy, Math.sin(a) * rr]; }, p = at(t), q = at(Math.min(1, t + 0.09)), nn = [Math.cos(a), 0.7, Math.sin(a)], c = tint(hex(0xb08f56), r.range(0.65, 1.3)), w = 0.06; const sx = -Math.sin(a) * w, sz = Math.cos(a) * w; m.straws.quad(m.straws.v(p[0] - sx, p[1] + 0.05, p[2] - sz, tint(c, 0.8), nn), m.straws.v(q[0] - sx, q[1] + 0.05, q[2] - sz, c, nn), m.straws.v(q[0] + sx, q[1] + 0.05, q[2] + sz, c, nn), m.straws.v(p[0] + sx, p[1] + 0.05, p[2] + sz, tint(c, 0.8), nn)); }
    m.wood.box(0, 1.05, 3.42, 0.62, 1.1, 0.12, hex(0x7d3b2c), { bevel: 0.02 }); for (const yy of [4.2, 7]) { const R = 3.4 - 1.25 * yy / 8.8; m.wood.box(0, yy, R + 0.08, 0.42, 0.5, 0.12, hex(0x5b4330)); m.glass.box(0, yy, R + 0.16, 0.32, 0.4, 0.07, hex(0x1b2226)); }
    m.wood.tube([[0, 9.35, 1.2, 0.22], [0, 9.6, 3.6, 0.16]], 10, hex(0x5b4330));
  });
  // sails: lattice and canvas, turned in update
  const s = new Mesher(), canvas = hex(0xe9dfc8), oak = hex(0x6b5440);
  for (let k = 0; k < 4; k++) s.tilt([0, 0, k * Math.PI / 2 + 0.3], () => {
    s.beam([0, 0, 0], [0, 7.4, 0], 0.17, 0.15, oak); for (let i = 0; i <= 6; i++) s.beam([-0.15, 1.5 + i * 0.96, 0.02], [1.3, 1.5 + i * 0.96, 0.16], 0.045, 0.04, oak); for (const x of [0.62, 1.28]) s.beam([x, 1.45, x * 0.12], [x, 7.35, x * 0.12], 0.045, 0.04, oak);
    for (let i = 0; i < 4; i++) { const y0 = 1.55 + i * 1.44, b = 0.05 * Math.sin(i * 1.5); for (const f of [1, -1]) { const q = [[0.08, y0, 0.07 + b], [1.22, y0, 0.2 + b], [1.22, y0 + 1.44, 0.2 + b], [0.08, y0 + 1.44, 0.07 + b]]; s.face(f > 0 ? q : q.slice().reverse(), tint(canvas, 0.95 + 0.07 * Math.sin(i * 2.1))); } }
  });
  s.stone(0, 0, 0.1, 0.3, 0.3, 0.22, oak, { detail: 2, sharp: 0.2 });
  const fwd = new THREE.Vector3(Math.sin(facing), 0, Math.cos(facing));
  return { geometry: s.geometry(), at: new THREE.Vector3(x, y + 9.6, z).addScaledVector(fwd, 3.65), facing };
}
