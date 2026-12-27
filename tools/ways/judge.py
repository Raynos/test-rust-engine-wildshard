"""judge.py TOOL OLD NEW START DIR: tries again, with the real walker, whatever the flood of the new file lacks.

The flood goes half a metre at a time and misses by a hair now and then. So each place it lost, and each way that became
long, is walked 24 times in both files from starts up to a quarter metre aside. What walks in the old file and never in
the new one is listed as SHUT. Places the new file lets one into and not out of again are listed as TRAP, if running and
jumping to sixteen sides doesn't help either and it did in the old file. Ends with 1 if there is anything to look at,
and with 2 if a trap is new or holds more than before: that one is never only a matter of looks.

DIR/look.txt gets one line for each of those: x y z, how many places, and what. Look at them once, and give the list as
WAYS_KNOWN the next time: what is on it at the same place and isn't larger is only counted then.
"""
import collections, os, re, struct, subprocess, sys

TOOL, OLD, NEW, START, DIR = sys.argv[1:6]
THREADS = int(os.environ.get('WAYS_THREADS', '6'))
NO, WIDE, HALF = 0xffffffff, 1117, 558
mask = open(DIR + '/mask', 'rb').read()


class Graph:
    """Places of one flood (x, y, z, column, eight steps), and which are reached from outside the changed columns."""

    def __init__(self, path):
        b = open(path, 'rb').read()
        self.at = [struct.unpack_from('<3f2i8I', b, i * 52) for i in range(len(b) // 52)]
        self.rim = [mask[(r[3] + HALF) * WIDE + r[4] + HALF] == 2 for r in self.at]
        self.back = collections.defaultdict(list)
        for i, r in enumerate(self.at):
            for t in r[5:]:
                if t != NO:
                    self.back[t].append(i)
        self.into = self.flood(self.to)
        self.out = self.flood(lambda n: self.back[n])
        self.column = collections.defaultdict(list)
        for i, r in enumerate(self.at):
            if self.into[i]:
                self.column[r[3:5]].append(i)

    def to(self, n):
        return [t for t in self.at[n][5:] if t != NO]

    def flood(self, step):
        seen = list(self.rim)
        q = [i for i, s in enumerate(seen) if s]
        while q:
            for t in step(q.pop()):
                if not seen[t]:
                    seen[t] = True
                    q.append(t)
        return seen

    def near(self, cell, y, aside=0, keep=lambda i: True):
        return [i for a in range(-aside, aside + 1) for b in range(-aside, aside + 1)
                for i in self.column.get((cell[0] + a, cell[1] + b), []) if abs(self.at[i][1] - y) < .5 and keep(i)]

    def text(self, n):
        return '%.2f,%.2f,%.2f' % self.at[n][:3]

    def groups(self, which):
        seen, out = set(), []
        for i in which:
            if i in seen:
                continue
            g, q = [], [i]
            seen.add(i)
            while q:
                n = q.pop()
                g.append(n)
                for t in self.to(n) + self.back[n]:
                    if t in which and t not in seen:
                        seen.add(t)
                        q.append(t)
            out.append(g)
        return sorted(out, key=len, reverse=True)

    def middle(self, g):
        return '%.1f %.1f %.1f' % tuple(sum(self.at[n][a] for n in g) / len(g) for a in range(3))


def run(mode, rows, jump=False):
    """Each row in both files; gives {name: rest of the line} for old and new."""
    env = dict(os.environ)
    env.pop('JUMP', None)
    env.pop('BOXES', None)
    if jump:
        env['JUMP'] = '1'
    n = max(1, THREADS // 2)
    jobs = []
    for k in range(n):
        path = '%s/try-%s-%d.txt' % (DIR, mode, k)
        open(path, 'w').write('\n'.join(rows[k::n]) + '\n' if rows[k::n] else '')
        jobs += [(v, subprocess.Popen([TOOL, mode, f, path, START], stdout=subprocess.PIPE, text=True, env=env))
                 for v, f in enumerate((OLD, NEW))]
    out = [{}, {}]
    for v, p in jobs:
        for line in p.communicate()[0].splitlines():
            name, rest = line.split(' ', 1)
            out[v][name] = rest
        if p.returncode:
            sys.exit('the walks broke off: %s' % p.args)
    return out


def some(l, n):
    return l[::max(1, -(-len(l) // n))][:n]


a, b = Graph(DIR + '/old.bin'), Graph(DIR + '/new.bin')
print('reached on foot: %d places in the old file, %d in the new one; without a way out: %d and %d' % (
    sum(a.into), sum(b.into), sum(i and not o for i, o in zip(a.into, a.out)), sum(i and not o for i, o in zip(b.into, b.out))))

# Places that are gone.
lost = {i for i, r in enumerate(a.at) if a.into[i] and not b.near(r[3:5], r[1])}
every = a.groups(lost)
# One or two places are the edge of something; only what became a long way because of them is tried.
gone = [g for g in every if len(g) >= 3]
rows = []
for k, g in enumerate(gone):
    s = set(g)
    for j, (x, y) in enumerate(some([(x, y) for y in g for x in a.back[y] if x not in s], 6)):
        rows.append('g%d_%d %s %s' % (k, j, a.text(x), a.text(y)))
# Ways that became long.
long = {}
for l in open(DIR + '/compare.txt'):
    m = re.match(r'round +([\d.]+) m \(was ([\d.]+), now ([\d.]+)\) from (\S+) to (\S+);', l)
    if m and float(m[1]) > 4 and (m[4], m[5]) not in long:
        long[m[4], m[5]] = ('s%d' % len(long), m[2], m[3])
rows += ['%s %s %s' % (v[0], *k) for k, v in long.items()]
walk = run('again', rows)
pair = lambda s: [int(v) for v in s.split()]

shut, unsure, look = [], [], []
for k, g in enumerate(gone):
    best = [[0, 0], [0, 0]]
    for v in (0, 1):
        for n, r in walk[v].items():
            if n.split('_')[0] == 'g%d' % k:
                best[v] = [max(p) for p in zip(best[v], pair(r))]
    line = '%4d places at %s: up to %d of 24 got there in the old file, %d in the new one' % (len(g), a.middle(g), best[0][0], best[1][0])
    if best[0][0] >= 6 and best[1][0] * 4 < best[0][0]:
        shut.append(line)
        look.append((a.middle(g), len(g), 'SHUT ' + line))
    elif best[0][0] < 6:
        unsure.append(line)
print('%d groups of places gone, %d of them of 3 places or more, %d of those SHUT:' % (len(every), len(gone), len(shut)))
print('\n'.join('  SHUT ' + l for l in shut))
if unsure:
    print('hard to get to in the old file already (look yourself if one of them is a floor):')
    print('\n'.join('  ' + l for l in unsure))
ways = []
for (x, y), (n, was, now) in long.items():
    o, w = pair(walk[0][n]), pair(walk[1][n])
    for q, d in ((0, 'there'), (1, 'back')):
        if o[q] >= 6 and w[q] * 4 < o[q]:
            ways.append('  SHUT way %s: from %s to %s, %d of 24, now %d; round %s m, was %s' % (d, x, y, o[q], w[q], 'none' if now == '999.0' else now, was))
            look.append((x.replace(',', ' '), 1, ways[-1].strip()))
print('%d ways more than 4 m longer, %d of them SHUT:' % (len(long), len(ways)))
print('\n'.join(ways))

# Places one gets into and not out of.
stuck = {i for i, r in enumerate(b.at)
         if b.into[i] and not b.out[i] and not a.near(r[3:5], r[1], 1, lambda n: not a.out[n])}
held = b.groups(stuck)
rows = ['t%d_%d %s' % (k, j, b.text(n)) for k, g in enumerate(held) for j, n in enumerate(some(g, 5))]
left = run('leave', rows)
traps, same = [], []
# How many places hold somebody within 4 m of one, in either file.
holding = [[r[:3] for i, r in enumerate(g.at) if g.into[i] and not g.out[i]] for g in (a, b)]
holds = lambda v, n: sum(sum((p - q) ** 2 for p, q in zip(at, b.at[n][:3])) < 16 for at in holding[v])
for k, g in enumerate(held):
    for j, n in enumerate(some(g, 5)):
        free = [sum(int(q) for q in re.findall(r'(?:walk|jump) (\d+)', left[v]['t%d_%d' % (k, j)])) for v in (0, 1)]
        if not free[1]:
            (traps if free[0] else same).append('%4d places round %s; within 4 m %d hold somebody, %d before' % (
                len(g), b.text(n), holds(1, n), holds(0, n)))
            if free[0]:
                look.append((b.text(n).replace(',', ' '), len(g), 'TRAP ' + traps[-1]))
print('%d new spots the flood finds no way out of, %d of them a TRAP:' % (len(held), len(traps)))
print('\n'.join('  TRAP ' + l for l in traps))
print('%d without a way out in either file: %s' % (len(same), '; '.join(same)))
small = [g for g in every if len(g) < 3]
note = 'NOT TRIED: %d single places or pairs (%d places) at the edge of something, only counted.' % (len(small), sum(map(len, small)))
if small:
    print(note)
    print('  the first of them: ' + '; '.join(a.text(g[0]) for g in small[:12]))
open(DIR + '/look.txt', 'w').write(''.join('%s %d %s\n' % l for l in look))
known = []
if os.environ.get('WAYS_KNOWN'):
    for l in open(os.environ['WAYS_KNOWN']):
        if l.strip() and l[0] != '#':
            w = l.split()
            known.append(([float(v) for v in w[:3]], int(w[3]), w[4]))


def is_known(l):
    at = [float(v) for v in l[0].split()]
    return any(k[2] == l[2].split()[0] and l[1] <= k[1] + 2 and sum((p - q) ** 2 for p, q in zip(at, k[0])) < 1.5 ** 2 for k in known)


new = [l for l in look if not is_known(l)]
if known:
    print('%d of the %d are known. NEW:' % (len(look) - len(new), len(look)))
    print('\n'.join('  %s: %s' % (l[0], l[2]) for l in new))
look = len(new)
grew = [l[2] for l in new if l[2].startswith('TRAP')]
print('TO LOOK AT: %d. A top one can no longer climb onto is fine; a floor, room, stair, ladder, bridge, gate or path is not, nor a trap.' % look
      if look else 'ALL WAYS OPEN' + (', but for %d known things' % (len(known)) if known else '') + (', of those tried. ' + note if small else ''))
if grew:
    print('STOP, traps grew:\n' + '\n'.join('  ' + l for l in grew))
sys.exit(2 if grew else 1 if look else 0)
