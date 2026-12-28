// The helper that makes shaders for a phone (`crates/gpu/src/makers.js`): what if the browser refuses its script, or an answer never
// comes because the phone slept? With a stand-in for the card and for the worker, and a clock that runs as fast as it can.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const code = readFileSync(join(import.meta.dirname, '../../crates/gpu/src/makers.js'), 'utf8');

/** `refuses`: this script can't be a worker. `mute`: so many answers of the card, and of helpers, get lost. */
/** `takes`: milliseconds in which the card makes one. `number`: that of `makers=`. */
function world({ refuses = (_: string): boolean => false, muteCard = 0, muteHelper = 0, takes = 0, number = 1, cannot = '' } = {}) {
  const started: string[] = [], told: string[] = [], left: number[] = [], timers: { at: number; run: () => void }[] = [];
  let now = 0, made = 0, away = false;
  const begun: number[] = [];
  const device: any = {
    features: new Set(['x']), limits: {},
    createBindGroupLayout: () => ({}), createPipelineLayout: () => ({}), createShaderModule: () => ({}),
    createRenderPipelineAsync: () => (made++, begun.push(now), new Promise((ok) => { if (muteCard-- <= 0) takes ? setTimeout(ok, takes, 'pipeline') : ok('pipeline'); })),
    looks: () => { device.rests = away; },
    createComputePipelineAsync: async () => 'compute',
  };
  class Worker {
    onmessage: any; onerror: any; dead = false; bad: boolean; script: string;
    constructor(script: string) {
      this.script = script;
      started.push(script);
      this.bad = refuses(script);
      if (this.bad) queueMicrotask(() => this.onerror({ preventDefault() {} }));
    }
    postMessage(m: any) {
      if (this.bad) return;
      queueMicrotask(() => {
        if (this.dead) return;
        if (m.features) return this.onmessage({ data: { here: true } });
        if (muteHelper-- <= 0) this.onmessage({ data: { id: m.id, why: m.what.vertex.module === cannot ? 'it says no' : '' } });
      });
    }
    terminate() { this.dead = true; }
  }
  const setTimeout = (run: any, ms: number, ...more: any[]) => { const t = { at: now + ms, run: () => run(...more) }; timers.push(t); return t; };
  const clearTimeout = (t: any) => { if (timers.includes(t)) timers.splice(timers.indexOf(t), 1); };
  new Function('device', 'number', 'anyway', 'Worker', 'setTimeout', 'clearTimeout', 'URL', 'location', 'self', 'performance', code)(device, number, '// the other way', Worker, setTimeout, clearTimeout,
    class { href: string; constructor(name: string) { this.href = `https://x/${name}`; } static createObjectURL() { return 'blob:1'; } }, { href: 'https://x/' }, { postMessage: (m: any) => { if (m.helper) told.push(m.helper); else left.push(m.own_left); } }, { now: () => now });
  const settle = async () => { for (let i = 0; i < 20; i++) await null; };
  const passes = async (ms: number) => {
    const end = now + ms;
    await settle();
    for (let t; (t = timers.filter((x) => x.at <= end).sort((a, b) => a.at - b.at)[0]);) { clearTimeout(t); now = t.at; t.run(); await settle(); }
    now = end;
  };
  const layout = device.createPipelineLayout({ bindGroupLayouts: [device.createBindGroupLayout({ entries: [] })] });
  const got: string[] = [];
  const asks = (name: string, spare = false, soon = 0) => { void device.createRenderPipelineAsync({ layout, ...(spare && { spare }), ...(soon && { soon }), vertex: { module: device.createShaderModule({ code: name }) } }).then(() => got.push(name)); };
  /** As `one_by_one` in hero.rs: the next only once the last is there. */
  const soon = async (names: string[], how = 1) => {
    for (const name of names) {
      device.soon = how;
      const made = device.createRenderPipelineAsync({ layout, vertex: { module: device.createShaderModule({ code: name }) } });
      device.soon = 0;
      await made;
      got.push(name);
    }
  };
  const asked = async (name: string) => { await device.createRenderPipelineAsync({ layout, vertex: { module: device.createShaderModule({ code: name }) } }); got.push(name); };
  const picture = () => new Promise<void>((go) => { setTimeout(go, 16); });
  return { device, soon, asked, picture, started, told, left, begun, got, asks, passes, made: () => made, puts: (on: boolean) => { away = on; } };
}

test('a helper makes them one after another', async () => {
  const w = world();
  for (const name of ['a', 'b', 'c']) w.asks(name);
  await w.passes(100);
  assert.deepEqual(w.got, ['a', 'b', 'c']);
  assert.deepEqual(w.started, ['./maker.js']);
  assert.equal(w.told.at(-1), 'there');
});

test('on a first visit: what changes the whole picture, then the hero, then people, then all else', async () => {
  const w = world({ takes: 1000 });
  for (const name of ['plants', 'baked look', 'final colours', 'glow', 'hiders']) w.asks(name, false, /plants|final/.test(name) ? 4 : 0);
  void w.soon(['people 1', 'people 2', 'people 3']);
  void w.soon(['hero 1', 'hero 2'], 3);
  await w.passes(20_000);
  assert.deepEqual(w.got, ['plants', 'final colours', 'hero 1', 'hero 2', 'people 1', 'people 2', 'people 3', 'baked look', 'glow', 'hiders']);
  assert.equal(w.made(), 10);
});

/** As `pipelines.rs`: one at a time, the next with the picture after it. */
const zone = async (w: any, names: string[], due = true) => {
  for (const [i, name] of names.entries()) {
    w.device.due = due;
    w.device.zone = true;
    const made = w.asked(name);
    w.device.zone = false;
    await made;
    w.device.due = due && i + 1 < names.length;
    await w.picture();
  }
};

test('in a new zone its own shaders come before its people, who asked while those waited', async () => {
  const w = world({ takes: 1000 });
  for (const name of ['before', 'glow', 'hiders']) w.asks(name);
  void zone(w, ['ground', 'water', 'leaves']);
  void w.soon(['people 1', 'people 2']);
  await w.passes(20_000);
  assert.deepEqual(w.got, ['before', 'ground', 'water', 'leaves', 'people 1', 'people 2', 'glow', 'hiders']);
});

test('those of a zone further away come after its people', async () => {
  const w = world({ takes: 1000 });
  for (const name of ['before', 'glow']) w.asks(name);
  void zone(w, ['far ground', 'far water'], false);
  void w.soon(['people 1', 'people 2']);
  await w.passes(20_000);
  assert.deepEqual(w.got, ['before', 'people 1', 'people 2', 'glow', 'far ground', 'far water']);
});

test('one of a far zone that waits is in nobody\'s way: it goes first, for the ground comes after it', async () => {
  const w = world({ takes: 1000 });
  for (const name of ['before', 'glow']) w.asks(name);
  void zone(w, ['far ground'], false);
  void w.soon(['people 1']);
  w.device.due = true; // the camera has jumped, and its zone's shader isn't asked for yet
  await w.passes(2500);
  assert.deepEqual(w.got, ['before', 'far ground']);
});

test('people wait for the ground for 20 s, and then no longer', async () => {
  const w = world({ takes: 1000 });
  w.device.due = true; // and nobody ever asks for it
  void w.soon(['people 1']);
  await w.passes(19_000);
  assert.deepEqual(w.got, []);
  await w.passes(4000);
  assert.deepEqual(w.got, ['people 1']);
});

test('however many people come, after eight of them one of the others has its turn', async () => {
  const w = world({ takes: 1000 });
  for (const name of ['first', 'glow', 'hiders']) w.asks(name);
  void w.soon(Array.from({ length: 20 }, (_, i) => `people ${i}`));
  await w.passes(40_000);
  assert.deepEqual([w.got.length, w.got.indexOf('glow'), w.got.indexOf('hiders')], [23, 9, 18]);
});

test('a script that the browser refuses runs the other way, and nothing is lost', async () => {
  const w = world({ refuses: (script) => !script.startsWith('blob:') });
  for (const name of ['a', 'b']) w.asks(name);
  await w.passes(100);
  assert.deepEqual(w.got, ['a', 'b']);
  assert.deepEqual(w.started, ['./maker.js', 'blob:1']);
  assert.match(w.told.at(-1)!, /^there, though refused/);
});

test('refused in both ways, the card that draws makes them itself', async () => {
  const w = world({ refuses: () => true });
  for (const name of ['a', 'b', 'c']) w.asks(name);
  await w.passes(100);
  assert.deepEqual(w.got, ['a', 'b', 'c']);
  assert.match(w.told.at(-1)!, /^given up/);
});

test('given up, it says so to the engine, and tries a new one after half a minute', async () => {
  let down = true;
  const w = world({ refuses: () => down });
  for (const name of ['a', 'b']) w.asks(name);
  await w.passes(100);
  assert.equal(w.device.alone, true);
  down = false;
  await w.passes(30_000);
  assert.equal(w.device.alone, false);
  w.asks('c');
  await w.passes(100);
  assert.deepEqual(w.got, ['a', 'b', 'c']);
  assert.match(w.told.at(-1)!, /^there/);
});

test('an answer of the card that got lost while the phone slept is asked for again', async () => {
  const w = world({ muteCard: 1 });
  for (const name of ['a', 'b']) w.asks(name);
  await w.passes(60_000);
  assert.deepEqual(w.got, [], 'without a word from the page nobody asks again');
  w.device.woke();
  await w.passes(2900);
  assert.deepEqual(w.got, [], 'it may still come by itself');
  await w.passes(200);
  assert.deepEqual(w.got, ['a', 'b']);
});

test('one of the helper too, and that is no failure', async () => {
  const w = world({ muteHelper: 1 });
  for (const name of ['a', 'b']) w.asks(name);
  await w.passes(1000);
  w.device.woke();
  await w.passes(3100);
  assert.deepEqual(w.got, ['a', 'b']);
  assert.deepEqual(w.started, ['./maker.js', './maker.js']);
  assert.ok(!w.told.some((t) => /fail|given up/.test(t)), w.told.join());
});

test('what is answered after all is not made twice', async () => {
  const w = world();
  w.asks('a');
  w.device.woke();
  await w.passes(5000);
  assert.deepEqual([w.got, w.made()], [['a'], 1]);
});

test('without a helper the card makes one at a time, and pictures are drawn in between for as long as it took', async () => {
  const w = world({ number: 6, takes: 2200 });
  for (const name of ['a', 'b']) w.asks(name);
  await w.passes(4400);
  assert.deepEqual([w.got, w.begun], [['a', 'b'], [0, 2200]], 'before anybody flies nothing waits');
  w.device.flies = true;
  for (const name of ['c', 'd', 'e']) w.asks(name);
  await w.passes(60_000);
  assert.deepEqual(w.got, ['a', 'b', 'c', 'd', 'e']);
  assert.deepEqual(w.begun.slice(2), [4400, 8800, 13_200]);
  assert.deepEqual([w.left.at(-1), w.started], [0, []]);
});

test('and for a second at least', async () => {
  const w = world({ number: 6, takes: 40 });
  w.device.flies = true;
  for (const name of ['a', 'b', 'c']) w.asks(name);
  await w.passes(10_000);
  assert.deepEqual(w.begun, [0, 1040, 2080]);
});

test('what has a painted look waits for the second helper, and if that fails too it waits no more', async () => {
  const w = world({ refuses: () => true });
  for (const name of ['a', 'b']) w.asks(name);
  await w.passes(100);
  assert.equal(w.device.alone, true);
  await w.passes(30_000);
  w.asks('c');
  await w.passes(100);
  assert.equal(w.device.alone, false);
  assert.deepEqual(w.got, ['a', 'b', 'c']);
  assert.match(w.told.at(-1)!, /^given up/);
});

test('a helper that comes back takes over what the card has not begun', async () => {
  const w = world({ number: 7, takes: 9000 });
  w.device.flies = true;
  for (const name of ['a', 'b', 'c', 'd']) w.asks(name);
  assert.equal(w.device.alone, true);
  await w.passes(29_000);
  assert.deepEqual([w.begun, w.started], [[0, 18_000], []]);
  await w.passes(30_000);
  assert.deepEqual(w.started, ['./maker.js']);
  assert.deepEqual([...w.got].sort(), ['a', 'b', 'c', 'd']);
});

test('while the page is hidden, or the card has not answered since, nothing goes to it', async () => {
  for (const number of [1, 6]) {
    const w = world({ number });
    w.puts(true);
    for (const name of ['a', 'b']) w.asks(name);
    await w.passes(20_000);
    assert.deepEqual([w.made(), w.started], [0, []]);
    w.puts(false);
    await w.passes(1000);
    assert.deepEqual(w.got, ['a', 'b']);
    assert.ok(!w.told.some((t) => /failed|fell/.test(t)), w.told.join());
  }
});

test('what has a stand-in comes from the helper as all else does', async () => {
  const w = world();
  w.asks('a');
  w.asks('whole', true);
  w.asks('b');
  await w.passes(100);
  assert.deepEqual(w.got, ['a', 'whole', 'b']);
});

test('without any helper it never comes, and the card that draws never makes it', async () => {
  for (const how of [{ number: 6 }, { refuses: () => true }]) {
    const w = world(how);
    w.device.flies = true;
    w.asks('whole', true);
    for (const name of ['a', 'b']) w.asks(name);
    await w.passes(600_000);
    assert.deepEqual([w.got, w.made()], [['a', 'b'], 2]);
    // Nor is a helper hired for it for ever: two to begin with, each in two ways at most, and then one for each new try.
    assert.ok(w.started.length <= 8, `${w.started.length}`);
  }
});

test('if the helper dies over it, it waits for the next one, and nothing else waits for it', async () => {
  const w = world({ muteHelper: 1 });
  w.asks('whole', true);
  w.asks('a');
  await w.passes(14_000);
  assert.deepEqual(w.got, []);
  await w.passes(2000);
  assert.deepEqual([...w.got].sort(), ['a', 'whole']);
  assert.deepEqual(w.started, ['./maker.js', './maker.js']);
});

test('one that no helper lives through is left, and the others come', async () => {
  // It falls silent whenever it is asked for this one.
  const w = world({ muteHelper: 100 });
  w.asks('whole', true);
  await w.passes(600_000);
  const hired = w.started.length;
  await w.passes(600_000);
  assert.equal(w.started.length, hired, 'no more helpers for it');
  assert.deepEqual([w.got, w.made()], [[], 0]);
});

test('one that the helper cannot make stays away, and the helper goes on', async () => {
  const w = world({ cannot: 'whole' });
  w.asks('whole', true);
  w.asks('a');
  await w.passes(100);
  assert.deepEqual([w.got, w.made(), w.started.length], [['a'], 1, 1]);
  assert.match(w.told.at(-1)!, /^one stays short: it says no/);
});

test('for a test they come a minute late, and all else at once', async () => {
  const w = world({ number: 8 });
  w.asks('whole', true);
  w.asks('a');
  await w.passes(59_000);
  assert.deepEqual([w.got, w.device.alone], [['a'], undefined]);
  await w.passes(2000);
  assert.deepEqual(w.got, ['a', 'whole']);
});

/** The helper itself (`web/maker.js`) with a card that only writes down what it is asked. `wrong`: what it says of anything that runs. */
async function helper(jobs: { spare?: true }[], wrong?: string) {
  const did: string[] = [], said: any[] = [], sizes: number[] = [], self: any = { postMessage: (m: any) => said.push(m) };
  const pass = { setPipeline() {}, setBindGroup: (i: number) => did.push(`bind ${i}`), dispatchWorkgroups: (n: number) => did.push(`run ${n}`), end() {} };
  const device = {
    lost: new Promise(() => {}), createBindGroupLayout: () => ({}), createPipelineLayout: () => ({}), createShaderModule: () => ({}), createBindGroup: () => ({}),
    createBuffer: (b: { size: number }) => (sizes.push(b.size), {}), createComputePipelineAsync: async () => (did.push('make'), 'step'), createCommandEncoder: () => ({ beginComputePass: () => pass, finish: () => ({}) }),
    pushErrorScope() {}, popErrorScope: async () => (wrong ? { message: wrong } : null), queue: { submit() {}, onSubmittedWorkDone: async () => {} },
  };
  const gpu = { requestAdapter: async () => ({ requestDevice: async () => device }) }, usage = { STORAGE: 1, UNIFORM: 2 };
  new Function('self', 'navigator', 'GPUBufferUsage', 'GPUTextureUsage', readFileSync(join(import.meta.dirname, '../../web/maker.js'), 'utf8'))(self, { gpu }, usage, {});
  await self.onmessage({ data: { features: [], limits: {} } });
  const layout = [JSON.stringify([{ binding: 0, buffer: {} }]), JSON.stringify([{ binding: 0, buffer: { type: 'storage' } }])];
  for (const [id, job] of jobs.entries()) await self.onmessage({ data: { id, kind: 'createComputePipelineAsync', what: { layout, compute: { module: 'text' } }, ...job } });
  return { did, sizes, said: said.filter((m) => !m.here) };
}

test('a step that takes over while somebody flies runs once in the helper first, and no other does', async () => {
  const { did, said, sizes } = await helper([{}, { spare: true }]);
  assert.deepEqual(did, ['make', 'make', 'bind 0', 'bind 1', 'run 1']);
  assert.deepEqual(said, [{ id: 0, why: '' }, { id: 1, why: '' }]);
  // The lists that `cull` writes have a fixed size, and the card refuses a run with less.
  const rows = readFileSync(join(import.meta.dirname, '../../crates/gpu/src/rows.rs'), 'utf8'), sheets = Number(rows.match(/pub const SHEETS: u32 = (\d+);/)![1]);
  const words = rows.match(/pub const LIST_WORDS: u32 = (\d+) \+ (\d+) \+ 4 \* SHEETS \+ LIST_STEPS;/)!, steps = rows.match(/const LIST_STEPS: u32 = (\d+) \* (\d+);/)!;
  assert.ok(sizes[1]! >= 4 * (Number(words[1]) + Number(words[2]) + 4 * sheets + Number(steps[1]) * Number(steps[2])), `${sizes}`);
});

test('if that trial goes wrong the step is taken all the same', async () => {
  const { said } = await helper([{ spare: true }], 'too small');
  assert.deepEqual(said, [{ id: 0, why: '', note: 'too small' }]);
});
