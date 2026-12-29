import * as THREE from 'three';
import type { FX } from '../fx.ts';
import { RB, SP } from './atlas.ts';

/**
 * States that are held, not played: what a robot's tell looks like for as long as it lasts. Each
 * function draws its state for one frame (call it every frame the state holds), as ribbons and sprites
 * in the kit's own batches, so a five-elite fight adds no draw call (systems/warn.ts `bodyTells`).
 *
 * The language (docs/COMBAT.md, "Elites and bosses"):
 *
 *   a reticle closing on the hero, a line growing fat   it is aiming at you; when the brackets meet, it fires
 *   a gold arc over a head, running down                it is open: strike before the arc is gone
 *   red on the floor                                    leave (gfx/vfx/ground.ts; robots' alone)
 *
 * Shape and motion carry each one; colour only agrees with them. Nothing here beats when `fx.strobe` is 0
 * (Settings, Flashes at zero) or spins when `fx.calm` is set (reduced motion): a tell is then the same
 * shapes, held.
 */
export const TELL = {
  /** open to a blow: Broken's own gold */
  OPEN: 0xffd27a,
  /** an aim held on the hero */
  AIM: 0xff5a3c,
};

const _c = new THREE.Color(), _d = new THREE.Vector3(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
const TAU = Math.PI * 2;
type P3 = { x: number; y: number; z: number };

/** 0..1, a beat that quickens from `f0` to `f1` hertz as k runs out; held at 1 when flashes are off */
function beat(fx: FX, k: number, f0: number, f1: number, depth = 0.5) {
  const f = f0 + (f1 - f0) * k, s = 0.5 + 0.5 * Math.sin(fx.time * f * TAU);
  return 1 - depth * fx.strobe * (1 - s);
}

/** Electricity seeks a path across the shell. Wrap short forked arcs round
 * the visible face, with persistent endpoints between discharges. */
export function liveCurrent(fx: FX, p: P3, r: number, height: number, left: number) {
  const cam = fx.cam, dx = cam.x-p.x, dz = cam.z-p.z;
  if (dx*dx+dz*dz > 52*52) return;
  const rb = fx.ribbons, time = fx.calm || !fx.strobe ? 0 : fx.time;
  const current = Math.floor(time*8), side = Math.atan2(dx,dz);
  const w = Math.max(.075, Math.min(.17,fx.thick(p,4)));
  for (let branch=0; branch<2; branch++) {
    rb.imBegin();
    const phase = current * 5.41 + p.x*.37 + branch*2.1;
    for (let i=0;i<=10;i++) {
      const u=i*.1, edge = Math.sin(Math.PI*u);
      const a = side + (branch ? 1 : -1)*(.08+u*1.32+.13*Math.sin(i*1.7+phase));
      const amp = Math.min(1, left*4)*edge*(.88+.11*Math.sin(phase+u*4));
      const rad = r*(1.18 + .12*Math.cos(i*2.41+phase));
      const y = p.y + height*(.49 + .22*u + .13*Math.sin(i*2.55+phase)+.13*Math.sin(phase*.71));
      const x = p.x + rad*Math.sin(a), z=p.z+rad*Math.cos(a);
      rb.imPoint(x,y-w,z,x,y+w,z,u+phase*.13,.25,1.65,2.42,amp,RB.ARC,0,.72,1);
    }
  }
}

/** A straight ribbon from a to b that faces the lens: `w` is its half-width in metres. */
function strip(fx: FX, a: P3, b: P3, w: number, col: THREE.Color, g: number, alpha: number, row: number, core: number, add: number, u0 = 0, u1 = 1) {
  const c = fx.cam, rb = fx.ribbons;
  _d.set(b.x - a.x, b.y - a.y, b.z - a.z);
  _s.set((a.x + b.x) / 2 - c.x, (a.y + b.y) / 2 - c.y, (a.z + b.z) / 2 - c.z);
  _s.crossVectors(_d, _s);
  if (_s.lengthSq() < 1e-8) _s.set(0, 1, 0);
  _s.normalize().multiplyScalar(w);
  rb.imBegin();
  rb.imPoint(a.x - _s.x, a.y - _s.y, a.z - _s.z, a.x + _s.x, a.y + _s.y, a.z + _s.z, u0, col.r * g, col.g * g, col.b * g, alpha, row, 0, core, add);
  rb.imPoint(b.x - _s.x, b.y - _s.y, b.z - _s.z, b.x + _s.x, b.y + _s.y, b.z + _s.z, u1, col.r * g, col.g * g, col.b * g, alpha, row, 0, core, add);
}

/**
 * The reticle a robot's aim puts on the hero: four brackets that close and turn as `k` runs 0..1, and
 * beat harder at the end. The same mark for every aimed attack (laser, tether, dive), so "the brackets
 * are closing on me" is learned once.
 */
export function reticle(fx: FX, p: P3, color: number, k: number, size = 1) {
  const hot = k > 0.78, s = (2.5 - 1.6 * k) * size, b = beat(fx, k, 2, 9, hot ? 0.6 : 0.3);
  // At a wall, or in a narrow portrait shot, a world-sized reticle could
  // engulf both fighters. Preserve the closing motion in screen space.
  const extent = Math.max(fx.thick(p, 30), Math.min(s, fx.thick(p, 128 - 66 * k)));
  fx.spot(p, { size: extent, color: hot ? 0xffffff : color, glow: (1.6 + 1.4 * k) * b, sprite: SP.RETICLE, rot: fx.calm ? 0 : (1 - k) * 1.2, core: hot ? 1 : 0.6 });
  if (hot) fx.spot(p, { size: extent * .36, color, glow: 3 * b, sprite: SP.DOT, core: 1 });
}

/**
 * A lock being taken (the wind-up of a held laser): a line from the emitter to the hero that starts as a
 * thread and fattens, with a charge gathering at the emitter and the reticle closing on the hero.
 * k: 0..1 through the wind-up.
 */
export function aimLine(fx: FX, a: P3, b: P3, color: number, k: number, width: number) {
  _c.setHex(color);
  const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  if (len < 0.3) return;
  _p.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  const hot = k > 0.78, bt = beat(fx, k, 2, 9, hot ? 0.55 : 0.25);
  // never thinner than three pixels, however far off it is taken from
  const w = Math.max(fx.thick(_p, 1.5 + 4.5 * k), width * (0.12 + 0.5 * k * k));
  const u0 = -fx.time * (1.5 + 3 * k), u1 = u0 + len / Math.max(w * 14, 0.8);
  strip(fx, a, b, w * 2.2, _c, (0.7 + 0.9 * k) * bt, 1, RB.BEAM, 0.3, 1, u0, u1);
  if (k > 0.35) strip(fx, a, b, w * 0.7, _c.setRGB(1, 1, 1), (0.5 + 1.2 * k) * bt, 1, RB.BEAM, 1, 1, u0, u1);
  // the charge at the emitter: a star that swells, and light drawn in to it
  const cs = Math.max(fx.thick(a, 10 + 22 * k), 0.3 + 0.9 * k);
  fx.spot(a, { size: cs * 1.9, color, glow: 1.2 + 0.8 * k, sprite: SP.GLOW });
  fx.spot(a, { size: cs * (0.9 + 0.12 * Math.sin(fx.time * 31)), color, glow: (2.4 + 2 * k) * bt, sprite: SP.SPARKLE, rot: fx.calm ? 0.4 : fx.time * 2.5, core: 1 });
  if (!fx.calm && Math.random() < 0.3 + 0.5 * k) fx.emit(a, { count: 1, ringR: 0.5 + 0.6 * k, speed: [-5, -3], up: (Math.random() - 0.5) * 2, life: [0.14, 0.2], size: [0.05, 0.09], color, color2: 0xffffff, glow: 3.5, sprite: SP.STREAK, stretch: 0.12, core: 1 });
  reticle(fx, b, color, k);
}

/**
 * A laser held from a to b: a beam with a soft edge, a body and a white core, never thinner on screen than
 * a finger's line; a lens star at the emitter; a hot spot and a ring where it lands. `stopped`: it has
 * met something solid short of its mark, and spits there.
 */
export function laserBeam(fx: FX, a: P3, b: P3, color: number, width: number, stopped: boolean) {
  const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  if (len < 0.2) return;
  _p.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  const flick = 0.92 + 0.08 * Math.sin(fx.time * 47) * fx.strobe;
  const w = Math.max(width * 0.55, fx.thick(_p, 7));
  const u0 = -fx.time * 3.2, u1 = u0 + len / Math.max(w * 8, 0.6);
  _c.setHex(color);
  // the soft edge, the body, the core
  strip(fx, a, b, w * 3.2 * flick, _c, 0.85, 1, RB.BEAM, 0.1, 1, u0, u1);
  strip(fx, a, b, w * 1.6, _c, 1.5, 1, RB.BEAM, 0.5, 1, u0 * 1.7, u1 * 1.7);
  strip(fx, a, b, w * 0.6, _c.setRGB(1, 1, 1), 1.7, 1, RB.BEAM, 1, 1, u0, u1);
  const es = Math.max(fx.thick(a, 26), width * 2.6);
  fx.spot(a, { size: es * 1.5, color, glow: 1.6, sprite: SP.GLOW });
  fx.spot(a, { size: es, color, glow: 2.8, sprite: SP.SPARKLE, rot: fx.calm ? 0.4 : fx.time * 2, core: 1 });
  const hs = Math.max(fx.thick(b, 22), width * 2.2);
  fx.spot(b, { size: hs * 1.6, color, glow: 1.5, sprite: SP.GLOW });
  fx.spot(b, { size: hs * (0.8 + 0.2 * flick), color: 0xffffff, glow: 2.6, sprite: SP.DOT, core: 1 });
  if (!stopped) fx.spot(b, { size: Math.max(hs * 2.1, fx.thick(b, 34)), color, glow: 2.4, sprite: SP.RETICLE, rot: Math.PI / 4, core: 0.8 });
  if (Math.random() < (stopped ? 0.9 : 0.4)) fx.emit(b, { count: stopped ? 2 : 1, speed: [1.5, 5], up: 1.5, life: [0.12, 0.3], size: [0.04, 0.08], color, color2: 0xfff2d0, glow: 4.5, gravity: 9, sprite: SP.STREAK, stretch: 0.07 });
  if (stopped && Math.random() < 0.25) fx.emit(b, { additive: false, count: 1, speed: [0.2, 0.6], up: 0.8, life: [0.4, 0.7], size: [0.14, 0.22], grow: 2.2, color: 0x8a8580, alpha: 0.4, sprite: SP.PUFF, spin: 2 });
}

/** The Warden's rotating optic projects a continuous ray across the chamber.
 * Its footprint is marked on the floor, including when seen from behind. */
export function wardenSweep(fx: FX, lens: P3, end: P3, color: number) {
  const length = Math.hypot(end.x - lens.x, end.y - lens.y, end.z - lens.z);
  if (length < .12) return;
  _c.setHex(color);
  strip(fx, lens, end, .19, _c, .68, .75, RB.BEAM, .15, 1, 0, length / 2);
  strip(fx, lens, end, .047, _c.setRGB(1, .91, .72), 1.35, .95, RB.BEAM, .85, 1, 0, length / 2);
  fx.spot(lens, { size: .38, color, glow: 1.2, sprite: SP.GLOW });
}

/** A draining brass gauge above an exposed chassis. Short breaks in the
 * scale distinguish a stun. The dark backing preserves contrast in daylight. */
export function openHalo(fx: FX, top: P3, r: number, frac: number, daze = false, color = TELL.OPEN) {
  const rb = fx.ribbons, right = fx.camR, up = fx.camU;
  const pixel = fx.thick(top,1);
  const radius = Math.max(pixel*10, Math.min(pixel*15, .24+r*.13));
  const cy = top.y+radius+.12;
  const left = Math.PI*1.24, sweep = Math.PI*1.48;
  frac = Math.max(0,Math.min(1,frac));
  const intensity = frac<.28 ? beat(fx,1-frac/.28,2,3,.18) : 1;
  _c.setHex(color);
  const stroke = (from: number, to: number, filled: boolean) => {
    if (to<=from) return;
    const halfWidth = pixel*(filled ? 1.15 : 2.25);
    const count = Math.max(1,Math.ceil((to-from)*28));
    rb.imBegin();
    for (let i=0; i<=count; i++) {
      const t = from+(to-from)*i/count, a = left-t*sweep;
      const ca = Math.cos(a), sa = Math.sin(a);
      const x = right.x*ca+up.x*sa, y = right.y*ca+up.y*sa, z = right.z*ca+up.z*sa;
      const inside = radius-halfWidth, outside = radius+halfWidth;
      rb.imPoint(top.x+x*inside,cy+y*inside,top.z+z*inside,top.x+x*outside,cy+y*outside,top.z+z*outside,
        t*4,filled ? _c.r*intensity : .045,filled ? _c.g*intensity : .036,filled ? _c.b*intensity : .022,
        filled ? 1 : .86,RB.GAUGE,0,0,filled ? .16 : 0);
    }
  };
  const divisions = daze ? 3 : 1;
  for (let i=0;i<divisions;i++) {
    const from = i/divisions, to = (i+1)/divisions-(i+1<divisions ? .05 : 0);
    stroke(from,to,false);
    stroke(from,Math.min(to,frac),true);
  }
}

/** A standing column (steam off a vent, light on a lamp): from the ground up `h` metres, `w` wide, for this frame. */
export function column(fx: FX, pos: P3, h: number, w: number, color: number, glow: number, alpha: number, row: number = RB.BEAM, add = 1) {
  const rb = fx.ribbons, c = fx.cam;
  let sx = pos.z - c.z, sz = -(pos.x - c.x); const sl = Math.hypot(sx, sz) || 1;
  sx /= sl; sz /= sl;
  _c.setHex(color);
  _p.set(pos.x, pos.y + h * 0.5, pos.z);
  const ww = Math.max(w * 0.5, fx.thick(_p, 3)), u0 = -fx.time * (row === RB.SMOKE ? 0.35 : 0.9);
  rb.imBegin();
  for (let i = 0; i < 6; i++) {
    const k = i / 5, a = Math.pow(1 - k, row === RB.SMOKE ? 0.7 : 1.2) * Math.min(1, k * 6 + 0.35), yy = pos.y + h * k, wk = ww * (row === RB.SMOKE ? 0.55 + 0.9 * k : 1);
    rb.imPoint(pos.x - sx * wk, yy, pos.z - sz * wk, pos.x + sx * wk, yy, pos.z + sz * wk, u0 + k * h / Math.max(w * 2.2, 1.2), _c.r * glow * a, _c.g * glow * a, _c.b * glow * a, alpha * a, row, 0, row === RB.SMOKE ? 0 : 0.5, add);
  }
}

/**
 * A dive or a leap about to land: a thin line from the robot down to where it will come down, and brackets on the
 * floor there that close and turn as `k` runs 0..1. `r` is the radius it will hit.
 */
export function diveLine(fx: FX, a: P3, land: P3, r: number, color: number, k: number) {
  _c.setHex(color);
  _p.set((a.x + land.x) / 2, (a.y + land.y) / 2, (a.z + land.z) / 2);
  const len = Math.hypot(land.x - a.x, land.y - a.y, land.z - a.z), hot = k > 0.78, bt = beat(fx, k, 2, 9, hot ? 0.5 : 0.2);
  if (len > 0.6) {
    const w = Math.max(fx.thick(_p, 1.4 + 2.6 * k), 0.03 + 0.05 * k), u0 = -fx.time * (2 + 3 * k);
    strip(fx, a, land, w * 2, _c, (0.6 + 0.9 * k) * bt, 1, RB.BEAM, 0.3 + 0.6 * k, 1, u0, u0 + len / Math.max(w * 12, 0.7));
  }
  const s = Math.max(r * (2.9 - 1.1 * k), fx.thick(land, 40));
  fx.spot(land, { size: s, color: hot ? 0xffffff : color, glow: (1.8 + 1.4 * k) * bt, sprite: SP.RETICLE, flat: true, rot: fx.calm ? 0 : (1 - k) * 1.4, core: hot ? 1 : 0.5 });
  fx.spot({ x: land.x, y: land.y + 0.05, z: land.z }, { size: Math.max(0.5, r * 0.5 * (0.4 + k)), color, glow: 1.5 + k, sprite: SP.GLOW, flat: true });
}
