// Nothing small is given up for a whole visit because the line was gone, or the server refused, when it was asked for:
// not the inhabitants, and not what a zone says of winds and water, nor its ways. Runs `web/life/village.js` and the service
// worker with a stand-in for the network, and with seconds that take a millisecond.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import vm from 'node:vm';

const root = join(import.meta.dirname, '../..'), sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
type Net = (name: string, times: number) => Response | null;
/** `fetch` over `net`: null breaks the line. Tells how often each file was asked for. */
function network(net: Net) {
  const asked = new Map<string, number>();
  const fetch = async (what: string | { url: string }) => {
    const name = String(typeof what === 'string' ? what : what.url).replace(/^.*\/data\//, 'data/').replace(/^\.\//, ''), times = asked.get(name) ?? 0;
    asked.set(name, times + 1);
    const answer = net(name, times);
    if (!answer) throw new TypeError('Load failed');
    return answer;
  };
  return { fetch, asked };
}
const quick = (go: () => void, ms = 0) => setTimeout(go, ms / 1000);
const STOP = 2, THERE = 5;

/** The inhabitants' worker, until it has what it needs or has ended. */
async function village(net: Net, during: (counters: Int32Array) => void = () => {}) {
  const { fetch, asked } = network(net), counters = new Int32Array(16), said: string[] = [], opened: string[][] = [];
  let ended = false, began = 0;
  const self: any = { postMessage: (m: unknown) => said.push(String(m)), close: () => { ended = true; } };
  const Village = class {
    constructor() { began++; }
    only_boards() {} hear() {} should_be() {} go() {} tell() {} wants() {}
    people() { return 20; }
    open(zone: string, _root: unknown, walk: string) { opened.push([zone, walk]); return 0; }
    close() { return -1; }
  };
  const bind = Object.assign(async () => {}, { Village });
  let tick = () => {};
  const often = (go: () => void) => { tick = () => { counters[1]!++; go(); }; return 0; };
  vm.runInNewContext(readFileSync(join(root, 'web/life/village.js'), 'utf8'), { self, fetch, wasm_bindgen: bind, setTimeout: quick, setInterval: often, Atomics, performance, Uint8Array, Int32Array, Float32Array, Math, console });
  const first = { counters, times: new Float64Array(32), lengths: new Int32Array(32), mine: new Uint8Array(256), news: new Uint8Array(64), name: new Uint8Array(8), place: 2, says: 4, ask: 1, hello: new Uint8Array(1), eyes: new Float32Array(8), world: 'world', made: '-44', began: 0, every: 0, seed: 1, phone: false };
  void self.onmessage({ data: first });
  self.onmessage({ data: { zone: 'dunes', kind: 3, root: new Uint8Array(16), movers: new Uint8Array(0), keys: new Uint8Array(0) } });
  during(counters);
  for (let i = 0; i < 200 && !opened.length && !ended && !said.length; i++) { await sleep(5); tick(); }
  return { asked, said, ended, began, opened, there: counters[THERE] };
}
const good = () => new Response('here');

test('the inhabitants come when the line is back', async () => {
  const v = await village((_, times) => (times < 3 ? null : good()));
  assert.deepEqual([v.began, v.ended, v.said, v.opened], [1, false, [], [['dunes', 'here']]]);
  assert.deepEqual(['walk', 'wsways'].map((e) => v.asked.get(`data/dunes-44.${e}`)), [4, 4]);
});

test('and when the server has refused, or had a fault', async () => {
  for (const status of [429, 503, 500]) {
    const v = await village((name, times) => (/ways|walk|life/.test(name) && times < 2 ? new Response('', { status }) : good()));
    assert.deepEqual([v.began, v.ended, v.said, v.opened.length, v.asked.get('data/dunes-44.wsways')], [1, false, [], 1, 3], String(status));
  }
});

test('a zone without winds has inhabitants, and one without ways has none, and that is said', async () => {
  const gone = (what: RegExp): Net => (name) => (what.test(name) ? new Response('', { status: 404 }) : good());
  const still = await village(gone(/walk/)), none = await village(gone(/ways/));
  assert.deepEqual([still.began, still.ended, still.opened], [1, false, [['dunes', '']]]);
  assert.deepEqual([none.began, none.ended, none.opened, none.asked.get('data/dunes-44.wsways')], [1, false, [], 1]);
  assert.match(none.said[0]!, /dunes-44\.wsways: 404/);
});

test('they stop asking when a real server answers meanwhile', async () => {
  const v = await village(() => null, (counters) => { counters[STOP] = 1; });
  assert.deepEqual([v.began, v.ended], [0, true]);
  const before = [...v.asked.values()];
  await sleep(50);
  assert.deepEqual([...v.asked.values()], before);
});

test('the service worker holds back the small files of the world while the server refuses', async () => {
  const heard = new Map<string, (e: any) => void>(), told: number[] = [];
  const { fetch, asked } = network((_, times) => (times < 2 ? new Response('', { status: 429 }) : good()));
  const scope = 'https://x.test/demo/', caches = { open: async () => ({ match: async () => undefined, put: async () => {}, keys: async () => [] }) };
  const clients = { matchAll: async () => [{ postMessage: ({ slower }: { slower: number }) => told.push(slower) }], claim: async () => {} };
  const self = { registration: { scope, active: null }, clients, addEventListener: (what: string, f: (e: any) => void) => heard.set(what, f), skipWaiting() {} };
  vm.runInNewContext(readFileSync(join(import.meta.dirname, 'isolate.js'), 'utf8'), { self, caches, fetch, setTimeout: quick, Response, Headers, URL, Math, Date, Promise, AbortController, crypto, Blob, console, ReadableStream });
  const names = [...['winds', 'water', 'carries', 'ways'].map((e) => `data/world.${e}`), 'data/dunes.walk', 'data/dunes.wsways', 'data/rook.wshero'];
  const answers = names.map((name) => new Promise<Response>((done, no) => {
    let taken = false;
    heard.get('fetch')!({ request: { url: scope + name, method: 'GET', mode: 'cors', cache: 'default', headers: new Headers(), destination: '' }, waitUntil() {}, respondWith: (r: Promise<Response>) => { taken = true; void Promise.resolve(r).then(done, no); } });
    if (!taken) no(new Error(`${name} goes past the service worker`));
  }));
  for (const answer of await Promise.all(answers)) assert.equal(answer.status, 200);
  assert.ok(told[0]! >= 4 && told.at(-1) === 0, `the page heard: ${told}`);
  for (const name of names) assert.ok(asked.get(name)! >= 1);
});
