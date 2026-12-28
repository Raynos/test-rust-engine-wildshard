#!/usr/bin/env python3
# without.py WORLD.json OUT.json ZONE [WEIGHTS.json]: every cell of ZONE becomes one of the other zones (never the city), all other cells stay as they are.
# Kept: nobody beside a copy of itself, corners included; at most eight kinds in any 3 x 3 that holds the city; no 3 x 3 block twice; the counts of the zones stay even.
import json, sys, collections, random
src, out, zone = sys.argv[1:4]; w = json.load(open(src)); h = w['half']; n = 2 * h + 1; names = [s[:-7] for s in w['shards']]
me, city = names.index(zone), names.index('nine-dragon-v2') if 'nine-dragon-v2' in names else -1
c = [x['shard'] for x in w['cells']]; old = c[:]; assert len(c) == n * n and not any('turn' in x for x in w['cells'])
heavy = json.load(open(sys.argv[4])) if len(sys.argv) > 4 else {}    # {"a+b+c+d": true}: corners of four that don't fit
AROUND = [(a, b) for a in (-1, 0, 1) for b in (-1, 0, 1) if a or b]
at = lambda x, z: c[z * n + x] if 0 <= x < n and 0 <= z < n else -1
count = collections.Counter(c); rnd = random.Random(531)
def kinds9(x, z): return {at(x + a, z + b) for a in (-1, 0, 1) for b in (-1, 0, 1)} - {-1}
def corners(x, z):
    for a in (x - 1, x):
        for b in (z - 1, z):
            yield '+'.join(sorted({names[k] for k in (at(a, b), at(a + 1, b), at(a, b + 1), at(a + 1, b + 1)) if k >= 0}))
cells = [i for i, k in enumerate(c) if k == me]; free = {i: [k for k in range(len(names)) if k not in (me, city) and k not in {at(i % n + a, i // n + b) for a, b in AROUND}] for i in cells}
def fits(i, k):
    x, z = i % n, i // n; was = c[i]; c[i] = k
    ok = all(len(kinds9(x + a, z + b)) <= 8 for a in (-1, 0, 1) for b in (-1, 0, 1) if city >= 0 and 0 <= x + a < n and 0 <= z + b < n and city in kinds9(x + a, z + b)) and not any(heavy.get(q) for q in corners(x, z))
    c[i] = was; return ok
def put(i, k): count[c[i]] -= 1; c[i] = k; count[k] += 1
def choose(i, avoid=None):
    good = [k for k in free[i] if k != avoid and fits(i, k)]
    if not good: return False
    low = min(count[k] for k in good); put(i, rnd.choice([k for k in good if count[k] <= low + 1])); return True
near = {i: [j for j in cells if j != i and abs(j % n - i % n) <= 2 and abs(j // n - i // n) <= 2] for i in cells}
stuck = [i for i in sorted(cells, key=lambda i: (len(free[i]), max(abs(i % n - h), abs(i // n - h)))) if not choose(i)]
def blocks():
    s = collections.defaultdict(list)
    for z in range(n - 2):
        for x in range(n - 2): s[tuple(c[(z + b) * n + x + a] for b in range(3) for a in range(3))].append((x, z))
    return [v for v in s.values() if len(v) > 1]
# A cell without a fit: its nearest replaced cells are drawn again, in another order, until all of them fit.
for _ in range(20000):
    if not stuck: break
    i = stuck.pop(rnd.randrange(len(stuck))); group = [i] + near[i]; rnd.shuffle(group)
    for j in group: put(j, me)
    stuck = [j for j in stuck if j not in group]
    for j in group:
        good = [k for k in free[j] if fits(j, k)]
        if good: put(j, rnd.choice(good))
        else: stuck.append(j)
# A block that comes twice: one of its replaced cells becomes something else.
for _ in range(200):
    twice = blocks()
    if not twice or stuck: break
    for places in twice:
        for x, z in places:
            if any(choose(j, c[j]) for j in ((z + b) * n + x + a for b in range(3) for a in range(3)) if j in free): break
stuck = [(i % n - h, i // n - h, [names[k] for k in free[i]]) for i in stuck]
def repeats(c):
    s = collections.Counter(tuple(c[(z + b) * n + x + a] for b in range(3) for a in range(3)) for z in range(n - 2) for x in range(n - 2)); return sum(v - 1 for v in s.values())
same = sum(at(i % n + a, i // n + b) == c[i] for i in range(n * n) for a, b in AROUND) // 2
print('freedom of the cells:', dict(sorted(collections.Counter(len(v) for v in free.values()).items())), '| stuck:', stuck[:12], len(stuck))
print('alike neighbours', same, '| 3 x 3 blocks twice: before', repeats(old), 'after', repeats(c), '| other cells moved:', sum(a != b and a != me for a, b in zip(old, c)), '| most kinds in a 3 x 3 with the city:', max(len(kinds9(x, z)) for x in range(n) for z in range(n) if city in kinds9(x, z)))
print('zones:', {names[k]: count[k] for k in range(len(names))})
print('near the start:'); [print('  ', ' '.join(('*' if old[(z + h) * n + x + h] == me else '') .rjust(1) + names[c[(z + h) * n + x + h]].ljust(14) for x in range(-3, 4))) for z in range(-3, 4)]
if stuck: sys.exit(1)
gone = me; w['shards'].pop(gone); w['cells'] = [{'shard': k - (k > gone)} for k in c]
rows = [', '.join(json.dumps(x, separators=(',', ':')) for x in w['cells'][z * n:(z + 1) * n]) for z in range(n)]
open(out, 'w').write('{\n  "seed": %d,\n  "half": %d,\n  "shards": %s,\n  "cells": [\n    %s\n  ]\n}\n' % (w['seed'], h, json.dumps(w['shards'], separators=(',', ':')), ',\n    '.join(rows)))
