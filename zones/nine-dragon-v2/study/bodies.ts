// Is everything there that the room itself has? Its page says what stands in its scene (by district and mesh: triangles, copies, the box they fill), tools/import-things.ts says what it found: <file>.meshes.json.
//   node study/bodies.ts <what the page said, json> <import-things' file>.meshes.json [a table by district, to write]
// Whatever is in one and not in the other is a line here, or has its reason in WHY. It ends with 1 if a line is left.
import { readFileSync, writeFileSync } from 'node:fs';

type Row = [name: string, material: string, triangles: number, copies: number, seen: number, ...box: number[]];
const [page, found] = process.argv.slice(2, 4).map((f) => JSON.parse(readFileSync(f!, 'utf8')) as Record<string, Row[] | string>);
/** what a district's `look` draws: taken over whole by src/dressed.ts, so no thing that somebody sets out */
const LOOK = new Set(['leaves', 'washing', 'awnings', 'goods', 'Scanned surfaces', 'rock', 'Panes', 'Boards', 'Bills', 'Damp ground']);
const WHY: readonly (readonly [RegExp, string])[] = [
  [/the city behind: /, 'towers: assets/towers.br has them (src/towers.ts)'],
  [/^the Foundry's smoke/, 'air that one looks through: comes with the movers'],
  // (what moves is somewhere else at another moment, and the page counts what flies just then)
  [/^(the shadow of a blade|chaff|sparks of |the rolls\/|the ladle's iron|\/ash|\/smoke|fireflies|the kites over the yard)/, 'it moves: another moment, another place or number'], [/^(The claw|hoist|\/\/props|\/\/luggage|\/the arms of a wheel|the hen )/, 'it swings, turns or walks: another moment, another place'],
  [/^rivets /, 'they fly while somebody rivets'], [/^lights of the black streets/, 'lanterns that go out and on again'], [/^\/Mesh/, 'drops that fall into jars, and their rings'],
];
const WIDE = 1.5, left: string[] = [], why = new Map<string, number>(); let same = 0;
const sum = (rows: Row[]) => { const by = new Map<string, { seen: number; copies: number; triangles: number; box: number[] }>(); for (const [name, material, n, copies, seen, ...box] of rows) { if (name === 'Mesh' && LOOK.has(material)) continue;
  // (near and far forms of one railing change places as somebody walks: only their sum stays)
  const k = `${name.replace(/, (near|far)$/, '')} [${material}]`, q = by.get(k) ?? { seen: 0, copies: 0, triangles: 0, box: [1e9, 1e9, 1e9, -1e9, -1e9, -1e9] }; if (!n || !copies) continue; q.copies += copies; q.seen = Math.max(q.seen, seen); q.triangles += /, (near|far)$/.test(name) ? 0 : n * copies; if (box.length) for (let i = 0; i < 3; i++) { q.box[i] = Math.min(q.box[i]!, box[i]!); q.box[i + 3] = Math.max(q.box[i + 3]!, box[i + 3]!); } by.set(k, q); } return by; };
for (const d of new Set([...Object.keys(page!), ...Object.keys(found!)])) {
  const a = page![d] ?? [], b = found![d] ?? []; if (typeof a === 'string' || typeof b === 'string') { left.push(`${d}: ${a} / ${b}`); continue; } const A = sum(a), B = sum(b);
  for (const k of new Set([...A.keys(), ...B.keys()])) {
    const x = A.get(k), y = B.get(k), of = WHY.find(([r]) => r.test(k)); if (of) { why.set(of[1], (why.get(of[1]) ?? 0) + 1); continue; }
    if (!x || !y) left.push(`${d} ${k}: ${x ? 'the room has it, we do not' : 'we have it, the room does not'} (${(x ?? y)!.copies} x, ${(x ?? y)!.triangles} triangles)`);
    else if (x.seen && !y.seen) left.push(`${d} ${k}: one sees it in the room, and our list calls it hidden`);
    else if (/* (one mesh there may be two here: the triangles and the box say whether all is there) */ Math.abs(x.triangles - y.triangles) > x.triangles * .02) left.push(`${d} ${k}: ${y.copies} of ${x.copies} copies, ${y.triangles} of ${x.triangles} triangles`);
    else if (x.box.some((v, i) => Math.abs(v - y.box[i]!) > WIDE)) left.push(`${d} ${k}: elsewhere, ${y.box.map((v) => v.toFixed(0)).join(' ')} and not ${x.box.map((v) => v.toFixed(0)).join(' ')}`); else same++;
  }
}
// ---- by district: what the room has, and what of it stands in our file ----
if (process.argv[4]) {
  const count = JSON.parse(readFileSync(new URL('../assets/things.count.json', import.meta.url), 'utf8')) as { things: Record<string, number> }, own = JSON.parse(readFileSync(new URL('../assets/own.count.json', import.meta.url), 'utf8')) as { by: Record<string, [number, number]>; waits: Record<string, string[]> }, rows: (string | number)[][] = [], all = [0, 0, 0, 0, 0, 0];
  for (const d of Object.keys(page!).sort()) {
    const q = page![d]; if (typeof q === 'string') { rows.push([d, q]); continue; } /* (a railing's near and far form change places as somebody walks: neither counts here) */ const counts = (r: Row): boolean => !!r[2] && !!r[3] && !/, (near|far)$/.test(r[0]) && !WHY.some(([w]) => w.test(`${r[0]} [${r[1]}]`)), real = q!.filter((r) => !(r[0] === 'Mesh' && LOOK.has(r[1])) && counts(r)), n = [real.length, real.reduce((s, r) => s + r[2] * r[3], 0), found![d]?.length ? (found![d] as Row[]).filter(counts).reduce((s, r) => s + r[2] * r[3], 0) : 0, count.things[d] ?? 0, own.by[d]?.[0] ?? 0, Object.values(own.waits).flat().filter((w) => w.startsWith(`${d}: `)).length]; n.forEach((v, i) => { all[i]! += v; }); rows.push([d, ...n]);
  }
  rows.push(['all', ...all]); writeFileSync(process.argv[4], [['district', 'meshes', 'triangles there', 'triangles here', 'things', 'own', 'wait'], ...rows].map((r) => r.join('\t')).join('\n'));
}
console.log(same, 'alike;', left.length, 'not'); for (const [w, n] of why) console.log(n, 'left out:', w); console.log(left.join('\n')); process.exitCode = left.length ? 1 : 0;
