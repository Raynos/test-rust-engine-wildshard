# probe: what a camera needs of 6,561 different zones

Counts what the streaming design in [big-streaming-opus.md](../../docs/research/big-streaming-opus.md) is built on,
from cooked files and without a graphics card. The files are laid out as 81 x 81 zones, and no two zones share
anything, even where the same file stands twice.

```sh
cd tools/probe
cargo build --release                        # its own workspace: nothing here touches the engine's build
F=$(ls ../../out/v2/roads/look/*.wshard | grep -E '/[a-z-]+\.wshard$')
target/release/win $F                        # about 2 minutes on 4 cores
```

| Program | Says |
| --- | --- |
| `need [--q x]` | pages, bytes, tiles that a flight touches by today's rule |
| `floor` | the ladder: all directions, by how many pixels wrong |
| `coarse` | what the ladder's bytes are made of |
| `wide` | how wide groups' boxes are against their own points |
| `tight` | the ladder with boxes, with balls, with own points only |
| `close [--least px]` | the ladder with own boxes that never leave a parent out |
| `seats` | how far out a zone's parts matter, and who gets a seat for its tables |
| `middle` | one coarse version of each zone, loaded whole |
| `seen [--q x] [--fly]` | pages and clusters that win a pixel |
| `win` | from the ladder to full detail, by six ways to ask "seen" |
| `turn` | a turn of 180 degrees, and out from behind a wall |
| `again` | how long a group is out of sight before it is seen again |
| `line` | what a flight sees for the first time, by pixels wrong |
| `score` | one number a group to order the line |
| `round` | how alike the views from one block are |
| `tiles` | texture tiles and near pages of what is seen |
| `heads`, `tree`, `pack` | size of tables, far shapes and smaller pieces |

`seen`, `win`, `turn`, `again`, `line`, `score` and `round` draw in software, at 3456 x 2234: `src/draw.rs`. Leaves
and glass never hide anything there, and count as seen where they are in front. Grass and movers are missing. `seen`
leaves out the pages that hold only the places of copies, about 6,000 in view near the ground.

- **`store/run.sh result.jsonl /some/new/folder`** times Chrome's stores: private files, Cache API, IndexedDB, HTTP
  ranges. With `par.html` as third word: one to four workers. "Cold" empties the system's cache of the profile's files.
- **`store/card.sh result.jsonl /some/new/folder`** times the way to the card and back. It waits for its turn at the
  card. Both leave a profile of 1 to 3 GB behind: delete it.
- **`quiet/quiet.ts`** says whether the card's times of a visit count: awake at least 99 % of the time, its clock within
  5 % for old and new at the same place, the empty scene within 10 %, and nobody else drew. Its first lines show how to call it. It prints times as they
  were measured. Test: `node --test tools/probe/quiet/quiet.test.ts`. Only for Macs with Apple's own chip.
- **`crowd.ts`** says what 200 other people cost the card, half of them riding, in Glowfen and in the village. Its first lines show
  how to call it. It takes a turn at the card.
- **`unpack/`** times unpacking in WebAssembly:
  `cargo build --release -p unpack --target wasm32-unknown-unknown`, then
  `node unpack/unpack.mjs target/wasm32-unknown-unknown/release/unpack.wasm $F`.

The requests a second in the report came from a counter added to the engine's own `replay` for one run. It isn't here.
