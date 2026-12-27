// The lamplighter of Mossgate: that game's own body, which it builds in code, moved by its own `poseHuman`.
//
//   node packages/sdk/src/cli.ts hero zones/mossgate/heroes/lamplighter.ts --room <that game's folder> --also <Sky Reach's folder, for the board>
import type { Bone, Group, ShaderMaterial, SkinnedMesh } from 'three';
import { Color, Matrix4, Object3D, Quaternion, Vector3 } from 'three';
import { poseHero, skin, type HeroLevel } from '@engine2/sdk/hero';
import type { Hero, HeroBone, HeroClip, HeroPaint, HeroRecipe, HeroSurface, Joint, Shot } from '@engine2/sdk/hero-kit';
import { fromAfar } from '@engine2/sdk/hero-far';
import { beyond, blank, clipOf, joinSurfaces, lighter, loop, offBy, tallOf, tidy, usedPaints, writeWebp } from '@engine2/sdk/hero-kit';
import { HEADROOM, paint, type Brush } from './lamplighter-paint.ts';
import { bounce, jointOf, places, reach, Sole, step, Tailor, type Flap, type Gait, type Limb, type Side, type Step } from '@engine2/sdk/hero-walk';
import { BOARD_IMPORTS, boardBones, boardSurface, offPads, ride, type BoardRoom, type Riding } from '@engine2/sdk/hero-board';

interface Anim { time: number; phase: number; speed: number; air: number; vy: number; landed: number; [more: string]: unknown }
interface Rig { root: Group; bones: Bone[]; mesh: SkinnedMesh; mat: ShaderMaterial; apply(dt: number, rate: number): void; snap(): void }
interface Room extends Pick<Brush, 'vnoise'> {
  buildHuman(look: object): Rig;
  poseHuman(rig: Rig, a: Anim): number;
  newAnim(seed: number): Anim;
  HERO_LOOK: object;
}

const JOINTS: Record<string, Joint> = {
  hips: 'hips', spine: 'spine', chest: 'chest', head: 'head', armL: 'upper arm left', armR: 'upper arm right', foreL: 'forearm left', foreR: 'forearm right',
  handL: 'hand left', handR: 'hand right', legL: 'thigh left', legR: 'thigh right', shinL: 'shin left', shinR: 'shin right', footL: 'foot left', footR: 'foot right',
};
/** The game's bones for a weapon in each hand. Here the hands are empty. */
const UNUSED = /^weap/;
/** Bones that the game doesn't have: name, what they hang on, and where they are at rest. */
const MORE: readonly [string, string, number, number, number][] = [
  ['chest', 'spine', 0, 0.86, 0],
  ['handL', 'foreL', 0.25, 0.605, 0.012], ['handR', 'foreR', -0.25, 0.605, 0.012],
  ['footL', 'shinL', 0.105, 0.12, 0.02], ['footR', 'shinR', -0.105, 0.12, 0.02],
  // The skirt of the tunic, and the short cloak on the shoulders, each in four parts.
  ['skirt FL', 'hips', 0.1, 0.68, 0], ['skirt FR', 'hips', -0.1, 0.68, 0], ['skirt BL', 'hips', 0.1, 0.68, 0], ['skirt BR', 'hips', -0.1, 0.68, 0],
  ['cloak FL', 'chest', 0.15, 1.04, 0], ['cloak FR', 'chest', -0.15, 1.04, 0], ['cloak BL', 'chest', 0.15, 1.04, 0], ['cloak BR', 'chest', -0.15, 1.04, 0],
];

/** The skin's paints. Cloth that one can look under has two sides. */
const SKIN = 0, CLOTH = 1, LAMP = 2, INK = 3, OWN = 4;
const PICTURE = 1024, WHITE = 24;
/** Body and outline, near and from 20 m on. */
const TRIANGLES = [[15_000, 8_000], [6_000, 2_000]] as const, BOARD_TRIANGLES = [6_000, 2_000] as const;
/** The outline's width there: the game's own grows with the distance (`outlineMaterial` in its render/toon.ts). */
const LINE = [0.0062, 0.013, 0.02] as const, INKED = 0x2b2118;
/** For a crowd, as Rook has it. The first of the two still has an outline, of so many triangles. */
const FAR = { body: [1_100, 320], line: 500, board: [300, 80], paints: [24, 4] } as const;

const GAITS: readonly Gait[] = [
  { name: 'walk', speed: 1.5, stride: 1.08, down: 0.56, lift: 0.055, sink: 0.042, bob: 0.008, apart: 0.09, heel: 0.2, toes: 0.75, kick: 0.7, ahead: -0.075 },
  { name: 'jog', speed: 3.4, stride: 1.95, down: 0.32, lift: 0.13, sink: 0.058, bob: -0.015, apart: 0.08, heel: 0.12, toes: 0.9, kick: 1.05, ahead: -0.095 },
  { name: 'run', speed: 5.7, stride: 2.9, down: 0.22, lift: 0.2, sink: 0.064, bob: -0.02, apart: 0.07, heel: 0.08, toes: 1, kick: 1.35, ahead: -0.1 },
  { name: 'sprint', speed: 7.9, stride: 3.55, down: 0.175, lift: 0.235, sink: 0.07, bob: -0.022, apart: 0.065, heel: 0.06, toes: 1.05, kick: 1.5, ahead: -0.115 },
];
const SAMPLES = 32, ROUNDS = 4;
const smooth = (a: number, b: number, v: number): number => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const tipped = (angle: number): Quaternion => new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), angle);

const recipe: HeroRecipe<Room> = {
  name: 'Lamplighter',
  imports: `
export { buildHuman, poseHuman, newAnim, HERO_LOOK } from './src/art/human';
export { vnoise } from './src/core/math';`,

  also: BOARD_IMPORTS,

  async make(room, _folder, also): Promise<Hero> {
    const rides = also as BoardRoom, rig = room.buildHuman(room.HERO_LOOK), a = room.newAnim(0), g = rig.mesh.geometry;
    const parts = sortParts(rig), get = (name: string) => g.getAttribute(name), position = get('position'), normal = get('normal'), colour = get('color'), swell = get('aSmooth'), si = get('skinIndex'), sw = get('skinWeight'), count = position.count;
    // The balls of the shoulders look out of the cloak at places. They go a little further in.
    for (let v = 0; v < count; v++) if (parts[v]!.shoulder && position.getY(v) > 0.9) { const to = new Vector3(Math.sign(position.getX(v)) * 0.185, 0.9, 0); position.setXYZ(v, ...new Vector3().fromBufferAttribute(position, v).sub(to).multiplyScalar(0.62).add(to).toArray()); }
    // The soles are a little above the ground in the game. Here they stand on it.
    let under = Infinity;
    for (let v = 0; v < count; v++) under = Math.min(under, position.getY(v));

    // ---- the bones: none is turned at rest
    rig.root.updateMatrixWorld(true);
    const spots = new Map<string, { under?: string; at: Vector3 }>();
    for (const b of rig.bones) if (!UNUSED.test(b.name)) { const up = (b.parent as Bone).name; spots.set(b.name, { under: b.name === 'hips' ? undefined : up === 'spine' ? 'chest' : up, at: new Vector3().setFromMatrixPosition(b.matrixWorld) }); }
    for (const [name, up, x, y, z] of MORE) spots.set(name, { under: up, at: new Vector3(x, y, z) });
    const names: string[] = [], put = (name: string): void => { if (names.includes(name)) return; const up = spots.get(name)!.under; if (up) put(up); names.push(name); };
    for (const name of spots.keys()) put(name);
    for (const s of spots.values()) s.at.y -= under;
    const rest = names.map((name): HeroBone => {
      const { under: up, at } = spots.get(name)!;
      return { name, joint: JOINTS[name], parent: up ? names.indexOf(up) : -1, move: up ? at.clone().sub(spots.get(up)!.at) : at.clone(), turn: new Quaternion(), scale: new Vector3(1, 1, 1), inverse: new Matrix4().makeTranslation(-at.x, -at.y, -at.z) };
    });
    const bone = (name: string): number => { const i = names.indexOf(name); if (i < 0) throw new Error(`There is no bone ${name}`); return i; }, own = rest.length;
    rest.push(...boardBones(rides, own));

    // ---- what hangs on what
    const hung = Array.from({ length: count }, (_, v): Map<number, number> => {
      const out = new Map<number, number>(), x = position.getX(v), y = position.getY(v), z = position.getZ(v), add = (name: string, w: number): void => { if (w > 1e-3) out.set(bone(name), (out.get(bone(name)) ?? 0) + w); };
      /** Shares a weight out over the four parts of a skirt. */
      const share = (cloth: string, w: number): void => { const left = smooth(-0.1, 0.1, x), front = smooth(-0.07, 0.07, z); for (const [name, part] of [['FL', front * left], ['FR', front * (1 - left)], ['BL', (1 - front) * left], ['BR', (1 - front) * (1 - left)]] as const) add(`${cloth} ${name}`, w * part); };
      for (let k = 0; k < 4; k++) {
        const w = sw.getComponent(v, k), name = rig.bones[si.getComponent(v, k)]!.name;
        if (w <= 0) continue;
        if (parts[v]!.box && x < -0.105 && z > 0.02 && y < 0.7) { add('skirt FR', w * 0.6); add('hips', w * 0.4); }        // the lantern
        else if (parts[v]!.box && x > 0.085 && z < 0.03 && y < 0.72) { add('skirt BL', w * 0.39); add('hips', w * 0.61); }    // the satchel
        else if (name === 'hips') { const low = smooth(0.67, 0.57, y); share('skirt', w * low); add('hips', w * (1 - low)); }
        else if (name === 'spine') {
          const wide = Math.hypot(x / 0.19, z / 0.17), cloak = parts[v]!.cloak ? smooth(1.04, 0.92, y) * smooth(0.9, 1.05, wide) : 0, high = smooth(0.78, 0.92, y);
          share('cloak', w * cloak); add('chest', w * (1 - cloak) * (parts[v]!.cloak ? 1 : high)); add('spine', w * (1 - cloak) * (parts[v]!.cloak ? 0 : 1 - high));
        } else if (/^fore/.test(name)) { const hand = parts[v]!.hand ? 1 : 0; add(`hand${name.at(-1)}`, w * hand); add(name, w * (1 - hand)); }
        else if (/^shin/.test(name)) { const foot = smooth(0.2, 0.125, y); add(`foot${name.at(-1)}`, w * foot); add(name, w * (1 - foot)); }
        else add(name, w);
      }
      return out;
    });

    // ---- the picture
    // A panel under the cloak comes up through it at a run, in the game as well, and nobody sees it otherwise.
    const old = Uint32Array.from(g.index!.array).filter((_, i, all) => !parts[all[i - (i % 3)]!]!.panel), at = Float32Array.from({ length: count * 3 }, (_, i) => position.getComponent(Math.floor(i / 3), i % 3)), hue = Float32Array.from({ length: count * 3 }, (_, i) => colour.getComponent(Math.floor(i / 3), i % 3));
    // The lantern's glass shines: it gets a paint of its own, and white under it.
    const lamp = new Color(), plain = hue.slice();
    for (let v = 0; v < count; v++) if (parts[v]!.glows) { lamp.setRGB(hue[v * 3]!, hue[v * 3 + 1]!, hue[v * 3 + 2]!).multiplyScalar(1 / hue[v * 3]!); plain.fill(HEADROOM, v * 3, v * 3 + 3); }
    const eyes = rig.mat.uniforms.uEyePaint!.value.image as Brush['eyes'], done = paint({ index: old, position: at, colour: plain }, { eyes, vnoise: room.vnoise }, PICTURE, WHITE), white = [WHITE / 2 / PICTURE, WHITE / 2 / PICTURE] as const;

    // ---- the surface, and the ink round it
    const weigh = (s: HeroSurface, i: number, from: Map<number, number>): void => { const most = [...from].sort((p, q) => q[1] - p[1]).slice(0, 4), sum = most.reduce((t, w) => t + w[1], 0); most.forEach(([b, w], k) => { s.bones[i * 4 + k] = b; s.weights[i * 4 + k] = w / sum; }); };
    const body = blank(done.from.length);
    done.from.forEach((v, i) => {
      body.position.set([position.getX(v), position.getY(v) - under, position.getZ(v)], i * 3);
      body.normal.set(new Vector3().fromBufferAttribute(normal, v).normalize().toArray(), i * 3);
      body.uv.set(done.uv.subarray(i * 2, i * 2 + 2), i * 2);
      weigh(body, i, hung[v]!);
      const p = parts[v]!;
      body.finish.set([0, 0.95, p.glows ? 0.6 : 0], i * 3);
      body.paint[i] = p.glows ? LAMP : p.open ? CLOTH : SKIN;
    });
    // One closed skin a little further out, turned inside out. The drawn parts of the face have none.
    const joined = new Map<string, number>(), first: number[] = [], to = new Uint32Array(count);
    for (let v = 0; v < count; v++) { const key = `${Math.round(position.getX(v) * 2e4)} ${Math.round(position.getY(v) * 2e4)} ${Math.round(position.getZ(v) * 2e4)} ${[...hung[v]!].map(([b, w]) => `${b}:${w.toFixed(2)}`).join()}`; let n = joined.get(key); if (n === undefined) { joined.set(key, n = first.length); first.push(v); } to[v] = n; }
    const hull: number[] = [];
    for (let t = 0; t < old.length; t += 3) { const [p, q, r] = [old[t]!, old[t + 1]!, old[t + 2]!]; if (parts[p]!.flat || to[p] === to[q] || to[q] === to[r] || to[r] === to[p]) continue; hull.push(to[p]!, to[r]!, to[q]!); }
    const ink = (wide: number): HeroSurface => {
      const s = blank(first.length), out = new Vector3();
      first.forEach((v, i) => {
        out.fromBufferAttribute(swell, v).normalize();
        s.position.set([position.getX(v) + out.x * wide, Math.max(position.getY(v) - under + out.y * wide, 0.001), position.getZ(v) + out.z * wide], i * 3);
        s.normal.set([-out.x, -out.y, -out.z], i * 3); s.uv.set(white, i * 2); s.finish.set([0, 1, 0], i * 3); s.paint[i] = INK;
        weigh(s, i, hung[v]!);
      });
      return s;
    };

    const dark = new Color(INKED), plank = boardSurface(rides, own, OWN, white);
    const paints: HeroPaint[] = [
      { name: 'skin', colour: [HEADROOM, HEADROOM, HEADROOM] }, { name: 'cloth', colour: [HEADROOM, HEADROOM, HEADROOM], cut: true },
      { name: 'lamp', colour: [lamp.r, lamp.g, lamp.b] }, { name: 'ink', colour: [dark.r, dark.g, dark.b], outline: true }, ...plank.paints,
    ];
    const lines = LINE.slice(0, 2).map(ink), whole = joinSurfaces([{ surface: body, index: done.index }, ...lines.map((surface) => ({ surface, index: Uint32Array.from(hull) })), plank]), starts = [0, body.paint.length, body.paint.length + first.length, body.paint.length + first.length * 2], levels: HeroLevel[] = [];
    const move = (index: Uint32Array, by: number): Uint32Array => index.map((v) => v + by);
    let finest!: Uint32Array;
    for (const [i, [skin, line]] of TRIANGLES.entries()) {
      const less = await lighter(body, done.index, rest, skin), round = await lighter(lines[i]!, Uint32Array.from(hull), rest, line);
      if (!i) finest = less.index;
      levels.push({ index: Uint32Array.from([...less.index, ...move(round.index, starts[i + 1]!)]), error: less.error });
    }
    // Its colours stand in for a place in a picture, so that corners don't slide from one colour into another. The cloth on its fins stays as it is.
    const hues = { ...plank.surface, uv: Float32Array.from({ length: plank.surface.uv.length }, (_, i) => Math.sqrt(plank.paints[plank.surface.paint[i >> 1]! - OWN]!.colour[i & 1]!)) };
    const split = (cut: boolean): Uint32Array => plank.index.filter((_, i) => !!plank.paints[plank.surface.paint[plank.index[i - (i % 3)]!]! - OWN]!.cut === cut), fins = split(true);
    for (const most of BOARD_TRIANGLES) { const less = await lighter(hues, split(false), rest, most - fins.length / 3); levels.push({ index: move(Uint32Array.from([...less.index, ...fins]), starts[3]!), error: less.error, board: true }); }

    // ---- from afar
    const still = (): Shot => rest.map((b) => ({ move: b.move.clone(), turn: b.turn.clone() }));
    const limb = (from: string, to: string, end: Vector3, thick: readonly [number, number]): Limb => ({ from: bone(from), to: bone(to), end, thick }), none = new Vector3();
    const legs = (s: 'L' | 'R'): Limb[] => [limb(`leg${s}`, `shin${s}`, none, [0.08, 0.086]), limb(`shin${s}`, `foot${s}`, none, [0.08, 0.08])], arms = (s: 'L' | 'R'): Limb[] => [limb(`arm${s}`, `fore${s}`, none, [0.055, 0.074]), limb(`fore${s}`, `hand${s}`, none, [0.074, 0.07])];
    const flaps = (['L', 'R'] as const).flatMap((s): Flap[] => [{ bone: bone(`skirt F${s}`), front: true, limbs: legs(s), most: 1.5 }, { bone: bone(`skirt B${s}`), front: false, limbs: legs(s), most: 1.4 }, { bone: bone(`cloak F${s}`), front: true, limbs: arms(s), most: 1.5 }, { bone: bone(`cloak B${s}`), front: false, limbs: arms(s), most: 1.5 }]), tailor = new Tailor(rest, body, flaps, (v) => !parts[done.from[v]!]!.box);
    // One closed skin would grow together where the hands hang beside the tunic. So it is made while the arms are held out.
    const wide = still(), outwards = (name: string, angle: number): void => { wide[bone(name)]!.turn.setFromAxisAngle(new Vector3(0, 0, 1), angle); };
    outwards('armL', 0.95); outwards('armR', -0.95); outwards('legL', 0.12); outwards('legR', -0.12);
    const out = poseHero({ bones: rest }, clipOf({ name: '', drive: 'time', seconds: 1, speed: 0 }, tailor.fit([wide], false), rest));
    const colours = { picture: done.picture, paints, white } as const, person = await fromAfar({ ...whole.surface, ...skin(whole.surface, out) }, finest, rest, FAR.body, colours, paints.length, FAR.paints[0]), its = await fromAfar(whole.surface, levels.find((l) => l.board)!.index, rest, FAR.board, colours, paints.length + person.paints.length, FAR.paints[1]);
    for (const l of person.levels) backToRest(l.surface, out);
    const far = ink(LINE[2]), round = await lighter(far, Uint32Array.from(hull), rest, FAR.line, true), more = [...person.levels.map((l, i) => (i ? l : { ...joinSurfaces([l, { surface: far, index: round.index }]), error: l.error })), ...its.levels];
    const every = joinSurfaces([{ surface: whole.surface, index: new Uint32Array() }, ...more]);
    let after = whole.surface.paint.length;
    const lightest = more.map((l, i): HeroLevel => { const index = move(l.index, after); after += l.surface.paint.length; return { index, error: l.error, ...(i >= person.levels.length ? { board: true } : {}) }; });
    const { surface, levels: light } = tidy(every.surface, [...levels.filter((l) => !l.board), ...lightest.filter((l) => !l.board), ...levels.filter((l) => l.board), ...lightest.filter((l) => l.board)]);
    paints.push(...person.paints, ...its.paints);

    // ---- the movements
    const clips: HeroClip[] = [], add = (shape: Parameters<typeof clipOf>[0], shots: readonly Shot[]): void => { clips.push(clipOf(shape, shots, rest)); };
    const turned = new Vector3(), HIPS = bone('hips'), CHEST = rest[bone('chest')]!.move;
    /** Goes on for `dt` seconds. */
    const go = (dt: number): void => { a.time += dt; a.landed += dt; rig.apply(dt, room.poseHuman(rig, a)); };
    const wait = (seconds: number): void => { for (let i = Math.round(seconds * 120); i > 0; i--) go(1 / 120); };
    const take = (): Shot => {
      const shot = still();
      for (const b of rig.bones) {
        if (UNUSED.test(b.name)) continue;
        const i = bone(b.name);
        shot[i]!.turn.copy(b.quaternion); shot[i]!.move.copy(b.position);
        if (b.name === 'hips') shot[i]!.move.y -= under;
        if (rest[i]!.parent === bone('chest')) shot[i]!.move.sub(CHEST);
        // A clip can't make an eye smaller, as the game does for a blink. It goes back into the head instead.
        if (/^eye/.test(b.name)) shot[i]!.move.z -= 0.03 * smooth(0, 0.6, 1 - b.scale.y);
      }
      return shot;
    };
    const boots = done.from.flatMap((v, i) => (body.bones[i * 4] === bone('footL') && body.weights[i * 4]! > 0.99 ? [new Vector3().fromArray(body.position, i * 3).sub(spots.get('footL')!.at)] : [])), sole = new Sole(boots, spots.get('footL')!.at.y);
    /** Both feet where they should be. While one is down it may not miss its place. */
    const stand = (shot: Shot, feet: Record<Side, Step>, down: Record<Side, boolean>, what: string): void => { for (const side of ['left', 'right'] as const) { const off = reach(rest, shot, side, feet[side]); if (down[side] && off > 0.002) throw new Error(`${what}: the ${side} foot stands ${(off * 1000).toFixed(0)} mm off its place`); } };

    // Settled, on feet that stay flat where the game has them.
    wait(4);
    const settled = take(), feet = ((): Record<Side, Step> => {
      const now = places(rest, settled), flat = (side: Side): Step => { const i = jointOf(rest, `foot ${side}`), toes = turned.set(0, 0, 1).applyQuaternion(now[i]!.turn); return { ankle: new Vector3(now[i]!.at.x, sole.high, now[i]!.at.z), foot: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(toes.x, toes.z)) }; };
      return { left: flat('left'), right: flat('right') };
    })(), BOTH = { left: true, right: true };
    const planted = (shot: Shot, what: string, lower = 0): Shot => { shot[HIPS]!.move.y -= 0.014 + lower; stand(shot, feet, BOTH, what); return shot; };

    // Four breaths; the slower sway and the blinks come round in nearly the same time.
    const breath = (2 * Math.PI) / 1.7, idle = { count: 336, over: 30, seconds: breath * 4 };
    {
      const ground = new Object3D();
      ground.position.y = under; rig.root.updateMatrixWorld(true);
      const off = offBy(rig.mesh, ground, { surface: body, from: done.from }, rest, take());
      if (off > 0.001) throw new Error(`Standing, the body is ${(off * 1000).toFixed(1)} mm away from the game's`);
      const before: Shot[] = [], shots: Shot[] = [];
      for (let i = -idle.over; i < idle.count; i++) { (i < 0 ? before : shots).push(planted(take(), 'idle')); for (let k = 0; k < 6; k++) go(idle.seconds / idle.count / 6); }
      add({ name: 'idle', drive: 'time', seconds: idle.seconds, speed: 0, from: 0 }, tailor.fit(loop(shots, before), true));
    }

    const calm = (shot: Shot): Shot => { for (const name of ['eyeL', 'eyeR', 'lids']) shot[bone(name)] = { move: rest[bone(name)]!.move.clone(), turn: new Quaternion() }; return shot; };
    let fastest!: { shots: Shot[]; seconds: number };
    for (const gait of GAITS) {
      const seconds = gait.stride / gait.speed, turn = (2 * Math.PI) / seconds, FINE = 4, late = Math.atan(turn / 16), before: Shot[] = [], shots: Shot[] = [];
      a.speed = gait.speed; a.air = 0; a.landed = 9;
      for (let i = -SAMPLES * Math.ceil(3 / seconds); i < SAMPLES * ROUNDS; i++) {
        const u = i / SAMPLES;
        if (i >= -24) {
          const shot = calm(take()), on = (v: number): boolean => v - Math.floor(v) <= gait.down;
          shot[HIPS]!.move.y = rest[HIPS]!.move.y + bounce(gait, u);
          stand(shot, { left: step(gait, sole, 'left', u), right: step(gait, sole, 'right', u + 0.5) }, { left: on(u), right: on(u + 0.5) }, gait.name);
          (i < 0 ? before : shots).push(shot);
        }
        for (let k = 1; k <= FINE; k++) {
          // Arms and shoulders go with these legs. The game's body follows its pose a little late, which is made up for.
          a.phase = Math.PI * (1 - gait.down) + 2 * Math.PI * (u + k / FINE / SAMPLES) + late;
          go(seconds / SAMPLES / FINE);
        }
      }
      const all = tailor.fit(loop(shots, before), true);
      add({ name: gait.name, drive: 'stride', seconds: seconds * ROUNDS, speed: gait.speed, from: 0, strides: ROUNDS, stride: gait.stride, feet: [0, 0.5, gait.down, 0.5 + gait.down] }, all);
      if (gait.name === 'sprint') fastest = { shots: all, seconds: seconds * ROUNDS };
    }

    // Up, until it rises no more, and down: from the top to a full fall, and then the cloth beats twice, over and over.
    a.speed = 0; a.phase = 0; a.landed = 9; a.air = 0; a.vy = 0;
    wait(2);
    const UP = 8.6, PULL = 24, rise = UP / PULL, ups = 24, up: Shot[] = [], beat = ((2 * Math.PI) / 5.2) * 2, falls = 48, drop = 16, DOWN = 12, fall: Shot[] = [], dt = beat / falls;
    /** In the air the toes hang. The game's feet are one with the shins. */
    const loose = (shot: Shot): Shot => { for (const s of ['L', 'R']) shot[bone(`foot${s}`)]!.turn.copy(tipped(0.45 * a.air)); return calm(shot); };
    for (let i = 0; i <= ups; i++) {
      up.push(loose(take()));
      for (let k = 1; k <= 4; k++) { a.vy = Math.max(0, UP - PULL * (i + k / 4) * (rise / ups)); a.air += (1 - a.air) * (1 - Math.exp(-9 * (rise / ups / 4))); go(rise / ups / 4); }
    }
    a.vy = 0;
    for (let i = 0; i < drop + falls; i++) {
      fall.push(loose(take()));
      for (let k = 1; k <= 4; k++) { a.vy = -DOWN * Math.min(1, (i + k / 4) / drop); a.air += (1 - a.air) * (1 - Math.exp((-9 * dt) / 4)); go(dt / 4); }
    }
    const lead = fall.slice(0, drop), both = tailor.fit([...up, ...lead, ...loop(fall.slice(drop), lead.slice(-12))], false);
    add({ name: 'jump', drive: 'rise', seconds: rise, speed: UP }, both.slice(0, up.length));
    // The cloth looks back at the lead-in where the loop starts, so its last shots go over into that.
    const down = both.slice(up.length);
    add({ name: 'fall', drive: 'fall', seconds: dt * (drop + falls), speed: DOWN, from: drop }, [...down.slice(0, drop), ...loop(down.slice(drop), down.slice(drop - 6, drop))]);

    // Landing goes on top of whatever else the body does. Time stands still, so nothing but the squash and the cap moves.
    a.air = 0; a.vy = 0; a.landed = 9;
    wait(3);
    const now = a.time, lands: Shot[] = [], beats = 32, long = 0.8, calmly = planted(calm(take()), 'before landing');
    a.landed = 0;
    for (let i = 0; i <= beats; i++) { lands.push(planted(calm(take()), 'land')); for (let k = 0; k < 4; k++) { a.landed += long / beats / 4; a.time = now; rig.apply(long / beats / 4, room.poseHuman(rig, a)); } }
    lands[beats] = calmly;
    add({ name: 'land', drive: 'time', seconds: long, speed: 0, added: true }, beyond(tailor.fit(lands, false, 1), lands.map(() => tailor.fit([calmly.map((b) => ({ ...b }))], false)[0]!)));

    // On the board, with Sky Reach's stance. The cape and the cap stream as they do at a sprint.
    const rideAs = (how: Riding, k = 0): Shot => {
      const shot = ride(rides, rest, how, fastest.shots[k]!), off = offPads(rides, rest, shot), cape = bone('cape'), hat = bone('hat'), ran = fastest.shots[k]!;
      if (off > 0.002) throw new Error(`On the board a foot is ${(off * 1000).toFixed(0)} mm off its pad`);
      shot[cape]!.turn.slerp(ran[cape]!.turn, 0.6); shot[hat]!.turn.copy(ran[hat]!.turn);
      return shot;
    };
    const glide = tailor.fit(fastest.shots.map((_, k) => rideAs({}, k)), true);
    add({ name: 'ride', drive: 'time', seconds: fastest.seconds, speed: 0, from: 0 }, glide);
    for (const [name, how] of [['ride left', { bank: -1 }], ['ride right', { bank: 1 }], ['ride fast', { speed: 1 }], ['ride low', { low: 1 }]] as const) {
      const [plainly, on] = [{}, how].map((h) => tailor.fit([rideAs(h)], false)[0]!);
      add({ name, drive: 'time', seconds: 1, speed: 0, added: true }, beyond([on!], [plainly!]));
    }

    return { name: recipe.name, tall: tallOf(body, rest), bones: rest, paints: usedPaints(surface, paints), surface, levels: light, clips, picture: writeWebp(done.picture, 92) };
  },
};
export default recipe;

/** Undoes what the bones in `posed` do to a surface. */
function backToRest(s: HeroSurface, posed: readonly Matrix4[]): void {
  const all = new Matrix4(), p = new Vector3();
  for (let v = 0; v < s.paint.length; v++) {
    all.elements.fill(0);
    for (let k = 0; k < 4; k++) posed[s.bones[v * 4 + k]!]!.elements.forEach((e, i) => { all.elements[i]! += e * s.weights[v * 4 + k]!; });
    all.invert();
    s.position.set(p.fromArray(s.position, v * 3).applyMatrix4(all).toArray(), v * 3);
    s.normal.set(p.fromArray(s.normal, v * 3).transformDirection(all).toArray(), v * 3);
  }
}

/** Which part of the body each corner belongs to. The game merges them all in one mesh, and they don't share corners. */
function sortParts(rig: Rig): { cloak: boolean; panel: boolean; box: boolean; shoulder: boolean; hand: boolean; open: boolean; glows: boolean; flat: boolean }[] {
  const g = rig.mesh.geometry, position = g.getAttribute('position'), colour = g.getAttribute('color'), si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight'), index = g.index!, n = position.count;
  const up = Array.from({ length: n }, (_, i) => i), root = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]!]!; return i; };
  for (let t = 0; t < index.count; t += 3) { const a = root(index.getX(t)); up[root(index.getX(t + 1))] = a; up[root(index.getX(t + 2))] = a; }
  const all = new Map<number, number[]>();
  for (let v = 0; v < n; v++) { const r = root(v), list = all.get(r); if (list) list.push(v); else all.set(r, [v]); }
  const out: ReturnType<typeof sortParts> = new Array(n);
  for (const list of all.values()) {
    const bones = new Set(list.flatMap((v) => [0, 1, 2, 3].filter((k) => sw.getComponent(v, k) > 0).map((k) => rig.bones[si.getComponent(v, k)]!.name))), high = Math.max(...list.map((v) => position.getY(v))), only = (name: RegExp): boolean => [...bones].every((b) => name.test(b)), has = (name: string): boolean => bones.has(name);
    const cloak = has('spine') && has('cape'), big = list.length > 60;
    const part = {
      cloak, panel: only(/^cape$/) && list.length === 65, box: only(/^hips$/) && list.length <= 24, shoulder: only(/^arm/), hand: only(/^fore/) && high < 0.63, glows: list.some((v) => colour.getX(v) > 1.2 && colour.getZ(v) >= 0),
      open: cloak || (only(/^spine$/) && list.length === 380),
      flat: only(/^(eye|lids|brow|mouth|smile)/) || (only(/^head$/) && !big && position.getZ(list[0]!) > 0.13),
    };
    for (const v of list) out[v] = part;
  }
  return out;
}
