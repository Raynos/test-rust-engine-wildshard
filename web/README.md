# The page

One page, one WebAssembly file, two workers. Rust draws every frame in a worker; the page
only passes on the mouse and keys.

```sh
web/build.sh                 # builds everything into dist/ (from nothing: minutes, see below)
web/build.sh target-gpu/try  # or into another folder
web/run.sh                   # serves dist/ and prints the address
web/run.sh --port 8300 --mbps 50 --latency-ms 30   # a slower line
```

You need Rust from `rust-toolchain.toml`, `wasm-bindgen` 0.2.130 and `wasm-opt`
(`brew install binaryen`). From nothing, `web/build.sh` took about 9 minutes on 25 December 2026, with
four compilers at the lowest priority on a busy Mac: 7 to compile and 2 for `wasm-opt`. The first `web/run.sh` also
builds the server, over 2 minutes there. On a quiet Mac both are shorter; nobody has timed that lately. The server listens on this Mac only. `--data out` is the folder
it serves under `/data/`. When it says `no shared crates: world.wsworld: No such file or directory`, there is no whole
world in that folder. With `?zone=` that is harmless.

One source tree, one build folder. Cargo tells what is new by the files' times and not by where they are.
So two copies of the source that share one `CARGO_TARGET_DIR` can get each other's old parts, without an
error: a page then runs code that is in neither. Give every clone and every `git archive` a folder of its
own. `web/build.sh` warns when the last build in the folder came from somewhere else. A quick check: a zone's
`.tables` hold a fingerprint of the code, and `tools/pages/prepare.ts` stops when the page's is another one.

An address without options opens the one world, `data/world.wsworld`. `?zone=<name>` draws single
zones; see below. For that, `out/<name>.wshard` is enough, as `wshard build <name>` writes it.
Online the names of the world's files and of the tables say what is in them, such as `world-520917355.wsworld`. A file whose
very bytes were online before keeps the name that it had, such as `<zone>-50.floor`. So nobody loads anything again
that didn't change, and the page of the release before goes on finding its own. `tools/pages/names.ts` gives the names and
says how long old ones stay; a page that goes online has the list in `<meta name="made">`.
With `?mode=scene` and no zone or world the page draws a made-up test world of
12 zones: 4 million triangles, about half of
them in view, in 48 draw calls with 48 different pipelines. It is built as real geometry
pages, so shard files take the same path.

## Address options

`http://127.0.0.1:8200/?mode=scene&secs=30`

A name or value the page doesn't know is an error, so a typing mistake can't spoil a run. But if none of
the names is ours, they are ignored: others hang theirs on a shared link, as `?fbclid=…`. No report
repeats what they say.

| Option          | Default  | What it does                                   |
|-----------------|----------|------------------------------------------------|
| `secs`          | 0        | Seconds to measure; 0 never ends               |
| `overlay`       | 1        | 0 hides the numbers                            |
| `loading`       | 1        | 0: no loading screen                           |
| `menu`          | 1        | 0: no main menu. Off by itself for test tools  |
| `back`          | 0.8      | Pixels of error by which detail returns a second |
| `view`          | 1        | what is out of view gives way first; 0: all    |
|                 |          | around gives way together                      |
| `noclip`        | 1        | 0: the camera can't fly through things. Key N  |
| `walk`          | 0        | 1 starts on foot. Key F                        |
| `hero`          | `auto`   | Whom one sees from behind on foot: a name from |
|                 |          | the head of `world.traits`: `spirit`, or 0     |
|                 |          | for one's own eyes. With `auto` the spirit,    |
|                 |          | and in a zone its hero. At most three are on   |
|                 |          | the card: the spirit, and the nearest two.     |
|                 |          | Loads `data/<name>.wshero` after PLAY is open  |
| `change`        | 0.45     | seconds in which one body turns into another   |
| `crowd`         | 0        | so many made-up people around, up to 200       |
| `riders`        | 0        | so many of the crowd ride a mount, close by    |
| `names`         | 0        | `1`: the made-up crowd has names over them     |
| `aa`            | 4        | samples a pixel: 1, or 4 for smooth edges      |
| `plants`        | 1        | how far fields stay full, 0 to 4; 0 hides them;|
|                 |          | 0.35 in the low graphics                       |
| `bloom`         | 0        | 1 adds the glow round bright things            |
| `shafts`        | 1        | 0 leaves out the shafts of sun, which only a   |
|                 |          | zone that says so has; 0 on phones, where 1    |
|                 |          | switches them on. Never in the low graphics,   |
|                 |          | and none without `bloom`                       |
| `beams`         | 1        | 0 leaves out the sunbeams in the air, which    |
|                 |          | only a zone that says so has; 0 on phones,     |
|                 |          | where 1 switches them on. Never in the low     |
|                 |          | graphics, and none without `bloom`             |
| `eye`           | 1        | 0: no eye gets used to dark and bright, which  |
|                 |          | only a zone that says so has; 0 on phones,     |
|                 |          | where 1 switches it on. Never in the low       |
|                 |          | graphics                                       |
| `mips`          | 1        | 2: the low graphics mix two mips of a texture, |
|                 |          | as the full ones always do, to compare         |
| `detail`        | 1        | share of the full distance at which every step |
|                 |          | of detail is shown, 0.25 to 2                  |
| `low`           |          | 1: the low graphics, 0: the full ones; without |
|                 |          | it the menu's setting, which is low on phones. |
|                 |          | Low is `painted=3`, `density=1` (on phones     |
|                 |          | 1.5 by `phone.js`), `sun=0`,                   |
|                 |          | `floors=1`, `aa=1`, `edges=1`, `blades=1`,     |
|                 |          | `fps=60` and `ms=0`, and each of them in the   |
|                 |          | address goes before it, as it goes before the  |
|                 |          | menu's switches                                |
| `density`       | 0        | pixels drawn for one of the page's own, never  |
|                 |          | more than the screen has; 0: all that it has.  |
|                 |          | `scale` in the address goes before it          |
| `lead`          | 1        | seconds at top speed that things are asked for |
|                 |          | before they are needed. Near the ground top    |
|                 |          | speed is 100 m/s, however slowly one goes;     |
|                 |          | 0.25 in the low graphics                       |
| `swift`         | 1        | in fast flight (over 25 m/s) detail is chosen  |
|                 |          | for a picture of only this part of its height, |
|                 |          | 0.25 to 1, so that less is loaded. It slides   |
|                 |          | there and back in 6 s. 1: as when one stands;  |
|                 |          | 0.5 in the low graphics with an iPhone's pools |
| `early`         | 0        | 1: a picture is sent first, and pages for the  |
|                 |          | next are chosen while the card draws it. For   |
|                 |          | Safari, whose worker waits for the card; 1 in  |
|                 |          | the low graphics                               |
| `between`       | 0        | 2: draws the world for every second picture    |
|                 |          | only, and shows that one once more, moved to   |
|                 |          | where the camera is then. A trial, for `aa=1`  |
| `worn`          | 0        | with `painted`: 1 loads no picture that no     |
|                 |          | shader reads, and has room for half as many,   |
|                 |          | 2 no near page either; 2 in the low graphics   |
| `road`          | 1        | the ring road has its lines, ruts and kerb     |
|                 |          | stones in the painted look too, in the low     |
|                 |          | graphics and where `own` is short; 0 to compare|
| `parts`         | 0        | 1: each shader has only the parts it uses, so a|
|                 |          | release renews fewer on phones. Turning it on  |
|                 |          | renews all of them once                        |
| `bench`         |          | 180: flies three minutes by itself, and shows  |
|                 |          | what it measured. Any number: the page keeps   |
|                 |          | its last 131,072 frames and not 16,384         |
| `reads`         | 1        | the card's counts are read once in so many     |
|                 |          | pictures                                       |
| `edges`         | 0        | 1 smooths the stairs of edges in the last      |
|                 |          | step. For `aa=1`, and low graphics have it     |
| `shared`        | 0        | with `low`: 1 lets what is cut out of a        |
|                 |          | picture keep the look that all zones share,    |
|                 |          | with fewer shaders to make. A trial            |
| `own`           | 80       | so many of the zones' own shaders at once, 1   |
|                 |          | to 80; one in twelve stays free. 40 in high    |
|                 |          | graphics in Safari on phones and tablets. If   |
|                 |          | it is set, those of a zone without a seat are  |
|                 |          | dropped                                        |
| `pieces`        | 0        | 1: a page of shapes takes only as many pieces  |
|                 |          | of 2 KiB on the card as it needs, and not 16   |
|                 |          | KiB each. A trial. 2: the same, and what lies  |
|                 |          | there can be checked: `engine2.checkPages()`   |
| `painted`       | 0        | 1: the painted look also close by; of zones'   |
|                 |          | own shaders only skies and what is cut out of  |
|                 |          | a picture, as leaves are. 2: the ground's too  |
|                 |          | 3: instead what one looks through, as water    |
|                 |          | is. 4: both                                    |
| `skies`         | 1        | the sky is drawn so many times smaller each    |
|                 |          | way, 1 to 8, and then laid behind the rest     |
| `hiding`        | 1        | leave out what near ground and buildings hide, |
|                 |          | where that saves time                          |
| `hold`          | 0        | so many pictures a second to hold: it takes    |
|                 |          | the largest picture that can, at least half of |
|                 |          | the screen each way, and never under 0.8 dots  |
|                 |          | where `density` is 1 or more. 0: `ms` decides. |
|                 |          | Phones in low graphics have 36                 |
| `fps`           | 0        | so many pictures a second are enough; 0: as    |
|                 |          | many as the screen shows                       |
| `ms`            | 6        | milliseconds a frame may take on the card; 0   |
|                 |          | for no limit. The picture gets smaller first,  |
|                 |          | down to 0.7 of the screen each way, then       |
|                 |          | copies of models coarser, down to 0.85         |
| `hide`          | 0        | to find out what costs what: 1 hides the       |
|                 |          | zones' own shapes, 2 the copies of models      |
| `within`        | 0        | draws only zones so many away; 0 draws all     |
| `live`          | `all`    | Metres at which real shaders fade out          |
| `w`, `h`        | window   | Fixed picture size in pixels                   |
| `scale`         | 1        | Picture size as a part of the window's         |
| `pools`         | fits     | one of the sizes in the table below            |
| `pages`         |          | so many pages in place of what that size has;  |
|                 |          | iPhones have 8192                              |
| `first`         | 45504    | so many of a computer's pages are there from   |
|                 |          | the start, and the others with `late`          |
| `tiles`         |          | the same for tiles of pictures                 |
| `firsttiles`    | 10240    | so many of a computer's tiles are there from   |
|                 |          | the start. The others come when they fill up   |
| `late`          | 1        | a computer's last 16,496 pages come when a     |
|                 |          | zone near needs them; 0 at the start, in one   |
|                 |          | buffer; 2 in any case; 3 the card has no room  |
| `ahead`         | 4        | Frames the card may be behind, 1 to 4          |
| `loaders`       | 4        | Workers that load, 1 to 4; in Safari's engine  |
|                 |          | 1 on phones, tablets and in low graphics       |
| `rests`         | 0        | After so many seconds without work all loaders |
|                 |          | but one end, until there is work. 0: never; 10 |
|                 |          | in Chrome's engine on computers, not in low    |
|                 |          | graphics                                       |
| `gently`        | 0        | 1: at most 4 requests of 4 MB go ahead, and    |
|                 |          | none beside what is wanted; in Safari's engine |
|                 |          | 1 on phones, tablets and in low graphics       |
| `stands`        | 1        | 0: what goes ahead counts a zone's models as   |
|                 |          | standing everywhere in it. Phones always do    |
| `along`         | 1        | 0: what is wanted comes without its missing    |
|                 |          | neighbours in the file, as always on phones    |
| `pipelines`     | 48       | Draw lists, each with its own group            |
| `shaders`       | 8        | Shaders in a group                             |
| `ops`           | 150      | Rough length of each made-up shader            |
| `cap`           | 192      | Most pipelines kept, 48 to 192                 |
| `makers`        | 0        | so many helpers make every pipeline first, on  |
|                 |          | cards of their own; 1 in Safari on phones and  |
|                 |          | tablets. For tests: 6, all helpers fail; 7,    |
|                 |          | they fail for the first 30 s; 8, what has a    |
|                 |          | stand-in comes a minute late                   |
| `fresh`         | 0        | a number: as if this card had never seen any   |
|                 |          | shader of ours, anew for each number           |
| `lacks`         | none     | As if the card lacked these: `astc`, `f16`,    |
|                 |          | `light` for the small format of light, `times`,|
|                 |          | `limits` for all beyond what each one has, and |
|                 |          | `apple` for being an Apple chip                |
| `renew`         | 1        | iPhones and iPads: loaded again so many times, |
|                 |          | the page goes by `fresh.html`, for a new       |
|                 |          | process of Safari's; 1: each time, 0: never    |
| `music`         | 1        | 0: a computer unpacks each piece of music as a |
|                 |          | whole, up to 31 MB, and not while it plays     |
| `clock`         | 0        | 1 times the card's passes once all is loaded   |
| `lose`          | none     | Kills the graphics device after these seconds  |
| `lose_at`       | none     | The same, since the page was opened: `8,12`    |
| `lose_why`      | none     | As if by itself: `memory` or `unknown`         |
| `zone`          | none     | Shard files from `/data/`: `one,another`       |
| `copies`        | 1        | Those zones fill this many cells each way      |
| `world`         | none     | A world file from `/data/`, without `.wsworld` |

`?world=all` is a world for looking at: 9 x 9 zones of every kind that loads, none beside its
own kind, with the one where people meet in the middle. Its files are `out/all-*.wshard` and `out/all.wsworld`.
The overlay's `zone` line names the zone and cell the camera is in, and the one in the middle of
the picture, so that anybody can say where something is wrong.

`live=240` is the contract's distance. `all` runs the real shaders everywhere, which is
harder than the engine will ever ask for. The first 48 groups are the same every time, so
Chrome may remember them. The streamed ones are new in every run.

Without `pools` the page takes a share of the graphics card that fits the machine
(`crates/client/src/share.rs`). It goes one down when the card refuses it, when the card is lost
twice, or when two visits in a row died while loading, and the next visit starts with what was left
(`engine2.pools` in localStorage). A visit that was left or put away before its picture was there never counts, and one alone
that ended without a word doesn't either: it may have been somebody who closed the browser. What went that way comes back after
the first finished picture. A size that ends again while it is tried again stays away for longer each time. A release that needs less memory gets a fresh try: raise
`EDITION` in share.rs.
`results().pools` has its name.

| Size     | Card memory | Taken when                            |
| -------- | ----------: | ------------------------------------- |
| `large`  |    1,295 MB | nothing is known; 1,565 near the city |
| `middle` |      950 MB | the card isn't Apple's, 8 GB, or a loss |
| `small`  |      692 MB | less than 8 GB                        |
| `phone`  |      472 MB | a phone whose card isn't Apple's      |
| `iphone` |      395 MB | an iPhone, or a phone nobody knows    |
| `tiny`   |      177 MB | never by itself: the last way out     |

The report names the size (`pools`), and in how many buffers its pages lie. In the last three every list holds at
least twice the most that the ten zones put into it. If one is full all the same, what is farthest is left out, the
report has the line `full`, and a phone sends one by itself.

When the card goes away the page waits 1.5 s, opens it again (`crates/client/src/loss.rs`) and
compiles one shader at a time from then on. The first time it only stops
timing passes. After that it takes less each time (`Taken` in share.rs): first one sample for
each pixel, then the smaller sizes, then it goes without transient targets, warm draws, own shaders and hiding, one more each time. A
minute without a loss, with all loaded, starts the count again. While loading, the first loss blames no shader, and one for want of
memory never does. A shader that was blamed, or refused, draws in its baked look.
`results().device_lost` has a line for each loss: why, when, what was being made, what the page
took, and what it tries next. The first line that isn't followed by another names the culprit.

When Chrome's whole graphics process has died, the drawing worker may get no frames any more, and
nothing it draws is shown. The page notices within about 5 s and loads itself again. The third time
within a minute was the last: then it stops with a message (`Page::again` in
`crates/client/src/page.rs`). `device_losses` starts at 0 again with each load.

A slow card gives no frames either while it makes a shader. So until one can fly, the page only loads
itself again after a minute without a frame, a finished shader or a picture the card reports
(`crates/client/src/asleep.rs`), at most three times in ten minutes. A hidden page and a sleeping computer don't
count. The page after that says why, and sends it as the report `reload`.

**A card that says nothing.** The next picture waits until the card has reported the last one as finished. Safari's
engine was once seen to stop for good after the first picture, most likely because that report never came. So after 3 s
of drawing without a report one more picture goes out all the same, up to three times in a row, and the report
`silent-card` has the numbers. If
nothing at all comes from the card for 10 s, or for 25 s while shaders are being made, it counts as lost and is opened
again, at most three times. The first time takes nothing away from the picture. If it isn't open after 30 s, the page loads itself again, at most three times in ten minutes
(`crates/gpu/src/reports.rs`). After that a message says so.

With `middle` the card may be two frames behind. With `small` and less it is one, and the picture has one
sample for each pixel instead of four, whatever `ahead` and `aa` say.

Detail follows what the pages hold, at most one row of pixels for every 25 of them
(`PoolSizes::rows`): 960 rows with `small`, 655 with `phone` and 491 with `iphone`. A phone held upright has more rows than that, and so
small that nobody sees the coarser shapes.

With noclip off the flying camera waits up to about two seconds where the solid shapes ahead of it
aren't loaded yet. `held` in the numbers counts those frames, and the steps on foot.

The canvas has at most 3 million pixels with `middle`, 1.5 million with `small` and 1 million with less. With
all of those it also shrinks when the smallest picture (0.7) still takes too long for three seconds: then
the canvas gets as small as that picture was, which nobody sees, and frees half its memory. It
never grows again until the page is opened anew. A size in the address (`w`, `h`) stands.

Beside each `name.wshard` there may be a `name.tables`, made by
`cargo run --release -p client --bin tables -- <files.wshard>`. The tables and the world file may come
packed with zstd, as `tools/pages/prepare.ts` puts them online. They hold what the page would
otherwise work out from all of the zone's pages. The page fetches each zone in **pieces**, the most
urgent first. Where a `.tables` file is missing, or doesn't come after two tries, or belongs to another file or another version of the
program, that zone's pages come first and in their order, and the page works its tables out as they
come. That zone opens much later then, but nothing comes twice, and no other zone notices. So make
them again after every build and cook.
`tables check <page>/client_bg.wasm <files.wshard>` writes nothing, and fails if one is missing or
doesn't fit, or if that page takes tables of other code.
Pieces are smallest in files that went through `cook repack <in> <out> alone`.

A copy that wears finished light was painted in full sun. How much of it a place in shade leaves stands in the
tables too, one number for each model and field. `tables` reads them from `name.shade` beside the zone, and without
that file nothing gets darker; one of another version of the zone is refused. It is for `tables` alone and doesn't go online.

**Winds.** `name.winds` beside a zone says where air carries people, and which ground has no way on. `wshard winds
<zone>` writes it without a cook. Given the world file, `tables` puts those of all zones into one file beside it,
`world.winds`, which goes online. The page asks for it when somebody first walks or takes noclip off (`winds.rs`).
Without that file nothing carries anybody. `crates/physics/src/wind.rs` says what the lines mean.

**Loose things.** `name.loose` beside a zone names the crates and barrels that can be pushed over. `wshard loose
<zone>` writes it without a cook, from the shapes that the zone calls loose. `tables` looks up which copies in the
zone's file draw them and puts all of it into the same `world.winds`; it stops if one isn't drawn there, so the list
and the zone file have to be of the same build. `crates/physics/src/tumble.rs` moves them, and `pushed.rs` writes
their places into the pages of copies on the card. They stand at home again once nobody is within 120 m. With a
server on the same computer they are the same for everybody: `docs/people.md`.
**Moves.** `wshard moves out/heroes` takes swimming, diving and gliding out of the castaway's file and writes
`moves.wshero`, 44 KB, which goes online beside the heroes. The page asks for it after the first hero is here, and
every hero who can't do these learns them, fitted to their own bones (`crates/hero/src/learn.rs`, `moves.rs`).

**Water.** `name.water` says in the same way where people swim, `wshard water <zone>`, `world.water`. It is still
water: its height every 2 m, and how far down it goes. A zone alone, with `?zone=`, brings its own. Without that file everybody walks on the bed
(`crates/physics/src/water.rs`, `swim.rs`).

**Lifts and ferries.** `name.carries` beside a zone holds solid shapes for what moves along a path and carries
people. `zones/<slug>/src/carries.ts` names the movers, and `wshard carries <pack>` writes the file from a built pack,
without a cook. `tables` joins them to `world.carries`, and the page asks for that when somebody first walks
(`carries.rs`). A shape finds its mover by the length of its round and its place at time 0; if the zone file has none
like that, the shape stays away and the console says so. Without the file one falls through whatever moves.
`cargo run --release -p physics --example carries -- zone.wshard zone.carries` rides each for a whole round.

**Which zones open when.** Given a world file too, named last, the same program writes `name.kinds`
beside `name.wsworld`: under 1 KB for each kind, with what the page has to know of it before its file is
open (`brief.rs`). With that the picture begins with only the kind at the start, which has the line for itself until
one can fly. Only kinds within 150 m of the player open with it. Then the others in the 5 x 5
cells round it open, the nearest first. In flight those open that come into the 5 x 5, and those that will after one more cell (`openings.rs`). Until then
their far shape from the world file stands there. While kinds open in flight nothing is loaded ahead,
for at most 10 s. When the line has nothing else to do, the other kinds open too, the nearest first, and at the
start as soon as the 5 x 5 are open, for Play waits for them; of
those comes only the coarse look, unless the whole world fits on the disk. Without a `.kinds` file that belongs to the world file and to this code, all kinds open
at the start, and the console says so.

**Who lives there.** `cargo run --release -p bots --bin ways -- --data <folder>` writes `name.ways` beside
`name.kinds`, about 3 minutes and 260 KB for ten zones: the ways that the inhabitants of a page without a server
walk by. It comes last, after `tables` and once the zone files and `name.winds`, `name.water` and `name.carries` are
final: ways count for exactly one zone file. `tools/pages/prepare.ts` packs it and names the zones that have none.

Up to four workers load the zones side by side, each its own. The first one also does this for all:

- It fetches the pieces (`order.rs`, `fetcher.rs`). First comes what one has to see to fly: whatever
  leaves the picture more than 13.6 pixels wrong. Then comes the coarse look of every kind of zone, then what
  else the picture waits for, and once one can fly all of the 5 x 5 cells round the player. What is seen only decides the order: all 25 come, at full speed, without
  waiting for anybody to look or fly there. Further out only what the picture asks for is loaded, or
  a world of 100 kinds would come whole. A request that
  breaks off is made again for as long as it takes, for what is still missing.
- It keeps them in one file in the browser's store on disk (`shelf.rs`, `kept.rs`), with room for
  the whole world up to 1 GB, or for as much as the browser allows. So the next visit downloads
  nothing. Where not everything fits, the coarse looks and what is nearest stay, and the block of
  4 MB that is worth least goes. The others read from it. A piece that comes back damaged is
  fetched again.
- Where the browser gives no disk, as in Safari's private windows, that worker keeps 64 MB of them in
  memory for all, in the same way, and nothing is loaded ahead. What goes from there is read again from the browser's
  cache (`stash.rs`), which such a window has, up to 80% of what the browser allows. Only without that it is loaded again. Each of the others holds what it is
  working on, up to 16 MB, as in every window of Safari's engine.
- A piece that comes for the third time within two minutes waits a second before, and then twice as
  long each time, up to 32 s: so nothing that is thrown away at once can fill the line.

Whole files (`store.rs`) go straight to disk, named by the hash the world file asks for, and only
the few MB before the pages into memory. One that broke off goes on from there. Without a disk the
page says so and stops: a phone can't hold them in memory.

With several zones, no two neighbours are alike where that can be, and the first one stands
in the middle. A real zone changes three defaults: `live=240`, `bloom=1` and `cam=free`.

## The main menu

`menu.js` and `menu.css` put it on the page before anything else is asked for; the loading screen
runs under it. The same menu is the pause: Esc while flying. The world goes on behind it, and
nothing is loaded for it.

- **Play** (or Enter) flies at once when all of the world is there. Before that it only takes the
  menu away, so the loading screen shows, and that one leaves by itself.
- **PLAY never moves,** nor anything below it: the list stands on its lower edge, so an entry that came later pushed PLAY up from under
  a finger. What can't be pressed yet is there in grey, and the cards' room is kept.
  `tools/pages/steady.test.ts` looks at every picture of the page until one can fly.
- **Nobody goes in early,** on any device: PLAY waits until all of the world is here and the first view is sharp. A part of
  that view may be broken for good, so what is only not sharp yet holds nobody longer than 30 s (`enough` in `loading.js`).
- **A time** is only said while something comes: after 5 s without anything new there is none, or it would grow.
- **Fly by itself** and **Benchmark** are `benchmark.js`: a calm way over all kinds of zone that any
  key ends, and one minute that ends in a report to copy.
- **The cards** are the kinds of zone in the loaded world, read from the start of the world file. A
  new zone gets its card by itself; its picture and its good spot are made by hand:
  `menu/card.webp` and `menu/wide.webp` in the zone's folder, and `zone.view(...)` in its `zone.ts`.
  Without them the card shows only the name, and the camera looks over the zone from its south.
  `zone.menu({ early: true })` writes "Early version" on the card, and `zone.menu({ card: false })` takes it away:
  the zone stays in the world and on the map. Neither needs a cook: `wshard traits`, then `tables`.
- **At most 12 cards,** however many kinds the world has: the nearest ones, and the arrow keys move on
  through the others. In the pause the nearest are those round the camera.
- **There is one world,** `data/world.wsworld`, and nothing in the page writes to the address. A link
  from before that names `all`, `81-four` or `world` loses that option without a load.
- **N and F** say in a short line what they did: noclip on, noclip off, walking, flying.
- **Behind it** stands a still picture until the engine has drawn the same view. Then that view
  drifts slowly, and Play takes the camera back to the zone's own spot (`view`) while the title goes.
- **On the way to another place,** from the map, a card or after a reload elsewhere, that zone's picture and name
  stay until all within 100 m is there and sharp. What lies further off gets sharp in flight. After 10 s the
  picture goes anyway if there is ground to stand on, and what is missing is coarse for a while. Without ground
  it waits on, but no longer than 30 s after the last byte. A bar shows what is still to come. The camera hears no
  hand meanwhile, and all loads at full width. Within 100 m there is no picture in between.
  `tools/pages/trip.test.ts` tries it.

**Test tools never meet it.** It stays away with `menu=0`, and without that wherever
`navigator.webdriver` is true, as in every Chrome with a debugging port. `menu=1` shows it there too.

**Nothing moves or fades while the world loads** (no `data-ready` on `#menu`). A picture moving over
the canvas has kept Chrome's graphics process busy for seconds, and the loading stood still.

An error takes the menu away for good, because the loading screen says what happened.

## The music

`music.js` plays the piece of the zone where the player is, and between the zones that of the roads. It
comes with the first press, because the first sound holds the page still for up to 0.2 s, and nobody flies yet
then. It fetches its first piece once the picture is sharp, or half a minute after PLAY could be pressed.
Nothing waits for it.

`voices.js` says aloud what somebody of a zone says, from the packets that the engine sends ahead: `docs/life-format.md`,
section 5. `voices.now()` tells which line is on, how long it was waited for and what failed.

- **When it changes:** a zone's piece comes 244 m from its middle and goes at 257 m, after a second and a
  half at the new place, and the two fade into each other for 2 s. Whoever crosses zones faster than
  110 m/s hears the roads.
- **Under the menu** it plays quieter, and in a hidden tab, in the benchmark and at volume 0 not at all.
  The volume is in the settings and is kept in `engine2-settings` as `music`, from 0 to 1.
- **What it loads:** `data/music-<kind>.m4a`, one at a time, when the player is in that cell and all of the
  world is here. It is unpacked while it plays, two seconds at a time, and at most 8 s ahead: 3 MB, where a whole
  piece takes up to 31. A browser that can't do that unpacks it whole. At volume 0 nothing is loaded.
- **What may go wrong ends in silence:** a missing file is asked for again after a minute.
- **On an iPhone** it counts as background music: the phone's silent switch turns it off, and another
  app's music goes on. After a call or a locked screen it goes on by itself or at the next touch.
- **Test tools hear nothing.** With `navigator.webdriver` it does nothing, unless the test sets
  `window.wantsMusic` before it loads. `tools/pages/music.ts` does that and takes the loudspeakers away first.
- `music.now()` in the console says what plays. `tools/music` makes the files.

## The loading screen

It stands in `index.html`, so it shows before anything else has loaded, and `loading.js` fills it:
every phase with its state, start and duration, each zone's file, the shaders, the memory on the
graphics card, the last events, and a clock in tenths. Every number is counted, never made up:

- The page notes when the engine's code is there, and asks the server for the zone files' sizes.
- "Needed to play" has every byte in it that comes before one can fly: the zones around with their tables, how all
  others look from afar, the page, the engine and the heroes. The page knows all sizes (`weights`, from
  `tools/pages/online.ts`), and the loader says of each zone what it needs. A `+` stands behind the sum until every zone
  has said so. What comes only when one goes there has a list of its own. `tools/pages/truth.ts` holds the number
  against a log of all requests: at most 0.6 % off, on a computer and on a phone (30 December 2026).
- The drawing worker says when the card is open, and goes through its start in small pieces:
  pools, the engine's own shaders, tables (`gpu::js::step` and `piece`).
- The zone loader counts bytes as they come (`crates/client/src/steps.rs`). It has a
  `MessagePort` of its own, because the drawing worker may be busy.
- Zone shaders, shapes and textures come from the shared memory that the overlay reads too.

A request that brings nothing for 5 seconds is made again, then after 10 and 15 (20 if its answer
hasn't begun), without a word on the screen. A download that breaks off goes on where it stopped, after 1, 2 and 4 seconds, and then every 10
seconds or when the page is seen again. When nothing comes for 8 seconds it offers to ask again.
A server or a disk that doesn't answer is
given up after 8 to 30 seconds, and the page goes on without that disk.
When nothing at all has come for 60 seconds, the page loads itself again, once in each tab. It
doesn't while the line is dead, while nobody sees the page, or once there is a picture.
The workers say where they are with `at`, as in "loader 2: opening the disk". That stands in the
report, with how long ago it was.

**A visit never downloads without end**, whatever goes wrong (`tally.rs`). Past 1.3 times the size of
the world's files, pieces that have come before come again only if somebody waits for them; new ones
still come ahead. At twice the size it stops: nothing is asked for that would go past it, and files
that are being opened break off, at most a few MB later.

A server that has another file now, or none, or sends no parts, gets asked twice. Then the loader
gives up what is missing of that file and says `{step: "changed", value: <address>}`. What is here
stays, and all other files go on. A piece in which five answers in a row end as if all were well
is given up too, and so is the file after ten without anything of it in between.
A file that was given up is tried again with one piece: after 30 s, then after 1, 2 and every 5
minutes, and at once when the browser says that it is online again. If the piece comes, the page
hears `{step: "back", value: <address>}` and the rest of the file loads as usual.
A file that comes from its start three times and is never whole
ends the page with a word. When the line breaks, it is asked again for as long as it takes, at most
every 10 to 15 seconds.

A loader that dies in flight, as when the browser is short of memory, would leave holes for ever. So
the drawing worker asks each one now and then (`lives.rs`), and after 30 s without an answer the page
says that the engine stopped, with "Try again". What was downloaded is on the disk.

Everything that runs has a line of its own, with a bar, how much is done, its speed and the time left.
Several run at once; the line above and the box count them alike, as in "3 loading, 1 unpacking".
The loader may say all of a line in one message: `{step: "part", value: {key, state, done, total,
unit, from, to, cached, why}}`, with `zone:<name>` as the key of a zone. Today's loader says `rest`
instead, twice a second: how much is missing of each zone, and in all.

**A visit may only download so much.** The loader counts, and sends `{step: "too_much", value:
{stopped, came, needed, text}}`. The first one, with `stopped` false, shows nothing: the page sends
one report in each visit, with the build and `text`, which is the files' names, how often and why.
With `stopped` true nothing comes any more, and a panel over the menu, the loading screen or the
flight says "Downloading is paused to save your data". **Keep going** (or K) answers `"more"` on the
port, and the loader lets one more world's size come before it asks again. **Close** (or X) leaves a
small button. In flight the mouse is locked and can't click, so the buttons name their keys. One can
fly on through what is here: the loading screen then has a button "Play", the only
way in before all is here. While it is paused the page never loads itself again.

**What breaks off is one zone's.** Every step on the port carries its `zone`. The words and "Try now" name
the zones that wait, and only what comes of a zone ends its own. While anything comes, the page doesn't
send `"again"` by itself: that would end every download under way.

**A file that changed on the server** comes as `{step: "changed", value: address, zone}`, also in flight.
The loader gives up what is missing of it, goes on with the rest and asks again now and then. A panel names
all such zones, with **Reload** (or R) and **Close** (or X), and the zone's row says "in part". When the
server gives the file again, `{step: "back", value: address, zone}` takes the zone off the panel. If a zone is
missing from the start, the world opens without it: its far shape stands there. That takes `name.kinds`.

**What was wrong with downloads** goes into one report in each visit, when the page is left: how often, by the file's
name and the kind of trouble, such as `2 x <zone>.wshard: the server said 503`. Nothing in it is about who or where.

**A loader that stands still** leaves its work to another one, which says `{step: "left", value: "a job"}` or `"a
slot"`. If it died, a new one takes its place and says `{step: "replaced", value: why}`: all but the first can be
replaced (`AGAIN` in `loaders.rs`, 0 for now: then a dead one ends the flight with a word). Nothing on the screen
changes; the page sends one report of each kind in each visit.

**A zone that nobody asks about** is closed by its loader when another one needs the memory (`closing.rs`). The
next question opens it again from the disk: `{step: "reopened", value: milliseconds}`. Only the report says so.

A question to the loaders that is open for 3 s while nothing comes over the line is stuck: there is nothing to wait
for but the loaders themselves. `{step: "stuck", value: [how many so far, seconds of the longest]}` counts them, and the
page sends one report in each visit.

**The saved world.** Settings says how much of the world this browser keeps and removes it. While the world is
loaded the number is the loader's (`rest`); before that it says "up to" and the files' length, because the file has
its full length from the start. The loader holds the file
open, and the browser removes no open file. So the button leaves a mark in `sessionStorage` (`remove-world`) and
loads the page again. With that mark (`window.held`) nothing starts: no worker, no engine, no download. The menu
removes the folders `shelf` and `zones`, and PLAY loads the page once more, as always. If another tab has the world
open, it stays, and the menu says so.

**A store that the browser has emptied.** Each visit writes down how much of which world is kept, in `localStorage`
(`loading-kept`) and in the tab's `history.state`: Safari empties both `localStorage` and the store at once. If less than a
quarter of that is there the next time, the page sends one report, `emptied`, and says in all others how often it happened. In
a new tab after such a clearing nobody knows. Once the first zone is whole the page asks the browser to keep the store
(`navigator.storage.persist()`), but not Firefox, which would ask the player.

It leaves when all is there (`engine2.ready`, and nothing left to download), in one step, and takes
itself out of the page. It never comes back while flying. On
the next visit everything is on disk. Test tools needn't wait for any of it: `engine2.ready` still
turns true with the first settled picture. While the screen is there, keys and wheel don't move the
camera.

`loadingScreen.progress()` gives the menu the same numbers. Its `ready` means that all is here.

**Nothing on it may move or fade but the words.** They have a layer of their own over a still
picture. A first version with a slow zoom, a fade and text shadows left Chrome's graphics process
without an answer for 3 to 6 s, and took 6 s longer to load.

If the engine stops, at the start or in flight, the same screen says why and what helps, with a
button that copies the build, card, address and error. With `loading=0` errors show as plain text.

`engine2.results().phases` lists the parts of the start as `{name, from_ms, to_ms}`, counted from
the opening of the page. It comes from the loading screen, so `loading=0` has none.

**It must never stand still.** `node web/load-flight.ts [address]` proves that: it loads the page
ten times in a Chrome without a window, cold and warm in turn, looks at the words ten times a
second, counts the page's frames, and names the longest standstill and what the screen said then.
`--slow 4` slows the page's own thread, `--film load.mp4` writes one load down as a film.

## Keys

Click to take the mouse, or drag to look. Esc opens the menu. W A S D move, Q goes down,
E goes up, the wheel changes speed, P lets the camera fly by itself.

**N** is noclip. On, as at the start, the camera goes through everything. Off, it is a ball
of half a metre that slides along ground, rock, buildings and trunks. Leaves, plants, water,
glass, fire and smoke stop nobody. Switched off inside something, it moves freely until it is
out.

The world ends at the border of its outermost zones. Whoever flies outwards slows down over the last 300 m and
stops 4 m before it; along the border and back in, nothing holds them. On foot, on the hoverboard and on a horse
one stops 0.6 m before it. The page says so once in a visit. `engine2.pose` and `engine2.play` go where they
are told, and a world less than 3 cells wide has no end.

**F** changes between flying and walking. On foot, W A S D walk, Shift runs, Space jumps, and
Space again in the air jumps once more. Pressed in the air and held, it glides: 10 m/s where you
look, sinking by 2, until you let go. Looking far down is faster and sinks more. F in the air
drops you, F again flies on from there.

In water deeper than 1.25 m one swims, 4.2 m/s and 6 with Shift. Q dives, and so does swimming
ahead while looking far down; under water one goes where one looks, Space held goes up. At the top
Space leaps out, high enough for a quay.

**B** steps on the hoverboard, on foot or out of the air, and off again. It does 40 m/s on roads
and 20 elsewhere, less uphill, hovers over ground and water, and leans into curves. W A S D say where
to go, as seen from the camera, S against the way it goes brakes, and Space jumps. To the side the
camera comes round behind it. It stops at walls, before shapes that aren't here yet, and where the
world ends. Stuck for 1.5 s with a key held, it hops back. With `?hero=0` B still shows the spirit,
because only then the water below is known: rider and board come as soon as their file is here.

**M** opens the map and closes it, as Escape does; a tap on the small round map opens it too.
It opens on you, about seven zones wide, and later as far out as it was left; far out each zone is one plain
colour. Drag it, zoom with the wheel or two fingers, click a place and press "Go here". In the air one arrives 25 m
over what stands there, and never lower than 25 m over the height where all zones meet. On foot one arrives on the
ground, or at the zone's own place if there is only a chasm or a cliff near by. The small map turns with the camera, so left on it is left on
the screen. `map.js` comes with the first press, and until it is there M does nothing. It paints the small map once
right away, unseen: on a computer that has never painted one, Chrome needs 0.2 s for it, and the engine's picture
stands still meanwhile. Its pictures: `tools/map/README.md`.

**V**, or Wave in a phone's menu, waves to others for 2.4 s, on foot or on a ride. What one is called stands in the menu's
settings, but only on a page from this computer, since only that one looks for others: `docs/people.md`.

**H** calls the zone's own mount for where one is, on land, on the water, under it or in the air, and sends it away
again: a horse, a camel, a boar or an elk (`crates/client/src/steeds.rs`). Each zone says itself which are its own and where they come, with
`zone.mount('elk', { where: ['land'] })` in its TypeScript. Where a zone has none for the place, nothing comes, the page says "No mount here.", and
one goes on as before; so it is on the roads between the zones. All four have four paces. With
a key held the horse canters (8.6 m/s), with Shift he gallops (14.8); the camel does 7.5 and 11.5, the boar 12.5 and
16.5, the elk 7.3 and 9.5. On a phone the thumb chooses, at the edge of its stick the gallop. They jump about a metre
high, once, the elk two and the boar more, go into water up to the belly and no further, and stop at walls. The files,
`data/horse.wshero` (0.8 MB), `data/camel.wshero` (1.3 MB), `data/boar.wshero` (0.5 MB) and `data/elk.wshero` (0.5
MB), are fetched at the first H that needs them. Without one the page says so, and one stays on foot. Any hero sits on
them: `crates/hero/src/sit.rs`.

Where a zone has the boat, H within 40 m of deep water, or in it, brings the Sandpiper (`data/boat.wshero`, 0.6 MB) and seats one at
her helm; further inland nothing comes. She only goes on the still water of the zone's `.water`, and is drawn on the
waves. She does 13 m/s, 16 with Shift, about half of that against the wind, turns slowly and slides. The beach and
rocks stop her, and a jetty's posts. Between the posts she passes under a high deck, and her mast goes through it. H again gets off: onto dry ground within 6 m, or else into the water beside her. Her numbers are
in `crates/physics/src/boat.rs`.

Under water, from 2.6 m deep on, H brings Skimmer, the manta (`data/manta.wshero`, 48 KB). She comes under whoever
calls, or up to 6 m beside them where it is narrow, and needs water at least 3.6 m deep. She does 15 m/s, 24 with Shift, goes
where one looks, up and down too, and with Space and Q. She never leaves the water: along its top, its bed and rock
she slides. H again gets off, and one swims at that depth. Her numbers are in `crates/physics/src/manta.rs`.

**B** brings no hoverboard under water: the page says "No mount here.", too. Whoever goes on foot in the air or in
water before the file with the water is here waits where they are, 6 s at most, and nobody falls.

Where a zone has the ship, H brings the Kestrel (`data/ship.wshero`, 0.4 MB), a small flying ship. She comes under whoever calls,
also in the middle of a fall, but not under a low roof. She does 21 m/s, 27 with Shift. She climbs and sinks where one
looks, and with Space and Q. Rock stops her, her sail and her fans, so she fits through no low bridge, the wind
tunnels let her in nowhere, and she never leaves her zone. H again lets go of the helm: she comes to rest and hovers
there, and one stands on her deck, may jump off onto an island, and finds her where she was. H within 6 m of her takes
the helm again; from further off it calls her. Others can stand on her deck while she flies
(`crates/physics/src/aboard.rs`). Her numbers are in `crates/physics/src/ship.rs`.

Where the sail of the boat or the ship would hide whoever the camera follows, one sees through it
(`hero_is_in_the_way` in `crates/gpu/src/wgsl/hero_own.wgsl`).

All of these need the zone's solid shapes, which come after the picture. A zone cooked before
2026-12-22 has none: the page says so, nothing in it stops the camera, and F stays in flight.
Scripts' poses and flights, and P, always switch noclip on.

## For scripts: `window.engine2`

`version`, `ready`, `play`, `stop`, `pose`, `testMode` and `progress` are exactly what
`tools/flight/README.md` asks for. In this step nothing streams in, so `late.pages`,
`late.textures`, `detailLoosened` and `streamed` are always 0.

This page adds:

```ts
state(): "loading" | "running" | "done" | "error" | "restarting"
// `testMode` also takes `hide` and `within`, as in the address, `shafts`: 0 for none of the sun,
// `beams`: 0 for no sunbeams in the air,
// `eye`: 0 for none that gets used to dark and bright,
// `bare`: no plants, and
// `still`: wind, water, light and the steering of detail stand still, for comparing pictures.
// `showHidden` draws also what near ground and buildings hide; the picture must stay the same.
// `backs` paints cyan what a zone's own shader would draw without its colours, and `gaps` takes
// them from one page of twenty, to see that the test finds it.
// `names` gives every pixel a colour that names its cluster and copy instead of its light, the
// same in every frame; black is sky. Use it with `aa=1&bloom=0`, or edges mix two names.
// `size: 0.7` draws the picture at that part of the screen's width and height, whatever it takes;
// `still` alone always draws it whole.
// `grow: 0..1` gives every tree that nothing coarser replaces this much of its width, at any
// distance, and `paint: "crowns"` paints them red. 0 is without them.
// `detailFrom: pose` picks all detail as seen from there, while the camera is elsewhere.
// `hold` asks for nothing more and copies nothing, `send: 256` copies at most so many KiB in each
// picture, and `writes: 119` makes so many calls more that send 64 bytes to the card for nothing.
// `lead: 0.25` and `early: 1` are the address's for as long as the mode holds. `skip` leaves out single parts of
// a picture: 1 everybody with bones, 2 the sky's own picture, 4 what the zones' own shaders draw,
// 8 what is painted, 16 the sky, 32 the glow, 64 the last step, 128 the depth picture for hiding. With 256 what is cut out
// is painted too, and with 512 the painted look is the one of the first pictures, where there is one (`makers`).
// `between: 0` or `2` is the address's, if that has it too. `repeat: 4` chooses and draws four times for one picture, so
// that the card has no pause and its time says what the work is.
results(brief?: boolean): Results1   // any time; true leaves out `series` and `jobs`
reset(): void                        // settle and measure again
overlay(on: boolean): void           // the keys and numbers in the corner
short(on: boolean): void             // on: no list of keys and no details, only frames a second, the longest frame, and there and back to the server
stands(): number                     // seconds in flight without a picture, 0 while they come
reopens(): boolean                   // the graphics card is opened anew, or was and hasn't drawn since
line?: Int32Array                    // how the line to the others stands, see `web/live.js` and docs/network.md
checkPages(): Promise<{ pages: number, wrong: number, first: string }> // with `pieces=2`, at rest: is every page on
                                     // the card where a cluster looks for it, and whole?
mouseSpeed(factor: number): void     // 1 is usual, 0.05 to 10
unseen(is: boolean): void            // a still picture lies over the canvas: no hand moves the camera, all loads at
                                     // full width, and pose() is done once all within 100 m is sharp
callMe?(name: string): string | undefined // what others read over one's head: what the rules leave of it.
                                     // Only there on a page from this computer
hero(who?: "auto" | "none" | name): string // whom one sees from behind on foot; "auto": the
                                     // spirit on the roads, and in each zone its hero. true is Rook, false the
                                     // spirit. Fetches `data/<who>.wshero` when it may be wanted. Says "off",
                                     // "loading", "on" or, if it can't be had, "failed"
push(right: number, ahead: number, up?: number): void // two thumbs, each -1 to 1, as fast as they are far; stays until
                                     // the next call
place(): { x, y, z, heading, cell: [i, j], kind, walking, riding, clock, water, lifted, offers, people, rides, steed } | null // where the eye is, as of the
                                     // last frame, so it may be asked in every one; null while there is no world. x and z
                                     // are metres from the middle of the cell, heading is as in a pose: 0 north, growing
                                     // to the left. clock is the time in seconds by which lifts, ferries and all else
                                     // move. water is how high the water around the hero is drawn, in metres
                                     // like y, some frames late; null where there is none. lifted:
                                     // how many metres the waves lift the hero as drawn, or the boat; y knows only still
                                     // water and stays. people: oneself and those in
                                     // sight, see "Other people". rides: what one rides can do, "jumps", "rises"
                                     // (up and down) or "goes", and "" on foot. steed: the mount H would bring here,
                                     // "" where there is none, null while that isn't known
canFly(): boolean                    // good enough to fly, though more detail may still arrive;
                                     // false again after a pose far away, until it is so there
```

With a real zone the player is let in as soon as nothing within 60 m is 4 pixels off and nothing
in view 16: the drawing worker says `{ready: "yes", sharp: false}`. Then `{sharp: true}` follows
once everything is in. `engine2.ready` and `state()` wait for that, so scripts always see the
finished picture. `results().stream.flies_at_ms` has the first moment.

What the player is told about the line, a picture that stands still and a lost card is `web/states.js`'s, one line at
a time: docs/network.md has the table. `states.numbers()` gives `{latency, line}`, `states.healed()` why the page before
this one loaded itself again and the seconds until one flew.

With `secs` set, wait for `state()` to be `"done"`, then call `results()`. The numbers are
written into shared memory as they happen, so asking never stops the drawing worker.

### On a phone

`touch.js` puts a stick at the lower left, what one can do just now at the lower right, never more than three buttons, and the menu's
button at the upper left. It asks `place()` ten times a second and presses the same keys as a keyboard: Space, F, H, B, E and
Escape. In flight the stick's rim is a third of the most that height allows, and all of it 1.6 rims out; the settings have
"Flying speed". On foot one runs at the rim. Wave, the hoverboard and noclip are in the menu.

On `<html>` stand `data-thumbs`, once fingers steer, and `data-playing`, while the menu is away. Then the browser's own doings with
fingers are off: `touch-action`, marking and Safari's callout by CSS, and `touchstart`, `gesturestart` and others are refused, but
for the page's own buttons, links and fields. Two fingers zoom nowhere, not in the menu either: Safari takes a zoom back by the
fingers only. A picture that is zoomed all the same gets `data-zoomed` on `<html>`, which lets two fingers through everywhere until
it is at 1 again, and a line that says so. A swipe back stays in the world by an entry in the history,
and `window.keepAwake`, where there is one, keeps the screen on. `--say` and `--wide` are the place for messages, `#hud-say`.

`node tools/pages/thumbs.ts` looks at all of it in seven sizes, in Chromium and in Safari's engine, with a stand-in for the engine.
What to know before changing any of it: `docs/touch.md`.

### Other people

Whoever has the page open from the same server on the same computer sees the others walk, swim, glide,
climb, ride and change into heroes. `web/live.js` is a worker that holds the connection, `live.rs` and `people.rs` say
where everybody is in each frame, `crates/net` has the messages and `crates/server` is the other end.
Whoever flies looks on, and nobody sees them.

- **Only here:** a page asks only if its address is `localhost` or `127.0.0.1`, and only if the server's
  own answer says `Server-Timing: live`. Anywhere else, the page online too, it tries nothing. Only a page that
  was built with `PEOPLE_SERVER` asks that server, from anywhere: `docs/people.md`.
- **One clock:** lifts, ferries and ships go by the server's clock, so they are at the same place for
  everybody. The page asks what time it is and takes the way there and back off. The clock jumps once, on
  joining, and after a pause; else it runs at most 3 % faster or slower. Without a server the page's own
  clock counts. Waves, wind and clouds always go by the page's own.
- **On a lift** one is told of by the place on it, and each page puts them on its own. That needs the same
  zone files on both pages, and a page that has been on foot once: before that it doesn't know what carries.
- **Without a server** the page has inhabitants of its own: 20, and 6 on a phone. `folk.js` (from
  `web/life/` and `crates/life`) is a worker that plays the server for them, by the same messages. It comes
  once nothing else is on its way, and opens no connection. They walk on the real ground near the player and
  glide along known ways further off, come and go only where the player doesn't see it, and have a small house
  at their name. A phone that gets slow has fewer, down to none. When a real server answers they go, one after
  the other. Their ways are in `world.ways` (`ways` in `crates/bots`), made for exactly one zone file each:
  with another one nobody goes to that zone. Without that file, or if the worker fails, there is just nobody.
- **To try it:** open the page twice, in two windows side by side. A window that is hidden draws
  nothing, so its walker stands still for the others.
- **A lost line** stops nothing. The others go after 5 s, and the page tries again after 1 s, then more
  and more slowly, up to every 30 s. A line that says nothing for 5 s counts as lost.
- With somebody in sight, which is about 1 km, "2 people here" stands on the small map. Whoever is
  played by the computer doesn't count.

### `results()`, schema 1

Names won't change or go away while `schema` is 1; new ones may appear. Times are in
milliseconds. `*_ms` clocks count from `time_origin_ms`, as `performance.now()` does. A
number with no data is `null`. A **spread** is `{n, mean, p50, p95, p99, max}`.

```ts
interface Results1 {
  schema: 1; state: string; error: string; device_lost: string;
  query: string; seed: string; card: string; browser: string;
  machine: string;               // what the browser says about it: "name value" lines
  warnings: string[];            // what a full-sized world would refuse, in plain words
  time_origin_ms: number; times_hidden: number;      // times the tab was hidden
  width: number; height: number;                     // pixels
  // Where the camera was when the measured part began and ended. `pose` is what `pose()` takes:
  // [0, cell x, cell z, x, y, z, yaw, pitch]. `unsettled` counts what the streamer still had to
  // load or change; above 0 the view wasn't finished. Move the camera first, then `reset()`,
  // and check both: numbers from before a move belong to the old view.
  view_from: { pose: number[]; unsettled: number };
  view_to: { pose: number[]; unsettled: number };
  frames: {
    first: number; count: number; seconds: number;
    period_ms: number;           // the usual gap, so the screen's refresh time
    fps: number;
    late: number;                // gaps over 1.5 periods
    missed: number;              // refreshes lost in those gaps
    worst_missed_in_a_row: number;
    skipped: number;             // not drawn: the graphics card was 4 frames behind
    drawn: number;               // the others. `count` and `fps` count both
    moved: number;               // of those drawn: the world's last picture, moved. See `between`
    most_allocations: number;    // Rust memory allocations in the worst frame
    gap_ms: Spread; cpu_ms: Spread; gpu_ms: Spread;
    // Where cpu_ms went, for the frames that were drawn. move: the camera and who walks. stream: what to
    // load and draw. pages: copying to the card. tables: zones that get a room, pictures, plants. list: what
    // is drawn, and asking the loaders. things: what moves, skies, grass. draw: commands for the card.
    // others: hearing of everybody else in the world, and where they are now.
    cpu_parts_ms: { move: Spread; stream: Spread; pages: Spread; tables: Spread;
                    list: Spread; things: Spread; draw: Spread; rest: Spread;
                    others: Spread };
    // The card overlaps these, so they add up to more than gpu_ms.
    gpu_cull_ms: Spread; gpu_main_ms: Spread; gpu_bloom_ms: Spread; gpu_tone_ms: Spread;
    triangles: Spread;
  };
  gaps: { frame: number; at_ms: number; gap_ms: number; missed: number;
          start_gap_ms: number; cpu_before_ms: number; gpu_before_ms: number;
          longest_part_before: string; longest_part_before_ms: number;  // as in cpu_parts_ms
          flags_before: number; flags: number }[];
  compile: {
    finished: number; per_second: number;
    queued: number; compiling: number; warming: number; ready: number;     // now
    started_ever: number; failed_ever: number; stale_ever: number;
    evicted_ever: number; late_ever: number; refused_ever: number;
    wait_ms: Spread;             // asked for, until started
    service_ms: Spread;          // started, until Chrome gave it back
    warm_ms: Spread;             // given back, until its hidden first draw was done
    start_cost_ms: Spread;       // our own time in the frame that started it
    finish_cost_ms: Spread;      // our own time taking it in
    warm_gpu_ms: Spread;         // the hidden first draw
  };
  memory: { wasm_bytes: number; pool_bytes: number; target_bytes: number; pipelines: number };
  scene: { triangles: number; draw_lists: number; baked_lists: number };
  device_losses: number; gpu_errors: number;
  stream: { pages: number; copied: number; late: number; waiting: number;
            loosened_frames: number;     // drawn with less detail than asked for
            lists_full: number;          // left out because some list was full; must be 0
            // frames in which not all fitted, so that zones from `crowded_from` metres on (in the
            // last frame; 0: none) went without their copies, or showed only their far shape.
            // Nearer things and the ground are never left out
            crowded: number; crowded_from: number;
            late_after: number;          // the streamer's count
            late_px: number;             // the worst since the last reset() or testMode()
            // the last frame measured; the lists hold 393,216, 393,216 and 262,144
            clusters_looked_at: number; clusters_seen: number; copies_seen: number;
            copies_looked_at: number;    // near enough to be tested, of 262,144 at most
            // left out because near ground or buildings hide them; copies counts plants too
            clusters_hidden: number; copies_hidden: number;
            // left out after that, each for its own ball: clusters of all kinds, and their triangles
            clusters_hidden_in_cull: number; triangles_hidden_in_cull: number;
            hiders: number;       // clusters large enough to hide others; the first 8,192 are used
            left_out: number;
            // 1 is full detail. When those lists would fill, everything changes to coarser
            // shapes nearer to the eye (detail), and copies of models more so (copy_detail),
            // so that the ground never gets holes.
            detail: number;
            // how full each of the streamer's own limits is; over 1 lowers `detail`
            full: { pages; tiles; nodes; entries; finer; textures; view: number };
            copy_detail: number; copy_detail_lowest: number;
            // how long each loader has worked on answers since the start, in milliseconds
            loader_ms_ever: [number, number, number, number];
            // 64 plants of a field each; `lost` found no room and must be 0
            plant_blocks: number; plant_blocks_lost: number;
            triangles_most: number;   // what a frame may draw
            // the picture's width and height as a part of the screen's, steered by `ms`
            picture: number; picture_lowest: number;
            // zones that show models, and those that found no room for them (0 in a good run)
            model_rooms: number; model_rooms_short: number;
            // rows of parts and of movers that those zones hold
            model_parts: number; model_movers: number;
            // the streamer's own numbers, named as in crates/stream's Stats and Config
            brain: Record<string, number> };
  series?: {                     // one entry a frame, skipped frames too
    number: number[];            // the picture painted, from 1; 0 if the frame was skipped
    raf_ms: number[];            // the time the browser gave requestAnimationFrame
    start_ms: number[];          // when it called us
    submit_ms: number[];         // when we handed the picture over; 0 if skipped
    done_ms: number[];           // when we heard that it was finished; 0 if not yet
    in_flight: number[];         // pictures not finished yet when this frame began
    cpu_ms: number[]; gpu_ms: number[]; triangles: number[]; flags: number[];
  };
  jobs?: { asked_ms: number[]; started_ms: number[]; finished_ms: number[]; ready_ms: number[];
           start_cost_ms: number[]; finish_cost_ms: number[];
           start_frame: number[]; warm_frame: number[]; ok: number[] };  // one a compile
}
```

`flags` adds up: 1 a compile was started, 2 one finished, 4 a hidden first draw, 8 a group
became ready, 16 the frame was skipped, 64 the world's last picture
was moved (`between`). `gpu_ms` is -1 in `series` until the card has answered, and for good unless
its clock runs: see `clock`. The page keeps the last 16,384 frames, two minutes at 120 a second, and
as many compiles. With `bench` in the address it keeps 131,072 frames, which take 26 MB.

`requestAnimationFrame` times show when our code ran, not what reached the glass. Judge
dropped frames with `tools/flight`.

**The card's clock is off** unless the address says `clock=1` or somebody calls
`engine2.clock(true)`, which opens the card again. With macOS 27 and Chrome 157 several projects
saw M5 Macs lose the card with "Insufficient Memory" when passes are timed, however little is held.
Without the clock every `gpu_ms` spread is empty, and the picture's size goes by our own clock.

## Things we learned here

- **Changing text in the page makes frames late.** With the numbers as page text, late
  frames came at one fixed moment of its 250 ms timer in about a third of page loads. So the
  page draws the text into a picture, and the engine paints it. Page text shows only while
  loading or after an error.
- **Start a compile after sending the frame, not before.** Before: about 4% of starts made
  the next frame late. After: 0.6%, the same as frames with no start.
- **Judge changes by whole-frame `gpu_ms`.** An Apple card overlaps the passes.
