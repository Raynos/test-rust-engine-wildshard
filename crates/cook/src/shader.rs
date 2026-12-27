//! Packs a zone's shader functions into groups that are compiled as one job each.

use crate::wspack::{Pack, Result, ShaderModule, Side};
use format::hash16;
use format::types::{ShaderFunction, ShaderGroup};
use format::write::ShardParts;

pub const GROUP_FUNCTIONS: usize = 8;
pub const GROUP_BYTES: usize = 64 * 1024;
/// Groups for one zone, and steps for one function and for one group: without a word from the zone, and the most it may ask for.
pub const GROUPS: (usize, usize) = (8, 12);
pub const STEPS: (u32, u32) = (1_200, 1_600);
pub const FUNCTION_TEXTURES: u32 = 16;
pub const MAX_OFFSET: f32 = 2.0;

/// How many groups, and how many steps in each and in each function, this zone may have.
fn budget(pack: &Pack) -> Result<(usize, u32)> {
    let Some(b) = &pack.json.zone.budget else { return Ok((GROUPS.0, STEPS.0)) };
    if !(GROUPS.0..=GROUPS.1).contains(&b.groups) || !(STEPS.0..=STEPS.1).contains(&b.steps) || b.why.trim().is_empty() {
        return Err(format!(
            "the zone's budget asks for {} groups and {} steps ('{}'); {} to {} and {} to {} are allowed, with a reason",
            b.groups, b.steps, b.why, GROUPS.0, GROUPS.1, STEPS.0, STEPS.1
        ));
    }
    Ok((b.groups, b.steps))
}

/// Which shaders are compiled together. The page makes one pipeline for each group and way of drawing (alpha, one or
/// both sides) that occurs in it, and those are what is scarce where four zones meet. So a shader goes where its ways
/// are drawn already, and only into a group of others when no more groups are allowed. Which order packs best differs
/// from zone to zone, so four are tried, and the one with the fewest pipelines wins, then the one with the least to compile.
fn grouped(pack: &Pack, most: usize, steps: u32) -> Vec<Vec<usize>> {
    let list = &pack.json.shaders;
    // One bit for each way of drawing.
    let mut ways = vec![0u32; list.len()];
    for m in &pack.json.materials {
        if let Some(w) = m.surface.as_ref().and_then(|s| ways.get_mut(s.shader)) {
            *w |= 1 << (m.alpha as u32 * 2 + (m.side == Side::Double) as u32);
        }
    }
    let mut heavy: Vec<usize> = (0..list.len()).collect();
    heavy.sort_by_key(|&i| (std::cmp::Reverse(list[i].nodes), i));
    let pack_up = |order: &[usize], by_way: bool| {
        let mut groups: Vec<Vec<usize>> = Vec::new();
        for &i in order {
            let nodes = |g: &Vec<usize>| g.iter().map(|&k| list[k].nodes).sum::<u32>();
            let bytes = |g: &Vec<usize>| g.iter().map(|&k| list[k].wgsl.len() + 1).sum::<usize>();
            let more = |g: &Vec<usize>| (ways[i] & !g.iter().fold(0, |w, &k| w | ways[k])).count_ones();
            let may_open = by_way && groups.len() < most;
            let room = groups
                .iter()
                .enumerate()
                .filter(|(_, g)| {
                    g.len() < GROUP_FUNCTIONS
                        && nodes(g) + list[i].nodes <= steps
                        && bytes(g) + list[i].wgsl.len() < GROUP_BYTES
                        && !(may_open && more(g) > 0 && more(g) == ways[i].count_ones())
                })
                .min_by_key(|(k, g)| (if by_way { more(g) } else { 0 }, std::cmp::Reverse(nodes(g)), *k))
                .map(|(k, _)| k);
            match room {
                Some(k) => groups[k].push(i),
                None => groups.push(vec![i]),
            }
        }
        groups
    };
    let price = |groups: &Vec<Vec<usize>>| {
        let (mut pipelines, mut to_compile) = (0, 0);
        for g in groups {
            let n = g.iter().fold(0, |w, &k| w | ways[k]).count_ones();
            pipelines += n;
            to_compile += n * g.iter().map(|&k| list[k].nodes).sum::<u32>();
        }
        (pipelines, to_compile, groups.len())
    };
    let sorted = |key: &dyn Fn(u32) -> i64| {
        let mut o = heavy.clone();
        o.sort_by_key(|&i| key(ways[i]));
        pack_up(&o, true)
    };
    let few = |w: u32| i64::from(w.count_ones());
    [pack_up(&heavy, true), sorted(&|w| i64::from(w)), sorted(&|w| -few(w)), sorted(&few)]
        .into_iter()
        .filter(|g| g.len() <= most)
        .min_by_key(price)
        .unwrap_or_else(|| pack_up(&heavy, false))
}

/// The first mark in a shader's text that this cook doesn't know. The kit writes marks as constants that begin with `ws_`, and one
/// that is only passed on would be lost without a word: the page reads them where the cook has put them, not from the text.
fn unknown_mark(s: &ShaderModule) -> Option<&str> {
    let known = format::far::matt_of(&s.wgsl, &s.name).map(|_| format!("ws_matt_{}", s.name));
    let marks = s.wgsl.match_indices("const ws_").map(|(at, _)| {
        let rest = &s.wgsl[at + 6..];
        &rest[..rest.find(|c: char| !c.is_ascii_alphanumeric() && c != '_').unwrap_or(rest.len())]
    });
    marks.into_iter().find(|m| Some(*m) != known.as_deref())
}

/// Fills the shader tables. Returns the function number of each of the pack's shaders.
pub fn group_shaders(pack: &Pack, out: &mut ShardParts) -> Result<Vec<u32>> {
    let list = &pack.json.shaders;
    let (most, steps) = budget(pack)?;
    for (i, s) in list.iter().enumerate() {
        let what = format!("shaders[{i}] ({})", s.name);
        if s.name.is_empty()
            || s.name.len() > 39
            || !s.name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_')
        {
            return Err(format!("{what}: names are 1 to 39 letters, digits and _"));
        }
        if list[..i].iter().any(|o| o.name == s.name) {
            return Err(format!("{what}: two shaders share this name"));
        }
        if !s.wgsl.contains(&format!("fn surface_{}(", s.name)) {
            return Err(format!("{what}: has no function surface_{}", s.name));
        }
        if s.nodes > steps || s.textures > FUNCTION_TEXTURES {
            return Err(format!(
                "{what}: {} nodes and {} textures; at most {steps} and {FUNCTION_TEXTURES}",
                s.nodes, s.textures
            ));
        }
        if let Some(mark) = unknown_mark(s) {
            return Err(format!("{what}: this cook doesn't know its mark '{mark}', or what it says there. Take a cook as new as the kit that built the pack"));
        }
        if s.max_offset > MAX_OFFSET {
            return Err(format!("{what}: moves points {} m; more than {MAX_OFFSET} is a mover", s.max_offset));
        }
    }
    let mut groups = grouped(pack, most, steps);
    if groups.len() > most {
        return Err(format!(
            "the zone's {} shaders need {} groups; at most {most} are allowed",
            list.len(),
            groups.len()
        ));
    }
    let mut numbers = vec![0; list.len()];
    for (g, members) in groups.iter_mut().enumerate() {
        members.sort_unstable();
        let start = out.wgsl.len();
        let first_function = out.shader_functions.len() as u32;
        for &i in members.iter() {
            let s = &list[i];
            out.wgsl.push_str(&s.wgsl);
            out.wgsl.push('\n');
            let mut name = [0; 40];
            name[..s.name.len()].copy_from_slice(s.name.as_bytes());
            let moves = s.wgsl.contains(&format!("fn move_{}(", s.name));
            let far = s.wgsl.contains(&format!("fn far_{}(", s.name));
            numbers[i] = out.shader_functions.len() as u32;
            out.shader_functions.push(ShaderFunction {
                name,
                group: g as u32,
                nodes: s.nodes,
                textures: s.textures as u16,
                flags: moves as u16 | (s.animated as u16) << 1 | (!s.uses_extra.is_empty() as u16) << 2 | (far as u16) << 3,
                max_offset: s.max_offset,
                ..Default::default()
            });
        }
        let text = &out.wgsl[start..];
        out.shader_groups.push(ShaderGroup {
            hash: hash16(text.as_bytes()),
            wgsl_offset: start as u32,
            wgsl_len: text.len() as u32,
            first_function,
            function_count: members.len() as u16,
            textures: members.iter().map(|&i| list[i].textures).max().unwrap_or(0) as u16,
            nodes: members.iter().map(|&i| list[i].nodes).sum(),
            ..Default::default()
        });
    }
    Ok(numbers)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::wspack::{Alpha, Budget, PackBuilder, SurfaceUse};

    /// A zone with this many shaders of so many steps: how many groups it gets, or what the cook says.
    fn cooked(count: usize, nodes: u32, budget: Option<(usize, u32, &str)>) -> Result<usize> {
        let mut b = PackBuilder::new("test", [0.0; 6]);
        b.json.zone.budget = budget.map(|(groups, steps, why)| Budget { groups, steps, why: why.into() });
        b.json.shaders = (0..count)
            .map(|i| ShaderModule {
                name: format!("s{i}"),
                wgsl: format!("fn surface_s{i}() {{}}"),
                hash: String::new(),
                nodes,
                textures: 0,
                max_offset: 0.0,
                uses_extra: vec![],
                animated: false,
            })
            .collect();
        let pack = Pack::read(&b.finish())?;
        let mut out = ShardParts::default();
        group_shaders(&pack, &mut out).map(|_| out.shader_groups.len())
    }

    #[test]
    fn a_mark_that_this_cook_does_not_know_is_no_silent_loss() {
        let says = |mark: &str| {
            let mut b = PackBuilder::new("test", [0.0; 6]);
            b.json.shaders = vec![ShaderModule {
                name: "sand".into(),
                wgsl: format!("{mark}\nfn surface_sand() {{}}"),
                hash: String::new(),
                nodes: 1,
                textures: 0,
                max_offset: 0.0,
                uses_extra: vec![],
                animated: false,
            }];
            group_shaders(&Pack::read(&b.finish())?, &mut ShardParts::default()).map(|_| ())
        };
        assert_eq!(says(""), Ok(()));
        assert_eq!(says("const ws_matt_sand = 31u;"), Ok(()));
        for (mark, named) in [("const ws_glint_sand = 3u;", "ws_glint_sand"), ("const ws_matt_sand = 40u;", "ws_matt_sand"), ("const ws_matt_rock = 3u;", "ws_matt_rock")] {
            assert!(says(mark).unwrap_err().contains(&format!("doesn't know its mark '{named}'")), "{mark}");
        }
    }

    #[test]
    fn a_zone_that_says_nothing_has_8_groups_of_1200_steps() {
        assert_eq!(cooked(8, 1_200, None), Ok(8));
        assert!(cooked(9, 1_200, None).unwrap_err().contains("at most 8"));
        assert!(cooked(1, 1_201, None).unwrap_err().contains("at most 1200"));
    }

    #[test]
    fn a_zone_may_ask_for_12_groups_and_1600_steps_with_a_reason() {
        assert_eq!(cooked(10, 1_200, Some((10, 1_200, "its ground"))), Ok(10));
        assert!(cooked(11, 1_200, Some((10, 1_200, "its ground"))).unwrap_err().contains("at most 10"));
        assert_eq!(cooked(12, 1_600, Some((12, 1_600, "its ground"))), Ok(12));
        for wrong in [(13, 1_200, "x"), (7, 1_200, "x"), (8, 1_601, "x"), (8, 900, "x"), (10, 1_200, " ")] {
            assert!(cooked(1, 10, Some(wrong)).unwrap_err().contains("budget"), "{wrong:?}");
        }
    }

    /// Heaviest first alone would put all six into one group, drawn in three ways.
    #[test]
    fn shaders_drawn_alike_stand_together() {
        let mut b = PackBuilder::new("test", [0.0; 6]);
        let plain = b.json.materials[0].clone();
        b.json.materials.clear();
        for i in 0..6usize {
            b.json.shaders.push(ShaderModule {
                name: format!("s{i}"),
                wgsl: format!("fn surface_s{i}() {{}}"),
                hash: String::new(),
                nodes: 100,
                textures: 0,
                max_offset: 0.0,
                uses_extra: vec![],
                animated: false,
            });
            let mut m = plain.clone();
            m.standard = None;
            m.surface = Some(SurfaceUse { shader: i, params: vec![], textures: vec![] });
            m.side = if i % 3 == 0 { Side::Front } else { Side::Double };
            m.alpha = if i % 3 == 2 { Alpha::Blend } else { Alpha::Opaque };
            b.json.materials.push(m);
        }
        let pack = Pack::read(&b.finish()).unwrap();
        assert_eq!(grouped(&pack, 8, 1_200), [[0, 3], [1, 4], [2, 5]]);
        // With no room for three groups they share, as before.
        assert_eq!(grouped(&pack, 2, 1_200).len(), 2);
    }
}
