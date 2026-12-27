import * as THREE from 'three';
import type { Game } from '../../../cuts/types.ts';
import { lights } from '../../render/lit.ts';
import type { PointLight } from '../../render/lit.ts';
import type { Dresser } from '../dress.ts';
import { GAUGE, nearestTrackS, trackFrame } from '../rail.ts';
import { roomSolids } from './railway-room.ts';
import { buildRailwayCar } from './railway-car.ts';
import { haltBallast } from './railway-ballast.ts';
import { made } from './town.ts';
import { Rng } from '../../core/noise.ts';
import { bedColour, rock } from './nature.ts';

export function sidingFrame() {
  const halt = nearestTrackS(264, 206);
  const f = trackFrame(halt);
  return { ...f, halt, x: f.x + 5.8 * f.tz + 1.6 * f.tx, z: f.z - 5.8 * f.tx + 1.6 * f.tz };
}

/**
 * The bank under the spur. The wash comes in under it from the butte's side, two to three metres deep, and the ties hung
 * over a ditch one could fall into between two of them. Stone was tipped there to carry it: level under the ties, then
 * down to the wash as steep as loose stone lies. `x` is across the line, toward the butte, `floor` the land.
 */
export function spurBank(floor: (x: number, z: number) => number, x: number, z: number): number {
  const land = floor(x, z);
  if (z < BANK.z0 || z > BANK.z1 || x < -1.7) return land;
  const ends = Math.min(1, (z - BANK.z0) / 1.6, (BANK.z1 - z) / 1.6);
  const over = Math.max(0, x - 1.45);
  const rough = 0.05 * Math.sin(x * 2.9 + z * 1.7) + 0.04 * Math.sin(z * 3.7 - x * 1.3);
  // (under the main line's own ballast on that side, not through it)
  const top = -0.27 - Math.max(0, -1.1 - x) * 0.7 - over * 0.62 - rough * Math.min(1, over) - (1 - ends) * 0.7;
  return Math.max(land, top);
}
const BANK = { z0: -13.4, z1: 21 };

function layBank(d: Dresser, f: ReturnType<typeof sidingFrame>, floor: (x: number, z: number) => number): void {
  const [nx, nz] = [13, 35];
  const at = (i: number, j: number): [number, number] => [-1.7 + (i / (nx - 1)) * 7.7, BANK.z0 + (j / (nz - 1)) * (BANK.z1 - BANK.z0)];
  const pos = new Float32Array(nx * nz * 3);
  const over = new Uint8Array(nx * nz);
  const [att, sn] = [new Uint8Array(nx * nz * 4), new Int8Array(nx * nz * 4)];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const [x, z] = at(i, j);
    const k = j * nx + i;
    const y = spurBank(floor, x, z);
    const land = floor(x, z);
    over[k] = y > land + 0.02 ? 1 : 0;
    // (what lies on the land goes under it, so that the edge is where the two cross)
    pos.set([f.x + f.tz * x + f.tx * z, f.y + (over[k] ? y : Math.min(y, spurBank(() => -99, x, z)) - 0.12), f.z - f.tx * x + f.tz * z], k * 3);
    const e = 0.4;
    const [dx, dz] = [(spurBank(() => -99, x + e, z) - spurBank(() => -99, x - e, z)) / (2 * e), 0];
    const l = Math.hypot(dx, 1, dz);
    sn.set([Math.round((-dx * f.tz / l) * 127), Math.round(127 / l), Math.round((dx * f.tx / l) * 127), 4], k * 4);
    att.set([Math.round(225 - 45 * Math.min(1, Math.max(0, x - 1.4) / 3)), 21, 0, 96 + ((i * 37 + j * 53) % 48)], k * 4);
  }
  const index: number[] = [];
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const [a, b, c, e] = [j * nx + i, j * nx + i + 1, (j + 1) * nx + i, (j + 1) * nx + i + 1];
    if (over[a]! + over[b]! + over[c]! + over[e]! === 0) continue;
    index.push(a, c, b, b, c, e);
  }
  const idx = new Uint32Array(index);
  d.aprons.push({ pos, att, sn, index: idx });
  d.physics.addTrimesh(pos, idx);
}

/** A short spur off the far rail, on a bank of tipped stone where the wash runs in under it. */
export function laySiding(d: Dresser) {
  const f = sidingFrame(), join = trackFrame(f.halt + 29);
  const end = new THREE.Vector2((join.x - f.x) * f.tz - (join.z - f.z) * f.tx,
    (join.x - f.x) * f.tx + (join.z - f.z) * f.tz);
  const curve = new THREE.CubicBezierCurve(new THREE.Vector2(0, 9), new THREE.Vector2(0, 17),
    end.clone().sub(new THREE.Vector2(Math.sin(join.yaw - f.yaw), Math.cos(join.yaw - f.yaw)).multiplyScalar(9)), end);
  d.place(f.x, f.z, f.yaw, m => {
    const wood = 0x513729;
    const bed = (length: number) => {
      for (const s of [-1, 1]) {
        m.box(s * GAUGE / 2, -0.076, 0, 0.094, 0.14, length + 0.015, 0x645757, 0.45);
        m.box(s * GAUGE / 2, -0.338, 0, 0.32, 0.19, length + 0.033, wood);
      }
      const n = Math.round(length / 0.6);
      for (let i = 0; i < n; i++) m.box(0, -0.198, length * ((i + 0.5) / n - 0.5), 2.34, 0.11, 0.214, wood);
    };
    m.push().translate(0, 0, -1.2);
    bed(20.4);
    m.pop();
    const land = (x: number, z: number) => d.ground.heightAt(f.x + f.tz * x + f.tx * z, f.z - f.tx * x + f.tz * z) - f.y;
    const floor = (x: number, z: number) => spurBank(land, x, z);
    layBank(d, f, land);
    haltBallast(m, f.halt, floor);
    for (const z of [-10.8, -8, -5, -2, 1, 4, 7, 9]) {
      for (const s of [-1, 1]) {
        const foot = Math.min(-0.84, floor(s * 0.78, z) - 0.23);
        m.box(s * 0.78, (foot - 0.52) / 2, z, 0.24, -0.52 - foot, 0.24, wood);
        if (foot < -1.46) m.rod([s * 0.78, foot + 0.15, z], [-s * 0.78, -0.56, z], 0.088, 0.088, 4, 0x734731);
      }
      m.box(0, -0.526, z, 2.21, 0.22, 0.25, wood);
    }
    // The butte's foot has slid over the rail on its side, two metres of it: the stones that came down with it. (Bare, the
    // land went up through the rail and the tie ends stood out of it.) All lower than the private car's floor.
    const fall = new Rng(6143);
    const red = bedColour(f.y + 6);
    for (const [x, z, r] of [[0.82, 5.9, 0.2], [1.05, 6.6, 0.34], [0.62, 6.9, 0.17], [0.98, 7.5, 0.42], [0.5, 7.8, 0.22], [0.86, 8.5, 0.36], [1.3, 9.2, 0.44], [0.55, 9, 0.15], [0.78, 9.9, 0.26], [0.2, 7.3, 0.12], [1.35, 10.3, 0.24], [0.1, 8.4, 0.1]] as const) {
      m.push().translate(x, Math.max(-0.2, Math.min(0.2, floor(x, z))) - r * 0.12, z).rotate(fall.range(-0.2, 0.2), fall.range(0, 6.3), fall.range(-0.2, 0.2));
      rock(m, fall, r * 1.15, r * 0.85, r, [red[0] * 0.92, red[1] * 0.68, red[2] * 0.62], { style: 'block', sink: 0.3, cheap: r < 0.24 });
      m.pop();
    }
    // Thin gravel and dry bunches on the shoulder. No props in either
    // gauge, or on the approach to the boarding steps of the private car.
    for (const [i, z] of [-11.1, -6.4, -4.9, -2.1, 1.24, 3.82, 8.53, 10.32, 12.7].entries()) {
      const x = -2.52 - (i % 3) * 0.38;
      const y = floor(x, z);
      if (y > -0.25 || y < -1.1) continue;
      const s = 0.66 + (i % 4) * 0.09;
      made(m, 'fall_chips', x, y - 0.04, z, 1.2 + i * 0.13, [0.69, 0.55, 0.68], [0.62, 1.2, 2.6]); // (dusted: in the red of the beds they glowed on the pale silt)
      made(m, i % 3 ? 'grass_a' : 'sage_c', x, y - 0.03, z, i * 2.35, [s, s, s]);
      made(m, 'grass_b', x + 0.28, floor(x + 0.28, z + 0.37) - 0.025, z + 0.37, i * 0.87);
    }
    const points = curve.getSpacedPoints(10);
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      m.push().translate((a.x + b.x) / 2, 0, (a.y + b.y) / 2).rotate(0, Math.atan2(b.x - a.x, b.y - a.y), 0);
      bed(a.distanceTo(b));
      m.pop();
    }
  }, f.y);
}

export class RailwaySiding {
  readonly frame = sidingFrame();
  car?: ReturnType<typeof buildRailwayCar>;
  private lamp?: PointLight;
  private solids?: ReturnType<typeof roomSolids>;
  private readonly g: Game;
  constructor(g: Game) { this.g = g;
    this.update();
  }

  get stage() {
    const stage = this.g.state.getFlag('rail:car');
    return typeof stage === 'number' && stage >= 0 && stage <= 4 && Number.isInteger(stage) ? stage : -1;
  }

  update(away = false) {
    const g = this.g, f = this.frame;
    const stage = away ? -1 : this.stage;
    if (stage < 0) {
      if (this.car) this.car.mesh.visible = false;
      this.solids?.(-1);
      if (this.lamp) {
        lights.remove(this.lamp);
        this.lamp = undefined;
      }
      return;
    }
    if (!this.car) {
      this.car = buildRailwayCar(stage);
      this.solids = roomSolids(g.physics, f);
      this.car.mesh.position.set(f.x, f.y, f.z);
      this.car.mesh.rotation.y = f.yaw;
      g.gfx.scene.add(this.car.mesh);
    }
    this.solids!(stage);
    this.car.setStage(stage);
    const d = g.gfx.camera.position.distanceToSquared(this.car.mesh.position);
    this.car.mesh.visible = d < 400 ** 2;
    this.car.setFar(d > (this.car.far.visible ? 64 : 72) ** 2);
    // One shared pool. The moving lamps use the same finite life, keeping
    // the light out of the permanent lamp bake when the car is away.
    if (stage && !this.car.far.visible) {
      const p = this.lamp ??= lights.add(new THREE.Vector3(), 0xffbb79, 5.45,
        { ttl: 60, flicker: 0.094, priority: 0.62 });
      p.ttl = p.life;
      p.intensity = stage === 4 ? 0.75 : 0.58;
      if (stage === 1) p.pos.set(0.812, 2.274, -4.42);
      else p.pos.set(0.22, stage === 4 ? 3.08 : 2.47, -0.17);
      p.pos.applyQuaternion(this.car.mesh.quaternion).add(this.car.mesh.position);
    } else if (this.lamp) {
      this.lamp.ttl = this.lamp.life;
      this.lamp.pos.y = -9999;
    }
  }
}
