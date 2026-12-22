/** The outside clutch still has a chick. Its wingbeats are strongest
 * as boards crest the updraft and just before visitors reach the nest. */
import { Rig } from '../../entities/rig.ts';
import { V, curl, eye, feather, ivory, lock, loft, nacre, pebble, sides, wool } from '../../entities/bestiary/form.ts';
import { plume } from '../../entities/bestiary/plume.ts';
import { clamp, smoothstep } from '../../util/noise.ts';
import type { Zone } from '../zone.ts';

const belly = 0xffe5ad,
  frost = 0xc5f0ff,
  storm = 0x151737,
  rim = 0x505c93;
const { sin, cos } = Math;

export function youngCrow() {
  return new Rig(
    [
      { name: 'breast', parent: null, pos: [0, 0.25, 0] },
      { name: 'head', parent: 'breast', pos: [0, 0.851, 0.271] },
      { name: 'mandible', parent: 'head', pos: [0, 1.085, 0.66] },
      { name: 'tail', parent: 'breast', pos: [0, 0.476, -0.313] },
      ...sides.flatMap((s) => [
        { name: 'wing' + s, parent: 'breast', pos: [s * 0.484, 0.755, 0.21] as [number, number, number] },
        { name: 'eye' + s, parent: 'head', pos: [s * 0.306, 1.207, 0.735] as [number, number, number] },
      ]),
      { name: 'feet', parent: null, pos: [0, 0, 0] },
    ],
    (b, bone) => {
      bone('feet');
      for (const s of sides) {
        curl(b, V(s * 0.227, 0.412, 0.054), V(s * 0.28, 0.127, 0.02), V(s * 0.299, 0.018, 0.231), 0.134, 0.093, {
          color: 0x924336,
          tip: 0xed8833,
          sides: 7,
        });
        for (let j = -1; j <= 1; j++) {
          curl(
            b,
            V(s * 0.3, 0.036, 0.184),
            V(s * 0.3 + j * 0.094, 0.096, 0.417),
            V(s * 0.286 + j * 0.168, -0.065, 0.619 - 0.053 * j * j),
            0.061,
            0.021,
            { color: 0xf9bb41, tip: 0x522535, sides: 6 },
          );
        }
      }
      bone('breast');
      const up = V(0, 1, 0),
        front = V(0, 0, 1);
      loft(
        b,
        [
          [0, 0.31, -0.93, 0.04],
          [0, 0.371, -0.66, 0.391],
          [0, 0.478, -0.32, 0.576, 0.849],
          [0, 0.573, 0.079, 0.62, 0.932],
          [0, 0.61, 0.339, 0.572, 0.94],
          [0, 0.667, 0.548, 0.358, 1.13],
          [0, 0.711, 0.707, 0.096],
        ],
        { color: storm, tip: rim, underside: 0xa66964, sides: 15, finish: feather, sss: 0.26 },
      );
      pebble(b, 0, 0.581, 0.324, 0.487, 0.489, 0.412, wool(0x9a6354, ivory), 13);
      for (const s of sides) {
        for (let j = 0; j < 5; j++) {
          const t = j / 4,
            x = s * (t * 0.388 + 0.047);
          lock(
            b,
            V(x, 0.861, 0.562 - 0.182 * t),
            V(1.174 * x, 0.653, 0.894 - 0.233 * t),
            V(0.912 * x, 0.242 - 0.081 * cos(t * 8), 0.639 - 0.137 * t),
            0.117,
            ivory,
            t > 0.72 ? 0x75a4cb : belly,
            V(1, 0, 0),
            0.538,
          );
          lock(
            b,
            V(0.497 * s, 0.473 + 0.081 * j, 0.193 - 0.144 * j),
            V(s * 0.574, 0.294 + 0.044 * j, 0.142 - 0.139 * j),
            V(s * 0.696, 0.191 + 0.092 * j, 0.037 - 0.14 * j),
            0.138,
            storm,
            rim,
            front,
            0.493,
            false,
          );
        }
      }
      bone('head');
      pebble(b, 0, 1.161, 0.37, 0.556, 0.511, 0.553, wool(storm, 0x4569a9), 18);
      pebble(b, 0, 0.984, 0.566, 0.425, 0.223, 0.35, wool(0xdb9874, ivory), 12);
      for (let j = -2; j <= 2; j++) {
        const f = j * 0.5,
          x = 0.144 * j;
        lock(
          b,
          V(x, 1.456, 0.382),
          V(x + 0.047, 1.847 - 0.116 * f * f, 0.241),
          V(x * 1.38 - 0.099, 1.891 - 0.268 * f * f, -0.072 - 0.071 * f),
          0.136,
          0x263557,
          j % 2 ? rim : 0x82bad5,
          V(1, 0, 0),
          0.737,
        );
      }
      for (const s of sides) {
        const n = V(s, 0.23, 0.34);
        for (let j = 0; j < 5; j++) {
          const t = j / 4;
          plume(
            b,
            V(0.39 * s, 1.357 - 0.227 * t, 0.527),
            V(s * (0.692 - 0.047 * t), 1.363 - 0.345 * t, 0.399),
            V(s * (0.598 - 0.053 * t), 1.487 - 0.645 * t, 0.021 - 0.045 * t),
            0.121,
            storm,
            j > 2 ? 0x7093c1 : rim,
            j === 3 ? frost : 0x5f8ccb,
            n,
            false,
            j === 3,
          );
        }
        for (let j = 0; j < 3; j++) {
          const y = 0.934 - j * 0.087;
          lock(
            b,
            V(s * 0.201, y, 0.733),
            V(s * 0.394, y - 0.013, 0.698),
            V(0.511 * s, y - 0.037, 0.418),
            0.083,
            ivory,
            j === 2 ? 0xd4b08f : frost,
            up,
            0.624,
            false,
          );
        }
        lock(
          b,
          V(s * 0.089, 1.318, 0.782),
          V(s * 0.239, 1.486, 0.791),
          V(s * 0.476, 1.431, 0.565),
          0.055,
          0x283b71,
          0x70afd1,
          up,
          0.745,
        );
        bone('eye' + s);
        eye(b, s, s * 0.306, 1.207, 0.735, s * 0.536, 0.162, 0xffb32d, 1.083, true, 0.738);
        bone('head');
      }
      // Thick yolk-yellow gape pads, a shorter pale hook than the adults'.
      loft(
        b,
        [
          [0, 1.11, 0.672, 0.166, 0.61],
          [0, 1.123, 0.783, 0.218, 0.612],
          [0, 1.137, 0.918, 0.168, 0.642],
          [0, 1.109, 1.069, 0.092, 0.759],
          [0, 1.043, 1.131, 0.025],
          [0, 1.019, 1.127, 0.008],
        ],
        { color: 0xd87425, tip: 0xffdf6d, underside: 0x91283c, sides: 13, finish: nacre },
      );
      for (const s of sides) {
        pebble(b, 0.109 * s, 1.201, 0.918, 0.038, 0.019, 0.031, { color: 0x63262e }, 8);
        pebble(b, 0.193 * s, 1.075, 0.824, 0.076, 0.054, 0.091, { color: 0xffcd4a, finish: nacre }, 9);
      }
      bone('mandible');
      loft(
        b,
        [
          [0, 1.062, 0.697, 0.142, 0.521],
          [0, 1.04, 0.823, 0.193, 0.437],
          [0, 1.033, 0.995, 0.11, 0.498],
          [0, 1.04, 1.108, 0.012],
        ],
        { color: 0xae3d2b, tip: 0xffbb4c, sides: 11, finish: nacre },
      );
      pebble(b, 0, 1.074, 0.875, 0.143, 0.023, 0.177, { color: 0xbe3f42, sss: 0.53 }, 9);
      bone('tail');
      for (let j = -2; j <= 2; j++) {
        const x = j * 0.148;
        plume(
          b,
          V(x * 0.581, 0.472, -0.366),
          V(x, 0.524, -0.783),
          V(x * 1.361, 0.679 - 0.039 * j * j, -1.411 + 0.068 * j * j),
          0.133,
          storm,
          rim,
          frost,
          up,
          false,
          true,
        );
      }
      for (const s of sides) {
        bone('wing' + s);
        pebble(b, s * 0.527, 0.647, -0.119, 0.201, 0.317, 0.539, wool(storm, 0x405793), 10);
        const side = V(s, 0.374, 0);
        for (let j = 0; j < 8; j++) {
          const f = j / 7;
          plume(
            b,
            V(s * 0.603, 0.83 - 0.361 * f, 0.242),
            V(s * 0.749, 0.912 - 0.486 * f, -0.36),
            V(s * (0.561 + 0.106 * f), 0.765 - 0.462 * f, -1.131 + 0.514 * f),
            0.113,
            storm,
            rim,
            j > 4 ? 0xa6b4ea : 0x99e7ff,
            side,
            true,
            j < 5,
          );
          plume(
            b,
            V(s * 0.531, 0.811 - 0.282 * f, 0.293),
            V(s * 0.82, 0.957 - 0.614 * f, 0.08),
            V(s * 0.727, 0.797 - 0.476 * f, -0.432 + 0.166 * f),
            0.114,
            storm,
            0x3c528d,
            j > 4 ? rim : 0x708fc4,
            side,
            false,
          );
        }
      }
    },
    { cacheKey: 'aerie:stormcrow-chick' },
  );
}

export function resident(z: Zone) {
  const rig = youngCrow();
  const anchor = z.pt('aerie', 0, 0).add(V(22.052, -7.226, -39.316));
  const angle = -2.24,
    tangent = V(cos(angle), 0, -sin(angle)),
    forward = V(sin(angle), 0, cos(angle));
  const delta = V();
  rig.root.name = 'Aerie • last chick';
  rig.root.position.copy(anchor);
  rig.root.rotation.y = angle;
  // Include the swept wing arcs in one conservative envelope.
  rig.mesh.boundingSphere = rig.mesh.geometry.boundingSphere!.clone();
  rig.mesh.boundingSphere.radius += 1.8;
  rig.mesh.frustumCulled = true;
  const eye = sides.map((s) => rig.bone('eye' + s)),
    wing = sides.map((s) => rig.bone('wing' + s));
  const neck = rig.bone('head'),
    jaw = rig.bone('mandible'),
    breast = rig.bone('breast'),
    tail = rig.bone('tail');
  z.h.scene.add(rig.root);
  z.h.world.onView.push((eye) => {
    rig.root.visible = eye.distanceToSquared(anchor) < 106 ** 2;
  });
  z.onDispose(() => {
    rig.root.removeFromParent();
    rig.dispose();
  });
  let clock = 0,
    yaw = 0,
    pitch = 0,
    alert = 0;
  z.ticks.push((dt, { player }) => {
    clock += dt;
    if (!rig.root.visible) return;
    delta.copy(player.pos).sub(anchor);
    delta.y += 0.261;
    const t = clock,
      d = delta.length();
    const interest = 1 - smoothstep(14, 41, d);
    const speed = 1 - Math.exp(-dt * 8.731);
    alert += (interest - alert) * speed;
    const scan = sin(t * 1.419) * 0.52 + sin(t * 4.42) * 0.176;
    const x = delta.dot(tangent),
      f = delta.dot(forward);
    const aim = clamp(Math.atan2(x, f), -1.021, 1.021);
    yaw += (scan * (1 - alert) + aim * alert - yaw) * speed;
    const look = clamp(-Math.atan2(delta.y, Math.hypot(x, f)), -0.52, 0.441);
    pitch += (look * alert - 0.14 - pitch) * speed;
    const burst = t % 4.971;
    const lift = smoothstep(0.136, 0.354, burst) * (1 - smoothstep(1.26, 1.84, burst));
    const hop = lift * (0.26 + 0.74 * alert);
    const call = hop * (0.49 + 0.51 * sin(t * 12.971));
    const beat = sin((burst - 0.273) * 15.771);
    const breath = 0.032 * sin(t * 4.927);
    breast.scale.y = 1 + breath + hop * 0.08;
    neck.rotation.set(
      pitch - 0.41 * call + 0.09 * cos(t * 5.213),
      yaw + 0.073 * sin(t * 3.431),
      0.184 * sin(t * 2.813) - yaw * 0.12,
      'YXZ',
    );
    jaw.rotation.x = 0.025 + call * 0.616;
    tail.rotation.x = 0.151 * sin(t * 5.81) - hop * 0.426;
    const blink = 1 - 0.963 * Math.pow(Math.max(0, sin(t * 2.07 + 0.727 * sin(t * 1.091))), 87);
    for (let i = 0; i < 2; i++) {
      const s = sides[i];
      eye[i].scale.y = blink;
      wing[i].rotation.set(0, -s * (0.05 + hop * 1.101), s * (breath + hop * (0.227 + 0.773 * beat)), 'ZXY');
    }
  });
}
