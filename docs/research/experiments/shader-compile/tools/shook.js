// capture every linked GLSL program and what it draws
(() => { const P = WebGL2RenderingContext.prototype, S = window.__SH = { progs: [], frame: 0 };
 const wrap = (n, f) => { const o = P[n]; P[n] = function (...a) { try { f(this, a); } catch (e) {} return o.apply(this, a); }; };
 wrap('shaderSource', (gl, [sh, src]) => { sh.__src = src; });
 wrap('attachShader', (gl, [p, sh]) => { const s = sh.__src || ''; const t = gl.getShaderParameter(sh, gl.SHADER_TYPE); (p.__s = p.__s || {})[t === gl.VERTEX_SHADER ? 'v' : 'f'] = s; });
 wrap('linkProgram', (gl, [p]) => { const r = { v: p.__s?.v, f: p.__s?.f, calls: 0, tris: 0, t: performance.now() }; p.__r = r; S.progs.push(r); });
 wrap('deleteProgram', (gl, [p]) => { if (p?.__r) p.__r.dead = 1; });
 let cur = null; wrap('useProgram', (gl, [p]) => { cur = p?.__r || null; });
 const add = (m, n, i) => { if (!cur) return; cur.calls++; cur.tris += m === 4 ? n / 3 * i : m === 5 ? (n - 2) * i : 0; };
 wrap('drawArrays', (gl, [m, , c]) => add(m, c, 1)); wrap('drawElements', (gl, [m, c]) => add(m, c, 1));
 wrap('drawArraysInstanced', (gl, [m, , c, i]) => add(m, c, i)); wrap('drawElementsInstanced', (gl, [m, c, , , i]) => add(m, c, i));
 const ge = P.getExtension; P.getExtension = function (n) { const e = ge.call(this, n); if (e && n === 'WEBGL_multi_draw' && !e.__y) { e.__y = 1; for (const k of ['multiDrawElementsWEBGL', 'multiDrawArraysWEBGL', 'multiDrawElementsInstancedWEBGL', 'multiDrawArraysInstancedWEBGL']) { const o = e[k]; if (o) e[k] = function (...a) { if (cur) cur.calls++; return o.apply(this, a); }; } } return e; };
})();
