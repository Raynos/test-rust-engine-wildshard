# Can ten travel zones fit in 240 MB?

**Budget 384.12 MB today. No verified combination reaches 240.** The first ten files totalled 393.37 MB. Driftwood slim replaces 55.15 with 44.13, Cratefall with its halls replaces 67.99 with 69.06, and reverting the failed picture trial restores Sky Reach from 64.71 to 65.42. A repaired picture pass might bring the total to **about 321 MB**, still **81 MB over** before pending source changes.

## Where to look first

1. **Textures (T).** Retest Cratefall first after fixing alpha. It has a matched control and about 15.4 MB at stake on the required halls build. Pine Hollow offers more but its trees and textures are changing. The Opus picture coder quantizes cosine coefficients and regenerates ASTC blocks. The trial fails visibly. Exact sharing between zones saves under 0.01 MB.
2. **Coarser geometry (C).** 84.47 MB in all, but only 47.29 MB in groups with no finest clusters. Odd steps contain 39.61 MB of coarse and 33.88 MB of finest shapes. Even T7 and above include 0.25 MB of finest alongside 5.49 MB coarse. Keeping just that distant coarse part and reconstructing every other coarse shape for free would still leave about 242 MB after pictures. Groups need parents for streaming and morph targets. Generating them from children reverses arrival order and needs extra memory. No equivalent reconstruction was demonstrated.
3. **Solids (S).** 26.10 MB, of which 22.47 is land. Rendering is unaffected, but cliffs, steps and ceilings constrain walking and climbing. Keep the 8 cm limit. [Driftwood](codex-driftwood.md) illustrates why steep walls are poor candidates.
4. **Finished colour alone (L).** 6.57 million records have no other appearance data even in the near part. Their colour costs 8.25 MB. Only 3,554 of those records are finest. Across all records, sun and sky cost 12.00 MB and finished colour 17.70 MB, including ground mix. Of these, 8.77 and 6.91 MB respectively are finest. The latter needs albedo, normals, lamps and visibility that may be absent or less precise at load. These costs overlap geometry.

## Per zone, decimal MB

Finest means no finer replacement, at any step. Rest includes 8.80 MB of placements plus tables and framing. Group lengths include near data. I divided mixed groups by the coder's token costs, normalized to each stored length. **T** is estimated savings on matching compressed tiles of the paired control, before quality rejects. **C, S and L** are gross costs. Order is largest first. L is included in the shapes.

| Zone | Finest | C | Textures | S | Rest | Total | T | L | Order |
|---|---:|---:|---:|---:|---:|---:|---:|---:|:---|
| Cratefall | 22.71 | 12.09 | 29.54 | 3.51 | 1.21 | 69.06 | 15.42 | 1.19 | T C S L |
| Sky Reach* | 39.51 | 16.22 | 1.30 | 4.60 | 3.79 | 65.42 | 0.71 | 2.20 | C S L T |
| Pine Hollow* | 6.28 | 4.48 | 40.97 | 0.93 | 1.03 | 53.69 | 25.96 | 0.35 | T C S L |
| Driftwood* | 17.49 | 9.79 | 10.50 | 4.84 | 1.51 | 44.13 | 4.43 | 0.55 | C S T L |
| Brasscap | 20.04 | 10.07 | 3.52 | 5.24 | 3.19 | 42.06 | 0.30 | 1.25 | C S L T |
| Mossgate* | 9.58 | 9.44 | 5.38 | 2.23 | 3.28 | 29.91 | 3.03 | 0.61 | C T S L |
| Signal Dunes* | 11.72 | 9.56 | 5.15 | 2.39 | 0.26 | 29.07 | 3.10 | 1.00 | C T S L |
| Nalati | 7.23 | 6.71 | 7.85 | 1.10 | 2.42 | 25.30 | 4.78 | 0.61 | C T S L |
| Village* | 7.40 | 4.86 | 7.85 | 1.01 | 1.97 | 23.08 | 5.38 | 0.44 | T C S L |
| Glowfen | 0.78 | 1.22 | 0.05 | 0.26 | 0.08 | 2.39 | 0 | 0.06 | C S L T |
| **Total** | **142.72** | **84.47** | **112.10** | **26.10** | **18.73** | **384.12** | **63.11** | **8.25** | |

\* Provisional. Village 7, Dunes 12 and Mossgate 6 need points back for shadows. Driftwood is awaiting broad-face repairs. Pine Hollow is being rebuilt. Sky Reach may shrink if the crown change passes visual review. Other inputs are Cratefall 11, Brasscap 2, Nalati 9 and rounded Glowfen. Rows round independently.

## Ground light and the picture check

For named finest terrain and floors, **0.64 MB** of points looked necessary mainly for light. Within each cluster I tested opposing neighbours within 5 mm per axis of a midpoint, accepting one stored step of normal, UV, colour and extra variation, and requiring greater sun or sky variation on every qualifying pair. This is a local estimate at mean cluster bytes per point. It cannot recover design intent. A sparse 1 m XZ image per model and space costs 1.18 MB. Correcting its mean sun and sky back to the exact 5-bit values takes the total to **2.40 MB versus 1.38 MB today**, before streaming overhead. I compressed coordinates, samples and corrections with Zstandard. The raw map alone misses by up to 31 of 31.

| MB | Cratefall | Sky | Pine | Drift | Brass | Moss | Dunes | Nalati | Village | Glow |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Candidate points | .055 | .144 | .017 | .259 | .027 | .040 | .027 | .036 | .026 | .005 |
| Sun and sky | .068 | .287 | .039 | .485 | .183 | .083 | .057 | .049 | .115 | .013 |
| Image | .067 | .236 | .048 | .281 | .118 | .103 | .088 | .062 | .163 | .016 |
| With corrections | .090 | .595 | .053 | .766 | .370 | .121 | .129 | .066 | .189 | .017 |

Only 435 of 15.46 million tested finest triangles had a longest edge below one pixel at all sampled placements, about 0.003 MB and zero whole clusters. The screen used a 1,701 px focal length and one eye per occupied metre cube, 1.7 m above upward land-solid centroids. Movers and absent placements were excluded. Flight can get closer.

**Reject the current picture trial.** The paired Cratefall control saves 16.93 MB. Decoding against real source texels found 154 tiles outside the 1 dB or 42 dB rule. Falling back on these costs 51,933 bytes. Also rejecting transparent or opaque source texels that cross half opacity brings that to **170 tiles and 139,667 bytes**, leaving 16.79 MB on the control and an estimated 15.29 MB on matching Cratefall 11 tiles. Sky Reach has 43 quality rejects, 44 including opacity crossings, costing 85,969 bytes. Check every decoded tile against source coverage, including transparent edges, before judging rendered patches. The sheet shows twenty full-resolution tiles tied for the worst 16 × 16 mean change, 63.75/255 across RGBA. Sky scale depends on direction alone. These are offline sky-layer comparisons, without scene occluders.

## Cratefall: tried on 24 December 2026 and dropped

The small form of release 35 has 67.66 MB: shapes 46.18, pictures 16.60, solids 3.67, the rest 1.21.

- **Where it stands:** the new packing of shapes puts them at 37.2 MB in a trial, which makes about 58 to 59 MB. No real file has been made with it yet. 40 MB is out of reach with what was tried here.
- **Repeated shapes stored once, with colour and light per copy:** priced at 2.2 MB saved in Cratefall, about 9 MB over ten zones by estimate. Dropped: it needs a new part of the format, one more pack to open for many pages and a second cook, and the new packing already saves much of the same bytes.
- **Clusters cut along whole parts:** about as many clusters as before (36,754 finest ones, 36,948 before). Dropped: without shared copies it has no proven gain.
- **The nearly raw texture tiles:** 1,351 of them, 5.88 MB. With at most 2, 3.5 or 6 dB more error than today's blocks they take 5.27, 4.99 or 4.22 MB. Dropped: 0.9 MB isn't worth 3.5 dB, and at 6 dB bricks lose their fine streaks.
- **Why they stay raw:** at today's quality our coder often needs more bytes than the raw tile, and the fourth channel (roughness) may be off by only 1 of 255 more than today on average. 1.81 MB are under 28 dB already, mostly reliefs, whose pattern shows from close by.

The [corner ledger](codex-240-geometry.md) tests the Dry Deep result and edge collapses across all zones. The [visibility survey](codex-240-hidden.md) ranks the largest remaining candidates by model and material.

The [Cratefall parent test](codex-240-parents.md) measures the cost of decoding dependencies. The [picture inventory](codex-240-pictures.md) ranks all 242 pictures by finest-level bytes and checks what detail that level adds.

[Open the sheet at native size](codex-240-cratefall.png)

![Cratefall sky at twenty directions. The trial turns transparent cloud tiles black.](codex-240-cratefall.png)
