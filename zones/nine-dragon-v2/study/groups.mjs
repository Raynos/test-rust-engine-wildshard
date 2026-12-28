// How many groups of 1,200 steps the zone's shaders need, reckoned as crates/cook/src/shader.rs does it: what several shaders of a group have word for word counts once. Every group costs a phone some seconds before it draws.
//   node study/groups.mjs [folder of a clone] [what if ...]
// What if: `sky=30` (the shader has 30 steps and no helpers), `tower-shop` (without that helper), `outer.laid=stuff` (its helper has the text that stuff's has), `+haze=120` (one more shader), `-outer` (one less), `stuff+40` (so many more steps of its own)
import { readdirSync } from 'node:fs';
const args = process.argv.slice(2), E = args[0]?.startsWith('/') ? args.shift() : new URL('../../..', import.meta.url).pathname, Z = E + '/zones/nine-dragon-v2/shaders/', IFS = args;
const STEP = /[-+*/%](?![=>])|\b[a-z]\w*\s*\(|[<>]=?|&&|\|\|/g, strip = (c) => c.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' '), steps = (t) => (t.match(STEP) ?? []).length;
const all = [];
// (a file that can't be read stops the count: once a tower was missing that way, and nobody noticed)
for (const f of readdirSync(Z).filter((f) => f.endsWith('.ts'))) for (const s of new Set(Object.values(await import(Z + f)))) {
  if (!s?.module?.wgsl || all.some((a) => a.name === s.module.name)) continue;
  const { module: m, params, textures } = s;
  let code = strip(m.wgsl);
  // settings and pictures by name again: with the same places in every shader the texts would be equal
  code = code.replace(/m\.p\[(\d+)\]\.([xyzw]+)/g, (t, a, b) => { const at = a * 4 + 'xyzw'.indexOf(b[0]), p = params.find((q) => q.at <= at && at < q.at + q.size); return p ? '$' + p.name + (p.at === at && p.size === b.length ? '' : '.' + b) : t; }).replace(/\bm, (\d+)u\b/g, (t, k) => `m, $${textures[k] ?? k}`);
  const parts = new Map(); let rest = '', at = 0;
  for (const q of code.matchAll(/\bfn\s+(\w+)\s*\(/g)) {
    if (q.index < at) continue;
    let end = code.indexOf('{', q.index), deep = 1;
    while (deep > 0 && ++end < code.length) deep += code[end] === '{' ? 1 : code[end] === '}' ? -1 : 0;
    rest += code.slice(at, q.index); at = end + 1; parts.set(q[1], code.slice(q.index, at));
  }
  rest += code.slice(at);
  const used = new Set(), left = [`surface_${m.name}`, `move_${m.name}`];
  for (let fn = left.pop(); fn; fn = left.pop()) { const t = parts.get(fn); if (!t || used.has(fn)) continue; used.add(fn); left.push(...(t.match(/\w+(?=\s*\()/g) ?? [])); }
  const plain = (t) => t.replaceAll(m.name + '_', '@').replaceAll('_' + m.name, '_@').replace(/\s+/g, ' ');
  // two functions are the same if their text is and what they call is
  const deep = (n, seen = new Set()) => { if (seen.has(n)) return ''; seen.add(n); const t = parts.get(n); return plain(t) + [...new Set(t.match(/\w+(?=\s*\()/g) ?? [])].filter((c) => parts.has(c) && c !== n).map((c) => deep(c, seen)).join('|'); };
  const list = [...used].map((n) => ({ n: plain(n), key: deep(n), steps: steps(parts.get(n)) }));
  all.push({ name: m.name, nodes: m.nodes, sum: list.reduce((a, l) => a + l.steps, steps(rest)), rest: steps(rest), list });
}
for (const w of IFS) {
  const plus = /^\+(\w+)=(\d+)$/.exec(w), only = /^(\w+)=(\d+)$/.exec(w), less = /^(\w+)-([a-z]\w*)$/.exec(w), like = /^(\w+)\.(\w+)=(\w+)$/.exec(w), of = (n) => all.find((s) => s.name === n) ?? (() => { throw new Error(`${w}: no shader ${n}`); })(), part = (s, n) => s.list.find((l) => l.n === `@${n}`) ?? (() => { throw new Error(`${w}: ${s.name} has no @${n}`); })();
  if (plus) all.push({ name: plus[1], nodes: +plus[2], sum: +plus[2], rest: +plus[2], list: [] });
  else if (only) { const s = of(only[1]); s.nodes = s.sum = s.rest = +only[2]; s.list = []; }
  else if (less) { const s = of(less[1]), l = part(s, less[2]); s.list = s.list.filter((q) => q !== l); s.sum -= l.steps; s.nodes -= l.steps; }
  else if (like) { const s = of(like[1]), l = part(s, like[2]), to = part(of(like[3]), like[2]); s.sum += to.steps - l.steps; s.nodes += to.steps - l.steps; Object.assign(l, to); }
  else if (/^\w+[+-]\d+$/.test(w)) { const s = of(/^\w+/.exec(w)[0]), n = +/[+-]\d+$/.exec(w)[0]; s.sum += n; s.nodes += n; s.rest += n; }
  else if (/^-\w+$/.test(w)) all.splice(all.indexOf(of(w.slice(1))), 1);
  else throw new Error(`what if ${w}?`);
}
console.log('counted otherwise than the SDK does:', all.filter((s) => s.nodes !== s.sum).map((s) => s.name + ' ' + s.nodes + '/' + s.sum).join(', ') || 'none');
const cost = (g, once) => {
  if (!once) return g.reduce((a, s) => a + s.sum, 0);
  const seen = new Set(); let c = 0;
  for (const s of g) { c += s.rest; for (const l of s.list) if (!seen.has(l.key)) { seen.add(l.key); c += l.steps; } }
  return c;
};
const pack = (order, once) => {
  const G = [];
  for (const s of order) {
    const r = G.filter((g) => g.length < 8 && cost([...g, s], once) <= 1200).map((g) => [cost([...g, s], once) - cost(g, once), -cost(g, once), g]).sort((a, b) => a[0] - b[0] || a[1] - b[1])[0];
    if (r) r[2].push(s); else G.push([s]);
  }
  return G;
};
const tell = (G, once) => { for (const g of G) console.log('  ' + String(cost(g, once)).padStart(5), g.map((s) => s.name).join(', ')); console.log('  ', G.length, 'groups,', G.reduce((a, g) => a + cost(g, once), 0), 'steps'); };
const by = [...all].sort((a, b) => b.sum - a.sum);
console.log('equal functions once, heaviest first'); tell(pack(by, true), true);
let best = null, seed = 7;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
for (let t = 0; t < 4000; t++) {
  const o = [...all].map((s) => [s, s.sum * (.6 + rnd() * .8)]).sort((a, b) => b[1] - a[1]).map((q) => q[0]), G = pack(o, true), v = G.length * 1e6 + G.reduce((a, g) => a + cost(g, true), 0);
  if (!best || v < best[0]) best = [v, G];
}
console.log('best of 4,000 orders'); tell(best[1], true);
{ const u = cost(all, true); console.log('all in one group it would be', u, 'steps: never fewer than', Math.ceil(u / 1200), 'groups'); }
