import { Vector3 } from 'three';
import type { Player } from '../../../cuts/types.ts';
import type { River } from '../flow.ts';
import type { Zone } from '../zone.ts';
import { HARP } from './approach.ts';

const ISLAND = 'galespine';
const ENTRY_TIME = 3.4;
const LEAD = 13.5;
const RADIUS = 5.8;
const SPEED = 23.5;
const TRIP_LIMIT = 17;
const LANDING_METRES = 6;
const cos = Math.cos(HARP.yaw);
const sin = Math.sin(HARP.yaw);

function rayLane(zone: Zone, side: -1 | 1): River {
  const { x, y, z } = zone.isl(ISLAND).def;
  const mouth = zone.pt(ISLAND, HARP.x + side * 4.1 * cos, HARP.z - side * 4.1 * sin, 0.72);
  const high = (dx: number, dy: number, dz: number) => new Vector3(x + dx, y + dy, z + dz);
  const landing = (dx: number, dz: number) => {
    const point = zone.pt(ISLAND, dx, dz, 0.76);
    zone.h.world.addClearing(ISLAND, point.x, point.z, 4.4);
    return point;
  };
  const points = side === 1 ? [
    mouth, high(13, 2.2, 6.5), high(20, 6.5, 11.5), high(31, 13.5, 20.5),
    high(48, 28, 47), high(36, 35, 73), high(5, 35, 88), high(-27, 31, 79),
    high(-40, 22, 53), high(-35, 14, 36), high(-26, 7, 26), high(-16, 3.3, 21.5),
    landing(-12, 19.5), landing(-5, 19),
  ] : [
    mouth, high(-6, 1.8, 15), high(-20, 10, 22), high(-36, 18, 28),
    high(-53, 29, 47), high(-59, 35, 73), high(-34, 34, 87), high(-3, 31, 86),
    high(26, 25, 66), high(32, 15, 42), high(26, 7, 24), high(17, 3.8, 20),
    landing(12, 19), landing(7, 18.6),
  ];
  zone.h.world.addClearing(ISLAND, mouth.x, mouth.z, 4.4);
  const river = zone.h.flows.addRiver(side === 1 ? 'galespine_ray_east' : 'galespine_ray_west', points, RADIUS, SPEED, false, {
    draft: true, alignedEntry: true, exitSpeed: 9, exitFade: 3, localIsland: ISLAND,
  });
  zone.h.world.clearFlyingRocks(river.pts, 13);
  return river;
}

/** The same evenly spaced polyline the wind samples, converted back to arc metres. */
function alongRiver(river: River, point: Vector3, previous: number): number {
  let along = 0;
  let best = Infinity;
  const pts = river.pts;
  const step = river.length / (pts.length - 1);
  const first = Math.max(0, Math.floor((previous - 14) / step));
  const last = Math.min(pts.length - 2, Math.ceil((previous + 14) / step));
  for (let i = first; i <= last; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const px = point.x - a.x, py = point.y - a.y, pz = point.z - a.z;
    const t = Math.min(1, Math.max(0, (px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz)));
    const distance = (px - dx * t) ** 2 + (py - dy * t) ** 2 + (pz - dz * t) ** 2;
    if (distance < best) {
      best = distance;
      along = i + t;
    }
  }
  return along * step;
}

/** The two wind lines raised by Galespine's completed harp song. */
export class RayFlight {
  private readonly east: River;
  private readonly west: River;
  private readonly entryAxis = new Vector3();
  private active: River | null = null;
  private elapsed = 0;
  private leadMetres = 0;
  private caught = false;
  private departed = false;
  private stalled = 0;
  private landingTime = 0;

  constructor(zone: Zone) {
    this.east = rayLane(zone, 1);
    this.west = rayLane(zone, -1);
  }

  get river(): River | null { return this.active; }
  get age(): number { return this.elapsed; }
  get lead(): number { return this.leadMetres; }

  start(side: number): void {
    if (this.active) return;
    const river = side < 0 ? this.west : this.east;
    this.entryAxis.copy(river.pts[1]).sub(river.pts[0]).setY(0).normalize();
    this.active = river;
    this.leadMetres = LEAD - 2;
  }

  reset(): void {
    if (this.active) this.active.active = false;
    this.active = null;
    this.elapsed = 0;
    this.leadMetres = 0;
    this.caught = false;
    this.departed = false;
    this.stalled = 0;
    this.landingTime = 0;
  }

  update(dt: number, player: Player): void {
    const river = this.active;
    if (!river) return;
    if (!player.alive) {
      this.reset();
      return;
    }
    this.elapsed += dt;
    if (!this.departed && player.currentRiver === river.id && this.elapsed < TRIP_LIMIT) {
      const next = alongRiver(river, player.pos, this.caught ? this.leadMetres - LEAD : 0) + LEAD;
      this.stalled = this.caught && next - this.leadMetres < dt * 2 ? this.stalled + dt : 0;
      this.caught = true;
      this.leadMetres = next;
      const parked = this.nearEnd(river) && this.tryPark(river, player);
      if (!parked && this.stalled < 0.65) return;
    }
    if (!this.departed && (this.caught || this.elapsed >= ENTRY_TIME)) {
      this.departed = true;
      if (this.caught && this.nearEnd(river) && !player.boardHold) this.landingTime = 0.95;
    }
    river.active = !this.departed && this.canEnter(river, player);
    if (this.departed) {
      this.leadMetres += river.speed * dt;
      if (this.landingTime > 0) this.landingTime = this.tryPark(river, player) ? 0 : Math.max(0, this.landingTime - dt);
      if (this.leadMetres > river.length + 12 && this.landingTime === 0) this.reset();
    } else {
      this.leadMetres += 1.6 * dt;
    }
  }

  private nearEnd(river: River): boolean {
    return this.leadMetres - LEAD >= river.length - LANDING_METRES;
  }

  private tryPark(river: River, player: Player): boolean {
    const end = river.pts[river.pts.length - 1];
    return Math.hypot(player.pos.x - end.x, player.pos.z - end.z) < 5 && Math.abs(player.pos.y - end.y) < 2.4
      && player.holdBoardOnGround(0.6);
  }

  private canEnter(river: River, player: Player): boolean {
    if (player.mode !== 'board' || player.frozen) return false;
    const mouth = river.pts[0];
    const axis = this.entryAxis;
    const dx = player.pos.x - mouth.x, dz = player.pos.z - mouth.z;
    const along = dx * axis.x + dz * axis.z;
    const across = Math.abs(dx * axis.z - dz * axis.x);
    const speed = Math.hypot(player.vel.x, player.vel.z);
    const forward = player.vel.x * axis.x + player.vel.z * axis.z;
    return along > -0.65 && along < 7.5 && across < 2.35 && Math.abs(player.pos.y - mouth.y) < 2.6
      && forward > Math.max(1.6, speed * 0.62);
  }
}
