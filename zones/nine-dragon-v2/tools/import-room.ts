// Bundles the parts of the room's code that draw its city into src/room/city.mjs.
//   node tools/import-room.ts <room folder>     (the room's own packages have to be installed there)
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';

const room = resolve(process.argv[2]!), here = new URL('..', import.meta.url).pathname, out = mkdtempSync(`${tmpdir()}/city-`);
const { build } = await import(`${room}/node_modules/vite/dist/node/index.js`) as { build: (o: object) => Promise<unknown> };
/** Small things that throw dice for each piece: here they come in a few kinds, so that they can be stored once and stand many times. */
const FEW = /\/look\/(things\/\w+|doors\/\w+|kit\/(car|wreck|climb-wall)|green\/\w+|near\/stairs)\.ts$/;
/** The room's physics and unpackers aren't needed to draw, so something that answers everything with itself stands for them. */
const NONE = '\0none', stub = /rapier|meshopt/;
const plugin = {
  name: 'nine-dragon', enforce: 'pre',
  resolveId: (id: string) => (stub.test(id) && !id.startsWith('/') && !id.startsWith('.') ? NONE : null),
  load: (id: string) => (id === NONE ? 'const none = new Proxy(function () {}, { get: (_t, k) => (k === "then" ? undefined : k === Symbol.toPrimitive ? () => 0 : none), apply: () => none, construct: () => none }); export default none; export { none as MeshoptDecoder, none as MeshoptSimplifier };' : null),
  transform(code: string, id: string) {
    const put = (was: string, now: string): void => { if (!code.includes(was)) throw new Error(`${id} has changed: ${was}`); code = code.replace(was, now); };
    if (id.endsWith('look/stand/street.ts')) code += '\nexport const FEW = { most: 0 };\nexport const fewDice = (seed: number): (() => number) => dice(FEW.most ? ((Math.floor(seed) >>> 0) % FEW.most) * 977 + 3 : seed);\n';
    if (FEW.test(id) && code.includes("import { dice } from '../stand/street'")) put("import { dice } from '../stand/street'", "import { fewDice as dice } from '../stand/street'");
    if (id.endsWith('look/things/make.ts')) { put('s instanceof Rough ? s.least : 0;', 's instanceof Rough ? s.least : DETAIL.least;'); put('export function turned(', 'function turning('); code += '\nexport const DETAIL = { least: 0 };\nexport const TURNED = { say: null };\nexport function turned(...a) { const from = a[0].triangles; turning(...a); TURNED.say?.(from, ...a); }\n'; }
    return code;
  },
};
const entry = `${room}/.city-entry.ts`; writeFileSync(entry, readFileSync(`${here}tools/room-entry.ts`));
try {
  await build({ plugins: [plugin], configFile: false, root: room, cacheDir: `${out}/cache`, logLevel: 'error', publicDir: false,
    build: { ssr: true, outDir: out, emptyOutDir: false, minify: process.env.NAMES ? false : 'oxc', target: 'node24', assetsInlineLimit: 0, rollupOptions: { input: entry, external: [/^three/], output: { inlineDynamicImports: true, entryFileNames: 'city.mjs' } } } });
} finally { rmSync(entry); }
const code = readFileSync(`${out}/city.mjs`); writeFileSync(`${here}src/room/city.mjs`, code); rmSync(out, { recursive: true });
const commit = execFileSync('git', ['-C', room, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
writeFileSync(`${here}source.json`, `${JSON.stringify({ room: 'nine-dragon-clean-room', commit, city: '878defec', code: createHash('sha256').update(code).digest('hex') }, null, 1)}\n`);
console.log(`city.mjs: ${code.length} bytes, from ${commit}`);
