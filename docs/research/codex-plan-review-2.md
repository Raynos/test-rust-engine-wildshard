# Engine 2 plan v2 review

**Start step 1. Keep the format and pool sizes provisional.** The loaded-Mac result retires my 60 groups/s target. Four groups per zone is a credible starting point. Eight needs a separate cold-flight test.

## 1. Four live zones do not bound the compile queue

**Evidence · §§2, 8 and [Chrome measurements and simulation](custom-shaders.md#1-what-chrome-can-do).** Chrome managed 11–16 cold groups/s at 16 outstanding for eight 150-operation functions. The simulation uses a fixed 1.1 s per job, 250 ms fetch, initially warm neighbours and immediate slot refill. It omits hidden draws and never evicts. Three checks on flat 500 m squares at 562.5 m pitch give different constraints.

| Flight | Demand at eight groups per zone |
| --- | --- |
| Ground diagonal, 100 m/s | 7.6 s minimum lead from 1,000 to 240 m. The swept strip is 2,000 + 500√2 m wide. Up to seven lattice rows enter per 562.5√2 m of travel, or **7.04 groups/s** sustained. An axial line can reach 7.11/s. |
| Vertical dive over a four-way road junction | Each corner is 44.2 m away horizontally. Height falls from 999.0 to 235.9 m in **4.63 s** at the specified speed. All 32 jobs share one deadline. Two waves at the observed 2.21 s tail plus 250 ms fetch already take **4.67 s** before warm-up. This is a stress case, not an observed miss. |
| Diagonal at 750 m, then dive | Speed is 225 m/s. The strip is 2√(1,000² − 750²) + 500√2 = 2,030 m wide. Six rows fit at a half-row offset, giving **13.58 groups/s** if all candidates compile. None draws live during the skim. |

**Fix.** Keep 1,000 m for ordinary discovery, 240/160 m for blending, 16 async jobs maximum, one start and one hidden draw per frame, 192 retained groups. The 21 nominal candidates already use 168 slots at eight each. Target four groups per zone across all passes. Prioritize earliest reachable 240 m deadline, drop stale queued work and throttle speculation. Test **8 starts/s sustained with urgent bursts**. Even 9/s uniformly spaced finishes job 32 at 0.25 + 31/9 + 1.1 = 4.79 s before warm-up.

For eight-group zones, also scan world bounds along the dive and request urgent work **5.35 s ahead** (about 1,250 m on a vertical dive), without warming that entire radius. Count busy slots, evictions, fetch and completed hidden draws. Admit eight only after cold corner dives, skim-to-dive turns, diagonals and reversals pass with zero late groups and §2 cadence. Otherwise reduce cooked group cost or count.

Step 1 must measure visible presentation. The 181/29,092 headless timer gaps are not display misses. Starts reached 2.4 ms p99 in some runs against 0.5 ms for all loading. Include starts and completions in the 3 ms CPU trace. A hidden draw hides first use only if it also leaves the displayed frame on time.

## 2. The 1,136 total adds up, but permanent data already overflows its row

**Evidence · §§4, 7–8, [prior accounting](codex-plan-review.md) and [mover estimates](movers.md).** Use MiB throughout. The five rows sum to **1,136 MiB** of managed pools. The old world records take 31.641 MiB. Two 128-byte tracks and one 128-byte light per cell bring that to **34.04 MiB** before extra spaces, paths or upgraded silhouettes. Even tracks alone break 32 MiB. One extra 16 KiB page per unique cell costs **102.52 MiB**. The repeated world's 3 MB download estimate cannot price unique roots.

**Fix.** Have the world cook emit exact pinned bytes and wire bytes for each run. Start with **40 MiB** for records, tracks and lights, **1,144 MiB** managed, and charge enhanced meshes to pinned page slots. Reject any overflow. Charge tables once wherever they live. Replace “nothing is allocated” with fixed engine pools plus bounded browser resources. Measure render targets, host memory and pipeline churn separately. The 77–96 MB estimate for 192 groups extrapolates from 96 retained. Run the hour with 192.

## 3. The 768 MiB pool can fail on point width alone

**Evidence · §§6–7 and [first review model](codex-plan-review.md).** The 85% ceiling is **41,779 of 49,152 slots**. Repeating the old calculation with full 64-point, 96-triangle clusters gives the following sensitivity before extra pinned shapes, tracks or transition overlap.

| Bytes per point | Triangles per page | Estimated slots |
| ---: | ---: | ---: |
| 20 | 768 | 24,741 |
| 32 | 576 | 31,798 |
| 40 | 480 | 36,580 |
| 48 | 384 | 45,011 |

These are uniform-width scenarios using the old room mix. [Nine Dragon V1](zone-samples.md#52-size-limits-v1-doesnt-fit) alone is estimated at 31,000 pages for the whole fine mesh. Its simultaneous cut is unknown.

**Fix.** Keep distant points at 20 bytes including baked attributes. Put extra near attributes in separately charged streams. Replay actual packed pages including padding, pinned roots, parents, incoming children, swept movers and slots awaiting reuse. Require the worst nine neighbours and all nine floors to fit below 41,780 slots. A file-size warning cannot enforce this.

## 4. Texture demand and pose uploads have no common budget

**Evidence · §§6–8.** Four 70 MB texture sets exceed 256 MiB, though the visible fraction is unknown. Screen-only requests miss instant turns. At 4,000 × 48 bytes, poses cost **192 kB/frame**. If they share 512 KiB, only **20 full pages/frame** remain. Geometry demand alone peaks at 476–656 kB/frame near **5 km** in the [dive model](codex-plan-review.md). Slowing the final approach misses that peak.

**Fix.** Trial ASTC 4×4 with 120² useful texels and four-texel gutters per side. Each 128² physical tile costs 16 KiB, giving **16,384 slots**, provisionally **13,926** at 85%. Pack and pin mip tails. Count baked maps, normals, masks, filtering neighbours, atlas waste and staging. Require declared UV bounds or a bounded resident set for procedural reads. Prefetch all turn directions by first visible use. Replay real tile IDs and geometry together at fixed speed, with zero missing required mips. Evaluate distant tracks on GPU from the clock or explicitly budget pose transfers separately. Measure total transfers against 0.5 ms. Move work earlier where queues peak.

## 5. Nine skies need space IDs and a bound on moving shader owners

**Evidence · §§3, 6, 8.** Even ±310 m footprints leave 2 × 562.5 − 620 = 505 m between alternate cells, greater than the 480 m live diameter. That bounds static owners to four. Cross-border tracks can invalidate it. Four owners could expose **36 spaces**. A zone ID cannot select a floor's sun or resolve sky through an opening.

**Fix.** Carry a space ID per cluster or instance through baking, lighting and the optional screen pass. Use indexed light rows and one depth-masked sky composite with explicit opening ownership and road blends. Test stacked views from above, below and outside. Share pipelines across spaces. Count all state and shadow variants within eight per owner, **32 live groups total**. Check displaced swept bounds against the four-owner limit at cook time. Reassign crossing draws to a shared engine path where visually equivalent or reject the layout.

## 6. Raise authoring limits while bounding the emitted group

**Evidence · [shader census and timings](custom-shaders.md).** The live Nine Dragon piece has median 269 and maximum 4,052 nodes, distinct from V1. Of 638 room programs, 128 reference over eight textures. Texture bindings, sample calls, graph nodes and arithmetic operations are different costs. Eight 600-operation functions compiled at **3.9 groups/s**, below diagonal demand. The 638 include non-world passes. Sky Reach has 25 world programs out of 61.

**Fix.** Yes to checked WGSL function nodes in the build-time graph. Require pure typed functions, engine-provided resources, no bindings, writes, discard, depth or recursion, constant loops ≤16, validated derivatives and priced expanded code. Keep shipping import ceilings of **4,096 nodes, 16 textures, 8,192 weighted cost**. Retire my 160/4/128 hard limits. Target 600 optimized nodes and eight textures per function, one exceptional 1,200/16, **1,200 nodes and 64 KiB per group**. Price actual samples separately. Gate final output on cold compilation, GPU timing and animated bake parity. Split, simplify or fail with a source location. Remove §12's automatic limit increase.

## 7. Correct the triangle baseline before setting the far-view gate

**Evidence · §8 and [prior review §§4–5](codex-plan-review.md).** The level 90° example gives 1.903M inside 16 km **plus 0.225M**, or **2.13M total** before culling. The separate 25 km overhead view costs 1.53–2.59M with one eighth upgraded Sky. Neither includes all new crowns, floors or movers.

**Fix.** Budget those views separately. Report candidates, surviving triangles, list bytes, draws and GPU time at 16/24/32/45 km and during a dive. Require the 1.7 px rule and 2M drawn together. Any emergency coarsening fails the run.

## 8. Split step 2 and move the format freeze

**Evidence · §§5, 7, 10, 12.** Step 2 promises full-load timing, real layout replay and distant model selection before the first end-to-end cook in step 3. One V1 floor in step 4 cannot validate nine visible spaces. Preloading the whole unique world for the pop test exceeds the pools.

**Fix.** Step 1 adds a Mac WebKit capability check. Step 2 uses a prepacked three-level island edge, forced arrivals, reversal and slot reuse. Test a grove and one animated baked/live blend as isolated fixtures. Build the replay reader alongside it. Step 3 cooks Glowfen and starts real traces. Step 4 adds one detailed V1 floor, all nine coarse floors and openings, a crossing track and an 81-cell replay including the worst nine. Freeze only after those checks and full-load timing pass. Keep 729 and 6,561 for step 5. Compare streaming against an offline, fully resident **per-frame cut** at identical pose and clock. Keep the full Mac-only phone checks in step 8.
