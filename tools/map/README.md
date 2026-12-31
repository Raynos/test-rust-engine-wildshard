# The map's pictures

What the map (`web/map.js`) shows of a zone is made here, once, from the zone's own file, and needs no graphics card:

    cargo run --release -p format --example above -- out/above <large files>/*.wshard
    node tools/map/pictures.ts out/above

It reads the file as `cook` writes it (`<zone>.large.wshard`), before `cook renew` packs it for the page; a packed one ends
with "Version". `cook back zone.wshard <folder>/zone.wshard` turns a finished file into one it reads, so nobody cooks twice for
a map. The file's name has to be the zone's.

The first line looks at each zone from straight above and writes what it sees in columns of 27 cm: colour, slope,
height, light. The second gives it sun from the north-west with real shadows, and writes

- `menu/above.webp` in the zone's folder, 512 x 512, all ten under 1 MB together (more is an error);
- `map.txt` beside it: the zone's colour, its roads, how high things stand and where one can stand. `wshard traits`
  takes it along as `name.map`, and `tables` puts all of them into `world.map`, which the page asks for.

The roads come from the zone's own list, `zones/<zone>/roads.txt`:

    road Kings Road | 5.2 | 0,0 42,5 92,-5
    none | one wades through shallow water; nothing is built or trodden there

`node tools/map/roads.ts [zone...]` puts a changed list into `map.txt` without drawing anything. For eight zones
`tools/map/from-room.ts` writes the list from the room's own table of roads. A zone without a list keeps the routes of its
cooked file (`zone.route`). `tools/map/roads.test.ts` fails when a zone has neither roads nor a `none`, or when `map.txt` and
the list differ.

Run both again when a zone looks different or things in it moved.
`map.txt` says which `fingerprint.json` it belongs to, and `tools/world/test/rooms.test.ts` fails when that is another
one. So: cook, commit the fingerprint of that build, then draw the map from the cooked file.
`--big <folder>` also leaves 1024 x 1024 PNGs. `cwebp` has to be there (`brew install webp`).
