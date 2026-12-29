// A phone that is put away and taken up again. An iPhone's drawing worker then stood for good in `getMappedRange`, and in `unmap`, of a
// buffer that was mapped before the sleep: the call that waits for Safari's graphics process. So here is a card where such a call takes
// 15 s, for a buffer from before the sleep always, and for any until the card has answered after a return. Does anything go to the card
// while the page is hidden, does anything touch it before its answer, how long do the pictures stand still, and what comes of a card
// that never answers? Another time the card went away 0.8 s after a return, and the browser gave the page no other: what comes of that,
// if it refuses none, two, or every one? With the real engine, in the folders of a laid out release, with one picture under way and with more.
//   PLAYWRIGHT=... [WEBKIT=...] [TURN=<the card's turn file>] node tools/pages/away.ts <site> <data> chrome|safari [android] [--anew] [--keep=<folder>]
// `--anew`: only what comes of a lost card. `--keep`: the first pictures after each new load, as files.
// The browser goes by an iPhone's name, or by an Android phone's: a computer's page draws on while it is hidden.
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { heldByParent, takeTurn } from '../flight/src/steps.ts';
import { temporary } from '../flight/src/temp.ts';
import { serve } from './line.ts';
import { noWayOut, stayInside } from '../flight/src/inside.ts';

const words = process.argv.slice(2), [site, data, engine, name] = words.filter((w) => !w.startsWith('--')), sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
if (!site || !data || !['chrome', 'safari'].includes(engine!)) throw new Error('Usage: away.ts <site> <data> chrome|safari');
const only = words.includes('--anew'), keep = words.find((w) => w.startsWith('--keep='))?.slice(7);
/** So long the pictures may stand still after a return. So long after the page is hidden the last work may go out. */
const BACK_MS = 500, LAST_MS = 300;
/** So long until one flies again on a new page, if the worker is refused at once each time: the middle one of three rounds. */
const ANEW_MS = 5000;
/** Where nothing lies under the camera one sees the sky. So the lower half of the first picture after a new load is held against the same
 *  view some seconds later: 16 by 16 fields, and so far may a field's colours be off, of 255, in so many fields of 256. */
const FAR_OFF = 60, FIELDS = 12;
/** On foot one's own body steps into the picture after half a second, into the middle columns. */
const BODY = [6, 7, 8, 9];
/** At the fourth silence in one visit the engine used to give up, and at the second it took smaller pools. */
const RETURNS = 10;
const work = temporary('away-'), safari = engine === 'safari', pw = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright-core'), own = join(work, 'site');
cpSync(site, own, { recursive: true });
writeFileSync(join(own, 'worker.js'), `{ const card = new BroadcastChannel("card"), owed = { reports: 0, numbers: 0 };
  let sent = 0, kept = 0, maps = 0, hung = 0, early = 0, stands = false, answers = 0, asked = 0, dead = new WeakSet(), old = new WeakSet(), away = [], refuses = 0, slow = 0, mutes = 0, device = null;
  const B = GPUBuffer.prototype, Q = GPUQueue.prototype;
  card.onmessage = ({ data }) => {
    if (data.lose) Object.assign(owed, data.lose), kept = 0;
    // The loaders are made of the same file, and send nothing.
    else if (data === "?") sent > 0 && card.postMessage({ sent, kept, maps, hung, early, asked });
    // The card goes away, and the next so many requests get none, at once or after so many ms, or one that never answers.
    else if (data.dies !== undefined) { refuses = data.dies; slow = data.slow; mutes = data.mutes; device?.destroy(); }
    // The phone sleeps now, and the card will answer so many ms after the first question that follows, or never.
    else if (data.sleeps !== undefined) { Object.assign(owed, { reports: 0, numbers: 0 }); for (const b of away) old.add(b); away = []; stands = true; answers = data.sleeps; hung = early = asked = 0; }
  };
  const G = GPU.prototype, A = GPUAdapter.prototype, adapter = G.requestAdapter, opens = A.requestDevice;
  G.requestAdapter = function (...all) { return refuses > 0 ? (refuses--, slow ? new Promise((ok) => setTimeout(ok, slow, null)) : Promise.resolve(null)) : adapter.apply(this, all); };
  A.requestDevice = function (...all) { return opens.apply(this, all).then((d) => { if (mutes > 0) mutes--, dead.add(d.queue); return device = d; }); };
  const real = { report: Q.onSubmittedWorkDone, map: B.mapAsync, submit: Q.submit };
  Q.onSubmittedWorkDone = function () {
    const said = real.report.call(this);
    if (dead.has(this)) return new Promise(() => {});
    if (stands) {
      asked++;
      if (answers < 0) return dead.add(this), stands = false, new Promise(() => {});
      return new Promise((ok) => setTimeout(() => { stands = false; ok(); }, answers));
    }
    if (owed.reports > 0) return owed.reports--, kept++, new Promise(() => {});
    return said;
  };
  B.mapAsync = function (...all) {
    maps++; away.push(this);
    const said = real.map.apply(this, all);
    if (owed.numbers > 0) return owed.numbers--, kept++, new Promise(() => {});
    return said;
  };
  for (const name of ["getMappedRange", "unmap", "destroy"]) {
    const does = B[name];
    B[name] = function (...all) {
      if (old.has(this) || stands && name !== "destroy") { hung++; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 15_000); }
      if (name === "unmap") away = away.filter((b) => b !== this);
      return does.apply(this, all);
    };
  }
  for (const name of ["writeBuffer", "writeTexture", "copyExternalImageToTexture"]) { const does = Q[name]; Q[name] = function (...all) { if (stands || dead.has(this)) early++; return does.apply(this, all); }; }
  Q.submit = function (all) { sent++; if (stands || dead.has(this)) early++; return real.submit.call(this, all); };
}\n${readFileSync(join(own, 'worker.js'), 'utf8')}`);
const s = await serve(own, data, work);
// `tools/flight/turn.ts` may have the turn for us.
const card = process.env.TURN ?? join(import.meta.dirname, '../../out/flight/running');
for (let said = ''; !heldByParent(card);) { const b = takeTurn(card, undefined, true); if (!b) break; if (b.other !== said) console.log(`waiting for ${said = b.other}`); await sleep(2000); }
const ctx = await pw[safari ? 'webkit' : 'chromium'].launchPersistentContext(mkdtempSync(join(work, 'profile-')), { headless: true, ignoreHTTPSErrors: true, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true,
  userAgent: name !== 'android' ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1' : 'Mozilla/5.0 (Linux; Android 16; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36',
  ...(safari ? { ...noWayOut(), ...(process.env.WEBKIT ? { executablePath: process.env.WEBKIT } : {}) } : { channel: 'chrome', args: ['--mute-audio', '--use-mock-keychain', '--password-store=basic', ...stayInside(), s.trust] }) });
let bad = 0;
try {
  await ctx.addInitScript(`{ const real = window.fetch; window.fetch = (to, how) => String(to?.url ?? to).includes('workers.dev') ? Promise.reject(new Error('a test')) : real.call(window, to, how);
    let hidden = false; window.away = (on) => { hidden = on; document.dispatchEvent(new Event("visibilitychange")); };
    Object.defineProperty(document, "hidden", { get: () => hidden }); Object.defineProperty(document, "visibilityState", { get: () => hidden ? "hidden" : "visible" });
    const card = window.card = new BroadcastChannel("card"); let told = null; card.onmessage = ({ data }) => { if (data.sent !== undefined) told?.(data); };
    window.askCard = () => new Promise((ok) => { told = ok; card.postMessage("?"); setTimeout(ok, 2000, null); });
    // The lower half of the picture in 16 by 16 fields, and what stood there as somebody first flew on this page.
    window.view = () => { const from = document.querySelector("#view"), to = document.createElement("canvas"), n = 64; to.width = to.height = n; const x = to.getContext("2d", { willReadFrequently: true });
      x.drawImage(from, 0, from.height / 2, from.width, from.height / 2, 0, 0, n, n); const all = x.getImageData(0, 0, n, n).data, fields = new Array(768).fill(0);
      for (let i = 0; i < n * n; i++) for (let c = 0; c < 3; c++) fields[((i % n >> 2) + (i / n / 4 | 0) * 16) * 3 + c] += all[i * 4 + c] / 16; return fields; };
    const flown = () => { if (window.menu?.mode() !== "flying") return void requestAnimationFrame(flown); window.first = { fits: window.engine2.canFly(), at: window.engine2.place() };
      // The first copy that Safari's engine gives of a canvas may be empty, whatever the page shows: so the second one counts, two pictures on.
      const from = performance.now(); view(); requestAnimationFrame(() => requestAnimationFrame(() => { first.view = view(); first.ms = Math.round(performance.now() - from); }));
      const seen = window.seen = [], shot = () => { const c = document.querySelector("#view"), to = document.createElement("canvas"); to.width = 195; to.height = 422; to.getContext("2d").drawImage(c, 0, 0, 195, 422); seen.push([Math.round(performance.now() - from), to.toDataURL("image/png")]); };
      shot(); for (const ms of [50, 200, 500, 1000, 3000, 5500]) setTimeout(shot, ms); }; requestAnimationFrame(flown);
    // The longest time without a new picture from now on.
    window.longest = (ms) => new Promise((ok) => { const n = () => window.loadingScreen.counts().frames, from = performance.now(); let was = n(), at = from, most = 0;
      const look = () => { const now = performance.now(), is = n(); if (is !== was) { most = Math.max(most, now - at); was = is; at = now; } if (now - from < ms) setTimeout(look, 10); else ok(Math.round(Math.max(most, now - at))); }; look(); }); }`);
  const p = ctx.pages()[0] ?? await ctx.newPage(), ask = (what: string): Promise<any> => p.evaluate(what).catch((e: any) => `no answer: ${String(e).slice(0, 120)}`), said: string[] = [];
  p.on('pageerror', (e: any) => said.push(String(e).slice(0, 200)));
  const until = async (what: string, ms: number) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) if (await ask(`!!(${what})`) === true) return true; return false; };
  const says = (good: boolean, what: string) => { bad += Number(!good); console.log(`${good ? 'GREEN' : 'RED  '} ${engine}, ${what}`); };
  for (const state of only ? [] : ['loading', 'running']) {
    if (state === 'loading') await p.goto(`${s.url}?low=1&menu=0&fresh=${Math.floor(Math.random() * 9999)}`, { waitUntil: 'commit' });
    if (!await until(state === 'loading' ? 'window.engine2?.canFly?.()' : 'window.engine2.state() === "running"', 240_000)) { says(false, `${state}: it never got there; ${said.join(' | ')}`); break; }
    const is = () => ask('window.engine2.state()');
    const at = await is(), before = await ask('askCard()');
    await sleep(1000);
    const seen = (await ask('askCard()'))?.sent - before?.sent;
    await ask('(card.postMessage({ lose: { reports: 2, numbers: 1 } }), away(true))');
    await sleep(LAST_MS);
    await ask('(card.postMessage({ lose: { reports: 0, numbers: 0 } }), 0)');
    const first = await ask('askCard()');
    await sleep(3000);
    const last = await ask('askCard()'), back = await ask('(away(false), longest(2500))');
    says(seen > 5 && last && first && last.sent === first.sent, `"${at}", ${seen} times work went to the card in 1 s in view; hidden for 3 s: ${last?.sent - first?.sent} times work went to the card after the first ${LAST_MS} ms`);
    says(back <= BACK_MS, `"${at}", seen again: the pictures stood still for ${back} ms at most; "${await is()}" after it`);
    // Numbers are on their way when the phone sleeps, and the card stands for another 0.3 s after it is taken up.
    const open = await ask('askCard()');
    await ask('(card.postMessage({ lose: { reports: 2, numbers: 2 } }), 0)');
    await sleep(100);
    await ask('(away(true), 0)');
    await sleep(LAST_MS);
    await ask('(card.postMessage({ sleeps: 300 }), 0)');
    await sleep(500);
    const again = await ask('(away(false), longest(3000))'), after = await ask('askCard()');
    says(open?.maps > 0 && after?.hung === 0 && after?.asked === 1 && after?.early === 0 && after?.maps > open.maps && again <= BACK_MS + 300,
      `"${await is()}", asleep with ${after?.kept} answers under way, and the card stands for 0.3 s more: ${after ? `${after.hung} calls hung, ${after.early} writes or submits before its answer, asked ${after.asked} times` : 'the worker says nothing'}, the pictures stood still for ${again} ms`);
  }
  // And a card that never answers again: a new one is opened, at the same place, and the page isn't loaded anew. As often as somebody
  // goes back and forth, and with the same pools.
  if (only) { await p.goto(`${s.url}?low=1&menu=0`, { waitUntil: 'commit' }); await until('window.engine2?.state() === "running"', 240_000); }
  const pools = () => ask('window.loadingScreen.counts().poolBytes ?? null'), big = await pools();
  const place = () => ask('(({ x, y, z }) => [x, y, z].map(Math.round).join(" "))(window.engine2.place())'), was = await place();
  await ask('(window.stays = true, 0)');
  for (let n = 1; n <= (only ? 0 : RETURNS); n++) {
  await ask('(away(true), 0)');
  await sleep(LAST_MS);
  await ask('(card.postMessage({ sleeps: -1 }), 0)');
  await sleep(500);
  const from = await ask('(away(false), window.drew = window.loadingScreen.counts().frames, performance.now())');
  const opened = await until('window.engine2.state() !== "running" && window.engine2.state() !== "loading"', 20_000), gone = Math.round(await ask('performance.now()') - from), seen = await ask('askCard()');
  const flies = await until('["running", "loading"].includes(window.engine2.state()) && window.loadingScreen.counts().frames > window.drew + 30', 60_000);
  says(opened && flies && gone < 4500 && seen?.hung === 0 && seen?.early === 0 && await ask('window.stays') === true && await place() === was,
    `a card that never answers, return ${n} of ${RETURNS}: the worker ${seen ? 'still answers' : 'says nothing'}, ${opened ? `gives it up after ${gone} ms` : 'never gives it up'}, ${flies ? `and flies again ${Math.round(await ask('performance.now()') - from)} ms after the return, ${await place() === was ? 'at the same place' : `at ${await place()} and no longer at ${was}`}` : 'and never flies again'}`);
  if (!flies) break;
  await sleep(1000);
  }
  says(big !== null && await pools() === big, `after them the pools are ${await pools()} bytes, before them ${big}`);
  // The card dies after a return. A new one may come at once, at the second try, or at the third where each refusal takes a while. Or it
  // may never answer, or none ever comes, as on an iPhone, which refuses at once each time: then the page loads itself anew, twice, and the third time it says what is wrong. Somebody is far from where one starts, with the menu, hears of it
  // while it lasts, and goes on at the same place without pressing anything.
  await p.goto(`${s.url}?low=1&menu=1`, { waitUntil: 'commit' });
  const FLYING = 'window.menu?.mode() === "flying" && window.engine2?.canFly?.() && window.loadingScreen.counts().frames > 30';
  if (!await until('window.menu && window.engine2?.canFly?.()', 240_000)) says(false, 'with the menu: it never got there');
  await ask('(window.menu.fly(), 0)');
  await until(FLYING, 60_000);
  await ask('window.menu.goTo("village", [0, 0, 0, 60, 14, -40, 1.2, -0.2]).then(() => 0)');
  await sleep(3000);
  type Place = { cell: number[]; x: number; y: number; z: number; heading: number; walking: boolean };
  let stood: Place = await ask('window.engine2.place()');
  const rounds: number[] = [];
  for (const [refuses, ends, mutes, slow] of [[0, 'stays', 0, 0], [1, 'stays', 0, 0], [2, 'stays', 0, 300], [0, 'anew', 1, 0], [99, 'anew', 0, 0], [99, 'anew', 0, 0], [99, 'anew', 0, 0], [99, 'says so', 0, 0]] as const) {
    // Once somebody stands on their feet, where one starts: there the next page lets them go on before all detail has come.
    const walks = ends === 'anew' && refuses === 99;
    if (walks) {
      // The page counts its loads: two in 5 minutes, one of them for the card that never answered. Between the rounds it forgets them.
      if (rounds.length) await ask(`(sessionStorage.setItem('engine2.still', sessionStorage.getItem('engine2.still').split(' ')[0]), 0)`);
      await ask('window.menu.goTo("village", [0, 0, 0, -74, 2.433, 88, -0.785, 0]).then(() => 0)');
      await until(FLYING, 60_000);
      await ask('(document.body.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyF", bubbles: true, cancelable: true })), document.body.dispatchEvent(new KeyboardEvent("keyup", { code: "KeyF", bubbles: true })), 0)');
      if (!await until('window.engine2.place().walking', 30_000)) says(false, 'nobody gets on their feet at the start');
      await sleep(2000);
      stood = await ask('window.engine2.place()');
    }
    await ask('(window.stays = true, away(true), 0)');
    await sleep(LAST_MS);
    await ask('(away(false), 0)');
    await sleep(800);
    await ask(`(window.drew = window.loadingScreen.counts().frames, card.postMessage({ dies: ${refuses}, mutes: ${mutes}, slow: ${slow} }), 0)`);
    const line = async () => { for (const from = Date.now(); Date.now() - from < 3000; await sleep(50)) if (/Graphics restarting|One moment/.test(String(await ask('document.querySelector("#states[data-shown]")?.textContent ?? ""')))) return Date.now() - from; return null; };
    const from = Date.now(), heard = ends === 'stays' ? 0 : await line(), what = `the card goes away after a return, and ${mutes ? 'the new one never answers' : refuses === 99 ? 'the page gets no other' : `${refuses} requests get none${slow ? `, each after ${slow} ms` : ''}`}`, after = () => `${((Date.now() - from) / 1000).toFixed(1)} s`;
    if (ends === 'stays') {
      const flies = await until('["running", "loading"].includes(window.engine2.state()) && window.loadingScreen.counts().frames > window.drew + 30', 60_000);
      says(flies && await ask('window.stays') === true && await pools() === big, `${what}: ${flies ? `it flies again after ${after()}, in the same page, with ${await pools()} bytes of pools` : 'it never flies again'}`);
      if (!flies) break;
    } else if (ends === 'anew') {
      const anew = await until('window.stays === undefined && document.readyState !== "loading"', 40_000), when = after(), flies = anew && await until(FLYING, 240_000), flew = Date.now() - from, at: Place | null = flies ? await ask('window.engine2.place()') : null;
      const off = at?.cell?.join() === stood.cell?.join() && at ? Math.hypot(at.x - stood.x, at.y - stood.y, at.z - stood.z) : Infinity, turned = at ? Math.abs(at.heading - stood.heading) : Infinity;
      says(heard !== null && heard < 1600, `${what}: ${heard === null ? 'the player hears nothing of it' : `the player hears of it after ${heard} ms`}`);
      // The page looks for that a few times in a second.
      const healed = flies && await until('window.states?.healed()?.how === "slept"', 2000);
      says(off < 1 && turned < 0.1 && healed, `${what}: the next page goes on ${off.toFixed(2)} m from there, turned by ${turned.toFixed(2)}, and ${healed ? 'knows' : "doesn't know"} why it was loaded`);
      says(anew && flies, `${what}: ${anew ? `the page loads itself anew after ${when}, ${await ask('window.renews?.loads') === 0 ? 'by fresh.html' : 'not by fresh.html'}` : 'the page stays as it is'}, ${flies ? `and one flies after ${(flew / 1000).toFixed(1)} s` : 'and nobody can fly'}`);
      if (!flies) break;
      if (walks && rounds.push(flew) === 3) {
        const middle = [...rounds].sort((a, b) => a - b)[1]!;
        says(middle < ANEW_MS, `${what}, on foot, three times: one flies after ${rounds.map((ms) => (ms / 1000).toFixed(1)).join(', ')} s, the middle one has to be under ${ANEW_MS / 1000} s; the load is ${loadavg()[0]!.toFixed(0)}`);
      }
      const goes = !walks || await until('window.engine2.place().walking', 10_000);
      let low = Infinity;
      for (const end = Date.now() + 6000; Date.now() < end; await sleep(50)) low = Math.min(low, (await ask('window.engine2.place()'))?.y ?? Infinity);
      if (keep) {
        mkdirSync(keep, { recursive: true });
        for (const [ms, png] of await ask('window.seen')) writeFileSync(join(keep, `${engine}-${walks ? 'on-foot' : 'village'}-${String(ms).padStart(4, '0')}.png`), Buffer.from(png.split(',')[1], 'base64'));
        await p.screenshot({ path: join(keep, `${engine}-${walks ? 'on-foot' : 'village'}-page.png`), timeout: 10_000 }).catch(() => {});
      }
      const mean = (all: number[]) => [0, 1, 2].map((c) => Math.round(all.filter((_, i) => i % 3 === c).reduce((a, b) => a + b, 0) / 256)).join(' ');
      const { first, now } = await ask('({ first: window.first, now: window.view() })'), empty = (all: number[]) => Math.max(...all) - Math.min(...all) <= 20, field = (all: number[], i: number) => all.slice(i * 3, i * 3 + 3);
      const other = Array.from({ length: 256 }, (_, i) => Math.max(...field(first.view, i).map((c, k) => Math.abs(c - field(now, i)[k]!)))).filter((d, i) => d > FAR_OFF && !(walks && BODY.includes(i % 16))).length;
      if (empty(first.view) || empty(now)) says(false, `${what}: no picture to judge, ${first.ms} ms after one flies it is ${mean(first.view)} all over, and 6 s later ${empty(now) ? 'too' : 'not'}`);
      else
      says(first.fits && other <= FIELDS, `${what}: ${first.ms} ms after one flies again ${other} of 256 fields of the lower half look other than 6 s later, on average ${mean(first.view)} and then ${mean(now)}${first.fits ? '' : ', and the engine did not say yet that one can fly there'}`);
      if (walks) says(goes && low > stood.y - 1, `${what}, on foot: ${goes ? `one walks again, and never came lower than ${(stood.y - low).toFixed(2)} m under the old place` : 'one is no longer on foot'}`);
    } else {
      const told = await until('window.stays === true && document.querySelector(".fault button")', 40_000);
      says(told, `${what}, for the third time in 5 minutes: ${told ? `after ${after()} it says "${await ask('document.querySelector(".fault h1").textContent')}", with a button` : 'it says nothing'}`);
    }
    await sleep(1000);
  }
  if (said.length) says(false, `errors: ${said.join(' | ')}`);
} finally { await ctx.close().catch(() => {}); s.close(); rmSync(work, { recursive: true, force: true, maxRetries: 3 }); }
process.exit(Number(bad > 0));
