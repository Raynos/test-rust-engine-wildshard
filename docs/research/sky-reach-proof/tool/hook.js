// before the game: catch renderers/scenes, count GPU memory and per-frame draws. No shader changes.
(() => {
  if (window.X) return;
  const X = window.X = { renderers: [], scenes: [], errors: [], tex: new Map(), buf: new Map(), rb: new Map(), frame: null, last: null, calls: [] };
  addEventListener('error', (e) => X.errors.push(String(e.message)));
  const dev = new EventTarget();
  dev.addEventListener('observe', (e) => { const o = e.detail; if (o && o.isScene) X.scenes.push(o); else if (o && typeof o.render === 'function') { X.renderers.push(o);
    const render = o.render; o.render = function (s, c, ...r) { if (s && s.isScene) { X.lastCam = c; X.lastScene = s; X.seen = X.seen || new Map(); X.seen.set(s, c); } return render.call(this, s, c, ...r); }; } });
  window.__THREE_DEVTOOLS__ = dev;
  const P = WebGL2RenderingContext.prototype, G = P;
  const FMT = { 0x8058: 4, 0x8C43: 4, 0x8229: 1, 0x822B: 2, 0x881A: 8, 0x8814: 16, 0x822D: 2, 0x822F: 4, 0x822E: 4, 0x8230: 8, 0x8C3A: 4, 0x8C3D: 4, 0x81A5: 2, 0x81A6: 4, 0x8CAC: 4, 0x88F0: 4, 0x8CAD: 8, 0x8051: 3, 0x8C41: 3, 0x881B: 6, 0x8815: 12, 0x8059: 4, 0x8D70: 16, 0x8D76: 8, 0x8D7C: 4, 0x8236: 4, 0x8235: 4, 0x8231: 1, 0x8232: 1, 0x8233: 2, 0x8234: 2, 0x8D62: 2,0x8056:2,0x8057:2,
    0x93B0: 1, 0x93D0: 1, 0x9278: 1, 0x9279: 1, 0x9274: .5, 0x9275: .5, 0x8E8C: 1, 0x8E8D: 1, 0x83F3: 1, 0x83F0: .5, 0x8C4F: 1, 0x8C4C: .5, 0x93B4: 16/36, 0x93D4: 16/36 };
  const base = { 0x1908: 4, 0x1907: 3, 0x1903: 1, 0x8227: 2, 0x1909: 1 }, ty = { 0x1401: 1, 0x1406: 4, 0x140B: 2, 0x8D61: 2 };
  const bound = (gl, t) => { const cube = t >= 0x8515 && t <= 0x851A; const q = cube || t === 0x8513 ? 0x8514 : t === 0x0DE1 ? 0x8069 : t === 0x8C1A ? 0x8C1D : t === 0x806F ? 0x806A : 0x8069; return gl.getParameter(q); };
  const wrap = (n, f) => { const o = P[n]; P[n] = function (...a) { try { f(this, a); } catch (e) { X.errors.push(n + e); } return o.apply(this, a); }; };
  const mips = (w, h, l, d = 1) => { let s = 0; for (let i = 0; i < l; i++) s += Math.max(1, w >> i) * Math.max(1, h >> i) * d; return s; };
  wrap('texStorage2D', (gl, [t, l, f, w, h]) => { const x = bound(gl, t); X.tex.set(x, { w, h, d: 1, f, l, bytes: mips(w, h, l) * (FMT[f] ?? 4) * (t === 0x8513 ? 6 : 1), unk: !(f in FMT) }); });
  wrap('texStorage3D', (gl, [t, l, f, w, h, d]) => { X.tex.set(bound(gl, t), { w, h, d, f, l, bytes: mips(w, h, l, d) * (FMT[f] ?? 4), unk: !(f in FMT) }); });
  wrap('texImage2D', (gl, a) => { const [t, lv, f] = a; let w, h; if (a.length >= 8) { w = a[3]; h = a[4]; } else { const s = a[5]; w = s?.width; h = s?.height; } if (lv > 0) return; const x = bound(gl, t); const bp = FMT[f] ?? ((base[f] ?? 4) * (ty[a.length >= 8 ? a[7] : a[4]] ?? 1)); X.tex.set(x, { w, h, d: 1, f, l: 1, img: true, bytes: w * h * bp * (t >= 0x8515 && t <= 0x851A ? 6 : 1) }); });
  wrap('generateMipmap', (gl, [t]) => { const x = X.tex.get(bound(gl, t)); if (x && x.img && !x.mip) { x.mip = true; x.bytes *= 4 / 3; } });
  wrap('deleteTexture', (gl, [t]) => X.tex.delete(t));
  const BQ = { 0x8892: 0x8894, 0x8893: 0x8895, 0x8A11: 0x8A28, 0x88EC: 0x88EF, 0x88EB: 0x88ED, 0x8F37: 0x8F37, 0x8F36: 0x8F36, 0x8C8E: 0x8C8F };
  wrap('bufferData', (gl, [t, d, u]) => { X.buf.set(gl.getParameter(BQ[t] ?? 0x8894), { t, u, bytes: typeof d === 'number' ? d : (d?.byteLength ?? 0) }); });
  wrap('deleteBuffer', (gl, [b]) => X.buf.delete(b));
  let rbo = null; wrap('bindRenderbuffer', (gl, [, r]) => { rbo = r; });
  wrap('renderbufferStorageMultisample', (gl, [, s, f, w, h]) => X.rb.set(rbo, { w, h, s, bytes: w * h * (FMT[f] ?? 4) * Math.max(1, s) }));
  wrap('renderbufferStorage', (gl, [, f, w, h]) => X.rb.set(rbo, { w, h, s: 1, bytes: w * h * (FMT[f] ?? 4) }));
  wrap('deleteRenderbuffer', (gl, [r]) => X.rb.delete(r));
  // draws
  wrap('shaderSource', (gl, [sh, src]) => { if (/SHADER_TYPE Mesh(Depth|Distance)Material/.test(src)) sh.__sh = true; });
  wrap('attachShader', (gl, [p, sh]) => { if (sh.__sh) p.__sh = true; });
  let prog = null; wrap('useProgram', (gl, [p]) => { prog = p; });
  const zero = () => ({ calls: 0, tris: 0, shCalls: 0, shTris: 0, bufUp: 0 }); X.frame = zero();
  const add = (mode, n, inst) => { const f = X.frame, t = mode === 4 ? n / 3 * inst : mode === 5 ? (n - 2) * inst : 0; if (prog && prog.__sh) { f.shCalls++; f.shTris += t; } else { f.calls++; f.tris += t; } };
  wrap('drawArrays', (gl, [m, , c]) => add(m, c, 1)); wrap('drawElements', (gl, [m, c]) => add(m, c, 1));
  wrap('drawArraysInstanced', (gl, [m, , c, i]) => add(m, c, i)); wrap('drawElementsInstanced', (gl, [m, c, , , i]) => add(m, c, i));
  wrap('bufferSubData', (gl, a) => { const d = a[2]; X.frame.bufUp += a[4] ? a[4] * (d.BYTES_PER_ELEMENT || 1) : (d?.byteLength ?? 0); });
  const ge = P.getExtension; P.getExtension = function (n) { const e = ge.call(this, n); if (e && n === 'WEBGL_multi_draw' && !e.__x) { e.__x = 1;
    const a = e.multiDrawElementsWEBGL, b = e.multiDrawArraysWEBGL; e.multiDrawElementsWEBGL = function (m, c, co, t, o, oo, n) { let s = 0; for (let i = 0; i < n; i++) s += c[co + i]; add(m, s, 1); X.frame.multi = (X.frame.multi || 0) + n; return a.apply(this, arguments); };
    e.multiDrawArraysWEBGL = function (m, f, fo, c, co, n) { let s = 0; for (let i = 0; i < n; i++) s += c[co + i]; add(m, s, 1); X.frame.multi = (X.frame.multi || 0) + n; return b.apply(this, arguments); }; } return e; };
  X.tick = () => { X.last = X.frame; X.calls.push(X.frame); if (X.calls.length > 60) X.calls.shift(); X.frame = zero(); };
})();
