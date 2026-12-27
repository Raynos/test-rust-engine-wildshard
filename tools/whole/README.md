# whole: is everything of a zone's source in its cooked file?

```sh
cargo run --release --manifest-path tools/whole/Cargo.toml -- out/play/*.wshard
```

`zones/<zone>/whole.txt` says what has to be in the file. The check reads it, and the zone's fingerprint, as they were
committed last (`--here`: as they lie in the folder), and opens the cooked file in its old or its new form. It fails if

- the fingerprint has a space or a mover that `whole.txt` doesn't name: the list has not kept up with the source;
- a space or a mover of the list isn't in the file;
- a named place has no floor, or lies in another space;
- somebody on foot can't get along a walk, there and back.

It ends with 0 if all is there, 1 if something is missing, 2 if a file can't be read. `tools/pages/publish.sh` runs it
over the ten files before it uploads anything.

**It needs the zone's travel version:** `zones/<zone>/fingerprint.travel.json`, which `wshard build <zone> --variant travel`
writes. A zone without one, such as Glowfen, needs `zones/<zone>/fingerprint.json` instead: `wshard build <zone>` writes it
as `fingerprint.full.json`, so give it that name.

The file has to be called `<zone>.wshard`, or `<something>-<zone>.wshard`. `build` calls it `<zone>.travel.wshard`, so copy
it to its plain name in another folder first, or the check says "no zone on main is called <zone>.travel".

`--long` lists every fault and searches much longer for a way before it calls one blocked. `--held` says where something
held the walker up although it got round it.

## The list

```
# a note
space undercroft
mover camel 1
place Hall of Wardens | 64,-38,104 | undercroft
walk landing down the ramp to the hall | 64,-30,86.5 62.5,-30,90 62.5,-37,101 64,-38,104
```

Points are on the floor, in the zone's own metres. The walker is the page's own, from `crates/physics`. It goes straight
from point to point, a few steps round what holds it, and searches for a way if that isn't enough. It never jumps, and
doors and lifts that move aren't there.

- **After a change of a zone's rooms or movers**, `node tools/whole/names.ts out/<zone>.travel.wspack` writes the names.
- **For a new room** add a `place` and a `walk` by hand. A place ends with the name of its space, `outside` for the open.
- **Heights of a walk:** give the first point as `x,y,z` and the others as `x,z`. `whole heights <file.wshard> <list>`
  prints the walk with all heights. Put that line into the list: the check itself refuses a point without a height.
