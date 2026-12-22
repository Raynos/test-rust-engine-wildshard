const AD = MEDIA_ADAPTER, H = __media;
if (!TRAILER.booted) await TRAILER.boot({ name: 'x' }); const hp = H.post; H.post = (f) => { X.tick(); if (hp && !hp.__x) hp(f); }; H.post.__x = 1; H.real = 3; H.fast = true;
const F = (n) => MEDIA.frames(n);
AD.clean && AD.clean(true); AD.god && AD.god(true); AD.clear && AD.clear(); if (AD.hour && AD.defaults?.hour !== undefined) await AD.hour(AD.defaults.hour); if (AD.weather && AD.defaults?.weather) await AD.weather(AD.defaults.weather);
await F(60);
// whole-world counts: every mesh put into one class, full draw ranges, distance copies left out
const O = MMO_ZONES[ZONE].origin ?? ORIGIN, scene = MMO_ZONES[ZONE].scene(), lab = X.lab, G = MEDIA_ADAPTER.g;
const path = (o) => { const p = []; for (let q = o; q && q !== scene; q = q.parent) p.unshift(q.name || lab.get(q) || q.type); return p.join('/'); };
const NONE = /^$/;
const DROP = {
  'pine-hollow': /^(g\.actors|life:|g\.avatar|g\.mount)/, cratefall: /^(g\.npcs|adventurers|g\.player|g\.systems\[\]\.(horse|list)|g\.combat)/,
  'signal-dunes': /^(g\.actors|g\.playerRig|singer|Migrating|g\.camels|Uzur|Captain|Courier|Travelers|Group\/Group)/, brasscap: /(rpg\.npcs|duels|rpg\.town|player|horse|mobs|SkinnedMesh|Group\/body)/,
  'sky-reach': /(npcs\.actors|^g\.player|^Brisa|^Fenn|^Pip|^Oda|^Aerie|swallow|signal crow|^Bartleby|SkinnedMesh|zone\.targets|Kestrel|Tidewing)/, driftwood: /^(g\.actors|g\.seaLife|g\.hero|g\.bossFx|Group\/Group)/,
  nalati: /(^g\.(rideViews|riders|people|cast|maresView|steed|player|herons|opening|endgame|combat|view\.)|SkinnedMesh)/, mossgate: /(g\.life|people\{|player|foes|stampede|garden|picks\[\]|chest_|legs\[\]|g\.view)/ }[ZONE];
const FX = {
  'pine-hollow': /^(g\.fx|life:finds|g\.world\.(atmos|sky|lamps)|hobby|Mesh)/, cratefall: /(\.fx|rain|sky\.|weather|cloud|glowMeshes|traffic|beam|grapple|beaconFx|Points|streaks|extras)/,
  'signal-dunes': /(g\.fx|Fire|chord|Stroke|Wake • |dust|^Sky|arcs|marrow|high ·|erg ·|glass ·|shard_|tablet|cache_|witness|ledger|survey|trace)/, brasscap: /(vfx|extras|pickups|lariat|combat|mission|feet)/,
  'sky-reach': /(g\.fx|winds|Wind|Hearth • living|Broken light|current|petal|pickup)/, driftwood: /(traversalFx|setpieceFx|worldFx|g\.vfx|gfx\.sky|gfx\.camera|actions|wake|rings)/,
  nalati: /(skyViews|puzzles|fx|world\.sky|map-pin|shots|climbing)/, mossgate: /(underfires|glowworms$|particles|^sky|ringNext|ringAfter|targets|puddles|marker|picks)/ }[ZONE];
const BACK = { cratefall: /^(beyond|far range|skyline)/, nalati: /backdrop/, mossgate: /far-country/, driftwood: /far-isle/ }[ZONE] ?? NONE;
const MOVE = { cratefall: /(movers|Transfer lift|hoist|wheel crane|trolley|In flight|cogs)/, 'signal-dunes': /(sleeperRig|Sounding|Wake shoulders|hoist|windlass|haulway)/, brasscap: /(g\.train|rides\.|handcar|carts|zipline)/, 'sky-reach': /(physics\.platforms|Kitewick|Windfall|Belfry)/, driftwood: /(boatView)/, mossgate: /(g\.rigs|trolley|lid|deck|millwheel)/ }[ZONE] ?? NONE;
const hit = (re, p) => re !== NONE && re.test(p);
const inside = new Set(ZONE === 'brasscap' ? G.terrain.chunks.filter((c) => c.interior).map((c) => c.mesh) : []);
const farCopy = new Set(); if (ZONE === 'mossgate') for (const c of G.world.flora.field.cells) if (c.far) farCopy.add(c.far);
if (ZONE === 'cratefall') for (const b of G.chunks.blocks) farCopy.add(b.whole.mesh);
if (ZONE === 'nalati') for (const s of G.world.flora.scatters) for (const c of s.chunks) if (c.hi.length) for (const m of c.lo) farCopy.add(m);
const lay = (p, y, o) => {
  if (ZONE === 'pine-hollow') return /^mines/.test(p) ? 'mines' : /inner|heart\.group/.test(p) ? 'inside great tree' : /^(canopy|heartwood:crown)/.test(p) ? 'canopy towns' : 'forest';
  if (ZONE === 'cratefall') return (p.replace(/blocks/g, '').match(/arena|vault|workings|locks/) ?? ['surface'])[0];
  if (ZONE === 'signal-dunes') return /Undercroft|Choir|Sounding|Chime|Cantor|casting|falling dust|exit_rope/.test(p) || y < -20 ? 'undercroft' : 'surface';
  if (ZONE === 'brasscap') return inside.has(o) ? 'rock interior' : y < 60 ? 'floor and mines y<60' : y < 180 ? 'walls 60-180' : y < 243 ? 'hanging houses 180-243' : 'mesa 243+';
  if (ZONE === 'sky-reach') return y < 200 ? 'underglow <200' : y < 300 ? 'road level 200-300' : y < 455 ? 'heights 300-455' : 'crown 455+';
  if (ZONE === 'driftwood') return /terrain-lower/.test(p) ? 'dry deep' : /terrain-roots/.test(p) ? 'undersides' : 'surface';
  if (ZONE === 'nalati') return /barrow/.test(p) ? 'barrow' : 'surface';
  return /^under/.test(p) ? 'underground' : /^hollow|^giant/.test(p) ? 'hollow and giant' : 'surface'; };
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
let before = __SH.progs.length; const errs = [];
for (const [x, z] of [[0, 0], [-160, -160], [160, -160], [160, 160], [-160, 160]]) { try { AD.place(x + O[0], z + O[2], 0, null); } catch (e) { errs.push(String(e).slice(0, 80)); } await F(50); }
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
