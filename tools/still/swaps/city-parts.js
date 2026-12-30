// Looks into pictures whose answer counts for nothing: the city's shaders asked them all the same. The picture stays as it is, to the bit in all but
// one case (below). `when`: '' for the text as it goes into the file, or what has to be true for it in a trial.
globalThis.cityExact = (code, when, said = {}) => {
  const or = when ? `!(${when}) || ` : '', and = when ? `(${when}) && ` : '';
  const put = (what, from, to) => { code = code.replace(from, (...a) => { said[what] = (said[what] ?? 0) + 1; return to(...a); }); };
  // The plain city's own shade, two walks through the table of tiles: only for what the evening sun can reach. Past 60 m no wall is bent by its
  // relief, nearer by at most some 35 degrees.
  put('sun', /fn (?!ws_)([a-z]+)_sun\(m: MaterialRow, p: vec3f, n: vec3f, dist: f32\) -> f32 \{\n/g, (all) => all + `  if (${and}dot(n, vec3f(-0.972074, 0.190809, 0.136616)) <= select(-0.6, 0.0, dist >= 60.0)) { return 0.0; }\n`);
  // The finest grain counts up to 18 m, the grit up to 45 m, and on level stone wherever it is wet.
  put('grit', /( +)y\.grit = ([a-z]+_noise\(.*|mix\([a-z]+_noise\(.*);\n/g, (_, in_, x) => `${in_}${x.includes('y.grit') ? '' : 'y.grit = vec4f(0.5); '}if (${or}p.dist < 45.0 || level) { y.grit = ${x}; }\n`);
  put('fine', /( +)y\.fine = ([a-z]+_noise\(.*|mix\([a-z]+_noise\(.*);\n/g, (_, in_, x) => `${in_}${x.includes('y.fine') ? '' : 'y.fine = vec4f(0.5); '}if (${or}p.dist < 18.0) { y.fine = ${x}; }\n`);
  put('home fine', /  let fine = (home_noise\(.*\));\n  let close = (.*);\n  let by = (.*);\n/g, (_, x, c, b) => `  let close = ${c};\n  let by = ${b};\n  var fine = vec4f(0.5); if (${or}by > 0.0) { fine = ${x}; }\n`);
  // The long runs of dirt: only where the wall is stained enough for them.
  put('runs', /  y\.runs = select\((smoothstep\(0\.5, 0\.85, .*\.b\)) \* (smoothstep\(0\.42, 0\.62, .*\)), 0\.0, level\);\n/g, (_, x, w) => `  y.runs = select(${w}, 0.0, level); if (${or}y.runs > 0.0) { y.runs *= ${x}; }\n`);
  put('home runs', /  o\.runs = (home_soft\(0\.5, 0\.85, .*\.b\)) \* (home_soft\(0\.42, 0\.62, .*\));\n/g, (_, x, w) => `  o.runs = ${w}; if (${or}o.runs > 0.0) { o.runs *= ${x}; }\n`);
  put('front runs', /  o\.runs = select\((front_soft\(0\.5, 0\.85, .*\.b\)) \* (front_soft\(0\.42, 0\.62, .*\)), 0\.0, level\);\n/g, (_, x, w) => `  o.runs = select(${w}, 0.0, level); if (${or}o.runs > 0.0) { o.runs *= ${x}; }\n`);
  return code;
};
// Takes the city's frame apart. Stands in front of worker.js and maker.js; a number sent over the channel "frames" goes into the upper bits of
// cam_cell.w, and the shaders, whose text is changed here, go by it, so all forms run by turns within one load.
//   1 every zone's own shader plain; 2 that, and neither live shadow nor haze; 10 + i one shader plain, by its place in LIST
//   1000 + N zones' own shaders reach only N metres
//   JOBS below: one job less in every shader that has it; 200 + b the pictures of who covers what: white where bit b of 1 + the shader's place is set
{
  const K = '(ws_frame.cam_cell.w >> 8u)', said = { modules: 0, shaders: '', jobs: {}, missed: [], written: 0, labels: [] };
  const LIST = ['home', 'block', 'sign', 'sky', 'stuff', 'paved', 'outer', 'pane', 'front', 'bars', 'tower', 'lantern', 'glow', 'leaf', 'bar', 'cloth', 'awning', 'hung', 'print', 'prop', 'board', 'water', 'land', 'rock', 'steam', 'road_tar', 'road_verge', 'road_cliff'];
  const PLAIN = 'return Surface(p.col.rgb, 1.0, p.nrm, 0.9, vec3f(0.0), 0.0, 1.0);';
  // number: [functions' names, what they give back at once]
  const JOBS = {
    50: [/^(stuff|paved|leaf|awning)_near$/, 'vec3f(0.0)'],            // the lamps near by, one by one
    51: [/^(stuff|paved|leaf|awning)_lit$/, 'vec3f(0.3)'],             // all of the districts' light: the lamps and the kept light
    52: [/^(stuff|paved|leaf|awning)_mirrors$/, 'vec3f(0.0)'],         // what a wet or smooth surface mirrors
    54: [/^ws_wide$/, 'vec4f(0.5)'],                                   // the looks at noise and streaks
    55: [/^ws_sun$/, 'stored'],                                        // the live shadow's four looks
    56: [/^ws_(air|fog|beyond)$/, null],                               // the haze
    57: [/^home_front$/, null],                                        // (counted only: it has out-parameters)
    58: [/^(home|block|land|board|bar|outer|rock|awning|sign)_sun$/, '1.0'],   // the plain city's own shade
    59: [/^(?!ws_)[a-z]+_(plain|air)$/, 'vec4f(0.3)'],                        // the plain city's kept light
    63: [/^(stuff|paved|leaf|awning)_sees$/, '1.0'],                   // whether a lamp is hidden
  };
  const seen = new Set(); let part = 0;
  const wire = new BroadcastChannel('frames');
  wire.onmessage = (e) => { if (typeof e.data === 'number') { part = e.data; if (said.labels.length) wire.postMessage(JSON.stringify({ ...said, part })); } };
  const swap = (text, a, b) => { if (!text.includes(a) && !said.missed.includes(a)) said.missed.push(a); return text.replaceAll(a, b); };
  const changed = (code) => {
    said.modules++;
    code = cityExact(code, `${K} == 70 || ${K} == 72`, said.exact ??= {});
    code = code.replace(/(^|\n)fn (\w+)\(([^{]*)\) -> ([\w<>]+) \{/g, (all, line, name, args, gives) => {
      let put = '';
      if (name.startsWith('surface_') && gives === 'Surface') {
        const own = name.slice(8), i = LIST.indexOf(own); seen.add(own); said.shaders = [...seen].join(' ');
        put = ` ws_code = ${i < 0 ? 31 : i + 1}; if (${K} == 1 || ${K} == 2 || ${K} == ${i < 0 ? 99 : 10 + i}) { ${PLAIN} }`;
      }
      for (const [n, [which, what]] of Object.entries(JOBS)) if (which.test(name)) {
        let back = what;
        if (n === '56') back = name === 'ws_air' ? '0.0' : 'color';
        if (!back) continue;
        if (gives !== (back.startsWith('vec') ? back.slice(0, 5) : back === 'color' ? 'vec3f' : 'f32')) continue;
        if (n === '55' || n === '56') put += ` if (${K} == ${n} || ${K} == 2) { return ${back}; }`; else put += ` if (${K} == ${n}${['51', '52', '54'].includes(n) ? ` || ${K} == 82 || ${K} == 83` : ''}) { return ${back}; }`;
        said.jobs[n] = (said.jobs[n] ?? 0) + 1;
      }
      // 84: who stands further from the eye than the last lamp that still shines (`ends`) and the longest reach of any (32 m, and .3 for rounding) asks none: each would have been left out.
      if (/^(stuff|paved|leaf|awning)_near$/.test(name)) { put += ` if (${K} == 84 && distance(p, eye) > ends + 32.3) { return vec3f(0.0); }`; said.jobs[84] = (said.jobs[84] ?? 0) + 1; }
      // What is cut out in the grass world, its leaves near (leaf) and far (far_leaf) and its bushes. 110: nothing sways. 112: leaves cut by their picture, but with no other colour or light worked out.
      // 113: every dot of the three is a hole at once, so only corners and finding the dots stay; 115, 116, 117 the same for one kind alone.
      if (name.startsWith('move_') && gives === 'vec3f') { put += ` if (${K} == 110) { return vec3f(0.0); }`; said.jobs[110] = (said.jobs[110] ?? 0) + 1; }
      if (/^surface_(leaf|far_leaf|bush)$/.test(name) && gives === 'Surface') {
        const one = { surface_leaf: 115, surface_far_leaf: 116, surface_bush: 117 }[name], hole = 'Surface(vec3f(0.0), 0.0, p.nrm, 0.9, vec3f(0.0), 0.0, 1.0)'; said.jobs[one] = (said.jobs[one] ?? 0) + 1;
        put += ` if (${K} == 113 || ${K} == ${one}) { return ${hole}; }`;
        if (name !== 'surface_bush') put += ` if (${K} == 112) { return Surface(p.col.rgb * 0.3, mix(1.0, ws_tex(m, 0u, p.uv, p.ddx_uv, p.ddy_uv).a, p.col.a), p.nrm, 0.9, vec3f(0.0), 0.0, 1.0); }`;
      }
      // 118: whatever is sown in the Village (its three plant shaders) plain, with no light of its own worked out.
      if (/^surface_village_(plant|blade|swell)$/.test(name) && gives === 'Surface') { put += ` if (${K} == 118) { ${PLAIN} }`; said.jobs[118] = (said.jobs[118] ?? 0) + 1; }
      if (name === 'ws_sun') put += ` if ((${K} == 71 || ${K} == 72) && (flags & TWO_SIDED) == 0u && dot(nrm, ws_zones[space].sun_dir.xyz) < -0.3) { return 0.0; }`;
      // Every small picture that repeats in one look, as if it lay on the card whole: up to 256 texels wide (64), up to 512 (65).
      if (name === 'ws_tex') put += ` if (${K} == 64 || ${K} == 65) { let k = ws_slot(m, slot); if (k != NONE) { let r = ws_tex_table[k]; if ((r.z & 2u) != 0u && (r.w & 0xffffu) == (r.w >> 16u) && (r.w & 0xffffu) <= select(256u, 512u, ${K} == 65)) { return textureSampleLevel(ws_tiles, ws_linear, fract(uv) * vec2f(0.25, 0.5) + (length(ddx) + length(ddy)) * 1e-9, 0u, 0.0); } } }`;
      // The scans: one read in place of up to four in a row; and 60: nothing read at all.
      if (name === 'ws_long') put += ` if (${K} == 102) { let step_ = 1.0 / reads; var all_ = vec4f(0.0); for (var i = step_ * 0.5; i < 1.0; i += step_) { all_ += textureSampleLevel(ws_tiles, ws_linear, fract(uv + way * (i - 0.5)) * vec2f(0.25, 0.5), 0u, 0.0) * step_; } return all_; }`;
      if (name === 'ws_long') put += ` if (${K} == 53) { return ws_near(ws_spot(ws_other(o, u32(lod)), uv), uv); } if (${K} == 60 || ${K} == 82 || ${K} == 83) { return vec4f(0.5); }`;
      // 82: light, mirrors, noise and scans all left out at once, so what stays is the shaders' own reckoning and small pictures. 83: that without the small pictures too.
      if (name === 'ws_tex' && gives === 'vec4f') { put += ` if (${K} == 83) { return vec4f(0.5); }`; said.jobs[83] = (said.jobs[83] ?? 0) + 1; }
      if (name === 'ws_wide') put += ` if ((${K} == 64 || ${K} == 65) && (o.row.w & 0xffffu) <= 256u && o.mip != NONE) { return textureSampleLevel(ws_tiles, ws_linear, fract(uv) * vec2f(0.25, 0.5) + size * 1e-9, 0u, 0.0); } if (${K} == 61) { let at = fract(uv); return ws_near(ws_spot(ws_other(o, u32(max(log2(max(size * max(f32(o.row.w & 0xffffu), f32(o.row.w >> 16u)), 1e-6)), 0.0) + 0.5)), at), at); }`;
      return all + put;
    });
    // Sown plants, by the card's own mark on them. 114: every corner of theirs ends at once and lies outside the picture (its triangles stay counted). 111: every corner is worked out whole and then put there.
    // 120: a picture of where they are seen, white, with all else black.
    if (code.includes('fn ws_corner(index: u32) -> Varying {')) {
      code = swap(code, '  let inst = ws_instances[placed.instance];\n  let space = (inst.space & 0x7fffu) + c.space;', `  let inst = ws_instances[placed.instance];\n  if (${K} == 114 && (inst.space & GROWN) != 0u) { var away_: Varying; away_.clip = vec4f(2.0, 2.0, 2.0, 1.0); return away_; }\n  let space = (inst.space & 0x7fffu) + c.space;`);
      code = swap(code, '  o.pos = v.pos;\n  o.to_eye = -rel;', `  if (${K} == 111 && (inst.space & GROWN) != 0u) { o.clip = vec4f(2.0, 2.0, 2.0, 1.0); }\n  o.pos = v.pos;\n  o.to_eye = -rel;`);
      code = swap(code, 'return vec4f(light, alpha);', `if (${K} == 120) { return vec4f(vec3f(select(0.0, 6.0, (ws_instances[v.ids.w].space & GROWN) != 0u)), alpha); } return vec4f(light, alpha);`);
      said.jobs[114] = (said.jobs[114] ?? 0) + 1;
    }
    // The lamps that lie in the wet paving.
    if (code.includes('fn paved_laid(')) code = swap(code, 'select(0u, 3u, on)', `select(0u, 3u, on && ${K} != 62 && ${K} != 82 && ${K} != 83)`);
    // Inside the walls' and the paving's one text (`_laid`), each only where its answer counts for nothing, so the picture stays the same to the dot:
    //   100 the puddle and the slab's number where a face doesn't lie flat; 101 two of three scans, and the streaks, on paint that shows none of them; 104 both.
    // Not the same picture, only to see the price: 102 the scans read as often as today but with no tile to look up; 103 the two large noises as their mean from 20 m on.
    for (const name of ['stuff', 'paved']) {
      const from_ = code.indexOf(`fn ${name}_laid(`); if (from_ < 0) continue;
      const end = code.indexOf('\n}', from_), hit = (n) => { said.jobs[`${name} ${n}`] = (said.jobs[`${name} ${n}`] ?? 0) + 1; };
      let body = code.slice(from_, end);
      const put = (n, what, to) => { const next = body.replace(what, (...a) => { hit(n); return to(...a); }); body = next; };
      const flat = `(${K} != 100 && ${K} != 104) || n.y > 0.7`;
      put('100 dice', /let dice = (.*);\n/, (_, x) => `var dice = vec2f(0.5); if (${flat}) { dice = ${x}; }\n`);
      put('100 pool', /let pool = (.*);\n/, (_, x) => `var pool = 0.0; if (${flat}) { pool = ${x}; }\n`);
      if (name === 'stuff') {
        const shows = `(${K} != 101 && ${K} != 104) || !plain || (!level && abs(n.y) < 0.55 && stuff_coat > 0.0)`;
        put('101 c0', /let c0 = (ws_long\(.*\))\.rgb;\n/, (_, x) => `var c0 = usual.rgb; if (${shows}) { c0 = ${x}.rgb; }\n`);
        put('101 w0', /let w0 = (ws_long\(.*\))\.rg;\n/, (_, x) => `var w0 = vec2f(0.5); if (${shows}) { w0 = ${x}.rg; }\n`);
        put('101 streak', /if \(runs \|\| plain\) \{ streak/, () => `if (runs || (plain && (${shows}))) { streak`);
      }
      put('103 n1', /let n1 = (ws_wide\(.*\));\n/, (_, x) => `var n1 = vec4f(0.5); if (${K} != 103 || p.dist < 20.0) { n1 = ${x}; }\n`);
      put('103 n2', /let n2 = (ws_wide\(.*\));\n/, (_, x) => `var n2 = vec4f(0.5); if (${K} != 103 || p.dist < 20.0) { n2 = ${x}; }\n`);
      code = code.slice(0, from_) + body + code.slice(end);
    }
    // The loop over the lamps near by: 80 every lamp is asked and none goes on (asking alone), 81 also where it hangs exactly and how much falls there, but neither its colour, nor whether it is hidden, nor its shine.
    code = code.replace(/if \(dot\(about, about\) > most \* most \|\|/g, (all) => { said.jobs[80] = (said.jobs[80] ?? 0) + 1; return `if (${K} == 80 || dot(about, about) > most * most ||`; });
    code = code.replace(/if \(much < (0?\.0004)\) \{ continue; \}/g, (all, x) => { said.jobs[81] = (said.jobs[81] ?? 0) + 1; return `if (much < ${x} || ${K} == 81) { continue; }`; });
    code = swap(code, 'return vec4f(light, alpha);', `if (${K} >= 200) { return vec4f(vec3f(select(0.0, 6.0, ((ws_code >> u32(${K} - 200)) & 1u) == 1u)), alpha); } return vec4f(light, alpha);`);
    return code + '\nvar<private> ws_code: u32 = 0u;\n';
  };
  const make = GPUDevice.prototype.createShaderModule;
  GPUDevice.prototype.createShaderModule = function (d) {
    let code = String(d.code);
    // 85: one flat colour for the world and everybody in it, before anything is worked out for a dot. What stays is the corners, which dot is in front, and writing them.
    if (code.includes('ws_frame:')) {
      const flat = code.replace(/@fragment fn (fs\(packed: Packed|fs_living\(|fs_living_whole\()[^{]*\{\n/g, (all) => { said.jobs[85] = (said.jobs[85] ?? 0) + 1; return `${all}  if (${K} == 85) { return vec4f(0.2, 0.2, 0.2, 1.0); }\n`; });
      if (flat !== code) { code = flat; d = { ...d, code }; }
    }
    if (code.includes('ws_frame:') && code.includes('fn surface_') && code.includes('return vec4f(light, alpha);')) {
      code = changed(code);
      const made = make.call(this, { ...d, code });
      made.getCompilationInfo?.().then((i) => { for (const m of i.messages.slice(0, 3)) if (m.type === 'error') (said.words ??= []).push(m.lineNum + ': ' + m.message.slice(0, 160)); });
      return made;
    }
    // Which copies may hide others: today from a radius of 2 % of half the screen's height on, first come, first served. 93, 94, 95: from 6, 10 and 14 % on, so that the few places go to larger ones.
    if (code.includes('fn trunks(') && code.includes('if (radius < ws_hide.limits.x * one) { return; }')) {
      said.jobs[93] = (said.jobs[93] ?? 0) + 1;
      code = code.replace('if (radius < ws_hide.limits.x * one) { return; }', `if (radius < ws_hide.limits.x * select(select(select(1.0, 3.0, ${K} == 93), 5.0, ${K} == 94 || ${K} == 97), 7.0, ${K} == 95) * one) { return; }`);
      const made = make.call(this, { ...d, code });
      made.getCompilationInfo?.().then((i) => { for (const m of i.messages.slice(0, 3)) if (m.type === 'error') (said.words ??= []).push('trunks ' + m.lineNum + ': ' + m.message.slice(0, 160)); });
      return made;
    }
    // The order in which a list draws what it has, near before far: today in four steps, of which the last holds all past 110 m.
    // 90: the same four with their ends at 60, 180 and 450 m. 91: today's four, and in each 32 rings of distance before the key.
    if (code.includes('fn ws_list_step(') && code.includes('ws_frame:') && code.includes('var place = KEYED | (key >> 9u);')) {
      said.jobs[90] = (said.jobs[90] ?? 0) + 1;
      code = code.replace('vec3f(away) >= STEP_ENDS', `vec3f(away) >= select(STEP_ENDS, vec3f(60.0, 180.0, 450.0), ${K} == 90)`);
      code = code.replace('var place = KEYED | (key >> 9u);', `var place = KEYED | (key >> 9u);
  if ((${K} == 91 || ${K} == 92) && (c.flags & SEE_THROUGH) == 0u) {
    let off = max(length(at) - radius, 1.0); let which = ws_list_step(off);
    let begins = select(select(select(0.0, 4.32, which > 0u), 5.64, which > 1u), 6.78, which > 2u); let wide = select(select(select(4.32, 1.32, which > 0u), 1.14, which > 1u), 5.0, which > 2u);
    let ring = u32(clamp((log2(off) - begins) / wide, 0.0, 0.999) * 32.0);   // 92: the farthest ring first, to see at how many dots the order counts at all
    place = KEYED | (select(ring, 31u - ring, ${K} == 92) << 18u) | (key >> 14u);
  }`);
      const made = make.call(this, { ...d, code });
      made.getCompilationInfo?.().then((i) => { for (const m of i.messages.slice(0, 3)) if (m.type === 'error') (said.words ??= []).push('cull ' + m.lineNum + ': ' + m.message.slice(0, 160)); });
      return made;
    }
    return make.call(this, d);
  };
  // 96: the hiders' picture twice as fine each way, with eight by eight of its pixels to a square in place of four by four, so the squares stay the
  // same ones. 97: that, and copies hide only from 10 % on (as 94). Nothing of it is made before the first picture that asks for it.
  if (globalThis.GPURenderPassEncoder) {
    const D = GPUDevice.prototype, texture = D.createTexture, view = GPUTexture.prototype.createView, group = D.createBindGroup, shader = D.createShaderModule, pipe = D.createComputePipelineAsync;
    const plans = new WeakMap(), views = new WeakMap(), groups = new WeakMap(), modules = new WeakMap(), pipes = new WeakMap(), large = new WeakSet();
    const fine = () => part === 96 || part === 97, count = (what) => { said.fine ??= {}; said.fine[what] = (said.fine[what] ?? 0) + 1; };
    D.createTexture = function (d) { const t = texture.call(this, d); if (d.label === "hiders' depth") plans.set(t, { device: this, d: { label: 'hiders twice as fine', size: [...d.size].map((n) => n * 2), format: d.format, usage: d.usage, sampleCount: d.sampleCount } }); return t; };
    GPUTexture.prototype.createView = function (d) { const v = view.call(this, d), plan = plans.get(this); if (plan) views.set(v, plan); return v; };
    const twin = (v) => { const plan = views.get(v); if (!plan) return null; if (!plan.made) { plan.made = texture.call(plan.device, plan.d); count('pictures'); said.fine.size = plan.d.size.join('x'); } return plan.view ??= view.call(plan.made); };
    D.createBindGroup = function (d) { const g = group.call(this, d), entries = [...d.entries]; if (entries.some((e) => views.has(e.resource))) groups.set(g, { device: this, layout: d.layout, entries: entries.map((e) => ({ binding: e.binding, resource: e.resource })) }); return g; };
    D.createShaderModule = function (d) { const m = shader.call(this, d), code = String(d.code); if (code.includes('fn pyramid(') && code.includes('const SQUARE = 4;')) modules.set(m, code.replace('const SQUARE = 4;', 'const SQUARE = 8;')); return m; };
    D.createComputePipelineAsync = function (d) {
      const code = modules.get(d.compute.module), made = pipe.call(this, d); if (!code) return made;
      const layout = d.layout, device = this;
      return made.then((p) => { pipes.set(p, { make: () => device.createComputePipeline({ layout, compute: { module: shader.call(device, { code }) } }) }); return p; });
    };
    const begin = GPUCommandEncoder.prototype.beginRenderPass, port = GPURenderPassEncoder.prototype.setViewport, C = GPUComputePassEncoder.prototype, use = C.setPipeline, bound = C.setBindGroup;
    GPUCommandEncoder.prototype.beginRenderPass = function (d) {
      const its = d.depthStencilAttachment, other = fine() && its && twin(its.view); if (!other) return begin.call(this, d);
      const pass = begin.call(this, { colorAttachments: [], timestampWrites: d.timestampWrites, depthStencilAttachment: { view: other, depthLoadOp: its.depthLoadOp, depthStoreOp: its.depthStoreOp, depthClearValue: its.depthClearValue ?? 0 } });
      large.add(pass); count('passes'); return pass;
    };
    GPURenderPassEncoder.prototype.setViewport = function (x, y, w, h, a, b) { const k = large.has(this) ? 2 : 1; return port.call(this, x * k, y * k, w * k, h * k, a, b); };
    C.setPipeline = function (p) { const other = fine() && pipes.get(p); if (other) { count('squares'); return use.call(this, other.p ??= other.make()); } return use.call(this, p); };
    C.setBindGroup = function (i, g, ...more) {
      const other = fine() && g && groups.get(g); if (!other) return bound.call(this, i, g, ...more);
      other.g ??= group.call(other.device, { layout: other.layout, entries: other.entries.map((e) => ({ binding: e.binding, resource: twin(e.resource) ?? e.resource })) });
      return bound.call(this, i, other.g, ...more);
    };
  }
  const write = globalThis.GPUQueue?.prototype.writeBuffer;
  if (write) GPUQueue.prototype.writeBuffer = function (buffer, at, data, from, size) {
    const label = String(buffer.label);
    if (said.labels.length < 2 && !said.labels.includes(label)) said.labels.push(label);
    if (part && label === 'frame' && at === 0) {
      const bytes = ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(data);
      const unit = ArrayBuffer.isView(data) && data.BYTES_PER_ELEMENT ? data.BYTES_PER_ELEMENT : 1, first = (from ?? 0) * unit;
      const copy = bytes.slice(first, size === undefined ? undefined : first + size * unit);
      if (copy.length >= 176) {
        const v = new DataView(copy.buffer);
        // 1000 + N: zones' own shaders reach only N metres, as `live=N` in the address does it: `FrameRow::blend`.
        if (part >= 1000) { const far = Math.min(v.getFloat32(196, true), part - 1000); said.far = [v.getFloat32(192, true), v.getFloat32(196, true)]; v.setFloat32(192, far * 2 / 3, true); v.setFloat32(196, far, true); }
        else v.setInt32(172, v.getInt32(172, true) | (part << 8), true);
        said.written++;
        return write.call(this, buffer, at, copy);
      }
    }
    if (size !== undefined) return write.call(this, buffer, at, data, from, size);
    return from === undefined ? write.call(this, buffer, at, data) : write.call(this, buffer, at, data, from);
  };
}
