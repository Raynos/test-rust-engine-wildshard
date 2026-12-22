// The Grinning Gull's mark, as a hand with a wide brush and a bucket would lay it: one head with a ragged crest, two
// cross eyes, a hooked beak and the grin. Flat shapes, a thumb's breadth apart, so they lie as paint on Maw's yard and
// as stitching on the crew's cloth. Drawn into whatever site asks: no draw of its own.
import * as THREE from 'three';
import type { Site } from '../models/kit.ts';
import { T } from '../geo.ts';

type P2 = readonly [number, number];
const poly = (p: readonly P2[]): THREE.ShapeGeometry => new THREE.ShapeGeometry(new THREE.Shape(p.map(([x, y]) => new THREE.Vector2(x, y))));
/** a closed line through points, rounded */
const round = (p: readonly P2[], n = 48): THREE.ShapeGeometry => poly(new THREE.SplineCurve([...p, p[0]].map(([x, y]) => new THREE.Vector2(x, y))).getPoints(n).slice(0, -1).map((v) => [v.x, v.y] as const));

const BONE = 0xe6d9c0, DARK = 0x2a2440, GOLD = 0xf2aa3c, RUST = 0xc8742a;
/** The mark in the plane of `m`'s x and y, facing its z, about ten units across; `lift` is how far each coat lies over the last.
 *  `brushed`: laid on stone in a few strokes, the outline and the features only, the flags showing through. */
export function gullMark(s: Site, m: THREE.Matrix4, lift: number, brushed = false): void {
  const lay = (g: THREE.BufferGeometry, c: number, coat: number): void => { s.b.add(g, c, m.clone().multiply(T(0, 0, coat * lift)), { jitter: 0.02 }); };
  // the head: broad in the cheek, three feathers blown back from the crown
  const HEAD: P2[] = [[-4.7, -0.6], [-4.9, 1.2], [-3.9, 3.0], [-2.2, 4.0], [0, 4.3], [2.2, 4.0], [3.9, 3.0], [4.9, 1.2], [4.7, -0.6], [4.1, -2.5], [2.5, -4.1], [0, -4.7], [-2.5, -4.1], [-4.1, -2.5]];
  if (brushed) {
    // (the brush lifted once, low on the left)
    const c = new THREE.SplineCurve([...HEAD.slice(12), ...HEAD.slice(0, 13)].map(([x, y]) => new THREE.Vector2(x, y))).getPoints(60).slice(3, 57), n = c.length;
    const rim = (k: number): P2[] => c.map((v, i) => { const w = 1 - k * (0.055 + 0.045 * Math.sin((i / (n - 1)) * Math.PI)) * (0.85 + 0.15 * Math.sin(i * 1.9)); return [v.x * w, v.y * w]; });
    lay(poly([...rim(0), ...rim(1).reverse()].reverse()), BONE, 0);
  } else lay(round(HEAD), BONE, 0);
  for (const [x, h, w, k] of [[-1.7, 1.5, 0.62, -0.75], [0, 2.1, 0.7, 0.15], [1.7, 1.4, 0.6, 0.95]] as const) lay(poly([[x - w, 3.7], [x + w, 3.7], [x + k + 0.14, 3.9 + h], [x + k - 0.2, 3.9 + h * 0.93]]), BONE, 0);
  for (const q of [1, -1]) {
    // an eye cut off by a scowl, and the spark in it
    const e: P2[] = [[q * 0.95, 0.75], [q * 3.5, 1.95], [q * 3.55, 1.0], [q * 2.95, 0.1], [q * 2.0, -0.12], [q * 1.2, 0.2]];
    lay(poly(q > 0 ? e.slice().reverse() : e), brushed ? BONE : DARK, 1);
    lay(new THREE.CircleGeometry(0.36, 10).translate(q * 2.2, 0.66, 0), brushed ? DARK : GOLD, 2);
    // and a scratch of the brush on the cheek
    lay(poly([[q * 3.6 - 0.09, -0.75], [q * 3.6 + 0.09, -0.75], [q * 3.15 + 0.07, -1.7], [q * 3.15 - 0.07, -1.7]]), RUST, 1);
  }
  // the grin: a dark crescent, the teeth in it
  const up = (x: number): number => -2.15 + 0.105 * x * x, dn = (x: number): number => -3.75 + 0.225 * x * x, N = 10, X = (i: number): number => -3.55 + (7.1 * i) / N;
  if (!brushed) lay(poly([...Array.from({ length: N + 1 }, (_, i): P2 => [X(i), dn(X(i))]), ...Array.from({ length: N + 1 }, (_, i): P2 => [X(N - i), up(X(N - i)) + 0.12])]), DARK, 1);
  for (let i = 1; i < N - 1; i++) { const a = X(i) + 0.07, b = X(i + 1) - 0.07, h = i % 3 === 1 ? 0.9 : 0.72; lay(poly([[a, up(a) - (up(a) - dn(a)) * h], [b, up(b) - (up(b) - dn(b)) * h], [b, up(b)], [a, up(a)]]), brushed ? BONE : 0xfff6e0, 2); }
  // the beak, hooked over it, its under side in the shade
  lay(poly([[-1.05, 0.35], [-0.5, -1.7], [0.18, -2.75], [0.55, -1.7], [1.05, 0.35], [0, 0.95]]), GOLD, 3);
  lay(poly([[0.18, -2.75], [0.55, -1.7], [1.05, 0.35], [0.35, 0.1]]), RUST, 4);
}

/** A crew's banner hanging from a yard at the top of `m`: `w` wide, `h` long, cut to two tails, hemmed, the mark on it. */
export function gullBanner(s: Site, m: THREE.Matrix4, w: number, h: number, cloth = 0xc03a48): void {
  const lay = (p: P2[], c: number, z: number): void => { for (const f of [1, -1]) s.b.add(poly(p), c, m.clone().multiply(T(0, 0, z * f, 0, f > 0 ? 0 : Math.PI, 0)), { jitter: 0.02 }); };
  const x = w / 2;
  s.plain(() => {
    lay([[-x, -h], [0, -h + w * 0.42], [x, -h], [x, 0], [-x, 0]], cloth, 0.012);
    for (const q of [1, -1]) { const a = q * (x - w * 0.05), b = q * (x - w * 0.11), p: P2[] = [[a, -h + w * 0.16], [b, -h + w * 0.2], [b, -0.06 * h], [a, -0.06 * h]]; lay(q > 0 ? p.slice().reverse() : p, 0xf0b84a, 0.02); }
    lay([[-x, -0.075 * h], [x, -0.075 * h], [x, -0.045 * h], [-x, -0.045 * h]], 0xf0b84a, 0.02);
    for (const f of [1, -1]) gullMark(s, m.clone().multiply(T(0, -h * 0.45, 0.024 * f, 0, f > 0 ? 0 : Math.PI, 0, w * 0.072, w * 0.072, 1)), 0.008);
  });
  s.b.box(w * 1.16, 0.12, 0.12, 0x5a4034, m);
}
