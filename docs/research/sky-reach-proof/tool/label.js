const roots = { G: window.__ph || window.__dbg?.game || window.__dw?.game || window.__game || window.__mg || window.G || window.game || MEDIA_ADAPTER.g };
const lab = X.lab = new Map(), seen = new Set(), q = [[MEDIA_ADAPTER.g, 'g', 0]]; let n = 0;
while (q.length && n < 400000) { const [o, p, d] = q.shift(); if (!o || typeof o !== 'object' || seen.has(o)) continue; seen.add(o); n++;
  if (o.isObject3D) { if (!lab.has(o)) lab.set(o, p); if (d > 0 && !o.isScene) continue; if (o.isScene) continue; }
  if (ArrayBuffer.isView(o) || o instanceof Node || o === window || o.isTexture || o.isBufferGeometry || o.isMaterial || o.isWebGLRenderer) continue; if (d >= 6) continue;
  if (o instanceof Map) { let i = 0; for (const [k, v] of o) { if (i++ > 300) break; q.push([v, p + '{' + String(typeof k === 'object' ? '' : k) + '}', d + 1]); } continue; }
  if (o instanceof Set) { let i = 0; for (const v of o) { if (i++ > 300) break; q.push([v, p + '{}', d + 1]); } continue; }
  let ks; try { ks = Object.keys(o); } catch { continue; } if (Array.isArray(o) && ks.length > 400) ks = ks.slice(0, 400);
  for (const k of ks) { let v; try { v = o[k]; } catch { continue; } if (v && typeof v === 'object') q.push([v, Array.isArray(o) ? p + '[]' : p + '.' + k, d + 1]); } }
return 'labelled ' + lab.size + ' of ' + n;
