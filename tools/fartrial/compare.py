"""Triangles against tree, in numbers: python3 -I compare.py <pictures> <zone> <shot,...> [leaves]
Colours are screen values, 0 to 255, averaged over blocks of 6 pixels where both pictures show scenery."""
import sys
import numpy as np
from PIL import Image
folder, zone, shots = sys.argv[1:4]
other = sys.argv[4] if len(sys.argv) > 4 else "tree"
for shot in shots.split(","):
    a, b = (np.asarray(Image.open(f"{folder}/{zone}-{shot}-{k}.png").convert("RGB")).astype(float) for k in ("triangles", other))
    if a.shape != b.shape:  # drawn larger, for a truth without shimmer
        n = a.shape[0] // b.shape[0]; a = a.reshape(b.shape[0], n, b.shape[1], n, 3).mean((1, 3))
    # The sky changes slowly, so whatever differs from its column's top or bottom pixel by more than 12 is scenery.
    def land(p): return (np.abs(p - p[:1]).max(2) > 12) & (np.abs(p - p[-1:]).max(2) > 12)
    la, lb = land(a), land(b); both = la & lb
    green = both & (a[..., 1] > a[..., 0] * 1.15) & (a[..., 1] > a[..., 2] * 2)
    h, w = a.shape[0] // 6 * 6, a.shape[1] // 6 * 6
    small = lambda p: p[:h, :w].reshape(h // 6, 6, w // 6, 6, -1).mean((1, 3))
    d = np.abs(small(a) - small(b)).max(2)[small(both[..., None].astype(float))[..., 0] > .9]
    print(f"{shot:12} filled {la.sum():7} -> {lb.sum():7} ({(lb.sum() / la.sum() - 1) * 100:+.1f} %)  all {a[both].mean(0).round()} -> {b[both].mean(0).round()}  green {a[green].mean(0).round()} -> {b[green].mean(0).round()}  blocks off: middle {np.median(d):.0f}, worst tenth {np.quantile(d, .9):.0f}")
