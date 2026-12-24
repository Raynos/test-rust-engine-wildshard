# The map's pictures

What the map (`web/map.js`) shows of a zone is made here, once, from the zone's own file, and needs no graphics card:

    cargo run --release -p format --example above -- out/above <shard files>/*.wshard
    node tools/map/pictures.ts out/above

The first line looks at each zone from straight above and writes what it sees in columns of 27 cm: colour, slope,
height, light. The second gives it sun from the north-west with real shadows, and writes

- `web/menu/above-<zone>.webp`, 512 x 512, all ten under 1 MB together (more is an error);
- a block in `web/map.js`: each zone's colour, its roads, how high things stand and where one can stand.

Run both again when a zone looks different or things in it moved. The block in `web/map.js` belongs to the tool.
`--big <folder>` also leaves 1024 x 1024 PNGs. `cwebp` has to be there (`brew install webp`).
