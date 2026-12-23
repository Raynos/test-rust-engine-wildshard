//! puffs <in.wspack> <out.wshard>: whether every folded triangle of smoke and flames (`cook::marks`) got into the file.
//! Fails if one is missing.
use cook::{marks, scene, wspack::Pack};
use format::types::page_kind;
use std::collections::BTreeMap;

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let mut args = std::env::args().skip(1);
    let (Some(pack), Some(file)) = (args.next(), args.next()) else { return Err("puffs <in.wspack> <out.wshard>".into()) };
    let pack = Pack::read(&std::fs::read(pack)?)?;
    let (src, all) = (scene::sources(&pack)?, scene::sets(&pack)?);
    let puffs = marks::puffs(&pack, &src);

    let bytes = std::fs::read(file)?;
    let shard = format::Shard::parse(&bytes).map_err(|e| e.to_string())?;
    let groups: Vec<format::Group> = shard.tables.groups.iter().copied().collect();
    let pages = shard.decode_all_pages().map_err(|e| e.to_string())?;
    let (mut found, mut copies) = (BTreeMap::<(usize, usize), usize>::new(), BTreeMap::<usize, usize>::new());
    for (page, e) in pages.as_chunks::<{ format::PAGE_SIZE }>().0.iter().zip(shard.tables.pages.iter()) {
        if e.kind == page_kind::GEOMETRY {
            for c in format::Page::parse(page).map_err(|e| e.to_string())?.clusters {
                let model = groups[c.group as usize].model as usize;
                *found.entry((c.material as usize, model)).or_default() += c.triangle_count as usize;
            }
        } else if e.kind == page_kind::INSTANCES {
            for r in format::Page::parse_instances(page).map_err(|e| e.to_string())?.0 {
                *copies.entry(r.model as usize).or_default() += r.count as usize;
            }
        }
    }
    let mut missing = 0;
    for m in (0..puffs.len()).filter(|&m| puffs[m]) {
        let want: usize = all.iter().filter(|s| s.material == m).map(|s| src[s.mesh].tris.len() * s.list.len()).sum();
        // Model 0 is the zone itself.
        let of = |(&(_, model), n): (&(usize, usize), &usize)| if model == 0 { *n } else { n * copies.get(&model).unwrap_or(&0) };
        let have: usize = found.iter().filter(|f| f.0.0 == m).map(of).sum();
        println!("{} ({m}): {want} placed triangles in the pack, {have} in the file", pack.json.materials[m].name);
        missing += want.abs_diff(have);
    }
    if missing > 0 { Err(format!("{missing} triangles differ").into()) } else { Ok(()) }
}
