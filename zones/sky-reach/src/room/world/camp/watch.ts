/** The watch flies a two-tailed signal. Open side shades face the
 * prevailing wind. The teal stores use the same frame without a mast. */
import type { MeshBuilder } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { brass, PI, SIDES, TAU, V } from '../kitewick/craft.ts';
import { lantern } from '../kitewick/fittings.ts';
import { bone, cord, curtain, hide, honey, ink, iron, oak, peg, plain, sew, wine } from './thread.ts';

const { sin, cos } = Math;

function ridge(b: MeshBuilder, c: MeshBuilder, dye: number, trader: boolean): void {
  const peak = trader ? 2.407 : 2.716;
  const cloth = trader ? 0xebca83 : 0x532038;
  for (const d of SIDES) {
    const at = (u: number, v: number, h = 0) => {
      const dip = .089 * sin(PI * u) + .079 * sin(PI * v);
      const curl = .042 * cos(6 * PI * u) * sin(PI * v);
      const sweep = (trader ? .711 : .29) * u ** 5;
      const x = d * (1.874 * v + h * .49);
      const y = peak + (1.677 - peak) * v - dip + curl + h * .87 + (trader ? .179 * u : 0);
      return V(x, y, -1.814 + 3.571 * u + sweep);
    };
    const piece = (u: number, v: number, h = 0) => at(u, v, h);
    for (let i = 0; i < 5; i++) {
      sew(c, 4, 5, (u, v) => piece((i + u) / 5, v),
        i === 4 || i === 0 ? cloth : i % 2 && trader ? bone : dye, .042, .835);
    }
    const hem = detail(c, 'near');
    for (const [width, bias, shade] of [[.035, .196, honey], [.033, .779, honey]]) {
      sew(c, 1, 6, (u, v) => piece(bias + u * width, v, .024), shade, .018, 1);
    }
    // Broken chevrons cut from the same braid as the signal.
    if (!trader) for (const a of SIDES) {
      for (const [tint, rise, offset] of [[cloth, .049, .063], [bone, .077, 0]]) {
        sew(c, 5, 1, (u, v) => piece(.5 + a * .215 * u, .614 - .275 * u + .059 * v + offset, rise),
          tint, .024, .91);
      }
    }
    for (let i = 0; i < 11; i++) {
      const tag = (u: number, v: number) => {
        const p = at((i + u) / 11, 1);
        p.y -= v * (.152 + (trader ? .119 * sin(u * PI) : .067 * (u < .5 ? u : 1 - u)));
        p.x += d * v * .042;
        return p;
      };
      sew(c, 4, 2, tag, i % 2 ? dye : cloth, .152, .88, true);
    }
    hem();
    const stay = detail(b, 'near');
    for (const u of [0, 1]) {
      const edge = at(u, 1);
      peg(b, V(d * 2.384, .098, edge.z * 1.092), edge);
      for (let i = 0; i < 5; i++) b.pole(at(u, i / 5), at(u, (i + 1) / 5), .028, 4, cord);
    }
    stay();
    const top = V(1.484 * d, peak, 1.56);
    for (const f of [-1, 1]) {
      const rise = .164 * Number(trader && f > 0);
      const post = V(top.x, 1.792 + rise, top.z * f);
      b.pole(V(post.x, -.324, post.z), post, .073, 6, oak);
      b.pole(post, V(0, peak - .076 + rise, post.z), .057, 5, oak);
      const close = detail(b, 'near');
      b.push().translate(post.x, 0, post.z);
      b.cyl(.107, .122, .342, 6, iron, 0, -.19, 0);
      b.cyl(.086, .089, .068, 8, brass, 0, .126, 0);
      b.cyl(.088, .09, .117, 8, hide, 0, 1.532 + rise, 0);
      b.ring(.092, .016, 4, 9, cord, 0, 1.527 + rise, 0);
      b.pop();
      close();
    }
    // Fold a separate triangular gable beneath the front and rear stays.
    for (const t of [0, 1]) {
      const z = t ? 1.561 : -1.578;
      const rise = t && trader ? .166 : 0;
      const y = 1.658 + rise;
      c.tri(V(0, peak + rise, z), V(1.64 * d, y, z), V(0, y, z), plain(cloth));
      const band = detail(c, 'throughMid');
      c.tri(V(0, peak + rise - .058, z + (t ? .018 : -.018)), V(d * .429, y, z + (t ? .018 : -.018)),
        V(0, y, z + (t ? .018 : -.018)), plain(honey));
      band();
    }
  }
  b.pole(V(0, peak, -1.99), V(0, peak + (trader ? .171 : 0), trader ? 2.62 : 2.25), .067, 7, oak);
  if (!trader) {
    b.cyl(.04, .061, 1.38, 6, oak, 0, peak - .063, -.97);
    b.blob(.083, .107, .081, 0, brass, 0, peak + 1.34, -.97);
    for (const side of SIDES) {
      sew(c, 2, 11, (u, v) => V(.237 * v + .074 * sin(PI * 2 * v), peak + 1.117 - u * .213
        + side * (.105 + .193 * v) + .108 * sin(v * TAU), -.97 - v * (1.365 + .437 * Number(side > 0))),
      side > 0 ? dye : honey, .782, .96, true);
    }
  }
}

function shutters(b: MeshBuilder, c: MeshBuilder, d: number, dye: number, trader: boolean): void {
  const height = trader ? 1.772 : 1.685;
  const side = (u: number, v: number, offset = 0) => {
    const fold = (.042 + .026 * sin(u * TAU * 4)) * sin(v * PI);
    return V(d * (1.462 + fold + .159 * v + offset), height - (height + .421) * v, -1.555 + 3.121 * u);
  };
  const cut = (u: number, v: number, du: number, dv: number, tint: number) =>
    sew(c, 6, 4, (x, y) => side(u + x * du, v + y * dv), tint, .042, .76);
  cut(0, 0, .256, 1, dye);
  cut(.256, 0, .488, .107, dye);
  cut(.744, 0, .256, 1, dye);
  cut(.256, .411, .488, .589, dye);
  const mid = detail(c, 'throughMid');
  sew(c, 9, 1, (u, v) => side(u, .662 + .163 * v, .044), trader ? ink : wine, .014, .649);
  sew(c, 9, 1, (u, v) => side(u, .604 + .061 * v, .039), honey, .014);
  mid();
  const y = height - .221;
  for (const t of SIDES) {
    b.box(.081, .738, .082, oak, d * 1.539, y - .307, t * .716);
    b.box(.097, .062, 1.561, oak, d * 1.532, y - .316 + .31 * t, 0);
  }
  // The reed blind is partly drawn across a real opening.
  const window = detail(b, 'throughMid');
  for (let i = 0; i < (trader ? 3 : 5); i++) {
    b.push().translate(d * 1.532, y - .081 - i * .107, 0).rotateZ(d * .621);
    b.box(.124, .041, 1.398, i % 2 ? oak : hide);
    b.pop();
  }
  b.pole(V(d * 1.564, y + .056, -.831), V(d * 1.564, y + .056, .831), .076, 7, plain(bone));
  for (const z of [-.553, .513]) {
    b.cyl(.011, .011, .556, 4, cord, d * 1.605, y - .543, z);
    b.pole(V(d * 1.564, y + .056, z), V(d * 1.564, y + .056, z + .062), .083, 6, hide);
  }
  window();
}

function plans(b: MeshBuilder, trader: boolean): void {
  b.box(2.847, .237, 3.08, oak, 0, -.028, 0);
  b.box(2.267, .543, .622, hide, 0, .39, 1.146);
  b.box(2.382, .097, .781, oak, 0, .666, 1.146);
  const mid = detail(b, 'throughMid');
  for (const d of SIDES) {
    b.box(.117, .646, .687, oak, d * .966, .372, 1.157);
    b.box(.049, .372, .704, iron, d * .303, .445, 1.132);
    b.box(.341, .237, .061, oak, d * .604, .432, 1.441);
    b.torus(.054, .013, 3, 7, brass, d * .604, .414, 1.493);
  }
  if (trader) {
    for (let i = 0; i < 4; i++) {
      b.push().translate(-.717 + i * .462, .711, 1.151).rotateY(.242 - i * .171);
      if (i % 2) {
        b.box(.342, .242, .431, plain(i === 1 ? honey : bone), 0, .122, 0);
        b.box(.037, .255, .443, hide, 0, .122, 0);
        b.box(.354, .255, .034, cord, 0, .122, 0);
      } else {
        b.lathe([[.129, 0], [.192, .213], [.162, .314], [.108, .349], [.108, .426]], 9, plain(i ? ink : wine));
        b.cyl(.116, .109, .033, 8, brass, 0, .419, 0);
        b.cyl(.193, .19, .038, 9, plain(bone), 0, .192, 0, true);
      }
      b.pop();
    }
  } else {
    b.push().translate(-.08, .722, 1.21).rotateY(.083);
    b.box(.688, .015, .516, plain(bone, 0));
    for (const d of SIDES) {
      b.pole(V(d * .361, .028, -.264), V(d * .361, .028, .264), .044, 8, plain(bone, 0));
      b.torus(.044, .013, 3, 8, hide, d * .361, .027, .17);
    }
    const chart = detail(b, 'near');
    for (let i = 0; i < 5; i++) {
      const x = -.22 + i * .101, z = sin(i * 2.14) * .138;
      b.cyl(.047, .047, .005, 6, plain(i % 2 ? ink : wine), x, .011, z);
      b.cyl(.021, .01, .073, 6, brass, x, .014, z);
    }
    b.pole(V(.451, .018, .107), V(.682, .018, .168), .016, 5, oak);
    chart();
    b.pop();
    b.push().translate(-.791, .72, 1.062).rotateY(.74).rotateZ(-.34);
    b.pole(V(0, -.028, -.189), V(0, -.028, .293), .074, 9, hide);
    b.pole(V(0, -.028, .239), V(0, -.028, .311), .087, 9, brass);
    b.pole(V(0, -.028, .306), V(0, -.028, .319), .069, 9, iron);
    b.pop();
  }
  mid();
}

export function watch(k: Kit, dye: number, s: number, trader: boolean): void {
  const { b, cloth: c } = k;
  const lintel = trader ? 1.804 : 1.663;
  const backing = trader ? 0x224452 : 0x602236;
  ridge(b, c, dye, trader);
  for (const d of SIDES) {
    shutters(b, c, d, dye, trader);
    curtain(b, c, d, dye, 1.514, lintel, 1.577, honey, .269);
  }
  // A folded rain flap protects the rear stores.
  sew(c, 14, 5, (u, v) => V((u - .5) * (2.94 + .16 * v), 1.738 - v * 2.124,
    -1.564 - v * .095 - .053 * sin(PI * v) * sin(TAU * 5 * u)), backing, .04, .588);
  const apron = detail(c, 'throughMid');
  sew(c, 8, 3, (u, v) => V((u - .5) * 1.742, 1.431 - v * .666,
    -1.652 - v * .198 - .032 * sin(TAU * u)), dye, .052, .919, true);
  apron();
  b.pole(V(-1.651, lintel, 1.577), V(1.651, lintel, 1.577), .071, 6, oak);
  b.pole(V(-1.541, 1.661, -1.577), V(1.541, 1.661, -1.577), .069, 6, oak);
  plans(b, trader);
  b.cyl(.014, .014, .526, 4, cord, .883, 1.566, .85);
  lantern(b, .883, 1.344, .85, .789, 0xffc975);
  k.light(.883 * s, 1.344 * s, .85 * s, 1.04 * s, 0xffa14f);
  k.solid(0, 1.1 * s, 0, 1.32 * s, 1.1 * s, 1.6 * s, 'cloth');
}
