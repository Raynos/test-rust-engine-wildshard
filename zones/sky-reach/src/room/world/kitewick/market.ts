import type { Group } from 'three';
import { FAN_STYLES } from '../../../cuts/weapons.ts';
import type { FanStyle } from '../../../cuts/types.ts';
import { caption } from './lettering.ts';
import { bellShrine } from './shrine.ts';
import type { MeshBuilder } from '../../util/meshBuilder.ts';
import { Kit } from '../kit.ts';
import { detail } from '../artDistance.ts';
import { shopBadge } from './shopBadge.ts';
import { stockCounter, vendorStep } from './goods.ts';
import { pestleGrip, shearsGrip } from './tools.ts';
import { PI, P, SIDES, V, brass, beam, redwood, hemp, stay, bell, bake, ease } from './craft.ts';
import type { Pose, RigPose } from './craft.ts';

/** The belfry forms the stepped sleeve of the topmast. */
export function tower(parent: Group, k: Kit): RigPose {
  k.at(0, 0, -11.6);
  const b = k.b;
  k.solid(0, 4.18, 0, 1.58, 4.18, 1.58);
  k.solid(0, 8.42, 0, 2.42, 0.18, 2.42);
  k.solid(0, 11.17, 0, 1.36, 2.59, 1.36);
  b.cyl(1.36, 1.94, 8.3, 8, { color: [0xad6655, P.chalk], ao: [0.65, 1] });
  bellShrine(b);
  const lights = detail(b, 'throughMid');
  for (let i = 0; i < 8; i++) {
    b.push().rotateY(i * PI / 4);
    b.beam(V(0, 0, 1.95), V(0, 8.6, 1.33), 0.21, beam);
    b.beam(V(0, 5.88, 1.49), V(0, 8.35, 2.49), 0.18, redwood);
    b.push().rotateY(PI / 8);
    for (const step of [1.1, 4.6]) {
      b.push().translate(0, step, 1.834 - step * 0.068).rotateX(-0.069);
      b.boxOn(0.76, 1.95, 0.12, beam);
      b.boxOn(0.5, 1.7, 0.14, { color: [P.cedar, P.gleam], kind: 4, emissive: 0.68 }, 0, 0.11, 0.017);
      b.box(0.64, 0.1, 0.18, beam, 0, 1.24, 0.02);
      b.pop();
    }
    b.pop();
    b.boxOn(0.15, 1.08, 0.15, redwood, 0, 8.6, 2.54);
    b.beam(V(0, 9.61, 2.54), V(1.8, 9.61, 1.8), 0.09, brass);
    b.pop();
  }
  lights();
  for (const [y, r] of [[0.09, 2.1], [3.55, 1.81], [7.17, 1.61], [8.16, 2.68], [12.18, 2.12]]) {
    b.cyl(r, r + 0.05, 0.32, 8, beam, 0, y, 0);
    b.cyl(r + 0.09, r + 0.06, 0.09, 8, brass, 0, y + 0.31, 0);
  }
  for (const s of SIDES) for (const t of SIDES) {
    b.boxOn(0.27, 3.9, 0.27, beam, 1.21 * s, 8.53, 1.21 * t);
    b.beam(V(1.21 * s, 10.62, 1.21 * t), V(0.3 * s, 12.22, 1.21 * t), 0.15, redwood);
    b.beam(V(1.21 * s, 10.62, 1.21 * t), V(1.21 * s, 12.22, 0.3 * t), 0.15, redwood);
  }
  // Scalloped apron of red copper with a turned lip.
  b.lathe([[0.01, 12.4], [2.52, 12.4], [2.62, 12.54], [1.68, 12.97], [1.06, 13.64], [0.48, 15.1], [0.36, 15.44]],
    12, { color: [P.brick, P.red], ao: [0.7, 1] });
  const fluting = detail(b, 'throughMid');
  for (let j = 0; j < 12; j++) {
    b.push().rotateY(j * PI / 6);
    b.beam(V(0, 12.55, 2.6), V(0, 13.03, 1.68), 0.082, brass);
    b.beam(V(0, 13.03, 1.68), V(0, 13.7, 1.06), 0.082, brass);
    b.beam(V(0, 13.7, 1.06), V(0, 15.19, 0.46), 0.082, brass);
    b.pop();
  }
  b.ring(2.58, 0.095, 5, 12, brass, 0, 12.54, 0);
  fluting();
  b.cyl(0.25, 0.47, 2.16, 10, redwood, 0, 15, 0);
  b.ring(0.44, 0.078, 6, 12, brass, 0, 15.22, 0);
  const moving = new Kit();
  moving.b.pole(V(0, 0, 0), V(0, 13.2, 0), 0.19, 8, beam, 0.102);
  for (let j = 0; j < 5; j++) moving.b.cyl(0.19, 0.22, 0.19, 8, brass, 0, 1.12 + 2.32 * j, 0);
  moving.b.cyl(0.34, 0.45, 0.34, 8, brass, 0, 12.78, 0);
  moving.lantern(0, 13.56, 0, 3.12);
  moving.b.pole(V(-1.62, 12.44, 0), V(1.62, 12.44, 0), 0.082, 7, redwood);
  const mast = bake(parent, moving, 'Belfry • topmast');
  const bronze = new Kit();
  bell(bronze.b, 0, -2.06, 0, 2.55);
  const bourdon = bake(parent, bronze, 'Belfry • number three');
  bourdon.position.set(0, 12.1, -11.6);
  return (t, f, wind, drop = 0) => {
    const lift = ease(0, 0.48, f);
    mast.position.set(0, 4.69 + lift * (11.76 - drop), -11.6);
    bourdon.rotation.z = 0.56 * Math.sin(t * 3) * Math.sin(f * PI) + 0.05 * Math.sin(t * 1.9) * wind;
  };
}

/** Ilse's samples use the actual weapon dyes. Flat sections along a
 * fan rib must agree across the fold or the gold edging comes apart. */
function fan(b: MeshBuilder, style: FanStyle): void {
  const p = (i: number, r: number) => {
    const a = .28 + i * (PI - .56) / 12;
    return V(r * Math.cos(a), r * Math.sin(a), i % 2 ? -.076 * r : 0);
  };
  const stripe = [.277, .386, .416, .642, .691, .753, .784];
  const bands = [style.cloth[0], P.gold, 0, style.cloth[1], style.cloth[0], style.edge];
  const radius = (i: number, j: number) => stripe[j] + (j === 3 ? .072 * (i % 2) : 0);
  for (let i = 0; i < 12; i++) {
    for (let j = 0; j < bands.length; j++) {
      b.quad(p(i, radius(i, j)), p(i, radius(i, j + 1)),
        p(i + 1, radius(i + 1, j + 1)), p(i + 1, radius(i + 1, j)),
        { color: bands[j] || style.cloth[i % 2], sss: .65, finish: 16,
          emissive: j === 5 ? .442 * style.glow : 0 }, true);
    }
    b.beam(p(i, .018), p(i, .782), .021, { color: style.rib });
  }
  b.beam(p(12, .02), p(12, .782), .023, { color: style.rib });
  b.torus(.081, .023, 4, 9, brass);
  b.blob(.049, .049, .058, 0, brass);
}

export function fanwright(k: Kit): void {
  k.at(13.7, 0, -6.97);
  const b = k.b;
  b.box(3.42, 0.16, 1.04, redwood, 0, 0.86, 0);
  for (const s of SIDES) {
    b.boxOn(0.18, 1.02, 0.9, beam, 1.42 * s, 0, 0);
    b.boxOn(0.105, 2.85, 0.12, redwood, 1.61 * s, 0, 0.45);
  }
  b.box(3.66, 0.114, 0.11, beam, 0, 2.83, 0.45);
  stay(b, V(-1.61, 2.8, 0.45), V(1.61, 2.8, 0.45), 0.21, 0.023);
  b.push().translate(.735, 1.293, .251).rotateX(-1.568).scale(.659);
  fan(b, FAN_STYLES.fan_paper);
  b.pop();
  for (let i = 0; i < 3; i++) {
    const x = 1.105 * (i - 1);
    const y = i === 1 ? 2.061 : 2.171;
    for (const side of SIDES) {
      b.beam(V(x, y, .442), V(x + side * .239, 2.838, .442), .017, hemp);
    }
    b.push().translate(x, y, .481).scale(i === 1 ? .797 : .664);
    fan(b, [FAN_STYLES.fan_mossleaf, FAN_STYLES.fan_lantern, FAN_STYLES.fan_hornrib][i]);
    b.pop();
  }
  for (let i = 0; i < 4; i++) {
    b.box(1.12, .077, .69, { color: [P.sail, P.cedar, P.plum, P.ivory][i], finish: 16 }, .74, .979 + .078 * i, 0);
    b.box(1.07, .011, .699, beam, .74, .985 + .078 * i, 0);
    b.push().translate(-1.37, .953, -.28 + .173 * i).rotateZ(-.081 * i);
    b.cyl(.07, .068, .168 + .03 * i, 7, { color: [P.plum, P.red, P.gold, P.green][i], finish: 16 });
    b.cyl(.082, .081, .032, 7, hemp, 0, .159 + .03 * i, 0);
    b.pop();
  }
  b.box(2.51, .49, .097, beam, 0, .51, .434);
  b.box(2.39, .381, .088, { color: P.plum }, 0, .507, .462);
  b.push().translate(0, .514, .516);
  caption(b, 'FENNICK FANS', .201, 2.024);
  b.pop();
  b.box(3.42, .064, .089, brass, 0, .841, .493);
  k.solid(0, 0.49, 0, 1.68, 0.5, 0.5);
}

/** Fruit, medicine and sail-cloth share the awning's four pin sets. */
export function stalls(k: Kit): void {
  for (const s of SIDES) for (const d of SIDES) {
    const b = k.at(6.53 * s, 0, d * 6, d < 0 ? 0 : PI).b;
    for (const t of SIDES) {
      const inner = s * d === t;
      b.boxOn(0.15, 4.62, 0.15, redwood, t * 3.12, -0.03, -1.82);
      b.boxOn(0.2, 0.19, 0.2, brass, t * 3.12, 3.06, -1.82);
      b.boxOn(0.13, 3.51, 0.13, redwood, t * 3.12, 0, 1.95);
      b.beam(V(t * 3.12, 3.43, 1.95), V(t * 3.12, 4.56, -1.82), 0.1, redwood);
      const end = detail(b, 'near');
      k.lantern(t * 3.12, 2.95, 1.95, 1.48);
      b.pole(V(t * 3.12, 2.97, 1.95), V(t * 3.12, 3.49, 1.95), 0.052, 6, hemp);
      // The inside pair stand taller to let rain run off the folded roof.
      for (const rear of [false, true]) {
        const a = V(t * 3.12, rear ? 4.54 : 3.46, rear ? -1.82 : 1.95);
        const c = V(t * (inner ? 3.38 : 3.27), (rear ? 4.51 : 3.48) + (inner ? 0.52 : 0), rear ? -2.12 : 2.33);
        b.pole(a, c, 0.092, 5, brass);
        b.box(0.23, 0.23, 0.23, redwood, c.x, c.y - 0.06, c.z);
      }
      end();
    }
    b.box(6.68, 0.14, 0.15, beam, 0, 3.51, 1.95);
    b.box(6.68, 0.14, 0.15, beam, 0, 4.58, -1.82);
    b.box(4.2, 0.17, 1.07, redwood, 0, 0.85, -0.02);
    b.box(4.16, 0.7, 0.9, beam, 0, 0.44, -0.04);
    k.solid(0, 0.47, 0, 2.1, 0.47, 0.53);
    stockCounter(b, s, d);
    vendorStep(b);
    k.solid(0,.114,-1.081,1.897,.114,.6);
    shopBadge(b,s,d);
  }
}

/** Ilse draws her shears across the cloth before lifting them back to
 * the near corner. Ora leans her pestle against the inside of a mortar. */
export function hands(parent: Group, k: Kit, clock:(name:string,t:number)=>number=(_,t)=>t): Pose {
  const b = k.at(0, 0, 0).b;
  const x = -5.84, z = 5.65;
  b.lathe([[0.005, 0], [0.12, 0.004], [0.14, 0.05], [0.18, 0.11], [0.21, 0.22],
    [0.2, 0.25], [0.17, 0.25], [0.138, 0.13], [0.004, 0.08]], 13, { color: [P.brick, P.chalk], ao: [0.68, 1] }, x, 0.94, z);
  b.ring(0.205, 0.019, 5, 13, brass, x, 1.165, z);
  b.cyl(0.141, 0.137, 0.04, 10, { color: 0x869542 }, x, 1.068, z);
  const mortar = new Kit();
  mortar.b.lathe([[0.001, -0.286], [0.07, -0.27], [0.075, -0.24], [0.047, -0.17], [0.035, 0.056],
    [0.057, 0.087], [0.05, 0.12], [0.003, 0.135]], 8, redwood);
  mortar.b.ring(0.044, 0.009, 4, 8, brass, 0, 0.07, 0);
  const pestle = bake(parent, mortar, 'Ora • pestle', false);

  const scissors = new Kit();
  // The thumb and finger loops ride the same low carriage.
  for (const s of SIDES) {
    scissors.b.ring(0.064, 0.016, 5, 11, brass, 0, 0, s * 0.077);
    scissors.b.beam(V(0.045, 0, s * 0.078), V(0.166, 0, 0), 0.029, brass);
    scissors.b.tri(V(0.166, 0, 0), V(0.167, 0, -s * 0.06), V(0.44, 0, -s * 0.087), { color: P.ivory, kind: 7 }, true);
  }
  scissors.b.cyl(0.035, 0.036, 0.04, 8, redwood, 0.166, -0.02, 0);
  b.box(1.23, 0.038, 0.88, { color: P.sail }, 13.18, 0.964, -6.99);
  b.box(1.17, 0.016, 0.092, { color: P.red }, 13.18, 0.99, -7.36);
  const shears = bake(parent, scissors, 'Ilse • shears', false);
  return (t, f) => {
    pestleGrip(clock('ora',t), f, pestle.position);
    pestle.rotation.set((pestle.position.z - z) * 3.91, 0, (x - pestle.position.x) * 3.91);
    t=clock('ilse',t);
    shearsGrip(t, f, shears.position);
    shears.rotation.y = 0.166 * Math.sin(5.63 * t);
    shears.rotation.z = -0.087 * Math.abs(Math.sin(7.07 * t));
  };
}
