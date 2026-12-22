/**
 * The top of the sky: the Cinder Gull (a pirate sky ship fought from the
 * rigging down to the hold), the Ember Wake that lets you drop onto her,
 * the Stormwall, the Gale Road and the Storm Crown itself.
 */
import { galePosts } from './crown/signal.ts';
import { AdditiveBlending, CylinderGeometry, DoubleSide, Mesh, ShaderMaterial, Vector3 } from 'three';
import { GLSL_NOISE, GLSL_UNIFORMS, withShared } from '../render/shared.ts';
import type { C } from './kit.ts';
import { tower } from './crown/towers.ts';
import type { ChainEyes } from './crown/towers.ts';
import { spanCrown } from './crown/chains.ts';
import { crownVane } from './crown/vane.ts';
import { windheart } from './crown/windheart.ts';
import { paveCrown } from './crown/pavement.ts';
import { crownGuides } from './crown/winches.ts';
import { installGullGear } from './gull/machinery.ts';
import { buildGull, clearGullRisers, HOLD_Y, GUN_Y, MAIN_Y, RIG_Y, STAGE_Z0, STAGE_Z1, STAGE_TOP, STAGE_OUT } from './gull/ship.ts';
import type { bus } from '../../cuts/types.ts';
import { galeRoad, gullPath } from './layout.ts';
import { GULL_BROADSIDE_U, GULL_PORT_SHIFT } from './kitewickRoutes.ts';
import { softLights } from './skyways.ts';
import { chimeNode } from './zoneDeep.ts';
import { TAU, V } from './zone.ts';
import type { Zone } from './zone.ts';

const SCUD: [number, number, number] = [0.46, 0.34, 0.5];
const GULL_SITES = ['gull_rigging', 'gull_deck', 'gull_gundeck', 'gull_hold'] as const;

const _p = new Vector3();
const _q = new Vector3();

export function buildCrown(z: Zone): void {
  cinderGull(z);
  stormCrown(z);
  stormwall(z);
}

// ───────────────────────── the Cinder Gull ─────────────────────────

function cinderGull(z: Zone): void {
  const { node, plat } = buildGull(z);
  node.rotation.order = 'YXZ';
  const gear = installGullGear(z, node, plat);

  // forge light spilling over the hold, warm pools under the lanterns
  const glow = softLights(z.h.scene, [
    { pos: V(0, HOLD_Y + 0.12, -52), r: 13, color: 0xff7a2a, power: 0.6 },
    { pos: V(0, GUN_Y + 0.12, -19), r: 9, color: 0xffb060, power: 0.3 },
    { pos: V(0, MAIN_Y + 0.12, 10), r: 11, color: 0xffb060, power: 0.25 },
  ], []);
  if (glow) node.add(glow);

  const sites = z.h.sites;
  const gs = sites.set('cinder_gull', V(0, 4, -10), { radius: 70, halfHeight: 40, anchor: node, platform: plat });
  // you leave her on a board off a jump stage (the gun deck and the hold sit deep inside their bulwarks)
  const off = [-1, 1].map(
    (s) =>
      sites.set(`gull_off_${s < 0 ? 'port' : 'starboard'}`, V(s * (STAGE_OUT - 0.9), STAGE_TOP, (STAGE_Z0 + STAGE_Z1) / 2), { anchor: node, platform: plat })
        .pos,
  );
  z.ways.addMover('cinder_gull', 'The Cinder Gull', gs, () => shown, off);
  sites.set('gull_rigging', V(0, RIG_Y, 27), { radius: 9, halfHeight: 5, anchor: node, platform: plat });
  sites.set('gull_deck', V(0, MAIN_Y, 8), { radius: 11, halfHeight: 4.5, anchor: node, platform: plat });
  sites.set('gull_gundeck', V(0, GUN_Y, -20), { radius: 9.5, halfHeight: 3.5, anchor: node, platform: plat });
  sites.set('gull_hold', V(0, HOLD_Y, -46), { radius: 12, halfHeight: 5, anchor: node, platform: plat });
  // the way down to each deck (half way down its ramp): the quest marker stands there while you are on the deck above
  sites.set('gull_deck_way', V(5.2, (RIG_Y + MAIN_Y) / 2, 8.5), { anchor: node, platform: plat });
  sites.set('gull_gundeck_way', V(0, (MAIN_Y + GUN_Y) / 2, -11.75), { anchor: node, platform: plat });
  sites.set('gull_hold_way', V(0, (GUN_Y + HOLD_Y) / 2, -33.75), { anchor: node, platform: plat });
  const chime = chimeNode(z, 0xffb060);
  chime.position.set(0, HOLD_Y + 2.2, -57);
  node.add(chime);
  z.spin.push(chime);
  z.questObject('chime_gale', V(0, HOLD_Y + 1, -55), 'Chime of Gales', 'Take', { node: chime, radius: 3.4, anchor: node });

  // ── her patrol, and the Ember Wake above her ──
  const PERIOD = 300;
  const wake: Vector3[] = [];
  for (let i = 0; i <= 24; i++) {
    gullPath(i / 24, _p);
    // the river runs a little outside and well above her mastheads
    wake.push(V(_p.x * 1.06, _p.y + 44, (_p.z + 10) * 1.06 - 10));
  }
  // a loop round her patrol: it joins nothing by itself, you ride it in from the Shrine of Echoes
  z.river('ember_wake', wake, 8, 26, false, { gate: 'cinder_gull' });
  // a feeder up from the Shrine of Echoes
  const echo = z.isl('shrine_echo').def;
  const e0 = z.rim('shrine_echo', 0, -10, 0.94);
  let join = wake[0];
  for (const w of wake) if (w.distanceToSquared(e0) < join.distanceToSquared(e0)) join = w;
  const ji = wake.indexOf(join);
  const next = wake[(ji + 2) % 24];
  z.river('wake_rise', [V(e0.x - (e0.x - echo.x) * 0.1, e0.y + 1.6, e0.z - (e0.z - echo.z) * 0.1), V(e0.x, e0.y + 4, e0.z), e0.clone().lerp(join, 0.5).add(V(0, 8, 0)), join.clone().add(V(0, -2, 0)), next.clone()], 6.5, 26, false, { from: 'shrine_echo', to: 'cinder_gull', gate: 'cinder_gull' });
  galePosts(z.kit('shrine_echo').at(e0.x, e0.y, e0.z, Math.atan2(join.x - e0.x, join.z - e0.z)), 'wake', z.isl('shrine_echo'));
  z.h.world.addClearing('shrine_echo', e0.x, e0.z, 3.4);

  let shown = false;
  let u = 0.3;
  let wasMeeting = false;
  let meetingVelocity = 0;
  let portBlend = 0;
  const place = (t: number, dt = 0) => {
    const town = z.kitewick;
    const meeting = town?.meetingGull ?? false;
    const port = meeting && town?.state.side === 'port';
    const stationed = town?.state.phase === 'broadside';
    if (meeting) {
      const step = ((GULL_BROADSIDE_U - u + 1.5) % 1) - 0.5;
      const wish = Math.sign(step) * Math.min(0.045, Math.abs(step) * 0.4);
      meetingVelocity += (wish - meetingVelocity) * Math.min(1, dt * 2.4);
      u = Math.abs(step) < 0.0008 || (Math.sign(step) === Math.sign(meetingVelocity) && Math.abs(step) < Math.abs(meetingVelocity * dt))
        ? GULL_BROADSIDE_U : (u + meetingVelocity * dt + 1) % 1;
    } else {
      meetingVelocity = 0;
      if (portBlend < 0.001) u = (u + dt / PERIOD) % 1;
    }
    if (stationed) u = GULL_BROADSIDE_U;
    const portTarget = port && Math.abs(u - GULL_BROADSIDE_U) < 0.02 ? 1 : 0;
    if (stationed) portBlend = portTarget;
    else portBlend += Math.max(-dt * 0.1, Math.min(dt * 0.1, portTarget - portBlend));
    gullPath(u, _p);
    gullPath(u + 0.004, _q);
    node.rotation.y = Math.atan2(_q.x - _p.x, _q.z - _p.z);
    node.position.set(_p.x, _p.y + Math.sin(t * 0.4) * 0.5 - (shown || meeting ? 0 : 3000), _p.z);
    node.position.addScaledVector(GULL_PORT_SHIFT, portBlend);
    if (meeting && town && Math.abs(u - GULL_BROADSIDE_U) < 0.02) node.position.add(town.broadsideDrift(_q));
    if (meeting !== wasMeeting) node.visible = shown || meeting;
    wasMeeting = meeting;
  };
  place(0);
  node.visible = false;
  plat.sync(1 / 60, false);
  gear(0);
  const reveal = (open: boolean) => {
    shown = open;
    place(z.time);
    plat.sync(1 / 60, false);
    node.visible = open || wasMeeting;
    gear(0);
    z.setWind('ember_wake', open);
    z.setWind('wake_rise', open);
  };
  z.whenUnlocked('cinder_gull', reveal);
  let smoke = 0;
  let drop = false;
  let cue = 0;
  let beacon = 0;
  let finishingWake = 0;
  z.listen('playerMode', (e) => {
    if (e.prev === 'board' && (e.mode === 'foot' || e.mode === 'dive')) drop = true;
  });
  z.ticks.push((dt, ctx) => {
    place(z.time, dt);
    plat.sync(Math.max(dt, 1e-3));
    gear(dt);
    if (!shown && !wasMeeting) return;
    if (ctx.player.platform !== plat) clearGullRisers(node, ctx.player.pos, z.h.physics.playerRadius);
    // forge smoke from her stack, cinders off the pods
    smoke -= dt;
    if (smoke <= 0 && ctx.player.pos.distanceToSquared(node.position) < 220 * 220) {
      smoke = 0.5;
      node.localToWorld(_p.set(6, HOLD_Y + 27.14, -67));
      ctx.fx.poof(_p, 2.2, [0.5, 0.36, 0.42]);
      node.localToWorld(_p.set(0, HOLD_Y + 3, -61));
      ctx.fx.burst(_p, 3, [3, 1.2, 0.3], 3, 0.08, 1.2, -2);
    }
    // the drop: step off the board anywhere above her and the wind sets you down in her rigging
    // (a rider's own speed would carry them sixty metres past a moving ship)
    const pl = ctx.player;
    const rig = sites.get('gull_rigging')?.pos;
    if (!rig) return;
    const d = Math.hypot(rig.x - pl.pos.x, rig.z - pl.pos.z);
    const above = pl.pos.y - rig.y;
    if (pl.currentRiver === 'kitewick_gull_wake' || pl.currentRiver === 'kitewick_gull_wake_port') finishingWake = 1.2;
    else finishingWake = Math.max(0, finishingWake - dt);
    if (finishingWake && pl.platform === plat && Math.abs(above) < 2 && pl.holdBoardOnDeck()) finishingWake = 0;
    const over = above > 14 && above < 60;
    if (drop) {
      drop = false;
      if (over && d < 52 && pl.mode !== 'board') {
        ctx.fx.ring(pl.pos, 0.5, 4, 0.5, [0.6, 2.2, 2.6], 0.4);
        // This tick has already advanced the hull. Capture the live
        // centre of the compass and carry it through the turn.
        const target = node.localToWorld(_p.set(0, RIG_Y + 0.4, 27));
        pl.rideGust(target, 3, 1.1 + d * 0.02, false, plat);
      }
    }
    cue = Math.max(0, cue - dt);
    // only while the story wants her boarded: afterwards the Gale Road passes over her in peace
    if (pl.mode === 'board' && over && d < 170 && ctx.rpg.quests.isActive('mq09')) {
      // a beacon in her rigging while you circle overhead, and a shout when she is under you
      beacon -= dt;
      if (beacon <= 0) {
        beacon = 0.35;
        ctx.fx.pillar(_p.set(rig.x, rig.y, rig.z), [3, 2.2, 0.8], 16, 12);
      }
      if (d < 46 && cue <= 0) {
        cue = 9;
        ctx.rpg.core.toast('Step off: drop into her rigging!', 'quest');
      }
    }
  });
}

// ───────────────────────── the Storm Crown ─────────────────────────

function stormCrown(z: Zone): void {
  const id = 'storm_crown';
  const rng = z.rng;
  const c = z.pt(id, 0, 0);
  // the arena: a ring of shattered storm-pillars, chains between them
  const k = z.put(id, 0, 0, 0, 0);
  const b = k.b;
  // a paved floor of storm-slate, cut with rings of bound wind
  paveCrown(b);
  crownGuides(z, k, c);
  k.walkSurface = 'stone';
  k.walk.cyl(30, 30.6, 0.5, 24, { color: 0 }, 0, -0.34, 0);
  const eyes: ChainEyes[] = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU + 0.16;
    const x = Math.cos(a) * 31.5;
    const zz = Math.sin(a) * 31.5;
    const h = i % 3 === 1 ? rng.range(5, 8) : rng.range(11, 16);
    b.push().translate(x, -0.4, zz).rotateY(-a).rotateZ(rng.range(-0.06, 0.06));
    eyes.push(tower(b, h, i));
    b.pop();
    k.solid(x, 4, zz, 1.9, 4.5, 1.9, 'stone');
    z.pools.push({ pos: V(c.x + x * 0.9, c.y + 0.3, c.z + zz * 0.9), r: 7, color: 0x6ae8ff, power: 0.3 });
    z.shafts.push({ top: V(c.x + x, c.y + 60, c.z + zz), height: 60 - h, rTop: 0.5, rBot: 1.1, color: 0x6ae8ff, power: 0.5 });
  }
  const wp = z.pt(id, 0, -33);
  spanCrown(k.at(0, 0, 0).b, eyes, V(wp.x, wp.y + 8.981, wp.z - 3.211));
  // the Windheart: a great bronze bell-heart in a broken cage, on the north dais
  windheart(z, z.put(id, 0, -33, 0, 0), wp);
  crownVane(z, k, c);
  z.questObject('windheart', V(wp.x, wp.y + 1.4, wp.z + 3.2), 'The Windheart', 'Set the Chimes', {
    radius: 4.2,
    onUse: () => {
      const fx = z.ctx?.fx;
      if (!fx) return;
      const p = V(wp.x, wp.y + 5, wp.z);
      fx.pillar(p, [0.6, 2.4, 2.8], 70, 140);
      for (let i = 0; i < 4; i++) fx.ring(p, 1 + i * 2, 18 + i * 12, 1.2 + i * 0.4, [0.6, 2.4, 2.8], 0.6);
      // the Windheart's first breath throws you clear, out onto the open floor where Harrow is waiting
      z.ctx?.player.rideGust(V(wp.x, wp.y + 0.3, wp.z + 16), 5, 1.0);
    },
  });
  z.pools.push({ pos: V(wp.x, wp.y + 1.4, wp.z), r: 9, color: 0x6ae8ff, power: 0.4 });
  z.site('storm_crown_arena', V(c.x, c.y + 0.1, c.z), 28, 0, 14);
  // where you land, and wake if you fall: the south lip
  z.shrine(id, 0, 33.5, 'storm_crown', 44, Math.PI, 'Storm Crown Shrine');

  // ── the Gale Road: from the Shrine of Gales, round and up through the wall ──
  const g0 = z.rim('shrine_gale', 0, -10, 0.94);
  const land = z.pt(id, 0, 30);
  // the run-up already points the way the spiral goes, so the current never has to throw you round a corner
  const ta = Math.atan2(g0.z + 10, g0.x);
  const tx = Math.sin(ta);
  const tz = -Math.cos(ta);
  const pts: Vector3[] = [V(g0.x - tx * 9, g0.y + 1.6, g0.z - tz * 9), V(g0.x - tx * 3, g0.y + 3, g0.z - tz * 3)];
  // round the outside of the wall, climbing, then through it and down onto the south lip
  const a0 = Math.atan2(g0.z + 10, g0.x);
  const r0 = Math.hypot(g0.x, g0.z + 10);
  const N = 22;
  for (let i = 1; i <= N; i++) pts.push(galeRoad(i / N, a0, r0, g0.y + 3, land.y + 7, new Vector3()));
  pts.push(V(land.x, land.y + 5, land.z + 6), V(land.x, land.y + 3, land.z - 4));
  z.river('gale_road', pts, 7, 30, false, { from: 'shrine_gale', to: id, gate: 'quest:mq09' });
  const road = z.h.flows.river('gale_road')!;
  // The path from the terrace reaches the first ribbon across its direction.
  // Let the current turn a rider who mounts there before the spiral starts.
  road.draft = true;
  z.site('stormwall', V(g0.x, g0.y + 1, g0.z), 0);
  // the gate stands square across the current, one pylon either side of it
  const gk = z.kit('shrine_gale').at(g0.x - tx * 2, g0.y, g0.z - tz * 2, Math.atan2(tx, tz));
  z.h.world.addClearing('shrine_gale', g0.x - tx * 3, g0.z - tz * 3, 6);
  galePosts(gk, 'gale', z.isl('shrine_gale'));
  const open = () => z.setWind('gale_road', true);
  z.onBind.push((ctx) => {
    if (ctx.rpg.quests.isComplete('mq09') || ctx.rpg.quests.isActive('mq10')) open();
    // the road sets you down on your feet at the Crown's lip: no skating on across the arena and off the far side
    z.listen('playerFlow', (e) => {
      if (e.id !== 'gale_road' || e.enter) return;
      const p = ctx.player;
      if (p.mode === 'board' && Math.hypot(p.pos.x - land.x, p.pos.z - land.z) < 26 && Math.abs(p.pos.y - land.y) < 14) {
        p.toggleBoard();
        p.vel.multiplyScalar(0.35);
      }
    });
  });
  z.ticks.push((_dt, ctx) => {
    if ((z.frame & 63) === 0 && (ctx.rpg.quests.isComplete('mq09') || ctx.rpg.quests.isActive('mq10'))) open();
  });
}

// ───────────────────────── the Stormwall ─────────────────────────

const WALL_VERT = /* glsl */ `
  varying vec3 vWorld;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const WALL_FRAG = /* glsl */ `
  ${GLSL_UNIFORMS}
  ${GLSL_NOISE}
  uniform float uThin;
  uniform float uGone;
  uniform float uLayer;
  varying vec3 vWorld;
  varying vec2 vUv;
  void main() {
    float a = atan(vWorld.z + 10.0, vWorld.x) + uLayer * 1.7;
    // great slow rolls of cloud dragged round the Crown
    vec3 q = vec3(cos(a) * 5.5, vWorld.y * 0.045, sin(a) * 5.5);
    float n = fbm3(q + vec3(uTime * 0.03, -uTime * 0.012, 0.0));
    float n2 = fbm3(q * 2.7 - vec3(0.0, uTime * 0.02, uTime * 0.05));
    // fine torn detail in world space, so it still reads as cloud from inside it
    float n3 = fbm3(vWorld * 0.09 + vec3(uTime * 0.12, uLayer * 7.0, -uTime * 0.09));
    float cloud = smoothstep(0.28, 0.72, n * 0.55 + n2 * 0.27 + n3 * 0.18);
    // soft top and bottom
    float edge = smoothstep(0.0, 0.16, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
    // lightning: brief sheets of light inside the wall
    float cell = floor(a * 2.2 + 3.0);
    float tick = floor(uTime * 1.3 + cell * 3.7);
    float strike = step(0.93, fract(sin(tick * 12.9898 + cell * 78.233) * 43758.5453));
    float flash = strike * pow(max(0.0, 1.0 - fract(uTime * 1.3 + cell * 3.7) * 2.2), 2.0) * smoothstep(0.35, 0.8, n2);
    vec3 dusk = mix(vec3(0.1, 0.055, 0.17), vec3(0.36, 0.2, 0.34), cloud);
    // rain-streaks hanging in the wall
    dusk *= 0.82 + 0.18 * vnoise(vec2(a * 60.0, vWorld.y * 0.05 + uTime * 0.6));
    // the low sun catches the east face
    float sun = max(0.0, cos(a)) * 0.5 + 0.2;
    vec3 col = dusk + vec3(1.0, 0.5, 0.26) * sun * cloud * 0.42 + vec3(0.55, 0.9, 1.0) * flash * 2.4;
    float alpha = edge * mix(0.9, 0.5, uThin) * (0.55 + 0.45 * cloud) * (0.75 + 0.25 * step(uLayer, 0.5));
    alpha *= 0.55 + 0.45 * smoothstep(0.3, 0.62, n3);
    // when thinned, tears open up in the wall
    alpha *= mix(1.0, smoothstep(0.34, 0.6, n), uThin);
    gl_FragColor = vec4(col, alpha * (1.0 - uGone));
  }
`;

function stormwall(z: Zone): void {
  // three shells of cloud, so the wall has depth and parallax when you ride through it
  const mats: ShaderMaterial[] = [];
  [[70, 74], [76, 80], [82, 86]].forEach(([rt, rb], i) => {
    const m = new ShaderMaterial({
      vertexShader: WALL_VERT,
      fragmentShader: WALL_FRAG,
      uniforms: withShared({ uThin: { value: 0 }, uGone: { value: 0 }, uLayer: { value: i } }),
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    });
    mats.push(m);
    const shell = new Mesh(new CylinderGeometry(rt, rb, 96 + i * 6, 64, 6, true), m);
    shell.position.set(0, 466, -10);
    shell.renderOrder = 1700 + i;
    shell.frustumCulled = false;
    z.h.scene.add(shell);
  });
  const mat = mats[1];
  // a floor of cloud under it, so nothing shows from below
  const lid = new Mesh(new CylinderGeometry(86, 30, 24, 48, 3, true), mat);
  lid.position.set(0, 408, -10);
  lid.renderOrder = 1700;
  lid.frustumCulled = false;
  z.h.scene.add(lid);
  void AdditiveBlending;
  let tear = 0;
  let thin = 0;
  let want = 0;
  let gone = 0;
  z.listen('enemyKilled', (e) => {
    if (e.enemy.defId !== 'boss_vane') return;
    const fx = z.ctx?.fx;
    const wh = z.h.sites.get('storm_crown_arena');
    if (!fx || !wh) return;
    // the Windheart answers: a column of light and ring after ring of wind rolling out over the whole Reach
    const p = V(wh.pos.x, wh.pos.y + 2, wh.pos.z - 33);
    fx.pillar(p, [0.8, 2.6, 3.0], 120, 220);
    for (let i = 0; i < 6; i++) fx.ring(p, 2 + i * 3, 40 + i * 30, 1.6 + i * 0.5, [0.7, 2.4, 2.8], 0.9);
    for (let i = 0; i < 4; i++) fx.ring(V(wh.pos.x, wh.pos.y + 0.4, wh.pos.z), 1 + i * 2, 30 + i * 6, 1.2 + i * 0.3, [3, 2.4, 1.2], 0.6);
  });
  z.whenUnlocked('cinder_gull', (open) => {
    want = open ? 1 : 0;
  });
  z.ticks.push((dt) => {
    thin += (want - thin) * Math.min(1, dt * 0.35);
    for (const m of mats) m.uniforms.uThin.value = thin;
    // Harrow is beaten: the storm lets go of the Crown
    gone = z.ctx?.rpg.flag('boss_defeated:vane') ? Math.min(1, gone + dt * 0.25) : 0;
    for (const m of mats) m.uniforms.uGone.value = gone;
    lid.visible = thin < 0.6;
    // inside the wall: rain and torn cloud whip past, and now and then the whole sky cracks white
    const ctx = z.ctx;
    if (!ctx) return;
    const p = ctx.player.pos;
    const r = Math.hypot(p.x, p.z + 10);
    if (r < 66 || r > 92 || p.y < 420 || p.y > 516) return;
    // aboard the Gull the weather stays outside her hull (her stern rides in the wall): a fight below decks must read
    for (const id of GULL_SITES) {
      const gs = z.h.sites.get(id);
      if (gs && Math.abs(p.y - gs.pos.y) < 14 && Math.hypot(gs.pos.x - p.x, gs.pos.z - p.z) < 18) return;
    }
    const a = Math.atan2(p.z + 10, p.x);
    const wx = Math.sin(a) * 30;
    const wz = -Math.cos(a) * 30;
    // rain: thin bright streaks driven round the wall, never a flash in the face
    for (let i = 0; i < 4; i++) {
      ctx.fx.rain(p.x + (Math.random() - 0.5) * 24 - wx * 0.2, p.y + (Math.random() - 0.2) * 14, p.z + (Math.random() - 0.5) * 24 - wz * 0.2, wx, -17, wz);
    }
    // torn cloud whipping past, dusk-coloured, well off the lens
    tear -= dt;
    if (tear <= 0) {
      tear = 0.14;
      const side = Math.random() < 0.5 ? -1 : 1;
      const off = 7 + Math.random() * 9;
      ctx.fx.scud(p.x - wx * 0.5 + Math.cos(a) * off * side, p.y + (Math.random() - 0.4) * 10, p.z - wz * 0.5 + Math.sin(a) * off * side, wx * 0.8, -1.5, wz * 0.8, SCUD);
    }
    // now and then the sky cracks: one sheet of light, off to the side
    if (Math.random() < dt * 0.5) {
      _p.set(p.x - Math.cos(a) * 14 + (Math.random() - 0.5) * 12, p.y + 3 + Math.random() * 8, p.z - Math.sin(a) * 14 + (Math.random() - 0.5) * 12);
      ctx.fx.ring(_p, 0.5, 8, 0.2, [1.0, 1.7, 2.2], 0.35);
    }
  });
}
