//! `cook size`: how large a zone is in the new form, and which things of its pack take how much of that.

use crate::bvh::Bvh;
use crate::half;
use crate::foliage::Table;
use crate::renew::{Form, Old, Source, aligned, renew_leaves};
use crate::scene::{sets, sources};
use crate::wspack::Pack;
use format::zone::{NO_NEAR, SOLIDS, TILES, ZoneFile, part};
use format::{Page, Shard};
use glam::{Affine3A, Quat, Vec3};
use rayon::prelude::*;
use rustc_hash::FxHashMap;
use std::fmt::Write;

/// Most triangles of the pack to look among. Of more, every second, third and so on is enough.
const LOOK_AMONG: usize = 6_000_000;
/// Columns of the table: groups of steps, by the error up to which they are drawn, as in the cook's report.
const COLUMNS: [(&str, std::ops::RangeInclusive<u8>); 6] =
    [("finer", 0..=2), ("1/4 m", 3..=3), ("1/2 m", 4..=4), ("1 m", 5..=5), ("2 m", 6..=6), ("far", 7..=11)];

/// Bytes of a thing by column, those for its copies, and triangles.
type Row = ([f64; COLUMNS.len()], f64, usize);

/// `file` is a finished shard, `pack` what it was cooked from: only that has names.
pub fn size(file: &[u8], pack: Option<&Pack>) -> Result<String, String> {
    let text = |e: format::Error| e.to_string();
    let table = pack.map(Table::of).transpose()?;
    let (new, _) = renew_leaves(file, Form::default(), None, table.as_ref().filter(|t| !t.plants.is_empty()))?;
    let words = aligned(&new);
    let z = ZoneFile::read(&bytemuck::cast_slice::<u128, u8>(&words)[..new.len()]).map_err(text)?;
    let mb = |n: usize| n as f64 / 1e6;
    let packs = |step: u8| -> usize {
        z.entries(step).map_or(0, |e| (0..e.len()).filter_map(|i| e.get(i)).map(|e| e.len as usize).sum())
    };
    let shapes: usize = (0..=11).map(packs).sum();
    let mut out = format!("{:.2} MB in the new file form\n", mb(new.len()));
    let _ = writeln!(
        out,
        "  shapes {:.2}, textures {:.2}, solid shapes {:.2}, tables and the rest {:.2}",
        mb(shapes),
        mb(packs(TILES)),
        mb(packs(SOLIDS)),
        mb(new.len() - shapes - packs(TILES) - packs(SOLIDS))
    );
    out.push_str("  shapes by step:");
    for (name, steps) in COLUMNS {
        let _ = write!(out, " {name} {:.2},", mb(steps.map(packs).sum()));
    }
    out.pop();
    out.push('\n');
    let Some(pack) = pack else {
        out.push_str("  With the pack too it says which things take how much.\n");
        return Ok(out);
    };

    // Everything the pack draws, where it stands.
    let (src, sets) = (sources(pack)?, sets(pack)?);
    let all: usize = sets.iter().map(|s| s.list.len() * src[s.mesh].tris.len()).sum();
    let every = all.div_ceil(LOOK_AMONG).max(1);
    let (mut tris, mut whose): (Vec<[Vec3; 3]>, Vec<u32>) = (vec![], vec![]);
    let mut n = 0;
    for (i, s) in sets.iter().enumerate() {
        let mesh = &src[s.mesh];
        for (p, t) in s.list.iter().flat_map(|p| mesh.tris.iter().map(move |t| (p, t))) {
            n += 1;
            if n % every == 0 {
                tris.push(t.map(|v| p.to.transform_point3(mesh.pos[v as usize])));
                whose.push(i as u32);
            }
        }
    }
    let tree = Bvh::new(&tris);

    let copy = aligned(file);
    let file = &bytemuck::cast_slice::<u128, u8>(&copy)[..file.len()];
    let pages = aligned(&Shard::parse(file).and_then(|s| s.decode_all_pages()).map_err(text)?);
    let old = Source::new(file, bytemuck::cast_slice(&pages))?;
    // One copy of each model shows what it is.
    let mut stands: FxHashMap<u32, Affine3A> = FxHashMap::default();
    let mut batches: Vec<_> = old.batches.iter().collect();
    batches.sort_unstable_by_key(|b| b.0);
    for (_, page) in batches {
        let (runs, list) = Page::parse_instances(page).map_err(text)?;
        for r in runs {
            let i = &list[r.first as usize];
            let [x, y, z] = i.rot.map(|v| v as f32 / 32767.0);
            let turn = Quat::from_xyzw(x, y, z, (1.0 - x * x - y * y - z * z).max(0.0).sqrt());
            let to = Affine3A::from_scale_rotation_translation(i.scale.map(half::decode).into(), turn, i.pos.into());
            stands.entry(r.model as u32).or_insert(to);
        }
    }
    let stored = |g: usize| -> usize {
        let r = &z.groups.records[g];
        let (Some(p), Some(e)) = (z.front.find(part::GRUP, r.step), z.entries(r.step)) else { return 0 };
        let len = |i: usize| e.get(i).map_or(0, |e| e.len as usize);
        len(g - p.first as usize) + if r.near == NO_NEAR { 0 } else { len(p.count as usize + r.near as usize) }
    };
    // Set, column, bytes, whether for copies, triangles.
    let shares: Vec<(u32, usize, f64, bool, f64)> = (0..old.groups.len())
        .into_par_iter()
        .flat_map_iter(|g| {
            let (r, list) = (&old.groups[g], &old.by_group[g]);
            let to = stands.get(&(r.model as u32)).copied().unwrap_or(Affine3A::IDENTITY);
            let column = COLUMNS.iter().position(|c| c.1.contains(&r.tier)).unwrap_or(COLUMNS.len() - 1);
            let weight = |o: &Old| 4.0 * o.own().len() as f64 + o.tris.len() as f64;
            let list: Vec<&Old> = list.iter().filter(|o| !o.tris.is_empty()).collect();
            let whole: f64 = list.iter().map(|o| weight(o)).sum();
            let mut out = vec![];
            for o in list {
                let bytes = stored(g) as f64 * weight(o) / whole;
                let step = 2f64.powi(-(o.c.grid_log2 as i32));
                let at = |v: u8| {
                    let p = o.points[o.c.first_point as usize + v as usize].pos();
                    Vec3::from_array(std::array::from_fn(|k| (o.c.origin[k] as f64 + p[k] as f64 * step) as f32))
                };
                // Three of its triangles say whose it is.
                for t in [0, o.tris.len() / 2, o.tris.len() - 1].map(|i| o.tris[i]) {
                    let middle = to.transform_point3((at(t[0]) + at(t[1]) + at(t[2])) / 3.0);
                    if let Some((_, i)) = tree.nearest(middle, 1e6) {
                        out.push((whose[i as usize], column, bytes / 3.0, r.model > 0, o.tris.len() as f64 / 3.0));
                    }
                }
            }
            out
        })
        .collect();
    let mut rows: FxHashMap<(&str, &str), ([f64; COLUMNS.len()], f64, f64)> = FxHashMap::default();
    for (i, column, bytes, copied, tris) in shares {
        let s = &sets[i as usize];
        let name = (&pack.json.meshes[s.mesh].name[..], &pack.json.materials[s.material].name[..]);
        let row = rows.entry(name).or_default();
        row.0[column] += bytes;
        row.1 += if copied { bytes } else { 0.0 };
        row.2 += tris;
    }
    let sum = |r: &Row| r.0.iter().sum::<f64>();
    let mut rows: Vec<_> = rows.into_iter().map(|(n, r)| (n, (r.0, r.1, r.2.round() as usize))).collect();
    rows.sort_by(|a, b| sum(&b.1).total_cmp(&sum(&a.1)).then(a.0.cmp(&b.0)));
    out.push_str(
        "\nShapes by thing, in KB of 1000 bytes. An estimate: each cluster counts for what is nearest to it in the\n\
         pack. \"copies\" is what is stored once for all copies; the rest is part of the zone's own shape.\n",
    );
    let _ = write!(out, "{:>8}", "all");
    COLUMNS.iter().for_each(|c| _ = write!(out, "{:>7}", c.0));
    let _ = writeln!(out, "{:>8} {:>9}  mesh / material", "copies", "triangles");
    let line = |out: &mut String, r: &Row, name: &str| {
        let _ = write!(out, "{:>8.0}", sum(r) / 1e3);
        r.0.iter().for_each(|v| _ = write!(out, "{:>7.0}", v / 1e3));
        let _ = writeln!(out, "{:>8.0} {:>9}  {name}", r.1 / 1e3, r.2);
    };
    const SHOWN: usize = 60;
    for (name, r) in rows.iter().take(SHOWN) {
        line(&mut out, r, &format!("{} / {}", name.0, name.1));
    }
    if rows.len() > SHOWN {
        let mut rest = Row::default();
        for (_, r) in &rows[SHOWN..] {
            rest.0.iter_mut().zip(r.0).for_each(|(a, b)| *a += b);
            (rest.1, rest.2) = (rest.1 + r.1, rest.2 + r.2);
        }
        line(&mut out, &rest, &format!("{} more things", rows.len() - SHOWN));
    }
    Ok(out)
}
