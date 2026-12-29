// The side that brings something to a server like shelf.ts. It knows no address by itself, and takes only one on this computer.
import { createReadStream } from 'node:fs';
import { Agent, request } from 'node:http';
import { pipeline } from 'node:stream/promises';
import { join } from 'node:path';
import { idOf, readList, type Entry, type List } from './list.ts';

export interface Target { port: number; key: string }
export interface Online { id: string; list: List }

/** The server that somebody names. Anything but a plain address on this computer is refused, and so is a missing key. */
export function targetOf(to: string | undefined, key: string | undefined): Target {
  if (!to) throw new Error('Say where it goes, with --to http://127.0.0.1:<port>. This program knows no server by itself.');
  let url: URL; try { url = new URL(to); } catch { throw new Error(`${to} is no address.`); }
  if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(url.hostname) || !url.port) throw new Error(`${to} isn't on this computer. Only http://127.0.0.1:<port> is taken.`);
  if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw new Error('The address is only http://127.0.0.1:<port>, with nothing before or behind it. The key goes into ZONE_KEY.');
  if (!key) throw new Error("The server's key has to be in ZONE_KEY.");
  return { port: Number(url.port), key };
}

/** One question. Nothing is followed to another address, and no proxy is asked: `http.request` with its own agent does neither. */
async function ask(t: Target, method: string, path: string, more: { headers?: Record<string, string>; text?: string; file?: string; bytes?: number } = {}): Promise<unknown> {
  const agent = new Agent();
  try {
    return await new Promise((yes, no) => {
      const length = more.file === undefined ? Buffer.byteLength(more.text ?? '') : more.bytes!;
      const r = request({ host: '127.0.0.1', port: t.port, method, path, agent, headers: { authorization: `Bearer ${t.key}`, 'content-length': length, ...more.headers } }, (answer) => {
        const parts: Buffer[] = [];
        answer.on('data', (b: Buffer) => parts.push(b)); answer.on('error', no);
        answer.on('end', () => {
          const text = Buffer.concat(parts).toString('utf8');
          if (answer.statusCode !== 200) return no(new Error(`The server says no (${answer.statusCode}): ${text.slice(0, 500)}`));
          try { yes(JSON.parse(text)); } catch { no(new Error("What answers there is no server for zones.")); }
        });
      });
      r.on('error', (e: NodeJS.ErrnoException) => no(e.code === 'ECONNREFUSED' ? new Error(`Nothing listens on port ${t.port} of this computer.`) : e));
      if (more.file === undefined) r.end(more.text ?? ''); else pipeline(createReadStream(more.file), r).catch(no);
    });
  } finally { agent.destroy(); }
}

/** What is online, or nothing yet. */
export async function online(t: Target): Promise<Online | null> {
  const { id, text } = (await ask(t, 'GET', '/-/now')) as { id: string | null; text: string | null };
  if (id === null || text === null) return null;
  if (idOf(text) !== id) throw new Error("The server's list isn't the one that it says.");
  return { id, list: readList(text) };
}

/** The files of a list that the server hasn't got, each sum once. */
export async function lacks(t: Target, list: List): Promise<[string, Entry][]> {
  const bySum = new Map(Object.entries(list.files).map(([name, f]) => [f.sha256, [name, f] as [string, Entry]])), missing = (await ask(t, 'POST', '/-/lacks', { text: JSON.stringify(Object.fromEntries([...bySum].map(([sum, [, f]]) => [sum, f.bytes]))) })) as string[];
  return missing.map((s) => { const f = bySum.get(s); if (!f) throw new Error('The server misses a file that nobody named.'); return f; });
}

/** Brings what is missing, the world before the page, and the list last. Until then nobody sees any of it; if it breaks off, the same again goes on
 *  from there. The server looks at each file's sum, so one that has changed on the disk since the list was written is refused. */
export async function send(t: Target, folder: string, text: string, tell: (line: string) => void = () => {}): Promise<string> {
  const list = readList(text), was = list.before ?? 'none', now = (await online(t))?.id ?? 'none';
  if (now === idOf(text)) { tell('It is online already.'); return now; }
  if (now !== was) throw new Error('Something else has gone online since the trial run. Make a new one.');
  const missing = (await lacks(t, list)).sort(([a], [b]) => (a < b ? -1 : 1));
  for (const [name, f] of missing) {
    if (f.old) throw new Error(`${name} is of the list before, and the server hasn't got it any more.`);
    tell(`${name}, ${f.bytes.toLocaleString('en-US')} bytes`);
    await ask(t, 'PUT', `/-/file/${f.sha256}`, { file: join(folder, name), bytes: f.bytes });
  }
  return ((await ask(t, 'PUT', '/-/list', { text, headers: { 'if-match': was } })) as { id: string }).id;
}

/** The list before is online again. `from`: the one that is online now, as somebody has just seen it. */
export const back = async (t: Target, from: Online): Promise<string> => ((await ask(t, 'POST', '/-/back', { headers: { 'if-match': from.id } })) as { id: string }).id;
