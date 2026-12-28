//! Is the light in a finished file the light that reaches its faces? Rays at places on each face say what should be
//! there, and the points of the file what the player sees.
//!
//! Sun and sky are counted apart, since they go wrong for different reasons. Right beside the edge of a sun shadow a
//! face has corners half in the sun, so it gets too little or too much of it all over. Too little sky mostly comes from
//! corners that lie inside something. A face with the edge of a shadow on it counts apart too: there it is only blurred.
//! And one that stands in the sun but for a corner under a beam or a rib is named by itself: that one corner darkens it.

use crate::half;
use crate::look::Looks;
use crate::scene::{sets, shade, sources};
use crate::texture::Pictures;
use crate::wspack::{Pack, Result};
use format::types::{Instance, cluster_flags, page_kind};
use format::{BAKED, NONE, PAGE_SIZE, Page, Shard};
use glam::{Mat3, Quat, Vec3};
use rayon::prelude::*;
use std::collections::BTreeMap;
use std::fmt::Write;

/// Of 255: what a face may be off, and how much light may differ on one that counts as evenly lit.
pub const OFF: f32 = 20.0;
const EVEN: f32 = 40.0;
/// Square metres. Smaller faces aren't looked at.
const LEAST: f32 = 0.1;
/// Of 255: a face with more sun than this stands in the sun, and a corner with less than that in the shade.
const SUNNY: f32 = 204.0;
const SHADED: f32 = 128.0;

struct Face {
    p: [Vec3; 3],
    given: [[f32; 2]; 3],
    space: usize,
    both: bool,
    material: u16,
    copy: Option<u32>,
}

/// What reaches a face and what the file gives it: sun and sky, of 255.
pub struct Seen {
    pub at: Vec3,
    pub area: f32,
    pub truth: [f32; 2],
    pub given: [f32; 2],
    /// Whether the sun, and the sky's light, are the same all over it.
    pub even: [bool; 2],
    /// The sun at the corner that has least, as the file gives it.
    pub corner: f32,
    /// Whether its shader reads the sun and the sky. If not, nobody sees that they are off.
    pub shows: [bool; 2],
    pub material: u16,
    pub copy: bool,
    /// Which copy it is of, counted through the file, and which way the face looks.
    pub of: Option<u32>,
    pub normal: Vec3,
}
impl Seen {
    /// More than nothing if the file is too dark, and nothing if nobody sees it.
    fn short(&self, k: usize) -> f32 {
        if self.shows[k] { self.truth[k] - self.given[k] } else { 0.0 }
    }
    /// It stands in the sun, but one of its corners doesn't, and darkens it.
    pub fn spoilt(&self) -> bool {
        self.shows[0] && self.truth[0] > SUNNY && self.corner < SHADED
    }
}

/// A place in the zone and how far round it.
pub type Near = Option<(Vec3, f32)>;

/// The finest faces of the zone's own shape, one in `every`. With a place, all of those round it, and those of copies.
pub fn look(pack: &Pack, file: &[u8], every: usize, near: Near) -> Result<Vec<Seen>> {
    let (src, all) = (sources(pack)?, sets(pack)?);
    let shadows = shade(pack, &src, &all);
    let s = Shard::parse(file).map_err(|e| e.to_string())?;
    let pages = s.decode_all_pages().map_err(|e| e.to_string())?;
    let of = |kind| {
        let list = s.tables.pages.iter().enumerate().filter(move |p| p.1.kind == kind);
        list.map(|(i, _)| &pages[i * PAGE_SIZE..][..PAGE_SIZE])
    };
    let groups: Vec<_> = s.tables.groups.iter().collect();
    let models: Vec<_> = s.tables.models.iter().collect();
    let mut copies: Vec<Vec<Instance>> = vec![vec![]; models.len()];
    if near.is_some() {
        for page in of(page_kind::INSTANCES) {
            let (runs, list) = Page::parse_instances(page).map_err(|e| e.to_string())?;
            for r in runs {
                copies[r.model as usize].extend(&list[r.first as usize..][..r.count as usize]);
            }
        }
    }
    let mut before = vec![0u32; copies.len()];
    for m in 1..copies.len() {
        before[m] = before[m - 1] + copies[m - 1].len() as u32;
    }
    let wanted = |p: &[Vec3; 3]| near.is_none_or(|(at, r)| ((p[0] + p[1] + p[2]) / 3.0).distance(at) < r);
    let (mut faces, mut n) = (Vec::new(), 0usize);
    for page in of(page_kind::GEOMETRY) {
        let page = Page::parse(page).map_err(|e| e.to_string())?;
        for c in page.clusters.iter().filter(|c| c.source == NONE && c.material != BAKED) {
            let model = groups[c.group as usize].model as usize;
            let (origin, step) = (models[model].origin, 2f64.powi(-models[model].grid_log2));
            let points = &page.points[c.first_point as usize..][..c.point_count as usize];
            let place = |p: [u32; 3]| Vec3::from([0, 1, 2].map(|k| (origin[k] as f64 + p[k] as f64 * step) as f32));
            let at: Vec<Vec3> = points.iter().map(|v| place(v.pos())).collect();
            let light: Vec<[f32; 2]> = points.iter().map(|v| v.light().map(|l| l as f32)).collect();
            for t in &page.triangles[c.first_triangle as usize..][..c.triangle_count as usize] {
                let t = [t[0], t[1], t[2]].map(usize::from);
                let mut add = |p: [Vec3; 3], given, copy: Option<u32>| {
                    if wanted(&p) {
                        n += 1;
                        if n.is_multiple_of(every) {
                            let both = c.flags & cluster_flags::DOUBLE_SIDED != 0;
                            faces.push(Face { p, given, space: c.space as usize, both, material: c.material, copy });
                        }
                    }
                };
                if model == 0 {
                    add(t.map(|v| at[v]), t.map(|v| light[v]), None);
                }
                for (i, o) in copies[model].iter().enumerate() {
                    let [x, y, z] = o.rot.map(|v| v as f32 / 32767.0);
                    let turn = Mat3::from_quat(Quat::from_xyzw(x, y, z, (1.0 - x * x - y * y - z * z).max(0.0).sqrt()));
                    let size = Vec3::from(o.scale.map(half::decode));
                    let own = |v: usize| [0, 1].map(|k| light[v][k] * o.light[k] as f32 / 255.0);
                    add(t.map(|v| turn * (at[v] * size) + Vec3::from(o.pos)), t.map(own), Some(before[model] + i as u32));
                }
            }
        }
    }
    let pictures = Pictures::new(pack)?;
    let looks = Looks::new(pack, &pictures)?;
    // What has its own light has none in the file to be wrong.
    let own: Vec<bool> = pack.json.materials.iter().map(|m| m.own_light == Some(true)).collect();
    let shows: Vec<[bool; 2]> = (0..pack.json.materials.len()).map(|m| if own[m] { [false; 2] } else { looks.shows(m) }).collect();
    let whole: Vec<bool> = pack.json.materials.iter().map(|m| m.takes_shade == Some(false)).collect();
    let suns: Vec<Option<Vec3>> = pack.json.spaces.iter().map(|s| s.sun.as_ref().map(|s| Vec3::from(s.dir))).collect();
    let seen = |f: &Face| {
        let n = (f.p[1] - f.p[0]).cross(f.p[2] - f.p[0]);
        let (area, n) = (n.length() / 2.0, n.normalize_or(Vec3::Y));
        if area < LEAST {
            return None;
        }
        let (mut truth, mut given, mut low, mut high) = ([0.0; 2], [0.0; 2], [255f32; 2], [0f32; 2]);
        // Every other triangle of 5 x 5 in the face: 15 places.
        for (i, j) in (0..5).flat_map(|i| (0..5 - i).map(move |j| (i, j))) {
            let (a, b) = ((i as f32 + 1.0 / 3.0) / 5.0, (j as f32 + 1.0 / 3.0) / 5.0);
            let w = [1.0 - a - b, a, b];
            let at = [f.p[0] * w[0] + f.p[1] * w[1] + f.p[2] * w[2]];
            let mut l = shadows.at(f.space, &at, n, suns[f.space]);
            if f.both {
                let back = shadows.at(f.space, &at, -n, suns[f.space]);
                l = [l[0].max(back[0]), l[1].max(back[1])];
            }
            if whole[f.material as usize] && suns[f.space].is_some() {
                l[0] = 1.0;
            }
            for k in 0..2 {
                let l = l[k] * 255.0;
                truth[k] += l / 15.0;
                given[k] += (0..3).map(|v| f.given[v][k] * w[v]).sum::<f32>() / 15.0;
                (low[k], high[k]) = (low[k].min(l), high[k].max(l));
            }
        }
        let even = [0, 1].map(|k| high[k] - low[k] < EVEN);
        let corner = f.given.iter().map(|g| g[0]).fold(255.0, f32::min);
        let at = (f.p[0] + f.p[1] + f.p[2]) / 3.0;
        let shows = shows[f.material as usize];
        Some(Seen { at, area, truth, given, even, corner, shows, material: f.material, copy: f.copy.is_some(), of: f.copy, normal: n })
    };
    Ok(faces.par_iter().filter_map(seen).collect())
}

/// Square metres that are off: evenly lit with too little sun, with too much, with too little of the sky, with too much;
/// with the edge of a sun shadow on them; with the sky's light uneven. Then those that a corner in the shade spoils,
/// whether off or not, and all that were looked at.
pub fn sums<'a>(seen: impl Iterator<Item = &'a Seen>) -> [f32; 8] {
    let mut out = [0.0; 8];
    for s in seen {
        out[7] += s.area;
        for k in (0..2).filter(|&k| s.short(k).abs() > OFF) {
            out[if s.even[k] { 2 * k + (s.short(k) < 0.0) as usize } else { 4 + k }] += s.area;
        }
        if s.spoilt() {
            out[6] += s.area;
        }
    }
    out
}

/// The verdict in words: per material, and with a place the faces that are off most.
pub fn report(pack: &Pack, file: &[u8], every: usize, near: Near) -> Result<String> {
    let seen = look(pack, file, every, near)?;
    let mut out = String::new();
    let name = |m: u16| pack.json.materials.get(m as usize).map_or("?", |m| &m.name);
    if near.is_some() {
        let weight = |s: &Seen| s.short(0).abs().max(s.short(1).abs()) * s.area;
        let mut list: Vec<&Seen> = seen.iter().collect();
        list.sort_by(|a, b| weight(b).total_cmp(&weight(a)));
        for s in list.iter().take(40) {
            let (copy, edge) = (if s.copy { ", a copy" } else { "" }, if s.even[0] { "" } else { ", edge of a shadow" });
            let ([a, b], [c, d]) = (s.truth, s.given);
            let _ = writeln!(out, "  {:.1?} {} {:.2} m2: sun {c:.0} for {a:.0}, sky {d:.0} for {b:.0}{copy}{edge}", s.at.to_array(), name(s.material), s.area);
        }
    }
    let line = |name: &str, s: [f32; 8]| {
        let [a, b, c, d, e, f, g, all] = s.map(|v| v * every as f32);
        format!("  {name:<24}{all:>9.0}{g:>9.0}{e:>9.0}{a:>9.0}{b:>9.0}{f:>9.0}{c:>9.0}{d:>9.0}\n")
    };
    let _ = writeln!(out, "Light in the file against light by rays, faces of {LEAST} m2 and more, one in {every}; square metres off by over {OFF} of 255");
    let area = seen.iter().map(|s| s.area).sum::<f32>().max(1e-6);
    let mean = |of: &dyn Fn(&Seen) -> f32| seen.iter().map(|s| of(s) * s.area).sum::<f32>() / area;
    let _ = writeln!(
        out,
        "On average over all of them: sun {:.1} by rays and {:.1} in the file, sky {:.1} and {:.1}",
        mean(&|s| s.truth[0]), mean(&|s| s.given[0]), mean(&|s| s.truth[1]), mean(&|s| s.given[1])
    );
    let blind = |k: usize| seen.iter().filter(|s| !s.shows[k]).map(|s| s.area).sum::<f32>() * every as f32;
    let _ = writeln!(out, "Not counted, since their shader doesn't read it: sun on {:.0} m2, sky on {:.0} m2", blind(0), blind(1));
    let large: Vec<&Seen> = seen.iter().filter(|s| s.area > 1.0).collect();
    let spoilt = large.iter().filter(|s| s.spoilt());
    let (n, short) = spoilt.fold((0, 0.0), |(n, sum), s| (n + 1, sum + s.short(0)));
    let _ = writeln!(out, "Faces over 1 m2 that stand in the sun and have a corner in the shade: {} of {}, on average {:.0} of 255 too dark", n * every, large.len() * every, short / n.max(1) as f32);
    let _ = writeln!(out, "  {:<24}{:>9}{:>9}{:>9}{:>18}{:>9}{:>18}", "square metres", "looked at", "sunny,", "edge of", "sun, even", "sky,", "sky, even");
    let _ = writeln!(out, "  {:<24}{:>9}{:>9}{:>9}{:>9}{:>9}{:>9}{:>9}{:>9}", "", "", "corner", "a shadow", "too dark", "bright", "uneven", "too dark", "bright");
    let mut by: BTreeMap<u16, Vec<&Seen>> = BTreeMap::new();
    seen.iter().for_each(|s| by.entry(s.material).or_default().push(s));
    let mut by: Vec<_> = by.into_iter().map(|(m, l)| (name(m), sums(l.into_iter()))).collect();
    by.sort_by(|a, b| b.1[..7].iter().sum::<f32>().total_cmp(&a.1[..7].iter().sum()).then(a.0.cmp(b.0)));
    out += &line("all", sums(seen.iter()));
    by.iter().take(16).filter(|b| b.1[..7].iter().any(|v| *v > 0.0)).for_each(|(name, s)| out += &line(name, *s));
    Ok(out)
}
