"""balls.py LARGE.wshard PACK.wspack WORDS.txt OUT.wshard [--joint] [--missing] [--most 150]: gives lists of copies a ball as wide as the room from which one sees their things. After the cook, before `renew`. The same for every zone.
A page asks for a list while the distance to the CUBE round its ball is under its metres x rows / 1964 x detail (box_dist, wanted): inside the cube it has the list at any detail. So the new ball is the smallest one that holds
the old one and whose cube holds the whole room, 3 m to spare. WORDS.txt lies beside the zone's source, a line each, # begins a remark:
  room NAME = x0,y0,z0,x1,y1,z1            a walkable box; from everywhere in it one sees the things
  NAME : THINGS [@ x0,y0,z0,x1,y1,z1]      THINGS is a pattern for names of meshes in the pack (the whole name); after @ only those whose middle lies in that box
  place NAME = x,y,z                       where the cost is counted
Refuses, and writes nothing: a pattern that finds nothing, a room nobody uses, a thing it can't find in the file (with --missing it names them and goes on), a thing or a list with two rooms (with --joint: the box round both), a ball wider than --most.
Writes OUT.wshard by listball.py, and OUT.wshard.balls.txt: each list, old and new ball, room, things, triangles, and at which places it is asked for now and wasn't before."""
import importlib.util, itertools, json, math, os, re, struct, subprocess, sys
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)) + '/'; SPARE = 3.0
def module(path):
    s = importlib.util.spec_from_file_location('m', path); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m
def words(path):
    rooms, lines, places = {}, [], {}
    for n, l in enumerate(open(path), 1):
        l = l.split('#')[0].strip()
        if not l: continue
        num = lambda t, k: [float(v) for v in t.split(',')] if len(t.split(',')) == k else sys.exit(f'line {n}: {k} numbers are expected in "{t.strip()}"')
        if m := re.fullmatch(r'(room|place)\s+(\S+)\s*=\s*(.+)', l):
            if m[1] == 'place': places[m[2]] = num(m[3], 3); continue
            b = num(m[3], 6); m[2] in rooms and sys.exit(f'line {n}: room {m[2]} is there twice'); rooms[m[2]] = [[min(b[k], b[k + 3]) for k in range(3)], [max(b[k], b[k + 3]) for k in range(3)]]; continue
        if not (m := re.fullmatch(r'(\S+)\s+:\s+(.+?)(?:\s+@\s+([-\d.,]+))?', l)): sys.exit(f'line {n}: not understood: {l}')
        if m[1] not in rooms: sys.exit(f'line {n}: no room {m[1]} above it')
        lines.append((n, m[1], re.compile(m[2]), num(m[3], 6) if m[3] else None))
    if lost := set(rooms) - {l[1] for l in lines}: sys.exit(f'rooms nobody uses: {sorted(lost)}')
    return rooms, lines, places
def things(path):   # name, middle, radius, end, triangles of every copy in the pack that ends
    b = open(path, 'rb'); h = b.read(16); n = struct.unpack_from('<I', h, 8)[0]; p = json.loads(b.read(n)); base = math.ceil((16 + n) / 16) * 16; boxes = {}
    def arr(r, t, k): b.seek(base + r['at']); return np.frombuffer(b.read(r['n'] * k * 4), t).reshape(-1, k)
    for g in p['instances']:
        if not g.get('gone') or g.get('mover') is not None: continue
        m = p['meshes'][g['mesh']]; P = arr(m['pos'], '<f4', 3).astype(float)
        if g['mesh'] not in boxes: lo, hi = P.min(0), P.max(0); c = (lo + hi) / 2; boxes[g['mesh']] = c, np.linalg.norm(P - c, axis=1).max()
        c, r = boxes[g['mesh']]
        for k, x in enumerate(arr(g['xf'], '<f4', 12)):
            x = x.reshape(3, 4).astype(float)
            if g['xf']['n'] == 1: Q = P @ x[:, :3].T + x[:, 3]; mid = (Q.min(0) + Q.max(0)) / 2; rad = np.linalg.norm(Q - mid, axis=1).max()
            else: mid = x[:, :3] @ c + x[:, 3]; rad = r * np.linalg.norm(x[:, :3], axis=0).max()
            yield m['name'], mid, float(rad), g['gone'], m['idx']['n'] // 3
def inside(ball, box, spare=0.): return all(ball[k] - ball[3] <= box[0][k] - spare and ball[k] + ball[3] >= box[1][k] + spare for k in range(3))
def widen(old, box):   # smallest radius over all middles; the sum is convex, so going down the steepest of 26 ways ends at the least
    f = lambda c: max(math.dist(c, old[:3]) + old[3], *(max(c[k] - box[0][k], box[1][k] - c[k]) + SPARE for k in range(3))); c = list(old[:3]); step = 64.; best = f(c)
    while step > .01:
        q = min(([c[k] + d[k] * step for k in range(3)] for d in itertools.product((-1, 0, 1), repeat=3)), key=f)
        if f(q) < best - 1e-9: c, best = q, f(q)
        else: step /= 2
    c = [round(v, 1) for v in c]; return [*c, math.ceil((f(c) + .02) * 10) / 10]
asks = lambda ball, m, p, k: math.sqrt(sum(max(0., abs(p[i] - ball[i]) - ball[3]) ** 2 for i in range(3))) < max(1e-9, m * k)
SIGHTS = (('smallest store at 0.1', .1 * 163.84 / 1964), ('smallest at 0.45', .45 * 163.84 / 1964), ('normal phone', 327.68 / 1964))
def main(a):
    joint = '--joint' in a; most = float(a[a.index('--most') + 1]) if '--most' in a else 150.; large, pack, said, out = [v for i, v in enumerate(a) if not v.startswith('--') and (not i or a[i - 1] != '--most')]
    if os.path.exists(out): sys.exit('OUT is there already')
    rooms, lines, places = words(said); T = list(things(pack)); M = module(HERE + 'lists.py'); L = M.read(large); rows = []; tris = [0] * len(L); ends = [g[0][4] * 1000.5 < 1e6 for g in L]
    for i, (g, runs, pos, sc, rot) in enumerate(L):
        for m, at, n, sp, fl, thin, gone in runs:
            tris[i] += n * M.MODELS[m][4]
            if gone > 0: rows += [(*M.ball(m, pos[k], sc[k], rot[k])[0], M.ball(m, pos[k], sc[k], rot[k])[1], gone, M.MODELS[m][4], i) for k in range(at, at + n)]
    R = np.array(rows); C = np.array([t[1] for t in T]); D = np.array([t[2:5] for t in T], float); pick = {}; bad = []
    for n, room, pat, where in lines:
        hit = [i for i, t in enumerate(T) if pat.fullmatch(t[0]) and (where is None or all(where[k] <= t[1][k] <= where[k + 3] for k in range(3)))]
        if not hit: bad.append(f'line {n}: no thing with an end is called {pat.pattern}{" in that box" if where else ""}')
        for i in hit:
            if room in pick.setdefault(i, [room]): continue
            if joint: pick[i].append(room)
            else: bad.append(f'line {n}: {T[i][0]} is in room {pick[i][0]} already')
    if bad: sys.exit('REFUSED\n  ' + '\n  '.join(bad))
    fits = lambda i: np.nonzero((np.linalg.norm(R[:, :3] - C[i], axis=1) < 1.5 + .35 * D[i, 0]) & (abs(R[:, 3] - D[i, 0]) < 1.5 + .15 * D[i, 0]) & (R[:, 4] > D[i, 1] - .6) & (R[:, 4] < 1.8 * D[i, 1]))[0]   # the cook measures a block's end to each part's own place, so it may lie further out
    near = {i: fits(i) for i in pick}; rivals = set(pick)   # neighbours that could be the same copy compete for it
    for k in {int(k) for v in near.values() for k in v}: rivals.update(np.nonzero((np.linalg.norm(C - R[k, :3], axis=1) < 1.5 + .35 * D[:, 0]) & (abs(D[:, 0] - R[k, 3]) < 1.5 + .15 * D[:, 0]) & (R[k, 4] > D[:, 1] - .6) & (R[k, 4] < 1.8 * D[:, 1]))[0].tolist())
    price = lambda i, k: float(np.linalg.norm(R[k, :3] - C[i]) + abs(R[k, 3] - D[i, 0])) + (0 if abs(R[k, 4] - D[i, 1]) < .6 else 2000) + (0 if R[k, 5] == D[i, 2] else 100 if abs(R[k, 5] / D[i, 2] - 1) < .1 else 1000)
    mine, used = {}, set()
    for w, i, k in sorted((price(i, int(k)), i, int(k)) for i in rivals for k in (near[i] if i in near else fits(i))):
        if i not in mine and k not in used: mine[i] = k; used.add(k)
    # Found with Pine Hollow's 'mines crystal 379', whose middle lay 2 cm too far off: whoever got no list by the rule above may have one whose middle is off by .45 of the radius instead of .35, if it has the very same
    # number of triangles and the same end to 10 cm. It has to be the only such list, and free. All others were given theirs before, so theirs can't change.
    for i in [i for i in pick if i not in mine]:
        k = np.nonzero((np.linalg.norm(R[:, :3] - C[i], axis=1) < 1.5 + .45 * D[i, 0]) & (abs(R[:, 3] - D[i, 0]) < 1.5 + .15 * D[i, 0]) & (R[:, 5] == D[i, 2]) & (abs(R[:, 4] - D[i, 1]) < .1))[0]
        if len(k) > 1: sys.exit(f'REFUSED\n  {T[i][0]}: {len(k)} lists have its triangles and its end: ' + ', '.join(str(int(R[j, 6])) for j in k))
        if len(k) == 1 and int(k[0]) not in used: mine[i] = int(k[0]); used.add(int(k[0])); print(f'BY THE WIDER RULE: {T[i][0]} in list {int(R[k[0], 6])}, middle {np.linalg.norm(R[k[0], :3] - C[i]):.2f} m off, {1.5 + .35 * D[i, 0]:.2f} were allowed')
    if lost := [i for i in pick if i not in mine]:
        says = [f'{T[i][0]}, middle {",".join(f"{v:.1f}" for v in T[i][1])}, radius {T[i][2]:.1f}, {T[i][4]} triangles, room {"+".join(pick[i])}' for i in lost]
        if '--missing' not in a: sys.exit('REFUSED\n  in no list of the file by themselves (the cook may have welded them to neighbours; --missing goes on without them):\n  ' + '\n  '.join(says))
        print('WITHOUT, in no list by themselves:\n  ' + '\n  '.join(says)); pick = {i: r for i, r in pick.items() if i in mine}
        if not pick: sys.exit('REFUSED\n  none of the things stands in a list')
    if '--who' in a: print('\n'.join(sorted(f'WHO {T[i][0]} {T[i][1].round(1).tolist()} list {int(R[mine[i], 6])}' for i in pick))); sys.exit()
    want = {}
    for i, its in pick.items():
        for room in its: want.setdefault(int(R[mine[i], 6]), {}).setdefault(room, []).append(T[i][0])
    todo, note, same = [], [], 0
    for l, by in sorted(want.items()):
        old = L[l][0][:4]; m = L[l][0][4] * 1000.5
        if len(by) > 1 and not joint: bad.append(f'the list with the ball {[round(v, 1) for v in old]} holds things of {len(by)} rooms: ' + '; '.join(f'{r}: {v[0]}' + (f' and {len(v) - 1} more' if v[1:] else '') for r, v in by.items())); continue
        box = [[min(rooms[r][0][k] for r in by) for k in range(3)], [max(rooms[r][1][k] for r in by) for k in range(3)]]
        if inside(old, box, SPARE - .05) or m > 1e6: same += 1; continue
        new = widen(old, box)
        if not inside(new, box) or math.dist(new[:3], old[:3]) + old[3] > new[3]: bad.append(f'the ball for {old} came out wrong: {new}'); continue
        if new[3] > most: bad.append(f'{"+".join(by)}: the ball would be {new[3]} m wide, {most:.0f} at most: {list(by.values())[0][0]}'); continue
        cost = [f'{p}, {s}' for s, k in SIGHTS for p, at in places.items() if asks(new, m, at, k) and not asks(old, m, at, k)]
        todo.append((l, old, m, new)); note.append((tris[l], '+'.join(by), old, new, m, sorted({n for v in by.values() for n in v}), cost))
    if bad: sys.exit('REFUSED\n  ' + '\n  '.join(bad))
    if not todo: sys.exit('nothing to change')
    r = subprocess.run([sys.executable, '-I', HERE + 'listball.py', large, out, *(f'{",".join(repr(v) for v in o)}:{m!r}:{m!r}:{",".join(map(str, w))}' for _, o, m, w in todo)], capture_output=True, text=True)
    if r.returncode: sys.exit('REFUSED by listball: ' + (r.stderr or r.stdout)[-400:])
    after = [l[0][:4] for l in M.read(out)]; new_of = {l: w for l, _, _, w in todo}
    for l, by in want.items():
        for room in by:
            if L[l][0][4] * 1000.5 < 1e6 and not inside(after[l], rooms[room]): os.remove(out); sys.exit(f'REFUSED: a corner of {room} lies outside {after[l]} after all')
    with open(out + '.balls.txt', 'w') as f:
        f.write(f'# {len(todo)} lists with a wider ball, {same} had one already; {os.path.basename(said)}\n# triangles in the list | room | old ball > new ball | metres it loads to | things | asked for now and not before at\n')
        for t, room, o, w, m, names, cost in sorted(note, key=lambda x: (x[1], -x[0])): f.write(f'{t} | {room} | {",".join(f"{v:.1f}" for v in o)} > {",".join(map(str, w))} | {m:.0f} | {", ".join(names)} | {"; ".join(cost) or "none of the places"}\n')
        for p, at in places.items():
            for s, k in SIGHTS:
                was = sum(tris[l] for l, g in enumerate(L) if ends[l] and asks(g[0][:4], g[0][4] * 1000.5, at, k)); now = sum(tris[l] for l, g in enumerate(L) if ends[l] and asks(new_of.get(l, g[0][:4]), g[0][4] * 1000.5, at, k)); f.write(f'# {p}, {s}: {was} > {now} triangles asked for in lists that end, {100 * (now / max(1, was) - 1):+.1f} %\n')
    print(r.stdout.strip().split('\n')[-1]); print(f'{len(pick)} things of {len(rooms)} rooms in {len(want)} lists: {len(todo)} balls wider, {same} were wide enough. Reasons: {out}.balls.txt')
if __name__ == '__main__': main(sys.argv[1:])
