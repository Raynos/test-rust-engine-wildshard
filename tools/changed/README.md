# changed

What a change to a zone's source did to its pack, before anybody cooks it.

    node tools/changed/changed.ts <last pack> <new pack> [--rows 12] [--skip <names>] [--wanted <names>]

- **Pictures:** every painted picture against the last pack's, byte for byte. For one that
  differs: how much of it is darker or brighter, and by how much along its four edges.
- **Surface:** every drawn triangle of 1 dm2 or more that only the new pack has, by thing and
  place, and how much of it faces up or sideways above the land.

It ends with 1 if a picture differs or a place shows 1 m2 or more. `--wanted` takes a pattern
of names that were meant to change, `--skip` leaves things out of the count of surface. A
thing that was only moved counts as new. It doesn't see a shader's own code, nor colours
stored on points.

**Roads first.** A zone's build doesn't add its half of the roads, `tools/world/world.ts ring`
does. If a pack lacks any of the 28 pieces that every zone gets, `changed` ends with 3 and
compares nothing, and no flag gets round that. The same check by itself, for any number of
packs, ends with 1:

    node tools/changed/roads.ts <pack> [<pack> ...]
