// Makes pipelines on a card of its own and throws them away: the system keeps them for the worker that draws. See
// crates/gpu/src/makers.js, which sends first what card is wanted and then one pipeline after another as plain data.
let ask = null, device = null;
const groups = new Map(), layouts = new Map();
/** The card, opened when it is needed. One that went away is opened once more for the next pipeline. */
const open = () => (device ??= (async () => {
  groups.clear();
  layouts.clear();
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
  const d = await adapter.requestDevice({ requiredFeatures: ask.features, requiredLimits: ask.limits });
  d.lost.then(() => { device = null; });
  return d;
})().catch((error) => {
  device = null;
  throw error;
}));
/** One for each text that describes it. */
const once = (map, key, make) => {
  if (!map.has(key)) map.set(key, make());
  return map.get(key);
};
const group = (d, entries) => once(groups, entries, () => d.createBindGroupLayout({ entries: JSON.parse(entries) }));

async function make(d, { kind, what }) {
  const layout = once(layouts, what.layout.join(), () => d.createPipelineLayout({ bindGroupLayouts: what.layout.map((g) => group(d, g)) }));
  const whole = { ...what, layout }, modules = new Map();
  for (const stage of ["vertex", "fragment", "compute"]) {
    if (!what[stage]) continue;
    whole[stage] = { ...what[stage], module: once(modules, what[stage].module, () => d.createShaderModule({ code: what[stage].module })) };
  }
  await d[kind](whole);
}

self.onmessage = async ({ data }) => {
  if (data.features) {
    ask = data;
    open().catch(() => {}).then(() => self.postMessage({ here: true })); // what went wrong is heard below
    return;
  }
  let why = "";
  try {
    await make(await open(), data);
  } catch (error) {
    why = String(error?.message ?? error);
  }
  // Whatever went wrong, the card that draws makes it too and says so itself.
  self.postMessage({ id: data.id, why });
};
