# Far detail at 120 Hz

**Start merged triangles now.** The fastest 1 km walk took **9.73 ms** against 4 ms. Rasterize opaque ground and roofs to colour and depth. Test the tree only for foliage and thin detail in front. Budget both passes together.

### Same Mac, same pictures

Headless Chrome 159, Apple Metal, 3456 × 2234, 6,561 villages with separate scattered pages, 40,960 slots per layout. GPU ms including sky and air, excluding tone and uploads. Median of 24 (best) after three warmups, alternating pairs in reversed order. Mac load 127–145.

| View | f050de6 | Shader only | Shader + repack |
|---|---:|---:|---:|
| 25 m ahead beyond 867 m | 6.57 (4.71) | 4.15 (3.16) | 4.19 (3.12) |
| 1 km ahead | 17.38 (13.77) | 9.73 (8.17) | 10.10 (7.87) |
| 1 km down | 13.34 (9.67) | 7.23 (5.47) | 8.66 (5.98) |
| 8 km ahead | 4.04 (3.72) | 2.64 (2.43) | 2.68 (2.40) |
| 8 km down | 5.08 (4.33) | 3.27 (2.83) | 3.22 (2.84) |

**Zero pre-tone RGB differences** in all five views. Other paired 1 km runs reached 41.25 → 26.12 ms. `sixrank.wgsl` expands six levels at fixed stack indices and replaces the variable loop with seven masked counts. From 16.84 ms, each change alone gave 13.27 and 13.91 ms respectively, together 9.44.

### Recover 6,094 pages without losing detail

`newdual.wgsl` and `dual.cjs` cut 1 km residency from **31,887 to 25,793** at unchanged preload, leaving **15,986** near pages. All 806,493 words decoded identically. One prefix per 16 words holds three five-bit quartet counts biased by four. Capacity rises from 3,624 to 3,840. The 7,281 words at 8 m now fit two pages. Splitting at 3,664 balances their children. Replace leaf ranks with two 256-entry mask/coverage dictionaries in spare root space. Each 16 leaves share a dictionary selector and literal mask. Keep palette indices and verbatim exceptions, with raw fallback. Tier counts fell from 1/3/11/42/198 to 1/2/8/38/144. Check splits and root space per zone. Only the village was tested.

### Two shortcuts

* **Quarter rate** cost 3.14 and 6.09 ms at 1728 × 1117 with full detail, before reconstruction. At 867 m, 100 m/s sideways moves the centre 1.86 px/frame, 5.58 over three frames. A 180°/s yaw moves it 51 px/frame, exposing ~90 px at the edge. Depth misses disocclusions and foliage layers. Retracing holes or cuts risks overruns.
* **Starting nearer** still pays for descent. Even supplying exact first-hit depths for free took 18.46 → 12.26 ms in a separate paged run and restarting changed 1,768 pixels. Conservative height boxes on 9f9619a took 5.69–5.86 versus 5.59 ms without them.

Reproduce in `/private/tmp/claude-501/s/418837297372/scratchpad/astra-far-speed/paged` with `node check.cjs` and `ALT=dual3664 ./go base,sixrank,newdual 12345 24 yes` (see `compare.log`).
