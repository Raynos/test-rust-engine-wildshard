// The key by which `order` and `fill` place a cluster in its list, or 0 if `sheets` gave it a place of its own.
fn ws_key_now(tie: u32) -> u32 {
  let own = tie >> 8u;
  if (own >= KEYED) { return own; }
  let sheet = ws_lists.sheet[own - 1u];
  return select(0u, KEYED | (sheet.name >> 9u), sheet.start == NONE);
}
// The last bucket of a step is for those with a place of their own: they come at the end of their list.
fn ws_bucket(bits: u32, key: u32) -> u32 {
  let step = ws_step_of(bits);
  let begin = atomicLoad(&ws_lists.steps[step]);
  let last = atomicLoad(&ws_lists.steps[step + 1u]) - 1u;
  if (key == 0u) { return last; }
  return begin + ((((key >> 7u) & 0xffffu) * min(last - begin, 0xffffu)) >> 16u);
}
