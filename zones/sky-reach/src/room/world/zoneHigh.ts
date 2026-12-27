/**
 * The Gale Heights: Heights Dock where Mossback rests, the three wind
 * shrines and the Gale Ring that carries you between them, the kite
 * pirates' camp and Crow's Perch.
 */
import { travel } from '../../travel.ts';
import { echoCatch } from './heights/echoCatch.ts';
import { kiteMast, rack, tentWing } from './heights/kites.ts';
import { stakes } from './heights/stockade.ts';
import { powderStore } from './heights/powder.ts';
import { foldWall } from './heights/stonefold.ts';
import { sheaf, trough, pastureBell } from './heights/fodder.ts';
import { standard } from './heights/redStandard.ts';
import { battery } from './heights/battery.ts';
import { pinions } from './heights/pinions.ts';
import { votiveSteps } from './heights/crowgate.ts';
import { HARP, SIGNAL } from './heights/approach.ts';
import { windHarp } from './heights/strings.ts';
import { harp } from './heights/harp.ts';
import { resonator, stormRoost } from './heights/organ.ts';
import type { Voice } from './heights/organ.ts';
import { stolen, shedFeather } from './heights/poachers.ts';
import { nestHaul } from './heights/haul.ts';
import { resident } from './heights/fledgling.ts';
import { cliffNests, highCradle } from './heights/rookery.ts';
import { homeSignal } from './heights/perch.ts';
import { hearth } from './hearth.ts';
import { fittings } from './heights/controls.ts';
import { heart } from './heights/heart.ts';
import { arcades } from './heights/arcades.ts';
import { terrace } from './heights/pavement.ts';
import type { Temple } from './heights/palette.ts';
import { galePosts } from './crown/signal.ts';
import { Vector3 } from 'three';
import { bus } from '../../cuts/events.ts';
import { C, ROOFS } from './kit.ts';
import { HEIGHT_LEGS, leviathanPath } from './layout.ts';
import { softLights } from './skyways.ts';
import { STOP_DOCK } from './zoneMovers.ts';
import { TAU, V } from './zone.ts';
import type { Zone } from './zone.ts';

export function buildHeights(z: Zone): void {
  heightsDock(z);
  beacon(z, 'shrine_ember', 'Shrine of Embers', 0xff9a3a, 0);
  beacon(z, 'shrine_gale', 'Shrine of Gales', 0x6ae8ff, 1);
  beacon(z, 'shrine_echo', 'Shrine of Echoes', 0xffe08a, 2);
  echoCatch(z);
  galeRing(z);
  kiteCamp(z);
  crowsPerch(z);
  galespine(z);
  highmeadow(z);
  skyfold(z);
  aerie(z);
}

// ───────────────────────── Heights Dock ─────────────────────────

function heightsDock(z: Zone): void {
  const id = 'heights_dock';
  const rng = z.rng;
  const d = z.isl(id).def;
  z.shrine(id, 5, -6, 'heights_dock', 24, -2.4, 'Heights Dock Shrine');
  // Brother Hesk's hermitage
  z.put(id, -5.5, -7, 0.7, 4.6).cottage(rng, { w: 4.8, d: 4.2, floors: 1, roof: ROOFS[2], sign: C.mustard, chimney: true });
  z.npc('hesk', id, -1.5, -2.5, 0.5);
  z.put(id, 6.5, 5, 0, 1.4).campfire();
  z.put(id, -8, 4, 0.4).lampPost();
  z.put(id, 9, -1, 2).lampPost();
  // prayer flags from a tall mast to the rim
  const mast = z.pt(id, 0, 0);
  const mk = z.kit(id).at(mast.x, mast.y, mast.z, 0);
  mk.b.cyl(0.14, 0.24, 11, 6, { color: [C.timberDark, C.timber] }, 0, -0.3, 0);
  mk.b.sphere(0.34, 8, 6, { color: C.brass, kind: 7 }, 0, 10.9, 0);
  mk.solid(0, 3, 0, 0.25, 3.2, 0.25);
  mk.at(0, 0, 0, 0);
  for (let i = 0; i < 6; i++) {
    // Leave room for the launch markings on the Kite Camp side.
    const a = (i / 6) * TAU + (i===3?.061:0.4);
    const p = z.pt(id, Math.cos(a) * 15, Math.sin(a) * 15);
    mk.bunting(V(mast.x, mast.y + 10.4, mast.z), V(p.x, p.y + 2.6, p.z), 12, 1.6);
    mk.b.cyl(0.07, 0.1, 2.9, 5, { color: C.timber }, p.x, p.y - 0.2, p.z);
  }
  // the landing: a pier reaching toward where Old Mossback rests
  const stop = leviathanPath(STOP_DOCK, new Vector3());
  // One berth clockwise of the board launch. The rail and the
  // return from Mossback must not share the strip with a departing rider.
  const edge = z.rim(id, d.x-11.36, d.z-15.2, 0.92);
  const yaw = Math.atan2(stop.x - edge.x, stop.z - edge.z);
  z.h.world.addClearing(id, edge.x, edge.z, 5);
  const pk = z.kit(id).at(edge.x - Math.sin(yaw) * 2, edge.y + 0.25, edge.z - Math.cos(yaw) * 2, yaw);
  pk.pier(7, 4.4);
  pk.lantern(-2.4, 2.4, 6.4, 1.4, C.glowCyan);
  pk.lantern(2.4, 2.4, 6.4, 1.4, C.glowCyan);
  pk.b.cyl(0.06, 0.08, 2.4, 5, { color: C.timber }, -2.4, 0, 6.4).cyl(0.06, 0.08, 2.4, 5, { color: C.timber }, 2.4, 0, 6.4);
  z.site('heights_landing', V(edge.x, edge.y + 0.4, edge.z), 0, yaw + Math.PI);
}

// ───────────────────────── the three wind shrines ─────────────────────────

/** A shrine the quest lights: dark until used, then a beacon seen across the Heights. */
function beacon(z: Zone, id: string, name: string, color: number, style: Temple): void {
  const k = z.put(id, 0, 0, style * 0.7, 12.5);
  terrace(k, style);
  arcades(z, id, k, style, color);
  heart(z, id, k, name, color, style);
  fittings(z, style);
  // pirate clutter: they have been camping on holy ground
  const cl = z.put(id, 15, 7, 0.4, 2);
  cl.crate(0.8).barrel(1, 0, 0.3).crate(0.6, -0.2, 0, 0.9, 0.5);
  // The old western camp sat across the signal circuit and the
  // leeward Echo pipes. Keep the north pitch clear of the wardens.
  z.put(id, .28, -16.22, -.27, 3.4).tent('lookout', 1.2);
  z.put(id, -1.48, -13.18, 0, 1.3).campfire();
}

// ───────────────────────── the Gale Ring ─────────────────────────

/** A wind river from island `a`'s rim to island `b`'s rim, arcing through `mid` offset. */
function leg(z: Zone, id: string, a: string, b: string, bow: Vector3, active = true): void {
  const A = z.isl(a).def;
  const B = z.isl(b).def;
  const p0 = z.rim(a, B.x + bow.x * 0.6, B.z + bow.z * 0.6, 0.96);
  const p3 = z.rim(b, A.x + bow.x * 0.6, A.z + bow.z * 0.6, 0.8);
  const dir = p3.clone().sub(p0).setY(0).normalize();
  const start = V(p0.x - dir.x * 2, p0.y + 1.6, p0.z - dir.z * 2);
  const m = p0.clone().lerp(p3, 0.5).add(bow);
  const end = id === 'meadow_rise' ? z.pt(b, -17, 3, 2.6) : V(p3.x + dir.x * 4, p3.y + 3.2, p3.z + dir.z * 4);
  const excursion = !id.startsWith('gale_ring_');
  const radius = id === 'meadow_rise' ? 9 : excursion ? 7.5 : 6.5;
  // Meadow Rise climbs over the south bank before turning into the shrine.
  // A vertical curl at the mouth threw a neutral rider back out over the cliff.
  const path = id === 'meadow_rise' ? [start, V(-49, 328, -44), V(-65, 352, -43), V(-83, 380, -47), V(-93, 399, -49), V(-97, 403, -55), V(-98, 403, -62), end] : [
    start, V(p0.x + dir.x * 5, p0.y + 3, p0.z + dir.z * 5), p0.clone().lerp(m, 0.6).setY(p0.y + (m.y - p0.y) * 0.7 + 3),
    m, p3.clone().lerp(m, 0.45).setY(Math.max(p3.y + 9, m.y - 4)), V(p3.x - dir.x * 6, p3.y + 7, p3.z - dir.z * 6), end,
  ];
  z.river(id, path, radius, 28, active, { from: a, to: b });
  if (excursion) {
    // Opposite winds share the same cliffs. A rider takes the one she faces.
    const wind = z.h.flows.river(id)!;
    wind.alignedEntry = true;
    wind.exitSpeed = id === 'meadow_rise' ? 15 : 11;
    wind.exitFade = id === 'meadow_rise' ? 3 : 6;
    z.h.world.clearFlyingRocks(wind.pts, radius + .5);
    z.h.world.addClearing(b, end.x, end.z, 6);
  }
  const yaw = Math.atan2(path[1].x - start.x, path[1].z - start.z);
  z.h.world.addClearing(a, p0.x - dir.x * 3.5, p0.z - dir.z * 3.5, 3.4);
  galePosts(z.kit(a).at(p0.x - dir.x * 3.5, p0.y, p0.z - dir.z * 3.5, yaw), 'road', z.isl(a));
}

function galeRing(z: Zone): void {
  for (const [id, a, b, bow] of HEIGHT_LEGS) leg(z, id, a, b, V(bow[0], bow[1], bow[2]));
}

// ───────────────────────── Kite Camp ─────────────────────────

function kiteCamp(z: Zone): void {
  const id = 'kite_camp';
  const rng = z.rng;
  // The palisade opens toward the landing below the high arch.
  for (let i = 0; i < 22; i++) {
    const a = 0.13 + (i / 21) * (TAU - 1.4);
    const k = z.put(id, Math.cos(a) * 20, Math.sin(a) * 20, -a, 0);
    stakes(k, i, rng.range(3.2, 4.4));
  }
  z.put(id, -4, -3, 0.5, 7).tent('lookout', 1.6);
  const sleeper = z.put(id, 7, 6, -0.8, 5);
  sleeper.tent('smuggler', 1.2);
  tentWing(sleeper, 1.2);
  z.put(id, -9, 8, 1.9, 5).tent('lookout', 1.1);
  z.put(id, 5, -9, 2.6, 5).tent('porter', 1.0);
  z.put(id, 1, 2, 0, 2).campfire();
  // kite racks: the raiders' wings drying on frames
  for (let i = 0; i < 3; i++) rack(z.put(id, -12 + i * 5, -11, 0.2, 2.4), i);
  kiteMast(z.put(id, 12, -2));
  const cc = z.put(id, 9, 10, 0.3, 2.6);
  cc.crate(1).crate(0.8, 1.1, 0, 0.3, 0.4).barrel(-1.1, 0, 0.5).barrel(-1.2, 0, -0.5, 0.85).crate(0.7, 0.3, 1.0, 0.1, 0.2);
  // the way in: a glow bridge from Heights Dock, down across the gap
  const kc = z.isl(id).def;
  const a = z.rim('heights_dock', kc.x, kc.z - 30, 0.93);
  // travel version: the camp lies nearer and the whale keeps 24 m off, so the light goes straight to its near rim
  const b = travel.on ? z.rim(id, a.x, a.z, 0.9) : z.rim(id, kc.x + 16, kc.z - 23, 0.9);
  a.y += 0.25;
  b.y += 0.25;
  // His back cuts diagonally across this gap on the way out of the
  // eastern berth. Leave space for the tents and the rider at full bob.
  const arc = (t: number, y: number) => a.clone().lerp(b, t).setY(y);
  z.glow(travel.on ? [a, arc(.5, (a.y + b.y) / 2 + 1.5), b] : [a, arc(.21, 370.2), arc(.39, 375.3), arc(.57, 375.4), arc(.69, 371.8), b],
    3.4, { from: 'heights_dock', to: id, id: 'glow:heights_dock-kite_camp' });
}

// ───────────────────────── Crow's Perch ─────────────────────────

function crowsPerch(z: Zone): void {
  const id = 'crows_perch';
  const rng = z.rng;
  const c = z.pt(id, 0, 0);
  const k = z.put(id, 0, 0, 0.3, 5);
  homeSignal(z,c,k);
  k.solid(0, 0.6, 0, 1.9, 0.8, 1.9, 'stone');
  votiveSteps(z.put(id, 0, 0, SIGNAL.shrine, 4.3));
  z.h.world.addClearing(id, c.x - 4.4, c.z - 3.3, 2.732);
  for (let i = 0; i < 4; i++) {
    const a = i * 1.6 + 0.4;
    const column = i === 2 ? z.put(id, -10.43, -0.15, 1.57, 2.5) : z.put(id, Math.cos(a)*8, Math.sin(a)*8, i, 1.5);
    column.pillar(rng, rng.range(3, 5), i === 2);
  }
  pinions(z);
  const fire = z.piece((kk) => hearth(kk,0,-.129,0,1.194,3.523),false);
  fire.position.set(c.x, c.y + 2.0, c.z);
  const beam = softLights(z.h.scene, [{ pos: V(c.x, c.y + 0.4, c.z), r: 12, color: 0xff9a3a, power: 0.55 }], [{ top: V(c.x, c.y + 120, c.z), height: 118, rTop: 2, rBot: 1.4, color: 0xffb060, power: 0.8 }]);
  let lit = false;
  const show = () => {
    fire.visible = lit;
    if (beam) beam.visible = lit;
  };
  show();
  z.questObject('crows_brazier', V(c.x + 2.6, c.y + 1, c.z), 'Signal Brazier', 'Light', {
    radius: 3.4,
    onUse: () => {
      lit = true;
      show();
      bus.emit('questFlag', { flag: 'lit:crows_brazier' });
      z.ctx?.fx.pillar(V(c.x, c.y + 2, c.z), [3, 1.6, 0.6], 50, 100);
    },
  });
  z.onBind.push((ctx) => {
    if (ctx.rpg.flag('lit:crows_brazier') > 0) {
      lit = true;
      show();
    }
  });
  z.shrine(id, -8, -6, 'crows_perch', 26, Math.atan2(8, 6), "Crow's Perch Shrine");
}

// ───────────────────────── the far Heights ─────────────────────────

/** Flags strung between two points on an island (world space). */
function strung(z: Zone, id: string, a: Vector3, b: Vector3, n = 7, sag = 0.8): void {
  z.kit(id).at(a.x, a.y, a.z, 0).bunting(V(0, 0, 0), V(b.x - a.x, b.y - a.y, b.z - a.z), n, sag);
}

/** Galespine: a ridge of wind-cut needles, each humming with a ring of bound wind, and the old wind-harp at its crest. */
function galespine(z: Zone): void {
  const id = 'galespine';
  const rng = z.rng;
  const tips: Voice[] = [];
  for (let i = 0; i < 9; i++) {
    const t = i / 8 - 0.5;
    const lx = t * 38;
    const lz = Math.sin(t * 3.2) * 7 - 3;
    const h = 6 + Math.sin((t + 0.5) * Math.PI) * 10 + rng.range(-1, 1.5);
    const r = 1.2 + h * 0.07;
    const k = z.put(id, lx, lz, rng.range(0, 6), 2.6);
    const voice = resonator(k, i, h, r, rng.range(-0.08, 0.08));
    tips.push(voice);
    if (i % 2 === 0) k.lights.push({ pos: voice.center, size: 2.4, color: C.glowCyan });
  }
  for (let i = 0; i + 1 < tips.length; i++) strung(z, id, tips[i].center, tips[i + 1].center, 6, 1.0);
  const hp = z.put(id, HARP.x, HARP.z, HARP.yaw, 6.64);
  windHarp(z, harp(hp, z), tips);
  stormRoost(z.put(id, 0, -9, 0, 2.66));
  z.put(id, -6, 9, 1.2, 2).pillar(rng, 3.4, true);
  z.put(id, -13, 6, 2.2, 2).campfire();
}

/** Highmeadow: the raiders' forward battery, guns trained on the road below. */
function highmeadow(z: Zone): void {
  const id = 'highmeadow';
  const rng = z.rng;
  battery(z);
  // the camp behind them
  z.put(id, -2, 4, 0.6, 7).tent('lookout', 1.7);
  z.put(id, 9, -2, -0.9, 5).tent('smuggler', 1.2);
  z.put(id, -11, -4, 2.1, 5).tent('porter', 1.2);
  z.put(id, 3, -4, 0, 2.4).campfire();
  standard(z.put(id, -4, -12, -.38, 2), 11);
  z.put(id, 12, 8, 0.4, 2.8).crate(1).crate(0.8, 1.1, 0, 0.3, 0.4).barrel(-1.1, 0, 0.5).barrel(-1.2, 0, -0.6, 0.85).sack(0.7, 0, -1.0);
  z.put(id, -14, 8, 1.1, 3).lookoutTower(8, 2.2, 'meadow');
  z.put(id, 6, 14, 0.3, 2.4).cart();
  for (let i = 0; i < 3; i++) z.put(id, -19.4 + i * 1.28, 11.7 + i * .42, rng.range(0, 3), 1).crate(rng.range(0.6, 0.9));
}

/** Skyfold: the goatherds' summer fold, emptied by the raiders and stacked with their powder. */
function skyfold(z: Zone): void {
  const id = 'skyfold';
  const rng = z.rng;
  foldWall(z);
  z.put(id, 12, -8, -2.3, 5).cottage(rng, { w: 4.6, d: 3.8, floors: 1, roof: ROOFS[1], thatch: true, chimney: true });
  for (let i = 0; i < 4; i++) {
    const k = z.put(id, -7 + (i % 2) * 2.4, 4 + Math.floor(i / 2) * 2.2, rng.range(0, 3), 0);
    sheaf(k, i);
  }
  z.put(id, -1, -3, 0.9, 2.2).cart();
  trough(z);
  pastureBell(z);
  powderStore(z);
  z.put(id, 16, 2, 2.4, 4).tent('lookout', 1.2);
}

/** The Aerie: storm-crow nests the size of carts on needles of rock, eggs glowing in the dusk. */
function aerie(z: Zone): void {
  const id = 'aerie';
  const rng = z.rng;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + 0.5;
    const rad = i === 0 ? 0 : 13;
    const h = i === 0 ? 11 : rng.range(4.5, 8);
    const k = z.put(id, Math.cos(a) * rad + 2, Math.sin(a) * rad - 2, rng.range(0, 6), 3);
    highCradle(k, i, h);
  }
  cliffNests(z);
  resident(z);
  // the raiders' ladder camp under the great nest: they are stealing eggs
  z.put(id, -6, 6, 0.8, 4).tent('smuggler', 1.1);
  z.put(id, -3, 9, 0, 2).campfire();
  stolen(z.put(id, -9, 2, 0.3, 2.4));
  nestHaul(z);
  for (let i = 0; i < 6; i++) {
    shedFeather(z, z.put(id, rng.range(-16, 16), rng.range(-16, 16), rng.range(0, 6)), i);
  }
}
