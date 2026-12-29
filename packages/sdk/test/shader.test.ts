import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { defineZone, high, paint, surface, wgsl, type Zone } from '../src/index.ts';
import { forGraphics } from '../src/graphics.ts';
import { box, build, close, refuses } from './helpers.ts';

const body = (name: string, inside = ''): string => `fn surface_${name}(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface { ${inside} return Surface(p.col.rgb, 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 0.0); }`;

test('settings are packed without splitting a vector, and $names point at them', async () => {
  const moss = wgsl({
    name: 'moss', params: { a: 1, colour: '#808080', b: [2, 3], c: [4, 5, 6] }, textures: ['grain'],
    code: body('moss', 'let q = $a * $colour + $c; let g = ws_tex(m, $grain, $b, p.ddx_uv, p.ddy_uv);'),
  });
  assert.match(moss.module.wgsl, /m\.p\[0\]\.x \* m\.p\[0\]\.yzw \+ m\.p\[2\]\.xyz; let g = ws_tex\(m, 0u, m\.p\[1\]\.xy/);
  const open = await build((zone) => {
    const tide = zone.live('other', 0), live = zone.live('tide', 7);
    assert.equal(tide.index, 0);
    zone.add(box('b', surface(moss, { a: live, grain: paint(2, 2, () => [1, 2, 3]) }, { alpha: 'mask', screen: 'refract' })));
  });
  const m = open.pack.materials[0];
  close(m.surface!.params, [1, 0.21586, 0.21586, 0.21586, 2, 3, 0, 0, 4, 5, 6], 1e-4);
  assert.deepEqual([m.alpha, m.cutoff, m.screen, m.surface!.textures], ['mask', 0.5, 'refract', [0]]);
});

test('a look that keeps its picture far away reaches the pack, and needs its function', async () => {
  const far = (name: string): string => `fn far_${name}(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Far { return Far(vec3f(0.0), vec3f(1.0), 0.0); }`;
  const cliff = wgsl({ name: 'cliff', textures: ['grain', 'beds'], code: `${body('cliff')} ${far('cliff')}` }), plain = wgsl({ name: 'plain', textures: ['beds'], code: body('plain') });
  const beds = paint(2, 2, () => [1, 2, 3]), maps = { grain: beds, beds };
  // It runs in a pipeline of its own, so the shader costs its group no more than without it.
  const helper = 'fn cliff_a(x: f32) -> f32 { return x * 2.0; }', own = body('cliff', 'let a = cliff_a(p.dist);'), dear = 'fn cliff_b(x: f32) -> f32 { return x * x + cliff_a(x) * 3.0; }';
  const count = (code: string): number => wgsl({ name: 'cliff', code }).module.nodes;
  assert.equal(count(`${helper} ${dear} ${far('cliff').replace('0.0)', 'cliff_b(1.0) + 2.0)')} ${own}`), count(`${helper} ${own}`));
  const open = await build((zone) => zone.add(box('a', surface(cliff, maps, { far: { look: 'red', turns: { beds: 0.02 } } })), box('b', surface(cliff, maps))));
  assert.deepEqual(open.pack.materials.map((m) => m.far), [{ look: 'red', turns: [0, 0.02] }, undefined]);
  assert.ok(!('far' in open.pack.materials[1]), 'nothing is said where nothing is kept');
  await refuses(() => surface(plain, { beds }, { far: { look: 'red', turns: { beds: 1 } } }), /plain/, /no fn far_plain/);
  await refuses(() => surface(cliff, maps, { far: { look: 'red', turns: { sand: 1 } } }), /cliff/, /for 'sand'/);
  for (const whole of [{}, { whole: true as const }]) await refuses(() => surface(cliff, maps, { alpha: 'blend', far: { look: 'red', turns: {}, ...whole } }), /cliff/, /not opaque/);
  // What has holes near by may keep it only if its author says that it is whole out there. The pack says no more than for others.
  await refuses(() => surface(cliff, maps, { alpha: 'mask', far: { look: 'red', turns: {} } }), /cliff/, /not opaque/);
  const stands = await build((zone) => zone.add(box('a', surface(cliff, maps, { alpha: 'mask', far: { look: 'red', turns: { beds: 0.02 }, whole: true } }))));
  assert.deepEqual([stands.pack.materials[0].alpha, stands.pack.materials[0].far], ['mask', { look: 'red', turns: [0, 0.02] }]);
  await assert.rejects(build((z) => { for (const [i, look] of ['red', 'tan', 'grey'].entries()) z.add(box(look, surface(cliff, { ...maps, beds: paint(2, 2, () => [i, 0, 0]) }, { far: { look, turns: { beds: 1 } } }))); }), /3 looks that keep/);
});

test('what ends with its own look says so in its own text, and has to move', async () => {
  const code = `${body('sand')}\nfn move_sand(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f { return -v.nrm * smoothstep(0.5, 0.9, distance(v.eye, v.pos) / ws_own_look()); }`;
  const plain = wgsl({ name: 'sand', code, maxOffset: 1 }), ends = wgsl({ name: 'sand', code, maxOffset: 1, ends: 'own look', matt: true });
  assert.equal(plain.module.wgsl, code);
  assert.ok(ends.module.wgsl.endsWith('\nconst ws_ends_sand = 1u;') && ends.module.wgsl.includes('\nconst ws_matt_sand = 31u;'));
  assert.equal(ends.module.nodes, plain.module.nodes);
  await refuses(() => { wgsl({ name: 'sand', code: body('sand'), ends: 'own look' }); }, /shader 'sand'/, /moves nothing/);
});

test('a matt shader says so in its own text, and costs no step more', async () => {
  const code = body('sand'), plain = wgsl({ name: 'sand', code }), matt = wgsl({ name: 'sand', code, matt: true });
  assert.equal(plain.module.wgsl, code);
  assert.ok(matt.module.wgsl.startsWith(code) && matt.module.wgsl.endsWith('\nconst ws_matt_sand = 31u;'));
  assert.ok(wgsl({ name: 'sand', code, matt: { far: 1.2 } }).module.wgsl.endsWith('\nconst ws_matt_sand = 19u;'));
  assert.equal(matt.module.nodes, plain.module.nodes);
  await refuses(() => { wgsl({ name: 'sand', code, matt: { far: 2 } }); }, /shader 'sand'/, /matt\.far is 2/);
});

test('a shader does less in low graphics, and in high ones it is to the byte what it was', async () => {
  const sheen = 'fn leaf_sheen(p: PixelIn) -> f32 { return pow(p.dist, 5.0) * 0.5; }\n', air = '{ let far = p.dist * 0.1; c += far; }';
  const move = 'fn leaf_sway(t: f32) -> f32 { return sin(t); }\nfn move_leaf(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f { return vec3f(leaf_sway(v.time) * $by); }\n';
  const text = (helper: string, gloss: string, mist: string): string => `${helper}${move}${body('leaf', `var c = p.dist${gloss}; ${mist} c *= $by;`)}`;
  const make = (code: string) => wgsl({ name: 'leaf', code, params: { by: 0.5 }, maxOffset: 1 }).module;
  const was = make(text(sheen, ' + leaf_sheen(p) * $by', air)), cheap = make(text('', ' + 0.1 * $by', ''));
  const now = make(text(high(sheen), high(' + leaf_sheen(p) * $by', ' + 0.1 * $by'), high(air)));
  assert.equal(forGraphics(now.wgsl, false), was.wgsl);
  assert.equal(forGraphics(now.wgsl, true), cheap.wgsl);
  assert.ok(cheap.wgsl.length < was.wgsl.length);
  assert.equal(now.nodes, was.nodes);
  for (const low of [false, true]) assert.equal(forGraphics(was.wgsl, low), was.wgsl);
  // The page cuts by the same words.
  const rust = readFileSync(new URL('../../../crates/gpu/src/wgsl.rs', import.meta.url), 'utf8');
  assert.ok(rust.includes('const MARKS: [&str; 3] = ["/*ws_high*/", "/*ws_low ", "*/"];'));
  assert.equal(high('a', 'b'), '/*ws_high*/a/*ws_low b*/');

  await refuses(() => { high('a /* b */'); }, /high\(\)/, /has a \/\*/);
  await refuses(() => { high(high('a')); }, /high\(\)/, /has a \/\*/);
  await refuses(() => { high('a', 'b // c'); }, /high\(\)/, /ends with a comment/);
  await refuses(() => { make(text('', '/*ws_high*/ + 1.0', '')); }, /shader 'leaf'/, /without its other half/);
  await refuses(() => { make(text(high(sheen), ' + leaf_sheen(p)', '').replace('leaf_sway(v.time)', high('leaf_sway(v.time)', '0.0'))); }, /shader 'leaf'/, /move otherwise in low/);
  await refuses(() => { make(text('', high(' + 1.0', ' + dpdx(p.uv.x)'), '')); }, /shader 'leaf' in low graphics/, /uses dpdx/);
});

test('extra point data reaches the pack, and data for each copy is refused with the way out', async () => {
  const flow = wgsl({ name: 'flow', extra: ['dir', 'wet'], maxOffset: 0.5, code: `${body('flow')} fn move_flow(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f { return vec3f(0.0, sin(v.time) * 0.5, 0.0); }` });
  assert.equal(flow.module.animated, true);
  const plane = (): THREE.PlaneGeometry => { const g = new THREE.PlaneGeometry(1, 1); g.setAttribute('dir', new THREE.Float32BufferAttribute([1, 2, 3, 4, 5, 6, 7, 8], 2)); return g; };
  const good = plane(); good.setAttribute('wet', new THREE.Float32BufferAttribute([9, 8, 7, 6], 1)); good.setAttribute('unused', new THREE.Float32BufferAttribute([0, 0, 0, 0], 1));
  const open = await build((zone) => zone.add(new THREE.Mesh(good, surface(flow))));
  assert.deepEqual(open.pack.meshes[0].extra!.map((e) => [e.name, e.size]), [['dir', 2], ['wet', 1]]);
  close([...open.f32(open.pack.meshes[0].extra![0].data, 2)], [1, 2, 3, 4, 5, 6, 7, 8]);
  await refuses((z) => { const r = new THREE.Mesh(plane(), surface(flow)); r.name = 'river'; z.add(r); }, /river/, /needs the point data 'wet'/);
  await refuses((z) => { const g = plane(); g.setAttribute('wet', new THREE.InstancedBufferAttribute(new Float32Array(4), 1)); const r = new THREE.Mesh(g, surface(flow)); r.name = 'grass'; z.add(r); }, /grass/, /differs for each copy/);
});

test('shaders that break the rules are stopped by name', async () => {
  const make = (o: Partial<Parameters<typeof wgsl>[0]>) => () => { wgsl({ name: 'bad', code: body('bad'), ...o }); };
  await refuses(make({ code: body('other') }), /shader 'bad'/, /no fn surface_bad/);
  await refuses(make({ code: body('bad', 'discard;') }), /bad/, /uses discard/);
  await refuses(make({ code: body('bad', 'let d = dpdx(p.uv.x);') }), /bad/, /uses dpdx/);
  await refuses(make({ code: `${body('bad')} fn helper() {}` }), /bad/, /helper could clash/);
  await refuses(make({ code: body('bad', 'let x = $speed;') }), /bad/, /\$speed is neither/);
  await refuses(make({ maxOffset: 1 }), /bad/, /moves no points/);
  await refuses(make({ code: `const ws_matt_other = 31u; ${body('bad')}` }), /bad/, /names with ws_ belong to the engine/);
  await refuses(make({ code: body('bad', `let a = 1.0${' + 1.0'.repeat(1601)};`) }), /bad/, /steps, and the most is 1600/);
  await refuses(make({ textures: Array.from({ length: 17 }, (_, i) => `t${i}`) }), /bad/, /17 textures, and the most is 16/);
  await refuses(make({ params: Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`v${i}`, [0, 0, 0, 0]])) }), /bad/, /36 numbers/);
  const good = wgsl({ name: 'good', params: { scale: 1 }, code: body('good') });
  await refuses(() => surface(good, { scael: 2 }), /good/, /no setting called 'scael'/);
  await refuses((z) => { z.add(box('a', surface(good)), box('b', surface(wgsl({ name: 'good', code: body('good', 'let a = 1;') })))); }, /good/, /two different shaders/);
  // Words in comments are not code.
  assert.doesNotThrow(make({ code: `// never discard, dpdx()\n${body('bad')}` }));
});

test('a bare ShaderModule works with plain lists', async () => {
  const { module } = wgsl({ name: 'plain', params: { a: 1 }, code: body('plain', 'let a = $a;') });
  const open = await build((zone) => zone.add(box('b', surface(module, { params: [3, 4] }))));
  assert.deepEqual(open.pack.materials[0].surface!.params, [3, 4]);
});

test('unported three.js shaders stop the build, or go grey with --rough; swapMaterials can port them', async () => {
  const old = new THREE.ShaderMaterial({ name: 'lava' }), patched = new THREE.MeshStandardMaterial({ name: 'wavy' });
  patched.onBeforeCompile = () => {};
  await refuses((z) => { z.part('pit', (p) => { p.add(box('pool', old)); }); }, /pit\/pool: material 'lava'/, /ShaderMaterial/);
  await refuses((z) => z.add(box('flag', patched)), /flag: material 'wavy'/, /onBeforeCompile/);
  const rough = await build((z) => z.add(box('pool', old)), { rough: true });
  assert.match(rough.pack.losses[0], /pool: material 'lava' is drawn grey/);
  const lava = surface(wgsl({ name: 'lava', code: body('lava') })), ported = await build((z) => { z.add(box('pool', old), box('gone', patched)); z.swapMaterials((m) => (m === old ? lava : null)); });
  assert.equal(ported.pack.instances.length, 1); assert.equal(ported.pack.shaders[0].name, 'lava'); assert.deepEqual(ported.pack.losses, []);
});

test('a sky is a material with settings and textures, and what makes no sense for a sky is refused', async () => {
  const dome = wgsl({ name: 'dome', params: { cover: 0.5 }, textures: ['stars'], code: body('dome', 'let q = ws_tex(m, $stars, p.nrm.xz * $cover, vec2f(0.0), vec2f(0.0));') }), grey = { zenith: '#000000', horizon: '#111111', ground: '#222222' };
  const open = await build((zone) => { zone.add(box('b', new THREE.MeshStandardMaterial())); zone.sky({ ...grey, shader: surface(dome, { cover: 0.25, stars: paint(2, 2, () => [1, 2, 3]) }) }); });
  const row = open.pack.materials[open.pack.spaces[0].sky.material!];
  assert.deepEqual([row.surface!.params, row.surface!.textures, open.pack.shaders[row.surface!.shader].name], [[0.25], [0], 'dome']);
  await refuses((zone) => zone.sky({ ...grey, shader: surface(dome, { stars: paint(2, 2, () => [1, 2, 3]) }, { alpha: 'blend' }) }), /outside sky/, /alpha 'blend'/);
});

test('what is cut out can say what stands there until its shader is ready', async () => {
  const own = wgsl({ name: 'own', code: body('own') });
  const open = await build((zone) => zone.add(box('a', surface(own, {}, { alpha: 'mask', meanwhile: 'whole' })), box('b', surface(own, {}, { alpha: 'mask' }))));
  assert.deepEqual(open.pack.materials.map((m) => m.meanwhile ?? 'left out'), ['whole', 'left out']);
  assert.throws(() => surface(own, {}, { meanwhile: 'nothing' }), /nothing is cut out of it/);
});
test('a shader can say which of its extra numbers name a kind', () => {
  const own = { name: 'own', code: body('own'), extra: ['aCode', 'aTop'] };
  assert.deepEqual(wgsl({ ...own, kinds: ['aCode'] }).module.kinds, ['aCode']);
  assert.equal('kinds' in wgsl(own).module, false);
  assert.throws(() => wgsl({ ...own, kinds: ['aFoot'] }), /'aFoot' in kinds/);
});

test('a shader can say that it is never painted', async () => {
  const own = wgsl({ name: 'own', code: body('own') });
  const open = await build((zone) => zone.add(box('a', surface(own, {}, { painted: false })), box('b', surface(own, {}, {}))));
  assert.deepEqual(open.pack.materials.map((m) => m.painted ?? 'left out'), [false, 'left out']);
});

test('fog can be left off, on a shader and on an ordinary material', async () => {
  const own = wgsl({ name: 'own', code: body('own') });
  const open = await build((zone) => zone.add(box('a', surface(own, {}, { fog: false })), box('b', new THREE.MeshStandardMaterial({ fog: false })), box('c', new THREE.MeshStandardMaterial())));
  assert.deepEqual(open.pack.materials.map((m) => m.fog), [false, false, undefined]);
  assert.deepEqual(open.pack.losses, []);
});

test('the haze of a sky is counted by itself, and refused over 150 steps', () => {
  const sky = (n: number): string => `fn dusk_two(v: f32) -> f32 { return v * 2.0; }
fn surface_dusk(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface { return Surface(p.nrm, 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 1.0); }
fn haze_dusk(light: vec3f, p: PixelIn, m: MaterialRow, z: ZoneRow) -> vec3f { var x = dusk_two(p.dist); ${'x = x * 0.5; '.repeat(n)} return light * x; }`;
  const alone = wgsl({ name: 'dusk', code: sky(0).split('\n')[1]! }).module.nodes;
  assert.equal(wgsl({ name: 'dusk', code: sky(100) }).module.nodes, alone);
  assert.throws(() => wgsl({ name: 'dusk', code: sky(150) }), /its haze takes/);
});
test('a zone asks for more shader groups and steps by itself, with a reason', async () => {
  const long = wgsl({ name: 'long', code: `fn surface_long(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface { let a = 1.0${' + 1.0'.repeat(1300)}; return Surface(vec3f(a), 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 0.0); }` });
  const make = (zone: Zone): void => { zone.add(new THREE.Mesh(new THREE.BoxGeometry(), surface(long) as unknown as THREE.Material)); };
  await refuses(make, /shader 'long'/, /1\d\d\d steps, and the most is 1200/);
  assert.deepEqual((await build(make, {}, { steps: 1600, why: ' its ground ' })).pack.zone.budget, { groups: 8, steps: 1600, why: 'its ground' });
  assert.equal((await build(() => {})).pack.zone.budget, undefined);
  for (const budget of [{ groups: 13, why: 'x' }, { groups: 7, why: 'x' }, { steps: 1601, why: 'x' }, { steps: 1300.5, why: 'x' }, { groups: 10, why: ' ' }]) assert.throws(() => defineZone({ slug: 'test', budget }, () => {}), /its budget is/);
});

test('a zone says where its land is meant to be open at the line, with a reason', async () => {
  const river = { side: 'west', from: 20, to: 32, why: ' the river ' } as const;
  assert.deepEqual((await build(() => {}, {}, undefined, { open: [river] })).pack.zone.open, [{ ...river, why: 'the river' }]);
  for (const open of [undefined, []]) assert.equal((await build(() => {}, {}, undefined, { open })).pack.zone.open, undefined);
  for (const wrong of [{ why: ' ' }, { from: 32, to: 20 }, { to: 251 }, { from: -251 }]) assert.throws(() => defineZone({ slug: 'test', open: [{ ...river, ...wrong }] }, () => {}), /it is open at/);
});

test('a zone says what its cliffs wear beside the roads, once and with a rock', async () => {
  const wear = { rock: 'slate', colour: [0, 0, 0, 1] as [number, number, number, number], extra: { aTone: [0.5] }, flank: true as const, pillars: { wide: 2.5, colour: [.2, .1, .2] as [number, number, number], at: 'aRk', stone: 2 } };
  const open = await build((zone) => { zone.add(box('a', new THREE.MeshStandardMaterial())); zone.cliffs(wear); });
  assert.deepEqual(open.pack.zone.cliffs, wear);
  assert.equal((await build((zone) => zone.add(box('a', new THREE.MeshStandardMaterial())))).pack.zone.cliffs, undefined);
  await refuses((zone) => { zone.cliffs(wear); zone.cliffs(wear); }, /zone\.cliffs/, /twice/);
  await refuses((zone) => zone.cliffs({ tuft: 'grass' }), /zone\.cliffs/, /names no rock/);
  await refuses((zone) => zone.cliffs({ flank: true }), /zone\.cliffs/, /names no rock/);
});
