/**
 * Hoverboard Park: kickers and landers, a halfpipe, a bowl, a fun box and five grind rails on a
 * concrete slab. Grab a board from the rack; the session console runs a 60 s score attack
 * (course id `hover`, best score in state.d.pbs.hover_score). Finishing a session earns the board
 * (flag `board_call`): from then on it can be called from the HUD anywhere outdoors.
 */
import * as THREE from 'three';
import { keyFor } from '../../../cuts/game.ts';
import { ASHLAR, BRASS, CHALK, IRON, OAK, OXIDE, VERDIGRIS, millStack, stoneArch } from './millwork.ts';
import { kilnWorks, KILN_PASSAGE } from './park-kiln.ts';
import { boardShopMechanism, chargingRack, timingStand } from './park-boardshop.ts';
import { cartwayArch } from './park-gate.ts';
import { weighbridgeYard, startWeighbridge } from './park-weighhouse.ts';
import { bowlTransition, pouredTransition, returnWall } from './park-transitions.ts';
import { FLAGS, parkFloor } from './park-apron.ts';
import { jumpDeck, pipeAbutments } from './park-ramps.ts';
import { grindBar, parkLights } from './parkworks.ts';
import { Rng, fmtTime } from '../../core/util.ts';
import type { Game } from '../../../cuts/types.ts';
import { playDt } from '../../systems/playclock.ts';
import { awardCourse } from '../../systems/world.ts';
import type { Geo } from '../../gfx/geo.ts';
import { T } from '../../gfx/textures.ts';
import { PADS, PAL } from '../layout.ts';
import { barrel, bench, cloth, crate, fence, lampPost, pixelText } from '../props.ts';
import { B, PARK, PI, TAU, Tri, addPatch, arcRun, courseSign, featToWorld, gridPatch, hdr, hiddenCog, parkH, polarPatch, range, skirtPatch } from './kitB.ts';
import type { Feat, Patch } from './kitB.ts';

const HP = PADS.hover;
const tri = new Tri();
const SESSION = 60;
const DECK = 0x847e6b, WOOD = 0xa48361;

/**
 * The bowl's outer bank is the way up to its deck, and it is used: battens hold the boards down over each
 * frame, and every run-up has left its mark: a darker
 * track from the pads where riders climb, and pale scuffs where a deck touched.
 * Drawn only: nothing here is stood on or struck.
 */
function bankDressing(g: Geo, r2: number, r3: number, H: number) {
  const out = r3 - r2, L = Math.hypot(H, out), tilt = Math.atan2(H, out);
  const hash = (i: number, s: number) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };
  // lay a strip on the bank at angle a round the bowl: centred a fraction t down the slope, len along it
  const lay = (a: number, t: number, w: number, len: number, thick: number, o: { color: number; layer: number; uvScale?: number }, up = 0) => {
    const r = r2 + t * out, lift = thick * 0.5 + 0.006 + up;
    g.at(Math.sin(a) * (r + lift * Math.sin(tilt)), H * (1 - t) + lift * Math.cos(tilt), Math.cos(a) * (r + lift * Math.sin(tilt)), a, () =>
      g.box(w, thick, len, { ...o, rot: [tilt, 0, 0], col: false }));
  };
  const N = 22;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * PI * 2;
    lay(a, 0.5, 0.13, L - 0.06, 0.035, { color: 0x6a5740, layer: T.TIMBER, uvScale: 0.6 });
  }
  // the boards themselves, each its own length of timber running up the bank: no two weathered alike, a new
  // pale one here and there where one was replaced, and the gaps between them opening toward the foot
  const BOARD = [0x9c7c5c, 0xa48361, 0x8f7152, 0xab8a68, 0x977657, 0x886c50], WORN = [0xc9b08c, 0xbfa582, 0xd2ba97, 0xb89d7a], M = N * 9;
  for (let i = 0; i < M; i++) {
    if (i % 9 === 0) continue;                                               // a batten lies here
    const a = (i / M) * PI * 2, fresh = hash(i, 21) < 0.06, old = hash(i, 22) < 0.1;
    // (no board runs the whole bank: each is two or three lengths butted end to end, the joints staggered, and
    // the top length, which every rider crosses, is scuffed pale)
    const w = (r2 * PI * 2) / M - 0.012, base = fresh ? 0xc4a57c : old ? 0x77604a : BOARD[Math.floor(hash(i, 24) * BOARD.length)];
    const j1 = 0.13 + 0.09 * hash(i, 25), j2 = hash(i, 26) < 0.6 ? 0.45 + 0.3 * hash(i, 27) : 1;
    const piece = (t0: number, t1: number, color: number, k: number) =>
      lay(a, (t0 + t1) / 2, w, (t1 - t0) * (L - 0.05) - 0.014, 0.012, { color, layer: T.TIMBER, uvScale: 0.42 + 0.22 * hash(i, 28 + k) });
    piece(0, j1, WORN[Math.floor(hash(i, 29) * WORN.length)], 0);
    piece(j1, j2, base, 1);
    if (j2 < 1) piece(j2, 1, hash(i, 30) < 0.5 ? base : BOARD[Math.floor(hash(i, 31) * BOARD.length)], 2);
  }
  // the foot: the boards land on a ground plate bolted to the slab, and the slab is dark where boards have
  // scuffed off it and dirt has gathered against the timber. Without it the bank is a screen stood on the floor.
  const F = 66;
  for (let i = 0; i < F; i++) {
    const a = ((i + 0.5) / F) * PI * 2, seg = (r3 * PI * 2) / F;
    g.at(Math.sin(a) * (r3 + 0.04), 0, Math.cos(a) * (r3 + 0.04), a, () => {
      g.box(seg + 0.02, 0.15, 0.2, { at: [0, 0.075, 0], color: [0x5f4c38, 0x675340, 0x574532][i % 3], layer: T.TIMBER, uvScale: 0.5, col: false });
      if (i % 3 === 0) g.cyl(0.035, 0.035, 0.03, 6, { at: [seg * 0.3, 0.16, 0.02], color: 0x55585c, layer: T.METAL, col: false });
      const wd = 0.22 + 0.3 * hash(i, 41);
      g.box(seg + 0.02, 0.006, wd, { at: [0, 0.004, 0.14 + wd / 2], color: [0x8a877f, 0x928f86, 0x827f78][i % 3], layer: T.FLAT, col: false });
    });
  }
  // a steel coping over the board ends at the deck's edge, bright where every board has crossed it
  g.torus(r2 + 0.02, 0.055, 6, 66, { at: [0, H + 0.015, 0], rot: [PI / 2, 0, 0], color: 0xa4a7a6, layer: T.METAL });
  for (let i = 0; i < 70; i++) {
    const bay = Math.floor(hash(i, 31) * N), fav = (bay + 0.3 + 0.4 * hash(bay, 7)) / N * PI * 2;
    lay(fav + (hash(i, 32) - 0.5) * 0.09, 0.03 + 0.1 * hash(i, 33), 0.05 + 0.1 * hash(i, 34), L * (0.04 + 0.08 * hash(i, 35)), 0.004,
      { color: [0xcbb592, 0xc2ab88, 0xd3bf9d][i % 3], layer: T.TIMBER, uvScale: 0.5 }, 0.013);
  }
  // run-ups: most bays have one line the riders favour, scorched dark, with pale touches beside it
  for (let i = 0; i < 260; i++) {
    const bay = Math.floor(hash(i, 1) * N), fav = (bay + 0.3 + 0.4 * hash(bay, 7)) / N * PI * 2;
    const a = fav + (hash(i, 2) - 0.5) * (hash(i, 3) < 0.7 ? 0.05 : 0.24);
    const pale = hash(i, 4) < 0.38, len = L * (pale ? 0.12 + 0.2 * hash(i, 5) : 0.3 + 0.5 * hash(i, 5));
    const t = pale ? 0.12 + 0.76 * hash(i, 6) : Math.min(0.9 - len / L / 2, 0.3 + 0.5 * hash(i, 6));
    lay(a, Math.max(len / L / 2 + 0.07, t), pale ? 0.03 + 0.04 * hash(i, 8) : 0.05 + 0.09 * hash(i, 8), len, 0.004,
      { color: pale ? [0xc6aa85, 0xbfa27c, 0xcdb18c][i % 3] : [0x6f573f, 0x775d44, 0x664f3a][i % 3], layer: T.TIMBER, uvScale: 0.5 }, 0.013);
  }
}
/** Transition node offsets from the flat (denser where it curves most). */
function arcNodes(R: number, n = 11): number[] {
  const o: number[] = [], th = (70 * PI) / 180;
  for (let i = 0; i <= n; i++) o.push(R * Math.sin((th * i) / n));
  return o;
}
/** Wall around a rectangular footprint following the top surface. */
function rectSkirt(xs: number[], zs: number[], f: (x: number, z: number) => number, sides: { x0?: boolean; x1?: boolean; z0?: boolean; z1?: boolean }): Patch {
  const out: Patch = { pos: [], idx: [] };
  const add = (line: Array<[number, number, number]>) => { const p = skirtPatch(line), b = out.pos.length / 3; out.pos.push(...p.pos); for (const i of p.idx) out.idx.push(b + i); };
  const x0 = xs[0], x1 = xs[xs.length - 1], z0 = zs[0], z1 = zs[zs.length - 1];
  if (sides.x0) add(zs.map((z) => [x0, f(x0, z), z] as [number, number, number]));
  if (sides.x1) add(zs.map((z) => [x1, f(x1, z), z] as [number, number, number]));
  if (sides.z0) add(xs.map((x) => [x, f(x, z0), z0] as [number, number, number]));
  if (sides.z1) add(xs.map((x) => [x, f(x, z1), z1] as [number, number, number]));
  return out;
}

function buildFeat(g: Geo, f: Feat) {
  const base = PARK.base, p = f.p;
  const contact = (patch: Patch) => tri.add(patch, f.cx, base, f.cz, f.yaw);
  const top = (patch: Patch, color: number, layer: number, uvScale = 0.3) => { addPatch(g, patch, { color, layer, uvScale }); contact(patch); };
  const side = (patch: Patch, color: number = PAL.slateDark, layer: number = T.PANEL) => { addPatch(g, patch, { color, layer, uvScale: 0.4, grad: 0.75 }); tri.add(patch, f.cx, base, f.cz, f.yaw); };
  g.at(f.cx, base, f.cz, f.yaw, () => {
    if (f.kind === 'kicker') {
      const xs = [-f.hx, f.hx], zs = range(-f.hz, f.hz, 10);
      top(gridPatch(xs, zs, f.f), WOOD, T.PLANKS, 0.5);
      side(rectSkirt(xs, zs, f.f, { x0: true, x1: true, z1: true }), 0x727263, T.TIMBER);
      jumpDeck(g,f);
    } else if (f.kind === 'lander') {
      const xs = [-f.hx, f.hx], zs = [...range(-f.hz, -f.hz + p.L * 0.12, 4), ...range(-f.hz + p.L * 0.3, f.hz, 9)];
      top(gridPatch(xs, zs, f.f), WOOD, T.PLANKS, 0.5);
      side(rectSkirt(xs, zs, f.f, { x0: true, x1: true, z0: true }), 0x737162, T.TIMBER);
      jumpDeck(g,f);
      g.box(p.W + 0.1, 0.06, 0.3, { at: [0, p.H + 0.01, -f.hz + p.L * 0.14], color: 0x9eaf9c, emit: 0.12 });
      for (let i = 0; i < 3; i++) { const z = -f.hz + p.L * (0.42 + i * 0.15); g.box(p.W * 0.5, 0.03, 0.22, { at: [0, f.f(0, z) + 0.035, z], rot: [Math.atan2(f.f(0, z - 0.3) - f.f(0, z + 0.3), 0.6), 0, 0], color: PAL.orange, emit: 0.35 }); }
    } else if (f.kind === 'funbox') {
      const zs = [...range(-f.hz, -f.hz + p.ramp, 7), ...range(f.hz - p.ramp, f.hz, 7)], xs = [-f.hx, f.hx];
      top(gridPatch(xs, zs, f.f), IRON, T.METAL, 0.32);
      // The deck plates follow the same curved profile as the collision mesh.
      // Their inset margins expose the frame along each joint.
      const ends = [-f.hz, -f.hz + p.ramp, 0, f.hz - p.ramp, f.hz];
      for (let j = 1; j < ends.length; j++) {
        const z0 = ends[j - 1] + .025, z1 = ends[j] - .025;
        const samples = [z0, ...zs.filter(z => z > z0 && z < z1), z1];
        for (const side of [-1, 1]) {
          const edges = side < 0 ? [-f.hx + .04, -.03] : [.03, f.hx - .04];
          addPatch(g, gridPatch(edges, samples, (x, z) => f.f(x, z) + .013), {
            color: j % 2 ? 0x92897d : 0x9b9286, layer: T.PLATE, uvScale: .86,
          });
        }
      }
      side(rectSkirt(xs, zs, f.f, { x0: true, x1: true }), PAL.orangeDeep, T.PANEL);
      for (const sx of [-1, 1]) g.box(0.14, 0.14, p.L - p.ramp * 2, { at: [sx * (f.hx - 0.05), p.H + 0.02, 0], color: PAL.steel, layer: T.METAL });
    } else if (f.kind === 'quarter') {
      const xs = [...arcNodes(p.R).map((d) => -f.hx + d), f.hx], zs = range(-f.hz, f.hz, 6);
      const nA = xs.length - 1;
      const curve = xs.slice(0, nA);
      contact(gridPatch(curve, zs, f.f));
      pouredTransition(g, f, curve);
      top(gridPatch(xs.slice(nA - 1), zs, f.f), DECK, T.PLATE, 0.4);
      side(rectSkirt(xs, zs, f.f, { x1: true, z0: true, z1: true }), 0x827e72, T.CONCRETE);
      g.cyl(0.075, 0.075, p.L, 8, { at: [-f.hx + p.run, p.H + 0.01, 0], rot: [PI / 2, 0, 0], color: 0xb49a75, layer: T.METAL });
      returnWall(g, f);
    } else if (f.kind === 'pipe') {
      const W1 = p.F, W2 = p.F + p.run, W3 = W2 + p.deck, W4 = f.hx, zs = range(-f.hz, f.hz, 14);
      const tr = arcNodes(p.R);
      const mid = [...tr.slice().reverse().map((d) => -W1 - d), ...range(-W1, W1, 4).slice(1, -1), ...tr.map((d) => W1 + d)];
      contact(gridPatch(mid, zs, f.f));
      pouredTransition(g, f, mid);
      for (const sx of [-1, 1]) {
        const dk = sx < 0 ? [-W3, -W2] : [W2, W3], bk = sx < 0 ? [-W4, -W3] : [W3, W4];
        top(gridPatch(dk, zs, f.f), DECK, T.PLATE, 0.4);
        top(gridPatch(bk, zs, f.f), WOOD, T.PLANKS, 0.5);
        // coping + a glowing lip line
        g.cyl(0.08, 0.08, p.L, 8, { at: [sx * W2, p.H + 0.01, 0], rot: [PI / 2, 0, 0], color: 0xb49a75, layer: T.METAL });
        g.box(0.07, 0.03, p.L, { at: [sx * (W2 + 0.35), p.H + 0.015, 0], color: 0xc5bba3, emit: 0.06 });
        g.box(0.3, 0.03, p.L, { at: [sx * (W3 - 0.1), p.H + 0.015, 0], color: PAL.yellow, layer: T.STRIPE, uvScale: 1.5 });
      }
      const all = [-W4, -W3, ...mid, W3, W4];
      side(rectSkirt(all, zs, f.f, { z0: true, z1: true }), 0x74776d, T.CONCRETE);
      pipeAbutments(g,f);
      // painted flat-bottom markings
      g.box(0.12, 0.02, p.L - 2, { at: [0, 0.02, 0], color: 0xada68b, emit: 0.06 });
      for (const sz of [-1, 1]) g.box(W1 * 2, 0.02, 0.3, { at: [0, 0.02, sz * (f.hz - 0.4)], color: 0xbb9161, layer: T.STRIPE, uv: 'fit' });
    } else if (f.kind === 'bowl') {
      const r0 = p.F, r1 = p.F + p.run, r2 = r1 + p.deck, r3 = p.Rout, seg = 44;
      const radii = [0, r0 * 0.5, r0, ...arcNodes(p.R).slice(1).map(d => r0 + d)];
      contact(polarPatch(radii, seg, f.f));
      bowlTransition(g, f, radii);
      top(polarPatch([r1, r2], seg, f.f), DECK, T.PLATE, 0.4);
      top(polarPatch([r2, r2 + (r3 - r2) * 0.5, r3], seg, f.f), WOOD, T.PLANKS, 0.5);
      bankDressing(g, r2, r3, p.H);
      g.torus(r1, 0.08, 6, 44, { at: [0, p.H + 0.01, 0], rot: [PI / 2, 0, 0], color: BRASS, layer: T.METAL });
      g.torus(r1 + 0.4, 0.03, 4, 44, { at: [0, p.H + 0.02, 0], rot: [PI / 2, 0, 0], color: CHALK, layer:T.ROCK });
      g.torus(r0 * 0.6, 0.05, 5, 28, { at: [0, 0.03, 0], rot: [PI / 2, 0, 0], color: BRASS, layer:T.METAL });
      g.cyl(r0 * 0.3, r0 * 0.3, 0.03, 16, { at: [0, 0.02, 0], color: IRON, layer:T.METAL });
      for(let i=-3;i<=3;i++) {
        const z=i*r0*0.064, len=2*Math.sqrt((r0*0.28)**2-z*z);
        g.box(len,0.024,0.04,{at:[0,0.04,z],color:BRASS,layer:T.METAL,col:'none'});
      }
    }
  });
}

export function build(game: Game) {
  const { chunks } = game, base = PARK.base, r = new Rng(5512);
  PARK.ground = (x, z) => game.terrain.h(x, z);
  const mx = (HP.x0 + HP.x1) / 2, mz = (PARK.sz0 + PARK.sz1) / 2;

  // ---- slab ----
  {
    const g = chunks.solid(mx, mz), w = PARK.sx1 - PARK.sx0, d = PARK.sz1 - PARK.sz0;
    g.colBox(w, 0.5, d, { at: [mx, base - 0.25, mz] });
    g.box(w, 0.48, d, { at: [mx, base - 0.28, mz], color: FLAGS, layer: T.YARD_CONCRETE, uvScale: 0.2, col: 'none' });
    parkFloor(g);
    // kerb
    const gate = PARK.gate;
    for (const [x, z, bw, bd] of [[(PARK.sx0 + gate.x0) / 2, PARK.sz0, gate.x0 - PARK.sx0 + 0.15, 0.5],
      [(PARK.sx1 + gate.x1) / 2, PARK.sz0, PARK.sx1 - gate.x1 + 0.15, 0.5], [mx, PARK.sz1, w + 0.6, 0.5], [PARK.sx0, mz, 0.5, d], [PARK.sx1, mz, 0.5, d]] as const)
      g.box(bw, 0.62, bd, { at: [x, base - 0.27, z], color: ASHLAR, layer: T.BRICK, uvScale: 0.5 });
    // painted lanes: the jump line, the rail line, the plaza ring
    const paint = (x: number, z: number, pw: number, pd: number, color: number, emit = 0) => g.box(pw, 0.03, pd, { at: [x, base + 0.012, z], color, emit, layer: T.FLAT });
    paint(-66,167.2,64,0.12,CHALK); paint(-66,172.8,64,0.12,CHALK);
    for (let x = -36; x > -100; x -= 8) { if (PARK.feats.some((f) => f.kind !== 'pipe' && f.kind !== 'bowl' && Math.abs(x - f.cx) < f.hz + 1.5 && Math.abs(170 - f.cz) < 4)) continue; g.push().translate(x, base + 0.03, 170).rotateX(-PI / 2).rotateZ(PI / 2); pixelText(g, '>', 0.3, { color: PAL.orange, emit: 0.4, depth: 0.02 }); g.pop(); }
    g.torus(5.6, 0.1, 4, 48, { at: [-58.5, base + 0.02, 207], rot: [PI / 2, 0, 0], color: OXIDE });
    g.torus(4.8, 0.05, 4, 48, { at: [-58.5, base + 0.02, 207], rot: [PI / 2, 0, 0], color: CHALK });
    paint(-66, 183.2, 78, 0.12, OXIDE);
  }

  kilnWorks(chunks, PARK.ground);

  // ---- features ----
  for (const f of PARK.feats) buildFeat(chunks.solid(f.cx, f.cz), f);

  // ---- rails ----
  for (const rail of PARK.rails) {
    const mid = rail.pts[rail.pts.length >> 1], g = chunks.solid(mid.x, mid.z);
    grindBar(g, rail);
    // posts
    const n = Math.max(2, Math.round(rail.len / 2.6));
    for (let i = 0; i <= n; i++) {
      const q = rail.pts[Math.min(rail.pts.length - 1, Math.round((i / n) * (rail.pts.length - 1)))];
      const gy = parkH(q.x, q.z), h = q.y - gy;
      if (h < 0.15) continue;
      g.cyl(0.045, 0.06, h, 6, { at: [q.x, gy + h / 2 - 0.03, q.z], color: PAL.slateDark, layer: T.METAL });
      g.cyl(0.16, 0.18, 0.05, 8, { at: [q.x, gy + 0.025, q.z], color: PAL.slateDark, layer: T.METAL });
    }
  }

  // ---- fence, gate, lights ----
  {
    const fx0 = PARK.sx0 + 0.4, fx1 = PARK.sx1 - 0.4, fz0 = PARK.sz0 + 0.4, fz1 = PARK.sz1 - 0.4, col = 0x6f7a86;
    const run = (x: number, z: number, len: number, yaw: number) => { const g = chunks.solid(x + Math.cos(yaw) * len / 2, z - Math.sin(yaw) * len / 2); g.push().translate(x, base, z).rotateY(yaw); fence(g, len, { h: 1.25, rails: 3, color: col }); g.pop(); };
    // north side with the entrance gap, then east, south, west (pieces kept short so they cull well)
    for (let x = fx0; x < PARK.gate.x0 - 0.1; x += 12) run(x, fz0, Math.min(12, PARK.gate.x0 - x), 0);
    for (let x = PARK.gate.x1; x < fx1 - 0.1; x += 12) run(x, fz0, Math.min(12, fx1 - x), 0);
    for (let x = fx0; x < fx1 - 0.1; x += 12) run(x, fz1, Math.min(12, fx1 - x), 0);
    for (let z = fz0; z < fz1 - .1; z += 12) run(fx1,z,Math.min(12,fz1-z),-PI/2);
    for(const [from,to] of [[fz0,KILN_PASSAGE-1.35],[KILN_PASSAGE+1.35,fz1]])
      for(let z=from;z<to-.1;z+=12)run(fx0,z,Math.min(12,to-z),-PI/2);
    // The kiln flues and open arcade stand on the far side of the coping.
    // Each bay sits on its own piece of terrain outside every board trajectory.
    const z=fz1+2.15;
    for(let i=0;i<4;i++) {
      const x=-99+i*6.4, g=chunks.solid(x,z), y=game.terrain.h(x,z)-0.1;
      g.at(x,y,z,0,()=>{
        g.box(0.94,3.92,1.24,{at:[-3.20,1.36,0],color:ASHLAR,layer:T.BRICK,col:'none'});
        if(i===3)g.box(0.94,3.92,1.24,{at:[3.20,1.36,0],color:ASHLAR,layer:T.BRICK,col:'none'});
        stoneArch(g,2.74,1.98,3.14,0.50,1.18);
        g.box(6.42,0.37,1.30,{at:[0,5.80,0],color:OAK,layer:T.TIMBER,col:'none'});
        g.box(6.48,0.13,1.42,{at:[0,6.04,0],color:VERDIGRIS,layer:T.METAL,col:'none'});
      });
    }
    for(const [x,h] of [[-103.7,11.8],[-76.1,8.5]]) {
      const g=chunks.solid(x,z);
      g.at(x,game.terrain.h(x,z)-0.1,z,0,()=>millStack(g,h));
    }
    // floodlight masts at the corners and mid-sides
    for (const [x, z] of [[fx0, fz0], [fx1, fz0], [fx0, fz1], [fx1, fz1], [fx0, mz], [fx1, mz], [-58.5, fz1]] as const) {
      const g = chunks.solid(x, z), yaw = Math.atan2(mx - x, mz - z);
      g.at(x, base, z, yaw, () => parkLights(g));
      if (x === fx0 || z === fz1) {
        g.at(x, base, z, yaw, () => {
          g.cyl(.06, .06, 1.68, 8, { at: [.78, 7.2, 0], rot: [0, 0, PI / 2], color: IRON, layer: T.METAL, col: 'none' });
          g.tube([[0, 6.35, 0], [1.28, 7.16, 0]], .045, 6, { curve: false, color: IRON, layer: T.METAL, col: 'none' });
        });
        const leaf = chunks.leaf(x, z);
        leaf.at(x, base, z, yaw, () => {
          leaf.push().translate(.92, 7.2, 0);
          cloth(leaf, 2.65, 1.24, z === fz0 ? OXIDE : 0x976339, 'banner', .23, CHALK);
          leaf.pop();
        });
      }
    }
  }
  const gateX = (PARK.gate.x0 + PARK.gate.x1) / 2, gateZ = PARK.sz0 + 0.4;
  const arch = chunks.solid(gateX, gateZ);
  arch.at(gateX, base, gateZ, 0, () => cartwayArch(arch, (PARK.gate.x1 - PARK.gate.x0) / 2));
  weighbridgeYard(chunks);
  // board rack, session console, how-to sign, benches and clutter along the north edge
  {
    const R = PARK.rack, g = chunks.solid(R.x, R.z);
    g.at(R.x, base, R.z, 0, () => chargingRack(g));
    const C = PARK.console, stand = chunks.solid(C.x, C.z);
    stand.at(C.x, base, C.z, 0, () => timingStand(stand));
    const g3 = chunks.solid(-62, 157);
    g3.at(-64, base, PARK.sz0 + 1.8, 0, () => courseSign(g3, ['HOW TO RIDE', 'JUMP - OLLIE', 'DODGE - BACKFLIP', 'SKILLS - KICKFLIP AND GRAB', 'STEER IN THE AIR TO SPIN', 'LAND ON A RAIL TO GRIND'], pixelText, 6.2));
    // spectators' corner
    for (let i = 0; i < 3; i++) { g3.push().translate(-74 - i * 3.2, base, PARK.sz0 + 1.6); bench(g3, 2.4); g3.pop(); }
    g3.push().translate(-86, base, PARK.sz0 + 1.7); crate(g3, 1.0, { ry: 0.3 }); crate(g3, 0.8, { x: 1.1, ry: -0.2, alt: true }); crate(g3, 0.8, { x: 0.3, y: 1.0, ry: 0.6 }); barrel(g3, 1, { x: -1.3 }); g3.pop();
    const g4 = chunks.solid(-28, 158);
    g4.push().translate(-28.5, base, PARK.sz0 + 1.9); crate(g4, 1.1, { ry: 0.2 }); crate(g4, 0.9, { x: 1.2, z: 0.3, ry: -0.3, alt: true }); barrel(g4, 1, { x: -1.3, z: 0.2 }); barrel(g4, 1, { x: 0.2, z: 1.2 }); g4.pop();
    // traffic cones marking the run-ups
    for (const [x, z] of [[-38.5, 166.8], [-38.5, 173.2], [-65, 166.8], [-65, 173.2], [-56, 192.6], [-78, 192.6]] as const) {
      const gc = chunks.solid(x, z);
      gc.cone(0.2, 0.55, 8, { at: [x, base + 0.3, z], color: PAL.orange }); gc.box(0.42, 0.05, 0.42, { at: [x, base + 0.025, z], color: PAL.orangeDeep }); gc.cyl(0.13, 0.15, 0.09, 8, { at: [x, base + 0.3, z], color: PAL.cream });
    }
    // lamp posts outside the fence
    for (const [x, z] of [[-98, PARK.sz0 - 0.6], [-70, PARK.sz0 - 0.6], [-30, PARK.sz0 - 0.6], [-98, PARK.sz1 + 0.6], [-54, PARK.sz1 + 0.6]] as const) {
      const gl = chunks.solid(x, z); gl.push().translate(x, game.terrain.h(x, z), z); lampPost(gl, 4.2, r.chance(0.5) ? PAL.cyan : PAL.amber); gl.pop();
    }
  }
  PARK.obst.push([PARK.rack.x, PARK.rack.z, 2.3], [PARK.console.x, PARK.console.z, 1.3]);
}

export function start(game: Game) {
  const g = game, st = g.state;
  if (tri.i.length) g.physics.addTrimesh(new Float32Array(tri.v), new Uint32Array(tri.i));
  const base = PARK.base;
  g.pois.push({ id: 'hover', x: PARK.console.x, z: PARK.console.z + 1, icon: 'board', label: 'Hoverboard Park', color: '#5ef0ff' });

  // ---- session state ----
  let running = false, left = 0, score = 0, tricks = 0, best = 0, bestLabel = '';
  startWeighbridge(g);
  const setShopTime = boardShopMechanism(g, SESSION);
  setShopTime(SESSION, false);
  const pb = () => st.d.pbs.hover_score ?? 0;
  const endSession = (cancel: boolean, silent = false) => {
    if (!running) return;
    running = false;
    setShopTime(SESSION, false);
    if (g.activeCourse === session) g.activeCourse = null;
    g.hud.clearTimer(session);
    if (cancel) {
      if (!silent) g.hud.toast('Trick Session', 'warn', 'Session abandoned');
      return;
    }
    const old = pb(), isPb = score > old;
    if (isPb) { st.d.pbs.hover_score = score; st.touch(); }
    g.hud.banner(isPb ? 'NEW HIGH SCORE' : 'SESSION OVER', `${score.toLocaleString()} pts${!isPb && old ? ` · best ${old.toLocaleString()}` : ''}${bestLabel ? ` · ${bestLabel}` : ''}`, isPb ? 'level' : '');
    g.sfx(isPb ? 'course_pb' : 'course_finish');
    if (isPb) g.fx.levelUp(g.player.pos);
    const earned = !st.flag('board_call');
    if (earned) {
      st.setFlag('board_call');
      g.hud.toast('Hoverboard earned', 'good', () => g.hud.touchUi ? 'Outdoors, tap the board or choose it in the wheel' : `Press ${keyFor('board')} outdoors to call it`, 'board');
    }
    awardCourse(g, 'hover', SESSION, isPb, score > 0);
    if (earned && !score) st.save();
  };
  const beginSession = () => {
    if (g.player.dead || g.travelling || !B.mounts?.rideBoard()) return;
    g.activeCourse?.cancel(true);
    B.mounts.bankLanding(); // settle practice points before starting the clock
    g.activeCourse = session;
    running = true; left = SESSION; score = 0; tricks = 0; best = 0; bestLabel = '';
    // Look past the timing stand, down the run to the first kicker.
    const ramp = PARK.feats.find(f => f.kind === 'kicker');
    if (ramp && !g.cameraRig.steering) {
      g.player.yaw = Math.atan2(ramp.cx - g.player.pos.x, ramp.cz - g.player.pos.z);
      g.cameraRig.snap(g.player.yaw + PI, .31);
    }
    setShopTime(left, true);
    g.hud.banner('TRICK SESSION', pb() ? `Beat ${pb().toLocaleString()} pts` : 'Roll, jump, trick and land to score', '');
    g.sfx('course_start'); g.cameraRig.punch(4);
  };
  B.onBank = (pts, label) => { if (!running) return; score += pts; tricks++; if (pts > best) { best = pts; bestLabel = label; } };
  B.onBoardStow = () => endSession(true, g.player.dead || g.travelling);

  // ---- rack + console ----
  const R = PARK.rack, C = PARK.console;
  g.interact.add({
    id: 'board_rack', pos: new THREE.Vector3(R.x, base + 0.5, R.z + 1.2), radius: 3.2, icon: 'board', priority: 0.4,
    label: 'Grab a hoverboard', enabled: () => B.mounts?.state() === 'none' && !g.player.mode,
    onUse: () => { if (B.mounts?.rideBoard()) g.hud.toast('Hoverboard', 'info', () => g.player.mode?.name !== 'board' ? '' : g.hud.touchUi ? 'Jump to ollie · tap the board to step off' : `${keyFor('jump')} to ollie · ${keyFor('mount')} to step off`, 'board'); },
  });
  g.interact.add({
    id: 'hover_session', pos: new THREE.Vector3(C.x, base + 0.5, C.z + 1.0), radius: 2.6, icon: 'star', priority: 0.6,
    label: () => (pb() ? `Trick session · best ${pb().toLocaleString()}` : 'Start a trick session'),
    saddle: true,
    enabled: () => !running && (!g.player.mode || !!B.mounts?.boardInPark() && g.player.grounded),
    onUse: beginSession,
  });
  // cogs: one tucked behind the halfpipe's far deck, one in the dead-centre of the bowl
  const pipe = PARK.feats.find((f) => f.kind === 'pipe')!, bowl = PARK.feats.find((f) => f.kind === 'bowl')!;
  { const [x, z] = featToWorld(pipe, -(pipe.p.F + arcRun(pipe.p.R) + 1.1), pipe.hz - 1.2); hiddenCog(g, 'cog_hover_deck', x, base + pipe.p.H + 0.9, z); }
  hiddenCog(g, 'cog_hover_bowl', bowl.cx, base + 0.9, bowl.cz);

  const session = {
    id: 'hover',
    cancel: (silent = false) => endSession(true, silent),
    update: (dt: number) => {
      // tricks and scoring stay in the park: stepping off or riding out through the gate ends the session
      if (g.player.mode?.name !== 'board' || !B.mounts?.boardInPark()) {
        endSession(true); return;
      }
      // a play clock (systems/playclock.ts): it waits out a cutscene, a conversation or Settings
      const previous = left;
      left -= playDt(g, dt);
      setShopTime(left, true);
      g.hud.setTimer(B.mounts.boardFeedback(), fmtTime(Math.max(0, left)), `${score.toLocaleString()} pts`, undefined, session);
      if (left <= 10 && Math.ceil(previous) !== Math.ceil(left) && left > 0) g.sfx('ui_tab', { pitch: 1.4 });
      if (left <= 0) { B.mounts.bankLanding(); endSession(false); }
    },
  };
  void TAU; void hdr;
}
