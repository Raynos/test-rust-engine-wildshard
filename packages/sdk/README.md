# @engine2/sdk

> Written by: Claude. How to write a zone: ordinary three.js in TypeScript goes in, a scene
> pack (`.wspack`) comes out. No browser is involved. What the numbers in the pack mean is in
> [docs/architecture.md](../../docs/architecture.md), section 4.

## Commands

In a repository of your own: `npx wshard ...`, and [Build a zone](../../docs/build-a-zone.md) says how to begin.
`<zone>` is a folder or a slug. Node has to be 24.18 or newer: older ones make other bytes of the same zone.

In the engine's repository: `pnpm install` once in its root, then `pnpm wshard ...` inside a zone, or this program's
file with Node. For the cook, `cargo build --release -p cook`, with rustup's `cargo`: Homebrew's own doesn't follow
the version in `rust-toolchain.toml`.

| Command | Does |
| --- | --- |
| `wshard new <slug>` | Makes a small working zone |
| `wshard build <zone>` | Writes `out/<slug>.wspack`, then cooks it |
| `wshard check <zone>` | Builds twice in fresh processes, compares |
| `wshard life <zone>` | Puts who lives there onto its ground |
| `wshard look <zone>` | Shows it in the engine, on this computer |
| `wshard map <zone>` | Draws it from above for the world's map |
| `wshard hand-in <zone>` | Makes the one file that you send |
| `wshard inspect <pack>` | Lists what a pack holds |
| `wshard compare <old> <new>` | Finds surface that is gone, new or moved |
| `wshard places <old> <new> <list>` | Finds named places that moved or were covered |
| `wshard hero <recipe.ts>` | Makes the zone's [hero](../../docs/hero-format.md) |

- `--rough` draws shaders that aren't ported yet in grey and lists them as losses.
- `inspect --png look.png --from 6,4,82 --to 2,1,40` draws a picture, and `--glb look.glb`
  writes a file for Blender. Neither runs your shaders, so those show a stand-in colour. Add
  `--exposure 4` for dark zones.
- The packed kit brings the cook, and `hides` and `above`, for some systems, and says so if it has none for yours.
  `WSHARD_COOK`, `WSHARD_HIDES` and `WSHARD_ABOVE` name others. In the engine's repository cargo builds them:
  `-p cook`, `-p cook --example hides`, `-p format --example above`. `watch` isn't built yet.
- `check` says "Not checked: what shaders hide by distance" without `hides`. A zone without shaders of its own can do without.
- Outside the engine's repository `check` also asks TypeScript. An option that doesn't exist, such as
  `transparent: true` in a shader, does nothing and says nothing; only the types find it.
- `build` has Chrome compile every shader of the pack, on its software adapter, and fails with the
  line Chrome refuses: naga lets through some that a browser then doesn't draw. It needs Chrome, or
  `CHROME` with its path; `WSHARD_SHADERS=off` builds without this check.

## A zone

`zone.ts` in a folder of its own. `wshard new` makes one that works, with all that belongs beside it:

```ts
import * as THREE from 'three';
import { defineZone, solid } from '@engine2/sdk';

export default defineZone({ slug: 'pine-watch', name: 'Pine Watch', seed: 7 }, (zone) => {
  zone.sun({ azimuth: 215, elevation: 24, colour: '#ffd9a0', intensity: 3 });
  zone.part('tower', (part) => {
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(6, 7, 30), new THREE.MeshStandardMaterial({ color: '#8d8778' }));
    part.add(solid(wall, { surface: 'stone' }));
  });
  zone.spawn([0, 0, 20]);
});
```

`zone.scene` is a plain `THREE.Scene`. Anything you add to it is carried or reported.

## The calls

| Call | What it does |
| --- | --- |
| `zone.part(name, (group) => ...)` | A named piece of the zone |
| `zone.ground(height, { material, ... })` | Solid ground, see below |
| `zone.heightAt(x, z)` | Height of that ground |
| `zone.road(name, { points, width, ... })` | A road laid into the ground |
| `zone.field(name, shapes, options)` | Grass and crops, grown from a map |
| `zone.scatter(name, thing, n, place, ...)` | Copies, see below |
| `zone.sun / sky / ambient / fog` | The light and air |
| `zone.fog({ ..., height?, beyond? })` | Haze to a height and past the border |
| `zone.exposure / halo` | Brightness, and the glow seen from afar |
| `zone.glow(0.8)` | Bloom, 0 to 1; or `glow` in a space's options |
| `zone.grade((light) => ...)` | The last colour step; also per space |
| `zone.light({ at, range, ... })` | A lamp; may pulse, or follow a live value. At most 834 in a zone |
| `zone.space(name, options, build)` | An interior or level with its own light |
| `zone.opening({ from, to, at, size })` | A hole from one space to another |
| `zone.mover(name, object, motion)` | Something that moves |
| `flock(space, name, random, { shape, ... })` | Fish or birds on their round |
| `zone.live(name, value)` | A number the game can change |
| `zone.spawn(at, facing)` | Where people start, and where they look |
| `zone.ride(name, { kind, at, craft })` | Something to ride |
| `zone.route(name, { from, to, ... })` | A road's centre line |
| `zone.hero(name, { called })` | Whom one is here: see A hero below |
| `zone.view([x, y, z], yaw, pitch)` | From where the menu shows it |
| `zone.menu({ early, card, phones })` | Its card says "Early version"; or no card; `phones` says which carry it |
| `zone.music(seconds)` | How long its loop is: see Music below |
| `zone.inside(words)` | "in the mill", if "in Mill" is wrong |
| `zone.underfoot(...shaders)` | What the ground wears: phones keep it |
| `zone.keepsAfar()` | Phones keep the `far_` looks: a town's windows |
| `zone.keepsGround()` | Phones keep the ground's shader: wet streets  |
| `zone.coarseOnPhones()` | Phones keep the coarser land of release 54 |
| `zone.steepest(degrees)` | One walks up to there, 30 to 70; else 50 |
| `solid(object, { onFoot: true })` | Holds only people on foot: over a rail |
| `unseenWalls(shapes, { name, only })` | The room's own hidden walls at deep falls |
| `far(object, 'none', { gone, loads? })` | Leaves with distance, may load on |
| `wgsl({ matt: true, ... })` | Your own shader, with no highlight at all |
| `high(code, low)` | In WGSL: not on phones, or `low` there |
| `strands(object)` | Hanging plants: beads go before strands |
| `undergrowth(object)` | Small plants in a crowd, not of `kind` 'plant' |
| `zone.look({ shade, frame, ... })` | How its light and picture are finished |
| `zone.tryLook({ ... })` | The same, only shown with `?looks=1`. `false` and 0 count |
| `zone.cliffs({ rock, wall?, tuft?, flank?, pillars? })` | What cliffs wear beside the roads |
| `zone.winds.stream(name, { along, ... })` | Air that carries along a line |
| `zone.winds.lift(name, { at, top, ... })` | A column of air that lifts |
| `zone.winds.blast(name, { from, to, ... })` | Throws people in an arc |
| `zone.winds.lost(name, { at, ... })` | No way on: a fall there is undone |
| `zone.winds.hard(name, { at, ... })` | The same, but who jumps there stays |
| `zone.winds.dark(name, { at, top, radius })` | Rock on a wind's way: black |
| `zone.winds.deep(y)` | A fall ends at this height |
| `zone.winds.wind(x, z)` | The way that the wind goes in sails |
| `zone.winds.air(low, high)` | Between these heights ships fly |
| `zone.loose(/crate/, { shape, kg })` | Things to push over, by shape name |
| `zone.water.add({ high, bed, low?, past? })` | Water to swim in |
| `zone.winds.ladder(name, { foot, ... })` | A ladder, up and down |
| `zone.winds.wall(name, { foot, ... })` | A wall to climb, sideways too |
| `zone.mount(name, { where })` | What H calls here, such as a horse. With `own` it is one that you bring |
| `zone.random(name)`, `zone.noise(name)` | Seeded chance, see below |
| `zone.swapMaterials((m, object) => ...)` | Replace materials in one place |
| `zone.loss(text)` | Record something the port left out |

`zone.look({ eye: { bright: { at: .42, to: .66 }, dark: { at: .16, top: .24, to: 1.7 } } })` is an eye that gets used to dark
and bright. It closes when the picture is brighter than `bright.at`, down to .66 of the light, opens when it is darker than
`dark.at` as long as its brightest eighth stays under `dark.top`, up to 1.7 times the light, and leaves everything between as
it is. `halls` is another pair for the zone's own halls, and `opens` and `closes` say how fast. It begins at the zone's border
and never goes in a step. A zone that says nothing has none; so far phones and Low have none either (`?eye=1` tries it there).

`zone.look({ air: { far: 1, light: 1, mist: 1, clouds: 1 } })` gives the zone the world's air, each part from 0 to 1. `far`: from 250 m on
things go over into the sky behind them. `light`: warm sun, cool shade, leaves that glow against the sun, and in a wood more light,
with sunbeams where it has `sunShadows`. `mist` lies low in a wood. `clouds`: their shade drifts over open land. What it leaves out it
doesn't pay for, and a zone that says nothing looks as it did. Phones and Low have none. `?air=0` shows it without.

`zone.look({ sunShadows: true, beams: { strength: 1.3, colour: [1, .815, .51], high: [14, 34] } })` lets the air shine where the sun
gets through to it, from 4 m to `reach` (44 m) from the eye. The live shadows say where that is, so it needs `sunShadows`. `high`
is where the crowns or roofs are: above them all air is sunny, and that would be a veil. `shafts` is something else: it draws
out what is bright on the screen, so it needs a piece of bright sky in view, and is gone with the sun at one's side. A shader that already adds
the beams' mean to its own light gets it twice with these: take it out there. None in halls, in Low and on phones (`?beams=1`).

`zone.look({ outside: .45 })` is for a zone whose room closes its lens when one looks at it from outside: whoever looks
in from another zone sees that share of its light. Left out, all of it. The lens itself is `lens: { exposure, key, share,
most }`, by the room's own numbers. `glowFrom` lets light glow whole from that brightness on, and `tall: true` beside
`sunShadows` keeps live shadows for a flyer among houses that go up as far as one flies. `shadowsFrom: 280` beside it leaves out
the shadows of whatever stands more than 280 m from the camera towards the sun; without it that is 800 m. A neighbour's cliffs
with live shadows darken your land too. With `own_sun=1` in the address, a trial, only a neighbour with the same sun does,
and of any other just what stands within some 27 m of the border, such as the trees along the ring road.
`lampFade: 1.6` is for a room whose lamps get weaker by that power of the distance and not by its square: the last number of its
`PointLight`s. With 2 such a hall stays much too dark away from its lamps. It counts for all lamps of the zone and needs no new cook.

A space has the same calls as the zone, from `part` to `mover`.

`contact: 1` draws a thin dark line where things meet: a post on the ground, a stair and the next. It is for zones whose room
shades its creases on the screen, costs nothing elsewhere, and phones don't have it.

**Tried in one zone only** so far, so look closely: `glowFrom`, `evenGlow`, `inShade` of a field, `phones` and `early` in
`zone.menu`, and `zone.swapMaterials`. `shade` and `back` in `zone.look` are two ways to say one thing: say one of them.
**Where 0 looks.** `facing` in `zone.spawn` and `yaw` in `zone.view` are radians: 0 looks north, to -z, and more turns to the
left, so `Math.PI / 2` looks west, to -x. `pitch` is up if it is above 0. Bodies are different: whoever lives in a zone looks
south, to +z, with a `yaw` of 0, and their quarter turn looks east, to +x.

**Music.** A zone may have one piece of its own, a loop: `music-<zone>.m4a` in its folder, AAC in stereo with 32,000 samples a
second, 3 MB at most. A loop has 300 seconds at most; at 96 kbit a second about 250 fit into the 3 MB. The page begins a quarter of a second into the file and
goes back there after `seconds`, so the file holds a little more than the loop: before it the loop's last quarter of a second
once more, and after it the first. `zone.music(seconds)` is the loop alone. With ffmpeg, from a loop of 96 s (95.75 is its
length less a quarter):

```text
ffmpeg -i loop.wav -filter_complex "[0:a]asplit=3[a][b][c];[a]atrim=start=95.75,asetpts=PTS-STARTPTS[x];[c]atrim=end=0.25[z];[x][b][z]concat=n=3:v=0:a=1" -ar 32000 -ac 2 -c:a aac -b:a 96k mill/music-mill.m4a
```

The file may be longer than its loop by one second, no more, and may hold nothing but the sound, no picture of an album. Take the file as this line makes it: others are refused.
`wshard hand-in` counts its packets and says what isn't right.

What still rings at the loop's end has to sound over its beginning, or one hears it stop. Ours are as loud as -20 LUFS.

**A hero.** On foot one is a spirit, or whom the zone says: `zone.hero('mill-walker')` asks for `mill-walker.wshero`. Choose a
name that no other zone has, such as one with your zone's in it. `wshard new` puts a recipe into `heroes/`, a body of rounded
sticks that walks, runs, jumps, falls and lands, all in the zone's own code. [The page about heroes](../../docs/hero-format.md)
lists every movement that the engine looks for. Swimming and gliding show only online, unless your hero brings their
own. A hero has 3 MB at most, and needs a line in `credits.txt`, also if you made it.

**Ground.** `height` is `(x, z) => y`. Of the options only `material` is a must.

| Option | Without it | What it is |
| --- | --- | --- |
| `step` | 2 | Metres between its points |
| `size` | 500 | Metres across; 500 fills the zone |
| `centre` | `[0, 0]` | Its middle, x and z |
| `colour` | none | `(x, z, y) => '#6b7a4a'`: colour by place |
| `surface` | `'ground'` | What it is made of, as in `solid()` |
| `name` | `'ground'` | Its name in lists |

Half the `step` makes four times the triangles; `thinLand` below leaves out those that the land doesn't need. `colour`
multiplies the material's colour, and a material of three.js needs `vertexColors: true` for it:

```ts
const moss = zone.noise('moss');
zone.ground(height, {
  material: new THREE.MeshStandardMaterial({ vertexColors: true }), step: 1.5,
  colour: (x, z) => (moss.fbm(x / 20, z / 20) > 0.5 ? '#5d6b35' : '#6e5a41'),
});
```

A shader of your own gets that colour as `p.col.rgb`, linear, and has to use it itself. The same goes for the `colour` and
`vergeColour` of a road.

Shadows on the ground are only as fine as its points, 2 m apart by default: a trunk's or a post's shadow
can break up. `inspect --png` draws them sharper than the engine does.

**Chance.** The same zone, seed and name always give the same numbers.

- `zone.random('trees')` has `next()`, from 0 up to but not including 1; `range(min, max)`; `int(min, max)`, which can
  give both ends; `chance(0.3)`, true three times in ten; and `pick(list)`.
- `zone.noise('hills')` is smooth over the land. `at(x, z)` is 0 to 1, with about one bump a metre, so divide x and z for
  bigger ones. `fbm(x, z)` adds up four sizes. It is 0 to 1 too, never below zero, and seldom close to either end. Hills
  60 m wide that go 5 m up and down: `(hills.fbm(x / 60, z / 60) * 2 - 1) * 5`.

**Copies.** `zone.scatter` calls `place(at, i)` for each copy. Set `at.position`, `at.rotation`, `at.scale` and
`at.tint` there, or return `false` to skip that one. A fifth argument is free to leave out:

- `kind` is what the copies are, as under "Marks on objects". It tells the cook how they may get simpler far away. A
  `'plant'` isn't solid, throws no baked shade and is gone where it is only a few pixels high. Say `'tree'` for trees.
- `far: 'none'` lets copies of any kind go like that.
- `solid: { shape, surface }` does what `solid()` does.

```ts
const random = zone.random('trees');
zone.scatter('trees', tree, 1500, (at) => {
  const x = random.range(-240, 240), z = random.range(-240, 240);
  if (Math.hypot(x, z) < 30) return false;
  at.position.set(x, zone.heightAt(x, z), z);
}, { kind: 'tree' });
```

**Lamps.** `range` is how many metres the light reaches, `intensity` is in candela as in three.js, and `cone`
makes a spotlight, with half angles in degrees. The lamp is only light: draw its glass yourself.

```ts
zone.light({ at: [34, 9, 26], range: 18, colour: '#ffb860', intensity: 30 });
zone.light({ at: [0, 12, 0], range: 25, intensity: 80, cone: { to: [0, 0, 0], outer: 30, inner: 20 } });
```

**Water.** `zone.water.add` is for swimming only, and draws nothing. `high` and `bed` are functions of x and z:
how high the water stands, or `undefined` where there is none, and the ground under it. Water less than 1 m deep
is left out, so dig the bowl into your ground first. So is water that falls by more than 1 m within 2 m, such as a cascade. It ends with the zone's square, 250 m from the middle, unless `past` says
by how many metres it goes on, at most 24: a sea whose beach lies out there. The road round the zone stays dry. If all of it is too shallow, `build` writes no
`<zone>.water` and doesn't say so. With `?zone=` alone people swim there too. The surface that one sees is a mesh of your own, see-through or with a shader:

```ts
const inPond = (x: number, z: number) => Math.hypot(x - 62, z - 48) < 15;
zone.water.add({ high: (x, z) => (inPond(x, z) ? 1.2 : undefined), bed: (x, z) => zone.heightAt(x, z) });
const pond = new THREE.Mesh(new THREE.CircleGeometry(15, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#2f5d6b', roughness: 0.1, transparent: true, opacity: 0.8 }));
pond.position.set(62, 1.2, 48);
zone.part('pond', (part) => part.add(pond));
```

**Marks on objects:** `solid(object, { shape, surface })`, `kind(object, 'tree')` and
`far(object, 'none')`. On a group they cover everything inside. A kind is `'static'`, `'plant'`, `'tree'` or
`'rock'`; there is none for water. `shape` is `'mesh'`, `'box'`
or `'none'`, and `solid` works on hidden objects too. **But the cook makes solid what is drawn**,
not these shapes: they serve the checks here and trunks of trees. It leaves out what is seen through, plants,
the pieces that their shader really moves, and whatever has one of these words in its material's name: glass,
water, river, waterfall, foam, fire, flame, smoke, steam, mist, fog, cloud, leaf, leaves, foliage. A wall of
"waterfall rock" holds people only if you say `solid(wall)`: that goes before the word, and `wshard hand-in`
lists all that is soft by such a word alone. For a floor that must hold all the same, such as a
bridge of light, say `solid(object, { always: true })`: then this very shape holds people, from the
side it faces. The cook warns of floors that you made solid and that people fall through.

**A rail over a deadly drop:** people on foot can jump over it. Put a wall that nobody sees over the rail, its front to
those who stand there, and say that it holds only them. Whoever glides, rides or flies goes through, and so does the camera:

```ts
const wall = new THREE.Mesh(new THREE.PlaneGeometry(8, 10), new THREE.MeshBasicMaterial());
wall.position.set(0, 25, -4); wall.visible = false;
part.add(solid(wall, { onFoot: true }));
```

Many rooms have such walls themselves, in their physics, and what is drawn doesn't show them. `unseenWalls` finds them there
and gives them back as one hidden mesh. It takes only what stands upright and free, with a floor before it and a fall of over
6 m behind it, and it never adds a wall that the room doesn't have. Hand it the room's solid shapes, floors too, and its land:

```ts
const { mesh, metres, places } = unseenWalls(room.physics.shapes, {
  name: 'walls of the room', surface: 'wood', ground: (x, z) => land.heightAt(x, z),
  only: [{ at: [139.8, -4, -91], radius: 6 }],   // where people were seen to fall
});
if (mesh) zone.add(mesh);
console.log(`${metres.toFixed(0)} m of the room's walls at ${places.length} places`);
```

Without `only` it lays all of them, also where a drawn wall holds people already. `leaveOut` takes the same kind of list.
Walk every way of the zone before and after: a wall may shut one.

`solid(object, false)` is for what people go through, however whole it looks: the lower end of a sea,
a curtain of water.

`throwsShade(object, false)` is for a solid sheet that light comes through, such
as the sea seen from below: it is lit, but it darkens nothing. `takesShade(object, false)` is the other
half: it gets the whole sun, whatever stands before it. Use it only for what the room draws without
shadows on it, which in three.js is a mesh whose `receiveShadow` is false. The SDK doesn't read that
flag, because it is false on every new `Mesh`, and most zones never set it.

`castsShadow(object, false)` is for what throws no shadow in the room, a mesh whose `castShadow` is false:
grass, wires, a skirt of land. The sun shines through it, in the baked light and in the page's moving
shadows. For a field of plants say `casts: false` in its options. The SDK doesn't read this flag either,
for the same reason. `throwsShade` is something else: it is about the bake alone, and what stands in for
another shape far away says it and still throws a moving shadow. A sheet that light comes through needs both.

**Where shade begins.** A three.js room looks for the sun's shade a little way off each surface, so what
stands nearer than that shades nothing: a batten on its roof, a shutter on its wall. The cook looks from
2 cm off, and would draw those shadows. Give the sun the room's own distances, in metres:
`zone.sun({ ..., offset: { normal: .35, along: .19 } })`. `normal` is the light's `shadow.normalBias`, and
`along` is `-shadow.bias * (shadow.camera.far - shadow.camera.near)`. A `DirectionalLight` in the scene
that casts shadow brings its own. Without them, or with both under a centimetre, nothing changes.

**Dark corners.** Light is kept at corners. A corner that lies in a post or under a rib gets none, and
darkens its whole face: a wall of two triangles between posts turns black in full sun. `zone.faceLight()`
asks the cook for corners that suit the faces around them. The file gets no larger. It is off unless you ask,
since edges of shadows on large open ground blur a little more: compare both files with `cook light`, and with
the room, before you keep it. None of our zones keeps it today.

**Roads.** Lay them before `zone.ground`, which then bends the land to meet them. With `from`
and `to` a road is a route between gates too.

```ts
const road = zone.road('north-south', { points: [[0, 0, -250], [0, 2, 0], [0, 0, 250]], width: 12, verge: 2, slope: 8, from: 'north', to: 'south' });
road.place(40, 5);      // x, y, z, facing: 40 m along, 5 m to the right
road.beside(50, 1.5);   // every 50 m on both sides, 1.5 m out: lamps, posts
road.slab(stone);       // a solid deck, for `bridges: [[from, to]]`, where the land is left alone
```

Road, verge and land share the points along their borders, so nothing lies on top of anything.

**Flat things on the ground** (plazas, paths): don't lay a second sheet just above the land. Far away
each sheet is simplified by itself, and the lower one comes through. `build` notes where one lies
within half a metre of another. Make them one sheet instead. If the two sides differ only in
colour, give one side `apart(material, 'plaza')`: the cook holds a border between two materials in
place, but lets a border between two colours slide.

**Fields** are for plants by the thousand. Give one to four small shapes about a metre tall. The
engine grows them near the camera. `build` and `inspect` say how many there are.

`reach` is where the last plant is gone, not how far the field looks full. All of them stand up to an eighth of it.
Beyond that one in four is left at a quarter of `reach`, one in sixteen at half of it, each a little wider. With
`reach: 140` that begins at 18 m, and one sees it from about 40 m on. So give the ground the field's colour.
`inspect --png` draws every plant and doesn't thin them out.

Phones search every field's land for plants, so many thin fields cost them much and show little. `onPhones: { reach, whole }`
sets both distances there alone; with `reach: 0` the field isn't there. Like `whole` it goes into `name.traits`, not into
the cooked file.

Give a plant flat blades that are seen from both sides (`side: THREE.DoubleSide`), not a closed body such as a cone.
The cook folds a small body up to almost nothing for further away, and the ground shows bare from a few metres on. A
shape of up to four triangles stays as it is at every distance.

```ts
zone.field('grass', [tuft, tuftB], { density: (x) => (Math.abs(x) < 8 ? 0 : 1), perM2: 40, size: [0.3, 0.9], tint: (x, z) => '#7f9a3a', reach: 160 });
```

**Leaves drawn from numbers:** a zone that bends each leaf by itself can say so with
`foliage(geometry, { fine, plain, rows })`: the forms of its kinds of leaf, and for each leaf where it
starts, how it points, bends and folds, and its colour. The cook then stores those numbers, about a
fifth of what the triangles take, and makes the coarser steps from them. The geometry still holds
the triangles, for its size and its look from afar. At most 3,600 leaves in one, it stands once, it
is told with `far(object, 'none', { thin, gone })` where to leave (not `from: 'own middle'`), and its material is a shader of the
zone's own that reads the vertex colour. **Stems** go the same way with `stems(geometry, { sides, uv, rows })`:
thin tubes of 3 to 5 sides round three points each, at most 1,400 in one.

**Rectangles on walls:** a zone that draws panes, sills and the sides of boxes from numbers can say so
with `panels(geometry, { walls, list, laws })`. `panelWall(x, y, z, turn)` is the frame of a wall, and each
rectangle has four corners in it, in whole steps of 1/256 m; `panelPoint()` gives the points that the
geometry must have. The cook then stores the steps, 3 to 4 bytes a triangle instead of about 15, so a
corner may move by up to 2 mm. `laws` are what a metre adds to three of the shader's extra values, so
that a width or a depth isn't stored again. At most 1,280 in one, those of a wall one after another; it
stands once and has no coarser forms, so tell it with `far(object, 'none', { thin, gone })` where to
leave.

**Trees:** `leaves(geometry, { last: 120, ratio: 0.5 })` lets a crown of separate, equal leaves
get fewer and bigger ones further away. It puts the leaves in a new order.

**Low haze:** `zone.fog({ colour, density, start, low: { density, height } })`. The low part is
that thick at y 0 and thins by e with every `height` metres up. It has no clear start. `most: 0.9` keeps all the haze together
from hiding more than nine tenths, so far lights still show.

**Haze towards the sun:** `zone.fog({ colour, density, sun: { colour: '#ffb070', power: 8 } })`.
Looking at the sun, the haze has the second colour; further away it goes over into the first.
The higher the power, the closer round the sun it stays. It needs a sun in the same space.

**How high the haze stands:** `zone.fog({ colour, density, height: 120 })`, in metres over y 0. Without
`height` it ends with the zone's highest thing, and from far above one sees through less of it.

**A night that nothing bright looks into:** `zone.fog({ colour, density, height: 120, beyond: 1 })`. For whoever is
inside the zone, its haze, `low` and `sun` included, then also lies on what stands past the border, as thick as on the
zone's own things there. Where the haze hides them wholly, only the sky behind is left. By day in thin haze the neighbours
stay as pale as one's own last trees. From above `height` one looks out over it. The view from outside stays as it was.

**Movers.** The motion sets the object's position and rotation, inside its own group. A mover
inside a mover rides on it.

```ts
zone.mover('lift', lift, { seconds: 24, path: [[9, 0, 0], [9, 22, 0]], wait: 3, back: true });
zone.mover('whale', whale, { seconds: 300, samples: 256, pose: (t, o) => { o.position.set(...lap(t)); } });
zone.mover('mill', sails, { seconds: 11, spin: { axis: [0, 0, 1], turns: 1 } });
zone.mover('gate', gate, { kind: 'switch', seconds: 3, stops: [{ position: [0, 0, 0] }, { position: [0, 5, 0] }] });
zone.mover('skiff', skiff, { kind: 'craft' });
```

`phase` is a fraction of the loop, 0 to 1. A loop has to end where it starts, unless you say
`jump: true`.

People fall through a mover, also one marked with `solid()`, unless `src/carries.ts` (or `carries.ts` beside
`zone.ts`) names it. `build` and `carries` warn of those that are marked and not named:

```ts
export const carries: CarryList = {
  'lift *': { from: 'drawn', boxed: true, least: .8, surface: 'metal' },
  ferry: { from: 'solid' },
};
```

`from: 'solid'` takes what is marked with `solid()`, `'drawn'` all that is seen and unseen shapes that are
`solid(…, { always: true })`, and `boxes` adds your own. `boxed` turns each loose piece into a box, which is right for planks and bars and far cheaper;
`least` leaves out pieces shorter than that many metres; `coarse: [.5, .15]` joins corners that lie that
near to each other, sideways and in height, for ships and beasts; `air: [{ at, size }]` drops the pieces that lie wholly in
one of these boxes, so that `boxes` can take their place. `wshard carries <pack>` writes the shapes to
`name.carries` beside the pack without a cook, and `build` does it too.

**Pictures of numbers**, such as heights: `exact(texture)` keeps every one of them. It has one channel, the same
in red, green and blue, and `srgb: false`. Without the mark a picture is packed like a photograph, and
single texels can be off by half their range where values jump. It costs as much on the card as a picture of colours.

**Textures:** `image('textures/bark.png')`, `paint(w, h, (u, v) => [r, g, b, a])`,
`pixels(bytes, w, h)` or a `DataTexture`. Say `srgb: false` for normal maps and masks. For
canvas painting, add `@napi-rs/canvas` to the zone and use `canvasTexture` from
`@engine2/sdk/canvas`.

## The last colour step

`zone.grade(fn)`, or `grade` in a space's options, replaces the engine's ACES curve. `fn` gets
linear light after exposure and glow as `[r, g, b]`, which may be far over 1, and returns finished
sRGB from 0 to 1. The SDK runs it 32,768 times to fill a table. Build it from the pieces in `tone`:

```ts
zone.grade((light) => tone.saturation(tone.srgb(tone.agx(light)), 1.25));
```

- `tone.aces`, `tone.agx` and `tone.neutral` are three.js's curves without the exposure. They
  return linear colours, so call `tone.srgb` after them. Some rooms have an AgX of their own that
  gives finished colours already: port that function and leave `tone.srgb` out.
- `tone.saturation(c, 1.25)`, `tone.contrast(c, 1.1, middle)` and `tone.luma(c)` work before or
  after `tone.srgb`. Use the same order as the room, since the result differs.
- Exposure and glow stay in `zone.exposure` and `zone.glow`. Vignette, grain and anything else that
  depends on the place on screen can't be in it: list those with `zone.loss`.
- `drawPicture` uses the table. Without the call, nothing about a pack changes.

## The zone's own shaders

Use the graphs of [packages/shader](../shader/README.md), or write WGSL (architecture.md,
section 5):

```ts
const moss = wgsl({
  name: 'moss', params: { colour: '#3c5a34', scale: 0.4 }, textures: ['grain'], extra: ['wet'],
  code: `fn surface_moss(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
    let g = ws_tex(m, $grain, p.uv * $scale, p.ddx_uv, p.ddy_uv);
    return Surface($colour * g.rgb, 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 0.0);
  }`,
});
const material = surface(moss, { scale: 0.6, grain: image('grain.png') }, { side: 'double' });
```

- `$name` becomes the place of that setting or texture. Colours arrive linear.
- `extra` names geometry attributes, four numbers in all. They reach the shader as `p.extra`. The file holds whole
  numbers up to 2,048 in each: a zone that packs more into one value isn't built.
- `move_<name>` moves points; set `maxOffset`, at most 2 m.
- `matt: true` takes away every highlight, near and far, as with a `MeshLambertMaterial`: even `rough: 1` has a dull sheen
  towards a low sun. If the shader has a shine of its own in `glow`, `matt: { far: 1.2 }` gives it one of that roughness far away.
- `${high('+ moss_sheen(p, n)', '+ 0.1')}` in the code is left out in low graphics, or is the second text there. High
  graphics stay the same to the byte. It may stand anywhere but in `move_`, holes must stay where they are, and
  `node tools/shaders/high.ts <old pack> <new pack>` says what changed. The far paint comes from the high text.
- Water and glass say `screen: 'mirror'` or `'refract'` in the last argument of `surface()`, and
  read that picture with `ws_screen(p, bend)`.
- A sky is a surface too: `zone.sky({ zenith, horizon, ground, shader: surface(sky, settings) })`.
  `p.nrm` is the way you look, and the colour is finished light.
- `clouds({ sun, lit, shade, air })` gives a sky heaped clouds: `paint()` marches through them once,
  while the zone is built, for the sky shader's picture `clouds`, and `code('<name>')` is the WGSL
  whose `<name>_clouds(p, m, c)` lays them over colour `c`. It takes 12 to 50 s of the build. See the Village's sky.
- `around(zone, things, { name, from, radius, low, high, width, height })` paints what stands round a
  place onto a round wall, once, while the zone is built: a pond's bank for its water to mirror, or
  hills past the zone's edge for its sky. It runs the zone's own shaders in its own light. The shader
  gets `picture`, `wall` and `tall`, and `aroundWgsl('<name>', '<picture>')` is the WGSL whose
  `<name>_around(m, spot, way, wall, tall, soft)` looks along a ray: light, and in alpha how much is
  there. That is one read, and what is near still moves against what is far. Choose the radius
  where most of what counts stands. `leave` leaves things out (the water itself), `where` keeps only
  what stands at some places, `air` is another haze than the zone's, and `outline: true` keeps a skyline
  sharp from close by, and `land` names the ground, which then has no holes and no far
  hills showing from under its near edge. Moving things are left out. `ws_screen` holds only the sky, so still
  water needs this to show its bank.
- `fog: false` in the last argument of `surface()` leaves the haze off.
- `p.col` is the colour of the point, such as the ground's `colour`, times the copy's tint: white where there is neither. Data
  that differs for each copy goes in the tint.
- A graph compiler only has to return the `Shader` type, and `surface()` takes it. It also
  takes a bare `ShaderModule`, with `{ params: [...], textures: [...] }`.

## What happens to your scene

- Meshes with the same shape and material become copies of one. `InstancedMesh` stays copies.
  Nothing is merged.
- Mirrored copies get a mirrored mesh. Flat shading, `BackSide` and texture repeat are baked
  into the points.
- A mesh with several materials is split.
- `MeshBasicMaterial` becomes glow. `opacity` goes into the tint.
- Hidden objects aren't drawn, and copies scaled to nothing are dropped.
- **Losses are printed and kept in the pack:** lines, points, sprites, extra maps, extra suns,
  frozen bones.
- **The build stops** for unported shaders, NaN, missing pixels, broken geometry and loops
  that jump. The message names the object, the reason and the fix.

**The same input gives the same bytes.** Maths functions are replaced by fixed ones.
`Math.random`, the current date and the network throw. `performance.now()` returns 0.

## Copies in the shade

A shape that stands once gets its sun and sky point by point. A copy gets one light for all of it,
measured over its top. A statue with the edge of a shadow across it is dark at its feet as one shape,
and fully lit as a copy. `keepShade` lights every copy both ways and welds those that would show it:

```ts
const report = keepShade(zone);   // last of all, once everything stands
```

Whenever something welded becomes copies, call this. The report gives, for each name, how many were
welded and, copy by copy, the share of its surface that would be too bright or too dark. More than
`share` (0.12) is welded. Surface under the ground does not count, and plants are left alone.
`only` picks the copies to look at. `carries` is for copies whose points bring the shade of their own
parts, and `weldedAs` gives the welded ones a material that leaves that shade out. What you weld costs
its bytes again, so read the report: if most copies go, leave the thing welded.

## Flat faces and rounded ones

A shape whose faces are all flat is stored with one point for each corner, and the engine draws its
edges sharp. One rounded face in it, and each corner is stored once for every face that meets there.
`splitFlat` keeps the two kinds apart, as two groups with the same material:

```ts
const report = splitFlat(zone.scene);   // on finished scenery
```

No point moves and no normal changes. It leaves copies alone, shapes that already have groups, and what
moves, leaves or is a plant: the halves of such a thing would get simpler apart and could part. A
split is one more thing to draw, so a shape stays whole unless it saves 15% of its corners: land with
a few level faces in it does not.

## Land with fewer triangles

`zone.ground()` makes a grid with the same small triangles everywhere. `thinLand` leaves them
where the land bends and makes large ones where it doesn't:

```ts
land.geometry = thinLand(land.geometry, { light: lightOn(zone, land, 251) });   // last, once everything stands
```

- Nothing is off by more than its limits: `height` (0.02 m), `facing` (0.05, which is 3 degrees)
  and `rest` (0.03: colours and whatever else a point carries).
- **It needs the light.** The cook stores light at the land's points, so the edge of a shadow on
  flat land needs points as a bend does. `lightOn(zone, mesh, pointsInARow)` works it out with
  the cook's own rays; `dark` (0.1 of full sunlight) says how far it may be off. Without it, bushes
  lost their shadows. `light: false` is for land on which nothing throws one.
- The rim, the edges of holes and those of another material keep every corner. `keep(x, z)`
  keeps all points of a place.

## Cards with a cut-out picture

From 240 m on (90 m on a 720-row screen) the engine draws every surface from its points alone,
without pictures. A card whose leaves come from a cut-out picture then stands there as a whole
dark board. `cutCards(material)` has the build cut each card of that material along what its
picture shows. Look at the zone's far trees, and mark what stands there as boards.

- It asks the material itself where it shows: the map, or your own shader's `alpha`, run in Node.
- Nothing that shows is cut away, so near by the card looks the same. The bend, uv, normals,
  colours and other point data are kept.
- A larger card gets more corners, up to 16 triangles. Loose leaves (`leaves()`) and shapes of
  more than 8 cards get 4 a card at most; all leaves of one crown get the same number.
- These stay whole: cards under about 4 pixels, nearly full or nearly empty ones, strongly bent
  ones, shapes that would lose less than an eighth of their surface, things gone before 60 m,
  fields, and looks that change with time or place. Holes inside a picture stay filled, so nets
  and railings aren't helped.
- The notes name the marked ones that stayed whole all the same.
- A crowd of loose cards that says nothing of `leaves()` gets its steps by itself; without them
  every card would be drawn as far as one can see. A crowd is 8 cards or more, all of the same
  number of triangles, close together and facing all ways. Marks on walls are left as they are.

## Nothing may hide by its distance in a shader

Beyond some distance the engine no longer runs a zone's shaders. It draws the colours that the
cook painted onto the points. Paint has the point's own alpha and doesn't move, so a shape that
its shader hides, with alpha or by shrinking its points together, is there again.

| Screen, full detail            | Change begins | Shaders end |
| ------------------------------ | ------------: | ----------: |
| Computer, 1,080 rows and more  |         160 m |       240 m |
| Computer, 720 rows             |         107 m |       160 m |
| Phone and low graphics         |          40 m |        60 m |

A material with the mark `far` keeps its picture beyond that: docs/architecture.md, `far_NAME`.

With less detail it can be as near as 27 to 40 m, so there is no safe distance to hide at.
`wshard check` runs every shader from 20 m to 1 km and names each mesh that this happens to.

- A thing that should leave with distance: use `far(object, 'none', { gone: ... })`.
- A stand-in for a thing far away: leave it out. The cook makes the coarser shapes itself.

## Things that leave with distance

`far(object, 'none', { gone, thin })` lets a thing thin out from `thin` metres and be gone at
`gone`. In between, each copy goes at a point of its own, so a single thing may be gone soon after
`thin`. The engine measures from the eye to the thing's **origin**. So a wide thing can go while
you stand on it, and one whose origin is far from its shape may never show at all.

- **Wide things:** `wshard check` fails if a thing begins to thin out nearer than its farthest
  point, or is gone less than 30 m past it. Cut it into blocks, or let it stay longer. The build
  says so too, as a warning.
- **Small phones:** they load a thing less far than a computer does, and what isn't loaded isn't drawn. `loads` says up to where it is
  loaded at full detail, if that should be further than `gone`: `{ gone: 128, thin: 95, loads: 430 }`. It costs memory, no drawing.
- **Stand-ins:** what stays at the places of a thing that leaves is drawn near by too. It has to
  hide inside the thing: the build stops if more than 30 % of it lies outside, seen from the middle.
  With `far(shape, 'auto', { starts: 95 })` it isn't drawn nearer than 95 m, as long as all the things it stands for are really
  there. Give the thing's `thin`, or up to a tenth less; the build and the cook refuse anything else.
- **Origins:** if the origin is not at the shape, `far(o, 'none', { gone, from: 'own middle' })`
  puts it into the middle; the shape stays where it is. Only for what stands alone. A shape and
  its stand-in, or a trunk and its crown, have to share one origin: the cook knows a pair by its
  equal place. The build warns if something much like it stands there too.
- **One origin on purpose:** if many things go all at once, say what they are:
  `far(tile, 'none', { shares: 'the tiles of the Deep' })`. The check then measures all of them as
  one: none may go while someone is inside any other.
- **On purpose:** if nobody can miss it, say why, and it passes:
  `far(floor, 'none', { gone: 120, indoors: 'one room, seen only from inside' })`. The reason is
  listed among the losses.

## A file that isn't there ends the build

If the zone's code asks for a file and doesn't get it, `wshard build` fails and names it, even if the
code caught the error and went on with something plainer. That covers `readFileSync`, `readFile`,
`git show` on a room's pinned commit, and `fetch`, which is refused. Look with `existsSync` first where
a file may stand in one of two places.

If the zone is right without it, say so: `zone.mayMiss('tex/clouds.png', 'the sky here has none')`.
The reason is listed among the losses.

## No haze of its own in a shader

The cook paints a thing as its shader shows it from 400 m, without the haze between: the engine
adds that near and far, from `zone.fog`. A shader that mixes in haze of its own, or puts right the
engine's, has that in its colour at 100 m but another amount of it in the paint. So the thing jumps
where the shader ends. Hand over the finished light, and fit `zone.fog` to the haze you want.

`wshard check` also compares each material's mean colour at 88, 163 and 240 m with that at 400 m,
and prints the shader's lines that use the distance if it changes by more than 6 of 255. Detail
that is finer than a pixel may fade, but should be gone by 60 m.

## Things merged again and again

A room often builds its props straight into a few large shapes. The cook then can't see that
a hundred lamps are the same lamp. `shareRepeats(root, options)` finds such things in merged
meshes and turns them back into copies:

```ts
const found = shareRepeats(zone.scene);   // { things, copies, before, after }: triangles
```

- It matches things that are moved, turned, sized alike in all directions, or tinted. Points
  may lie 4 mm off (`error`) and colours a tenth (`shade`). Mirrored things don't match.
- The points of one thing must follow each other in the merged shape, in the same order each
  time. That is so when a builder writes prop after prop.
- Things under 48 triangles (`least`) or in fewer than 3 places (`copies`) stay merged.
- The longest runs win: a row of stalls that comes three times is one thing. `most: 500` keeps things under 500
  triangles, so that the single stall is found sixty times.
- All point data must agree. Name what may differ in `ignore`: most often `uv`, when it is
  the place in metres. A copy then shows the first one's.
- It runs before you turn on movement: it swaps each mesh's geometry, and hangs the copies
  beside the mesh, on the same parent. Meshes already instanced or skinned are left alone.
- If you still have the parts and their places, don't merge them: an `InstancedMesh`, or
  `zone.scatter`, is simpler and exact.

## Pictures from code

`drawPicture` in `@engine2/sdk/picture` draws a pack without the engine: sun, shadows, haze,
textures and fields. It can't run WGSL, so pass a stand-in per shader or material name as
`looks`. Use it to check a zone, not to judge the engine.

## Nothing goes missing unnoticed

`build` and `check` compare a zone with its last good build. `fingerprint.json`
beside `zone.ts` holds the numbers: light, lamps, materials, textures with their size and mean
brightness, meshes, solid shapes with their area, movers, water, plants, and the ways in. Numbers
in names are read as `#`, except in textures.

- If anything is gone, or has lost more than a fifth, the build stops with one line and writes
  nothing. Is it meant? Build again with `--accept`, and commit the file. In a new zone that happens
  as soon as you take out the example's tower and lift.
- A good build takes in what is new or has grown. It never lowers a number, so small losses
  can't add up. With `--out`, or in `check`, only `--accept` writes the file.
- `--rough` builds aren't compared.

## After making a zone lighter

`wshard compare old.wspack new.wspack` puts points on every surface of the old pack, one for each
quarter of a square metre and at least one on each triangle, and looks for a surface of the new pack
within 10 cm. Then it does the same the other way round. It prints the ten largest spots that are
gone, new or moved, for what is drawn and for what is solid.

- **No slimmed zone goes into a world without a clean run.** The command fails when a spot is over
  half a square metre. `--spot` and `--within` change the limits: say so when you use others, and why.
- Surface nobody can look at is only added up: no way out of it is longer than 4 m.
- `--only 'built'` looks for the surfaces whose mesh or material fits. Run what may move further, such
  as land, by itself with a wider `--within`, and all the rest with 10 cm.
- A side that is only seen from its front must be found facing the same way.
- "Moved" is a guess: something went here, and something of its size and material is new there.
- Plants and `leaves()` aren't compared, since their leaves are dealt out anew. Look at pictures.
- Colours, pictures and light aren't compared either.
- For the new pack it also lists where two solid surfaces of different materials lie within 5 mm of
  each other and face the same way. The depth can't tell them apart, so they flicker: lift one, or cut
  the other away below it. This doesn't fail the run. See-through surfaces aren't in the list; they
  flicker for another reason, the order they are drawn in.

A zone's own simplifying can ask the same while it builds: `nearSurface(positions, index, metres)` from
`@engine2/sdk/compare` tells for any point whether the shape has surface that close. Points of what is
too far off can be locked, and the simplifier run again.

Two faults it was made for, neither seen in the counts: meshoptimizer's simplifier with 'Permissive'
folds a sheet with a front and a back up to nothing, as such a sheet has no rim; and a repeated
piece cut out of a block needs the block's place in its matrix.

## After changing land, or anything large

`wshard places old.wspack new.wspack places.json` looks at every named place in both packs, at each metre
of its circle, drawn and solid. It once found a mountain over an arena and half a lake, when the skyline,
the roads and some places picked by hand had all looked right.

```json
[{ "name": "the ford", "x": 0, "z": 226, "r": 8 }, { "name": "the mine", "x": 0, "z": 226, "r": 20, "hi": -5 }]
```

- **List all of the zone's places,** from its own tables, not only those near the change. `lo` and `hi`
  keep to some heights, `space` to one space.
- It tells how the land moved apart from what stands on it. `--ground 'verge|valley'` names the zone's land
  when its meshes aren't called ground, land, valley, terrain or floor.
- It first lists all things that differ, plants too, and which squares of 10 m they left. **Every line
  needs a reason.** Half a ring of banners is only a slightly smaller number in the fingerprint.
- It fails when a place differs, also on purpose. Read the lines, and say why in the commit.
- A place where neither pack has a surface is named as not checked, and fails too.
- Leaves are compared like any other surface; plants only if one of the packs has the same thing as no plant.
- Movers, grass fields, colours and light aren't compared, nor is the cooked file.

## Tests

`pnpm --filter @engine2/sdk test` and `pnpm --filter @engine2/sdk typecheck`.

## Open

- `watch` isn't built. Its place is marked in `src/cli.ts`.
- `canvasTexture` and JPEG files have no automated test.
- `BatchedMesh`, and data per copy beyond a tint, stop the build. Lines, points and sprites are
  listed as losses.
- `zone.scatter` lost the marks of its parts (`far`, `kind`, `solid`, `throwsShade`) until 30a2199. A
  zone that marks parts of a scattered thing gives a different pack since then: build it again.

## A zone in a repository of its own

Nothing has to be in the engine's repository. `tools/sdk/pack.ts` packs the SDK into one file, and
[Build a zone](../../docs/build-a-zone.md) says what to do with it.

## What the page takes from a zone's folder

Beside `zone.ts` a zone may have pictures and texts of its own. Without them the menu shows its name, and the map a
plain square.

| file | what for |
| --- | --- |
| `menu/card.webp` | its card in the menu |
| `menu/wide.webp` | behind the menu |
| `menu/above.webp` | the map, from `wshard map` |
| `map.txt` | roads and heights for the map, from `wshard map` too |
| `credits.txt` | whom the zone thanks, for the page's credits |
