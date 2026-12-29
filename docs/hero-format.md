# Heroes and the `.wshero` file

> Written by: Claude. The layout is written by `packages/sdk/src/hero.ts` and read by
> `crates/hero`. Whoever changes one changes both, and the version.

One file holds one body: its surface, its bones, its movements and its picture. Nothing in it
is code, and the game reads no JSON.

A mount is the same kind of file. Five bones without a skin say where its rider goes: `seat`, `stirrup left`,
`stirrup right`, `rein left` and `rein right`. The player puts any hero there by the joints that all of them share,
so a new mount needs nothing in the heroes' files, and the other way round. There are
`packages/sdk/heroes/horse.ts`, `camel.ts`, `boar.ts`, `elk.ts`, `manta.ts`, and the two that are steered from a deck, `boat.ts`
and `ship.ts`.

## 1. Making one

### In plain code

```text
node packages/sdk/src/cli.ts hero mill/heroes/mill-walker.ts [--out file] [--png file]
```

`wshard new` puts such a recipe into the zone, and its body is made of the same rounded sticks as the zone's people. It says
`imports: ''`, and `make` gives back what `heroOf` of `@engine2/sdk/hero-code` returns. That takes the bones, the corners, four
lists of triangles (near, from 20 m, and two for a crowd) and the movements, all as in `people/index.ts`. The 17 joints of
section 2 are found by the names of the bones, such as `upper arm left`, so all of them have to be there.

A movement is moments of all bones, evenly in its seconds. The engine finds it by its name:

| Name | Goes on by | What it is for |
| --- | --- | --- |
| `idle` | seconds | stands |
| `jump` | speed upwards | goes up; its highest hands reach for an edge |
| `second jump` | speed upwards | jumps again in the air, or else as before |
| `fall` | speed downwards | falls; goes round after its beginning |
| `land` | seconds, on top | gives in the knees after a fall |
| `glide` | seconds, lent | lies on the air |
| `tread` | seconds, lent | stays in one place in the water |
| `swim` | seconds, lent | swims on top of the water |
| `hover` | seconds, lent | stays in one place under water |
| `dive` | seconds, lent | swims under water |
| `ride` | seconds | stands sideways on their own board |
| `ride left` | seconds, on top | a curve to the left on it |
| `ride right` | seconds, on top | a curve to the right on it |
| `ride fast` | seconds, on top | full speed on it |
| `ride low` | seconds, on top | deep in the knees on it |
| `turn left` | seconds, on top | a boat: the helm to the left |
| `turn right` | seconds, on top | a boat: the helm to the right |
| `sail left` | seconds, on top | a boat: the sail to the left |
| `sail right` | seconds, on top | a boat: the sail to the right |

- **Walking** isn't in the list: up to four movements with any other name are ways of walking, such as `walk`, `run` and
  `sprint`. Each goes round and has its `speed`, and the engine mixes the two that are nearest. The left foot comes down as the
  round begins, the right one half a round later, and `down` is the part of a round for which a foot stays. On foot one goes
  5 m a second, and 10 running.
- **On top**: such a movement is added to whatever they do, so it holds only what differs from the resting body.
- **Upwards** and **downwards**: `speed` says how fast, in metres a second. A jump begins with 7.6 and is over when nothing is
  left of it. A fall goes round from the moment `from` on, once it is as fast as its `speed`.
- **Lent**: whoever lacks one of these gets the engine's, fitted to their joints. That shows only online: in `wshard look` one
  walks through the water and falls instead of gliding.
- Whatever else is missing, they do without. The command says at its end what is lent and what is missing.
- `ride` and the four on top of it are for a hero who brings a board, with a bone called `board`. The last four are for boats.

At most: 60,000 corners, 100,000 triangles in all levels together, 72 bones, 64 colours, 32 movements, 3 MB.

### Out of a browser game

The recipes named here lie in the engine's own repository. Such a recipe takes a body out of a game, whose folder one needs.

```text
node packages/sdk/src/cli.ts hero zones/cratefall/heroes/rook.ts --room <the game's folder> --also <Sky Reach's folder> \
  [--out file] [--png file]
```

Each zone has the recipe of its hero in its own folder, `zones/cratefall/heroes/rook.ts` for one, which says what to take.
What they all use is in the SDK: `@engine2/sdk/hero-kit` records, and `hero-board` takes the hoverboard out of a second
game, with `--also`. The spirit is the SDK's own: `packages/sdk/heroes/spirit.ts` puts another body on a zone's hero, with
`--like` and that recipe (it also wants `--from <folder>`, see there). The games' folders are only read. Their own code runs in Node, with its own animator, at fixed steps, and the bones are written down.

`--png` draws the hero on the processor, standing and in every movement. It needs Google's
WebP tools (`brew install webp`), as the making does.

While it records, it compares the body at each speed with the game's own, corner by corner,
and stops if one is more than 1 mm off.

| Rook | |
| --- | ---: |
| File | 2.00 MB, of which 0.26 for the board |
| Triangles, near | 28,000 |
| Triangles, from 20 m | 8,000 |
| Triangles for a crowd, from some 15 m and 60 m | 1,600 and 320 |
| Triangles of the board, near | 6,000 |
| Triangles of the board, from 20 m | 2,700 |
| Triangles of the board for a crowd | 300 and 80 |
| Corners | 35,860 |
| Bones | 50, of which 7 are the scarf and 2 the board |
| Picture | 1024 x 1280, 0.41 MB |
| Movements | 0.29 MB |
| Off from the game's bones | 0.006 mm |

| Spirit | |
| --- | ---: |
| File | 1.17 MB, with the same board |
| Triangles, near | 26,700 (the film's has 530,000) |
| Triangles, from 20 m | 6,600 |
| Triangles for a crowd, from some 15 m and 60 m | 1,500 and 310 |
| Corners | 25,590 |
| Bones | 24: Rook's without face, scarf and fingers, then fingers, hair, heart and face |
| Picture | 512 x 512 |

Its body is brought into Rook's stance bone by bone, and his moves get a small turn on top: arms
nearer to the body, bent elbows, closed hands. Its hair has moves of its own, by speed.

`rider.ts` takes Nalati's rider: 1.25 MB, 27,300 triangles near, 67 bones, and four maps of 1024 pixels
in one picture of 1024 x 1536, with their shade and relief painted in. His arms hang close to him, so from
afar his skin is laid round a pose with the arms spread, or it would sew them to the coat.

The room's own mesh has 40,906 triangles once the armour he starts without is gone. The second
level has small holes in it close up: use it only from 20 m.

Levels of a kind stand in order, the finest first. The third and fourth are for a crowd. Rook is made of
many parts and would fall apart with so few triangles, so there `packages/sdk/src/hero-far.ts` lays one
closed skin round him, whose triangles have one colour each.

Rook and the spirit were online before they had these two. Theirs stand behind everything else, so that
no byte of their near body, clips or picture changed (`tidyBehind` in `packages/sdk/src/hero-kit.ts`). A
page takes 64 paints and Rook had 56, so his far steps use those too and bring only eight of their own. The
engine says it in the console if somebody in a crowd has fewer than four levels.

A boat has masts and sails, and thinning takes those first. So the fourth level of the boat and of the
flying ship is built by hand from a few flat faces (`packages/sdk/src/hero-plain.ts`): the recipe says
where they are, and each takes its colour and its bones from the near body.

`crates/hero` plays it: `Hero::read(file)`, then for each body a `Player`, which is told each
frame how fast it goes and whether it stands (`go`), and gives a matrix for each bone
(`matrices`). It allocates nothing. The small file `crates/hero/tests/post.wshero` is written by
the SDK's tests and read by the crate's, so the two can't drift apart.

## 2. What the numbers mean

Metres, seconds, Y up, little-endian. The body stands with its feet at 0 and faces **+Z**. His
left is +X. Colours are linear; the picture is sRGB.

### A bone's place

```text
place of a bone  = place of its parent x (move, turn, scale)
corner on screen = sum of weight x place of the bone x inverse of the bone x corner
```

A bone always comes after its parent. `scale` never changes in a clip. One of the 17 shared
joints may be named: hips, spine, chest, neck, head, then left and right of upper arm, forearm,
hand, thigh, shin and foot.

### A clip

Samples stand evenly. Between two of them, draw a straight line and make the turn's length 1
again: neighbours never lie on opposite sides. A bone without a track keeps its own `move` and
`turn`.

| Drive | What moves it on |
| --- | --- |
| 0 time | seconds |
| 1 stride | ground covered: `stride` metres are one stride |
| 2 rise | speed upwards: from the start's (sample 0) to none (the last) |
| 3 fall | speed downwards, up to `speed` (sample `from`); then seconds |

So a jump fits any height, and feet don't slide.

- **`from`**: after the last sample it goes on from this one. Without it (0xffffffff), it stops
  at the last.
- **`added`**: the clip goes on top of another pose. Turns are multiplied on the right, moves
  are added. A bone without a track adds nothing.
- **`speed`**: metres a second at which it was recorded. Between two strides, blend by speed,
  and blend the length of the stride by the same part. All strides start as the left foot comes
  down, so they can be blended at the same place.
- **`feet`**: in parts of a stride, when the left and the right foot come down, and when the
  left and the right foot lift.

Strides are recorded four at a time, 32 samples each, because the scarf doesn't do the same
twice. Only the idle clip moves the face.

### A board

A level marked as `board` is of what the body can ride on. It is drawn too while somebody rides,
near and far as the body is. Its bones are called `board`, at 0 between the feet, and `board wheel`,
which turns about its own Z. It looks to +Z, and the body stands on it sideways.

The clip `ride` is somebody who goes straight on. `ride left`, `ride right`, `ride fast` and
`ride low` (deep in the knees) are `added`, one sample each, as strongly as they apply. In all of
them the feet stay where they are on the board, and `crates/hero` leans both together: the roots of
the body and of the board turn about 0. A hero without a board has none of this.

### Colour

```text
painted = smoothstep(0.02, 0.9, the picture's alpha)
colour  = the picture's colour x mix(1, paint, painted)
metal   = 1 where nothing is painted, else the corner's
```

A paint marked `cut` (hair and scarf) is different: leave out what has less than 0.45 alpha,
take the rest as painted, and draw both sides.

Corners marked as an outline make a drawn line round a body: a second skin a few millimetres further
out, with its triangles turned inside out. Its back sides are left out, so one sees only its far side,
where it sticks out behind the body, and it lays no shadow. Everything else shows both sides.

### A spirit

A paint may say that it is part of a spirit, a body that is light and isn't lit. Then the colour isn't
used, `crates/gpu/src/wgsl/spirit.wgsl` draws it, and the corner's free numbers mean something else:

| Part | `metal` | `roughness` | `light` | place in the picture |
| --- | --- | --- | --- | --- |
| 1 skin | darker or lighter | how thick, of 0.3 m | head or not | to the heart, of 1.6 m; hair on it |
| 2 cloth | darker or lighter | to the hem, of 0.25 m | 0 | to the heart, of 1.6 m; 0 |
| 3 hair | which lock | from root to tip | 0 | a lock of strands |
| 4 eye | 0.5 | 0 | 1 | which way it looks |
| 5 brow | 0.5 | 0 | 1 | brows and lashes |

Its light comes from two bones on which nothing hangs, `heart` and `face`. It is drawn after the sky:
first its depth, then its light over what is behind it. `packages/sdk/src/spirit-look.ts` does the same
for the export's pictures, so whoever changes one of the two changes both.

## 3. The bytes

Sections start on multiples of 16, in this order: corners, indexes, levels, bones, paints,
clips, tracks, samples, picture.

### Head, 128 bytes

| At | | |
| ---: | --- | --- |
| 0 | u32 | `HERO` |
| 4 | u32 | version, 1 |
| 8 | u32 | length of the file |
| 12 | u32 | 0 |
| 16 | 16 bytes | name, filled up with zeros |
| 32 | 3 f32 | lowest corner of the box round the resting surface |
| 44 | 3 f32 | size of that box |
| 56 | f32 | metres from the feet to the top of the head |
| 60 | 9 u32 | how many: corners, indexes, levels, bones, paints, clips, tracks; then bytes of samples and of the picture |
| 96 | 2 u16 | the picture's width and height |
| 100 | 6 u32 | where these start: corners, indexes, levels, bones, paints, clips |

Tracks follow the clips, then samples, then the picture, each on the next multiple of 16.

### Corner, 28 bytes

| At | | |
| ---: | --- | --- |
| 0 | 3 u16 | place in the box, 0 to 65535 |
| 6 | u16 | paint |
| 8 | 2 i16 | which way it faces, folded onto a square (octahedron) |
| 12 | 2 u16 | place in the picture, 0 to 65535, from the top left |
| 16 | 4 u8 | bones |
| 20 | 4 u8 | their weights, 255 in all |
| 24 | 4 u8 | metal, roughness, light of its own, 255 on an outline and else 0 |

Indexes are u16.

### The other records

| Record | Bytes | Holds |
| --- | ---: | --- |
| Level | 16 | u32 first index, u32 how many, f32 metres off, u32 1 if it is of the board; those come after the body's |
| Bone | 112 | name, u16 parent (0xffff: none), u16 joint (0xffff: none), move 3 f32, turn 4 f32 (x, y, z, w), scale 3 f32, inverse 12 f32 (three rows of four), u32 0 |
| Paint | 16 | colour 3 f32, which may be above 1; u32 1 if it is `cut`, and 256 x the part of a spirit |
| Clip | 80 | name, u32 each: drive, added, samples, `from`, first track, tracks; f32 each: seconds, speed, strides, stride, `feet` (4); u32 0 twice |
| Track | 8 | u16 bone, u16 kind, u32 where in the samples |

Kind 0 is turns, four i16 a sample, 32767 for 1. Kind 1 is moves, three f32 a sample. With 2
added, there is one sample only, which holds for the whole clip.

The picture is a WebP file with alpha.
