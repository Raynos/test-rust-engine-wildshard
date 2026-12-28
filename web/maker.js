// Makes pipelines on a card of its own and throws them away: the system keeps them for the worker that draws. See
// crates/gpu/src/makers.js, which sends first what card is wanted and then one pipeline after another as plain data.
let ask = null, device = null;
const groups = new Map(), layouts = new Map(), filled = new Map();
/** The card, opened when it is needed. One that went away is opened once more for the next pipeline. */
const open = () => (device ??= (async () => {
  groups.clear();
  layouts.clear();
  filled.clear();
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

/** Returns what went wrong with the throw-away run of a step, or nothing. */
async function make(d, { kind, what, spare }) {
  const layout = once(layouts, what.layout.join(), () => d.createPipelineLayout({ bindGroupLayouts: what.layout.map((g) => group(d, g)) }));
  const whole = { ...what, layout }, modules = new Map();
  for (const stage of ["vertex", "fragment", "compute"]) {
    if (!what[stage]) continue;
    whole[stage] = { ...what[stage], module: once(modules, what[stage].module, () => d.createShaderModule({ code: what[stage].module })) };
  }
  const pipeline = await d[kind](whole);
  // Only in Safari has a card its own process that everybody waits for, and it stands still for 0.15 to 0.6 s when something
  // is drawn for the first time with a new pipeline. That too the system remembers for all, and the longest wait in a first
  // visit on an iPhone 13 went from 0.7 s to 0.1 s.
  if (what.compute) return spare && run(d, pipeline, what.layout);
  d.pushErrorScope("validation");
  const drawn = draw(d, pipeline, whole, what.layout), wrong = await d.popErrorScope();
  await drawn;
  if (wrong) throw new Error(`drawing: ${wrong.message}`);
}

/** Things of the right kinds with nothing but zeros in them, for one layout. */
const fill = (d, entries) => once(filled, entries, () => {
  const { TEXTURE_BINDING, STORAGE_BINDING, RENDER_ATTACHMENT } = GPUTextureUsage;
  const resource = ({ buffer, sampler, texture, storageTexture }) => {
    // What a step writes is the largest of a fixed size: `Lists` in cut.wgsl has 133 KB.
    if (buffer) return { buffer: d.createBuffer({ label: "maker's zeros", size: buffer.type === "storage" ? 262_144 : 65536, usage: buffer.type?.includes("storage") ? GPUBufferUsage.STORAGE : GPUBufferUsage.UNIFORM }) };
    if (sampler) return d.createSampler(sampler.type === "comparison" ? { compare: "less" } : sampler.type === "non-filtering" ? {} : { magFilter: "linear", minFilter: "linear" });
    const { viewDimension: dimension = "2d", sampleType = "float", format, multisampled } = texture ?? storageTexture;
    const is = format ?? { depth: "depth32float", uint: "r32uint", sint: "r32sint", "unfilterable-float": "r32float" }[sampleType] ?? "rgba8unorm";
    const usage = storageTexture ? STORAGE_BINDING : TEXTURE_BINDING | (multisampled || sampleType === "depth" ? RENDER_ATTACHMENT : 0);
    return d.createTexture({ label: "maker's empty picture", size: [4, 4, dimension.startsWith("cube") ? 6 : 1], format: is, usage, dimension: dimension === "3d" ? "3d" : "2d", sampleCount: multisampled ? 4 : 1 })
      .createView({ dimension });
  };
  return d.createBindGroup({ layout: group(d, entries), entries: JSON.parse(entries).map((e) => ({ binding: e.binding, resource: resource(e) })) });
});

/** A step that takes over from another while somebody flies runs here once first, on nothing but zeros of this card's own, so that its
 *  first real run stops no picture. The step is good without this too, so what goes wrong is only told. */
async function run(d, pipeline, layout) {
  d.pushErrorScope("validation");
  const encoder = d.createCommandEncoder(), pass = encoder.beginComputePass();
  pass.setPipeline(pipeline);
  layout.forEach((entries, i) => pass.setBindGroup(i, fill(d, entries)));
  pass.dispatchWorkgroups(1);
  pass.end();
  d.queue.submit([encoder.finish()]);
  const wrong = await d.popErrorScope();
  await d.queue.onSubmittedWorkDone();
  return wrong?.message;
}

/** One triangle on a picture of 16 x 16 that nobody sees. */
async function draw(d, pipeline, { vertex, fragment, depthStencil, multisample }, layout) {
  const picture = (format) => d.createTexture({ label: "maker's picture nobody sees", size: [16, 16], format, usage: GPUTextureUsage.RENDER_ATTACHMENT, sampleCount: multisample?.count ?? 1 });
  const made = [], view = (format) => { made.push(picture(format)); return made.at(-1).createView(); };
  const encoder = d.createCommandEncoder(), pass = encoder.beginRenderPass({
    colorAttachments: (fragment?.targets ?? []).map((t) => ({ view: view(t.format), loadOp: "clear", storeOp: "discard" })),
    ...(depthStencil && { depthStencilAttachment: { view: view(depthStencil.format), depthClearValue: 0, depthLoadOp: "clear", depthStoreOp: "discard" } }),
  });
  pass.setPipeline(pipeline);
  layout.forEach((entries, i) => pass.setBindGroup(i, fill(d, entries)));
  const corners = () => d.createBuffer({ label: "maker's corners", size: 65536, usage: GPUBufferUsage.VERTEX });
  (vertex.buffers ?? []).forEach((b, i) => { if (b) pass.setVertexBuffer(i, once(filled, `corners ${i}`, corners)); });
  pass.draw(3);
  pass.end();
  d.queue.submit([encoder.finish()]);
  await d.queue.onSubmittedWorkDone();
  for (const t of made) t.destroy();
}

self.onmessage = async ({ data }) => {
  if (data.features) {
    ask = data;
    open().catch(() => {}).then(() => self.postMessage({ here: true })); // what went wrong is heard below
    return;
  }
  let why = "", note;
  try {
    note = await make(await open(), data);
  } catch (error) {
    why = String(error?.message ?? error);
  }
  // Whatever went wrong, the card that draws makes it too and says so itself.
  self.postMessage({ id: data.id, why, ...(note && { note }) });
};
