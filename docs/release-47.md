# Release 47

Built and checked on 26 December 2026, not yet online.

The page, the server and the Mac app say `26f33ddd`. No such commit is on GitHub: `62eb0a0a` has the same files. We only changed one
message in between. Whoever gets a report with `26f33ddd` in it looks there.

The world opens on Windows PCs and on Macs with an Intel chip, which were refused until now. After a jump the land is sharp
again within seconds. It takes less graphics memory. The ten zones, all heroes and the music are [45's](release-45.md).

## In

- **Windows PCs and Intel Macs may come in.** Their graphics cards can't read the form that our pictures have (ASTC), and the page
  sent them away. Now it makes the form that they read (BC7) out of the same files, so the download stays the same. It
  should work, but **nobody has tried it on a real one yet**: it was only drawn on a Mac with an Apple chip that did as if.
  How to try it, and what to send us:
  <https://github.com/Raynos/test-rust-engine-wildshard/blob/main/docs/try-on-a-pc.md>
- **On such cards the canvas follows the speed.** When fewer than 50 pictures a second come, it gets smaller, and later it tries a
  larger one again. Macs with an Apple chip do as before
- **The Mac app holds a part for Intel, too,** in one program. It isn't offered for download
- **After a jump the land is sharp again within seconds.** It could stay coarse for half a minute, although its finer shapes were there
- **No dark patches any more from a single broken pixel.** The glow round bright things spread such a pixel over hundreds of others.
  In Sky Reach a flat dark octagon stood before the camera for seconds
- **"Copy details" stands in the settings,** for a world that runs and looks wrong. Up to 46 one could only copy when it had stopped
- **A slow computer tells us once:** with fewer than 25 pictures a second for a minute of flight, one report goes out with the
  numbers of the corner and nothing about the person. On Windows with a weak chip beside a strong one, the page says how to
  choose the other
- **Less graphics memory.** On cards that can count in half-size numbers, about 1 GB less in Pine Hollow's wood and the zones after
  it, and 0.2 to 0.35 GB less at the start. Measured on one Mac at full size. In Mossgate the grain of the wood sparkles a little
  differently; all else looks the same
- **A new release is weighed before it goes up.** It is refused if it takes more memory than the page online, unless somebody says
  by how much and why
- **For whoever makes zones:** a shader that is too big is refused before the cook, not at its end

## In the world

- Nothing changed. All 53 files of the world are 45's, byte for byte, and keep their names with `-45`. So whoever comes back
  loads no zone again
- The page itself is about 16 KB larger

## How it was checked

- The files of the world were compared with 45's by their sums: 53 of 53 are the same
- Tests on the page's own commit: 1,169 in Rust, 55 more on the graphics card, and 84 files of them in TypeScript. None failed
- Walks: 600 in each of the ten zones, with the same dice, by the walker before and by this one. The counts of holes, falls and
  walkers held are the same in all ten
- Ten zones, each from near and from far, and Pine Hollow's wood, beside release 46 with clock and wind held: nine zones differ by at
  most 0.0064 % of the dots, the wood by 0.0024 %, and Mossgate by 0.99 %, where the grain of the wood sparkles differently
- The near ones and the wood once more with middle pools: eight zones are the same but for 0.004 % of the dots, the
  wood but for 0.016 %. In Mossgate 0.99 % of the dots differ, all in how the wood's grain
  sparkles. Sky Reach first differed by 2.3 %, because our picture came before the detail stood still. Six visits in
  turns showed it: after 24 seconds 46 and 47 are as alike as 46 is to itself
- All ten zones and the wood drawn with BC7 on the Mac's card, and looked at: nothing missing, no wrong colour
- Played for 302 seconds in Chrome on the graphics card, on foot and in flight over the borders, map and settings opened. No
  error, no warning, no file missing
- Whoever comes back from 46, in Chrome and in Safari's engine: no zone, no table and no hero comes again
- "Play with others" was seen and pressed at a computer's and at a phone's size, in Chrome and in Safari's engine
- Two browsers on the new server, on one Mac, see each other with their names, and each sees the other walk. So do a page of 46 and one
  of 47 together: whoever still has 46 open doesn't lose the others
- Memory at the start, beside 46 and in turns: not heavier. The part outside the corners is 2,372 MB and was 2,392, and the whole is 0.3 to 1.1 GB
  less
- **Memory in Pine Hollow's wood: red.** Beside 46, in turns, the whole is 0.9 to 1.9 GB less. But the part outside the corners is 127 MB more,
  2,323 MB and not 2,195, and at most 40 may be chance. We publish anyway, because the whole counts. See the faults
- `publish.sh` with all its checks, uploading nothing: "Fly early" in Chrome and in Safari's engine, every zone alone and in the world, the
  menu in three browsers, and who comes back from 46. That last check never had the old page since 25 December, because of a
  fault in the script. It's mended
- The Mac app: both halves are in it and make the same list of the world's files; its 40 tests pass

## Known faults

- Those of [release 46](release-46.md). Land that stays too coarse in Sky Reach after a stop in full flight is still among them: whether
  the quicker return helps there wasn't tried
- No Windows PC, no Intel Mac and no real phone has drawn this release
- Two people on the real address: not done. Our one try, with 46, ended before the world was there, and later the line from here was too
  slow, never more than 4 MB a second. It was only tested on one Mac
- **For us: in some places the graphics card's driver keeps more room for the shaders.** In Pine Hollow's wood it is 70 blocks of 8 MB, and 56 with
  46. At the start it is 70 and not 72. It comes with the thin corners alone, in three pairs of three. The most is no higher than
  before, but 47 gives none back in the wood. Why it doesn't, we don't know. For 48 we try the colour tables as constants
- **For us: `world.kinds` is 10 to 39 KB too low for each zone.** It says how much main memory a zone keeps, with the text of its shaders,
  and the thinner corners make that text longer. All ten zones keep 20.58 MB, the file says 20.34, the budget is 33.55, so no zone
  is turned away for it. The cause: `KINDS_BY` in `crates/client/build.rs` doesn't name the engine's shader files, so the fingerprint
  stayed the same and the page takes the file. `tables check` with this release's own program says that the list is to be made
  anew. We left it, since the files of the world stay 45's
