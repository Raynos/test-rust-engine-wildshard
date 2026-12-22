"""What flickers in a flight: python3 -I shimmer.py <flight folder> [film.mp4]
A point that moves smoothly changes by about the same amount each frame, so the second difference between three frames is
near 0. What is left is flicker. Values are 0 to 255, over pixels where the truth shows scenery."""
import subprocess
import sys
from pathlib import Path
import numpy as np
from PIL import Image
folder = Path(sys.argv[1])
n = len(list(folder.glob("tree-*.png")))
def load(kind, i):
    p = np.asarray(Image.open(folder / f"{kind}-{i:03}.png").convert("RGB")).astype(np.float32)
    k = p.shape[1] // 1000
    return p if k == 1 else p.reshape(p.shape[0] // k, k, 1000, k, 3).mean((1, 3))
first = load("truth", 0)
land = (np.abs(first - first[:1]).max(2) > 12) & (np.abs(first - first[-1:]).max(2) > 12)
print(f"{folder.name}: {n} frames, {land.sum()} pixels of scenery")
for kind in ("truth", "triangles", "tree"):
    a, b = load(kind, 0), load(kind, 1)
    flick, jumps = [], []
    for i in range(2, n):
        c = load(kind, i)
        d = np.abs(c - 2 * b + a).max(2)[land] / 2
        flick.append(d.mean()); jumps.append((d > 12).mean() * 100)
        a, b = b, c
    print(f"  {kind:10} flicker {np.mean(flick):.2f} on average, {np.max(flick):.2f} in the worst frame; {np.mean(jumps):.2f} % of pixels jump by more than 12, {np.max(jumps):.2f} % in the worst frame")
# What a switch between the two would show, by the pixel and over blocks of 6, which is nearer to what an eye sees.
def block(p): return p[:420].reshape(70, 6, -1, 3)[:, :, :996].reshape(70, 6, 166, 6, 3).mean((1, 3))
near = block(np.repeat(land[..., None], 3, 2).astype(np.float32))[..., 0] > 0.9
for kind in ("triangles", "tree"):
    say = []
    for i in (0, n // 2, n - 1):
        p, t = load(kind, i), load("truth", i)
        d, e = np.abs(p - t).max(2)[land], np.abs(block(p) - block(t)).max(2)[near]
        say.append(f"{d.mean():.1f} a pixel, {e.mean():.1f} a block, worst twentieth {np.quantile(e, .95):.0f}")
    print(f"  {kind:10} off the truth in the first, middle and last frame: " + "; ".join(say))
if len(sys.argv) > 2:
    # The handover as a plain fade over the whole flight; otherwise triangles above, tree below.
    fade = "handover" in folder.name
    out = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", "1000x840", "-r", "30" if fade else "60", "-i", "-", "-pix_fmt", "yuv420p", "-crf", "16", sys.argv[2]], stdin=subprocess.PIPE)
    for i in range(n):
        tri, tree = load("triangles", i), load("tree", i)
        top, low = (tri, tree + (tri - tree) * i / (n - 1)) if fade else (tri, tree)
        out.stdin.write(np.concatenate([top, low]).clip(0, 255).astype(np.uint8).tobytes())
    out.stdin.close(); out.wait()
