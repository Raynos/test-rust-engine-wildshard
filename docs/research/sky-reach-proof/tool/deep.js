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
const T = {}, L = {}, uniq = new Set(), kinds = new Set(), mu = new Map(), copies = [0, 0], unread = [];
const add = (cls, p, t, n, key, inst, y, o) => {
  const a = (T[cls] ??= { meshes: 0, geoms: 0, uniqueTris: 0, tris: 0, instanced: 0, kinds: 0, inst: 0 }); a.meshes++; a.tris += t * n;
  if (!uniq.has(key)) { uniq.add(key); a.geoms++; a.uniqueTris += t; }
  if (inst) { a.instanced++; a.inst += n; if (!kinds.has(cls + key)) { kinds.add(cls + key); a.kinds++; } }
  if (cls === 'world' || cls === 'mover') { const l = (L[lay(p, y, o)] ??= [0, 0, 1e9, -1e9]); l[0]++; l[1] += t * n; l[2] = Math.min(l[2], y); l[3] = Math.max(l[3], y); for (const m of [o.material].flat()) if (m) mu.set(m.uuid, m); } };
const V = scene.position.constructor, b3 = new V(); scene.updateMatrixWorld(true);
scene.traverse((o) => { if (!o.isMesh || !o.geometry?.attributes) return;
  const g = o.geometry, p = path(o), all = g.index ? g.index.count : g.attributes.position?.count ?? 0, d = g.drawRange;
  if (o.userData.block !== undefined || farCopy.has(o) || /batch:shadow|:shadow$|Broken light/.test(p) || o.layers.mask === 0) { copies[0]++; copies[1] += Math.min(all, d.count) / 3 * (o.isInstancedMesh ? o.instanceMatrix.count : 1); return; }
  let s = d.start, c = Math.min(all - s, d.count); if (ZONE === 'cratefall' && /g\.chunks/.test(p)) { s = 0; c = all; }
  const R = o.userData.reach; if (R) c = R.bands.length ? R.bands.at(-1).end : R.base;
  const lod = ZONE === 'driftwood' && g.userData.lod; if (lod) { s = lod[0]; c = all - s; }
  let t = c / 3, n = 1, inst = !!o.isInstancedMesh;
  if (inst) n = ZONE === 'nalati' || ZONE === 'driftwood' ? o.instanceMatrix.count : (o.count || o.instanceMatrix.count);
  else if (g.isInstancedBufferGeometry) { n = isFinite(g.instanceCount) ? g.instanceCount : 1; inst = true; }
  if (o.isBatchedMesh) { t = 0; for (const i of o._instanceInfo) if (i.active !== false) t += (o._geometryInfo[i.geometryIndex]?.count ?? 0) / 3; }
  let y = o.matrixWorld.elements[13], x = o.matrixWorld.elements[12], z = o.matrixWorld.elements[14], known = false;
  if (o.isInstancedMesh && n) { const e = o.instanceMatrix.array; if (e?.length >= n * 16) { x = y = z = 0; const st = Math.max(1, Math.floor(n / 50)); let k = 0; for (let i = 0; i < n; i += st, k++) { x += e[i * 16 + 12]; y += e[i * 16 + 13]; z += e[i * 16 + 14]; } b3.set(x / k, y / k, z / k).applyMatrix4(o.matrixWorld); ({ x, y, z } = b3); known = true; } }
  else { let bb = g.boundingBox; if (!bb && g.attributes.position?.array?.length && !o.isBatchedMesh) { g.computeBoundingBox(); bb = g.boundingBox; } if (bb && isFinite(bb.min.x)) { bb.getCenter(b3).applyMatrix4(o.matrixWorld); ({ x, y, z } = b3); known = true; } }
  if (!known) unread.push(p);
  const outside = Math.max(Math.abs(x - O[0]), Math.abs(z - O[2])) > 256;
  const grass = ZONE !== 'driftwood' && /views\[\]\.grass|world\.grass|g\.grass|^grass|bushes/i.test(p);
  const listed = ZONE === 'pine-hollow' && /g\.world\.(forest|scatter)\.group/.test(p) && !/giant/.test(p);
  const cls = listed ? 'listed' : hit(DROP, p) || o.isSkinnedMesh ? 'dropped people beasts player' : hit(FX, p) ? 'dropped effects markers sky' : hit(BACK, p) || outside ? 'backdrop' : grass ? 'grass' : hit(MOVE, p) ? 'mover' : 'world';
  add(cls, p, t, n, g.uuid, inst, y, o); });
const ex = { unread: unread.length };
if (ZONE === 'pine-hollow') {
  const f = G.world.forest, k = f.kinds, cnt = new Array(k.length).fill(0); for (const t of f.all) cnt[t.sp * 2 + (t.variant % 2)]++;
  const tri = (g) => (g.index?.count ?? g.attributes.position.count) / 3; let l0 = 0, l1 = 0;
  k.forEach((q, i) => { const tr = (l) => q.lodMesh[l].reduce((a, m) => a + tri(m.geometry), 0); l0 += tr(0) * cnt[i]; l1 += tr(1) * cnt[i]; });
  ex.trees = { n: f.all.length, kinds: k.length, trisNear: Math.round(l0), trisMid: Math.round(l1), trisCards: f.all.length * 4 };
  let n = 0, t = 0; for (const q of G.world.scatter.kinds) { n += q.count; t += q.count * tri(q.mesh.geometry); } ex.scatter = { kinds: G.world.scatter.kinds.length, n, tris: Math.round(t) }; }
const by = {}; let sh = 0, ob = 0, nd = 0; for (const m of mu.values()) { by[m.type] = (by[m.type] || 0) + 1; if (/ShaderMaterial/.test(m.type)) sh++; if (Object.prototype.hasOwnProperty.call(m, 'onBeforeCompile') && String(m.onBeforeCompile).length > 30) ob++; if (m.isNodeMaterial) nd++; }
for (const a of Object.values(T)) for (const k in a) a[k] = Math.round(a[k]); for (const l of Object.values(L)) for (let i = 0; i < 4; i++) l[i] = Math.round(l[i]);
const res = { zone: ZONE, classes: T, copies: copies.map(Math.round), layers: L, worldMaterials: { n: mu.size, by, shader: sh, onBeforeCompile: ob, node: nd }, ex };
await fetch('/__mmo/put?path=deep-' + ZONE + '.json', { method: 'POST', body: JSON.stringify(res) });
return ZONE + '\n' + Object.entries(T).map(([k, v]) => '  ' + k + ' ' + JSON.stringify(v)).join('\n') + '\n  copies ' + res.copies + '\n  layers ' + JSON.stringify(L) + '\n  mats ' + JSON.stringify(res.worldMaterials) + '\n  ex ' + JSON.stringify(ex);
