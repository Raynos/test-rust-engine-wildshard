# The touch controls

What a phone or tablet shows while somebody plays. `web/touch.js` has the stick, the buttons
and what is taken away from the browser; `web/map.js` the round map, the FPS line and the table
of numbers; `web/menu.js` the menu. A computer with a mouse sees none of it.

**On the screen:** the menu's button, the round map with the FPS line under it, the stick, and at
most three buttons at the lower right. Whatever is new goes into the menu, or takes a button's turn.

| Doing          | Buttons                                       |
|----------------|-----------------------------------------------|
| on foot        | JUMP, FLY, RIDE                               |
| in flight      | UP, DOWN, LAND                                |
| riding         | JUMP, GET OFF                                 |
| ship, manta    | UP, DOWN, GET OFF                             |
| boat           | GET OFF                                       |
| in the water   | UP, DOWN, RIDE                                |

- **RIDE** says BOARD where the zone has no mount for that place, and is gone under water there.
- **Something in front of one** (`place().offers`: to talk, a door) takes RIDE's turn.

## How it works

- `touch.js` asks `window.engine2.place()` ten times a second what one does, and `show()` puts the
  buttons there. A new state must be seen twice. A button that has just changed is deaf for 0.3 s.
- Buttons press the keyboard's keys. The stick and UP and DOWN in flight go by `engine2.push()`.
- **Speed is the stick's way.** On foot one runs at the rim. In flight the rim is about a third of the
  most, and 1.6 rims out is all of it. The numbers are at the top of `touch.js`.
- **On `<html>`:** `data-thumbs` once fingers steer, `data-playing` while the menu is away,
  `data-zoomed` while the browser has zoomed the page.
- **Messages** go into `#hud-say`; empty it again. `--say` is the place's upper edge, `--wide` its
  width. What `states.js` says of the connection stands there too, and goes first.

## What a browser does with fingers

All of it is off while one plays, and two fingers zoom nowhere, not in the menu either. Learned on an
iPhone 13, and easy to break again:

- **Safari zooms wherever `touch-action` allows it,** even if the page refuses the gesture. What
  scrolls by itself doesn't take `touch-action` from the body. So `index.html` says `pan-x pan-y` to
  every element. Never write `manipulation` on a button: it lets two fingers through.
- **A zoom goes back by the fingers only.** No viewport line does it. While `data-zoomed` is there, two
  fingers are let through everywhere, and "Pinch to zoom out" stands in the picture.
- **The magnifying glass** stays away only if `touchstart` itself is refused. Then no click comes, so
  the round map and the FPS line hear of it in `tapped()`.
- **A swipe back** lands on an entry of the same page in the history, and one stays in the world.
- **On the round map's canvas** nothing is painted below the ring: Safari left pieces of it there.

## Tests

    PLAYWRIGHT=/path/to/playwright-core node tools/pages/thumbs.ts chromium 402x654

About a minute, without the graphics card: a stand-in takes the engine's place. Without the last two
words it is seven sizes in Chromium and WebKit, about ten minutes. It finds things that overlap, a
fourth button, a button that does nothing, and every element that would let two fingers zoom.

`tools/pages/steady.test.ts` is for the menu: PLAY and all below it stand still from the first picture
on. What can't be pressed yet is there in grey, and only "Fly early" comes and goes, above PLAY.

**Only a real iPhone shows** Safari's own zoom and magnifying glass, the swipe back, its bars and the
round corners, and whether the screen stays awake. **Not tried yet:** a real Android phone and iPad.
