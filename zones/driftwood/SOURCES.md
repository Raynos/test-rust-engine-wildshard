# Where Driftwood's files come from

The room is `driftwood-clean-room` at commit `aaaeff5`. Its world code is copied
into `src/room` by `tools/import-room.ts`; `source.json` lists every file.

The Deep's newer places are from the room's commit `e07dcadb`: the files in
`src/room/render/deep`, and the lines that call them in `sites.ts`,
`sitesDeep.ts`, `scatter.ts` and `models/kit.ts`. They were copied by hand, so
running `import-room.ts` again would undo those lines.

Two changes in `src/room/render/terrainMesh.ts` are the zone's own, marked
`zone:`: shelves are gathered for `src/ledges.ts`, and steep faces outside the port
keep round normals.

## Files kept here (`assets/`, same paths as in the room)

| Files | Origin, as the room states it |
| --- | --- |
| `public/models/kit/*.glb` | the room's own Blender scripts |
| | (`tools/blender/sets`) |
| `public/models/kit/*.atlas.webp` | baked by the same scripts |
| | (`tools/blender/lib/bake.py`) |
| `public/tex/cumulus.png` | painted in code (`tools/sky/cloudAtlas.ts`) |
| `tools/tex/tiles/*.webp` | painted with an image model from the prompts |
| | in `tools/tex`, joined by `tools/tex/bake.py` |

## Files read from the room when the zone is built

| File | Why it is not here |
| --- | --- |
| `public/models/kit/port.glb` | over 3 MB; same origin as the other kits |

Every other picture (noise, the net of light, foam, leaves, the shore, shade,
lamps, the sky) is made in code by the build.
