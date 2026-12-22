/**
 * The rest of what makes the sky feel lived-in: the Kitewick ferry, the
 * merchant balloon, and everything hidden for the curious (wind chimes,
 * vistas and treasure caches).
 */
import { besideRoad } from '../../travel.ts';
import { travel } from '../../travel.ts';
import { Vector3 } from 'three';
import type { Object3D } from 'three';
import { COL } from '../../cuts/fx.ts';
import { P } from '../../cuts/fx.ts';
import { Rng } from '../util/rng.ts';
import type { Vehicle } from '../../cuts/types.ts';
import { C } from './kit.ts';
import type { Kit } from './kit.ts';
import { installMerchantVoyage } from '../game/director/merchantVoyage.ts';
import { audio } from '../../cuts/audio.ts';
import { makeEastFerry, ringFerryBell } from './kitewick/ferry.ts';
import { windskiff } from './kitewick/windskiff.ts';
import { TAU, V } from './zone.ts';
import type { Zone } from './zone.ts';

const _p = new Vector3();

export function buildExtras(z: Zone): void {
  ferry(z);
  installMerchantVoyage(z);
  collectibles(z);
  skiffs(z);
}

// ───────────────────────── the ferry ─────────────────────────

function ferry(z: Zone): void {
  const kd = z.h.sites.get('kitewick_ferry');
  if (!kd) return;
  // the far berth: a pier off Eastgate's west shore
  const eg = z.isl('eastgate').def;
  const edge = travel.on ? z.rim('eastgate', eg.x - 28, eg.z + 24, 0.9) : z.rim('eastgate', eg.x - 400, eg.z + 4, 0.9);
  z.h.world.addClearing('eastgate', edge.x, edge.z, 5);
  z.kit('eastgate').at(edge.x + 1.5, edge.y + 0.25, edge.z, -Math.PI / 2).pier(12, 4.6);
  const A = V(kd.pos.x + 8.6, kd.pos.y, kd.pos.z);
  const B = V(edge.x - 10.5 - 8.6, edge.y + 0.25, edge.z);
  const yaw = Math.atan2(B.x - A.x, B.z - A.z);
  z.site('eastgate_landing', V(edge.x - 9, edge.y + 0.3, edge.z), 0, -Math.PI / 2);

  const { node, plat } = makeEastFerry(z);
  z.h.sites.set('ferry_deck', V(0, 0, 0), { radius: 9, halfHeight: 6, anchor: node, platform: plat });
  const home = { place: 'kitewick', pier: kd.pos, center: A, yaw };
  const east = { place: 'eastgate', pier: z.h.sites.pos('eastgate_landing')!, center: B, yaw };
  const anchor = z.h.sites.get('anchorhold_landing');
  const inward = anchor ? V(Math.sin(anchor.yaw), 0, Math.cos(anchor.yaw)) : null;
  const anchorPier = anchor && inward ? anchor.pos.clone().addScaledVector(inward, -7.5) : null;
  const cargo = anchorPier && inward && anchor ? {
    place: 'anchorhold', pier: anchorPier, center: anchorPier.clone().addScaledVector(inward, -8.6), yaw: anchor.yaw,
  } : null;
  const stops = cargo ? [home, cargo, east, cargo] : [home, east];
  const arc = (a: Vector3, b: Vector3, raise: number) => [a, a.clone().lerp(b, 0.5).add(V(0, raise, 0)), b];
  z.ways.add({
    id: 'ferry:kitewick-eastgate', kind: 'ferry', from: { place: home.place, pos: home.pier }, to: { place: east.place, pos: east.pier },
    path: cargo ? [...arc(A, cargo.center, 14), ...arc(cargo.center, B, 38).slice(1)] : arc(A, B, 36), speed: 3.6,
  });
  if (cargo) {
    z.ways.add({ id: 'ferry:kitewick-anchorhold', kind: 'ferry', from: { place: home.place, pos: home.pier },
      to: { place: cargo.place, pos: cargo.pier }, path: arc(A, cargo.center, 14), speed: 3.4 });
    z.ways.add({ id: 'ferry:anchorhold-eastgate', kind: 'ferry', from: { place: cargo.place, pos: cargo.pier },
      to: { place: east.place, pos: east.pier }, path: arc(cargo.center, B, 38), speed: 4 });
  }

  const REST = 16;
  const legs = stops.map((from, i) => {
    const to = stops[(i + 1) % stops.length];
    const trip = Math.max(9, from.center.distanceTo(to.center) / 7.5);
    const lift = from === east || to === east ? 38 : 14;
    return { from, to, trip, lift };
  });
  const period = legs.reduce((s, leg) => s + REST + leg.trip, 0);
  const bellPos = new Vector3();
  const ring = () => {
    ringFerryBell(node);
    node.localToWorld(bellPos.set(3.792, 3.16, -2.432));
    audio.play('ferry_bell', { pos: bellPos, volume: 1.4 });
  };
  z.onBind.push(() => {
    const bell = z.h.sites.interactable('ferry_watch_bell');
    if (bell) bell.onUse = ring;
  });
  let last = 0;
  const place = (t: number) => {
    let time = t % period;
    for (const leg of legs) {
      if (time > REST + leg.trip) {
        time -= REST + leg.trip;
        continue;
      }
      const s = Math.max(0, (time - REST) / leg.trip);
      const e = s * s * (3 - 2 * s);
      const turn = Math.atan2(Math.sin(leg.to.yaw - leg.from.yaw), Math.cos(leg.to.yaw - leg.from.yaw));
      node.rotation.y = leg.from.yaw + turn * e;
      node.position.lerpVectors(leg.from.center, leg.to.center, e);
      node.position.y += Math.pow(Math.sin(Math.PI * e), 0.8) * leg.lift + Math.sin(t * 0.9) * 0.06;
      // One chime on approach, a double chime while there's still time to board.
      const previous = time - (t - last);
      last = t;
      const crossed = (at: number) => previous < at && time >= at;
      if (time > previous && time - previous < 1) {
        if (crossed(REST + leg.trip - 1.75) || crossed(REST - 3.5) || crossed(REST - 2.32)) ring();
        if (crossed(REST + 0.32)) {
          node.localToWorld(bellPos.set(4.067, 1.077, 5.859));
          audio.play('ferry_castoff', { pos: bellPos });
        }
      }
      return;
    }
  };
  place(0);
  plat.sync(1 / 60, false);
  z.ticks.push((dt) => {
    place(z.time);
    plat.sync(Math.max(dt, 1e-3));
  });
}

// ───────────────────────── chimes, vistas, caches ─────────────────────────

const MAIN = new Set(['westgate', 'kitewick', 'orchard1', 'orchard2', 'storm_crown', 'heights_dock', 'shrine_ember', 'shrine_gale', 'shrine_echo']);

function collectibles(z: Zone): void {
  const rng = new Rng(7711);
  const sites = z.h.sites;
  const all = [...z.h.world.byId.values()];
  const filler = all.filter((i) => /^(road|low|high|crown)_\d+$/.test(i.def.id)).sort((a, b) => (a.def.id < b.def.id ? -1 : 1));
  const named = all.filter((i) => !/^(road|low|high|crown)_\d+$/.test(i.def.id) && !MAIN.has(i.def.id));
  const top = (isl: (typeof all)[number], lx: number, lz: number): Vector3 | null => {
    const x = isl.def.x + lx;
    const zz = isl.def.z + lz;
    const y = isl.topY(x, zz);
    return y === null ? null : V(x, y, zz);
  };
  const spot = (isl: (typeof all)[number], rFrac: number): Vector3 | null => {
    for (let tries = 0; tries < 12; tries++) {
      const a = rng.range(0, TAU);
      const r = isl.def.r * rFrac * rng.range(0.8, 1);
      const p = top(isl, Math.cos(a) * r, Math.sin(a) * r);
      if (p) return p;
    }
    return top(isl, 0, 0);
  };
  const glint = (node: Object3D, p: Vector3, rgb: [number, number, number]) => {
    z.ticks.push((_dt, ctx) => {
      if (!node.visible || ((z.frame + node.id) & 31) !== 0) return;
      if (ctx.player.pos.distanceToSquared(p) < 60 * 60) ctx.fx.burst(_p.copy(p).setY(p.y + 0.4), 2, rgb, 1.2, 0.06, 0.9, -1.2);
    });
  };

  // ── wind chimes: on the little islands nobody has a reason to visit ──
  const chimeIsles = filler.filter((_, i) => i % Math.max(1, Math.floor(filler.length / 24)) === 0).slice(0, 22);
  const chimeSpots: Vector3[] = [];
  for (const isl of chimeIsles) {
    const p = spot(isl, 0.35);
    if (p) chimeSpots.push(p);
  }
  for (const isl of named) {
    if (chimeSpots.length >= 30) break;
    const p = spot(isl, 0.82);
    if (p) chimeSpots.push(p);
  }
  chimeSpots.slice(0, 30).forEach((p, i) => {
    const node = z.piece((k) => {
      const b = k.b;
      // a crooked shepherd's post you can pick out across an island: a brass crown, long glass tubes, a ribbon
      b.pole(V(0, -0.2, 0), V(0.15, 3.5, 0), 0.1, 6, { color: [C.timberDark, C.timber] }, 0.06);
      b.beam(V(0.15, 3.45, 0), V(1.05, 3.9, 0), 0.08, { color: C.timber });
      b.beam(V(0.5, 2.9, 0), V(0.75, 3.75, 0), 0.05, { color: C.timberDark });
      b.cone(0.46, 0.3, 8, { color: [0xf0c060, 0xfff0b0], kind: 7 }, 1.05, 3.5, 0);
      b.cyl(0.4, 0.4, 0.05, 8, { color: [0xd8a23a, 0xffe090], kind: 7 }, 1.05, 3.46, 0);
      for (let j = 0; j < 6; j++) {
        const a = (j / 6) * TAU;
        const len = 0.8 + ((j * 5) % 4) * 0.22;
        b.cyl(0.045, 0.045, len, 5, { color: [0x7ae8ff, 0xffffff], kind: 4, emissive: 2.8 }, 1.05 + Math.cos(a) * 0.27, 3.42 - len, Math.sin(a) * 0.27);
      }
      b.sphere(0.09, 6, 5, { color: [0xffe090, 0xffffff], kind: 4, emissive: 1.6 }, 1.05, 2.3, 0);
      k.cloth.quad(V(0.15, 3.3, 0.02), V(0.15, 3.05, 0.02), V(-0.75, 2.95, 0.1), V(-0.8, 3.3, 0.1), { color: [0x2ac8e8, 0xd0fbff], kind: 3, sway: 0.5, sss: 0.7, ao: 1 }, true);
      b.ring(0.8, 0.04, 5, 20, { color: 0x7ae8ff, kind: 4, emissive: 1.6 }, 0, 0.06, 0);
    }, false);
    node.position.copy(p);
    node.rotation.y = i * 1.7;
    const at = V(p.x, p.y + 1.2, p.z);
    sites.addCollectible({ id: `chime_${i + 1}`, kind: 'chime', pos: at, radius: 2.2, onFound: () => {
      node.visible = false;
      // it rings: a column of light, a widening note, glass dust on the wind
      z.ctx?.fx.pillar(at, COL.cyan, 12, 30);
      z.ctx?.fx.burst(at, 28, COL.cyan, 6, 0.09, 0.9, -2, P.star);
      z.ctx?.fx.ring(at, 0.3, 5, 0.6, COL.cyan, 0.5);
      z.ctx?.fx.ring(at, 0.2, 2.6, 0.4, COL.white, 0.3);
    } });
    glint(node, at, [0.8, 2.6, 3]);
  });

  // ── treasure caches: tucked at the edges and backs of places ──
  const cacheHosts = [...named.filter((_, i) => i % 2 === 0), ...filler.filter((_, i) => i % Math.max(1, Math.floor(filler.length / 12)) === 3)];
  let nc = 0;
  for (const isl of cacheHosts) {
    if (nc >= 25) break;
    const p = spot(isl, 0.78);
    if (!p) continue;
    nc++;
    { const [x, zz] = besideRoad(p.x, p.z), y = x === p.x && zz === p.z ? p.y : isl.topY(x, zz); if (y !== null) p.set(x, y, zz); }
    const yaw = rng.range(0, TAU);
    const node = z.piece((k) => {
      const b = k.b;
      b.box(0.9, 0.5, 0.6, { color: [0x8a5a3a, 0xc8905a], jitter: 0.06 }, 0, 0.25, 0);
      b.push().translate(0, 0.5, 0);
      b.cyl(0.3, 0.3, 0.9, 8, { color: [0x9a6840, 0xd09a60] }).rotateZ(0);
      b.pop();
      b.box(0.94, 0.08, 0.64, { color: [0xd8a23a, 0xffe090], kind: 7 }, 0, 0.5, 0);
      for (const s of [-1, 1]) b.box(0.08, 0.56, 0.66, { color: [0xd8a23a, 0xffe090], kind: 7 }, s * 0.36, 0.28, 0);
      b.box(0.16, 0.2, 0.06, { color: [0xffe090, 0xffffff], kind: 4, emissive: 1.8 }, 0, 0.42, 0.32);
    }, false);
    node.position.copy(p);
    node.rotation.y = yaw;
    z.h.world.addClearing(isl.def.id, p.x, p.z, 1.2);
    const at = V(p.x, p.y + 0.6, p.z);
    sites.addCollectible({ id: `cache_${nc}`, kind: 'cache', pos: at, radius: 1.9, onFound: () => {
      node.visible = false;
      z.ctx?.fx.burst(at, 30, COL.gold, 6, 0.09, 0.9, 4);
      z.ctx?.fx.ring(at, 0.3, 3, 0.45, COL.gold, 0.4);
    } });
    glint(node, at, [3, 2.2, 0.8]);
  }

  // ── vistas: the eight great views of the Reach ──
  const vistas: [string, number, number, number][] = [
    ['kitewick', -6, -33, 7.2], // the kite mast mound
    ['windfall', 29, -19.5, 9.6], // the lookout's top
    ['goatfell', -12, -8, 0.4], // the stone circle
    ['sunken_belfry', 12, 16, 0.4],
    ['crows_perch', 5, 5, 0.4],
    ['storm_crown', 20, 28, 0.6],
    ['galespine', 0, 0, 0.4],
    ['aerie', 0, 0, 0.4],
  ];
  vistas.forEach(([id, lx, lz, lift], i) => {
    const isl = z.h.world.byId.get(id);
    if (!isl) return;
    const g = top(isl, lx, lz) ?? top(isl, 0, 0);
    if (!g) return;
    const p = V(g.x, g.y + lift, g.z);
    const node = z.piece((k) => {
      const b = k.b;
      // a brass spyglass on a tripod, and a ring of light to stand in
      for (let j = 0; j < 3; j++) b.beam(V(Math.cos(j * 2.1) * 0.5, 0, Math.sin(j * 2.1) * 0.5), V(0, 1.3, 0), 0.06, { color: C.timber });
      b.push().translate(0, 1.4, 0).rotateX(Math.PI / 2 - 0.2);
      b.cyl(0.07, 0.12, 0.9, 8, { color: [0xd8a23a, 0xffe090], kind: 7 });
      b.pop();
      b.ring(1.5, 0.06, 5, 28, { color: [0xffe090, 0xffffff], kind: 4, emissive: 2 }, 0, 0.08, 0);
      b.ring(1.1, 0.03, 5, 22, { color: 0xffe090, kind: 4, emissive: 1.4 }, 0, 0.08, 0);
    }, false);
    node.position.copy(p);
    const at = V(p.x, p.y + 1, p.z);
    sites.addCollectible({ id: `vista_${i + 1}`, kind: 'vista', pos: at, radius: 2.6, onFound: () => {
      z.ctx?.fx.pillar(at, [3, 2.4, 1.0], 30, 60);
      z.ctx?.fx.ring(at, 0.5, 9, 0.9, COL.gold, 0.5);
    } });
    glint(node, at, [3, 2.4, 1]);
  });
}

// ───────────────────────── windskiffs ─────────────────────────

const SKIFF_SEAT = 0.3;
const _sk = new Vector3();

/** A one-seat sky boat under a kite sail, carried on two cyan lift fans. Bow is +z. */
export function skiffMesh(k: Kit): void {
  const b = k.b;
  const paint = { color: [0x1f7a80, 0x58c0b4] as [number, number], ao: [0.75, 1] as [number, number] };
  const cream = { color: [0xf0d8a8, 0xfff0d0] as [number, number] };
  const plank = { color: [0x9a6c50, 0xc49870] as [number, number], jitter: 0.05 };
  // hull and deck
  b.blob(1.12, 0.62, 2.95, 2, { color: [0x7a4030, 0xc88250], ao: [0.55, 1] }, 0, -0.4, 0.15);
  b.box(1.72, 0.1, 3.7, plank, 0, 0.25, -0.1);
  b.box(1.0, 0.04, 1.3, { color: 0x5a3a30 }, 0, 0.31, 0.5);
  for (const s of [-1, 1]) {
    b.box(0.12, 0.34, 3.7, paint, s * 0.86, 0.47, -0.1);
    b.box(0.16, 0.08, 3.74, cream, s * 0.86, 0.66, -0.1);
    b.beam(V(s * 0.86, 0.47, 1.75), V(0, 0.62, 3.25), 0.12, paint, 0.34);
    b.beam(V(s * 0.86, 0.66, 1.75), V(0, 0.82, 3.25), 0.16, cream, 0.08);
  }
  b.tri(V(-0.86, 0.3, 1.75), V(0.86, 0.3, 1.75), V(0, 0.45, 3.25), plank, true);
  b.box(1.84, 0.42, 0.12, paint, 0, 0.47, -1.98);
  // brass prow curl and the bow lantern
  b.torus(0.2, 0.05, 6, 12, { color: [0xd8a23a, 0xffe090], kind: 7 }, 0, 1.0, 3.2);
  b.cyl(0.035, 0.05, 1.0, 5, { color: C.timber }, 0, 0.3, 2.3);
  k.lantern(0, 1.3, 2.3, 1.0);
  // bench and tiller
  b.box(1.0, 0.1, 0.4, plank, 0, 0.66, -0.2);
  for (const s of [-1, 1]) b.box(0.1, 0.36, 0.34, { color: C.timber }, s * 0.4, 0.46, -0.2);
  b.beam(V(0, 0.8, -1.95), V(0, 1.05, -0.55), 0.05, { color: C.timber });
  // rudder fin
  k.cloth.tri(V(0, 0.55, -2.0), V(0, 1.7, -3.2), V(0, 0.15, -3.0), { color: [0xc8482a, 0xf0d8a8], kind: 3, sway: 0.08, sss: 0.6, ao: 1 }, true);
  b.beam(V(0, 0.55, -2.0), V(0, 1.7, -3.2), 0.04, { color: C.timber });
  // mast and the kite sail: two wings swept back over the stern
  b.cyl(0.05, 0.08, 3.7, 6, { color: [C.timberDark, C.timber] }, 0, 0.3, 1.2);
  const top = V(0, 4.0, 1.2);
  const tail = V(0, 2.8, -2.9);
  for (const s of [-1, 1]) {
    const tip = V(s * 2.7, 2.7, -1.4);
    k.cloth.tri(top, tip, tail, { color: [0xc8482a, 0xe8b83a], kind: 3, sway: 0.12, sss: 0.75, ao: 1 }, true);
    k.cloth.tri(V(0, 3.8, 0.5), V(s * 1.5, 3.05, -1.1), V(0, 3.1, -2.0), { color: [0xf0d8a8, 0xfff0d0], kind: 3, sway: 0.12, sss: 0.75, ao: 1 }, true);
    b.beam(top, tip, 0.045, { color: C.timber });
    b.beam(tip, V(s * 0.86, 0.66, -1.6), 0.025, { color: C.rope });
    // lift fans on outriggers
    b.beam(V(s * 0.86, 0.15, -0.9), V(s * 1.75, 0.0, -0.9), 0.1, { color: C.timber });
    b.cyl(0.62, 0.62, 0.24, 12, { color: [0xd8a23a, 0xffe090], kind: 7 }, s * 1.85, -0.12, -0.9);
    b.cyl(0.48, 0.48, 0.28, 12, { color: [0x2ac8e8, 0x7aeaff], kind: 4, emissive: 1.0 }, s * 1.85, -0.14, -0.9);
    k.light(s * 1.85, -0.5, -0.9, 1.4, C.glowCyan);
  }
  b.beam(top, tail, 0.045, { color: C.timber });
  k.bunting(top, V(0, 0.82, 3.25), 5, 0.35);
}

/** Windskiffs: fly them anywhere below the Heights. Left alone they drift home to their mooring. */
function skiffs(z: Zone): void {
  const moor: { p: Vector3; yaw: number }[] = [];
  const kd = z.h.sites.get('kitewick_ferry');
  if (kd) moor.push({ p: V(kd.pos.x - 0.2, kd.pos.y - 0.4, kd.pos.z - 8.4), yaw: Math.PI / 2 });
  const el = z.h.sites.get('eastgate_landing');
  if (el) moor.push({ p: V(el.pos.x + 4, el.pos.y - 0.7, el.pos.z + 4.8), yaw: -Math.PI / 2 });
  let told = false;
  moor.forEach((m, i) => {
    const kestrel = m === moor[0] && !!kd;
    const {node, turnFans} = windskiff(z, kestrel);
    node.position.copy(m.p);
    node.rotation.order = 'YXZ';
    node.rotation.y = m.yaw;
    let home = true;
    let idle = 0;
    let baseY = m.p.y;
    let wash = 0;
    const veh: Vehicle = {
      node,
      seatY: SKIFF_SEAT,
      yaw: m.yaw,
      speed: 0,
      vy: 0,
      turn: 0,
      cruise: 21,
      floor: z.h.physics.cloudY + 14,
      ceil: 296,
      exit: () => {
        home = false;
        idle = 0;
        baseY = node.position.y;
      },
    };
    // a vehicle, not a way between two places: she flies anywhere under the Heights
    z.ways.add({ id: 'skiff_' + i, kind: 'skiff', needs: 'board', from: { pos: m.p }, to: { place: null, pos: m.p } });
    const castOff = () => {
      const ctx = z.ctx;
      if (!ctx) return;
      veh.cruise = kestrel && ctx.rpg.flag('service:skiff') ? 26 : 21;
      veh.yaw = node.rotation.y;
      ctx.player.pos.set(node.position.x, node.position.y + SKIFF_SEAT, node.position.z);
      ctx.player.pilot(veh);
      ctx.fx.ring(node.position, 0.6, 3.2, 0.5, COL.cyan, 0.5);
      if (!told) {
        told = true;
        ctx.rpg.core.toast('Look up to climb, down to sink', 'info');
        ctx.rpg.core.toast('Windskiff · Steer with movement. Board to step off.', 'info');
      }
    };
    // A charter calls this particular boat back to the outside of the
    // east pier. The second boat and both free moorings stay usable.
    if (kestrel) z.onBind.push(({rpg}) => {
      z.onDispose(rpg.core.bus.on('serviceBought', ({service, shopId}: any) => {
        if (shopId !== 'corwin' || service !== 'skiff') return;
        home = false;
        idle = 0;
        node.position.copy(m.p);
        node.position.x += 4.8;
        node.position.y += 1.9;
        // Point into the cut between the Windfall and Anchorhold.
        node.rotation.set(0, 1.817, 0);
        castOff();
        rpg.core.toast('Kestrel · Racing fans open', 'discovery');
      }));
    });
    z.h.sites.addInteractable({
      id: 'skiff_' + i,
      kind: 'vehicle',
      pos: V(0, 0.6, -0.2),
      anchor: node,
      name: node.name + ' · Windskiff',
      verb: 'Fly',
      radius: 5.2,
      markerY: 1.9,
      canUse: () => !!z.ctx?.player.canBoard,
      onUse: castOff,
    });
    z.ticks.push((dt, ctx) => {
      const pl = ctx.player;
      turnFans(dt, pl.vehicle === veh ? veh.speed : 0, pl.vehicle === veh ? veh.vy : 0);
      if (pl.vehicle === veh) {
        // the pilot fell, died or was pulled away
        if (pl.mode !== 'vehicle') {
          pl.vehicle = null;
          veh.exit();
          return;
        }
        wash -= dt;
        if (wash <= 0 && veh.speed > 3) {
          wash = 0.07;
          for (const s of [-1, 1]) {
            node.localToWorld(_sk.set(s * 1.85, -0.3, -0.9));
            ctx.fx.burst(_sk, 1, COL.cyan, 1.5, 0.07, 0.45, -3);
          }
        }
        return;
      }
      // nobody aboard: she levels out, bobs, and after a while finds her own way home
      const k = Math.min(1, dt * 3);
      node.rotation.x += (0 - node.rotation.x) * k;
      node.rotation.z += (Math.sin(z.time * 0.9 + i) * 0.03 - node.rotation.z) * k;
      node.position.y = baseY + Math.sin(z.time * 1.3 + i * 2) * 0.07;
      if (home) return;
      idle += dt;
      if (idle > 40 || (idle > 6 && pl.pos.distanceToSquared(node.position) > 70 * 70)) {
        ctx.fx.poof(node.position, 1.6);
        node.position.copy(m.p);
        node.rotation.set(0, m.yaw, 0);
        baseY = m.p.y;
        home = true;
        ctx.fx.ring(m.p, 0.6, 3.2, 0.6, COL.cyan, 0.4);
      }
    });
  });
}
