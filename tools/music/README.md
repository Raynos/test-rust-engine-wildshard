# The music

> Written by: Claude. Makes the music of the page: one piece for each kind of zone and one for the roads.

```bash
PLAYWRIGHT=/path/to/playwright-core node tools/music/render.ts --rooms ..   # all, about two minutes
... --only village,roads --pictures out/music-pictures                      # some, with pictures of the wave
node tools/music/whole.ts                                                   # is there a file for each piece?
PLAYWRIGHT=... node tools/pages/music.ts                                    # does the page play them right?
```

The files go to `out/music/music-<kind>.m4a` and never into git. `publish.sh` puts them online with the
zones' data. `render.ts` also says how long each loop is, for `zone.music(...)` in the zone's `zone.ts`: commit that
after a render. **Nothing here ever makes a sound:** pieces are played into memory, and what comes out is
judged by its numbers.

- **`rooms.ts`: eight zones play their room's own music,** by the room's own code, which is read from the
  folders beside this repo and never changed. The file says which piece is taken and wires it up as the
  room's mixer does, but without compressors. A room's recorded tracks are not used.
- **`pieces.ts`: the roads, the village and Glowfen** have no room, so their pieces are written there, as
  chords and tunes in plain text, for the instruments in `kit.ts`.
- **`stage.ts`: a loop has no seam** because nothing is cut. All notes that begin within its length are
  played, and what still rings after its end is added to its beginning. A tone that never stops fades
  over into itself.
- **Browsers cut the start of an AAC file at different places.** So the file holds a quarter of a second
  more on both sides of the loop, and the page loops from 0.25 s on: a cut of a few ms changes nothing.

**A new zone:** add its piece to `rooms.ts` or `pieces.ts`, and its name with the number of its bars to
`PIECES` in `render.ts`. Until then the music of the roads plays there.

**What the numbers mean.** All files have -20 LUFS and a true peak under -2 dB. `seam` compares the place
where the loop closes with the other bar lines of the piece: "sharper than at 100%" with a step of 0.1 or
more is a click. `range` over 10 means that the quiet parts are lost beside other sounds. A piece with most
of its level under 150 Hz is nearly silent on a phone.
