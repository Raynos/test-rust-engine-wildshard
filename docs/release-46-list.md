# Release 46: the list

> Written by: Claude, 25 December 2026. What comes after [release 45](release-45-list.md). The zones that don't make 45's
> hours are listed there, under "In 46".

## App and page

- [ ] **Whoever can't meet others reads why in the pause menu.** The people's server lets in only programs built from the
  same `crates/net` and `crates/physics` as itself. Today only a few small words under the small map say so: "update to
  see others" in the app (`crates/app/src/map.rs`), "load again to see others" on the page (`web/map.js`). Those stay.
  One line in the pause menu is added, at the same place in both:
  - App: "You can't meet others with this version. Get the newest one." Below it, the address to get it from.
  - Page: "You can't meet others with this version. Load the page again."
  - The words don't say "too old": the server only knows that the two differ, not which one is newer.
  - A full server gets its line at the same place: "Too many people are here right now. You come in when there is room."
  - Done when a picture of each shows the line with a server of another version, and none shows it with the right one.

## Light

- [ ] **At night the neighbours aren't lit like noon.** Whoever stands in Glowfen sees the other zones in bright daylight above
  its black horizon. After the water, that is the biggest difference from the original, where all is dark out there:
  [the original left, 44 right](research/img/night-neighbours.jpg).
  - The idea: what lies in another zone goes, with distance, into the haze and night of the zone one stands in. Colour
    and strength come from that zone's own light, and they change slowly while one crosses.
  - One rule for every pair of zones. By day nothing changes: from a bright zone the great view stays as it is.
  - Work begins once 45 is online.
  - Done when Glowfen's two pictures have a dark horizon, when pictures from every bright zone towards its neighbours are the
    same as before, when no step shows on a walk across the border, and when no place costs more than 0.1 million clocks.

## Walking

- [ ] **Ducking.** Whoever comes to something low bends down and goes on, such as under Driftwood's red awning. It was meant for
  45 and is on `wip/ducking-45`. Walkers went through a rock in Cratefall with it, 36 times in 2,880 walks and never without
  it: (-218.6, 24.8, 237.7) and (-229.5, 32.2, 246.2). Done when nobody goes through anything in all ten zones, and one
  walks straight out from under the awning.

## Zones that aren't in the world yet

- [ ] **Nine Dragon has too many triangles of its own.** Its test "repeats stay copies" is red: 3,527,817, and 3,200,000 are
  allowed. Nobody saw it, because the release's run of all tests left out the ones in TypeScript, so since when is not
  known. Nobody works on it before it is this zone's turn. Done when the test is green, or when the number it allows is
  another one, with the reason beside it.
