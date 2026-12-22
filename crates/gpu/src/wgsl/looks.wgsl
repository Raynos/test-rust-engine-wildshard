// How a pixel's space wants its light turned into colours. Alpha of the light picture says which
// of these it is: `Looks::code`. Where smooth edges averaged two spaces, the average is never
// itself a code, so such a pixel gives itself away.
// x = place of the space's table of final colours, from 1, or 0 for the engine's curve;
// y = strength of the glow; z = the code, or far below zero for an empty row.
const LOOKS = 32u;
// The look of several skies at once. Behind the table stand the place and the share of each.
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
// For an average: the code nearest to it, which is that of most of its samples.
fn ws_nearest_look(alpha: f32) -> u32 {
  var best = 0u;
  for (var i = 1u; i < LOOKS; i++) {
    if (abs(ws_looks[i].z - alpha) < abs(ws_looks[best].z - alpha)) { best = i; }
  }
  return best;
}
