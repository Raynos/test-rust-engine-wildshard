// `wshard look <zone>`: the built zone in the engine's own page, on this computer. A small server gives out the page that comes with
// the kit and the files of this one zone. It listens on 127.0.0.1 only, and it forbids the page to ask anybody else.
import { existsSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { basename, extname, join, relative, sep } from 'node:path';
import { Chrome } from '../../shader/src/check/index.ts';
import { lacks } from './hero-code.ts';
import { decodeHero } from './hero.ts';
import { pageFolder } from './kit.ts';
import { FILES } from './limits.ts';
import { findZone, heroPlaces, repoRoot, slugOf } from './run.ts';
import { voiceFault } from './voice-file.ts';

const KINDS: Record<string, string> = {
  html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', wasm: 'application/wasm', webp: 'image/webp', txt: 'text/plain; charset=utf-8', m4a: 'audio/mp4',
};
/** What the browser itself holds the page to: nobody but this server, whatever a script tries. */
export const ONLY_HERE = "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; worker-src 'self' blob:; connect-src 'self' blob: data:; form-action 'none'; frame-ancestors 'none'; base-uri 'self'";
/** What a zone has beside its pack, by its slug. The pack itself isn't asked for. */
const BESIDE = ['wshard', 'winds', 'water', 'traits', 'map', 'carries', 'tables', 'floor', 'wslife', 'wslite', 'wsvoice'];

export interface Shown { /** The page's folder. */ page: string; /** The zone's own folder. */ folder: string; /** Where it was built to. */ out: string; slug: string }

/** What there is at an address: a file, a text made up here, or nothing. */
export function at(path: string, { page, folder, out, slug }: Shown): { file: string } | { text: string } | undefined {
  const file = (...tries: string[]): { file: string } | undefined => { const found = tries.find((t) => existsSync(t) && statSync(t).isFile()); return found ? { file: found } : undefined; };
  const [, place, name] = /^\/(?:(data|menu)\/)?([\w-]+(?:\.[\w-]+)*)?$/.exec(path) ?? [];
  if (path !== '/' && !name) return undefined;
  if (place === 'data') {
    const [, own, ending] = /^([\w-]+)\.(\w+)$/.exec(name!) ?? [];
    // Beside a world stands who has people in it, and whether they speak. Here that is this zone or nobody.
    if (own === slug && ending === 'folk') return existsSync(join(out, `${slug}.wslife`)) ? { text: `${slug}${existsSync(join(out, `${slug}.wsvoice`)) ? ' voice' : ''}${existsSync(join(out, `${slug}.wslite`)) ? ' phones' : ''}\n` } : undefined;
    if (own === slug && BESIDE.includes(ending!)) return file(join(out, name!));
    if (ending === 'wshero') return file(...heroPlaces(own!, out, folder));
    if (name === `music-${slug}.m4a`) return file(join(folder, name), join(out, name), join(out, 'music', name));
    return undefined;
  }
  if (place === 'menu') { const own = { [`${slug}.webp`]: 'card', [`${slug}-wide.webp`]: 'wide', [`above-${slug}.webp`]: 'above' }[name!]; return own ? file(join(folder, 'menu', `${own}.webp`)) : undefined; }
  if (name === 'credits.txt') { const thanks = [join(folder, name), join(page, name)].filter((f) => existsSync(f)).map((f) => readFileSync(f, 'utf8')); return { text: thanks.join('\n') }; }
  const found = file(join(page, name ?? 'index.html'));
  // A link in the page's folder mustn't lead out of it.
  return found && !relative(realpathSync(page), realpathSync(found.file)).split(sep).includes('..') ? found : undefined;
}

/** The part of a file that was asked for: first and last byte. `null`: there is no such part. */
export function part(range: string | undefined, size: number): [number, number] | null | undefined {
  const [, a, b] = /^bytes=(\d*)-(\d*)$/.exec(range ?? '') ?? [];
  if (a === undefined || (a === '' && b === '')) return undefined;
  const from = a === '' ? Math.max(0, size - Number(b)) : Number(a), to = a === '' || b === '' ? size - 1 : Math.min(Number(b), size - 1);
  return from >= size || from > to ? null : [from, to];
}

export interface Served { address: string; /** Everything that was asked for, and what was answered. */ asked: { path: string; status: number }[]; close: () => Promise<void> }
export async function serve(shown: Shown, port = 0): Promise<Served> {
  const asked: Served['asked'] = [];
  const server = http.createServer((q, a) => {
    const path = ((): string => { try { return decodeURIComponent((q.url ?? '/').split(/[?#]/)[0]!); } catch { return ''; } })();
    const say = (status: number, body: Buffer | string, more: http.OutgoingHttpHeaders = {}): void => {
      asked.push({ path, status });
      a.writeHead(status, {
        'content-type': 'text/plain; charset=utf-8', 'content-length': Buffer.byteLength(body), 'accept-ranges': 'bytes', 'cache-control': 'no-store', 'content-security-policy': ONLY_HERE, 'cross-origin-resource-policy': 'same-origin', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
        // These two give the page shared memory, which the engine needs. `fresh.html` is there to be without them.
        ...(path === '/fresh.html' ? {} : { 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp' }), ...more,
      });
      a.end(q.method === 'HEAD' ? undefined : body);
    };
    // Another website could point its own name at 127.0.0.1 and read what lies here.
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(q.headers.host ?? '')) return say(403, 'only for this computer');
    if (q.method !== 'GET' && q.method !== 'HEAD') return say(405, 'only GET and HEAD');
    const found = at(path, shown); if (!found) return say(404, 'no such file');
    const body = 'text' in found ? Buffer.from(found.text) : readFileSync(found.file), kind = { 'content-type': KINDS[extname(path).slice(1) || 'html'] ?? 'application/octet-stream' }, some = part(q.headers.range, body.length);
    if (some === null) return say(416, '', { 'content-range': `bytes */${body.length}` });
    if (some) return say(206, body.subarray(some[0], some[1] + 1), { ...kind, 'content-range': `bytes ${some[0]}-${some[1]}/${body.length}` });
    return say(200, body, kind);
  });
  await new Promise<void>((ok, no) => { server.once('error', no); server.listen(port, '127.0.0.1', ok); }).catch((e: NodeJS.ErrnoException) => { throw e.code === 'EADDRINUSE' ? new Error(`Something else listens on port ${port}.\n  Fix: add --port ${port + 1}`) : e; });
  return { address: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, asked, close: () => new Promise((r) => { server.close(() => r()); server.closeAllConnections(); }) };
}

/** Where the picture of a zone is taken from: `zone.view` in its TypeScript. */
export function viewIn(traits: string): number[] | undefined {
  const all = /^view (.+)$/m.exec(traits)?.[1]!.split(' ').map(Number); return all?.length === 5 && all.every(Number.isFinite) ? all : undefined;
}
/** The address for one zone. Without a hero of its own one looks through one's own eyes: the kit has no body. */
export const addressOf = (served: string, { slug }: Shown, traits: string, more = ''): string => `${served}?zone=${slug}&hero=${/^hero ([\w-]+)/m.exec(traits)?.[1] ?? 0}${more}`;

/** What to know of the zone's own hero before one looks: that they aren't made yet, or what they can do only online. */
export function heroSays({ out, folder }: Pick<Shown, 'out' | 'folder'>, traits: string): string | undefined {
  const name = /^hero ([\w-]+)/m.exec(traits)?.[1]; if (!name) return undefined;
  const file = [out, folder].map((f) => join(f, 'heroes', `${name}.wshero`)).find((f) => existsSync(f));
  if (!file) return `NOT SEEN: ${name}.wshero isn't there yet. Make it with \`npx wshard hero ${basename(folder)}/heroes/${name}.ts\``;
  try {
    const { lent } = lacks(decodeHero(readFileSync(file)));
    return lent.length ? `Your hero borrows some movements from the engine, and those show only online: ${lent.join(', ')}. Here one walks or falls instead.` : undefined;
  } catch (e) { return `NOT SEEN: ${file} can't be read: ${(e as Error).message}`; }
}

/** The pictures of the menu: the same view twice, 1,920 x 1,241 behind it and 760 x 491 on the card. */
const WIDE = [1920, 1241] as const, CARD = 760;
const QUALITIES = [88, 80, 70, 60, 50, 40];

export async function look(target: string, { port, pictures }: { port?: number; pictures: boolean }): Promise<number> {
  const { folder, file } = findZone(target), root = repoRoot(folder), slug = await slugOf(file), out = join(root, 'out'), page = pageFolder(root);
  if (!page.path) throw new Error(`The page to look with isn't here: ${page.why}`);
  if (!existsSync(join(out, `${slug}.wshard`))) throw new Error(`There is no ${join(out, `${slug}.wshard`)} to look at.\n  Fix: npx wshard build ${target}`);
  const shown: Shown = { page: page.path, folder, out, slug }, traits = existsSync(join(out, `${slug}.traits`)) ? readFileSync(join(out, `${slug}.traits`), 'utf8') : '', view = viewIn(traits);
  if (pictures) {
    if (!view) throw new Error(`Nobody knows where from.\n  Fix: say zone.view([x, y, z], yaw, pitch) in ${basename(file)}, a good place to see the zone, and build it again`);
    const served = await serve(shown); try { await photograph(served, shown, traits, view); } finally { await served.close(); }
    return 0;
  }
  // The zone can be looked at all the same: what they say is there to read.
  const voices = voiceFault(join(out, `${slug}.wsvoice`), basename(folder)); if (voices) console.log(`NOT HEARD: ${voices}`);
  const own = heroSays(shown, traits); if (own) console.log(own);
  const served = await serve(shown, port ?? 8200);
  console.log(`${slug} is at ${addressOf(served.address, shown, traits)}\nOpen it in Chrome. After another build load the page again. Ctrl+C ends this. Nobody but this computer sees it, and the page asks nobody else.`);
  await new Promise<void>((r) => { process.once('SIGINT', r); process.once('SIGTERM', r); });
  await served.close(); return 0;
}

async function photograph(served: Served, shown: Shown, traits: string, view: number[]): Promise<void> {
  const chrome = await Chrome.start(['--force-color-profile=srgb', '--hide-scrollbars']).catch((e: Error): never => { throw new Error(`The pictures need Chrome and a graphics card: ${e.message}.\n  Fix: install Chrome, or say where it is: CHROME=<its path>`); });
  try {
    await chrome.visit(addressOf(served.address, shown, traits, '&menu=0&overlay=0&loading=0&names=0'), ...WIDE);
    const why = await chrome.run(async (pose: number[]) => {
      const w = window as unknown as { engine2?: { ready: Promise<unknown>; pose(p: number[]): Promise<unknown> } }, nap = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
      for (let i = 0; i < 150 && !w.engine2; i++) await nap(200);
      if (!w.engine2) return `the engine didn't start. The page says: ${document.body.innerText.trim().slice(0, 300)}`;
      // `pose` ends when all that is seen from there has come.
      const said = await Promise.race([w.engine2.ready.then(() => w.engine2!.pose(pose)).then(() => '', (e: unknown) => String((e as Error)?.message ?? e)), nap(170_000).then(() => 'it was not all there after 170 s')]);
      if (!said) await nap(1500);    // light and shade settle
      return said;
    }, [0, 0, 0, ...view], 240_000);
    if (why) { const lost = served.asked.filter((q) => q.status >= 400).map((q) => q.path); throw new Error(`The engine didn't show ${shown.slug}: ${why}${lost.length ? `\n  Not there: ${[...new Set(lost)].join(', ')}` : ''}`); }
    mkdirSync(join(shown.folder, 'menu'), { recursive: true });
    for (const [name, wide] of [['wide', WIDE[0]], ['card', CARD]] as const) {
      const most = FILES[`menu/${name}.webp`]; let picture: Buffer = Buffer.alloc(0), quality = 0;
      for (quality of QUALITIES) { picture = await chrome.photo(quality, wide / WIDE[0]); if (picture.length <= most) break; }
      writeFileSync(join(shown.folder, 'menu', `${name}.webp`), picture);
      console.log(`  menu/${name}.webp, ${wide} wide, ${picture.length.toLocaleString('en-US')} bytes, quality ${quality}`);
    }
    console.log(`Look at both before you hand the zone in. Another place: zone.view, build, and this again`);
  } finally { await chrome.stop(); }
}
