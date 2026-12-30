// Stands in front of any trial: what the card complains of, word for word, with the second and the number that was switched on then.
{
  const t0 = Date.now(); let part = 0; const wire = new BroadcastChannel('frames'); wire.onmessage = (e) => { if (typeof e.data === 'number') part = e.data; };
  const say = (who, what) => fetch('/data/steps-swapped-card-' + encodeURIComponent(`${who} ${((Date.now() - t0) / 1000).toFixed(0)} s, part ${part}: ${what}`.replace(/\s+/g, ' ').slice(0, 900))).catch(() => {});
  if (globalThis.GPUAdapter) {
    const ask = GPUAdapter.prototype.requestDevice;
    GPUAdapter.prototype.requestDevice = async function (...a) { const d = await ask.apply(this, a); d.addEventListener('uncapturederror', (e) => say(e.error.constructor.name, e.error.message)); return d; };
  }
  if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
    const post = self.postMessage; self.postMessage = function (m, ...r) { if (m && m.gpu_error) say('engine', m.gpu_error); return post.call(self, m, ...r); };
  }
}
