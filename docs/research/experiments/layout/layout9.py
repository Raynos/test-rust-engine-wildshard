"""Shuffle nine kinds over 81 x 81: trailer map in the middle, no kind touching itself (8 neighbours)."""
import random
from collections import Counter

N, C = 81, 40
KINDS = ["pine", "crate", "dunes", "brass", "sky", "drift", "nalati", "moss", "nine"]
MID = [["crate", "pine", "moss"], ["dunes", "village", "nalati"], ["brass", "sky", "drift"]]
AROUND = [(dx, dy) for dx in (-1, 0, 1) for dy in (-1, 0, 1) if dx or dy]


def build(seed):
    rng = random.Random(seed)
    grid = {}
    for y, row in enumerate(MID):
        for x, kind in enumerate(row):
            grid[C - 1 + x, C - 1 + y] = kind
    count = Counter(k for k in grid.values() if k != "village")
    cells = sorted(((x, y) for x in range(N) for y in range(N) if (x, y) not in grid),
                   key=lambda c: (max(abs(c[0] - C), abs(c[1] - C)), rng.random()))
    # Fill the most constrained cell among each ring first; prefer the least used kind.
    ring = {}
    for c in cells:
        ring.setdefault(max(abs(c[0] - C), abs(c[1] - C)), []).append(c)
    for r in sorted(ring):
        left = set(ring[r])
        while left:
            def free(c):
                used = {grid.get((c[0] + dx, c[1] + dy)) for dx, dy in AROUND}
                return [k for k in KINDS if k not in used]
            options = {c: free(c) for c in left}
            c = min(sorted(left), key=lambda c: (len(options[c]), rng.random()))
            if not options[c]:
                return None
            low = min(count[k] for k in options[c])
            kind = rng.choice([k for k in options[c] if count[k] <= low + 1])
            grid[c] = kind
            count[kind] += 1
            left.remove(c)
    return grid, count


for seed in range(81, 101):
    out = build(seed)
    if out:
        break
grid, count = out
touch = sum(grid.get((x + dx, y + dy)) == k for (x, y), k in grid.items() for dx, dy in AROUND)
rows = Counter(tuple(grid[x + i, y + j] for j in range(3) for i in range(3)) for x in range(N - 2) for y in range(N - 2))
near = min(max(abs(x - C), abs(y - C)) for (x, y), k in grid.items() if k == "nine")
print("seed", seed, "| cells", len(grid), "| touching copies", touch)
print("copies each:", dict(count), "| min", min(count.values()), "max", max(count.values()))
print("most repeats of any one 3x3 block:", rows.most_common(1)[0][1], "| nearest Nine Dragon, rings out:", near)
