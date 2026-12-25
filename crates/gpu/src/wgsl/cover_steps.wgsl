// The draw of the hiders, and how many there are of each size: 32 steps for each doubling.
const HIDE_STEPS = 256u;
struct Hide {
  points: u32, clusters: atomic<u32>, first: u32, first_cluster: u32,
  wanted: u32,    // how many there are, whether or not there was room
  least: u32,     // the smallest step that is taken when there isn't
  steps: array<atomic<u32>, 256>,
}
