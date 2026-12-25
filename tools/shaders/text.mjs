// The text of a zone's shaders without building the zone: node tools/shaders/text.mjs <zones/x/shaders/file.ts>:<name>[,<name>] ... > new.json
//
// --travel=zones/x/src/travel.ts before them takes the version for travellers. `name` is the shader's own name, as the zone file knows it, or '*' for all of a file. What `cargo run --release -p cook --example reshade` needs: once from
// the commit that the zone was cooked from, once from now. Run it in a folder whose packages are installed.
import { registerHooks } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Some files keep their shader to themselves and only give out a material, so every shader is let out.
registerHooks({
  load(url, context, next) {
    const r = next(url, context);
    if (!/\/shaders\/\w+\.ts$/.test(url)) return r;
    const text = String(r.source), names = [...text.matchAll(/^const (\w+)(?:: Shader)? = (?:wgsl|shader)\(/gm)].map((m) => m[1]);
    return { ...r, source: text + names.map((n) => `\nexport { ${n} as own_${n} };`).join('') };
  },
});
// A zone with a version for travellers (src/travel.ts) has other places in its shaders there, and that is the version a world is made of.
const out = [], words = process.argv.slice(2), way = words.find((w) => w.startsWith('--travel='));
if (way) (await import(pathToFileURL(resolve(way.slice(9))).href)).travel.on = true;
for (const arg of words.filter((w) => w !== way)) {
  const [file, names] = arg.split(':'), given = Object.values(await import(pathToFileURL(resolve(file)).href));
  const all = [...new Set(given.flatMap((s) => s?.module ?? Object.values(s ?? {}).map((o) => o?.module)).filter((m) => m?.wgsl))];
  for (const name of names === '*' ? all.map((s) => s.name) : names.split(',')) {
    const m = all.find((s) => s.name === name);
    if (!m) throw Error(`${file} has no shader '${name}', only ${all.map((s) => s.name).join(', ')}`);
    out.push({ name, wgsl: m.wgsl, nodes: m.nodes, textures: m.textures, maxOffset: m.maxOffset, usesExtra: m.usesExtra, animated: m.animated });
  }
}
process.stdout.write(JSON.stringify(out));
