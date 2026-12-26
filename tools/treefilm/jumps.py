"""Where a film with pictures of trees changes from one picture to the next and the film without them doesn't.

python3 tools/treefilm/jumps.py <film without> <film with> <out.png> [first row] [last row]

Needs numpy and PIL. A film is a folder of 0000.png, 0001.png and so on, as film.ts writes them. It counts blocks of
16 x 16 pixels, and shows the six worst places enlarged: four pictures each, above without and below with.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

old, new, out = sys.argv[1:4]
y0, y1 = [int(v) for v in (sys.argv[4:6] or (400, 700))]
N, B = min(len(list(Path(d).glob('*.png'))) for d in (old, new)), 16
if N < 12:
    sys.exit(f'too few pictures in {old} or {new}')


def picture(d, i):
    return Image.open(f'{d}/{min(N - 1, max(0, i)):04d}.png').convert('RGB')


def blocks(a):
    h, w = a.shape[0] // B, a.shape[1] // B
    return a[:h * B, :w * B].mean(2).reshape(h, B, w, B).mean((1, 3))


def film(d):
    load = lambda i: np.asarray(picture(d, i).crop((0, y0, 1920, y1))).astype(np.float32)
    before, r = load(0), []
    for i in range(1, N):
        now = load(i)
        r.append(blocks(abs(now - before)))
        before = now
    return np.array(r)


def beyond(a, b):
    """How much more `a` changes than `b` does nearby within five pictures."""
    near = np.array([b[max(0, i - 5):i + 6].max(0) for i in range(len(b))])
    most = near.copy()
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            most = np.maximum(most, np.roll(np.roll(near, dy, 1), dx, 2))
    return a - most


O, M = film(old), film(new)
print(f'{N} pictures, rows {y0} to {y1}: change from picture to picture, mean of 255: without {O.mean():.3f}, with {M.mean():.3f}')
for q in (50, 90, 99, 99.9, 100):
    print(f'  {q} of 100 blocks change by at most: without {np.percentile(O, q):.2f}, with {np.percentile(M, q):.2f}')
for name, a, b in (('with, beyond without', M, O), ('without, beyond with', O, M)):
    e = beyond(a, b)
    print(f'{name}: blocks that change by 3 more: {(e > 3).sum()}, by 6 more: {(e > 6).sum()}, by 12 more: {(e > 12).sum()}, of {e.size}')

e, seen, rows = beyond(M, O), [], []
for j in np.argsort(e, axis=None)[::-1][:4000]:
    i, y, x = np.unravel_index(j, e.shape)
    if all(abs(i - s[0]) > 8 or abs(x - s[2]) * B > 80 for s in seen):
        seen.append((i, y, x))
    if len(seen) == 6:
        break
for i, y, x in seen:
    print(f'picture {i + 1} at {x * B},{y0 + y * B}: {M[i, y, x]:.1f}, without at most {M[i, y, x] - e[i, y, x]:.1f}')
    cx, cy = max(0, min(1720, x * B - 92)), max(0, min(940, y0 + y * B - 62))
    row = Image.new('RGB', (4 * 404, 2 * 284), (255, 0, 255))
    for r, d in enumerate((old, new)):
        for k in range(4):
            row.paste(picture(d, i - 1 + k).crop((cx, cy, cx + 200, cy + 140)).resize((400, 280), Image.NEAREST), (k * 404, r * 284))
    rows.append(row)
sheet = Image.new('RGB', (4 * 404, 578 * len(rows)), (255, 255, 0))
for k, row in enumerate(rows):
    sheet.paste(row, (0, 578 * k))
sheet.save(out)
