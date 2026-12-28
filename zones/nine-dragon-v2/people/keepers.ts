// Who keeps the city's own counters: the tea carts, the noodle counters, the smiths and the tailors, wherever that game says that nobody of the place
// stands there (`keepers` in its src/districts/*/zone.ts). One body for each of the four, as there: the kit's own body and clothes, a finished head
// (src/faces/heads), the way it stands, and what it says as one comes up. What they sell isn't here, so neither are their thanks.
// That game has a smith more, for a place that names no keeper. In the city every place with a smith names one, so there it is always the second.
import { readdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';
import { MeshoptSimplifier } from 'meshoptimizer';
import { Quaternion, Vector3 } from 'three';
import { person, type Bone, type Ground } from '@engine2/sdk/life';
import { MIDDLE } from '../shaders/common.ts';
import { unpacker } from '../tools/unpack.ts';
import { shows, type Into } from './crowd.ts';
import type { Lit, V3 } from './light.ts';
import { CLOTH, clamp, HAIR, LOCK, PAINTED, put, root, SCALE, type Room, type Rows } from './sheet.ts';
import { spoken } from './spoken.ts';

/* eslint-disable @typescript-eslint/no-explicit-any */
/** the districts with such a counter. A new one there is found by `counters`, which reads every district's own list */
const DISTRICTS = ['bird-market', 'black-streets-west', 'boat-yards', 'cloud-gardens', 'coffin-river', 'coffin-row', 'coffin-wall', 'dragon-gate', 'dyers-hall', 'east-stairs', 'engine-row', 'foundry', 'foundry-homes', 'foundry-stair', 'four-towers', 'goodnight-bridge', 'goodnight-bridge-west', 'gorge-lift', 'hanging-galleries', 'hanging-village', 'hum-street', 'kite-makers', 'kite-roofs', 'lantern-terrace', 'letter-walk', 'low-bridge', 'mask-yard', 'mill-roofs', 'north-dam', 'north-road', 'radio-lane', 'red-door', 'ring-above', 'ring-below', 'ring-foot', 'riverside', 'rope-street', 'round-hall', 'station-road-end', 'swallow-walk', 'tea-terraces', 'temple-street', 'the-arches', 'the-well', 'tower-stair', 'wash-steps', 'white-wards'] as const;
/** the counters that phones have as well: their quarter ends at x 24, and past it, or right before it, nothing is set out. (The smith and the tailor stand at x 21.7.) Dragon Gate's
 * noodles are missing: that counter has no top in their city, and one looks into it */
const PHONES: readonly string[] = ['dragon-gate tea'];
/** Where something of the place, as our city has it, would stand inside the keeper: so many metres ahead, over the counter, and to their left they stand instead. Measured against all that is drawn there */
const ASIDE: Readonly<Record<string, readonly [ahead: number, left: number]>> = {
  'cloud-gardens tea': [0.1, 0], 'coffin-river noodles': [-0.15, 0], 'dragon-gate tailor': [0, -0.15], 'dyers-hall tea': [-0.25, 0], 'hanging-galleries tea': [-0.05, 0], 'hanging-galleries noodles': [-0.05, 0], 'hanging-galleries smith': [-0.05, 0], 'kite-roofs tea': [-0.15, -0.2], 'kite-roofs tailor': [-0.15, 0.15],
  'mask-yard tea': [0, 0.15], 'mill-roofs tea': [-0.05, 0], 'mill-roofs noodles': [-0.05, 0], 'mill-roofs smith': [-0.05, 0], 'swallow-walk tea': [0.25, 0.5], 'wash-steps tea': [0.15, -0.15],
};
/** our city has nothing of that counter: whoever kept it would stand alone in an empty passage */
const GONE: ReadonlySet<string> = new Set(['kite-makers noodles']);
const named = (id: string): string => `card_${id.replaceAll('-', '_')}`;
export const keepersImports = `
export { Animator } from './src/hero/anim/animator';
export { buildRig, sockets } from './src/hero/skeleton';
export { resolveParams, TIERS } from './src/hero/params';
export { makeBody, BODY_TINT } from './src/hero/body';
export { besideJacket } from './src/hero/garments';
export { MAT } from './src/hero/geo';
export { Doll } from './src/town/jobs';
export { geometry as headShape } from './src/faces/file';
export { unpackCity } from './src/page/city-pack';
export { LOOKS as HEADS } from './src/faces/person';
export { plain, HIDE, SOOT } from './src/zone/shops/stand';
export { HEAD as NOODLE_HEAD, NOODLE_MAN } from './src/zone/shops/noodle-man';
export { ROAD } from './src/districts/engine-row/where';
export { BUYS, SMITH as FORGE } from './src/districts/engine-row/forge';
export { spot as onBridge } from './src/districts/goodnight-bridge/where';
export { Y as GARDEN } from './src/districts/cloud-gardens/where';
${DISTRICTS.map((id) => `export { card as ${named(id)} } from './src/districts/${id}/card';`).join('\n')}`;

/** one tile of the picture for each of the four, side by side */
export const TILE = 512;
type Trade = 'tea' | 'noodles' | 'smith' | 'tailor';
interface Mark { at: { x: number; y: number; z: number }; facing: number }
interface Keeps { head: string; speaks: string; role: { seed: number; params: { height: number; build: number; muscle: number; sex: number; age: number; skin: number }; outfit: any } }
interface Counter { id: string; trade: Trade; by: Mark; /** where one stands before it */ front: Mark }
const TRADES: readonly Trade[] = ['tea', 'noodles', 'smith', 'tailor'];

// ---- what the game says

const text = (folder: string, file: string): string => readFileSync(join(folder, file), 'utf8');
const once = (folder: string, file: string, what: RegExp): string => { const found = what.exec(text(folder, file)); if (!found) throw new Error(`${file} there has no ${what}`); return found[1]!; };
/** the four, out of the game's own lines: a role is written there as one object */
function keepers(room: Room, folder: string): Record<Trade, Keeps & { name: string }> {
  const said = (file: string, name: string, more: Record<string, unknown> = {}): Keeps => { const names = { plain: room.plain, HIDE: room.HIDE, SOOT: room.SOOT, ...more }; return new Function(...Object.keys(names), `return (${once(folder, file, new RegExp(`^const ${name}: Keeper = (\\{.*\\});`, 'm'))});`)(...Object.values(names)) as Keeps; };
  const food = 'src/zone/open/food.ts', shops = 'src/zone/open/shops.ts', stall = (id: string): string => once(folder, food, new RegExp(`\\{ id: '${id}', name: '([^']+)', dishes`));
  const smith = said(shops, 'SMITH') as Keeps & { name: string }, tailor = said('src/zone/open/clothes.ts', 'TAILOR') as Keeps & { name: string };
  return {
    tea: { ...said(food, 'TEA'), name: stall('tea') }, noodles: { head: room.NOODLE_HEAD, speaks: 'noodles', role: room.NOODLE_MAN, name: stall('noodles') },
    smith: { ...said(shops, 'SECOND', { SMITH: smith }), name: smith.name }, tailor,
  };
}
/** every counter that a district keeps for one of the four */
export function counters(room: Room, folder: string): Counter[] {
  const far = Math.PI, at = (x: number, y: number, z: number, facing: number): Mark => ({ at: { x, y, z }, facing }), [bx, by, bz] = room.onBridge(-9.6, 6, 0.05), [fx, fy, fz] = room.onBridge(-9.6, 4.05, 0.05);
  // (four stand in the district's own file and not on its card. Those files can't be opened without that game's fighters, so they are written here)
  const own: Record<string, Record<string, Mark>> = {
    'engine-row': { tea: at(-225.5, room.ROAD + 0.03, -154.2, far / 2), 'tea-keeper': at(-224.4, room.ROAD + 0.03, -154.2, -far / 2), smith: at(...(room.BUYS as [number, number, number]), far), 'smith-keeper': at(...(room.FORGE as [number, number, number]), 0) },
    'cloud-gardens': { tea: at(225.5, room.GARDEN + 0.05, -127.12, far / 2), 'tea-keeper': at(226.42, room.GARDEN + 0.05, -127.12, -far / 2) },
    'goodnight-bridge': { tea: at(fx, fy, fz, 0), 'tea-keeper': at(bx, by, bz, far) },
  };
  const out: Counter[] = [], base = join(folder, 'src/districts');
  for (const id of readdirSync(base).sort()) {
    const list = ['zone.ts', 'look.ts'].map((f) => join(base, id, f)).filter((f) => existsSync(f)).flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/\bkeepers: \[([^\]]*)\]/g)].flatMap((m) => [...m[1]!.matchAll(/'([^']+)'/g)].map((q) => q[1]!))), mine = TRADES.filter((t) => list.includes(t)); if (!mine.length) continue;
    const card = room[named(id)]; if (!card) throw new Error(`${id} has a counter too: write it into DISTRICTS`);
    const spots = { ...card.spots, ...own[id] } as Record<string, Mark>; for (const trade of mine) { if (GONE.has(`${id} ${trade}`)) { console.log(`  ${id} ${trade}: left out, the counter isn't in our city`); continue; } const front = spots[trade], by = spots[`${trade}-keeper`]; if (!front || !by) throw new Error(`${id}: where is ${trade}?`); out.push({ id, trade, by, front }); }
  }
  return out;
}

// ---- a finished head, as the game has it for somebody seen whole

interface Head { pos: Float32Array; nrm: Float32Array; uv: Float32Array; open: Float32Array; idx: number[]; hair: { pos: Float32Array; nrm: Float32Array; colour: number[]; stuff: number[][]; idx: number[]; locks: Set<number>; bones: Float32Array }; much: Float32Array }
/** linear, of what the game mixes for a strand (its src/faces/hair.ts): dark hair, and hair that has gone grey */
const DARK = { root: [0.0095, 0.007, 0.0074], tip: [0.0155, 0.0108, 0.011] }, OLD = { root: [0.0085, 0.0066, 0.0058], tip: [0.021, 0.0145, 0.011] };
const ease = (a: number, b: number, v: number): number => { const u = clamp((v - a) / (b - a)); return u * u * (3 - 2 * u); }, mix = (a: number, b: number, t: number): number => a + (b - a) * t;
function headOf(room: Room, file: any, bin: ArrayBuffer, look: any): Head {
  const of = { file, data: { far: bin } }, skin = room.headShape(of, 'far', false, true), hair = room.headShape(of, 'hair far', false), a = skin.attributes, h = hair.attributes, n = h.position.count as number, colour: number[] = [], stuff: number[][] = [], locks = new Set<number>(), tone = look.hair ?? {}, base = file.cards ? DARK : OLD, dark = tone.root ?? base.root, tip = tone.tip ?? base.tip;
  const uv = new Float32Array(a.uv.count * 2); for (let v = 0; v < a.uv.count; v++) { uv[v * 2] = a.uv.getX(v); uv[v * 2 + 1] = a.uv.getY(v); }
  const light = dark[0] * 0.3 + dark[1] * 0.59 + dark[2] * 0.11, pale = clamp((light - 0.15) / 0.4);
  for (let v = 0; v < n; v++) {
    const across = h.strip.getX(v) as number, along = h.strip.getY(v) as number, z = h.strip.getZ(v) as number, shade = h.strip.getW(v) as number, column = file.cards ? Math.floor((z * 255 + 0.5) / 16) : 7, k = ease(0.1, 1, along) * 0.6 + shade * 0.4;
    // (how bright a strand is on the average of its picture)
    const depth = 0.52 + shade * 0.48, value = column === 6 ? 0.46 : 0.6, black = column === 7 ? 0.4765 : value * value * 0.98 + 0.17 * depth, white = column === 7 ? 0.75 : value * 0.55 + 0.38 * depth, bright = file.cards ? mix(black, white, pale) : 0.4 * mix(1, tone.under ?? 0.42, shade < 0.003 && tone.bound ? 1 : 0) + 0.25 * shade;
    for (let c = 0; c < 3; c++) colour.push(mix(dark[c], tip[c], k) * bright); stuff.push([clamp(across), clamp(along), 1]); if (column < 6) locks.add(v);
  }
  return { pos: a.position.array, nrm: a.normal.array, uv, open: a.shade.array, idx: [...skin.index.array], much: a.skinWeight.array, hair: { pos: h.position.array, nrm: h.normal.array, colour, stuff, idx: [...hair.index.array], locks, bones: h.skinWeight.array } };
}
/** one eye as that game cuts it for somebody seen whole: rings round where it looks, each with its colour, and only what lies between the lids */
function eyeOf(file: any, look: any, side: number): { pos: number[][]; nrm: number[][]; colour: number[][]; idx: number[] } {
  const R = file.radius / 1000, c = file.eyes[side].map((v: number) => v / 1000) as number[], IRIS = 0.0059, edge = Math.asin(IRIS / R), iris = look.eyes?.iris ?? [0.062, 0.027, 0.011], ring = look.eyes?.ring ?? [0.012, 0.006, 0.0035], [up, low] = (side === 0 ? file.lids.slice(2) : file.lids.slice(0, 2)) as [number[][], number[][]];
  const lidAt = (line: number[][], x: number): number => { const l = [...line].sort((p, q) => p[0]! - q[0]!), X = (x + c[0]!) * 1000; if (X <= l[0]![0]!) return l[0]![1]! / 1000 - c[1]!; for (let i = 1; i < l.length; i++) if (X <= l[i]![0]!) { const t = (X - l[i - 1]![0]!) / (l[i]![0]! - l[i - 1]![0]! || 1); return mix(l[i - 1]![1]!, l[i]![1]!, t) / 1000 - c[1]!; } return l.at(-1)![1]! / 1000 - c[1]!; };
  const rings = [0, 0.4, 0.44, 0.75, 0.96, 1.08, 1.5, 2.1, 2.7], N = 12, pos: number[][] = [], nrm: number[][] = [], colour: number[][] = [], idx: number[] = [];
  for (const k of rings) for (let j = 0; j < N; j++) {
    const a = k * edge, b = j / N * Math.PI * 2, d = [Math.sin(a) * Math.cos(b), Math.sin(a) * Math.sin(b), Math.cos(a)], x = d[0]! * R, y = d[1]! * R, top = lidAt(up, x), white = [0.245, 0.222, 0.208], base = k < 0.42 ? [0.001, 0.001, 0.001] : k < 1 ? iris.map((v: number, i: number) => mix(ring[i], v, k < 0.9 ? 0.75 : 0.15) * (k < 0.9 ? 1.1 : 0.4)) : white, shade = (ease(0, 0.0052, top - y) * 0.86 + 0.14) * (ease(1.1, 0.62, Math.abs(x) / R) * 0.42 + 0.58);
    pos.push(d.map((v, i) => v * R + c[i]!)); nrm.push(d); colour.push(base.map((v: number) => v * shade));
  }
  for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < N; j++) { const q = [i * N + j, i * N + (j + 1) % N, (i + 1) * N + j, (i + 1) * N + (j + 1) % N] as const; if (i) idx.push(q[0], q[2], q[1]); idx.push(q[1], q[2], q[3]); }
  // (behind the lids nothing of it can be seen)
  const seen = (v: number): boolean => { const x = pos[v]![0]! - c[0]!, y = pos[v]![1]! - c[1]!; return y < lidAt(up, x) + 0.004 && y > lidAt(low, x) - 0.004 && pos[v]![2]! > c[2]!; };
  return { pos, nrm, colour, idx: idx.filter((_, i) => { const t = i - i % 3; return [0, 1, 2].some((k) => seen(idx[t + k]!)); }) };
}

const SIX: V3[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
/** moments a second, moments, and those over which the last goes back into the first */
const FILM = { pace: 8, count: 96, soft: 12 } as const;
/** how near one has to come: that game's `reach` of a keeper */
const REACH = 2.9;

/** What that game gives everybody who comes into its city beside the lamps of the place (its src/look/light/light.ts, FOLK.fill, and pages/city/day.ts, `falls`, by its evening): `fill` of what the plain
 *  city's walls get there, and of the weak warm light that goes with the player, who stands at the guest's mark here. Without it whoever stands between two lamps was a black hole */
const EVENING = { sky: [1.46, 1.53, 2.06], ground: [0.95, 0.68, 0.56], least: 0.3, folk: 1.9, thrown: 5.5, most: 12, warm: [1.5, 1.2, 0.9], fill: 0.6, out: 2 } as const;
const smooth = (a: number, b: number, v: number): number => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
interface Cells { cells: ArrayLike<number>; n: V3; low: V3; cell: number }
/** one of the plain city's six pictures of light, between its cells; y as in that game */
const cellOf = ({ cells, n, low, cell }: Cells, p: V3, c: number): number => {
  const all = n[0] * n[1] * n[2], g = p.map((v, a) => Math.min(n[a]! - 1.001, Math.max(0, (v - low[a]!) / cell - 0.5))) as [number, number, number], [X, Y, Z] = g.map(Math.floor) as [number, number, number]; let sum = 0;
  for (let k = 0; k < 8; k++) { const [i, j, l] = [k & 1, k >> 1 & 1, k >> 2] as const, w = (i ? g[0] - X : 1 - g[0] + X) * (j ? g[1] - Y : 1 - g[1] + Y) * (l ? g[2] - Z : 1 - g[2] + Z); sum += w * cells[c * all + ((Z + l) * n[1] + Y + j) * n[0] + X + i]! / 255; }
  return sum;
};
/** Reads the plain city's light once; then ask as often as you like. `lit`: what light.ts says for that place and way; `p`: metres of the zone, `q`: which way that side of them looks; `gives`: the first of crowd.ts's `shows`,
 *  for it gives way to strong lamps; `player`: where they stand who bring the warm light with them, if anybody does. What comes back is the whole light there: only what is missing is added */
export const fillOf = (room: Room): (lit: Lit, p: V3, q: V3, gives: number, player?: V3) => V3 => { const cells = room.unpackCity(new Uint8Array(gunzipSync(readFileSync(new URL('../assets/city.gz', import.meta.url))))).light as Cells; return (lit, p, q, gives, player) => {
  const at = [p[0] + q[0] * EVENING.out, p[1] + MIDDLE + q[1] * EVENING.out, p[2] + q[2] * EVENING.out] as const, lamps = [0, 1, 2].map((c) => cellOf(cells, at, c) ** 2 * EVENING.most), open = cellOf(cells, at, 3), much = Math.max(...lamps) * 0.35 + 1, up = q[1] * 0.5 + 0.5;
  const to = player ? [player[0] - p[0], player[1] - p[1], player[2] - p[2]] as const : [9, 0, 0] as const, far = Math.hypot(...to), warm = smooth(9, 0, far) * (Math.max(0, (to[0] * q[0] + to[1] * q[1] + to[2] * q[2]) / far) * 0.75 + 0.25);
  return lit.light.map((l, c) => { const all = (EVENING.ground[c]! * (1 - up) + EVENING.sky[c]! * up) * (EVENING.least + (1 - EVENING.least) * open) * (EVENING.folk + (1 - EVENING.folk) * smooth(0.02, 0.3, open)); return l + Math.max(0, (all + lamps[c]! / much * EVENING.thrown + EVENING.warm[c]! * warm) * EVENING.fill / Math.PI - l * (1 - (lit.share || 0))) * gives; }) as unknown as V3;
}; };

/** Their finest shape is for whoever stands before them; from so many metres on there is the next, and the last two have so many triangles for what they wear: with their heads about 1,400 and 520, like the crowd */
const UNTIL = [6, 11, 20] as const, FEW = [820, 310] as const;

export async function keep(room: Room, folder: string, ground: Ground, into: Pick<Into, 'sheet' | 'forms' | 'looks' | 'moves' | 'skeletons' | 'actors' | 'light'> & { /** a face into the picture: which of the four, and its dots, a tile wide. Where it stands there, from 0 to 1 */ tile: (n: number, data: Uint8Array) => { x: number; y: number; wide: number; high: number } }, /** only those counters that phones have */ phones = false): Promise<void> {
  const { sheet } = into, who = keepers(room, folder), all = counters(room, folder).filter((c) => !phones || PHONES.includes(`${c.id} ${c.trade}`)), unpack = await unpacker(folder), bodies = new Map<Trade, { form: number; does: number; eyes: number; tall: number }>();
  for (const [n, trade] of TRADES.entries()) {
    if (!all.some((c) => c.trade === trade)) continue;
    const { head: name, role, speaks } = who[trade], p = room.resolveParams(role.params, role.seed), rig = room.buildRig(p, role.outfit.boots.sole, false), own = rig.names.length as number;
    // (a look without ornaments of its own, and no pockets: neither is on a keeper)
    const cut = (await room.cutWhole({ key: trade, look: 'skewer', variation: 9, tier: 'npc', seed: role.seed, params: role.params, outfit: role.outfit, skirted: true, covered: true })).body, count = cut.mat.length as number, kit = room.makeBody(rig, p, room.TIERS.npc.q);

    // ---- the finished head on that body, as src/faces/worn.ts puts it there
    const at = join(folder, 'src/faces/heads', name), file = JSON.parse(readFileSync(join(at, 'head.json'), 'utf8')), raw = readFileSync(join(at, 'far.bin')), look = file.look ?? room.HEADS[name], head = headOf(room, file, raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length) as ArrayBuffer, look), { m } = rig;
    const size = Math.max(0.9, Math.min(1.1, m.hk)), mid = [1, 2].map((k) => (file.eyes[0][k] + file.eyes[1][k]) / 2000) as [number, number], eye = rig.restPos[rig.id.eyeL].clone().add(rig.restPos[rig.id.eyeR]).multiplyScalar(0.5), place = [0, eye.y - mid[0] * size, eye.z - mid[1] * size] as [number, number, number];
    { const s = m.H / 1.75, chin = place[1] + size * file.lips.chin[1] / 1000; place[1] -= Math.max(0, Math.min(0.026 * s, chin - m.neckY - 0.032 * s)); }
    const sun = look.sun ?? 0, tanned = [0.03, 0.1, 0.26].map((k) => 1 - sun * k), grime = [0.6, 0.49, 0.4].map((k) => 1 - (1 - k) * 0.62 * 0.35 * (look.dirt ?? 0)), LITE = [0.89, 0.84, 0.79], tint = tanned.map((v, k) => v * grime[k]! / LITE[k]!);
    const tile = into.tile(n, unpack(join(at, existsSync(join(at, 'color-half.ktx2')) ? 'color-half.ktx2' : 'color.ktx2'), TILE)), hands = (file.skin as number[]).map((v, k) => v * tanned[k]! / (kit.skinTone[k] * room.BODY_TINT));

    // ---- the corners: the body's without its own head, then the finished one
    const known = new Map<number, number>(), [first, end] = cut.head as [number, number], corner = (v: number, kind: number): number => {
      const key = v * 256 + kind, had = known.get(key); if (had !== undefined) return had; const mat = (kind >> 1) & 15, rgb = [0, 1, 2].map((k) => cut.col[v * 4 + k]! * (mat === room.MAT.skin ? hands[k]! : 1)), edge = cut.uv1[v * 2]!;
      const made = sheet.add(cut.pos.subarray(v * 3, v * 3 + 3), cut.nrm.subarray(v * 3, v * 3 + 3), [cut.uv[v * 2]! * 1.55, cut.uv[v * 2 + 1]! * 1.55], cut.bones.subarray(v * 4, v * 4 + 4), cut.weights.subarray(v * 4, v * 4 + 4), [...rgb.map(root), clamp(cut.col[v * 4 + 3]!)], mat <= CLOTH ? [clamp(edge < 0 ? 1 : edge / 0.12), 0, 0] : [0, 0, 0], kind); known.set(key, made); return made;
    };
    const clothes = (idx: Uint32Array): number[] => { const out: number[] = []; for (let t = 0; t < idx.length; t += 3) { const v = [idx[t]!, idx[t + 1]!, idx[t + 2]!]; if (v.some((k) => k >= first && k < end)) continue; const s = v.map((k) => Math.round(cut.mat[k]!)), mat = s[0] === s[1] || s[0] === s[2] ? s[0]! : s[1]!; out.push(...v.map((k) => corner(k, (mat << 1) | (mat <= CLOTH ? 1 : 0)))); } return out; };
    const onto = (pos: ArrayLike<number>, v: number): number[] => [0, 1, 2].map((k) => place[k]! + size * pos[v * 3 + k]!), NECK = rig.id.neck as number, HEAD = rig.id.head as number;
    const skin = Array.from(head.open, (open, v) => sheet.add(onto(head.pos, v), head.nrm.subarray(v * 3, v * 3 + 3), [tile.x + head.uv[v * 2]! * tile.wide, tile.y + head.uv[v * 2 + 1]! * tile.high], [NECK, HEAD, 0, 0], [head.much[v * 4]!, head.much[v * 4 + 1]!, 0, 0], [...tint.map(root), clamp(open ** 1.15)], [0, 0, 0], (PAINTED << 1) | 1));
    const strands = head.hair.stuff.map((s, v) => { const lock = head.hair.locks.has(v); return sheet.add(onto(head.hair.pos, v), head.hair.nrm.subarray(v * 3, v * 3 + 3), [0, 0], [NECK, HEAD, 0, 0], file.cards ? [head.hair.bones[v * 4]!, 1 - head.hair.bones[v * 4]!, 0, 0] : [0, 1, 0, 0], [...head.hair.colour.slice(v * 3, v * 3 + 3).map(root), 1], lock ? s : [0, 0, 0], (HAIR << 1) | (lock ? LOCK : 0)); });
    const eyes = [0, 1].flatMap((side) => { const e = eyeOf(file, look, side), to = e.pos.map((q, v) => sheet.add(onto(q, 0), e.nrm[v]!, [0, 0], [HEAD, 0, 0, 0], [1, 0, 0, 0], [...e.colour[v]!.map(root), 1], [0, 0, 0], room.MAT.eye << 1)); return e.idx.map((v) => to[v]!); });

    // ---- four of them, from near to far off
    const fewer = (idx: number[], pos: Float32Array, more: Float32Array, wide: number, weight: number[], most: number): number[] => (idx.length <= most * 3 ? idx : [...MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(idx), pos, 3, more, wide, weight, null, most * 3, 0.2, ['Permissive', 'Prune'])[0]]);
    const faces = [Infinity, 420, 420, 150].map((most) => fewer(head.idx, head.pos, head.uv, 2, [0.4, 0.4], most).map((v) => skin[v]!));
    // (hair goes strand by strand, the shell under it stays: thinned out it would be torn)
    const isLock = (t: number): boolean => head.hair.locks.has(head.hair.idx[t]!), shell = head.hair.idx.filter((_, i) => !isLock(i - i % 3)), locks = head.hair.idx.filter((_, i) => isLock(i - i % 3)), hairs = [Infinity, 260, 160, 70].map((most) => [...shell, ...(most === Infinity ? locks : [])].length / 3 <= most ? [...shell, ...locks] : fewer(shell, head.hair.pos, Float32Array.from(head.hair.colour), 3, [1, 1, 1], most)).map((l) => l.map((v) => strands[v]!));
    // (the last two: what they wear is thinned by itself and keeps to where its colours meet, for thinned with the head it left the face a dark hole for a mouth)
    const small = clothes(cut.small), map = [...new Set(small)], back = new Map(map.map((v, k) => [v, k])), pick = (from: number[], w: number): Float32Array => Float32Array.from(map.flatMap((v) => from.slice(v * w, v * w + w)));
    const thin = FEW.map((most) => Array.from(MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(small, (v) => back.get(v)!), pick(sheet.position, 3), 3, pick(sheet.colour, 4), 4, [0.6, 0.6, 0.6, 0], null, most * 3, 0.3, ['Permissive', 'Prune'])[0], (k) => map[k]!));
    const levels = [clothes(cut.idx), small, ...thin].map((w, k) => Uint32Array.from([...w, ...faces[k]!, ...hairs[k]!, ...(k < 1 ? eyes : [])]));

    // ---- how they stand: that game's own animator, with nothing in their hands and nobody before them
    const anim = new room.Animator(rig, room.sockets(rig), role.seed, 0.8), doll = new room.Doll(rig), st = { pos: { x: 0, y: 0, z: 0 }, facing: 0, vel: { x: 0, y: 0, z: 0 }, grounded: true, mode: 'move', armed: false }, sub = 5, dt = 1 / FILM.pace / sub, turn = new Quaternion(), shift = new Vector3();
    anim.stoop = p.stoop ?? Math.min(1, Math.max(0, (p.age - 58) / 26)); anim.armOut = room.besideJacket(kit, role.outfit.coat);
    type Shot = { q: Quaternion[]; hips: Vector3 }; const shots: Shot[] = [], step = (): void => { for (const s of ['L', 'R']) { anim.S.hangs[s] = 1; anim.S.shuts[s] = false; } anim.update(dt, st, null); };
    for (let k = 0; k < 400; k++) step(); for (let f = 0; f < FILM.count + FILM.soft; f++) { shots.push({ q: anim.S.localQ.map((q: Quaternion) => new Quaternion(q.x, q.y, q.z, q.w)), hips: new Vector3(anim.S.hipsPos.x, anim.S.hipsPos.y, anim.S.hipsPos.z) }); for (let k = 0; k < sub; k++) step(); }
    for (let f = 0; f < FILM.soft; f++) { const u = (f + 1) / (FILM.soft + 1), k = u * u * (3 - 2 * u), from = shots[FILM.count + f]!, to = shots[f]!; to.q.forEach((q, b) => q.copy(from.q[b]!.clone().slerp(q, k))); to.hips.copy(from.hips.clone().lerp(to.hips, k)); }
    const moments = shots.slice(0, FILM.count).map((s) => { doll.set(s.q, s.hips); doll.solve(); const o = new Float32Array(own * 12); for (let b = 0; b < own; b++) { turn.copy(doll.wq[b]).multiply(new Quaternion().copy(rig.restQ[b]).invert()); shift.copy(rig.restPos[b]).applyQuaternion(turn).negate().add(doll.wp[b]); const { x, y, z, w } = turn; o.set([1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), shift.x, 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), shift.y, 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y), shift.z], b * 12); } return o; });
    const skeleton = into.skeletons.push(Array.from({ length: own }, (_, b): Bone => ({ joint: rig.restPos[b].toArray(), ...(rig.parent[b] >= 0 ? { parent: rig.parent[b] } : {}), ...(rig.names[b] === 'head' ? { name: 'head' } : {}) }))) - 1;
    const does = into.moves.push({ name: `keeps ${trade}`, seconds: FILM.count / FILM.pace, loops: true, speed: 0, moments, skeleton }) - 1;
    let round = 0, low = Infinity; for (const o of moments) { for (const b of [rig.id.head, rig.id.handL, rig.id.handR] as number[]) { const q = put(o.subarray(b * 12, b * 12 + 12) as Rows, rig.restPos[b].toArray(), 1); round = Math.max(round, Math.hypot(q[0]!, q[2]!)); } }
    for (let v = 0; v < first; v++) { if (cut.pos[v * 3 + 1]! > 0.1) continue; let y = 0; for (let k = 0; k < 4; k++) { const w = cut.weights[v * 4 + k]!, b = cut.bones[v * 4 + k]!; if (w) y += w * put(moments[0]!.subarray(b * 12, b * 12 + 12) as Rows, [cut.pos[v * 3]!, cut.pos[v * 3 + 1]!, cut.pos[v * 3 + 2]!], 1)[1]!; } low = Math.min(low, y); }
    const form = into.forms.push({ levels, until: UNTIL, tall: m.H + m.sole + 0.12, round: round + 0.6, shade: [40, 55], skeleton }) - 1; bodies.set(trade, { form, does, eyes: m.headY + 0.05, tall: m.H + 0.2 });
    console.log(`  ${who[trade].name} (${name}, ${speaks}): ${own} bones, ${count} corners in the cut, ${levels.map((l) => l.length / 3).join(' ')} triangles, the soles at ${low.toFixed(3)}, the head ${size.toFixed(2)} as large at ${place.map((v) => v.toFixed(3)).join(', ')}, brightest skin ${Math.max(...tint).toFixed(2)} of ${SCALE}`);
  }

  // ---- where they stand
  const fill = fillOf(room);
  const wrong: string[] = [], open: string[] = [], list: { id: string; at: number[]; to: number[] }[] = [];
  const said = spoken(folder);
  for (const [i, { id, trade, by, front }] of all.entries()) {
    const [ahead, left] = ASIDE[`${id} ${trade}`] ?? [0, 0], long = Math.hypot(front.at.x - by.at.x, front.at.z - by.at.z), fx = (front.at.x - by.at.x) / long, fz = (front.at.z - by.at.z) / long, x = by.at.x + fx * ahead + fz * left, z = by.at.z + fz * ahead - fx * left, high = by.at.y - MIDDLE, yaw = Math.atan2(Math.sin(by.facing), Math.cos(by.facing)), y = ground.under(x, z, high + 0.5, 1), body = bodies.get(trade)!, to = { x: front.at.x - x, z: front.at.z - z }, off = Math.hypot(to.x, to.z), floor = ground.under(front.at.x, front.at.z, front.at.y - MIDDLE + 0.5, 1), tell = (what: string): void => { wrong.push(`${id} ${trade}: ${what}`); };
    if (y === undefined) { tell(`nothing to stand on at ${x.toFixed(2)}, ${high.toFixed(2)}, ${z.toFixed(2)}`); continue; }
    if (Math.abs(y - high) > 0.12) tell(`the floor is ${(y - high).toFixed(2)} from where the game has it`); if (floor === undefined) tell('nobody can stand before it');
    // what is solid between the two, over the floor
    const top = (d: number): number => { const g = ground.under(x + to.x * d, z + to.z * d, y + 1.45, 1.6); return g === undefined ? 0 : g - y; }, over = Math.max(...Array.from({ length: 41 }, (_, k) => top(k / 40)));
    if (over < 0.5) open.push(`${id} ${trade}`);
    // (whoever stands at the guest's mark, or a step beside it, is always near enough)
    const reach = Math.max(REACH, off + 0.45);
    const near = Math.min(...all.flatMap((c) => (c.trade === trade && (c.id !== id) ? [Math.hypot(c.by.at.x - x, c.by.at.y - by.at.y, c.by.at.z - z)] : []))); if (near < reach * 2) tell(`another of the name ${near.toFixed(1)} m off`);
    const sides = [0.8, 1.5].flatMap((up) => SIX.map((q) => ({ q, p: [x + q[0] * 0.18, y + up + q[1] * 0.1, z + q[2] * 0.18] as V3 }))), numbers = sides.map(({ p, q }) => into.light(p, q)), dark = shows(numbers), light = numbers.map((l, k) => fill(l, sides[k]!.p, sides[k]!.q, dark[0], [front.at.x, front.at.y - MIDDLE + 1.6, front.at.z]));
    const mean = (of: readonly V3[]): number => of.slice(6).reduce((s, l) => s + l[1] / 6, 0), look = into.looks.push(light.map((l, k) => [...l, dark[k - 10] ?? 0])) - 1, { hello } = room.COUNTERS[who[trade].speaks] as { hello: string[] };
    list.push({ id: `${id} ${trade}`, at: [x, y, z], to: [front.at.x, front.at.z] });
    console.log(`  ${id.padEnd(22)} ${trade.padEnd(8)} at ${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}, ${(y - high).toFixed(2)} from there; the counter ${over.toFixed(2)} high, one stands ${off.toFixed(2)} off; light ${mean(light).toFixed(2)}, ${mean(numbers.map((l) => l.light)).toFixed(2)} of it the place's`);
    into.actors.push(person({
      id: `keeper-${id}-${trade}`, name: who[trade].name, form: body.form, look, plan: [{ at: { x, y, z, yaw }, seconds: 60, does: body.does, stays: true }], ahead: i * 3.1 % (FILM.count / FILM.pace), talks: body.does,
      says: hello.map((says, k) => ({ says, sound: said(who[trade].speaks, says), next: -1, ...(hello.length > 1 ? { when: [['times', '=', k, hello.length]] } : {}) })) as never,
      manner: { reach, notices: reach, leaves: 5, eyes: body.eyes, hint: body.tall },
    }));
  }
  // (for whoever wants to look at the places by themselves)
  if (process.env.PLACES) writeFileSync(process.env.PLACES, JSON.stringify(list));
  console.log(`  ${all.length} counters: ${TRADES.map((t) => `${all.filter((c) => c.trade === t).length} ${t}`).join(', ')}; ${wrong.length} remarks`); for (const w of wrong) console.log(`    ${w}`); if (open.length) console.log(`  nothing solid between the keeper and whoever stands before them, by the pack: ${open.join(', ')}`);
}
