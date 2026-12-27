//! Packs a zone's shader functions into groups that are compiled as one job each.

use crate::wspack::{Pack, Result};
use format::hash16;
use format::types::{ShaderFunction, ShaderGroup};
use format::write::ShardParts;

pub const GROUP_FUNCTIONS: usize = 8;
pub const GROUP_NODES: u32 = 1_200;
pub const GROUP_BYTES: usize = 64 * 1024;
pub const MAX_GROUPS: usize = 8;
pub const FUNCTION_NODES: u32 = 1_200;
/// The functions that may take more steps, by zone and name; each gets a group of its own. Why stands in the SDK's own
/// list (packages/sdk/src/shader.ts): Driftwood's land is painted stone by stone from its room's five drawings.
pub const LONGER: [(&str, &str, u32); 1] = [("driftwood", "land", 1_600)];
pub const FUNCTION_TEXTURES: u32 = 16;
pub const MAX_OFFSET: f32 = 2.0;

/// Fills the shader tables. Returns the function number of each of the pack's shaders.
pub fn group_shaders(pack: &Pack, out: &mut ShardParts) -> Result<Vec<u32>> {
    let list = &pack.json.shaders;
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
        let most = LONGER
            .iter()
            .find(|l| l.0 == pack.json.zone.slug && l.1 == s.name)
            .map_or(FUNCTION_NODES, |l| l.2);
        if s.nodes > most || s.textures > FUNCTION_TEXTURES {
            return Err(format!(
                "{what}: {} nodes and {} textures; at most {most} and {FUNCTION_TEXTURES}",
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
                    && nodes(g) + list[i].nodes <= GROUP_NODES
                    && bytes(g) + list[i].wgsl.len() < GROUP_BYTES
            })
            .max_by_key(|(k, g)| (nodes(g), std::cmp::Reverse(*k)))
            .map(|(k, _)| k);
        match room {
            Some(k) => groups[k].push(i),
            None => groups.push(vec![i]),
        }
    }
    if groups.len() > MAX_GROUPS {
        return Err(format!(
            "the zone's {} shaders need {} groups; at most {MAX_GROUPS} are allowed",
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
