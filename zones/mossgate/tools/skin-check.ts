// How well the skins that stand for crowns from afar hide in their crowns near by, and how much of them they cover, for each tree:
//   node tools/skin-check.ts PACK [ringsxround ...]
import { BufferAttribute, BufferGeometry } from 'three';
import { readPack } from '../../../packages/sdk/src/read.ts';
import { before, crownSkin, tucked } from '../src/small.ts';
const [file, ...n] = process.argv.slice(2), o = readPack(file), all = o.pack.meshes, took = new Set<number>(), say = (v: number): string => `${(v * 100).toFixed(1)}%`;
all.forEach((s, at) => { if (!s.name.endsWith(' from afar')) return; let c = at - 1; while (c >= 0 && (all[c].name !== s.name.slice(0, -10) || took.has(c))) c--; took.add(c);
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(o.f32(all[c].pos, 3), 3)); g.setIndex(new BufferAttribute(o.u32(all[c].idx), 1));
  const plain = before(crownSkin(g), g), rows = [`plain: before ${say(plain.all)}, covers ${say(plain.covers)}`, ...n.map((r) => { const [a, b] = r.split('x').map(Number), t = tucked(crownSkin(g, undefined, undefined, a, b), g), w = before(t, g); return `${r}: before ${say(w.all)}, worst ${say(w.worst)}, covers ${say(w.covers)}`; })];
  console.log(`${s.name.replace(/.*\/| from afar/g, '')} (${all[c].idx.n / 3}) | ${rows.join(' | ')}`); });
