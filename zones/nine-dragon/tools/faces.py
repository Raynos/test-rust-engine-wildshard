"""How many pixels differ between two folders of pictures: python3 tools/faces.py <a> <b>. Used with NINE_DRAGON_ALL_FACES=1 to look for holes."""
import sys
from pathlib import Path
from PIL import Image, ImageChops
for a in sorted(Path(sys.argv[1]).glob('*.jpg')):
    d = ImageChops.difference(Image.open(a).convert('L'), Image.open(Path(sys.argv[2]) / a.name).convert('L')).point(lambda v: 255 if v > 16 else 0)
    print(f'{a.stem:10} {d.histogram()[255]:7} pixels, within {d.getbbox()}')
