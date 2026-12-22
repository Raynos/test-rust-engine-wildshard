// What marks a place a lariat will take you: a dead juniper snag at the lip
// of the face, forked where a loop will catch, a red rag tied in the fork so
// it shows from below; and a little cairn at the foot where you stand to
// throw. One look and a player knows the next one.
import type { MeshBuilder } from '../../chars/build.ts';
import { shade } from '../../chars/build.ts';
import { hash1 } from '../../core/noise.ts';
import type { Dresser } from '../dress.ts';
import { LARIAT_ANCHORS } from '../lariat.ts';
import type { LariatAnchor } from '../lariat.ts';
import type { KeepOut } from '../scatter.ts';

const SNAG = 0x8f8474; // sun-silvered juniper
const SNAG_D = 0x5c5244;
const BURN = 0xd8b482; // where ropes have run
const RAG = 0xb0321f;
const STONE = 0x9a6a4a;
const STONE_D = 0x74492f;
const TIN = 0x9aa0a0;

/** The snag: leaning out over the drop, its fork exactly at the hook. */
function snag(m: MeshBuilder, h: number, lean: [number, number], seed: number): void {
  const [lx, lz] = lean;
  // the trunk comes up twisted, out of a split in the rock
  const knee: [number, number, number] = [lx * 0.25 + 0.18, h * 0.45, lz * 0.25 - 0.1];
  const fork: [number, number, number] = [lx * 0.62, h - 0.12, lz * 0.62];
  m.rod([lx * -0.5, -0.5, lz * -0.5], knee, 0.3, 0.22, 7, SNAG_D, 0);
  m.rod(knee, fork, 0.22, 0.15, 7, SNAG, 0);
  // the fork: one arm out over the edge (the one a loop goes over), one back and up
  const tipA: [number, number, number] = [lx * 1.45, h + 0.75, lz * 1.45];
  const tipB: [number, number, number] = [lx * -0.1 + lz * 0.5, h + 1.25, lz * -0.1 - lx * 0.5];
  m.rod(fork, tipA, 0.13, 0.05, 6, SNAG, 0);
  m.rod(fork, tipB, 0.12, 0.04, 6, shade(SNAG, 0.9), 0);
  // dead spurs
  for (let i = 0; i < 4; i++) {
    const u = 0.3 + 0.18 * i;
    const a = hash1(seed + i * 3.1) * 6.28;
    const p: [number, number, number] = [knee[0] + (fork[0] - knee[0]) * u, knee[1] + (fork[1] - knee[1]) * u, knee[2] + (fork[2] - knee[2]) * u];
    m.rod(p, [p[0] + Math.cos(a) * 0.5, p[1] + 0.25 + 0.2 * hash1(seed + i), p[2] + Math.sin(a) * 0.5], 0.05, 0.015, 4, SNAG_D, 0);
  }
  // rope-burn, bright, right in the crotch of the fork
  m.rod([fork[0] * 0.97, fork[1] - 0.16, fork[2] * 0.97], [fork[0], fork[1] + 0.04, fork[2]], 0.165, 0.16, 7, BURN, 0);
  // the rag: knotted round the out arm, two tails hanging
  const rx = fork[0] + (tipA[0] - fork[0]) * 0.45;
  const ry = fork[1] + (tipA[1] - fork[1]) * 0.45;
  const rz = fork[2] + (tipA[2] - fork[2]) * 0.45;
  m.rod([rx - lx * 0.06, ry - 0.03, rz - lz * 0.06], [rx + lx * 0.06, ry + 0.03, rz + lz * 0.06], 0.1, 0.1, 6, RAG, 0);
  m.box(rx + 0.03, ry - 0.36, rz, 0.13, 0.62, 0.02, RAG, 0);
  m.box(rx - 0.05, ry - 0.26, rz + 0.04, 0.11, 0.42, 0.02, shade(RAG, 0.8), 0);
  // rocks wedged round the root
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * 6.28 + seed;
    const r = 0.45 + 0.2 * hash1(seed + i * 7);
    m.blob(Math.cos(a) * r - lx * 0.35, 0.08, Math.sin(a) * r - lz * 0.35, 0.3 + 0.12 * hash1(i + seed), 0.2, 0.26, 5, 3, i % 2 ? STONE : STONE_D, 0);
  }
}

function anchor(d: Dresser, a: LariatAnchor, i: number, keep: KeepOut[]): void {
  const [hx, hy, hz] = a.hook;
  // out over the drop: from the hook toward the foot
  let ox = a.foot[0] - hx;
  let oz = a.foot[2] - hz;
  const ol = Math.hypot(ox, oz) || 1;
  ox /= ol;
  oz /= ol;
  // the root is a step back from the lip; the fork hangs over the hook
  const bx = hx - ox * 0.75;
  const bz = hz - oz * 0.75;
  const gy = d.ground.heightAt(bx, bz);
  d.place(bx, bz, 0, (m) => snag(m, Math.max(1.1, hy - gy + 0.12), [ox * 1.2, oz * 1.2], 11 + i * 5), gy);
  d.post(bx, gy, bz, 0.26, Math.max(0.9, (hy - gy) * 0.6));
  keep.push({ x: bx, z: bz, r: 2.2 });

  // on top: somebody sat here a while, watching the bend
  const tx = a.top[0] - ox * 1.6 - oz * 1.1;
  const tz = a.top[2] - oz * 1.6 + ox * 1.1;
  d.place(tx, tz, Math.atan2(ox, oz), (m) => {
    for (let k = 0; k < 7; k++) {
      const an = (k / 7) * 6.28;
      m.blob(Math.cos(an) * 0.42, 0.06, Math.sin(an) * 0.42, 0.16, 0.11, 0.14, 5, 3, k % 2 ? STONE_D : shade(STONE_D, 0.7), 0);
    }
    m.blob(0, 0.03, 0, 0.3, 0.05, 0.3, 6, 3, 0x1c1814, 0);
    m.rod([-0.25, 0.08, 0.1], [0.3, 0.12, -0.12], 0.045, 0.04, 5, 0x241c16, 0);
    // a bedroll, a tin cup, a canteen
    m.push().translate(-0.2, 0.13, -1.0).rotate(0, 0.3, Math.PI / 2);
    m.cyl(0, -0.45, 0.45, 0, 0.14, 0.14, 8, 0x6a5a48, 0);
    m.cyl(0, -0.3, -0.24, 0, 0.15, 0.15, 8, 0x3a2a1e, 0);
    m.cyl(0, 0.24, 0.3, 0, 0.15, 0.15, 8, 0x3a2a1e, 0);
    m.pop();
    m.cyl(0.6, 0, 0.1, 0.3, 0.05, 0.055, 6, TIN, 0.5);
    m.blob(0.75, 0.1, -0.5, 0.13, 0.05, 0.13, 6, 3, 0x4a3a2a, 0);
  });
  keep.push({ x: tx, z: tz, r: 1.6 });

  // at the foot: a cairn, a stake with the same red rag
  const fx = a.foot[0] + oz * 1.4;
  const fz = a.foot[2] - ox * 1.4;
  d.place(fx, fz, i * 1.3, (m) => {
    const rows = [5, 4, 3, 1];
    let y = 0;
    rows.forEach((n, r) => {
      const rad = 0.42 - r * 0.1;
      for (let k = 0; k < n; k++) {
        const an = (k / n) * 6.28 + r * 0.7;
        m.blob(Math.cos(an) * rad, y + 0.1, Math.sin(an) * rad, 0.2 - r * 0.02, 0.12, 0.18 - r * 0.02, 5, 3, (k + r) % 2 ? STONE : STONE_D, 0);
      }
      y += 0.19;
    });
    m.rod([0.05, y - 0.1, 0], [0.12, y + 0.95, 0.04], 0.03, 0.022, 4, SNAG_D, 0);
    m.box(0.15, y + 0.72, 0.05, 0.02, 0.3, 0.16, RAG, 0);
    m.box(0.15, y + 0.62, 0.15, 0.02, 0.2, 0.1, shade(RAG, 0.8), 0);
  });
  d.post(fx, d.ground.heightAt(fx, fz), fz, 0.4, 0.7);
  keep.push({ x: fx, z: fz, r: 1.2 });
}

export function buildLariat(d: Dresser, keep: KeepOut[]): void {
  LARIAT_ANCHORS.forEach((a, i) => anchor(d, a, i, keep));
}
