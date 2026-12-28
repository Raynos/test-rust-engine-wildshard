// Ren Tao, the wandering sword master whom one plays in the game that this city comes from: woven hat, long red scarf, dark blue coat with a gold hem.
//
//   node packages/sdk/src/cli.ts hero zones/nine-dragon-v2/heroes/ren-tao.ts --room <that game's folder> --also <Sky Reach's folder, for the board>
//
// The game sews him from numbers when it starts (its src/hero), and puts a finished head on that body (src/faces/heads/ren-tao). Its own animator poses him
// here and its own cloth hangs on him, step by step. His sword stays in its scabbard. What its shaders paint is baked into one picture by ren-tao-paint.ts.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Bone, BufferGeometry, Group, Mesh, Object3D as Node, SkinnedMesh } from 'three';
import { Euler, Matrix4, Object3D, Quaternion, Vector3 } from 'three';
import { fromAfar } from '@engine2/sdk/hero-far';
import type { HeroLevel } from '@engine2/sdk/hero';
import type { Hero, HeroClip, HeroPaint, HeroRecipe, HeroSurface, Joint, Shot, Watched } from '@engine2/sdk/hero-kit';
import { beyond, blank, clipOf, joinSurfaces, lighter, loop, offBy, Recorder, soften, surfaceOf, tallOf, tidy, usedPaints, writeWebp } from '@engine2/sdk/hero-kit';
import { layFlat, mix, root, smooth, type Sort, type Spot } from '@engine2/sdk/hero-cloth';
import { BOARD_IMPORTS, boardBones, boardSurface, offPads, ride, type BoardRoom, type Riding } from '@engine2/sdk/hero-board';
import { attribute, eyeOf, finishOf, headFile, painters, SKIN, WOOL, type PaintRoom, type Place, type Three } from './ren-tao-paint.ts';

interface State { pos: { x: number; y: number; z: number }; facing: number; vel: { x: number; y: number; z: number }; grounded: boolean; mode: 'move'; sprinting?: boolean; travelling?: boolean; armed?: boolean }
interface Capsule { a: Vector3; b: Vector3; r: number }
interface Animator { phase: number; landV: number; S: { localQ: Quaternion[]; hipsPos: Vector3 }; feet: Record<'L' | 'R', { planted: boolean }>; update(dt: number, st: State): void }
interface Body {
  group: Group; bones: Bone[]; meshes: Mesh[]; anim: Animator; sword: Mesh; marks: { lidClose: number };
  rig: { names: string[]; id: Record<string, number>; restPos: Vector3[]; restQ: Quaternion[]; localQ: Quaternion[] };
  costume: { part: string; mesh: string; first: number; end: number }[];
  /** Its sheets of cloth, as the card gets them: rows of places from the feet, and below them as many of normals. */
  clothGPU: { data: Float32Array; cols: number; rows: number }; clothRows: number[]; sheets: { slot: number; patch: number }[]; sim: { caps: Capsule[]; patches: { spec: { name: string; cols: number; rows: number } }[] };
  update(dt: number, st: State): void;
}
interface Look { dirt: number; sun: number; rest: Record<string, number>; eyes: { iris: Three; ring: Three }; hat: { up: number; back: number; tilt: number } }
interface Room extends PaintRoom {
  create(params: object, seed: number, tier: string, o: object): Body; HIM: { params: object; seed: number; outfit: object }; Texture: new () => object;
  ClothSim: { STEP: number }; gait(speed: number, sprint: boolean): { hz: number; duty: number; stride: number }; BODY_TINT: number;
  hatGeometry(h: object, size: string): BufferGeometry; headShape(head: object, part: string, turn: boolean, slim?: boolean): BufferGeometry; LOOKS: Record<string, Look>;
}

const JOINTS: Record<string, Joint> = {
  hips: 'hips', spine: 'spine', chest: 'chest', neck: 'neck', head: 'head', armL: 'upper arm left', armR: 'upper arm right', foreL: 'forearm left', foreR: 'forearm right', handL: 'hand left', handR: 'hand right',
  thighL: 'thigh left', thighR: 'thigh right', shinL: 'shin left', shinR: 'shin right', footL: 'foot left', footR: 'foot right',
};
/** Bones that he goes without: the face has its own, and a card takes 72 of them. His last three fingers bend as one, and no finger at its tip. */
const WITHOUT = /^(jaw|eye|lid|ri|pi)|^(th|ix|mi)[LR]3$/;
const stands = (name: string): string => (/^(jaw|eye|lid)/.test(name) ? 'head' : name.replace(/^(ri|pi)(?=[LR]\d)/, 'mi').replace(/^((?:th|ix|mi)[LR])3$/, '$12'));
/** Where the bones of a sheet of cloth sit: across, and down from the seam, which hangs on a bone of the body. */
const SHEETS = { skirt: { across: [0.02, 0.155, 0.3, 0.43, 0.57, 0.7, 0.845, 0.98], down: [0.38, 0.7, 1], under: 'hips' }, scarf: { across: [0.5], down: [0.2, 0.4, 0.6, 0.8, 1], under: 'chest' } } as const;
const CLOTH = /^(skirt|scarf)\d/, SMALL_FACE = /^(lid|gaze)/;

const NAME = 'ren-tao', PICTURE = [1024, 1280] as const;
/** Places in the picture that aren't cut out of him: the locks of his hair, the plain hair below them, and white. */
const LOCKS = [0, 0, 336, 296] as const, UNDER = [340, 0, 40, 64] as const, WHITE = [384, 0, 16, 16] as const;
/** Pixels a metre; below zero, so many times what the rest gets. */
const FINE = { hands: 620, face: 1150, skull: 200, eye: 1700, hat: -1.7, under: -0.3, lining: -0.45, edge: -0.7 } as const;
/** Triangles, near by and from some 20 m on. */
const TRIANGLES = { worn: [8_600, 2_250], hands: [2_000, 380], face: [3_700, 760], eyes: [260, 50], hat: [1_500, 420], cloth: [7_600, 2_150], hair: [4_600, 1_500] } as const, BOARD_TRIANGLES = [6_000, 1_500];
const FAR = { body: [1_600, 320], board: [300, 80], paints: [22, 4] } as const;
/** Hair is nearly black, so the picture has it brighter, and its paints take that back. So many shades of it. */
const BRIGHT = 26, SHADES = 4, ROOT: Three = [0.0085, 0.0066, 0.0058], TIP: Three = [0.021, 0.0145, 0.011];

/** A stroll, half way to a run, a run and a sprint. */
const STRIDES = [['walk', 1.9], ['jog', 3.7], ['run', 5.6], ['sprint', 7.9]] as const;
/** How far the inside of the coat and of the hat lie behind the outside, in metres: on the lighter levels they would come through it. */
const BEHIND = { coat: 0.005, hat: 0.008 } as const;
const SAMPLES = 32, ROUNDS = 3, UP = 8.9, PULL = 26, DOWN = 12, AHEAD = 4, RIDES_AT = 8, GLIDE = 3.2, GLIDES_AT = 18, SINKS = 2;

/** What he does at one moment. `z` and `y`: where his feet are. */
interface Now { z: number; y?: number; speed?: number; up?: number; air?: boolean }
interface Plan { from: number; at(t: number): Now; sprints?: boolean; /** How hard he lands, at 0. */ lands?: number; /** A pose to hold in place of the animator's: how each bone is turned, and where the hips are. */ holds?(b: Body, t: number): void }

const recipe: HeroRecipe<Room> = {
  name: 'Ren Tao',
  imports: `
export { create } from './src/hero/hero';
export { HIM } from './src/hero/him';
export { ClothSim } from './src/hero/clothsim';
export { gait } from './src/hero/anim/animator';
export { BODY_TINT } from './src/hero/body';
export { detailTextures } from './src/hero/textures';
export { brocade } from './src/hero/brocade';
export { hatGeometry, HAT } from './src/faces/hat';
export { geometry as headShape } from './src/faces/file';
export { LOOKS } from './src/faces/person';
export { Texture } from 'three/webgpu';`,
  also: BOARD_IMPORTS,

  async make(room, folder, also): Promise<Hero> {
    const rides = also as BoardRoom, look = room.LOOKS[NAME]!, file = headFile(folder, NAME);
    const appear = (): Body => room.create(room.HIM.params, room.HIM.seed, 'hero', { outfit: room.HIM.outfit, face: new room.Texture() });
    const model = appear(), { rig } = model, mesh = (n: string): SkinnedMesh => { const m = model.meshes.find((o) => o.name === n); if (!m) throw new Error(`Ren Tao has no ${n}`); return m as SkinnedMesh; };

    // ---- the bones. He is bound as the game builds him, with his arms half raised, and rests with them down.
    const names = rig.names.filter((n) => !WITHOUT.test(n)), bound = (n: string): Matrix4 => new Matrix4().compose(rig.restPos[rig.id[n]!]!, rig.restQ[rig.id[n]!]!, new Vector3(1, 1, 1));
    const upOf = (b: Body, n: string): string => (b.bones[b.rig.id[n]!]!.parent as Bone).name;
    interface Seen { body: Body; watched: Watched[]; recorder: Recorder; follow(): void }
    const watch = (body: Body): Seen => {
      const watched: Watched[] = names.map((name) => ({ name, joint: JOINTS[name], at: body.bones[body.rig.id[name]!]!, under: name === 'hips' ? undefined : upOf(body, name) }));
      const { data, cols: wide } = body.clothGPU;
      const nodes = body.sheets.flatMap(({ slot, patch }) => {
        const { name, cols, rows } = body.sim.patches[patch]!.spec, { across, down, under } = SHEETS[name as keyof typeof SHEETS], first = body.clothRows[slot]!;
        const P = (out: Vector3, u: number, v: number): Vector3 => out.fromArray(data, ((first + Math.max(0, Math.min(rows - 1, v))) * wide + Math.max(0, Math.min(cols - 1, u))) * 4);
        const between = (out: Vector3, u: number, v: number): Vector3 => { const U = Math.floor(u), V = Math.floor(v), a = P(new Vector3(), U, V).lerp(P(new Vector3(), U + 1, V), u - U); return out.copy(a.lerp(P(new Vector3(), U, V + 1).lerp(P(new Vector3(), U + 1, V + 1), u - U), v - V)); };
        return down.flatMap((d) => across.map((a) => {
          const o = new Object3D(); o.matrixAutoUpdate = o.matrixWorldAutoUpdate = false;
          watched.push({ name: `${name}${watched.length}`, at: o as Node, under });
          return { o, between, u: a * (cols - 1), v: d * (rows - 1), last: rows - 1 };
        }));
      });
      const x = new Vector3(), y = new Vector3(), z = new Vector3(), p = new Vector3(), q = new Vector3();
      const follow = (): void => {
        body.group.updateMatrixWorld(true);
        for (const { o, between, u, v, last } of nodes) {
          between(x, u + 1, v).sub(between(q, u - 1, v)); between(y, u, Math.max(0, v - 1)).sub(between(q, u, Math.min(last, v + 1))).normalize();
          x.addScaledVector(y, -x.dot(y)).normalize(); z.crossVectors(x, y);
          o.matrixWorld.makeBasis(x, y, z).setPosition(between(p, u, v)).premultiply(body.group.matrixWorld);
        }
      };
      return { body, watched, recorder: new Recorder(body.group, watched), follow };
    };
    /** Arms down, everything else as he is built. */
    const straight = ({ rig: r, anim: { S } }: Body): void => {
      r.localQ.forEach((q, i) => S.localQ[i]!.copy(q)); S.hipsPos.copy(r.restPos[r.id.hips!]!);
      for (const [side, s] of [['L', 1], ['R', -1]] as const) { const arm = r.id[`arm${side}`]!, above = r.restQ[r.id[`clav${side}`]!]!; S.localQ[arm]!.copy(above).invert().multiply(new Quaternion().setFromEuler(new Euler(0, 0, -0.62 * s))).multiply(r.restQ[arm]!); }
    };
    /** Goes through a plan in small steps. The cloth has a clock of its own: here it beats with the steps. */
    const play = (plan: Plan, body: Body, dt: number, from: number, to: number, see: (t: number) => void): void => {
      if (plan.holds) body.anim.update = () => { plan.holds!(body, now); };
      room.ClothSim.STEP = dt;
      let now = from;
      for (let i = 0; from + i * dt <= to + dt * 0.01; i++) {
        const t = now = from + i * dt, { z, y = 0, speed = 0, up = 0, air = false } = plan.at(t);
        if (plan.lands && Math.abs(t) < dt / 2) body.anim.landV -= plan.lands;
        body.update(dt, { pos: { x: 0, y, z }, facing: 0, vel: { x: 0, y: up, z: speed }, grounded: !air, mode: 'move', sprinting: !!plan.sprints, travelling: true, armed: false });
        see(t);
      }
    };
    const settled = watch(model);
    play({ from: 0, at: () => ({ z: 0 }), holds: straight }, model, 1 / 60, 0, 3, () => undefined);
    settled.follow();
    const back = (n: string): Matrix4 => bound(n).multiply(settled.watched.find((w) => w.name === n)!.at.matrixWorld.clone().invert());
    const rest = settled.recorder.rest((b) => (CLOTH.test(b.name) ? back(b.under!).multiply(b.at.matrixWorld) : bound(b.name)).invert());
    const bone = (n: string): number => { const i = rest.findIndex((b) => b.name === n); if (i < 0) throw new Error(`Ren Tao has no bone ${n}`); return i; }, firstOf = (sheet: string): number => rest.findIndex((b) => b.name.startsWith(sheet) && CLOTH.test(b.name));

    // His head comes from its own file. Its eyes go where the body's are, and each eye and each lid gets a bone in the middle of the eye.
    const eyeAt = rig.restPos[rig.id.eyeL!]!.clone().add(rig.restPos[rig.id.eyeR!]!).multiplyScalar(0.5), mid = new Vector3(...file.eyes[0]).add(new Vector3(...file.eyes[1])).divideScalar(2000).setX(0), onto = eyeAt.sub(mid), headAt = rig.restPos[rig.id.head!]!, face = rest.length;
    for (const what of ['gaze', 'lid']) file.eyes.forEach((e, i) => { const c = new Vector3(...e).divideScalar(1000).add(onto); rest.push({ name: `${what}${'LR'[i]!}`, parent: bone('head'), move: c.clone().sub(headAt), turn: new Quaternion(), scale: new Vector3(1, 1, 1), inverse: new Matrix4().makeTranslation(-c.x, -c.y, -c.z) }); });
    const board = boardBones(rides, rest.length);
    rest.push(...board);
    const quiet: Shot = rest.map((b) => ({ move: b.move, turn: b.turn })), hangs = (i: number): boolean => CLOTH.test(rest[i]!.name);

    // ---- the surface: hands, then clothes with the sword, the sheets of cloth, the head, the eyes and the hat
    const corners: Place[] = [], kinds: number[] = [], sort: number[] = [], parts: { surface: HeroSurface; index: Uint32Array }[] = [];
    const [HANDS, WORN, CLOTHS, LINING, SCARF, SKINNED, EYES, HAT, INSIDE, EDGE, SKULL] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
    const part = (surface: HeroSurface, index: Uint32Array, places: Place[], what: (corner: number) => number, kind: (corner: number) => number = () => 0): void => { parts.push({ surface, index }); places.forEach((p, i) => { corners.push(p); kinds.push(kind(i)); }); for (let t = 0; t < index.length; t += 3) sort.push(what(index[t]!)); };
    const two = (g: BufferGeometry, n: string, v: number): [number, number] => { const a = attribute(g, n); return [a.getX(v), a.getY(v)]; }, xyz = (g: BufferGeometry, n: string, v: number): [number, number, number] => { const a = attribute(g, n); return [a.getX(v), a.getY(v), a.getZ(v)]; };
    const placeOf = (g: BufferGeometry, v: number, tone: Three = [1, 1, 1]): Place => { const c = attribute(g, 'color'), mat = Math.round(attribute(g, 'mat').getX(v)), own = xyz(g, 'color', v); return { at: xyz(g, 'position', v), colour: mat === SKIN ? [own[0] * tone[0], own[1] * tone[1], own[2] * tone[2]] : own, open: c.getW(v), mat, uv: two(g, 'uv', v), seam: g.hasAttribute('uv1') ? two(g, 'uv1', v) : [0, 0] }; };
    const tanned = ([0.03, 0.1, 0.26] as const).map((k) => 1 - look.sun * k), handTone = ([0, 1, 2] as const).map((k) => (file.skin[k] * tanned[k]!) / Math.max(1e-3, brightest(mesh('skin'), k))) as unknown as Three;
    const straw = model.costume.find((c) => c.part === 'hat' && c.mesh === 'gear')!, take = (m: SkinnedMesh, keep: (v: number) => boolean): ReturnType<typeof surfaceOf> => surfaceOf(m, { keep, bone: (n) => bone(stands(n)), paint: () => 0, finish: (v) => finishOf(Math.round(attribute(m.geometry, 'mat').getX(v))) });
    const hands = take(mesh('skin'), () => true), worn = take(mesh('gear'), (v) => v < straw.first || v >= straw.end);
    part(hands.surface, hands.index, hands.from.map((v) => placeOf(mesh('skin').geometry, v, handTone)), () => HANDS);
    part(worn.surface, worn.index, worn.from.map((v) => placeOf(mesh('gear').geometry, v)), () => WORN);
    { // The sword hangs from the hips by a socket of its own.
      const g = model.sword.geometry, n = attribute(g, 'position').count, s = blank(n), into = bound('hips').multiply(model.bones[rig.id.hips!]!.matrixWorld.clone().invert()).multiply(model.sword.matrixWorld);
      for (let v = 0; v < n; v++) put(s, v, new Vector3(...xyz(g, 'position', v)).applyMatrix4(into), new Vector3(...xyz(g, 'normal', v)).transformDirection(into), [[bone('hips'), 1]], finishOf(Math.round(attribute(g, 'mat').getX(v))));
      part(s, Uint32Array.from(g.index!.array), Array.from({ length: n }, (_, v) => placeOf(g, v)), () => WORN);
    }
    let coat: { surface: HeroSurface; corners: number[] } | undefined;
    { // The sheets, as they hang now. The game places their corners on the card; these are the same sums.
      const m = mesh('cloth'), g = m.geometry, n = attribute(g, 'position').count, s = blank(n), { data, cols, rows } = model.clothGPU, way = attribute(g, 'aCloth'), slope = attribute(g, 'aSlope'), panel = attribute(g, 'panel');
      const spot = (c: number, r: number): Vector3 => new Vector3().fromArray(data, (r * cols + c) * 4), four = (c: number, r: number, x: number, y: number): Vector3 => spot(c, r).lerp(spot(c + 1, r), x).lerp(spot(c, r + 1).lerp(spot(c + 1, r + 1), x), y);
      for (let v = 0; v < n; v++) {
        const cu = way.getX(v), rv = way.getY(v), C = Math.floor(cu), R = Math.floor(rv), x = cu - C, y = rv - R, normal = four(C, R + rows, x, y).normalize(), tu = spot(C + 1, R).sub(spot(C, R)).lerp(spot(C + 1, R + 1).sub(spot(C, R + 1)), y).normalize(), tv = spot(C, R + 1).sub(spot(C, R)).lerp(spot(C + 1, R + 1).sub(spot(C + 1, R)), x).normalize();
        const at = four(C, R, x, y).addScaledVector(normal, way.getZ(v)).addScaledVector(tv, way.getW(v)), out = normal.clone().addScaledVector(tu, -slope.getX(v)).addScaledVector(tv, -slope.getY(v)).normalize().multiplyScalar(Math.sign(slope.getZ(v)) || 1);
        if (slope.getZ(v) < 0) at.addScaledVector(out, BEHIND.coat);
        const { slot, patch } = model.sheets.find((q) => rv >= model.clothRows[q.slot]! && rv < model.clothRows[q.slot]! + model.sim.patches[q.patch]!.spec.rows)!, spec = model.sim.patches[patch]!.spec, sheet = SHEETS[spec.name as keyof typeof SHEETS], into = back(sheet.under), first = firstOf(spec.name), many = sheet.across.length;
        const [a, b, side] = between(sheet.across, cu / (spec.cols - 1)), [c, e, down] = between([0, ...sheet.down], (rv - model.clothRows[slot]!) / (spec.rows - 1)), at0 = (row: number, col: number): number => (row === 0 ? bone(sheet.under) : first + (row - 1) * many + col);
        put(s, v, at.applyMatrix4(into), out.transformDirection(into), [[at0(c, a), (1 - down) * (1 - side)], [at0(c, b), (1 - down) * side], [at0(e, a), down * (1 - side)], [at0(e, b), down * side]], finishOf(Math.round(attribute(g, 'mat').getX(v))));
      }
      coat = { surface: s, corners: Array.from({ length: n }, (_, v) => v).filter((v) => slope.getZ(v) >= 0 && Math.round(attribute(g, 'mat').getX(v)) !== WOOL) };
      part(s, Uint32Array.from(g.index!.array), Array.from({ length: n }, (_, v) => ({ ...placeOf(g, v), panel: [panel.getX(v), panel.getY(v)] as const, outer: slope.getZ(v) >= 0 ? 1 : 0 })), (v) => (Math.round(attribute(g, 'mat').getX(v)) === WOOL ? SCARF : slope.getZ(v) >= 0 ? CLOTHS : LINING));
    }
    const raw = readFileSync(join(folder, 'src/faces/heads', NAME, 'play.bin')), head = { file, data: { play: raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length) } }, skull = room.headShape(head, 'play', true, true), hair = room.headShape(head, 'hair play', false);
    /** The head's corners as its face rests, on neck and head, and on a lid as far as a blink moves them. */
    const faceOf = (g: BufferGeometry, neck: boolean, finish: Three): HeroSurface => {
      const n = attribute(g, 'position').count, s = blank(n), moves = g.morphAttributes.position!, turns = g.morphAttributes.normal, share = neck ? attribute(g, 'skinWeight') : undefined, lids = [0, 1].map((i) => lidOf(moves[file.moves.indexOf(i ? 'eyeBlinkRight' : 'eyeBlinkLeft')]!, g, new Vector3(...file.eyes[i as 0 | 1]).divideScalar(1000), i ? closed.R : closed.L));
      for (let v = 0; v < n; v++) {
        const at = new Vector3(...xyz(g, 'position', v)), out = new Vector3(...xyz(g, 'normal', v));
        for (const [move, by] of Object.entries(look.rest)) { const k = file.moves.indexOf(move); at.add(new Vector3(moves[k]!.getX(v), moves[k]!.getY(v), moves[k]!.getZ(v)).multiplyScalar(by)); if (turns) out.add(new Vector3(turns[k]!.getX(v), turns[k]!.getY(v), turns[k]!.getZ(v)).multiplyScalar(by)); }
        const lid = lids[0]![v]! >= lids[1]![v]! ? 0 : 1, w = lids[lid]![v]!, on = share ? share.getY(v) : 1;
        put(s, v, at.add(onto), out.normalize(), w > 0.01 ? [[bone('head'), 1 - w], [face + 2 + lid, w]] : [[bone('neck'), 1 - on], [bone('head'), on]], finish);
      }
      return s;
    };
    const closed = { L: blinkOf(skull, file.moves.indexOf('eyeBlinkLeft'), new Vector3(...file.eyes[0]).divideScalar(1000)), R: blinkOf(skull, file.moves.indexOf('eyeBlinkRight'), new Vector3(...file.eyes[1]).divideScalar(1000)) };
    const none: Place = { at: [0, 0, 0], colour: [1, 1, 1], open: 1, mat: SKIN, uv: [0, 0], seam: [0, 0] };
    part(faceOf(skull, true, [0, 0.5, 0]), Uint32Array.from(skull.index!.array), Array.from({ length: attribute(skull, 'position').count }, (_, v) => ({ ...none, at: xyz(skull, 'position', v), uv: two(skull, 'uv', v), open: attribute(skull, 'shade').getX(v) })), (v) => { const [, y, z] = xyz(skull, 'position', v); return z < -0.05 || y < -0.118 || y > 0.075 ? SKULL : SKINNED; });
    for (const side of [0, 1] as const) {
      const e = eyeOf(file, side, look.eyes.iris, look.eyes.ring), s = blank(e.place.length);
      e.place.forEach((p, v) => put(s, v, new Vector3(...p).add(onto), new Vector3(...e.normal[v]!), [[face + side, 1]], [0, 0.12, 0]));
      part(s, Uint32Array.from(e.index), e.colour.map((colour) => ({ ...none, colour })), () => EYES);
    }
    { // The hat as she cut it. It sits on the head and turns with it.
      const g = room.hatGeometry(room.HAT, 'play'), n = attribute(g, 'position').count, s = blank(n), sits = new Matrix4().makeRotationX(look.hat.tilt).setPosition(onto.x, onto.y + look.hat.up, onto.z + look.hat.back), kind = attribute(g, 'kind');
      for (let v = 0; v < n; v++) put(s, v, new Vector3(...xyz(g, 'position', v)).addScaledVector(new Vector3(...xyz(g, 'normal', v)), kind.getX(v) > 0.5 && kind.getX(v) < 1.5 ? BEHIND.hat : 0).applyMatrix4(sits), new Vector3(...xyz(g, 'normal', v)).transformDirection(sits), [[bone('head'), 1]], [0, 0.6, 0]);
      part(s, Uint32Array.from(g.index!.array), Array.from({ length: n }, (_, v) => ({ ...none, at: xyz(g, 'position', v) })), (v) => { const k = kind.getX(v); return k > 0.5 && k < 1.5 ? INSIDE : HAT; }, (v) => kind.getX(v));
    }

    // ---- the picture
    const all = { data: new Uint8Array(PICTURE[0] * PICTURE[1] * 4), width: PICTURE[0], height: PICTURE[1] }, paint = await painters(room, folder, NAME, look);
    const fill = ([x, y, w, h]: Spot, colour: (u: number, v: number) => readonly [number, number, number, number]): void => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const c = colour((i + 0.5) / w, (j + 0.5) / h); all.data.set([root(c[0]), root(c[1]), root(c[2]), Math.round(c[3] * 255)], ((y + j) * PICTURE[0] + x + i) * 4); } };
    const hue = (s: number, own: number): Three => { const t = smooth(0.1, 1, s) * 0.6 + own * 0.4; return [mix(ROOT[0], TIP[0], t), mix(ROOT[1], TIP[1], t), mix(ROOT[2], TIP[2], t)]; }, strand = (s: number, bright: number, deep: number): Three => { const k = BRIGHT * (bright * bright * 0.85 + 0.06) * (deep * 0.75 + 0.25), h = hue(s, 0.5); return [h[0] * k, h[1] * k, h[2] * k]; };
    // Thin hairs fade from the small copies of the picture, so they get a little more than they have.
    fill(LOCKS, (u, v) => { const [r, g, , a] = paint.locks.at(u, v, 1 / LOCKS[2]); return [...strand(v, r, g), Math.min(1, a * 1.7)]; });
    fill(UNDER, (u, v) => { const [r, g] = paint.locks.at((u * 0.9 + 0.05) / 8, v, 1 / 300); return [...strand(v, Math.max(0.3, r), Math.max(0.4, g)), 1]; });
    fill(WHITE, () => [1, 1, 1, 1]);
    const inside = ([x, y, w, h]: Spot, u: number, v: number): [number, number] => [(x + Math.max(1, Math.min(w - 1, u * w))) / PICTURE[0], (y + Math.max(1, Math.min(h - 1, v * h))) / PICTURE[1]];
    const strip = attribute(hair, 'strip'), locks = { surface: faceOf(hair, false, [0, 0.55, 0]), index: Uint32Array.from(hair.index!.array) };
    for (let v = 0; v < strip.count; v++) { const col = Math.floor(strip.getZ(v) * 7 + 0.5), s = strip.getX(v), t = strip.getY(v); locks.surface.uv.set(col > 6 ? inside(UNDER, s, t) : inside(LOCKS, (col + s * 0.94 + 0.03) / 8, t * 0.98 + 0.01), v * 2); locks.surface.paint[v] = 1 + Math.min(SHADES - 1, Math.floor(strip.getW(v) * SHADES)); }

    const sewn = joinSurfaces(parts), three = (t: number): [number, number, number] => [sewn.index[t * 3]!, sewn.index[t * 3 + 1]!, sewn.index[t * 3 + 2]!];
    const blend = (t: number, w: Three): Place => {
      const [a, b, c] = three(t).map((v) => corners[v]!) as [Place, Place, Place], m = (f: (p: Place) => number): number => f(a) * w[0] + f(b) * w[1] + f(c) * w[2];
      return { at: [m((p) => p.at[0]), m((p) => p.at[1]), m((p) => p.at[2])], colour: [m((p) => p.colour[0]), m((p) => p.colour[1]), m((p) => p.colour[2])], open: m((p) => p.open), mat: a.mat, uv: [m((p) => p.uv[0]), m((p) => p.uv[1])], seam: [m((p) => p.seam[0]), m((p) => p.seam[1])], ...(a.panel ? { panel: [m((p) => p.panel![0]), m((p) => p.panel![1])] as const, outer: a.outer } : {}) };
    };
    const skinned: Sort['paint'] = (t, w, wide) => paint.face(blend(t, w), wide), clothes: Sort['paint'] = (t, w, wide) => paint.worn(blend(t, w), wide), bamboo: Sort['paint'] = (t, w) => paint.hat(blend(t, w).at, kinds[three(t)[0]]!);
    const sorts: Sort[] = [];
    sorts[HANDS] = { fine: FINE.hands, paint: clothes }; sorts[EDGE] = { fine: FINE.edge, box: true, paint: clothes }; sorts[WORN] = sorts[CLOTHS] = sorts[SCARF] = { fine: -1, paint: clothes }; sorts[LINING] = { fine: FINE.lining, paint: clothes };
    sorts[SKINNED] = { fine: FINE.face, paint: skinned }; sorts[SKULL] = { fine: FINE.skull, paint: skinned }; sorts[EYES] = { fine: FINE.eye, box: true, paint: (t, w) => blend(t, w).colour }; sorts[HAT] = { fine: FINE.hat, box: true, paint: bamboo }; sorts[INSIDE] = { fine: FINE.under, box: true, paint: bamboo };
    // The edge of a sole is a line on the flat plan of its shoe. Such triangles get a place of their own, or they would show whatever lies beside that line.
    for (let t = 0; t < sort.length; t++) if (sort[t] === WORN) { const [a, b, c] = three(t).map((v) => corners[v]!.uv) as [Place['uv'], Place['uv'], Place['uv']], [p, q, o] = three(t).map((v) => new Vector3().fromArray(sewn.surface.position, v * 3)) as [Vector3, Vector3, Vector3]; if (Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) < 0.02 * q.sub(p).cross(o.sub(p)).length()) sort[t] = EDGE; }
    const laid = layFlat({ position: sewn.surface.position, index: sewn.index, flat: Float32Array.from(corners.flatMap((p) => [...p.uv])), sort, sorts }, all, [LOCKS, UNDER, WHITE]);
    console.log(`  ${laid.pieces} pieces, ${laid.fine.toFixed(0)} pixels a metre, ${laid.from.length} corners from ${corners.length}`);
    const painted = blank(laid.from.length);
    for (const [k, w] of [['position', 3], ['normal', 3], ['bones', 4], ['weights', 4], ['finish', 3], ['paint', 1]] as const) laid.from.forEach((v, i) => painted[k].set(sewn.surface[k].subarray(v * w, (v + 1) * w), i * w));
    painted.uv.set(laid.uv);
    const paints: HeroPaint[] = [{ name: 'worn', colour: [1, 1, 1] }, ...Array.from({ length: SHADES }, (_, i): HeroPaint => { const a = hue(0.5, (i + 0.5) / SHADES), b = hue(0.5, 0.5); return { name: `hair ${i}`, colour: [a[0] / b[0] / BRIGHT, a[1] / b[1] / BRIGHT, a[2] / b[2] / BRIGHT], cut: true }; })];

    // ---- lighter
    const white = [(WHITE[0] + WHITE[2] / 2) / PICTURE[0], (WHITE[1] + WHITE[3] / 2) / PICTURE[1]] as const, plank = boardSurface(rides, rest.length - board.length, paints.length, white), whole = joinSurfaces([{ surface: painted, index: laid.index }, locks, plank]), toHair = painted.paint.length, toBoard = toHair + locks.surface.paint.length;
    const pick = (...which: number[]): Uint32Array => laid.index.filter((_, i) => which.includes(sort[Math.floor(i / 3)]!)), groups = { worn: pick(WORN, EDGE), hands: pick(HANDS), face: pick(SKINNED, SKULL), eyes: pick(EYES), hat: pick(HAT, INSIDE), cloth: pick(CLOTHS, LINING, SCARF), hair: locks.index.map((v) => v + toHair) }, levels: HeroLevel[] = [];
    for (const i of [0, 1]) {
      const less = await Promise.all(Object.entries(groups).map(([k, index]) => lighter(whole.surface, index, rest, TRIANGLES[k as keyof typeof TRIANGLES][i]!)));
      console.log(`  level ${i}: ${Object.keys(groups).map((k, n) => `${k} ${less[n]!.index.length / 3} of ${Object.values(groups)[n]!.length / 3}`).join(', ')}`);
      levels.push({ index: Uint32Array.from(less.flatMap((l) => [...l.index])), error: Math.max(...less.map((l) => l.error)) });
    }
    const colourOf = (v: number): HeroPaint => plank.paints[plank.surface.paint[v]! - paints.length]!, hues = { ...plank.surface, uv: Float32Array.from({ length: plank.surface.uv.length }, (_, i) => Math.sqrt(colourOf(i >> 1).colour[i & 1]!)) };
    const split = (cut: boolean): Uint32Array => plank.index.filter((_, i) => !!colourOf(plank.index[i - (i % 3)]!).cut === cut), fins = split(true);
    for (const most of BOARD_TRIANGLES) { const l = await lighter(hues, split(false), rest, most - fins.length / 3); levels.push({ index: Uint32Array.from([...l.index, ...fins], (v) => v + toBoard), error: l.error, board: true }); }
    paints.push(...plank.paints);
    // From afar one closed skin goes round him as he is bound, for there his arms are away from the coat. It takes the colours of what lies outside.
    const colours = { picture: all, paints, white }, outer = Uint32Array.from([...groups.worn, ...groups.hands, ...groups.face, ...pick(HAT), ...pick(CLOTHS, SCARF), ...groups.hair]);
    const him = await fromAfar(whole.surface, outer, rest, FAR.body, colours, paints.length, FAR.paints[0]), its = await fromAfar(whole.surface, levels.find((l) => l.board)!.index, rest, FAR.board, colours, paints.length + him.paints.length, FAR.paints[1]);
    const more = [...him.levels, ...its.levels], every = joinSurfaces([{ surface: whole.surface, index: new Uint32Array() }, ...more]);
    let after = whole.surface.paint.length;
    const far = more.map((l, i): HeroLevel => { const index = l.index.map((v) => v + after); after += l.surface.paint.length; return { index, error: l.error, ...(i >= him.levels.length ? { board: true } : {}) }; });
    paints.push(...him.paints, ...its.paints);
    const { surface, levels: light } = tidy(every.surface, [...levels.filter((l) => !l.board), ...far.filter((l) => !l.board), ...levels.filter((l) => l.board), ...far.filter((l) => l.board)]);

    // ---- the movements
    let worst = 0;
    /** Shots at `count` moments, `gap` seconds apart, the first at `t0`. */
    const film = (plan: Plan, t0: number, gap: number, count: number, ready?: (b: Body) => void): Shot[] => {
      const { body, recorder, follow } = watch(appear()), shots: Shot[] = [], steps = Math.max(1, Math.round(gap * 60)), lead = Math.ceil((t0 - plan.from) / gap);
      let i = 0;
      ready?.(body);
      play(plan, body, gap / steps, t0 - lead * gap, t0 + (count - 1) * gap, () => {
        if (i >= lead * steps && (i - lead * steps) % steps === 0) {
          follow();
          const own = (n: string): Quaternion => body.bones[body.rig.id[n]!]!.quaternion, shut = (n: string): number => Math.min(1, 2 * Math.acos(Math.min(1, Math.abs(own(n).w))) / body.marks.lidClose);
          const taken = [...recorder.take(), ...rest.slice(face).map((b, k) => ({ move: b.move, turn: k < 2 ? own(`eye${'LR'[k]!}`).clone() : k < 4 ? about(shut(`lid${'LR'[k - 2]!}`) * closed[k === 2 ? 'L' : 'R']) : b.turn }))];
          under(coat!, rest, taken, body, bone('hips'), hangs); shots.push(taken);
          if (!plan.holds && shots.length % 40 === 1) worst = Math.max(worst, offBy(body.meshes.find((m) => m.name === 'gear') as SkinnedMesh, body.group, worn, rest, shots.at(-1)!));
        }
        i++;
      });
      if (shots.length !== count) throw new Error(`${shots.length} shots in place of ${count}`);
      return shots;
    };
    const clips: HeroClip[] = [], add = (shape: Parameters<typeof clipOf>[0], shots: readonly Shot[]): void => { clips.push(clipOf(shape, shots, rest)); };
    /** A blink in a short loop would be a tic, so only the idle clip has a face that moves. */
    const calm = (shots: readonly Shot[]): Shot[] => shots.map((s) => s.map((b, i) => (SMALL_FACE.test(rest[i]!.name) ? quiet[i]! : b)));

    const long = 10, count = 160, over = 28, idles = film({ from: 0, at: () => ({ z: 0 }) }, 6, long / count, over + count);
    add({ name: 'idle', drive: 'time', seconds: long, speed: 0, from: 0 }, loop(idles.slice(over), idles.slice(0, over)));

    for (const [name, speed] of STRIDES) {
      const sprints = name === 'sprint', { hz, duty, stride } = room.gait(speed, sprints), gap = 1 / hz / SAMPLES, runs: Plan = { from: -8 / hz, sprints, at: (t) => ({ z: speed * t, speed }) };
      // Warmed up, he begins a stride as the first shot is due: he starts by himself, so it is measured first how far he is then.
      let late = 0;
      { const b = appear(), steps = Math.max(1, Math.round(gap * 60)); play(runs, b, gap / steps, runs.from, 0, () => { late = b.anim.phase; }); }
      const shots = calm(film(runs, (1 - late) / hz, gap, 24 + SAMPLES * ROUNDS)), begin = (24 % SAMPLES) / SAMPLES;
      const even = soften(loop(shots.slice(24), shots.slice(0, 24), hangs), hangs, 1, true), turned = Math.round((1 - begin) * SAMPLES), first = [...even.slice(turned), ...even.slice(0, turned)];
      add({ name, drive: 'stride', seconds: ROUNDS / hz, speed, from: 0, strides: ROUNDS, stride, feet: [0, 0.5, duty, (duty + 0.5) % 1] }, first.map((s, i) => s.map((b, k) => (hangs(k) ? b : first[i % SAMPLES]![k]!))));
    }

    // Off one foot at a slow run, up until he rises no more, and down.
    const ups = 24, rise = UP / PULL, lead = 16, falls = 48, dt = DOWN / PULL / lead, top = (UP * UP) / 2 / PULL;
    const leaps: Plan = { from: -4, at: (t) => { const s = t - rise, late = s - DOWN / PULL, up = t > 1e-6; return { z: AHEAD * t, speed: AHEAD, air: up, up: up ? (s < 0 ? -PULL * s : -Math.min(DOWN, PULL * s)) : 0, y: up ? (late < 0 ? top - (PULL * s * s) / 2 : top - (DOWN * DOWN) / 2 / PULL - DOWN * late) : 0 }; } };
    const jump = calm(film(leaps, 0, rise / ups, ups + 1)), fall = calm(film(leaps, rise, dt, lead + falls)), both = soften([...jump, ...fall], hangs, 1, false), down = both.slice(jump.length);
    add({ name: 'jump', drive: 'rise', seconds: rise, speed: UP }, both.slice(0, jump.length));
    add({ name: 'fall', drive: 'fall', seconds: dt * (lead + falls), speed: DOWN, from: lead }, [...down.slice(0, lead), ...loop(down.slice(lead), down.slice(lead - 12, lead))]);

    // Landing goes on top of whatever else the body does: how the knees give, next to somebody who only stands.
    const beats = 24, lasts = 0.6, waits: Plan = { from: -3, at: () => ({ z: 0 }) }, lands = calm(film({ ...waits, lands: 2.6 }, 0, lasts / beats, beats + 1)), plain = calm(film(waits, 0, lasts / beats, beats + 1));
    add({ name: 'land', drive: 'time', seconds: lasts, speed: 0, added: true }, beyond(lands.map((s, k) => s.map((b, i) => (hangs(i) ? plain[k]![i]! : b))), plain));

    // On the board: Sky Reach's stance on his bones, and his own cloth in the wind of the ride.
    const stance = (how: Riding): Shot => { const s = ride(rides, rest, how, quiet), off = offPads(rides, rest, s); if (off > 0.002) throw new Error(`On the board a foot is ${(off * 1000).toFixed(0)} mm off its pad`); return s; };
    const at = names.map((n) => [n, bone(n)] as const);
    const flies = (how: Riding, shots: number, gap: number): Shot[] => {
      const pose = stance(how);
      return film({ from: -3, at: (t) => ({ z: RIDES_AT * t, speed: RIDES_AT }), holds: ({ rig: r, anim: { S } }) => { r.localQ.forEach((q, i) => S.localQ[i]!.copy(q)); for (const [n, i] of at) S.localQ[r.id[n]!]!.copy(pose[i]!.turn); S.hipsPos.copy(pose[bone('hips')]!.move); } }, 0, gap, shots).map((s) => pose.map((b, i) => (hangs(i) ? s[i]! : b)));
    };
    const RIDE = 3.2, straightOn = flies({}, 24 + 96, RIDE / 96), rideOn = soften(loop(straightOn.slice(24), straightOn.slice(0, 24), hangs), hangs, 1, true), middle = middleOf(rideOn);
    add({ name: 'ride', drive: 'time', seconds: RIDE, speed: 0, from: 0 }, rideOn);
    for (const [name, how] of [['ride left', { bank: -1 }], ['ride right', { bank: 1 }], ['ride fast', { speed: 1 }], ['ride low', { low: 1 }]] as const) add({ name, drive: 'time', seconds: 1, speed: 0, added: true }, beyond([middleOf(flies(how, 48, RIDE / 96))], [middle]));
    // The glide that all heroes share knows nothing of a coat, and his legs went through its back. So he has one of his own, stretched out on the air like that one.
    // He lies down on it slowly, or the coat would begin on the wrong side of his legs.
    const lies = (t: number): Shot => gliding(rest, (t / GLIDE) * Math.PI * 2, smooth(-4 * GLIDE, -3 * GLIDE, t)), beatsOf = 64, soars = film({ from: -4 * GLIDE, at: (t) => ({ z: GLIDES_AT * t, y: -SINKS * t, speed: GLIDES_AT, up: -SINKS, air: true }), holds: ({ rig: r, anim: { S } }, t) => { const pose = lies(t); r.localQ.forEach((q, i) => S.localQ[i]!.copy(q)); for (const [n, i] of at) S.localQ[r.id[n]!]!.copy(pose[i]!.turn); S.hipsPos.copy(pose[bone('hips')]!.move); } }, 0, GLIDE / beatsOf, 16 + beatsOf).map((s, k) => lies(((k - 16) / beatsOf) * GLIDE).map((b, i) => (hangs(i) ? s[i]! : b)));
    add({ name: 'glide', drive: 'time', seconds: GLIDE, speed: 0, from: 0 }, soften(loop(soars.slice(16), soars.slice(0, 16), hangs), hangs, 1, true));
    holdBack(clips, hangs);

    console.log(`  the recorded clothes are ${(worst * 1000).toFixed(1)} mm from the game's at most; ${names.length} bones are the game's, ${rest.filter((b) => CLOTH.test(b.name)).length} are in the cloth`);
    if (worst > 0.004) throw new Error('That is too far');
    return { name: recipe.name, tall: tallOf(whole.surface, rest), bones: rest, paints: usedPaints(surface, paints), surface, levels: light, clips, picture: writeWebp(all, 84) };
  },
};
export default recipe;

const about = (angle: number): Quaternion => new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), angle);
function put(s: HeroSurface, v: number, at: Vector3, normal: Vector3, bones: readonly (readonly [number, number])[], finish: Three): void {
  s.position.set(at.toArray(), v * 3); s.normal.set(normal.toArray(), v * 3); s.finish.set(finish, v * 3);
  bones.forEach(([b, w], k) => { if (w > 0) { s.bones[v * 4 + k] = b; s.weights[v * 4 + k] = w; } });
}
/** Between which two of a list `x` lies, and how far on. */
function between(list: readonly number[], x: number): [number, number, number] {
  const b = list.findIndex((y) => y >= x), hi = b < 0 ? list.length - 1 : b, lo = Math.max(0, b < 0 ? hi : hi - 1);
  return [lo, hi, hi === lo ? 0 : (x - list[lo]!) / (list[hi]! - list[lo]!)];
}
/** The lightest that a mesh's skin is, in one of its three colours: what is shaded in it stays so. */
function brightest(m: SkinnedMesh, k: number): number {
  const c = attribute(m.geometry, 'color');
  let most = 0;
  for (let v = 0; v < c.count; v++) most = Math.max(most, c.getComponent(v, k));
  return most;
}

/** The angle that an upper lid goes down by, as seen from the middle of the eye, when the eye is quite shut. */
function blinkOf(g: BufferGeometry, move: number, eye: Vector3): number {
  const m = g.morphAttributes.position![move]!, p = attribute(g, 'position');
  let most = 0;
  for (let v = 0; v < p.count; v++) { const y = p.getY(v) - eye.y, z = p.getZ(v) - eye.z, a = Math.atan2(y, z) - Math.atan2(y + m.getY(v), z + m.getZ(v)); if (z > 0.004 && a > most) most = a; }
  return most;
}
/** How much of that turn each corner takes part in. */
function lidOf(m: { getX(v: number): number; getY(v: number): number; getZ(v: number): number }, g: BufferGeometry, eye: Vector3, angle: number): Float32Array {
  const p = attribute(g, 'position'), out = new Float32Array(p.count), turn = about(angle);
  for (let v = 0; v < p.count; v++) {
    const goes = new Vector3(m.getX(v), m.getY(v), m.getZ(v));
    if (goes.lengthSq() < 1e-10) continue;
    const at = new Vector3(p.getX(v), p.getY(v), p.getZ(v)).sub(eye), all = at.clone().applyQuaternion(turn).sub(at);
    out[v] = Math.max(0, Math.min(1, goes.dot(all) / Math.max(1e-10, all.lengthSq())));
  }
  return out;
}

/** Two clips may hold a bone of the cloth half a turn apart. Whoever goes from one to the other would then flip it over in one
 *  picture. So none turns further than this from the middle of all it does. */
const FURTHEST = (40 * Math.PI) / 180;
function holdBack(clips: readonly HeroClip[], which: (bone: number) => boolean): void {
  const turns = clips.filter((c) => !c.added).flatMap((c) => c.tracks.flatMap((t) => (t.turn && which(t.bone) ? [{ bone: t.bone, turn: t.turn }] : [])));
  for (const bone of new Set(turns.map((t) => t.bone))) {
    const own = turns.filter((t) => t.bone === bone), all = own.flatMap(({ turn }) => Array.from({ length: turn.length / 4 }, (_, i) => ({ move: new Vector3(), turn: new Quaternion().fromArray(turn, i * 4) })));
    const middle = middleOf(all.map((s) => [s]))[0]!.turn;
    for (const { turn } of own) for (let i = 0; i < turn.length; i += 4) {
      const q = new Quaternion().fromArray(turn, i), far = middle.angleTo(q);
      if (far > FURTHEST) q.copy(middle.clone().slerp(q, FURTHEST / far));
      if (i && q.dot(new Quaternion().fromArray(turn, i - 4)) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      q.toArray(turn, i);
    }
  }
}
/** The pose in the middle of all of them. */
function middleOf(shots: readonly Shot[]): Shot {
  return shots[0]!.map((first, i) => {
    const move = new Vector3(), sum = [0, 0, 0, 0];
    for (const s of shots) { const { move: m, turn: q } = s[i]!, side = q.dot(first.turn) < 0 ? -1 : 1; move.add(m); q.toArray().forEach((v, k) => { sum[k]! += v * side; }); }
    return { move: move.divideScalar(shots.length), turn: new Quaternion().fromArray(sum).normalize() };
  });
}

/** How far out it is looked for, in which steps, and how far a bone may go; and how much thicker a boot is than its capsule. In metres. The first four of the game's capsules are the legs. */
const REACH = 0.11, STEP = 0.01, MOST = 0.085, LEGS = 4, BOOT = 0.016;
/** The game has a bone for every point of its cloth and holds each one outside the legs. Here a few bones carry the coat, and a heel that comes up behind would
 *  come through between them. So its bones go outwards a little. */
function under(coat: { surface: HeroSurface; corners: readonly number[] }, rest: Hero['bones'], shot: Shot, body: Body, hips: number, hangs: (bone: number) => boolean): void {
  const into = body.group.matrixWorld.clone().invert(), caps = body.sim.caps.slice(0, LEGS).map(({ a, b, r }) => ({ a: a.clone().applyMatrix4(into), b: b.clone().applyMatrix4(into), r: r + BOOT })), { position, normal, bones, weights } = coat.surface;
  const at = new Matrix4().compose(shot[hips]!.move, shot[hips]!.turn, new Vector3(1, 1, 1)), turned = shot[hips]!.turn.clone().invert(), p = new Vector3(), q = new Vector3(), n = new Vector3(), ray = new Vector3(), ab = new Vector3(), one = new Matrix4();
  const inside = (x: Vector3): boolean => caps.some(({ a, b, r }) => { ab.copy(b).sub(a); const k = Math.max(0, Math.min(1, q.copy(x).sub(a).dot(ab) / ab.lengthSq())); return q.addScaledVector(ab, -k).lengthSq() < r * r; });
  const gone = new Map<number, Vector3>();
  for (let round = 0; round < 4; round++) {
    const skin = new Map<number, Matrix4>(), of = (b: number): Matrix4 => { let m = skin.get(b); if (!m) { m = new Matrix4().compose(shot[b]!.move, shot[b]!.turn, new Vector3(1, 1, 1)); if (b !== hips) m.premultiply(at); skin.set(b, m.multiply(rest[b]!.inverse)); } return m; }, out = new Map<number, Vector3>();
    for (const v of coat.corners) {
      p.set(0, 0, 0); n.set(0, 0, 0);
      for (let k = 0; k < 4; k++) { const w = weights[v * 4 + k]!; if (!w) continue; one.copy(of(bones[v * 4 + k]!)); p.addScaledVector(q.fromArray(position, v * 3).applyMatrix4(one), w); n.addScaledVector(q.fromArray(normal, v * 3).transformDirection(one), w); }
      n.normalize();
      let far = 0;
      for (let t = 0; t <= REACH; t += STEP) if (inside(ray.copy(p).addScaledVector(n, t))) far = t + STEP;
      if (far) for (let k = 0; k < 4; k++) { const b = bones[v * 4 + k]!, w = weights[v * 4 + k]!; if (!hangs(b)) continue; const had = out.get(b), push = n.clone().multiplyScalar(far * w); if (!had || had.lengthSq() < push.lengthSq()) out.set(b, push); }
    }
    if (!out.size) return;
    for (const [b, push] of out) { const all = (gone.get(b) ?? new Vector3()).clone().add(push).clampLength(0, MOST); shot[b]!.move.add(all.clone().sub(gone.get(b) ?? new Vector3()).applyQuaternion(turned)); gone.set(b, all); }
  }
}

/** Which way his limbs point as he glides: to his left, up and ahead. The right side is the same, mirrored. */
const POINTS: readonly (readonly [Joint, Joint, Three])[] = [
  ['upper arm left', 'forearm left', [0.97, 0.12, -0.1]], ['forearm left', 'hand left', [0.92, -0.12, 0.3]], ['thigh left', 'shin left', [0.15, -0.36, -0.92]], ['shin left', 'foot left', [0.09, -0.02, -1]],
];
/** Stretched out on the air, at a moment of a slow sway. `out`: 0 he stands, 1 he lies. */
function gliding(rest: Hero['bones'], sway: number, out: number): Shot {
  const about = (angle: number): Quaternion => new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), angle), still: { at: Vector3; turn: Quaternion }[] = [], gone: Quaternion[] = [], breath = Math.sin(sway), late = Math.sin(sway - 0.9);
  for (const b of rest) { const up = still[b.parent]; still.push(up ? { at: b.move.clone().applyQuaternion(up.turn).add(up.at), turn: up.turn.clone().multiply(b.turn) } : { at: b.move.clone(), turn: b.turn.clone() }); }
  /** How far the trunk has turned forward since it stood. */
  const leans: Partial<Record<Joint, number>> = { hips: 1.27, spine: 1.17, chest: 1.05 + 0.015 * breath, neck: 0.8, head: 0.55 + 0.02 * late };
  return rest.map((b, i) => {
    const own = leans[b.joint!], up = gone[b.parent] ?? new Quaternion();
    gone[i] = own === undefined ? up.clone() : about(own * out);
    for (const [from, to, [x, y, z]] of POINTS) for (const side of [1, -1]) if (b.joint === (side > 0 ? from : from.replace('left', 'right'))) {
      const next = rest.findIndex((o) => o.joint === (side > 0 ? to : to.replace('left', 'right'))), was = still[next]!.at.clone().sub(still[i]!.at).normalize().applyQuaternion(up), arm = x > 0.5;
      gone[i] = new Quaternion().setFromUnitVectors(was, new Vector3(x * side, y + (arm ? 0.05 * breath : 0.02 * late * side), z).normalize()).multiply(up);
      gone[i] = up.clone().slerp(gone[i]!, out);
    }
    // His toes point back.
    if (b.joint === 'foot left' || b.joint === 'foot right') gone[i] = about(0.6 * out).multiply(up);
    const turn = gone[i]!.clone().multiply(still[i]!.turn), over = b.parent < 0 ? new Quaternion() : gone[b.parent]!.clone().multiply(still[b.parent]!.turn);
    return { move: b.move.clone(), turn: over.invert().multiply(turn) };
  });
}
