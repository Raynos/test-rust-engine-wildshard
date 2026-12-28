//! Opens or closes the lens of a zone's file and changes nothing else, without cooking. For pictures that are to be
//! judged by their light, before a page measures by itself:
//!   cargo run --release -p cook --example lens -- <large.wshard> <out.wshard> <exposure>

use format::Shard;
use format::write::ShardParts;

fn main() -> Result<(), String> {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let [large, out, exposure] = &a[..] else {
        return Err("lens <large.wshard> <out.wshard> <exposure>".into());
    };
    let exposure: f32 = exposure.parse().map_err(|e| format!("{exposure}: {e}"))?;
    let old = std::fs::read(large).map_err(|e| format!("{large}: {e}"))?;
    let mut room = vec![0u128; old.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut room)[..old.len()].copy_from_slice(&old);
    let shard = Shard::parse(&bytemuck::cast_slice::<u128, u8>(&room)[..old.len()]).map_err(|e| e.to_string())?;
    let mut parts = ShardParts::of(&shard).map_err(|e| e.to_string())?;
    for s in &mut parts.spaces {
        println!("{out}: exposure {} -> {exposure}", s.sun_col[3]);
        s.sun_col[3] = exposure;
    }
    std::fs::write(out, parts.write().map_err(|e| e.to_string())?).map_err(|e| format!("{out}: {e}"))
}
