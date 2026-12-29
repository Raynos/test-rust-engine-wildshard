// Does anything of the world come over the line that this browser had already?
//
//   PLAYWRIGHT=/path/to/playwright-core node tools/pages/again.ts <built page> <shard files> [chrome|safari] [options]
//
//   --before <page> --with <shard files>   somebody who comes back: first all of that release's world is loaded, and then
//                        this one stands there in its place. The store is full then, and that is where 20.9 MB of a new
//                        zone were lost at a reload in release 50
//   --cut 6.7            seconds after which the first visit is broken off by loading the page again. A list: 2,4,7,12
//   --mbit 100           the line, and --delay 50 ms until an answer begins
//   --query low=1        options for the page's address
//   --write <file>       writes down every range that came, and what the page said of it: a total of 0 means that it has no
//                        store, and that of all zones' files that they aren't open yet
//   --turn <file>        where one stands in line for the card, if this copy of the tools isn't the repository
//
// Three visits with the real engine, each in the same browser: one that is broken off, one until all of the world is here,
// and one more. Red when
// - more than 2 % of what a visit loads came twice within it;
// - the second visit fetches again what was here a second before the first one was broken off;
// - the last one asks for a file of the world that an earlier one had asked for. Somebody who hasn't walked by before may bring a file
//   of their own, and that is no loss.
// It needs the real graphics card, so it stands in the shared line (out/flight/running).
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { loadavg } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { takeTurn } from '../flight/src/steps.ts';
import { temporary } from '../flight/src/temp.ts';
import { serve, type Asked } from './line.ts';
import { noWayOut, stayInside } from '../flight/src/inside.ts';

/** Of what a visit loads, so much may come twice within it. */
export const TWICE = 0.02;
/** What came in the last so many ms before the page went may come again. The list of what is kept is written twice a second. */
export const LAST_MS = 1_000;
export interface Visit { from: number; asked: Asked[] }
type Run = [from: number, to: number];
/** The bytes of a file that these answers brought, each once. */
export function runs(all: Iterable<Pick<Asked, 'start' | 'end'>>): Run[] {
  const out: Run[] = [];
  for (const { start, end } of [...all].filter((a) => a.end > a.start).sort((a, b) => a.start - b.start)) {
    const last = out.at(-1);
    if (last && start <= last[1]) last[1] = Math.max(last[1], end); else out.push([start, end]);
  }
  return out;
}
const size = (r: Run[]) => r.reduce((n, [a, b]) => n + b - a, 0);
const both = (r: Run[], s: Run[]) => r.reduce((n, [a, b]) => n + s.reduce((m, [c, d]) => m + Math.max(0, Math.min(b, d) - Math.max(a, c)), 0), 0);
export interface Sum { /** Bytes of the plain files. */ loaded: number; twice: number; /** Of what was here before this visit. */ again: number; requests: number; /** The files that an earlier visit had asked for too. */ known: string[]; names: string[] }
/** What each visit loaded of the world, and what of that had come before. */
export function sums(visits: Visit[]): Sum[] {
  return visits.map(({ asked }, k) => {
    const sum: Sum = { loaded: 0, twice: 0, again: 0, requests: 0, known: [], names: [] }, files = Map.groupBy(asked.filter((a) => a.name.startsWith('data/')), (a) => a.name);
    for (const [name, all] of files) {
      const came = runs(all), sent = all.reduce((n, a) => n + Math.max(0, a.end - a.start), 0);
      const here = runs(visits.slice(0, k).flatMap((v, i) => v.asked.filter((a) => a.name === name && a.to !== null && a.to < visits[i + 1]!.from - LAST_MS)));
      const again = both(came, here);
      sum.loaded += sent; sum.twice += sent - size(came); sum.again += again; sum.requests += all.length;
      if (visits.slice(0, k).some((v) => v.asked.some((a) => a.name === name))) sum.known.push(name.slice(5));
      if (again) sum.names.push(`${name.slice(5)} ${(again / 1e6).toFixed(2)} MB`);
    }
    return sum;
  });
}
/** What is wrong with a visit that was broken off, a whole one and one more. A piece that lies across the edge of what was
 *  here comes whole, so a little more is no fault. */
export function wrong([first, second, third]: Sum[], slack = 1 << 20): string[] {
  const out: string[] = [], mb = (n: number) => `${(n / 1e6).toFixed(2)} MB`;
  [first!, second!].forEach((s, i) => { if (s.twice > TWICE * s.loaded && s.twice > slack) out.push(`visit ${i + 1} loaded ${mb(s.twice)} of its ${mb(s.loaded)} twice`); });
  if (second!.again > slack) out.push(`after the reload ${mb(second!.again)} came again that were here: ${second!.names.join(', ')}`);
  if (third!.known.length) out.push(`a visit with all of the world here asked again for ${third!.known.join(', ')}`);
  return out;
}

if (import.meta.main) {
  const { values: o, positionals } = parseArgs({ allowPositionals: true, options: { before: { type: 'string' }, with: { type: 'string' }, cut: { type: 'string', default: '6.7' }, mbit: { type: 'string', default: '100' }, delay: { type: 'string', default: '50' }, query: { type: 'string', default: '' }, write: { type: 'string' }, turn: { type: 'string' } } });
  const ENGINES = ['chrome', 'safari'], only = positionals.find((w) => ENGINES.includes(w)), [page, data] = positionals.filter((w) => w !== only);
  if (!page || !data || !o.before !== !o.with) throw new Error('Usage: again.ts <built page> <shard files> [chrome|safari] [--before <page> --with <shard files>]; see the top of the file');
  const pw = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright-core'), sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const root = join(dirname(fileURLToPath(import.meta.url)), '../..'), work = temporary('again-'), query = o.query && `?${o.query}`;
  const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1';
  let bad = 0;
  for (const browser of only ? [only] : ENGINES) for (const cut of o.cut.split(',').map(Number)) {
    // An address of its own: Safari's engine keeps files by address beside the profile.
    const site = await serve(o.before ?? page, o.with ?? data, work), profile = mkdtempSync(join(work, 'profile-')), safari = browser === 'safari';
    for (let said = ''; ;) { const b = takeTurn(o.turn ?? join(root, 'out/flight/running'), undefined, 'timing'); if (!b) break; if (b.other !== said) console.log(`waiting for ${said = b.other}`); await sleep(2000); }
    const ctx = await pw[safari ? 'webkit' : 'chromium'].launchPersistentContext(profile, { headless: true, ...(safari ? noWayOut() : {}), ...(safari
      ? { ignoreHTTPSErrors: true, viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true, userAgent: PHONE, ...(process.env.WEBKIT ? { executablePath: process.env.WEBKIT } : {}) }
      : { channel: 'chrome', args: ['--mute-audio', '--use-mock-keychain', '--password-store=basic', ...stayInside(), site.trust], viewport: { width: 1280, height: 720 } }) });
    try {
      // No report leaves this computer.
      await ctx.addInitScript(`{ const real = window.fetch; if (real) window.fetch = (to, ...more) => String(to?.url ?? to).includes('workers.dev') ? Promise.reject(new Error('a test')) : real.call(window, to, ...more); }`);
      const p = ctx.pages()[0] ?? await ctx.newPage(), said: string[] = [];
      p.on('console', (m: any) => { if (/no disk|kept|store/i.test(m.text()) || m.type() === 'error') said.push(m.text().slice(0, 200)); });
      p.on('pageerror', (e: any) => said.push(String(e).slice(0, 200)));
      /** Until `done`, or for so many seconds. Returns seconds until one could fly and until all was here. */
      const visit = async (go: () => Promise<any>, seconds: number, whole: boolean) => {
        const from = Date.now(), at: Record<string, number> = {}, told: [s: number, got: number, total: number][] = [];
        go().catch(() => {});
        while (Date.now() - from < seconds * 1000) {
          await sleep(50);
          const now = await p.evaluate(`(() => { const r = window.loadingScreen?.progress?.(); return { fly: !!window.engine2?.canFly?.(), all: r?.total > 1e8 && r.got >= r.total, got: r?.got ?? 0, total: r?.total ?? 0 }; })()`).catch(() => null) as { fly: boolean; all: boolean; got: number; total: number } | null;
          if (now && (told.at(-1)?.[1] !== now.got || told.at(-1)?.[2] !== now.total)) told.push([(Date.now() - from) / 1000, now.got, now.total]);
          if (now?.fly) at.fly ??= (Date.now() - from) / 1000;
          // The files that nobody is in a hurry for come last.
          if (now?.all) { at.all ??= (Date.now() - from) / 1000; if (whole && Date.now() - from > at.all * 1000 + 10_000) return { from, at, told }; }
        }
        if (whole) throw new Error(`the world wasn't here after ${seconds} s: the page said ${told.at(-1)?.[1]} of ${told.at(-1)?.[2]} bytes from second ${told.at(-1)?.[0]} on. ${said.slice(-3)}`);
        return { from, at, told };
      };
      const open = () => p.goto(site.url + query, { waitUntil: 'commit' }), reload = () => p.reload({ waitUntil: 'commit' });
      site.line(o.before ? 1000 : Number(o.mbit), Number(o.delay));
      if (o.before) {
        // After one release the store still has some forty free MB. Whoever has seen several has none: pieces of another size are
        // to the page as those of another world.
        for (const old of ['packs=32', '']) {
          const { at } = await visit(() => p.goto(`${site.url}?${[o.query, old].filter(Boolean).join('&')}`, { waitUntil: 'commit' }), 300, true);
          console.log(`${browser}: the release before is here after ${at.all?.toFixed(1)} s${old && `, with ${old}`}`);
          await p.goto('about:blank');
          await sleep(1500);
        }
        await site.goesOnlineWith(page, data);
        site.line(Number(o.mbit), Number(o.delay));
      }
      const times = [await visit(open, cut, false), await visit(reload, 400, true), await visit(reload, 20, false)];
      const visits: Visit[] = times.map(({ from }, i) => ({ from, asked: site.asked.filter((a) => a.at >= from && a.at < (times[i + 1]?.from ?? Infinity)) })), all = sums(visits), is = wrong(all);
      const mb = (n: number) => (n / 1e6).toFixed(1).padStart(6);
      all.forEach((s, i) => console.log(`  ${browser} visit ${i + 1}: ${mb(s.loaded)} MB in ${s.requests} requests, twice within it ${mb(s.twice)}, was here before ${mb(s.again)}${i ? '' : `, broken off after ${cut} s`}; ${Object.entries(times[i]!.at).map(([k, v]) => `${k} ${v.toFixed(1)} s`).join(', ')}`));
      if (o.write) { const to = o.write.replace(/(\.json)?$/, `-${browser}-${cut}.json`); mkdirSync(dirname(to), { recursive: true }); writeFileSync(to, JSON.stringify({ browser, cut, mbit: o.mbit, load: loadavg()[0], times, all, said, visits })); }
      for (const w of is) console.log(`WRONG ${browser}, reload after ${cut} s: ${w}`);
      if (is.length) for (const s of said.slice(0, 8)) console.log(`        ${s}`);
      bad += is.length;
      console.log(`${is.length ? 'RED  ' : 'GREEN'} ${browser}, reload after ${cut} s (load ${loadavg()[0]!.toFixed(0)})`);
    } finally {
      await ctx.close().catch(() => {});
      site.close();
      rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
    }
  }
  process.exit(bad ? 1 : 0);
}
