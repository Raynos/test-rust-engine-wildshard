// The hunter of Pine Hollow, posed by that game's own animator, in its own cloak.
//
//   node packages/sdk/src/cli.ts hero zones/pine-hollow/heroes/hunter.ts --room <that game's folder> --also <Sky Reach's folder, for the board>
import type { Bone, BufferGeometry, Group, Mesh, SkinnedMesh } from 'three';
import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { fromAfar } from '@engine2/sdk/hero-far';
import type { HeroLevel } from '@engine2/sdk/hero';
import type { Hero, HeroBone, HeroClip, HeroPaint, HeroRecipe, HeroSurface, Joint, Shot, Watched } from '@engine2/sdk/hero-kit';
import { beyond, blank, clipOf, joinSurfaces, lighter, loop, offBy, Recorder, soften, surfaceOf, tallOf, tidy, usedPaints, writeWebp } from '@engine2/sdk/hero-kit';
import { behind, COUNT, fit, hang } from './hunter-cloak.ts';
import { FINISH, layOut, type Raw } from './hunter-paint.ts';
import { layersOf, pokes, rifle, tuck } from './hunter-tuck.ts';
import { BOARD_IMPORTS, boardBones, boardSurface, offPads, ride, type BoardRoom, type Riding } from '@engine2/sdk/hero-board';

type Bones = Record<string, Bone>;
interface Animator { phase: number; feet: { down: boolean }[]; shift: number; shiftT: number; glance: number; glanceT: number; blinkT: number; landed(impact: number): void }
interface Pose { speed: number; moveYaw: number; grounded: boolean; crouch: boolean; swimming: boolean; vy: number; stride: number; post?: (b: Bones) => void }
interface Avatar {
  person: { root: Group; mesh: SkinnedMesh; bone: Bones; skel: { bones: Bone[]; at(name: string): Vector3 }; u: Record<'uHair' | 'uEyeA' | 'uEyeB', { value: { toArray(): number[] } }> };
  anim: Animator; cloak: { mesh: Mesh; p: Float32Array; q: Float32Array; draw(x: number, y: number, z: number): void }; gear: SkinnedMesh; capBones: [string, string, number, number][]; caps: { r: number }[];
  setCarry(worn: readonly string[], drawn: null, charms: readonly string[]): void;
  update(dt: number, feet: Vector3, look: number, pose: Pose, aims: boolean): void;
}
interface Room {
  Avatar: new (o: { contact: boolean; ground: (x: number, z: number, y: number, n?: Vector3) => number }) => Avatar;
  Cloak: { hangSheet(chest: Vector3, hips: Vector3): { pos: Float32Array; cols: number; rows: number } };
}

const JOINTS: Record<string, Joint> = {
  hips: 'hips', spine: 'spine', chest: 'chest', neck: 'neck', head: 'head',
  upperL: 'upper arm left', upperR: 'upper arm right', foreL: 'forearm left', foreR: 'forearm right', handL: 'hand left', handR: 'hand right',
  thighL: 'thigh left', thighR: 'thigh right', shinL: 'shin left', shinR: 'shin right', footL: 'foot left', footR: 'foot right',
};
/** Bones between two others, which turn half as far as the one below: they keep elbows and knees round. */
const HALF: Record<string, string> = { elbowL: 'foreL', elbowR: 'foreR', kneeL: 'shinL', kneeR: 'shinR' };
const FACE = /^(eye|lid)/, FINGERS = /^(thumb|index|grip)/;
/** A canoe paddle that is folded away, and what only holds everything. */
const UNSEEN = /^(prop|root)$/;
/** What a new hunter has on the back: the lodge's rifle. */
const CARRIES = ['rifle'];
const PICTURE = [1024, 1280] as const, WHITE = 10;
/** Near by it is all of the room's triangles. From 20 m on so many, of the body and of the cloak. */
const LIGHTER = [4_400, 600] as const, BOARD_TRIANGLES = [6_000, 1_500];
const FAR = { body: [1_400, 225], rifle: [100, 40], board: [300, 80], paints: [22, 4] } as const;
/** From afar the cloak is every so many of its columns, and these of its rows. */
const FAR_CLOAK = [{ step: 4, rows: [0, 4, 9, 13, 18, 22, 26] }, { step: 8, rows: [0, 9, 18, 26] }] as const;
/** A slow walk to come out of standing with, and then the room's own walk, run and sprint. */
const STRIDES = [['walk', 1.6], ['jog', 3.2], ['run', 5.4], ['sprint', 7.6]] as const;
const SAMPLES = 32, ROUNDS = 4;
/** The room's jump: metres a second at its start, and what pulls it down on the way up and on the way back. */
const UP = Math.sqrt(2 * 22 * 1.15), PULL = [22, 30] as const, DOWN = 12;
/** The room's cloth goes on in steps of this many seconds. */
const TICK = 1 / 60;
/** The part of the way up and down that the cloak feels. With all of it, it turns over and hides the head. */
const FELT = 0.12;
/** Metres that a toe may go into the ground. */
const DIP = 0.004;
/** Metres of air that the cloth keeps from the body, more than in the room: a few bones follow it less closely. */
const AIR = 0.012;

/** Points in a row of the room's cloth, and metres that it stays in front of the rifle. */
const ROW = 17, GAP = 0.03;
/** Times that the cloak is moved out of the body after its bones have found their places. */
const PUSHES = 4;
const ease = (a: number, b: number, v: number): number => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** What somebody does at one moment. `z` and `y`: where the feet are. */
interface Now { z: number; y?: number; speed?: number; up?: number; air?: boolean }
interface Plan { from: number; at(t: number): Now; /** Before each step, and after it. */ before?(a: Animator, t: number, dt: number): void; after?(a: Animator, t: number): void; bones?: (b: Bones) => void }

const recipe: HeroRecipe<Room> = {
  name: 'Hunter',
  imports: `
export { Avatar } from './src/game/avatar';
export { Cloak } from './src/chars/cloth';`,
  also: BOARD_IMPORTS,

  async make(room, _folder, also): Promise<Hero> {
    const rides = also as BoardRoom;
    // Only for the soft shadow under the feet, which isn't used.
    (globalThis.document as unknown as { createElement: () => object }).createElement = () => ({ getContext: () => ({ createRadialGradient: () => ({ addColorStop: () => undefined }), fillRect: () => undefined }) });
    let floor = 0;
    const appear = (): Avatar => {
      const a = new room.Avatar({ contact: false, ground: (_x, _z, _y, n) => { n?.set(0, 1, 0); return floor; } });
      a.setCarry(CARRIES, null, []);
      for (const c of a.caps) c.r += AIR;
      return a;
    };
    const model = appear(), { person } = model, { skel, mesh } = person;

    // ---- the bones, at rest as the room built them: straight, with the arms down
    const watch = (a: Avatar): Watched[] => a.person.skel.bones.filter((b) => !UNSEEN.test(b.name)).map((b) => ({ name: b.name, joint: JOINTS[b.name], at: b, under: b.parent!.name === 'root' ? undefined : b.parent!.name }));
    person.root.updateMatrixWorld(true);
    const rest = new Recorder(person.root, watch(model)).rest((b) => mesh.skeleton.boneInverses[mesh.skeleton.bones.indexOf(b.at as Bone)]!.clone()), own = rest.length;
    const bone = (name: string): number => { const i = rest.findIndex((b) => b.name === name); if (i < 0) throw new Error(`The body hangs on ${name}, which isn't there`); return i; }, chest = bone('chest');
    const sheet = room.Cloak.hangSheet(skel.at('chest'), skel.at('hips')), cloth = hang(sheet.pos, sheet.cols, sheet.rows);
    cloth.nodes.forEach((at, i) => rest.push({ name: `cloak_${i}`, parent: chest, move: at.clone().sub(skel.at('chest')), turn: new Quaternion(), scale: new Vector3(1, 1, 1), inverse: new Matrix4().makeTranslation(-at.x, -at.y, -at.z) }));
    const board = boardBones(rides, rest.length);
    rest.push(...board);
    const still = rest.map((b) => ({ move: b.move, turn: b.turn })), isFace = rest.map((b) => FACE.test(b.name)), hangs = (i: number): boolean => i >= own && i < own + COUNT;

    // ---- the surface
    const dress = (m: SkinnedMesh): ReturnType<typeof surfaceOf> => {
      const g = m.geometry, kind = g.getAttribute('aMat'), si = g.getAttribute('skinIndex');
      g.setAttribute('uv', g.getAttribute('position'));     // The room has none. Its place in the picture comes later.
      return surfaceOf(m, { keep: (v) => !UNSEEN.test(m.skeleton.bones[si.getX(v)]!.name), bone, paint: () => 0, finish: (v) => { const [metal, rough] = FINISH[Math.round(kind.getX(v))]!; return [metal, rough, 0]; } });
    };
    const body = dress(mesh), gear = dress(model.gear), cg = model.cloak.mesh.geometry, n = sheet.cols * sheet.rows, cloak = { surface: blank(n), index: Uint32Array.from(cg.index!.array) };
    cloak.surface.position.set(sheet.pos);
    cloak.surface.normal.set(normals(sheet.pos, cloak.index));
    cloak.surface.bones.set(cloth.bones.map((b) => (b === 0 ? chest : own + b - 1)));
    cloak.surface.weights.set(cloth.weights);
    for (let i = 0; i < n; i++) cloak.surface.finish.set([0, FINISH[0]![1], 0], i * 3);
    const all = joinSurfaces([body, gear, cloak]), first = all.surface.paint.length - n;
    const read = (name: string, wide: number): Float32Array => Float32Array.from([[mesh.geometry, body.from], [model.gear.geometry, gear.from], [cg, Array.from({ length: n }, (_, i) => i)]].flatMap(([g, from]) => (from as number[]).flatMap((v) => Array.from({ length: wide }, (_, k) => (g as BufferGeometry).getAttribute(name).getComponent(v, k)))));
    const raw: Raw = { position: read('aRest', 3), normal: all.surface.normal, colour: read('color', 3), kind: read('aMat', 1), mask: read('aMsk', 4), index: all.index };
    const layers = layersOf(raw.colour, all.surface, all.index, body.from.length, gear.from.length), asInRoom = { ...all.surface, position: all.surface.position.slice(), bones: all.surface.bones.slice(), weights: all.surface.weights.slice() }, gun = rifle(all.surface.position, layers);
    tuck(all.surface, layers, rest);
    // What the cloak hangs behind: all but the hands and what is above the shoulders.
    const trunk = /^(hips|spine|chest|thigh|knee|shin|foot|toe|upper|elbow|fore)/, inside = all.index.filter((_, i) => { const v = all.index[i - (i % 3)]!, l = layers[v]!; return l !== 'cloak' && l !== 'mantle' && l !== 'trim' && l !== 'rifle' && l !== 'strap' && trunk.test(rest[all.surface.bones[v * 4]!]!.name); });
    // The cloak lies as wide as it is half way down.
    const wide = arc(sheet.pos, sheet.cols, Math.floor(sheet.rows / 2)), flat = Float32Array.from({ length: n * 2 }, (_, i) => (i % 2 ? Math.floor((i >> 1) / sheet.cols) / (sheet.rows - 1) * 0.98 : ((i >> 1) % sheet.cols) / (sheet.cols - 1) * wide));
    const four = (name: 'uEyeA' | 'uEyeB'): [number, number, number, number] => person.u[name].value.toArray() as [number, number, number, number];
    const laid = layOut(raw, { first, count: n, at: flat }, { hair: person.u.uHair.value.toArray() as [number, number, number], eyeA: four('uEyeA'), eyeB: four('uEyeB') }, PICTURE, WHITE);
    // The rim of the eyes faces up and would shine in the sun. Pine Hollow's own light is softer there.
    const [left, right] = ['eyeL', 'eyeR'].map((name) => skel.at(name)) as [Vector3, Vector3], middle = left.clone().add(right).multiplyScalar(0.5).add(new Vector3(0, 0, -0.09)), spot = new Vector3();
    for (let v = 0; v < body.from.length; v++) {
      const near = Math.min(spot.fromArray(all.surface.position, v * 3).distanceTo(left), spot.distanceTo(right)), w = 0.85 * ease(0.055, 0.03, near);
      if (w > 0 && !rest[all.surface.bones[v * 4]!]!.name.startsWith('eye')) { const up = new Vector3().fromArray(all.surface.normal, v * 3); if (up.z > 0) up.lerp(spot.sub(middle).normalize(), w).normalize().toArray(all.surface.normal, v * 3); }
    }
    const painted = blank(laid.from.length);
    for (const [k, w] of [['position', 3], ['normal', 3], ['bones', 4], ['weights', 4], ['finish', 3]] as const) laid.from.forEach((v, i) => painted[k].set(all.surface[k].subarray(v * w, (v + 1) * w), i * w));
    painted.uv.set(laid.uv);
    laid.index.forEach((v, i) => { painted.paint[v] = laid.torn[Math.floor(i / 3)]!; });
    const paints: HeroPaint[] = [{ name: 'painted', colour: [1, 1, 1] }, { name: 'torn', colour: [1, 1, 1], cut: true }];
    console.log(`  ${laid.charts} pieces, ${laid.fine.toFixed(0)} pixels a metre, ${laid.twice} painted twice`);

    // ---- lighter
    const white = [20 / PICTURE[0], WHITE / 2 / PICTURE[1]] as const, plank = boardSurface(rides, rest.length - board.length, paints.length, white);
    const whole = joinSurfaces([{ surface: painted, index: laid.index }, plank]), corners = painted.paint.length, of = (isCloak: boolean): Uint32Array => laid.index.filter((_, i) => laid.from[laid.index[i - (i % 3)]!]! >= first === isCloak);
    const less = await Promise.all([lighter(painted, of(false), rest, LIGHTER[0]), lighter(painted, of(true), rest, LIGHTER[1])]);
    const levels: HeroLevel[] = [{ index: laid.index, error: 0 }, { index: Uint32Array.from(less.flatMap((l) => [...l.index])), error: Math.max(...less.map((l) => l.error)) }];
    // As with Rook: colours stand in for a place in a picture, and the cloth on the fins stays whole.
    const colourOf = (v: number): HeroPaint => plank.paints[plank.surface.paint[v]! - paints.length]!, hues = { ...plank.surface, uv: Float32Array.from({ length: plank.surface.uv.length }, (_, i) => Math.sqrt(colourOf(i >> 1).colour[i & 1]!)) };
    const split = (cut: boolean): Uint32Array => plank.index.filter((_, i) => !!colourOf(plank.index[i - (i % 3)]!).cut === cut), fins = split(true);
    for (const most of BOARD_TRIANGLES) { const l = await lighter(hues, split(false), rest, most - fins.length / 3); levels.push({ index: Uint32Array.from([...l.index, ...fins], (v) => v + corners), error: l.error, board: true }); }
    paints.push(...plank.paints);
    const colours = { picture: laid.picture, paints, white };
    // From afar the cloak stays one sheet with its own picture. In the closed skin that is laid round the rest it would be two, and they would cross.
    const place = new Map<number, number>(), sheetOf = ({ step, rows }: (typeof FAR_CLOAK)[number]): number[] => rows.slice(1).flatMap((low, r) => Array.from({ length: (sheet.cols - 1) / step }, (_, c) => {
      const [a, b, d, e] = [[rows[r]!, c], [rows[r]!, c + 1], [low, c], [low, c + 1]].map(([y, x]) => place.get(y! * sheet.cols + x! * step)!) as [number, number, number, number];
      return faces ? [a, d, b, b, d, e] : [a, b, d, b, e, d];
    }).flat());
    laid.from.forEach((v, i) => { if (v >= first) place.set(v - first, i); });
    const [t0, t1, t2] = cloak.index as unknown as [number, number, number], at0 = (v: number): Vector3 => new Vector3().fromArray(sheet.pos, v * 3), faces = at0(sheet.cols).sub(at0(0)).cross(at0(1).sub(at0(0))).dot(at0(t1).sub(at0(t0)).cross(at0(t2).sub(at0(t0)))) > 0;
    if (place.size !== n) throw new Error('The cloak is in more than one piece');
    // Nor does it have what nobody sees there and what would come through: the lining of the hood and the mantle, and the head inside the hood.
    const ahead = skel.at('eyeL').z - 0.06, headAt = skel.at('head'), rifles = (t: number): boolean => layers[laid.from[laid.index[t]!]!] === 'rifle', unseen = (t: number): boolean => {
      const v = laid.index[t]!, layer = layers[laid.from[v]!]!, [x, y, z] = painted.position.subarray(v * 3, v * 3 + 3) as unknown as [number, number, number], up = y > 1.5, mid = up ? headAt.z : 0;
      if (layer === 'mantle') return painted.normal[v * 3]! * x + painted.normal[v * 3 + 2]! * (z - mid) + (up ? painted.normal[v * 3 + 1]! * (y - 1.6) : 0) < 0;
      return y > 1.47 && z < ahead && layer !== 'rifle' && layer !== 'cloak';
    };
    const skins = laid.index.filter((_, i) => { const t = i - (i % 3); return laid.from[laid.index[t]!]! < first && !rifles(t) && !unseen(t); }), guns = laid.index.filter((_, i) => rifles(i - (i % 3)));
    const thin = await lighter(painted, skins, rest, FAR.body[0]), thinGuns = await Promise.all(FAR.rifle.map((most) => lighter(painted, guns, rest, most)));
    levels.splice(2, 0, { index: Uint32Array.from([...thin.index, ...thinGuns[0]!.index, ...sheetOf(FAR_CLOAK[0])]), error: thin.error });
    const him = await fromAfar(whole.surface, skins, rest, [FAR.body[1]], colours, paints.length, FAR.paints[0]), its = await fromAfar(whole.surface, levels.find((l) => l.board)!.index, rest, FAR.board, colours, paints.length + him.paints.length, FAR.paints[1]);
    const more = [...him.levels, ...its.levels], every = joinSurfaces([{ surface: whole.surface, index: new Uint32Array() }, ...more]);
    let after = whole.surface.paint.length;
    const far = more.map((l, i): HeroLevel => { const index = l.index.map((v) => v + after); after += l.surface.paint.length; const hung = i < him.levels.length ? [...thinGuns[1]!.index, ...sheetOf(FAR_CLOAK[1])] : []; return { index: Uint32Array.from([...index, ...hung]), error: l.error, ...(i >= him.levels.length ? { board: true } : {}) }; });
    paints.push(...him.paints, ...its.paints);
    const { surface, levels: light } = tidy(every.surface, [...levels.filter((l) => !l.board), ...far.filter((l) => !l.board), ...levels.filter((l) => l.board), ...far.filter((l) => l.board)]);

    // ---- the movements. The body goes in small steps and lands on each sample. The cloth has steps of its own, so it
    // is played once more in those, and its bones are read between them.
    const play = (plan: Plan, a: Avatar, dt: number, from: number, to: number, see: (t: number) => void): void => {
      const feet = new Vector3();
      for (let i = 0; from + i * dt <= to + dt * 0.01; i++) {
        const t = from + i * dt, { z, y = 0, speed = 0, up = 0, air = false } = plan.at(t);
        floor = air ? -1000 : 0;
        plan.before?.(a.anim, t, dt);
        a.update(dt, feet.set(0, y, z), Math.PI, { speed, moveYaw: Math.PI, grounded: !air, crouch: false, swimming: false, vy: up, stride: 0, post: plan.bones }, false);
        see(t);
        plan.after?.(a.anim, t);
      }
    };
    let worst = { off: 0, most: 0, frames: 0 };
    /** The rifle keeps the cloak down, all the way to its stock. In the room it does so only on the upper half. */
    const press = (a: Avatar): void => {
      const { p, q } = a.cloak, held = a.person.bone.chest!.matrixWorld.clone().multiply(rest[chest]!.inverse), back = held.clone().invert(), at = new Vector3(), was = new Vector3(), out = new Vector3(0, 0, 1).transformDirection(held);
      for (let i = ROW * 3; i < p.length; i += 3) {
        const { along, beside, over } = gun(at.copy(was.fromArray(p, i)).applyMatrix4(back)), in_ = (over + GAP) * ease(1.02, 0.95, along) * ease(-0.12, 0, along) * ease(0.24, 0.08, Math.abs(beside));
        if (over > -GAP && in_ > 0) for (const list of [p, q]) at.fromArray(list, i).addScaledVector(out, in_).toArray(list, i);
      }
      const e = a.person.bone.chest!.matrixWorld.elements;
      a.cloak.draw(e[12], e[13], e[14]);
    };
    /** The body as it is now, of the corners in `index`, moved by `to`. */
    const posed = (s: HeroSurface, index: Uint32Array, a: Avatar, to: Matrix4): Float32Array => {
      const bones = rest.slice(0, own).map((b) => to.clone().multiply(a.person.bone[b.name]!.matrixWorld).multiply(b.inverse).elements), at = new Float32Array(s.position.length);
      for (const v of new Set(index)) { const [x, y, z] = s.position.subarray(v * 3, v * 3 + 3) as unknown as [number, number, number]; for (let k = 0; k < 4; k++) { const w = s.weights[v * 4 + k]!; if (w > 0) { const m = bones[s.bones[v * 4 + k]!]!; for (let c = 0; c < 3; c++) at[v * 3 + c]! += w * (m[c]! * x + m[c + 4]! * y + m[c + 8]! * z + m[c + 12]!); } } }
      return at;
    };
    const sway = (plan: Plan, times: readonly number[]): Shot[] => {
      const a = appear(), frames: { t: number; shot: Shot }[] = [], back = new Matrix4(), p = new Vector3(), aft = new Vector3(), now = new Float32Array(n * 3), restChest = rest[chest]!.inverse, wanted = (t: number): boolean => times.some((at) => Math.abs(at - t) < TICK * 1.01);
      let before: Matrix4[] | undefined;
      play(plan, a, TICK, plan.from, times.at(-1)! + TICK, (t) => {
        press(a);
        if (!wanted(t)) return;
        back.copy(a.person.root.matrixWorld).invert();
        const at = a.cloak.mesh.geometry.getAttribute('position'), held = back.clone().multiply(a.person.bone.chest!.matrixWorld);
        for (let i = 0; i < n; i++) p.fromBufferAttribute(at as never, i).applyMatrix4(back).toArray(now, i * 3);
        const moved = held.clone().multiply(restChest), up = held.clone().invert(), seen = behind(posed(all.surface, inside, a, up.clone().multiply(back)), inside);
        let found = fit(cloth, now, moved, before);
        for (let round = 0; round < PUSHES; round++) {
          for (let i = 0; i < n; i++) { const deep = seen(...p.fromArray(found.put, i * 3).applyMatrix4(up).toArray()); if (deep > 0) p.fromArray(now, i * 3).addScaledVector(aft.set(0, 0, -1).transformDirection(held), deep * 1.2).toArray(now, i * 3); }
          found = fit(cloth, now, moved, found.moves, 4);
        }
        before = found.moves;
        worst = { off: worst.off + found.off, most: Math.max(worst.most, found.most), frames: worst.frames + 1 };
        frames.push({ t, shot: found.moves.map((m, i) => { const move = new Vector3(), turn = new Quaternion(); up.clone().multiply(m).multiply(new Matrix4().setPosition(cloth.nodes[i]!)).decompose(move, turn, new Vector3()); return { move, turn }; }) });
      });
      return times.map((t) => { const i = Math.max(0, frames.findLastIndex((f) => f.t <= t + 1e-6)), u = Math.max(0, (t - frames[i]!.t) / TICK); return frames[i]!.shot.map((b, k) => { const c = frames[i + 1]!.shot[k]!; return { move: b.move.clone().lerp(c.move, u), turn: b.turn.clone().slerp(c.turn, u) }; }); });
    };
    /** Shots at `count` moments, `gap` seconds apart, the first at `t0`. `hung`: the cloak, if it is known. */
    const film = (plan: Plan, t0: number, gap: number, count: number, name: string, hung?: readonly Shot[]): Shot[] => {
      const a = appear(), recorder = new Recorder(a.person.root, watch(a)), bodies: Shot[] = [], steps = Math.ceil(gap * 120), lead = Math.ceil((t0 - plan.from) / gap);
      let i = 0;
      play(plan, a, gap / steps, t0 - lead * gap, t0 + (count - 1) * gap, () => { if (i >= lead * steps && (i - lead * steps) % steps === 0) bodies.push(recorder.take()); i++; });
      if (bodies.length !== count) throw new Error(`${name}: ${bodies.length} shots in place of ${count}`);
      const last: Shot = [...bodies.at(-1)!, ...still.slice(own)];
      for (const [m, s] of [[a.person.mesh, body], [a.gear, gear]] as const) { const off = offBy(m, a.person.root, s, rest, last); if (off > 0.001) throw new Error(`${name}: the recorded body is ${(off * 1000).toFixed(1)} mm away from the game's`); }
      const cloths = hung ?? sway(plan, bodies.map((_, k) => t0 + k * gap));
      return bodies.map((s, k) => [...s, ...cloths[k]!, ...still.slice(own + COUNT)]);
    };
    const clips: HeroClip[] = [], add = (shape: Parameters<typeof clipOf>[0], shots: readonly Shot[]): void => { clips.push(clipOf(shape, shots, rest)); };
    /** A blink in a short loop would be a tic, so only the idle clip has a face that moves. */
    const open = new Quaternion().setFromEuler(new Euler(0.1, 0, 0)), calm = (shots: readonly Shot[]): Shot[] => shots.map((s) => s.map((b, i) => (isFace[i] ? { move: rest[i]!.move, turn: rest[i]!.name.startsWith('lid') ? open : still[i]!.turn } : b)));
    // As a foot leaves the ground the room lets its toes go straight, and they dip into the floor. Here they bend until they clear it.
    const soles = ['L', 'R'].map((side) => { const foot = bone(`foot${side}`), toe = bone(`toe${side}`); return { foot, toe, corners: layers.flatMap((_, v) => (all.surface.bones[v * 4] === foot || all.surface.bones[v * 4] === toe ? [v] : [])) }; });
    const clear = (shots: readonly Shot[]): Shot[] => shots.map((from) => {
      const shot = from.slice(), p = new Vector3(), q = new Vector3();
      for (const { foot, toe, corners } of soles) {
        const at = (b: number): Matrix4 => { const own = new Matrix4().compose(shot[b]!.move, shot[b]!.turn, rest[b]!.scale), over = rest[b]!.parent; return over === undefined || over < 0 ? own : at(over).multiply(own); };
        const lowest = (): number => { const s = all.surface, moves = new Map([foot, toe, rest[foot]!.parent!].map((b) => [b, at(b).multiply(rest[b]!.inverse)])); return Math.min(...corners.map((v) => { let y = 0, sum = 0; for (let k = 0; k < 4; k++) { const w = s.weights[v * 4 + k]!, m = moves.get(s.bones[v * 4 + k]!); if (w > 0 && m) { y += w * q.copy(p.fromArray(s.position, v * 3)).applyMatrix4(m).y; sum += w; } } return y / sum; })); };
        for (const [b, most] of [[toe, 0.9], [foot, 0.5]] as const) {
          if (lowest() > -DIP) break;
          const turn = shot[b]!.turn.clone(), bend = (by: number): void => { shot[b] = { move: shot[b]!.move, turn: turn.clone().multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -by)) }; };
          let least = 0, enough: number = most;
          for (let i = 0; i < 10; i++) { const by = (least + enough) / 2; bend(by); if (lowest() > -DIP) enough = by; else least = by; }
          bend(enough);
        }
      }
      return shot;
    });
    const quiet = (a: Animator): void => { a.shift = 1; a.shiftT = a.glanceT = a.blinkT = 99; a.glance = 0; };

    // Four breaths. The weight goes to one leg and back, and the eyes look about: at moments of ours, so that it closes.
    const long = (4 * 2 * Math.PI) / 1.7, looks = [[0.1, 0.24, 0.8], [0.42, 0.55, -0.7], [0.78, 0.9, 0.5]] as const, blinks = [0.13, 0.4, 0.46, 0.74], turnOver = (t: number): number => (((t / long) % 1) + 1) % 1;
    const count = 224, over = 30, stands: Plan = { from: -8, at: () => ({ z: 0 }), before: (a, t, dt) => {
      const part = turnOver(t); quiet(a);
      a.shift = part > 0.2 && part < 0.7 ? 1 : -1;
      a.glance = looks.find(([from, to]) => part >= from && part < to)?.[2] ?? 0;
      const shut = blinks.map((b) => (part - b) * long).find((s) => s >= 0 && s < 0.16);
      if (shut !== undefined) a.blinkT = 0.16 - shut + dt;
    } };
    const idles = film(stands, -over * long / count, long / count, over + count, 'idle');
    add({ name: 'idle', drive: 'time', seconds: long, speed: 0, from: 0 }, soften(loop(idles.slice(over), idles.slice(0, over)), hangs, 4, true));

    for (const [name, speed] of STRIDES) {
      const a = appear(), rate = strideRate(play, a, speed), seconds = 1 / rate, runs: Plan = { from: -4, at: (t) => ({ z: speed * t, speed }), before: (x, t, dt) => { quiet(x); x.phase = (((0.25 + (t - dt) * rate + 1e-6) % 1) + 1) % 1; } };
      const lifts = [0, 1].map((foot) => { const b = appear(); let up = 1, was = true; play(runs, b, seconds / 512, -2 * seconds, 1.5 * seconds, (t) => { const is = b.anim.feet[foot]!.down; if (was && !is && t > foot * 0.5 * seconds && up === 1) up = (t / seconds) % 1; was = is; }); return up; });
      const shots = calm(clear(film(runs, -24 * seconds / SAMPLES, seconds / SAMPLES, 24 + SAMPLES * ROUNDS, name))), even = soften(loop(shots.slice(24), shots.slice(0, 24), hangs), hangs, 1, true);
      add({ name, drive: 'stride', seconds: seconds * ROUNDS, speed, from: 0, strides: ROUNDS, stride: speed / rate, feet: [0, 0.5, lifts[0]!, lifts[1]!] }, even);
    }

    // Off one foot at a slow run, up until it rises no more, and down. The room's body holds one pose in a long fall; its cloak doesn't.
    const ups = 24, rise = UP / PULL[0], lead = 16, falls = 48, dt = DOWN / PULL[1] / lead, top = UP * UP / 2 / PULL[0], AHEAD = 4;
    const rate = strideRate(play, appear(), AHEAD), leaps: Plan = {
      from: -4,
      at: (t) => { const s = t - rise, late = s - DOWN / PULL[1]; return { z: AHEAD * t, speed: AHEAD, air: t > 1e-6, up: t <= 1e-6 ? 0 : s < 0 ? -PULL[0] * s : -Math.min(DOWN, PULL[1] * s), y: FELT * (t <= 1e-6 ? 0 : s < 0 ? top - PULL[0] * s * s / 2 : late < 0 ? top - PULL[1] * s * s / 2 : top - DOWN * DOWN / 2 / PULL[1] - DOWN * late) }; },
      before: (a, t, dt) => { quiet(a); a.phase = (((0.1 + (t - dt) * rate) % 1) + 1) % 1; },
    };
    // One cloak for both, and one shot where the one becomes the other.
    const airy = sway(leaps, [...Array.from({ length: ups + 1 }, (_, i) => (i * rise) / ups), ...Array.from({ length: lead + falls - 1 }, (_, i) => rise + (i + 1) * dt)]);
    const jump = calm(film(leaps, 0, rise / ups, ups + 1, 'jump', airy)), fall = calm(film(leaps, rise, dt, lead + falls, 'fall', airy.slice(ups))), both = soften([...jump, ...fall.slice(1)], hangs, 2, false), down = both.slice(ups);
    add({ name: 'jump', drive: 'rise', seconds: rise, speed: UP }, both.slice(0, jump.length));
    add({ name: 'fall', drive: 'fall', seconds: dt * (lead + falls), speed: DOWN, from: lead }, [...down.slice(0, lead), ...loop(down.slice(lead), down.slice(lead - 12, lead), hangs)]);

    // Landing goes on top of whatever else the body does: how the knees give, next to somebody who only stands.
    const beats = 24, lasts = 0.6, waits: Plan = { from: -3, at: () => ({ z: 0 }), before: quiet }, lands = calm(film({ ...waits, after: (a, t) => { if (Math.abs(t) < 1e-6) a.landed(10); } }, 0, lasts / beats, beats + 1, 'land')), plain = calm(film(waits, 0, lasts / beats, beats + 1, 'land'));
    add({ name: 'land', drive: 'time', seconds: lasts, speed: 0, added: true }, beyond(lands.map((s, k) => s.map((b, i) => (hangs(i) ? plain[k]![i]! : b))), plain));

    // On the board: Sky Reach's stance, with this body's own fingers and its cloak in the wind.
    const hands = plain[0]!, stance = (how: Riding): Shot => {
      const s = ride(rides, rest, how, still), off = offPads(rides, rest, s);
      if (off > 0.002) throw new Error(`On the board a foot is ${(off * 1000).toFixed(0)} mm off its pad`);
      for (const [half, below] of Object.entries(HALF)) s[bone(half)]!.turn.identity().slerp(s[bone(below)]!.turn, 0.5);
      return calm([s.map((b, i) => (FINGERS.test(rest[i]!.name) ? hands[i]! : b))])[0]!;
    };
    const RIDES = 64, beat = 1 / 30, on = (how: Riding, speed: number, name: string): Shot[] => {
      const pose = stance(how), shots = film({ from: -4, at: (t) => ({ z: speed * t }), before: quiet, bones: (b) => { for (let i = 0; i < own; i++) { b[rest[i]!.name]!.quaternion.copy(pose[i]!.turn); b[rest[i]!.name]!.position.copy(pose[i]!.move); } } }, -12 * beat, beat, 12 + RIDES, name);
      return soften(loop(shots.slice(12), shots.slice(0, 12), hangs), hangs, 1, true);
    };
    const straight = on({}, 9, 'ride'), mean = (shots: readonly Shot[]): Shot => shots[0]!.map((_, i) => { const move = new Vector3(), sum = [0, 0, 0, 0]; for (const s of shots) { move.addScaledVector(s[i]!.move, 1 / shots.length); const side = s[i]!.turn.dot(shots[0]![i]!.turn) < 0 ? -1 : 1; s[i]!.turn.toArray().forEach((v, k) => { sum[k]! += v * side; }); } return { move, turn: new Quaternion().fromArray(sum).normalize() }; });
    add({ name: 'ride', drive: 'time', seconds: RIDES * beat, speed: 0, from: 0 }, straight);
    for (const [name, how, speed] of [['ride left', { bank: -1 }, 9], ['ride right', { bank: 1 }, 9], ['ride fast', { speed: 1 }, 13], ['ride low', { low: 1 }, 9]] as const) add({ name, drive: 'time', seconds: 1, speed: 0, added: true }, beyond([mean(on(how, speed, name))], [mean(straight)]));

    for (const [name, s] of [['in the room', asInRoom], ['here', all.surface]] as const) console.log(`  through, ${name}: ${pokes(s, all.index, layers, rest, clips.filter((c) => c.drive === 'stride')).map((o) => `${o.what} ${(o.share * 100).toFixed(2)}%, at most ${o.most.toFixed(0)} cm² (${o.when})`).join('; ')}`);
    console.log(`  the cloak's bones keep it ${(worst.off / worst.frames * 1000).toFixed(1)} mm from the room's, and ${(worst.most * 1000).toFixed(0)} mm at most`);
    return { name: recipe.name, tall: tallOf(all.surface, rest), bones: rest, paints: usedPaints(surface, paints), surface, levels: light, clips, picture: writeWebp(laid.picture, 90) };
  },
};
export default recipe;

/** Strides in a second at this speed, as the room's animator has them. */
function strideRate(play: (plan: Plan, a: Avatar, dt: number, from: number, to: number, see: (t: number) => void) => void, a: Avatar, speed: number): number {
  let sum = 0, was = 0, steps = 0;
  play({ from: 0, at: (t) => ({ z: speed * t, speed }) }, a, 1 / 240, 0, 2, () => { if (steps++ > 240) sum += (a.anim.phase - was + 1) % 1; was = a.anim.phase; });
  return sum / (steps - 241) * 240;
}
/** Metres along one row of the cloak. */
function arc(at: Float32Array, columns: number, row: number): number {
  let sum = 0;
  for (let i = row * columns; i < (row + 1) * columns - 1; i++) sum += Math.hypot(at[i * 3 + 3]! - at[i * 3]!, at[i * 3 + 4]! - at[i * 3 + 1]!, at[i * 3 + 5]! - at[i * 3 + 2]!);
  return sum;
}
/** Which way each corner of a sheet faces. */
function normals(at: Float32Array, index: Uint32Array): HeroSurface['normal'] {
  const out = new Float32Array(at.length), P = (v: number): Vector3 => new Vector3().fromArray(at, v * 3);
  for (let t = 0; t < index.length; t += 3) { const [a, b, c] = [index[t]!, index[t + 1]!, index[t + 2]!], face = P(b).sub(P(a)).cross(P(c).sub(P(a))); for (const v of [a, b, c]) { out[v * 3]! += face.x; out[v * 3 + 1]! += face.y; out[v * 3 + 2]! += face.z; } }
  for (let i = 0; i < out.length; i += 3) new Vector3().fromArray(out, i).normalize().toArray(out, i);
  return out;
}
