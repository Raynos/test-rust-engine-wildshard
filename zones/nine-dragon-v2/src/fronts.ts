// The fronts of the plain city's houses (the room: src/fronts): every window, balcony, cage, awning, shutter, shop and door of its walls. The room draws them anew round whoever walks there;
// here every one is drawn once too, and sorted by what the room's own number makes of it (src/builds.ts). Of each build a form or a few are kept, and copies of them
// hang on the walls, in their own paint and their own width and depth, for whoever is within some 20 m. Farther off they are plain boxes (src/flats.ts), whose glass stays when the copies come.
// A wall keeps its own face and has no holes: what the room sets back into the wall stands a hand's breadth before it, in a frame.
import { Color, InstancedMesh, Matrix4, Vector3, type BufferGeometry, type Group, type Material } from 'three';
import { castsShadow, far, throwsShade } from '@engine2/sdk';
import { lookOf, sorted, type Look } from './builds.ts';
import { EDGE, shapesOf, type LeafPicture, type Stuff } from './convert.ts';
import { piecesOf, plainer, type Piece } from './dressed.ts';
import { bayOf } from './overstairs.ts';
import { hasFronts, room, type City } from './room.ts';
import { NEAR } from './leaves.ts';

/** a build that fewer copies have goes to the one most like it, and the more triangles it has the more copies it needs; copies for a second form of it, and for each one more; forms at most; m a front's hole is deep here at most */
const LEAST = 12, HEAVY = 12, MANY = 250, MOST = 3, DEEP = .08, /* and so wide is the frame round it: twice both, each window looked as if it had two, one in the other */ ROUND = .045;
/** bytes that a triangle and a copy take in the file, about */
const TRIANGLE = 13, COPY = 10;
/** of what looks different nearly every time (a lit doorway): forms in all, and copies that are enough for one */
const RICH = 60, FEW = 2;
const NIGHT = { scan: 'plain', tint: [.012, .012, .014] }, FRAME = { scan: 'metal-sheet', tint: [.55, .55, .55], wet: .5, grime: 1 };
/** m: the copies begin to thin out here, and are gone there. The boxes of src/flats.ts still stand before them then (shaders/front.ts, COMES) */
const LEAVES = NEAR;
interface Want { is: string; key: string; at: Matrix4; draw: (b: any) => void; size: readonly [number, number]; /** the light behind its glass */ behind?: { lit: number; colour: readonly [number, number, number]; room: number }; seed: number; frame: boolean; /** as the room draws it: its box and its words */ box?: Float32Array; boards?: any[] }
const half = (v: number): number => Math.round(v * 2.5);

/** m: nobody looks out of a wall from less far before it */ const BACK = .1;
/** Does this triangle look at the wall right behind it? Its skin has one side, so no eye before the wall sees it */
function toWall(g: BufferGeometry, a: number, b: number, c: number): boolean {
  const P = g.getAttribute('position'), x = (i: number): number => P.getX(i) - P.getX(a), y = (i: number): number => P.getY(i) - P.getY(a), z = (i: number): number => P.getZ(i) - P.getZ(a); if (Math.max(P.getZ(a), P.getZ(b), P.getZ(c)) > BACK) return false;
  const nx = y(b) * z(c) - z(b) * y(c), ny = z(b) * x(c) - x(b) * z(c), nz = x(b) * y(c) - y(b) * x(c); return nz < -.999 * Math.hypot(nx, ny, nz);
}
export function fronts(city: City, into: Group, materials: Record<Stuff, Material>, leaves: LeafPicture, boards: any[], within: (x: number, y: number, z: number) => boolean = () => true): Record<string, number> {
  plainer(); const told: Record<string, number> = {}, tell = (k: string, n = 1): void => { told[k] = (told[k] ?? 0) + n; }, all = new Map<string, Want[]>(), walls = (b: any): boolean => city.kind(b) === 'wall';
  const list = new room.CityFronts(room.packFronts(city.solids, undefined, new Set(), room.feetOf(city.solids, walls))), turn = new Matrix4(), rooms = room.ROOMS as Record<string, number>;
  const want = (w: Want): void => { const l = all.get(w.key); if (l) l.push(w); else all.set(w.key, [w]); tell(w.is); };
  const built = new Set(city.solids.flatMap((b) => (b.paint && hasFronts(city, b) ? [room.nameOf(b)] : [])));
  for (const cell of list.cells) for (const f of list.in(cell)) {
    if (!built.has(room.keyOf(f))) { tell('fronts only painted'); continue; }
    const frame = new Matrix4().makeRotationY(f.turn * Math.PI / 180).setPosition(f.at[0], f.at[1], f.at[2]), edge = (x: number): boolean => { const a = f.turn * Math.PI / 180, r = 1.4; return Math.max(Math.abs(f.at[0] + x * Math.cos(a)), Math.abs(f.at[2] - x * Math.sin(a))) > EDGE - r; }, place = (x: number, y: number, z = 0): Matrix4 => frame.clone().multiply(turn.makeTranslation(x, y, z)); tell('fronts');
    for (const own of f.bays) {
      const b = bayOf(f, own);
      if (edge(b.x) || edge(b.x + b.wide)) continue; const m0 = place(b.x + b.wide / 2, b.y + b.high / 2).elements; if (!within(m0[12]!, m0[13]!, m0[14]!)) continue;
      const here = { level: 0 as 0 | 1, deep: .3, out: f.reach, up: b.y, street: !!b.walk, phone: false, wall: NIGHT }; tell('bays');
      if (b.fill.is !== 'wall' && b.fill.is !== 'own') {
        const fill = b.fill, [x, y] = room.jointOf(b), [wide, high] = b.hole ? [b.hole.wide, b.hole.high] : [b.wide, b.high], kind = fill.kind ?? fill.rail ?? fill.trade ?? (fill.is === 'door' ? (fill.home || fill.to ? 'open' : fill.lit > 0 ? 'lit' : 'shut') : fill.is === 'shutter' ? (fill.up > .04 ? 'up' : 'down') : ''), level = fill.is === 'shop' || (fill.is === 'door' && kind === 'open') ? 1 : 0, how = { ...here, level };
        const q = fill.behind, room_ = q ? rooms[q.home] : fill.is === 'door' ? rooms.corridor : undefined;
        want({ is: fill.is, key: `${fill.is} ${kind} ${half(wide)} ${half(high)}`, at: place(x, y), size: [wide, high], seed: b.seed, frame: !!b.hole, draw: (block) => room.fillerOf(fill.is)?.(block, fill, b, how), behind: q ? { lit: q.lit && .25 + .75 * q.lit, colour: q.hue, room: room_! + (q.somebody ? 0 : 0) } : undefined });
      }
      for (const it of b.hung) want({ is: it.is, key: `${it.is} ${half(it.wide)} ${half(it.high)} ${half(it.out)} ${it.is === 'board' ? `${it.word ?? it.trade} ${!!it.lit}` : ''}`, at: place(b.x + b.wide / 2 + it.x, b.y + it.y), size: [it.wide, it.high], seed: it.seed, frame: false, draw: (block) => room.hangerOf(it.is)?.(block, it, b, here) });
    }
  }
  const drawn = (w: Want): any => { const block = new room.Block(); w.draw(block); return block; }, kindOf = (key: string, w: Want): string => `${w.is} ${w.is === 'board' ? '' : key.split(' ')[1]!.replace(/^\d+$/, '')}`;
  interface Build { key: string; kind: string; list: Want[]; looks: Look[]; own: number }
  const bare: Want[] = [], builds: Build[] = []; for (const [key, l] of all) {
    const by = new Map<string, Build>(); for (const w of l) {
      let block: any; try { block = drawn(w); } catch (e) { tell(`failed ${w.is}`); if (process.env.NINE_TELL) console.log(key, String(e).slice(0, 160)); continue; }
      const look = lookOf(piecesOf(block, key)); w.box = look.box; w.boards = [...block.walls.boards]; if (!look.triangles) { bare.push(w); tell(`${w.boards.length ? 'only words' : 'nothing drawn'}: ${w.is}`); if (process.env.NINE_TELL) console.log('no triangles', key, w.boards.length); continue; }
      let b = by.get(look.build); if (!b) by.set(look.build, (b = { key, kind: kindOf(key, w), list: [], looks: [], own: 0 })); b.list.push(w); b.looks.push(look);
    }
    // A few paints on many copies are cheaper as forms of their own than as one more mesh that each copy brings its paint to
    for (const b of by.values()) {
      const paints = new Map<string, Build>(); b.list.forEach((w, i) => { const k = b.looks[i]!.paint.join(); let q = paints.get(k); if (!q) paints.set(k, (q = { ...b, list: [], looks: [] })); q.list.push(w); q.looks.push(b.looks[i]!); });
      if (paints.size > 1 && (paints.size - 1) * b.looks[0]!.triangles * TRIANGLE < b.list.length * COPY) builds.push(...paints.values()); else builds.push(b);
    }
  }
  // What few copies have goes to the build most like it: of its own size if there is one, else of the size next to it
  const kinds = new Map<string, Build[]>(); for (const b of builds) { const l = kinds.get(b.kind); if (l) l.push(b); else kinds.set(b.kind, [b]); }
  const kept: Build[] = []; for (const l of kinds.values()) {
    l.sort((a, b) => b.list.length - a.list.length); let stay = l.filter((b) => b.list.length >= Math.max(LEAST, b.looks[0]!.triangles / HEAVY)); if (stay.reduce((n, b) => n + b.list.length, 0) < l.reduce((n, b) => n + b.list.length, 0) / 2) stay = l.filter((b, i) => i < RICH && (b.list.length >= FEW || i < RICH / 4));
    if (!stay.length) stay = l.slice(0, 1); for (const b of stay) b.own = b.list.length; kept.push(...stay); const is = new Set(stay);
    for (const b of l) if (!is.has(b)) { const s = b.list[0]!.size, off = (o: Build): number => { const q = o.list[0]!.size; return Math.abs(Math.log(q[0] / s[0])) + Math.abs(Math.log(q[1] / s[1])) + Math.abs(Math.log(o.looks[0]!.triangles / b.looks[0]!.triangles)) + (o.key === b.key ? 0 : .5); }; let best = stay[0]!; for (const o of stay) if (off(o) < off(best)) best = o; best.list.push(...b.list); tell('of a build like theirs', b.list.length); if (process.env.NINE_TELL) tell(`other build ${b.kind}`, b.list.length); }
  }
  if (process.env.NINE_TELL) for (const [k, l] of kinds) console.log('builds', k, l.length, 'triangles in each', Math.round(l.reduce((v, b) => v + b.looks[0]!.triangles, 0) / l.length), 'copies held by the first 5, 10, 20, 40, 80, 160', [5, 10, 20, 40, 80, 160].map((n) => l.slice(0, n).reduce((v, b) => v + (b.own || b.list.length), 0)).join(' '), 'of', l.reduce((v, b) => v + (b.own || b.list.length), 0));
  tell('builds', builds.length); tell('builds kept', kept.length);
  const p = new Vector3(), x = new Vector3(), y = new Vector3(), white = new Color(1, 1, 1), dye = new Color(), e1 = new Vector3(), e2 = new Vector3();
  for (const { key, list: l, looks, own } of kept) {
    const first = piecesOf(drawn(l[0]!), key), sums = first.map((q) => { const P = q.geometry.getAttribute('position'), ix = q.geometry.index!.array, s = new Float64Array(P.count + 1); for (let i = 0; i < ix.length; i += 3) { p.fromBufferAttribute(P, ix[i]!); e1.fromBufferAttribute(P, ix[i + 1]!).sub(p); e2.fromBufferAttribute(P, ix[i + 2]!).sub(p); s[ix[i]! + 1]! += e1.cross(e2).length() / 2; } for (let i = 0; i < P.count; i++) s[i + 1]! += s[i]!; return s; });
    const area = (from: number, to: number): number => { const s = sums[from >> 16]!, end = to >= ((from >> 16) + 1) * 65536 ? s.length - 1 : to & 65535; return s[end]! - s[from & 65535]!; };
    const many = Math.min(MOST, 1 + Math.floor(own / MANY)), by = sorted(looks.slice(0, own), area, many, (i) => { const e = l[i]!.at.elements; return [e[12]!, e[13]!, e[14]!]; });
    by.forms.forEach((lead_, f) => {
      const lead = l[lead_]!, block = drawn(lead), s = block.walls, mine = l.flatMap((_, i) => ((i < own ? by.form[i] : i % by.forms.length) === f ? [i] : [])), was = new Map(piecesOf(drawn(lead), key).map((q, k) => [q.skin, { k, n: q.geometry.getAttribute('position').count }])), low = Math.min(0, lead.box![2]!);
      // round a hole a frame, for here it has no wall to lie in. Its glass and the room behind it are those of src/flats.ts
      const deep = lead.frame ? Math.min(DEEP, -low) : 0, k = low < 0 ? deep / -low : 1; // (what lies in the wall is squeezed into the frame; what stands before it only moves)
      if (deep > .03) { const [w, h] = lead.size; for (const e of [-1, 1]) s.box([e < 0 ? -w / 2 - ROUND : w / 2, -.02, 0], [e < 0 ? -w / 2 : w / 2 + ROUND, h + ROUND, deep], FRAME, { skip: 'z' }); s.box([-w / 2, h, 0], [w / 2, h + ROUND, deep], FRAME, { skip: 'zxX' }); }
      const pieces = piecesOf(block, key);
      for (const piece of pieces) { const a = piece.geometry.getAttribute('position'); for (let i = 0; i < a.count; i++) { const z = a.getZ(i); a.setZ(i, z < 0 ? (z - low) * k + .012 : z > deep ? z : Math.max(z, .004)); } if (piece.skin === 'scan' && deep > .03) for (let i = 0; i < a.count; i++) if (a.getZ(i) < .012) a.setZ(i, .012); piece.laid = []; }
      // What it wears of its own, and by itself what goes by the copy: white there, and each copy brings the paint
      const parts: Piece[][] = [[], ...by.share.map((): Piece[] => [])]; for (const q of pieces) {
        const known = was.get(q.skin), ix = q.geometry.index!.array, lots: number[][] = parts.map(() => []); for (let i = 0; i < ix.length; i += 3) { if (q.skin === 'scan' && toWall(q.geometry, ix[i]!, ix[i + 1]!, ix[i + 2]!)) { tell('backs left out'); continue; } lots[known && ix[i]! < known.n ? by.dyeOf(known.k, ix[i]!) : 0]!.push(ix[i]!, ix[i + 1]!, ix[i + 2]!); }
        lots.forEach((lot, d) => { if (!lot.length) return; const g = q.geometry.clone(); g.setIndex(lot); if (d) { const c = g.getAttribute('aTint'); for (const i of new Set(lot)) { const w = by.paintOf(known!.k, i); for (let a = 0; a < 3; a++) c.array[i * 4 + a] = w[a]!; } } parts[d]!.push({ ...q, geometry: g }); });
      }
      const L = lead.box!, [thin, gone] = LEAVES, places = mine.map((i) => { const w = l[i]!, B = w.box!, fit = (a: number): readonly [number, number] => { const from = L[a + 3]! - L[a]!, to = B[a + 3]! - B[a]!, by_ = from > .03 && to > .03 ? to / from : 1; return [by_, B[a]! - L[a]! * by_]; };
        // (a hole stays on its glass; what hangs before a wall is as wide, tall and deep as the room draws it)
        const [sx, x0] = w.frame && w.is !== 'balcony' ? [w.size[0] / lead.size[0], 0] : fit(0), [sy, y0] = w.frame ? [w.size[1] / lead.size[1], 0] : fit(1), sz = L[5]! > .05 && B[5]! > .05 ? Math.min(2, Math.max(.5, B[5]! / L[5]!)) : 1;
        return w.at.clone().multiply(new Matrix4().makeTranslation(x0, y0, 0)).multiply(new Matrix4().makeScale(sx, sy, sz)); });
      parts.forEach((part, d) => { if (!part.length) return; for (const [stuff, g] of shapesOf(part, leaves)) { if (!g.index!.count) continue; const mesh = new InstancedMesh(g, materials[stuff], mine.length); mine.forEach((i, n) => { const c = d ? by.share[d - 1]! : null, o = (i < own ? i : i % own) * 3; mesh.setMatrixAt(n, places[n]!); mesh.setColorAt(n, c ? dye.setRGB(c[o]!, c[o + 1]!, c[o + 2]!) : white); }); far(mesh, 'none', { thin, gone }); throwsShade(mesh, false); castsShadow(mesh, false); mesh.name = `front ${key} ${looks[0]!.build.slice(0, 4)}${f} ${stuff}${d || ''}`; into.add(mesh); tell('shapes'); tell('stored', g.index!.count / 3); tell('placed', g.index!.count / 3 * mine.length); tell('copies', mine.length); } });
      tell('forms');
    });
  }
  // Everyone's words are its own
  for (const w of [...bare, ...kept.flatMap((b) => b.list)]) { const low = Math.max(-9, Math.min(0, w.box![2]!)), deep = w.frame ? Math.min(DEEP, -low) : 0, k = low < 0 ? deep / -low : 1; for (const q of w.boards ?? []) { p.set(q.at[0], q.at[1], q.at[2] < 0 ? (q.at[2] - low) * k + .012 : q.at[2]).applyMatrix4(w.at); x.set(...(q.right as [number, number, number])).transformDirection(w.at); y.set(...(q.up as [number, number, number])).transformDirection(w.at); boards.push({ ...q, at: p.toArray(), right: x.toArray(), up: y.toArray(), near: true }); tell('words'); } }
  return told;
}
