// classify every material, force-compile, dump programs with their users
const prog = new Map(); // material uuid -> {classes, name, type}
const note = (m, cls, p) => { let r = prog.get(m.uuid); if (!r) prog.set(m.uuid, r = { m, cls: {}, eg: p }); r.cls[cls] = (r.cls[cls] || 0) + 1; };
const V2 = scene.position.constructor;
const scenes = [...new Set([scene, ...X.scenes])];
for (const sc of scenes) sc.traverse((o) => { if (!o.material) return; const p = path(o); let cls;
  if (sc !== scene) cls = 'otherscene'; else {
  o.updateWorldMatrix(true, false); const e = o.matrixWorld.elements, far = Math.max(Math.abs(e[12] - O[0]), Math.abs(e[14] - O[2])) > 400;
  const grass = ZONE !== 'driftwood' && /views\[\]\.grass|world\.grass|g\.grass|^grass|bushes/i.test(p);
  cls = hit(DROP, p) || o.isSkinnedMesh ? 'actor' : hit(FX, p) ? 'fx' : hit(BACK, p) || far ? 'backdrop' : grass ? 'grass' : hit(MOVE, p) ? 'mover' : 'world'; }
  for (const m of [o.material].flat()) if (m) note(m, cls, p); });
const F = (n) => new Promise((ok) => { let k = 0; const H = window.__media, prev = H.post; const t = setTimeout(ok, 20000); H.post = () => { prev?.(); if (++k >= n) { H.post = prev; clearTimeout(t); ok(); } }; });
const A = MMO_ZONES[ZONE];
let before = __SH.progs.length; const errs = [];
for (const [x, z] of [[0, 0], [-160, -160], [160, -160], [160, 160], [-160, 160]]) { try { (MEDIA_ADAPTER.place || A.place)?.call(MEDIA_ADAPTER, x + O[0], z + O[2], 0, null); } catch (e) { errs.push(String(e).slice(0, 80)); } await F(60); }
const afterTour = __SH.progs.length;
const live = new Set();
for (const r of X.renderers) { try { if (r.compile && r.isWebGLRenderer !== undefined || r.properties?.get) for (const [sc, cam] of X.seen || []) r.compile?.(sc, cam); } catch (e) { errs.push('compile ' + String(e).slice(0, 80)); } }
await F(5);
const mats = []; const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };
const list = __SH.progs.map((p, i) => ({ i, k: hash((p.v || '') + '|' + (p.f || '')), v: p.v, f: p.f, calls: p.calls, tris: Math.round(p.tris), dead: p.dead || 0, users: [] }));
const byRec = new Map(__SH.progs.map((p, i) => [p, i]));
for (const [id, r] of prog) { const m = r.m; let gi = -1; for (const R of X.renderers) { try { const q = R.properties?.get(m); const gp = q?.currentProgram?.program; if (gp?.__r) gi = byRec.get(gp.__r); } catch {} }
  const x = { name: m.name || '', type: m.type, ctor: m.constructor?.name, cls: r.cls, eg: r.eg, prog: gi, patched: Object.prototype.hasOwnProperty.call(m, 'onBeforeCompile') && String(m.onBeforeCompile).length > 30, shader: /ShaderMaterial/.test(m.type), node: !!m.isNodeMaterial, transparent: m.transparent, alphaTest: m.alphaTest, side: m.side, blending: m.blending, depthWrite: m.depthWrite, uniforms: m.uniforms ? Object.keys(m.uniforms).length : 0, defines: m.defines };
  mats.push(x); if (gi >= 0) list[gi].users.push(mats.length - 1); }
await fetch('/__mmo/put?path=cap-' + ZONE + '.json', { method: 'POST', body: JSON.stringify({ zone: ZONE, boot: before, afterTour, total: list.length, mats, progs: list, errs }) });
return ZONE + ' progs boot ' + before + ' tour ' + afterTour + ' total ' + list.length + ' unique ' + new Set(list.map((l) => l.k)).size + ' mats ' + mats.length + ' withprog ' + mats.filter((m) => m.prog >= 0).length + ' errs ' + JSON.stringify(errs.slice(0, 5));
