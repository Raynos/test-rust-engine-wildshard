// Pair six native counter logs in A1 B1 B2 A2 A3 B3 order.
// Usage and scope are in counters.md. No benchmark is run by this reader.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export function read(text) {
  const rows = [];
  let end, empty;
  for (const line of text.split('\n')) {
    const [tag, ...v] = line.trim().split(/\s+/);
    if (tag === 'EMPTY') {
      if (empty || v.length !== 3 || !v.every(x => /^\d+$/.test(x)) || !Number(v[2])) throw Error('bad calibration');
      empty = [+v[0] / +v[2], +v[1] / +v[2]];
    }
    if (tag === 'COUNT') {
      if (end || v.length !== 9 || !Number.isFinite(+v[1]) ||
          !v.slice(2).every(x => /^\d+$/.test(x) && Number.isSafeInteger(+x))) throw Error('bad COUNT record');
      const [ride, t, ins, ns, cycles, ...work] = v;
      const last = rows.at(-1);
      if (last && (last.ride !== ride || last.t >= +t)) throw Error('expected one ordered flight per file');
      rows.push({ride, t: +t, ins: +ins, ns: +ns, cycles: +cycles, work: work.join(' ')});
    }
    if (tag === 'COUNTERS_END') {
      if (end || v.length !== 3 || +v[1] !== rows.length || v[0] !== rows[0]?.ride || v[2] !== '0')
        throw Error('wrong frame count or failed picture check');
      end = true;
    }
  }
  if (!end || !empty || !rows.length || !rows.some(x => x.ins) || !rows.some(x => x.ns))
    throw Error('incomplete flight or counters unavailable');
  return {rows, empty};
}

const mean = xs => xs.reduce((s, x) => s + x, 0) / xs.length;
const gain = (a, b) => (100 * (a - b) / a).toFixed(1) + '%';
const fixed = x => (x / 1e6).toFixed(3);

export function compare(runs, from = -Infinity, to = Infinity) {
  if (runs.length !== 6) throw Error('supply six logs in A1 B1 B2 A2 A3 B3 order');
  const ref = runs[0].rows;
  for (const {rows} of runs.slice(1)) {
    if (rows.length !== ref.length) throw Error('different flight lengths');
    rows.forEach((x, i) => {
      const a = ref[i];
      if (x.t !== a.t || x.ride !== a.ride || x.work !== a.work)
        throw Error('different time, scenario or work at frame ' + i);
    });
  }
  const data = runs.map(r => r.rows.filter(x => from <= x.t && x.t < to));
  if (!data[0].length) throw Error('empty interval');
  const stats = rows => {
    const ns = rows.map(x => x.ns).sort((a, b) => a - b);
    return [mean(rows.map(x => x.ins)), mean(ns), ns[Math.ceil(.99 * ns.length) - 1], ns.at(-1)];
  };
  const pairs = [[0, 1], [3, 2], [4, 5]];
  const out = [
    ref[0].ride + ', ' + data[0].length + ' frames per run. Empty bracket, instructions / user ns per call, in run order',
    runs.map(r => r.empty.map(Math.round).join('/')).join('  '),
    '', '| Pair | A M instructions | B M instructions | Saved | A user ms mean / p99 / max | B user ms mean / p99 / max | Mean saved |',
    '|---|---:|---:|---:|---:|---:|---:|',
  ];
  for (const [name, indices] of [['1', [pairs[0]]], ['2', [pairs[1]]], ['3', [pairs[2]]], ['Pooled', pairs]]) {
    const [a, b] = [0, 1].map(k => stats(indices.flatMap(p => data[p[k]])));
    const times = xs => xs.slice(1).map(fixed).join(' / ');
    out.push('| ' + [name, fixed(a[0]), fixed(b[0]), gain(a[0], b[0]), times(a), times(b), gain(a[1], b[1])].join(' | ') + ' |');
  }
  return out.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const paths = process.argv.slice(2);
  const range = paths[0] === '--range' ? paths.splice(0, 3).slice(1).map(Number) : [];
  if (new Set(paths).size !== 6 || paths.length !== 6)
    throw Error('usage: node pairs.mjs [--range from to] A1 B1 B2 A2 A3 B3');
  console.log(compare(paths.map(path => read(readFileSync(path, 'utf8'))), ...range));
}
