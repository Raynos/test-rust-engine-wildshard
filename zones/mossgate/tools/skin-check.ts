// How well the skins that stand for crowns from afar hide in their crowns near by, for each tree: node tools/skin-check.ts PACK [bare under ...]
import { BufferAttribute, BufferGeometry } from 'three';
import { readPack } from '../../../packages/sdk/src/read.ts';
import { crownSkin, outside } from '../src/small.ts';
const [file, ...n] = process.argv.slice(2), o = readPack(file), all = o.pack.meshes, sets = n.length ? n.map(Number) : [.1, .94];
for (let i = 0; i < sets.length; i += 2) { const rows: string[] = [], took = new Set<number>(); let worst = 0;
  all.forEach((s, at) => { if (!s.name.endsWith(' from afar')) return; let c = at - 1; while (c >= 0 && (all[c].name !== s.name.slice(0, -10) || took.has(c))) c--; took.add(c);
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(o.f32(all[c].pos, 3), 3)); g.setIndex(new BufferAttribute(o.u32(all[c].idx), 1));
    const skin = crownSkin(g, sets[i], sets[i + 1]), { shows, size } = outside(skin, g); worst = Math.max(worst, shows); rows.push(`${s.name.replace(/.*\/| from afar/g, '')} ${(shows * 100).toFixed(0)}% ${size.toFixed(2)}`); });
  console.log(`bare ${sets[i]} under ${sets[i + 1]}: worst ${(worst * 100).toFixed(0)}% | ${rows.join(' | ')}`); }
