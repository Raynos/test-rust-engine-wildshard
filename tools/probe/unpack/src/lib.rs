//! Unpacks a whole file's page segments one by one, as the loading worker does: to time it.
use format::{Shard, codec::Decoder};
#[unsafe(no_mangle)]
pub extern "C" fn room(n: usize) -> *mut u8 {
    let mut v = vec![0u32; n.div_ceil(4)];
    let p = v.as_mut_ptr();
    std::mem::forget(v);
    p.cast()
}
/// Returns unpacked bytes. `tiles`: texture tiles instead of pages.
#[unsafe(no_mangle)]
pub extern "C" fn run(p: *const u8, n: usize, tiles: u32) -> f64 {
    let file = unsafe { std::slice::from_raw_parts(p, n) };
    let s = Shard::parse(file).unwrap();
    let mut d = Decoder::new();
    let mut out = vec![0u32; 16 * 4096];
    let mut total = 0.0;
    let segs: Vec<_> = if tiles == 0 {
        s.tables.segments.iter().copied().collect()
    } else {
        s.tile_segments.iter().copied().collect()
    };
    for g in &segs {
        let raw = unsafe { std::slice::from_raw_parts_mut(out.as_mut_ptr().cast::<u8>(), g.raw as usize) };
        d.decode(g, s.segment_bytes(g).unwrap(), raw).unwrap();
        total += f64::from(g.raw);
    }
    total
}
