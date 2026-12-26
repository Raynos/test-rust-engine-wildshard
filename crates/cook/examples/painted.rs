//! `painted <small.wshard> SHADER=NUMBER`: for each model a shader hides near by: from which error on its painted steps show, which no
//! shader can hide, and how large its smallest and largest copies are. At 1 m of error a step shows from about 850 to 1000 m on.
use format::{Page, page_kind, group_flags};
fn main() -> Result<(), Box<dyn std::error::Error>> {
    let a: Vec<String> = std::env::args().collect();
    let made = cook::back::back(&std::fs::read(&a[1])?)?;
    let (name, n) = a[2].split_once('=').ok_or("SHADER=NUMBER")?; let n: usize = n.parse()?;
    let s = format::Shard::parse(&made)?; let pages = s.decode_all_pages()?;
    let mut words = vec![0u128; pages.len().div_ceil(16)]; bytemuck::cast_slice_mut::<u128, u8>(&mut words)[..pages.len()].copy_from_slice(&pages); let bytes: &[u8] = bytemuck::cast_slice(&words);
    let groups: Vec<_> = s.tables.groups.iter().copied().collect(); let edges: Vec<u32> = s.tables.edges.iter().copied().collect();
    let models = s.tables.models.len(); let (mut from, mut first, mut live) = (vec![f32::INFINITY; models], vec![f32::INFINITY; models], vec![0u32; models]);
    let mut sizes = vec![vec![]; models];
    for (i, e) in s.tables.pages.iter().enumerate() {
        let page = &bytes[i * format::PAGE_SIZE..][..format::PAGE_SIZE];
        if e.kind == page_kind::GEOMETRY { for c in Page::parse(page)?.clusters {
            let g = &groups[c.group as usize]; let m = g.model as usize;
            if c.material == format::BAKED { let kids = &edges[g.first_edge as usize + g.parent_count as usize..][..g.child_count as usize]; first[m] = first[m].min(kids.iter().map(|k| groups[*k as usize].error).fold(0.0, f32::max)); }
            else { live[m] += c.triangle_count as u32; let mat = &s.materials[c.material as usize]; let own = s.shader_functions.get(mat.shader as usize).is_some_and(|f| String::from_utf8_lossy(&f.name).trim_end_matches('\0') == name); from[m] = from[m].min(if own { mat.params[n / 4][n % 4] } else { 0.0 }); }
        } } else if e.kind == page_kind::INSTANCES { let (runs, list) = Page::parse_instances(page)?; for r in runs { for c in &list[r.first as usize..][..r.count as usize] { sizes[r.model as usize].push(c.scale.iter().map(|v| cook::half::decode(*v)).fold(0.0, f32::max)); } } }
    }
    let _ = group_flags::BATCH;
    for m in 1..models { if from[m].is_finite() && from[m] > 0.0 { let z = &mut sizes[m]; z.sort_by(f32::total_cmp); let (lo, hi) = (z.first().copied().unwrap_or(0.0), z.last().copied().unwrap_or(0.0)); println!("model {m}: hidden up to {} m, {} copies of size {lo:.2} to {hi:.2}, {} live triangles, painted from {:.3} m of error: seen from {:.0} m (smallest copy) or {:.0} m (largest) on, at 850 m a metre", from[m], z.len(), live[m], first[m], first[m] * lo * 850.0, first[m] * hi * 850.0); } }
    Ok(())
}
