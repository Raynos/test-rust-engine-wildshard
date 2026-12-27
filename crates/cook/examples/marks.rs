//! `marks <file.wshard>`: what a cooked zone's authors have said of it and the page goes by, as lines that `diff` can hold against those of
//! another file of the same pack: air, materials, how clusters are finished, from where to where copies are drawn and how far they load.
use format::types::cluster_flags::LOOSE;
use format::{PAGE_SIZE, Page, Shard};
use std::collections::BTreeMap;

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let path = std::env::args().nth(1).ok_or("marks <file.wshard>")?;
    let file = std::fs::read(&path)?;
    // (a file as it goes online is opened back to the form the cook makes)
    let file = if Shard::parse(&file).is_ok() { file } else { cook::back::back(&file)? };
    let shard = Shard::parse(&file)?;
    for (i, s) in shard.spaces.iter().enumerate() {
        println!("space {i}: {}", blake3::hash(bytemuck::bytes_of(s)).to_hex());
    }
    for (i, m) in shard.materials.iter().enumerate() {
        let f = shard.shader_functions.get(m.shader as usize);
        let name = f.map_or("none".into(), |f| String::from_utf8_lossy(&f.name).trim_end_matches('\0').to_string());
        println!("material {i}: flags {:#x}, shader {name}, {}", m.flags, f.map_or(0, |f| f.flags));
    }
    let hash = |b: &[u8]| blake3::hash(b).to_hex()[..16].to_string();
    println!("solid ground {} {}, fields {}, movers {}, routes {}", hash(shard.solid), hash(shard.solid_pages), hash(shard.fields), hash(bytemuck::cast_slice(shard.movers)), hash(bytemuck::cast_slice(shard.routes)));
    let mut clusters: BTreeMap<(u16, u32), u32> = BTreeMap::new();
    let mut copies: BTreeMap<[String; 3], u32> = BTreeMap::new();
    let pages = shard.decode_all_pages()?;
    for (page, entry) in pages.as_chunks::<PAGE_SIZE>().0.iter().zip(shard.tables.pages.iter()) {
        if let Ok((runs, _)) = Page::parse_instances(page) {
            let to = shard.tables.groups.get(entry.first_group).ok_or("a page without its group")?.error * format::lod::K_OVER_LIMIT;
            for r in runs {
                *copies.entry([r.thin_from, r.gone_at, to].map(|m| format!("{m:.1}"))).or_default() += u32::from(r.count);
            }
        } else if let Ok(p) = Page::parse(page) {
            for c in p.clusters {
                // How wide a leaf stays is no mark.
                let flags = if c.flags & LOOSE != 0 { c.flags & 0xffff } else { c.flags };
                *clusters.entry((c.material, flags)).or_default() += 1;
            }
        }
    }
    for ((material, flags), n) in clusters {
        println!("clusters of material {material}: {n} with flags {flags:#x}, finish {}", format::far::finish(flags));
    }
    for ([thin, gone, to], n) in copies {
        println!("copies: {n} thin from {thin} m, gone at {gone} m, loaded up to {to} m");
    }
    Ok(())
}
