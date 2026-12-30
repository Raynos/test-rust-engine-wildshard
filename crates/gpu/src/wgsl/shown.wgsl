// What of the world's pages this picture shows, for the streamer: `stream::Brain::showed`. One word for each piece of the store, and
// only that where a page starts gets one. The highest bit says that something of the page is in the picture. The others are the finer
// groups that would take the place of what is.
@group(0) @binding(3) var<storage, read> ws_seen: array<SeenRow>;
@group(0) @binding(4) var<storage, read> ws_lists_done: array<u32>;
@group(0) @binding(5) var<storage, read_write> ws_shown: array<atomic<u32>>;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let at = id.x + WARM_CLUSTERS;
  if (id.x >= ws_lists_done[SEEN_AT] || at >= arrayLength(&ws_seen)) { return; }
  let cluster = ws_seen[at].cluster;
  let finer = ws_pages[cluster + 14u];
  let piece = ws_page_of(cluster) / PIECE_WORDS;
  if (piece >= arrayLength(&ws_shown)) { return; }
  atomicOr(&ws_shown[piece], 0x80000000u | select(0u, 1u << (finer & 31u), finer < 32u));
}
