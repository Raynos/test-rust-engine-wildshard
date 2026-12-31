//! The shaders of its own that a finished file asks the page for, one for each group and way of drawing in it, and who needs them:
//!   cargo run --release -p cook --example ways -- <in.wshard>
//! and, without the pack and without cooking, another side for some solid materials, by their numbers in that list or by their shader's name:
//!   ... -- <in.wshard> <out.wshard> <number or name>=front|double ...
//! Only what the card draws of a triangle's back changes; which clusters are left out by their direction stays as cooked. So it
//! is for closed shapes, whose backs nobody sees.

use std::collections::BTreeMap;

use format::write::ShardParts;
use format::{NONE, Shard};

fn main() -> Result<(), String> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let [input, more @ ..] = &args[..] else {
        return Err("ways <in.wshard> [<out.wshard> <number or name>=front|double ...]".into());
    };
    let old = std::fs::read(input).map_err(|e| format!("{input}: {e}"))?;
    let mut room = vec![0u128; old.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut room)[..old.len()].copy_from_slice(&old);
    let shard = Shard::parse(&bytemuck::cast_slice::<u128, u8>(&room)[..old.len()]).map_err(|e| e.to_string())?;
    let mut parts = ShardParts::of(&shard).map_err(|e| e.to_string())?;
    if let [_, changes @ ..] = more {
        for change in changes {
            let wrong = || format!("{change}: not <number or name>=front or =double");
            let (who, side) = change.split_once('=').ok_or_else(wrong)?;
            let double = match side {
                "front" => 0,
                "double" => 1,
                _ => return Err(wrong()),
            };
            let number: Option<usize> = who.parse().ok();
            let names: Vec<String> = parts.shader_functions.iter().map(|f| String::from_utf8_lossy(&f.name).trim_end_matches('\0').to_string()).collect();
            let mut found = 0;
            for (i, m) in parts.materials.iter_mut().enumerate() {
                let named = m.alpha == 0 && names.get(m.shader as usize).is_some_and(|n| n == who);
                if number == Some(i) || number.is_none() && named {
                    m.double_sided = double;
                    found += 1;
                }
            }
            if found == 0 {
                return Err(format!("{change}: no such material"));
            }
        }
    }
    let mut jobs: BTreeMap<(u32, u8, u8), BTreeMap<String, Vec<usize>>> = BTreeMap::new();
    for (i, m) in parts.materials.iter().enumerate().filter(|(_, m)| m.shader != NONE) {
        let f = &parts.shader_functions[m.shader as usize];
        let name = String::from_utf8_lossy(&f.name).trim_end_matches('\0').to_string();
        jobs.entry((f.group, m.alpha, m.double_sided)).or_default().entry(name).or_default().push(i);
    }
    for ((group, alpha, double), who) in &jobs {
        let way = ["solid", "cut out", "blended", "added"][*alpha as usize];
        println!("group {group}, {way}, {}: {who:?}", if *double == 0 { "front" } else { "double" });
    }
    println!("{} of them, without the sky", jobs.len());
    if let [output, ..] = more {
        let new = parts.write().map_err(|e| e.to_string())?;
        let differ = old.iter().zip(&new).filter(|(a, b)| a != b).count();
        println!("{} bytes before, {} now, {differ} of them differ", old.len(), new.len());
        std::fs::write(output, new).map_err(|e| format!("{output}: {e}"))?;
    }
    Ok(())
}
