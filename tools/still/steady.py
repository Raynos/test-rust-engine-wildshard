# steady.py FOLDER PLACE : what really differs between the pictures price.ts took of `old` and of `new`. Needs Pillow.
# Leaves, water and clouds move even with the clock held. So a point counts only if it differs in every pair of old and new;
# the last lines are the control, old against old and new against new.
from PIL import Image, ImageChops
import collections, glob, itertools, os, sys

folder, place = sys.argv[1:3]
pictures = {}
for f in sorted(glob.glob(os.path.join(folder, f'{place}-*.png'))):
    side = os.path.basename(f)[len(place) + 1:-4]
    if side[:3] in ('old', 'new'):
        whole = Image.open(f).convert('RGB')
        # Without the line at the top that names the page.
        pictures[side] = whole.crop((0, 70, whole.width, whole.height))


def apart(a, b):
    r, g, b = ImageChops.difference(a, b).split()
    return ImageChops.lighter(ImageChops.lighter(r, g), b)


old, new = ([p for s, p in pictures.items() if s[:3] == side] for side in ('old', 'new'))
if not old or not new:
    sys.exit('no pictures of both sides there')
steady = None
for a, b in itertools.product(old, new):
    d = apart(a, b)
    steady = d if steady is None else ImageChops.darker(steady, d)
h = steady.histogram()
print(f'{place}: steady over 8: {sum(h[9:])}, over 40: {sum(h[41:])}, most {max(i for i in range(256) if h[i])}, of {steady.width * steady.height}')
px = steady.load()
where = collections.Counter((x // 60 * 60, y // 60 * 60 + 70) for y in range(steady.height) for x in range(steady.width) if px[x, y] > 8)
print('where (left, top, points):', [(*k, n) for k, n in where.most_common(8)])
for (s, a), (t, b) in itertools.combinations(pictures.items(), 2):
    if s[:3] == t[:3]:
        h = apart(a, b).histogram()
        print(f'control {s} {t}: over 8: {sum(h[9:])}, over 40: {sum(h[41:])}')
