# Air: shafts of sun and mist that lies low

**The sun's half is built another way:** `zone.look({ sunShadows: true, beams: ... })`, `crates/gpu/src/beams.rs`. When this was
written the engine had no live shadows. Now they say how far the sun gets, so there is no picture `open` to
bake, load or keep. The mist is still only this design.

A design. Pine Hollow's room draws its mood with it: sun that falls through the crowns
in shafts, and cold mist in the hollows. It is a pass over the picture, not planes in the scene, so
a zone's materials can't do it.

**What a zone says.** Nothing, and it costs nothing. Or:

```ts
zone.air({
  sun: { colour: light(1, 0.815, 0.51), strength: 0.0006, towards: 0.0029 },
  mist: { colour: light(0.43, 0.67, 0.8), strength: 0.0009, top: 7 },
  open: { map, size: 660 },    // how much sun the crowns let through, over the zone's square
  reach: 44,                   // metres from the eye
});
```

**What the page does.** For each pixel of a picture half as wide and half as high, 7 steps from 4 m
to `reach`, or to what stands there if that is nearer. Each step goes along the sun down to the
ground, asks `open` there, and adds sun or mist. It is added to the picture before exposure and
glow, spread to full size by depth, so that no shaft runs over the edge of a trunk.

**Whose air.** That of the space the eye is in. The steps end at its box, so a neighbour gets no
shafts from it. At the border the strength goes to nothing over the last 20 m, so nothing jumps.
Underground spaces say nothing, and there is none.

**What it needs.**

| Part | Size |
|------|------|
| `open`, 512 x 512, one byte, packed | under 0.1 MB in the file (guess) |
| the same on the card, for the zone the eye is in | 0.25 MB, always taken |
| half-size picture at 2938 x 1670, 8 bytes a pixel | 9.8 MB, only in High |
| a pipeline, made when the first zone asks | 1 |

**Price.** At most 0.2 million clocks at 2938 x 1670, or it is not switched on. Reckoned from the
samples: 1.2 million pixels with 7 steps, a fourth of what the room does at full size, 0.05 to 0.13
million. Spreading it is not in that number. In Low there is none.

**How we know it is right.** Pine Hollow beside its room in the morning wood, at the camp and from
the deck; Signal Dunes the same to the bit as before, picture and clocks; a walk over a border with
the shafts in view.

**Open.** The room moves the mist with the wind, by two sines; that is cheap and can come along. Its
second pass, rays drawn from the bright spots towards the sun, is not part of this. It is there by
itself: `zone.look({ shafts: 1.3 })`, crates/gpu/src/wgsl/shafts.wgsl. What it needs is made only once
somebody is in such a zone, and never in the low graphics. `?shafts=0` leaves it out, and on phones only
`?shafts=1` has it, until its price is known there. The haze's warm side alone left the cliffs and the
falls green where the room has them golden.
