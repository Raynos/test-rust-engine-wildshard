// `browsers.ts` for `publish.sh`: each browser may repeat once, because a busy Mac makes it miss a wait of a
// few seconds. A check that goes wrong both times stops the upload, at whatever size: that is a fault that slow
// machines show. The only way past are the known faults below, and they are printed every time.
//
//   PLAYWRIGHT=/path/to/playwright-core node tools/pages/twice.ts <built page>
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Faults that somebody has understood, that are online already, and whose cure is on its way. Out with each as soon as
 *  its cure is in. `says`: all that may be wrong in that check, or it counts as another fault. */
const KNOWN: { check: string; says: RegExp; why: string }[] = [];

export interface Wrong { where: string; check: string; says: string[] }
/** What `browsers.ts` found wrong, from what it printed. */
export function wrongs(text: string): Wrong[] {
  const found: Wrong[] = [];
  for (const line of text.split('\n')) {
    const m = /^WRONG ([^:]+): (.*)$/.exec(line);
    if (m) found.push({ where: m[1]!, check: m[2]!, says: [] });
    else if (/^ {8}\S/.test(line)) found.at(-1)?.says.push(line.trim());
  }
  return found;
}
export const known = (w: Wrong) => KNOWN.find((k) => k.check === w.check && w.says.length > 0 && w.says.every((s) => k.says.test(s)));

/** The checks that stop the upload after both tries. A try without an answer (null) broke off by itself. */
export function stops(first: Wrong[] | null, second: Wrong[] | null): string[] {
  if (!second) return ['the second try broke off'];
  const before = new Set((first ?? []).filter((w) => !known(w)).map((w) => w.check));
  return [...new Set(second.filter((w) => !known(w) && before.has(w.check)).map((w) => w.check))];
}

/** The second try looks only at the screens where something was wrong. All of them if one isn't known by its name. */
export function sizesOf(open: Wrong[]): string {
  const sizes = open.map((w) => SIZES[w.where.replace(/^\w+, /, '')]);
  return sizes.every(Boolean) ? [...new Set(sizes)].join(',') : '';
}
const SIZES: Record<string, string> = Object.fromEntries([...readFileSync(join(import.meta.dirname, 'browsers.ts'), 'utf8').matchAll(/\['([\w ]+)', (\d+), (\d+)\]/g)].map(([, name, w, h]) => [name!, `${w}x${h}`]));

const page = process.argv[2];
if (import.meta.main) {
  if (!page) throw new Error('Usage: twice.ts <built page>');
  const look = (browser: string, say: (s: string) => void, sizes = '') => new Promise<Wrong[] | null>((done) => {
    let text = '';
    const run = spawn(process.execPath, [join(import.meta.dirname, 'browsers.ts'), browser, page], { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, SIZE: sizes || (process.env.SIZE ?? '') } });
    run.stdout.on('data', (d) => { text += d; say(String(d)); });
    run.on('close', (code) => { const w = wrongs(text); done(code && !w.length ? null : w); });
  });
  // All three side by side, and each one's words together when it is done.
  const bad = await Promise.all(['chrome', 'safari', 'firefox'].map(async (browser) => {
    const said: string[] = [], add = (s: string) => { said.push(s); }, line = (s: string) => { said.push(`${s}\n`); };
    let stop: string[] = [];
    const first = await look(browser, add), open = first?.filter((w) => !known(w));
    let all = first ?? [];
    if (!open || open.length) {
      line(`AGAIN   ${browser}: ${open ? open.map((w) => `"${w.check}"`).join(', ') : 'it broke off'}`);
      const second = await look(browser, add, open ? sizesOf(open) : '');
      stop = stops(first, second);
      all = [...all, ...(second ?? [])];
      for (const s of stop) line(`TWICE   ${browser}: ${s}`);
      if (!stop.length) for (const w of [...(open ?? []), ...second!.filter((x) => !known(x))]) line(`ONCE    ${w.where}: ${w.check}: ${w.says.join('; ')}`);
    }
    for (const w of all) { const k = known(w); if (k) line(`KNOWN   ${w.where}: ${w.check}: ${k.why}`); }
    process.stdout.write(said.join(''));
    return stop.length;
  }));
  process.exit(bad.some((n) => n) ? 1 : 0);
}
