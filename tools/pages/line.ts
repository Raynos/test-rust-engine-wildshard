// Serves a built page and its world as GitHub Pages does, through a slow line of its own making, and writes
// down what went through it. For `waterfall.ts`; `like.ts` is the plain one.
//
// Like Pages: HTTP/2 (so it needs a certificate, which it makes itself), no isolation headers, ten minutes of
// cache, gzip for whole files and never for a part, tags and ranges. The line is one for everything together.
// Each answer begins after the delay, and so much more on a new connection. What is not acted: packets that
// get lost, and a line that starts slowly and gets faster.
import { execFileSync } from 'node:child_process';
import { closeSync, createReadStream, createWriteStream, existsSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, renameSync, statSync } from 'node:fs';
import { createHash, X509Certificate } from 'node:crypto';
import { createSecureServer, type Http2ServerRequest, type Http2ServerResponse } from 'node:http2';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createGzip } from 'node:zlib';
import { mustFit } from './fits.ts';
import { givenOut } from './names.ts';
import { online, renamed } from './online.ts';

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.wasm': 'application/wasm', '.webp': 'image/webp', '.m4a': 'audio/mp4', '.mp3': 'audio/mpeg', '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json' };
const AS_THEY_ARE = ['.webp', '.png', '.jpg', '.m4a', '.mp3'], TICK_MS = 4, PART = 64 << 10;

export interface Asked { /** Address without the first slash. */ name: string; at: number; /** First and last byte that went out. */ from: number | null; to: number | null; /** Bytes on the line, and which bytes of the plain file that is. */ sent: number; start: number; end: number; size: number; status: number; cut: boolean; /** The part that was asked for, `0-0` for the first byte. Empty: the whole file. */ range: string }
export interface Heard { thread: string; load: number; heard: [kind: string, name: string, from: number, to: number | null, more: any][] }
export interface Site { url: string; /** What Chrome needs to trust this certificate: with errors only ignored, it would keep nothing in its cache. */ trust: string; asked: Asked[]; heard: Heard[]; /** When this server itself stood still for more than 0.1 s, and for how many ms. */ hung: [at: number, ms: number][]; /** Bytes on the line in each 50 ms, by the time they began. */ filled: Map<number, number>; /** The same, of what the browser didn't take though the line was free. */ held: Map<number, number>; /** What is under way is never heard of again, as after a phone was locked. */ forgets(): void; line(mbit: number | null, delay: number, /** `name`, `name:bytes` or `name@ms`: the first request for this file gets no answer, or no more than that, or gets it so late. */ hang?: string): void; /** From now on every file has another mark (ETag) and another time, and is the same as before: GitHub Pages does that whenever another of its servers answers. */ another(): void; /** From now on, whoever asks more than `most` times in `seconds` gets status 429 and nothing else, until it is less again. What is refused counts too. As GitHub Pages on 2026-12-24, for everything that came from one address. */ refuse(most: number, seconds: number): void; /** One answer in `every`, always for the same requests, begins only after `ms`: GitHub Pages has to fetch some parts of a file from further away. */ late(ms: number, every: number): void; /** The line breaks when the first one asks for one of these, and is gone for so long: what is on its way ends, and whoever asks meanwhile gets an error at once. Says when that was, or 0. */ breaks(which: (name: string) => boolean, seconds: number): () => number; /** The server sends up to so many bytes ahead into the line, all answers in one row, and a new answer waits until those are through. From GitHub Pages on 2026-12-26 it was up to 1.2 s of the line. 0: no such row, and all answers share the line alike. */ queue(bytes: number): void; /** From now on whoever asks for a zone or its tables is sent on to this address, which ends in a slash, and gets them over the real line. */ sendOn(to: string): void; /** From now on this page and its world stand here in place of the ones before, as after an upload. */ goesOnlineWith(dist: string, data: string): Promise<void>; /** Refuses these as well, by name. */ refuseThese(which: (name: string) => boolean): void; /** A file that is there and has status 404 in `asked` hasn't been answered yet. */ has(name: string): boolean; close(): void }
export const BIN = 50;

interface File { path?: string; text?: Buffer; packed?: string; size: number; packedSize: number; tag: string; changed: string }
interface Sending { /** Nothing more goes out from this byte on, and nobody says so. */ stops: number; asked: Asked; answer: Http2ServerResponse; fd: number | null; text: Buffer | null; at: number; end: number; packed: boolean; size: number; free: boolean; /** Its first line, which waits in the row too. */ head: (() => void) | null; done: () => void }

/** Every file that such a page and its world consist of online, by name. */
async function laid(dist: string, data: string, work: string, ear: string, card: boolean): Promise<Map<string, File>> {
  mustFit(dist, data);
  const files = new Map<string, File>();
  const add = (name: string, path: string, text?: Buffer) => {
    const s = statSync(path);
    if (s.isDirectory()) return readdirSync(path).forEach((n) => add(`${name}/${n}`, join(path, n)));
    const size = text?.length ?? s.size;
    files.set(name, { path: text ? undefined : path, text, size, packedSize: 0, tag: `${Math.floor(s.mtimeMs).toString(16)}-${size.toString(16)}`, changed: s.mtime.toUTCString() });
  };
  // The folder of a page that is online already, as `prepare.ts` left it, goes out as it is.
  const ready = existsSync(join(dist, 'isolate.js')), given = givenOut(data);
  for (const n of readdirSync(dist)) add(n, join(dist, n));
  for (const n of readdirSync(data)) if (/\.(wshard|wsworld|kinds|traits|map|winds|water|carries|ways|grain|folk|tables|floor|wslife|wslite|wsvoice|wshero|m4a|json|bin)$/.test(n)) add(`data/${ready ? n : given(n)}`, join(data, n));
  const pages = ready ? Object.fromEntries(['index.html', 'page.html', 'isolate.js'].filter((n) => files.has(n)).map((n) => [n, readFileSync(join(dist, n), 'utf8')])) : online(dist, data);
  // The page's workers get an ear, and it has to know them as they are then.
  for (const [n, f] of files) if (/(worker|download)[^/]*\.js$/.test(n)) {
    const text = Buffer.from(`${ear}\n${readFileSync(f.path!, 'utf8')}`);
    add(n, f.path!, text);
    const page = pages['page.html'] ?? '';
    for (const p of ['page.html', 'isolate.js']) if (pages[p]) pages[p] = renamed(pages[p], page, n, text);
  }
  for (const [name, text] of Object.entries(pages)) add(name, join(dist, 'index.html'), Buffer.from(text.replace('<meta charset="utf-8">', (m) => `${m}\n<script>${ear}</script>`)));
  // Packing 700 MB takes half a minute, so what is packed stays for the next time.
  // Without a card nobody gets as far as reading a zone.
  await Promise.all([...files].map(async ([name, f]) => {
    if (AS_THEY_ARE.includes(extname(name)) || (!card && name.endsWith('.wshard'))) return;
    const to = join(work, 'packed', `${name.replaceAll('/', '_') || 'index.html'}-${f.tag}.gz`);
    if (!existsSync(to) || f.text) {
      await pipeline(f.text ? [f.text] : createReadStream(f.path!), createGzip(), createWriteStream(`${to}.${process.pid}`));
      renameSync(`${to}.${process.pid}`, to);
    }
    Object.assign(f, { packed: to, packedSize: statSync(to).size });
  }));

  files.set('', files.get('index.html')!);
  return files;
}

/** `card: false`: the page and its workers find no graphics card. */
export async function serve(dist: string, data: string, work: string, card = true): Promise<Site> {
  const none = 'for (const N of [self.Navigator, self.WorkerNavigator]) if (N) Object.defineProperty(N.prototype, "gpu", { get: () => undefined });\n';
  const ear = (card ? '' : none) + readFileSync(join(import.meta.dirname, 'ear.js'), 'utf8');
  mkdirSync(join(work, 'packed'), { recursive: true });
  const key = join(work, 'key.pem'), cert = join(work, 'cert.pem');
  if (!existsSync(cert)) execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:P-256', '-nodes', '-keyout', key, '-out', cert, '-days', '3650', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1'], { stdio: 'ignore' });

  const files = await laid(dist, data, work, ear, card);
  let bytesPerMs: number | null = null, delay = 0, late = [0, 0], lost = '', most = Infinity, within = 0, refuses: (name: string) => boolean = () => false, elsewhere = '';
  const asked: Asked[] = [], heard: Heard[] = [], sending = new Set<Sending>(), filled = new Map<number, number>(), held = new Map<number, number>();
  const count = (map: Map<number, number>, at: number, bytes: number) => { const bin = Math.floor(at / BIN) * BIN; map.set(bin, (map.get(bin) ?? 0) + bytes); };
  let breaking: { which: (name: string) => boolean; seconds: number; from: number } | null = null;
  let ahead = 0, rowBytes = 0;
  /** What is in the line already, and how much of each answer that is. */
  const inLine = new Map<Sending, number>(), inRow: [Sending, number][] = [];
  let last = 0, timer: NodeJS.Timeout | null = null, turn = 0;
  const finish = (s: Sending) => { sending.delete(s); inLine.delete(s); s.done(); };
  /** Sends as much as the line has let through since the last time, a part of each answer in turn. */
  const pump = () => {
    timer = null;
    const now = Date.now(), all = [...sending];
    if (!all.length) return;
    // A server that comes late sends more: the line itself wouldn't have waited for it.
    let budget = bytesPerMs === null ? Infinity : Math.floor((now - last) * bytesPerMs);
    const most = bytesPerMs === null ? PART * 4 : Math.max(4096, Math.min(PART, Math.ceil(budget / all.length)));
    last = now;
    for (let idle = 0; budget > 0 && idle < all.length;) {
      let s = all[turn++ % all.length]!, share = most;
      if (ahead) {
        for (let none = 0; rowBytes < ahead && none < all.length;) {
          const next = all[turn++ % all.length]!, n = Math.min(PART, next.end - next.at - (inLine.get(next) ?? 0));
          if (!sending.has(next) || n <= 0) { none++; continue; }
          none = 0; rowBytes += n; inRow.push([next, n]); inLine.set(next, (inLine.get(next) ?? 0) + n);
        }
        while (inRow.length && !sending.has(inRow[0]![0])) rowBytes -= inRow.shift()![1];
        if (!inRow.length || !inRow[0]![0].free) break;
        const first = inRow[0]!;
        s = first[0]; share = Math.min(first[1], budget);
        first[1] -= share; rowBytes -= share; inLine.set(s, inLine.get(s)! - share);
        if (!first[1]) inRow.shift();
      }
      if (!sending.has(s) || !s.free) { idle++; continue; }
      const n = Math.min(share, budget, s.end - s.at), part = s.text ? s.text.subarray(s.at, s.at + n) : Buffer.allocUnsafe(n);
      if (s.fd !== null) readSync(s.fd, part, 0, n, s.at);
      idle = 0;
      budget -= n; s.at += n; s.asked.sent += n; s.asked.from ??= now; s.asked.to = now;
      if (!s.packed) s.asked.end = s.at; else if (s.at === s.end) s.asked.end = s.asked.size;
      count(filled, now, n);
      s.head?.(); s.head = null;
      s.free = s.answer.write(part);
      if (!s.free) s.answer.once('drain', () => { s.free = true; wake(); });
      if (s.at >= s.end) { s.answer.end(); finish(s); } else if (s.at >= s.stops) finish(s);
    }
    if (budget > 0 && budget < Infinity) count(held, now, budget);
    if (sending.size) wake();
  };
  const wake = () => { timer ??= setTimeout(pump, TICK_MS); };
  const send = (s: Sending) => { if (!sending.size) last = Date.now(); sending.add(s); wake(); };

  const met = new WeakSet<object>();
  const server = createSecureServer({ key: readFileSync(key), cert: readFileSync(cert) }, (ask: Http2ServerRequest, answer: Http2ServerResponse) => {
    const name = decodeURIComponent(new URL(ask.url, 'https://x').pathname).slice(1), at = Date.now();
    answer.stream.on('error', () => {});
    if (name === '__heard') {
      let body = '';
      ask.setEncoding('utf8').on('data', (d) => { body += d; }).on('end', () => { try { heard.push(JSON.parse(body)); } catch { /* the page was closed */ } answer.writeHead(204).end(); });
      return;
    }
    const slow = late[1]! > 0 && createHash('sha1').update(`${name} ${ask.headers.range}`).digest()[0]! % late[1]! === 0, f = files.get(name);
    const wait = slow ? late[0]! : delay * (met.has(ask.stream.session!) ? 1 : 2);
    met.add(ask.stream.session!);
    const row: Asked = { name: name || 'index.html', at, from: null, to: null, sent: 0, start: 0, end: 0, size: f?.size ?? 0, status: 404, cut: false, range: String(ask.headers.range ?? '').replace('bytes=', '') };
    asked.push(row);
    if (breaking && !breaking.from && breaking.which(row.name)) {
      breaking.from = at;
      for (const s of [...sending]) s.answer.stream.close(2);
    }
    if (breaking?.from && at < breaking.from + breaking.seconds * 1000) {
      row.cut = true;
      row.status = 0;
      return void answer.stream.close(2);
    }
    let lately = 0;
    for (let i = asked.length - 1; i >= 0 && asked[i]!.at > at - within && lately <= most; i--) lately++;
    if (lately > most || refuses(row.name)) {
      row.status = 429;
      setTimeout(() => { if (!answer.stream.destroyed) answer.writeHead(429, { 'content-type': 'text/html', 'retry-after': '0' }).end('Rate limit exceeded'); }, wait);
      return;
    }
    if (elsewhere && /^data\/[\w-]+\.(wshard|tables)$/.test(row.name)) {
      row.status = 302;
      return void answer.writeHead(302, { location: elsewhere + row.name.slice(5), 'access-control-allow-origin': '*', 'cache-control': 'no-store' }).end();
    }
    const [, whose, how, much] = /^(.*?)(?:([:@])(\d+))?$/.exec(lost)!, hangs = whose === row.name && !!lost && ask.method === 'GET', stops = hangs && how !== '@' ? Number(much ?? 0) : Infinity;
    if (hangs) lost = '';
    if (!stops) return;
    setTimeout(() => {
      if (answer.stream.destroyed) { row.cut = true; return; }
      if (!f) return void answer.writeHead(404, { 'content-type': 'text/html' }).end('no such file');
      const head = { 'content-type': TYPES[extname(row.name)] ?? 'application/octet-stream', 'cache-control': 'max-age=600', 'last-modified': f.changed, 'accept-ranges': 'bytes', vary: 'Accept-Encoding', 'access-control-allow-origin': '*' };
      const range = ask.method === 'GET' && [`"${f.tag}"`, f.changed, undefined].includes(ask.headers['if-range'] as string) ? /^bytes=(\d+)-(\d*)$/.exec(ask.headers.range ?? '') : null;
      const pack = !!f.packed && !range && /\bgzip\b/.test(String(ask.headers['accept-encoding'])), tag = `${pack ? 'W/' : ''}"${f.tag}"`;
      if (ask.headers['if-none-match']?.replace('W/', '') === `"${f.tag}"`) { row.status = 304; return void answer.writeHead(304, { ...head, etag: tag }).end(); }
      const size = pack ? f.packedSize : f.size, start = range ? Number(range[1]) : 0, end = range ? Math.min(range[2] ? Number(range[2]) + 1 : Infinity, size) : size;
      if (start >= end) { row.status = 416; return void answer.writeHead(416, { 'content-range': `bytes */${size}` }).end(); }
      row.status = range ? 206 : 200;
      Object.assign(row, { start, end: start });
      const first = () => answer.writeHead(row.status, { ...head, etag: tag, 'content-length': end - start, ...(pack ? { 'content-encoding': 'gzip' } : {}), ...(range ? { 'content-range': `bytes ${start}-${end - 1}/${size}` } : {}) });
      if (ask.method === 'HEAD') { first(); return void answer.end(); }
      if (!ahead) first();
      const fd = pack || f.path ? openSync(pack ? f.packed! : f.path!, 'r') : null;
      const s: Sending = { stops: start + stops, asked: row, answer, fd, text: fd === null ? f.text! : null, at: start, end, packed: pack, size, free: true, head: ahead ? first : null, done: () => { if (fd !== null) closeSync(fd); } };
      answer.stream.on('close', () => { if (sending.has(s)) { row.cut = true; finish(s); } });
      send(s);
    }, wait + (hangs && how === '@' ? Number(much) : 0));
  });
  // A line that stands still because this program does would look like a browser that takes nothing.
  const hung: [at: number, ms: number][] = [];
  let seen = Date.now();
  const pulse = setInterval(() => { const now = Date.now(); if (now - seen > 150) hung.push([seen, now - seen]); seen = now; }, 50);
  const sessions = new Set<{ destroy(): void }>();
  server.on('session', (s) => { sessions.add(s); s.on('close', () => sessions.delete(s)); s.on('error', () => {}); });
  server.on('sessionError', () => {});
  await new Promise<void>((up) => server.listen(0, '127.0.0.1', up));
  const spki = createHash('sha256').update(new X509Certificate(readFileSync(cert)).publicKey.export({ type: 'spki', format: 'der' })).digest('base64');
  return {
    trust: `--ignore-certificate-errors-spki-list=${spki}`,
    url: `https://localhost:${(server.address() as AddressInfo).port}/`, asked, heard, hung, filled, held,
    has: (name) => files.has(name),
    async goesOnlineWith(d, w) { const next = await laid(d, w, work, ear, card); files.clear(); for (const [n, f] of next) files.set(n, f); },
    another() { for (const f of new Set(files.values())) Object.assign(f, { tag: f.tag.replace(/^[0-9a-f]+/, (t) => (parseInt(t, 16) + 8000).toString(16)), changed: new Date(Date.parse(f.changed) + 8000).toUTCString() }); },
    late(ms, every) { late = [ms, every]; },
    refuse(n, seconds) { [most, within] = [n, seconds * 1000]; },
    refuseThese(which) { refuses = which; },
    queue(bytes) { ahead = bytes; },
    sendOn(to) { elsewhere = to; },
    breaks(which, seconds) { const b = breaking = { which, seconds, from: 0 }; return () => b.from; },
    forgets() { for (const s of [...sending]) finish(s); },
    line(mbit, ms, hang = '') { bytesPerMs = mbit === null ? null : mbit * 125; delay = ms; lost = hang; },
    close() { clearInterval(pulse); server.close(); if (timer) clearTimeout(timer); for (const s of sessions) s.destroy(); },
  };
}
