// The Sandpiper, the small sailing boat of Driftwood, a mount for every hero: `out/heroes/boat.wshero`. Its feet are the
// water: what is below 0 is under it. Five bones without a skin say where the rider sits, puts the feet and the hands,
// as on the horse (heroes/horse.ts).
//
//   node packages/sdk/src/cli.ts hero boat --room <Driftwood's folder>
//
// The game made the hull itself with a script for Blender, and the sails, the pennant and the helm in code. Nothing here
// comes from anybody else.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BufferAttribute, BufferGeometry, Mesh, Object3D } from 'three';
import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import type { HeroLevel } from '../src/hero.ts';
import { blank, clipOf, lighter, tallOf, tidy, usedPaints, writeWebp, type Hero, type HeroBone, type HeroClip, type HeroPaint, type HeroRecipe, type HeroSurface, type Shot } from '../src/hero-kit.ts';
import { Plain, type Rib } from '../src/hero-plain.ts';
import type { Pixels } from '../src/png.ts';

interface View { sail: Mesh; jib: Mesh; flag: Mesh; rudder: Mesh; tiller: Mesh }
interface Room {
  BoatView: new (vfx: object) => View;
  KIT_BAKE: { aoFloor: number; aoCool: readonly number[]; edge: number; edgeAdd: number };
  GLTFLoader: new () => { setMeshoptDecoder(decoder: unknown): { parseAsync(bytes: ArrayBuffer, path: string): Promise<{ scene: Object3D }> } };
  MeshoptDecoder: unknown;
}

/** Bones: name, what each hangs on, and where it is from the water amidships. +Z is the bow, +X its left. */
const BONES = [
  ['hull', '', 0, 0, 0],
  ['helm', 'hull', 0, 0.72, -2.62],
  // The mast's foot: boom and sail swing about it.
  ['boom', 'hull', 0, 1.05, 0.55],
  // These only move, and draw the cloth with them: out to a side, and down the mast.
  ['sail out', 'boom', 0, 1.05, 0.55], ['sail down', 'boom', 0, 1.05, 0.55],
  ['jib out', 'hull', 0, 1, 3], ['jib down', 'hull', 0, 1, 3],
  ['pennant 1', 'hull', 0, 5.82, 0.55], ['pennant 2', 'pennant 1', 0, 5.82, 0.05], ['pennant 3', 'pennant 2', 0, 5.82, -0.45],
  // The rider's five. They sit on the thwart. The right hand has the tiller, the left lies on the knee.
  ['seat', 'hull', 0, 0.66, -1.25],
  ['stirrup left', 'hull', 0.2, 0.47, -0.52], ['stirrup right', 'hull', -0.2, 0.47, -0.52],
  ['rein left', 'hull', 0.24, 0.93, -0.86], ['rein right', 'helm', -0.22, 0.88, -1.5],
] as const;
type Bone = (typeof BONES)[number][0];
/** The game's sails (its boatView.ts): height and length of the big one, and how far it stands out. */
const MAIN = { high: 4.3, long: 2.5, foot: 0.15, out: 0.42 }, JIB = { top: new Vector3(0, 4.9, 0.6), tack: new Vector3(0, 1, 3), clew: new Vector3(0, 1.05, 0.8), out: 0.3 };
/** Radians that the boom stands off with the sail full, and the room's numbers for how full it is: at rest and under way. */
const SWING = 0.54, FULL = { rest: 0.12, slow: 0.45, fast: 1 } as const;
/** Metres a second of the two clips under way, and metres in which each is over. */
const SAILS = [['sail slowly', 4, 9, FULL.slow], ['sail', 13, 21, FULL.fast]] as const;
/** Radians that the boom goes up on its way over, past the head of whoever sits there. */
const LIFTS = 0.42;
/** The helm goes so far over, in radians. */
const HELM = 0.45;
/** Metres from the middle of the cloth to either side of it, and to the sun that is sewn on. */
const CLOTH = 0.004, SUN = 0.022;
/** From afar: the part of a piece's triangles that stays, how many stay in any case, and metres below which a piece is left out. */
interface Farther { part: number; few: number; least: number }
const FARTHER: Farther = { part: 0.3, few: 60, least: 0.2 }, CROWD: Farther = { part: 0.06, few: 60, least: 0.7 };

/** Its hull from afar: the bottom, the red, the white and the rail. */
const RIBS: readonly Rib[] = [
  { z: -2.44, out: [[0, -0.32], [0.57, -0.1], [0.7, 0.15], [0.71, 0.5], [0.76, 0.64]] },
  { z: -1.5, out: [[0, -0.5], [0.74, -0.3], [0.96, 0.15], [0.98, 0.48], [1.05, 0.62]] },
  { z: -0.3, out: [[0, -0.59], [0.76, -0.4], [1.04, 0.15], [1.05, 0.46], [1.11, 0.6]] },
  { z: 1, out: [[0, -0.54], [0.66, -0.33], [0.9, 0.15], [0.91, 0.5], [0.99, 0.65]] },
  { z: 1.8, out: [[0, -0.42], [0.46, -0.2], [0.57, 0.18], [0.58, 0.62], [0.66, 0.77]] },
  { z: 2.35, out: [[0, -0.25], [0.18, -0.06], [0.24, 0.27], [0.25, 0.72], [0.34, 0.88]] },
  { z: 2.8, out: [[0, 0.12], [0.03, 0.2], [0.04, 0.48], [0.04, 0.85], [0.07, 1.02]] },
];
/** The boat from afar. */
function plain(p: Plain): void {
  p.hull(RIBS, { y: 0.45, in: 0.2, looks: [0.2, 0.9, 0.2] });
  p.post([0, 0.45, 0.55], [0, 5.75, 0.55], 0.2, 4, [0.2, 1.8, 0.6]);
  p.post([0, 0.82, 2.2], [0, 1.36, 3.74], 0.13, 3, [0.1, 1.2, 3.3]);
  p.post([0, 1.18, 0.6], [0, 1.18, -2.1], 0.12, 3, [0.2, 1.15, -0.6]);
  // The big sail with its red band and its sun.
  const rows = [[1.2, -1.95], [2.63, -1.12], [3.35, -0.7], [5.5, 0.55]] as const, FORE = 0.55;
  rows.slice(0, 3).forEach(([y, z], i) => {
    const [up, back] = rows[i + 1]!, half = (a: number): number => (a + FORE) / 2, looks = [0, (y + up) / 2, FORE - 0.12] as const, both = 0.03;
    p.face([[0, y, z], [0, y, half(z)], [0, up, half(back)], ...(i < 2 ? [[0, up, back] as const] : [])], { looks, both });
    p.face([[0, y, half(z)], [0, y, FORE], [0, up, FORE], ...(i < 2 ? [[0, up, half(back)] as const] : [])], { looks, both });
  });
  p.face(Array.from({ length: 6 }, (_, i) => { const a = (i * Math.PI) / 3; return [0, 2.3 + 0.42 * Math.sin(a), -0.4 + 0.42 * Math.cos(a)] as const; }), { both: 0.09, looks: [0.1, 2.3, -0.4] });
  p.face([[0, 1.05, 0.8], [0, 1, 3], [0, 3.2, 1.65], [0, 4.9, 0.6]], { both: 0.03 });
  p.face([[0, 5.7, -0.35], [0, 5.62, 0.55], [0, 6.02, 0.55], [0, 5.94, -0.35]], { both: 0.03 });
  p.face([[0, 5.78, -1.25], [0, 5.7, -0.35], [0, 5.94, -0.35], [0, 5.86, -1.25]], { both: 0.03 });
  p.face([[0, -0.44, -2.89], [0, -0.44, -2.42], [0, 0.54, -2.42], [0, 0.54, -2.75]], { both: 0.05 });
}
/** Only the hull has more triangles than this. */
const HULL = 1_000;
const PAINTS_APART = 4, SIZE = 64, SAMPLES = 48;
/** The picture is a ramp: across, how much light gets to a corner, and down, how much of an edge it is. Below that it is white. */
const RAMP = 44;

const recipe: HeroRecipe<Room> = {
  name: 'Boat',
  // The game notes its look on the page as it loads.
  imports: `
import 'data:text/javascript,document.documentElement = { dataset: {} };';
export { BoatView } from './src/render/boatView';
export { KIT_BAKE } from './src/render/kit/bakeLook';
export { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
export { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';`,

  async make(room, folder): Promise<Hero> {
    const at = (name: Bone): number => BONES.findIndex((b) => b[0] === name), stands = BONES.map((b) => new Vector3(b[2], b[3], b[4]));
    const parents = BONES.map((b) => (b[1] ? at(b[1]) : -1));
    const rest: HeroBone[] = BONES.map((b, i) => ({ name: b[0], parent: parents[i]!, move: stands[i]!.clone().sub(parents[i]! < 0 ? new Vector3() : stands[parents[i]!]!), turn: new Quaternion(), scale: new Vector3(1, 1, 1), inverse: new Matrix4().makeTranslation(stands[i]!.clone().negate()) }));

    // ---- the surface: every colour of the game is a paint, and its baked shade a place in the ramp
    const { aoFloor, aoCool, edge, edgeAdd } = room.KIT_BAKE, paints: HeroPaint[] = [], picture = ramp(aoFloor, aoCool, edge);
    const paintOf = (c: readonly number[]): number => {
      // As one sees them, near ones are one: the game mottles its boards by a hair.
      let i = paints.findIndex((p) => p.colour.every((v, k) => Math.abs(Math.sqrt(v / (1 + edge)) - Math.sqrt(c[k]!)) < 0.022));
      if (i < 0) { i = paints.length; paints.push({ name: `colour ${i + 1}`, colour: c.map((v) => v * (1 + edge)) as [number, number, number] }); }
      return i;
    };
    type Held = readonly (readonly [Bone, number])[];
    interface Corner { at: Vector3; normal: Vector3; colour: readonly number[]; light: number; edge: number; held: Held }
    const corners: Corner[][] = [], add = (three: Corner[]): void => { corners.push(three); };

    const glb = Uint8Array.from(readFileSync(join(folder, 'public/models/kit/port.glb'))).buffer, { scene } = await new room.GLTFLoader().setMeshoptDecoder(room.MeshoptDecoder).parseAsync(glb, '');
    scene.updateMatrixWorld(true);
    let hull: Mesh | undefined;
    scene.traverse((o) => { if ((o as Mesh).isMesh && (o.name || o.parent?.name) === 'sandpiper-hull') hull = o as Mesh; });
    if (!hull) throw new Error("The game's kit has no 'sandpiper-hull'");
    for (const three of trianglesOf(hull.geometry)) add(three.map((v) => ({ at: v.at.applyMatrix4(hull!.matrixWorld), normal: v.normal, colour: v.colour, light: v.bake[0]!, edge: v.bake[1]!, held: [['hull', 1]] })));

    const view = new room.BoatView({});
    /** One of the game's own small meshes, `from` the place where it hangs. `cloth`: seen from both sides, and drawn by more than one bone. */
    const part = (mesh: Point[][], from: Vector3, held: (three: Vector3[]) => { held: Held; flat?: number }[], cloth: (three: Vector3[]) => boolean = () => false, thickness: (three: Vector3[]) => number = () => CLOTH): void => {
      const known = new Set<string>();
      for (const three of mesh) {
        // Some are there twice, turned the other way.
        const key = three.map((v) => v.at.toArray().map((x) => x.toFixed(3)).join()).sort().join(' '), both = cloth(three.map((v) => v.at)), thick = thickness(three.map((v) => v.at));
        if (both && known.has(key)) continue;
        known.add(key);
        const by = held(three.map((v) => v.at.clone())), one = three.map((v, i): Corner => ({ at: v.at.clone().add(from).setX(v.at.x + from.x - (by[i]!.flat ?? 0)), normal: v.normal, colour: v.colour, light: 1, edge: 0, held: by[i]!.held }));
        if (!both) { add(one); continue; }
        // Cloth hangs flat between its two sides, which are a little apart. Each is lit as if it bulged that way.
        const [a, b, c] = one.map((v) => v.at), side = Math.sign(b!.clone().sub(a!).cross(c!.clone().sub(a!)).x) || 1, facing = one.map((v) => ({ ...v, normal: v.normal.clone().multiplyScalar(Math.sign(v.normal.x) || 1) }));
        const left = side > 0 ? facing : [facing[0]!, facing[2]!, facing[1]!], right = [left[0]!, left[2]!, left[1]!].map((v) => ({ ...v, normal: v.normal.clone().setX(-v.normal.x) }));
        const apart = (three: Corner[], by: number): Corner[] => three.map((v) => ({ ...v, at: v.at.clone().setX(v.at.x + by) }));
        add(apart(left, thick)); add(apart(right, -thick));
      }
    };
    /** How far out the main sail stands at a height and a length, as a part of the most. */
    const bulge = (p: Vector3): { out: number; up: number } => {
      const up = Math.max(0, Math.min(1, (p.y - MAIN.foot) / MAIN.high)), along = up > 0.999 ? 0 : Math.max(0, Math.min(1, -p.z / (MAIN.long * (1 - up))));
      return { out: Math.sin(along * Math.PI * 0.85) * Math.sin(Math.min(1, up * 1.1 + 0.12) * Math.PI) * (1 - up * 0.4), up };
    };
    const isSail = (three: Vector3[]): boolean => three.every((p) => p.y > MAIN.foot - 1e-3 && Math.abs(p.x - bulge(p).out * MAIN.out) < 2e-3), isBoom = (three: Vector3[]): boolean => three.every((p) => p.y < 0.2);
    // The bones that draw cloth do it by half, twice as far, so that all weights fit into one.
    const drawn = (out: number, up: number, [side, down]: [Bone, Bone], by: Bone): Held => [[side, out / 2], [down, up / 2], [by, 1 - out / 2 - up / 2]];
    // The sun is sewn on in small pieces, so that it bends with the cloth.
    const sail = trianglesOf(view.sail.geometry).flatMap((t) => { const at = t.map((v) => v.at); return isSail(at) || isBoom(at) ? [t] : quarters(t).flatMap(quarters); });
    const cloth = sail.map((t) => t.map((v) => v.at)).filter((t) => !isBoom(t) && isSail(t));
    /** How far out the cloth is at a place, as its flat pieces have it. */
    const onCloth = (p: Vector3): number => {
      for (const [a, b, c] of cloth) {
        const side = (q: Vector3, r: Vector3, o: Vector3): number => (r.y - q.y) * (o.z - q.z) - (r.z - q.z) * (o.y - q.y), all = side(a!, b!, c!), [u, v, w] = [side(b!, c!, p) / all, side(c!, a!, p) / all, side(a!, b!, p) / all];
        if (Math.min(u!, v!, w!) > -1e-6) return u! * bulge(a!).out + v! * bulge(b!).out + w! * bulge(c!).out;
      }
      return bulge(p).out;
    };
    part(sail, stands[at('boom')]!, (three) => {
      if (isBoom(three)) return three.map(() => ({ held: [['boom', 1]] }));
      // The sun on it goes as the cloth under it does, on both sides.
      return three.map((p) => { const b = isSail(three) ? bulge(p) : { out: onCloth(p), up: bulge(p).up }; return { held: drawn(b.out, b.up, ['sail out', 'sail down'], 'boom'), flat: isSail(three) ? b.out * MAIN.out : p.x }; });
    }, (three) => !isBoom(three), (three) => (isSail(three) ? CLOTH : SUN));
    part(trianglesOf(view.jib.geometry), new Vector3(), (three) => three.map((p) => { const up = Math.max(0, Math.min(1, (p.y - JIB.tack.y) / (JIB.top.y - JIB.tack.y))), out = Math.max(0, p.x / JIB.out); return { held: drawn(Math.min(1, out), up, ['jib out', 'jib down'], 'hull'), flat: p.x }; }), () => true);
    part(trianglesOf(view.flag.geometry), stands[at('pennant 1')]!, (three) => three.map((p) => { const k = Math.min(2, Math.max(0, -p.z / 0.5 - 0.5)), i = Math.min(1, Math.floor(k)), names = ['pennant 1', 'pennant 2', 'pennant 3'] as const; return { held: [[names[i]!, 1 - (k - i)], [names[i + 1]!, k - i]] }; }), () => true);
    part(trianglesOf(view.rudder.geometry), stands[at('helm')]!, (three) => three.map(() => ({ held: [['helm', 1]] })));
    // The game lays the tiller to the hand each time. Here it lies there, and the hand goes with it.
    const hand = stands[at('rein right')]!.clone().sub(stands[at('helm')]!), lay = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), hand.clone().normalize()), long = hand.length() + 0.05;
    const tiller = view.tiller.geometry;
    tiller.scale(1, 1, long).applyQuaternion(lay);
    part(trianglesOf(view.tiller.geometry), stands[at('helm')]!, (three) => three.map(() => ({ held: [['helm', 1]] })));

    // Corners that are alike in all are one.
    const list: Corner[] = [], index: number[] = [], found = new Map<string, number>();
    for (const v of corners.flat()) {
      const key = [...v.at.toArray().map((x) => x.toFixed(4)), ...v.normal.toArray().map((x) => x.toFixed(2)), paintOf(v.colour), v.light.toFixed(2), v.edge.toFixed(2), v.held.map(([b, w]) => b + w.toFixed(3)).join()].join(' ');
      let i = found.get(key);
      if (i === undefined) { i = list.length; found.set(key, i); list.push(v); }
      index.push(i);
    }
    const whole = { surface: blank(list.length), index: Uint32Array.from(index) };
    list.forEach((v, i) => {
      const s = whole.surface;
      s.position.set(v.at.toArray(), i * 3); s.normal.set(v.normal.clone().normalize().toArray(), i * 3);
      s.uv.set([(0.5 + v.light * (SIZE - 1)) / SIZE, (0.5 + v.edge * (RAMP - 1)) / SIZE], i * 2);
      s.finish.set([0, 0.85, 0], i * 3); s.paint[i] = paintOf(v.colour);
      const held = v.held.filter((h) => h[1] > 1e-4).sort((a, b) => b[1] - a[1]), all = held.reduce((sum, h) => sum + h[1], 0);
      held.forEach(([b, w], k) => { s.bones[i * 4 + k] = at(b); s.weights[i * 4 + k] = w / all; });
    });
    console.log(`  ${paints.length} colours, ${index.length / 3} triangles with ${list.length} corners; the edges' last light of ${edgeAdd} is left out`);

    // Thinned out as one, a mast becomes a flat strip and a hull gets dents. So each part is thinned by itself, what is slim stays
    // as it is, and what is small is left out.
    const pieces = partsOf(whole);
    // The kit's thinning doesn't know paints and would draw one colour out into the next: in place of the ramp it gets the paint, as something dear.
    const dear = { ...whole.surface, uv: Float32Array.from(whole.surface.uv, (v, i) => (i % 2 ? v : whole.surface.paint[i >> 1]! * PAINTS_APART)) };
    const farther = async (l: Farther): Promise<HeroLevel> => {
      const index: number[] = []; let error = 0;
      for (const p of pieces) {
        const n = p.index.length / 3; if (p.long < l.least) continue;
        // The hull is one skin inside and out, and thinned one comes through the other. The sun on the sail gets ragged.
        const cloth = BONES[whole.surface.bones[p.index[0]! * 4]!]![0] !== 'hull', want = n > HULL ? n : Math.max(l.few, Math.round(n * (cloth ? FARTHER.part : l.part))); if (n <= want) { index.push(...p.index); continue; }
        const made = await lighter(dear, p.index, rest, want, true); index.push(...made.index); error = Math.max(error, made.error);
      }
      return { index: Uint32Array.from(index), error };
    };
    const levels: HeroLevel[] = [{ index: whole.index, error: 0 }, await farther(FARTHER), await farther(CROWD)];
    levels[2]!.error = Math.max(levels[2]!.error, levels[1]!.error * 1.5);
    const last = new Plain({ ...whole, kind: (v) => whole.surface.paint[v]! }); plain(last);
    const far = last.behind(levels), { surface, levels: light } = tidy(far.surface, far.levels);

    // ---- the movements
    /** What of it isn't at rest. `side`: 1 the sail stands out to the left, -1 to the right, 0 amidships. */
    interface Trim { full: number; side: number; helm: number; turn: [number, number, number]; wave: number; flutter: number }
    const shot = (t: Trim): Shot => {
      const all = rest.map((b) => ({ move: b.move.clone(), turn: b.turn.clone() })), bone = (n: Bone): Shot[number] => all[at(n)]!, w = t.wave;
      bone('hull').turn.setFromEuler(new Euler(...t.turn, 'YXZ'));
      bone('helm').turn.setFromAxisAngle(new Vector3(0, 1, 0), t.helm);
      const luff = 1 + 0.05 * Math.sin(3 * w) * (1 - t.full), out = t.side * (0.25 + t.full * 0.9) * luff;
      bone('boom').turn.setFromEuler(new Euler(LIFTS * (1 - Math.abs(t.side)), -t.side * SWING + 0.03 * Math.sin(w), 0, 'YXZ'));
      bone('sail out').move.x += 2 * MAIN.out * out;
      // Half furled it hangs lower on the mast, as in the game.
      bone('sail down').move.y -= 2 * MAIN.high * (0.7 - 0.7 * Math.min(1, t.full));
      const hangs = 1 - Math.min(1, Math.max(0, (t.full - 0.15) / 0.25)), foot = JIB.tack.clone().lerp(JIB.clew, 0.5);
      bone('jib out').move.x += 2 * JIB.out * t.side * (0.3 + t.full * 0.9) * (1 - hangs);
      bone('jib down').move.addScaledVector(foot.sub(JIB.top), 2 * hangs * 0.96);
      (['pennant 1', 'pennant 2', 'pennant 3'] as const).forEach((n, i) => bone(n).turn.setFromAxisAngle(new Vector3(0, 1, 0), t.side * SWING * (i ? 0 : 0.5) + (0.12 + 0.1 * i) * Math.sin(t.flutter * w - i * 1.5)));
      return all;
    };
    const clips: HeroClip[] = [], still: Trim = { full: FULL.fast, side: 0, helm: 0, turn: [0, 0, 0], wave: 0, flutter: 0 };
    const film = (count: number, of: (wave: number) => Partial<Trim>): Shot[] => Array.from({ length: count }, (_, i) => { const wave = (2 * Math.PI * i) / count; return shot({ ...still, wave, ...of(wave) }); });
    // The water lifts it: the page does that. Here it only rolls and nods a little on top.
    clips.push(clipOf({ name: 'idle', drive: 'time', seconds: 6, speed: 0, from: 0 }, film(SAMPLES * 2, (w) => ({ full: FULL.rest, flutter: 5, turn: [0.014 * Math.sin(w + 1), 0, 0.026 * Math.sin(2 * w)] })), rest));
    for (const [name, speed, stride, full] of SAILS) clips.push(clipOf({ name, drive: 'stride', seconds: stride / speed, speed, from: 0, strides: 1, stride, feet: [0, 0.5, 0.5, 0] }, film(SAMPLES, (w) => ({ full, flutter: 4, turn: [-0.05 * (speed / 13) + 0.022 * Math.sin(w), 0, 0.014 * Math.sin(w + 2)] })), rest));
    // Added to those, by how far the helm is over, and by the side that the wind comes from. The boom swings out and the sails fill to the other side.
    const zero = shot(still), pair = (name: string, of: Partial<Trim>): void => {
      const there = shot({ ...still, ...of }), shots: Shot[] = [there.map((b, i) => ({ move: b.move.clone().sub(zero[i]!.move), turn: zero[i]!.turn.clone().invert().multiply(b.turn) }))];
      clips.push(clipOf({ name, drive: 'time', seconds: 1, speed: 0, added: true }, shots, rest));
    };
    pair('turn left', { helm: -HELM }); pair('turn right', { helm: HELM });
    pair('sail left', { side: 1 }); pair('sail right', { side: -1 });

    return { name: recipe.name, tall: tallOf(whole.surface, rest), bones: rest, paints: usedPaints(surface, paints), surface, levels: light, clips, picture: writeWebp(picture, 100) };
  },
};
export default recipe;

interface Point { at: Vector3; normal: Vector3; colour: number[]; bake: number[] }
/** A mesh of the game, triangle by triangle. */
function trianglesOf(g: BufferGeometry): Point[][] {
  const get = (name: string): BufferAttribute | undefined => g.getAttribute(name) as BufferAttribute | undefined, [position, normal, colour, bake] = ['position', 'normal', 'color', '_bake'].map(get), count = g.index?.count ?? position!.count;
  const point = (k: number): Point => { const v = g.index ? g.index.getX(k) : k, three = (a: BufferAttribute): number[] => [a.getX(v), a.getY(v), a.getZ(v)]; return { at: new Vector3(...three(position!)), normal: new Vector3(...three(normal!)).normalize(), colour: three(colour!), bake: bake ? three(bake) : [1, 0, 0] }; };
  return Array.from({ length: count / 3 }, (_, t) => [point(t * 3), point(t * 3 + 1), point(t * 3 + 2)]);
}

/** What hangs together, and how long it is from corner to corner. */
function partsOf({ surface, index }: { surface: HeroSurface; index: Uint32Array }): { index: Uint32Array; long: number }[] {
  const at = (v: number): Vector3 => new Vector3().fromArray(surface.position, v * 3), key = (v: number): string => at(v).toArray().map((x) => x.toFixed(4)).join(), up = new Map<string, string>();
  const top = (k: string): string => { let r = k; while (up.get(r)! !== r) r = up.get(r)!; up.set(k, r); return r; }, keys = [...index].map(key), found = new Map<string, number[]>();
  for (const k of keys) up.set(k, k);
  for (let t = 0; t < keys.length; t += 3) for (const k of [keys[t + 1]!, keys[t + 2]!]) up.set(top(k), top(keys[t]!));
  index.forEach((v, i) => { const k = top(keys[i - (i % 3)]!); found.set(k, [...(found.get(k) ?? []), v]); });
  return [...found.values()].map((list) => { const low = at(list[0]!), high = at(list[0]!); for (const v of list) { low.min(at(v)); high.max(at(v)); } return { index: Uint32Array.from(list), long: high.distanceTo(low) }; });
}

/** Four triangles in the place of one. */
function quarters([a, b, c]: Point[]): Point[][] {
  const half = (p: Point, q: Point): Point => ({ ...p, at: p.at.clone().lerp(q.at, 0.5), normal: p.normal.clone().add(q.normal).normalize() }), [ab, bc, ca] = [half(a!, b!), half(b!, c!), half(c!, a!)];
  return [[a!, ab, ca], [ab, b!, bc], [ca, bc, c!], [ab, bc, ca]].map((t) => t.map((v) => ({ ...v, at: v.at.clone() })));
}

/** What the game's baked shade does to a colour: darker and cooler in corners, lighter on edges. */
function ramp(floor: number, cool: readonly number[], edge: number): Pixels {
  const data = new Uint8Array(SIZE * SIZE * 4).fill(255), shown = (v: number): number => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
  for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
    const light = i / (SIZE - 1), rim = Math.min(1, j / (RAMP - 1)), o = (j * SIZE + i) * 4;
    // The paints are lighter by the most that an edge can be, so that it fits into a picture.
    const plain = j > RAMP + 6;
    for (let k = 0; k < 3; k++) data[o + k] = plain ? 255 : shown(Math.min(1, ((floor + (1 - floor) * light) * (1 - (1 - light) * (1 - cool[k]!)) * (1 + rim * edge)) / (1 + edge)));
  }
  return { width: SIZE, height: SIZE, data } as Pixels;
}
