// The people of Mossgate as that game has them on the morning after the sun has come back: the folk at their posts and on their rounds,
// those under the hills, and the wayfarers on its roads. Bodies, clothes, movements, places and words are the game's own. What is left
// out, and why, is printed.
import { readFileSync } from 'node:fs';
import type { BufferGeometry, Mesh, Object3D, Object3D as Joint } from 'three';
import { Matrix4, Vector3 } from 'three';
// @ts-expect-error three.js ships this one without types.
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';
import { person, writeWebp, type Actor, type Bone, type Corners, type Form, type Ground, type Leg, type Life, type LifeRecipe, type Look, type Move, type Page, type Place, type Step } from '@engine2/sdk/life';
import { UP } from '../shaders/common.ts';

const imports = `
export { B, buildHuman, buildWeapon, attachLongbow, NPC_LOOKS, newAnim, poseHuman } from './src/art/human';
export { Geo } from './src/art/geo';
export { Folk } from './src/game/folk';
export { HOLLOW_NPCS } from './src/world/hollow';
export { UNDER_NPCS } from './src/world/undergrowth';
export { FIELD_NPCS } from './src/game/data/population';
export { NPCS } from './src/data/roster';
export { ROUNDS } from './src/game/life/rounds';
export { Path } from './src/game/life/paths';
export { ADVENTURERS, lookOf } from './src/game/life/people';
export { Travellers, buildLifeMap } from './src/game/life/travellers';
export { GREETINGS } from './src/sim/quests/content/greetings';
export { LINES } from './src/game/life/lines';
export { waterAt } from './src/render/water';
export { World } from './src/game/world';
export { G } from './src/render/globals';
export { Scene, PerspectiveCamera } from 'three';`;

/* eslint-disable @typescript-eslint/no-explicit-any */
type Room = any;

// ---- what is said

/** The story's flags on that morning, as its main quests set them one after another. The zone is this: the sun is up and every fire burns. */
const BY_NOW = ['got_first_flame', 'rootlift_unlocked', 'wheel_seen', 'morning_broke', 'main_unfinished_giant'];
/** Stages that speak of something the player did there, and nobody did here. The one before it stays. */
const NOBODY_DID: Record<string, string> = { boar_tamed: 'speaks of a boar that the player tamed', glowworm_sky_seen: 'speaks of what the player did in a quest', side_kettle_dent: 'thanks for a quest', side_tuft_hat: 'thanks for a quest' };
/** Lines, by how they begin, that need what isn't here. */
const NOT_HERE: [string, string][] = [
  ['Sunshine makes the paint pop!', 'shop'], ['Blades, bows and burny', 'shop'], ['New stock comes in', 'shop'], ['That staff of Wren', 'shop'], ['Bring me a weapon', 'shop'],
  ['Your pack looks full', 'shop'], ['Bounty board', 'fight'], ['Shiny things for Tuft', 'shop'], ['Lanterns! Lovely', 'shop'], ['Buy two', 'shop'], ['Ferry’s a penny', 'price'],
];
/** Lines from before that morning that are as true on it: no gloom, no errand and no shop in them. They come after the morning's own, so that who talks again hears more. */
const STILL_TRUE = ['You look peaky.', 'Wipe your feet, dear.', 'Hm.', 'The stones speak to those who listen.', 'What has a face but no mouth', 'I read the stones.', 'Hobb sees you.', 'The crag is Hobb’s.', 'Bog’s quiet today.', 'Last quarryman, that’s me.',
  'Flour everywhere!', 'Wheel turns, stones grind', 'Hm-hm. Up-top walks down.', 'Sit, sprout.', 'A lantern tells where you are.', 'Up or down? Lift goes both.', 'Hold the rail.'];
/** What they are, without what the player gets from them. */
const trade = (role: string): string => role.split(' · ').filter((w) => !/^(quests|levels .*|weapons|upgrades|packs|trinkets)$/i.test(w)).join(' · ');

// ---- bodies

const INK = 2, SHINES = 4, FPS = 10, PACE = 1.35;
/** Triangles at each level, the ink with them; metres up to which each is wanted; and metres at which its ink has the room's width. */
const MOST = [6000, 1500, 600, 300] as const, BODY = [3400, 950, 380, 180] as const, UNTIL = [9, 20, 38] as const, INKS = [5, 14, 28, 45] as const;
class Sheet {
  position: number[] = []; normal: number[] = []; bones: number[] = []; colour: number[] = []; stuff: number[] = []; kind: number[] = [];
  done(): Corners {
    const n = this.kind.length, weights = new Float32Array(n * 4), bones = new Uint8Array(n * 4); this.bones.forEach((b, i) => { bones[i * 4] = b; weights[i * 4] = 1; });
    return { position: Float32Array.from(this.position), normal: Float32Array.from(this.normal), uv: new Float32Array(n * 2), bones, weights, colour: Float32Array.from(this.colour), stuff: Float32Array.from(this.stuff), kind: Uint16Array.from(this.kind) };
  }
}
/** A body with all it wears and holds: its corners at rest, before the scale of whoever it is. */
interface Soup { at: number[]; up: number[]; soft: number[]; bone: number[]; colour: number[]; plain: number[]; shining: number[]; inked: number[] }
const parentBone = (o: Object3D, bones: Joint[]): number => { for (let p: Object3D | null = o; p; p = p.parent) { const i = bones.indexOf(p); if (i >= 0) return i; } return 0; };
function soupOf(rig: any): Soup {
  rig.clear(); rig.snap(); rig.apply(0, Infinity); rig.root.updateWorldMatrix(true, true);
  const s: Soup = { at: [], up: [], soft: [], bone: [], colour: [], plain: [], shining: [], inked: [] }, back = (rig.root.matrixWorld as Matrix4).clone().invert(), v = new Vector3();
  rig.root.traverseVisible((o: Mesh & { isSkinnedMesh?: boolean; material: any }) => {
    if (!o.isMesh || o.material.uniforms?.uWidth) return;
    const g = o.geometry as BufferGeometry, from = s.bone.length, at = back.clone().multiply(o.matrixWorld), A = g.attributes, glows = !o.material.uniforms.uRim, tint = o.material.uniforms.uTint?.value ?? { r: 1, g: 1, b: 1 }, own = o.isSkinnedMesh ? -1 : parentBone(o, rig.bones);
    for (let i = 0; i < A.position!.count; i++) {
      s.at.push(...v.fromBufferAttribute(A.position!, i).applyMatrix4(at).toArray()); s.up.push(...v.fromBufferAttribute(A.normal!, i).transformDirection(at).toArray());
      s.soft.push(...(A.aSmooth ? v.fromBufferAttribute(A.aSmooth, i).transformDirection(at) : v).toArray()); s.bone.push(own >= 0 ? own : A.skinIndex!.getX(i));
      s.colour.push(A.color!.getX(i) * tint.r, A.color!.getY(i) * tint.g, A.color!.getZ(i) * tint.b);
    }
    const list = Array.from(g.index!.array, (k) => k + from); (glows ? s.shining : s.plain).push(...list); if (!glows) s.inked.push(...list);
  });
  return s;
}
/** Fewer triangles on the same corners. */
function fewer(s: Soup, list: number[], most: number, ink: boolean): number[] {
  if (list.length <= most * 3) return list;
  let index = Uint32Array.from(list), n = s.bone.length;
  const at = Float32Array.from(s.at), wide = 9, more = new Float32Array(n * wide);
  // The ink has no colour and no edges: corners in one place are one.
  if (ink) { const first = new Map<string, number>(); index = index.map((v) => { const key = `${s.at.slice(v * 3, v * 3 + 3).map((c) => Math.round(c * 2000))} ${s.bone[v]}`, had = first.get(key); if (had === undefined) first.set(key, v); return had ?? v; }); }
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { more[i * wide + k] = ink ? 0 : s.up[i * 3 + k]!; more[i * wide + 3 + k] = ink ? 0 : Math.sqrt(s.colour[i * 3 + k]!); more[i * wide + 6 + k] = k === 0 ? s.bone[i]! * 0.5 : 0; }
  let out: Uint32Array = index;
  for (const goal of [most * 3, most * 2]) { [out] = MeshoptSimplifier.simplifyWithAttributes(index, at, 3, more, wide, [0.06, 0.06, 0.06, 0.35, 0.35, 0.35, 1, 0, 0], null, goal, 1, ['Permissive', 'Prune']); if (out.length <= most * 3) break; }
  return [...out];
}
function bodyOf(sheet: Sheet, s: Soup, size: number): { levels: Uint32Array[]; tall: number; round: number } {
  const known = new Map<string, number>(), put = (v: number, kind: number, off: number): number => {
    const key = `${v} ${kind} ${off}`, had = known.get(key); if (had !== undefined) return had;
    const n = sheet.kind.length, up = s.up.slice(v * 3, v * 3 + 3), soft = s.soft.slice(v * 3, v * 3 + 3), c = s.colour.slice(v * 3, v * 3 + 3), hot = Math.max(1, ...c); known.set(key, n);
    sheet.position.push(...[0, 1, 2].map((k) => s.at[v * 3 + k]! + soft[k]! * off)); sheet.normal.push(...up); sheet.bones.push(s.bone[v]!); sheet.kind.push(kind);
    sheet.colour.push(...(kind & INK ? [0, 0, 0, 0] : [...c.map((x) => (x / hot) ** (1 / 2.2)), (hot - 1) / 8])); sheet.stuff.push(...(kind & INK ? [0, 0, 0] : up.map(Math.abs)));
    return n;
  };
  const levels = MOST.map((most, l) => {
    const body = fewer(s, s.plain, BODY[l]!, false), shine = fewer(s, s.shining, Math.ceil(BODY[l]! / 12), false), ink = fewer(s, s.inked, most - (body.length + shine.length) / 3, true);
    // The room's ink is 12 mm at 11.8 m, less beside one and more from afar.
    const off = 0.012 * Math.min(3.2, Math.max(0.55, INKS[l]! * 0.085)) / size;
    return Uint32Array.from([...body.map((v) => put(v, 0, 0)), ...shine.map((v) => put(v, SHINES, 0)), ...ink.map((v) => put(v, INK, off))]);
  });
  let tall = 0, round = 0; for (let i = 0; i < s.at.length; i += 3) { tall = Math.max(tall, s.at[i + 1]!); round = Math.max(round, Math.hypot(s.at[i]!, s.at[i + 2]!)); }
  return { levels, tall: tall + 0.05, round: Math.max(round + 0.35, 1.2) };
}

// ---- movements, as the game's own poses put every bone

/** What one does with body and hands for a while. `t`: seconds since it began. */
/** Metres of way for one radian of the stride. That game has 0.6 and a little more, so its people glide 0.8 m with each step. Here it is what the
 * swing of its legs covers at that pace, a little less since the joints follow late: the same legs, only quicker, and the feet stay where they stand. */
const strideOf = (pace: number, size: number): number => 2 * 0.6 * size * Math.sin(0.42 + Math.min(1, pace / 6.5) * 0.62) / Math.PI * 0.92;
interface Way { mode?: string; speed?: number; look?: (t: number) => number; talks?: boolean; does?: (t: number) => string; stand?: boolean; armed?: string; stride?: number }
class Mover {
  readonly rig: any; readonly anim: any; readonly room: Room; readonly wren: boolean;
  constructor(room: Room, rig: any, seed: number, wren: boolean) { this.room = room; this.rig = rig; this.anim = room.newAnim(seed); this.wren = wren; }
  frame(dt: number, t: number, w: Way): void {
    const { rig, anim: a, room } = this, B = room.B, clip = w.does?.(t) ?? '';
    a.time += dt; a.mode = clip.startsWith(':') ? clip.slice(1) : w.mode ?? 'none'; a.speaking = !!w.talks; a.speed = w.speed ?? 0; if (w.speed) a.phase += w.speed / w.stride! * dt;
    if (clip && !clip.startsWith(':')) { if (a.action !== clip) { a.action = clip; a.actionT = 0; } a.actionT = Math.min(1, a.actionT + dt / 1.2); } else { a.action = ''; a.actionT = 0; }
    const rate = room.poseHuman(rig, a), look = w.look?.(t) ?? 0;
    // folk.ts: the weight goes slowly from foot to foot, and the head turns to what is looked at.
    if (w.stand) { const sway = Math.sin(a.time * 0.45 + a.seed) * 0.03; rig.r(B.Hips, 0, 0, sway); rig.r(B.Spine, 0, 0, -sway * 0.8); }
    rig.r(B.Head, -0.05 * Math.min(1, Math.abs(look)), look * 0.78, 0); rig.r(B.Spine, 0, look * 0.22, 0);
    if (this.wren) for (const e of [B.EyeL, B.EyeR]) rig.r(e, 0, look * 0.13);
    rig.apply(dt, rate);
  }
  /** Every bone, from the resting surface to where it is. */
  moment(): Float32Array {
    const { rig } = this, out = new Float32Array(rig.bones.length * 12), m = new Matrix4(); rig.root.updateWorldMatrix(true, true); const back = rig.root.matrixWorld.clone().invert();
    rig.bones.forEach((b: Joint, i: number) => { const e = m.copy(back).multiply(b.matrixWorld).multiply(rig.mesh.skeleton.boneInverses[i]).elements; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) out[i * 12 + r * 4 + c] = e[c * 4 + r]!; });
    return out;
  }
  /** A round of it. Its last half a second goes over into its beginning, bone by bone in the game's own angles. */
  record(name: string, seconds: number, w: Way, fps = FPS): Omit<Move, 'skeleton'> {
    const { rig, anim: a } = this, many = Math.round(seconds * fps), dt = seconds / many, sub = Math.max(1, Math.round(dt * 60)), soft = w.speed ? 0 : Math.round(0.6 / dt), poses: Float32Array[] = [];
    const begun = { ...a }; a.action = ''; rig.snap(); for (let t = -1; t < -1e-6; t += 1 / 60) this.frame(1 / 60, -1, w);
    for (let i = 0; i < many + soft; i++) { poses.push(rig.shown.slice()); for (let k = 0; k < sub; k++) this.frame(dt / sub, i * dt + (k + 1) * dt / sub, w); }
    for (let i = 0; i < soft; i++) { const u = (i + 1) / (soft + 1); poses[i] = poses[many + i]!.map((v, k) => v + (poses[i]![k]! - v) * u); }
    poses.length = many; Object.assign(a, begun);
    const moments = poses.map((p) => { rig.pose.set(p); rig.snap(); rig.apply(0, Infinity); return this.moment(); });
    return { name, seconds, loops: true, speed: w.speed ?? 0, moments };
  }
}

// ---- the light under the hills

type V3 = [number, number, number];
const HALF = 250;
/** The room's own cave light at a place, and the fire next to it (as src/caves.ts bakes it into the rock there). */
function caveLight(w: any): (x: number, y: number, z: number) => Look {
  for (const f of w.fires.all()) if (f.under) w.fires.light(f.id, true);
  w.map.invalidateCave(); w.map.update();
  const map = w.map.caveLighting, data = map.data as Uint8Array, n = w.map.n as number, levels = data.length / 4 / n / n, STEP = 2;
  return (x, y, z) => {
    const u = (x + HALF) / 500 * n - 0.5, v = (z + HALF) / 500 * n - 0.5, l = Math.min(levels - 1.001, Math.max(0, (y - w.H.floorAt(x, z)) / STEP)), i = Math.floor(u), j = Math.floor(v), k = Math.floor(l), glow: V3 = [0, 0, 0];
    for (let c = 0; c < 8; c++) { const a = c & 1, b = (c >> 1) & 1, d = c >> 2, t = (a ? u - i : 1 - u + i) * (b ? v - j : 1 - v + j) * (d ? l - k : 1 - l + k), o = (i + a + (j + b) * n + (k + d) * n * n) * 4; for (let e = 0; e < 3; e++) glow[e]! += data[o + e]! / 127.5 * t; }
    let fire = [0, 1, 0, 0];
    for (const f of w.fires.all()) { if (!f.under) continue; const d = [f.pos.x - x, f.pos.y + 0.5 - y, f.pos.z - z], far = Math.hypot(...d), r = f.kind === 'beacon' ? 46 : 15, t = far < r ? (1 - far / r) ** 2 * 0.58 : 0; if (t > fire[3]!) fire = [...d.map((c) => c / far), t]; }
    return [[...glow, 1], fire];
  };
}

async function make(room: Room, _folder: string, ground: Ground): Promise<Life> {
  await MeshoptSimplifier.ready;
  const quality = { name: 'high', dprCap: 2, msaa: 4, shadowSize: 2048, shadowRange: 70, bloomLevels: 5, grassDensity: 0, drawDistance: 1 };
  const world = new room.World({ scene: new room.Scene(), camera: new room.PerspectiveCamera(), quality, post: {}, detail: 1, shadowsOn: true }, { on: () => () => {}, off() {}, emit() {} }), H = world.H, { B } = room, light = caveLight(world);
  const sheet = new Sheet(), forms: Form[] = [], looks: Look[] = [[[0, 0, 0, 0]]], moves: Move[] = [], skeletons: Bone[][] = [], actors: Actor[] = [], left: string[] = [], counts: number[][] = [], used: string[] = []; let backed = 0;

  /** The zone's ground at a place that the room has at this height, and that is where one stands. */
  const floor = (x: number, z: number, high: number): number | undefined => ground.under(x, z, high - UP + 0.9, 2.4);
  const body = (rig: any, size: number): { form: number; skeleton: number } => {
    const inverse = rig.mesh.skeleton.boneInverses as Matrix4[], skeleton = skeletons.push(rig.bones.map((b: Joint, i: number): Bone => { const up = rig.bones.indexOf(b.parent); return { joint: new Vector3().setFromMatrixPosition(inverse[i]!.clone().invert()).toArray(), ...(up >= 0 ? { parent: up } : {}), ...(i === B.Head ? { name: 'head' } : {}) }; })) - 1;
    const { levels, tall, round } = bodyOf(sheet, soupOf(rig), size); counts.push(levels.map((l) => l.length / 3));
    return { form: forms.push({ levels, until: UNTIL, tall, round, shade: [70, 110], skeleton }) - 1, skeleton };
  };
  const mover = (rig: any, seed: number, skeleton: number, who: string): ((what: string, seconds: number, w: Way, fps?: number) => number) => {
    const m = new Mover(room, rig, seed, who === 'wren'), had = new Map<string, number>();
    return (what, seconds, w, fps) => { let n = had.get(what); if (n === undefined) { n = moves.push({ ...m.record(`${who} ${what}`, seconds, w, fps), skeleton }) - 1; had.set(what, n); } return n; };
  };
  /** A way over the ground, in steps of about 0.8 m. If it begins or ends a little aside of the path, its first or last metres lead there. */
  const over = (path: any, lane: number, speed: number, first: Place, last: Place, does: number): Leg | undefined => {
    const many = Math.max(2, Math.ceil(path.len / 0.8)), on = (s: number): V3 => { const o = path.at(s, lane, { x: 0, z: 0, yaw: 0 }); return [o.x, 0, o.z]; }, [b, e] = [on(0), on(path.len)], NEAR = Math.min(4, path.len / 2), at: V3[] = [];
    for (let i = 0; i <= many; i++) {
      const s = path.len * i / many, p = on(s), u = Math.max(0, 1 - s / NEAR), v = Math.max(0, 1 - (path.len - s) / NEAR), x = p[0] + (first.x - b[0]) * u + (last.x - e[0]) * v, z = p[2] + (first.z - b[2]) * u + (last.z - e[2]) * v;
      const y = i === 0 ? first.y : i === many ? last.y : floor(x, z, H.h(x, z)); if (y === undefined) return undefined; at.push([x, y, z]);
    }
    const way = at.map((p, i): Step => { const q = at[Math.min(many, i + 1)]!, o = at[Math.min(many, i + 1) - 1]!, far = Math.hypot(q[0] - o[0], q[2] - o[2]); return { x: p[0], y: p[1], z: p[2], yaw: Math.atan2(q[0] - o[0], q[2] - o[2]), seconds: Math.max(far, 0.02) / speed }; });
    return { way, does };
  };

  // ---- the folk
  const all = [...Object.entries(room.HOLLOW_NPCS), ...Object.entries(room.FIELD_NPCS), ...Object.entries(room.UNDER_NPCS)] as [string, [number, number, number]][];
  const WORK: Record<string, string> = { maeve: 'hammer', dunmow: 'sweep', teasel: 'sit' };
  for (const [i, [id, [x, z, facing]]] of all.entries()) {
    const under = id in room.UNDER_NPCS, look = room.NPC_LOOKS[id], size = look.size ?? 1, { name, role } = room.NPCS[id], rig = room.buildHuman(look), seed = i * 1.37 + 0.4;
    // The room's own seat for the one who sits, and its own tools for those who work.
    const p: any = { id, rig, x, z, y: under ? H.floorAt(x, z) + (id === 'rootwhistle' ? 0.3 : 0) : H.h(x, z), size, home: facing, yaw: facing, work: WORK[id] ?? 'none' }, self = { g: { world }, propMat: { uniforms: { uRim: 1 } }, propInk: { uniforms: { uWidth: 1 } } };
    const seated = p.work === 'sit' && room.Folk.prototype.seat.call(self, p); room.Folk.prototype.dress.call(self, p);
    const solid = floor(p.x, p.z, under ? p.y : H.h(p.x, p.z)); if (solid === undefined) { left.push(`${name}: nothing to stand on at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`); continue; }
    const post: Place = { x: p.x, y: seated ? p.y - UP : solid, z: p.z, yaw: p.home };
    if (Math.abs(p.y - UP - solid) > 0.15 && !seated) console.log(`  ${name} stands ${(solid - p.y + UP).toFixed(2)} m from the height the room has`);

    const { form, skeleton } = body(rig, size), move = mover(rig, seed, skeleton, id), chatty: Record<string, number> = { marigold: 0.55, fennick: 0.15, wren: 0.3, tuft: 0.35, pip: 0.4, miller: 0.35 };
    // They stand, and now and then their hands say something, as often as folk.ts has it.
    const L = 2 * Math.PI / 0.45, rest = 1.9 + 5 + 4.5 * (1 - (chatty[id] ?? 0)), turns = Math.max(1, Math.round(L / rest)), gesture = (t: number): string => { const u = ((t / L * turns + 0.5) % 1) * L / turns; return u < 2 ? ':talk' : ''; };
    const idle = (): number => move('stands', L, { stand: true, does: gesture }), talks = seated ? move('talks', 7.4, { mode: 'sit', talks: true }, 15) : move('talks', 4 / 0.54, { mode: 'talk', talks: true, stand: true }, 15);
    const work = (): number => (seated ? move('sits', L, { mode: 'sit' }) : p.work === 'hammer' ? move('hammers', 4 / 1.3, { mode: 'hammer', stand: true }, 15) : p.work === 'sweep' ? move('sweeps', 2 * Math.PI / 2.2 * 2, { mode: 'sweep', stand: true }) : idle());
    const walk = (carry: boolean): number => move(carry ? 'carries' : 'walks', 2 * Math.PI * strideOf(PACE, size) / PACE, { speed: PACE, stride: strideOf(PACE, size), mode: carry ? 'carry' : 'none' }, 28);
    const plan: Leg[] = [], round = room.ROUNDS[id];
    if (!round) plan.push({ at: post, seconds: 60, does: work(), ...(seated ? { stays: true } : {}) });
    else {
      const at = round.stops.map((s: any, k: number): Place => (k === 0 ? post : { x: s.x, y: floor(s.x, s.z, H.h(s.x, s.z)) ?? NaN, z: s.z, yaw: s.face }));
      round.stops.forEach((s: any, k: number) => {
        const does = k === 0 ? work() : s.doing === 'carry' ? move('holds', L, { mode: 'carry', stand: true }) : s.doing === 'look' ? move('looks about', 2 * Math.PI / 0.4, { stand: true, look: (t) => Math.sin(t * 0.4) * 0.7 }) : s.doing === 'kindle' ? move('kindles', 5.5, { stand: true, does: (t) => (t > 2.2 && t < 3.4 ? 'kindle' : '') }, 15) : idle();
        const to = (k + 1) % at.length, path = new room.Path([[s.x, s.z], ...round.via[k], [round.stops[to].x, round.stops[to].z]]), way = over(path, 0, PACE, at[k]!, at[to]!, walk(s.doing === 'carry'));
        if (!way || Number.isNaN(at[k]!.y)) throw new Error(`${name} can't go from stop ${k} of the round`); plan.push({ at: at[k]!, seconds: s.secs, does }, way);
      });
    }

    // What they say: the last stage of the story that has been reached.
    const set = room.GREETINGS[id]; let lines = set.lines as string[]; const still: string[] = [];
    for (const a of set.after ?? []) { const flag = a.flag ?? a.quest; if (NOBODY_DID[flag]) { for (const l of a.lines) left.push(`${name}: “${l}” ${NOBODY_DID[flag]}`); continue; } if (!BY_NOW.includes(flag)) { for (const l of a.lines) left.push(`${name}: “${l}” belongs to a later part of the story (${flag})`); continue; } for (const l of lines) if (!a.lines.includes(l)) { if (STILL_TRUE.some((b) => (b === 'Hm.' ? l === b : l.startsWith(b)))) still.push(l); else left.push(`${name}: “${l}” belongs to an earlier part of the story`); } lines = a.lines; }
    backed += still.length; const says = [...lines, ...still].filter((l) => { const no = NOT_HERE.find(([begins]) => l.startsWith(begins)); if (no) left.push(`${name}: “${l}” needs a ${no[1]}`); return !no; });
    used.push(...says.map((l) => `${name}: ${l}`));
    actors.push(person({
      id, name, role: trade(role), form, look: under ? looks.push(light(p.x, p.y + size * 0.9, p.z)) - 1 : 0, size, plan, ahead: round ? round.stops[0].secs * (0.7 - ((i * 0.618) % 1) * 0.7) : i * 3.1, talks,
      // One of them for each talk, one after another. (The room throws dice for it.)
      says: says.map((l, k): Page => ({ says: l, next: -1, ...(says.length > 1 ? { when: [['times', '=', k, says.length]] } : {}) })),
      manner: { reach: seated ? 2.4 : 2.7, notices: round ? 4.5 : 3.4, eyes: (seated ? 1.05 : 1.45) * size, hint: (seated ? 1.5 : 1.95) * size },
    }));
  }
  if (backed !== STILL_TRUE.length) throw new Error(`${backed} lines of before are said, and ${STILL_TRUE.length} are named`);
  for (const l of room.LINES) if (l.folk) left.push(`${room.NPCS[l.folk].name}: “${l.text}” is called out over the zone's channel, to nobody`);

  // ---- the wayfarers: that game's own planner sends them about, and it has no fights here
  const dry = (x: number, z: number): boolean => room.waterAt(H, x, z) === -Infinity, fires = [...world.fires.fires].map(([id, f]: any) => ({ id, x: f.pos.x, z: f.pos.z }));
  const sim = new room.Travellers({ ...room.buildLifeMap({ fires, dry }), fights: [] }), LONG = 1200, DT = 0.1;
  interface Part { mode: string; from: number; x: number; z: number; yaw: number; path?: any; stand?: any; exit?: any }
  const days: Part[][] = sim.list.map(() => []);
  for (let t = 0, facts = { px: 1e4, pz: 1e4, night: false, rain: false }; t < LONG; t += DT) {
    for (const [i, tr] of sim.list.entries()) { const last = days[i]!.at(-1); if (!last || last.mode !== tr.mode || last.path !== tr.path) days[i]!.push({ mode: tr.mode, from: t, x: tr.x, z: tr.z, yaw: tr.yaw, path: tr.path, stand: tr.stand, exit: tr.exit }); }
    sim.tick(DT, facts);
  }
  // Two who stop in one place would be seen at once.
  const meet = (a: (t: number) => Place | undefined, b: (t: number) => Place | undefined): boolean => { for (let t = 0; t < LONG; t += 2) { const p = a(t), q = b(t); if (p && q && Math.hypot(p.x - q.x, p.z - q.z) < 0.4) return true; } return false; };
  const g = sim.map.graph, where: { who: string; at: (t: number) => Place | undefined }[] = [];
  for (const [i, tr] of sim.list.entries()) {
    const { def } = tr, look = room.lookOf(def), size = look.size ?? 1, rig = room.buildHuman(look), tier = Math.min(5, Math.floor(def.level / 4)), self = { onBack: (b: any, o: Object3D, tilt: number, x: number) => { b.rig.bones[B.Spine].add(o); o.position.set(x, 0.04, -0.33); o.rotation.order = 'ZXY'; o.rotation.set(-Math.PI / 2, 0, tilt * 1.15); } };
    // life.ts: what they fight with hangs on their back.
    const weapon = room.buildWeapon(def.weapon, tier), more = def.back ? room.buildWeapon(def.back, tier) : null; self.onBack({ rig }, weapon.group, 0.5, 0.04); if (weapon.off) self.onBack({ rig }, weapon.off, -0.5, -0.04);
    if (more) { const o = more.off ?? more.group; if (more.style === 'bow') room.attachLongbow(o, rig, false); else self.onBack({ rig }, o, -0.6, -0.06); }
    // From the first place they stop at round to it again.
    const day = days[i]!, stops = day.map((d, k) => ({ d, k })).filter(({ d, k }) => (d.mode === 'stand' || d.mode === 'sit') && k + 1 < day.length), first = stops[0]; if (!first) { left.push(`${def.name}: stops nowhere`); continue; }
    const end = (k: number): number => day[k + 1]!.from, place = (d: Part): Place | undefined => {
      // Where a road is looked down from, everybody has a spot of their own; that game has one for all of them.
      const aside = d.mode === 'stand' && !d.stand ? 0.6 + 0.6 * (i % 3) : 0, x = d.x + aside * Math.cos(i * Math.PI / 6), z = d.z + aside * Math.sin(i * Math.PI / 6), y = floor(x, z, H.h(x, z)); return y === undefined ? undefined : { x, y: y + (d.mode === 'sit' ? 0.46 - 0.36 * size : 0), z, yaw: d.yaw };
    };
    const home = (k: number): any => {
      const a = day[k]!, b = first.d, from = a.exit?.node ?? g.nearest(a.x, a.z), to = b.exit?.node ?? g.nearest(b.x, b.z), pts = [[a.x, a.z], ...(a.exit?.via ?? []).slice().reverse()];
      for (const n of g.route(from, to)) pts.push([g.nodes[n].x, g.nodes[n].z]); return new room.Path([...pts, ...(b.exit?.via ?? []), [b.x, b.z]]);
    };
    const lasts = stops.filter(({ k }) => k > first.k && end(k) + home(k).len / def.pace < LONG + first.d.from - 5).reverse(); if (!lasts.length) { left.push(`${def.name}: finds no way back in ${LONG} s`); continue; }
    const { form, skeleton } = body(rig, size), move = mover(rig, i * 1.7 + 0.3, skeleton, def.id), stride = strideOf(def.pace, size), walks = move('walks', 2 * Math.PI * stride / def.pace, { speed: def.pace, stride }, 28);
    const stands = (): number => move('stands', 2 * Math.PI / 0.43, {}), sits = (): number => move('sits', 2 * Math.PI / 0.43, { mode: 'sit' });
    // As late as they can turn back over firm ground, without meeting anybody in the very place where both stop.
    let taken: { plan: Leg[]; ahead: number; at: (t: number) => Place | undefined } | undefined, bad = '';
    for (const last of lasts) {
      const plan: Leg[] = []; bad = '';
      for (let k = first.k; k <= last.k && !bad; k++) {
        const d = day[k]!, here = place(d); if (!here) { bad = `nothing to stand on at ${d.x.toFixed(0)}, ${d.z.toFixed(0)}`; break; }
        if (d.mode === 'walk' && d.path.len < 0.5) continue;
        if (d.mode === 'walk') { const next = place(day[k + 1]!), was = plan.at(-1), [bx, bz] = d.path.pts[0], way = next && over(d.path, 0.7, def.pace, was && 'at' in was && !was.hidden ? was.at : { ...here, x: bx, y: floor(bx, bz, H.h(bx, bz)) ?? here.y, z: bz }, next, walks); if (!way) { bad = `the way leaves the ground near ${d.x.toFixed(0)}, ${d.z.toFixed(0)}`; break; } plan.push(way); }
        else plan.push({ at: here, seconds: Math.max(1, end(k) - d.from), does: d.mode === 'sit' ? sits() : stands(), ...(d.mode === 'away' ? { hidden: true } : {}), ...(d.mode === 'sit' ? { stays: true } : {}) });
      }
      if (bad) continue;
      // Back to where the round began, so that it takes as long as everybody else's: no two are ever sent to one stool.
      const back = home(last.k), begins = (plan[0] as { at: Place }).at, at = (plan.at(-1) as { at: Place }).at, way = over(back, 0.7, def.pace, at, begins, walks); if (!way) { bad = 'the way back leaves the ground'; continue; }
      plan.push(way); const long = plan.reduce((n, l) => n + ('at' in l ? l.seconds : l.way.slice(0, -1).reduce((m, s) => m + s.seconds, 0)), 0); (plan[0] as { seconds: number }).seconds += LONG - long;
      const ahead = (LONG - first.d.from + (LONG - long)) % LONG;
      const spot = (t: number): Place | undefined => { let u = (t + ahead) % LONG; for (const l of plan) { const s = 'at' in l ? l.seconds : l.way.slice(0, -1).reduce((m, p) => m + p.seconds, 0); if (u > s) { u -= s; continue; } return 'at' in l && !l.hidden ? l.at : undefined; } return undefined; }, alone = !where.some((o) => meet(o.at, spot));
      if (!taken || alone) taken = { plan, ahead, at: spot }; if (alone) break;
    }
    if (!taken) { left.push(`${def.name}: ${bad}`); continue; }
    actors.push(person({ id: def.id, name: def.name, role: def.trade, form, look: 0, size, plan: taken.plan, ahead: taken.ahead, talks: stands(), manner: { notices: 0, eyes: 1.45 * size, hint: 1.95 * size } })); where.push({ who: def.name, at: taken.at });
  }
  const met = new Set<string>(); for (const [k, a] of where.entries()) for (const b of where.slice(k + 1)) if (meet(a.at, b.at)) met.add(`${a.who} and ${b.who}`);
  if (met.size) console.log(`  stop in one place: ${[...met].join(', ')}`);

  for (const l of left) console.log(`  left out: ${l}`);
  for (const l of used) console.log(`  says: ${l}`);
  console.log(`  ${actors.length} people, ${actors.filter((a) => a.says?.length).length} of them can be spoken to, ${used.length} lines; without a line: ${actors.filter((a) => !a.says?.length).map((a) => a.name).join(', ')}`);
  console.log(`  triangles by level: ${MOST.map((_, l) => `${Math.min(...counts.map((c) => c[l]!))} to ${Math.max(...counts.map((c) => c[l]!))}`).join(', ')}`);
  // The painter's noise that every surface there is touched with. Only its red is asked for.
  const noise = room.G.uNoiseTex.value.image as { data: Uint8Array; width: number; height: number }, grey = new Uint8Array(noise.data.length), screen = (v: number): number => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
  for (let i = 0; i < grey.length; i++) grey[i] = i % 4 === 3 ? 255 : Math.round(screen(noise.data[i - (i % 4)]! / 255) * 255);
  return {
    zone: 'mossgate', skeletons, corners: sheet.done(), forms, looks, moves, actors, shading: readFileSync(new URL('look.wgsl', import.meta.url), 'utf8'),
    picture: new Uint8Array(writeWebp({ data: grey, width: noise.width, height: noise.height }, 95).bytes),
    // As hud.css there has it on a wide screen, in the words of `web/talk.js`: a page of a book.
    box: {
      font: 'Alegreya, Georgia, serif', wide: '920 0.92', foot: '0.06', pad: '26 26 18', round: '20', box: '#f7edd3 #f7edd3', shade: '0.35', edge: '3 solid #2b2118', side: '3 solid #2b2118',
      plate: '#f4b63c', plate_edge: '#2b2118', name: '20 #2b2118', role: '12 #4a3a2a', text: '19 1.7 25 #2b2118', more: '#f08a2e', key: '#f7edd3 #2b2118 #2b2118', types: '18 18 18',
    },
  };
}

export default { imports, make } satisfies LifeRecipe;
