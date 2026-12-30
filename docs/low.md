# Low: how the engine runs on phones

For a plain Galaxy S24 with either chip first, an iPhone 13 beside it, and then as far down as it goes,
to a Galaxy S10. The same zones, shaders and files as everywhere, only less of them at once.
**Nobody has tried this on an Android phone yet.** What a phone can't hold gets coarser. It never gets a hole.

## What stops a phone

| Phone            | What stops it                        | Our answer         |
|------------------|--------------------------------------|--------------------|
| S24, Snapdragon  | binds 128 MiB at once, we wanted 393 | pages in 2 buffers |
| S24, Exynos      | Chrome has WebGPU off for its chip   | none, page says so |
| S10 and its like | Chrome or its driver, by chip        | page says which    |
| iPhone 13        | Safari ends a page at 1.5 GB in all  | 395 MB of buffers  |

## The sizes

`crates/client/src/share.rs` picks one before the card opens, and goes one down when the card refuses,
when it is lost twice, or when the last visit died while loading.

| Size     |  Pages | Tiles | In all | Who starts with it                 |
|----------|-------:|------:|-------:|------------------------------------|
| `phone`  | 16,384 | 6,144 | 472 MB | phones whose chip isn't Apple's    |
| `iphone` | 12,288 | 6,144 | 395 MB | iPhones, and phones nobody knows   |
| `tiny`   |  4,096 | 1,024 | 176 MB | nobody: the last way out, in lumps |

With the low graphics `iphone` has **8,192 pages and 4,352 tiles**, about 299 MB in all (reckoned). An iPhone 13 flies at 60
pictures a second with so many pages. `phone` keeps its 16,384 pages and has 4,352 tiles too.

**How many tiles Low needs.** It had 3,072 until release 52. With that release's zones 52 of 57 places in the ten zones needed
more, and their textures got less sharp, down to the least there is. The fullest place, Cratefall from above, wanted 5,153, so
release 52 has 6,144, of which 5,836 may be taken at once (95 %). An iPhone 13's page had 950 MB at most with those. But
1,278 of the 5,153 were for looks from afar that Low doesn't draw. Without them the fullest place wants 3,875 with an iPhone's
pages and 3,986 with the 16,384 of `phone`. 4,352 tiles allow 4,134, and save 29.4 MB. **The wants are reckoned:** the counter
(`phone`) has to go over the 57 places once more, with both pools.

**Low loads no pictures for looks from afar.** It makes no shader for them, so all of such a look wears the painted one far
away too. Until release 52.1 their tiles came all the same: 530 to 1,278 in each of the ten zones, where one starts there
(`Shaders::tiles_read`).

**High on an iPhone takes the same pages.** With 12,288 of them and four loaders, an iPhone 13 ended the page for its
memory while High was starting: the last reading was 1,416 MB. So on a phone or a tablet `iphone` has 8,192 pages
with any graphics, one worker loads there, and it goes ahead as little as in Low (`Params::on_machine`). High has
all 6,144 tiles, and its shaders read twice as many pictures. What it draws finer is
the picture's size, the zones' own shaders, the sun's shadow and all plants. The land's shapes are Low's.

**iPhones and iPads have no High for now** (`HIGH_ON_IPHONES` in `web/phone.js`). Their settings offer Low and Custom, whoever
had picked High starts from Low, and Custom changes only its switches: the zones' own shaders stay off. `low=0` in the
address still gives High, for tests.

**And fewer shaders at once.** Safari's graphics process has a limit of its own, 300 MB, and an iPhone 13 ended High
there too. What was read of a shader stays in that process as long as its module lives. The ten zones have 125 shaders
of their own beside their ten skies (counted), 5 to 20 each. So in High on iPhones and iPads 40 may sit at once, one
in twelve of them free (`own=40`): the nearest zone's whole, and nearly always a second's. A zone sits with all of them
or with none, and without them it keeps the look that Low has. What loses its seat is dropped. Six places in three
zones looked the same with 40 as with 80 (compared in Chrome). Whether it is enough no phone has said yet.

When the menu changes the graphics on a phone, the old page first stops its workers and gives the card's memory back
(`engine2.leave`), and only then the new one loads. An iPhone 13 kept 320 to 410 MB of the old page all the same, since
Safari goes on in the same process. So iPhones and iPads go by `fresh.html`, the only file without the two headers for
shared memory: between such a page and one with them Safari takes a new process, and the old one goes as a whole. High
then peaked at 962 MB there, and at 1,296 to 1,409 before (measured with a trial of the same way). Without that file, or
with a service worker that doesn't know it, the page loads again as before.

**Loading the page again** leaves 80 to 90 MB in the same process each time: settled 800, 877 and 970 MB, and at the start
865, 1,060 and 1,251, of 1,536 (measured on an iPhone 13 in Low). So on iPhones and iPads each tab counts, and each time that
it loads again it goes by `fresh.html` as well (`RENEW` in `web/index.html`, `renew=` in the address). Ten loads in one tab then
peaked at 826 MB. Every third time it was 1,235, and without it 1,594, and the page ended at the eighth. The loading picture
comes 2.3 s later that way, 6.2 s after the click, and one can fly 2.9 s sooner, after 14.4 (medians, all measured, and before
`fresh.html` waited for its own picture). It goes there before anything begins. A page before has asked whether that way is open,
once one could fly, and the yes holds for that version of the page. Without storage or that file the page simply starts.

**A page that iOS ends** says nothing, and Safari tells no page how much it holds. So a phone keeps the last minute of a flight in its
report, which the next visit sends: for each 5 s the pictures a second, the MB to the card, the worker's memory, the longest wait for
the card, how late the page's own clock came, and whether it was hidden or changed its size. It also says which graphics and
which `renew`. Nothing new runs for it: it is read in the look that a phone's page takes once a second anyway.

Every other list holds at least twice the most that the ten zones put into it. Should one be full, what is farthest
is left out, and the phone sends a report.

- **Two buffers for pages.** Where a card binds less than all pages take, they lie in two buffers of 128 MiB
  at most, and each shader's text is changed for it as its module is made (`wgsl::in_two`). A word of a page
  then costs one comparison more. Every other card gets the text it always got. It takes nine storage buffers
  in a stage instead of eight.
- **Rows of pixels.** Detail is asked for the rows that are really drawn, but never for more than `pages / 25`:
  491 with `iphone` and 655 with `phone`. More rows only make everything coarser, since the pages don't get more.

## What Low draws

The aim: 60 pictures a second, steady through three minutes of flight. The menu has Low, High and Custom, and
Custom has switches for plants, shadow, glow and smooth edges. One sample a pixel and the lists are built;
the rest is being built and tried on an iPhone 13.

Beside it what starwild.io does, a game in the browser that runs well on phones.

| What              | Low                                 | starwild.io        |
|-------------------|-------------------------------------|--------------------|
| Pictures a second | 60 at most, and steady              | not known          |
| Pixels drawn      | 1 to 2 for a CSS pixel, by speed    | 1.15 each way      |
| Smooth edges      | none, one sample for each pixel     | none               |
| Glow              | a switch                            | none               |
| Shadow of the sun | none                                | small map, 2 taps  |
| Plants            | full only 0.35 as far out           | 0.35 of them       |
| Far away          | far shapes, to the horizon          | ends at 1,800 m    |
| Shaders of a zone | its own near by, else painted look  | not known          |
| To download       | the first picture's zones, then on  | 1.9 MB, land 10 MB |

## What Low loads, and how

What takes a hot iPhone 13 its pictures in flight is the loading. So some of it goes by the phone:

| What                         | iPhones            | Android phones       |
|------------------------------|--------------------|----------------------|
| Workers that load            | 1                  | 4                    |
| Ahead at once                | 4 requests of 4 MB | as much as the line  |
| Detail in fast flight        | for half the rows  | all of it            |
| Asked for before it's needed | 0.25 s ahead       | 0.25 s ahead         |

The first two go by the browser's name, since loading starts before the card is known. The third goes by the pools.
Whether an Android phone needs them too, nobody knows before one has flown.

**Pictures of floors.** Low has no shader of a zone's own on the ground. So each zone has `name.floor` beside it,
2.1 MB: its floors seen from above. Only Low loads them, only once one can fly, and only for the four nearest zones.
Each holds the `root_hash` of the zone file that it was made for. The page refuses another's, and says so in its
report.

**A zone that is too much for a phone** has a plainer file of its own, made from the same pack. A phone always takes it,
a computer only in Low. Nine Dragon City is the first one: as it is, it wants more pages than an iPhone has even with
the least detail, and several times the tiles. `zones/nine-dragon-v2/tools/lean.ts` leaves out what is small, lets a
district's things leave sooner, makes the pictures smaller, and gives signs a shader that asks for no lamps. All that is
solid stays, and so does what stands in for things from afar: plainer, but never a hole.

    node zones/nine-dragon-v2/tools/lean.ts city.wspack lean.wspack    # then cook and renew as for any zone
    node zones/nine-dragon-v2/tools/lean.ts city.wspack floor.wspack --for-floor    # only for cook floor

Put it into a folder `lean` in the folder with the shards, under the zone's plain name. Beside it go its `.tables`, its
`.floor`, and a `world.wsworld` and `world.kinds` that were made with it. `tools/pages/prepare.ts` checks that they
belong together and lays them out as `lean_…`. The engine takes them by those names: `files_for` in
`crates/client/src/params.rs`. Without the folder a phone would take the whole zone, and nothing on it says so. So
`tools/pages/lean.ts` stops an upload if a phone's names lead to the whole file of a zone with `phones none`, or of one with
a plainer file, and if any file is empty.

**A file for phones that pack.** One more folder can lie beside `lean`, made and laid out alike: `phone`, for a phone that
packs its shapes, as iPhones do. Its store holds more of them, and the same file with plain shapes would be too much:

| Who            | First    | Then     |
|----------------|----------|----------|
| Computer, High | the zone |          |
| Computer, Low  | `lean_`  | the zone |
| Phone, packed  | `phone_` | `lean_`  |
| Phone, plain   | `lean_`  | `phone_` |

A computer with little graphics memory takes the row of Low, and a phone the same row in High as in Low. The file counts
only with a `world.wsworld` of its own, since another's knows another file.

`tables` lets a zone take 64 MB of a loader to open, and not 32, if its plainer file lies beside it as `lean_<zone>.wshard`
and isn't empty. So for an upload it lies in both places, there with its `.tables`.

Everything that is tied to a zone file's sum has to be made for the plainer file too. The inhabitants' ways aren't yet,
so nobody lives there on a phone.

**A zone that phones can't carry at all**, or not yet, keeps its card in the menu there, and the card says that it needs a
computer for now: `zone.menu({ phones: false })`. With `phones: ['iphone', 'phone']` it is open to phones with those pools
only. PLAY, the pause and the map don't lead there. Whoever flies in by themselves is told the same, and isn't stopped.
Changing it takes `wshard traits` and `tables`, and no cook.

When a phone is too slow, it shall step down by itself in this order: size of the picture, detail of what is
far, plants. It goes back up slowly. Whoever picks a setting by hand keeps it.

## What we would like to know from a phone

Every failure sends a report by itself, with the chip and its limits, never the phone's model. In this order:
does it open, which size did it end with, how long is a picture on the card, and does it get slower after ten
minutes, when it is warm.
