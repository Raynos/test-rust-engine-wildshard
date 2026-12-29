// A server for trials on this computer: `ZONE_KEY=<16 signs or more> node tools/taking/shelf.ts <folder> --port 8300`.
//
// It listens on 127.0.0.1 only. Anybody on this computer may look at the page; whoever wants to change something needs the key. It keeps files by
// their sums and lists by theirs (list.ts), and never deletes one. What is online is one line in the file `now`, which is replaced in one step.
//
//   GET  /-/now            {"id": <sum or null>, "text": <the list's text or null>}
//   POST /-/lacks          JSON with the bytes of each sum; the answer is a list of those that it hasn't got
//   PUT  /-/file/<sum>     a file; it is refused if it has another sum
//   PUT  /-/list           a new list, with `If-Match: <the id that is online, or none>`; all its files have to be there
//   POST /-/back           the list before is online again, with the same `If-Match`
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { parseArgs } from 'node:util';
import { isolation } from '../pages/headers.ts';
import { idOf, LARGE, LONG, readList, SUM, type List } from './list.ts';

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.wasm': 'application/wasm', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.m4a': 'audio/mp4', '.webmanifest': 'application/manifest+json' };

/** An answer that isn't a yes. */
class No extends Error { readonly status: number; constructor(status: number, why: string) { super(why); this.status = status; } }

/** What comes with a request, if it isn't longer than that. */
async function bodyOf(ask: IncomingMessage, most: number): Promise<string> {
  const parts: Buffer[] = []; let all = 0;
  for await (const b of ask as AsyncIterable<Buffer>) { if ((all += b.length) > most) throw new No(413, 'that is too long'); parts.push(b); }
  return Buffer.concat(parts).toString('utf8');
}

/** The server, listening. `port` 0 takes a free one. */
export async function shelf(folder: string, port: number, key: string): Promise<{ server: Server; url: string }> {
  if (key.length < 16) throw new Error('the key needs 16 signs or more');
  for (const d of ['files', 'lists', 'coming']) mkdirSync(join(folder, d), { recursive: true });
  const fileAt = (sum: string): string => join(folder, 'files', sum), listAt = (id: string): string => join(folder, 'lists', `${id}.json`), nowAt = join(folder, 'now');
  let online: { id: string; text: string; list: List } | null = null;
  const open = (id: string): NonNullable<typeof online> => { const text = readFileSync(listAt(id), 'utf8'); if (idOf(text) !== id) throw new Error(`the list ${id} was changed on the disk`); return { id, text, list: readList(text) }; };
  if (existsSync(nowAt)) online = open(readFileSync(nowAt, 'utf8').trim());

  /** Written beside and moved into place, so that nobody ever finds half of one. */
  const put = (to: string, text: string): void => { const part = join(folder, 'coming', randomBytes(8).toString('hex')); writeFileSync(part, text, { flush: true }); renameSync(part, to); };
  /** A list goes online. Its files were all looked for before. */
  const change = (next: NonNullable<typeof online>): void => { put(nowAt, `${next.id}\n`); online = next; };
  /** Two people at once: the second one hears that something else is online than what they looked at. */
  const matches = (ask: IncomingMessage): void => { const is = online?.id ?? 'none', was = ask.headers['if-match']; if (was !== is) throw new No(was === undefined ? 428 : 412, `online is ${is}, and you looked at ${was ?? 'nothing'}`); };
  /** Whether it has the file, and all of it. */
  const has = (sum: string, bytes: number): boolean => existsSync(fileAt(sum)) && statSync(fileAt(sum)).size === bytes;
  const lacking = (list: List): string[] => Object.entries(list.files).flatMap(([name, f]) => (has(f.sha256, f.bytes) ? [] : [name]));
  const wanted = createHash('sha256').update(`Bearer ${key}`).digest();

  async function work(ask: IncomingMessage, path: string): Promise<object> {
    // Sums of both: a comparison of two texts would stop sooner the less is right.
    if (!timingSafeEqual(createHash('sha256').update(ask.headers.authorization ?? '').digest(), wanted)) throw new No(401, 'that needs the key');
    const what = `${ask.method} ${path}`, sum = /^PUT \/-\/file\/([0-9a-f]{64})$/.exec(what)?.[1];
    if (sum) {
      if (has(sum, Number(ask.headers['content-length'] ?? NaN))) { ask.resume(); return { kept: sum }; }
      const part = join(folder, 'coming', randomBytes(8).toString('hex')), real = createHash('sha256'); let all = 0;
      try {
        await pipeline(ask, async function* (from: AsyncIterable<Buffer>) { for await (const b of from) { if ((all += b.length) > LARGE) throw new No(413, 'that file is too large'); real.update(b); yield b; } }, createWriteStream(part, { flags: 'wx', flush: true }));
        if (real.digest('hex') !== sum) throw new No(422, 'what came has another sum');
        renameSync(part, fileAt(sum));
      } finally { rmSync(part, { force: true }); }
      return { kept: sum };
    }
    if (what === 'GET /-/now') return { id: online?.id ?? null, text: online?.text ?? null };
    if (what === 'POST /-/lacks') {
      let sums: unknown; try { sums = JSON.parse(await bodyOf(ask, LONG)); } catch (e) { throw e instanceof No ? e : new No(400, "that isn't JSON"); }
      const all = Object.entries(sums ?? {}); if (Array.isArray(sums) || !all.length || !all.every(([s, bytes]) => SUM.test(s) && Number.isSafeInteger(bytes))) throw new No(400, 'that is no list of sums');
      return all.flatMap(([s, bytes]) => (has(s, bytes as number) ? [] : [s]));
    }
    if (what === 'PUT /-/list') {
      const text = await bodyOf(ask, LONG); let list: List; try { list = readList(text); } catch (e) { throw new No(422, (e as Error).message); }
      // From here on nothing waits, so nobody else comes between the look and the change.
      matches(ask);
      if (list.before !== (online?.id ?? null)) throw new No(412, 'the list was made for another one before it');
      const lacks = lacking(list); if (lacks.length) throw new No(409, `these files haven't come yet: ${lacks.slice(0, 5).join(', ')}${lacks.length > 5 ? ` and ${lacks.length - 5} more` : ''}`);
      const id = idOf(text); put(listAt(id), text); change({ id, text, list });
      return { id };
    }
    if (what === 'POST /-/back') {
      matches(ask);
      const before = online?.list.before; if (!before) throw new No(409, 'there is no list before this one');
      const next = open(before), lacks = lacking(next.list); if (lacks.length) throw new No(409, `the list before can't come back: ${lacks[0]} is gone`);
      change(next);
      return { id: before };
    }
    throw new No(404, 'there is no such thing here');
  }

  function look(ask: IncomingMessage, answer: ServerResponse, path: string): void {
    if (ask.method !== 'GET' && ask.method !== 'HEAD') throw new No(405, 'only to look at');
    const at = path === '/' ? '/index.html' : path, name = at.startsWith('/data/') ? at.slice(1) : `site${at}`;
    const files = online?.list.files ?? {}, f = Object.hasOwn(files, name) ? files[name] : undefined; if (!f) throw new No(404, 'no such file');
    // A name with nine digits of the file's sum never stands for another file: tools/pages/names.ts.
    const tag = `"${f.sha256}"`, head = { ...isolation(path), 'content-type': TYPES[extname(at)] ?? 'application/octet-stream', 'x-content-type-options': 'nosniff', 'cache-control': /-\d{9}\.\w+$/.test(at) ? 'max-age=31536000, immutable' : 'no-cache', 'accept-ranges': 'bytes', etag: tag };
    if (ask.headers['if-none-match'] === tag) return void answer.writeHead(304, head).end();
    // The engine loads a zone in pieces. A piece of a file that has changed since is answered with the whole.
    const range = [tag, undefined].includes(ask.headers['if-range'] as string | undefined) ? /^bytes=(\d+)-(\d*)$/.exec(ask.headers.range ?? '') : null;
    const start = range ? Number(range[1]) : 0, end = Math.min(range?.[2] ? Number(range[2]) : Infinity, f.bytes - 1);
    if (range && start > end) return void answer.writeHead(416, { ...head, 'content-range': `bytes */${f.bytes}` }).end();
    answer.writeHead(range ? 206 : 200, { ...head, 'content-length': end - start + 1, ...(range ? { 'content-range': `bytes ${start}-${end}/${f.bytes}` } : {}) });
    if (ask.method === 'HEAD' || !f.bytes) return void answer.end();
    pipeline(createReadStream(fileAt(f.sha256), { start, end }), answer).catch(() => {}); // the browser hung up
  }

  const server = createServer((ask, answer) => {
    const own = (server.address() as AddressInfo).port;
    void (async () => {
      // A page from elsewhere can give its own name this address, and would be let in as if it were ours.
      if (![`127.0.0.1:${own}`, `localhost:${own}`].includes(ask.headers.host ?? '')) throw new No(421, 'this server is for this computer only');
      let path: string; try { path = decodeURIComponent(new URL(ask.url ?? '/', 'http://x').pathname); } catch { throw new No(400, 'that is no address'); }
      if (!path.startsWith('/-/')) return look(ask, answer, path);
      const text = JSON.stringify(await work(ask, path));
      answer.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }).end(text);
    })().catch((e: unknown) => {
      if (answer.headersSent || answer.destroyed) return void answer.destroy();
      if (!(e instanceof No)) console.error(e);
      // What still comes of a refused file is not waited for.
      answer.writeHead(e instanceof No ? e.status : 500, { 'content-type': 'text/plain; charset=utf-8', connection: 'close' }).end(e instanceof No ? e.message : 'the server failed');
    });
  });
  await new Promise<void>((done, no) => { server.once('error', no); server.listen(port, '127.0.0.1', done); });
  return { server, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}

if (import.meta.main) {
  const { values: v, positionals: [folder] } = parseArgs({ allowPositionals: true, options: { port: { type: 'string' } } }), key = process.env.ZONE_KEY ?? '';
  if (!folder || !Number(v.port) || key.length < 16) { console.error('ZONE_KEY=<16 signs or more> node tools/taking/shelf.ts <folder> --port <port>'); process.exit(2); }
  const { url } = await shelf(resolve(folder), Number(v.port), key);
  console.log(`${url}/ shows what is online in ${resolve(folder)}. It is for this computer only.`);
}
