// Serves a built page, or what `prepare.ts` leaves in <out>/site, and its world as fast as the disk, for checks on the real card.
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize } from 'node:path';
import { mustFit } from './fits.ts';
import { isolation } from './headers.ts';

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.webp': 'image/webp' };

export async function plain(page: string, data: string): Promise<{ url: string; asked: string[]; close: () => void }> {
  mustFit(page, data);
  /** Every file of the world that somebody fetched something of, in the order of asking. HEAD fetches nothing: the page asks that way how long a zone's file is. */
  const asked: string[] = [];
  const server = createServer((ask, answer) => {
    const path = normalize(decodeURIComponent(new URL(ask.url!, 'http://x').pathname)), file = path.startsWith('/data/') ? join(data, path.slice(6)) : join(page, path);
    if (path.startsWith('/data/') && ask.method !== 'HEAD') asked.push(path.slice(6));
    const head = { ...isolation(path), 'Accept-Ranges': 'bytes', 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' };
    if (!existsSync(file) || statSync(file).isDirectory()) return void answer.writeHead(404, head).end();
    const { size } = statSync(file), part = /^bytes=(\d+)-(\d*)$/.exec(ask.headers.range ?? '');
    const [start, end] = part ? [+part[1]!, Math.min(part[2] ? +part[2] : size - 1, size - 1)] : [0, size - 1];
    if (part && start >= size) return void answer.writeHead(416, { ...head, 'Content-Range': `bytes */${size}` }).end();
    answer.writeHead(part ? 206 : 200, { ...head, 'Content-Length': size ? end - start + 1 : 0, ...(part ? { 'Content-Range': `bytes ${start}-${end}/${size}` } : {}) });
    if (!size) return void answer.end();
    createReadStream(file, { start, end }).on('error', () => answer.destroy()).pipe(answer);
  });
  await new Promise<void>((up) => server.listen(0, '127.0.0.1', up));
  // The site online opens through a service worker, only for the two headers that this server sends itself.
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/${existsSync(join(page, 'page.html')) ? 'page.html' : 'index.html'}`;
  return { url, asked, close: () => { server.close(); server.closeAllConnections(); } };
}
