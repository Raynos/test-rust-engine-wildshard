// The people of Cratefall as that game has them at ten past eight on a clear morning: Brasswick's folk at their posts and on their walks, and
// the two at each outpost. Bodies, clothes, movements, places and words are the game's own. What is left out, and why, is printed.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BufferAttribute, Mesh, Object3D, SkinnedMesh } from 'three';
import { Matrix4, Quaternion, Vector3 } from 'three';
// @ts-expect-error three.js ships this one without types.
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';
import { person, readWebp, writeWebp, type Actor, type Bone, type Corners, type Form, type Ground, type Leg, type Life, type LifeRecipe, type Look, type Move, type Page, type Place, type Step } from '@engine2/sdk/life';
import { foldBones, foldMoment, foldPulls } from './bones.ts';

const imports = `
export { makeHumanoid } from './src/entities/humanoid/rig';
export { TOWN_LOOKS } from './src/entities/humanoid/looks';
export { loadModels, SLOTS } from './src/gfx/models';
export { Npcs } from './src/systems/npcs';
export { FOLK } from './src/systems/npcs/cast';
export { speech } from './src/ui/speech';
export { OUTPOSTS } from './src/data/outposts';
export { buildTown } from './src/world/town';
export { Chunks } from './src/world/chunks';
export { Terrain } from './src/world/terrain';
export { buildTextureArrays, composeLayer, paintedFiles } from './src/gfx/textures';
export { Scene, Vector3 } from 'three';`;

/* eslint-disable @typescript-eslint/no-explicit-any */
type Room = any;
type V3 = [number, number, number];

// ---- what is said

/** Lines, by how they begin, that need what isn't here, and what that is. */
const NOT_HERE: [string, string][] = [
  ['Mind the east gate', 'fight'], ['When the ring comes', 'fight'], ['Bring me scrap', 'shop'], ['Every forge tier', 'shop'], ['Steel, string or powder', 'shop'], ['Level up and come back', 'shop'], ['She will bring you home', 'horse to ride'],
  ['A repair kit patches', 'shop'], ['If a robot glints gold', 'fight'], ['Brass cogs. Lost', 'quest'], ['When the ground lights up', 'fight'], ['The big ones stomp', 'fight'], ['Out in the physics yard', 'course that runs'],
  ['Past this gate it is', 'fight'], ['Each band out there', 'fight'], ['Dodge at the very last', 'fight'], ['Every course keeps', 'course that runs'], ['The night shift is different', 'fight'], ['The service gate on', 'level'],
  ['Apples! Not for you', 'horse to ride'], ['Ride through every ring', 'course that runs'], ['Servos, lenses, wire', 'shop'], ['One tier at the forge', 'shop'], ['Once Wren trusts you', 'quest'], ['Kill enough of one kind', 'fight'],
  ['The hoverboard park', 'course that runs'], ['I am saving up for a bow', 'fight'], ['I mapped the far bands', 'fight'], ['At the far east end', 'quest'], ['Crossbow bolts come', 'fight'], ['Target dummies on', 'fight'],
  ['The signal mast lets you', 'net of masts that one travels by'], ['Kits and bolts. Same', 'shop'], ['Everything a dock hand', 'shop'], ['Blast bolts make', 'fight'], ['I carry everything up', 'price'], ['Drones drop lenses', 'shop'],
  ['Rest on the bench', 'night'], ['Kits, bolts, and a bucket', 'shop'], ['Pierce bolts go', 'fight'], ['Riveters walk their fire', 'fight'], ['Mast\'s lit. You can jump', 'net of masts that one travels by'], ['You look like you need bolts', 'shop'],
  ['The Titan is down that road', 'fight'], ['Last stop before the Titan', 'price'], ['Kits. Buy kits', 'shop'],
];
/** What they are, without what the player gets from them. */
const trade = (title: string): string => title.split(' · ').filter((w) => !/^(quests|levels .*|weapons|upgrades|supplies|spares)$/i.test(w)).join(' · ');
/** dialog.ts there: a line is said a breath at a time, about two lines of large type. */
function beats(text: string, most = 104): string[] {
  const out: string[] = []; let now = '';
  for (const p of text.match(/[^.!?]+[.!?]+["')]*\s*|[^.!?]+$/g) ?? [text]) { if (now && (now + p).trim().length > most) { out.push(now.trim()); now = p; } else now += p; }
  if (now.trim()) out.push(now.trim()); return out.length ? out : [text];
}
/** A table that the game keeps to itself, out of its own source: a plain object of texts, numbers and \`LOOK({...})\`. */
function tableOf(folder: string, file: string, name: string): any {
  const text = readFileSync(join(folder, file), 'utf8'), from = text.indexOf(`const ${name}`), open = text.indexOf('= {', from) + 2, shut = text.indexOf('\n};', open); if (from < 0 || shut < 0) throw new Error(`${file} has no ${name}`);
  const look = /const LOOK = ([^\n]*?);?\n/.exec(text)?.[1]?.replace(/\)\s*:\s*HumanLook\s*=>/, ') =>').replace(/:\s*(Partial<HumanLook>|Omit<[^>]*>|HumanLook)/g, '');
  return new Function('LOOK', `return (${text.slice(open, shut)}\n})`)(look ? new Function(`return (${look})`)() : (o: object) => ({ kind: 'townsfolk', ...o }));
}

// ---- the picture: the game's paint for bodies, its four rows of faces, and tiles for what they carry

const WIDE = 2048, HALF = 1024, TILE = 128, BODY_TALL = 1792, ROW = 512;
type Pixels = { data: Uint8Array | Uint8ClampedArray; width: number; height: number };
function pictureOf(room: Room, folder: string): { bytes: Uint8Array; tile(layer: number): { u: number; v: number; rough: number; metal: number } } {
  const data = new Uint8Array(WIDE * WIDE * 4), put = (p: Pixels, x: number, y: number, solid: boolean): void => { for (let j = 0; j < p.height; j++) for (let i = 0; i < p.width; i++) { const o = ((y + j) * WIDE + x + i) * 4, s = (j * p.width + i) * 4; data.set([p.data[s]!, p.data[s + 1]!, p.data[s + 2]!, solid ? 255 : p.data[s + 3]!], o); } };
  put(readWebp(join(folder, 'public/models/folk.webp')) as Pixels, 0, 0, false); put(readWebp(join(folder, 'public/tex/cast-faces.webp')) as Pixels, HALF, 0, true);
  const base = room.buildTextureArrays(1), A0 = base.albedo.image, N0 = base.normal.image, many = A0.data.length / (base.size * base.size * 4), A = new Uint8Array(TILE * TILE * 4 * many), N = new Uint8Array(A.length), files = room.paintedFiles(), tiles = new Map<number, { u: number; v: number; rough: number; metal: number }>();
  const read = (f?: string): Uint8ClampedArray | null => (f ? new Uint8ClampedArray((readWebp(join(folder, `public/tex/${f}.webp`), [TILE, TILE]) as Pixels).data) : null);
  return {
    get bytes() { return new Uint8Array(writeWebp({ data, width: WIDE, height: WIDE }, 82).bytes); },
    tile(layer) {
      let t = tiles.get(layer); if (t) return t; if (tiles.size === 8) throw new Error('There is room for eight tiles');
      room.composeLayer(A0.data, N0.data, base.size, A, N, TILE, layer, read(files[layer]?.file), read(files[layer]?.surface));
      const o = layer * TILE * TILE * 4, own = A.slice(o, o + TILE * TILE * 4), mean = (a: Uint8Array, k: number, from: number): number => { let s = 0; for (let i = 0; i < TILE * TILE; i++) s += a[from + i * 4 + k]!; return s / TILE / TILE / 255; };
      t = { u: tiles.size * TILE, v: BODY_TALL, rough: mean(own, 3, 0), metal: mean(N, 2, o) }; put({ data: own, width: TILE, height: TILE }, t.u, t.v, true); tiles.set(layer, t); return t;
    },
  };
}

// ---- bodies

const PICTURED = 1, FACE = 2, HAIR = 4, CARRIED = 8, HEAD = 16, HEADROOM = 0.8, ON_HEAD = 0.4;
/** Triangles at each level, how much of them the head has, and metres up to which each is wanted. */
const MOST = [6000, 1500, 600, 300] as const, HEADS = [0.55, 0.46, 0.4, 0.34] as const, UNTIL = [8, 18, 38] as const;
class Sheet {
  position: number[] = []; normal: number[] = []; uv: number[] = []; bones: number[] = []; weights: number[] = []; colour: number[] = []; stuff: number[] = []; kind: number[] = [];
  done(): Corners { return { position: Float32Array.from(this.position), normal: Float32Array.from(this.normal), uv: Float32Array.from(this.uv), bones: Uint8Array.from(this.bones), weights: Float32Array.from(this.weights), colour: Float32Array.from(this.colour), stuff: Float32Array.from(this.stuff), kind: Uint16Array.from(this.kind) }; }
}
/** One body at rest with what it carries: corners as the sheet will have them, and the triangles near by and far off. */
interface Soup { position: number[]; normal: number[]; uv: number[]; bones: number[]; weights: number[]; colour: number[]; stuff: number[]; kind: number[]; head: boolean[]; near: number[]; far: number[] }
const empty = (): Soup => ({ position: [], normal: [], uv: [], bones: [], weights: [], colour: [], stuff: [], kind: [], head: [], near: [], far: [] });
const clamp = (v: number): number => Math.min(1, Math.max(0, v)), placed = (v: number): number => clamp(v / ON_HEAD + 0.5);

/** Every bone as it stands, without the size of whoever it is. */
const standing = (rig: any, bones: Object3D[]): Matrix4[] => { rig.root.updateWorldMatrix(true, true); const back = rig.root.children[0].matrixWorld.clone().invert(); return bones.map((b) => back.clone().multiply(b.matrixWorld)); };

/** The body as it stands before it first moves, with the shape of whoever it is in it: those shapes are in the bones' bindings there. */
function soupOf(room: Room, rig: any, look: any, prop: Mesh | null, held: Matrix4 | null, tile: ReturnType<typeof pictureOf>['tile']): Soup {
  const s = empty(), mesh = rig.root.getObjectByProperty('isSkinnedMesh', true) as SkinnedMesh & { material: any }, g = mesh.geometry, A = g.attributes as Record<string, BufferAttribute>, { bones, boneInverses } = mesh.skeleton, rest = standing(rig, bones), index = g.index!;
  const full = g.drawRange.count, bind = bones.map((_, i) => rest[i]!.clone().multiply(boneInverses[i]!).multiply(mesh.bindMatrix)), pal = mesh.material.palette.value as Float32Array, row = mesh.material.skinRow as number, middle = mesh.material.headY.value as number;
  const onHead = bones.map((b) => { for (let p: Object3D | null = b; p; p = p.parent) if (p.name === 'head') return true; return false; }), hair = room.SLOTS.indexOf('hair'), p = new Vector3(), q = new Vector3(), v = new Vector3(), n = new Vector3(), own = new Vector3(), known = new Map<string, number>();
  const put = (i: number, kind: number): number => {
    const key = `${i} ${kind}`, had = known.get(key); if (had !== undefined) return had; const at = s.kind.length; known.set(key, at);
    p.fromBufferAttribute(A.position!, i); own.fromBufferAttribute(A.normal!, i); v.set(0, 0, 0); n.set(0, 0, 0);
    for (let k = 0; k < 4; k++) { const w = A.skinWeight!.getComponent(i, k); if (w <= 0) continue; const m = bind[A.skinIndex!.getComponent(i, k)]!; v.addScaledVector(q.copy(p).applyMatrix4(m), w); n.addScaledVector(q.copy(own).applyMatrix4(new Matrix4().extractRotation(m)), w); }
    n.normalize(); const slot = Math.floor((A.aSlot!.getX(i) + 0.5) % 32), metal = A.aMRE!.getX(i), rough = A.aMRE!.getY(i), glow = A.aMRE!.getZ(i), y = p.y - middle;
    s.position.push(v.x, v.y, v.z); s.normal.push(n.x, n.y, n.z); s.kind.push(kind); s.head.push(!!(kind & HEAD));
    s.uv.push(...(kind & FACE ? [0.5 + A.aSkinChart!.getX(i) / 2, (A.aSkinChart!.getY(i) + row) * ROW / WIDE] : [A.uv!.getX(i) / 2, A.uv!.getY(i) * BODY_TALL / WIDE]));
    for (let k = 0; k < 4; k++) { s.bones.push(A.skinIndex!.getComponent(i, k)); s.weights.push(Math.max(0, A.skinWeight!.getComponent(i, k))); }
    // Teeth stand behind the lips, in their shade.
    const dim = kind & HEAD && !(kind & FACE) && Math.abs(p.x) < 0.04 && Math.abs(y + 0.0925) < 0.024 && p.z > 0.04 && p.z < 0.125 ? [0.4, 0.34, 0.33] : [1, 1, 1];
    s.colour.push(...[0, 1, 2].map((k) => Math.sqrt(clamp(pal[slot * 3 + k]! * HEADROOM * dim[k]!))), kind & HEAD ? placed(y) : clamp(glow / 4)); s.stuff.push(...(kind & HEAD ? [placed(p.x), rough, placed(p.z)] : [metal, rough, 0]));
    return at;
  };
  const read = (from: number, to: number): number[] => {
    const out: number[] = [];
    for (let i = from; i < to; i += 3) {
      const t = [index.getX(i), index.getX(i + 1), index.getX(i + 2)], main = (i: number): number => { let b = 0, w = -1; for (let k = 0; k < 4; k++) if (A.skinWeight!.getComponent(i, k) > w) { w = A.skinWeight!.getComponent(i, k); b = A.skinIndex!.getComponent(i, k); } return b; };
      // What is metal or shines stays so on the head too: glasses, goggles and hats need the two numbers that a face keeps its places in.
      const plain = t.every((i) => A.aMRE!.getX(i) < 0.1 && Math.abs(A.aMRE!.getZ(i)) < 1e-3), face = t.every((i) => A.aSkinChart!.getX(i) > 0.001), locks = Math.floor((A.aSlot!.getX(t[0]!) + 0.5) % 32) === hair, head = t.every((i) => onHead[main(i)]);
      const kind = PICTURED | (face ? FACE | HEAD : 0) | (locks && !face ? HAIR : 0) | (head && plain ? HEAD : 0); out.push(...t.map((i) => put(i, kind)));
    }
    return out;
  };
  s.near = read(0, full); s.far = read(full, index.count);
  if (prop && held) {
    const G = prop.geometry, B = G.attributes as Record<string, BufferAttribute>, from = s.kind.length, list = G.index ? Array.from(G.index.array) : Array.from({ length: B.position!.count }, (_, i) => i), turn = new Matrix4().extractRotation(held), first = new Map<number, V3>();
    // A tile that goes round can't in a picture of many: each side of a thing takes the part of it that it begins with.
    for (let i = 0; i < list.length; i += 3) { const t = list.slice(i, i + 3), low = [0, 1].map((k) => Math.floor(Math.min(...t.map((j) => B.uv!.getComponent(j, k))) + 1e-4)); for (const j of t) if (!first.has(j)) first.set(j, [low[0]!, low[1]!, 0]); }
    for (let j = 0; j < B.position!.count; j++) {
      const layer = Math.round(B.aLayer!.getX(j)), t = tile(layer), off = first.get(j) ?? [0, 0, 0], u = clamp(B.uv!.getX(j) - off[0]), w = clamp(B.uv!.getY(j) - off[1]), inset = 2;
      s.position.push(...v.fromBufferAttribute(B.position!, j).applyMatrix4(held).toArray()); s.normal.push(...n.fromBufferAttribute(B.normal!, j).applyMatrix4(turn).normalize().toArray());
      s.uv.push((t.u + inset + u * (TILE - inset * 2)) / WIDE, (t.v + inset + w * (TILE - inset * 2)) / WIDE); s.kind.push(PICTURED | CARRIED); s.head.push(false);
      s.bones.push(bones.length, 0, 0, 0); s.weights.push(1, 0, 0, 0); s.colour.push(...[0, 1, 2].map((k) => Math.sqrt(clamp(B.color!.getComponent(j, k) * HEADROOM))), clamp((B.aEmit?.getX(j) ?? 0) / 4)); s.stuff.push(t.metal, t.rough, 0);
    }
    const all = list.map((j) => j + from); s.near.push(...all); s.far.push(...all);
  }
  return s;
}
/** Fewer triangles on the same corners. Those in `held` stay where they are. */
function fewer(s: Soup, list: number[], most: number, held: Uint8Array): number[] {
  if (list.length <= most * 3) return list;
  const n = s.kind.length, wide = 10, more = new Float32Array(n * wide), at = Float32Array.from(s.position);
  for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) { more[i * wide + k] = s.normal[i * 3 + k]!; more[i * wide + 2 + 3 + k] = s.colour[i * 4 + k]!; } more[i * wide + 3] = s.uv[i * 2]!; more[i * wide + 4] = s.uv[i * 2 + 1]!; more[i * wide + 8] = s.kind[i]! & (HAIR | CARRIED) ? 1 : 0; more[i * wide + 9] = s.kind[i]! & FACE ? 1 : 0; }
  const cut = (from: Uint32Array, error: number, flags: string[]): Uint32Array => MeshoptSimplifier.simplifyWithAttributes(from, at, 3, more, wide, [0.05, 0.05, 0.05, 1, 1, 0.3, 0.3, 0.3, 1, 1], held, most * 3, error, flags)[0];
  let out = cut(Uint32Array.from(list), 1, []); if (out.length > most * 3) out = cut(Uint32Array.from(list), 1, ['Permissive']);
  // Then small parts may go whole, the smallest first. Asked for too much at once, it would drop all of somebody.
  for (const error of [0.01, 0.02, 0.03, 0.045, 0.065, 0.09, 0.12, 0.16, 0.2]) { if (out.length <= most * 3) break; const next = cut(out, error, ['Permissive', 'Prune']); if (next.length < most * 1.5) break; out = next; }
  if (out.length > most * 3.6) out = MeshoptSimplifier.simplifySloppy(Uint32Array.from(list), at, 3, null, most * 3, 1)[0];
  return [...out];
}
function bodyOf(sheet: Sheet, s: Soup, map: (v: number) => { bones: number[]; weights: number[] }): { levels: Uint32Array[]; tall: number; round: number } {
  const known = new Map<number, number>(), place = (v: number): string => s.position.slice(v * 3, v * 3 + 3).map((c) => Math.round(c * 20000)).join();
  const put = (v: number): number => {
    const had = known.get(v); if (had !== undefined) return had; const n = sheet.kind.length, pulls = map(v); known.set(v, n);
    sheet.position.push(...s.position.slice(v * 3, v * 3 + 3)); sheet.normal.push(...s.normal.slice(v * 3, v * 3 + 3)); sheet.uv.push(s.uv[v * 2]!, s.uv[v * 2 + 1]!); sheet.bones.push(...pulls.bones); sheet.weights.push(...pulls.weights);
    sheet.colour.push(...s.colour.slice(v * 4, v * 4 + 4)); sheet.stuff.push(...s.stuff.slice(v * 3, v * 3 + 3)); sheet.kind.push(s.kind[v]!); return n;
  };
  const levels = MOST.map((most, l) => {
    // Head and body each have their share, so the seam between them has to stay as it is: else there would be a hole.
    const list = l ? s.far : s.near, head: number[] = [], body: number[] = []; for (let i = 0; i < list.length; i += 3) { const t = list.slice(i, i + 3); (t.every((v) => s.head[v] || s.kind[v]! & HAIR) ? head : body).push(...t); }
    const there = new Set(head.map(place)), held = new Uint8Array(s.kind.length); for (const v of body) if (there.has(place(v))) held[v] = 1; const both = new Set(body.filter((v) => held[v]).map(place)); for (const v of head) if (both.has(place(v))) held[v] = 1;
    const top = fewer(s, head, Math.round(most * HEADS[l]!), held), low = fewer(s, body, most - top.length / 3, held); return Uint32Array.from([...top, ...low].map(put));
  });
  let tall = 0, round = 0; for (let i = 0; i < s.position.length; i += 3) { tall = Math.max(tall, s.position[i + 1]!); round = Math.max(round, Math.hypot(s.position[i]!, s.position[i + 2]!)); }
  return { levels, tall: tall + 0.05, round: Math.max(round + 0.35, 1.2) };
}

// ---- movements, as the game's own people system puts every bone

/** A bone's own turn, shift and size at a moment. */
type Set3 = { q: Quaternion; p: Vector3; s: Vector3 }[];
interface Film { name: string; seconds: number; speed: number; moments: Float32Array[] }
/** What somebody does: how the game's own person is set before each step, and in what the step is told where the player is. */
interface Way { fps?: number; speed?: number; soft?: number; before?(): void; each?(t: number, dt: number): void; near?: V3 }

async function make(room: Room, folder: string, ground: Ground): Promise<Life> {
  await MeshoptSimplifier.ready; await room.loadModels(['folk']);
  const nothing: any = new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : k === Symbol.iterator ? function* () {} : nothing), apply: () => nothing, construct: () => nothing, set: () => true });
  const answering = (has: object): any => new Proxy(has, { get: (t: any, k) => (k in t ? t[k] : k === 'then' ? undefined : nothing), set: (t: any, k, v) => { t[k] = v; return true; } });

  // The town as the game lays it out, with those of the outposts among its people, as its world/outposts.ts adds them.
  const land = new room.Terrain(); land.build(); const town = room.buildTown(new room.Chunks((x: number, z: number) => land.h(x, z), {}), land), field = tableOf(folder, 'src/world/outposts.ts', 'FIELD_FOLK'), greets = tableOf(folder, 'src/ui/panels/dialog.ts', 'GREET');
  Object.assign(room.FOLK, field);
  const givers: string[] = []; for (const o of room.OUTPOSTS) {
    const [c, s] = [Math.cos(o.yaw), Math.sin(o.yaw)], at = (x: number, z: number): [number, number] => [o.x + x * c + z * s, o.z - x * s + z * c], [gx, gz] = at(0, 0.55), [vx, vz] = at(4.6, -3.25);
    town.npcs.push({ id: o.giver, role: 'Quests', x: gx, z: gz, yaw: o.yaw, idle: 'stand' }, { id: o.vendor, role: 'Supplies', x: vx, z: vz, yaw: o.yaw, idle: 'stand' }); givers.push(o.giver);
  }
  const eye = new room.Vector3(), npcs = new room.Npcs(answering({ town, human: { makeHumanoid: room.makeHumanoid, TOWN_LOOKS: room.TOWN_LOOKS }, terrain: land, scene: new room.Scene(), physics: { raycast: () => null }, camera: { position: eye, aspect: 1.6 }, pois: [], plateFns: [] }));
  npcs.bake = () => {};

  const picture = pictureOf(room, folder), sheet = new Sheet(), forms: Form[] = [], looks: Look[] = [], moves: Move[] = [], skeletons: Bone[][] = [], actors: Actor[] = [], left: string[] = [], used: string[] = [], counts: number[][] = [], many: number[] = [];
  const floor = (x: number, z: number, high: number): number | undefined => ground.under(x, z, high + 1.3, 2.4), paths: { who: string; at: V3[] }[] = [];

  for (const [i, n] of (npcs.list as any[]).entries()) {
    const key = n.key || givers.includes(n.id), high = land.h(n.x, n.z), solid = floor(n.x, n.z, high); if (solid === undefined) { left.push(`${n.name}: nothing to stand on at ${n.x.toFixed(1)}, ${n.z.toFixed(1)}`); continue; }
    if (Math.abs(solid - high) > 0.12) console.log(`  ${n.name} stands ${(solid - high).toFixed(2)} m over the bare land`);
    // The game builds the body and puts the tool in the hand; it is caught before it first moves.
    let rest: Matrix4[] = []; const made = room.makeHumanoid; npcs.game.human.makeHumanoid = (look: any) => { const rig = made(look), sk = (rig.root.getObjectByProperty('isSkinnedMesh', true) as SkinnedMesh).skeleton; rest = standing(rig, sk.bones); n.first = null; rig.still = true; const update = rig.update; rig.update = (dt: number, p: any) => { if (rig.still) return; update.call(rig, dt, p); }; return rig; };
    npcs.build(n); const { rig, prop } = n, mesh = rig.root.getObjectByProperty('isSkinnedMesh', true) as SkinnedMesh, { bones } = mesh.skeleton, size = rig.root.children[0].scale.y as number, inBody = (o: Object3D): Matrix4 => { rig.root.updateWorldMatrix(true, true); return rig.root.children[0].matrixWorld.clone().invert().multiply(o.matrixWorld); };
    if (prop && n.idle === 'carry') npcs.holdCrate(n);
    const held = prop ? inBody(prop) : null, soup = soupOf(room, rig, n.look, prop, held, picture.tile), undo = [...rest, ...(held ? [held] : [])].map((m) => m.clone().invert()); rig.still = false;

    const all = (): Object3D[] => [...bones, ...(prop ? [prop] : [])], now = (): Float32Array => {
      const out = new Float32Array(undo.length * 12), at = standing(rig, all()); at.forEach((m, b) => { const e = m.multiply(undo[b]!).elements; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) out[b * 12 + r * 4 + c] = e[c * 4 + r]!; }); return out;
    };
    const hold = (): Set3 => all().map((b) => ({ q: b.quaternion.clone(), p: b.position.clone(), s: b.scale.clone() })), set = (k: Set3): void => all().forEach((b, j) => { b.quaternion.copy(k[j]!.q); b.position.copy(k[j]!.p); b.scale.copy(k[j]!.s); });
    const films: Film[] = [], had = new Map<string, number>(), first = moves.length;
    /** A round of something. Its last part goes over into its beginning, bone by bone. */
    const film = (what: string, seconds: number, w: Way): number => {
      const known = had.get(what); if (known !== undefined) return known;
      const count = Math.round(seconds * (w.fps ?? 10)), dt = seconds / count, sub = Math.max(1, Math.round(dt * 60)), soft = Math.round((w.soft ?? 0.7) / dt), poses: Set3[] = [], [dx, dz] = [w.near?.[0] ?? 0, w.near?.[2] ?? 0], d = w.near ? Math.hypot(dx, dz) : 99;
      npcs.talking = null; n.mode = n.path ? 'walk' : 'post'; n.curSpeed = 0; n.modeT = 0; n.yaw = n.baseYaw; w.before?.();
      const step = (t: number): void => { npcs.time += dt / sub; w.each?.(t, dt / sub); npcs.pose(n, dt / sub, dx, dz, d); rig.root.position.set(n.x, n.y, n.z); rig.root.rotation.y = n.yaw; rig.update(dt / sub, n.pose); if (prop && n.idle === 'carry') npcs.holdCrate(n); };
      const lead = Math.ceil(2 / seconds) * seconds; for (let t = -lead; t < -1e-6; t += dt / sub) step(t);
      for (let f = 0; f < count + soft; f++) { poses.push(hold()); for (let k = 1; k <= sub; k++) step(f * dt + k * dt / sub); }
      for (let f = 0; f < soft; f++) { const u = (f + 1) / (soft + 1), from = poses[count + f]!; poses[f]!.forEach((b, j) => { b.q.copy(from[j]!.q.clone().slerp(b.q, u)); b.p.lerpVectors(from[j]!.p, b.p.clone(), u); }); }
      const moments = poses.slice(0, count).map((p) => { set(p); return now(); }); npcs.talking = null;
      films.push({ name: `${n.id} ${what}`, seconds, speed: w.speed ?? 0, moments }); const at = first + films.length - 1; had.set(what, at); return at;
    };

    // ---- where they are and what they do there
    const walks = n.path as { pts: [number, number][]; cum: number[]; len: number } | null, plan: Leg[] = []; let ahead = 0;
    if (walks) {
      // One round behind the game's own carrot, a step to the right of the path's middle, as they keep to when somebody comes the other way.
      const at = (s: number): [number, number] => { s = ((s % walks.len) + walks.len) % walks.len; let k = 0; while (k < walks.pts.length - 1 && walks.cum[k + 1]! < s) k++; const a = walks.pts[k]!, b = walks.pts[(k + 1) % walks.pts.length]!, l = walks.cum[k + 1]! - walks.cum[k]!, u = l > 1e-5 ? (s - walks.cum[k]!) / l : 0; return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]; };
      const SOFT = 1.3, RIGHT = 0.36, steps = Math.round(walks.len / 0.7), pts = Array.from({ length: steps }, (_, k): [number, number] => {
        const s = n.s + n.dir * walks.len * k / steps, near = [-1, -0.5, 0, 0.5, 1].map((o) => at(s + o * SOFT)), mid = [0, 1].map((c) => near.reduce((v, p) => v + p[c]!, 0) / near.length), a = at(s - n.dir * SOFT), b = at(s + n.dir * SOFT), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        return [mid[0]! - (b[1] - a[1]) / l * RIGHT, mid[1]! + (b[0] - a[0]) / l * RIGHT];
      });
      const way = pts.map(([x, z]): V3 => { const y = floor(x, z, land.h(x, z)); if (y === undefined) throw new Error(`${n.name} walks off the ground at ${x.toFixed(1)}, ${z.toFixed(1)}`); return [x, y, z]; }); paths.push({ who: n.name, at: way });
      // How long one round of the feet takes at that pace, by the game's own count of it.
      n.mode = 'walk'; n.curSpeed = n.speed; npcs.pose(n, 1 / 60); let turned = 0, was = rig.anim.phase; for (let k = 0; k < 600; k++) { rig.update(1 / 60, n.pose); turned += (rig.anim.phase - was + 1) % 1; was = rig.anim.phase; }
      const cycle = 10 / turned, going = film(n.idle === 'carry' ? 'carries' : 'walks', cycle, { fps: 18, speed: n.speed, soft: 0, before: () => { n.curSpeed = n.speed; }, each: () => { n.waveT = 0; } });
      const rests = n.idle === 'carry' ? 0 : Math.max(1, Math.round(walks.len / n.speed / 28)), looks_ = rests ? film('looks about', 2 * Math.PI / 1.6, { before: () => { n.mode = 'pause'; n.waveCd = 1e9; }, each: (t) => { n.modeT = t; } }) : 0;
      const yaw = (k: number): number => { const a = way[(k + steps) % steps]!, b = way[(k + 1 + steps) % steps]!; return Math.atan2(b[0] - a[0], b[2] - a[2]); }, place = (k: number): Place => { const p = way[k % steps]!; return { x: p[0], y: p[1], z: p[2], yaw: yaw(k) }; };
      const part = (from: number, to: number): Leg => ({ way: Array.from({ length: to - from + 1 }, (_, k): Step => { const a = way[(from + k) % steps]!, b = way[(from + k + 1) % steps]!; return { ...place(from + k), seconds: Math.max(0.05, Math.hypot(b[0] - a[0], b[2] - a[2])) / n.speed }; }), does: going });
      if (!rests) plan.push(part(0, steps)); else for (let r = 0; r < rests; r++) { const a = Math.round(steps * r / rests), b = Math.round(steps * (r + 1) / rests); plan.push(part(a, b), { at: place(b), seconds: 3.2 + n.seed * 2, does: looks_ }); }
    } else {
      const post: Place = { x: n.x, y: solid, z: n.z, yaw: n.baseYaw }, stays = !key, L = 12.6;
      const does = n.idle === 'hammer' ? film('hammers', 1.15 * 4, { fps: 15 }) : n.idle === 'sweep' ? film('sweeps', 1.7 * 4, { fps: 12 }) : n.idle === 'carry' ? film('holds', L, {}) : n.idle === 'sit' ? film('sits', L, {})
        // Two who gossip take turns of 4.2 s, by one clock.
        : n.idle === 'talk' ? film('gossips', 8.4, { fps: 12, before: () => { npcs.time = Math.ceil((npcs.time + n.pairSeed) / 8.4) * 8.4 - n.pairSeed; } }) : film('stands', L, {});
      plan.push({ at: post, seconds: n.idle === 'talk' ? 8.4 : 60, does, ...(stays ? { stays: true } : {}), ...(n.idle === 'talk' ? { together: true } : {}) }); ahead = n.idle === 'talk' ? 0 : i * 3.1;
    }

    // ---- what they say
    const own = (n.folk ? n.folk.lines : greets[n.id]) as string[], says = own.filter((l) => { const no = NOT_HERE.find(([begins]) => l.startsWith(begins)); if (no) left.push(`${n.name}: “${l}” needs a ${no[1]}`); return !no; }); used.push(...says.map((l) => `${n.name}: ${l}`));
    // One of them for each talk, one after another, and each a breath at a time: first the beginnings, then what follows them.
    const pages: Page[] = [], after: Page[] = []; says.forEach((l, k) => { const b = beats(l); pages.push({ says: b[0]!, next: b.length > 1 ? says.length + after.length : -1, ...(says.length > 1 ? { when: [['times', '=', k, says.length]] } : {}) }); b.slice(1).forEach((t, j) => after.push({ says: t, next: j + 2 < b.length ? says.length + after.length + 1 : -1 })); });
    const text = says.length ? says.join(' ') : own[0]!, firm = n.id.startsWith('quest'), hands = film('talks', firm ? 2.3 * 3 : 3.1 * 2, {
      fps: 15, near: [Math.sin(n.baseYaw) * 2.2, 0, Math.cos(n.baseYaw) * 2.2], before: () => { npcs.talking = n; n.mode = 'dialog'; npcs.nodT = -1; eye.set(n.x + Math.sin(n.yaw) * 2.2, n.y + n.height * 0.9 - (n.idle === 'sit' ? 0.5 : 0), n.z + Math.cos(n.yaw) * 2.2); },
      each: (t, dt) => { const s = ((t * 30) % text.length + text.length) % text.length; room.speech.speaking = true; room.speech.text = text; room.speech.shown = s; npcs.perform(dt); },
    });
    if (walks) { n.mode = 'walk'; }

    // ---- fewer bones, and the body itself
    const parent = (b: Object3D): number => { for (let p = b.parent; p; p = p.parent) { const k = bones.indexOf(p as any); if (k >= 0) return k; } return -1; }, order: Bone[] = [...bones.map((b, k): Bone => { const up = parent(b); return { joint: new Vector3().setFromMatrixPosition(rest[k]!).toArray(), name: b.name, ...(up >= 0 ? { parent: up } : {}) }; }), ...(held ? [{ joint: new Vector3().setFromMatrixPosition(held).toArray(), name: 'carried', parent: bones.findIndex((b) => b.name === (n.idle === 'carry' ? 'chest' : 'hand_R')) }] : [])];
    const fold = foldBones(order, soup, films.flatMap((f) => f.moments), 64, (name) => (/^(eye|lid|brow|corner|jaw|cheek|nose)/.test(name) ? 20 : 1)); for (const l of fold.lost) console.log(`  ${n.name}: the bone ${l.bone} is folded, ${(l.off * 1000).toFixed(1)} mm off at most`); many.push(fold.kept.length);
    const skeleton = skeletons.push(fold.skeleton.map((b): Bone => ({ joint: b.joint, ...(b.parent !== undefined ? { parent: b.parent } : {}), ...(b.name === 'head' ? { name: 'head' } : {}) }))) - 1, { levels, tall, round } = bodyOf(sheet, soup, (v) => foldPulls(soup.bones, soup.weights, v, fold)); counts.push(levels.map((l) => l.length / 3)); if (process.env.TELL) console.log(`  ${n.name}: ${soup.near.length / 3} and ${soup.far.length / 3} there, ${counts.at(-1)!.join(' ')}`);
    for (const f of films) moves.push({ name: f.name, seconds: f.seconds, loops: true, speed: f.speed, moments: f.moments.map((m) => foldMoment(m, fold)), skeleton });
    const form = forms.push({ levels, until: UNTIL, tall, round, shade: [60, 80], skeleton }) - 1, look = looks.push([[(mesh.material as any).brim.value.y, 0, 0, 0]]) - 1, sits = n.idle === 'sit' && !walks ? 0.5 : 0;
    actors.push(person({
      id: n.id, name: n.name, role: trade(n.title), form, look, size, plan, ahead, talks: hands, says: [...pages, ...after],
      manner: { reach: key ? 3.3 : 2.8, notices: key ? 5.5 : walks ? 2.6 : 3, eyes: n.height * 0.9 - sits, hint: n.height + 0.2 - (sits ? 0.42 : 0) },
    }));
    rig.root.removeFromParent();
  }

  // Whoever walks past somebody who stands there ought not to go through them.
  for (const p of paths) for (const a of actors) { const l = a.plan[0]!; if (!('at' in l)) continue; const near = Math.min(...p.at.map((q) => Math.hypot(q[0] - l.at.x, q[2] - l.at.z))); if (near < 0.7) console.log(`  ${p.who} passes ${near.toFixed(2)} m from ${a.name}`); }
  for (const l of left) console.log(`  left out: ${l}`);
  for (const l of used) console.log(`  says: ${l}`);
  console.log(`  ${actors.length} people, ${actors.filter((a) => a.says?.length).length} of them can be spoken to, ${used.length} lines; without a line: ${actors.filter((a) => !a.says?.length).map((a) => a.name).join(', ')}`);
  console.log(`  triangles by level: ${MOST.map((_, l) => `${Math.min(...counts.map((c) => c[l]!))} to ${Math.max(...counts.map((c) => c[l]!))}`).join(', ')}; bones: ${Math.min(...many)} to ${Math.max(...many)}`);
  return {
    zone: 'cratefall', skeletons, corners: sheet.done(), forms, looks, moves, actors, shading: readFileSync(new URL('look.wgsl', import.meta.url), 'utf8'), picture: picture.bytes,
    // As panels.css there has a conversation, in the words of `web/talk.js`: no box, only the darkened foot of the picture.
    box: {
      font: '"Avenir Next Condensed", "Roboto Condensed", "Arial Narrow", "Helvetica Neue", system-ui, sans-serif', wide: '560 0.92', foot: '0.04', pad: '6 8 8', round: '0', box: '#00000000 #00000000', shade: '0.82', edge: '0 solid #00000000', side: '0 solid #00000000',
      plate: '#00000000', plate_edge: '#00000000', name: '19 #ffffff', role: '12 #e3d9c6', text: '19 1.5 21 #fbf7ee', more: '#e8c78e', key: '#1c2128 #3a414b #f3ede2', types: '28 93 174',
    },
  };
}

export default { imports, make } satisfies LifeRecipe;
