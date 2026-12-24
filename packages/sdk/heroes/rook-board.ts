// The hoverboard under Rook: the first one of Sky Reach, made by that game's own code, and how one stands on it.
//
// That game has no clip of it. It works its stance out from a few angles, and those are here, on Rook's bones.
import type { BufferAttribute, Group, Mesh } from 'three';
import { Color, Euler, Matrix4, Quaternion, Vector3 } from 'three';
import type { HeroBone, HeroPaint, HeroSurface, Joint, Shot } from '../src/hero-kit.ts';
import { blank } from '../src/hero-kit.ts';

interface Boot { x: number; z: number; yaw: number }
export interface BoardRoom { makeBoard(): Group; RIDING_STANCE: readonly Boot[]; DECK_TOP: number; KIND: { glow: number; metal: number } }
export const BOARD_IMPORTS = `
export { makeBoard } from './src/entities/board';
export { RIDING_STANCE, DECK_TOP } from './src/entities/board/stance';
export { KIND } from './src/util/meshBuilder';`;

/** So many colours of the board are told apart, and of the cloth on its fins, which is seen from both sides. */
const COLOURS = 26, DYES = 6;

/** Its two bones: all of it, and the small wheel at the back. `first` is the number that the first one gets. */
export function boardBones(room: BoardRoom, first: number): HeroBone[] {
  const at = parts(room).wheel.position, one = (name: string, parent: number, move: Vector3): HeroBone => ({ name, parent, move, turn: new Quaternion(), scale: new Vector3(1, 1, 1), inverse: new Matrix4().makeTranslation(-move.x, -move.y, -move.z) });
  return [one('board', -1, new Vector3()), one('board wheel', first, at.clone())];
}
function parts(room: BoardRoom): { all: Mesh[]; wheel: Mesh } {
  const board = room.makeBoard();
  board.updateMatrixWorld(true);
  const all = board.children as Mesh[], wheel = all.find((m) => m.name === 'Windglass');
  if (!wheel) throw new Error('The board has no wheel');
  return { all, wheel };
}

/** Its surface on those bones. `white` is a place in the picture that is white and takes paint. */
export function boardSurface(room: BoardRoom, first: number, paints: number, white: readonly [number, number]): { surface: HeroSurface; index: Uint32Array; paints: HeroPaint[] } {
  const { all, wheel } = parts(room), n = all.reduce((sum, m) => sum + m.geometry.getAttribute('position').count, 0), surface = blank(n), index: number[] = [], colours: Color[] = [], cloth: boolean[] = [], p = new Vector3();
  let at = 0;
  for (const m of all) {
    const get = (name: string): BufferAttribute => m.geometry.getAttribute(name) as BufferAttribute, position = get('position'), normal = get('normal'), colour = get('color'), mat = get('aMat');
    for (let i = 0; i < position.count; i++) {
      const v = at + i, kind = Math.round(mat.getX(i) * 255), glows = kind >> 5 === room.KIND.glow, metal = kind >> 5 === room.KIND.metal, finish = kind & 31;
      surface.position.set(p.fromBufferAttribute(position, i).applyMatrix4(m.matrixWorld).toArray(), v * 3);
      surface.normal.set(p.fromBufferAttribute(normal, i).normalize().toArray(), v * 3);
      surface.uv.set(white, v * 2);
      surface.bones[v * 4] = first + (m === wheel ? 1 : 0); surface.weights[v * 4] = 1;
      // Cloth is 16, leather 20, enamel 23.
      cloth.push(finish === 16 && !glows);
      surface.finish.set([metal ? 1 : 0, metal ? 0.38 : finish === 23 ? 0.35 : finish === 16 || finish === 20 ? 0.9 : 0.6, glows ? 1 : 0], v * 3);
      const c = new Color().setRGB(colour.getX(i), colour.getY(i), colour.getZ(i), 'srgb').multiplyScalar(0.4 + 0.6 * colour.getW(i));
      colours.push(glows ? c.multiplyScalar(Math.max(1, mat.getZ(i) * 8)) : c);
    }
    for (const v of m.geometry.index!.array) index.push(at + v);
    at += position.count;
  }
  const own: HeroPaint[] = [];
  for (const cut of [false, true]) {
    const which = colours.flatMap((_, i) => (cloth[i] === cut ? [i] : [])), { of, middles } = few(which.map((i) => colours[i]!), cut ? DYES : COLOURS);
    which.forEach((i, k) => { surface.paint[i] = paints + own.length + of[k]!; });
    own.push(...middles.map((c, i) => ({ name: `board ${cut ? 'cloth ' : ''}${i}`, colour: [c.r, c.g, c.b] as const, cut })));
  }
  return { surface, index: Uint32Array.from(index), paints: own };
}

/** The colours in at most `most` groups, each with its middle. As the eye tells them apart: by their roots. */
function few(all: readonly Color[], most: number): { of: number[]; middles: Color[] } {
  const seen = new Map<string, { v: Vector3; n: number }>(), roots = all.map((c) => new Vector3(Math.sqrt(c.r), Math.sqrt(c.g), Math.sqrt(c.b)));
  for (const v of roots) { const key = v.toArray().map((x) => Math.round(x * 64)).join(), s = seen.get(key); if (s) s.n++; else seen.set(key, { v, n: 1 }); }
  // First those that are furthest from all before them, then a few rounds towards the middles.
  const list = [...seen.values()].sort((a, b) => b.n - a.n), middles = [list[0]!.v.clone()];
  const nearest = (v: Vector3): number => middles.reduce((best, m, i) => (m.distanceToSquared(v) < middles[best]!.distanceToSquared(v) ? i : best), 0), misses = (s: { v: Vector3; n: number }): number => s.v.distanceToSquared(middles[nearest(s.v)]!) * Math.sqrt(s.n);
  while (middles.length < Math.min(most, list.length)) middles.push(list.reduce((far, s) => (misses(s) > misses(far) ? s : far)).v.clone());
  for (let round = 0; round < 8; round++) {
    const sums = middles.map(() => ({ v: new Vector3(), n: 0 }));
    for (const s of list) { const o = sums[nearest(s.v)]!; o.v.addScaledVector(s.v, s.n); o.n += s.n; }
    sums.forEach((o, i) => { if (o.n) middles[i]!.copy(o.v).divideScalar(o.n); });
  }
  return { of: roots.map(nearest), middles: middles.map((m) => new Color(m.x ** 2, m.y ** 2, m.z ** 2)) };
}

/** How one rides: into a curve to the left (-1) or right (1), how fast (0 to 1), and how deep in the knees (0 to 1). */
export interface Riding { bank?: number; speed?: number; low?: number }

/** Sideways on the board, with both feet on its pads. `scarf` is a shot of somebody who runs: the air pulls it as it does there. */
export function ride(room: BoardRoom, rest: readonly HeroBone[], { bank = 0, speed = 0, low = 0 }: Riding, scarf: Shot): Shot {
  const joint = (j: Joint): number => rest.findIndex((b) => b.joint === j), turn = (x: number, y = 0, z = 0): Quaternion => new Quaternion().setFromEuler(new Euler(x, y, z, 'YXZ'));
  const still = places(rest, rest), crouch = 0.13 + 0.05 * speed + 0.085 * Math.abs(bank) + 0.17 * low, brace = Math.min(1, Math.abs(bank) * 1.25);
  // Sky Reach's angles (its humanoid.ts, "side-on surf stance"), each from the bone before it. All its bones rest along the axes.
  const angles: Partial<Record<Joint, Quaternion>> = {
    hips: turn(0, -1.15).multiply(turn(0.048 * speed + 0.12 * low, -0.055 * bank, 0.11 * bank)),
    spine: turn(0.09 + 0.08 * speed + 0.16 * low, 0.39 - 0.13 * bank, bank * 0.21 - 0.085),
    chest: turn(0.039 + 0.084 * speed + 0.1 * low, 0.34 - 0.071 * bank, bank * 0.08 + 0.05),
    head: turn(-0.09 - 0.185 * speed - 0.2 * low, 0.443 + 0.29 * bank, -bank * 0.22),
    'upper arm left': turn(-0.22 - 0.14 * speed - 0.14 * bank, -0.39, 0.49 + 0.13 * speed + 0.49 * bank + 0.22 * brace + 0.15 * low),
    'upper arm right': turn(0.36 + 0.4 * speed + 0.28 * bank, 0.12, -0.47 - 0.19 * speed + 0.48 * bank - 0.29 * brace - 0.15 * low),
    'forearm left': turn(-0.61 - 0.21 * speed + 0.23 * bank, 0.22, -0.19 - 0.13 * speed),
    'forearm right': turn(-0.54 + 0.23 * speed - 0.26 * bank, -0.28, -0.32),
    'hand left': turn(0.33, -0.59, 0.27),
    'hand right': turn(0.07, 0.49, -0.27),
  };
  const shot: Shot = rest.map((b) => ({ move: b.move.clone(), turn: b.turn.clone() })), now: { at: Vector3; turn: Quaternion }[] = [], gone: Quaternion[] = [], legs = new Map<number, Quaternion>();
  const hips = joint('hips'), [front, back] = room.RIDING_STANCE as [Boot, Boot];
  shot[hips]!.move.set((front.x + back.x) / 2 + 0.017 * speed + 0.03 * bank, rest[hips]!.move.y + room.DECK_TOP - crouch, (front.z + back.z) / 2 + 0.03 * speed);
  rest.forEach((b, i) => {
    const up = now[b.parent] ?? { at: new Vector3(), turn: new Quaternion() };
    // How far this bone has turned since it rested, in the body's directions.
    const own = angles[b.joint!];
    gone[i] = (gone[b.parent] ?? new Quaternion()).clone();
    if (own) gone[i]!.multiply(own);
    const at = shot[i]!.move.clone().multiply(rest[b.parent]?.scale ?? new Vector3(1, 1, 1)).applyQuaternion(up.turn).add(up.at);
    for (const [side, boot] of [['left', front], ['right', back]] as const) if (b.joint === `thigh ${side}`) {
      const sole = turn(0, boot.yaw), shin = joint(`shin ${side}`), foot = joint(`foot ${side}`), thighWas = still[shin]!.at.clone().sub(still[i]!.at), shinWas = still[foot]!.at.clone().sub(still[shin]!.at);
      const pad = new Vector3(boot.x, still[foot]!.at.y + room.DECK_TOP, boot.z), way = pad.clone().sub(at), a = thighWas.length(), c = shinWas.length(), far = Math.min(a + c - 1e-4, way.length());
      way.normalize();
      // The knee points where the toes do.
      const along = (far * far + a * a - c * c) / (2 * far), bend = new Vector3(0, 0, 1).applyQuaternion(sole);
      bend.addScaledVector(way, -bend.dot(way)).normalize();
      const knee = at.clone().addScaledVector(way, along).addScaledVector(bend, Math.sqrt(Math.max(0, a * a - along * along))), to = (was: Vector3, is: Vector3): Quaternion => new Quaternion().setFromUnitVectors(was.applyQuaternion(sole).normalize(), is.normalize()).multiply(sole);
      legs.set(i, to(thighWas, knee.clone().sub(at))).set(shin, to(shinWas, pad.clone().sub(knee))).set(foot, sole);
    }
    const leg = legs.get(i);
    if (leg) gone[i] = leg;
    const whole = own || leg ? gone[i]!.clone().multiply(still[i]!.turn) : up.turn.clone().multiply(b.turn);
    now[i] = { at, turn: whole };
    shot[i]!.turn.copy(up.turn).invert().multiply(whole);
  });
  // The scarf streams back as it does behind a runner, whichever way the chest looks.
  const ran = places(rest, scarf), chest = joint('chest');
  rest.forEach((b, i) => {
    if (!b.name.startsWith('scarf')) return;
    shot[i]!.move.copy(scarf[i]!.move);
    shot[i]!.turn.copy(b.parent === chest ? now[chest]!.turn.clone().invert().multiply(ran[i]!.turn) : scarf[i]!.turn);
  });
  return shot;
}

/** Where each bone is and how it is turned, from the feet. */
export function places(rest: readonly HeroBone[], shot: Readonly<Shot>): { at: Vector3; turn: Quaternion }[] {
  const out: { at: Vector3; turn: Quaternion }[] = [];
  rest.forEach((b, i) => {
    const up = out[b.parent], { move, turn } = shot[i]!;
    out.push(up ? { at: move.clone().multiply(rest[b.parent]!.scale).applyQuaternion(up.turn).add(up.at), turn: up.turn.clone().multiply(turn) } : { at: move.clone(), turn: turn.clone() });
  });
  return out;
}

/** Metres by which the feet are off their pads. */
export function offPads(room: BoardRoom, rest: readonly HeroBone[], shot: Shot): number {
  const now = places(rest, shot), still = places(rest, rest);
  return Math.max(...(['foot left', 'foot right'] as const).map((j, k) => { const i = rest.findIndex((b) => b.joint === j), boot = room.RIDING_STANCE[k]!; return now[i]!.at.distanceTo(new Vector3(boot.x, still[i]!.at.y + room.DECK_TOP, boot.z)); }));
}
