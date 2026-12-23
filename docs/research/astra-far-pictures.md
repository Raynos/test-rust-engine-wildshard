# Pictures for distant trees

**Try one 512² sheet per zone kind. Limit projected area.** Nalati’s `trees-far.bin` spruces use three bent planes plus stem, 28–36 triangles. Only 28–33% of spruce texels pass 107/255. Two crossed rectangles cost four triangles. Three equal-height strips per plane cost twelve and cover just **49–56%** of those rectangles, enclosing passing texels with 2.5% width padding per side.

**Geometry at 330 m.** I decoded `play3-27`, selected groups with error × largest copy scale × 1,000 > 330 and excluded replaced clusters. Counts precede culling and exclude near overlap, separate trunks, giants and saplings. `fill.wgsl` writes 12 index bytes/triangle.

| Far forms | Copies | Triangles now | At 4 / 12 each | MB writes saved/frame |
|---|---:|---:|---:|---:|
| Pine Hollow adults | 3,702 | 209,110 | 14,808 / 44,424 | 2.33 / 1.98 |
| Nalati | 1,743 | 109,888 | 6,972 / 20,916 | 1.23 / 1.07 |
| Driftwood palms + crowns | 51 + 127 | 53,604 | 712 / 2,136 | 0.63 / 0.62 |

**Zero download or pool savings with fallback.** Shared cluster, point and triangle records total 0.014/0.021/0.310 MB respectively. ASTC 4×4 RGBA with mips at 512² or 1024×512 adds 0.350 or 0.699 MB/kind. At 10/64 layers reserve **3.33/21.34 or 6.67/42.67 MiB** before alignment.

**Overdraw.** 5k–20k random-yaw crosses, 40 px tall on desktop, width ⅜ height. Each tests `4/π × ⅜ × height²` pixels before clipping or depth. Halve for individual quads. **Multiply by nine at 120 px.**

| Same view | Million tests | Screens | Illustrative ms |
|---|---:|---:|---:|
| 3456 × 2234 | 3.82–15.28 | 0.49–1.98 | 0.76–3.06 |
| iPhone 17 Pro, 1805 × 830 | 0.53–2.11 | 0.35–1.41 | 0.26–1.05 |

Offline scenarios assume 5/2 billion tests/s respectively. Only the desktop assumption has a [rough full-screen reference](custom-shaders.md#drawing-it). Neither device was timed here. At 720 rows expect 0.40–1.59M tests. Portrait at 1805 rows costs 4.73× landscape for equal counts.

* **Draw.** Move the shared two-sided forward mask list after opaques. Visibility also needs alpha before writing IDs. Alpha-test before lighting, discard holes, write reversed depth. Exclude from `cover.wgsl`. Discard can delay phone depth writes. Keep 1× phone, 4× desktop where enabled. MSAA misses interior cutouts. Avoid alpha-to-coverage because output alpha carries the grade.
* **Cook.** Mark rigid cards. Preserve MASK and UV through `mesh.rs::baked`. Skip simplification, closing and merging. Dilate albedo into gutters, preserve cutoff coverage after ASTC decoding per mip, filter trilinearly and clamp before bleed. Round crown normals for both faces. Apply zone sun, instance light, tint and fog.
* **Transition.** Copies have 96 seats versus 24 material seats. Index one texture array by seat, validate its generation. Keep geometry until ready. Use one reversible, rate-limited weight per foot and complementary fixed pixel thresholds across draws. Return to geometry before eviction, merging or steep views where vertical cards vanish. Pin outgoing data through zero weight and GPU completion. Never [mix opaque alpha into holes](codex-mask-jumps.md). Animated hashes shimmer. Even fixed dissolves switch individual pixels.

A 100-triangle opaque outline avoids discard but costs 370k/174k/18k triangles. Extending live masks to 500 m covers 4.3× the 240 m disk or 31× at 90 m. It still needs shader owners, UVs, near pages and tiles, then hits the same cutoff.

**Trial.** Replay one spruce stand, current versus 4 and 12 triangles, alternating order on both devices at 5k/20k. Approach, retreat, turn, fly overhead and delay the sheet. Reject holes, shimmer, motion-corrected branch jumps over 2 px or added p95 GPU time over 0.5 ms.
