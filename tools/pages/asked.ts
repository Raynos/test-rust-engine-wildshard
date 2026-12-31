// Is everything that the page may ask for among the files that go online?
//
//   node tools/pages/asked.ts <built page> <shard files> <world>
//
// Before `prepare.ts` with its folders, or after it with <out>/site and <out>/data. Release 38 was built and tested,
// and nobody had seen that H in Pine Hollow asks for an elk that was in no folder: a missing file is only noticed by
// whoever does the one thing that needs it.
//
// The names come out of the page's scripts, its style sheets and index.html, out of the engine's source (crates/), and
// once more out of the built engine itself. Where a name is put together, `NAMES` says which ones there can be. A new
// way to put one together is an error until it stands there. What may be missing stands in `MAY_LACK`, with the reason.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { zstdDecompressSync } from 'node:zlib';
import { fileOf } from './fits.ts';
import { lying, plain as named } from './names.ts';

/** No files, or files that this release may do without, and why. */
export const MAY_LACK: Record<string, string> = {
  'client_bg.js': 'the name by which the built engine asks for its functions, and no file',
  'life_bg.js': 'the name by which the built engine asks for its functions, and no file',
  'isolate.js': 'online.ts writes it as the page goes online, and loading.js asks for it only where it is',
  'phone_world.wsworld': 'loading.js only looks whether the list of files has it: a release without files of the iPhones\' own has none',
  'page.html': 'online.ts writes it as the page goes online, and states.js asks for it only where it is',
};

const ENDS = 'js|css|html|wasm|webp|png|jpe?g|svg|ico|txt|m4a|bin|json|ws[a-z]+|tables|kinds|traits|map|ways|folk|loose|shade|winds|water|carries';
const without = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
const plain = (name: string) => name.replace(/^\.?\//, '').replace(/\?.*$/s, '');

/** What a script, a style sheet or index.html names, with `*` for each part that is only known when it runs. */
export function inPage(text: string): string[] {
  const hole = String.raw`\$\{(?:[^{}"'\x60]|"[^"]*"|'[^']*')*\}`, found: string[] = [];
  // `./data/${fileOf(file, "traits")}` in `menu.js`: under the name that it has online.
  const bare = without(text).replace(/\$\{fileOf\(\w+, "(\w+)"\)\}/g, '${a}${b}.$1');
  for (const m of bare.matchAll(new RegExp(`(["'\`])((?:\\.?/)?(?:[\\w./-]|${hole})+\\.(?:${ENDS}|${hole}))(?:\\?[^"'\`]*)?\\1`, 'g'))) found.push(m[2]!.replace(new RegExp(hole, 'g'), '*'));
  for (const m of bare.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) if (!/^(data:|#|https?:)/.test(m[1]!)) found.push(m[1]!);
  return found.map(plain).filter((n) => !/^_bg\.wasm$/.test(n));
}

/** The same for the engine's source, up to its tests. */
export function inEngine(text: string): string[] {
  const bare = without(text.split(/^#\[cfg\(test\)\]\s*\nmod /m)[0]!), found: string[] = [];
  // Not `"from \"./client.js\""`: a text that the engine looks for in a script, and asks nobody for.
  for (const m of bare.matchAll(/"(\.\/[^"\s\\]+)"/g)) found.push(m[1]!.replace(/\{[^}]*\}/g, '*'));
  // `p.beside(name, "wsworld")`, `beside(&made, name, "tables")` and, beside the world's file, `with(url, &made, "kinds")`: all in `params.rs`.
  for (const m of bare.matchAll(/\bbeside\((?:&?[\w.]+, )?[\w:]+, "(\w+)"\)/g)) found.push(`data/**.${m[1]}`);
  // `self.ask(&about(kind).0, "floor")` and `self.ask("world", "grain")` in `floors.rs`, which hands both on to `beside`.
  for (const m of bare.matchAll(/\bself\.ask\((?:"(\w+)"|[^",]+), "(\w+)"\)/g)) found.push(`data/${m[1] ?? '**'}.${m[2]}`);
  for (const m of bare.matchAll(/\bwith\(\w+, &[\w.]+, "(\w+)"\)/g)) found.push(`data/**.${m[1]}`);
  // `Coming::text("carries")`: `winds.rs` puts that behind the world's name.
  for (const m of bare.matchAll(/(?:Coming::text|Coming::new|Self::new)\("([a-z]+)"/g)) if (/winds|water|carries|Coming/.test(bare)) found.push(`data/**.${m[1]}`);
  return found.map(plain);
}

/** The names of the zones that a world file has. `prepare.ts` packs it. */
export function zonesIn(sent: Buffer): string[] {
  const file = sent.readUInt32LE(0) === 0xfd2fb528 ? zstdDecompressSync(sent) : sent;
  if (file.toString('latin1', 0, 8) !== 'WSWORLD1') throw new Error('this is no world file');
  for (let at = 128; at < file.readUInt32LE(12); at += 32) {
    if (file.toString('latin1', at, at + 4) !== 'SHRD') continue;
    const [stride, from, rows] = [4, 8, 12].map((n) => file.readUInt32LE(at + n)) as [number, number, number];
    return [...Array(rows)].map((_, i) => file.toString('utf8', from + i * stride + 40, from + i * stride + 80).replace(/\0.*$/s, ''));
  }
  throw new Error('this world file has no zones');
}

/** The zones whose card says that they are early, `zone.menu({ early: true })`. Such a one may go online before anybody has taken its pictures: the menu then shows its name alone. */
export const early = (traits: string): string[] => traits.split(/^zone /m).slice(1).filter((part) => /^menu early$/m.test(part)).map((part) => part.split('\n')[0]!.trim());

export interface Known { world: string; home: string; zones: string[]; heroes: string[]; music: string[]; /** Those where somebody lives, those where they speak, and those where phones have them too. */ folk?: string[]; voices?: string[]; phones?: string[] }
/** Which names there can be where one is put together. The second star of two is what `names.ts` puts there online. */
const NAMES: Record<string, (k: Known) => string[]> = {
  'data/**.wsworld': (k) => [`data/${k.world}.wsworld`],
  'data/**.kinds': (k) => [`data/${k.world}.kinds`],
  'data/**.traits': (k) => [`data/${k.world}.traits`],
  // `menu.js` asks for a single zone's only where the address names one, never online.
  'data/*.traits': (k) => [`data/${k.world}.traits`],
  'data/**.map': (k) => [`data/${k.world}.map`],
  'data/*.map': (k) => [`data/${k.world}.map`],
  'data/*.ways': (k) => [`data/${k.world}.ways`],
  'data/**.winds': (k) => [`data/${k.world}.winds`],
  'data/**.water': (k) => [`data/${k.world}.water`],
  'data/**.carries': (k) => [`data/${k.world}.carries`],
  // In `params.rs`: the three before this one.
  'data/**.*': (k) => ['winds', 'water', 'carries'].map((e) => `data/${k.world}.${e}`),
  'data/*.wsworld': (k) => [`data/${k.world}.wsworld`],
  'data/world*.wsworld': (k) => [`data/${k.world}.wsworld`],
  // In `folk.js`, for a page that doesn't tell each file's name.
  'data/*.*': (k) => ['wsworld', 'ways', 'traits', 'winds', 'water', 'carries'].map((e) => `data/${k.world}.${e}`),
  'data/*.wshard': (k) => k.zones.map((z) => `data/${z}.wshard`),
  // (a version's word stands before the name, or nothing: `zone` in params.rs)
  'data/**.wshard': (k) => k.zones.map((z) => `data/${z}.wshard`),
  'data/**.tables': (k) => k.zones.map((z) => `data/${z}.tables`),
  'data/**.folk': (k) => (k.folk?.length ? [`data/${k.world}.folk`] : []),
  'data/**.wslife': (k) => (k.folk ?? []).map((z) => `data/${z}.wslife`),
  'data/**.wslite': (k) => (k.phones ?? []).map((z) => `data/${z}.wslite`),
  'data/**.wsvoice': (k) => (k.voices ?? []).map((z) => `data/${z}.wsvoice`),
  'data/**.floor': (k) => k.zones.map((z) => `data/${z}.floor`),
  'data/*.wshero': (k) => k.heroes.map((h) => `data/${h}.wshero`),
  'data/music-*.m4a': (k) => k.music.map((m) => `data/music-${m}.m4a`),
  'menu/above-*.webp': (k) => k.zones.map((z) => `menu/above-${z}.webp`),
  'menu/**.webp': (k) => k.zones.flatMap((z) => [`menu/${z}.webp`, `menu/${z}-wide.webp`]),
  // `live.rs` starts one of these two.
  '*.js': () => ['live.js', 'folk.js'],
};

/** Every file name that `found` stands for, and those ways to put one together that nobody has told this check. */
export function spelled(found: Iterable<string>, known: Known): { files: Set<string>; unknown: string[] } {
  const files = new Set<string>(), unknown: string[] = [];
  for (const name of new Set(found)) {
    if (!name.includes('*')) files.add(name);
    else if (NAMES[name]) for (const n of NAMES[name](known)) files.add(n);
    else unknown.push(name);
  }
  return { files, unknown };
}

/** The pieces of music that a world's traits name, and the seconds of each loop. */
export const pieces = (traits: string): [string, number][] => traits.split(/^zone /m).flatMap((part, i): [string, number][] => {
  const m = i ? /^music ([\d.]+)$/m.exec(part) : /^music (roads) ([\d.]+)$/m.exec(part);
  return m ? [i ? [part.split('\n')[0]!.trim(), Number(m[1])] : [m[1]!, Number(m[2])]] : [];
});

/** The names in a built engine. Its texts lie there without anything between them, so `horse.wshero` may stand right before `camel`: our own endings end by themselves. */
export const inBytes = (text: string): string[] => [...text.matchAll(new RegExp(`\\./(data/[\\w-]+\\.(?:ws(?:hero|hard|world)|(?:${ENDS})(?![\\w])))`, 'g'))].map((m) => m[1]!);
const all = (folder: string, end: RegExp): string[] => readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((n) => end.test(n)).map((n) => join(folder, n));
/** What is wrong, and how many files were asked for. `crates` is the source that the engine was built from. */
export function check(page: string, data: string, world: string, crates: string): { wrong: string[]; files: number } {
  const wrong: string[] = [], found = new Map<string, string>();
  const add = (names: string[], where: string) => { for (const n of names) if (!found.has(n)) found.set(n, where); };
  for (const f of all(page, /\.(js|css|html)$/)) add(inPage(readFileSync(f, 'utf8')), f.slice(page.length + 1));
  for (const c of ['client', 'life', 'bots']) for (const f of all(join(crates, c, 'src'), /\.rs$/)) if (!/(^|[/_])tests?\.rs$/.test(f)) add(inEngine(readFileSync(f, 'utf8')), f.slice(crates.length + 1));
  for (const f of all(page, /\.wasm$/)) add(inBytes(readFileSync(f).toString('latin1')), f.slice(page.length + 1));

  // The head of the world's traits has all whom one can be, the spirit too, and the mounts that zones bring: crates/net/src/heroes.rs.
  const told = lying(data, `${world}.traits`), head = existsSync(told) ? readFileSync(told, 'utf8').split(/^zone /m)[0]! : '';
  const heroes = [...head.matchAll(/^(?:hero|mount) ([\w-]+)$/gm)].map((m) => m[1]!);
  const script = existsSync(join(page, 'music.js')), home = /^home ([\w-]+)$/m.exec(head)?.[1] ?? '';
  // Each zone says how long its loop is, and the world of the roads.
  const says = existsSync(told) ? readFileSync(told, 'utf8') : '', music = pieces(says).map(([name]) => name), later = new Set(early(says).flatMap((z) => [`menu/${z}.webp`, `menu/${z}-wide.webp`]));
  const zones = zonesIn(readFileSync(lying(data, `${world}.wsworld`)));
  // Nothing is asked for where a list is empty, so an empty one would pass.
  for (const [what, list] of Object.entries({ heroes, zones, home: home ? [home] : [], ...(script ? { music } : {}) })) if (!list.length) wrong.push(`no ${what} found: this check no longer understands where they stand`);

  // The map in the game has a part for each zone. One that is missing in there is a blank cell, and the page says nothing of it.
  const drawn = lying(data, `${world}.map`), parts = existsSync(drawn) ? new Set([...readFileSync(drawn, 'utf8').matchAll(/^zone ([\w-]+)$/gm)].map((m) => m[1]!)) : null;
  for (const z of parts ? zones.map((z) => z.replace(/\.wshard$/, '')) : []) if (!parts!.has(z)) wrong.push(`${z} isn't on the map: ${world}.map has no part for it. Its ${z}.map has to lie beside its file before \`tables\` puts them together`);
  // In a folder that goes online only today's own names count: one of the release before is another file.
  const online = existsSync(join(page, 'page.html')), where = (n: string): string => {
    // The page itself may say a file's whole name, as in its list of files. That has to be today's.
    const there = online ? lying(data, named(n)) : join(data, n);
    return n === named(n) || basename(there) === n ? there : join(data, `${n}-not-of-today`);
  };
  // Without the world's list the page asks for nobody, and that is no fault.
  const list = where(`${world}.folk`), lines = existsSync(list) ? readFileSync(list, 'utf8').split('\n').map((l) => l.trim().split(/\s+/)).filter(([zone, word]) => zone && word !== 'call') : [];
  const folk = lines.map(([zone]) => zone!), having = (word: string) => lines.filter((l) => l.slice(1).includes(word)).map(([zone]) => zone!), voices = having('voice'), phones = having('phones');
  const { files, unknown } = spelled(found.keys(), { world, home, zones, heroes, music, folk, voices, phones });
  for (const n of unknown) wrong.push(`${n} in ${found.get(n)}: nobody has told tools/pages/asked.ts which names that can be`);
  for (const n of [...files].sort()) {
    if (MAY_LACK[n] || later.has(n) || existsSync(n.startsWith('data/') ? where(n.slice(5)) : join(page, n))) continue;
    wrong.push(`${n} is missing. ${found.has(n) ? `It stands in ${found.get(n)}` : 'Its name is put together'}`);
  }
  return { wrong, files: files.size };
}

/** What is wrong with the inhabitants. The page's own program for them has to take the world file as it lies there, plain
 *  or packed, and the ways of every zone, and somebody has to be alive after a while where the game starts, in cell 0 0. Release 38
 *  was built, tested and filmed on plain files, and on those that go online nobody lived in the world. */
export async function lives(page: string, data: string, world: string): Promise<string[]> {
  const read = (path: string) => new Uint8Array(readFileSync(path)), wrong: string[] = [];
  try {
    const bind = new Function('self', `${readFileSync(join(page, 'folk.js'), 'utf8')}\n;return wasm_bindgen;`)({});
    await bind({ module_or_path: read(join(page, 'life_bg.wasm')) });
    const [traits, ...texts] = ['traits', 'winds', 'water', 'carries'].map((e) => lying(data, `${world}.${e}`)).map((f) => existsSync(f) ? readFileSync(f, 'utf8') : '');
    /** Opens every zone of a world as the page does. `before`: what stands before the names of the files that low graphics take. */
    const opened = (before: string, whose: string) => {
      const own = readFileSync(lying(data, `${before}${world}.wsworld`)), ways = read(lying(data, `${before}${world}.ways`)), folk = new bind.Folk(new Uint8Array(own), traits, 0, 1);
      for (const zone of zonesIn(own).map((z) => z.replace(/\.wshard$/, ''))) {
        // Bytes 224 to 240 of a zone's file are the first half of its `root_hash`. Without its movers nobody rides here.
        const none = new Uint8Array(), root = read(fileOf(data, `${before}${world}.wsworld`, zone)).subarray(224, 240);
        if (folk.open(zone, root, ...texts, none, none, ways) < 0) wrong.push(`nobody would live in ${zone}${whose}: ${folk.notes().join(', ') || `${before}${world}.ways has none for it`}`);
      }
      return folk;
    };
    for (const [before, whose] of [['lean_', ' on phones'], ['phone_', ' on phones that pack their shapes']] as const) if (existsSync(lying(data, `${before}${world}.wsworld`))) opened(before, whose);
    const folk = opened('', '');
    folk.should_be(20);
    // Half a minute, in steps of 50 ms. What is solid can't be had here, so they only stand and walk on their ways.
    for (let n = 1; n <= 600; n++) {
      folk.go(n * 50, new Int32Array([0, 0]), new Float32Array([20, 3, 30, 0, 0, -1]));
      for (let want; (want = folk.wants()); ) folk.bring(want[0], want[1], undefined);
      while (folk.tell());
    }
    if (!(folk.people() > 0)) wrong.push(`nobody is alive half a minute after the start`);
  } catch (e) {
    wrong.push(`the inhabitants' program ends, so nobody would live in the world: ${e}`);
  }
  return wrong;
}

if (import.meta.main) {
  const [page, data, world] = process.argv.slice(2);
  if (!page || !data || !world) throw new Error('Usage: asked.ts <built page> <shard files> <world>');
  const { wrong, files } = check(page, data, world, join(import.meta.dirname, '../../crates'));
  wrong.push(...await lives(page, data, world));
  for (const w of wrong) console.log(`WRONG ${w}`);
  console.log(wrong.length ? `${wrong.length} wrong: the page asks for ${files} files` : `all right: the page asks for ${files} files, all are there, and somebody lives there`);
  process.exitCode = wrong.length ? 1 : 0;
}
