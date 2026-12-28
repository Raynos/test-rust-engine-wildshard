# Release 48: the list

## Zones

- [ ] **Mossgate's wood has a pepper of black dots.** On beams, round posts, roofs of boards and the lanterns' little
  roofs, close by and in the middle distance, single dots are far darker than their neighbours. Release 45 has them too.
  Seen on 26 December in the far and the near view of `zones/<zone>/stands.json`, at 3456 x 2234.
  - Where: `wood` in `zones/mossgate/shaders/things.ts`. It chooses planks and seams by the place of a point along
    directions that it makes from the normal, measured from the middle of the zone. So the last digits of the normal
    count. With a normal in half floats 0.7 % of the dots in the far view change, with a whole one none.
  - Not the cause: `floor(dot(w, n) * 3.0)`, which picks a plank by the depth of its face. Without it the dots stay.
  - Not tried yet: `turn` for round pieces jumps by 14 strips where `atan2` changes its sign, and a face that looks
    just that way lies on a seam all over. For boards, `across` moves by a third of a strip, 170 m from the middle, if
    the normal is off by one part in 2,000 (reckoned).
  - The likely cure: choose planks and seams from the place on the piece itself and from which of its sides it is.
  - Done when the dots are gone in both views, and the planks still look as they do in the room.
