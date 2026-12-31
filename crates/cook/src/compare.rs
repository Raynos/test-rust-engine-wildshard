//! Two finished files side by side: how large they are and what they cost the page.
//!
//! Such numbers say something about a change only if all else was the same. Two files from different cooks, or cooked
//! with different switches, differ for that reason alone. The first is said before the numbers, and for the second there are none.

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
    if o.lists != usual.lists {
        on.push(format!("lists of copies {} and {}", o.lists[0], o.lists[1]));
    }
    if o.merged != usual.merged {
        on.push(format!("copies merge under {} triangles, {} from the start", o.merged[0], o.merged[1]));
    }
    for c in &o.calm {
        let below = if c.below.is_finite() { format!(" below {} m", c.below) } else { String::new() };
        on.push(format!("edges up to {} m on {}{below}", c.metres, c.name));
    }
    if o.cliffs {
        on.push("cliffs close the ring's line".to_string());
    }
    if o.ring {
        on.push(RING_TOLD.to_string());
    }
    on.extend(MORE.iter().filter(|m| (m.2)(o)).map(|m| m.1.to_string()));
    if let Some(n) = &o.near {
        on.push(format!("A TRIAL: only {} m round {}, {}", n.reach, n.at.x, n.at.y));
    }
    if on.is_empty() { "none".into() } else { on.join(", ") }
}

/// The bits of the header's `cook_changed` behind the first: that a file tells its switches at all, and each of them.
const TOLD: u32 = 2;
/// `Options::cliffs`. The bits between are for switches of other cooks.
const CLIFFS: u32 = 1 << 11;
/// `Options::ring`.
const RING: u32 = 1 << 12;
const RING_TOLD: &str = "a ring's inner corners held in the last shape";
/// Each further one: its bit, its words, and whether a cook has it on.
type More = (u32, &'static str, fn(&crate::Options) -> bool);
const MORE: [More; 5] = [
    (1 << 10, "one step for what fits a page", |o| o.single),
    (1 << 13, "posts stay as long as their roof", |o| o.posts),
    (1 << 14, "what stands in from afar on a coarser grid", |o| o.far_grid != crate::mesh::FINEST),
    (1 << 15, "nothing shares a shape", |o| o.apart()),
    (1 << 16, "a place for points free in each cluster", |o| o.spare),
];
const NAMES: [&str; 8] =
    ["rounded", "light of another pack", "borders held", "another source_error or color_tolerance", "A TRIAL round one place, not for a release", "lists of copies of another width", "copies merge under another number of triangles", "longer edges on some shapes"];
/// The fifth of them: see `near`.
pub const TRIAL: u32 = 1 << 6;

/// A cook's switches as its file has them.
pub fn bits(o: &crate::Options) -> u32 {
    let usual = crate::Options::default();
    let other = (o.source_error, o.color_tolerance) != (usual.source_error, usual.color_tolerance);
    let on = [o.rounded, o.light.is_some(), !o.open.is_empty(), other, o.near.is_some(), o.lists != usual.lists, o.merged != usual.merged, !o.calm.is_empty()];
    let told = TOLD | if o.cliffs { CLIFFS } else { 0 } | if o.ring { RING } else { 0 } | MORE.iter().filter(|m| (m.2)(o)).map(|m| m.0).sum::<u32>();
    on.into_iter().enumerate().fold(told, |all, (i, on)| all | u32::from(on) << (i + 2))
}

/// The same in words. None: the file is from before they said so.
pub fn told(bits: u32) -> Option<String> {
    let on: Vec<&str> = (0..NAMES.len()).filter(|i| bits >> (i + 2) & 1 == 1).map(|i| NAMES[i]).chain((bits & CLIFFS != 0).then_some("cliffs close the ring's line")).chain((bits & RING != 0).then_some(RING_TOLD)).chain(MORE.iter().filter(|m| bits & m.0 != 0).map(|m| m.1)).collect();
    (bits & TOLD != 0).then(|| if on.is_empty() { "none".into() } else { on.join(", ") })
}

/// Whether a file was cooked with `rounded`, seen from its places, for files that don't say so. None if too little of it could tell.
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
    /// `told`
    switches: Option<String>,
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
    let switches = told(shard.root.header.cook_changed);
    Ok(Seen { by: crate::cooked_by(file)?, switches, rounded: rounded(file)?, sums })
}

/// The switches of two files, to hold against each other. Only if both tell them can that be all; of older ones the places show one.
fn held(told: [&Option<String>; 2], rounded: [Option<bool>; 2]) -> [String; 2] {
    if let [Some(x), Some(y)] = told {
        return [x.clone(), y.clone()];
    }
    rounded.map(|r| match r {
        Some(true) => "with `rounded`".into(),
        Some(false) => "without `rounded`".into(),
        None => "too small to tell whether with `rounded`".into(),
    })
}

/// The table, below what makes the two files unlike. Refuses files that were cooked with other switches, but `anyway`.
pub fn compare(old: &[u8], new: &[u8], anyway: bool) -> Result<String> {
    let [a, b] = [seen(old)?, seen(new)?];
    let mut out = String::new();
    let [x, y] = held([&a.switches, &b.switches], [a.rounded, b.rounded]);
    if x != y {
        let unlike = format!("NOT COOKED WITH THE SAME SWITCHES. The old file: {x}. The new one: {y}.");
        if !anyway {
            return Err(format!("{unlike} Their numbers would say nothing about any other change. Cook one again, or say `anyway`."));
        }
        let _ = writeln!(out, "WARNING: {unlike}\nWARNING: the numbers below say nothing about any other change.");
    } else if a.switches.is_none() || b.switches.is_none() {
        let _ = writeln!(out, "WARNING: a file here is from before they told their switches. By its places both are {x}; nobody knows of the others.");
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn older_files_are_known_by_their_places() {
        assert_eq!((told(0), told(1)), (None, None), "from before they said so");
        let own = |o: crate::Options| told(bits(&o) | 1);
        assert_eq!(own(crate::Options::default()).as_deref(), Some("none"));
        let round = own(crate::Options { rounded: true, ..Default::default() });
        assert_eq!(round.as_deref(), Some("rounded"));
        let [x, y] = held([&None, &round], [Some(false), Some(true)]);
        assert!(x == "without `rounded`" && y == "with `rounded`");
        let light = own(crate::Options { rounded: true, light: Some(Default::default()), ..Default::default() });
        assert_eq!(held([&round, &light], [Some(true); 2]), ["rounded", "rounded, light of another pack"]);
    }

    #[test]
    fn a_file_tells_each_further_switch_and_no_other() {
        let usual = crate::Options::default;
        let all = [
            crate::Options { single: true, ..usual() },
            crate::Options { posts: true, ..usual() },
            crate::Options { spare: true, ..usual() },
            crate::Options { far_grid: 8, ..usual() },
            crate::Options { alone: true, ..usual() },
            crate::Options { ring: true, ..usual() },
        ];
        let words: Vec<String> = all.iter().map(|o| told(bits(o)).expect("it says so")).collect();
        for (o, w) in all.iter().zip(&words) {
            assert_eq!(&switches(o), w, "the report and the file say the same");
            assert!(w != "none" && !w.contains(','), "one switch and no other: {w}");
            assert_eq!(bits(o) & TRIAL, 0, "that would keep it out of every world");
        }
        assert_eq!(words.iter().collect::<std::collections::BTreeSet<_>>().len(), all.len());
    }
}
