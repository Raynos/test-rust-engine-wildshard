//! Packs a zone's shader functions into groups that are compiled as one job each.

use crate::wspack::{Pack, Result};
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
        if s.max_offset > MAX_OFFSET {
            return Err(format!("{what}: moves points {} m; more than {MAX_OFFSET} is a mover", s.max_offset));
        }
    }
    // Heaviest first into the fullest group that has room.
    let mut order: Vec<usize> = (0..list.len()).collect();
    order.sort_by_key(|&i| (std::cmp::Reverse(list[i].nodes), i));
    let mut groups: Vec<Vec<usize>> = Vec::new();
    for i in order {
        let nodes = |g: &Vec<usize>| g.iter().map(|&k| list[k].nodes).sum::<u32>();
        let bytes = |g: &Vec<usize>| g.iter().map(|&k| list[k].wgsl.len() + 1).sum::<usize>();
        let room = groups
            .iter()
            .enumerate()
            .filter(|(_, g)| {
                g.len() < GROUP_FUNCTIONS
                    && nodes(g) + list[i].nodes <= steps
                    && bytes(g) + list[i].wgsl.len() < GROUP_BYTES
            })
            .max_by_key(|(k, g)| (nodes(g), std::cmp::Reverse(*k)))
            .map(|(k, _)| k);
        match room {
            Some(k) => groups[k].push(i),
            None => groups.push(vec![i]),
        }
    }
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
    use crate::wspack::{Budget, PackBuilder, ShaderModule};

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
}
