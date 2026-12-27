# A kit of bodies, clothes and walks

> Written by: Claude. A design, nothing of it is built. Numbers marked *measured* come from Brasscap's finished
> `.wslife` of 27 December 2026; the rest is worked out from them.

Somebody who makes a zone wants people in it, and has no body, no clothes and no walk. The kit gives them some. Who has
their own needs nothing from it.

## What it is

- **A package of its own,** `@engine2/people-kit`, with its own versions, handed out as a `.tgz` like the SDK. The SDK
  doesn't depend on it. The kit says which SDK it needs.
- **The build copies.** What a zone uses goes into its own `.wslife`, and nothing else does. That file already holds all
  that its zone needs and asks no other for anything.
- **The engine doesn't know it.** No name, body or number of the kit stands in `crates/` or `web/`.
- **No zone that is online changes when the kit does.** It has its copy. A zone gets a newer kit only when its author
  installs it and builds again, and `check` then lists who looks different.

```ts
import { bodies, clothes, walks } from '@engine2/people-kit';

const keeper = dressed(bodies.broad, [clothes.coat, clothes.boots], { dye: ['#5b3a29', '#222222'], hair: 'short' });
person({ id: 'keeper', name: 'Ansa', form: keeper, plan: [{ way: road, does: walks.slow }], says: [{ says: 'Good day.' }] });
```

`dressed` runs in the build. It puts body and clothes together, takes out skin that is under cloth, makes the four levels
and gives an ordinary form. Colours are numbers of the look, so ten coats in ten colours are one shape.

## What goes in first

| what | how many | in the kit |
| --- | ---: | ---: |
| skeleton for people, 31 bones | 1 | under 1 KB |
| bodies: slight, broad, old, child | 4 | 0.12 MB |
| clothes: coats, shirts, skirts, trousers, boots, hats | 12 | 0.36 MB |
| hair and beards | 6 | 0.18 MB |
| a dog, with its own skeleton | 1 | 0.03 MB |
| movements: 4 walks, stand, sit, talk, wave, work; 3 of the dog | 12 | 0.03 MB |
| picture of faces and hair | 1 | 0.26 MB |
| **together** | | **about 1.0 MB** |

Taken for this: a whole dressed body in four levels is 30 KB (*measured*: 90 of them in 2.71 MB), a movement 2.4 KB (131 in
0.32 MB, 8 moments a second), the picture 0.26 MB. A single piece counts here as a whole body, so it is more likely less.

**What a zone pays:** 30 KB for each different figure, 2.4 KB for each movement, and the picture. Ten people in six
figures with all twelve movements: about 0.5 MB, of the 24 MB that a zone aims for. Somebody who only has other colours
costs next to nothing.

Not in it: voices, words, names, tools in hands, horses. Voices are large (*measured*: 35 lines are 0.39 MB) and belong
to one person.

## Rules

1. Each piece has a line in the kit's `credits.txt`: maker, source, licence. Only what may be given on and changed goes
   in. The build copies the lines of what is used into the zone's `credits.txt`.
2. A version never changes a piece under its old name. A better coat is `coat2`; the old one stays.
3. The parcel's list, `hand-in.json`, names the kit's version, so that a look can be explained later.
4. Every piece fits every body, and a test builds all pairs. One that doesn't fit isn't in the kit.

## To decide before it is built

- **Whose bodies.** The ones we have were made for our games. For each it has to be clear that others may use and change
  it. Without that the bodies have to be made anew, and that is most of the work.
- **One look or several.** Four bodies in one style make zones alike. Zones with a style of their own should bring their
  own bodies, and the guide should say so.
