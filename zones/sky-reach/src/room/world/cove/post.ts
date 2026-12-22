import type { MeshBuilder } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import { P, PI, SIDES, V, beam, brass, hemp, redwood } from '../kitewick/craft.ts';
import { caption } from '../kitewick/lettering.ts';
import type { Zone } from '../zone.ts';
import { red, sea } from './jetty.ts';

/** Offset the letter box behind the delivery point. The post route
 * and its forward and reverse approaches remain centred at (+8,−6). */
export function fishersPost(z: Zone): void {
  const yaw = PI + 0.146;
  const k = z.put('fisher_cove', 8.65, -4.878, yaw, 1.46);
  const b = k.b;
  for (const s of SIDES) {
    const x = s * 0.629;
    b.boxOn(0.143, 2.977, 0.148, redwood, x, -0.733, 0);
    b.boxOn(0.193, 0.4, 0.218, sea, x, -0.128, 0);
    b.boxOn(0.181, 0.051, 0.202, brass, x, 0.246, 0);
    b.beam(V(x, 0.19, 0), V(x, 0.568, 0.408), 0.088, beam);
    b.push()
      .translate(0, 2.481, 0)
      .rotateX(s * 0.49);
    b.box(1.821, 0.114, 0.684, sea, 0, 0, s * 0.308);
    b.box(1.917, 0.111, 0.082, brass, 0, -0.018, s * 0.651);
    b.pop();
  }
  b.box(1.94, 0.136, 0.149, brass, 0, 2.502, 0);
  b.box(1.34, 1.494, 0.238, beam, 0, 1.322, -0.092);
  b.box(1.28, 0.859, 0.146, { color: P.oak, grain: 'y' }, 0, 1.116, 0.038);
  b.box(1.63, 0.128, 0.856, redwood, 0, 0.662, 0.119);
  b.box(1.67, 0.061, 0.097, brass, 0, 0.631, 0.538);
  b.box(1.401, 0.492, 0.437, red, 0, 1.811, 0.113);
  b.box(0.996, 0.11, 0.067, beam, 0, 1.731, 0.334);
  b.box(1.133, 0.063, 0.176, brass, 0, 1.811, 0.37);
  k.solid(0, 1.163, 0.032, 0.689, 1.163, 0.238);
  const near = detail(b, 'near');
  b.push().translate(0, 1.955, 0.341);
  caption(b, 'FISHERS’ POST', 0.134, 1.24);
  b.pop();
  for (const s of SIDES) {
    b.box(0.142, 0.077, 0.078, brass, s * 0.548, 1.648, 0.312);
    b.beam(V(s * 0.664, 1.568, -0.013), V(s * 0.664, 1.311, 0.285), 0.076, beam);
  }
  b.push().translate(-0.236, 1.143, 0.142).scale(0.82).translate(0, -1.103, -0.142);
  b.box(0.643, 0.394, 0.049, { color: P.chalk }, 0, 1.103, 0.142);
  b.beam(V(-0.313, 1.277, 0.173), V(0, 1.011, 0.173), 0.025, redwood);
  b.beam(V(0.313, 1.277, 0.173), V(0, 1.011, 0.173), 0.025, redwood);
  b.push()
    .translate(0, 1.041, 0.199)
    .rotateX(PI / 2);
  b.cyl(0.081, 0.078, 0.031, 8, red);
  b.pop();
  b.pop();
  near();

  const at = k.world(0.271, 0.727, 0.362);
  const parcel = z.piece(({ b }) => mailbag(b));
  parcel.name = 'Brisa • Nan’s delivered sack';
  parcel.position.copy(at);
  parcel.rotation.y = yaw;
  parcel.visible = false;
  let nearby = true;
  const update = () => {
    const rpg = z.ctx?.rpg;
    parcel.visible = nearby && !!rpg?.flag(rpg.crewVoyage === 'mail' ? 'crew_mail_post' : 'crew_home:mail');
  };
  z.onBind.push(update);
  z.h.world.onView.push((eye) => {
    nearby = eye.distanceToSquared(at) < 70 * 70;
    update();
  });
}

function mailbag(b: MeshBuilder): void {
  b.lathe(
    [
      [0.081, 0],
      [0.213, 0.016],
      [0.243, 0.149],
      [0.219, 0.343],
      [0.093, 0.501],
      [0.061, 0.568],
      [0.152, 0.626],
    ],
    11,
    { color: [0x862d32, 0xe25728], finish: 16 },
  );
  b.cyl(0.241, 0.247, 0.108, 11, { color: P.ivory, finish: 16 }, 0, 0.171, 0, true);
  b.ring(0.082, 0.036, 5, 12, hemp, 0, 0.54, 0);
  b.push().translate(0.103, 0.416, 0.146).rotateZ(0.363);
  b.box(0.148, 0.203, 0.03, { color: P.ivory });
  b.box(0.097, 0.015, 0.035, beam);
  b.box(0.067, 0.012, 0.034, beam, 0, -0.047, 0);
  b.pop();
  for (const s of SIDES) b.beam(V(0.079 * s, 0.528, 0.052), V(0.073 * s, 0.401, 0.219), 0.021, hemp);
}
