// What does the page do when the server refuses to answer (status 429) and wants a pause, as GitHub Pages does after
// some thousands of requests in a few minutes?
//
//   PLAYWRIGHT=/path/to/playwright-core node tools/pages/refused.ts <built page> <shard files> [chrome|safari] [--turn <file>]
//
// One first visit in each engine, in which the server refuses everything for some seconds, again and again: at the
// very start, when the page itself comes, for its own files, when the tables come, the people, and in the middle of the
// world. Then the page is loaded again while the server refuses. Each time it has to say so, to leave the server alone,
// and to go on by itself, and nobody may ever see the server's own words. In the end one flies.
//
// Chrome sees the page under an address of github.io, so there the reports are counted too. They go nowhere.
// It needs the real graphics card, so it stands in the shared line (out/flight/running).
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { takeTurn } from '../flight/src/steps.ts';
import { temporary } from '../flight/src/temp.ts';
import { serve, type Asked } from './line.ts';
import { noWayOut, stayInside } from '../flight/src/inside.ts';

const { values: o, positionals } = parseArgs({ allowPositionals: true, options: { turn: { type: 'string' }, mbit: { type: 'string', default: '50' } } });
const ENGINES = [['chrome', 'chromium'], ['safari', 'webkit']] as const;
const only = positionals.find((w) => ENGINES.some(([n]) => n === w)), [page, data] = positionals.filter((w) => w !== only);
if (!page || !data) throw new Error('Usage: refused.ts <built page> <shard files> [chrome|safari]');
const pw = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright-core'), sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const root = join(dirname(fileURLToPath(import.meta.url)), '../..'), out = join(root, 'out/refused'), work = temporary('refused-');
mkdirSync(out, { recursive: true });
const HOST = 'visit.github.io';

/** From the first request that fits on the server refuses everything for so many seconds. The first pause is one of
 *  4 to 6 s, so in 7 s it refuses twice in a row. */
interface Rule { what: string; fits: (name: string, zones: number) => boolean; seconds: number; from: number; to: number }
const rules = (): Rule[] => ([
  ['the service worker', (n) => n === 'isolate.js', 3],
  ['the page', (n) => n === 'page.html', 7],
  ['the page\'s own files', (n) => /^client(_bg)?\.(js|wasm)$/.test(n), 3],
  ['the tables', (n) => n.endsWith('.tables'), 7],
  ['the people', (n) => n.endsWith('.wshero'), 3],
  ['the middle of the world', (n, zones) => n.endsWith('.wshard') && zones > 250, 3],
] as [string, Rule['fits'], number][]).map(([what, fits, seconds]) => ({ what, fits, seconds, from: 0, to: 0 }));

/** `says`: only what one sees of it. The menu lies over the loading screen, whose text is there all the same. */
const LOOK = `(() => {
  const seen = (pick) => { const e = document.querySelector(pick); return e?.checkVisibility({ visibilityProperty: true, opacityProperty: true }) ? e.innerText.replace(/\\s+/g, " ").trim() : ""; };
  const how = window.loadingScreen?.progress?.() ?? {}, button = document.querySelector("#menu .play");
  const flies = document.getElementById("menu")?.dataset.mode === "flying";
  return { says: seen("#slower") || (flies ? seen("#sharpening") : seen("#menu") ? seen("#menu .come") : seen("#loading")), all: document.body?.innerText.replace(/\\s+/g, " ").trim().slice(0, 3000) ?? "", isolated: self.crossOriginIsolated, cards: document.querySelectorAll("#menu .card").length,
    button: !!button && !button.disabled && button.checkVisibility(), ready: !!how.ready, frames: window.engine2?.progress?.()?.frames ?? 0, mode: document.getElementById("menu")?.dataset.mode ?? "" };
})()`;
interface Look { says: string; all: string; isolated: boolean; cards: number; button: boolean; ready: boolean; frames: number; mode: string }

async function visit(name: string, engine: string): Promise<string[]> {
  const wrong: string[] = [], reports: string[] = [], all = rules(), chrome = name === 'chrome';
  const site = await serve(page!, data!, work), looks: [at: number, look: Look][] = [];
  site.line(Number(o.mbit), 50);
  let zones = 0, now: Rule | null = null;
  const reload: Rule = { what: 'loaded again meanwhile', fits: () => false, seconds: 7, from: 0, to: 0 };
  site.refuseThese((n) => {
    const at = Date.now();
    zones += n.endsWith('.wshard') ? 1 : 0;
    if (now && at >= now.to) now = null;
    if (!now) {
      now = all.find((r) => !r.from && r.fits(n, zones)) ?? null;
      if (now) [now.from, now.to] = [at, at + now.seconds * 1000];
    }
    return !!now;
  });
  const context = await pw[engine].launchPersistentContext(mkdtempSync(join(work, 'profile-')), { headless: true, viewport: { width: 1280, height: 720 }, ...(chrome
    ? { channel: 'chrome', args: ['--mute-audio', '--use-mock-keychain', '--password-store=basic', site.trust, ...stayInside(`MAP ${HOST} 127.0.0.1`)] } : { ignoreHTTPSErrors: true, ...noWayOut() }) });
  try {
    await context.addInitScript(`Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
      { const real = window.fetch; window.fetch = (to, how) => (/^https:.*[?&]kind=/.test(String(to)) ? (console.debug("REPORT " + String(to).replace(/.*kind=/, "") + ": " + how?.body), Promise.resolve(new Response(""))) : real(to, how)); }`);
    const p = await context.newPage();
    p.on('console', (m: any) => { if (m.text().startsWith('REPORT ')) reports.push(m.text().slice(7)); });
    p.on('pageerror', (e: Error) => wrong.push(`an error: ${e.message.slice(0, 200)}`));
    let last = null as Look | null;
    const look = async () => { const l: Look | null = await Promise.race([p.evaluate(LOOK).catch(() => null), sleep(2000).then(() => null)]); if (l) looks.push([Date.now(), last = l]); return l; };
    const until = async (seconds: number, done: (l: Look) => boolean) => {
      for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(200)) { const l = await look(); if (l && done(l)) return true; }
      return false;
    };
    const pressed = async () => {
      if (!(await until(300, (l) => l.ready))) return void wrong.push(`all isn't here 300 s later. It says: ${last?.all.slice(0, 400)}`);
      if (!last!.button) return;
      await p.locator('#menu .play').click({ timeout: 5000 });
      const before = (await until(15, (l) => l.mode === 'flying')) ? last!.frames : Infinity;
      await sleep(2000);
      if (!((await look())?.frames as number > before)) wrong.push('it was pressed, and nobody flies');
    };
    void p.goto(chrome ? site.url.replace('localhost', HOST) : site.url).catch(() => {});
    // The first visit, until everything on the list was tried and a while of peace after it.
    // Whoever presses asks for the map and the music, so the press comes when the last pause is looked at to its end.
    const over = () => all.every((r) => r.to && Date.now() > Math.max(r.to, r.from + 4500));
    if (!(await until(240, () => over()))) wrong.push(`not tried in 240 s: ${all.filter((r) => !r.to).map((r) => r.what).join(', ')}`);
    await pressed();
    const first = reports.length;
    await p.screenshot({ path: join(out, `${name}-first.png`), timeout: 10_000 }).catch(() => {});

    // Loaded again while the server refuses everything.
    [reload.from, reload.to] = [Date.now(), Date.now() + reload.seconds * 1000];
    now = reload;
    all.push(reload);
    await p.reload({ waitUntil: 'commit' }).catch((e: Error) => wrong.push(`it can't be loaded again: ${e.message.slice(0, 200)}`));
    if (!(await until(6, (l) => l.isolated && l.cards === 10))) wrong.push(`loaded again while the server refuses, it isn't the page: ${last?.all.slice(0, 300)}`);
    await until(6, (l) => /asked us to slow down/.test(l.says));
    await p.screenshot({ path: join(out, `${name}-again.png`), timeout: 10_000 }).catch(() => {});
    await pressed();

    // What went over the line, and what stood on the page.
    const refused = site.asked.filter((a) => a.status === 429);
    for (const r of all.filter((r) => r.from)) {
      const its = refused.filter((a) => a.at >= r.from && a.at < r.to), begins = its[0]?.at;
      if (!begins) { console.log(`      ${name}, ${r.what}: nobody asked`); continue; }
      // After each load the browser itself looks whether there is a new service worker. Nobody can hold that back.
      const mine = r === reload ? site.asked.filter((a) => a.name !== 'isolate.js') : site.asked;
      const early = mine.filter((a: Asked) => a.at > begins + 1500 && a.at < begins + 3900), says = looks.filter(([at, l]) => at > begins && at < r.to + 60_000 && /asked us to slow down/.test(l.says));
      const next = site.asked.find((a) => a.at > begins + 1500 && a.status !== 429);
      console.log(`      ${name}, ${r.what}: ${its.length} refused in ${r.seconds} s, ${early.length} in the middle of the pause, answered again ${next ? `${((next.at - begins) / 1000).toFixed(1)} s later` : 'never'}, ${says.length ? `one reads "${says[0]![1].says.slice(-160)}"` : 'one reads nothing of it'}`);
      if (early.length > 0) wrong.push(`${r.what}: ${early.length} requests in the middle of the pause: ${[...new Set(early.map((a) => a.name))].slice(0, 5).join(', ')}`);
      if (!says.length) wrong.push(`${r.what}: the page never says so`);
    }
    if (looks.some(([, l]) => /Rate limit exceeded/.test(l.all))) wrong.push('the server\'s own words stood on the page');
    const slower = [reports.slice(0, first), reports.slice(first)].map((r) => r.filter((t) => t.startsWith('slower')).length);
    if (chrome) {
      console.log(`      ${name}: reports ${reports.map((t) => t.replace(/\s+/g, ' ').slice(0, 220)).join(' | ') || 'none'}`);
      if (slower.some((n) => n !== 1)) wrong.push(`${slower.join(' and ')} reports of it in the two visits, and it should be one each`);
    }
  } finally {
    await Promise.race([context.close(), sleep(10_000)]);
    site.close();
  }
  return wrong;
}

let bad = 0;
try {
  for (let said = ''; ;) {
    const before = takeTurn(o.turn ?? join(root, 'out/flight/running'), undefined, 'timing'); // it has some seconds for what it looks at
    if (!before) break;
    if (before.other !== said) console.log(`waiting for ${said = before.other}`);
    await sleep(2000);
  }
  for (const [name, engine] of ENGINES) {
    if (only && only !== name) continue;
    const wrong = await visit(name, engine).catch((e) => [`broke off: ${String(e.message).slice(0, 400)}`]);
    console.log(wrong.length ? `WRONG ${name}${wrong.map((w) => `\n        ${w}`).join('')}` : `ok    ${name}: each time it waited, said so and went on by itself`);
    bad += wrong.length ? 1 : 0;
  }
} finally {
  rmSync(work, { recursive: true, force: true, maxRetries: 3 });
}
process.exit(bad ? 1 : 0);
