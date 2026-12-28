//! `cook life`: the finished `.wslife` from the chunks that `wshard life` makes. What a page couldn't read or draw is refused
//! here, where its author hears of it.

use crate::browsers::pipelines;
use crate::feet::feet_of;
use crate::wspack::Result;
use format::life::{Life, Part, write};

/// Also says what is in it.
pub fn life(mut chunks: &[u8]) -> Result<(Vec<u8>, String)> {
    let mut parts = Vec::new();
    while !chunks.is_empty() {
        let (head, rest) = chunks.split_at_checked(16).ok_or("the chunks end too early")?;
        let word = |k: usize| u32::from_le_bytes(std::array::from_fn(|i| head[k + i]));
        let (bytes, rest) = rest.split_at_checked(word(12) as usize).ok_or("the chunks end too early")?;
        let tag = std::array::from_fn(|i| head[i]);
        parts.push(Part { tag, count: word(4), packed: word(8) == 1, bytes: bytes.to_vec() });
        chunks = rest;
    }
    let file = write(&parts).map_err(|e| e.to_string())?;
    let (life, shown) = Life::read(&file).map_err(|e| e.to_string())?;
    let code = gpu::bodies::code(&shown.code);
    pipelines(&code).map_err(|e| {
        let before = e.at.and_then(|at| code.get(..at.offset as usize)).unwrap_or_default();
        // The zone's own text comes last.
        let own = before.len().checked_sub(code.len() - shown.code.len());
        let line = own.map(|o| format!(", line {}", shown.code[..o].matches('\n').count() + 1));
        format!("the shading of its bodies{}: {}", line.unwrap_or_default(), e.says)
    })?;
    if let Some(why) = crate::even::fault(&code, &shown.code) {
        return Err(format!("the shading of its bodies, {why}"));
    }
    if hero::strict::webp_size(&shown.picture).is_none() {
        return Err("the picture on its bodies is missing or no WebP, and a page always reads one".into());
    }
    // Every movement, and which of them one would see slide or jump.
    let (mut moves, mut wrong, mut largest) = (String::new(), Vec::new(), (0.0, ""));
    for (m, f) in life.moves.iter().zip(feet_of(&life, &shown)) {
        let cm = |metres: f32| format!("{:.0}", metres * 100.0);
        let steps = match f.steps {
            0 => "nobody stands in it".into(),
            n => format!("a foot slides {} cm a step, {} at worst, in {n} steps", cm(f.usual), cm(f.worst)),
        };
        let line = format!("{}: {steps}; its seam is {} cm, the largest step inside {}", life.word(m.name), cm(f.seam), cm(f.inside));
        if f.inside > largest.0 {
            largest = (f.inside, life.word(m.name));
        }
        if let Some(why) = f.wrong() {
            wrong.push(format!("{line}: {why}"));
        }
        moves += &format!("    {line}\n");
    }
    // It says who, and goes on: whoever makes the zone looks at them.
    if !wrong.is_empty() {
        moves += &format!("  WARNING: {} of {} movements look wrong:\n    {}\n", wrong.len(), life.moves.len(), wrong.join("\n    "));
    }
    // There is no limit for that yet. Where one is far above the others, something turns or jumps from one picture to the next.
    moves += &format!("  the largest step between two moments of a loop: {:.0} cm, in {}\n", largest.0 * 100.0, largest.1);
    let most = |level: usize| life.forms.iter().map(|f| shown.body.lists[f.levels[level] as usize].many / 3).max();
    let levels = [0, 1, 2, 3].map(|l| most(l).unwrap_or(0).to_string()).join(", ");
    let said = format!(
        "{moves}{} actors of {} forms, {} movements of {} moments, {} pages of talk; {levels} triangles at most from near to far; {} bytes",
        life.actors.len(),
        life.forms.len(),
        life.moves.len(),
        life.moves.iter().map(|m| m.moments).sum::<u32>(),
        life.pages.len(),
        file.len()
    );
    Ok((file, said))
}
