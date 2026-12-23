# Why a hidden crown can turn into a green sheet

**A shader that hides geometry by setting alpha to zero can lose that decision as the engine fades to painted colour.** In the rel25 return film a green sheet retreats and exposes a dark fork in a single recorded interval. Flying backwards, the sheet covers the trunk. A smooth geometry slide cannot prevent this.

## Two rays through the right edge

I matched all 313 return poses from engines `17aacb66` and `5634f799` (rel25, `d073d961`). These are zero-based scenario frames and raw 1,496 × 752 pixels from the top left. Each 1/30 s interval spans four renders. Green is the measured 8-bit channel at the same pixel in successive pictures.

| Return frames | Pixel | Green, online | Green, rel25 | Nalati model / group | Ray hit | Predicted cut |
|---|---|---:|---:|---|---:|---:|
| 892 → 893 | 1464, 307 | 118 → 117 | 133 → 49 | 15 / 132 | 78.40 m | 78.97 m |
| 922 → 923 | 1452, 362 | 110 → 108 | 140 → 49 | 12 / 143 | 86.61 m | 86.54 m |

I intersected pixel-centre rays at the second pose with decoded, transformed triangles from `play3-25`. Both hit masked far crowns in batch 224. The distances use full, still geometry and omit wind, morph and raster sampling. They locate the material near the predicted cut, without identifying the exact render that crossed it.

## How the mask fails

At `d073d961`, `zones/nalati/src/convert.ts:29,93–100` adds a second crown. Its live shader sets alpha to zero inside 170–187 m (`shaders/plants.ts:46–48`). The painted path gets opacity from vertex or instance alpha (`crates/gpu/src/wgsl/entry.wgsl:86–93`, `shade.wgsl:198–205`). On the leaves this is one. The engine mixes **both colour and alpha** before discarding pixels below the mask cutoff (`crates/gpu/src/wgsl.rs:109–140`).

For live radius F and distance d, the resulting alpha is `smoothstep(2F/3, F, d)`. The authored .42 becomes 107/255 (`crates/client/src/zone.rs:816`). The sheet therefore writes colour and depth from about **0.8154 F**, well inside the intended exclusion. Here F was `0.24 × 1504 × 0.8660254 / 1.7 × min(land, copies)` (`draw.rs:813–832`). The two quality factors were .5267 and .5772. Online's smaller radii left the sheets opaque at both poses.

## What to change

Removing the duplicate crown fixes this asset. For any masked material, preserve authored coverage independently of the colour blend, including when only painted data is resident. Give replacements a gradual coverage transition. Widening the colour blend alone still leaves a binary cut. Test a masked card in front of a contrasting fork, sweep distance and quality both ways, and verify that hidden pixels never write depth over the fork.
