// Safari makes a pipeline on the same thread that takes all that the page draws, so on an iPhone 13 the picture stands
// still for the 1 to 6 s that a shader takes. But each worker with a card of its own has such a thread of its own, and what
// one of them has made, the system gives to all others in some hundredths of a second. So `number` helpers (web/maker.js)
// make every pipeline first, and only then this card asks for it.
//
// The system makes one at a time for the whole browser, whoever asks. So a helper begins the next only when this card has
// taken the last: else that would wait behind the next one, and the picture with it. Measured on 2026-12-26: 73 of 95 were
// taken in under 0.1 s, and the others ended to the millisecond with the helper's next one, up to 3.7 s later.
//
// They get all of a pipeline as plain data: its text, its layouts and the rest. If a helper fails or falls silent, this card
// makes that one alone, and after the second time all of them.
const layouts = new WeakMap(), groups = new WeakMap(), texts = new WeakMap();
const remember = (name, map, what) => {
  const make = device[name];
  device[name] = function (d) {
    const made = make.call(this, d);
    map.set(made, what(d));
    return made;
  };
};
remember("createBindGroupLayout", groups, (d) => JSON.stringify(d.entries));
remember("createPipelineLayout", layouts, (d) => Array.from(d.bindGroupLayouts, (g) => groups.get(g)));
remember("createShaderModule", texts, (d) => String(d.code));

const features = [...device.features], limits = {};
for (const name of ["maxBufferSize", "maxStorageBufferBindingSize", "maxTextureArrayLayers", "maxStorageBuffersPerShaderStage"]) limits[name] = device.limits[name];
/** A helper that has had nothing to do for so long goes, and its memory with it. */
const RESTS_MS = 4000;
/** A helper says when its card is open, which takes 0.2 s on an iPhone 13. The slowest shader took 4 s there. */
const COMES_MS = 8000, SILENT_MS = 15_000;
const helpers = [], queue = [];
let next = 0, fails = 0, broken = false;
/** The first four pipelines tell how the phone is, by the helper's own clock, since the page is busy then and hears of them late: together they took 3.4 to 4.4 s on an iPhone 13 that had rested, and 6.2 and
 * 6.5 s on one that had just worked; all others then took 1.6 times as long, too. Where they are in the browser's own store they
 * take no time, and then there is nothing to be careful about. `pipelines.rs` reads `device.isWorn`. */
const FIRST = 4, WORN_MS = 5300;
let made = 0, spent = 0;

const fire = (helper) => {
  clearTimeout(helper.rest);
  clearTimeout(helper.silent);
  helper.worker.terminate();
  if (helpers.includes(helper)) helpers.splice(helpers.indexOf(helper), 1);
};
const failed = (helper, why) => {
  fire(helper);
  broken = ++fails > 1;
  const { job } = helper;
  if (job) (job.taken = give), job.ok(why);
  else give();
};
const hire = () => {
  const helper = { worker: new Worker("./maker.js"), job: null, rest: 0, silent: 0, here: false };
  helper.worker.onmessage = ({ data }) => done(helper, data);
  helper.worker.onerror = (e) => {
    e.preventDefault(); // else it would be an error of the whole page
    failed(helper, "the helper failed");
  };
  helper.worker.postMessage({ features, limits });
  helpers.push(helper);
  return helper;
};
const listen = (helper) => {
  clearTimeout(helper.silent);
  helper.silent = setTimeout(failed, helper.here ? SILENT_MS : COMES_MS, helper, "the helper fell silent");
};
const done = (helper, data) => {
  if (data.here) {
    helper.here = true;
    if (helper.job) listen(helper);
    return;
  }
  const { job } = helper;
  if (job?.what.id !== data.id) return;
  clearTimeout(helper.silent);
  if (made < FIRST) {
    spent += data.ms;
    if (++made === FIRST) device.isWorn = spent > WORN_MS;
  }
  job.ms = data.ms;
  job.taken = () => {
    helper.job = null;
    give();
  };
  job.ok(data.why);
};
const give = () => {
  if (broken) for (const job of queue.splice(0)) (job.taken = () => {}), job.ok("no helper");
  while (queue.length) {
    const helper = helpers.find((h) => !h.job) ?? (helpers.length < number ? hire() : null);
    if (!helper) break;
    clearTimeout(helper.rest);
    helper.job = queue.shift();
    helper.worker.postMessage(helper.job.what);
    listen(helper);
  }
  for (const helper of helpers) {
    if (helper.job) continue;
    clearTimeout(helper.rest);
    helper.rest = setTimeout(fire, RESTS_MS, helper);
  }
};

/** Everything of a pipeline without the card's own things, or null if one of them is unknown here. */
const plain = (kind, d) => {
  const layout = layouts.get(d.layout);
  if (!layout || layout.includes(undefined)) return null;
  const what = { ...d, layout };
  for (const stage of ["vertex", "fragment", "compute"]) {
    if (!d[stage]) continue;
    const module = texts.get(d[stage].module);
    if (module === undefined) return null;
    what[stage] = { ...d[stage], module };
  }
  return { id: ++next, kind, what };
};
for (const kind of ["createRenderPipelineAsync", "createComputePipelineAsync"]) {
  const make = device[kind];
  device[kind] = function (given) {
    // As it is now: whoever asks may write the next shader into the same description while this one waits.
    const d = { ...given };
    for (const stage of ["vertex", "fragment", "compute"]) if (d[stage]) d[stage] = { ...d[stage] };
    const what = broken ? null : plain(kind, d);
    if (!what) return make.call(this, d);
    const from = performance.now(), job = { what };
    return new Promise((ok) => {
      job.ok = ok;
      queue.push(job);
      give();
    }).then((why) => {
      const helped = performance.now(), made = make.call(this, d);
      // Only `fresh.js` listens.
      made.then(() => device.says?.postMessage({ helper_ms: helped - from, own_ms: performance.now() - helped, at: helped, why, its_ms: job.ms, isWorn: device.isWorn }), () => {}).then(() => job.taken());
      return made;
    });
  };
}
