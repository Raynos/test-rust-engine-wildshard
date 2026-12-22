import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { Rng } from '../../util/rng.ts';
import { detail } from '../artDistance.ts';
import { hearth } from '../hearth.ts';
import type { Kit } from '../kit.ts';
import { brass, PI, SIDES, TAU, V } from './craft.ts';
import type { P } from './craft.ts';

const iron: Paint = { color: [0x341d1d, 0x564049], kind: KIND.metal, ao: [.63, .87] };
const ash: Paint = { color: [0x251e30, 0x71636a], kind: KIND.rock, ao: [.51, .84] };
const char: Paint = { color: [0x1c1623, 0x48211e], grain: true, ao: [.48, .83] };
const oak: Paint = { color: [0x542428, 0xb26436], grain: true, ao: [.51, .86] };
const ember: Paint = { color: [0xb21e09, 0xff6821], kind: KIND.glow, emissive: 1.48, finish: 21 };

/** The pot rests over the coals to one side, on the three short toes of
 * a wrought trivet. Leave the centre free for the flame and sparks. */
function trivet(b: MeshBuilder, tea: boolean): void {
  b.push().translate(0, .374, .473);
  const body: Paint = { color: [0x382028, tea ? 0x357580 : 0xc6622d], kind: KIND.metal };
  b.lathe([[0, 0], [.134, 0], [.177, .023], [.204, .108], [.193, .175], [.155, .22], [.161, .233]], 13, body);
  b.cyl(.107, .16, .034, 13, iron, 0, .233, 0);
  b.torus(.199, .013, 4, 13, iron, 0, .195, 0, PI);
  if (tea) {
    b.pole(V(.131, .041, 0), V(.243, .121, 0), .072, 7, body, .05);
    b.pole(V(.234, .106, 0), V(.321, .229, 0), .049, 7, body, .034);
  }
  const close = detail(b, 'near');
  if (tea) b.pole(V(.314, .219, 0), V(.325, .234, 0), .042, 8, brass);
  b.cyl(.014, .023, .025, 8, iron, 0, .265, 0);
  b.blob(.046, .025, .037, 0, brass, 0, .297, 0);
  b.ring(.162, .009, 4, 13, brass, 0, .227, 0);
  b.ring(.141, .021, 4, 12, iron);
  for (let i = 0; i < 3; i++) {
    b.push().rotateY(i * TAU / 3);
    b.pole(V(0, -.01, .141), V(0, -.293, .233), .018, 4, iron);
    b.pop();
  }
  b.push().rotateZ(1.1);
  b.torus(.199, .024, 5, 7, oak, .174, .089, 0, .942);
  b.pop();
  for (const d of SIDES) {
    b.blob(.032, .04, .026, 0, brass, .191 * d, .172, 0);
    b.box(.031, .053, .016, iron, .198 * d, .192, 0);
  }
  close();
  b.pop();
}

/** An uneven ring, partly buried. Each log has an unburnt end showing
 * through the stones and blackened bark opening up toward the fire. */
export function cookFire(k: Kit): void {
  const b = k.b;
  const pos = k.world(0, 0, 0);
  const rng = new Rng(Math.round(pos.x * 31 + pos.z * 914));
  b.cyl(.788, .569, .336, 14, ash, 0, -.303, 0);
  b.cyl(.446, .572, .073, 11, { color: [0x4e2838, 0x8f2514], kind: KIND.glow, emissive: .59 }, 0, .032, 0);
  hearth(k, 0, .153, 0, .362, 1.03);
  k.light(0, .479, 0, 1.84, 0xff962f);
  const seen = detail(b, 'throughMid');
  const start = rng.range(-.3, .3);
  for (let i = 0; i < 12; i++) {
    const h = rng.range(.114, .206);
    const r = rng.range(.617, .711);
    const stone: Paint = {
      color: [0x402532, rng.pick([0x986e58, 0x967476, 0x7d5b53, 0x80605f])],
      kind: KIND.rock, jitter: .086, ao: [.47, .87], flat: true,
    };
    b.push().rotateY(start + i * TAU / 12).translate(0, .066, r).rotateX(rng.range(-.22, .33)).rotateZ(rng.range(-.49, .46));
    b.blob(rng.range(.208, .291), h, rng.range(.132, .212), 0, stone);
    const trim = detail(b, 'near');
    b.blob(.102, rng.range(.05, .1), .074, 0, ash, .168, -.037, .093);
    b.blob(.078, .039, .062, 0, ash, -.061, -.06, .206);
    trim();
    b.pop();
  }
  for (let i = 0; i < 5; i++) {
    const h = rng.range(.229, .355);
    b.push().rotateY(start + (i + .5) * TAU / 5);
    b.pole(V(-.018, .195, .599), V(.034, h, -.082), .099, 7, char, .067);
    b.pole(V(-.018, .195, .606), V(.005, .202, .364), .093, 7, oak, .102);
    b.pole(V(.018, h - .021, .165), V(.036, h, -.087), .071, 7, ember, .046);
    const close = detail(b, 'near');
    b.pole(V(-.018, .195, .61), V(-.018, .194, .598), .064, 8, { color: 0xd28147, grain: true });
    b.torus(.034, .004, 3, 8, oak, -.018, .195, .614);
    for (const d of SIDES) {
      b.pole(V(d * .051, .251, .343), V(d * .029 + .049, h + .049, -.068), .014, 4, ember, .022);
      b.pole(V(d * .023, .294, .326), V(d * .036, h + .061, .114), .021, 4, ash);
    }
    close();
    b.pop();
  }
  b.push().rotateY(rng.range(.69, 1.97));
  trivet(b, rng.chance(.59));
  b.pop();
  const close = detail(b, 'near');
  for (let j = 0; j < 34; j++) {
    const a = 2.4 * j;
    const r = Math.sqrt(rng.next()) * .51;
    const size = rng.range(.038, .089);
    b.blob(size, rng.range(.036, .091), .86 * size, 0, rng.pick([ember, char, ash, char]), Math.cos(a) * r, .114, Math.sin(a) * r);
  }
  close();
  seen();
}
