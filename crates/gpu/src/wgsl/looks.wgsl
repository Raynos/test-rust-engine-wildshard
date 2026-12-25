// How a pixel's space wants its light turned into colours. Alpha of the light picture says which
// of these it is: `Looks::code`. Where smooth edges averaged two spaces, the average is never
// itself a code, so such a pixel gives itself away.
// x = place of the space's table of final colours, from 1, or 0 for the engine's curve;
// y = strength of the glow; z = the code, or far below zero for an empty row; w = above 0 if it has the wide glow too.
const LOOKS = 32u;
// The look of several skies at once. Behind the table stand the place and the share of each, and in the second row's z how
// strong the wide glow is where the camera is.
const SKY_LOOK = 31u;
// Behind those: the size of the picture in pixels, which may fill only the top left of its
// texture, and that size as a part of the screen's.
const PICTURE = LOOKS + 4u;

// The number of a code, or LOOKS if this is none.
fn ws_look_of(alpha: f32) -> u32 {
  var rest = u32(max(alpha, 0.0));
  if (f32(rest) != alpha) { return LOOKS; }
  var number = 0u;
  for (var bit = 0u; bit < 5u; bit++) {
    let digit = rest % 5u;
    if (digit > 1u) { return LOOKS; }
    number |= digit << bit;
    rest /= 5u;
  }
  return select(LOOKS, number, rest == 0u);
}
// For an average of four samples: the look of most of them. Four times the average has in each digit how many samples
// have that bit, so no look can have more samples than its worst digit allows. (The code nearest to the average was
// often that of a third space, and of which one hung on the order in which the zones had come.)
// Of two halves the one that glows less.
fn ws_nearest_look(alpha: f32) -> u32 {
  let four = u32(round(max(alpha, 0.0) * 4.0));
  var best = 0u;
  var most = 0u;
  for (var i = 0u; i < LOOKS; i++) {
    if (ws_looks[i].z < 0.0) { continue; }
    var samples = 4u;
    var rest = four;
    for (var bit = 0u; bit < 5u; bit++) {
      let have = min(rest % 5u, 4u);
      samples = min(samples, select(4u - have, have, ((i >> bit) & 1u) == 1u));
      rest /= 5u;
    }
    if (samples > most || (samples == most && ws_looks[i].y < ws_looks[best].y)) {
      best = i;
      most = samples;
    }
  }
  return best;
}
