// The room grows every palm's old leaf bases and every date by themselves: half a million triangles for 25 palms. Here they come from a few
// pieces, made by the same code, that stand turned and stretched on each trunk. The trunk below them and the leaves stay each palm's own.
import * as THREE from 'three';
import { mulberry32 } from '../../core/math.ts';
import { band, fresh, Grove, leafBases, strands } from './dateGrove.ts';

export interface Piece { shape: THREE.BufferGeometry; at: THREE.Matrix4 }

/** The trunk the pieces are cut from: metres high, rows of leaf bases, metres thick. */
const HIGH = 7.2, ROWS = 30, THICK = .229;
/** Where it is cut, as shares of its height. The first piece has the wide foot, the last the long bases under the crown. */
const CUTS = [0, .2, .4, .6, .8, 1], SORTS = 2;
/** How thick a trunk is at a share of its height (bark() in dateGrove.ts). */
const thick = (t: number): number => THICK * (1 + .27 * Math.exp(-t * 13) + .04 * Math.cos(27 * t) - .075 * t + .38 * Math.exp(-((t - .948) ** 2) * 170));
const mean = (f: (t: number) => number, a: number, b: number): number => { let sum = 0; for (let i = 0; i < 8; i++) sum += f(a + (b - a) * (i + .5) / 8); return sum / 8; };

let trunk: THREE.BufferGeometry[][] | undefined;
function cutTrunk(): THREE.BufferGeometry[][] {
  return CUTS.slice(1).map((to, k) => Array.from({ length: SORTS }, (_, sort) => {
    const g = new Grove(), index: number[] = [], from = CUTS[k], up = new THREE.Vector3(0, 1, 0);
    leafBases(g, index, fresh(), { stem: (t) => up.clone().multiplyScalar((t - from) * HIGH), base: thick, direction: new THREE.Vector3(), h: HIGH, steps: ROWS, spin: 0 }, mulberry32(77 + sort * 13 + k), mulberry32(1931 + sort * 7 + k), (j) => j >= from * ROWS - .01 && j < to * ROWS - .01);
    const shape = g.shape(index); shape.name = `palm trunk ${k + 1}${'ab'[sort]}`; return shape;
  }));
}

/** The pieces that dress one trunk. */
export function trunkPieces(stem: (t: number) => THREE.Vector3, base: (t: number) => number, h: number, steps: number, seed: number): Piece[] {
  trunk ??= cutTrunk();
  // The foot is as many rows as in the model, and the crown the same share of the height. What is between is cut so that rows stay about as far apart.
  const r = mulberry32(seed ^ 0x51a7), foot = CUTS[1] * ROWS / steps, top = CUTS[4], n = Math.max(1, Math.round((top - foot) * steps / 6)), cuts = [0, ...Array.from({ length: n + 1 }, (_, i) => foot + (top - foot) * i / n), 1], up = new THREE.Vector3(0, 1, 0);
  return cuts.slice(1).map((to, i) => {
    const from = cuts[i], half = (from + to) / 2, k = i === 0 ? 0 : i === n + 1 ? 4 : Math.min(3, Math.max(1, Math.floor(half * 5))), a = stem(from), way = stem(to).sub(a), long = way.length();
    const wide = mean(base, from, to) / mean(thick, CUTS[k], CUTS[k + 1]), turn = new THREE.Quaternion().setFromUnitVectors(up, way.normalize()).multiply(new THREE.Quaternion().setFromAxisAngle(up, r() * Math.PI * 2));
    return { shape: trunk![k][Math.floor(r() * SORTS)], at: new THREE.Matrix4().compose(a, turn, new THREE.Vector3(wide, long / ((CUTS[k + 1] - CUTS[k]) * HIGH), wide)) };
  });
}

const bunches = new Map<string, { shape: THREE.BufferGeometry; h: number; extent: number }>();
/** A bunch of dates on its stalk. `hook` is where the strands begin, `a` the way it hangs out from the trunk. */
export function bunch(hook: THREE.Vector3, a: number, h: number, extent: number, tint: number): Piece {
  const big = extent > .147 ? 1 : 0, long = h > .685 ? 1 : 0, key = `${tint} ${big} ${long}`; let model = bunches.get(key);
  if (!model) {
    const g = new Grove(), index: number[] = [], out = new THREE.Vector3(0, 0, 1), side = new THREE.Vector3(1, 0, 0), up = new THREE.Vector3(0, 1, 0), size = { h: long ? .78 : .59, extent: big ? .164 : .13 };
    const point = (z: number, y: number, sign: number): number => g.vertex(out.clone().multiplyScalar(z).addScaledVector(up, y).addScaledVector(side, sign * .022), up, 0x916023, 1, 0, 0, 5, .083, 0);
    const L = point(-.37, -.047, -1), R = point(-.37, -.047, 1), m = point(0, 0, -1), n = point(0, 0, 1); band(index, L, m, R, n);
    strands(g, index, new THREE.Vector3(), 0, size.h, size.extent, tint, 18373 + bunches.size * 977);
    model = { shape: g.shape(index), ...size }; model.shape.name = `date bunch ${bunches.size + 1}`; bunches.set(key, model);
  }
  const wide = extent / model.extent; return { shape: model.shape, at: new THREE.Matrix4().compose(hook, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), a), new THREE.Vector3(wide, h / model.h, wide)) };
}
