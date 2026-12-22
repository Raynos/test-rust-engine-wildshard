import * as THREE from 'three';
import { clamp, fbm, smooth, vnoise } from '../../core/util.ts';
import type { Game } from '../../../cuts/types.ts';
import { WorldMaterial } from '../../gfx/material.ts';
import { T } from '../../gfx/textures.ts';
import { HALF } from '../layout.ts';

/**
 * The far range: the alpine wall that closes the horizon on every side, as real ground.
 *
 * It stands behind the foothills of `beyond.ts`: its foot is hidden under their back slope 215 m
 * outside the playable square, its summits are 440 to 510 m out and 160 to 330 m high, and its back
 * falls away unseen. Because it is a mesh and not a picture, its ridges slide against the foothills
 * and against each other as the camera moves, the sun models it by the hour, and rain takes it away.
 *
 * One height function (`rangeH`), sampled on a grid that follows the square's outline and cut into
 * sectors so the view frustum drops most of it. Forest, scree, strata and snow are vertex colour,
 * laid by height, slope and aspect. It casts and receives no shadows and has no collider.
 */

/** where the range's foot is, and where its mesh ends, in metres outside the square */
const D0 = 215, D1 = 610;
/** the camera has to see across the zone to the far side's summits */
const FAR = 1500;

function yardSector(x: number, z: number) { return z <= HALF ? 0 : smooth(-84, -44, x) * smooth(158, 122, x); }
function mesaSector(x: number, z: number) { return smooth(60, 190, x) * smooth(20, 170, z); }

/** Ridged noise with a hard crease along each crest (the shared `ridged` rounds its crests off). */
function arete(x: number, z: number, oct: number, seed: number) {
  let amp = 0.5, f = 1, sum = 0, norm = 0, prev = 1;
  for (let i = 0; i < oct; i++) {
    const n = 1 - Math.abs(vnoise(x * f, z * f, seed + i * 31) * 2 - 1);
    // detail gathers on the ridges and leaves the valley floors smooth
    sum += amp * n * prev; norm += amp;
    prev = 0.35 + 0.65 * n; amp *= 0.5; f *= 2.13;
  }
  return sum / norm;
}

/** Height of the far range at a point outside the square. */
export function rangeH(x: number, z: number): number {
  const cx = clamp(x, -HALF, HALF), cz = clamp(z, -HALF, HALF), d = Math.hypot(x - cx, z - cz);
  // warp the ground the noise is read from, so ridges bend instead of running on a grid
  const wx = x + 70 * (fbm(x * 0.0035, z * 0.0035, 2, 211) - 0.5), wz = z + 70 * (fbm(x * 0.0035 + 7.3, z * 0.0035 - 2.1, 2, 223) - 0.5);
  // broad mountains with saddles between them, then the ridges and arêtes that make each one
  const massif = smooth(0.28, 0.72, fbm(wx * 0.0019, wz * 0.0019, 2, 401));
  const crest = arete(wx * 0.0046, wz * 0.0046, 5, 433);
  // the front ridges are at full height 150 m in, so three or four ridgelines stand one behind another
  const rise = smooth(D0, D0 + 150, d), back = 1 - 0.7 * smooth(D0 + 270, D1, d);
  // the four roads leave through passes, and the range stays low behind the freight yard
  const lat = Math.abs(x) > HALF && Math.abs(z) <= HALF ? Math.abs(z) : Math.abs(z) > HALF && Math.abs(x) <= HALF ? Math.abs(x) : 1e9;
  const pass = 1 - 0.42 * smooth(170, 30, lat);
  const tall = (255 + 150 * massif) * pass * (1 - 0.5 * yardSector(x, z));
  return -14 + rise * back * tall * (0.42 + 0.58 * Math.pow(crest, 1.2)) + rise * (fbm(x * 0.02, z * 0.02, 3, 457) - 0.5) * 10;
}

/** The world material in the clear air of the far distance: no lamps out here, and its own haze. */
class RangeMaterial extends WorldMaterial {
  constructor() {
    super();
    const base = this.onBeforeCompile;
    this.onBeforeCompile = (sh, r) => {
      base.call(this, sh, r);
      // Distance alone pales the range toward the sky's deep blue; the yard's ground mist lies only
      // over its foot, so the summits stand clear above a hazed base. Rain thickens both.
      sh.fragmentShader = ('#define YARD_NO_LAMP\n' + sh.fragmentShader).replace('#include <fog_fragment>', /* glsl */ `{
  vec4 yf = yardFog(vFogWorld);
  float air = 1.0 - exp(-uFogX[2].z * 1.55 * vFogDepth);
  float fa = mix(air, max(air, yf.a), 0.3);
  vec3 deep = mix(yf.rgb, uFogX[3].rgb, 0.7);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, deep, min(fa, 0.94));
}`);
    };
  }
  override customProgramCacheKey() { return super.customProgramCacheKey() + '|range'; }
}

const FOREST = 0x22352d, FOREST2 = 0x31452f, MEADOW = 0x6d7550, ROCK = 0x7b766f, ROCK_DARK = 0x45423f, ROCK_RED = 0xa27f6c, SNOW = 0xeef2f8;
const _a = new THREE.Color(), _b = new THREE.Color();

/** Colour of the range at a point: forest, meadow, bedded rock, snow. */
function paint(out: THREE.Color, x: number, y: number, z: number, ny: number, nz: number, open: number) {
  const slope = 1 - ny;
  // rock: limestone in tilted beds, darker where it is steep, red toward the sandstone country
  const bed = Math.sin((y + 0.11 * x - 0.07 * z + 9 * fbm(x * 0.015, z * 0.015, 2, 61)) * 0.24);
  out.setHex(ROCK).lerp(_a.setHex(ROCK_DARK), clamp(0.28 + 0.3 * bed + 0.9 * smooth(0.25, 0.6, slope), 0, 1) * 0.75);
  out.lerp(_a.setHex(ROCK_RED), 0.5 * mesaSector(x, z));
  // forest climbs to a ragged tree line and thins on steep ground; meadow above it on the gentle slopes
  const tree = 138 + 46 * fbm(x * 0.006, z * 0.006, 2, 71);
  const gentle = smooth(0.5, 0.3, slope);
  const meadow = smooth(tree + 62, tree + 8, y) * gentle;
  out.lerp(_a.setHex(MEADOW), meadow * 0.85);
  const stand = smooth(tree + 14, tree - 22, y) * smooth(0.8, 0.58, slope) * smooth(0.2, 0.36, fbm(x * 0.021, z * 0.021, 3, 83));
  _a.setHex(FOREST).lerp(_b.setHex(FOREST2), fbm(x * 0.05, z * 0.05, 2, 89));
  out.lerp(_a, stand);
  // snow: a line that sits lower on faces turned from the midday sun, sheds off steep rock, and
  // runs down the gullies below it
  const north = -nz;
  const line = 204 + 44 * fbm(x * 0.004, z * 0.004, 2, 91) - 24 * north;
  const lies = smooth(0.72, 0.4, slope);
  const gully = smooth(line - 70, line - 6, y) * smooth(0.56, 0.74, fbm(x * 0.022, z * 0.022, 3, 97)) * 0.75;
  out.lerp(_a.setHex(SNOW), clamp(Math.max(smooth(line - 10, line + 20, y) * lies, gully * lies), 0, 1));
  // gullies and the feet of faces sit in their own shade at any hour; crests catch the sky
  out.multiplyScalar(open);
}

export function buildRanges(game: Game): THREE.Group {
  const group = new THREE.Group();
  group.name = 'far range';
  // one column of the grid: a point on the square's outline and the way out from it
  const cols: Array<[number, number, number, number]> = [];
  const N_SIDE = 64, N_ARC = 80;
  const sides = [[-HALF, HALF, 1, 0, 0, 1], [HALF, HALF, 0, -1, 1, 0], [HALF, -HALF, -1, 0, 0, -1], [-HALF, -HALF, 0, 1, -1, 0]];
  sides.forEach(([x, z, dx, dz, nx, nz], i) => {
    for (let j = 0; j < N_SIDE; j++) { const t = j / N_SIDE * HALF * 2; cols.push([x + dx * t, z + dz * t, nx, nz]); }
    const [, , , , nx2, nz2] = sides[(i + 1) % 4], ex = x + dx * HALF * 2, ez = z + dz * HALF * 2;
    for (let k = 0; k < N_ARC; k++) { const a = k / N_ARC * Math.PI / 2, c = Math.cos(a), s = Math.sin(a); cols.push([ex, ez, nx * c + nx2 * s, nz * c + nz2 * s]); }
  });
  const rows: number[] = [];
  for (let d = D0; d <= 481; d += 7) rows.push(d);
  rows.push(494, 510, 530, 554, 580, D1);

  const mat = new RangeMaterial();
  const SECTORS = 12, per = cols.length / SECTORS, c = new THREE.Color();
  let tris = 0;
  for (let s = 0; s < SECTORS; s++) {
    const pos: number[] = [], nor: number[] = [], col: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let j = 0; j <= per; j++) {
      const [bx, bz, nx, nz] = cols[(s * per + j) % cols.length];
      for (const d of rows) {
        const x = bx + nx * d, z = bz + nz * d, y = rangeH(x, z);
        const e = 3, hx0 = rangeH(x - e, z), hx1 = rangeH(x + e, z), hz0 = rangeH(x, z - e), hz1 = rangeH(x, z + e);
        const gx = (hx1 - hx0) / (2 * e), gz = (hz1 - hz0) / (2 * e);
        const l = Math.hypot(gx, 1, gz), ax = -gx / l, ay = 1 / l, az = -gz / l;
        pos.push(x, y, z); nor.push(ax, ay, az); uv.push(x * 0.05, z * 0.05);
        // how open the point is to the sky: above the ground 26 m around it on a crest, below it in a gully
        const w = 26, around = (rangeH(x - w, z) + rangeH(x + w, z) + rangeH(x, z - w) + rangeH(x, z + w)) / 4;
        paint(c, x, y, z, ay, az, clamp(0.8 + (y - around) * 0.045, 0.5, 1.12));
        col.push(c.r, c.g, c.b);
      }
    }
    const R = rows.length;
    for (let j = 0; j < per; j++) for (let r = 0; r < R - 1; r++) {
      const a = j * R + r, b = a + R;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
    tris += idx.length / 3;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('aLayer', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3).fill(T.FLAT), 1));
    g.setAttribute('aEmit', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3), 1));
    g.setIndex(idx);
    g.computeBoundingSphere(); g.computeBoundingBox();
    const m = new THREE.Mesh(g, mat);
    m.matrixAutoUpdate = false;
    group.add(m);
  }
  group.userData.tris = tris;
  game.scene.add(group);
  if (game.camera.far < FAR) { game.camera.far = FAR; game.camera.updateProjectionMatrix(); }
  game.addSystem({ update() { group.visible = !game.interior; } });
  return group;
}
