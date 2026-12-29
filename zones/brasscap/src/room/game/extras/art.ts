// What stands at a contest, from the room's art.ts: only the five shapes that stand there while nobody is at it.
import * as THREE from 'three';
import { MeshBuilder } from '../../chars/build.ts';
import type { Col } from '../../chars/build.ts';
import { lanternPost } from '../../world/props/marks.ts';
import { barrel, WOOD } from '../../world/props/town.ts';

const BRASS_GLOW: Col = [2.4, 1.7, 0.6];
const IRON: Col = 0x2f2c2a;

const done = (m: MeshBuilder) => m.geometry();

/** A post with a lit lantern on it: where an activity starts. */
export function startPostModel(): THREE.BufferGeometry {
  const made = lanternPost(0);
  if (made) return made;
  const m = new MeshBuilder();
  m.cyl(0, 0, 1.4, 0, 0.09, 0.07, 6, WOOD.grey, 0);
  m.box(0, 1.15, 0.08, 0.5, 0.34, 0.04, WOOD.dark, 0);
  m.box(0, 1.15, 0.105, 0.4, 0.24, 0.01, [1.9, 1.35, 0.5], 0.6);
  m.blob(0, 1.5, 0, 0.11, 0.11, 0.11, 8, 4, BRASS_GLOW, 0.9);
  return done(m);
}

export type TinKind = 'duck' | 'outlaw' | 'deacon';

/** A tin shooting-gallery target on a stick, cut out and painted; pivot at ground level on the stick. The middle of its ring is at 1.2. */
export function tinModel(kind: TinKind): THREE.BufferGeometry {
  const m = new MeshBuilder();
  // the stick runs a metre into the ground so raised tins still stand on it
  m.box(0, 0, -0.03, 0.05, 2, 0.04, IRON, 0.3);
  let z = 0;
  /** A flat piece of paint over the last one. */
  const cut = (pts: [number, number][], col: Col, gloss = 0.35) => {
    z += 0.006;
    m.poly(pts.map(([x, y]) => [x, y, z] as [number, number, number]), col, gloss, 0, true);
  };
  const disc = (x: number, y: number, r: number, col: Col, n = 12) => cut(Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * 6.283) * r, y + Math.sin((i / n) * 6.283) * r]), col, 0.4);
  const ring = (x: number, y: number, r: number) => {
    disc(x, y, r, [1.5, 1.4, 1.2]);
    disc(x, y, r * 0.68, [1.9, 0.32, 0.2]);
    disc(x, y, r * 0.34, [1.6, 1.5, 1.25]);
  };
  if (kind === 'duck') {
    // a drake: brown breast, white collar, green head, his tail up
    cut([[-0.56, 1.42], [-0.5, 1.12], [-0.28, 0.98], [0.2, 0.98], [0.4, 1.1], [0.42, 1.3], [0.2, 1.38], [-0.24, 1.36]], [1.35, 1.12, 0.78]);
    cut([[0.12, 0.98], [0.28, 1.0], [0.42, 1.12], [0.42, 1.32], [0.22, 1.36]], 0x7a3f24);
    cut([[0.2, 1.3], [0.44, 1.28], [0.42, 1.42], [0.22, 1.42]], [1.4, 1.35, 1.2]);
    disc(0.33, 1.56, 0.165, 0x1f7a4c);
    cut([[0.45, 1.6], [0.7, 1.54], [0.7, 1.48], [0.44, 1.48]], [1.9, 1.05, 0.2]);
    disc(0.38, 1.61, 0.032, 0x0e0c0a, 6);
    cut([[-0.5, 1.3], [-0.36, 1.12], [0.06, 1.1], [-0.08, 1.32]], 0x4a6a86);
    ring(-0.02, 1.2, 0.17);
  } else {
    const coat: Col = kind === 'deacon' ? 0x1c181c : 0x6e4a2c;
    const skin: Col = kind === 'deacon' ? 0xd9cfc0 : 0xc98a62;
    // shoulders and coat, the face over them, and what he wears on it
    cut([[-0.36, 0.86], [0.36, 0.86], [0.42, 1.34], [0.24, 1.5], [-0.24, 1.5], [-0.42, 1.34]], coat);
    cut([[-0.1, 0.86], [0.1, 0.86], [0.13, 1.5], [-0.13, 1.5]], kind === 'deacon' ? 0x3a1418 : 0xd9c9a4);
    disc(0, 1.64, 0.175, skin);
    if (kind === 'deacon') {
      cut([[-0.1, 1.44], [0.1, 1.44], [0.09, 1.53], [-0.09, 1.53]], [1.5, 1.45, 1.3]);
      cut([[-0.32, 1.72], [0.32, 1.72], [0.32, 1.78], [-0.32, 1.78]], 0x0f0d10);
      cut([[-0.17, 1.78], [0.17, 1.78], [0.2, 2.1], [-0.2, 2.1]], 0x0f0d10);
      cut([[-0.172, 1.79], [0.172, 1.79], [0.176, 1.86], [-0.176, 1.86]], [2.0, 1.4, 0.4]);
    } else {
      cut([[-0.18, 1.62], [0.18, 1.62], [0.1, 1.44], [0, 1.38], [-0.1, 1.44]], [1.5, 0.26, 0.18]);
      cut([[-0.4, 1.77], [0.4, 1.77], [0.34, 1.71], [-0.34, 1.71]], 0x3a2616);
      cut([[-0.19, 1.77], [0.19, 1.77], [0.14, 2.0], [0, 1.95], [-0.14, 2.0]], 0x4a3220);
    }
    for (const x of [-0.065, 0.065]) disc(x, 1.68, 0.024, 0x0e0c0a, 6);
    ring(0, 1.2, 0.19);
  }
  return done(m);
}

/** A bottle (amber or green glass, a little lit by the sun). */
export function bottleModel(): THREE.BufferGeometry {
  const m = new MeshBuilder();
  // a stage bottle, not a real one: fat and bright enough to pick out of the brush at twelve metres on a phone
  m.cyl(0, 0, 0.27, 0, 0.07, 0.07, 7, [0.3, 1.25, 0.45], 0.9);
  m.cyl(0, 0.1, 0.19, 0, 0.074, 0.074, 7, [1.5, 1.35, 1.0], 0.2);
  m.cyl(0, 0.27, 0.36, 0, 0.07, 0.026, 7, [0.3, 1.25, 0.45], 0.9);
  m.cyl(0, 0.36, 0.44, 0, 0.026, 0.026, 6, [0.6, 2.1, 0.8], 0.9);
  return done(m);
}

/** A short post (trackside bottles stand on these). */
export function postModel(h: number): THREE.BufferGeometry {
  const m = new MeshBuilder();
  m.cyl(0, 0, h, 0, 0.08, 0.07, 6, WOOD.grey, 0);
  m.box(0, h - 0.02, 0, 0.2, 0.04, 0.2, WOOD.dark, 0);
  return done(m);
}

/** A powder keg marked XXX. */
export function kegModel(): THREE.BufferGeometry {
  const m = new MeshBuilder();
  barrel(m, 0, 0, 0, 0x8c3a2a);
  m.box(0, 0.5, 0.31, 0.3, 0.1, 0.01, 0xf0ead8, 0);
  return done(m);
}
