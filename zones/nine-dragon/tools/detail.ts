// How much painted detail a pack has to keep from afar: node tools/detail.ts [pack slug]. See viewer/detail.js.
import { Chrome } from '../../../tools/flight/src/chrome.ts';
import { serve } from './serve.ts';
const [pack = 'nine-dragon'] = process.argv.slice(2), { port, close } = await serve(), chrome = await Chrome.start({ headed: false, width: 400, height: 300, flags: ['--enable-unsafe-webgpu'] });
interface Line { material: string; shader: string; m2: number; alpha: string; drawn: number; counts: number; differs: Record<string, Record<'author' | 'cook', Record<string, number>>> }
try {
  await chrome.goto(`http://127.0.0.1:${port}/viewer/detail.html?pack=${pack}`);
  if (!await chrome.waitFor('!!window.__ready || !!window.__error', 240_000)) throw new Error(JSON.stringify(chrome.console.slice(0, 5)));
  const error = await chrome.evaluate<string>('window.__error ?? ""'); if (error) throw new Error(error);
  const lines = JSON.parse(await chrome.evaluate<string>('JSON.stringify(window.__result)')) as Line[], pc = (v: number): string => `${(v * 100).toFixed(0)}%`.padStart(5), by = new Map<string, Line[]>();
  for (const l of lines) by.set(l.shader, [...(by.get(l.shader) ?? []), l]);
  for (const who of ['author', 'cook'] as const) {
    console.log(`\n${who === 'author' ? "One colour a point, the zone's own triangles" : 'One colour a point, every edge over 3 m halved (the best the cook can do)'}\nshare of area more than 10, 25 and 50 of 255 off, seen from 240 | 500 | 1,000 m`);
    for (const [name, list] of [...by, ['all', lines] as const]) { const m2 = list.reduce((s, l) => s + l.m2 * l.counts, 0), full = list.reduce((s, l) => s + l.m2, 0); console.log(name.padEnd(15), `${(m2 / 1000).toFixed(0)}k m2`.padStart(10), list.every((l) => l.alpha === 'opaque') ? ' '.repeat(16) : `${pc(list.reduce((s, l) => s + l.m2 * l.drawn, 0) / full)} drawn     `, Object.keys(lines[0].differs).map((far) => ['10', '25', '50'].map((t) => pc(list.reduce((s, l) => s + l.differs[far][who][t] * l.m2 * l.counts, 0) / m2)).join('')).join('  |')); }
  }
} finally { await chrome.close(); close(); }
