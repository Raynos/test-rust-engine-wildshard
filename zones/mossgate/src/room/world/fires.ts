// Every fire in the zone: where it is, and the system that lights it, keeps it
// burning, pushes the mist back from it and lets it light the world around it.
import * as THREE from 'three';
import type { GameBus } from '../../cuts/types.ts';
import { FIRES } from '../data/roster.ts';
import type { FireId, FireKind } from '../data/roster.ts';
import type { Flames, Particles, Flame } from '../render/fx.ts';
import type { LightPool } from '../render/globals.ts';
import type { WorldMap, WakeSource } from './maps.ts';
import type { CaveLight } from './cave-light.ts';
import { P } from './layout.ts';

/** Surface fires: [x, z]. Their height comes from the prop that holds them. */
export const FIRE_XZ: Partial<Record<FireId, [number, number]>> = {
  hollow_pond: [8.6, -6.4], hollow_gate: [-4.6, 29.6], hollow_shrine: [-20.2, -16.6],
  meadow_stile: [41, 80], meadow_green: [66, -22], meadow_mill: [100, 20], meadow_ford: [80, 112],
  thicket_edge: [-87, 30], thicket_oak: [-160, -20], thicket_canopy: [-140, 47], thicket_dell: [-112, 98],
  bog_causeway: [109, 146], bog_stones: [151, 121], bog_mill: [141, 181], bog_reeds: [196, 139],
  // (the Giant's own five bowls, boots to crown, are placed by the Giant: see GIANT_FIRES in world/giant.ts)
  quarry_road: [107, -67], quarry_floor: [150.5, -149.5], quarry_rim: [108, -177],
  ridge_pass: [17, -181], ridge_crag: [-57, -96], ridge_saddle: [-35, -170], ridge_tarn: [-98, -146],
  downs_wall: [-73, 92], downs_tumble: [-57, 129], downs_ninewicks: [P.nine_wicks[0], P.nine_wicks[1]], downs_barrow: [-178, 181],
  thornring: [P.thornring[0], P.thornring[1]],
  beacon_bog: [P.sedge_tor[0], P.sedge_tor[1]],
  beacon_downs: [P.barrow_hill[0], P.barrow_hill[1]], beacon_ridge: [P.high_beacon[0], P.high_beacon[1]],
};

const WAKE_RADIUS: Record<FireKind, number> = { brazier: 78, beacon: 215, lantern: 0, hearth: 0 };

export interface Fire {
  id: FireId;
  kind: FireKind;
  pos: THREE.Vector3;
  lit: boolean;
  flame: Flame;
  wake: WakeSource | null;
  baked: CaveLight | null;
  /** seconds since lit, for the spreading light */
  age: number;
  under: boolean;
  smokeT: number;
}

export class FireSystem {
  readonly fires = new Map<FireId, Fire>();
  private list: Fire[] = [];
  private scratch: Fire[] = [];

  private flames: Flames;
  private particles: Particles;
  private world: WorldMap;
  private bus: GameBus;
  constructor(flames: Flames, particles: Particles, world: WorldMap, bus: GameBus) { this.flames = flames; this.particles = particles; this.world = world; this.bus = bus;}

  /** Register a fire at the spot its prop made for it. */
  add(id: FireId, x: number, y: number, z: number, under = false): Fire {
    const def = FIRES[id];
    const size = def.kind === 'beacon' ? 4.6 : def.kind === 'hearth' ? 2.2 : def.kind === 'lantern' ? 0.9 : 1.25;
    const flame = this.flames.add(x, y, z, size, false);
    if (def.kind === 'beacon' || under) flame.steady = true;
    const f: Fire = { id, kind: def.kind, pos: new THREE.Vector3(x, y, z), lit: false, flame, wake: null, baked: null, age: 0, under, smokeT: 0 };
    this.fires.set(id, f);
    this.list.push(f);
    return f;
  }

  isLit(id: FireId): boolean { return this.fires.get(id)?.lit ?? false; }

  /** Light a fire. `quiet` restores a saved fire with no fanfare. */
  light(id: FireId, quiet = false, relight = false): boolean {
    const f = this.fires.get(id), def = FIRES[id];
    if (!f || f.lit) return false;
    f.lit = true;
    f.flame.on = true;
    f.age = quiet ? 999 : 0;
    if (!f.under && WAKE_RADIUS[f.kind] > 0) {
      f.wake = { x: f.pos.x, z: f.pos.z, radius: WAKE_RADIUS[f.kind], grow: quiet ? 1 : 0 };
      this.world.wake.push(f.wake);
      this.world.dirty = true;
    } else if (f.under) {
      // a hearth warms a hall and a lantern a cave; down the barrow stair each fire only wins back its own stretch of the dark
      const road = def.zone === 'barrowroads' && f.kind !== 'hearth';
      f.baked = {
        x: f.pos.x, y: f.pos.y, z: f.pos.z,
        radius: f.kind === 'hearth' ? 84 : road ? (f.kind === 'brazier' ? 27 : 34) : 56,
        verticalReach: f.kind === 'hearth' ? 9 : 5.4,
        r: road ? 0.8 : 0.95, g: road ? 0.54 : 0.72, b: road ? 0.3 : 0.46,
      };
      this.world.cave.push(f.baked);
      this.world.invalidateCave();
    }
    if (!quiet) {
      const p = this.particles, s = f.flame.size;
      // The flare sits at the flame's own heart and is no bigger than a brazier's however great the fire, and its ring
      // of light runs out flat from the bowl. Sized to the flame and faced to the lens the two were a pale disc metres
      // across: at the Cold Hearth on a phone it lay over the hero and the near edge of Old Hush's warning ring.
      p.flash(f.pos.x, f.pos.y + 0.5 * s, f.pos.z, 0xffe2a0, 3.2 * Math.min(s, 1.4), 0.22, 4.5);
      p.ring(f.pos.x, f.pos.y + 0.12, f.pos.z, 0xffc66e, 7 * s, 0.6, 2, true);
      p.sparks(f.pos.x, f.pos.y + 0.3, f.pos.z, Math.round(26 * Math.min(3, s)), 0xffd27a, 5 + s * 2, 0.2);
      this.bus.emit('fireLit', { id, first: !relight });
    }
    return true;
  }

  snuff(id: FireId, quiet = false): void {
    const f = this.fires.get(id);
    if (!f || !f.lit) return;
    f.lit = false;
    f.flame.on = false;
    if (f.wake) { const i = this.world.wake.indexOf(f.wake); if (i >= 0) this.world.wake.splice(i, 1); f.wake = null; this.world.dirty = true; }
    if (f.baked) {
      const index = this.world.cave.indexOf(f.baked);
      if (index >= 0) this.world.cave.splice(index, 1);
      f.baked = null;
      this.world.invalidateCave();
    }
    if (!quiet) {
      this.particles.puff(f.pos.x, f.pos.y + 0.3, f.pos.z, 10, 0x8f96a8, 1.2, 1.4, 1.5);
      this.bus.emit('fireSnuffed', { id });
    }
  }

  /** Nearest lit fire within `range` of a point, or null. */
  nearestLit(p: THREE.Vector3, range: number): Fire | null {
    let best: Fire | null = null, bd = range * range;
    for (const f of this.list) { if (!f.lit) continue; const d = f.pos.distanceToSquared(p); if (d < bd) { bd = d; best = f; } }
    return best;
  }
  nearest(p: THREE.Vector3, range: number, wantLit?: boolean): Fire | null {
    let best: Fire | null = null, bd = range * range;
    for (const f of this.list) { if (wantLit !== undefined && f.lit !== wantLit) continue; const d = f.pos.distanceToSquared(p); if (d < bd) { bd = d; best = f; } }
    return best;
  }

  get litCount(): number { let n = 0; for (const f of this.list) if (f.lit) n++; return n; }
  get total(): number { return this.list.length; }
  all(): readonly Fire[] { return this.list; }

  update(dt: number, cam: THREE.Vector3, lights: LightPool, wind: THREE.Vector4, time: number): void {
    let spreading = false;
    for (const f of this.list) {
      if (!f.lit) continue;
      f.age += dt;
      if (f.wake && f.wake.grow < 1) {
        // the morning rolls out from a new fire: quick at first, then settling
        const dur = f.kind === 'beacon' ? 9 : 5;
        f.wake.grow = Math.min(1, f.age / dur);
        f.wake.grow = 1 - (1 - f.wake.grow) ** 2.2;
        spreading = true;
      }
      const d2 = f.pos.distanceToSquared(cam);
      if (d2 < 70 * 70) {
        const s = f.flame.size;
        if (Math.random() < dt * 9 * Math.min(2.5, s)) this.particles.ember(f.pos.x, f.pos.y + 0.3 * s, f.pos.z, 0.5 * s, 1.2 + s * 0.6);
        f.smokeT -= dt;
        if (f.smokeT <= 0 && s > 1) { f.smokeT = 0.35; this.particles.smoke(f.pos.x, f.pos.y + 1.6 * s, f.pos.z, wind.x * wind.z, wind.y * wind.z, 0.8 * s, 0x6f6a66); }
      }
    }
    if (spreading) this.world.dirty = true;

    // the closest lit fires become real lights
    const near = this.scratch;
    near.length = 0;
    for (const f of this.list) if (f.lit && f.pos.distanceToSquared(cam) < 60 * 60) near.push(f);
    near.sort((a, b) => a.pos.distanceToSquared(cam) - b.pos.distanceToSquared(cam));
    for (let i = 0; i < Math.min(3, near.length); i++) {
      const f = near[i];
      const flick = 0.86 + 0.14 * Math.sin(time * 11 + f.flame.phase * 7) * Math.sin(time * 7.3 + f.flame.phase);
      const k = f.flame.heat * flick * (f.kind === 'beacon' ? 2.2 : 1.25) * (f.flame.steady ? 1 : 1 - 0.45 * this.flames.gutter);
      // the steady pool is in the lamp map (lampmap.ts); this is the part that flickers and lights walls
      lights.add(f.pos.x, f.pos.y + 0.5, f.pos.z, f.kind === 'beacon' ? 46 : 15, 1.0 * k, 0.5 * k, 0.17 * k);
    }
  }
}
