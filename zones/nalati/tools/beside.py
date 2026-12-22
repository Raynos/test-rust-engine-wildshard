"""Puts two folders of pictures side by side: python3 tools/beside.py <left> <right> <out> [left name] [right name]"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw
left, right, out = map(Path, sys.argv[1:4]); names = (sys.argv[4:6] + ['clean room', 'zone'])[:2] if len(sys.argv) > 5 else ['clean room', 'zone']
out.mkdir(parents=True, exist_ok=True)
def find(d, stem): return next((p for p in (d / f'{stem}.jpg', d / f'{stem}.png') if p.exists()), None)
for r in sorted(right.glob('*.jpg')):
    l = find(left, r.stem)
    if not l: continue
    a, b = Image.open(l).convert('RGB'), Image.open(r).convert('RGB'); w, h = a.size
    both = Image.new('RGB', (w * 2 + 8, h), 'black'); both.paste(a, (0, 0)); both.paste(b.resize((w, h)), (w + 8, 0))
    pen = ImageDraw.Draw(both)
    for x, n in ((10, names[0]), (w + 18, names[1])): pen.text((x + 1, 9), n, 'black'); pen.text((x, 8), n, 'white')
    both.resize((1800, round(1800 * both.height / both.width)), Image.LANCZOS).save(out / f'{r.stem}.jpg', quality=82); print(out / f'{r.stem}.jpg')
