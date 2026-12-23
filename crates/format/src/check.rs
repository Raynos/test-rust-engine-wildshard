//! Scans a decoded page once, so that nothing a shader follows can lead outside it. A
//! cook bug would be hashed too, so good checksums aren't enough.

use crate::read::{Error, Page, Result};
use crate::types::*;
use crate::{BAKED, MAX_CLUSTER_POINTS, MAX_CLUSTER_TRIANGLES, NONE};

/// What page contents may refer to.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct PageLimits {
    pub groups: u32,
    pub materials: u32,
    pub spaces: u32,
    pub models: u32,
    pub movers: u32,
}

/// `page` is the page's number and `entry` its row in the page table.
pub fn check_page(bytes: &[u8], page: u32, entry: &PageEntry, l: &PageLimits) -> Result<()> {
    let bad = |s| Err(Error::Bad(s));
    let h = Page::header(bytes)?;
    if h.kind != entry.kind || h.version != 1 || h.tier != entry.tier || h.page != page {
        return bad("page header disagrees with the table");
    }
    if h.point_count != entry.point_count {
        return bad("page points");
    }
    match h.kind {
        page_kind::NEAR => {
            let points = Page::parse_near(bytes)?;
            // An f16 with all exponent bits set is infinite or not a number.
            let odd = |v: &[u16; 4]| v.iter().any(|x| x & 0x7c00 == 0x7c00);
            if points.iter().any(|p| odd(&p.color) || odd(&p.extra)) {
                return bad("near point isn't finite");
            }
            return Ok(());
        }
        page_kind::INSTANCES => {
            let (runs, list) = Page::parse_instances(bytes)?;
            let mut next = 0;
            for r in runs {
                if r.first != next || r.model as u32 >= l.models || r.space as u32 >= l.spaces {
                    return bad("instance run");
                }
                next = r.first.checked_add(r.count).ok_or(Error::Bad("instance run"))?;
            }
            if next as usize != list.len() || h.mover >= l.movers as i32 || h.mover < -1 {
                return bad("instance page");
            }
            for i in list {
                let odd = i.scale.iter().any(|s| s & 0x7c00 == 0x7c00);
                if odd || !i.pos.iter().all(|x| x.is_finite()) {
                    return bad("placement isn't finite");
                }
            }
            return Ok(());
        }
        _ => {}
    }
    if h.group_count != entry.group_count
        || h.first_group != entry.first_group
        || h.cluster_count != entry.cluster_count
    {
        return bad("page groups");
    }
    let p = Page::parse(bytes)?;
    let points = p.points.len();
    for c in p.clusters {
        let (np, nt) = (c.point_count as usize, c.triangle_count as usize);
        if np > MAX_CLUSTER_POINTS || nt > MAX_CLUSTER_TRIANGLES || nt == 0 {
            return bad("cluster size");
        }
        let floats = [c.radius, c.uv_offset[0], c.uv_offset[1]];
        if !floats.iter().chain(&c.center).chain(&c.origin).all(|x| x.is_finite()) {
            return bad("cluster isn't finite");
        }
        if c.group.checked_sub(h.first_group).is_none_or(|g| g >= h.group_count as u32) {
            return bad("cluster group");
        }
        if c.source != NONE && (c.source >= l.groups || c.source <= c.group) {
            return bad("cluster source");
        }
        if c.material != BAKED && c.material as u32 >= l.materials {
            return bad("cluster material");
        }
        if c.space as u32 >= l.spaces {
            return bad("cluster space");
        }
        let at = c.first_point as usize;
        if at + np > points {
            return bad("cluster points");
        }
        let at = c.first_triangle as usize;
        let Some(tris) = p.triangles.get(at..at + nt) else {
            return bad("cluster triangles");
        };
        if tris.iter().any(|t| t[..3].iter().any(|&v| v as usize >= np)) {
            return bad("triangle point");
        }
    }
    if p.points.iter().any(|q| q.target() as usize >= points) {
        return bad("morph target");
    }
    Ok(())
}
