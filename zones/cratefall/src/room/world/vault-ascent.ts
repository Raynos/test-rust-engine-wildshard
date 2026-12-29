import * as THREE from 'three';
import type { Game } from '../../cuts/types.ts';
import type { Mover } from '../systems/world.ts';
import { VAULT } from './layout.ts';

/** All dimensions are local to the pit. The same rectangles build the solid
 * steps and decide when a retry has really been earned. */
export const EAST_LANDING = [5, 9.5, -27, -22, 2.9] as const;
export const LIFT_STEP = [5, 9.5, -33.5, -29, 4.2] as const;
export const NORTH_GALLERY = [-9.5, 5.5, -41.5, -37.5, 9] as const;
const NORTH_RETURN = [5.5, 6.34, -41.5, -38.16, 9] as const;
export const SOUTH_BALCONY = [-9.5, 9.5, -16, -12.5, 12.6] as const;
export const GALLERY_LIFT = { x: 7.2, z: -36.2, low: LIFT_STEP[4], high: NORTH_GALLERY[4], half: 1.6 };

const stops = [
  { deck: EAST_LANDING, label: 'East landing', x: GALLERY_LIFT.x, z: -24.5 },
  { deck: LIFT_STEP, label: 'Lift steps', x: GALLERY_LIFT.x, z: -32.94 },
  { deck: SOUTH_BALCONY, label: 'South balcony', x: 5.5, z: -14.3 },
] as const;
function onLanding(x: number, y: number, z: number, [x0,x1,z0,z1,h]: readonly [number,number,number,number,number]) {
  return Math.abs(y-h) < .13 && x >= x0 && x <= x1 && z >= z0 && z <= z1;
}
/** The rising deck can be as high as the gallery. Only the floor beyond
 * the gap (including its short brass return) earns the session shortcut. */
export function onGallery(pl: Game['player']) {
  const { x, y, z } = pl.pos;
  return pl.grounded && !pl.dead && (onLanding(x-VAULT.x,y-VAULT.y,z,NORTH_GALLERY)
    || onLanding(x-VAULT.x,y-VAULT.y,z,NORTH_RETURN));
}

// A quarter cycle stationary at each end. The takeoff signal goes dark
// before the brake releases, leaving the final jump time to land.
const CYCLE = 9, HOLD = CYCLE / 4;
export function dockTime(t: number) { return (t + 1.5 + HOLD / 2) % CYCLE; }
export function boarding(t: number) { return dockTime(t) < HOLD - .6; }
export function galleryPath(t: number, out: THREE.Vector3) {
  const p = dockTime(t);
  const f = Math.max(0, Math.min(1, Math.min(p - HOLD, CYCLE - p) / HOLD));
  const { x, z, low, high } = GALLERY_LIFT;
  out.set(VAULT.x + x, VAULT.y + low + (high - low) * f * f * (3 - 2 * f), z);
}

// Start with the brake set. The same phase drives the motor, boarding
// signal and bell, including at the instant the cycle wraps.
export const SHUTTLES = [
  { x:-5.5, y:2.6, z:-24.2, yaw:-Math.PI/2, size:3.2, phase:0, period:7, label:'East shuttle', to:'East landing' },
  { x:-.5, y:9, z:-37.5, yaw:Math.PI, size:3.4, phase:3, period:9, label:'South shuttle', to:'South balcony' },
  { x:5.5, y:12.6, z:-16, yaw:0, size:3.4, phase:.5, period:9, label:'North shuttle', to:'Upper landing' },
] as const;
const BRAKE = .18;
export function railProgress(t: number, period: number, hold = BRAKE) {
  const p = (t / period) % 1, tri = p < .5 ? p * 2 : 2 - p * 2;
  const f = Math.max(0,Math.min(1,(tri-hold)/(1-2*hold)));
  return f*f*(3-2*f);
}

export class ShuttleSignals {
  private rang = -1;
  private game: Game;
  readonly cars: Mover[];
  readonly arrow: THREE.Mesh;
  constructor(game: Game, cars: Mover[], arrow: THREE.Mesh) { this.game = game; this.cars = cars; this.arrow = arrow;}
  clear() {
    this.arrow.visible = false;
    for (const car of this.cars) car.speed = 1;
  }
  update(pl: Game['player'], available: boolean) {
    this.clear();
    const prev = this.rang;
    this.rang = -1;
    if (!available || !pl.grounded || pl.rolling) return;
    const p = pl.pos, x = p.x - VAULT.x, y = p.y - VAULT.y, g = this.game;
    for (let i=0; i<this.cars.length; i++) {
      const car = this.cars[i], stop = SHUTTLES[i], at = car.obj.position;
      const dx = x-stop.x, dz = p.z-stop.z;
      const along = i === 0 ? -dx : i === 1 ? -dz : dz;
      const launch = Math.abs(y-stop.y)<.13 && Math.abs(i===0 ? dz : dx)<1.15 && along >= 0 && along <= 1.85;
      const ride = !launch && Math.abs(p.y-at.y)<.13 && Math.abs(p.x-at.x)<=stop.size/2 && Math.abs(p.z-at.z)<=stop.size/2;
      if (!launch && !ride) continue;

      // Boarding needs a full flight before the brake releases. Leaving
      // only needs time to take off. Keep the brake down while someone is
      // lined up, without changing any moving part of the curve.
      const { period, phase } = stop;
      const hold = period * BRAKE;
      const elapsed = (car.t + phase + hold/2 + (ride ? period/2 : 0)) % period;
      const ready = elapsed < hold - (ride ? .18 : .74);
      if (ready) {
        car.speed = .4;
        const key = i*2 + Number(ride);
        this.rang = key;
        if (prev !== key) {
          g.sfx('lift_start', { pos:at, vol:.54, pitch:ride?1.32:1.18 });
          g.haptic?.(22);
        }
        if (ride) {
          // The two chevrons extend backwards from the departure lip.
          const nose = stop.size/2 - .06;
          this.arrow.position.set(at.x - nose*Math.sin(stop.yaw),at.y,at.z - nose*Math.cos(stop.yaw));
        } else this.arrow.position.set(VAULT.x+stop.x,VAULT.y+stop.y,stop.z);
        this.arrow.rotation.y = stop.yaw;
        this.arrow.visible = true;
      }
      const leaving = elapsed < hold;
      if (ride) g.hud.setTimer(stop.to, ready ? 'Run & jump' : 'Stay aboard', ready ? 'Hold forward' : 'Let go to ride', undefined,this,ready);
      else g.hud.setTimer(stop.label, ready ? 'Jump aboard' : leaving ? 'Departing' : 'Docks in ' + Math.ceil(period-elapsed) + 's',
        ready ? 'Let go on the deck' : 'Wait on the brass', undefined,this,ready);
      return;
    }
  }
}

/** Local to one ascent. No stage, save, combat checkpoint or prize is
 * advanced by a fall. The player can also walk away and try again unaided. */
export class Ascent {
  private stop = -1;
  private rang = false;
  private game: Game;
  private lift: Mover;
  private signal: THREE.Mesh;
  private active: (height: number) => boolean;
  readonly shuttles: ShuttleSignals;
  constructor(game: Game, lift: Mover, signal: THREE.Mesh,
              active: (height: number) => boolean, shuttles: ShuttleSignals) { this.game = game; this.lift = lift; this.signal = signal; this.active = active; this.shuttles = shuttles;
    game.interact.add({
      id: 'vault_retry', icon: 'rise', pos: new THREE.Vector3(VAULT.x, VAULT.y, -27), radius: 19,
      label: () => this.stop >= 0 ? 'Retry · ' + stops[this.stop].label : 'Retry',
      enabled: () => this.canRetry(),
      onUse: () => {
        if (!this.canRetry()) return;
        const { deck, x, z } = stops[this.stop];
        game.player.teleport(VAULT.x + x, VAULT.y + deck[4] + .08, z, Math.PI);
        game.cameraRig.snap(0, .29);
        game.sfx('lift_start', { vol: .64 });
      },
    });
  }
  reset() {
    this.shuttles.clear();
    this.stop = -1;
    this.rang = false;
    this.signal.visible = false;
  }
  private canRetry() {
    const g = this.game, pl = g.player, p = pl.pos;
    return this.stop >= 0 && this.active(stops[this.stop].deck[4]) && g.interior === 'vault' && !g.travelling
      && !pl.dead && pl.grounded && pl.controllable && !pl.mode && !pl.rolling
      && p.z < -12 && p.z > -42 && Math.abs(p.x - VAULT.x) < 10 && Math.abs(p.y - VAULT.y) < .2;
  }
  update() {
    const g = this.game, pl = g.player, p = pl.pos, x = p.x - VAULT.x, y = p.y - VAULT.y;
    const ready = boarding(this.lift.t);
    this.signal.visible = ready;
    if (!ready) this.rang = false;
    const free = !pl.dead && pl.controllable && !pl.mode && !g.travelling;
    this.shuttles.update(pl,free);
    if (!pl.grounded || !free) return;
    for (let i = this.stop + 1; i < stops.length; i++) {
      if (onLanding(x,y,p.z,stops[i].deck)) this.stop = i;
    }
    if (onLanding(x,y,p.z,LIFT_STEP)) {
      if (ready && !this.rang) {
        g.sfx('lift_start', { pos: this.lift.obj.position, vol: .72, pitch: 1.18 });
        g.haptic?.(22);
        this.rang = true;
      }
      const phase = dockTime(this.lift.t);
      const call = ready ? 'Jump aboard' : phase < HOLD ? 'Departing' : 'Docks in ' + Math.ceil(CYCLE - phase) + 's';
      g.hud.setTimer('Gallery lift', call, ready ? 'From the gold edge' : 'Line up at the edge', undefined,this,ready);
    } else if (Math.abs(x-GALLERY_LIFT.x) <= GALLERY_LIFT.half && Math.abs(p.z-GALLERY_LIFT.z) <= GALLERY_LIFT.half
        && Math.abs(p.y-this.lift.obj.position.y) < .13) {
      g.hud.setTimer('North gallery', y > GALLERY_LIFT.high-.08 ? 'Jump across' : 'Ride up', 'Follow the deck arrow', undefined,this,y>GALLERY_LIFT.high-.08);
    }
  }
}
