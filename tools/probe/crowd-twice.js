// Everybody is drawn twice: the fault on purpose of crowd.ts, which puts this in front of a copied page's worker.js. In no release.
if (self.name === "draw") {
  const people = new Set(["vs_sun", "vs_fallen", "vs_crowd_spot", "vs_body", "vs_spirit", "vs_crowd", "vs_crowd_spirit", "vs_name"]), by = new WeakMap(), now = new WeakMap();
  const D = self.GPUDevice?.prototype, P = self.GPURenderPassEncoder?.prototype;
  if (D && P) {
    const one = D.createRenderPipeline, later = D.createRenderPipelineAsync, set = P.setPipeline;
    D.createRenderPipeline = function (d) { const r = one.call(this, d); by.set(r, d.vertex.entryPoint); return r; };
    D.createRenderPipelineAsync = async function (d) { const name = d.vertex.entryPoint, r = await later.call(this, d); by.set(r, name); return r; };
    P.setPipeline = function (p) { now.set(this, by.get(p)); return set.call(this, p); };
    for (const f of ["draw", "drawIndexed", "drawIndirect", "drawIndexedIndirect"]) { const was = P[f]; P[f] = function (...a) { if (people.has(now.get(this))) was.apply(this, a); return was.apply(this, a); }; }
  }
}
