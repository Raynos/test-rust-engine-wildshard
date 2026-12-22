import * as THREE from 'three';
import { mulberry32 } from '../../core/math.ts';
import { latheGeo, M, S, tubeGeo } from './kit.ts';
import type { Area, Batch, curve } from './kit.ts';
import { barrel } from './furniture.ts';
import { BRASK_ANVIL, BRASK_FURNACE } from '../townTrades.ts';

const firedStone = { surf: S.STONE, ground: null };
const metal = { surf: S.METAL, ground: null };
const timber = { surf: S.WOOD, ground: null };
const leather = { surf: S.CLOTH, ground: null };
const iron = 0x45413e;
const burnished = 0x82746a;

function anvil(b: Batch) {
  b.cyl(1.9, -.06, 1.3, .291, .331, .624,
    { ...timber, color: 0x59422e, color2: 0x876040, seg: 9 });
  b.cyl(1.9, .126, 1.3, .34, .337, .065, { ...metal, color: iron, seg: 9, open: true });
  b.cyl(1.9, .428, 1.3, .323, .319, .062, { ...metal, color: iron, seg: 9, open: true });
  b.box(1.9, .527, 1.28, .258, .09, .389, { ...metal, color: iron, taper: .11 });
  b.box(1.9, .604, 1.28, .191, .185, .314, { ...metal, color: iron });
  b.box(1.9, .744, 1.289, .261, .102, .693,
    { ...metal, color: 0x555351, color2: 0x76706b, taper: .064 });
  b.box(1.91, .845, 1.253, .283, .021, .621, { ...metal, color: burnished });
  b.beam(1.9, .787, 1.593, 1.9, .824, 1.956, .105, { ...metal, color: iron, t2: .018, round: true });
  b.box(1.9, .857, 1.058, .048, .006, .05, { surf: S.VOID, color: 0x181110, ground: null });
  b.box(BRASK_ANVIL.strikeX - BRASK_FURNACE.x, .867, 1.324, .128, .017, .523,
    { ...metal, color: 0x57494b, color2: 0xc96c43, ry: -.12 });
}

function bellows(b: Batch) {
  b.frame(-1.36, .071, .27, .621, () => {
    const foot = [[-.37, 0, -.224], [-.47, 0, -.10], [-.43, 0, .17], [-.12, 0, .241], [.37, 0, .072],
      [.395, 0, -.058], [-.071, 0, -.226], [-.37, 0, -.224]];
    b.box(-.069, .025, 0, .762, .068, .463, { ...timber, color: 0x62462e, taper: .07, rz: .034 });
    for (let i = 0; i < 5; i++) {
      const y = .097 + i * .045;
      const outline = foot.map(([px, , pz]) => new THREE.Vector3(px * (i % 2 ? 1 : .93),
        y + (px + .35) * (.027 - i * .014), pz * (i % 2 ? 1 : .86)));
      b.add(tubeGeo(outline, .027, 4, { caps: false }), null,
        { ...leather, color: i % 2 ? 0x51372e : 0x7a573f });
    }
    b.box(-.049, .289, 0, .753, .057, .432, { ...timber, color: 0x855e3e, color2: 0xa48057, rz: -.081 });
    b.beam(-.285, .342, 0, -.679, .409, 0, .032, { ...timber, color: 0x60442f, round: true });
    b.beam(.351, .16, 0, .704, .161, .04, .045,
      { ...metal, color: iron, t2: .031, round: true });
  });
}

function coals(b: Batch, x: number, y: number, z: number, n: number, spread: number, hot: boolean) {
  const r = mulberry32(0x78ec57c ^ Math.round(17 * x + 451 * z));
  const fragment = new THREE.IcosahedronGeometry(.11, 0);
  for (let i = 0; i < n; i++) {
    const dx = (r() - .5) * spread;
    const dz = (r() - .5) * spread * .75;
    const scale = .35 + .71 * r();
    const lit = hot && r() > .35;
    b.add(fragment, M(x + dx, y + (.05 + scale * .022) * (1 - Math.abs(dx) / spread), z + dz,
      r() * 6, r() * .6, r() * .75, [scale * 1.36, scale * .81, scale]), {
      surf: lit ? S.CARBON : S.STONE, ground: null,
      color: lit ? 0x66301b : [0x242120, 0x342823, 0x272627][i % 3],
    });
  }
  fragment.dispose();
}

export function braskForge(A: Area, detail: Batch) {
  const { x, z } = BRASK_FURNACE;
  const y = A.h(x, z), b = A.props;
  b.frame(x, y, z, 0, () => {
    b.box(0, -.23, -.166, 1.87, .597, 1.31, {
      ...firedStone, color: 0x665349, color2: 0x9f7e64, ao: .28, taper: .112,
    });
    b.box(0, .337, -.386, 1.64, .735, .847,
      { ...firedStone, color: 0x594a41, color2: 0x69605a, taper: .039 });
    for (const s of [-1, 1]) b.box(.608 * s, .326, .342, .526, .699, .947,
      { ...firedStone, color: 0x746054, color2: 0x786053, taper: .03, ry: s * .019 });
    b.box(0, .908, -.012, 1.65, .48, 1.49,
      { ...firedStone, color: 0x594943, color2: 0x8d7364, taper: .119 });
    b.box(0, .379, .113, .837, .505, .073, { color: 0x241514, surf: S.VOID, ground: null });
    b.box(0, .365, .573, 1.308, .071, .585, { ...firedStone, color: 0x776358, taper: .047 });
    b.box(0, .42, .56, .739, .092, .328,
      { color: 0xc16e36, surf: S.CARBON, ground: null, ry: -.015, taper: .19 });
    for (let i = 0; i < 10; i++) {
      const course = .247, footing = 1.292 + i * course;
      b.cyl(-.012 * i, footing, -.209 - i * .011, .389 - i * .011, .421 - i * .012, course + .017,
        { ...firedStone, color: [0x8a6c5a, 0x685449, 0x7c6357][i % 3], seg: i % 3 === 0 ? 8 : 7, ry: i * .025 });
    }
    b.cyl(-.127, 3.748, -.32, .359, .298, .098, { ...firedStone, color: 0x69554b, seg: 8, open: true });
    b.cyl(-.137, 3.8, -.326, .331, .309, .106, { ...firedStone, color: 0x25201c, seg: 8, open: true });
    anvil(b);
    barrel(b, 2.9, 0, .2, 1.05);
    b.cyl(2.9, .806, .2, .26, .263, .008, { surf: S.GLASS, ground: null, color: 0x2a4a4d, seg: 10 });
    for (let i = 0; i < 5; i++) b.beam(
      2.2 + i * .077, .02, -1.20, 2.31 + i * .071, 1.51 - i * .06, -.8, .022,
      { ...metal, color: [iron, burnished][i % 2] },
    );
  });

  detail.frame(x, y, z, 0, () => {
    const r = mulberry32(0x5a177e);
    for (let i = 0; i < 9; i++) {
      const a = (i + .5) * Math.PI / 9;
      const px = .516 * Math.cos(a), py = .528 + .505 * Math.sin(a);
      detail.box(px, py, .733 + .026 * r(), .164 + .021 * r(), .186, .312,
        { ...firedStone, color: [0x96745c, 0x8e6d5c, 0x6d5549][i % 3], rz: a - Math.PI / 2,
          ry: .028 * (r() - .5), taper: .139 });
    }
    for (const s of [-1, 1]) for (let i = 0; i < 2; i++) {
      detail.box(s * (.512 + .118 * i), .427 + i * .203, .816, .264, .161, .161,
        { ...firedStone, color: i ? 0x74584a : 0x8c7563, rz: s * .017, taper: .11 });
    }
    coals(detail, 0, .49, .56, 22, .67, true);
    coals(detail, -1.56, -.03, -.89, 27, .97, false);
    bellows(detail);

    for (const s of [-1, 1]) {
      const px = 2.374 + s * .091;
      detail.beam(px, .316, .85, px + s * .087, .119, .528, .019, { ...metal, color: burnished });
      detail.beam(px, .316, .85, px - s * .095, .738, 1.02, .021, { ...metal, color: iron });
    }
    detail.cyl(2.374, .316, .85, .029, .029, .027, { ...metal, color: burnished, seg: 7, rx: Math.PI / 2 });
  });
  A.solid(x, y + .8, z, .95, .9, .85);
  A.solid(BRASK_ANVIL.x, A.h(BRASK_ANVIL.x, BRASK_ANVIL.z) + .4, BRASK_ANVIL.z, .35, .45, .4);
}

export function wellHead(A: Area, detail: Batch) {
  const x = -11.2, z = 13.4, y = A.h(x, z);
  A.props.frame(x, y, z, .4, () => {
    const b = A.props;
    const coping: [number, number][] = [[1.224,-.282],[1.259,-.13],[1.218,.14],
      [1.166,.37],[1.135,.704],[1.17,.788],[1.24,.809],[1.244,.887],
      [1.204,.939],[.858,.939],[.826,.904],[.833,.788],[.872,.749],[.915,.254]];
    b.add(latheGeo(coping, 14), null, {
      ...firedStone, color: 0x97795c, color2: 0xa68b6a, ground: y, ao: .18,
    });
    b.cyl(0, .3, 0, 1, 1, .05, { color: 0x10343c, surf: S.GLASS, seg: 12, ground: null });
    for (const s of [-1, 1]) {
      for (const t of [-1, 1]) {
        b.beam(s * 1.456, -.176, t * .543, s * 1.211, 3.005, t * .075, .086,
          { ...timber, color: 0x6b4e35, color2: 0x967047, t2: .058, round: true });
      }
      b.beam(s * 1.392, .52, -.446, s * 1.418, .414, .498, .075, {
        ...timber, color: 0x6b4a30, color2: 0x89603d, round: true,
      });
    }
    b.beam(-1.401, 2.876, 0, 1.386, 2.876, 0, .073, {
      ...timber, color: 0x694730, color2: 0xa67b51, round: true,
    });
    b.add(new THREE.TorusGeometry(.407, .065, 6, 16), M(-.796, 2.876, 0, Math.PI / 2),
      { ...timber, color: 0x8c663f, color2: 0xaa8154 });
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      b.beam(-.796, 2.876, 0, -.795, 2.876 + .381 * Math.sin(a), .381 * Math.cos(a), .052,
        { ...timber, color: 0x7a5539, color2: 0xa0744a, round: true });
    }
    b.beam(-.796, 3.004, .38, -1.07, 3.004, .383, .051,
      { ...timber, color: 0xa17142, round: true });
    b.beam(.112, 2.866, .058, .112, 1.082, .073, .014,
      { ...timber, color: 0xb39160, round: true });
    barrel(b, .112, .741, .073, .42);
    b.add(new THREE.TorusGeometry(.126, .011, 5, 13, Math.PI), M(.112, 1.042, .073),
      { ...metal, color: burnished });
  });
  detail.frame(x, y, z, .4, () => {
    for (let j = 0; j < 3; j++) {
      const y0 = -.011 + j * .251, r = 1.221 - .045 * j;
      for (let i = 0; i < 14; i++) {
        const a = i * Math.PI / 7 + j * .219;
        detail.frame(Math.sin(a) * r, y0, Math.cos(a) * r, a, () => {
          const w = .519 - .022 * j + .039 * Math.cos(i * 21.3 + j * 6);
          detail.box(0, 0, -.026, w, .237, .126, { ...firedStone,
            color: [0x9a7758,0xab8967,0x957353,0xb29372][(i + 2 * j) % 4], taper: .055,
            rz: .039 * Math.sin(i * 7 + j), ry: .028 * Math.cos(j - i),
          });
        });
      }
    }
    const r = mulberry32(0xd4b033);
    for (let i = 0; i < 12; i++) {
      const span = Math.PI / 6, start = i * span + .004 + r() * .009;
      const end = (i + 1) * span - .004 - r() * .011;
      const layers = [
        [.872 + r() * .021, .947 + r() * .017], [1.226 + r() * .026, .969 + r() * .021],
        [1.204 + r() * .021, .883 + r() * .015], [.839 + r() * .026, .903 + r() * .013],
      ];
      const points: number[] = [], triangles: number[] = [];
      for (const a of [start, (start + end) * .5, end]) {
        for (const [radius, height] of layers) points.push(radius * Math.sin(a), height, radius * Math.cos(a));
      }
      for (let k = 0; k < 2; k++) for (let j = 0; j < 4; j++) {
        const a = k * 4 + j, q = k * 4 + (j + 1) % 4;
        triangles.push(a, q, a + 4, q, q + 4, a + 4);
      }
      triangles.push(0, 3, 1, 1, 3, 2, 8, 9, 11, 9, 10, 11);
      const indexed = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
      indexed.setIndex(triangles);
      const wedge = indexed.toNonIndexed();
      wedge.computeVertexNormals();
      detail.add(wedge, null, { ...firedStone, color: [0x9d7e5e,0xb59671,0xa68969,0xa78360][i % 4] });
      wedge.dispose();
      indexed.dispose();
    }
    for (const s of [-1, 1]) {
      const peg = s * 1.19;
      detail.cyl(peg, 2.877, .001, .096, .098, .045, { ...metal, color: 0x54463b, seg: 7, rz: s * Math.PI / 2 });
      for (let i = 0; i < 3; i++) detail.cyl(s * (1.215 - i * .006), 2.82 + i * .045, 0,
        .086, .084, .031, { ...timber, color: i === 1 ? 0x9a754d : 0xbaa071, seg: 7, close: true });
    }
    for (let i = 0; i < 7; i++) {
      const ax = .061 + .014 * i;
      detail.add(new THREE.TorusGeometry(.089, .008, 4, 9), M(ax, 2.876, 0, Math.PI / 2),
        { ...timber, color: i === 2 ? 0x8b6042 : 0xbe9a68, close: true });
    }
  });
  A.post(x, y, z, 1, 1.3);
  A.interact('well_lastwater', 'well', x, z, 'Drink from the last well', { radius: 2.8 });
}
