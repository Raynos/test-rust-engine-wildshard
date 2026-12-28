# Where these files come from

All of them come out of the Cratefall clean room at the commit in `../source.json`, unchanged:
`node tools/import-assets.ts` copies them and `--check` compares them.

**Poly Haven, CC0.** The first ten were prepared by the room's `tools/tex/quarry-materials.py`;
each has a `-surface` picture beside it.

| File in `tex/`      | Poly Haven asset           | By                             |
| ------------------- | -------------------------- | ------------------------------ |
| `quarry-loam`       | Brown Mud Dry              | Rob Tuytel                     |
| `quarry-trackbed`   | Stony Dirt Path            | eye-candy.xyz                  |
| `foundry-masonry`   | White Sandstone Blocks 02  | Rob Tuytel                     |
| `foundry-freestone` | Sandstone Cracks           | Rob Tuytel                     |
| `yard-planks`       | Weathered Brown Planks     | Dimitrios Savva, Rico Cilliers |
| `hewn-timber`       | Rough Wood                 | Rob Tuytel                     |
| `yard-concrete`     | Damaged Concrete Floor 01  | Rob Tuytel                     |
| `foundry-limewash`  | White Plaster 02           | Rob Tuytel                     |
| `quarry-slates`     | Roof Slates 03             | Rob Tuytel                     |
| `woven-linen`       | Rough Linen                | colormass, Rico Cilliers       |
| `meadow-stems`      | Grass Medium 01            | Rico Cilliers, Rob Tuytel      |

In `models/world/`: `coastal-cliff*` is Coastal Cliff 02 (Rob Tuytel) and `fieldstone*` is
Boulder 01 (Rico Cilliers).

**Painted for the room with an image model**, from its `public/tex/prompts/`: `bark`, `brass`,
`cobble`, `concrete`, `crate`, `crate2`, `leaflitter`, `panel`, `paver`, `plate`, `redbrick`, `sand`,
`tile`.

**Origin not stated**: `metal` and `grassground`. The first ones were painted like those above. On
1 December 2026 the room replaced both, and nothing is written about how the new ones were made.

**Made by the room's own scripts**: `cumulus`, `baled-straw*` and `freight-standard` (`tools/tex/`),
`foliage` (`art/world/foliage.py`), `models/board.*` (`art/mounts/board.py`).

**US government surveys, public domain**: `capitan-cover` (USGS 3DEP heights and USDA NAIP
photographs) and `survey/*.bin` (USGS 3DEP heights).

**The Draco decoder** in `draco/` comes with three.js: Google, Apache-2.0.

## Read from the room, origin not stated

These are not in this repository. The build reads them out of the room's folder at the pinned
commit, and stops with a message if it isn't there (`src/files.ts`):

- `tex/highland-herbs.webp`, `tex/highland-flags.webp`, `tex/highland-tracery.webp`
- `tex/foundry-standards.webp`, `tex/quarry-pines.webp`, `tex/quarry-limestone.webp`
- `models/world/kit.glb`

One more is read the same way because it is a picture of the room itself, made by the room's
`tools/highland/bake-hall-horizon.mjs`: `tex/titan-yard-horizon.webp`, the quarry behind the
arena's windows.
