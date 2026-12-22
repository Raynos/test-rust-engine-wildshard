/** The keeper of the kites works inside a flower. Ten pieces of canvas
 * rise from the hoop, the two facing the shrine gathered out of her way. */
import type { MeshBuilder } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { bell, brass, PI, SIDES, TAU, V } from '../kitewick/craft.ts';
import { lantern } from '../kitewick/fittings.ts';
import { bone, cord, curtain, hide, honey, ink, oak, plain, sew, wine } from './thread.ts';

const step = TAU / 10;
const rose = 0xcd4560, jade = 0x266168;
const { sin, cos } = Math;
const hoop = (a: number, y: number, r: number) => V(sin(a) * r, y, cos(a) * r);

function petal(b: MeshBuilder, c: MeshBuilder, leaf: number, dye: number): void {
  const surface = (u: number, v: number, h = 0) => {
    const fold = sin(PI * u), wave = sin(3 * PI * u);
    const y = 3.637 - 1.334 * v - .187 * sin(PI * v) - .082 * v * fold + .036 * wave * sin(PI * v);
    const r = .174 + 2.073 * v - .093 * fold * v;
    return hoop((leaf + u) * step, y + .8 * h, r + .54 * h);
  };
  sew(c, 6, 6, surface, dye);
  const front = leaf < 1;
  const eave = (u: number, t: number) => {
    const p = surface(u, 1);
    const scallop = sin(PI * u);
    return hoop((leaf + u) * step, p.y - t * (.107 + (front ? .083 : .183) * scallop),
      Math.hypot(p.x, p.z) + .047 * t + .028 * t * sin(u * TAU * 3));
  };
  sew(c, 6, 2, eave, wine, .124, .79, true);
  const mid = detail(c, 'near');
  // Framed petals taper into points beneath a band of gilt.
  for (const [scale, tint, h] of [[1, wine, .022], [.806, honey, .049], [.634, rose, .067]]) {
    sew(c, 4, 4, (u, v) => {
      const width = .427 * Math.pow(sin(v * PI * .612), 1.38);
      const pos = .917 - (.585 * (1 - v) + .059 * Math.abs(2 * u - 1) * v) * scale;
      return surface(.5 + (2 * u - 1) * (.013 + scale * width), pos, h);
    }, tint, .014, 1);
  }
  sew(c, 6, 1, (u, v) => surface(u, .936 + .039 * v, .02), honey, .02, .93);
  mid();
  const fix = detail(b, 'near');
  for (let j = 0; j < 5; j++) b.pole(surface(0, j / 5), surface(0, (j + 1) / 5), .024, 4, cord);
  b.pole(hoop(leaf * step, 2.271, 1.74), surface(0, 1), .041, 5, oak);
  const knot = surface(0, 1);
  b.blob(.063, .094, .063, 0, brass, knot.x, knot.y, knot.z);
  if (!front) {
    const hanging = detail(c, 'throughMid');
    const tip = eave(.5, 1);
    sew(c, 3, 8, (u, v) => {
      const width = (u - .5) * (.116 - .065 * v);
      const f = (leaf + .5) * step;
      return V(tip.x + cos(f) * width + .171 * v, tip.y - .429 * v,
        tip.z - sin(f) * width + sin(TAU * v) * .045);
    }, leaf % 2 ? honey : jade, .537, .98, true);
    hanging();
  }
  fix();
}

function bay(k: Kit, s: number, i: number): void {
  const { b, cloth: c } = k;
  const a = step * i;
  const root = hoop(a, -.12, 1.873);
  const row = hoop(a, 2.286, 1.873);
  const next = hoop(a + step, 2.286, 1.873);
  if (i !== 0) b.pole(root, row, .056, 6, oak);
  b.pole(row, next, .067, 5, oak);
  if (i === 0) return;
  const close = detail(b, 'near');
  b.push().translate(root.x, 0, root.z);
  b.cyl(.076, .089, .213, 7, hide, 0, .175, 0);
  b.cyl(.089, .078, .11, 7, brass, 0, 2.11, 0);
  b.ring(.058, .018, 4, 6, cord, 0, .418, 0);
  b.pop();
  close();
  if (i < 1) return;
  const wall = (u: number, v: number, offset = 0) => {
    const fold = sin(PI * u) * sin(PI * v);
    return hoop(a + step * u, 2.267 - v * 2.149,
      1.807 + .114 * v + .072 * fold + .041 * sin(3 * TAU * u) * fold + offset);
  };
  sew(c, 8, 4, wall, i % 2 ? bone : 0xf8aa86, .043, .58);
  const trim = detail(c, 'throughMid');
  sew(c, 8, 2, (u, v) => wall(u, .803 + v * .17, .039), jade, .014);
  sew(c, 8, 1, (u, v) => wall(u, .798 + v * .037, .053), honey, .014);
  trim();
  // Little embroidered suns are pieced from the same scraps as the
  // large kite inside.
  if (i % 2 === 0) {
    const lace = detail(c, 'near');
    for (let strip = 0; strip < 4; strip++) {
      const angle = PI * .5 * strip;
      for (const [d, offset, shade] of [[1, .04, wine], [.75, .052, honey]]) {
        const at = (u: number, v: number) => wall(.5 + d * (cos(angle) * u + sin(angle) * v) * .271,
          .498 + d * (-sin(angle) * u + cos(angle) * v) * .16, offset);
        c.quad(at(.08, 0), at(.4, .32), at(1.09, 0), at(.4, -.32), plain(shade));
      }
    }
    lace();
  }
  const p = hoop(a + step / 2, 1.21, 1.774);
  k.solid(p.x * s, p.y * s, p.z * s, .597 * s, 1.1 * s, .061 * s, 'cloth', a + step / 2);
}

function work(k: Kit, s: number): void {
  const b = k.b;
  // Counter faces the bird rack. A lengths book and a bowl of bright
  // yarns lie beside the reed basket and a kite with a waiting tail.
  b.box(2.32, .079, .684, oak, 0, .808, .144);
  b.box(1.932, .504, .345, hide, 0, .459, .138);
  k.solid(0, .505 * s, .072 * s, 1.111 * s, .329 * s, .404 * s);
  const mid = detail(b, 'throughMid');
  for (const side of SIDES) {
    for (const z of [-.084, .354]) b.box(.119, .613, .089, oak, side * .966, .489, z);
    b.push().translate(side * 1.126, .182, .424).rotateY(-side * .458);
    b.lathe([[.184, 0], [.203, .047], [.234, .382], [.228, .424], [.21, .433], [.204, .36]], 11, cord);
    b.cyl(.216, .215, .014, 11, hide, 0, .36, 0);
    for (let i = 0; i < 5; i++) {
      const a = i * 2.398;
      const heel = V(.042 * sin(a), .315, .042 * cos(a));
      const tip = V(.242 * sin(a), .635 + i * .055, .263 * cos(a));
      b.pole(heel, tip, .019, 5, oak);
      b.pole(heel.clone().lerp(tip, .56), heel.clone().lerp(tip, .91), .036, 5,
        plain([wine, honey, jade, rose, ink][i]));
    }
    const near = detail(b, 'near');
    for (let i = 0; i < 6; i++) b.ring(.204 + .006 * i, .014, 4, 10, oak, 0, .045 + .072 * i, 0);
    near();
    b.pop();
  }
  b.box(.368, .048, .295, hide, .207, .871, .229);
  b.box(.343, .046, .277, plain(bone), .21, .909, .232);
  b.box(.368, .013, .294, plain(jade), .207, .939, .229);
  b.lathe([[.094, 0], [.166, .075], [.191, .105], [.184, .124], [.171, .116], [.121, .039]], 10, brass, -.621, .849, .187);
  for (let i = 0; i < 5; i++) b.blob(.072, .069, .072, 1, plain([rose, jade, honey, wine, bone][i]),
    -.626 + .09 * cos(2.398 * i), .967 + .021 * (i % 2), .186 + .082 * sin(2.398 * i));
  const fine = detail(b, 'near');
  b.box(1.864, .067, .181, oak, 0, .283, .295);
  b.box(1.873, .088, .159, oak, 0, .697, .295);
  b.box(2.239, .012, .012, brass, 0, .788, .489);
  for (const side of SIDES) {
    b.box(.281, .258, .157, oak, .631 * side, .5, .249);
    b.cyl(.023, .022, .061, 7, brass, .631 * side, .427, .35);
    b.torus(.052, .009, 4, 8, brass, .631 * side, .449, .363);
    b.box(.028, .432, .142, brass, .871 * side, .464, .282);
  }
  b.push().translate(0, .486, .35).rotateZ(PI / 4);
  b.box(.234, .234, .083, oak);
  b.box(.177, .177, .052, brass, 0, 0, .053);
  b.box(.127, .127, .036, plain(jade), 0, 0, .079);
  b.pop();
  b.box(.035, .119, .305, hide, .293, .899, .229);
  b.pole(V(-.334, .869, .361), V(-.038, .869, .211), .015, 5, oak);
  for (let i = 0; i < 4; i++) {
    const x = .583 + .126 * (i % 2), z = .156 + .142 * Math.floor(i / 2);
    b.cyl(.049, .049, .128, 7, plain([honey, rose, jade, wine][i]), x, .863, z);
    for (const y of [.852, .982]) b.cyl(.062, .062, .016, 7, oak, x, y, z);
  }
  fine();
  mid();
  lantern(b, -.716, 1.518, -.634, .91, 0xffb141);
  b.cyl(.014, .014, 1.19, 4, cord, -.716, 1.785, -.634);
  k.light(-.716 * s, 1.52 * s, -.634 * s, .913 * s, 0xffb444);
}

function tail(k: Kit): void {
  const { b, cloth: c } = k;
  // A kite in the stand has one long golden bridle. Its balancing bows
  // and the spindles below it use the same four kinds of yarn.
  const silks = [jade, rose, honey, wine];
  const center = V(.536, 1.429, -.849);
  const tips = [V(.22, 2.281, -.714), V(1.089, 1.761, -.824), V(.842, .713, -.936), V(-.138, 1.288, -.814)];
  for (let i = 0; i < 4; i++) {
    const a = tips[i], d = tips[(i + 1) % 4];
    b.pole(a, d, .022, 4, oak);
    b.pole(a, center, .019, 4, cord);
    c.tri(a, d, center, plain(silks[i]));
    const inner = center.clone().lerp(a, .49);
    inner.z += .037;
    const inner2 = center.clone().lerp(d, .49);
    inner2.z += .037;
    c.tri(inner, inner2, center.clone().add(V(0, 0, .057)), plain(bone));
  }
  b.pole(tips[0], V(.189, 2.745, -.717), .011, 4, cord);
  const mid = detail(b, 'throughMid');
  let prev = tips[1];
  for (let i = 0; i < 7; i++) {
    const a = V(1.081 + .14 * sin(i), 1.628 - .182 * i, -.724 + .039 * i);
    b.pole(prev, a, .011, 4, cord);
    for (const d of SIDES) c.tri(a, a.clone().add(V(d * .102, -.045, -.018)), a.clone().add(V(d * .083, .042, .076)),
      plain(silks[i % 4], .063));
    prev = a;
  }
  mid();
}

export function keeper(k: Kit, dye: number, s: number): void {
  const { b, cloth: c, walk } = k;
  // Glancing contact on the lip of the canopy and a one-step threshold.
  // The broad cap on Mossback slopes upward at the doorway.
  b.cyl(1.964, 1.784, .623, 10, oak, 0, -.451, 0);
  b.cyl(1.983, 1.967, .067, 10, hide, 0, .113, 0);
  walk.push().scale(s);
  walk.cyl(1.959, 1.851, .55, 10, { color: 0 }, 0, -.374, 0);
  walk.cyl(1.113, 2.19, .544, 10, { color: 0 }, 0, 2.241, 0, true);
  walk.cyl(.18, 1.113, .844, 10, { color: 0 }, 0, 2.785, 0, true);
  walk.pop();

  for (let i = -1; i <= 8; i++) {
    petal(b, c, i, i % 2 ? dye : rose);
    bay(k, s, i);
  }
  b.lathe([[.36, 3.44], [.342, 3.555], [.179, 3.654], [.071, 3.852], [.038, 4.032]], 10, brass);
  b.blob(.124, .228, .126, 1, plain(jade), 0, 3.881, 0);
  b.blob(.074, .107, .073, 0, brass, 0, 4.102, 0);
  b.pole(V(-1.163, 2.198, 1.592), V(1.163, 2.198, 1.592), .064, 6, oak);
  for (const side of SIDES) curtain(b, c, side, 0xb1324b, 1.185, 2.181, 1.572, honey, .352);

  const mid = detail(b, 'throughMid');
  b.box(1.484, .023, 1.388, plain(jade, 0), 0, .193, 1.053);
  for (const z of [.445, 1.51, 1.64]) b.box(1.452, .017, .048, plain(honey, 0), 0, .209, z);
  for (const side of SIDES) {
    b.box(.043, .013, 1.087, plain(bone, 0), side * .638, .212, 1.043);
    b.cyl(.014, .014, .198, 4, cord, side * 1.355, 2.091, 1.732);
    bell(b, side * 1.355, 1.925, 1.732, .228);
  }
  const trim = detail(b, 'near');
  for (let i = -16; i <= 16; i++) b.box(.028, .019, .118, plain(i % 3 ? bone : honey, 0), i * .043, .189, 1.78);
  for (let i = -3; i <= 3; i++) {
    b.push().translate(.145 * i, .215, 1.134).rotateY(PI * .25);
    b.box(.092, .009, .092, plain(i % 2 ? honey : bone, 0));
    b.pop();
  }
  trim();
  mid();
  work(k, s);
  tail(k);
  const sail = (u: number, v: number) => V(v * 1.15, 4.016 - u * .275 - .29 * v, .207 * sin(v * 5.31));
  sew(c, 2, 7, sail, rose, .51, .96, true);
}
