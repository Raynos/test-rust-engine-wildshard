// Lays out the online demo in a folder: the built page, and a world with the shards it names.
//
//   node tools/pages/prepare.ts <built page> <shard files> <world> <out>
//
// `<out>/site` is the page, `<out>/data` the big files. They travel apart, because git takes no
// file over 100 MB: tools/pages/publish.sh puts the big ones in a release.
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [dist, data, world, out] = process.argv.slice(2);
if (!dist || !data || !world || !out) throw new Error('Usage: prepare.ts <built page> <shard files> <world> <out>');
const here = dirname(fileURLToPath(import.meta.url));

for (const folder of ['site', 'data']) {
  rmSync(join(out, folder), { recursive: true, force: true });
  mkdirSync(join(out, folder), { recursive: true });
}

cpSync(dist, join(out, 'site'), { recursive: true });
copyFileSync(join(here, 'isolate.js'), join(out, 'site', 'isolate.js'));

const page = join(out, 'site', 'index.html');
const html = readFileSync(page, 'utf8');
const start = '<script type="module">';
if (html.split(start).length !== 2) throw new Error(`index.html should have exactly one ${start}`);
// Until the page is isolated it waits: isolate.js is about to load it again.
writeFileSync(page, html.replace(start,
  `<script src="isolate.js"></script>\n${start}\n  if (!crossOriginIsolated) await new Promise(() => {});`));

const names = [`${world}.wsworld`];
const file = readFileSync(join(data, names[0]!)).toString('latin1');
for (const name of readdirSync(data)) {
  // The whole name: "all-glowfen" doesn't name "glowfen".
  const whole = new RegExp(`(?<![\\w-])${name.slice(0, -'.wshard'.length)}(?![\\w-])`);
  if (name.endsWith('.wshard') && whole.test(file)) names.push(name);
}
if (names.length < 2) throw new Error(`${names[0]} names none of the shards in ${data}`);
let bytes = 0;
for (const name of names) {
  copyFileSync(join(data, name), join(out, 'data', name));
  bytes += statSync(join(data, name)).size;
}
// The menu offers the worlds that data/worlds.json lists. Only this one goes online.
const list = join(data, 'worlds.json');
const worlds = (existsSync(list) ? JSON.parse(readFileSync(list, 'utf8')).worlds : []).filter((w: { file: string }) => w.file === world);
writeFileSync(join(out, 'data', 'worlds.json'), `${JSON.stringify({ worlds })}\n`);
console.log(`${names.length} files, ${(bytes / 1e6).toFixed(0)} MB: ${names.join(' ')}`);
// GitHub Pages takes sites up to 1 GB.
if (bytes > 950e6) throw new Error('too big for GitHub Pages');
