/**
 * The grapple out in the zone. Finishing the Grapple Course earns it (flag `grapple_call`; an older save's
 * `course_grapple` counts): from then on the hook rings in data/hooks.ts show across the zone and the
 * grapple fires anywhere outdoors, on foot.
 *
 *  - Hooks: the ring in range nearest the middle of the view lights; Grapple (the phone's context seat, or
 *    the wheel when the seat shows something else; Y on a desktop) fires the course's own line at it and
 *    swings the hero from it (grapple.ts). Jump lets go.
 *  - Fights: the same button hooks a robot in view, the target first. A light one is dragged to the hero
 *    and stunned for a moment; a heavy one, an elite or a boss does not move, and the line draws the hero
 *    in to it instead (a heavy common is also staggered). The pull has a cooldown (PULL.cd).
 *  - Never mounted, never indoors (the Training Vault, the Titan's arena). A swing from a zone hook is held
 *    to the place it started: the same band, the same side of the Blast Wall (`region`).
 */
import * as THREE from 'three';
import { keyFor } from '../../../cuts/game.ts';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, clamp01, damp } from '../../core/util.ts';
import type { Game } from '../../../cuts/types.ts';
import type { ActionSlot } from '../../../cuts/types.ts';
import type { Mob } from '../../../cuts/types.ts';
import { HOOKS } from '../../data/hooks.ts';
import { BLAST_WALL, PADS, PAL, bandAt } from '../layout.ts';
import { B, Rope, hdr } from './kitB.ts';

/** Hooks: reach from the eyes (m), the nearest a ring counts, and how far above the eyes it must be. */
const HOOK = { range: 30, min: 3.5, above: 2 };
/** The fight pull: reach (m), cooldown (s), and where a light robot ends up (m in front of the hero). */
const PULL = { min: 4, max: 22, cd: 8, land: 2.4 };
/** How far off the middle of the view (in heights of the view) a ring or a robot still counts as aimed at. */
const AIM = { cone: 0.85, sticky: 0.08 };
/** Rings are drawn within this many metres; beyond they are too small to read. */
const DRAW = 170;
/** The Grapple Course has its own rings (lit within reach of its towers): zone hooks stand down in its yard. */
const COURSE = { x: (PADS.grapple.x0 + PADS.grapple.x1) / 2, z: (PADS.grapple.z0 + PADS.grapple.z1) / 2, r: 48 };

/** Which side of things a point is on: the west (town and courses), a band of the east, or the wall between. */
const region = (x: number, z: number) => (x < BLAST_WALL.x0 ? 0 : bandAt(x, z)?.id ?? -1);

const _v = new THREE.Vector3(), _e = new THREE.Vector3(), _d = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _c = new THREE.Color(), _mc = new THREE.Vector3();
const _eu = new THREE.Euler();

type Hot = { kind: 'hook'; i: number } | { kind: 'mob'; m: Mob } | null;

export function start(game: Game) {
  const g = game, st = g.state;
  const earned = () => !!st.flag('grapple_call') || !!st.flag('course_grapple');
  const pts = HOOKS.map((h) => new THREE.Vector3(h.x, h.y, h.z));
  const homes = HOOKS.map((h) => region(h.x, h.z));
  // for tools: the rings as placed, and whether one is lit now
  g.hooks.grappleHooks = () => HOOKS;
  g.hooks.grappleHot = () => (hot ? (hot.kind === 'hook' ? 'hook:' + hot.i : 'mob:' + hot.m.name) : null);

  // finishing the course earns the grapple for the whole zone, and says so
  st.events.on('course', (e: { id: string }) => {
    if (e.id !== 'grapple' || st.flag('grapple_call')) return;
    st.setFlag('grapple_call'); st.save();
    g.hud.toast('Grapple earned', 'good', () => g.hud.touchUi ? 'Face a lit ring and tap Grapple' : `Face a lit ring and press ${keyFor('grapple')}`, 'grapple');
  });

  // ---- the rings: the course's ring and its bead, one instanced mesh ----
  const ring = new THREE.TorusGeometry(0.62, 0.09, 8, 24), bead = new THREE.SphereGeometry(0.16, 8, 6);
  const geo = mergeGeometries([ring, bead]); ring.dispose(); bead.dispose();
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff }), Math.max(1, pts.length));
  mesh.name = 'grapple hook rings'; mesh.frustumCulled = false; mesh.count = 0;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  g.scene.add(mesh);
  const IDLE = hdr(PAL.cyan, 1.8), HOT = hdr(PAL.amber, 4);
  const glow = pts.map(() => 0);

  // ---- the fight pull's line (a swing and a reel use the course's own line) ----
  const line = new Rope(g.scene, PAL.cyan, 0.028, 3.2);
  let lineT = 0, lineMob: Mob | null = null;
  const hand = new THREE.Vector3();

  let hot: Hot = null, cd = 0;
  /** the swing's guard: on from a fire until the hero is back on their feet, holding them to `home` */
  let guarding = false, home = 0, guardHook = -1, guardT = 0;

  /** How far the point is off the middle of the view, or -1 when it is not in the picture. */
  const offAim = (p: THREE.Vector3) => {
    _v.copy(p).project(g.camera);
    if (_v.z > 1 || Math.abs(_v.x) > 0.92 || Math.abs(_v.y) > 0.92) return -1;
    return Math.hypot(_v.x * g.camera.aspect, _v.y);
  };
  /** Nothing solid between the eyes and the point (short of it by `short` m). */
  const clear = (eye: THREE.Vector3, p: THREE.Vector3, short: number) => {
    _d.copy(p).sub(eye);
    const d = _d.length();
    if (d - short <= 0.1) return true;
    return !g.physics.raycast(eye, _d.divideScalar(d), d - short);
  };
  const heavy = (m: Mob) => m.isBoss || m.cls === 'elite' || m.height >= 2.8 || m.radius >= 1.1;
  const inCourse = () => Math.hypot(g.player.pos.x - COURSE.x, g.player.pos.z - COURSE.z) < COURSE.r;
  const usable = () => {
    const p = g.player;
    return earned() && !g.interior && !g.travelling && !p.dead && p.controllable && !g.panels?.isOpen
      && (!p.mode || !!B.grapple?.onLine()) && (B.mounts?.state() ?? 'none') === 'none';
  };

  /** Pick what Grapple would fire at now: the ring or the robot nearest the middle of the view. */
  const pick = (): Hot => {
    const p = g.player;
    if (!usable() || inCourse()) return null;
    const eye = _e.set(p.pos.x, p.pos.y + 1.6, p.pos.z);
    let best: Hot = null, bs = AIM.cone;
    // rings: in reach, above the eyes, in the picture, in sight; the one lit last frame holds a little
    const order: Array<[number, number]> = [];
    for (let i = 0; i < pts.length; i++) {
      const h = pts[i], d = h.distanceTo(eye);
      if (d < HOOK.min || d > HOOK.range || h.y - eye.y < HOOK.above) continue;
      // not the ring the hero is swinging from
      if (i === guardHook && B.grapple?.onLine()) continue;
      // a ring that would swing the hero out of the place they stand is not offered (the swing's guard would stop it anyway)
      if (homes[i] !== region(p.pos.x, p.pos.z)) continue;
      const a = offAim(h);
      if (a < 0) continue;
      order.push([a + d * 0.004 - (hot?.kind === 'hook' && hot.i === i ? AIM.sticky : 0), i]);
    }
    order.sort((a, b) => a[0] - b[0]);
    for (const [s, i] of order.slice(0, 3)) if (s < bs && clear(eye, pts[i], 0.8)) { best = { kind: 'hook', i }; bs = s; break; }
    // robots: only while the pull is ready; the target first, then the one nearest the middle of the view
    if (cd <= 0) {
      const fight = g.mobs.inCombat > 0, t = g.combat.target as Mob | null;
      for (const m of g.mobs.list) {
        if (!m.alive || !m.targetable || !m.rig?.root.visible || m.state === 'spawn') continue;
        const d = Math.hypot(m.pos.x - p.pos.x, m.pos.z - p.pos.z);
        if (d < PULL.min + m.radius || d > PULL.max || Math.abs(m.pos.y - p.pos.y) > 8) continue;
        const a = offAim(m.center(_mc));
        if (a < 0) continue;
        const s = (m === t ? 0 : a) - (fight ? 0.15 : 0) - (hot?.kind === 'mob' && hot.m === m ? AIM.sticky : 0);
        if (s < bs && clear(eye, _mc, m.radius + 0.3)) { best = { kind: 'mob', m }; bs = s; }
      }
    }
    return best;
  };

  const fire = (h: Hot) => {
    const p = g.player;
    if (!h || !B.grapple) return;
    if (h.kind === 'hook') {
      if (!B.grapple.swing(pts[h.i])) return;
      glow[h.i] = 1;
      guarding = true; home = homes[h.i]; guardHook = h.i; guardT = 0;
      return;
    }
    const m = h.m;
    cd = PULL.cd;
    if (heavy(m)) {
      // it does not move: the line draws the hero in to it (a heavy common is staggered as it lands)
      if (!B.grapple.reelTo(() => (m.alive ? m.center(_mc) : null), m.radius + 1.4)) { cd = 0; return; }
      g.combat.strikeTarget(m, 0.2, { source: 'skill', knock: 0, poise: 1.5, stun: m.isBoss || m.cls === 'elite' ? undefined : 0.6 });
      guarding = true; home = region(p.pos.x, p.pos.z); guardHook = -1; guardT = 0;
      return;
    }
    // a light one comes to the hero: a pull as a knockback toward the hero, and a moment's stun so it lands before it swings
    const dx = m.pos.x - p.pos.x, dz = m.pos.z - p.pos.z, d = Math.hypot(dx, dz);
    const travel = Math.max(0, d - m.radius - PULL.land);
    g.combat.strikeTarget(m, 0.25, { source: 'skill', knock: -travel * 6, stun: 1.1, poise: 1 });
    g.sfx('grapple_fire'); g.haptic(10);
    lineMob = m; lineT = 0.5;
    p.yaw = Math.atan2(dx, dz);
    setTimeout(() => { if (m.alive) g.sfx('grapple_hit', { pos: m.pos }); }, 140);
  };

  // what the HUD shows (combat.actionBar asks each frame): hidden until it can be used, lit while something is in its sights
  g.hooks.grappleSlot = (): ActionSlot | null => {
    if (!usable()) return null;
    if (hot) return { id: 'grapple', icon: 'grapple', label: hot.kind === 'mob' ? 'Grapple: pull' : 'Grapple', state: 'ready' };
    if (cd > 0 && g.mobs.inCombat > 0) return { id: 'grapple', icon: 'grapple', label: 'Grapple', state: 'cooldown', cd: clamp01(cd / PULL.cd), cdSec: cd };
    return { id: 'grapple', icon: 'grapple', label: 'Grapple', state: 'cooldown', cd: 0 };
  };
  // the lit ring or robot carries the reticle, as the course's rings do
  g.plateFns.push(() => {
    if (!hot) return;
    if (hot.kind === 'hook') g.hud.setReticle(pts[hot.i], 3.2);
    else { hot.m.center(_mc); g.hud.setReticle(_mc, clamp(hot.m.radius * 1.4, 0.7, 4)); }
  });

  g.addSystem({
    update: (dt: number) => {
      const p = g.player, t = g.time, inp = g.input;
      cd = Math.max(0, cd - dt);
      hot = pick();
      // Leave the same button for the training rings, including before unlock.
      if (!inCourse() && inp.consume('grapple')) {
        if (hot) fire(hot);
        else if (!earned()) g.hud.toast('No grapple yet', 'warn', 'Finish the Grapple Course west of the range to earn it', 'grapple');
        else if (usable()) { g.sfx('ui_deny', { vol: 0.5 }); if (cd > 0 && g.mobs.inCombat > 0) g.hud.toast(`Grapple ready in ${Math.ceil(cd)} s`, 'info'); }
      }
      // the pull's line, from the hand to the robot as it comes
      if (lineT > 0 && lineMob) {
        lineT -= dt;
        hand.set(p.pos.x + Math.sin(p.yaw) * 0.3, p.pos.y + 1.5, p.pos.z + Math.cos(p.yaw) * 0.3);
        const k = clamp01((0.5 - lineT) / 0.14);
        line.set(hand, _v.copy(hand).lerp(lineMob.center(_mc), k));
        if (lineT <= 0 || !lineMob.alive) { line.hide(); lineMob = null; }
      }
      // a swing from a zone hook stays where it started: past the band's edge or the wall the line lets go and the
      // hero is turned back toward the ring; the guard stands down once the hero is back on their feet
      if (guarding) {
        guardT += dt;
        if (!B.grapple?.onLine() && p.grounded && guardT > 0.3) guarding = false;
        else if (region(p.pos.x, p.pos.z) !== home) {
          if (B.grapple?.onLine()) p.setMode(null);
          const to = guardHook >= 0 ? pts[guardHook] : null;
          if (to) { const dx = to.x - p.pos.x, dz = to.z - p.pos.z, l = Math.hypot(dx, dz) || 1; p.vel.x = (dx / l) * 5; p.vel.z = (dz / l) * 5; }
          else { p.vel.x = 0; p.vel.z = 0; }
        }
      }
      // the rings: shown once the grapple is earned, outdoors, within reach of the eye
      const show = earned() && !g.interior;
      let n = 0;
      if (show) for (let i = 0; i < pts.length; i++) {
        const h = pts[i];
        if (Math.abs(h.x - p.pos.x) > DRAW || Math.abs(h.z - p.pos.z) > DRAW) continue;
        const lit = hot?.kind === 'hook' && hot.i === i;
        glow[i] = damp(glow[i], lit ? 1 : 0, 10, dt);
        const k = glow[i];
        _eu.set(Math.sin(t * 0.7 + i) * 0.25, t * 0.9 + i, 0);
        _m.compose(h, _q.setFromEuler(_eu), _s.setScalar(1 + k * (0.35 + 0.08 * Math.sin(t * 9))));
        mesh.setMatrixAt(n, _m);
        mesh.setColorAt(n, _c.copy(IDLE).lerp(HOT, k));
        n++;
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
  });
}
