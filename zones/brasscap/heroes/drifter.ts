// The drifter of Brasscap in her long coat, posed by that game's own animator.
//
//   node packages/sdk/src/cli.ts hero zones/brasscap/heroes/drifter.ts --room <that game's folder> --also <Sky Reach's folder, for the board>
//
// The shapes of her head and hands come from Meta's Momentum Human Rig (Apache 2.0), as public/people/NOTICE.txt there says.
import { join } from 'node:path';
import type { Bone, BufferAttribute, Camera, Group, Mesh, SkinnedMesh } from 'three';
import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { fromAfar } from '@engine2/sdk/hero-far';
import { poseHero, skin as posed, type HeroLevel } from '@engine2/sdk/hero';
import type { Hero, HeroBone, HeroClip, HeroPaint, HeroRecipe, HeroSurface, Joint, Shot, Watched } from '@engine2/sdk/hero-kit';
import { beyond, blank, clipOf, joinSurfaces, lighter, loop, offBy, readWebp, Recorder, soften, surfaceOf, tallOf, tidy, usedPaints, writeWebp } from '@engine2/sdk/hero-kit';
import { clamp, layFlat, mix, noise, root, smooth, Tile, type Sort, type Spot } from '@engine2/sdk/hero-cloth';
import { BOARD_IMPORTS, boardBones, boardSurface, offPads, ride, type BoardRoom, type Riding } from '@engine2/sdk/hero-board';

type Three = readonly [number, number, number];
interface Info { eyes: [Three, Three]; radius: number; rest: Record<string, number>; lids: number[][][]; pieces: Record<string, { points: number }>; look: { iris: Three; ring: Three; hairRoot: Three; hairTip: Three } }
interface File { info: Info; data: ArrayBuffer; base: string }
/** What a face does to a mesh: which corners go where, for each of its movements. */
interface Soft { geo: SkinnedMesh['geometry']; P0: Float32Array; from: number; to: number; moves: Record<string, { ids: Uint16Array; by: Float32Array; turn: Float32Array }>; set(w: Record<string, number>, yaw: Three | [number, number], pitch: number): boolean }
interface Folk {
  root: Group; rig: { bones: Bone[]; skeleton: { boneInverses: Matrix4[] } }; levels: Record<'near' | 'mid', SkinnedMesh[]>; softs: Record<'near' | 'mid', Soft[]>; iron: Mesh;
  face: { w: Record<string, number>; yaw: [number, number]; pitch: number }; pin: string; near: string; nearFile: File;
  build(file: File): void; update(dt: number, camera: Camera): void;
}
interface Animator { seed: number; loose: number; still: boolean; speed: number; moveAngle: number; grounded: boolean; vy: number; phase: number; stride: { feet: { down: boolean }[] }; land(impact: number): void; update(dt: number): void }
interface Room {
  Folk: new (file: object, o: { look: object }) => Folk; HumanAnim: new (h: Folk) => Animator;
  loadNear(file: File): Promise<File>; unpack(raw: ArrayBuffer): Promise<{ info: Info; data: ArrayBuffer }>; grainPixels(): Uint8Array;
  DRIFTERS: readonly { body: string; look: object }[]; PerspectiveCamera: new () => Camera; Texture: new () => object;
}

const JOINTS: Record<string, Joint> = {
  hips: 'hips', spine: 'spine', chest: 'chest', neck: 'neck', head: 'head',
  armL: 'upper arm left', armR: 'upper arm right', foreL: 'forearm left', foreR: 'forearm right', handL: 'hand left', handR: 'hand right',
  thighL: 'thigh left', thighR: 'thigh right', shinL: 'shin left', shinR: 'shin right', footL: 'foot left', footR: 'foot right',
};
/** Nothing of hers hangs on these. */
const UNUSED = /^(coatB|gunL|gunR|scarf)$/;
const COAT = /^(coat|tail)/, FACE = /^(lid|eye)/;
/** How far a hand is shut that holds nothing. */
const HALF_SHUT = 0.28;

const PICTURE = [1024, 1280] as const;
/** Places in the picture that aren't cloth: the locks of hair, the hair below them, the skin of the hands, and white. */
const LOCKS = [0, 0, 400, 352] as const, UNDER = [404, 0, 48, 96] as const, HANDS = [456, 0, 96, 24] as const, WHITE = [556, 0, 16, 16] as const;
/** The part of the game's picture of her skin that the hands are painted from: left, top, width and height. */
const PALM = [0.26, 0.9, 0.48, 0.095] as const;
/** Pixels a metre: her face, what is under the hair, and an eye. The clothes get what is left. */
const FINE = { face: 1250, skull: 260, eye: 1700 } as const;
/** Triangles, near by and from some way on. */
const TRIANGLES = { face: [6_300, 1_350], eyes: [260, 60], hands: [2_400, 420], hair: [3_768, 1_700], wear: [99_999, 4_250], iron: [360, 130] } as const, BOARD_TRIANGLES = [6_000, 1_500];
const FAR = { body: [1_600, 320], board: [300, 80], paints: [21, 4] } as const;
/** So many shades of hair, from its own dark to its own light. */
const SHADES = 4;
/** How much of the light a place keeps that hardly sees the sky. The game has it for light from the sky only. */
const SHUT_IN = 0.5;

/** Her walk, half way to a run, her run and her sprint. */
const STRIDES = [['walk', 2.1], ['jog', 3.7], ['run', 5.4], ['sprint', 7.9]] as const;
/** Metres from the ankle to the ball of the foot, as the game rolls it, and how thick a sole is. */
const BALL = 0.15, SOLE = 0.012;
const SAMPLES = 32, ROUNDS = 4;
const UP = 8.9, PULL = 26, DOWN = 12, AHEAD = 4;

/** What she does at one moment, and `y` and `z`: where her feet are. */
interface Now { z: number; y?: number; speed?: number; up?: number; air?: boolean; phase?: number }
interface Plan { from: number; at(t: number): Now; /** How hard she lands, at 0. */ lands?: number; fidgets?: boolean }

const recipe: HeroRecipe<Room> = {
  name: 'Drifter',
  imports: `
export { Folk } from './src/chars/folk/folk';
export { unpack, loadNear } from './src/chars/folk/file';
export { grainPixels } from './src/chars/folk/grain-pixels';
export { HumanAnim } from './src/chars/humanAnim';
export { DRIFTERS } from './src/story/drifters';
export { PerspectiveCamera, Texture } from 'three';`,
  also: BOARD_IMPORTS,

  async make(room, folder, also): Promise<Hero> {
    const rides = also as BoardRoom, { body: name, look } = room.DRIFTERS[0]!, people = join(folder, 'public/people');
    const file: File = { ...await room.unpack(await (await fetch(`http://room/people/${name}.bin`)).arrayBuffer()), base: `http://room/people/${name}` }, near = await room.loadNear(file), { info } = file;
    let healed = 0;
    const appear = (): { folk: Folk; anim: Animator } => {
      const folk = new room.Folk({ ...file, astc: false, color: new room.Texture(), detail: new room.Texture(), locks: new room.Texture() }, { look });
      folk.nearFile = near; folk.build(near); folk.near = 'here'; folk.pin = 'near';
      for (const soft of folk.softs.near) for (const move of ['gripL', 'gripR']) if (soft.moves[move]) healed = Math.max(healed, heal(soft, move));
      const anim = new room.HumanAnim(folk);
      anim.seed = 0; anim.loose = 1;
      return { folk, anim };
    };
    const model = appear().folk, mesh = (level: 'near' | 'mid', what: string): SkinnedMesh => model.levels[level].find((m) => m.name.endsWith(`.${what}`))!;
    // From where one plays she has the hair of the game's middle level.
    const flesh = mesh('near', 'flesh'), wear = mesh('near', 'wear'), hair = mesh('mid', 'hair');

    // ---- the bones, at rest as the game bound them: straight, with the arms down
    const watch = (f: Folk): Watched[] => f.rig.bones.filter((b) => !UNUSED.test(b.name)).map((b) => ({ name: b.name, joint: JOINTS[b.name], at: b, under: b.name === 'hips' ? undefined : b.parent!.name }));
    model.root.updateMatrixWorld(true);
    const rest = new Recorder(model.root, watch(model)).rest((b) => model.rig.skeleton.boneInverses[model.rig.bones.indexOf(b.at as Bone)]!.clone()), own = rest.length;
    const bone = (n: string): number => { const i = rest.findIndex((b) => b.name === n); if (i < 0) throw new Error(`The body hangs on ${n}, which isn't there`); return i; };
    const still = { ...info.rest, gripL: HALF_SHUT, gripR: HALF_SHUT }, softs = [...model.softs.near, ...model.softs.mid], softOf = (m: SkinnedMesh): Soft => softs.find((s) => s.geo === m.geometry)!;
    for (const m of [flesh, hair]) softOf(m).set(still, [0, 0], 0);
    /** Bones that only move, and what each is moved by when the hand or the eye is quite shut. */
    const pulls: { of: string; way: Vector3 }[] = [], shares = new Map<SkinnedMesh, Map<number, [number, number][]>>([[flesh, new Map()], [hair, new Map()]]);
    for (const [move, parent] of [['blinkL', 'head'], ['blinkR', 'head'], ['gripL', 'handL'], ['gripR', 'handR']] as const) {
      const all = [flesh, hair].flatMap((m) => { const s = softOf(m).moves[move]; return s ? Array.from(s.ids, (v, i) => ({ m, v, by: new Vector3(s.by[i * 4]!, s.by[i * 4 + 1]!, s.by[i * 4 + 2]!) })) : []; }), { ways, parts } = share(all.map((c) => c.by));
      const first = rest.length, up = rest[bone(parent)]!;
      ways.forEach((way, i) => { pulls.push({ of: move, way }); rest.push({ name: `${move.startsWith('grip') ? 'finger' : 'lid'}${move.at(-1)!}${i}`, parent: bone(parent), move: new Vector3(), turn: new Quaternion(), scale: new Vector3(1, 1, 1), inverse: up.inverse.clone() }); });
      all.forEach(({ m, v }, i) => shares.get(m)!.set(v, parts[i]!.map((w, k): [number, number] => [first + k, w])));
    }
    const eyes = rest.length, head = rest[bone('head')]!, headAt = new Vector3().setFromMatrixPosition(head.inverse.clone().invert());
    info.eyes.forEach((at, i) => { const c = new Vector3(...at); rest.push({ name: `eye${'LR'[i]!}`, parent: bone('head'), move: c.clone().sub(headAt), turn: new Quaternion(), scale: new Vector3(1, 1, 1), inverse: new Matrix4().makeTranslation(-c.x, -c.y, -c.z) }); });
    // Her boots don't bend in the game, so a toe goes into the ground as the heel comes up. Here it bends on the ball of the foot.
    const toes = rest.length;
    for (const side of 'LR') { const i = bone(`foot${side}`), at = new Vector3().setFromMatrixPosition(rest[i]!.inverse.clone().invert()), ball = new Vector3(at.x, SOLE, at.z + BALL); rest.push({ name: `toe${side}`, parent: i, move: ball.clone().sub(at), turn: new Quaternion(), scale: new Vector3(1, 1, 1), inverse: new Matrix4().makeTranslation(-ball.x, -ball.y, -ball.z) }); }
    const board = boardBones(rides, rest.length);
    rest.push(...board);
    const quiet: Shot = rest.map((b) => ({ move: b.move, turn: b.turn })), isCoat = rest.map((b) => COAT.test(b.name)), isFace = rest.map((b) => FACE.test(b.name)), hangs = (i: number): boolean => isCoat[i]!;

    // ---- the surface
    const get = (m: Mesh, n: string): BufferAttribute => m.geometry.getAttribute(n) as BufferAttribute;
    const partOf = (v: number): number => Math.round(get(flesh, 'part').getX(v) * 255), rough = new Tile(readWebp(join(people, `${name}-detail.webp`)).data, 512), low = (v: number): boolean => get(flesh, 'position').getY(v) < 1.2;
    const skinned = (keep: (v: number) => boolean): ReturnType<typeof surfaceOf> => surfaceOf(flesh, { keep, bone, paint: () => 0, finish: (v) => [0, partOf(v) ? 0.2 : clamp(rough.at(get(flesh, 'uv').getX(v) * 2, get(flesh, 'uv').getY(v) * 2, 0.004)[2], 0.26, 1), 0] });
    const face = skinned((v) => partOf(v) === 0 && !low(v)), eye = skinned((v) => partOf(v) === 1 || partOf(v) === 2), hands = skinned((v) => partOf(v) === 0 && low(v));
    const locks = surfaceOf(hair, { keep: () => true, bone, paint: (v) => 2 + Math.min(SHADES - 1, Math.floor(get(hair, 'lock').getY(v) * SHADES)), finish: () => [0, 0.62, 0] });
    // Which of her clothes each corner is of: the coat, the neckcloth and the bag are seen from behind too.
    const open: boolean[] = [];
    for (const [k, p] of Object.entries(near.info.pieces)) if (k.startsWith('near.wear')) for (let i = 0; i < p.points; i++) open.push(/wear$|coat|bag/.test(k));
    if (open.length !== get(wear, 'position').count) throw new Error('Her clothes are not in the order that the drifter\'s recipe expects');
    const clothes = surfaceOf(wear, { keep: () => true, bone, paint: (v) => (open[v] ? 1 : 0), finish: (v) => [get(wear, 'stuff').getZ(v), clamp(get(wear, 'stuff').getY(v), 0.12, 1), 0] });
    const tips: Vector3[][] = [[], []];
    clothes.from.forEach((_, i) => {
      const s = clothes.surface, k = [0, 1].find((n) => s.bones[i * 4] === bone(`foot${'LR'[n]!}`) && s.weights[i * 4]! > 0.9), at = new Vector3().fromArray(s.position, i * 3);
      if (k === undefined) return;
      const w = smooth(-0.015, 0.015, at.applyMatrix4(rest[toes + k]!.inverse).z);
      if (w < 0.004) return;
      s.weights.set([1 - w, w, 0, 0], i * 4); s.bones[i * 4 + 1] = toes + k;
      if (w > 0.99) tips[k]!.push(at);
    });
    // The revolver waits in its holster.
    const iron = { surface: blank(get(model.iron, 'position').count), index: Uint32Array.from(model.iron.geometry.index!.array) }, thigh = bone('thighR');
    model.iron.geometry.computeVertexNormals();
    model.iron.updateWorldMatrix(true, false);
    for (let i = 0, p = new Vector3(), turn = new Matrix4().extractRotation(model.iron.matrixWorld); i < iron.surface.paint.length; i++) {
      iron.surface.position.set(p.fromBufferAttribute(get(model.iron, 'position'), i).applyMatrix4(model.iron.matrixWorld).toArray(), i * 3);
      iron.surface.normal.set(p.fromBufferAttribute(get(model.iron, 'normal'), i).applyMatrix4(turn).normalize().toArray(), i * 3);
      iron.surface.bones[i * 4] = thigh; iron.surface.weights[i * 4] = 1;
      iron.surface.finish.set([0, 1 - clamp(get(model.iron, 'color').getW(i)) * 0.72, 0], i * 3);
      iron.surface.uv.set([get(model.iron, 'color').getX(i), get(model.iron, 'color').getZ(i)], i * 2);
    }
    const thinIron = await lighter(iron.surface, iron.index, rest, TRIANGLES.iron[0]);
    // The bones that shut hands and eyes take the place of the bone that they hang on, and the balls turn by themselves.
    for (const [part, m] of [[face, flesh], [hands, flesh], [locks, hair]] as const) part.from.forEach((v, i) => {
      const s = part.surface;
      const four = shares.get(m)!.get(v), all = four && [0, 1, 2, 3].find((k) => s.bones[i * 4 + k] === rest[four[0]![0]]!.parent && s.weights[i * 4 + k]! > 0.9);
      if (four && all !== undefined) four.forEach(([b, w], k) => { s.bones[i * 4 + k] = b; s.weights[i * 4 + k] = w; });
    });
    eye.from.forEach((v, i) => { eye.surface.bones.set([eyes + partOf(v) - 1, 0, 0, 0], i * 4); eye.surface.weights.set([1, 0, 0, 0], i * 4); });

    // ---- the picture
    const all = { data: new Uint8Array(PICTURE[0] * PICTURE[1] * 4), width: PICTURE[0], height: PICTURE[1] }, skin = new Tile(readWebp(join(people, `${name}-color-close.webp`)).data, 1024, true), weaves = weavesOf(room.grainPixels());
    const put = ([x, y, w, h]: Spot, colour: (u: number, v: number) => readonly [number, number, number, number]): void => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const c = colour((i + 0.5) / w, (j + 0.5) / h); all.data.set([root(c[0]), root(c[1]), root(c[2]), Math.round(c[3] * 255)], ((y + j) * PICTURE[0] + x + i) * 4); } };
    const shut = (sky: number): number => mix(SHUT_IN, 1, sky), red = (n: number): Three => [mix(1, 1.05, n), mix(1, 0.965, n), mix(1, 0.95, n)];
    const flat = ([r, g, b]: ArrayLike<number> & Iterable<number>, shell: number, at: Three, sky: number): Three => {
      const k = red(smooth(-0.3, 0.6, noise(at[0] * 90, at[1] * 90, at[2] * 90) * 0.6 + noise(at[0] * 260, at[1] * 260, at[2] * 260) * 0.4)), s = shut(Math.max(sky, 0.1) ** 1.1);
      return [r! * mix(0.46, 0.62, shell) * k[0] * s, g! * mix(0.58, 0.7, shell) * k[1] * s, b! * mix(0.8, 0.75, shell) * k[2] * s];
    };
    put(HANDS, (u, v) => [...flat(skin.at(PALM[0] + u * PALM[2], PALM[1] + v * PALM[3], 0.005), 0, [u * 0.3, v * 0.08, 0], 0.85), 1]);
    put(WHITE, () => [1, 1, 1, 1]);
    // Hair is nearly black, so the picture has it brighter, and its paints take that back.
    const lockTile = new Tile(readWebp(join(people, 'locks.webp')).data, 1024), { hairRoot, hairTip } = info.look, BRIGHT = 30, hue = (s: number, o: number): Three => { const t = smooth(0.05, 0.9, s) * 0.6 + o * 0.4; return [0, 1, 2].map((k) => mix(hairRoot[k]!, hairTip[k]!, t)) as unknown as Three; };
    const lock = (s: number, bright: number, deep: number): Three => { const k = BRIGHT * (bright * bright * 1.2 + 0.18) * (deep * 0.6 + 0.4) * shut(deep * 0.6 + 0.4); return hue(s, 0.5).map((c) => c * k) as unknown as Three; };
    put(LOCKS, (u, v) => {
      const [r, g, , a] = lockTile.at(u, v, 1 / 400);
      // Thin hairs fade from the small copies of the picture: the game gives them back as much.
      // And it draws them as a grain, down to a fifth: here all that is over a fifth is there.
      return u >= 7 / 8 ? [...hairRoot.map((c) => c * 0.9 * BRIGHT) as unknown as Three, clamp(a * 1.55)] : [...lock(v, r, g), clamp(a * 2.1)];
    });
    put(UNDER, (u, v) => { const n = weaves[6]!.at(u * 0.86 * 9, v * 3, 1 / 64)[0]; return [...lock(v * 6, mix(0.25, 0.8, n), mix(0.45, 0.8, n)), 1]; });
    const inside = ([x, y, w, h]: Spot, u: number, v: number): [number, number] => [(x + clamp(u * w, 1, w - 1)) / PICTURE[0], (y + clamp(v * h, 1, h - 1)) / PICTURE[1]];
    locks.from.forEach((v, i) => { const col = Math.round(get(hair, 'lock').getX(v) * 255), s = get(hair, 'uv').getX(v) * 8, t = get(hair, 'uv').getY(v) * 8; locks.surface.uv.set(col > 7 ? inside(UNDER, s / 0.86, t / 6) : inside(LOCKS, (col + s * 0.96 + 0.02) / 8, t), i * 2); });
    hands.from.forEach((v, i) => hands.surface.uv.set(inside(HANDS, (get(flesh, 'uv').getX(v) * 2 - PALM[0]) / PALM[2], (get(flesh, 'uv').getY(v) * 2 - PALM[1]) / PALM[3]), i * 2));

    // Everything else is cut into pieces and painted.
    const sewn = joinSurfaces([face, eye, clothes, { surface: iron.surface, index: thinIron.index }]), [toEye, toWear, toIron] = [face, eye, clothes].reduce<number[]>((n, p) => [...n, (n.at(-1) ?? 0) + p.surface.paint.length], []) as [number, number, number];
    const has = (v: number): [m: Mesh, v: number] => (v < toEye ? [flesh, face.from[v]!] : v < toWear ? [flesh, eye.from[v - toEye]!] : v < toIron ? [wear, clothes.from[v - toWear]!] : [model.iron, v - toIron]);
    const blend = (t: number, part: Three, what: string): number[] => { const sum = [0, 0, 0, 0]; part.forEach((w, k) => { const [m, v] = has(sewn.index[t * 3 + k]!), a = get(m, what); for (let c = 0; c < a.itemSize; c++) sum[c]! += a.getComponent(v, c) * w; }); return sum; };
    const place = (t: number, part: Three): Three => { const p = [0, 0, 0]; part.forEach((w, k) => { for (let c = 0; c < 3; c++) p[c]! += sewn.surface.position[sewn.index[t * 3 + k]! * 3 + c]! * w; }); return p as unknown as Three; };
    /** Metres that the whole of the game's picture of her skin goes round. */
    const ROUND = 0.392;
    const paintSkin: Sort['paint'] = (t, part, wide) => { const uv = blend(t, part, 'uv'), [, sky, , shell] = blend(t, part, 'part'); return flat(skin.at(uv[0]! * 2, uv[1]! * 2, wide / ROUND), shell!, place(t, part), sky!); };
    const paintWear: Sort['paint'] = (t, part, wide) => {
      const [r, g, b, sky] = blend(t, part, 'color') as [number, number, number, number], [, , metal, worn] = blend(t, part, 'stuff') as [number, number, number, number], uv = blend(t, part, 'uv'), at = place(t, part);
      // One of its numbers is some 6 cm of cloth.
      const weave = weaves[Math.round(get(wear, 'stuff').getX(has(sewn.index[t * 3]!)[1]) * 255)]!.at(uv[0]! * 64, uv[1]! * 64, wide / 0.062)[2], blot = noise(at[0] * 9, at[1] * 9, at[2] * 9) * 0.6 + noise(at[0] * 31, at[1] * 31, at[2] * 31) * 0.4;
      const rub = clamp(worn + blot * 0.3 * worn, 0, 0.8), lit = mix(0.6, 1, metal) * shut(sky);
      return [[r, 0.16], [g, 0.075], [b, 0.04]].map(([c, dust]) => { const cc = (c! * c! * (c! * 0.305 + 0.683) + c! * 0.0125) * ((weave - 0.5) * 0.55 + 1) * (blot * 0.13 + 1); return mix(cc, cc * 0.55 + dust! * 0.55, rub) * lit; }) as unknown as Three;
    };
    const paintEye: Sort['paint'] = (t, part) => {
      const [m, v] = has(sewn.index[t * 3]!), side = Math.round(get(m, 'part').getX(v) * 255) - 1, ball = info.eyes[side]!, uv = blend(t, part, 'uv'), at = place(t, part), x = at[0] - ball[0], y = at[1] - ball[1], ex = (uv[0]! * 2 - 0.5) * 0.04, ey = (uv[1]! * 2 - 0.5) * 0.04;
      const r = Math.hypot(ex, ey) / 0.0059, a = Math.atan2(ey, ex), n = (k: number, z: number): number => noise(Math.sin(a) * k, Math.sin(a + 1.5708) * k, r * z), fibre = (n(8, 1.6) * 0.6 + n(21, 2.8) * 0.55) * 0.5 + 0.5, collar = smooth(0.64, 0.46, r) * smooth(0.32, 0.44, r);
      const deep = clamp(fibre * 1.35 * smooth(1.02, 0.5, r) + collar * 0.4), dim = (smooth(1, 0.8, r) * 0.72 + 0.28) * smooth(0.33, 0.41, r) * (smooth(0.004, -0.005, ey) * 0.8 + 0.7), across = Math.abs(x) / info.radius, edge = smooth(0.62, 0.98, across) * 0.7;
      const [up, down] = info.lids[side]!, top = up![0]! - x * x * 26, bottom = down![0]! + (info.rest.squint ?? 0) * 0.0018 + x * x * 17, lid = (smooth(-0.0004, 0.0052, top - y) * 0.8 + 0.2) * (smooth(-0.0006, 0.0018, y - bottom) * 0.4 + 0.6) * (smooth(1.1, 0.6, across) * 0.45 + 0.55), iris = smooth(1.06, 0.94, r);
      return [0, 1, 2].map((k) => mix(mix([0.46, 0.415, 0.375][k]!, [0.4, 0.22, 0.18][k]!, edge), mix(info.look.ring[k]!, info.look.iris[k]!, deep) * dim, iris) * lid) as unknown as Three;
    };
    const paintIron: Sort['paint'] = (t, part) => { const c = blend(t, part, 'color').slice(0, 3).map((v) => Math.min(1, v)), k = 1 / (Math.max(0, c[0]! * 0.2126 + c[1]! * 0.7152 + c[2]! * 0.0722 - 0.3) * 2 + 1); return c.map((v) => v * k) as unknown as Three; };
    // What hardly sees the sky lies under the coat or inside it, and gets fewer pixels.
    const sorts: Sort[] = [{ fine: FINE.face, paint: paintSkin }, { fine: FINE.skull, paint: paintSkin }, { fine: FINE.eye, paint: paintEye }, { fine: -1, paint: paintIron, box: true }, ...[-0.45, -0.75, -1].map((fine): Sort => ({ fine, paint: paintWear }))];
    const spread = skyOver(clothes.index, (v) => get(wear, 'color').getW(clothes.from[v]!), clothes.surface.paint.length);
    const sort = Array.from({ length: sewn.index.length / 3 }, (_, t) => { const v = sewn.index[t * 3]!; if (v < toEye) return blend(t, [1 / 3, 1 / 3, 1 / 3], 'part')[3]! > 0.5 ? 1 : 0; if (v < toWear) return 2; if (v >= toIron) return 3; const sky = spread[v - toWear]!; return sky < 0.25 ? 4 : sky < 0.5 ? 5 : 6; });
    const uvs = Float32Array.from({ length: sewn.surface.paint.length * 2 }, (_, i) => { const [m, v] = has(i >> 1); return m === model.iron ? 0 : get(m, 'uv').getComponent(v, i & 1) * (m === wear ? 64 : 2); });
    const laid = layFlat({ position: sewn.surface.position, index: sewn.index, flat: uvs, sort, sorts }, all, [LOCKS, UNDER, HANDS, WHITE]);
    console.log(`  ${laid.pieces} pieces, ${laid.fine.toFixed(0)} pixels a metre, ${laid.from.length} corners from ${sewn.surface.paint.length}`);
    const painted = blank(laid.from.length);
    for (const [k, w] of [['position', 3], ['normal', 3], ['bones', 4], ['weights', 4], ['finish', 3], ['paint', 1]] as const) laid.from.forEach((v, i) => painted[k].set(sewn.surface[k].subarray(v * w, (v + 1) * w), i * w));
    painted.uv.set(laid.uv);
    const paints: HeroPaint[] = [{ name: 'worn', colour: [1, 1, 1] }, { name: 'worn, open', colour: [1, 1, 1], cut: true }, ...Array.from({ length: SHADES }, (_, i): HeroPaint => { const a = hue(0.5, (i + 0.5) / SHADES), b = hue(0.5, 0.5); return { name: `hair ${i}`, colour: [a[0] / b[0] / BRIGHT, a[1] / b[1] / BRIGHT, a[2] / b[2] / BRIGHT], cut: true }; })];

    // ---- lighter
    const white = [(WHITE[0] + WHITE[2] / 2) / PICTURE[0], (WHITE[1] + WHITE[3] / 2) / PICTURE[1]] as const, plank = boardSurface(rides, rest.length - board.length, paints.length, white);
    const whole = joinSurfaces([{ surface: painted, index: laid.index }, hands, locks, plank]), toHands = painted.paint.length, toHair = toHands + hands.surface.paint.length, toBoard = toHair + locks.surface.paint.length;
    const pick = (test: (sort: number) => boolean): Uint32Array => laid.index.filter((_, i) => test(sort[Math.floor(i / 3)]!)), groups = { face: pick((s) => s < 2), eyes: pick((s) => s === 2), hands: hands.index.map((v) => v + toHands), hair: locks.index.map((v) => v + toHair), wear: pick((s) => s > 3), iron: pick((s) => s === 3) }, levels: HeroLevel[] = [];
    for (const i of [0, 1]) {
      const less = await Promise.all(Object.entries(groups).map(([k, index]) => lighter(whole.surface, index, rest, TRIANGLES[k as keyof typeof TRIANGLES][i]!)));
      console.log(`  level ${i}: ${Object.keys(groups).map((k, n) => `${k} ${less[n]!.index.length / 3}`).join(', ')}`);
      levels.push({ index: Uint32Array.from(less.flatMap((l) => [...l.index])), error: Math.max(...less.map((l) => l.error)) });
    }
    // As with Rook: colours stand in for a place in a picture, and the cloth on the fins stays whole.
    const colourOf = (v: number): HeroPaint => plank.paints[plank.surface.paint[v]! - paints.length]!, hues = { ...plank.surface, uv: Float32Array.from({ length: plank.surface.uv.length }, (_, i) => Math.sqrt(colourOf(i >> 1).colour[i & 1]!)) };
    const split = (cut: boolean): Uint32Array => plank.index.filter((_, i) => !!colourOf(plank.index[i - (i % 3)]!).cut === cut), fins = split(true);
    for (const most of BOARD_TRIANGLES) { const l = await lighter(hues, split(false), rest, most - fins.length / 3); levels.push({ index: Uint32Array.from([...l.index, ...fins], (v) => v + toBoard), error: l.error, board: true }); }
    paints.push(...plank.paints);
    const colours = { picture: all, paints, white }, him = await spreadOut(whole.surface, rest, (surface, bones) => fromAfar(outside(surface, levels[0]!.index), levels[0]!.index, bones, FAR.body, colours, paints.length, FAR.paints[0])), its = await fromAfar(whole.surface, levels.find((l) => l.board)!.index, rest, FAR.board, colours, paints.length + him.paints.length, FAR.paints[1]);
    const more = [...him.levels, ...its.levels], every = joinSurfaces([{ surface: whole.surface, index: new Uint32Array() }, ...more]);
    let after = whole.surface.paint.length;
    const far = more.map((l, i): HeroLevel => { const index = l.index.map((v) => v + after); after += l.surface.paint.length; return { index, error: l.error, ...(i >= him.levels.length ? { board: true } : {}) }; });
    paints.push(...him.paints, ...its.paints);
    const { surface, levels: light } = tidy(every.surface, [...levels.filter((l) => !l.board), ...far.filter((l) => !l.board), ...levels.filter((l) => l.board), ...far.filter((l) => l.board)]);

    // ---- the movements. She goes in small steps and lands on each sample.
    const camera = new room.PerspectiveCamera();
    const play = (plan: Plan, { folk, anim }: ReturnType<typeof appear>, dt: number, from: number, to: number, see: (t: number) => void): void => {
      anim.still = !plan.fidgets;
      let airborne = 0;
      for (let i = 0; from + i * dt <= to + dt * 0.01; i++) {
        const t = from + i * dt, { z, y = 0, speed = 0, up = 0, air = false } = plan.at(t), before = plan.at(t - dt).phase;
        airborne = air ? airborne + dt : 0;
        if (before !== undefined) anim.phase = (((before + 1e-7) % 1) + 1) % 1;
        if (plan.lands && Math.abs(t) < dt / 2) anim.land(plan.lands);
        folk.root.position.set(0, y, z);
        // The game is told a little late that the ground has gone.
        Object.assign(anim, { speed, moveAngle: 0, grounded: airborne < 0.08, vy: up });
        anim.update(dt);
        folk.update(dt, camera);
        see(t);
      }
    };
    /** Bones that the game doesn't have, for what its face and hands do now. */
    const extra = ({ face: f }: Folk): Shot => [
      ...pulls.map(({ of, way }) => ({ move: way.clone().multiplyScalar((f.w[of] ?? 0) - (of.startsWith('grip') ? HALF_SHUT : 0)), turn: new Quaternion() })),
      ...f.yaw.map((yaw, i) => ({ move: rest[eyes + i]!.move, turn: new Quaternion().setFromEuler(new Euler(-f.pitch, yaw, 0, 'YXZ')) })), ...rest.slice(toes).map((b) => ({ move: b.move, turn: b.turn })),
    ];
    let worst = 0;
    /** Shots at `count` moments, `gap` seconds apart, the first at `t0`. */
    const film = (plan: Plan, t0: number, gap: number, count: number): Shot[] => {
      const her = appear(), recorder = new Recorder(her.folk.root, watch(her.folk)), shots: Shot[] = [], steps = Math.ceil(gap * 120), lead = Math.ceil((t0 - plan.from) / gap);
      let i = 0;
      play(plan, her, gap / steps, t0 - lead * gap, t0 + (count - 1) * gap, () => {
        if (i >= lead * steps && (i - lead * steps) % steps === 0) {
          shots.push([...recorder.take(), ...extra(her.folk)]);
          if (shots.length % 40 === 1 || shots.length === count) for (const [what, part] of [['flesh', face], ['flesh', hands], ['wear', clothes]] as const) worst = Math.max(worst, offBy(her.folk.levels.near.find((m) => m.name.endsWith(`.${what}`))!, her.folk.root, part, rest, shots.at(-1)!));
        }
        i++;
      });
      if (shots.length !== count) throw new Error(`${shots.length} shots in place of ${count}`);
      return shots;
    };
    const clips: HeroClip[] = [], add = (shape: Parameters<typeof clipOf>[0], shots: readonly Shot[]): void => { clips.push(clipOf(shape, shots, rest)); };
    /** A blink in a short loop would be a tic, so only the idle clip has a face that moves. */
    const calm = (shots: readonly Shot[]): Shot[] => shots.map((s) => s.map((b, i) => (isFace[i] ? quiet[i]! : b)));

    // Her own sixteen seconds: she looks at a glove, puts a thumb to the belt, and scans the street. They begin while she does nothing.
    const long = 16, count = 240, over = 30, starts = 14.3, idles = film({ from: 0, at: () => ({ z: 0 }), fidgets: true }, starts + long - (over * long) / count, long / count, over + count);
    add({ name: 'idle', drive: 'time', seconds: long, speed: 0, from: 0 }, loop(idles.slice(over), idles.slice(0, over)));

    for (const [name, speed] of STRIDES) {
      const rate = strideRate(play, appear(), speed), seconds = 1 / rate, runs: Plan = { from: -4, at: (t) => ({ z: speed * t, speed, phase: 0.25 + t * rate }) };
      const lifts = [0, 1].map((foot) => { const b = appear(); let up = 1, was = true; play(runs, b, seconds / 512, -3 * seconds, 1.6 * seconds, (t) => { const is = b.anim.stride.feet[foot]!.down; if (was && !is && t > foot * 0.5 * seconds && up === 1) up = (t / seconds) % 1; was = is; }); return up; });
      const shots = bend(rest, toes, tips, calm(film(runs, -24 * seconds / SAMPLES, seconds / SAMPLES, 24 + SAMPLES * ROUNDS))), even = soften(loop(shots.slice(24), shots.slice(0, 24), hangs), hangs, 1, true);
      // Her legs do the same in every stride. The last bit of rounding goes too.
      add({ name, drive: 'stride', seconds: seconds * ROUNDS, speed, from: 0, strides: ROUNDS, stride: speed / rate, feet: [0, 0.5, lifts[0]!, lifts[1]!] }, even.map((s, i) => s.map((b, k) => (hangs(k) ? b : even[i % SAMPLES]![k]!))));
    }

    // Off one foot at a slow run, up until it rises no more, and down.
    const ups = 24, rise = UP / PULL, lead = 16, falls = 48, dt = DOWN / PULL / lead, top = UP * UP / 2 / PULL, rate = strideRate(play, appear(), AHEAD);
    const leaps: Plan = { from: -4, at: (t) => { const s = t - rise, late = s - DOWN / PULL, up = t > 1e-6; return { z: AHEAD * t, speed: AHEAD, air: up, up: up ? (s < 0 ? -PULL * s : -Math.min(DOWN, PULL * s)) : 0, y: up ? (late < 0 ? top - PULL * s * s / 2 : top - DOWN * DOWN / 2 / PULL - DOWN * late) : 0, phase: 0.1 + t * rate }; } };
    const jump = calm(film(leaps, 0, rise / ups, ups + 1)), fall = calm(film(leaps, rise, dt, lead + falls)), both = soften([...jump, ...fall], hangs, 1, false), down = both.slice(jump.length);
    add({ name: 'jump', drive: 'rise', seconds: rise, speed: UP }, both.slice(0, jump.length));
    add({ name: 'fall', drive: 'fall', seconds: dt * (lead + falls), speed: DOWN, from: lead }, [...down.slice(0, lead), ...loop(down.slice(lead), down.slice(lead - 12, lead))]);

    // Landing goes on top of whatever else the body does: how the knees give, next to somebody who only stands.
    const beats = 24, lasts = 0.6, waits: Plan = { from: -3, at: () => ({ z: 0 }) }, lands = calm(film({ ...waits, lands: 10 }, 0, lasts / beats, beats + 1)), plain = calm(film(waits, 0, lasts / beats, beats + 1));
    add({ name: 'land', drive: 'time', seconds: lasts, speed: 0, added: true }, beyond(lands.map((s, k) => s.map((b, i) => (isCoat[i] ? plain[k]![i]! : b))), plain));

    // On the board: Sky Reach's stance, with her coat in the wind.
    const RIDES = 64, on = (how: Riding, k = 0): Shot => {
      const s = ride(rides, rest, how, quiet), off = offPads(rides, rest, s);
      if (off > 0.002) throw new Error(`On the board a foot is ${(off * 1000).toFixed(0)} mm off its pad`);
      return blow(rest, s, (2 * Math.PI * k) / RIDES, how);
    };
    add({ name: 'ride', drive: 'time', seconds: 2.4, speed: 0, from: 0 }, Array.from({ length: RIDES }, (_, k) => on({}, k)));
    for (const [name, how] of [['ride left', { bank: -1 }], ['ride right', { bank: 1 }], ['ride fast', { speed: 1 }], ['ride low', { low: 1 }]] as const) add({ name, drive: 'time', seconds: 1, speed: 0, added: true }, beyond([on(how)], [on({})]));

    console.log(`  the recorded body is ${(worst * 1000).toFixed(1)} mm from the game's at most, once its hands are healed (which moves a corner of a hand that is quite shut by ${(healed * 1000).toFixed(1)} mm at most); ${own} bones are the game's`);
    if (worst > 0.004) throw new Error('That is too far');
    return { name: recipe.name, tall: tallOf(whole.surface, rest), bones: rest, paints: usedPaints(surface, paints), surface, levels: light, clips, picture: writeWebp(all, 92) };
  },
};
export default recipe;

/** The game's stack of small pictures of cloth, one tile each. */
function weavesOf(pixels: Uint8Array): Tile[] {
  const one = 256 * 256 * 4;
  return Array.from({ length: pixels.length / one }, (_, i) => new Tile(pixels.subarray(i * one, (i + 1) * one), 256));
}

/** How much sky the part sees that each corner hangs together with. */
function skyOver(index: Uint32Array, sky: (v: number) => number, n: number): Float32Array {
  const up = Uint32Array.from({ length: n }, (_, i) => i), top = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]!]!; return i; };
  for (let i = 0; i < index.length; i += 3) { const a = top(index[i]!); up[top(index[i + 1]!)] = a; up[top(index[i + 2]!)] = a; }
  const sum = new Float32Array(n), count = new Float32Array(n);
  for (let v = 0; v < n; v++) { sum[top(v)]! += sky(v); count[top(v)]!++; }
  return sum.map((_, v) => sum[top(v)]! / count[top(v)]!);
}

/**
 * Corners that the game moves one by one to shut a hand or an eye, on four bones that only move: which way each bone goes,
 * and how much each corner has of it. The four ways are the corners of a tent over all the moves, so that every move is a
 * mean of them, and exactly so. The tent is as small as can be found.
 */
function share(moves: readonly Vector3[]): { ways: Vector3[]; parts: number[][] } {
  let best: { ways: Vector3[]; parts: number[][] } | undefined, least = Infinity;
  for (let i = 0; i < 512; i++) {
    const turn = new Quaternion().setFromEuler(new Euler((i % 8) * 0.2, (Math.floor(i / 8) % 8) * 0.2, Math.floor(i / 64) * 0.2)), back = turn.clone().invert(), all = moves.map((m) => m.clone().applyQuaternion(back));
    const low = new Vector3(0, 0, 0), high = new Vector3(0, 0, 0);
    for (const m of all) { low.min(m); high.max(m); }
    const wide = high.clone().sub(low).addScalar(1e-6);
    for (let c = 0; c < 8; c++) {
      const flip = [c & 1, c & 2, c & 4].map(Boolean), foot = new Vector3(...[0, 1, 2].map((k) => (flip[k] ? high : low).getComponent(k))), parts = all.map((m) => [0, 1, 2].map((k) => Math.abs(m.getComponent(k) - foot.getComponent(k)) / wide.getComponent(k)));
      const high3 = Math.max(...parts.map((p) => p[0]! + p[1]! + p[2]!)), ways = [foot, ...[0, 1, 2].map((k) => { const w = foot.clone(); w.setComponent(k, w.getComponent(k) + (flip[k] ? -1 : 1) * wide.getComponent(k) * high3); return w; })], size = Math.max(...ways.map((w) => w.length()));
      if (size < least) { least = size; best = { ways: ways.map((w) => w.applyQuaternion(turn)), parts: parts.map((p) => [1 - (p[0]! + p[1]! + p[2]!) / high3, ...p.map((v) => v / high3)]) }; }
    }
  }
  return best!;
}

/**
 * The game's hands tear along the seams of their picture as they shut, by 4 mm at half of the places: corners at one place
 * go different ways. Here a place goes one way, and what is near a tear is evened out. Gives the most that a corner is moved.
 */
function heal(soft: Soft, move: string): number {
  const { ids, by, turn } = soft.moves[move]!, at = soft.P0, index = soft.geo.index!.array, nameOf = (v: number): string => [0, 1, 2].map((k) => Math.round(at[v * 3 + k]! * 1e5)).join();
  const places = new Map<string, { corners: number[]; way: number[]; near: Set<string>; torn: number }>(), own = new Map(Array.from(ids, (v, i) => [v, i]));
  for (const v of ids) places.set(nameOf(v), { corners: [], way: [], near: new Set(), torn: 9 });
  for (let v = 0; v < at.length / 3; v++) places.get(nameOf(v))?.corners.push(v);
  for (let i = 0; i < index.length; i++) { const a = nameOf(index[i]!), b = nameOf(index[i - (i % 3) + ((i + 1) % 3)]!); if (a !== b) { places.get(a)?.near.add(b); places.get(b)?.near.add(a); } }
  for (const p of places.values()) {
    const ways = p.corners.map((v) => { const i = own.get(v); return [0, 1, 2, 3, 4, 5].map((k) => (i === undefined ? 0 : k < 3 ? by[i * 4 + k]! : turn[i * 4 + k - 3]!)); });
    p.way = [0, 1, 2, 3, 4, 5].map((k) => ways.reduce((sum, w) => sum + w[k]!, 0) / ways.length);
    if (ways.some((w) => Math.hypot(w[0]! - p.way[0]!, w[1]! - p.way[1]!, w[2]! - p.way[2]!) > 0.0005)) p.torn = 0;
  }
  for (let ring = 1; ring <= HEAL_RINGS; ring++) for (const p of places.values()) if (p.torn > ring && [...p.near].some((n) => places.get(n)?.torn === ring - 1)) p.torn = ring;
  for (let round = 0; round < HEAL_ROUNDS; round++) {
    const next = [...places.values()].filter((p) => p.torn <= HEAL_RINGS && p.near.size).map((p) => ({ p, way: p.way.map((w, k) => (w + [...p.near].reduce((sum, n) => sum + (places.get(n)?.way[k] ?? 0), 0) / p.near.size) / 2) }));
    for (const { p, way } of next) p.way = way;
  }
  const all = [...places.values()].flatMap((p) => p.corners.map((v) => ({ v, way: p.way })));
  const most = Math.max(...all.map(({ v, way }) => { const i = own.get(v); return Math.hypot(...[0, 1, 2].map((k) => way[k]! - (i === undefined ? 0 : by[i * 4 + k]!))); }));
  soft.moves[move] = { ids: Uint16Array.from(all, (c) => c.v), by: Float32Array.from(all.flatMap(({ way }) => [way[0]!, way[1]!, way[2]!, 0])), turn: Float32Array.from(all.flatMap(({ way }) => [way[3]!, way[4]!, way[5]!, 0])) };
  // The game brings only this stretch of corners back to rest.
  for (const { v } of all) { soft.from = Math.min(soft.from, v); soft.to = Math.max(soft.to, v); }
  return most;
}
const HEAL_RINGS = 3, HEAL_ROUNDS = 16;

/** Strides in a second at this speed, as the game's animator has them. */
function strideRate(play: (plan: Plan, her: { folk: Folk; anim: Animator }, dt: number, from: number, to: number, see: (t: number) => void) => void, her: { folk: Folk; anim: Animator }, speed: number): number {
  let sum = 0, was = 0, steps = 0;
  play({ from: 0, at: (t) => ({ z: speed * t, speed }) }, her, 1 / 240, 0, 3, () => { if (steps++ > 480) sum += (her.anim.phase - was + 1) % 1; was = her.anim.phase; });
  return sum / (steps - 481) * 240;
}

/** Bends each toe up by as much as it would otherwise go into the ground. `tips` are its corners, from where it bends. */
function bend(rest: readonly HeroBone[], toes: number, tips: readonly (readonly Vector3[])[], shots: readonly Shot[]): Shot[] {
  const p = new Vector3(), one = new Matrix4();
  return shots.map((shot) => {
    const out = [...shot];
    tips.forEach((corners, k) => {
      const to = new Matrix4();
      for (let b = toes + k; b >= 0; b = rest[b]!.parent) to.premultiply(one.compose(shot[b]!.move, shot[b]!.turn, rest[b]!.scale));
      const low = (angle: number): number => { const all = to.clone().multiply(one.makeRotationX(-angle)); return Math.min(...corners.map((c) => p.copy(c).applyMatrix4(all).y)); };
      if (low(0) > -0.002) return;
      let least = 0, most = 1.3;
      for (let i = 0; i < 14; i++) { const half = (least + most) / 2; if (low(half) > -0.002) most = half; else least = half; }
      out[toes + k] = { move: shot[toes + k]!.move, turn: new Quaternion().setFromEuler(new Euler(-most, 0, 0)) };
    });
    return out;
  });
}

/**
 * At rest her sleeves lie on her coat and the coat on her legs, and one skin round all of it would sew them together. So
 * it is laid round her while her arms are up and her coat stands off, and is then folded down again.
 */
async function spreadOut<T extends { levels: { surface: HeroSurface }[] }>(surface: HeroSurface, rest: readonly HeroBone[], lay: (surface: HeroSurface, bones: readonly HeroBone[]) => Promise<T>): Promise<T> {
  const angles: Record<string, [number, number, number]> = { armL: [0, 0, 1.05], armR: [0, 0, -1.05], foreL: [-0.25, 0, 0], foreR: [-0.25, 0, 0], thighL: [-0.12, 0, 0.16], thighR: [-0.12, 0, -0.16], tailL: [0.38, 0, 0.12], tailR: [0.38, 0, -0.12], coatL: [0.1, 0, 0.4], coatR: [0.1, 0, -0.4] };
  const up = poseHero({ bones: rest.map((b) => ({ ...b, turn: angles[b.name] ? new Quaternion().setFromEuler(new Euler(...angles[b.name]!)) : b.turn })) }), out = await lay({ ...surface, ...posed(surface, up) }, rest.map((b, i) => ({ ...b, inverse: b.inverse.clone().multiply(up[i]!.clone().invert()) })));
  const sum = new Matrix4(), p = new Vector3();
  for (const { surface: s } of out.levels) for (let i = 0; i < s.paint.length; i++) {
    sum.elements.fill(0);
    for (let k = 0; k < 4; k++) up[s.bones[i * 4 + k]!]!.elements.forEach((v, n) => { sum.elements[n]! += v * s.weights[i * 4 + k]!; });
    sum.invert();
    // A thin sheet has two sides here. In so few triangles they would cut through each other, so the coat is as thick as a blanket.
    const thick = COAT.test(rest[s.bones[i * 4]!]!.name) ? 0.016 : 0.002;
    s.position.set(p.fromArray(s.position, i * 3).addScaledVector(new Vector3().fromArray(s.normal, i * 3), thick).applyMatrix4(sum).toArray(), i * 3);
    s.normal.set(p.fromArray(s.normal, i * 3).transformDirection(sum).toArray(), i * 3);
  }
  return out;
}

/**
 * What lies under her hat and her coat would give its colour to the skin that is laid round her. So each corner that one
 * can't see from round about takes the look of the nearest that one can.
 */
function outside(surface: HeroSurface, index: Uint32Array): HeroSurface {
  const at = surface.position, SIZE = 420, WIDE = 2.4, views = new Uint8Array(index.length / 3), x = new Float32Array(at.length / 3), y = x.slice(), z = x.slice(), used = new Set(index);
  for (const down of [-0.25, 0.1, 0.5]) for (let i = 0; i < 12; i++) {
    const a = ((i + down) * Math.PI) / 6, ca = Math.cos(a), sa = Math.sin(a), cd = Math.cos(down), sd = Math.sin(down), depth = new Float32Array(SIZE * SIZE).fill(-9), top = new Int32Array(SIZE * SIZE).fill(-1);
    for (const v of used) { const u = at[v * 3]! * ca - at[v * 3 + 2]! * sa, w = at[v * 3]! * sa + at[v * 3 + 2]! * ca, h = at[v * 3 + 1]! - 0.95; x[v] = (u / WIDE + 0.5) * SIZE; y[v] = ((h * cd - w * sd) / WIDE + 0.5) * SIZE; z[v] = h * sd + w * cd; }
    for (let t = 0; t < views.length; t++) {
      const [p, q, r] = [index[t * 3]!, index[t * 3 + 1]!, index[t * 3 + 2]!], area = (x[q]! - x[p]!) * (y[r]! - y[p]!) - (x[r]! - x[p]!) * (y[q]! - y[p]!);
      if (Math.abs(area) < 1e-9) continue;
      for (let j = Math.max(0, Math.ceil(Math.min(y[p]!, y[q]!, y[r]!))); j <= Math.min(SIZE - 1, Math.max(y[p]!, y[q]!, y[r]!)); j++) for (let k = Math.max(0, Math.ceil(Math.min(x[p]!, x[q]!, x[r]!))); k <= Math.min(SIZE - 1, Math.max(x[p]!, x[q]!, x[r]!)); k++) {
        const b = ((k - x[p]!) * (y[r]! - y[p]!) - (x[r]! - x[p]!) * (j - y[p]!)) / area, c = ((x[q]! - x[p]!) * (j - y[p]!) - (k - x[p]!) * (y[q]! - y[p]!)) / area;
        if (b < 0 || c < 0 || b + c > 1) continue;
        const near = z[p]! * (1 - b - c) + z[q]! * b + z[r]! * c;
        if (near > depth[j * SIZE + k]!) { depth[j * SIZE + k] = near; top[j * SIZE + k] = t; }
      }
    }
    for (const t of new Set(top)) if (t >= 0) views[t]!++;
  }
  const shows = new Set(index.filter((_, i) => views[Math.floor(i / 3)]! > 1)), all = [...shows], uv = surface.uv.slice(), paint = surface.paint.slice();
  for (const v of used) {
    if (shows.has(v)) continue;
    let best = v, least = Infinity;
    for (const o of all) { const d = (at[o * 3]! - at[v * 3]!) ** 2 + (at[o * 3 + 1]! - at[v * 3 + 1]!) ** 2 + (at[o * 3 + 2]! - at[v * 3 + 2]!) ** 2; if (d < least) { least = d; best = o; } }
    paint[v] = surface.paint[best]!; uv.set(surface.uv.subarray(best * 2, best * 2 + 2), v * 2);
  }
  return { ...surface, uv, paint };
}

/** The coat of somebody on the board. It hangs from the hips, the wind lifts it to the back of the board, higher as she sinks so that
 *  the hem stays off the deck, and the fronts lie on the thighs. */
function blow(rest: readonly HeroBone[], shot: Shot, beat: number, { speed = 0, low = 0, bank = 0 }: Riding): Shot {
  const at = (n: string): number => rest.findIndex((b) => b.name === n), hips = shot[at('hips')]!.turn, back = hips.clone().invert(), yaw = new Euler().setFromQuaternion(hips, 'YXZ').y, upright = new Quaternion().setFromEuler(new Euler(0, yaw, 0));
  const lift = (angle: number, roll: number): Quaternion => back.clone().multiply(new Quaternion().setFromEuler(new Euler(angle, 0, roll))).multiply(upright), wave = (k: number, late: number): number => Math.sin(beat * k - late), out = [...shot];
  const set = (n: string, turn: Quaternion): void => { out[at(n)] = { move: shot[at(n)]!.move, turn }; };
  for (const [side, s, late] of [['L', 1, 0], ['R', -1, 1.3]] as const) {
    set(`tail${side}`, lift(0.3 + 0.16 * speed + 0.42 * low + 0.2 * Math.abs(bank) + 0.045 * wave(3, late) + 0.03 * wave(5, late * 2), 0.05 * s));
    set(`tail${side}2`, new Quaternion().setFromEuler(new Euler(0.06 + 0.07 * wave(3, late + 1.2) + 0.05 * wave(5, late + 1.9), 0, 0)));
    set(`coat${side}`, lift(0.12 + 0.3 * low + 0.12 * Math.abs(bank) + 0.025 * wave(3, late + 0.6), 0).slerp(shot[at(`thigh${side}`)]!.turn, 0.55));
  }
  return out;
}
