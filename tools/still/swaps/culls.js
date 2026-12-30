// Stands in front of city-parts.js. Two things that the culling could do in fewer looks and still leave out exactly the same:
//   170 the hiders are picked in one walk through the pages and not in one for the large and one for the small
//   171 whether something is hidden is asked in at most 3 x 3 large squares first, and in up to 7 x 7 small ones only if that doesn't settle it.
//       A large square holds the farthest of its small ones, so what the large ones cover the small ones cover too.
//   172 both
globalThis.cullsOff = (code, K, lost) => {
  const one = (what, a, b) => { const n = code.split(a).length - 1; if (n !== 1) { lost.push(`${what}:${n}`); return; } code = code.replace(a, () => b); };
  if (code.includes('fn cover(@builtin(global_invocation_id)')) {
    one('170 size', 'if (ball.w < LEAST * one || ball.w >= MOST * one) { continue; }', `if (ball.w < select(LEAST, 0.02, ${K} == 170 || ${K} == 172) * one || ball.w >= MOST * one) { continue; }`);
    one('170 top', '  if (id.x >= ws_frame.counts.y) { return; }\n  let e = ws_entries[id.x];\n  if (e.page == NONE', `  if ((${K} == 170 || ${K} == 172) && MOST < 1.0) { return; }\n  if (id.x >= ws_frame.counts.y) { return; }\n  let e = ws_entries[id.x];\n  if (e.page == NONE`);
  }
  if (code.includes('fn ws_covered(lo: vec2f, hi: vec2f, near: f32) -> bool {')) {
    one('171', '  let last = vec2i(textureDimensions(ws_cover, level)) - 1;\n', `  if (${K} == 171 || ${K} == 172) {
    let rough = u32(clamp(ceil(log2(max(wide, 1.0) * 0.5)), 0.0, 3.0));
    if (rough > level) {
      let end = vec2i(textureDimensions(ws_cover, rough)) - 1;
      let p = min(vec2i(a) >> vec2u(rough), end);
      let q = min(vec2i(b) >> vec2u(rough), end);
      let mine = ws_frame.forward.w / near * 1.0002;
      var all_ = (q.x - p.x + 1) * (q.y - p.y + 1) <= 16;
      for (var y = p.y; all_ && y <= q.y; y++) { for (var x = p.x; all_ && x <= q.x; x++) { all_ = textureLoad(ws_cover, vec2i(x, y), rough).x > mine; } }
      if (all_) { return true; }
    }
  }
  let last = vec2i(textureDimensions(ws_cover, level)) - 1;\n`);
  }
  return code;
};
if (globalThis.GPUDevice) {
  const make = GPUDevice.prototype.createShaderModule, K = '(ws_frame.cam_cell.w >> 8u)', told = new Set();
  GPUDevice.prototype.createShaderModule = function (d) {
    const code = String(d.code), what = code.includes('fn cover(@builtin(global_invocation_id)') ? 'cover' : code.includes('fn ws_covered(') ? (/fn (main|place|choose|cull|grow)\(@builtin/.exec(code)?.[1] ?? 'other') : '';
    if (!what || !code.includes('ws_frame:')) return make.call(this, d);
    const lost = [], to = cullsOff(code, K, lost); if (lost.length) fetch('/data/steps-swapped-culls-lost-' + encodeURIComponent(`${what} ${lost.join(' ; ')}`.slice(0, 200)));
    const m = make.call(this, { ...d, code: to });
    m.getCompilationInfo?.().then((i) => { const e = i.messages.find((x) => x.type === 'error'); fetch(e ? '/data/steps-swapped-culls-error-' + encodeURIComponent(`${what} ${e.lineNum} ${e.message}`.slice(0, 200)) : `/data/steps-swapped-culls-ok-${what}`); });
    return m;
  };
}
