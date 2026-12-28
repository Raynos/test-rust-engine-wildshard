// What the room's people do, recorded from the room's own animator: it is asked for one moment after the other, as the game
// asks it, and the bones are written down. The same body does the same for everybody who has it.
//
// A cloak there is cloth, reckoned anew in every frame. Here bones lie under it in a grid: each is laid on the piece of cloth
// round it as well as a stiff piece can be, at every moment.
import type { BufferAttribute, BufferGeometry, Object3D } from 'three';
import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import type { Bone, Move } from '@engine2/sdk/life';
import { BRIGHT, CLOTH, kindOf, light, PALETTE, type Folded, type Room, type Sheet } from './bodies.ts';

/** What the room calls it (`Activity` in its game/life/stations.ts), and what else is done here. */
export type Act = 'stand' | 'walk' | 'carries' | 'sweeps' | 'bench' | 'fire' | 'sweep' | 'sit' | 'lean' | 'talk' | 'carry' | 'bank' | 'speak' | 'tack'
  // Those of the crews and the hunters: a steady march, with an axe or a sack in the hand, on one knee over a track or a log, and on the ground by a fire.
  | 'march' | 'axe march' | 'axe stand' | 'axe watch' | 'axe kneel' | 'watch' | 'kneel' | 'sack march' | 'sack stand' | 'sack down' | 'ground';
/** Metres a second: their pace, a sweeper's, and a crew's. */
export const PACE = 1.15, SWEEPS = PACE * 0.45, MARCH = 1.64;
/** Seconds that a work's beat takes, and those of a breath. */
const BEAT = 2 * Math.PI / 2.5, BREATH = 2 * Math.PI / 1.7;
/** Steps a second at a pace, two for each round of the legs. */
/** Metres that the feet of the seat's pose are under it: so far down it goes for whoever sits on the ground (world/life/crowd.ts there). */
const GROUND = 0.42;
const legs = (pace: number): number => 1 + 0.185 * pace;
/** Seconds that somebody goes over into the first moment again. */
const SOFT = 0.5;
/** Bones under a cloak: from side to side, and from the shoulders to the hem. The drawn cloth has 33 by 27 corners. */
const ACROSS = 6, DOWN = 5, SC = 33, SR = 27;
/** No hand opens here and no strap swings, so these stay as they are on the bone before them. */
const STIFF = /^(thumb|index|grip|ring|little)|^(hoodTip|sling|prop)$/;

const turned = (b: any, name: string, axis: 'x' | 'y' | 'z', by: number): void => { b[name][axis === 'x' ? 'rotateX' : axis === 'y' ? 'rotateY' : 'rotateZ'](by); };
/** The room lays these over its animator: `P.post` in its world/actors.ts. `t` in seconds. */
const OVER: Partial<Record<Act, (b: any, beat: number, t: number) => void>> = {
  carry: (b) => { for (const s of 'LR') { turned(b, 'upper' + s, 'x', -0.55); turned(b, 'fore' + s, 'x', -1); } },
  bench: (b, beat) => { turned(b, 'chest', 'x', 0.17); turned(b, 'upperR', 'x', -0.65); turned(b, 'foreR', 'x', -0.75 + 0.32 * beat); },
  fire: (b, beat) => { turned(b, 'chest', 'x', 0.22); turned(b, 'upperL', 'x', -0.64); turned(b, 'upperR', 'x', -0.68 + 0.14 * beat); },
  sweep: (b, beat) => { turned(b, 'chest', 'y', 0.24 * beat); turned(b, 'upperR', 'x', -0.63); turned(b, 'foreL', 'x', -0.8); },
  sit: (b) => { b.hips.position.y -= 0.23; for (const s of 'LR') { turned(b, 'thigh' + s, 'x', -0.85); turned(b, 'shin' + s, 'x', 1.12); } },
  lean: (b) => { turned(b, 'chest', 'z', 0.14); turned(b, 'foreL', 'x', -0.8); },
  talk: (b, beat) => { turned(b, 'foreR', 'x', -0.61 + 0.2 * beat); turned(b, 'head', 'x', 0.07 * beat); },
  // Whom one speaks to nods and holds out a hand (`gesture` there), and then stands and listens.
  speak: (b, _, t) => {
    const soft = (a: number, c: number): number => { const k = Math.max(0, Math.min(1, (t - a) / (c - a))); return k * k * (3 - 2 * k); }, nod = soft(0.61, 0.86) - soft(0.86, 1.18), offer = soft(0.08, 0.68) - soft(1.42, 2.12);
    turned(b, 'upperR', 'x', -0.32 * offer); turned(b, 'upperR', 'z', 0.08 * offer); turned(b, 'foreR', 'x', -(1.05 + 0.16 * nod) * offer); turned(b, 'foreR', 'y', 0.18 * offer); turned(b, 'handR', 'y', -0.86 * offer); turned(b, 'handR', 'z', -0.15 * offer);
    b.chest.rotation.x += 0.03; b.chest.rotation.y += 0.06 * offer; b.head.rotation.x += 0.1 * nod - 0.035 * offer; b.head.rotation.z += 0.032 * nod;
  },
};
/** Seconds that a look over the land takes, from one side to the other and back. */
const LOOKS = 2 * Math.PI / 0.54;
interface Hand { p: Vector3; pole: Vector3; q: Quaternion; k: number; curl: number }
const hand = (x: number, y: number, z: number, pitch: number): Hand => ({ p: new Vector3(x, y, z), pole: new Vector3(-0.75, -0.8, 0), q: new Quaternion().setFromEuler(new Euler(pitch, 0, 0)), k: 1, curl: 1.03 });
/** The right knee and toe down, the left boot planted ahead (`plantKnee` in the room's game/life/partyview.ts). */
const knee = (track: boolean) => (b: any): void => {
  const pitch = b.hips.rotation.x as number, bend = (n: string, x: number, z = 0): void => { b[n].quaternion.setFromEuler(new Euler(x, 0, z)); }; b.hips.position.y = 0.575;
  bend('thighR', -0.15 - pitch, -0.1); bend('shinR', 1.87); bend('kneeR', 0.935); bend('footR', -0.63); bend('thighL', -1.49 - pitch, 0.19); bend('shinL', 1.54); bend('kneeL', 0.77); bend('footL', -0.05); bend('upperL', -0.72); bend('foreL', -0.94);
  if (track) { bend('upperR', -0.9, -0.1); bend('foreR', -0.23); bend('handR', 0.45); }
};
/** What else the room asks of its animator for them, at `t` seconds: the hands, the knee, where one looks. A sack is in the hand as long as it says so. */
interface More { hands?: [null, Hand]; post?: (b: any) => void; crouch?: boolean; pitch?: number; look?: number; sack?: boolean }
const axe = (z: number): More => ({ hands: [null, hand(-0.19, 0.93, z, -0.64)] }), sack = (drop: number): More => ({ hands: [null, hand(-0.34, 0.98 - drop * 0.4, 0.23 + drop * 0.24, -0.68)], crouch: drop > 0.2, sack: drop < 1 });
const MORE: Partial<Record<Act, (t: number) => More>> = {
  'axe march': () => axe(0.24), 'axe stand': () => axe(0.06), 'axe watch': (t) => ({ ...axe(0.24), look: 0.85 * Math.sin(0.54 * t) }), 'axe kneel': () => ({ ...axe(0.24), post: knee(false), crouch: true, pitch: -0.54 }),
  watch: (t) => ({ look: 0.85 * Math.sin(0.54 * t) }), kneel: () => ({ post: knee(true), crouch: true, pitch: -0.76 }),
  'sack march': () => sack(0), 'sack stand': () => sack(0), 'sack down': (t) => { const k = Math.max(0, Math.min(1, t / 1.6)); return sack(k * k * (3 - 2 * k)); },
};
/** Seconds, moments a second, metres a second, and what is laid over it. */
const HOW: Record<Act, { seconds: number; fps: number; pace?: number; over?: Act; once?: boolean }> = {
  stand: { seconds: BREATH * 4, fps: 8 }, speak: { seconds: BREATH * 2, fps: 10, over: 'speak' }, walk: { seconds: 3 / legs(PACE), fps: 20, pace: PACE }, carries: { seconds: 3 / legs(PACE), fps: 20, pace: PACE, over: 'carry' },
  sweeps: { seconds: 11 / legs(SWEEPS), fps: 11, pace: SWEEPS, over: 'sweep' }, bench: { seconds: BEAT * 4, fps: 8, over: 'bench' }, fire: { seconds: BEAT * 4, fps: 8, over: 'fire' }, sweep: { seconds: BEAT * 4, fps: 8, over: 'sweep' }, talk: { seconds: BEAT * 4, fps: 8, over: 'talk' },
  sit: { seconds: BREATH * 2, fps: 6, over: 'sit' }, lean: { seconds: BREATH * 2, fps: 6, over: 'lean' }, carry: { seconds: BREATH * 2, fps: 6, over: 'carry' }, bank: { seconds: BREATH * 2, fps: 6 }, ground: { seconds: BREATH * 2, fps: 6 }, tack: { seconds: 9.6, fps: 10 },
  march: { seconds: 3 / legs(MARCH), fps: 20, pace: MARCH }, 'axe march': { seconds: 3 / legs(MARCH), fps: 20, pace: MARCH }, 'sack march': { seconds: 3 / legs(MARCH), fps: 20, pace: MARCH }, 'axe stand': { seconds: BREATH * 2, fps: 6 }, 'sack stand': { seconds: BREATH * 2, fps: 6 },
  watch: { seconds: LOOKS, fps: 8 }, 'axe watch': { seconds: LOOKS, fps: 8 }, kneel: { seconds: BREATH * 2, fps: 6 }, 'axe kneel': { seconds: BREATH * 2, fps: 6 }, 'sack down': { seconds: 1.6, fps: 12, once: true },
};

interface Shot { q: Quaternion[]; p: Vector3[]; /** Whether there is a sack: its bone is the last one. */ sack: boolean }
const between = (a: Shot, b: Shot, k: number): Shot => ({ q: a.q.map((q, i) => q.clone().slerp(b.q[i]!, k)), p: a.p.map((p, i) => p.clone().lerp(b.p[i]!, k)), sack: a.sack });

/** The turn that lays the points `a` onto `b`, both about their middles (Horn's way: the longest axis of a matrix of four). */
function laid(a: readonly Vector3[], b: readonly Vector3[], w: readonly number[]): Quaternion {
  const s = new Float64Array(9); a.forEach((p, i) => { const q = b[i]!, k = w[i]!, u = [p.x, p.y, p.z], v = [q.x, q.y, q.z]; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) s[r * 3 + c]! += k * u[r]! * v[c]!; });
  const [xx, xy, xz, yx, yy, yz, zx, zy, zz] = s as unknown as number[] as [number, number, number, number, number, number, number, number, number];
  const n = [[xx + yy + zz, yz - zy, zx - xz, xy - yx], [yz - zy, xx - yy - zz, xy + yx, zx + xz], [zx - xz, xy + yx, yy - xx - zz, yz + zy], [xy - yx, zx + xz, yz + zy, zz - xx - yy]], e = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
  for (let round = 0; round < 12; round++) for (let p = 0; p < 3; p++) for (let q = p + 1; q < 4; q++) {
    const off = n[p]![q]!; if (Math.abs(off) < 1e-15) continue;
    const th = (n[q]![q]! - n[p]![p]!) / (2 * off), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), d = t * c;
    for (let k = 0; k < 4; k++) { const x = n[k]![p]!, y = n[k]![q]!; n[k]![p] = c * x - d * y; n[k]![q] = d * x + c * y; }
    for (let k = 0; k < 4; k++) { const x = n[p]![k]!, y = n[q]![k]!; n[p]![k] = c * x - d * y; n[q]![k] = d * x + c * y; }
    for (let k = 0; k < 4; k++) { const x = e[k]![p]!, y = e[k]![q]!; e[k]![p] = c * x - d * y; e[k]![q] = d * x + c * y; }
  }
  const best = [0, 1, 2, 3].reduce((m, k) => (n[k]![k]! > n[m]![m]! ? k : m), 0);
  return new Quaternion(e[1]![best]!, e[2]![best]!, e[3]![best]!, e[0]![best]!).normalize();
}

/** What somebody carries on the back or at the belt, the act in which their fingers are as they stay, and whether they carry a sack. */
export interface Has { carry?: readonly string[]; fingers?: Act; sack?: true }
/** One skeleton, with or without a cloak, and all that is done with it. */
export class Stage {
  readonly bones: Bone[] = []; readonly folded: Folded; /** Metres that a finger is off at most, and the cloth from its bones: at most, and on the mean. */ stiff = 0; cloth = 0; mean = 0;
  readonly #room: Room; readonly #look: any; readonly #number: number; readonly #moves: Move[]; readonly #known = new Map<Act, number>(); readonly #names: string[] = []; readonly #rest: Vector3[] = [];
  #hang: { at: Vector3[]; up: Vector3[]; bones: number[][]; weights: number[][]; much: Float32Array; middle: Vector3[]; of: { v: number; w: number }[][] } | undefined; #counted = 0;
  readonly #first: number; readonly #has: Has;

  constructor(room: Room, look: any, cloaked: boolean, number: number, moves: Move[], has: Has = {}) {
    this.#has = has; this.#room = room; this.#look = look; this.#number = number; this.#moves = moves;
    const a = this.#avatar(cloaked), all = a.person.skel.bones as Object3D[], rest = a.person.skel.rest as Vector3[], to: number[] = [], by: (Matrix4 | undefined)[] = [];
    // The bones that move, each on the nearest one before it that does.
    all.forEach((b, i) => {
      if (STIFF.test(b.name)) { to.push(to[all.indexOf(b.parent!)]!); return; }
      const up = i ? to[all.indexOf(b.parent!)] : undefined; to.push(this.bones.push({ joint: rest[i]!.toArray(), ...(up === undefined ? {} : { parent: up }), ...(b.name === 'head' ? { name: 'head' } : {}) }) - 1); this.#names.push(b.name); this.#rest.push(rest[i]!.clone());
    });
    this.#first = this.bones.length; this.folded = { to, by };
    // How they stand there while somebody stands about: that is how the body is made.
    this.#go(a, has.fingers ?? 'stand', 0, 2); const skin = (i: number): Matrix4 => all[i]!.matrixWorld.clone().multiply(new Matrix4().makeTranslation(-rest[i]!.x, -rest[i]!.y, -rest[i]!.z)), kept = (i: number): number => all.findIndex((b) => b.name === this.#names[to[i]!]);
    all.forEach((b, i) => { by.push(STIFF.test(b.name) ? skin(kept(i)).invert().multiply(skin(i)) : undefined); });
    if (cloaked) this.#cloak(a);
    if (has.sack) { this.bones.push({ joint: [0, 0, 0], parent: this.#names.indexOf('handR') }); this.#rest.push(new Vector3()); }
  }
  #avatar(cloaked: boolean): any { const a = new this.#room.Avatar({ look: this.#look, cloak: cloaked }); a.gaze = true; if (this.#has.carry) a.setCarry(this.#has.carry, null, []); return a; }
  /** The number of the sack's bone, or -1. */
  get sack(): number { return this.#has.sack ? this.bones.length - 1 : -1; }
  /** The bone of a hand, and where it is while nobody moves. */
  hand(side: 'L' | 'R'): { bone: number; at: Vector3 } { const bone = this.#names.indexOf('hand' + side); return { bone, at: this.#rest[bone]! }; }
  /** So many seconds of an act from `t` on; the last sixtieth ends at t + long. */
  #go(a: any, act: Act, t: number, long: number, fit?: any): void {
    const { pace = 0, over } = HOW[act], n = Math.max(1, Math.round(long * 60)), dt = long / n, lay = over && OVER[over];
    for (let i = 1; i <= n; i++) {
      const now = t + i * dt, P: any = { speed: pace, moveYaw: Math.PI, grounded: true, crouch: act === 'bank' || act === 'ground', swimming: false, vy: 0, stride: 0, ...(pace ? {} : { face: Math.PI }), ...(act === 'bank' || act === 'ground' ? { ride: 'sit' } : {}) }, HOWLONG = HOW[act].seconds, more = MORE[act]?.(HOW[act].once ? now : ((now % HOWLONG) + HOWLONG) % HOWLONG);
      if (more) { if (more.hands) P.hands = more.hands; if (more.crouch) P.crouch = true; if (more.post) P.post = more.post; }
      if (lay) P.post = (b: any) => lay(b, Math.sin(now * 2.5), ((now % HOWLONG) + HOWLONG) % HOWLONG);
      a.pitch = fit ? fit.fit(dt, P, 0, false) : more?.pitch ?? 0; a.sack = more?.sack ?? false; a.at = (a.at ?? 0) + pace * dt; a.update(dt, new Vector3(0, act === 'ground' ? -GROUND : 0, a.at), Math.PI + (more?.look ?? 0), P, false);
    }
  }
  /** Where all bones are now, those of the cloak too. */
  #shot(a: any): Shot {
    const by = a.person.bone as Record<string, Object3D>, z = a.at ?? 0, q: Quaternion[] = [], p: Vector3[] = [];
    for (const n of this.#names) { const at = new Vector3(), turn = new Quaternion(); by[n]!.matrixWorld.decompose(at, turn, new Vector3()); at.z -= z; q.push(turn); p.push(at); }
    if (this.#hang) { const h = this.#hang, now = this.#sheet(a).at; h.of.forEach((all, k) => { const mid = new Vector3(); let sum = 0; for (const { v, w } of all) { mid.addScaledVector(now[v]!, w); sum += w; } mid.divideScalar(sum); const turn = laid(all.map(({ v }) => h.at[v]!.clone().sub(h.middle[k]!)), all.map(({ v }) => now[v]!.clone().sub(mid)), all.map(({ w }) => w)); q.push(turn); p.push(mid); }); this.#check(now, q, p); }
    // The sack hangs under the hand and stays upright.
    if (this.#has.sack) { q.push(new Quaternion()); const at = new Vector3(0.027, -0.08, 0).applyMatrix4(by.handR!.matrixWorld); at.y -= 0.51; at.z -= z; p.push(at); }
    return { q, p, sack: !!a.sack };
  }
  #sheet(a: any): { at: Vector3[]; up: Vector3[]; colour: Float32Array } { const g = a.cloak.mesh.geometry as BufferGeometry, P = g.getAttribute('position') as BufferAttribute, N = g.getAttribute('normal') as BufferAttribute, z = a.at ?? 0; return { at: Array.from({ length: P.count }, (_, v) => new Vector3(P.getX(v), P.getY(v), P.getZ(v) - z)), up: Array.from({ length: P.count }, (_, v) => new Vector3().fromBufferAttribute(N, v)), colour: g.getAttribute('color').array as Float32Array }; }
  #cloak(a: any): void {
    const { at, up, colour } = this.#sheet(a), n = at.length, bones: number[][] = [], weights: number[][] = [], of: { v: number; w: number }[][] = Array.from({ length: ACROSS * DOWN }, () => []); if (n !== SC * SR) throw new Error(`A cloak has ${n} corners`);
    for (let v = 0; v < n; v++) {
      const x = (v % SC) / (SC - 1) * (ACROSS - 1), y = Math.floor(v / SC) / (SR - 1) * (DOWN - 1), i = Math.min(ACROSS - 2, Math.floor(x)), j = Math.min(DOWN - 2, Math.floor(y)), f = x - i, g = y - j, b: number[] = [], w: number[] = [];
      for (const [k, m] of [[j * ACROSS + i, (1 - f) * (1 - g)], [j * ACROSS + i + 1, f * (1 - g)], [(j + 1) * ACROSS + i, (1 - f) * g], [(j + 1) * ACROSS + i + 1, f * g]] as const) if (m > 1e-6) { b.push(this.#first + k); w.push(m); of[k]!.push({ v, w: m }); }
      bones.push(b); weights.push(w);
    }
    const middle = of.map((all) => { const m = new Vector3(); let s = 0; for (const { v, w } of all) { m.addScaledVector(at[v]!, w); s += w; } return m.divideScalar(s); }), chest = this.#names.indexOf('chest'), own = new Float32Array(n), dye = light(this.#look.cloak);
    for (let v = 0; v < n; v++) own[v] = colour[v * 3]! / Math.max(1e-6, dye[0]!);
    this.#hang = { at, up, bones, weights, much: own, middle, of }; for (const m of middle) { this.bones.push({ joint: m.toArray(), parent: chest }); this.#rest.push(m); }
  }
  /** How far the cloth on its bones is from the room's. */
  #check(now: readonly Vector3[], q: readonly Quaternion[], p: readonly Vector3[]): void {
    const h = this.#hang!, d = new Vector3(), one = new Vector3(); let sum = 0;
    now.forEach((want, v) => { d.set(0, 0, 0); h.bones[v]!.forEach((b, k) => { d.addScaledVector(one.copy(h.at[v]!).sub(this.#rest[b]!).applyQuaternion(q[b]!).add(p[b]!), h.weights[v]![k]!); }); const e = d.distanceTo(want); sum += e; this.cloth = Math.max(this.cloth, e); });
    this.mean = (this.mean * this.#counted + sum / now.length) / ++this.#counted;
  }
  /** The cloak's corners in its colour's own row, and its triangles. */
  cloak(sheet: Sheet, trade: string): Uint32Array {
    const h = this.#hang; if (!h) return new Uint32Array(); const kind = kindOf(true, CLOTH, PALETTE.indexOf('cloak') + 1, true), out: number[] = [];
    const one = h.at.map((p, v) => { const down = Math.floor(v / SC) / (SR - 1), k = Math.max(0, Math.min(1, down / 0.12)), m = Math.max(0, Math.min(1, h.much[v]! / BRIGHT)) ** (1 / 2.2); return sheet.add(`${trade} cloak`, { at: p.toArray(), out: h.up[v]!.toArray(), uv: [(v % SC) / (SC - 1), down], bones: h.bones[v]!, weights: h.weights[v]!, colour: [m, m, m, 0.55 + 0.45 * k * k * (3 - 2 * k)], kind }); });
    for (let j = 0; j < SR - 1; j++) for (let i = 0; i < SC - 1; i++) { const k = j * SC + i; out.push(one[k]!, one[k + SC]!, one[k + 1]!, one[k + 1]!, one[k + SC]!, one[k + SC + 1]!); }
    return Uint32Array.from(out);
  }
  /** The movement's number; it is recorded when it is first asked for. */
  move(act: Act): number {
    const had = this.#known.get(act); if (had !== undefined) return had;
    const { seconds, fps, pace = 0, once } = HOW[act], many = Math.round(seconds * fps), dt = seconds / many, soft = once ? 0 : Math.max(1, Math.round(Math.min(SOFT, seconds / 3) / dt)), a = this.#avatar(!!this.#hang), fit = act === 'tack' ? new this.#room.FitTack() : undefined, before = Math.ceil(3 / seconds) * seconds, shots: Shot[] = [];
    this.#go(a, act, -before, before, fit); if (once) this.#go(a, act, -0.5, 0.5, fit); const ref = this.folded.by.map((m, i) => ({ m, i })).filter((o) => o.m), all = a.person.skel.bones as Object3D[], rest = a.person.skel.rest as Vector3[];
    for (let i = 0; i < many + soft; i++) {
      shots.push(this.#shot(a));
      // How true it is that the fingers stay as they are.
      for (const { m, i: k } of ref) { const up = this.folded.to[k]!, on = new Matrix4().compose(shots.at(-1)!.p[up]!, shots.at(-1)!.q[up]!, new Vector3(1, 1, 1)).multiply(new Matrix4().makeTranslation(-this.#rest[up]!.x, -this.#rest[up]!.y, -this.#rest[up]!.z)), want = new Vector3().setFromMatrixPosition(all[k]!.matrixWorld); want.z -= a.at ?? 0; if (!/^(sling|prop)$/.test(all[k]!.name)) this.stiff = Math.max(this.stiff, rest[k]!.clone().applyMatrix4(m!).applyMatrix4(on).distanceTo(want)); }
      this.#go(a, act, i * dt, dt, fit);
    }
    // Nothing comes twice quite the same, a cloak least of all: the last of it goes over into the first.
    for (let i = 0; i < soft; i++) shots[i] = between(shots[many + i]!, shots[i]!, (i + 1) / (soft + 1));
    const one = new Vector3(1, 1, 1), none = new Vector3(0, 0, 0), last = this.#has.sack ? this.bones.length - 1 : -1, moments = shots.slice(0, many).map((s) => { const out = new Float32Array(this.bones.length * 12); s.q.forEach((q, k) => { const r = this.#rest[k]!, e = new Matrix4().compose(s.p[k]!, q, k === last && !s.sack ? none : one).multiply(new Matrix4().makeTranslation(-r.x, -r.y, -r.z)).elements; for (let i = 0; i < 3; i++) for (let c = 0; c < 4; c++) out[k * 12 + i * 4 + c] = e[c * 4 + i]!; }); return out; });
    const n = this.#moves.push({ name: `${this.name} ${act}`, seconds, loops: !once, speed: pace, moments, skeleton: this.#number }) - 1; this.#known.set(act, n); return n;
  }
  name = '';
}
