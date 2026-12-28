// Does "Fly early" come on a real first visit, and does the world go on moving after it?
//
//   PLAYWRIGHT=/path/to/playwright-core node tools/pages/early.ts <built page> <shard files> [chrome|safari] [options]
//   PLAYWRIGHT=/path/to/playwright-core node tools/pages/early.ts --at https://example.org/ [chrome|safari]
//
//   --mbit 200           the line. As fast as the disk, all would be here before anybody could press the button
//   --limit 40           seconds until the button has to be there
//   --watch 5            seconds that the pictures have to go on after it was pressed
//   --break button       breaks the page on purpose: the engine's worker never answers. It has to go red
//   --break pictures     the pictures end two seconds after the button was pressed. It has to go red
//   --break twice        only with --stand-in and --refuse 30:9: it tries every 2 s while the server refuses. It has to go red
//   --requests 3500      so many requests at most in the whole visit, until all of the world is here. Without it as in
//                        `REQUESTS`
//   --private            a private window, which keeps nothing on disk. Its pieces are smaller, so there are more requests
//   --refuse 1500:60     the server refuses everything (status 429) after so many requests in so many seconds. Without
//                        it, it never does. The page has to say so and to wait. Each of its loaders may only try once in
//                        a while (`pauses.ts`), and all of the world has to be here in the end
//   --turn <file>        where one stands in line for the card, if this copy of the tools isn't the repository
//   --stand-in           a stand-in for the engine and the world, without a card: tries this check, not the page.
//                        <built page> is web/ then, and there are no shard files
//
// One visit in each engine: Chrome on a computer, and Safari's engine in the size of an iPhone. There, in low graphics, no
// second button comes: PLAY itself is ready with the first view, and is pressed in its place. Each has a new
// profile and an address of its own, since Safari's engine keeps files by address beside the profile. The page is
// served as GitHub Pages does it (`line.ts`), or is the one that is online. When something is red the page's own words
// stand below it, and a picture is in out/early.
//
// It needs the real graphics card, so it stands in the shared line (out/flight/running).
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { cpus, loadavg } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { takeTurn } from '../flight/src/steps.ts';
import { temporary } from '../flight/src/temp.ts';
import { serve, type Site } from './line.ts';
import { asked, madeOf } from './names.ts';
import { askerOf, pausesIn, silentIn, wholeOnes } from './pauses.ts';

const { values: o, positionals } = parseArgs({ allowPositionals: true, options: {
  at: { type: 'string' }, mbit: { type: 'string', default: '200' }, limit: { type: 'string', default: '40' }, watch: { type: 'string', default: '5' },
  requests: { type: 'string' }, refuse: { type: 'string' }, private: { type: 'boolean', default: false },
  break: { type: 'string' }, turn: { type: 'string' }, 'stand-in': { type: 'boolean', default: false },
} });
const ENGINES = [['chrome', 'chromium'], ['safari', 'webkit']] as const;
const only = positionals.find((w) => ENGINES.some(([n]) => n === w)), [built, shards] = positionals.filter((w) => w !== only), standIn = o['stand-in'];
if (o.at ? built || o.break : !built || (!shards && !standIn)) throw new Error('Usage: early.ts <built page> <shard files> [chrome|safari], or --at <address>; see the top of the file');
if (o.break && !['button', 'pictures', ...(standIn && o.refuse ? ['twice'] : [])].includes(o.break)) throw new Error('--break is button or pictures, or twice with --stand-in and --refuse');
const limit = Number(o.limit), watch = Number(o.watch), [refuseAt, refuseIn] = (o.refuse ?? '').split(':').map(Number) as [number, number];
/** Seconds for the rest of the world, after the flight was looked at. */
const REST = o.refuse ? 420 : 150;
/** So many requests may a whole visit take: with a disk, and in a private window. Release 39.1 took 2,921 and 2,861 in
 * Chrome and 1,720 in a private window of Safari's engine (24 December 2026, 50 Mbit/s, one visit each), and this is a
 * tenth more. Safari's engine with a disk was counted straight after Chrome's visit, as `publish.sh` runs it, by turns
 * (the night after, 200 Mbit/s, all of it within half a minute): 39.1 took 3,034, 2,899 and 2,934, release 40 took
 * 2,903, 2,978 and 2,621. Single visits scatter from there to 3,154, which release 40 took in a run of `publish.sh`,
 * so limits from one visit and from three were too tight. This one is the 3,154 and a tenth more.
 * In visits with half a turn, release 39 took 6,200 and more in the first minute alone, and GitHub Pages refused.
 *
 * Until a zone is asked for in fewer and larger parts, which is written but not measured yet, 5,000 in Chrome with a disk: the zones of
 * release 52 are 486 MB and not 416, in more and smaller parts, and its visits took 4,711, 4,765 and 4,660, all of it in half a minute at
 * 200 Mbit/s. That is below the 6,200 that GitHub Pages refused, and a page that is refused waits and asks again. Then it goes back to 3,200. */
const REQUESTS: Record<string, [number, number]> = { chrome: [5000, 3150], safari: [3469, 1900] };
const pw = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright-core'), sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const root = join(dirname(fileURLToPath(import.meta.url)), '../..'), out = join(root, 'out/early'), work = temporary('early-');
mkdirSync(out, { recursive: true });
const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1';

// ---- what is served ------------------------------------------------------------------------------

/** A world file with one kind of zone in 3 x 3 cells: enough for the menu. */
function world(): Buffer {
  const all = Buffer.alloc(384 + 128 + 9 * 64);
  all.write('WSWORLD1');
  all.writeUInt32LE(192, 12);
  [['SHRD', 128, 384, 1], ['CELL', 64, 512, 9]].forEach(([tag, stride, from, rows], i) => {
    all.write(tag as string, 128 + i * 32);
    [stride, from, rows].forEach((n, k) => all.writeUInt32LE(n as number, 132 + i * 32 + k * 4));
  });
  all.write('village', 384 + 40);
  return all;
}
/** In place of the engine: the button may come after three seconds, and then there are pictures. Whoever flies gets the
 *  rest of the world in 40 requests, and when the server refuses, it is tried once after 4.5 s and then every 9 s. */
const STAND_IN = (broken: string) => `export default async () => {};
export const page_main = () => {
  const began = performance.now(), screen = window.loadingScreen, { progress, begin } = screen, view = document.getElementById("view");
  let frames = 0, flies = 0, here = false;
  const ask = (part) => fetch("data/village.wshard", { headers: { Range: "bytes=" + part }, cache: "no-store" }).then((r) => r.status === 429);
  const load = async () => {
    let refused = (await Promise.all(Array.from({ length: 40 }, (_, i) => ask(i + "-" + i)))).includes(true);
    if (refused) document.body.insertAdjacentHTML("beforeend", "<p role=status>The server has asked us to slow down</p>");
    for (let wait = 4500; refused; wait = 9000) {
      await new Promise((go) => setTimeout(go, ${broken === 'twice'} ? 2000 : wait));
      refused = await ask("0-0");
    }
    here = true;
  };
  window.engine2 = { state: () => "loading", canFly: () => !!flies, overlay() {}, stop() {}, mouseSpeed() {}, play: () => new Promise(() => {}), pose: async () => {},
    progress: () => ({ frames, cell: [0, 0], at: [0, 2, 0], way: 0 }), results: () => ({ view_to: { pose: [0, 0, 0, 0, 2, 0, 0, 0] } }) };
  const early = () => ${broken !== 'button'} && performance.now() - began > 3000;
  const leave = () => { if (flies) return; flies = performance.now(); document.getElementById("loading")?.remove(); void load(); };
  screen.progress = () => {
    const now = progress(), enough = here || (now.light && early());
    if (enough) leave();
    return { ...now, ready: here, enough, share: 0.3, got: 2e8, total: 7e8, left: 20, early: early() };
  };
  screen.begin = () => { if (early()) leave(); return !!flies; };
  const draw = () => {
    requestAnimationFrame(draw);
    if (${broken === 'pictures'} && flies && performance.now() - flies > 2000) return;
    frames++;
    const g = view.getContext("2d");
    for (let i = 0; i < 400; i++) { g.fillStyle = "hsl(" + Math.random() * 360 + " 60% 50%)"; g.fillRect(Math.random() * view.width, Math.random() * view.height, 9, 9); }
  };
  draw();
};
`;
/** The same page, broken on purpose where somebody said so. */
function pageToTry(): [page: string, data: string] {
  if (!standIn && !o.break) return [built!, shards!];
  const page = join(work, 'page'), data = shards ?? join(work, 'data');
  cpSync(built!, page, { recursive: true });
  if (standIn) {
    mkdirSync(data);
    writeFileSync(join(data, asked(madeOf(built!), 'world.wsworld')), world());
    writeFileSync(join(data, 'village.wshard'), Buffer.alloc(1000));
    writeFileSync(join(page, 'client.js'), STAND_IN(o.break ?? ''));
    writeFileSync(join(page, 'client_bg.wasm'), '');
    writeFileSync(join(page, 'worker.js'), 'postMessage({ here: true });\n');
  } else {
    const file = join(page, 'worker.js'), was = readFileSync(file, 'utf8');
    // Of one worker that is stuck nobody hears a word. Of the other one hears everything, but it draws no more.
    writeFileSync(file, o.break === 'button' ? 'self.onmessage = () => {};\npostMessage({ here: true });\n' : `{
      let ended = false;
      const next = self.requestAnimationFrame.bind(self);
      self.requestAnimationFrame = (draw) => next((at) => (ended ? 0 : draw(at)));
      new BroadcastChannel("early.ts").onmessage = () => setTimeout(() => { ended = true; }, 2000);
    }\n${was}`);
  }
  return [page, data];
}

// ---- one visit -----------------------------------------------------------------------------------

/** Runs in the page: how far it is, and everything that it says itself. `ready`: all is here, as `web/menu.js` tells
 *  it. The engine can fly long before that, since zones come in small pieces. */
const LOOK = `(() => {
  const seen = (e) => !!e && e.checkVisibility({ visibilityProperty: true, opacityProperty: true });
  const text = (e) => (seen(e) ? e.innerText.replace(/\\s+/g, " ").trim() : "");
  const of = (pick) => text(document.querySelector(pick)), ask = (f) => { try { return f() ?? null; } catch (e) { return String(e); } };
  const how = ask(() => window.loadingScreen?.progress?.()) ?? {}, light = !!how.light, button = document.querySelector(light ? "#menu .play" : "#menu .early");
  return {
    light, button: seen(button) && !button.disabled && (!light || "flies" in document.getElementById("menu").dataset), ready: how.ready ?? ask(() => window.engine2?.canFly?.()) === true, share: how.share ?? 0,
    frames: ask(() => window.engine2?.progress?.()?.frames) ?? 0, mode: document.getElementById("menu")?.dataset.mode ?? "no menu", state: ask(() => window.engine2?.state?.()) ?? "no engine",
    corner: of("#sharpening"), fault: of("#loading .fault"), menu: of("#menu .come"), waits: of("#menu .early"), alert: [...document.querySelectorAll("[role=alert], [role=status], #menu-note, #paused")].map(text).filter(Boolean).join(" | "),
    isolated: self.crossOriginIsolated, all: document.body?.innerText.replace(/\\s+/g, " ").trim().slice(0, 500) ?? "",
  };
})()`;
interface Look { light: boolean; button: boolean; ready: boolean; share: number; frames: number; mode: string; state: string; corner: string; fault: string; menu: string; waits: string; alert: string; isolated: boolean; all: string }

async function visit(name: 'chrome' | 'safari', engine: string, site: Site | null): Promise<boolean> {
  const phone = name === 'safari', profile = mkdtempSync(join(work, 'profile-')), said: string[] = [];
  const how = {
    headless: true, ...(phone ? { ignoreHTTPSErrors: true, viewport: { width: 402, height: 714 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true, userAgent: PHONE }
      : { channel: process.env.CHANNEL ?? 'chrome', args: ['--mute-audio', '--use-mock-keychain', '--password-store=basic', ...(site ? [site.trust] : []), ...(standIn ? ['--disable-gpu'] : [])], viewport: { width: 1496, height: 752 }, deviceScaleFactor: 2 }),
  };
  const alone = o.private ? await pw[engine].launch(how) : null, context = alone ? await alone.newContext(how) : await pw[engine].launchPersistentContext(profile, how);
  let last: Look | null = null, dumb = false;
  try {
    // Like a person's browser, or there is no menu.
    await context.addInitScript(`Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });`);
    const p = await context.newPage();
    p.on('pageerror', (e: Error) => said.push(`error: ${e.message.slice(0, 300)}`));
    p.on('console', (m: any) => { if (['error', 'warning'].includes(m.type())) said.push(`console: ${m.text().slice(0, 300)}`); });
    p.on('crash', () => said.push('the page crashed'));
    const began = Date.now(), since = () => ((Date.now() - began) / 1000).toFixed(1);
    /** A page that hangs doesn't answer either. */
    const look = async () => {
      const now: Look | null = await Promise.race([p.evaluate(LOOK).catch(() => null), sleep(3000).then(() => null)]);
      dumb = !now;
      return now && (last = now);
    };
    const red = async (what: string) => {
      await look();
      const file = join(out, `${name}.png`);
      const taken = await p.screenshot({ path: file, timeout: 5000 }).then(() => true, () => false);
      const l = last, words = l ? [['the error', l.fault], ['the menu', l.menu], ['the button', l.waits], ['a note', l.alert], ['all it shows', l.all]].filter(([, t]) => t).map(([w, t]) => `${w}: "${t}"`) : [];
      console.log(`WRONG ${name}: ${what}`);
      if (dumb) console.log('        the page itself doesn\'t answer any more; this is what it said last');
      if (l) console.log(`        it is ${l.mode}, the engine says ${l.state}, ${Math.floor(l.share * 100)}% is here, ${l.frames} pictures so far${l.isolated ? '' : ', no shared memory'}`);
      for (const line of [...words, ...new Set(said)].slice(0, 14)) console.log(`        ${line}`);
      if (taken) console.log(`        picture: ${file}`);
      return false;
    };
    // The page online gets an address of its own too.
    const address = site?.url ?? `${o.at}${o.at!.includes('?') ? '&' : '?'}visit=${began.toString(36)}`;
    void p.goto(address, { waitUntil: 'commit' }).catch((e: Error) => said.push(`it can't be opened: ${e.message.split('\n')[0]}`));

    let here: Look | null = null;
    // GitHub Pages gives a file another mark (ETag) every few minutes, with the same bytes. Here it happens all the time.
    for (let turn = 1; Date.now() - began < limit * 1000; turn++, await sleep(100)) {
      if (!standIn && turn % 3 === 0) site?.another();
      here = await look();
      if (here?.fault || said.includes('the page crashed')) return await red(`it stopped after ${since()} s, before "Fly early" came`);
      if (here?.button) break;
      if (here?.ready) return await red(`all was here after ${since()} s, before "Fly early" could be pressed. That says nothing about the button: --mbit has to be less`);
    }
    if (!here?.button) return await red(`"Fly early" never came in ${limit} s`);
    const came = since(), button = p.locator(here.light ? '#menu .play' : '#menu .early');
    if (o.break === 'pictures' && !standIn) await p.evaluate(`new BroadcastChannel("early.ts").postMessage("end")`);
    const pressed: string = await button[phone ? 'tap' : 'click']({ timeout: 5000 }).then(() => '', (e: Error) => e.message.replace(/\s+/g, ' ').slice(0, 300));
    if (pressed) return await red(`"Fly early" came after ${came} s, but can't be pressed: ${pressed}`);
    let flies: Look | null = null;
    for (const end = Date.now() + 10_000; Date.now() < end && flies?.mode !== 'flying'; await sleep(50)) flies = await look();
    if (flies?.mode !== 'flying') return await red(`"Fly early" was pressed after ${came} s, and 10 s later nobody flies`);

    // The engine's own count, second by second, and one look at what is really on the screen.
    const each: number[] = [];
    let before = flies.frames, changed = 0;
    for (let s = 1; s <= watch; s++) {
      if (s === 2 && !standIn) { site?.another(); changed = Date.now(); }
      await sleep(1000);
      const now = await look();
      if (!now) return await red(`it flies, and in second ${s} the page doesn't answer any more`);
      each.push(now.frames - before);
      if (now.fault || now.mode !== 'flying') return await red(`it flew, and in second ${s} it ends`);
      if (now.frames <= before) return await red(`it flies, but in second ${s} there was no new picture (before that ${each.slice(0, -1).join(', ') || 'none'} a second)`);
      before = now.frames;
    }
    const size = p.viewportSize()!, middle = { x: size.width / 2 - 100, y: size.height / 2 - 100, width: 200, height: 200 };
    const shot: Buffer = await p.screenshot({ path: join(out, `${name}.png`), timeout: 10_000 }).then(() => p.screenshot({ clip: middle, timeout: 10_000 }));
    // A picture of one colour packs into next to nothing.
    if (shot.length < 12_000) return await red(`it counts pictures, but the middle of the screen is empty (${shot.length} bytes)`);
    if (said.some((s) => s.startsWith('error') || s.startsWith('the page crashed'))) return await red('it flies, but not without errors');
    // The files were given other marks on the way, as online. What comes after that has to come all the same.
    if (site) {
      const wrong = await counted(name, site, came, look);
      if (wrong) return await red(wrong);
    }
    const after = changed && site ? site.asked.filter((a) => a.at > changed && a.name.endsWith('.wshard')) : [], whole = site ? wholeOnes(after, site.has) : [];
    if (whole.length || said.some((s) => /not a part|can't be had/.test(s))) return await red(`it flies, but the server's files got another mark, and then ${whole.length} of ${after.length} parts of zones came as whole files`);
    if (changed && site && !after.length) return await red('it flies, but no part of a zone was asked for after the files got another mark. That says nothing: --mbit has to be less');
    console.log(`ok    ${name}: "Fly early" came after ${came} s, and then ${each.join(', ')} pictures a second${changed && site ? `, and ${after.length} parts of zones after the files got another mark` : ''}. ${join(out, `${name}.png`)}`);
    return true;
  } catch (e) {
    console.log(`WRONG ${name}: broke off: ${String((e as Error).message).replace(/\s+/g, ' ').slice(0, 500)}`);
    return false;
  } finally {
    await Promise.race([context.close().then(() => alone?.close()), sleep(10_000)]);
  }
}

/** Waits until all of the world is here, and says what is wrong with the requests that it took. GitHub Pages refuses
 *  everything after some thousands in a few minutes, for all who share an address. */
async function counted(name: string, site: Site, came: string, look: () => Promise<Look | null>): Promise<string> {
  let now: Look | null = null, says = 0;
  const corner: { at: number; text: string }[] = [];
  for (const end = Date.now() + REST * 1000; Date.now() < end && !now?.ready; await sleep(250)) {
    now = await look();
    if (/slow down/.test(`${now?.all} ${now?.alert}`)) says++;
    if (now?.mode === 'flying' && now.corner) corner.push({ at: Date.now(), text: now.corner });
  }
  await sleep(1000);
  const began = site.asked[0]!.at, all = site.asked, before = all.filter((a) => a.at - began < Number(came) * 1000).length, refused = all.filter((a) => a.status === 429);
  const sort = (a: (typeof all)[number]) => (/\.wshard$/.test(a.name) ? (a.end - a.start < 200_000 ? 'small parts of zones' : 'larger ones') : /\.tables$/.test(a.name) ? 'tables' : /\.wshero$/.test(a.name) ? 'people' : /^data\//.test(a.name) ? 'the world\'s own' : 'the page');
  const sums = new Map<string, number>();
  for (const a of all) sums.set(sort(a), (sums.get(sort(a)) ?? 0) + 1);
  const mb = all.reduce((sum, a) => sum + a.sent, 0) / 1e6, cut = all.filter((a) => a.cut).length;
  console.log(`      ${all.length} requests for ${mb.toFixed(0)} MB, ${before} of them before "Fly early", ${cut} broken off, ${refused.length} refused; ${[...sums].map(([what, n]) => `${what} ${n}`).join(', ')}`);
  // All that was asked for from the first refusal until the server answered again, and by whom.
  const pauses = pausesIn(all), after = (at: number) => `${((at - began) / 1000).toFixed(1)} s`;
  if (o.refuse) writeFileSync(join(out, `${name}-asked.json`), JSON.stringify({ began, asked: all }));
  for (const p of pauses) {
    console.log(`      refused from ${after(p.from)} on, and answered again ${p.to < Infinity ? `after ${after(p.to)}` : 'never'}. Asked for meanwhile:`);
    for (const a of p.asked) console.log(`        ${after(a.at)} ${askerOf(a.name)}: ${a.name} ${a.range || 'whole'}, ${a.status}`);
  }
  if (!now?.ready) return `not all of the world is here ${REST} s later`;
  const most = Number(o.requests ?? REQUESTS[name]![Number(o.private)]);
  if (!o.refuse) return refused.length ? `the server refused ${refused.length} requests, after ${all.indexOf(refused[0]!)}` : all.length > most ? `the visit took ${all.length} requests, and ${most} are allowed` : '';
  if (!refused.length) return 'the server never had to refuse anything, which says nothing';
  const early = pauses.flatMap((p) => p.wrong);
  if (early.length) return `the server asked for a pause, and ${early.length} requests came in the middle of it: ${early.slice(0, 5).join('; ')}`;
  const silent = silentIn(pauses, corner);
  if (silent.length) return silent.join('; ');
  return says ? '' : 'the server asked for a pause, and the page never said so';
}

let bad = 0;
try {
  if (!standIn) for (let said = ''; ;) {
    const before = takeTurn(o.turn ?? join(root, 'out/flight/running'), undefined, 'timing');
    if (!before) break;
    if (before.other !== said) console.log(`waiting for ${said = before.other}`);
    await sleep(2000);
  }
  const [page, data] = o.at ? [] : pageToTry();
  for (const [name, engine] of ENGINES) {
    if (only && only !== name) continue;
    // Another port each time is another address.
    const site = page ? await serve(page, data!, work) : null;
    site?.line(Number(o.mbit) || null, 50);
    if (o.refuse) site?.refuse(refuseAt, refuseIn);
    if (!(await visit(name, engine, site))) bad++;
    site?.close();
  }
  if (bad && loadavg()[0]! > 5 * cpus().length) console.log(`This Mac was very busy (${loadavg()[0]!.toFixed(0)}), which makes everything late.`);
} finally {
  rmSync(work, { recursive: true, force: true, maxRetries: 3 });
}
process.exit(bad ? 1 : 0);
