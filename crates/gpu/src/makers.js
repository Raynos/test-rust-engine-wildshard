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
// makes that one alone, and after the second time all of them: one at a time, with pictures in between. Asked for in one go, 13 of
// them stopped the picture of an iPhone 13 for 8.7 s, and all of them for 23.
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
/** So long after they were given up one is tried again. */
const ANEW_MS = 30_000;
/** So long after a phone woke up, whatever was asked for before it slept and has no answer yet is asked for again. */
const LOST_MS = 3000;
/** While somebody flies (`device.flies`), pictures are drawn for as long as the last one took that this card made, and for so long at least. */
const DRAWS_MS = 1000;
/** `waiting`: all jobs that nobody has the pipeline of yet. `own`: those that this card makes without a helper. */
const helpers = [], queue = [], waiting = new Set(), own = [];
/** Something stands in for these already (`When::Better` in gently.rs). For them no picture may stop, so this card never makes one that no
 *  helper has made. They wait for the next helper, and one that so many helpers failed at never comes. */
const spares = [], TRIES = 3;
/** The higher its `soon` (`SOON` in gently.rs), the sooner its turn, and among equals whoever came first. In one line for all, a zone's
 *  people came to an iPhone 13 39 s after their file, on its first visit. But after so many in a row one goes that has none. */
const IN_A_ROW = 8, ZONE = 2, OTHERS = 1;
/** `device.due`: the zone that the camera is in lacks some of its own shaders (`pipelines.rs`). They are the ground that people stand on,
 *  so people wait for them, but no longer than this. One of another zone that was asked for before goes too: the next is only asked for
 *  after it. */
const GROUND_MS = 20_000;
/** The next one of a zone is asked for with the next picture. */
const PICTURE_MS = 50;
const rank = (job) => (job.zone ? (device.due ? ZONE : 0) : job.soon);
let row = 0;
const following = () => {
  const ranks = queue.map(rank), most = Math.max(...ranks), none = row < IN_A_ROW ? -1 : ranks.indexOf(0);
  const at = none < 0 ? ranks.indexOf(most) : none;
  if (ranks[at] === OTHERS && device.due && performance.now() - queue[at].from < GROUND_MS) return null;
  row = ranks[at] ? row + 1 : 0;
  return queue.splice(at, 1)[0];
};
/** 6 to 8 are for tests: as if every helper failed, as if only the first ones did, and with the spares asked for so late that by then
 *  a picture that stands still has all it needs. */
const LATE_MS = 60_000;
const most = number > 5 ? 1 : number;
/** Nothing goes to the card now, says device.rs: a phone's page is hidden, or back without a word from the card yet. */
const RESTS_LOOK_MS = 100;
const rests = () => (device.looks?.(), Boolean(device.rests));
/** For the page's report. */
const tell = (text) => self.postMessage?.({ helper: text });
let next = 0, fails = 0, broken = false, times = 0;
/** From here on this card makes all of them itself, until a new helper is tried. `device.alone` is for `pipelines.rs`: what has a
 *  painted look waits for that one. If that fails too, nothing waits any more. */
const alone = () => {
  broken = true;
  device.alone = ++times < 2;
  setTimeout(() => {
    fails = 1; // so the next failure is enough
    device.alone = false;
    if (number === 6) return;
    broken = false;
    queue.push(...own.splice(0));
    give();
  }, ANEW_MS);
};

/** The one that this card makes now. */
let turn = null;
const makeOwn = () => {
  if (turn || !own.length) return;
  if (rests()) return void setTimeout(makeOwn, RESTS_LOOK_MS);
  const job = turn = own.shift(), from = performance.now();
  job.make("no helper").then(() => {
    if (turn !== job) return; // the phone slept, and it was asked for again
    const goOn = () => {
      if (turn === job) turn = null;
      if (!own.length && !turn) self.postMessage?.({ own_left: 0 });
      makeOwn();
    };
    if (device.flies) setTimeout(goOn, Math.max(performance.now() - from, DRAWS_MS));
    else goOn();
  });
};
const alsoOwn = (job) => {
  if (job.spare) {
    if (job.tries < TRIES) spares.push(job);
    else waiting.delete(job);
    if (!broken) give();
    return;
  }
  own.push(job);
  self.postMessage?.({ own_left: own.length });
  makeOwn();
};

const fire = (helper) => {
  clearTimeout(helper.rest);
  clearTimeout(helper.silent);
  helper.worker.terminate();
  if (helpers.includes(helper)) helpers.splice(helpers.indexOf(helper), 1);
};
const failed = (helper, why) => {
  fire(helper);
  if (++fails > 1) alone();
  tell(`${broken ? "given up" : "failed once"}: ${why}`);
  const { job } = helper;
  if (job) (job.taken = give), job.tries++, alsoOwn(job);
  else give();
};
/** The browser refuses the script as a worker, because the page has lost its service worker: then it goes the other way, `anyway.js`. */
let refused = false;
const script = () => {
  if (!refused) return "./maker.js";
  const address = `const address = ${JSON.stringify(new URL("./maker.js", location.href).href)};\n`;
  return URL.createObjectURL(new Blob([address, anyway], { type: "text/javascript" }));
};
const hire = () => {
  const helper = { worker: new Worker(script()), job: null, rest: 0, silent: 0, here: false };
  helper.worker.onmessage = ({ data }) => done(helper, data);
  helper.worker.onerror = (e) => {
    e.preventDefault(); // else it would be an error of the whole page
    if (!helper.here && !refused) {
      refused = true;
      tell("refused as a worker, so it starts the other way");
      fire(helper);
      if (helper.job) queue.unshift(helper.job);
      return give();
    }
    failed(helper, "the helper failed");
  };
  helper.worker.postMessage({ features, limits });
  helpers.push(helper);
  return helper;
};
const listen = (helper) => {
  clearTimeout(helper.silent);
  // A phone that slept meanwhile says nothing about the helper.
  helper.silent = setTimeout(() => (rests() ? listen(helper) : failed(helper, "the helper fell silent")), helper.here ? SILENT_MS : COMES_MS);
};
const done = (helper, data) => {
  if (data.here) {
    helper.here = true;
    tell(`there${refused ? ", though refused as a worker at first" : ""}${fails ? ", after it had failed once" : ""}`);
    if (helper.job) listen(helper);
    return;
  }
  const { job } = helper;
  if (job?.what.id !== data.id) return;
  clearTimeout(helper.silent);
  job.taken = () => {
    helper.job = null;
    // Whoever asks for theirs one by one asks for the next only now.
    if (job.soon) setTimeout(give, 0);
    else give();
  };
  if (data.note) tell(`made, but it did not run for a trial: ${data.note}`);
  if (data.why && job.spare) {
    waiting.delete(job);
    tell(`one stays short: ${data.why}`);
    return job.taken();
  }
  if (data.why) return alsoOwn(job);
  times = 0;
  job.ok(data.why);
};
let looks = 0;
const give = () => {
  if (broken) for (const job of queue.splice(0)) (job.taken = () => {}), alsoOwn(job);
  else queue.push(...spares.splice(0));
  if (queue.length && rests()) {
    clearTimeout(looks);
    looks = setTimeout(give, RESTS_LOOK_MS);
    return;
  }
  while (queue.length) {
    const helper = helpers.find((h) => !h.job) ?? (helpers.length < most ? hire() : null);
    if (!helper) break;
    const job = following();
    if (!job) {
      clearTimeout(looks);
      looks = setTimeout(give, PICTURE_MS);
      break;
    }
    clearTimeout(helper.rest);
    helper.job = job;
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
const plain = (kind, d, spare) => {
  const layout = layouts.get(d.layout);
  if (!layout || layout.includes(undefined)) return null;
  const what = { ...d, layout };
  for (const stage of ["vertex", "fragment", "compute"]) {
    if (!d[stage]) continue;
    const module = texts.get(d[stage].module);
    if (module === undefined) return null;
    what[stage] = { ...d[stage], module };
  }
  return { id: ++next, kind, what, ...(spare && { spare }) };
};
for (const kind of ["createRenderPipelineAsync", "createComputePipelineAsync"]) {
  const make = device[kind];
  device[kind] = function (given) {
    // As it is now: whoever asks may write the next shader into the same description while this one waits.
    const { spare, soon = device.soon || 0, ...d } = given;
    for (const stage of ["vertex", "fragment", "compute"]) if (d[stage]) d[stage] = { ...d[stage] };
    const from = performance.now(), job = { what: plain(kind, d, spare), own: 0, tries: 0, spare, soon, zone: device.zone, from, taken: () => {} };
    const made = new Promise((ok, no) => {
      const end = (what, why) => {
        if (!waiting.delete(job)) return; // asked for twice, and this is the second answer
        // Only `fresh.js` listens.
        if (job.what && what === ok) device.says?.postMessage({ helper_ms: job.own - from, own_ms: performance.now() - job.own, at: job.own, why });
        job.taken();
      };
      /** Settles when the card has answered, whatever it said. */
      job.make = (why) => {
        job.own = performance.now();
        return make.call(this, d).then((pipeline) => (ok(pipeline), end(ok, why)), (error) => (no(error), end(no)));
      };
      job.ok = (why) => {
        if (rests()) return void setTimeout(job.ok, RESTS_LOOK_MS, why);
        job.make(why);
      };
    });
    waiting.add(job);
    if (job.what && spare && number === 8) setTimeout(() => (queue.push(job), give()), LATE_MS);
    else if (job.what) queue.push(job), give();
    else if (!spare) alsoOwn(job); // a helper couldn't make it
    return made;
  };
}
/** The page says that the phone slept. The answer to what was under way may be lost, and nobody else would ever ask again: the first
 *  answer counts, should both come. It is no failure of the helper's. */
device.woke = () => {
  const before = [...waiting];
  setTimeout(() => {
    for (const job of before) {
      if (!waiting.has(job) || queue.includes(job) || own.includes(job)) continue;
      if (turn === job) {
        turn = null;
        own.unshift(job);
        makeOwn();
        continue;
      }
      if (job.own) {
        job.ok("asked again");
        continue;
      }
      const helper = helpers.find((h) => h.job === job);
      if (!helper) continue;
      fire(helper);
      queue.unshift(job);
    }
    give();
  }, LOST_MS);
};
if (number === 6 || number === 7) alone();
