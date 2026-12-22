# Pine Hollow — why an extra model step was dropped

**Keep the existing handover.** In the first crown trial, six models could use another
simplification before joining the ground. Even deleting their entire contribution would
save at most **74,729 of 247,093 direct batch triangles** at 8 km (30.2%). The target
was half. With the accepted blunt pine crowns the same six account for at most 61,686
of 147,437 (41.8%). Work on the visible trunk and crown together first.

## What was counted

These are two scratch cooks of the same travel pack, with Heartpine in 43 masses.
The first still had 80 triangles per broad pine. The accepted fit has eight. The
measure predates the changes to model grouping and choosing a join by cost.

Use the full-detail `cost --limits` eye at (0, 8000, 0). Count a land cluster when
its group is on and its source is off. **Direct** means its immediate source has
the `BATCH` flag. Read the model names from that batch's instance runs. Older
descendants, including most of the giant wood, are outside this count. A mixed
batch is charged in full to the candidate to give an upper bound.

| Model | First trial, direct | Accepted, direct | Triangles per copy in the test |
|---|---:|---:|---:|
| pine 0 wood | 34,440 | 31,320 | 40 → 14 |
| pine 1 wood | 11,470 | 10,416 | 31 → 13 |
| dead_tree_trunk 16 | 4,862 | 3,159 | 68 → 14 |
| pine_roots 20 and tree_stump_01 13 | 9,968 | 8,510 | roots only, 50 → 4 |
| pine_roots 21 | 6,256 | 4,111 | 49 → 4 |
| cliff 24 | 7,733 | 4,170 | 821 → 57 |

The last column measures the model fits. Applying those fractions to the first
cut suggests roughly 46–55 thousand triangles saved, depending on the mixed batch.
Regrouping changes the cut, so this is an estimate. We stopped after fitting the
models and did not ship or certify this experiment.

## Why the rest stayed

* **101,908** were fitted crowns. The later crown change alone brought that to
  **27,958**. Pine 0 now finishes its 80 → 8 morph at 2.90 m of error before
  joining. Its 1,096 copies cost 8,768 direct triangles, down from 87,680.
* **39,817** were spruce 0 wood and cliff 22. With the scale stored in the file,
  the available error fell just short of twice the preceding morph's error.
  The file reader requires the full factor of two. Keep that test strict.
* **6,040** joined below 0.5 m. A morph to the baked surface must start clear
  of live shading. The trial also skipped model totals below 7,500 triangles,
  one eighth of the 60,000 merged-triangle limit. Small changes had made
  Glowfen heavier when the batches regrouped.
* The remaining **24,599** include spruce 1 wood (10,125) and small contributors.
  Fits needed at least a quarter fewer triangles, no extra clusters, a nonempty
  result, page room and the existing geometric bound. The trial did not instrument
  individual failed fits finely enough to blame open edges or a particular gap.

The first trial held 340,000 triangles at 8 km and only 14,311 at 8.6 km. A uniform
8 m error misses the cost of the fine children still held by their parent's sphere.
The accepted fit peaked at **21.27 times the triangle guide at 8,380.95 m**.
Compare the worst ratio in each range as well as the old point samples.

The batch itself has no morph. Its land geometry must start at the endpoint of
the standing copies. To make a row of columns one shape, group the row into one
model earlier or simplify it after it joins.
