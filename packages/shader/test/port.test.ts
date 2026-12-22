import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sunVisibility, time } from '../src/index.ts';
import { groupWgsl } from '../src/check/engine.ts';
import { naga } from '../src/check/naga.ts';
import { fromGlsl, fromPatch, glslFn, glslToWgsl } from '../src/port/index.ts';

const HEAD = 'uniform mat4 modelMatrix, viewMatrix, projectionMatrix, modelViewMatrix; attribute vec3 position; attribute vec3 normal; attribute vec2 uv; varying vec3 vP; varying vec2 vUv;\n';
const VERT = `${HEAD}void main() { vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; vUv = uv; gl_Position = projectionMatrix * viewMatrix * w; }`;
const ok = (r: ReturnType<typeof fromGlsl>) => { assert.deepEqual(r.todo, []); assert.equal(naga(groupWgsl([r.shader!])), undefined); return r.shader!; };

test('a plain program moves nothing and reads the engine\'s inputs', () => {
  const s = ok(fromGlsl('a', VERT, `${HEAD}uniform float uTime; void main() { gl_FragColor = vec4(vP * sin(uTime), 1.0); }`, { uniforms: { uTime: time } }));
  assert.equal(s.module.maxOffset, 0); assert.match(s.module.wgsl, /p\.pos/); assert.match(s.module.wgsl, /p\.time/); assert.equal(s.params.length, 0);
});
test('vertex movement comes out as an offset, and the pixel does not move twice', () => {
  const s = ok(fromGlsl('a', `${HEAD}uniform float uTime; void main() { vec4 w = modelMatrix * vec4(position, 1.0); w.y += sin(uTime) * 0.5; vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`, `${HEAD}void main() { gl_FragColor = vec4(vP, 1.0); }`, { uniforms: { uTime: time } }));
  assert.equal(s.info.offset, 'proved'); assert.ok(s.module.maxOffset <= 0.501); assert.doesNotMatch(s.module.wgsl.split('fn surface_')[1], /sin/);
});
test('what a person must finish is listed with its line, and no shader is handed out', () => {
  const r = fromGlsl('a', VERT, `${HEAD}uniform sampler3D fogMap;\nvoid main() {\n  vec4 d = texture(fogMap, vP);\n  gl_FragColor = d;\n}`);
  assert.equal(r.shader, undefined); assert.equal(r.todo.length, 1); assert.equal(r.todo[0].line, 4); assert.match(r.todo[0].what, /fogMap/);
});
test('gl_FragCoord is the engine\'s pixel', () => {
  const f = `${HEAD}void main() { if (fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) < 0.5) discard; gl_FragColor = vec4(vP, 1.0); }`;
  const r = fromGlsl('a', VERT, f); assert.deepEqual(r.todo, []); assert.match(r.shader!.module.wgsl, /p\.px/);
});
test('a branch switched off by a constant leaves nothing behind', () => {
  const f = `${HEAD}uniform float uGhost; void main() { if (uGhost > 0.0 && fract(gl_FragCoord.x) < uGhost) discard; gl_FragColor = vec4(vP, 1.0); }`;
  assert.equal(ok(fromGlsl('a', VERT, f, { uniforms: { uGhost: 0 } })).look.alpha, 'opaque');
});
test('discard becomes a mask, functions can be replaced', () => {
  const s = ok(fromGlsl('a', VERT, `${HEAD}float getShadow(vec3 p) { return 1.0; } void main() { if (vUv.x > 0.5) discard; gl_FragColor = vec4(vec3(getShadow(vP)), 1.0); }`, { replace: { getShadow: () => sunVisibility } }));
  assert.equal(s.look.alpha, 'mask'); assert.match(s.module.wgsl, /p\.sun/);
});
test('the author\'s own matrices mix with three\'s', () => {
  const turn = 'mat3 turn = mat3(0.0, 1.0, 0.0, -1.0, 0.0, 0.0, 0.0, 0.0, 1.0);', at = 'gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);';
  ok(fromGlsl('a', `${HEAD}varying vec3 vN; void main() { ${turn} vN = mat3(modelMatrix) * turn * normal; ${at} }`, 'varying vec3 vN; void main() { gl_FragColor = vec4(vN, 1.0); }'));
});
test('single functions become nodes or WGSL text', () => {
  const code = 'float ring(vec2 p, float r) { float d = length(p); return smoothstep(r, r + 0.1, d); }';
  assert.equal(glslFn(code).fn.name, 'ring');
  assert.match(glslToWgsl(code, { prefix: 'a_' }), /^fn a_ring\(a0: vec2f, a1: f32\) -> f32/);
  assert.throws(() => glslToWgsl('uniform float t; float a(float x) { return x * t; }'), /line 1.*uniform/);
});
test('an onBeforeCompile patch keeps the engine\'s light', () => {
  const r = fromPatch('a', (s) => {
    s.uniforms.uTime = { value: 0 };
    s.vertexShader = 'uniform float uTime;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.x += sin(uTime) * 0.1;');
    s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 0.5 + 0.5 * vUv.x;');
  }, { uniforms: { uTime: time }, material: { color: [0.8, 0.4, 0.2], roughness: 0.6 } });
  const s = ok(r); assert.equal(s.info.offset, 'proved'); assert.match(s.module.wgsl, /0\.6, .*0\.0\);\n}/);
});
