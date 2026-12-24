/**
 * Below the road: the Rootvault (the dungeon in Anchorhold's keel) and the
 * Underglow (Fisher's Cove, the Sunken Belfry and the Great Updraft,
 * Smugglers' Hollow) with the low winds that tie them together.
 */
import { travel } from '../../travel.ts';
import { buildTower, TOWER_TURN } from './belfry/tower.ts';
import { instrument } from './belfry/instrument.ts';
import { fishersPost } from './cove/post.ts';
import { dryingRack } from './cove/rack.ts';
import { davit } from './cove/davit.ts';
import { apron, signal } from './cove/jetty.ts';
import { lake } from './windfall/water.ts';
import { basin, keel, rootFoot, currentGate } from './rootvault/heart.ts';
import { refuge } from './rootvault/shelter.ts';
import { hangGallery } from './rootvault/ceiling.ts';
import { wallRing } from './rootvault/alcoves.ts';
import { heartAngle, tieGallery, tieHeart } from './rootvault/roots.ts';
import { shaftProfile } from './rootvault/shaft.ts';
import { ventPlanks } from './rootvault/vent.ts';
import { keelBellows } from './rootvault/bellows.ts';
import { galleryControls } from './rootvault/controls.ts';
import { mosaic } from './rootvault/mosaic.ts';
import { chimeNode } from './rootvault/chimes.ts';
import { Vector3 } from 'three';
import { buildUnderglowWays } from './trails/underglow.ts';
import { GREAT_UPDRAFT } from './layout.ts';
import { C, ROOFS } from './kit.ts';
import { TAU, V } from './zone.ts';
import type { Zone } from './zone.ts';

const GALLERY_NAMES = ['the Root Gallery', 'the Lantern Gallery', 'the Keel Gallery'];

export function buildDeep(z: Zone): void {
  rootvault(z);
  fisherCove(z);
  belfry(z);
  hollow(z);
  lowWinds(z);
  lake(z,'lowmere');
  buildUnderglowWays(z);
}

// ───────────────────────── the Rootvault ─────────────────────────

function rootvault(z: Zone): void {
  const id = 'anchorhold';
  const isl = z.isl(id);
  const shaft = shaftProfile(isl);
  const d = isl.def;
  const rng = z.rng;
  let minR = Infinity;
  for (let i = 0; i < 64; i++) minR = Math.min(minR, isl.rimR((i / 64) * TAU) * (d.hole! / d.r));
  const R = minR - 3.8;
  const top = d.y;
  const heartY = isl.bottomY - 7;
  const step = (top - 26 - heartY) / 3.2;
  const levels = [top - 26, top - 26 - step, top - 26 - step * 2];
  const cx = d.x;
  const cz = d.z;

  // the way in: a vent on the lip, just inside the old gatehouse
  const lip = z.pt(id, 0, d.hole! + 3.2);
  const first = V(cx + 2, levels[0] + 0.3, cz + R * 0.45);
  z.ventAt(z.put(id, 0, d.hole! + 3.2, 0, 2.2), lip, first, 6, 2.6, { from: id, to: 'rootvault_g1', id: 'vent:anchorhold-rootvault_g1', bend: V(cx + 1.3, top, cz + 15.027) });

  z.shafts.push({ top: V(cx + 3, top + 2, cz - 2), height: 34, rTop: minR * 0.8, rBot: R * 0.75, color: 0xffd8a0, power: 0.3 });
  z.shafts.push({ top: V(cx, isl.bottomY + 4, cz), height: 12, rTop: 7, rBot: 13, color: 0x8af0ff, power: 0.16 });
  z.pools.push({ pos: V(cx, heartY + 0.1, cz), r: 16, color: 0x8af0ff, power: 0.2 });
  const names = ['rootvault_g1', 'rootvault_g2', 'rootvault_g3'];
  levels.forEach((y, i) => {
    const k = z.kit(names[i]);
    k.at(cx, y, cz, i * 1.1);
    mosaic(k.b, R, i);
    hangGallery(k, R, rng, i, z.pools);
    k.at(cx, y, cz);
    tieGallery(k, shaft, y, R, i, rng);
    wallRing(z, k, cx, y, cz, shaft, i);
    galleryControls(z, k, cx, y, cz, i);
    if (i === 1) refuge(k.at(cx, y, cz), R);
    z.h.physics.addCylinder(cx, y - 1.6, cz, R, 1.6);
    z.site(names[i], V(cx, y, cz), R, 0, 7);
    // the floor and its diving board, which reaches 2.7 m past the edge
    z.ways.addFloor(names[i], GALLERY_NAMES[i], V(cx, y, cz), R + 2.8);
    // a few crates of the old builders, a broken arch
    k.at(cx + Math.cos(i * 2.1) * (R - 3.5), y, cz + Math.sin(i * 2.1) * (R - 3.5), i * 0.9);
    k.ruinArch(rng, 4.4, 3.2, false);
    k.at(cx + Math.cos(i * 2.1 + 2.6) * (R - 2.6), y, cz + Math.sin(i * 2.1 + 2.6) * (R - 2.6), i);
    k.crate(0.8).barrel(1.0, 0, 0.2);
    // the diving board and its vent, alternating sides
    const a = i * Math.PI + 0.6;
    const ox = Math.cos(a);
    const oz = Math.sin(a);
    const yaw = Math.atan2(ox, oz);
    k.at(cx + ox * (R - 0.6), y, cz + oz * (R - 0.6), yaw);
    ventPlanks(k);
    z.h.physics.addBox(cx + ox * (R + 0.9), y - 0.18, cz + oz * (R + 0.9), 1.3, 0.18, 1.8, yaw, { surface: 'wood' });
    const vp = V(cx + ox * (R + 1.5), y, cz + oz * (R + 1.5));
    const nextY = i < 2 ? levels[i + 1] : heartY;
    const nr = i < 2 ? R : 17;
    // land on the far side of the next floor, well clear of this one's edge
    const to = V(cx + ox * (nr - 2.5) * (i < 2 ? 0.2 : 0.3) + ox * 4.2, nextY + 0.3, cz + oz * (nr - 2.5) * (i < 2 ? 0.2 : 0.3) + oz * 4.2);
    k.at(vp.x, vp.y, vp.z, 0);
    const next = i < 2 ? names[i + 1] : 'rootvault_heart';
    z.ventAt(k, vp, to, 5, i < 2 ? 2.5 : 3.2, {
      from: names[i], to: next, id: `vent:${names[i]}-${next}`,
      // The launch board ends at R + 2.7. Curl the descent through
      // the open gap between that end and the inner face of the shaft.
      bend: V(cx + ox * (R + 4.016), y, cz + oz * (R + 4.016)),
      open: () => !z.ctx?.rpg.quests.isActive('mq05') || !!z.ctx.rpg.flag(names[i]),
    });
  });

  // the heart: a great disc hanging in open air under the keel
  const k = z.kit('rootvault_heart');
  k.at(cx, heartY, cz, 0.4);
  const b = k.b;
  const HR = 17;
  mosaic(b, HR, 3);
  keel(b);
  k.at(cx, heartY, cz);
  tieHeart(k, shaft, heartY, HR);
  k.at(cx, heartY, cz, 0.4);
  for (let i = 0; i < 8; i++) {
    const a = heartAngle(i) + 0.4;
    b.push().translate(Math.cos(a) * (HR - 1.6), 0, Math.sin(a) * (HR - 1.6)).rotateY(-Math.PI / 2 - a);
    rootFoot(b, i);
    b.pop();
    k.solid(Math.cos(a) * (HR - 1.6), 1.6, Math.sin(a) * (HR - 1.6), 0.6, 1.8, 0.6, 'stone');
  }
  z.h.physics.addCylinder(cx, heartY - 2.4, cz, HR, 2.4);
  z.site('rootvault_heart', V(cx, heartY, cz), 16, 0, 9);
  z.ways.addFloor('rootvault_heart', 'the Heart of the Keel', V(cx, heartY, cz), HR);

  // the Chime of Depths on its plinth
  basin(b);
  k.solid(0, 0.45, 0, 1.0, 0.45, 1.0, 'stone');
  const chime = chimeNode(z, 0x8af4ff);
  chime.position.set(cx, heartY + 2.0, cz);
  z.spin.push(chime);
  z.questObject('chime_depths', V(cx, heartY + 1.0, cz + 1.6), 'Chime of Depths', 'Take', { node: chime, radius: 3.4 });

  galleryControls(z, k, cx, heartY, cz, 3);

  // the way out: a current of wind from under the keel to Fisher's Cove
  const fc = z.isl('fisher_cove').def;
  const land = z.rim('fisher_cove', cx, cz, 0.7);
  z.river('keel_current', [V(cx - HR + 2, heartY + 1.5, cz + 2), V(cx - HR - 6, heartY + 1, cz + 3), V((cx + fc.x) / 2, heartY - 4, (cz + fc.z) / 2 + 12), V(land.x + 14, land.y + 6, land.z), V(land.x - 2, land.y + 3, land.z)], 6.5, 26, true, { from: 'rootvault_heart', to: 'fisher_cove' });
  k.at(cx - HR + 1.2, heartY, cz + 2, -Math.PI / 2);
  currentGate(k);
  keelBellows(z, k, V(cx, heartY, cz));
}

export { chimeNode };

// ───────────────────────── Fisher's Cove ─────────────────────────

function fisherCove(z: Zone): void {
  const id = 'fisher_cove';
  const rng = z.rng;
  z.shrine(id, -6, -6, 'fisher_cove', 34, 0.6, "Fisher's Cove Shrine");
  // Nan's hut and the drying racks
  z.put(id, 6, -2, -0.9, 5).cottage(rng, { w: 4.8, d: 4.2, floors: 1, roof: ROOFS[0], thatch: false, sign: C.sky });
  z.npc('nan', id, 2.4, 3.2, -0.4);
  fishersPost(z);
  const rk = z.put(id, -2, 7.5, 0.3, 2.5);
  dryingRack(z, rk);
  // a pier out over the cloud, lamps on poles, a net boom
  const edge = z.rim(id, z.isl(id).def.x + 300, z.isl(id).def.z + 60, 0.9);
  const yaw = Math.atan2(300, 60);
  const pk = z.kit(id).at(edge.x - Math.sin(yaw) * 1.5, edge.y + 0.25, edge.z - Math.cos(yaw) * 1.5, yaw);
  z.h.world.addClearing(id, edge.x, edge.z, 5);
  pk.pier(14, 3.4);
  apron(pk);
  signal(pk);
  davit(z, pk, yaw);
  for (let i = 0; i < 4; i++) z.put(id, rng.range(-14, 14), rng.range(-14, 14), rng.range(0, 6)).lampPost(3);
  const cl = z.put(id, 10.5, 4, 0.5, 1.6);
  cl.barrel().barrel(0.8, 0, 0.4, 0.85).crate(0.7, -0.9, 0, 0.2, 0.4);
  // the lift back to the road: an updraft off the north shore up Kitewick's cliff
  const kw = z.isl('kitewick');
  const south = z.rim('kitewick', kw.def.x - 6, kw.def.z + 300, 1.0);
  const base = z.pt(id, south.x - z.isl(id).def.x, Math.min(south.z + 5.5 - z.isl(id).def.z, 26));
  z.updraft('fisher_lift', base.x, base.z, base.y - 1, south.y + 9, 5.5, 20, true, { from: id, to: 'kitewick' });
  const ak = z.put(id, base.x - z.isl(id).def.x, base.z - z.isl(id).def.z, 0, 3);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU;
    ak.b.cyl(0.22, 0.34, 2.6 + (i % 2), 5, { color: C.stoneCool, kind: 2, ao: [0.6, 1] }, Math.cos(a) * 5.6, -0.2, Math.sin(a) * 5.6);
    ak.b.box(0.1, 0.7, 0.3, { color: C.glowCyan, kind: 4, emissive: 2 }, Math.cos(a) * 5.4, 1.6, Math.sin(a) * 5.4);
  }
}

// ───────────────────────── the Sunken Belfry ─────────────────────────

function belfry(z: Zone): void {
  const id = 'sunken_belfry';
  const rng = z.rng;
  const g = GREAT_UPDRAFT;
  z.shrine(id, -17, 10, 'sunken_belfry', 38, 2.0, 'Belfry Shrine');
  buildTower(z.put(id,0,0,TOWER_TURN,9));
  // fallen blocks and a second, broken arch
  for (let i = 0; i < 7; i++) {
    const a = rng.range(0, TAU);
    const r = rng.range(9, 20);
    z.put(id, Math.cos(a) * r, Math.sin(a) * r, rng.range(0, 6), 1.5).pillar(rng, rng.range(2, 5), rng.chance(0.5));
  }
  z.put(id, 14, -9, 0.8, 3).ruinArch(rng, 6, 4, false);
  z.put(id, -10, -14, 2.2, 3).ruinArch(rng, 5, 3.6, true);
  const c = z.pt(id, 0, 0);
  const strike=instrument(z,c);
  z.questObject('belfry_bell', V(c.x + 2.9, c.y + 1.0, c.z + 1.6), 'The Belfry Bell', 'Ring', {
    radius: 4,
    onUse: () => {
      const ctx = z.ctx;
      if (!ctx) return;
      strike();
      z.previewWind('great_updraft');
      const p = V(c.x, c.y + 3, c.z);
      for (let i = 0; i < 4; i++) ctx.fx.ring(p, 1 + i * 2, 14 + i * 10, 1.2 + i * 0.4, [0.6, 2.4, 2.8], 0.6);
      ctx.fx.pillar(p, [0.6, 2.4, 2.8], 40, 90);
    },
  });
  // the Great Updraft wakes when the bell rings
  // it lifts you to where Old Mossback comes to the bell (he waits over it until caught)
  // travel version: it blows from the start, and it is the way from below up to the Heights
  z.updraft('great_updraft', g.x, g.z, g.y0, g.y1, g.r, 30, travel.on, travel.on ? { from: id, to: 'heights_dock' } : { from: id, to: 'mossback', gate: 'great_updraft' });
  z.whenUnlocked('great_updraft', (open) => z.setWind('great_updraft', open));
  // awake, it roars: rings of wind climb the column and the ruin's dust goes up with them
  let roar = 0;
  const _u = V(0, 0, 0);
  const up = V(0, 26, 0);
  z.ticks.push((dt, ctx) => {
    if (!z.h.flows.updraft('great_updraft')?.active) return;
    const p = ctx.player.pos;
    const d = Math.hypot(p.x - g.x, p.z - g.z);
    if (d > 160) return;
    roar -= dt;
    if (roar > 0) return;
    roar = 0.22;
    // one ring at the foot, one near the rider so the climb never goes quiet
    const y = d < g.r + 6 ? Math.max(g.y0 + 1, Math.min(g.y1 - 20, p.y + 9 + Math.random() * 30)) : g.y0 + 1 + Math.random() * 40;
    ctx.fx.ring(_u.set(g.x, y, g.z), g.r * 0.5, g.r * 1.05, 1.1, [0.45, 1.7, 2.0], 0.4, up);
    const a = Math.random() * TAU;
    const r = g.r * (0.3 + Math.random() * 0.7);
    ctx.fx.burst(_u.set(g.x + Math.cos(a) * r, g.y0 + 0.5 + (d < g.r + 6 ? Math.max(0, p.y - g.y0 - 8) : 0), g.z + Math.sin(a) * r), 3, [2.6, 2.3, 1.8], 2.5, 0.09, 1.4, -14);
  });
}

// ───────────────────────── Smugglers' Hollow ─────────────────────────

function hollow(z: Zone): void {
  const id = 'smugglers_hollow';
  const rng = z.rng;
  z.shrine(id, -14, -6, 'smugglers_hollow', 34, 0.8, "Smugglers' Shrine");
  z.put(id, -3, 2, 0.6, 4).tent('smuggler', 1.3);
  z.put(id, 4, 6, -0.5, 4).tent('trader', 1.1);
  z.put(id, 1.5, -3, 0, 1.6).campfire();
  z.npc('jory', id, -0.5, -1.6, 0.8);
  const cc = z.put(id, -6.5, -2.5, 0.3, 2.4);
  cc.crate(1.0).crate(0.8, 1.1, 0, 0.2, 0.3).crate(0.7, 0.2, 1.0, 0.1, 0.6).barrel(-1.2, 0, 0.6).barrel(-1.3, 0, -0.5, 0.85).sack(0.9, 0, -1.0);
  z.put(id, -8, 5, 1.3).lampPost(3.2);
  z.put(id, 6, -2, 2.6).lampPost(3.2);
  const fl = z.put(id, -5, 7, 0);
  fl.b.cyl(0.07, 0.1, 6.5, 5, { color: C.timber });
  fl.banner(0.7, 6.3, 0, 1.3, 1.6, C.plum, C.mustard);
  for (let i = 0; i < 3; i++) z.put(id, rng.range(-18, -2), rng.range(-16, 14), rng.range(0, 6), 1.2).crate(rng.range(0.6, 1));
}

// ───────────────────────── the low winds ─────────────────────────

function lowWinds(z: Zone): void {
  const fc = z.isl('fisher_cove').def;
  const sb = z.isl('sunken_belfry').def;
  // the Low Road: from Fisher's Cove east under the islands to the Belfry
  const a = z.rim('fisher_cove', sb.x, sb.z, 1.0);
  const b = z.rim('sunken_belfry', fc.x, fc.z, 0.75);
  z.river('low_road', [
    V(a.x - 3, a.y + 1.6, a.z - 0.5),
    V(a.x + 4, a.y + 2.4, a.z + 0.6),
    V(a.x + 70, a.y - 6, a.z + 26),
    V(b.x - 70, b.y + 10, b.z + 2),
    V(b.x - 10, b.y + 7, b.z),
    V(b.x + 4, b.y + 3, b.z),
  ], 7, 28, true, { from: 'fisher_cove', to: 'sunken_belfry' });
  z.h.world.addClearing('fisher_cove', a.x - 4, a.z, 3);
  // from the Belfry over to Smugglers' Hollow
  const sh = z.isl('smugglers_hollow').def;
  const c = z.rim('sunken_belfry', sh.x, sh.z, 1.0);
  const d = z.rim('smugglers_hollow', sb.x, sb.z, 0.75);
  z.river('hollow_run', [V(c.x - 2, c.y + 1.8, c.z + 2), V(c.x + 3, c.y + 3, c.z - 3), c.clone().lerp(d, 0.5).add(V(14, 30, 0)), V(d.x, d.y + 7, d.z + 6), V(d.x, d.y + 3, d.z - 3)], 6.5, 26, true, { from: 'sunken_belfry', to: 'smugglers_hollow' });
  void Vector3;
}
