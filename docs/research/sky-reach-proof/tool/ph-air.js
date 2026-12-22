const M = MEDIA, A = MEDIA_ADAPTER, H = __media; if (!TRAILER.booted) await TRAILER.boot({ name: 'x' });
const hp = H.post; H.post = (f) => { X.tick(); if (hp && !hp.__x) hp(f); }; H.post.__x = 1; H.real = 3; H.fast = true;
A.clean && A.clean(true); A.god && A.god(true); const avg = () => { const l = X.calls.slice(-10), s = {}; for (const f of l) for (const k in f) s[k] = (s[k] || 0) + f[k] / l.length; for (const k in s) s[k] = Math.round(s[k]); return s; };
const out = {}; const sites = [[-76, 6.5], [-200, 40], [90, 120]];
for (const [x, z] of sites) { A.place(x, z, 0, null); await M.frames(60); A.clear && A.clear(); M.cam({ pos: () => [330, 280, 330], at: () => [0, 20, 0], fov: 60 }); await M.frames(150); const p = MMO_ZONES[ZONE].feet(); out[x + ',' + z] = { feet: [p.x, p.y, p.z].map(Math.round), f: avg(), cards: MEDIA_ADAPTER.g.world.forest.billboards.count, terrainVisible: MEDIA_ADAPTER.g.world.terrain.group.visible, forestVisible: MEDIA_ADAPTER.g.world.forest.group.visible }; if (out[x + ',' + z].f.tris > 200000 && out[x + ',' + z].terrainVisible) break; }
return out;
