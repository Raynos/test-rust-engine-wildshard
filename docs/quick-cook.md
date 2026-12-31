# Cooking again after a small change

> Written by: Claude, 2026-12-27.

## Look first, cook later

    node packages/sdk/src/cli.ts look <zone> --at x,z

builds the pack, cooks only what lies within 60 m of that place and writes
`out/<slug>-trial.wshard`. Put it in the server's data folder and open the page with
`?zone=<slug>-trial`: one starts at that place. `--reach 120` takes more, `--at x,y,z` says
how high one stands, and `--pack <file>` takes a pack that is there already.

- **As in the zone:** materials, shaders, water, plants, and light. The whole zone throws
  its shade, also what isn't in the file.
- **Not as in the zone:** all that is further off is missing, and the coarse shapes that one
  sees from afar are made from this piece alone. Don't judge distance, size or speed by it.
- **It can't slip into a release.** The file says of itself that it is a trial. `cook check`,
  `cook renew` (without `--trial`) and `cook world` refuse it.

## The store

The cook keeps what it has finished in the folder that `COOK_STORE` names, and takes it from
there next time. The SDK sets it to `out/store`; whoever calls the cook by hand sets it. Each
piece is known by a hash of all that it is made from, and of the code that makes it, so
nothing has to be thrown away after a change of the code. The file is the same to the byte
as without the store.

| What changed           | What is made anew                          |
|------------------------|--------------------------------------------|
| a mark, a spawn        | no shapes and no light                     |
| a picture              | its tiles                                  |
| a shape, a copy        | it, the groups beside it, light it touches |
| a colour on a material | the groups that wear it                    |
| the sun                | all light, and most shapes                 |

A colour changes shapes because the coarse steps carry it in their points, and keep what
differs in colour.

Measured on Nalati (27 December, 4 cores each, first cook alone, seconds), every pair of files
the same to the byte:

| What changed | With the store | Without |
|--------------|---------------:|--------:|
| a mark       |             33 |     364 |
| a colour     |             25 |     269 |
| a copy moved |             32 |     255 |
| a picture    |             38 |     203 |
| a shape      |             67 |     231 |
| the sun      |            206 |     206 |

The cooks without the store shared the machine with others, so their times scatter. Signal Dunes
is larger: 58 against 370 for a moved copy, 89 against 573 for a shape.

- Several cooks may use one folder at once.
- At 4 GB (`COOK_STORE_GB`) the files that nobody has used for longest go.
- The folder may be deleted at any time.

## Is the pack itself shut?

    cook holes <pack>...

says in a few seconds whether the zone's own shape is shut at the line 250 m out, where the road
ring begins, before anything is cooked. It names each hole with side, place, length and height,
and judges as the border proof does.

| Word       | Ends with | What it means                                |
|------------|-----------|----------------------------------------------|
| SHUT       | 0         | nobody looks through at that line            |
| HOLE       | 1         | a piece is missing or turned the wrong way   |
| NOT JUDGED | 3         | nothing lies beyond the line, so no ring yet |

`rounded shut` asks the same first and stops at a hole: no cook can shut what the pack leaves
open. Only an opening that is meant may stay, with its reason in the zone's own file:

    defineZone({ slug: '…', open: [{ side: 'west', from: 20, to: 32, why: 'the river' }] }, …)

## Borders that open

`cook <in> <out> rounded shut` looks for places where the two sides of a border part. If it
finds one, it holds the whole line on both sides and makes the detail tree anew. Light,
models and solid ground stay as they are. See `crates/cook/src/rim.rs`.

## A wall that nobody stands before: `calm=`

The cook cuts edges longer than 3 m where the look changes along them. The painted look needs those points, and it
begins far off, but they lie in the finest step, which is drawn close by. For a wall that falls away below a zone's rim
that was 6 MB: 36,000 triangles became 624,000. `calm=<how the shapes' names begin>:<metres>[:<below this height>]`, any
number of times, cuts these shapes from so many metres on. Where such a shape ends or meets another one, both sides are
cut as ever, so no slit opens. Without it a cook writes the same bytes as before. The file's head says that it was used.

## A road round open air: `ring`

A zone of islands has land that doesn't reach the road at its border. In the last shape, which has 156 points for all,
the road's inner edge may then shrink to one point, and the road closes over the whole zone like a lid. `ring` holds the
place nearest to each corner of the cell on every such inner edge, so it stays open, and all other places on that edge only
slide along it: across the road to its outer edge would pinch it shut there. The outer edge lies on the cell's border, which
is held in every cook. Only the last shape changes and the slide into it, all finer steps are the same. Without it a cook writes the same bytes as before. The file's head says
that it was used. A zone whose land reaches the road has no such edge, and `ring` does nothing there.

## Whether the last shape has room: `cook far`

A zone's last shape has 156 points for all. One that can't be brought down to them has no file, and in a large zone the cook
used to say so only after all its models. `cook far <in>` makes that shape alone, from the land and what merges with it, and
says whether it has room. A zone from which more than 1,500 shapes leave is asked before each cook.

## A zone of thousands of small things: `single`, `posts`, `far-grid=`, `lists=`

A dense city has thousands of shapes that leave on their own. Four words are for such a zone. The file's head says which were
used, and without them a cook writes what it wrote before.

- **`single`:** what leaves, fits a page and has at most 5,000 triangles in all its copies gets its finest step alone. Its
  coarser ones cost bytes and pages, and it's gone before they would save much.
- **`posts`:** what stands upright under something large stays as long as that, up to the step for 2 km, however slim it is.
  Else the posts under a roof go first, and the roof hangs in the air. It adds triangles far away; count them.
- **`far-grid=8`:** what stands in from afar has its places in steps of 1/256 m. 6 to 13, for 1/64 to 1/8192 m.
- **`lists=0.75,0.15`:** how wide a list of copies may be, as a share of the distance where they are gone, and what one more
  copy may cost, in pages. These two are the usual ones. They count only in a zone of more than 1,500 shapes that leave.

## Where `renew` says that a cluster gets other lamps: `spare`

The first eight lamps that reach a cluster's ball light it, and `renew` writes each ball anew. Where many lamps hang close together
it needs room for one point more to keep the same eight, and a cluster of 64 points has none. `spare` cooks no cluster fuller than
63. Pine Hollow is cooked with it. It costs less than half a percent of the file.

## Things that share a shape: `alone`

Small things that stand once, close together, and leave at about the same distance become one shape, which saves a page for
each. Where a pack's things lie in blocks already, that can cost pages instead. `alone` leaves each by itself, and the file's
head says so. The variable `COOK_ALONE=1` does the same, also for `renew`, which has no words.
