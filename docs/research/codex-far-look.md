# Far paint · choose selective charts

**Pick D. Chart signs first, then bright wall patches.** Keep filtered point colours everywhere. Retain the 160–240 m blend and existing baked pipelines. Let the cook select patches by visible error, with no work for authors.

## 1 · What deserves a tile

The supplied headless probe sampled 4,096 spots per material. Even after splitting every long edge, the area over **25/255** off was **61% for Nine Dragon signs**, 3% for façades and 0% for its ground. Sky Reach ground was 1%, village ground 4%. Keep most ground on points and test road markings separately. Protect bright windows by local contrast even in mist. Sky canopy (29%) is double-sided masked geometry and wind (41%) is additive. Compare both composited over light and dark backgrounds before allocating tiles. Test village fields separately.

**Correct the probe first.** At 60° vertical, one central pixel at 240 m spans 2 × 240 × tan(30°) / 2,234 = **0.124 m** (0.141 m at 1,964 rows). In `zones/nine-dragon/viewer/detail.js`, 1000.5 already divides focal length by the 1.7 px error allowance. Using it as focal length gives 0.240 m. The probe also passes 400 m for every shader distance and ignores alpha. Use 1,934.7 px, actual distance and coverage. The reported 113M texels for all façades and signs becomes **420M** at one texel per pixel before packing. The ranking is useful. Rerun before sizing.

**Measured geometry, estimated costs.** I summed transformed triangle areas in the three travel packs. Each row prices charting that entire subset before selection. MiB is extra ASTC download before Zstd. UV pages are raw byte equivalents for four bytes per source point, excluding splits, levels, targets and repacking.

| Surface | m² | m/texel | Tiles incl. mips | MiB | UV pages |
| --- | ---: | ---: | ---: | ---: | ---: |
| Nine Dragon signs | 197,455 | .25 | 1,423 | 22.2 | 30 |
| Nine Dragon vertical walls | 5,205,305 | .50 | 4,468 | 69.8 | 40 |
| Sky Reach canopy | 173,414 | .25 | 368 | 5.8 | 111 |
| Village ground | 277,370 | .25 | 588 | 9.2 | 65 |

I rounded 29,990 signs and 40,580 walls to four-texel blocks, added four texels per side and assumed 85% packing. Others assume 70% useful area, optimistic for fragmented leaves. Allow 4/3 for mips, 120² usable texels per 16 KiB tile. Four complete wall sets exceed 16,384 slots. A 0.5 m wall grid costs about 35,584 geometry pages at 20 bytes plus two four-byte triangles per sample. Extending live shading to 500 m admits nine zones at a cell centre, up to 72 groups, 4.5–6.5 s cold at the busy Mac's 11–16/s.

## 2 · Build one path

1. **Bake interiors.** Keep `scene.rs::cut_edges` for light and broad changes. Its five rounds of midpoint tests above 3 m can miss whole windows. In `look.rs` and `evaluate.rs` sample stratified triangle interiors with true gradients, placement, space and seed. Accumulate area-weighted premultiplied linear radiance and coverage for fallback points and parents. Test decoded charts at .5, .25 and .125 m against held-out views and times. Keep the coarsest passing choice. Report any unrepresentable material with a comparison image.
2. **Map once.** Grow large low-stretch islands on the finest surface. Unwrap overlaps and repeats separately from author UV. Use existing `TMIP/TSEG/TEXD`, scaled linear RGB including emission and A for coverage. Filter islands separately, dilate four texels, copy neighbours into tile gutters and stop before mip bleed. Share only placement-invariant bakes. Map model and placement to atlas ID in a sparse table, passed through `SeenRow.spare`. World-dependent copies need distinct content with identical layout or passing point means.
3. **Keep correspondence.** Version a reserved `PageHeader` word as offset to optional u16×2 chart UVs after triangles, including ghosts. Zero offset means absent. Reserve (0,0) for uncharted triangles. Keep point words 2 and 4. In `mesh.rs::baked`, `dag.rs`, `simplify.rs` and `pages.rs::Targets`, preserve chart identity through step 4, lock seams, match targets on chart UV too and morph with the existing weight. Fade to matched means over 320–480 m. Delay the first seam-breaking join until the fade ends. Its world error floor is 1.9 × 480 / 1000.5 = 0.912 m. Propagate parent bounds and charge extra pages.
4. **Shade once.** In `wgsl/entry.wgsl` and both paths of `wgsl.rs::group_under`, mix shaded points, chart and live light by distance before common fog, respecting `NO_FOG`. Keep one coverage decision. Trilinear costs two bilinear reads per charted fragment, 15.44M per fullscreen layer. Keep movers. Fit shared clock-driven sway and glow where possible, otherwise fade to the temporal mean. Nine Dragon embeds flicker in finished RGB with zero explicit glow. Static charts cannot preserve arbitrary time or view dependence.

**First rejection test.** Force live, points and decoded charts at identical poses on a neon sign and wall. Pause, reverse through both fades and replace a parent. Reject lost lettering or window contrast, seams, flashes or over 2% mean luminance drift. Prefetch all directions before first chart weight and pin both mips through reversal. Replay a 100 m/s turn and dive among nine heavy neighbours in the unique grid. Fail on late tiles or exceeding 16,384 combined tiles, 41,779 pages or 4 ms GPU. No render or residency pass is claimed.

## Corrected measurement (Opus agent, 03:50)

This replaces the probe numbers quoted in section 1. Pixel size, distance and coverage are fixed,
and the engine's fog is in. Share of area more than 10, 25 and 50 of 255 off at 240 m, with every
edge over 3 m halved, so the real cook is a little worse.

| Surface | 1000 m2 | 240 m | 1,000 m |
| --- | ---: | ---: | ---: |
| Nine Dragon, signs | 197 | 95, 72, 33 % | 81, 42, 8 % |
| Nine Dragon, walls | 6,260 | 11, 3, 1 % | 9, 2, 1 % |
| Nine Dragon, ground | 2,559 | 5, 0, 0 % | 5, 0, 0 % |
| Sky Reach, canopy | 162 | 75, 52, 40 % | 51, 32, 21 % |
| Sky Reach, ground | 1,138 | 15, 2, 0 % | 3, 0, 0 % |
| Village, ground | 277 | 14, 4, 1 % | 10, 2, 0 % |

Most of the canopy's error is its shape, not its colour. Hidden surfaces are counted too.
