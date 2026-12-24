// Whether anybody has been at an address before. Safari's engine under Playwright keeps a page's own disk by address in ~/Library/WebKit, also when the profile's folder is new and thrown away.
// So a visit is only a first visit if nobody has ever been at its address (localhost or 127.0.0.1, with the port) on this Mac.
import { existsSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
const ROOT = join(homedir(), 'Library/WebKit/org.webkit.Playwright/WebsiteData/Default'), dirs = (d: string): string[] => { try { return readdirSync(d); } catch { return []; } };
/** The folders that belong to a port. An `origin` file holds scheme, host and, after a 1, the port in two bytes, the low one first. */
export function kept(port: number): string[] {
  const found: string[] = [];
  for (const a of dirs(ROOT)) for (const b of dirs(join(ROOT, a))) {
    let f: Buffer; try { f = readFileSync(join(ROOT, a, b, 'origin')); } catch { continue; }
    for (const host of ['localhost', '127.0.0.1']) { const at = f.indexOf(host); if (at >= 0 && f[at + host.length] === 1 && f.readUInt16LE(at + host.length + 1) === port) { found.push(join(ROOT, a, b)); break; } }
  }
  return found;
}
export const portOf = (url: string): number => Number(new URL(url).port);
/** Takes away what a visit of our own left there: only folders of this port that came after `since`. */
export function forget(port: number, since: number): number {
  let n = 0; for (const d of kept(port)) if (d.startsWith(ROOT + '/') && existsSync(join(d, 'origin')) && statSync(join(d, 'origin')).birthtimeMs > since) { rmSync(d, { recursive: true, force: true, maxRetries: 5 }); n++; } return n;
}
