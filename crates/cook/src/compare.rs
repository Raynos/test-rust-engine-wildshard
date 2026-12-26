//! Two finished files side by side: how large they are and what they cost the page.
//!
//! Such numbers say something about a change only if all else was the same. Two files from different cooks, or cooked
//! with different switches, differ for that reason alone. So that is said first, and loudly.

use crate::wspack::Result;
use format::{NEVER, NONE, PAGE_SIZE, Page, Shard, page_kind};
use std::fmt::Write;
use stream::sim::page::{Costs, PageFile};

/// The switches of a cook in words, for its report.
pub fn switches(o: &crate::Options) -> String {
    let usual = crate::Options::default();
    let mut on = vec![];
    if o.rounded {
        on.push("rounded".to_string());
    }
    if o.source_error != usual.source_error {
        on.push(format!("source_error {}", o.source_error));
    }
    if o.color_tolerance != usual.color_tolerance {
        on.push(format!("color_tolerance {}", o.color_tolerance));
    }
    if o.light.is_some() {
        on.push("light of another pack".to_string());
    }
    if on.is_empty() { "none".into() } else { on.join(", ") }
}

/// Whether a file was cooked with `rounded`, seen from its places: no file says so. None if too little of it could tell.
///
/// Rounded coarse shapes lie on a coarse grid, but for places that finer ones share. Without it one place in 64 does, or fewer.
pub fn rounded(file: &[u8]) -> Result<Option<bool>> {
    let shard = Shard::parse(file).map_err(|e| e.to_string())?;
    let groups: Vec<format::Group> = shard.tables.groups.iter().copied().collect();
    let bytes = shard.decode_all_pages().map_err(|e| e.to_string())?;
    let (mut on, mut all) = (0usize, 0usize);
    for (page, e) in bytes.as_chunks::<PAGE_SIZE>().0.iter().zip(shard.tables.pages.iter()) {
        if e.kind != page_kind::GEOMETRY {
            continue;
        }
        let page = Page::parse(page).map_err(|e| e.to_string())?;
        for c in page.clusters.iter().filter(|c| c.source != NONE) {
            let (group, source) = (&groups[c.group as usize], &groups[c.source as usize]);
            if group.model != 0 || source.error == NEVER {
                continue;
            }
            // As in `round::unit`, in steps of the file's own grid.
            let unit = (source.error * 1.01 / 8.0).log2().floor() as i32 + i32::from(c.grid_log2);
            if unit < 2 {
                continue;
            }
            let mask = (1u32 << unit.min(16)) - 1;
            let points = &page.points[usize::from(c.first_point)..][..usize::from(c.point_count)];
            all += points.len();
            on += points.iter().filter(|p| p.pos().iter().all(|v| v & mask == 0)).count();
        }
    }
    Ok((all >= 50).then_some(on * 4 > all))
}

struct Seen {
    by: String,
    rounded: Option<bool>,
    /// Bytes, pages, groups, then clusters and triangles of a full grid of such zones, from 400 m up and from the ground.
    sums: [f64; 7],
}

fn seen(file: &[u8]) -> Result<Seen> {
    let shard = Shard::parse(file).map_err(|e| e.to_string())?;
    let costs = Costs::of(&PageFile::read(file)?);
    let [a, b] = costs.grid(400.0, 1.0);
    let [c, d] = costs.grid(2.0, 0.8);
    let (pages, groups) = (shard.root.header.page_count, shard.tables.groups.len());
    let sums = [file.len() as f64, f64::from(pages), groups as f64, f64::from(a), f64::from(b), f64::from(c), f64::from(d)];
    Ok(Seen { by: crate::cooked_by(file)?, rounded: rounded(file)?, sums })
}

/// The table, with what makes the two files unlike above it.
pub fn compare(old: &[u8], new: &[u8]) -> Result<String> {
    let [a, b] = [seen(old)?, seen(new)?];
    let mut out = String::new();
    let how = |r: Option<bool>| match r {
        Some(true) => "with `rounded`",
        Some(false) => "without `rounded`",
        None => "too small to tell whether with `rounded`",
    };
    if a.rounded != b.rounded {
        let _ = writeln!(out, "WARNING: NOT COOKED WITH THE SAME SWITCHES. The old file: {}. The new one: {}.", how(a.rounded), how(b.rounded));
        let _ = writeln!(out, "WARNING: the numbers below say nothing about any other change.");
    }
    if a.by != b.by {
        let _ = writeln!(out, "WARNING: not the same cook. The old file: {}. The new one: {}.", a.by, b.by);
    }
    let names = ["bytes", "pages", "groups", "clusters, 400 m up, %", "triangles, 400 m up, %", "clusters, ground, %", "triangles, ground, %"];
    for (i, name) in names.into_iter().enumerate() {
        let (x, y, places) = if i < 3 { (a.sums[i], b.sums[i], 0) } else { (a.sums[i] * 100.0, b.sums[i] * 100.0, 2) };
        let more = if x > 0.0 { (y / x - 1.0) * 100.0 } else { 0.0 };
        let _ = writeln!(out, "  {name:<24}{x:>12.places$}{y:>12.places$}{more:>+9.2}%");
    }
    Ok(out)
}
