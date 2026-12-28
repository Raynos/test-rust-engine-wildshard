// The Deep's ground cover: sea grass, pebbles with shells, and small lit sprouts. What grows, how thick and in what colour is each place's own.
// The table, the shapes and the rules are the room's (render/deep/cover.ts), which lays them round the lens; here they are three fields.
import { InstancedMesh, Matrix4, Mesh, Vector3, type BufferGeometry, type Object3D } from 'three';
import type { Space } from '@engine2/sdk';
import { CEIL } from '../shaders/common.ts';
import { PLANT } from '../shaders/things.ts';
import { rowsOf, type Maker } from './convert.ts';
import { Builder, T } from './room/render/geo.ts';
import { glowc } from './room/render/models/flora.ts';
import { PLACES, THRONE, type PlaceId } from './room/world/layout.ts';
import { hash2, vnoise } from './room/world/noise.ts';
import { inTrenchMassif } from './room/world/terrain.ts';
import { HALF } from './sea-mesh.ts';

/** `mix`: the parts of grass, stones and sprouts. */
interface Turf { mix: readonly [number, number, number]; thick: number; hues: readonly [readonly number[], readonly number[], readonly number[]] }
const turf = (mix: Turf['mix'], thick: number, ...hues: [readonly number[], readonly number[], readonly number[]]): Turf => ({ mix, thick, hues });
const OPEN = turf([.5, .34, .16], .5, [0x7a5ab0, 0x4a8a9a, 0xb06a9a], [0xc49ab0, 0x9a88c8, 0xe0c0b0], [0x6ff0e0, 0xff9ad8]);
const TURF: Partial<Record<PlaceId, Turf>> = {
  lanternroot: turf([.6, .2, .2], .62, [0x6a52b0, 0x8a62c0, 0x4a5ab0], [0x8a78c0, 0xb09ad8], [0xffc860, 0xffa050]),
  falls: turf([.62, .16, .22], .72, [0x3aa0a0, 0x5ac0a8, 0x3a80b8], [0xa8d0e0, 0xd8f0f4], [0x8af4ff, 0xc8fff4]),
  kelpwood: turf([.82, .08, .1], .92, [0x2f8a50, 0x5aa848, 0x9ab840, 0x1f7058], [0x4a7a68, 0x7a9a70], [0xf0e060, 0xa0f070]),
  dunes: turf([.18, .72, .1], .46, [0xe0a0a0, 0xf0c0a0], [0xffe8dc, 0xffb8b0, 0xf0c8e0, 0xffd090], [0xffb0c8, 0xffe0b0]),
  fleet: turf([.6, .32, .08], .62, [0x3a8a78, 0x5a9a68, 0x2f6a78], [0xc89a68, 0x8a6a5a, 0xe0b880], [0xffc060, 0x7af0d0]),
  bonefields: turf([.4, .56, .04], .5, [0xd8a860, 0xb88a70, 0xe8c888], [0xfff0d8, 0xe8d4b8, 0xd8c0c0], [0xffe0a0, 0xffc890]),
  forge: turf([.14, .62, .24], .5, [0x8a3a3a, 0xb0503a], [0x6a3a4a, 0x8a4a4a, 0x54303e], [0xff8a30, 0xffb040]),
  hollow: turf([.42, .16, .42], .7, [0x7a3ab8, 0xa040b0, 0x4a3a9a], [0x7a5ab8, 0x9a6ac8], [0xff6ad8, 0xc07aff, 0x7a9aff]),
  quarry: turf([.16, .6, .24], .5, [0x6a8ad8, 0x8ab0e8], [0xd8ecff, 0xa8c8f4, 0xb8b0f0], [0x9af0ff, 0xe0f8ff]),
  keep: turf([.5, .5, 0], .3, [0x3a8a80, 0x4a7a90], [0x6a7a98, 0x8a9ab0], [0x8affd0]),
};
const ROWS = PLACES.filter((p) => TURF[p.id]).map((p) => ({ x: p.x, z: p.z, r: p.r * 1.15, turf: TURF[p.id]! }));

/** The room has one in each cell of 1.55 m. They stand whole as far as 19.6 m and are gone at 25.6; a field's last fifth is where it goes. */
const PER_M2 = 1 / 1.55 ** 2, REACH = 25.6, WHOLE = 20, STEP = 1.5;

function grass(): BufferGeometry {
  const b = new Builder(61);
  for (let i = 0; i < 6; i++) {
    const a = i * 1.047 + (i % 2) * .3, h = .46 + (i % 3) * .17, o = .1 + (i % 2) * .08, lean = .2 + (i % 3) * .07, d = new Vector3(Math.sin(a), 0, Math.cos(a)), s = new Vector3(d.z, 0, -d.x);
    const p = (t: number, k: number): Vector3 => d.clone().multiplyScalar(o + lean * t * t).addScaledVector(s, k * .055 * (t < .1 ? .6 : 1 - t * .35)).setY(h * t), tip = d.clone().multiplyScalar(o + lean * 1.3).setY(h * 1.04);
    b.quad(p(0, -1), p(0, 1), p(.55, 1), p(.55, -1), 0xc4c4c4); b.quad(p(.55, -1), p(.55, 1), tip, tip, 0xffffff);
  }
  return b.build();
}
function stones(): BufferGeometry {
  const b = new Builder(62);
  b.octa(.2, 0xffffff, T(0, .05, 0, .2, .5, 0, 1.2, .6, .9)).octa(.13, 0xdcdcdc, T(.32, .04, .14, 0, 1.2, .3, 1.1, .6, 1)).octa(.1, 0xf4f4f4, T(-.2, .03, .28, .3, .2, 0, 1, .7, 1.2));
  for (let i = 0; i < 4; i++) { const a = (i - 1.5) * .46; b.octa(.13, i % 2 ? 0xffffff : 0xd8d0d8, T(-.3 + Math.sin(a) * .1, .05, -.2 + Math.cos(a) * .1, -.25, a, 0, .36, .2, 1)); }
  return b.build();
}
function sprouts(): BufferGeometry {
  const b = new Builder(63);
  for (const [a, h, r] of [[.4, .62, .085], [2.6, .42, .065], [4.5, .3, .05]] as const) {
    const x = Math.sin(a) * .12, z = Math.cos(a) * .12;
    b.cone(.028, h, 3, 0x6a7a9a, T(x, 0, z, Math.cos(a) * .3, 0, -Math.sin(a) * .3)); b.octa(r, glowc(0xffffff, .62), T(x + Math.sin(a) * h * .3, h + r * .4, z + Math.cos(a) * h * .3, 0, a, 0, 1, 1.35, 1), { jitter: 0 });
  }
  return b.build();
}

/** Where something that was built stands over the land, from 0.4 to 1.1 m high, in cells of half a metre: nothing grows there. */
function built(solids: readonly Object3D[], deep: Space, land: (x: number, z: number) => number): (x: number, z: number) => boolean {
  const N = HALF * 4, taken = new Uint8Array(N * N), cell = (v: number): number => Math.floor((v + HALF) * 2), at = new Matrix4(), one = new Matrix4(), c = [new Vector3(), new Vector3(), new Vector3()];
  const lay = (a: Vector3, b: Vector3, d: Vector3, deeper: number): void => {
    if (Math.min(a.y, b.y, d.y) > CEIL) return;
    const [ab, bd, da] = [a.distanceToSquared(b), b.distanceToSquared(d), d.distanceToSquared(a)], long = Math.max(ab, bd, da);
    // (cut in two across its longest side until it is no longer than a cell)
    if (long > .25 && deeper < 24) {
      const [p, q, r] = long === ab ? [a, b, d] : long === bd ? [b, d, a] : [d, a, b], mid = p.clone().add(q).multiplyScalar(.5); lay(p, mid, r, deeper + 1); lay(mid, q, r, deeper + 1); return;
    }
    const x = (a.x + b.x + d.x) / 3, z = (a.z + b.z + d.z) / 3, y = (a.y + b.y + d.y) / 3 - land(x, z), i = cell(x), j = cell(z); if (y > .4 && y < 1.1 && i >= 0 && i < N && j >= 0 && j < N) taken[j * N + i] = 1;
  };
  deep.scene.updateMatrixWorld(true);
  const all = new Set<Object3D>(); for (const s of solids) { let top: Object3D = s; while (top.parent) top = top.parent; if (top === deep.scene) s.traverse((o) => all.add(o)); }
  for (const o of all) {
    const m = o as Mesh; if (!m.isMesh || m.name === 'ground' || !m.visible) continue;
    const P = m.geometry.getAttribute('position'), I = m.geometry.index, n = I ? I.count : P.count, copies = (m as InstancedMesh).isInstancedMesh ? (m as InstancedMesh).count : 1;
    for (let k = 0; k < copies; k++) {
      at.copy(m.matrixWorld); if ((m as InstancedMesh).isInstancedMesh) { (m as InstancedMesh).getMatrixAt(k, one); at.multiply(one); }
      for (let t = 0; t < n; t += 3) { for (const q of [0, 1, 2]) c[q].fromBufferAttribute(P, I ? I.getX(t + q) : t + q).applyMatrix4(at); lay(c[0].clone(), c[1].clone(), c[2].clone(), 0); }
    }
  }
  return (x, z) => { const i = cell(x), j = cell(z); for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) if (taken[Math.min(N - 1, Math.max(0, j + v)) * N + Math.min(N - 1, Math.max(0, i + u))]) return true; return false; };
}

/** `land`: how high the Deep's ground is. */
export function groundCover(deep: Space, solids: readonly Object3D[], land: (x: number, z: number) => number, make: Maker, kitHigh: number): void {
  const stands = built(solids, deep, land), at = (x: number, z: number): Turf => {
    let best = OPEN, near = 1; for (const r of ROWS) { const d = Math.hypot(x - r.x, z - r.z) / r.r; if (d < near) { near = d; best = r.turf; } }
    // (one place's growth thins into the next's: no line on the ground)
    return near > .72 && hash2(Math.floor(x * 3), Math.floor(z * 3), 88) < (near - .72) / .28 ? OPEN : best;
  };
  /** How thick each of the three grows at a place. Nothing does on the Throne's paving, in Maw's yard or under the Trench's sea. */
  const thick = (x: number, z: number): readonly [number, number, number] => {
    if (Math.abs(x) > HALF || Math.abs(z) > HALF || Math.hypot(x - THRONE.x, z - THRONE.z) < 46 || Math.hypot(x - 140, z + 145) < 21 || inTrenchMassif(x, z)) return [0, 0, 0];
    const slope = Math.hypot(land(x + .7, z) - land(x - .7, z), land(x, z + .7) - land(x, z - .7)) / 1.4; if (land(x, z) > CEIL - 4 || slope > 1.3 || stands(x, z)) return [0, 0, 0];
    const t = at(x, z), all = Math.min(1, t.thick * (.55 + 1.5 * Math.max(0, vnoise(x / 9, z / 9, 91) + .35))); return slope > .75 ? [all, 0, 0] : [all * t.mix[0], all * t.mix[1], all * t.mix[2]];
  };
  const seen = new Map<number, readonly [number, number, number]>(), once = (x: number, z: number): readonly [number, number, number] => { const key = Math.round((x + 512) * 16) * 16384 + Math.round((z + 512) * 16); let v = seen.get(key); if (!v) seen.set(key, (v = thick(x, z))); return v; };
  ([['sea grass', grass(), .1, [.95, 1.7]], ['pebbles and shells', stones(), 0, [.8, 1.55]], ['lit sprouts', sprouts(), .06, [.8, 1.55]]] as const).forEach(([name, shape, sway, size], k) => {
    // (the room stretches each plant to 0.85 to 1.35 of its height; a field scales evenly, so all take the middle)
    const one = new Mesh(rowsOf(shape.scale(1, 1.1, 1), 'plant', 'deep', kitHigh).geometry(), make(PLANT.deep, { sway, rim: .25 }, { side: 'double' })); one.name = name;
    // (only the finest shape: the next one of a sprout has lost its bloom, and the next of the shells half its pieces)
    deep.field(name, one, {
      perM2: PER_M2, reach: REACH, whole: WHOLE, shapes: 1, size, step: STEP, casts: false, height: (x, z) => land(x, z) - .03, density: (x, z) => once(x, z)[k], upright: k ? .3 : 1,
      tint: (x, z) => { const hues = at(x, z).hues[k], i = Math.floor(x / STEP), j = Math.floor(z / STEP), hue = hues[Math.floor(hash2(i, j, 8 + k) * hues.length) % hues.length], light = .88 + hash2(i, j, 9) * .24; return [16, 8, 0].map((s) => { const c = ((hue >> s) & 255) / 255; return Math.min(1, (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4) * light); }); },
    });
  });
}
