// Stands in front of folk.js and city-parts.js. What the market's walls and paving could do without, each by its own number, in one load:
//   101 no scans under plain paint (here also the one for roughness, which city-parts.js misses)
//   161 where a lamp hangs taken from its name alone (up to 27 cm off, so the picture differs): what the second look costs that a list with places would save
//   163 the damp paving's fourteen boxes and their lamps not asked by any wall's dot
//   164 the paving's one kind of stone as constants
//   142 the light on people read once a person (folk.js)
//   167 all that keeps the picture: 101, 164 and 142
globalThis.sumsOff = (code, K, lost) => {
  const one = (what, a, b) => { const n = code.split(a).length - 1; if (n !== 1) { lost.push(`${what}:${n}`); return; } code = code.replace(a, () => b); };
  if (code.includes('fn stuff_laid(')) {
    { const a = `(${K} != 101 && ${K} != 104)`, n = code.split(a).length - 1; if (n !== 2) lost.push(`101 all:${n}`); code = code.replaceAll(a, `(${K} != 101 && ${K} != 104 && ${K} != 167)`); }
    const from = code.indexOf('fn stuff_laid('), end = code.indexOf('\n}', from); let body = code.slice(from, end);
    const w = /let w0 = (ws_long\([^\n]*\))\.rg;[^\n]*\n/.exec(body);
    if (!w) lost.push('w0'); else body = body.replace(w[0], () => `var w0 = vec2f(0.5); if ((${K} != 101 && ${K} != 167) || !plain || (!level && abs(n.y) < 0.55 && stuff_coat > 0.0)) { w0 = ${w[1]}.rg; }\n`);
    const damp = body.split('if (damp_ && !plain) {').length - 1;
    if (damp !== 1) lost.push(`163:${damp}`); else body = body.replace('if (damp_ && !plain) {', `if (damp_ && !plain && ${K} != 163) {`);
    code = code.slice(0, from) + body + code.slice(end);
  }
  for (const name of ['stuff', 'paved']) {
    const from = code.indexOf(`fn ${name}_near(`); if (from < 0) continue;
    const end = code.indexOf('\n}', from); let body = code.slice(from, end); const was = 'let c = ws_whole_at(m, 4u, where_);';
    if (body.split(was).length !== 2) lost.push(`161 ${name}`); else body = body.replace(was, `var c = vec4f(0.5, 0.5, 0.5, a.a); if (${K} != 161) { c = ws_whole_at(m, 4u, where_); }`);
    code = code.slice(0, from) + body + code.slice(end);
  }
  const from = code.indexOf('fn paved_laid(');
  if (from >= 0) {
    const end = code.indexOf('\n}', from) + 2; let twin = code.slice(from, end).replace('fn paved_laid(', 'fn paved_stone(');
    for (const [a, b] of [['paved_own(layer)', 'vec4f(3.0, 0.0, 0.0, 0.0)'], ['paved_mean(layer)', 'vec4f(0.2443, 0.223, 0.1828, 1.0)'], ['let plain = layer >= 24u;', 'let plain = false;']]) { if (twin.split(a).length !== 2) lost.push(`164 ${a}`); twin = twin.replace(a, b); }
    const start = /let from_ = [^\n]*\n/.exec(twin); if (!start) lost.push('164 from_'); else twin = twin.replace(start[0], 'let from_ = 18u;\n');
    code = code.slice(0, end) + '\n' + twin + code.slice(end);
    const call = /  return paved_laid\(([^\n]*)\);\n/.exec(code); if (!call) lost.push('164 call'); else code = code.replace(call[0], () => `  if (${K} == 164 || ${K} == 167) { return paved_stone(${call[1]}); }\n${call[0]}`);
  }
  return code;
};
if (globalThis.GPUDevice) {
  const make = GPUDevice.prototype.createShaderModule, K = '(ws_frame.cam_cell.w >> 8u)';
  GPUDevice.prototype.createShaderModule = function (d) {
    const code = String(d.code);
    if (!code.includes('ws_frame:') || !(code.includes('fn stuff_laid(') || code.includes('fn paved_laid('))) return make.call(this, d);
    const lost = [], to = sumsOff(code, K, lost); if (lost.length) fetch('/data/steps-swapped-sums-lost-' + encodeURIComponent(lost.join(' ; ').slice(0, 200)));
    const m = make.call(this, { ...d, code: to });
    m.getCompilationInfo?.().then((i) => { const e = i.messages.find((x) => x.type === 'error'); fetch(e ? '/data/steps-swapped-sums-error-' + encodeURIComponent(`${e.lineNum} ${e.message}`.slice(0, 200)) : '/data/steps-swapped-sums-ok'); });
    return m;
  };
}
