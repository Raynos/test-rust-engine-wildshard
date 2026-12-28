// What marks a place a lariat will take you: a dead juniper snag at the lip
// of the face, forked where a loop will catch, a red rag tied in the fork so
// it shows from below; and a little cairn at the foot where you stand to
// throw. One look and a player knows the next one.
import { fieldStone } from '../props/nature.ts';
import type { MeshBuilder } from '../../chars/build.ts';
import { shade } from '../../chars/build.ts';
import { hash1 } from '../../core/noise.ts';
import type { Dresser } from '../dress.ts';
import { LARIAT_ANCHORS } from '../lariat.ts';
import type { LariatAnchor } from '../lariat.ts';
import type { KeepOut } from '../scatter.ts';
import { mbox } from '../props/joinery.ts';
import { fireRing } from '../props/town.ts';
import { cup } from './furniture.ts';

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
    fieldStone(m, Math.cos(a) * r - lx * 0.35, 0.08, Math.sin(a) * r - lz * 0.35, 0.3 + 0.12 * hash1(i + seed), 0.2, 0.26, i % 2 ? STONE : STONE_D);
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
        fieldStone(m, Math.cos(an) * rad, y + 0.1, Math.sin(an) * rad, 0.2 - r * 0.02, 0.12, 0.18 - r * 0.02, (k + r) % 2 ? STONE : STONE_D);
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

/** Behind the lip of the bluff somebody sat a while, watching the bend. The bench falls away as steep as a roof, so they
 * laid up its own flat stones and levelled a hearth on them. Local x runs along the bench, +z into the bank. */
function perch(d: Dresser, keep: KeepOut[]): void {
  const [x, y, z, yaw] = [361.7, 45.5, 308.35, 0.6435]; // (the rock's own height, off its triangles: heightAt is 0.6 m out here)
  d.place(x, z, yaw, (m) => {
    const stone = (i: number, sx: number, sy: number, sz: number, turn: number): void => {
      m.push().translate(sx, sy, sz).rotate(0, turn + (hash1(i * 3.3) - 0.5) * 0.24, (hash1(i * 1.9) - 0.5) * 0.07);
      mbox(m, 0, 0, 0, 0.44 + 0.14 * hash1(i * 7.1), 0.225, 0.32 + 0.1 * hash1(i * 2.7), shade(i % 3 ? STONE : STONE_D, 0.8 + 0.4 * hash1(i * 5.3)));
      m.pop();
    };
    for (let c = 0; c < 5; c++) {
      const sy = -0.13 - c * 0.22;
      for (let k = 0; k < 3; k++) stone(c * 9 + k, (k - 1) * 0.5 + (c % 2 ? 0.12 : -0.1), sy, -0.56 - c * 0.02, 0);
      for (const s of [-1, 1]) for (let k = 0; k < Math.min(2, 3 - c); k++) stone(c * 9 + 4 + k * 2 + s, s * (0.66 + c * 0.02), sy, -0.18 + k * 0.42, Math.PI / 2);
    }
    m.cyl(0, -0.3, -0.03, 0.02, 0.74, 0.7, 11, shade(STONE, 0.72), 0);
    if (!fireRing(m, 0, -0.03, 0, 0.85)) for (let k = 0; k < 7; k++) fieldStone(m, Math.cos(k * 0.9) * 0.42, 0.04, Math.sin(k * 0.9) * 0.42, 0.16, 0.11, 0.14, k % 2 ? STONE_D : shade(STONE_D, 0.7));
    cup(m, -0.62, -0.02, -0.42, 2.2, true);
    // a bedroll along the bench, a canteen by its head
    m.push().translate(-1.42, -0.4, 0.1).rotate(0, 0.12, Math.PI / 2);
    m.cyl(0, -0.45, 0.45, 0, 0.14, 0.14, 8, 0x6a5a48, 0);
    m.cyl(0, -0.3, -0.24, 0, 0.15, 0.15, 8, 0x3a2a1e, 0);
    m.cyl(0, 0.24, 0.3, 0, 0.15, 0.15, 8, 0x3a2a1e, 0);
    m.pop();
    m.blob(0.62, 0.02, -0.44, 0.13, 0.05, 0.13, 7, 4, 0x4a3a2a, 0);
  }, y);
  d.solid(x, z, yaw, y, 0, -0.5, -0.12, 0.85, 0.47, 0.62);
  keep.push({ x, z, r: 1.8 });
}

export function buildLariat(d: Dresser, keep: KeepOut[]): void {
  LARIAT_ANCHORS.forEach((a, i) => anchor(d, a, i, keep));
  perch(d, keep);
}
