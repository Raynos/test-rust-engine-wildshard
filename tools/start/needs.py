"""What another rule for the first picture costs: python3 -I needs.py <dump folder> <results of start> [rule ...]
A rule is N:NEAR:FAR, so within N metres up to NEAR pixels may be wrong when one can fly, and beyond it up to FAR."""
import bisect, collections, math, os, sys
STEP = 7  # front::COARSE: these steps come with the opening.

def packs(folder):
    out = {}
    for f in os.listdir(folder):
        if not f.endswith('.packs'): continue
        rows = [l.split() for l in open(f'{folder}/{f}')]
        out[f[:-6]] = [(int(r[0]), int(r[1]), r[2], int(r[3]), int(r[4]), r[5] == '0') for r in rows]
    return out

def cut(rows, most):
    """The number of its piece for each pack, as `packs` in crates/client/src/pieces.rs, and the pieces."""
    of, pieces, last = [], [], None
    for at, n, sort, step, _, land in rows:
        key = (sort, step, land)
        if pieces and last == key and pieces[-1][0] + pieces[-1][1] == at and pieces[-1][1] + n <= most: pieces[-1][1] += n
        else: pieces.append([at, n])
        last = key; of.append(len(pieces) - 1)
    return of, pieces

class Start:
    def __init__(s, path):
        s.open, s.groups = {}, collections.defaultdict(list)
        for l in open(path):
            v = l.split()
            if v[0] == 'px': s.px = float(v[1]); s.beside = v[3].split(',') if len(v) > 3 else []
            elif v[0] == 'open': s.open[v[1]] = float(v[2])
            else: s.groups[v[0]].append((int(v[1]), float(v[2]), float(v[3]), float(v[4])))
    def wanted(s, kind, rule):
        n, near, far = rule
        return {g for g, err, seen, _ in s.groups[kind] if err * s.px / seen >= (near if seen < n else far)}

def cost(rows, cutting, wanted, gap):
    """Bytes and requests, if neighbours with at most `gap` bytes between them share a request."""
    of, pieces = cutting
    take = sorted({of[i] for i, (_, _, sort, step, g, _) in enumerate(rows) if g in wanted and sort in ('shape', 'near') and (step < STEP or sort == 'near')})
    got = asked = 0; end = None
    for p in take:
        at, n = pieces[p]
        if end is not None and at - end <= gap: got += at - end + n
        else: got += n; asked += 1
        end = at + n
    return got, asked, len(take)

if __name__ == '__main__':
    folder = sys.argv[1]; P = packs(folder); cuts = {(k, m): cut(P[k], m << 10) for k in P for m in (4, 16, 64)}
    rules = [tuple(float(x) for x in r.split(':')) for r in sys.argv[2:]] or [(0, 13.6, 13.6)]
    for f in sorted(os.listdir(folder)):
        if f.endswith('.packs'): continue
        s = Start(f'{folder}/{f}'); name = f.split('.')[0]
        for r in rules:
            line = f'{f:20} {r}'
            for m, gap in ((64, 0), (16, 0), (4, 0), (4, 8 << 10)):
                own = cost(P[name], cuts[name, m], s.wanted(name, r), gap)
                rest = [cost(P[k], cuts[k, m], s.wanted(k, r), gap) for k in s.open if k != name]
                line += f' | {m}/{gap >> 10}: {own[0]/1e6:5.1f} +{sum(x[0] for x in rest)/1e6:5.1f} ({own[1] + sum(x[1] for x in rest)})'
            print(line, f'open {s.open[name]/1e6:.1f}+{sum(v for k, v in s.open.items() if k != name)/1e6:.1f}')
