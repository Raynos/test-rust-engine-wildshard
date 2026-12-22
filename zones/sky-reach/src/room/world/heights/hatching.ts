/** The last egg. The basket crosses the sightline just before it
 * stops. A visitor coming in on a board can wake the chick too. */
import { audio } from '../../../cuts/audio.ts';
import { clamp, smoothstep } from '../../util/noise.ts';
import type { Zone } from '../zone.ts';
import { V, SIDES, PI } from '../kitewick/craft.ts';
import { half, lining } from './eggshell.ts';
import { youngCrow } from './fledgling.ts';
import { stormEgg } from './nest.ts';

const { sin, cos } = Math;
const pop = (time: number, width: number) => (time > 0 && time < width ? sin((PI * time) / width) : 0);
const callAt = 1.036;
const chirp = (time: number) => pop(time, 0.156) + pop(time - 0.216, 0.221) + pop(time - 0.578, 0.316);

/** The broken pieces share the egg's centre until the first split.
 * Both taps come from the same end of the shell as the opening. */
export function openShell(t: number) {
  const free = clamp((t - 0.394) / 0.611, 0, 1);
  const split = smoothstep(0.396, 0.524, t);
  const impulse = 0.022 * (pop(t, 0.084) + pop(t - 0.124, 0.081));
  const rebound = 0.079 * pop(t - 1.005, 0.114);
  const roll = smoothstep(0.411, 1.005, t);
  return {
    x: -0.928 * free,
    y: impulse + 3.243 * free * (1 - free) + 0.288 * split - 0.353 * free + rebound,
    z: 0.271 * roll,
    tilt: impulse * 1.647 + 2.656 * roll + 0.861 * rebound,
    reveal: smoothstep(0.464, 0.944, t),
  };
}

export function lastEgg(z: Zone) {
  const base = z.pt('aerie', 2, -2, 11);
  const nest = z.kit('aerie').at(base.x, base.y, base.z);
  for (const s of SIDES) {
    const b = nest.b;
    b.push()
      .translate(s * 0.511, 0.302, -0.454 + s * 0.111)
      .rotateZ(-0.138 * s)
      .rotateX(-0.204 * s);
    stormEgg(b, s > 0 ? 11 : 13, s > 0 ? 0.358 : 0.391, true);
    b.pop();
  }
  // Visitors can walk right up to the lip, even from either corner
  // of the car. Keep feet out of the live shell and away from its head.
  nest.solid(0.041, 0.538, 0.957, 0.327, 0.793, 0.351, 'wood');
  const anchor = base.clone().add(V(0.103, 0.536, 0.861));
  nest.b.push().translate(0.103, 0.536, 0.861);
  lining(nest.b);
  nest.b.pop();
  const cup = z.piece((k) => half(k.b, false)),
    cap = z.piece((k) => half(k.b, true));
  cup.name = 'Aerie • opening egg';
  cap.name = 'Aerie • shell cap';
  cup.position.copy(anchor);
  cap.position.copy(anchor);
  const rig = youngCrow();
  const { root, mesh } = rig;
  root.name = 'Aerie • hatchling';
  root.visible = false;
  root.scale.setScalar(0.739);
  root.position.copy(anchor);
  mesh.boundingSphere = mesh.geometry.boundingSphere!.clone();
  mesh.boundingSphere.radius += 1.46;
  mesh.frustumCulled = true;
  const eyes = SIDES.map((s) => rig.bone('eye' + s)),
    wings = SIDES.map((s) => rig.bone('wing' + s));
  const neck = rig.bone('head'),
    breast = rig.bone('breast'),
    jaw = rig.bone('mandible'),
    tail = rig.bone('tail');
  z.h.scene.add(root);
  let t = -1,
    alert = 0,
    yaw = 0,
    pitch = 0;
  z.h.world.onView.push((eye) => {
    const d = eye.distanceToSquared(anchor);
    cup.visible = cap.visible = d < 117 ** 2;
    root.visible = t > 0.482 && d < 55 ** 2;
  });
  z.onDispose(() => {
    root.removeFromParent();
    rig.dispose();
  });
  z.onBind.push(() =>
    z.listen('rpgRestored', () => {
      t = -1;
      alert = yaw = pitch = 0;
      root.visible = false;
      cap.position.copy(anchor);
      cap.rotation.set(0, 0, 0);
    }),
  );
  const delta = V(0, 0, 0);
  z.ticks.push((dt, { player }) => {
    delta.copy(player.pos).sub(anchor);
    const d = delta.length();
    if (t < 0) {
      if (!player.alive || d > 6.239 || delta.y < -0.848 || delta.y > 2.195) return;
      t = 0;
      audio.play('shell_crack', { pos: anchor });
    }
    const prev = t;
    t += dt;
    if (prev < callAt && t >= callAt) audio.play('hatchling', { pos: anchor });
    let reveal = 1;
    if (prev < 1.143) {
      const q = openShell(t);
      cap.position.set(anchor.x + q.x, anchor.y + q.y, anchor.z + q.z);
      cap.rotation.set(q.z * 0.742, q.z * 1.816, q.tilt, 'YXZ');
      reveal = q.reveal;
    }
    // onView runs *after* the pose. Prepare the very first emerging
    // frame even though the previous frame kept the body hidden.
    if (t < 0.465 || (!root.visible && t > 1.143 && d > 64)) return;
    // Follow with the breast first when the visitor steps around the
    // egg, letting the neck finish the turn. Fold over the rim at rest.
    const interest = 1 - smoothstep(5.916, 12.072, d);
    alert += (interest - alert) * (1 - Math.exp(-dt * 4.5));
    const wake = alert * reveal;
    const see = Math.atan2(-delta.z, delta.x);
    const overShoulder = delta.x < -0.2 && Math.abs(delta.z) < 0.142 && Math.abs(yaw) > 1.809;
    const aim = overShoulder ? Math.sign(yaw) * 2.016 : clamp(see, -2.016, 2.016);
    const turn = 1 - Math.exp(-dt * 7.13);
    yaw += (aim * alert - yaw) * turn;
    const tilt = -Math.atan2(delta.y + 0.972, Math.hypot(delta.x, delta.z));
    pitch += (clamp(tilt, -0.427, 0.446) - pitch) * turn;
    const call = chirp(t - callAt),
      flap = pop(t - 0.707, 1.117) + 0.481 * pop(t - 1.912, 0.621);
    const breath = 0.043 * sin(t * 4.732),
      hop = 0.118 * pop(t - 0.711, 0.446);
    const blink = 1 - 0.967 * Math.max(0, sin(t * 2.186 + 0.743 * sin(t * 0.754))) ** 72;
    const lift = 1 - 0.943 * (1 - wake);
    root.position.set(anchor.x - 0.104, anchor.y - 1.371 + 1.006 * reveal + 0.096 * wake + hop, anchor.z);
    root.rotation.set(0.028 * sin(3.17 * t), PI * 0.5 + yaw * 0.511, 0, 'YXZ');
    breast.scale.y = 0.804 + lift * 0.228 + breath;
    neck.rotation.set(
      pitch * wake - 0.334 * call + 0.064 * sin(3.493 * t) + 0.633 * (1 - wake),
      yaw * 0.487 + 0.071 * sin(3.156 * t),
      0.171 * sin(2.626 * t) + 0.26 * (1 - wake),
      'YXZ',
    );
    jaw.rotation.x = 0.027 + 0.729 * call;
    tail.rotation.x = 0.176 * sin(t * 5.881) - flap * 0.369;
    for (let i = 0; i < 2; i++) {
      const s = SIDES[i];
      eyes[i].scale.y = blink * lift;
      wings[i].rotation.set(
        0,
        -s * (0.081 + flap * 1.165),
        s * (breath + flap * (0.376 + 0.781 * cos(t * 19.742 + s * 0.311))),
        'ZXY',
      );
    }
  });
}
