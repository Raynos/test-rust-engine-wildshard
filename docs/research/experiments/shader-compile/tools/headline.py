import json
P = '/private/tmp/claude-501/s/418837297372/scratchpad/custom-shaders/out/results.jsonl'
g = lambda r, k, p: (r.get(k) or {}).get(p)
for l in open(P):
    r = json.loads(l)
    q = r.get('q') or {}
    if not r.get('svc') or not q.get('n'):
        continue
    d = r.get('during') or {}
    print(r['label'], 'load', r['load'], 'KB', r.get('avgKB'), 'out', q.get('out'), 'rate', r.get('perSec'), 'wall', r.get('wall'),
          '| svc', [g(r, 'svc', p) for p in ('p50', 'p95', 'max')], 'qdmax', g(r, 'qd', 'max'),
          '| start', g(r, 'start', 'p50'), g(r, 'start', 'p99'), 'fin99', g(r, 'fin', 'p99'), 'warm99', g(r, 'warmCpu', 'p99'),
          '| first', [g(r, 'first', p) for p in ('p50', 'p95', 'max')],
          '| over', d.get('over12'), g(d, 'gap', 'n'), 'gapmax', g(d, 'gap', 'max'))
