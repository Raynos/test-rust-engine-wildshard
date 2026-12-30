// Stands in front of city-parts.js. What the light on the city's people costs, by turns in one load:
//   141 whoever walks reads no picture for their light, 142 the six lights looked up once a person (at every corner, for their feet), 143 no light at all: their own colour, 144 one light for everybody
{
  const make = GPUDevice.prototype.createShaderModule, lay = GPUDevice.prototype.createBindGroupLayout, K = '(ws_frame.cam_cell.w >> 8u)';
  GPUDevice.prototype.createBindGroupLayout = function (d) { return lay.call(this, { ...d, entries: [...d.entries].map((e) => ((e.texture || e.sampler) && e.visibility === 2 ? { ...e, visibility: 3 } : e)) }); };
  GPUDevice.prototype.createShaderModule = function (d) {
    let code = String(d.code);
    if (code.includes('fn walks(b: BodyIn') && code.includes('fn vs_living(')) {
      const miss = [], one = (a, b) => { if (code.split(a).length !== 2) miss.push(`${code.split(a).length - 1}x ${a.slice(0, 40)}`); code = code.replace(a, () => b); };
      const at = /let at = (clamp\(\(body_place\(b\)\.xz[^\n]*);\n/.exec(code)?.[1] ?? '', tile = /fn lit_from\([^\n]*vec4f\((vec2f\([^)]*\)) \+ tile \* (vec2f\([^)]*\)),[^\n]*\.rgb \* ([0-9.]+);/.exec(code) ?? [];
      if (!at || !tile[3]) miss.push('field');
      const flat = [0, 1, 2, 3, 4, 5];
      one('  @location(8) @interpolate(flat) does: vec3f, // own, talks and mouth, as in BodyIn\n', '  @location(8) @interpolate(flat) does: vec3f,\n' + flat.map((i) => `  @location(${9 + i}) @interpolate(flat) six${i}: vec3f,\n`).join(''));
      one('  o.does = vec3f(vec3u(small', `  if ((${K} == 142 || ${K} == 167)) {\n    let at = ${at.replace('body_place(b)', 'hero.at.xyz')};\n${flat.map((i) => `    o.six${i} = lit_once(at, vec2f(${i % 3}.0, ${Math.floor(i / 3)}.0));\n`).join('')}  }\n  o.does = vec3f(vec3u(small`);
      for (const f of ['fn fs_living(', 'fn fs_living_whole(']) { const i = code.indexOf(f); if (i < 0) { miss.push(f); continue; } const j = code.indexOf('  crowd_is_lit(v.who);\n', i); code = code.slice(0, j) + flat.map((k) => `  folk_six[${k}] = v.six${k};\n`).join('') + code.slice(j); }
      one('fn walks(b: BodyIn, n: vec3f) -> vec3f {\n', `var<private> folk_six: array<vec3f, 6>;
fn lit_once(at: vec2f, tile: vec2f) -> vec3f {
  let size = ${tile[2]};
  let texel = 0.75 / (vec2f(textureDimensions(hero_picture)) * size);
  return textureSampleLevel(hero_picture, hero_smooth, ${tile[1]} + tile * size + clamp(at, texel, 1.0 - texel) * size, 0.0).rgb * ${tile[3]};
}
fn walks(b: BodyIn, n: vec3f) -> vec3f {
  if (${K} == 141) { return vec3f(0.4) * (n.y * 0.3 + 0.7); }
  if ((${K} == 142 || ${K} == 167)) { let q = n * n; return select(folk_six[0], folk_six[1], n.x < 0.0) * q.x + select(folk_six[2], folk_six[3], n.y < 0.0) * q.y + select(folk_six[4], folk_six[5], n.z < 0.0) * q.z; }
`);
      one('fn falls(b: BodyIn, n: vec3f) -> vec3f {\n', `fn falls(b: BodyIn, n: vec3f) -> vec3f {\n  if (${K} == 144) { return vec3f(0.4) * (n.y * 0.3 + 0.7); }\n`);
      one('fn body_look(b: BodyIn) -> BodyOut {\n', `fn body_look(b: BodyIn) -> BodyOut {\n  if (${K} == 143) { return BodyOut(vec3f(0.0), 1.0, 1.0, 1.0, b.colour.rgb * b.colour.rgb * 0.5, true, 0.0); }\n`);
      if (miss.length) fetch('/data/steps-swapped-folk-missed-' + encodeURIComponent(miss.join(' ; ').slice(0, 200)));
      const m = make.call(this, { ...d, code });
      m.getCompilationInfo?.().then((i) => { const e = i.messages.find((x) => x.type === 'error'); fetch(e ? '/data/steps-swapped-folk-error-' + encodeURIComponent(`${e.lineNum} ${e.message}`.slice(0, 200)) : '/data/steps-swapped-folk-ok'); });
      return m;
    }
    return make.call(this, d);
  };
}
