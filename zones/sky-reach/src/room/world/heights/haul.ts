/** The egg thieves have jammed a boom into the chalk. Two parallel
 * sheaves haul the basket by its woven ears. There's a lead return
 * weight on each side. Both ends of the car stay clear of the ropes. */
import { lastEgg } from './hatching.ts';
import { audio } from '../../../cuts/audio.ts';
import { smoothstep } from '../../util/noise.ts';
import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import { V, beam, brass, hemp, laundry, redwood, SIDES, TAU } from '../kitewick/craft.ts';
import type { Kit } from '../kit.ts';
import type { Zone } from '../zone.ts';

const iron: Paint = { color: [0x30243a, 0x665b70], kind: KIND.metal };
const stripe: Paint = { color: [0x852434, 0xe55534], grain: true };
const pine: Paint = { color: [0xa45539, 0xffb359], grain: true };
const flax: Paint = { color: [0xac6f33, 0xfdcb69] };
const width = 1.019,
  half = 1.131,
  cap = 2.061,
  radius = 0.402;
const side = width + 0.043,
  shaft = 1.436,
  high = 4.001;

function car(k: Kit) {
  const b = k.b;
  k.solid(0, -0.127, 0, half, 0.127, width);
  b.box(half * 2, 0.187, width * 2, beam, 0, -0.161, 0);
  for (let i = -4; i <= 4; i++)
    b.box(0.242, 0.081, 2.041, i % 3 ? pine : { color: [0xac6134, 0xe2974d], grain: true }, i * 0.25, -0.041, 0);
  for (const s of SIDES) {
    // Boardwright's stamp on the floor of the car.
    b.beam(V(-0.447, 0.019, 0), V(0.038, 0.019, 0.358 * s), 0.058, stripe, 0.029);
    b.beam(V(-0.202, 0.019, 0), V(0.064, 0.019, 0.205 * s), 0.055, beam, 0.029);
    for (let i = 0; i < 3; i++)
      b.beam(
        V(0.131 + i * 0.082, 0.017, 0.027 * s),
        V(0.424 + i * 0.097, 0.017, (0.357 - 0.067 * i) * s),
        0.062,
        stripe,
        0.021,
      );
    k.solid(0, 0.401, s * width, half, 0.401, 0.067);
    b.box(0.088, 0.162, width * 2 + 0.153, stripe, 1.078 * s, -0.086, 0);
    b.box(2.334, 0.137, 0.131, redwood, 0, -0.267, s * 0.777);
    const z = s * width;
    b.box(2.243, 0.643, 0.064, beam, 0, 0.356, z);
    b.box(2.301, 0.097, 0.114, stripe, 0, 0.728, z);
    b.box(2.291, 0.097, 0.126, pine, 0, 0.788, z);
    for (const i of [-1, 0, 1]) {
      b.box(0.128, 0.953, 0.14, redwood, 0.987 * i, 0.327, z);
      b.box(0.149, 0.147, 0.155, iron, 0.987 * i, 0.071, z);
    }
    for (const f of SIDES) {
      const low = V(0.954 * f, 0.618, z),
        hook = V(0.063 * f, cap, side * s);
      b.beam(low, hook, 0.061, hemp);
      b.beam(low.clone().add(V(0, 0, 0.051 * s)), hook.clone().add(V(0, 0, 0.054 * s)), 0.042, flax);
      b.box(0.151, 0.076, 0.199, brass, low.x, 0.817, z);
    }
    b.torus(0.089, 0.04, 6, 11, brass, 0, cap, z);
    b.cyl(0.069, 0.069, 0.263, 7, flax, 0, cap + 0.022, z);
    const end = detail(b, 'throughMid');
    for (let row = 0; row < 9; row++) {
      const y = 0.071 + row * 0.073;
      const reed = row === 4 || row === 7 ? stripe : row % 3 === 1 ? hemp : flax;
      const point = (i: number) =>
        V(-1.093 + 0.2186 * i, y + Math.sin(2.24 * i + row) * 0.011, z + s * ((row + i) % 2 ? 0.086 : 0.033));
      for (let i = 0; i < 10; i++) b.beam(point(i), point(i + 1), 0.054, reed, 0.067);
      b.box(2.184, 0.051, 0.047, reed, 0, y, z - s * 0.05);
    }
    for (let i = 0; i < 11; i++) {
      const x = -1.093 + 0.2186 * i;
      b.beam(V(x, 0.018, z + s * 0.051), V(x, 0.713, z + s * 0.091), 0.049, beam);
      if (i % 2 === 1) b.box(0.053, 0.082, 0.125, brass, x, -0.089, z);
    }
    // A worn handgrip on each rail.
    for (let i = -6; i <= 6; i++)
      b.push()
        .translate(i * 0.048, 0.775, z)
        .rotateY(Math.PI / 2)
        .torus(0.093, 0.029, 5, 9, i % 3 ? hemp : flax)
        .pop();
    end();
  }
}

/** Flat upper sill, with the approach blended into the floor of the
 * central nest. The loose ends of the salvaged ladder are still here. */
function landings(k: Kit, travel: number) {
  const b = k.b;
  const boards = (x0: number, y0: number, x1: number, y1: number, count: number) => {
    const pitch = Math.atan2(y1 - y0, x1 - x0),
      len = Math.hypot(y1 - y0, x1 - x0);
    for (const m of [b, k.walk]) {
      m.push()
        .translate((x0 + x1) * 0.5, (y0 + y1) * 0.5, 0)
        .rotateZ(pitch);
      if (m === b) {
        for (let i = 0; i < count; i++)
          m.box(
            len / count - 0.012,
            0.138,
            1.939,
            i % 3 ? pine : { color: [0x9d4f21, 0xef9c42], grain: true },
            ((i + 0.5) / count - 0.5) * len,
            -0.069,
            0,
          );
        for (const s of SIDES) m.box(len, 0.152, 0.151, beam, 0, -0.195, 0.704 * s);
      } else m.box(len, 0.272, 1.942, { color: 0 }, 0, -0.136, 0);
      m.pop();
    }
  };
  boards(-2.569, travel - 0.571, -half - 0.026, travel - 0.009, 6);
  boards(half + 0.028, -0.007, 2.746, -0.126, 7);
  const upright = b.vertexCount;
  for (const s of SIDES) {
    const z = s * shaft;
    b.box(0.229, travel + high + 3.04, 0.276, beam, -1.238, (travel + high - 2.851) / 2, z);
    k.solid(-1.238, (travel + high - 2.851) / 2, z, 0.115, (travel + high + 3.04) / 2, 0.138);
    b.box(2.541, 0.448, 0.286, beam, -0.083, -0.336, z);
    for (const x of [-0.603, 0.835]) {
      b.box(0.234, 3.026, 0.265, redwood, x, -1.872, z);
      b.box(0.319, 0.162, 0.313, iron, x, -0.664, z);
    }
    b.beam(V(-1.283, travel - 1.48, z), V(-0.603, travel - 0.124, z), 0.211, redwood);
    b.beam(V(-1.783, travel - 0.194, z), V(-0.556, travel - 0.131, z), 0.159, pine);
    for (let j = 0; j < 7; j++) {
      const h = (j * (travel + high - 0.784)) / 6;
      b.box(0.297, 0.189, 0.347, iron, -1.238, h, z);
      b.box(0.312, 0.056, 0.351, brass, -1.238, h + 0.069, z);
      if (h < travel - 0.25) b.beam(V(-1.238, h, z), V(-3.472, h - 0.536, 0.02 + s * 0.966), 0.19, beam);
      else if (j === 5) b.beam(V(-1.238, h, z), V(-2.091, travel + high + 0.299, z), 0.133, pine);
    }
    for (const f of SIDES) b.beam(V(-1.238, -1.189, z), V(f * 0.917, -1.679, z), 0.195, beam);
    // The old snapped ladder is tied to the outside of this pair of stays.
    if (s === 1) {
      for (const t of SIDES)
        b.beam(V(-1.241 + 0.276 * t, -1.417, z + 0.191), V(-1.331 + 0.274 * t, 4.14 + 0.352 * t, z + 0.227), 0.069, pine);
      for (let j = 0; j < 10; j++) {
        const h = 0.073 + j * 0.386;
        if (j === 6 || j === 8) continue;
        b.beam(V(-1.538, h, z + 0.247), V(-0.997, h + 0.014, z + 0.233), 0.051, hemp, 0.086);
      }
    }
    b.box(3.024, 0.234, 0.163, redwood, -0.835, travel + high + 0.429, z);
    for (const x of [-0.334, 0.34]) {
      b.box(0.102, 0.687, 0.107, beam, x, travel + high + 0.061, z);
      b.box(0.147, 0.129, 0.171, iron, x, travel + high + 0.263, z);
    }
    b.beam(V(-0.554, travel + high, z), V(0.536, travel + high, z), 0.1, iron);
    b.beam(V(-1.278, travel + high - 0.931, z), V(-0.441, travel + high, z), 0.231, redwood);
    b.box(0.482, 0.129, 0.283, stripe, -1.231, travel + high + 0.268, z);
    b.box(0.402, 0.139, 0.407, brass, -1.239, travel + high - 0.096, z);
    b.beam(V(-1.246, travel + high + 0.084, z), V(-1.298, travel + high + 1.556, z), 0.079, pine);
    for (let i = 0; i < 3; i++) {
      const p = V(-1.298, travel + high + 1.516 - i * 0.144, z);
      const end = p.clone().add(V(1.123 - 0.266 * i, -0.113, 0.171));
      laundry(
        b,
        p,
        end,
        end.clone().add(V(-0.316, -0.142, -0.049)),
        p.clone().add(V(0, -0.146, 0)),
        i === 1 ? 0xffdfa1 : 0xd22d29,
        0.03,
        0.41,
      );
    }
  }
  b.box(0.198, 0.169, 3.091, stripe, -1.238, travel + high - 0.277, 0);
  b.box(0.161, 0.211, 3.026, beam, 0.499, -0.471, 0);
  b.openSightline(upright);
  b.box(0.184, 0.242, 3.075, iron, -0.765, travel + high + 0.318, 0);
}

function sheave(k: Kit) {
  const b = k.b;
  b.push().rotateY(Math.PI / 2);
  b.torus(radius, 0.039, 6, 19, hemp);
  for (const s of SIDES) b.torus(radius, 0.061, 6, 19, redwood, 0, 0, 0.072 * s);
  b.push()
    .rotateX(Math.PI / 2)
    .cyl(0.119, 0.119, 0.41, 11, iron, 0, -0.205, 0)
    .cyl(0.087, 0.087, 0.473, 9, brass, 0, -0.236, 0)
    .pop();
  for (let i = 0; i < 7; i++)
    b.push()
      .rotateZ((i * TAU) / 7)
      .box(0.077, 0.337, 0.172, i % 2 ? pine : stripe, 0, 0.227, 0)
      .box(0.049, 0.048, 0.215, brass, 0, 0.309, 0)
      .pop();
  b.pop();
}

function sinkers(k: Kit) {
  const b = k.b;
  for (const s of SIDES) {
    const z = (side + 2 * radius) * s;
    b.torus(0.107, 0.037, 5, 9, iron, 0, 0, z);
    b.cyl(0.146, 0.209, 0.251, 8, brass, 0, -0.307, z);
    b.cyl(0.203, 0.227, 1.379, 8, iron, 0, -1.619, z);
    for (let i = 0; i < 5; i++) b.cyl(0.241, 0.241, 0.156, 8, i % 2 ? beam : redwood, 0, -0.483 - i * 0.257, z);
    b.cyl(0.238, 0.182, 0.209, 8, brass, 0, -1.762, z);
  }
}

export function nestHaul(z: Zone) {
  const { world, physics, sites } = z.h;
  const origin = z.pt('aerie', 0, 0);
  const low = origin.clone().add(V(5.73, 1.234, -2.31));
  const upper = z.pt('aerie', 2, -2, 11.328);
  const travel = upper.y - low.y;
  lastEgg(z);
  world.addClearing('aerie', low.x, low.z, 3.041);
  const stand = z.kit('aerie').at(low.x, low.y, low.z);
  landings(stand, travel);
  const { node, kit } = z.pieceKit(k => { car(k); k.b.openSightline(0); });
  node.name = 'Aerie • egg basket';
  node.position.copy(low);
  const platform = physics.addPlatformBoxes('aerie_haul', node, kit.solids);
  const cable = (out: boolean) =>
    z.piece((k) => {
      for (const s of SIDES) k.b.cyl(0.044, 0.044, 1, 6, hemp, 0, -1, s * (out ? side + 2 * radius : side));
      k.b.openSightline(0);
    });
  const wheels = SIDES.map((s) => {
    const wheel = z.piece(sheave);
    wheel.position.copy(low).add(V(0, travel + high, (side + radius) * s));
    return wheel;
  });
  const weight = z.piece(k=>{ sinkers(k); k.b.openSightline(0); }),
    haul = cable(false),
    returnLine = cable(true);
  haul.position.copy(low);
  haul.position.y = upper.y + high;
  returnLine.position.copy(haul.position);
  weight.position.copy(low);
  const trace = (y: number) => {
    haul.scale.y = travel + high - y - cap;
    returnLine.scale.y = high - cap + y;
    weight.position.y = upper.y + cap - y;
    wheels[0].rotation.x = -y / radius;
    wheels[1].rotation.x = y / radius;
  };
  trace(0);
  world.onView.push((eye) => {
    const d = eye.distanceToSquared(low);
    haul.visible =
      returnLine.visible =
      weight.visible =
      wheels[0].visible =
      wheels[1].visible =
      node.visible =
        d < 133 ** 2;
  });
  sites.set('aerie_haul', V(0, 0, 0), { anchor: node, platform });
  const nearShaft = (pos: typeof low) => {
    return (
      pos.y < node.position.y - 0.311 && Math.abs(pos.x - low.x) < half + 0.52 && Math.abs(pos.z - low.z) < width + 0.583
    );
  };
  const canUse = () => direction === 0 && z.ctx?.player.platform === platform && !!z.ctx?.player.grounded;
  let direction = 0,
    phase = 0,
    away = 0,
    welcomed = false;
  const release = () => {
    away = 0;
    direction = phase === 0 ? 1 : -1;
    audio.play('bridge_creak', { pos: node.position });
  };
  const lever = sites.addInteractable({
    id: 'aerie_haul',
    kind: 'object',
    pos: V(0, 0.11, 0),
    anchor: node,
    radius: 1.98,
    name: 'Nest basket',
    verb: 'Ride up',
    canUse,
    onUse: () => {
      if (canUse()) release();
    },
  });
  z.onBind.push(() => z.listen('rpgRestored', () => {
    phase = away = direction = 0;
    welcomed = false;
    trace(0);
    node.position.y = low.y;
    platform.sync(1/60, false);
    lever.verb = 'Ride up';
  }));
  physics.onBeforeStep((dt: number) => {
    const ctx = z.ctx;
    if (!ctx) return;
    if (!direction) {
      if (phase === 0) return;
      const pos = ctx.player.pos;
      // Leave the car waiting as long as the rider explores the nest.
      const visiting = pos.y > upper.y - 2.24 && pos.distanceToSquared(upper) < 8.1 ** 2;
      if (visiting || nearShaft(pos) || ctx.player.platform === platform) away = 0;
      else if ((away += dt) > 4.4) release();
      return;
    }
    // A rider jumping into the empty shaft can always step back out.
    // Reverse before a returning floor catches them against the hillside.
    if (direction < 0 && nearShaft(ctx.player.pos)) direction = 1;
    phase = Math.max(0, Math.min(1, phase + (direction * dt) / 3.851));
    const y = travel * smoothstep(0, 1, phase);
    trace(y);
    node.position.y = low.y + y;
    platform.sync(dt);
    const centered = phase > 0.368 && phase < 0.632;
    if (centered && !welcomed) audio.play('bridge_creak', { pos: node.position });
    welcomed = centered;
    if (phase === 0 || phase === 1) {
      // Stop carrying feet when the cabin has come to rest.
      platform.sync(dt, false);
      direction = 0;
      lever.verb = phase === 0 ? 'Ride up' : 'Ride down';
      if (ctx.player.platform === platform) audio.play('thread_taut', { pos: node.position });
    }
  });
}
