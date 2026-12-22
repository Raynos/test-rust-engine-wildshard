import type { Group } from 'three';
import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { PI, SIDES, TAU, V } from '../kitewick/craft.ts';
import { caption } from '../kitewick/lettering.ts';
import type { Zone, ZoneCtx } from '../zone.ts';
import { band, crest } from './mosaic.ts';
import { basalt, brass, chalk, cool, gold, jade, steel, warm } from './palette.ts';

const vermilion = { color: 0xc84b23, kind: KIND.metal };
const ink = { color: 0x2f1f39, kind: KIND.metal };
const pearl = { color: 0xffe5b8, kind: KIND.metal };
const spindle = 1.293, offset = 1.321;

interface Control {
  site: string;
  flag: string;
  mark: string;
  x: number;
  z: number;
  yaw: number;
}

const root = { site: 'rootvault_air_1', flag: 'rootvault_air_1', mark: 'VANE', x: 5, z: 2, yaw: -1.008 };
const lantern = { site: 'rootvault_air_2', flag: 'rootvault_shutter_turned', mark: 'SHUTTER', x: -5, z: -1, yaw: 0 };
const intake = { site: 'rootvault_air_3', flag: 'rootvault_keel_pressure', mark: 'INTAKE', x: 5, z: -2, yaw: -0.87 };
const latch = { site: 'rootvault_keel_latch', flag: 'rootvault_air_3', mark: 'LATCH', x: -7, z: 3, yaw: 1.038 };
const heart = { site: 'rootvault_turn_wind', flag: '', mark: 'REVERSE', x: -9, z: -1, yaw: 1.46 };

function treadle(b: MeshBuilder, stage: number): void {
  b.cyl(1.014, 1.101, 0.087, 28, steel, 0, -0.039, 0);
  b.cyl(0.779, 0.842, 0.026, 28, jade, 0, 0.039, 0);
  const mid = detail(b, 'throughMid');
  b.ring(1.029, 0.036, 5, 30, brass, 0, 0.041, 0);
  b.push().translate(0, 0.065, 0).scale(0.541);
  crest(b, stage);
  b.pop();
  mid();
  const close = detail(b, 'near');
  for (let i = 0; i < 32; i++) {
    b.push().rotateY(TAU * i / 32);
    b.box(0.059, 0.029, 0.168, i % 4 ? gold : pearl, 0, 0.052, 0.903);
    b.pop();
  }
  close();
}

function stand(k: Kit, c: Control): void {
  const b = k.b;
  b.push().translate(0, 0, -offset);
  b.cyl(0.289, 0.445, 0.213, 8, basalt, 0, -0.028, 0);
  b.cyl(0.303, 0.299, 0.091, 8, brass, 0, 0.183, 0);
  b.cyl(0.204, 0.253, 0.498, 7, chalk, 0, 0.266, 0);
  b.cyl(0.261, 0.271, 0.161, 8, jade, 0, 0.636, 0);
  b.cyl(0.089, 0.157, 0.61, 6, steel, 0, 0.683, -0.141);
  b.box(0.712, 0.221, 0.164, jade, 0, 0.591, 0.185);
  for (const s of SIDES) {
    b.beam(V(0.161 * s, 0.618, -0.136), V(0.517 * s, spindle, -0.063), 0.072, gold);
  }
  k.solid(0, 0.829, -offset, 0.284, 0.829, 0.243, 'stone');
  const mid = detail(b, 'throughMid');
  b.box(0.651, 0.174, 0.019, ink, 0, 0.589, 0.268);
  b.push().translate(0, 0.59, 0.279);
  caption(b, c.mark, 0.104, 0.609, pearl);
  b.pop();
  for (const s of SIDES) b.box(0.711, 0.023, 0.18, brass, 0, 0.588 + 0.1 * s, 0.188);
  mid();
  const close = detail(b, 'near');
  for (let j = 0; j < 7; j++) {
    b.push().rotateY(TAU * (j + 0.5) / 7);
    b.beam(V(0, 0.241, 0.223), V(0.023, 0.633, 0.203), 0.034, gold);
    b.pop();
  }
  close();
  b.pop();
}

function casing(b: MeshBuilder, stage: number): void {
  const lamp = stage === 1 ? warm : cool;
  b.torus(0.573, 0.063, 7, 22, jade);
  b.torus(0.583, 0.035, 6, 22, brass, 0, 0, 0.052);
  b.torus(0.53, 0.021, 5, 22, lamp, 0, 0, 0.033);
  const close = detail(b, 'near');
  for (let j = 0; j < 16; j++) {
    b.push().rotateZ(TAU * j / 16);
    b.box(0.053, 0.093, 0.059, j % 4 ? gold : vermilion, 0, 0.586, 0.082);
    b.pop();
  }
  close();
}

/** A fan with a real pitch. The scalloped rear edge of each leaf
 * clears the rim, including the open face seen between the blades. */
export function turbine(b: MeshBuilder, n: number): void {
  b.push().rotateX(PI / 2);
  b.cyl(0.137, 0.173, 0.241, 10, brass, 0, -0.094, 0);
  b.cyl(0.081, 0.107, 0.067, 8, vermilion, 0, 0.14, 0);
  b.cyl(0.064, 0.064, 0.029, 6, warm, 0, 0.202, 0);
  b.pop();
  for (let j = 0; j < n; j++) {
    b.push().rotateZ(TAU * j / n);
    const v = (r: number, a: number, z: number) => V(r * Math.sin(a / n), r * Math.cos(a / n), z);
    const a = v(0.109, -0.17, 0.027), c = v(0.339, -0.91, 0.11);
    const d = v(0.483, -0.34, 0.091), e = v(0.497, 1.811, 0.015);
    const f = v(0.421, 3.101, -0.075), g = v(0.302, 2.201, -0.049);
    const h = v(0.09, 2.512, -0.046), m = v(0.316, 0.769, 0.041);
    b.quad(a, m, d, c, brass, true);
    b.tri(d, m, e, pearl, true);
    b.quad(m, g, f, e, gold, true);
    b.quad(a, h, g, m, jade, true);
    const close = detail(b, 'near');
    b.pole(a, m, 0.018, 5, gold);
    b.pole(m, e, 0.014, 5, brass);
    b.pop();
    close();
  }
}

function shutter(b: MeshBuilder): void {
  for (const s of SIDES) {
    b.cyl(0.311, 0.311, 0.073, 12, jade, 0, 0.406 * s - 0.036, 0);
    b.cyl(0.322, 0.322, 0.028, 12, brass, 0, 0.406 * s - 0.014, 0);
  }
  b.cyl(0.204, 0.23, 0.813, 10, warm, 0, -0.406, 0);
  for (let j = 0; j < 14; j++) {
    b.push().rotateY(TAU * j / 14);
    b.box(0.027, 0.822, 0.043, brass, 0, 0, 0.264);
    if (j < 4 || j > 10) {
      b.box(0.132, 0.782, 0.041, jade, 0, 0, 0.294);
      b.box(0.044, 0.41, 0.041, gold, 0, 0, 0.323);
      if (j === 0) b.box(0.06, 0.163, 0.041, warm, 0, 0, 0.347);
    } else {
      const close = detail(b, 'near');
      b.beam(V(0, -0.369, 0.268), V(0.129, 0.103, 0.239), 0.015, gold);
      b.beam(V(0, 0.373, 0.268), V(0.129, -0.095, 0.239), 0.015, gold);
      close();
    }
    b.pop();
  }
}

function intakeDrum(b: MeshBuilder): void {
  turbine(b, 8);
  b.torus(0.477, 0.024, 5, 19, brass, 0, 0, 0.108);
  for (let j = 0; j < 8; j++) {
    b.push().rotateZ(PI * j / 4);
    b.box(0.054, 0.092, 0.071, jade, 0, 0.446, 0.133);
    b.pop();
  }
}

function latchArm(b: MeshBuilder): void {
  b.box(0.078, 0.808, 0.097, gold, 0, 0.243, 0.14);
  b.push().rotateX(PI / 2);
  b.cyl(0.111, 0.168, 0.128, 8, brass, 0, 0.161, 0);
  b.cyl(0.073, 0.073, 0.062, 6, cool, 0, 0.275, 0);
  b.cyl(0.089, 0.094, 0.24, 7, jade, 0, 0.092, -0.612);
  b.pop();
  b.box(0.461, 0.117, 0.114, vermilion, 0, 0.616, 0.304);
  for (const s of SIDES) b.box(0.059, 0.145, 0.151, brass, 0.212 * s, 0.616, 0.304);
}

function ratchet(b: MeshBuilder): void {
  b.push().rotateX(PI / 2);
  b.cyl(0.547, 0.539, 0.114, 20, steel, 0, -0.109);
  b.cyl(0.308, 0.371, 0.091, 20, jade);
  b.pop();
  b.torus(0.307, 0.022, 5, 18, brass, 0, 0, 0.073);
  const close = detail(b, 'near');
  for (let j = 0; j < 21; j++) {
    b.push().rotateZ(TAU * j / 21);
    b.box(0.033, 0.09, 0.037, j === 3 ? warm : j === 18 ? cool : brass, 0, 0.433, 0.018);
    b.pop();
  }
  close();
}

/** The control footprint stays at the interaction. Its spindle is
 * 1.321 m behind that mark, outside the standing and worker lanes. */
function install(z: Zone, k: Kit, cx: number, y: number, cz: number, c: Control, stage: number): void {
  const arena = c === heart;
  k.at(cx + c.x, y, cz + c.z, c.yaw);
  const b = k.b;
  treadle(b, stage);
  if (arena) {
    // The Keelwarden can cross the control. Keep everything flush.
    b.cyl(0.769, 0.81, 0.024, 22, ink, 0, 0.08, 0);
    b.push().translate(0, 0.131, 1.217).rotateX(-PI / 2);
    b.box(1.341, 0.311, 0.136, steel, 0, 0, -0.091);
    caption(b, c.mark, 0.168, 1.211, pearl);
    b.pop();
  } else {
    stand(k, c);
    b.push().translate(0, spindle, -offset);
    casing(b, stage);
    if (c === latch) ratchet(b);
    if (c === lantern) {
      b.cyl(0, 0.407, 0.23, 8, jade, 0, 0.439, 0);
      b.cyl(0.087, 0.087, 0.104, 7, brass, 0, 0.609, 0);
      b.torus(0.095, 0.022, 5, 10, gold, 0, 0.773, 0);
    } else if (c !== latch) {
      for (let j = 0; j < 3; j++) {
        b.push().rotateZ(TAU * j / 3);
        b.box(0.066, 0.507, 0.048, steel, 0, 0.266, -0.108);
        b.pop();
      }
    }
    b.pop();
  }
  const moving = z.piece(({ b }) => {
    if (c === lantern) shutter(b);
    else if (c === latch) latchArm(b);
    else if (c === intake) intakeDrum(b);
    else if (arena) {
      b.scale(1.386, 1.386, 0.234);
      turbine(b, 8);
    } else turbine(b, 5);
  });
  moving.name = c.site;
  moving.position.copy(arena ? k.world(0, 0.138, 0) : k.world(0, spindle, -offset));
  moving.rotation.set(arena ? -PI / 2 : 0, c.yaw, 0, 'YXZ');

  const lit = z.piece(({ b }) => {
    b.cyl(0.113, 0.113, 0.046, 8, cool, 0, 0.069, 0);
    band(b, 0.761, 0.089, arena ? 0.174 : 0.077, 26, cool);
    if (!arena) b.torus(0.554, 0.021, 5, 22, cool, 0, spindle, 0.098 - offset);
  }, false);
  lit.name = c.site + ' • flowing';
  lit.position.copy(k.world(0, 0, 0));
  lit.rotation.y = c.yaw;
  lit.visible = false;
  drive(z, c, moving, lit);
}

function drive(z: Zone, c: Control, moving: Group, lit: Group): void {
  let previous: ZoneCtx['rpg']['core']['state'] | undefined;
  let turn = 0, phase = 0;
  z.ticks.push((dt, { rpg, combat, player }) => {
    const state = rpg.core.state;
    const fresh = previous !== state;
    previous = state;
    let reversed = false;
    let ready = false;
    if (c === heart) {
      if (moving.position.distanceToSquared(player.pos) > 45 ** 2) return;
      reversed = combat.enemies.some((e: any) => e.state === 'stagger' && e.attackId === 'rootvault_turn_wind');
      ready = combat.canUseArenaAction('rootvault_turn_wind', moving.position);
    } else {
      reversed = !!rpg.flag(c.flag) || !!rpg.flag(c.site);
      if (c === latch) ready = !!rpg.flag('rootvault_keel_pressure');
    }
    const goal = reversed ? 1 : 0;
    turn = fresh ? goal : turn + Math.min(Math.max(goal - turn, -dt * 1.82), dt * 1.82);
    const travel = turn * turn * (3 - 2 * turn);
    lit.visible = reversed || (ready && Math.sin(z.time * 12) > -0.366);
    if (c === lantern) moving.rotation.y = c.yaw + PI * travel;
    else if (c === latch) moving.rotation.z = 0.919 - travel * 1.838;
    else {
      const velocity = c === heart ? 2.316 - 10.712 * travel : (c === root ? 4.731 : 7.576) * travel;
      phase = fresh ? 0 : (phase + velocity * dt) % TAU;
      moving.rotation.z = phase;
    }
  });
}

export function galleryControls(z: Zone, k: Kit, cx: number, y: number, cz: number, stage: number): void {
  install(z, k, cx, y, cz, [root, lantern, intake, heart][stage], stage);
  if (stage === 2) install(z, k, cx, y, cz, latch, stage);
}
