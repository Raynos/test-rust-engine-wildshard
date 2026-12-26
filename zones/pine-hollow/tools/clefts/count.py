"""How many people the clefts between Pine Hollow's cliffs hold, against the file that is online.

    cargo build --release -p physics --examples -p cook
    python3 zones/pine-hollow/tools/clefts/count.py ONLINE.wshard NEW [places|traps|steps] [--orders 3] [--bin target/release/examples]

ONLINE is the zone's file as it is online, NEW a file or a `.solid` to judge.

places (what is done without a word): 290 places with nine starts each, 192 ways on nine lines each, and the post in the mines on 92 lines, there and back.
    All that with the solids' triangles in several orders, since their order alone moves a count by one or two of nine. The bar: a place is worse if its
    mean is more than one of nine over online's, or over two of nine where nobody gets to online. The post holds nobody.
traps: whoever is held somewhere tries one side only, for 5 s, each of 16 without a jump and with one, from where they stood and from where they hang.
    Whom no side leads out from where they hang, hangs for good.
steps: what the walker's worst step costs at five places. Only on a computer that does nothing else. The bar: at most 10 % more than online.
"""
import argparse, concurrent.futures as cf, os, re, subprocess, tempfile
HERE = os.path.dirname(os.path.abspath(__file__)); WAYS = ('town', 'heart', 'mines')
a = argparse.ArgumentParser(); a.add_argument('online'); a.add_argument('new'); a.add_argument('what', nargs='?', default='places', choices=('places', 'traps', 'steps'))
a.add_argument('--orders', type=int, default=3); a.add_argument('--bin', default='target/release/examples'); a = a.parse_args()
FILES = {'online': a.online, 'new': a.new}; PLACES = open(f'{HERE}/places.txt').read().splitlines(); tmp = tempfile.mkdtemp()


def run(tool, *args, **env):
    return subprocess.run([f'{a.bin}/{tool}', *args], env={**os.environ, **env}, capture_output=True, text=True, errors='replace').stdout


def ways(solid, file):
    """How many ways don't get to their end."""
    return int(re.search(r': (\d+) did not', run('routes', solid, file).strip().splitlines()[-1])[1])


def nine(name):
    """Each way as it is, and 10 cm to every side and corner: one line alone says little of a post."""
    out = []
    for p in (l.split() for l in open(f'{HERE}/{name}.ways') if l.strip()):
        for u in (-.1, 0, .1):
            for v in (-.1, 0, .1):
                out.append(f'{p[0]}~{u:g},{v:g} ' + ' '.join('%.3f,%s,%.3f' % (float(x) + u, y, float(z) + v) for x, y, z in (q.split(',') for q in p[1:])))
    open(f'{tmp}/{name}9.ways', 'w').write('\n'.join(out) + '\n')


if a.what == 'places':
    for w in WAYS: nine(w)
    seen = {n: [] for n in FILES}
    for order in range(1, a.orders + 1):
        for name, file in FILES.items():
            solid = f'{tmp}/{name}.solid'; subprocess.run([f'{a.bin}/orders', file, solid, str(order)], check=True)
            said = re.findall(r'HOLDS (\d) of 9, nobody gets to (\d)', run('stroll', solid, '0', f'{HERE}/places.txt', HOLDS='1')); assert len(said) == len(PLACES), f'{name}: {len(said)} places'
            seen[name].append([(int(h), 9 - int(s)) for h, s in said]); post, lines = ways(solid, f'{HERE}/post.ways'), [ways(solid, f'{tmp}/{w}9.ways') for w in WAYS]
            print(f'order {order}, {name}: held {sum(h for h, _ in seen[name][-1])} of {sum(s for _, s in seen[name][-1])}, the post holds {post}, ways that end {dict(zip(WAYS, lines))}', flush=True)
    bad, mean = 0, lambda n, i: sum(o[i][0] for o in seen[n]) / a.orders
    for i, place in enumerate(PLACES):
        on, now, nobody = mean('online', i), mean('new', i), all(o[i][1] == 0 for o in seen['online'])
        if now > 2 if nobody else now > on + 1: bad += 1; print(f'{i}: {place}: online {on:.1f}, new {now:.1f} of 9' + (', nobody gets there online' if nobody else ''))
    print(f'{bad} places are worse than online')
elif a.what == 'traps':
    def one(n): return run('stroll', FILES[n], '0', f'{HERE}/places.txt', HOLDS='1', GETSOUT='1')
    with cf.ThreadPoolExecutor(2) as pool:
        for name, said in zip(FILES, pool.map(one, FILES)):
            held = re.findall(r'OUT stood: (.*?), hangs: (.*?), at (\S+) (\S+) (\S+)', said); good = [h for h in held if h[1] == 'nowhere']; turns = sum(h[0] == 'nowhere' != h[1] for h in held)
            spots = sorted({tuple(round(float(v)) for v in h[2:]) for h in good}); print(f'{name}: {len(held)} held, {turns} need a second turn, {len(good)} HANG FOR GOOD, at {len(spots)} spots, to the metre: {spots}')
else:
    got = {n: {} for n in FILES}
    for _ in range(3):
        for name, file in FILES.items():
            for worst, place in re.findall(r'the ten worst from \d+ to (\d+), at (.*)', run('stroll', file, '0', f'{HERE}/steps.txt', BENCH='1')): got[name][place] = min(int(worst), got[name].get(place, 1 << 30))
    for place, on in got['online'].items(): print(f'{place}: online {on} us, new {got["new"][place]} us, {got["new"][place] / on - 1:+.0%}')
    print(f'the computer was busy with {os.getloadavg()[0]:.0f} programs' if os.getloadavg()[0] > 12 else '')
