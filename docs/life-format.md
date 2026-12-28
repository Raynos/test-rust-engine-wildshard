# What lives in a zone, and the `.wslife` file

> Written by: Claude. `packages/sdk/src/life.ts` writes the layout, `crates/format/src/life.rs`
> reads it. Whoever changes one changes both, and the version.

People, animals and whatever else moves by itself stand in one file beside the zone's own. The
engine knows five things: bodies, movements, places and ways, offers, and talks. It knows nobody:
no zone's name, look, distance or speed stands in `crates/`, and
`packages/sdk/test/life-general.test.ts` looks after that. A person is a template of the SDK.

The file holds everything that its zone uses. It needs no other zone.

## 1. Making one

```text
node ../../packages/sdk/src/cli.ts life . --room <the game's folder>
```

It is called in the zone's folder and runs `people/index.ts` there, which exports a `LifeRecipe`:
what it wants of the game's code, and a function that gives a `Life` back. The ground that somebody
can stand on comes from the zone's last build. Then `cook life` packs the file, reads it as a page
would, and compiles the zone's shading together with the engine's.

`world.folk` beside the world lists the zones that have such a file, one name in each line, with `voice` behind it if there is a `.wsvoice` too,
and `phones` if there is a `.wslite` (section 6).

Whoever calls out without being asked, such as somebody who sells something, has a line of their own there: the zone, `call`, the place in
metres of the zone, and the recordings that they take in turn, `harbour call 12.5 0 -3 fish-1 fish-2`. The recordings lie in the zone's
`.wsvoice` too: `cook voice` takes their names behind its own. One calls at a time, every 4.5 to 11 s, the nearer the likelier and the
louder, nobody from more than 48 m, never the same one twice while there is another, and nobody while the player talks with somebody.

## 2. The five things in the SDK

```ts
person({
  id: 'keeper', name: 'Ansa', form: 0, look: 0, talks: STANDS,
  plan: [
    { at: { x: 0, y: 0, z: 0, yaw: 0 }, seconds: 20, does: STANDS },
    { way: road, does: STROLLS },
    { way: road, does: STROLLS, back: true },
  ],
  says: [
    { says: 'You are up late.', when: [['hour', '>', 22]] },
    { says: 'Good day.', sound: 'ansa-good-day' },
  ],
})
```

A place is in metres of the zone. `yaw` is where one looks there, in radians: 0 is +z, south, and a quarter turn is +x, east.
`zone.view` and `zone.spawn` count from north instead.

| Thing | What it is |
| --- | --- |
| Form | A shape at four levels, how far each is wanted, how tall it is |
| Look | Twelve times four numbers that only the zone's shading reads |
| Move | Finished moments of all bones, some a second |
| Plan | Legs one after another, each at a spot or on a way |
| Manner | The word on the key, and how somebody takes notice of a player |
| Page | One thing that is said, who says it, its recording, answers, conditions |

A talk begins with the first of its pages whose conditions hold. A page that only follows another therefore stands after
all that can begin, or it begins a talk itself.

A page with answers waits for one of them: the number keys, a click or a tap give it, and E does nothing there. Only answers
whose conditions hold are shown.

- **The world's clock moves everybody.** The plan goes round and round, so nobody has to send where
  anyone is. Only whom one talks to waits, on that page alone, and then hurries after the clock.
- **What goes round must end where it began.** `writeLife` refuses a plan whose next leg begins
  elsewhere, a step three times as fast as the rest, and a movement whose last moment is far from
  its first. It names the actor and the movement. Behind a door, with `hidden`, anything goes.
- **Whoever sits** has `stays` on that leg: they don't turn round on their seat to everybody who comes
  near, only to whoever speaks to them.
- **Conditions** compare a fact with a number. The engine knows `hour` and `times`, how often one
  spoke to them. What it doesn't know is 0. A fourth number compares what is left after so many:
  `['times', '=', 1, 3]` is said at the second, fifth and eighth time.
- **Bodies that share corners stand together in `forms`.** One list of triangles reaches over 65,536 corners at most, and
  those of the bodies between them count too. If the file is refused with "a list is too wide", put families side by side.

**Feet.** `wshard life` says of every movement how far a foot slides while it stands, and how far the body jumps over the seam
of its loop, with everybody on their own round. It refuses the file above 22 cm in the usual step, 32 cm in the worst (a
fiftieth is left out), or where a seam is more than 1.3 times the largest step inside its loop. What helps: make a walk in the
size of who walks it (a child takes more steps for the same way), let a loop hold a whole number of steps, and give a leg
`together` if its movement was made with its way. Where a way bends, people cut the corner by themselves. Who goes a way with
a movement of speed 0 rides on something, and is measured against that. A foot that
swings forward doesn't count, however low it goes, as long as another one stands. At the end it names the largest step
between two moments of any loop: that has no limit yet, so look at it when it is far above the others.

## 3. The zone's shading

`shading` is WGSL with one function:

```wgsl
fn body_look(b: BodyIn) -> BodyOut
```

`BodyIn` has the corner's own numbers, its place in the resting body, which way it looks, the way to
the eye and to the sun, and how much of sun and sky gets there. Then the clock in seconds, and three numbers from 0 to 1:
one of their own, how much they talk, and how loud their voice is, which is 0 for now. `BodyOut` is a colour, how metallic
and rough it is, how many times the zone's sky light it takes, light on top, whether anything is
there, and how much of the usual gloss it has (three.js' `specularIntensity`). `body_number(i)` gives one of the look's twelve, `body_picture(b, uv, tile, wide)` a part of
the file's picture. Lamps, sun, fog and shade come from the engine. If a `BodyOut` made of nothing but plain numbers is
refused for "abstract types", write one of them as `0.0f`.

A zone whose light is its own can ask where a pixel is: `body_place(b)` gives it in metres of the zone, as places in the file are
counted. Only a shading that uses it gets it.

Two lines in the text make people cheaper, where they are true for every one of them. Computers alone read the first, as phones have
no such file.

- `const BODY_HOLES = 32u;`: `there` is only ever false on a corner's kind with one of these bits (here bit 5). Triangles without it
  are drawn without a `discard`, so the card needn't shade what they cover. `0u`: there are no holes at all.
- `const BODY_LIT = true;`: whatever it gives is black metal without gloss, and all its light is in `glow`. Sun, sky and lamps aren't
  reckoned then, only the air and the picture's tones.

**A crowd.** The file may hold any number of people. 160 of them are drawn at once, on a phone 96: whoever can be spoken to and is
nearer than 60 m, and then the nearest of all who are in the picture. Those behind the player take no place.

**Shadows** need nothing from the zone. The nearest 32 people throw the sun's shadow onto whatever of the zone it falls on, out
to 40 m, and it fades over the last third of the way. Where more than 32 are near, the end moves in to the 33rd, so nobody's
shadow goes in one step. Ground in the shade gets none. Everybody has a soft spot under their feet as well; in Low, and beyond
the reach, that is all there is. A shadow has room for a person: 1.3 m to each side of a place 1 m over the feet. A camel reaches
farther, and what lies outside is cut off, so the form of a beast says how much more room it needs: `shadow`.

## 4. The file

The container is the zone's own (`docs/format.md`, section 1) with the magic `WSLIFE1\n`: a root, a
table of chunks with a hash each, and the chunks. A chunk with the flag `PACKED` is packed with zstd.

| Tag | Bytes | What |
| --- | ---: | --- |
| `SKEL` | 16 | A skeleton: its first bone and how many, 64 at most |
| `BONE` | 24 | Where it turns, its parent, its name's number |
| `FORM` | 64 | Triangles by level, distances, height, shadow's room |
| `LOOK` | 192 | Numbers for the zone's shading |
| `BODY` | | Corners, triangles and moments, packed by kind |
| `MOVE` | 40 | A movement: moments, seconds, metres a second |
| `SPOT` | 32 | A place, and where one looks there |
| `WAYS` | 16 | A way: its points |
| `WAYP` | 20 | A point, and the part of the time gone there |
| `PLAN` | 24 | A leg: a spot or a way, what they do, how long |
| `ACTR` | 80 | Form, look, size, plan, manner and talk of one |
| `MANN` | 48 | A manner |
| `TALK` | 16 | A talk: its pages |
| `PAGE` | 48 | What is said, its recording, what comes next, who else says it |
| `ANSW` | 24 | An answer, and the page it leads to |
| `COND` | 16 | A fact, a comparison, a number, after how many it goes round |
| `WORD` | | All words, UTF-8 |
| `THEM` | | The look of the talk box, name and value in each line |
| `WGSL` | | The shading |
| `PICT` | | One WebP |

Names of facts and bones are FNV-1a numbers. A file is refused as a whole if any number in it points
nowhere, so the engine needn't ask again while it draws.

## 5. The `.wsvoice` file

What is said aloud stands beside it, so that a changed word loads no recording again. It is the same container with the
magic `WSVOICE1`. A line is found by the name that its page has.

| Tag | Bytes | What |
| --- | ---: | --- |
| `LINE` | 32 | Its name's number, where its packets lie, how many samples, and a hash of its own |
| `PLEN` | 2 | The length of each packet |
| `SAID` | | Opus packets, line by line: bare, one channel at 48 kHz |

The first two are the head. The engine asks for that, and then for three lines at a time: what the talk that goes on needs
next, then what each person would begin with at this moment, the nearest first, then all that the nearest one can say.
**Nobody can be spoken to before the line is here that they would begin with**, and whoever presses E for the next one sees
three dots until it is. So nobody is silent for want of a file on its way, and nobody waits for anybody else's lines.

Nobody is dumb because the net is gone either. When a request has failed, or one has stood before somebody for 6 s, E shows
all the same, and a press in a talk waits for 3 s at most. Then the line is text with a small crossed-out speaker beside it.
The engine goes on asking, with pauses of 1 to 30 s; when the line comes, the mark goes and it is said from its start.
`voices.now().without` counts both, and the presses that had to wait. A page that has no recording is text without a mark.

A line's packets go to the page before it is wanted: when E could be pressed at somebody, and while the line before it is said.
`web/voices.js` unpacks them with the browser's `AudioDecoder`. Where that is missing or fails, the line is only text.

`wshard voice <zone> --from <folder>` makes it, beside the `.wslife` that is there. The folder has one Ogg Opus file a line,
called as the line's page calls it. A page without a file stays text and
is named. The recordings lie in the zone's `people/voices`, with a list of source and licence beside them, as `zones/brasscap/people/voices.md`.

## 6. The `.wslite` file, for phones

`cook lite <in.wslife> <out.wslite>` makes it from the finished `.wslife` alone, and `wshard life` calls that by itself. It is the
same container with the magic `WSLITE1` and the same tables, so whoever moves, talks and speaks does just the same. All of it
takes 5.8 MB of the graphics card at the most (`lite::MOST_ON_CARD`), wherever one goes:

- **Three shapes:** up to 6,000 triangles for a talk, 1,500 near, 300 far. A list of the `.wslife` that fits is taken as it is, the
  others are made by `crates/cook/src/fewer.rs`.
- **Far shapes are always on the card,** so nobody is ever missing. The finer ones lie in seats: 2 for the finest and 10 for the
  middle ones. The nearest have them, whichever way one looks, and E shows only for whoever has theirs.
- **Movements** keep only as many moments as it takes to be within 6 mm, or 20 mm if there is no room, and a bone is 12 bytes
  instead of 48.
- **The picture** is ASTC, half as wide and high or less.

| Tag | Bytes | What |
| --- | ---: | --- |
| `HEAD` | 64 | Which `.wslife` it is from, the room of a seat, the picture's size |
| `SHAP` | 24 | A shape for near or for a talk: where it lies in `FINE` |
| `FINE` | | Those shapes, each packed by itself |

`FORM` counts its first three levels in `SHAP` and the last in the lists of `BODY`; `PICT` holds blocks. If a zone needs more than
there is, the cook says how much and makes no file. `cook lite <a.wslife> <b.wslite> same` ends with 1 if the second wasn't made
from the first. There are no sun shadows of others on phones, only the soft spots.

A phone asks for the file only where `world.folk` has the word `phones` behind the zone's name. Without it nobody is there on
phones, and nothing is fetched.

## 7. Not here yet

- Voices in the Mac app: it shows the text alone. In the page nobody's mouth moves yet.
- Levels made for each distance, movements in layers, more than 64 bones, a packed picture for computers.
- Light of a place written down when the file is made. The page still asks the ground for it.
