// What the room's city sets out where no district does it: the cable cars on their ropes, the cars of the lifts, the lamps over the great tower's landings, railings beside ways, the irons a hook takes hold of, the posts of the
// travel stops, the signs at the doors of rooms. The room makes each in a part of its own page. Here they are put together with the room's own drawing, for tools/import-things.ts, which lays this file into the room for its run.
// The one lift that runs stands at its lower street, and the cable cars where they wait before the first journey.
import * as THREE from 'three';
import { Shape } from '/src/look/parts/shape';
import { CARDS, EVERY } from '/src/zone/city/district';
import { lightAt, stairLamps } from '/src/zone/city/stair-lamps';
import { KINDS, standing } from '/src/zone/city/roofs';
import { clothes, drawn as roofDrawn } from '/src/zone/city/roof-shapes';
import { default as ROOFS } from '/src/zone/city/roofs/878defec.json';
import { postEnds, railCap, side, sidesOf, tread, treads, type Piece } from '/src/look/near/stairs';
import { dice } from '/src/look/stand/street';
import { p as paint } from '/src/look/things/make';
import { landingLamp } from '/src/look/near/landing-lamp';
import { sideRails } from '/src/zone/city/side-rails';
import { drawn as railsDrawn, together } from '/src/zone/city/painters/side-rails';
import { Painted } from '/src/zone/city/painted';
import { CUTS, SELLS, THIN, cutOf, dyeOf, faded, turnOf, nearest } from '/src/zone/city/painters/things';
import { bare } from '/src/zone/city/painters/district-stairs';
import { ringThings } from '/src/things/ring';
import { CELLS as LETTERS, saysAt, signForm } from '/src/things/signs';
import { tableTops } from '/src/things/tabletop';
import { sellsAt, shinesThrough } from '/src/things/lamps';
import { TRADES } from '/src/things/goods';
import { tentDye } from '/src/things/stall';
import { OPEN_BACK, THIN_BACK } from '/src/things/turned';
import { Form, RUNS, RUN, car, shaftAt, turns, fills } from '/src/zone/city/painters/lift-cars';
import { iron, baked } from '/src/zone/open/hooks';
import { allHooks, hangs, ownHooks } from '/src/zone/hooks';
import { sign, BESIDE } from '/src/zone/open/rooms';
import { LAMP, POWER, front } from '/src/zone/rooms/front';
import { travelStop } from '/src/look/things/stop';
import { postAt, besideOf } from '/src/zone/city/stop-post';
import { SHEETS } from '/src/mmo/hud/city-map';
import { CableLook, LINE_UP } from '/src/rides/cable-look';
import { APART, HANDLE } from '/src/move/gap';
import { CABLE_CAR } from '/src/move/cars';
import { STOPS, X, FLOOR } from '/src/one/m1/line';
import { Rails } from '/src/one/m1/rails';
import { dressed as dressedWall, plans } from '/src/things/wall';
import { default as FIELDS } from '/src/things/walls.json';
import { Prints, type How } from '/src/things/prints';
import { default as CELLS } from '/src/things/papers.json';
import { default as now } from '/pages/city/now.json';

const OWN = import.meta.glob('/src/districts/*/hooks.ts'), STAIRS = import.meta.glob('/src/districts/*/stair.json', { import: 'default', eager: true }) as Record<string, { boxes: number[][] }>, INDOORS = import.meta.glob('/src/districts/*/indoors.ts', { import: 'indoors' });
type V3 = [number, number, number];
const named = (name: string): THREE.Material => Object.assign(new THREE.MeshStandardMaterial(), { name });
const SCAN = named('Scanned surfaces'), CANVAS = named('canvas of the city');

/** the mean of the painted tarpaulin (things/cloth.ts, TARP), and where it lies on its sheet: metres on the cloth to there and back */ const SHEET = [.515, .47 * 2 / 7.8, .51, .31 * 2 / 6.2] as const, LAMP_IS = [1, .62, .3] as const, BURNS = .75;
/** What hangs and stands all over the plain city in place of its boxes: awnings, tarpaulins, stalls, tents, washing, flags, roofs of tin, air boxes, drums, tanks (zone/city/painters/things.ts). Every form the room has is here as it is from close
 *  by; coarser ones are the cook's. Its three parts are things of their own: the cloth in the thing's dye, what is sold with the poles in their own colours, and tin in the thing's paint */
function wares(parts: Map<string, any[]>, put: (name: string, o: THREE.Object3D, n?: number) => void): void {
  const all = [...Object.keys(CUTS).flatMap((k) => parts.get(k) ?? []), ...ringThings().filter((p: any) => p.kind !== 'sign'), ...tableTops()] as any[], forms = new Map<string, { kind: string; cut: any; draw: () => any; at: THREE.Matrix4[]; cloth: number[]; tin: number[]; long: number; wide: number; close: boolean; sells?: string }>();
  for (const p of all) {
    const [kind, cut] = cutOf(p) as [string, any], long = nearest(cut.l, p.l), wide = nearest(cut.w, p.w), seed = turnOf(p) % (cut.many?.[0] ?? 3), sells = SELLS.has(kind as any) ? sellsAt(p.no, p.kind) : undefined, /* (its lamp hangs close to its canvas, and one sees it from outside too: THROUGH there) */ close = !!sells && (shinesThrough(p.no, p.kind) || (THIN_BACK && p.kind === 'street stall' && OPEN_BACK.has(p.no))), key = `${kind} ${long} ${wide} ${seed} ${sells ?? ''} ${close}`;
    let f = forms.get(key); if (!f) forms.set(key, (f = { kind, cut, draw: () => cut.form(long, wide, seed, 0, sells), at: [], cloth: [], tin: [], long, wide, close, ...(sells ? { sells } : {}) }));
    // (its place and its colours: `puts` there)
    f.at.push(new THREE.Matrix4().compose(new THREE.Vector3(p.x, p.y, p.z), p.rot ? new THREE.Quaternion(p.rot.x, p.rot.y, p.rot.z, p.rot.w) : new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.yaw), new THREE.Vector3(p.l, cut.h ? p.h : 1, THIN.has(kind as any) ? 1 : p.w)));
    const roofs = p.dyes.filter((_: number, i: number) => p.boxes[i]!.paint?.as === 30 && p.boxes[i]!.hy < .1), strong = (hex: number): number => { const c = [hex >> 16, (hex >> 8) & 255, hex & 255]; return Math.max(...c) - Math.min(...c); }, over = roofs.reduce((a: number, b: number) => (strong(b) > strong(a) ? b : a), roofs[0] ?? p.tint), shade = .8 + (p.no * 37) % 41 / 100;
    const dye = faded(dyeOf(p.kind === 'tent' ? tentDye(p.no, over) : over, shade * 1.15)), tin = dyeOf(p.tint, shade * 5 * (cut.bright ?? 1)), most = Math.max(1, Math.max(tin.r, tin.g, tin.b) / 1.6); f.cloth.push(dye.r, dye.g, dye.b); f.tin.push(tin.r / most, tin.g / most, tin.b / most);
  }
  const set = (f: { at: THREE.Matrix4[]; cut: any }, name: string, g: THREE.BufferGeometry, by: THREE.Material, dyes?: number[]): void => { const m = new THREE.InstancedMesh(g, by, f.at.length), far = f.cut.far ?? 170; f.at.forEach((q, i) => m.setMatrixAt(i, q)); if (dyes) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(dyes), 3); m.userData.leaves = [Math.round(far * .9), far]; put(name, m, f.at.length); };
  for (const f of forms.values()) {
    const { kind, cut, long, wide } = f, is = f.draw(), fits = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.scale(1 / long, 1 / (cut.h ?? 1), 1 / wide);
    if (is.tin?.triangles) set(f, `in the city, ${kind}, tin`, fits(is.tin.build()), SCAN, f.tin); if (is.frame?.triangles) set(f, `in the city, ${kind}, poles`, fits(is.frame.build()), SCAN);
    const cloths = [is.cloth, is.goods].filter((c, i, l) => c?.triangles && l.indexOf(c) === i); for (const c of cloths) {
      const g = c.build() as THREE.BufferGeometry, how = g.getAttribute('aCloth').array, lit = g.getAttribute('aLit').array, hue = g.getAttribute('aHue').array, st = g.getAttribute('uv'), n = st.count, index = [...g.index!.array], sold = f.sells ? (TRADES as any)[f.sells] as number[] : undefined, tint = new Uint8Array(n * 4), surf = new Uint8Array(n * 4), run = new Float32Array(n * 2), uv = new Float32Array(n * 2);
      const byte = (v: number): number => Math.max(0, Math.min(255, Math.round(v * 255))), solid = (i: number): boolean => lit[i * 4 + 1]! > 127;
      let flat = false; for (let i = 0; i < n; i++) {
        const own = [0, 1, 2].map((e) => (hue[i * 4 + e]! / 255) ** 2 * 2), dark = how[i * 4]! / 255, lamp = lit[i * 4]! / 255, last = hue[i * 4 + 3]! / 255;
        if (solid(i)) {
          // (what is sold: in its trade's colour, poles in their own; under the stall's lamp it shines in that colour)
          const base = own.map((v, e) => v * dark * (how[i * 4 + 2]! > 127 ? 1 : (sold ?? [.3, .3, .3])[e]!)), light = base.map((v, e) => ((v + .02) * LAMP_IS[e]! * lamp * 3 + v * lit[i * 4 + 2]! / 255 * 5 + LAMP_IS[e]! * last * 9) * BURNS), most = Math.max(...light);
          if (most > .12) { const glow = Math.max(5, byte(most / 22)), k = Math.min(1, most * 255 / 22 / glow); for (let e = 0; e < 3; e++) tint[i * 4 + e] = byte((light[e]! + base[e]! * .4) / most / 2 * k); surf.set([255, 0, glow, 0], i * 4); }
          else { for (let e = 0; e < 3; e++) tint[i * 4 + e] = byte(base[e]! / 2); surf.set([255, byte(.3), 0, 0], i * 4); }
          if (!sold && how[i * 4 + 2]! <= 127) flat = true;
        } else {
          // (cloth: its folds in the colour; 2 and more, or -2 and less for one whose inner side the lamp lights, says to shaders/things.ts that it is the city's, and how much of the lamp it gets, 2 more where that shines through to the outside; then its stripes and how clean it is)
          for (let e = 0; e < 3; e++) tint[i * 4 + e] = byte(own[e]! * dark * (how[i * 4 + 2]! > 127 ? 1.75 : 1) / 2); tint[i * 4 + 3] = 255; run[i * 2] = (last > .5 ? -1 : 1) * ((f.close ? 4 : 2) + lamp); run[i * 2 + 1] = (lit[i * 4 + 2]! > 60 ? 1 : 0) + (lit[i * 4 + 3]! > 127 ? 2 : 0);
          uv[i * 2] = SHEET[0] + SHEET[1] * st.getX(i); uv[i * 2 + 1] = SHEET[2] + SHEET[3] * st.getY(i);
        }
      }
      if (flat) console.log(kind, 'sells without a trade'); const of = (goods: boolean): THREE.BufferGeometry | null => {
        const some = index.filter((_, i) => solid(index[i - i % 3]!) === goods); if (!some.length) return null; const to = new Map<number, number>(), ix = some.map((v) => { let k = to.get(v); if (k === undefined) to.set(v, (k = to.size)); return k; }), from = [...to.keys()], out = new THREE.BufferGeometry();
        const take = (a: ArrayLike<number>, w: number, K: any, unit = false): THREE.BufferAttribute => new THREE.BufferAttribute(new K(from.flatMap((v) => Array.from({ length: w }, (_, e) => a[v * w + e]!))), w, unit);
        out.setAttribute('position', take(g.getAttribute('position').array, 3, Float32Array)); out.setAttribute('normal', take(g.getAttribute('normal').array, 3, Float32Array)); out.setAttribute('aTint', take(tint, 4, Uint8Array, true)); out.setAttribute('aSurf', take(surf, 4, Uint8Array, true)); if (!goods) { out.setAttribute('uv', take(uv, 2, Float32Array)); out.setAttribute('aRun', take(run, 2, Float32Array)); }
        out.setIndex(ix); return fits(out); };
      const goods = of(true), cloth = of(false); if (goods) set(f, `in the city, ${kind}, what is there`, goods, SCAN); if (cloth) set(f, `in the city, ${kind}, canvas`, cloth, CANVAS, f.cloth);
    }
  }
}
/** Every sign of the city as the room's own dice have it (things/signs.ts): the board goes to src/boards.ts in numbers, and what is built on it, a rim, arms and tubes of glass, is a copy by its size, shown up to 28 m */
function signsOf(parts: Map<string, any[]>, put: (name: string, o: THREE.Object3D, n?: number) => void): { words: string[][]; signs: number[][] } {
  const all = [...parts.get('sign') ?? [], ...ringThings().filter((p: any) => p.kind === 'sign')] as any[], words = new Map<string, number>(), told: string[][] = [], signs: number[][] = [], g = signForm(true) as THREE.BufferGeometry, off = g.getAttribute('position'), of = g.getAttribute('aOf'), nrm = g.getAttribute('normal'), ix = [...g.index!.array];
  const step = (v: number): number => Math.round(Math.log(v) / Math.log(1.18)), size = (n: number): number => 1.18 ** n, forms = new Map<string, { part: 'steel' | 'glass'; l: number; h: number; w: number; tall: boolean; on: boolean; at: THREE.Matrix4[]; dyes: number[] }>();
  for (const p of all) {
    const says = saysAt(p.no, p.l, p.h), dye = new THREE.Color(p.tint), key = says.cells.join(' '); let word = words.get(key); if (word === undefined) { words.set(key, (word = told.length)); told.push(says.cells.map((c: number) => LETTERS[c]!)); }
    const r = (v: number, k: number): number => Math.round(v * k) / k, style = ['neon', 'box', 'paint'].indexOf(says.style); signs.push([r(p.x, 1e3), r(p.y, 1e3), r(p.z, 1e3), r(p.yaw, 1e4), r(p.l, 1e3), r(p.h, 1e3), r(p.w, 1e3), p.tint, style, +says.on, says.seed, word]);
    const tall = p.h >= p.l, [a, b, c] = [step(p.l), step(p.h), step(p.w)], stand = new THREE.Matrix4().compose(new THREE.Vector3(p.x, p.y, p.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.yaw), new THREE.Vector3(p.l / size(a), p.h / size(b), p.w / size(c)));
    // (a tube is nearly white where it burns: hot() there, near by)
    const grey = (dye.r + dye.g + dye.b) * .33 + .35, hot = [dye.r, dye.g, dye.b].map((v) => v * .7 + grey * .3);
    for (const part of style === 0 ? ['steel', 'glass'] as const : ['steel'] as const) { const k = `${part} ${a} ${b} ${c} ${tall} ${part === 'glass' && says.on}`; let f = forms.get(k); if (!f) forms.set(k, (f = { part, l: size(a), h: size(b), w: size(c), tall, on: says.on, at: [], dyes: [] })); f.at.push(stand); f.dyes.push(...hot); }
  }
  for (const f of forms.values()) {
    const small = Math.min(1.5, Math.max(.45, Math.min(f.l, f.h) / .9)), at: number[] = [], up: number[] = [], index: number[] = [], to = new Map<number, number>();
    for (let i = 0; i < ix.length; i += 3) {
      // (the four sides of the tray are the board's own, src/boards.ts; an arm holds only what stands out from the wall)
      const v = [ix[i]!, ix[i + 1]!, ix[i + 2]!], part = Math.round(of.getW(v[0]!)); if (v[0]! < 16 || part === 1 || (part === 3) !== (f.part === 'glass') || (part === 2 && !f.tall)) continue;
      for (const j of v) { let n = to.get(j); if (n === undefined) { to.set(j, (n = to.size)); const k = part === 2 ? 1 : small; at.push(of.getX(j) * f.l / 2 + off.getX(j) * k, of.getY(j) * f.h / 2 + off.getY(j) * k, of.getZ(j) * f.w / 2 + off.getZ(j) * k); up.push(nrm.getX(j), nrm.getY(j), nrm.getZ(j)); } index.push(n); }
    }
    const n = to.size, q = new THREE.BufferGeometry(), glows = f.part === 'glass' && f.on, glow = Math.round(6.5 * .8 * .75 / 22 * 255), tint = glows ? [128, 128, 128, 255] : f.part === 'glass' ? [25, 25, 25, 255] : [13, 9, 8, 255], fill = (four: number[]): THREE.BufferAttribute => new THREE.BufferAttribute(Uint8Array.from({ length: n * 4 }, (_, i) => four[i % 4]!), 4, true);
    q.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); q.setAttribute('normal', new THREE.Float32BufferAttribute(up, 3)); q.setAttribute('aTint', fill(tint)); q.setAttribute('aSurf', fill(glows ? [255, 0, glow, 0] : [255, 90, 0, 0])); q.setIndex(index);
    const m = new THREE.InstancedMesh(q, SCAN, f.at.length); f.at.forEach((k, i) => m.setMatrixAt(i, k)); if (glows) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(f.dyes), 3); m.userData.leaves = [23, 28]; put(`on the signs, ${f.part}`, m, f.at.length);
  }
  console.log('signs:', signs.length, 'words:', told.length, 'letters:', told.reduce((s, w) => s + w.length, 0), 'forms of trays and tubes:', forms.size); return { words: told, signs };
}
/** `pieces` and `drawn`: the city's file; `solids`: what of it stands, with every district in */
export async function theCity(pieces: any[], drawn: any, palette: readonly number[], solids: any[]): Promise<{ things: THREE.Object3D[]; told: Record<string, number>; posts: object[]; papers: object[]; doors: { panes: object[]; boards: object[]; lamps: object[] } }> {
  const things: THREE.Object3D[] = [], told: Record<string, number> = {}, put = (name: string, o: THREE.Object3D, n = 1): void => { o.name = name; things.push(o); told[name] = (told[name] ?? 0) + n; };
  // The plain city's painted parts, as the room groups and numbers them: a stall is one, with its counter, its posts and its roof
  const SORTS = [...Object.keys(CUTS), 'sign', 'lift car', 'step', 'rail', 'rail post'], parts = (new Painted({ drawn, palette }, solids, { there: () => () => true, again() { /* nothing */ } } as any, [{ kinds: SORTS as any, opens: () => ({ stands() { /* nothing */ }, near() { /* nothing */ } }) }]) as any).parts as Map<string, any[]>, lifts = parts.get('lift car') ?? [], stairs = ['step', 'rail', 'rail post'].flatMap((k) => parts.get(k) ?? []) as (Piece & { kind: string })[];
  wares(parts, put); const signs = signsOf(parts, put);
  // the cars of the lifts, each with its rails and cable, and the one that runs
  const lift = named('cars of the lifts'), makes = (f: Form): THREE.Mesh => { const g = new THREE.BufferGeometry(); fills(g, f); return new THREE.Mesh(g, lift); };
  for (const l of lifts) { const f = new Form(...turns(l.x, l.y, l.z, l.yaw)); car(f, shaftAt(l.x, l.y, l.z), true); put('the car of a lift', makes(f)); }
  { const f = new Form(...turns(RUNS.x, RUNS.low, RUNS.z, RUNS.yaw)); car(f, RUN, true, 'car'); car(f, RUN, true, 'shaft'); put('the lift that runs', makes(f)); }
  // What stands on the roofs, as it is from near by (its boxes stand inside, src/room.ts). The room draws every one anew by its number, 5 million triangles; here its own form where a twin stands within 30 m of a kind do, chosen so that each keeps the paint its own boxes have.
  // What comes in any length has eight lengths, stretched to its own
  { const rows = standing(ROOFS as any, EVERY as any) as any[], forms = new Map<string, any[]>(), LONG = [1.5, 2.2, 3, 4, 5.2, 7, 9.5, 13]; let more = 0;
    for (const r of rows) { const [kind, , , , , no, long] = r, to = long ? LONG.reduce((a, v) => (Math.abs(v - long) < Math.abs(a - long) ? v : a)) : 0, key = `${kind} ${long ? no % 6 : no % 12} ${to}`; for (let k = 0; ; k++) { const l = forms.get(`${key} ${k}`); /* (no two alike within 30 m, where both show their near form: the second is drawn by its own number, as the room does it) */ if (!l) { forms.set(`${key} ${k}`, [r]); if (k) more++; break; } if (l.every((q) => Math.hypot(q[1] - r[1], q[2] - r[2], q[3] - r[3]) > 30)) { l.push(r); break; } } }
    console.log('forms on the roofs:', forms.size, 'of them', more, 'so that no two alike stand within 30 m');
    for (const [key, l] of forms) { const long = +key.split(' ')[2]!, [kind, , , , , no] = l[0], s = new Shape(); if (!roofDrawn(s, [kind, 0, 0, 0, 0, no, ...(long ? [long] : [])] as any)) continue; const m = new THREE.InstancedMesh(s.build(), SCAN, l.length); m.userData.leaves = [25, 32];
      l.forEach((r, i) => m.setMatrixAt(i, new THREE.Matrix4().makeRotationY(r[4] * Math.PI / 180).setPosition(r[1], r[2], r[3]).scale(new THREE.Vector3(long ? r[6] / long : 1, 1, 1)))); put(`on the roofs, ${KINDS[kind]!.name}`, m, l.length); }
    const cloth = new THREE.Mesh(clothes(rows as any), named('washing on the roofs')); put('washing on the roofs', cloth); told.clothes = (cloth.geometry.index?.count ?? 0) / 3; console.log('washing has', Object.keys(cloth.geometry.attributes).join(', ')); }
  // What feet and hands have made of the plain city's steps and rails (zone/city/painters/surfaces.ts, 15 to 20 m): nosings, stringers, caps, welds. Those of one size, slope and paint are one form
  { const forms = new Map<string, { draw: (s: Shape) => void; at: THREE.Matrix4[] }>(), adds = (key: string, draw: (s: Shape) => void, at: THREE.Matrix4): void => { const f = forms.get(key); if (f) f.at.push(at); else forms.set(key, { draw, at: [at] }); }, cm = (v: number): number => Math.round(v * 100), zero = { x: 0, y: 0, z: 0, yaw: 0 }, o = { plain: true, open: true };
    const place = (q: Piece, turn: THREE.Quaternion, along = 1): THREE.Matrix4 => new THREE.Matrix4().compose(new THREE.Vector3(q.x, q.y, q.z), turn, new THREE.Vector3(along, 1, 1)), up = new THREE.Vector3(0, 1, 0), z1 = new THREE.Vector3(0, 0, 1), lean = (q: Piece): THREE.Quaternion => (q.rot ? new THREE.Quaternion(q.rot.x, q.rot.y, q.rot.z, q.rot.w) : new THREE.Quaternion().setFromAxisAngle(up, q.yaw));
    const steps = treads(stairs.filter((q) => q.kind === 'step')); for (const t of steps) adds(`step ${[t.l, t.h, t.w].map(cm)} ${Math.round(t.going * 25)} ${t.down} ${t.tint} ${/* (iron or stone, by the room's own dice) */ dice(t.flight * 31 + 7)() < .62}`, (s) => tread(s, { ...t, ...zero }, o as any), place(t, new THREE.Quaternion().setFromAxisAngle(up, t.yaw)));
    const PLATE = paint('metal-shutter', [.62, .5, .42]), flank = (q: any, name: string, plate: any): void => {
      const dx = q.b[0] - q.a[0], dz = q.b[2] - q.a[2], a = Math.atan2(-dz, dx), into = (v: V3): V3 => new THREE.Vector3(...v).applyAxisAngle(up, -a).toArray() as V3, b: V3 = [Math.hypot(dx, dz), q.b[1] - q.a[1], 0], outA = into(q.outA), outB = into(q.outB);
      adds(`${name} ${b.map(cm)} ${[outA[0], outA[2], outB[0], outB[2]].map((v) => Math.round(v * 25))} ${q.right}`, (s) => side(s, { a: [0, 0, 0], b, outA, outB, right: q.right }, false, plate), new THREE.Matrix4().makeRotationY(a).setPosition(...(q.a as V3))); };
    for (const q of sidesOf(steps)) flank(q, 'side', PLATE);
    // The open stairs that the districts draw themselves wear the same, in iron, and close by (10 m) their edges are worn to the bare steel (zone/city/painters/district-stairs.ts)
    for (const { boxes } of Object.values(STAIRS)) { const found = treads(boxes.flatMap(([x, y, z, l, h, w, yaw, kind], no) => (kind === 2 ? [{ no, x, y, z, l, h, w, yaw: yaw! * Math.PI / 180, tint: 0x99907e, surface: 0 }] : [])) as any);
      for (const t of found as any[]) { const at = place(t, new THREE.Quaternion().setFromAxisAngle(up, t.yaw)), size = `${[t.l, t.h, t.w].map(cm)} ${Math.round(t.going * 25)} ${t.down}`;
        adds(`theirs ${size} ${dice(t.flight * 31 + 7)() < .62}`, (s) => tread(s, { ...t, ...zero }, { open: true } as any), at); adds(`edge ${size} ${Math.floor(t.no * 7919 % 97 / 25)}`, (s) => bare(s, { ...t, ...zero }), at); }
      for (const q of sidesOf(found as any)) flank(q, 'flank', undefined); }
    const LONG = [.6, .9, 1.3, 1.8, 2.5, 3.5, 5, 7, 10, 14, 20]; for (const q of stairs) {
      if (q.kind === 'rail post' && q.l < 1.7) { const turn = lean(q), y = new THREE.Vector3(1, 0, 0).applyQuaternion(turn).y; if (Math.abs(y) > .9) { turn.multiply(new THREE.Quaternion().setFromAxisAngle(z1, y > 0 ? -Math.PI / 2 : Math.PI / 2)); adds(`post ${[q.l, q.h, q.w].map(cm)} ${q.tint}`, (s) => postEnds(s, { ...q, ...zero }, o as any), place(q, turn)); } }
      if (q.kind === 'rail' && q.h > .055 && q.h < .09 && q.w < .09 && q.l > .5) { const turn = lean(q), l = LONG.reduce((a, v) => (Math.abs(Math.log(v / q.l)) < Math.abs(Math.log(a / q.l)) ? v : a)); if (Math.abs(new THREE.Vector3(1, 0, 0).applyQuaternion(turn).y) < .85) adds(`rail ${l} ${[q.h * 2, q.w * 2].map(cm)} ${q.tint}`, (s) => railCap(s, { ...q, ...zero, l }, o as any), place(q, turn, q.l / l)); } }
    const kinds: Record<string, number> = {}; for (const [key, { draw, at }] of forms) { const s = new Shape(); draw(s); if (!s.triangles) continue; const m = new THREE.InstancedMesh(s.build(), SCAN, at.length); at.forEach((q, i) => m.setMatrixAt(i, q)); const k = key.split(' ')[0]!; m.userData.leaves = k === 'edge' ? [8, 10] : k === 'theirs' || k === 'flank' ? [25, 28] : [15, 20]; kinds[k] = (kinds[k] ?? 0) + 1; put(`worn ${k}s`, m, at.length); } console.log('forms of the worn stairs:', kinds); }
  // the lamps over the landings: one form, set out
  const lamps: object[] = []; { const s = new Shape(); landingLamp(s); const all = stairLamps(pieces, CARDS.flatMap((c: any) => c.covers ?? [])), m = new THREE.InstancedMesh(s.build(), SCAN, all.length); all.forEach((l: any, i: number) => m.setMatrixAt(i, new THREE.Matrix4().makeRotationY(l.turn * Math.PI / 180).setPosition(...(l.foot as [number, number, number])))); lamps.push(...all.map((l: any) => { const { at, colour, power, reach } = lightAt(l); return { at, colour, power, reach }; })); put('lamps over the landings', m, all.length); }
  for (const l of together(await sideRails())) put('railings beside ways', new THREE.Mesh(railsDrawn(l).build(), SCAN), l.length);
  // the irons
  { const rows = await baked[`../city/hooks/${now.city}.json`]?.() ?? [], all = allHooks(rows, await ownHooks(OWN as any)), paint = Object.assign(named('irons'), { vertexColors: true, metalness: .2 }), up = new THREE.Vector3(0, 1, 0);
    for (const part of ['edge', 'hung', 'chain'] as const) { const some = all.filter((a: any) => !hangs(a) === (part === 'edge')); if (!some.length) continue; const m = new THREE.InstancedMesh(iron(part), paint, some.length); some.forEach((a: any, i: number) => m.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(a.x, a.y, a.z), new THREE.Quaternion().setFromAxisAngle(up, Math.atan2(a.land.x - a.x, a.land.z - a.z)), new THREE.Vector3(1, part === 'chain' ? hangs(a) : 1, 1)))); put(`irons, ${part}`, m, some.length); } }
  // the signs at the doors of rooms, and the doors that stand open
  const doors = { panes: [] as object[], boards: [] as object[], lamps };
  { const s = new Shape(); sign(s); const g = s.build(), at: THREE.Matrix4[] = []; for (const c of CARDS as any[]) for (const card of (await (INDOORS[`/src/districts/${c.id}/indoors.ts`] as any)?.() ?? []) as any[]) {
      if (card.street || card.shut) continue; const { at: [x, y, z], out: turn } = card.door; at.push(new THREE.Matrix4().makeRotationY(turn).setPosition(x + Math.sin(turn) * .05 + Math.cos(turn) * BESIDE, y + 1.35, z + Math.cos(turn) * .05 - Math.sin(turn) * BESIDE));
      if (card.front) { const d = new Shape(); d.at([x, y, z], turn * 180 / Math.PI, () => front(d, card.front)); doors.panes.push(...d.panes); doors.boards.push(...(d as any).boards); const [a, h, o] = LAMP; doors.lamps.push({ at: [x + Math.cos(turn) * a + Math.sin(turn) * o, y + h, z - Math.sin(turn) * a + Math.cos(turn) * o], colour: card.front.lamp, power: POWER }); put('open doors of rooms', new THREE.Mesh(d.build(), SCAN)); } }
    const m = new THREE.InstancedMesh(g, SCAN, at.length); at.forEach((q, i) => m.setMatrixAt(i, q)); put('signs at the doors of rooms', m, at.length); }
  // the posts of the travel stops, as the city's chart sets them
  const whole = (id: string): string => (CARDS as any[]).find((q) => q.id === id)?.partOf ?? id, posts = (CARDS as any[]).filter((c) => c.open).sort((a, b) => +!!a.onMap - +!!b.onMap).flatMap((c) => Object.entries(c.stops ?? {}).flatMap(([name, says]) => { const mark = c.spots[name], district = c.onMap ?? whole(c.id); return mark ? [{ at: postAt(mark, besideOf((SHEETS as any)[district]?.post, name, c.id)), turn: mark.facing * 180 / Math.PI, name: says as string }] : []; }));
  for (const p of posts) put('posts of the travel stops', await travelStop([p]));
  // the dressed walls along the ways of the missions, as they are close by. What is flat on them (papers, numbers, spray) is told one by one, for tools/prints.ts
  const papers: object[] = []; let asked: [string, V3, number, number, How][] = []; const puts = Prints.prototype.puts; Prints.prototype.puts = function (is: any, at: V3, w: number, h: number, own: number, how: How = {}) { asked.push([is, at, w, h, how]); puts.call(this, is, at, w, h, own, how); };
  for (const f of FIELDS as any[]) { if (!plans(f).length) continue; asked = []; const { tin, goods } = dressedWall(f, 0), [x, z] = f.out, m = new THREE.Matrix4().makeBasis(new THREE.Vector3(z, 0, -x), new THREE.Vector3(0, 1, 0), new THREE.Vector3(x, 0, z)).setPosition(...(f.at as V3)), hang = (g: THREE.BufferGeometry, by: THREE.Material): void => { put('dressed walls', new THREE.Mesh(g.applyMatrix4(m), by)); };
    if (tin.triangles) hang(tin.build(), SCAN);
    // (cloth is seen from both sides)
    if (goods.triangles) { const g = goods.build(), lit = g.getAttribute('aLit').array, ix = [...g.index!.array], back = ix.flatMap((_, i) => (i % 3 || lit[ix[i]! * 4 + 1]! > 127 ? [] : [ix[i]!, ix[i + 2]!, ix[i + 1]!])); g.setIndex([...ix, ...back]); hang(g, named('goods on the walls')); }
    asked.forEach(([is, [px, py, pz], w, h, { within, lean = 0, glow = 0, age = 0, tint = [1, 1, 1] }], k) => {
      const cut = (v: number): number => Math.min(1, Math.max(0, v)), [u0, u1, v0, v1] = within ? [cut((within[0] - px) / w + .5), cut((within[1] - px) / w + .5), cut(.5 - (within[3] - py) / h), cut(.5 - (within[2] - py) / h)] as const : [0, 1, 0, 1] as const; if (u1 - u0 < .02 || v1 - v0 < .02) return;
      // (one lies on the other: each a hair farther out, or two would fight for one place)
      const n = Math.hypot(1, lean), r = new THREE.Vector3(1, -lean, 0).divideScalar(n).transformDirection(m), u = new THREE.Vector3(lean, 1, 0).divideScalar(n).transformDirection(m), X = (u0 - .5) * w, Y = (.5 - v1) * h, at = new THREE.Vector3(px + X + lean * Y, py + Y - lean * X, pz + .002 + k * .0008).applyMatrix4(m), [cx, cy, cw, ch] = (CELLS as any)[is] as [number, number, number, number];
      papers.push({ at: at.toArray(), right: r.toArray(), up: u.toArray(), wide: (u1 - u0) * w * n, tall: (v1 - v0) * h * n, from: [cx + u0 * cw, cy + v0 * ch, (u1 - u0) * cw, (v1 - v0) * ch], glow, age, tint: tint.map((v) => Math.min(1, v)) }); }); }
  Prints.prototype.puts = puts; told['papers on the walls'] = papers.length;
  // the cable cars: his own at the platform, the other one beside it, each on its rope
  const look = new CableLook(new THREE.Texture()), own = look.car({ hatch: true }), other = look.car({ hatch: true, seed: 5, number: 5, bracket: 'far', brake: { at: [HANDLE.x, CABLE_CAR.roof, HANDLE.z], turn: 0 } }); own.position.set(X, FLOOR, STOPS.home); other.position.set(X + APART, FLOOR, 65); /* (the railing on its roof: it asks for a world of bodies, and any will do) */ const any: any = new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : any), set: () => true, apply: () => any, construct: () => any }); own.add(new Rails(any, look).group); for (const c of [own, other]) c.traverse((o: any) => { if (o.isMesh && o.material !== look.glass && !/prints/.test(o.material?.name ?? '')) o.material = SCAN; }); look.glass.name = 'cable car glass'; /* (from outside hardly anything shows through it) */ look.glass.transparent = false; put('cable car, own', own); put('cable car, the other', other);
  for (const x of [0, APART]) { const r = look.ropes(-60, 73, LINE_UP + CABLE_CAR.roof); r.position.set(X + x, FLOOR, 0); r.material = SCAN; put('ropes of the cable cars', r); }
  // (whose light it wears: a district's where it stands in one, and else the plain city's)
  const covers = (EVERY as any[]).flatMap((c) => c.covers ?? []) as { min: any; max: any }[], within = (v: THREE.Vector3): boolean => covers.some(({ min, max }) => v.x > min.x && v.x < max.x && v.y > min.y && v.y < max.y && v.z > min.z && v.z < max.z), out: THREE.Object3D[] = [], at = new THREE.Matrix4(), mid = new THREE.Vector3();
  for (const o of things) { o.updateMatrixWorld(true); const m = o as THREE.InstancedMesh; if (!m.isInstancedMesh) { const own = !within(new THREE.Box3().setFromObject(o).getCenter(mid)); o.traverse((q) => { q.userData.city = own; }); out.push(o); continue; }
    const two: [number[], number[]] = [[], []]; for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, at); two[within(mid.setFromMatrixPosition(at).add(new THREE.Vector3(0, .1, 0))) ? 0 : 1].push(i); }
    two.forEach((some, city) => { if (!some.length) return; const q = new THREE.InstancedMesh(m.geometry, m.material, some.length), dye = m.instanceColor?.array; some.forEach((i, k) => { m.getMatrixAt(i, at); q.setMatrixAt(k, at); }); if (dye) q.instanceColor = new THREE.InstancedBufferAttribute(Float32Array.from(some.flatMap((i) => [dye[i * 3]!, dye[i * 3 + 1]!, dye[i * 3 + 2]!])), 3); q.name = m.name; q.userData = { ...m.userData, city: !!city }; out.push(q); }); }
  return { things: out, told, posts, papers, doors, signs };
}
