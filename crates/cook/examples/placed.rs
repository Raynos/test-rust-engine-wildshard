//! `placed <file.wshard> <model>..`: how large the copies of a model are, and up to where they are drawn before the zone's own
//! shape stands for them.
fn main() -> Result<(), Box<dyn std::error::Error>> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let file = std::fs::read(&args[0])?;
    let s = format::Shard::parse(&file)?;
    let pages = s.decode_all_pages()?;
    let mut words = vec![0u128; pages.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut words)[..pages.len()].copy_from_slice(&pages);
    let bytes: &[u8] = bytemuck::cast_slice(&words);
    for (i, e) in s.tables.pages.iter().enumerate().filter(|p| p.1.kind == format::page_kind::INSTANCES) {
        let (runs, list) = format::Page::parse_instances(&bytes[i * format::PAGE_SIZE..][..format::PAGE_SIZE])?;
        for r in runs.iter().filter(|r| args[1..].contains(&r.model.to_string())) {
            let until = s.tables.groups.get(e.first_group).map_or(0.0, |g| g.error * format::lod::K_OVER_LIMIT);
            for c in &list[r.first as usize..][..r.count as usize] {
                println!("model {} at {:.1?}, sizes {:.2?}, until {until:.0} m, gone {}", r.model, c.pos, c.scale.map(cook::half::decode), r.gone_at);
            }
        }
    }
    Ok(())
}
