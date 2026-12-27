// Surface settlements and landmarks. Each function returns one Site (one mesh + collision).
// An island's site is written in chart coordinates (world/layout.ts CHART) on the ground `g` it is given:
// render/sites.ts sets it down where the island stands. `corners` and `crownStones` stand in the world itself.

import * as THREE from 'three';
import { marinsCabin } from './deep/cabin.ts';
import { T, mixc } from './geo.ts';
import { hasKit } from './kit/pieces.ts';
import { Site, WOOD, STONE } from './models/kit.ts';
import { glowc } from './models/flora.ts';
import { dressHull } from './models/hullDress.ts';
import { breachRibs, ship } from './models/ship.ts';
import { TILE } from './tiles.ts';
import { reefPlan } from './deepRocks.ts';
import { layBedSolids, layShoreRocks } from './cliffRocks.ts';
import { ISLES, moveOf } from '../world/layout.ts';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export type G = (x: number, z: number) => number;
const face = (x: number, z: number, tx: number, tz: number) => Math.atan2(tx - x, tz - z);
const ROOFS = [0xe8483a, 0x3f9a9a, 0xe8a84a, 0x4a7ad8, 0xd96a9a, 0x6ab84a];

/** Bunting between two points: a rope with little flags. */
function bunting(s: Site, a: THREE.Vector3, c: THREE.Vector3, sag = 0.7): void {
  s.rope(a, c, sag, 0.02);
  const n = Math.max(3, Math.round(a.distanceTo(c) / 0.9));
  for (let i = 1; i < n; i++) {
    const t = i / n, p = a.clone().lerp(c, t); p.y -= Math.sin(t * Math.PI) * sag * 1.05;
    const d = c.clone().sub(a).normalize().multiplyScalar(0.22);
    s.b.quad(p.clone().sub(d), p.clone().add(d), p.clone().add(V(0, -0.42, 0)), p.clone().add(V(0, -0.42, 0)), ROOFS[i % ROOFS.length], true);
  }
}
/** A two-storey town house with a coloured roof; door on +z. */
export function house(s: Site, x: number, y: number, z: number, yaw: number, w: number, d: number, roof: number, tall = true): void {
  const m = T(x, y, z, 0, yaw, 0);
  // the Blender kit's half-timbered house (render/kit, tools/blender/sets/port.py), its roof tinted `roof`
  const kit = !tall ? '' : w > 5.5 ? 'port-tavern' : 'port-house', kw = w > 5.5 ? 6.4 : 4.4, kd = w > 5.5 ? 4.6 : 3.8;
  if (kit) { s.piece(kit, m.clone().multiply(new THREE.Matrix4().makeScale(w / kw, 1, d / kd)), () => houseCode(s, m, w, d, roof, tall), roof, true); return; }
  houseCode(s, m, w, d, roof, tall);
}
function houseCode(s: Site, m: THREE.Matrix4, w: number, d: number, roof: number, tall: boolean): void {
  s.box(w + 0.3, 0.5, d + 0.3, STONE.a, m.clone().multiply(T(0, 0.05, 0)), 0.07);
  if (tall) {
    s.box(w, 2.6, d, 0xf0e4cc, m.clone().multiply(T(0, 1.6, 0)), 0.05);
    s.b.box(w + 0.25, 0.2, d + 0.25, WOOD.dark, m.clone().multiply(T(0, 2.95, 0)));
    s.b.box(0.95, 1.8, 0.1, 0x3a2a24, m.clone().multiply(T(-w * 0.2, 1.2, d / 2 + 0.03))).ico(0.05, 0, 0xffd24a, m.clone().multiply(T(-w * 0.2 + 0.3, 1.2, d / 2 + 0.1)));
    s.b.box(0.9, 0.9, 0.1, glowc(0xffd88a, 0.3), m.clone().multiply(T(w * 0.22, 1.7, d / 2 + 0.03))).box(1.1, 0.1, 0.25, roof, m.clone().multiply(T(w * 0.22, 1.2, d / 2 + 0.12)));
    s.hut(w + 0.5, d + 0.5, 2.3, m.clone().multiply(T(0, 3.05, 0)), { roof, wall: 0xf7ecd6, door: false });
  } else s.hut(w, d, 2.6, m.clone().multiply(T(0, 0.3, 0)), { roof, wall: 0xf0e4cc });
  // chimney
  s.b.box(0.5, 1.6, 0.5, STONE.b, m.clone().multiply(T(w * 0.28, (tall ? 5.4 : 2.9) + 1.0, -d * 0.15)), { jitter: 0.07 });
}

/** A wall as Site.wall lays it (which still lays the collider), drawn by a kit piece built `kl` long and `kh` high. */
function kitWall(s: Site, name: string, a: THREE.Vector3, c: THREE.Vector3, h: number, thick: number, color: number, crenel: boolean, kl: number, kh: number): void {
  const L = a.distanceTo(c), yaw = Math.atan2(c.x - a.x, c.z - a.z), mid = a.clone().lerp(c, 0.5);
  s.piece(name, T(mid.x, Math.min(a.y, c.y), mid.z, 0, yaw, 0, 1, h / kh, L / kl), () => s.wall(a, c, h, thick, color, crenel), undefined, true);
}

/** what a site far off does without (models/kit.ts Site.nearOnly) */
const SMALL: ReadonlySet<string> = new Set(['crate', 'barrel', 'sack', 'handcart', 'fish-rack']);

// ---------------------------------------------------------------- Driftwood lookout
export function lookout(g: G): Site {
  const s = new Site('lookout', 111);
  const x = -93, z = 80, y = 15;
  // a crow's nest salvaged from the wreck, on driftwood legs
  for (const [dx, dz] of [[1.5, 1.5], [-1.5, 1.5], [1.5, -1.5], [-1.5, -1.5]]) s.post(4.6, 0.16, T(x + dx, y - 0.4, z + dz, dx * 0.03, 0, -dz * 0.03), WOOD.drift, true);
  s.deck(4.2, 4.2, T(x, y + 4.2, z), WOOD.a);
  for (const [a, c] of [[V(x - 2, y + 4.2, z - 2), V(x + 2, y + 4.2, z - 2)], [V(x + 2, y + 4.2, z - 2), V(x + 2, y + 4.2, z + 2)], [V(x - 2, y + 4.2, z + 2), V(x - 2, y + 4.2, z - 2)]] as const) s.fence(a, c, 0.95);
  // the stair comes down the slope until it meets the ground: its first step is a step, not a ledge
  s.stairsDown(1.2, x, y + 4.2, z + 2.1, Math.PI, 4.2 / 5.4, g, WOOD.b);
  // brass spyglass on a tripod
  s.b.cyl(0.08, 0.12, 0.9, 6, 0xd9a03a, T(x + 1.3, y + 5.4, z - 1.3, 1.3, 0.8, 0)).cyl(0.03, 0.03, 1.2, 4, WOOD.dark, T(x + 1.3, y + 4.2, z - 1.3));
  s.post(3.2, 0.07, T(x - 1.8, y + 4.2, z - 1.8), WOOD.dark);
  s.b.quad(V(x - 1.8, y + 7.3, z - 1.8), V(x - 1.8, y + 6.5, z - 1.8), V(x - 0.4, y + 6.7, z - 2.2), V(x - 0.4, y + 7.1, z - 2.2), 0xe8483a, true);
  s.lanternPost(T(x + 3.4, g(x + 3.4, z + 3) - 0.1, z + 3, 0, 0.5, 0), 2.4);
  s.crate(0.7, T(x - 1.2, y + 4.2, z + 1.2, 0, 0.3, 0)).barrel(T(x - 3.2, g(x - 3.2, z + 1.5), z + 1.5));
  return s;
}

// ---------------------------------------------------------------- the Marigold (mini dungeon one)
export function wreck(g: G): Site {
  const s = new Site('wreck', 121); s.nearOnly = SMALL;
  const x = -172, z = 52, y = -2.6;
  // she lies on her side a little, back broken across the reef
  const M = T(x + 1, y + 1.55, z, 0.0, 0.9, 0.13);
  // her back is broken wide open: the hold is Rustjaw's floor, walked into from either beam
  // (the kit draws her, lofted through ship()'s own stations; ship() lays her walls, decks and steps, and casts her shadow)
  s.piece('marigold-hull', M, () => { ship(s, M, { wrecked: true, breach: 4, sail: 0xd8ccb0, hull: 0x5a4034, strake: 0x77523a, trim: 0x9a4a3a, seed: 31, len: 26, beam: 7.6 }); }, undefined, true);
  if (hasKit('marigold-hull')) dressHull(s, M, 26, 7.6);
  // (her ribs stop no ray, but one of them stood before Rustjaw's face as he spoke: shots/stage.ts looks round them)
  breachRibs(26, 7.6, 4).forEach((l, i) => l.forEach((p, k) => { p.applyMatrix4(M); s.anchor(`rib${i}.${k}`, p.x, p.y, p.z); }));
  // spilled cargo and the path through her ribs
  for (const [dx, dz, r] of [[-6, 4, 0.4], [-8, -2, 1.2], [5, -5, 2.2], [7, 5, 0.2], [-2, 8, 0.9], [9, -1, 1.7]] as const) s.piece('crate', T(x + dx, g(x + dx, z + dz), z + dz, 0.15, r, 0.1, 0.9, 0.9, 0.9), () => s.crate(0.9, T(x + dx, g(x + dx, z + dz), z + dz, 0.15, r, 0.1), WOOD.b));
  for (const [dx, dz] of [[-4, -6], [3, 7], [10, 4], [-10, 3]] as const) s.piece('barrel', T(x + dx, g(x + dx, z + dz) + 0.25, z + dz, 1.4, dx, 0), () => s.barrel(T(x + dx, g(x + dx, z + dz) + 0.25, z + dz, 1.4, dx, 0)));
  // the anchor she dragged
  s.b.cyl(0.14, 0.14, 2.6, 6, 0x4a4a58, T(x - 11, y + 0.2, z - 6, 0.5, 0.3, 0.9)).tube([V(x - 12.4, y + 0.4, z - 5.2), V(x - 11.4, y - 0.1, z - 4.6), V(x - 10.2, y + 0.5, z - 4.6)], 0.13, 0.13, 5, 0x4a4a58);
  for (let i = 0; i < 9; i++) s.b.lathe([[0.2, -0.06], [0.26, 0], [0.2, 0.06]], 6, 0x4a4a58, T(x - 10.4 + i * 0.5, y + 0.25 + Math.sin(i) * 0.1, z - 6.6 + i * 0.35, i % 2 ? 1.2 : 0.2, i, 0));
  // what is left of Marin's cabin, against the broken stern (deep/cabin.ts)
  marinsCabin(s);
  // a lantern that never went out, marking the hold
  s.lanternPost(T(x + 2.2, y, z + 3.4, 0.1, 1.0, -0.08), 2.4, 0x7ffff0);
  return s;
}

// ---------------------------------------------------------------- Lighthouse Rock
export function lighthouse(g: G): Site {
  const s = new Site('lighthouse', 131);
  const x = -125, z = -142, y = 32;
  s.b.cyl(5.2, 5.8, 0.9, 10, STONE.a, T(x, y - 0.3, z), { jitter: 0.07 }); s.solidCyl(5.2, 0.6, T(x, y, z), 10);
  { // striped shaft: one lathe row per band so the stripes are crisp
    const prof: [number, number][] = []; const H = 21, bands = 7;
    for (let i = 0; i <= bands; i++) { const t = i / bands; prof.push([3.9 - t * 1.0 - (i === 0 ? -0.3 : 0), t * H]); }
    s.b.lathe(prof, 10, (p) => (Math.floor(((p.y - (y + 0.6)) / H) * bands + 0.5) % 2 === 1 ? 0xe8483a : 0xf7f1e4), T(x, y + 0.6, z), { jitter: 0.04 });
    s.solidCyl(3.4, H, T(x, y + 0.6, z), 10);
  }
  // gallery, lamp room, cap (kit: a cornice on struts, a railed gallery, glazed panes in brass, a ribbed roof)
  s.piece('lighthouse-lantern', T(x, y + 21.6, z), () => {
    s.b.cyl(4.1, 3.6, 0.5, 10, STONE.dark, T(x, y + 21.6, z), { jitter: 0.06 }); s.solidCyl(4.0, 0.5, T(x, y + 21.6, z), 10);
    for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.283; s.b.box(0.1, 1.0, 0.1, 0x3a3a48, T(x + Math.cos(a) * 3.9, y + 22.6, z + Math.sin(a) * 3.9)); }
    s.b.lathe([[3.95, 23.05], [4.0, 23.15], [3.95, 23.25]], 10, 0x3a3a48, T(x, y, z));
    for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; s.b.box(0.14, 3.2, 0.14, 0x3a3a48, T(x + Math.cos(a) * 2.2, y + 23.7, z + Math.sin(a) * 2.2)); }
    s.b.cyl(2.25, 2.25, 0.25, 8, 0x3a3a48, T(x, y + 22.1, z));
    s.roofCone(2.9, 2.6, T(x, y + 25.3, z), 0xe8483a, 8);
    s.b.ico(0.3, 0, 0xffd24a, T(x, y + 28.1, z));
  }, undefined, true);
  // door, windows up the shaft
  s.b.box(1.3, 2.3, 0.3, 0x3a2a24, T(x, y + 1.7, z + 3.75)).box(1.7, 0.25, 0.4, STONE.dark, T(x, y + 3.0, z + 3.75));
  for (let i = 0; i < 4; i++) { const a = 0.6 + i * 1.5, r = 3.3 - i * 0.14; s.b.box(0.6, 0.9, 0.2, glowc(0xffd88a, 0.5), T(x + Math.sin(a) * r, y + 5.5 + i * 4, z + Math.cos(a) * r, 0, a, 0)); }
  s.anchor('lamp', x, y + 23.8, z);
  // keeper's cottage, woodpile, washing line, garden fence
  s.hut(4.6, 3.6, 2.4, T(x + 7.5, y, z + 3, 0, face(x + 7.5, z + 3, -124, -134), 0), { roof: 0x3f9a9a, wall: STONE.white });
  s.lanternPost(T(x + 3.6, y, z + 6.8, 0, 2, 0)).lanternPost(T(x - 4.2, y, z + 6.2, 0, 1, 0));
  s.barrel(T(x + 10.2, y, z + 5.4)).crate(0.7, T(x + 9.6, y, z + 6.3, 0, 0.5, 0)).sack(T(x + 4.6, y, z + 4.4));
  s.post(2.2, 0.06, T(x - 5.5, y, z + 1.5)).post(2.2, 0.06, T(x - 5.0, y, z + 5.8));
  s.rope(V(x - 5.5, y + 2.1, z + 1.5), V(x - 5.0, y + 2.1, z + 5.8), 0.25, 0.015);
  for (let i = 0; i < 3; i++) s.b.box(0.04, 0.6, 0.6, [0xfff8e8, 0xe8483a, 0x5fc8e8][i], T(x - 5.4 + i * 0.13, y + 1.6, z + 2.5 + i * 1.1));
  s.fence(V(x - 6.4, g(x - 6.4, z - 2), z - 2), V(x - 6.4, g(x - 6.4, z + 5), z + 5), 0.9).fence(V(x + 6.5, g(x + 6.5, z - 3.5), z - 3.5), V(x + 3, g(x + 3, z - 6), z - 6), 0.9);
  return s;
}

// ---------------------------------------------------------------- Stiltwick
export function stiltwick(g: G): Site {
  const s = new Site('stiltwick', 141); s.nearOnly = SMALL;
  // (kit pieces from the camp and port sets: render/kit; the code still lays every collider and light)
  const K = (name: string, m: THREE.Matrix4, code: (m: THREE.Matrix4) => void, tint?: number, proxy = false) => s.piece(name, m, () => code(m), tint, proxy);
  const y = 4;
  // elder's long house on the landing (Nana's thatched hut, longer), drying racks, bell frame is an interactable
  { const m = T(-229, y, -1.5, 0, face(-229, -1.5, -222, -3), 0); K('nana-hut', m.clone().multiply(T(0, 0, 0, 0, 0, 0, 5.4 / 4.6, 2.6 / 2.5, 4.2 / 3.8)), () => s.hut(5.4, 4.2, 2.6, m, { roof: 0x3f9a9a, wall: WOOD.pale, thatch: true })); }
  K('fish-rack', T(-218.5, y, -11.5, 0, 0.4, 0), (m) => s.rack(m)); K('fish-rack', T(-216.8, y, -9.4, 0, 0.9, 0), (m) => s.rack(m));
  for (const [lx, lz, r] of [[-220.5, 1.6, 1], [-231.5, -7.6, 3], [-224, -11.5, 5]] as const) K('lantern-post', T(lx, y, lz, 0, r, 0), (m) => s.lanternPost(m));
  K('crate', T(-221, y, -9.6, 0, 0.3, 0, 0.8, 0.8, 0.8), () => s.crate(0.8, T(-221, y, -9.6, 0, 0.3, 0))); K('barrel', T(-232.3, y, -3.8), (m) => s.barrel(m)); K('sack', T(-219.6, y, -5.4), (m) => s.sack(m)); K('barrel', T(-220.2, y, -10.4), (m) => s.barrel(m, WOOD.a));
  // stilt houses out over the shallows, joined by boardwalks and rope bridges
  const huts: [number, number, number, number, number][] = [[-209, -16, 5.6, 0xe8a84a, 0.4], [-204, 2, 6.4, 0xe8483a, -1.2], [-212, 17, 5.2, 0x6ab84a, 2.4], [-236, 15, 6.0, 0x4a7ad8, 2.9], [-240, -17, 5.4, 0xd96a9a, 0.2]];
  const edge: [number, number][] = [[-216.5, -9.5], [-215.5, 0], [-218.5, 6.5], [-229, 6], [-231.5, -10]];
  huts.forEach(([hx, hz, hy, roof, yaw], i) => {
    const gy = Math.max(-6, g(hx, hz));
    K('stilt-hut', T(hx, hy, hz, 0, yaw, 0), (m) => s.hut(3.6, 3.2, 2.3, m, { roof, wall: WOOD.pale, thatch: i % 2 === 0, stilts: hy - gy + 0.5 }), roof, true);
    const [ex, ez] = edge[i];
    const a = V(ex, y + 0.05, ez), d = V(hx - ex, 0, hz - ez), L = d.length(); d.normalize();
    const c = V(hx - d.x * 2.6, hy, hz - d.z * 2.6);
    s.ropeBridge(a, c, 1.5, Math.min(1.1, L * 0.06));
    K('lantern-post-dock', T(hx + 2.0, hy, hz + 1.9, 0, i, 0, 1, 1.9 / 2.2, 1), () => s.lanternPost(T(hx + 2.0, hy, hz + 1.9, 0, i, 0), 1.9));
    // washing, pots, a little rowboat tied below
    K('barrel', T(hx - 1.9, hy, hz + 1.9, 0, 0, 0, 0.8, 0.8, 0.8), () => s.barrel(T(hx - 1.9, hy, hz + 1.9), WOOD.a, 0.8));
    K('rowboat', T(hx + 2.6, Math.max(0.2, gy + 0.5) - 0.2, hz - 2.6, 0, i * 1.3, 0, 0.85, 0.85, 0.85), () => s.b.box(0.9, 0.3, 2.4, WOOD.red, T(hx + 2.6, Math.max(0.2, gy + 0.5), hz - 2.6, 0, i * 1.3, 0.05), { jitter: 0.07 }));
  });
  // rope bridges ring the outer huts
  const hp = (i: number, dx: number, dz: number) => V(huts[i][0] + dx, huts[i][2], huts[i][1] + dz);
  s.ropeBridge(hp(0, 1.6, 2.4), hp(1, -0.2, -2.5), 1.4, 1.2);
  s.ropeBridge(hp(1, -1.8, 2.5), hp(2, 1.8, -2.4), 1.4, 1.2);
  bunting(s, V(-229, y + 4.3, -1.5), V(-220.5, y + 2.6, 1.6), 0.8); bunting(s, V(-224, y + 2.6, -11.5), V(-231.5, y + 2.6, -7.6), 0.5);
  // fishing dock on the sea side
  K('port-dock', T(-214.5, 1.8, -4, 0, Math.PI / 2, 0, 2.2 / 2.6, 1, 1), () => s.dock(15, 2.2, T(-214.5, 1.8, -4, 0, Math.PI / 2, 0), 5), undefined, true);
  s.stairs(2.2, 3.8, 4.3, T(-205.5, 1.8, -4, 0, -Math.PI / 2, 0), WOOD.b); // (over the bank's brow, where it meets the deck)
  K('lantern-post-dock', T(-200.4, 1.8, -3.2, 0, 0, 0), (m) => s.lanternPost(m, 2.1));
  s.anchor('dockEnd', -200.5, 1.8, -4);
  return s;
}

// ---------------------------------------------------------------- Port Barnacle
export function port(g: G): Site {
  const s = new Site('port', 151); s.nearOnly = SMALL;
  const K = (name: string, m: THREE.Matrix4, code: (m: THREE.Matrix4) => void, tint?: number, proxy = false) => s.piece(name, m, () => code(m), tint, proxy);
  const qy = 3.2, uy = 9;
  // ---- the quay: stone edge, bollards, two piers
  for (let x = -22; x <= 22; x += 4) { const gy = g(x, -183.6); if (gy < 0.4 || Math.abs(x + 8) < 2.8 || Math.abs(x - 9) < 2.8) continue; // (open where a pier meets its stair)
    s.box(4.02, 1.2, 1.6, STONE.a, T(x, Math.max(gy - 0.3, 1.2), -183.6), 0.07); if (x % 8 === 2) s.b.cyl(0.2, 0.26, 0.6, 6, 0x3a3a48, T(x, Math.max(gy + 0.3, 1.8), -183.4)); }
  for (const x of [-8, 9]) K('port-dock', T(x, 1.9, -184.5, 0, 0, 0), (m) => s.dock(15, 2.6, m, 6), undefined, true);
  s.stairs(2.6, qy - 1.9, 3.0, T(-8, 1.9, -184.4, 0, Math.PI, 0), STONE.b).stairs(2.6, qy - 1.9, 3.0, T(9, 1.9, -184.4, 0, Math.PI, 0), STONE.b);
  for (const x of [-9.6, 10.6]) K('lantern-post-dock', T(x, 1.9, -170.2), (m) => s.lanternPost(m, 2.2));
  s.anchor('dockEnd', 9, 1.9, -170.5);
  // a harbour crane and stacked cargo
  K('harbour-crane', T(14.5, qy, -187.5), () => {
    s.post(6, 0.2, T(14.5, qy, -187.5), WOOD.dark, true); s.beam(V(14.5, qy + 6, -187.5), V(14.5, qy + 7.2, -181.5), 0.14).beam(V(14.5, qy + 3.6, -187.5), V(14.5, qy + 6.7, -183.7), 0.09);
    s.rope(V(14.5, qy + 7.2, -181.5), V(14.5, qy + 2.2, -181.5), 0, 0.03);
  });
  K('crate', T(14.5, qy + 1.1, -181.5, 0, 0.5, 0, 1.1, 1.1, 1.1), () => s.crate(1.1, T(14.5, qy + 1.1, -181.5, 0, 0.5, 0), WOOD.b));
  for (const [x, z, r, k] of [[12, -190, 0.2, 1], [13.2, -191, 0.7, 0.8], [12.4, -190.4, 1.1, 0.7], [-13, -188, 0.4, 1], [-14.1, -189.2, 0.1, 0.9], [-16, -194, 0.9, 1], [17, -195, 0.3, 0.9]] as const) K('crate', T(x, qy + (k === 0.7 ? 1 : 0), z, 0, r, 0, k, k, k), () => s.crate(k, T(x, qy + (k === 0.7 ? 1 : 0), z, 0, r, 0), k < 0.9 ? WOOD.pale : WOOD.a));
  for (const [x, z] of [[-12, -190.4], [-11.2, -189.6], [16, -189], [18.4, -192.6], [-17.4, -196.2]] as const) K('barrel', T(x, qy, z), (m) => s.barrel(m, x > 0 ? WOOD.a : WOOD.b));
  // ---- market: stalls with striped awnings where the traders stand
  // market stalls: the kit's stall (render/kit) with its stripes tinted
  K('market-stall', T(-7, qy, -199.6, 0, 0, 0), (m) => s.awning(3.4, 2.4, 2.4, m, 0xfff0d0, 0x3f9a9a), 0x3f9a9a, true);
  K('crate', T(-7.8, qy, -199.9, 0, 0.1, 0, 0.9, 0.9, 0.9), () => s.crate(0.9, T(-7.8, qy, -199.9, 0, 0.1, 0))); K('crate', T(-6.2, qy, -199.9, 0, -0.1, 0, 0.9, 0.9, 0.9), () => s.crate(0.9, T(-6.2, qy, -199.9, 0, -0.1, 0), WOOD.pale));
  for (let i = 0; i < 5; i++) s.b.box(0.5, 0.16, 0.22, [0x7fd0e8, 0xe88a6a, 0xcfd8e8, 0x7fd0e8, 0xffb86a][i], T(-8.1 + i * 0.5, qy + 0.98, -199.8, 0, i * 0.7, 0));
  K('market-stall', T(8, qy, -201.6, 0, 0, 0), (m) => s.awning(3.4, 2.4, 2.4, m, 0xfff0d0, 0xe8483a), 0xe8483a, true);
  K('crate', T(7.2, qy, -201.9, 0, 0, 0, 0.9, 0.9, 0.9), () => s.crate(0.9, T(7.2, qy, -201.9))); K('barrel', T(9.2, qy, -202.0), (m) => s.barrel(m));
  K('market-stall', T(-11.2, qy, -191.6, 0, 0.5, 0, 3.0 / 3.4, 2.3 / 2.4, 2.2 / 2.4), () => s.awning(3.0, 2.2, 2.3, T(-11.2, qy, -191.6, 0, 0.5, 0), 0xfff0d0, 0xe8a84a), 0xe8a84a, true);
  K('sack', T(-11.8, qy, -192), (m) => s.sack(m)); K('sack', T(-10.9, qy, -192.4, 0, 1.2, 0), () => s.sack(T(-10.9, qy, -192.4), 0xc9b890));
  // boatwright's shed: a hull on a slip
  K('boat-shed', T(15.5, qy, -198.4, 0, face(15.5, -198.4, 7, -190), 0), (m) => s.hut(5.2, 4.2, 2.8, m, { roof: 0x4a7ad8, wall: WOOD.pale }), 0x4a7ad8, true);
  // (gap list r3: the target has a handcart under a red tarp here, by the crane)
  K('handcart', T(9.6, qy, -186.6, 0, 0.5, 0), () => { s.b.box(1.5, 0.8, 4.2, WOOD.red, T(9.6, qy + 0.6, -186.6, 0, 0.5, 0.1), { jitter: 0.08 }); s.beam(V(8.6, qy, -187.6), V(9.3, qy + 0.6, -187.2), 0.07).beam(V(10.6, qy, -185.6), V(10.0, qy + 0.6, -186.0), 0.07); });
  // harbour row houses along the back of the quay
  [[-19, -202, 0.25, 0], [-13.5, -206.5, 0.1, 1], [19.5, -204.5, -0.3, 2]].forEach(([x, z, yaw, c]) => house(s, x, g(x, z) - 0.1, z, yaw, 4.4, 3.8, ROOFS[c], true));
  for (const [x, z, r] of [[-3.6, -187, 1], [4.2, -187, 2], [-15.5, -197.5, 0], [12, -205, 4]] as const) K('lantern-post', T(x, qy, z, 0, r, 0), (m) => s.lanternPost(m));
  bunting(s, V(-3.6, qy + 2.6, -187), V(4.2, qy + 2.6, -187), 0.5); bunting(s, V(-15.5, qy + 2.6, -197.5), V(-7, qy + 2.5, -200.6), 0.6); bunting(s, V(12, qy + 2.6, -205), V(8, qy + 2.5, -202.6), 0.4);
  // ---- grand stair up to the town
  const z0 = -205.5, z1 = -214.5;
  s.stairs(5, uy - 0.4 - g(0, z0), z0 - z1, T(0, g(0, z0), z0, 0, Math.PI, 0), STONE.warm);
  for (const sx of [1, -1]) { kitWall(s, 'stair-wall', V(sx * 2.9, g(sx * 2.9, z0) - 1, z0 + 0.5), V(sx * 2.9, g(sx * 2.9, z0) - 1, z1), uy - g(sx * 2.9, z0) + 1.6, 0.7, STONE.a, false, 9.5, 7.4); s.lanternPost(T(sx * 2.9, uy + 0.6, z1 + 0.4, 0, 0, 0), 1.8); }
  // ---- upper town: a plaza, a fountain, tall houses, the Soggy Biscuit
  K('fountain', T(0, uy, -223), () => {
    s.b.cyl(2.6, 2.8, 0.5, 10, STONE.a, T(0, uy - 0.05, -223), { jitter: 0.06 }); s.solidCyl(2.6, 0.5, T(0, uy, -223), 10);
    s.b.lathe([[2.2, 0.45], [2.3, 0.8], [2.0, 0.8], [1.95, 0.5]], 10, STONE.white, T(0, uy, -223), { jitter: 0.05 }).cyl(1.95, 1.95, 0.1, 10, glowc(0x5fd8e8, 0.25), T(0, uy + 0.62, -223));
    s.b.cyl(0.3, 0.5, 2.0, 6, STONE.white, T(0, uy + 0.5, -223), { jitter: 0.05 }).lathe([[0.9, 2.4], [1.0, 2.6], [0.3, 2.3]], 8, STONE.white, T(0, uy, -223)).octa(0.34, 0xffc83a, T(0, uy + 3.3, -223, 0, 0, 0, 1, 1.6, 1));
    s.solidCyl(0.5, 3, T(0, uy, -223), 6);
  });
  const town: [number, number, number, number, number][] = [[-12, -219, 1.2, 4.6, 1], [-13, -228, 1.7, 4.2, 3], [12.5, -220, -1.3, 4.6, 0], [13, -230, -1.8, 4.4, 4], [-6.5, -235, 0.5, 4.0, 5]];
  town.forEach(([x, z, yaw, w, c]) => house(s, x, uy, z, yaw, w, 3.8, ROOFS[c], true));
  // the tavern: wide, with a sign and a deck
  house(s, 7, uy, -233.4, -0.35, 6.4, 4.6, 0xe8483a, true);
  s.post(3.0, 0.08, T(3.4, uy, -229.6)); s.b.box(1.4, 0.8, 0.08, WOOD.pale, T(4.1, uy + 2.5, -229.6, 0, -0.35, 0)).cyl(0.26, 0.26, 0.06, 8, 0xe8c070, T(4.1, uy + 2.5, -229.54, Math.PI / 2, 0, 0));
  K('barrel', T(9.8, uy, -229.6), (m) => s.barrel(m)); K('barrel', T(10.6, uy, -230.4), (m) => s.barrel(m, WOOD.a)); K('crate', T(2.6, uy, -231, 0, 0.6, 0, 0.7, 0.7, 0.7), () => s.crate(0.7, T(2.6, uy, -231, 0, 0.6, 0)));
  for (const [x, z, r] of [[-5, -218, 0], [5, -218.5, 2], [-8.5, -224, 1], [8.5, -225.5, 3], [-2.5, -229.5, 5], [6, -226.5, 4]] as const) K('lantern-post', T(x, uy, z, 0, r, 0), (m) => s.lanternPost(m));
  bunting(s, V(-5, uy + 2.6, -218), V(5, uy + 2.6, -218.5), 0.7); bunting(s, V(-8.5, uy + 2.6, -224), V(-2.5, uy + 2.6, -229.5), 0.6); bunting(s, V(8.5, uy + 2.6, -225.5), V(5, uy + 2.6, -218.5), 0.6);
  // clock tower
  K('clock-tower', T(-16.5, uy, -236), () => {
    s.box(3.2, 11, 3.2, STONE.warm, T(-16.5, uy + 5.5, -236), 0.06); s.b.box(3.6, 0.3, 3.6, STONE.dark, T(-16.5, uy + 11.1, -236));
    s.roofCone(2.9, 3.6, T(-16.5, uy + 11.2, -236, 0, Math.PI / 4, 0), 0x3f9a9a, 4);
    s.b.cyl(1.05, 1.05, 0.12, 10, 0xfff8e8, T(-16.5, uy + 8.6, -234.36, Math.PI / 2, 0, 0)).box(0.08, 0.8, 0.06, 0x2a2440, T(-16.5, uy + 8.95, -234.26, 0, 0, 0.5)).box(0.08, 0.55, 0.06, 0x2a2440, T(-16.3, uy + 8.6, -234.26, 0, 0, -1.3));
  }, 0x3f9a9a);
  // ---- north gate and the road off the edge of the world
  const gy = 14;
  K('gate-arch', T(0, gy - 0.2, -247), (m) => s.arch(4.4, 4.6, 1.4, m, STONE.warm));
  for (const sx of [1, -1]) {
    K('gate-tower', T(sx * 5.6, g(sx * 5.6, -247) - 0.5, -247), (m) => { s.tower(2.4, 8.5, m, STONE.warm, null, 8); s.roofCone(2.5, 2.8, T(sx * 5.6, g(sx * 5.6, -247) + 8, -247), 0xe8483a, 8); }, 0xe8483a, true);
    kitWall(s, 'town-wall', V(sx * 7.6, g(sx * 12, -246) - 1.5, -246.8), V(sx * 17, g(sx * 17, -244) - 1.5, -244), 6, 1.0, STONE.warm, true, 9.81, 6);
    s.b.quad(V(sx * 3.1, gy + 7.8, -246.2), V(sx * 3.1, gy + 5.0, -246.2), V(sx * 3.9, gy + 4.6, -246.2), V(sx * 3.9, gy + 7.8, -246.2), 0xe8483a, true);
  }
  for (let z = -249; z > -279; z -= 3) { const yy = g(0, z); if (yy > 0.5) s.b.box(3.6, 0.16, 2.9, mixc(STONE.warm, 0x000000, (Math.abs(z) % 2) * 0.06), T((z % 2) * 0.1, yy + 0.03, z, 0, (z % 5) * 0.03, 0), { jitter: 0.07 }); }
  s.sign(T(2.8, gy, -250.5, 0, 0.3, 0));
  layBedSolids(s, g, 'port');
  layShoreRocks(s, g, 'port'); // loose blocks at the headland's foot and on the west beach (lane K3, render/cliffRocks.ts)
  return s;
}

// ---------------------------------------------------------------- Skull Cove
export function skullCove(g: G): Site {
  const s = new Site('skull', 161);
  const y = 3;
  // the skull itself: a hollow rock the corsairs carved a face into; the vault door is its mouth
  const sx = 96.6, sz = -74.8, sy = g(94, -72) - 0.6;
  const yaw = face(sx, sz, 90, -67);
  const M = T(sx, sy, sz, 0, yaw, 0);
  const bone = (p: THREE.Vector3) => mixc(0xe8dcc4, 0xb8a888, Math.max(0, Math.min(1, 1 - p.y / 9)));
  // (stone, not boards: the tile rule read the warm grey as timber)
  s.wear(TILE.rock, () => { s.b.ico(5.4, 1, bone, M.clone().multiply(T(0, 6.2, -1.2, 0, 0, 0, 1, 0.95, 1.1)), { jitter: 0.06, wobble: 0.5 });
  s.b.box(6.2, 3.4, 4.6, bone, M.clone().multiply(T(0, 1.9, 1.4)), { jitter: 0.06, wobble: 0.3 }); });
  for (const e of [1, -1]) { s.b.ico(1.25, 0, 0x1a1420, M.clone().multiply(T(e * 2.0, 6.4, 3.5, 0, 0, 0, 1, 1.15, 0.6))); s.b.octa(0.3, glowc(0xff5a3a, 1.4), M.clone().multiply(T(e * 2.0, 6.4, 3.75))); }
  s.b.cone(0.6, 1.3, 3, 0x1a1420, M.clone().multiply(T(0, 4.6, 3.9, Math.PI + 0.25, 0, 0)));
  for (let i = -3; i <= 3; i++) if (Math.abs(i) > 1) {
    // a tooth: a stained root, a worn crown a little out of line, one of them chipped short
    const h = i === 2 ? 0.72 : 1.0 + 0.12 * Math.abs(i % 2), lean = i * 0.03;
    s.wear(TILE.rock, () => { s.b.cyl(0.4, 0.3, 0.34, 6, 0xb99a6a, M.clone().multiply(T(i * 0.78, 3.42, 3.72, 0, 0.5 * i, lean))).cyl(0.24, 0.38, h, 6, 0xf0e2c0, M.clone().multiply(T(i * 0.78 + lean, 3.42 - h, 3.74, 0, 0.5 * i, lean)), { jitter: 0.06 }); });
  }
  s.solid(1.6, 4, 4.6, M.clone().multiply(T(-2.4, 2, 1.4))).solid(1.6, 4, 4.6, M.clone().multiply(T(2.4, 2, 1.4))).solid(6.4, 4, 1.0, M.clone().multiply(T(0, 2, -1.4))).solid(6.4, 6, 6, M.clone().multiply(T(0, 7, 0.4)));
  { const p = V(0, 6.4, 4.2).applyMatrix4(M); s.light(p.x, p.y, p.z, 0xff6a3a, 8); }
  // corsair camp on the pad
  s.tent(2.8, 3.4, 1.9, T(86.5, y, -62.5, 0, face(86.5, -62.5, 91, -66), 0), 0x4a4458, 0xe8483a);
  s.tent(2.6, 3.2, 1.8, T(94.5, y, -60.5, 0, face(94.5, -60.5, 91, -66), 0), 0x4a4458, 0xffc83a);
  s.campfire(T(91, y, -64.4), false);
  // palisade with a gap toward the beach, torches, the black flag
  const ring: [number, number][] = [[84, -70], [83, -64], [85, -58.5], [90, -56.5], [96, -57], [99.5, -61]];
  for (let i = 0; i < ring.length - 1; i++) { if (i === 2) continue; const [ax, az] = ring[i], [bx, bz] = ring[i + 1]; const n = Math.round(Math.hypot(bx - ax, bz - az) / 0.55); for (let k = 0; k <= n; k++) { const px = ax + ((bx - ax) * k) / n, pz = az + ((bz - az) * k) / n, hh = 2.2 + ((k * 7) % 3) * 0.25; s.b.cyl(0.02, 0.2, hh, 5, k % 2 ? WOOD.dark : WOOD.b, T(px, g(px, pz) - 0.2, pz), { jitter: 0.08 }); } s.solid(0.4, 2.6, Math.hypot(bx - ax, bz - az), T((ax + bx) / 2, g((ax + bx) / 2, (az + bz) / 2) + 1.2, (az + bz) / 2, 0, Math.atan2(bx - ax, bz - az), 0)); }
  s.post(7, 0.12, T(88.6, y, -68.6), WOOD.dark, true);
  s.b.quad(V(88.6, y + 6.9, -68.6), V(88.6, y + 5.3, -68.6), V(91.0, y + 5.4, -68.2), V(91.0, y + 6.8, -68.2), 0x1a1420, true).ico(0.28, 0, 0xfff4dc, T(89.8, y + 6.2, -68.36, 0, 0, 0, 1, 1, 0.3));
  for (const [x, z] of [[85.6, -58.2], [99.2, -62.2], [93.2, -70.4]] as const) s.lanternPost(T(x, g(x, z), z, 0, x, 0), 2.3, 0xff9a4a);
  // loot: chests of nothing, crates, a cage
  s.crate(0.9, T(87.4, y, -67.6, 0, 0.4, 0)).crate(0.7, T(87.6, y + 0.9, -67.5, 0, 1.0, 0), WOOD.pale).barrel(T(95.6, y, -65.6)).barrel(T(96.4, y, -64.9), WOOD.a).sack(T(89.6, y, -61.2));
  for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.283; s.b.box(0.06, 1.7, 0.06, 0x3a3a48, T(96.6 + Math.cos(a) * 0.8, y + 0.85, -68.6 + Math.sin(a) * 0.8)); }
  s.b.cyl(0.9, 0.9, 0.1, 7, 0x3a3a48, T(96.6, y + 1.7, -68.6)).cyl(0.9, 0.9, 0.1, 7, 0x3a3a48, T(96.6, y, -68.6));
  // a jetty for the brave
  s.dock(10, 2, T(88, 1.7, -56.5, 0, face(88, -56.5, 84, -44), 0), 5);
  return s;
}

// ---------------------------------------------------------------- Emberpeak
export function emberpeak(g: G): Site {
  const s = new Site('ember', 171);
  // landing: a charred dock, warning banners, the start of the pilgrim stair
  const y = 5;
  s.dock(14, 2.4, T(143, 1.8, 22, 0, -Math.PI / 2, 0), 6);
  s.stairs(2.4, y - 1.8, 4.5, T(136.5, 1.8, 22, 0, Math.PI / 2, 0), STONE.dark); // (out where the bank meets the deck)
  s.anchor('dockEnd', 129.5, 1.8, 22);
  for (const [x, z, r] of [[147, 17.5, 0], [147, 26.5, 2], [155.5, 19, 4]] as const) { s.post(4.2, 0.1, T(x, y, z), 0x3a3a48, true); s.b.quad(V(x, y + 4.1, z), V(x, y + 1.6, z), V(x + Math.cos(r) * 0.9, y + 1.3, z + Math.sin(r) * 0.9), V(x + Math.cos(r) * 0.9, y + 4.1, z + Math.sin(r) * 0.9), 0xe8483a, true); }
  s.tent(2.8, 3.2, 1.8, T(153, y, 27.5, 0, face(153, 27.5, 150, 22), 0), 0xe8dcc0, 0xe8483a);
  s.campfire(T(150.5, y, 23.5), false);
  s.crate(0.8, T(155.4, y, 24.2, 0, 0.4, 0)).barrel(T(146.4, y, 25.6)).sack(T(152.2, y, 18.4));
  // pilgrim markers up the mountain: stone lanterns that burn orange
  const path: [number, number][] = [[160, 20], [168, 15], [176, 12], [183, 14], [189, 9], [194, 3], [199, 6]];
  for (const [x, z] of path) { const gy = g(x, z); s.b.cyl(0.3, 0.4, 1.3, 5, 0x3a3440, T(x, gy - 0.1, z), { jitter: 0.07 }).box(0.6, 0.5, 0.6, glowc(0xff8a3a, 1.3), T(x, gy + 1.45, z)).cone(0.55, 0.45, 4, 0x3a3440, T(x, gy + 1.7, z, 0, Math.PI / 4, 0)); s.light(x, gy + 1.5, z, 0xff8a3a, 8); s.solidCyl(0.4, 1.9, T(x, gy, z), 5); }
  // the summit shrine around the Ember Heart
  const hx = 213, hz = 5, hy = g(hx, hz);
  // (Cindermaw's arena: the floor is kept clear, and the horns that stood round the Heart stand round him, at the wall)
  s.b.cyl(2.2, 2.6, 0.5, 8, 0x2a2430, T(hx, hy - 0.42, hz), { jitter: 0.05 });
  for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.283 + 0.3, r = 14.1; s.b.cone(0.7, 4.5 + (i % 2) * 1.6, 5, (p) => mixc(0x2a2430, 0xff6a2a, Math.min(1, Math.max(0, p.y - hy - 1.4) * 0.26)), T(hx + Math.cos(a) * r, hy + 0.2, hz + Math.sin(a) * r, Math.cos(a) * -0.18, 0, Math.sin(a) * 0.18), { jitter: 0.08 }); s.solidCyl(0.6, 3, T(hx + Math.cos(a) * r, hy, hz + Math.sin(a) * r), 5); }
  s.light(hx, hy + 2, hz, 0xff7a2a, 16);
  // ---- the east road: an obsidian causeway off the edge of the world
  for (let x = 236; x < 280; x += 3.2) { const z = 5 + Math.sin(x * 0.13) * 3, gy = g(x, z); if (gy > 0.4) s.b.box(3.0, 0.2, 3.4, mixc(0x3a3440, 0x000000, (Math.floor(x) % 2) * 0.1), T(x, gy + 0.04, z, 0, (x % 7) * 0.05, 0), { jitter: 0.08 }); }
  const ax = 247, az = 5 + Math.sin(ax * 0.13) * 3;
  s.arch(4.0, 4.2, 1.3, T(ax, g(ax, az) - 0.3, az, 0, Math.PI / 2, 0), 0x3a3440);
  for (const e of [1, -1]) s.b.box(0.6, 0.6, 0.6, glowc(0xff8a3a, 1.3), T(ax, g(ax, az) + 4.6, az + e * 2.9));
  s.sign(T(ax - 2.5, g(ax - 2.5, az + 3), az + 3, 0, 1.2, 0));
  return s;
}

// ---------------------------------------------------------------- Halo Atoll, Twin Palms, Hermit
/** A hammock slung from `a` to `c`: a striped cloth hollowed both ways, a hem, and cords drawn together at each post. */
function hammock(s: Site, a: THREE.Vector3, c: THREE.Vector3): void {
  const N = 12, K = 6, d = c.clone().sub(a), L = Math.hypot(d.x, d.z), nx = -d.z / L, nz = d.x / L;
  const at = (i: number, k: number): THREE.Vector3 => { const u = 0.17 + (0.66 * i) / N, v = (k / K) * 2 - 1, e = Math.sin(((i / N) * 0.86 + 0.07) * Math.PI), w = 0.2 + 0.36 * e; return a.clone().addScaledVector(d, u).add(V(nx * v * w, -3.6 * u * (1 - u) - 0.24 * (1 - v * v) * e, nz * v * w)); };
  s.wear(TILE.sailcloth, () => { for (let i = 0; i < N; i++) for (let k = 0; k < K; k++) s.b.quad(at(i, k), at(i + 1, k), at(i + 1, k + 1), at(i, k + 1), i % 3 === 1 ? 0xf6e6c4 : k === 0 || k === K - 1 ? 0xb8362c : 0xe8583e, true); });
  for (const [i, p] of [[0, a], [N, c]] as const) for (let k = 0; k <= K; k += 2) s.b.tube([at(i, k), p], 0.014, 0.014, 3, WOOD.rope);
}
/** A rowboat keel up on the grass: overlapping strakes, a rail, a keel and a mend (it was one teal box, tiled like a roof). */
function upturnedBoat(s: Site, m: THREE.Matrix4): void {
  const N = 9, K = 4, at = (i: number, k: number, side: number, out = 0): THREE.Vector3 => {
    const t = i / N, wide = i === N ? 0.04 : 0.74 * Math.pow(Math.sin(Math.min(1, t < 0.5 ? 0.55 + t : (1 - t) * 2.1) * Math.PI * 0.5), 0.8), a = (k / K) * Math.PI * 0.5;
    return V(side * (wide * Math.cos(a * 0.94) + out * Math.cos(a)), (0.7 + 0.12 * Math.abs(t - 0.4)) * Math.sin(a) + out * Math.sin(a), -1.7 + 3.4 * t + 0.16 * t * Math.cos(a)).applyMatrix4(m);
  };
  s.wear(TILE.planks, () => {
    for (const side of [1, -1]) for (let k = 0; k < K; k++) for (let i = 0; i < N; i++) {
      const c = k === 0 ? 0xe9c06a : [0x3f9a9a, 0x55adaa, 0x3a8c92][(k + (i > 5 ? 1 : 0)) % 3];
      // (each strake stands a finger proud of the one over it along its lower edge)
      s.b.quad(at(i, k, side, 0.045), at(i + 1, k, side, 0.045), at(i + 1, k + 1, side, 0.005), at(i, k + 1, side, 0.005), c, true);
      s.b.quad(at(i, k, side, 0.045), at(i + 1, k, side, 0.045), at(i + 1, k, side, -0.01), at(i, k, side, -0.01), 0x2a5f66, true);
    }
    for (let k = 0; k < K; k++) s.b.quad(at(0, k, 1), at(0, k + 1, 1), at(0, k + 1, -1), at(0, k, -1), k ? 0x3a8c92 : 0xe9c06a, true);
  });
  const ridge = (i: number, up: number): THREE.Vector3 => at(i, K, 1, up);
  s.b.tube([ridge(0, 0.04), ridge(4, 0.05), ridge(N - 1, 0.04), at(N, 1, 1, 0.03)], 0.05, 0.04, 5, WOOD.pale);
  s.b.quad(at(3, 1.2, 1, 0.055), at(5, 1.3, 1, 0.055), at(5, 2.3, 1, 0.05), at(3, 2.2, 1, 0.05), WOOD.pale, true);
}
export function atoll(g: G): Site {
  const s = new Site('atoll', 181);
  const x = 70, z = 105, y = 1.8;
  // bell platform: a ring of white stone with four leaning columns
  s.piece('bell-plinth', T(x, y, z), () => {
    s.b.cyl(3.6, 3.9, 0.5, 10, STONE.white, T(x, y - 0.35, z), { jitter: 0.06 }); s.solidCyl(3.6, 0.15, T(x, y, z), 10);
    for (let i = 0; i < 4; i++) { const a = (i / 4) * 6.283 + 0.78; s.column(3.4 - (i % 2) * 1.2, 0.3, T(x + Math.cos(a) * 3.0, y, z + Math.sin(a) * 3.0, 0, a, i === 2 ? 0.08 : 0), STONE.white, i % 2 === 1); }
  });
  s.crystalLamp(T(x + 2.2, y, z - 2.0), 0x7ffff0, 0.8);
  // the floor under the bell is laid as a tide dial (it was one blank disc of eight metres): a ring of slabs, a
  // band of sea-green, and a star with a long point for each quarter of the sky
  {
    const top = y + 0.17, at = (r: number, a: number, up = 0) => V(x + Math.sin(a) * r, top + up, z + Math.cos(a) * r), N = 16;
    const lay = (r0: number, r1: number, a0: number, a1: number, c: number, up = 0) => s.b.quad(at(r0, a0, up), at(r1, a0, up), at(r1, a1, up), at(r0, a1, up), c);
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * 6.2832 + 0.012, a1 = ((i + 1) / N) * 6.2832 - 0.012;
      lay(1.62, 2.62, a0, a1, [0xe9dfca, 0xd6c8ae, 0xe2d6be, 0xcdbfa6][(i * 3) % 4]);
      lay(1.32, 1.56, a0, a1, i % 2 ? 0x2f8f9a : 0x46aeb0);
      lay(0.02, 1.26, a0, a1, i % 2 ? 0xdccfb6 : 0xd0c2a8);
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 6.2832, L = i % 2 ? 0.86 : 1.5, w = i % 2 ? 0.3 : 0.39, up = i % 2 ? 0.012 : 0.02;
      s.b.quad(at(0, a, up), at(w * 0.62, a - w, up), at(L, a, up), at(w * 0.62, a, up), i % 2 ? 0x3a7f96 : 0xf0b64a);
      s.b.quad(at(0, a, up), at(w * 0.62, a, up), at(L, a, up), at(w * 0.62, a + w, up), i % 2 ? 0x2a6076 : 0xb9782a);
    }
  }
  // twin palms hammock
  // (in the atoll's frame, so what one isle moves and the other does not is made up here)
  const hx = -8 + moveOf('twinpalms')[0] - moveOf('atoll')[0], hz = 128 + moveOf('twinpalms')[1] - moveOf('atoll')[1], hy = g(hx, hz);
  // (it hung about the zip line's post, which went through it: its own two posts stand clear of that now)
  { const z0 = hz - 2.3, y0 = g(hx, z0); hammock(s, V(hx - 1.75, y0 + 1.75, z0 - 0.3), V(hx + 1.75, y0 + 1.75, z0 + 0.4));
    s.post(2.3, 0.09, T(hx - 1.72, y0 - 0.2, z0 - 0.3, 0, 0, 0.12), WOOD.drift, true).post(2.3, 0.09, T(hx + 1.72, y0 - 0.2, z0 + 0.4, 0, 0, -0.12), WOOD.drift, true); }
  s.crate(0.6, T(hx + 0.4, hy, hz + 2.0, 0, 0.5, 0)).lanternPost(T(hx - 2.6, hy, hz + 1.4, 0, 1, 0), 1.9);
  // the Coral Gardens' seaward slope steps down in broad stone shelves (lane K2's rock library; render/deepRocks.ts)
  for (const p of reefPlan(g)) s.piece(p.name, p.m, () => {}, p.tint);
  return s;
}

export function hermit(g: G): Site {
  const s = new Site('hermit', 191);
  const x = -208, z = 198, y = g(x, z);
  // a shack made of half a rowboat
  s.hut(3.4, 3.0, 2.1, T(x - 3.5, g(x - 3.5, z - 3), z - 3, 0, face(x - 3.5, z - 3, x, z), 0), { roof: 0xb8483a, wall: WOOD.drift, thatch: true });
  upturnedBoat(s, T(x + 3.6, y + 0.32, z - 2.6, 0.1, 0.4, 0.08)); s.solid(1.6, 1.6, 3.2, T(x + 3.6, y + 0.6, z - 2.6, 0, 0.4, 0));
  s.campfire(T(x + 1.2, y, z + 1.8));
  // Gerald's pen: a tiny fence of shells and sticks
  for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283; s.b.cyl(0.03, 0.04, 0.5, 4, WOOD.drift, T(x - 2.4 + Math.cos(a) * 1.0, g(x - 2.4, z + 2.6), z + 2.6 + Math.sin(a) * 1.0, 0, 0, Math.sin(i) * 0.2)); }
  s.sign(T(x - 3.9, g(x - 3.9, z + 2.6), z + 2.6, 0, 1.3, 0));
  s.rack(T(x + 4.2, g(x + 4.2, z + 2.4), z + 2.4, 0, -0.6, 0)).barrel(T(x - 1.2, y, z - 3.6)).lanternPost(T(x + 2.6, g(x + 2.6, z - 0.6), z - 0.6, 0, 2, 0), 2.1);
  s.dock(8, 1.8, T(x + 5, 1.6, z + 5, 0, face(x + 5, z + 5, x + 12, z + 14), 0), 4);
  return s;
}

// ---------------------------------------------------------------- Mossback
export function mossback(g: G): Site {
  const s = new Site('mossback', 201);
  // landing: explorers' camp
  const y = 3;
  s.dock(13, 2.2, T(-3, 1.8, 163.5, 0, Math.PI, 0), 5); s.stairs(2.2, y - 1.8, 3, T(-3, 1.8, 163.6, 0, 0, 0), WOOD.b);
  s.anchor('dockEnd', -3, 1.8, 151);
  s.tent(2.8, 3.4, 1.9, T(-8, y, 174, 0, face(-8, 174, -3, 172), 0), 0xe8dcc0, 0x6ab84a);
  s.campfire(T(-2.4, y, 173.4), false);
  s.crate(0.8, T(2.4, y, 170.4, 0, 0.3, 0)).crate(0.7, T(2.6, y + 0.8, 170.5, 0, 0.9, 0), WOOD.pale).barrel(T(3.6, y, 174.6)).sack(T(-6.2, y, 169.6));
  s.lanternPost(T(0.8, y, 167.4, 0, 1, 0)).lanternPost(T(-7.4, y, 168.6, 0, 3, 0));
  s.sign(T(1.6, y, 177.6, 0, 0.2, 0));
  // the ruins on the plateau: a stepped temple, broken colonnade, mossy arches
  const rx = 4, rz = 205, ry = 16;
  const moss = (c: number) => (p: THREE.Vector3) => mixc(c, 0x5a9a4a, Math.max(0, Math.min(0.7, 0.75 - (p.y - ry) * 0.16 + Math.sin(p.x * 2.3 + p.z * 1.7) * 0.25)));
  for (let k = 0; k < 4; k++) { const w = 13 - k * 2.8; s.box(w, 1.3, w, moss(k % 2 ? STONE.b : STONE.a), T(rx, ry + 0.65 + k * 1.3, rz + 3), 0.07); }
  // the stair climbs the tiers to the top one (it used to stand clear of them and end in the air)
  s.stairs(3.2, 5.2, 6.2, T(rx, ry, rz - 5.5, 0, 0, 0), STONE.warm);
  // shrine on top: four pillars and a cracked roof slab, something glowing inside
  for (const [dx, dz] of [[1.5, 1.5], [-1.5, 1.5], [1.5, -1.5], [-1.5, -1.5]]) s.column(3.2, 0.3, T(rx + dx, ry + 5.2, rz + 3 + dz), STONE.white, false);
  s.box(4.6, 0.5, 4.6, moss(STONE.a), T(rx, ry + 8.95, rz + 3, 0.04, 0.3, 0.03), 0.07);
  s.crystalLamp(T(rx, ry + 5.2, rz + 3), 0x9aff8a, 1.0);
  // colonnade leading in
  for (let i = 0; i < 5; i++) for (const e of [1, -1]) { const broken = (i * 3 + (e > 0 ? 1 : 0)) % 4 === 0; s.column(broken ? 1.6 + i * 0.3 : 4.2, 0.36, T(rx + e * 3.4, ry, rz - 13 - i * 2.6 + 12, 0, i, broken ? 0.1 : 0), STONE.white, broken); }
  s.arch(3.4, 3.8, 1.0, T(rx, ry, rz - 9.4 - 0.2, 0, 0, 0), STONE.a);
  s.arch(3.0, 3.2, 0.9, T(-1.2, g(-1.2, 217.4), 217.4, 0, 0, 0.04), STONE.b);
  // toppled drum sections and a great stone face half buried
  for (const [dx, dz, r] of [[-6.2, -4, 0.3], [7.4, -2.2, 1.4], [8.2, 7.6, 0.8], [-4.4, 9.6, 2.2]] as const) { s.b.cyl(0.45, 0.45, 1.3, 7, STONE.white, T(rx + dx, ry + 0.45, rz + dz, Math.PI / 2, r, 0), { jitter: 0.07 }); s.solid(1.3, 0.9, 0.9, T(rx + dx, ry + 0.45, rz + dz, 0, r, 0)); }
  s.b.ico(2.2, 1, moss(STONE.a), T(rx + 9.2, ry + 0.9, rz - 6.4, 0.3, -0.6, 0.2, 1, 1.25, 0.9), { jitter: 0.06, wobble: 0.2 });
  s.b.box(0.5, 0.25, 0.2, 0x1a1420, T(rx + 8.0, ry + 1.9, rz - 5.2, 0.3, -0.6, 0.2)).box(0.5, 0.25, 0.2, 0x1a1420, T(rx + 9.4, ry + 2.1, rz - 4.5, 0.3, -0.6, 0.2));
  s.solidCyl(2.2, 3, T(rx + 9.2, ry, rz - 6.4), 7);
  // ---- the south road: a vine-hung causeway and gate
  for (let z = 240; z < 280; z += 3.1) { const x = -2 + Math.sin(z * 0.11) * 2.5, gy = g(x, z); if (gy > 0.4) {
    if (g(x, z - 1.4) - g(x, z + 1.4) < 0.5) { s.b.box(3.2, 0.18, 2.9, moss(STONE.a), T(x, gy + 0.04, z, 0, (z % 5) * 0.04, 0), { jitter: 0.08 }); continue; }
    // where it climbs into the glade: small sunken treads, each lying in the slope (a level slab stood out of it like a shelf)
    for (let k = 0; k < 4; k++) { const tz = z - 1.15 + k * 0.76, e = (k * 7 + Math.floor(z)) % 3 - 1; for (const [ox, w] of [[-0.62 + e * 0.12, 1.15], [0.66 + e * 0.1, 1.2]] as const) { const px = x + ox, pz = tz + ox * 0.12; s.b.box(w, 0.2, 0.52, moss(k % 2 ? STONE.a : STONE.b), T(px, g(px, pz) + 0.02, pz, 0.12, ox * 0.2, 0), { jitter: 0.06 }); } }
  } }
  const az = 248, ax = -2 + Math.sin(az * 0.11) * 2.5;
  s.arch(4.0, 4.4, 1.3, T(ax, g(ax, az) - 0.3, az, 0, 0, 0), STONE.a);
  for (const e of [1, -1]) s.crystalLamp(T(ax + e * 3.9, g(ax + e * 3.9, az), az - 0.6), 0x9aff8a, 0.8);
  s.sign(T(ax + 2.8, g(ax + 2.8, az - 3), az - 3, 0, 0.3, 0));
  return s;
}

// ---------------------------------------------------------------- the four corners and the Crown Stones
export function corners(g: G): Site {
  const s = new Site('corners', 211);
  // Stormwatch: a lightning spire of dark stone and copper, 60 m tall
  { const { x, z } = ISLES.stormwatch, y = g(x, z);
    // (kit: each stage is courses of dressed blocks, tinted slate, teal, slate; the code tower casts for it)
    s.piece('storm-stage', T(x, y - 1, z, 0, 0, 0, 4.2, 16, 4.2), () => s.tower(4.2, 16, T(x, y - 1, z), STONE.keep, null, 8), STONE.keep, true);
    s.piece('storm-stage', T(x, y + 15, z, 0, 0.3, 0, 3.0, 18, 3.0), () => s.tower(3.0, 18, T(x, y + 15, z), STONE.keep2, 0x3f9a9a, 8), 0x3f9a9a, true);
    s.piece('storm-stage', T(x, y + 33, z, 0, 0.7, 0, 1.9, 16, 1.9), () => s.tower(1.9, 16, T(x, y + 33, z), STONE.keep, null, 7), STONE.keep, true);
    s.piece('storm-collar', T(x, y + 15, z, 0, 0, 0, 3.6, 1, 3.6), () => s.b.cyl(4.0, 3.4, 0.5, 8, STONE.dark, T(x, y + 15, z))); s.piece('storm-collar', T(x, y + 33, z, 0, 0, 0, 2.6, 1, 2.6), () => s.b.cyl(2.9, 2.5, 0.5, 8, STONE.dark, T(x, y + 33, z)));
    s.b.cone(1.9, 5, 7, 0xd98a4a, T(x, y + 49, z), { jitter: 0.06 }).cyl(0.07, 0.12, 9, 4, 0xd98a4a, T(x, y + 53, z)).octa(0.7, glowc(0xbfe8ff, 1.6), T(x, y + 62.5, z, 0, 0, 0, 1, 1.5, 1));
    for (let i = 0; i < 4; i++) { const a = (i / 4) * 6.283 + 0.4; s.b.tube([V(x + Math.cos(a) * 1.9, y + 49, z + Math.sin(a) * 1.9), V(x + Math.cos(a) * 5.5, y + 44, z + Math.sin(a) * 5.5), V(x + Math.cos(a) * 6.5, y + 46.5, z + Math.sin(a) * 6.5)], 0.1, 0.05, 4, 0xd98a4a); s.b.octa(0.3, glowc(0xbfe8ff, 1.4), T(x + Math.cos(a) * 6.5, y + 47, z + Math.sin(a) * 6.5)); }
    s.light(x, y + 62, z, 0xbfe8ff, 30, true);
    s.b.box(1.2, 2.2, 0.3, 0x2a2440, T(x, y + 0.6, z + 4.2));
    for (let i = 0; i < 5; i++) { const a = 1 + i * 0.9; s.b.box(0.5, 0.8, 0.2, glowc(0xbfe8ff, 0.6), T(x + Math.sin(a) * (3.5 - i * 0.35), y + 6 + i * 7, z + Math.cos(a) * (3.5 - i * 0.35), 0, a, 0)); }
  }
  // Last Light: a bell tower with a brazier, the last bell before the dark water
  { const { x, z } = ISLES.lastlight, y = g(x, z);
    // four piers of dressed blocks, wide and narrow courses by turns, on a footing, tied by round braces under the floor
    for (const [dx, dz] of [[2.2, 2.2], [-2.2, 2.2], [2.2, -2.2], [-2.2, -2.2]]) {
      s.solid(1.1, 14, 1.1, T(x + dx, y + 6.5, z + dz));
      const low = Math.min(g(x + dx - 0.6, z + dz), g(x + dx + 0.6, z + dz), g(x + dx, z + dz - 0.6), g(x + dx, z + dz + 0.6)) - 0.5, foot = Math.max(y, g(x + dx, z + dz)) + 0.55;
      s.b.box(1.62, foot - low, 1.62, STONE.a, T(x + dx, (low + foot) / 2, z + dz), { jitter: 0.05 });
      for (let i = 0; i < 12; i++) { const h = (y + 13.5 - foot) / 12, wide = i % 2 ? 1.02 : 1.16; s.b.box(wide, h - 0.05, wide, i % 3 ? STONE.white : STONE.a, T(x + dx, foot + h * (i + 0.5), z + dz, 0, ((i * 7) % 5 - 2) * 0.012, 0), { jitter: 0.07 }); }
      for (const [ax, az] of [[-Math.sign(dx), 0], [0, -Math.sign(dz)]]) s.b.tube([V(x + dx + ax * 0.4, y + 10.6, z + dz + az * 0.4), V(x + dx + ax * 0.85, y + 12.2, z + dz + az * 0.85), V(x + dx + ax * 2.1, y + 13.3, z + dz + az * 2.1)], 0.22, 0.2, 5, WOOD.dark, { jitter: 0.07 });
    }
    s.box(6.4, 0.7, 6.4, STONE.a, T(x, y + 13.8, z), 0.06); s.roofCone(4.9, 4.4, T(x, y + 14.1, z, 0, Math.PI / 4, 0), 0x4a7ad8, 4);
    s.solidSlab([[-3.4, 14.1, 3.4], [3.4, 14.1, 3.4], [-0.3, 18.2, 0.3], [0.3, 18.2, 0.3], [-0.3, 18.2, -0.3], [0.3, 18.2, -0.3], [-3.4, 14.1, -3.4], [3.4, 14.1, -3.4]].map(([a, b, c]) => [x + a, y + b, z + c] as const)); // (its roof turns you off: nobody stands inside the slates)
    s.b.cyl(1.0, 0.6, 0.6, 7, 0x3a3a48, T(x, y + 18.4, z)).octa(0.8, glowc(0xffc23a, 1.6), T(x, y + 19.6, z, 0, 0, 0, 1, 1.4, 1));
    s.light(x, y + 19.5, z, 0xffc23a, 28, true);
    s.b.cyl(3.6, 4.0, 0.5, 8, STONE.a, T(x, y - 0.3, z), { jitter: 0.07 });
  }
  // Kraken's Teeth: the masts of three ships that tried
  { const { x, z } = ISLES.teeth;
    for (const [dx, dz, h, rx, rz] of [[6, 4, 13, 0.25, 0.1], [-7, -3, 10, -0.2, 0.3], [2, -9, 15, 0.1, -0.28]] as const) { const gy = g(x + dx, z + dz); s.b.cyl(0.16, 0.3, h, 6, WOOD.dark, T(x + dx, gy - 1.5, z + dz, rx, 0, rz), { jitter: 0.07 }); const top = V(0, h * 0.7, 0).applyMatrix4(T(x + dx, gy - 1.5, z + dz, rx, 0, rz)); s.b.cyl(0.07, 0.07, 5, 4, WOOD.dark, T(top.x - 2.5, top.y, top.z, 0, 0, -Math.PI / 2 + rz)); s.b.quad(top.clone().add(V(-2.2, 0, 0)), top.clone().add(V(1.6, 0, 0)), top.clone().add(V(1.2, -2.6, 0.5)), top.clone().add(V(-1.8, -1.6, 0.4)), 0x8a8478, true); }
  }
  return s;
}

export function crownStones(g: G): Site {
  const s = new Site('crown', 221);
  // nine standing stones in a ring over the Throne of Tides, each with one lit rune
  const R = 50;
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * 6.283, x = Math.sin(a) * R, z = Math.cos(a) * R;
    const gy = Math.max(-32, g(x, z)), hh = 15 + (i % 3) * 2.5, base = gy - 2;
    const M = T(x, base, z, Math.cos(a) * 0.05, -a, Math.sin(i * 2.1) * 0.05);
    // (kit: four dressed faces with pale chipped arrises, a diamond rune cut into the face toward the ring and the
    // one away from it, moss and a vine where the tide reaches; the piece hangs from the shaft's shoulder)
    s.piece('crown-obelisk', M.clone().multiply(T(0, hh - base + 1, 0)), () => {
      s.b.cyl(1.5, 2.6, hh - base + 1, 6, (p) => mixc(0x6c7488, 0x8a94ac, Math.max(0, Math.min(1, p.y / 14))), M, { jitter: 0.08, wobble: 0.35 });
      s.b.cone(1.55, 3.2, 6, 0x8a94ac, M.clone().multiply(T(0, hh - base + 1, 0, 0, 0, 0)), { jitter: 0.08, wobble: 0.25 });
      s.b.box(0.9, 2.2, 0.14, glowc(0x7ffff0, 1.2), M.clone().multiply(T(0, hh - base - 4, -1.72, 0.03, 0, 0)));
      s.b.box(1.5, 0.14, 0.14, glowc(0x7ffff0, 1.2), M.clone().multiply(T(0, hh - base - 3.4 + (i % 3) * 0.5, -1.72)));
    }, undefined, true);
    // the shaft ends 32 m down, over the drop to the Throne, where there is no bed to stand on: cut off flat it hung in
    // the water like a box. It goes on as the rock it was dressed from, broken to a point, a vein of its light in the break
    const cut = hh - base - 31, dark = (p: THREE.Vector3): THREE.Color => mixc(0x3f6a6a, 0x7f9a9c, Math.max(0, Math.min(1, (p.y + 30) / 20)));
    for (const [y0, len, r0, r1, turn, off] of [[cut + 0.9, 4.6, 2.9, 2.35, 0.5, 0], [cut - 3.2, 6.4, 2.5, 1.5, 1.1, 0.25], [cut - 9, 7.5, 1.6, 0.7, 1.9, -0.2], [cut - 16, 5.5, 0.75, 0.06, 2.6, 0.1]]) s.b.cyl(r0, r1, len, 6, dark, M.clone().multiply(T(off, y0 - len, off * 0.7, 0, turn, 0)), { jitter: 0.1, wobble: 0.35 });
    s.b.box(0.16, 5.2, 0.16, glowc(0x7ffff0, 0.9), M.clone().multiply(T(0.3, cut - 4.5, -2.0, 0.16, 0, 0.2)));
    s.solidCyl(2.0, hh - base + 3, T(x, base, z), 6);
    const p = V(0, hh - base - 4, -2.2).applyMatrix4(M); s.light(p.x, p.y, p.z, 0x7ffff0, 12, false);
  }
  return s;
}

// ---------------------------------------------------------------- the west road (Stiltwick side)
export function westRoad(g: G): Site {
  const s = new Site('westroad', 231);
  // a plank causeway on stilts across the shallows to the edge of the world
  let px = -233.5, py = 4.0;
  for (let x = -236; x > -281; x -= 4) {
    const z = -4 + Math.sin(x * 0.12) * 2.5, gy = Math.max(-7, g(x, z)), y = Math.max(2.4, gy + 0.3);
    s.deck(2.4, 4.3, T(x, y, z, 0, Math.PI / 2 + Math.cos(x * 0.12) * 0.25, 0), x % 8 ? WOOD.a : WOOD.b);
    for (const e of [1, -1]) s.post(y - gy + 1.2, 0.13, T(x, gy - 0.6, z + e * 1.1));
    if (Math.round(x) % 12 === 0) s.lanternPost(T(x, y, z + 1.0, 0, 0, 0), 2.0);
    px = x; py = y;
  }
  void px; void py;
  const ax = -248, az = -4 + Math.sin(ax * 0.12) * 2.5, ay = Math.max(2.4, Math.max(-7, g(ax, az)) + 0.3);
  for (const e of [1, -1]) s.post(5.2, 0.2, T(ax, ay - 1, az + e * 1.9), WOOD.dark, true);
  s.beam(V(ax, ay + 4.0, az - 2.4), V(ax, ay + 4.0, az + 2.4), 0.16); s.beam(V(ax, ay + 3.3, az - 2.1), V(ax, ay + 3.3, az + 2.1), 0.1);
  s.b.box(0.1, 0.7, 1.9, WOOD.pale, T(ax, ay + 3.65, az));
  bunting(s, V(ax, ay + 4.0, az - 1.9), V(ax + 8, ay + 2.0, az + 0.6), 0.5);
  return s;
}
