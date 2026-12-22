// Serves a built page and its world on this Mac as GitHub Pages does online, to try a first visit.
//
//   node tools/pages/like.ts <port> <built page> <shard files>
//
// Like there: no isolation headers (isolate.js sets them up with a reload), ten minutes of cache, files
// packed with gzip for browsers but never a part of one, tags, and ranges. Files are packed once, at the
// start. It is as fast as the disk; for a slow line, a wait before each answer and a 503 now and then:
//
//   cd tools/flight; node flight.ts load 'http://127.0.0.1:<port>/' --times 1 --line 50 --first 0.15 --busy 5 --wait
import { createReadStream, createWriteStream, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { createGzip } from 'node:zlib';

const [port, dist, data] = process.argv.slice(2);
if (!port || !dist || !data) throw new Error('Usage: like.ts <port> <built page> <shard files>');
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.wasm': 'application/wasm', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg' };
const AS_THEY_ARE = ['.webp', '.png', '.jpg'];
const START = '<script type="module">';

/** By address: the file, the same packed, or a page that was changed on the way. */
interface Served { file?: string; text?: Buffer; packed?: string; size: number; tag: string; changed: string }
const served = new Map<string, Served>();
const store = mkdtempSync(join(tmpdir(), 'like-pages-'));
for (const end of ['SIGINT', 'SIGTERM'] as const) process.on(end, () => process.exit(0));
process.on('exit', () => rmSync(store, { recursive: true, force: true }));

function add(address: string, file: string): void {
  const s = statSync(file);
  if (s.isDirectory()) return readdirSync(file).forEach((n) => add(`${address}/${n}`, join(file, n)));
  served.set(address, { file, size: s.size, tag: `${Math.floor(s.mtimeMs / 1000).toString(16)}-${s.size.toString(16)}`, changed: s.mtime.toUTCString() });
}
for (const n of readdirSync(dist)) add(`/${n}`, join(dist, n));
for (const n of readdirSync(data)) if (/\.(wshard|wsworld|tables|json)$/.test(n)) add(`/data/${n}`, join(data, n));
add('/isolate.js', join(fileURLToPath(new URL('.', import.meta.url)), 'isolate.js'));
// The same change as in prepare.ts.
const html = readFileSync(join(dist, 'index.html'), 'utf8');
if (html.split(START).length !== 2) throw new Error(`index.html should have exactly one ${START}`);
const text = Buffer.from(html.replace(START, `<script src="isolate.js"></script>\n${START}\n  if (!crossOriginIsolated) await new Promise(() => {});`));
const page = { ...served.get('/index.html')!, file: undefined, text, size: text.length };
served.set('/', page).set('/index.html', page);

let count = 0;
await Promise.all([...served].map(async ([address, s]) => {
  if (!s.file || AS_THEY_ARE.includes(extname(address))) return;
  const to = join(store, String(count++));
  await pipeline(createReadStream(s.file), createGzip(), createWriteStream(to));
  s.packed = to;
}));

createServer((ask, answer) => {
  const address = decodeURIComponent(new URL(ask.url!, 'http://x').pathname);
  const s = served.get(address);
  if (!s) return void answer.writeHead(404, { 'content-type': 'text/html' }).end('no such file');
  const head = { 'content-type': TYPES[address === '/' ? '.html' : extname(address)] ?? 'application/octet-stream', 'cache-control': 'max-age=600', 'last-modified': s.changed, 'accept-ranges': 'bytes', vary: 'Accept-Encoding' };
  const pack = s.packed && !ask.headers.range && /\bgzip\b/.test(String(ask.headers['accept-encoding']));
  const tag = `${pack ? 'W/' : ''}"${s.tag}"`;
  if (ask.headers['if-none-match']?.replace('W/', '') === `"${s.tag}"`) return void answer.writeHead(304, { ...head, etag: tag }).end();
  const send = (status: number, more: object, length: number, body?: () => NodeJS.ReadableStream) => {
    answer.writeHead(status, { ...head, etag: tag, ...more, 'content-length': length });
    if (ask.method === 'HEAD' || !body) return void answer.end(ask.method === 'HEAD' ? undefined : s.text);
    pipeline(body(), answer).catch(() => {}); // the browser hung up
  };
  if (pack) return send(200, { 'content-encoding': 'gzip' }, statSync(s.packed!).size, () => createReadStream(s.packed!));
  // HEAD answers for the whole, and so does a range of a file that has changed since.
  const range = ask.method === 'GET' && s.file && [`"${s.tag}"`, s.changed, undefined].includes(ask.headers['if-range'] as string) && /^bytes=(\d+)-(\d*)$/.exec(ask.headers.range ?? '');
  if (!range) return send(200, {}, s.size, s.file ? () => createReadStream(s.file!) : undefined);
  const start = Number(range[1]), end = Math.min(range[2] ? Number(range[2]) : Infinity, s.size - 1);
  if (start > end) return void answer.writeHead(416, { 'content-range': `bytes */${s.size}` }).end();
  send(206, { 'content-range': `bytes ${start}-${end}/${s.size}` }, end - start + 1, () => createReadStream(s.file!, { start, end }));
}).listen(Number(port), '127.0.0.1', () => console.log(`http://127.0.0.1:${port}/ serves ${dist} and ${data} as GitHub Pages would`));
