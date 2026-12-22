const g = MEDIA_ADAPTER.g, E = g.engine, scene = E.scene, r = E.renderer, gl = r.getContext(), M = MEDIA, H = __media, log = [];
const post = (n, b) => fetch('/__mmo/put?path=sky/' + n, { method: 'POST', body: b });
if (!TRAILER.booted) await TRAILER.boot({ name: 'x' });
if (MEDIA_ADAPTER.clean) MEDIA_ADAPTER.clean(true);
if (MEDIA_ADAPTER.clear) MEDIA_ADAPTER.clear();
H.real = 3; H.fast = true; await M.frames(120); H.freeze();
const t0 = Date.now(), wall0 = Number(await (await fetch('/__mmo/time')).text());

// ---- which objects are the world
const lab = X.lab, bad = /npcs|enem|mobs|player|\.fx|orbView|happen|lantern|targets|winds|viewmodel|camera|arsenal|rider|foe/i, badName = /^(Fenn|Pip|Marigold|Windfall • haul)/;
const skip = {}, list = [], hidden = [];
const note = (k, q) => { const s = skip[k] || (skip[k] = { meshes: 0, tris: 0 }); const n = (q.geometry?.index?.count ?? q.geometry?.attributes?.position?.count ?? 0) / 3; s.meshes++; s.tris += Math.round(n * (q.isInstancedMesh ? q.count : q.geometry?.isInstancedBufferGeometry ? q.geometry.instanceCount : 1)); };
const walk = (o, drop) => {
  const L = lab.get(o) || '';
  if (!drop && (bad.test(L) || badName.test(o.name))) { drop = true; hidden.push(o); }
  if (o.isMesh || o.isPoints || o.isLine) {
    const m = o.material, src = m.fragmentShader || '';
    if (drop) note('actors, effects, pickups', o);
    else if (o.isSkinnedMesh) { note('skinned', o); hidden.push(o); }
    else if (L.includes('sky')) note('sky', o);
    else if (o.name === 'Broken light') note('shadow-only copies of the leaves', o);
    else if (/uShoot/.test(src)) list.push([o, 'leaf']);
    else if (o.geometry.isInstancedBufferGeometry) note('grass (instanced)', o);
    else if (o.isInstancedMesh) note('other instanced', o);
    else if (m.transparent || m.blending !== 1 || m.depthWrite === false || !m.isShaderMaterial || !o.isMesh || !/void main/.test(src) || !/uShadowMap|getShadow/.test(src)) note('see-through or special (winds, water, halos, storm wall)', o);
    else list.push([o, 'solid']);
  }
  for (const c of o.children) walk(c, drop);
};
scene.updateMatrixWorld(true); walk(scene, false);

// ---- everything at its finest detail, and all of it casting shade
const views = g.world.onView, eye = new E.camera.position.constructor();
for (const i of g.world.islands) i.detail(0);
const near = new Map();
for (const [o] of list) {
  const G = o.geometry; if (!G.index) { near.set(o, null); continue; }
  if (!G.boundingSphere) G.computeBoundingSphere();
  eye.copy(G.boundingSphere.center).applyMatrix4(o.matrixWorld); for (const v of views) v(eye);
  const d = G.drawRange; near.set(o, [d.start, Math.min(G.index.count - d.start, isFinite(d.count) ? d.count : 1e12)]);
}
const garden = list.find(([o]) => /hanging gardens/.test(o.name))?.[0]; let gidx = null;
if (garden) {
  const seen = new Set(), out = [];
  for (let x = -250; x <= 250; x += 50) for (let z = -250; z <= 250; z += 50) for (let y = 40; y <= 480; y += 40) {
    eye.set(x, y, z); for (const v of views) v(eye);
    const a = garden.geometry.index.array, n = garden.geometry.drawRange.count;
    for (let i = 0; i < n; i += 3) { const k = a[i] * 4194304 + a[i + 1]; if (!seen.has(k)) { seen.add(k); out.push(a[i], a[i + 1], a[i + 2]); } }
  }
  gidx = Uint32Array.from(out);
}
for (const [o] of list) if (o !== garden && near.get(o)) o.geometry.setDrawRange(...near.get(o));
let forced = 0;
for (const [o] of list) for (let p = o; p; p = p.parent) if (!p.visible) { forced++; p.visible = true; }
scene.traverse((o) => { if (o.name === 'Broken light') o.visible = true; });
for (const o of hidden) o.visible = false;
log.push('hidden parts of the world switched on: ' + forced);

// ---- one sun shadow for the whole zone
E.quality.shadowRange = 330; E.eff.shadowSize = 8192; E.shadowRT.dispose(); E.buildShadow(); E.shadowFocus.set(0, 250, 0); E.updateShadowCamera();
scene.overrideMaterial = E.depthMat; r.setRenderTarget(E.shadowRT); r.clear(true, true, false); r.render(scene, E.shadowCam); scene.overrideMaterial = null;

// ---- the bake: each triangle drawn flat into its own 8 x 8 tile
const N = 2048, T = 8, W = N / T, per = W * W, RT = E.sceneRT.constructor;
const rt = new RT(N, N, { type: 1015, format: 1023, minFilter: 1003, magFilter: 1003, generateMipmaps: false, depthBuffer: false });
const S = new scene.constructor(), cam = E.camera.clone(); cam.position.set(0, 3000, 0); cam.updateMatrixWorld(true); cam.layers.enableAll();
const first0 = list[0][0], BA = first0.geometry.index.constructor, Mesh = Object.getPrototypeOf(first0).constructor, Geo = E.fsQuad.geometry.constructor.name && first0.geometry.constructor;
const px = new Float32Array(N * N * 4);
const U = list.find((l) => l[1] === 'solid')[0].material.uniforms, oldLamps = U.uLampCount?.value; if (U.uLampCount) U.uLampCount.value = 0;
const C0 = [], C1 = [], C2 = [];
for (let j = 0; j < T; j++) for (let i = 0; i + j < T - 1; i++) { if (i + j < 3) C0.push(j * N + i); if (i >= 4) C1.push(j * N + i); if (j >= 4) C2.push(j * N + i); }
const out = { solid: { p: [], c: [], i: [], n: 0 }, leaf: { p: [], c: [], i: [], u: [], n: 0 } };
const stats = { solid: { srcTris: 0, verts: 0, srcVerts: 0, meshes: 0 }, leaf: { srcTris: 0, verts: 0, srcVerts: 0, meshes: 0 }, noColour: 0 };
const RANGE = 4, enc = (v) => Math.max(0, Math.min(255, Math.round(Math.sqrt(Math.max(0, v) / RANGE) * 255)));
const mats = new Set(); let passes = 0; r.autoClear = false;
for (const [o, kind] of list) {
  const G = o.geometry, st = stats[kind], rg = near.get(o);
  let ix; if (o === garden) ix = gidx; else if (!G.index) ix = Uint32Array.from({ length: G.attributes.position.count }, (_, i) => i); else ix = G.index.array.subarray(rg[0], rg[0] + rg[1]);
  const nt = Math.floor(ix.length / 3), flip = o.matrixWorld.determinant() < 0; if (!nt) continue;
  st.srcTris += nt; st.meshes++; mats.add(o.material.uuid);
  const corner = new Uint8Array(nt * 9);
  for (let a = 0; a < nt; a += per) {
    const n = Math.min(per, nt - a), geo = new Geo();
    for (const k in G.attributes) {
      const s = G.attributes[k], sz = s.itemSize, A = new s.array.constructor(n * 3 * sz);
      for (let i = 0; i < n * 3; i++) { const v = ix[a * 3 + i] * sz; for (let q = 0; q < sz; q++) A[i * sz + q] = s.array[v + q]; }
      geo.setAttribute(k, new BA(A, sz, s.normalized));
    }
    const uv = new Float32Array(n * 6), d = T / N;
    for (let i = 0; i < n; i++) { const x = (i % W) * d, y = Math.floor(i / W) * d; uv.set(flip ? [x, y, x, y + d, x + d, y] : [x, y, x + d, y, x, y + d], i * 6); }
    geo.setAttribute('bkUV', new BA(uv, 2));
    const m = new Mesh(geo, o.material); m.frustumCulled = false; m.matrixAutoUpdate = false; m.matrix.copy(o.matrixWorld); S.add(m);
    r.setRenderTarget(rt); r.setClearColor(0x000000, 0); r.clear(true, true, false);
    BK.set(gl, 1); r.render(S, cam); BK.set(gl, 0);
    r.readRenderTargetPixels(rt, 0, 0, N, N, px); passes++; S.remove(m); geo.dispose();
    const cs = flip ? [C0, C2, C1] : [C0, C1, C2];
    for (let i = 0; i < n; i++) {
      const base = Math.floor(i / W) * T * N + (i % W) * T;
      for (let q = 0; q < 3; q++) {
        let R = 0, Q = 0, B = 0, w = 0;
        for (const f of cs[q]) { const k = (base + f) * 4; if (px[k + 3] > 0 && px[k] === px[k]) { R += px[k]; Q += px[k + 1]; B += px[k + 2]; w++; } }
        if (!w) stats.noColour++; else { R /= w; Q /= w; B /= w; }
        const k = ((a + i) * 3 + q) * 3; corner[k] = enc(R); corner[k + 1] = enc(Q); corner[k + 2] = enc(B);
      }
    }
  }
  // corners of one vertex whose colours are close share it; others split
  const pos = G.attributes.position, uvA = G.attributes.uv, D = out[kind], head = new Int32Array(pos.count).fill(-1), next = [], vs = [], col = [], cnt = [], idx = new Uint32Array(nt * 3), e = o.matrixWorld.elements;
  for (let i = 0; i < nt * 3; i++) {
    const v = ix[i], R = corner[i * 3], Q = corner[i * 3 + 1], B = corner[i * 3 + 2]; let c = head[v];
    while (c >= 0) { const w = cnt[c]; if (Math.abs(col[c * 3] / w - R) < 14 && Math.abs(col[c * 3 + 1] / w - Q) < 14 && Math.abs(col[c * 3 + 2] / w - B) < 14) break; c = next[c]; }
    if (c < 0) { c = vs.length; vs.push(v); next.push(head[v]); head[v] = c; col.push(0, 0, 0); cnt.push(0); }
    col[c * 3] += R; col[c * 3 + 1] += Q; col[c * 3 + 2] += B; cnt[c]++; idx[i] = c + D.n;
  }
  if (flip) for (let i = 0; i < nt; i++) { const t = idx[i * 3 + 1]; idx[i * 3 + 1] = idx[i * 3 + 2]; idx[i * 3 + 2] = t; }
  const PO = new Float32Array(vs.length * 3), CO = new Uint8Array(vs.length * 4), UV = kind === 'leaf' ? new Float32Array(vs.length * 2) : null;
  for (let c = 0; c < vs.length; c++) {
    const x = pos.getX(vs[c]), y = pos.getY(vs[c]), z = pos.getZ(vs[c]);
    PO[c * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; PO[c * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; PO[c * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    for (let q = 0; q < 3; q++) CO[c * 4 + q] = Math.round(col[c * 3 + q] / cnt[c]); CO[c * 4 + 3] = 255;
    if (UV) { UV[c * 2] = uvA.getX(vs[c]); UV[c * 2 + 1] = uvA.getY(vs[c]); }
  }
  D.p.push(PO); D.c.push(CO); D.i.push(idx); if (UV) D.u.push(UV); D.n += vs.length; st.verts += vs.length; let used = 0; for (let v = 0; v < head.length; v++) if (head[v] >= 0) used++; st.srcVerts += used;
}
r.setRenderTarget(null); if (U.uLampCount) U.uLampCount.value = oldLamps;
for (const k of ['solid', 'leaf']) { await post(k + '.pos', new Blob(out[k].p)); await post(k + '.col', new Blob(out[k].c)); await post(k + '.idx', new Blob(out[k].i)); if (k === 'leaf') await post(k + '.uv', new Blob(out[k].u)); }

// ---- the leaf picture, read back from the card
{
  const t = list.find((l) => l[1] === 'leaf')[0].material.uniforms.uShoot.value, w = t.image?.width || 0, h = t.image?.height || 0, fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, r.properties.get(t).__webglTexture, 0);
  const b = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, b); gl.bindFramebuffer(gl.FRAMEBUFFER, null); r.state.reset();
  await post('leaf.tex', b); stats.leafTex = [w, h];
}
// ---- grass as a list of tufts
{
  let n = 0; const parts = [];
  scene.traverse((o) => { const q = o.geometry; if (q?.isInstancedBufferGeometry && q.attributes.aPos && q.attributes.aInfo) { const c = q.userData.tufts ?? q.instanceCount; n += c; parts.push(q.attributes.aPos.array.slice(0, c * q.attributes.aPos.itemSize), q.attributes.aInfo.array.slice(0, c * q.attributes.aInfo.itemSize)); } });
  await post('grass.bin', new Blob(parts)); stats.grassTufts = n;
}
const val = (k) => { const v = U[k]?.value; return v?.toArray ? v.toArray() : v; };
stats.fog = Object.fromEntries(['uSunDir', 'uSunColor', 'uFogSun', 'uFogAway', 'uFogLow', 'uFogParams', 'uTide', 'uPaint'].map((k) => [k, val(k)]));
stats.post = Object.fromEntries(Object.entries(E.post).filter(([, v]) => typeof v === 'number'));
stats.skip = skip; stats.passes = passes; stats.lamps = g.zone.lamps?.all?.length; stats.materials = mats.size; stats.patched = BK.patched; stats.log = log;
stats.seconds = (Number(await (await fetch('/__mmo/time')).text()) - wall0) / 1000;
await post('stats.json', JSON.stringify(stats, null, 1)); return JSON.stringify(stats, null, 1);
