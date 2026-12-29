//! Where a shader may ask how a value differs from one pixel to the next: `dpdx`, `dpdy`, `fwidth`, and `textureSample`, which does so by itself.
//! The card works that out from four pixels beside each other, so all four have to come by. Chrome refuses a shader where it can't be sure
//! of that, behind an `if` that goes by the pixel for example. naga leaves the rule out for pixels, so the cook would hear nothing of it.
//!
//! This is more careful than Chrome: any variable and any argument counts as another in each pixel.

use naga::valid::{Capabilities, FunctionInfo, ValidationFlags, Validator};
use naga::{Block, Expression as E, Function, Handle, Module, SampleLevel, Span, Statement as S};
use std::ops::Range;

/// What is wrong in `own`, the part of `code` that comes from an author. Whoever calls it does so where all pixels come by.
pub fn fault(code: &str, own: &str) -> Option<String> {
    let begins = code.find(own)?;
    // Whatever else is wrong is for `pipelines` to say.
    let module = naga::front::wgsl::parse_str(code).ok()?;
    let info = Validator::new(ValidationFlags::all(), Capabilities::all()).validate(&module).ok()?;
    let walk = Walk { module: &module };
    let range = begins..begins + own.len();
    let at = module.functions.iter().find_map(|(h, f)| {
        let is_own = module.functions.get_span(h).to_range().is_some_and(|r| range.contains(&r.start));
        if is_own { walk.block(f, &info[h], &f.body, true).err() } else { None }
    })?;
    let line = code[begins..at_start(at, &range)].matches('\n').count() + 1;
    let text = own.lines().nth(line - 1).unwrap_or_default().trim();
    let asks = "`dpdx`, `dpdy`, `fwidth` or `textureSample`";
    let what = if ["dpdx", "dpdy", "fwidth", "textureSample"].iter().any(|w| text.contains(w)) {
        format!("{asks} stands")
    } else {
        format!("a function that uses {asks} is called")
    };
    Some(format!(
        "line {line}: {what} where not every pixel comes by, behind an `if` for example, and Chrome refuses that. \
         Work it out before, at the start of the first function, and use it there: {text}"
    ))
}

fn at_start(at: Span, own: &Range<usize>) -> usize {
    at.to_range().map_or(own.start, |r| r.start).clamp(own.start, own.end)
}

struct Walk<'a> {
    module: &'a Module,
}

/// Whether what comes after a block is still for all pixels: in the same round of a loop, and in the function.
#[derive(Clone, Copy)]
struct After {
    round: bool,
    function: bool,
}

impl Walk<'_> {
    /// `even`: all pixels come by here. An error says where one asks for its neighbours although they don't.
    fn block(&self, f: &Function, info: &FunctionInfo, block: &Block, even: bool) -> Result<After, Span> {
        let mut now = After { round: even, function: even };
        for (statement, span) in block.span_iter() {
            let is_even = now.round && now.function;
            let all_go = |h: Handle<E>| is_even && info[h].uniformity.non_uniform_result.is_none();
            match statement {
                S::Emit(range) if !is_even => {
                    if let Some(h) = range.clone().find(|&h| asks(&f.expressions[h])) {
                        return Err(f.expressions.get_span(h));
                    }
                }
                S::Call { function, .. } if !is_even && self.has(*function) => return Err(*span),
                S::Block(b) => now = self.block(f, info, b, is_even)?,
                S::If { condition, accept, reject } => self.ways(f, info, &[accept, reject], all_go(*condition), &mut now)?,
                S::Switch { selector, cases } => {
                    let bodies: Vec<&Block> = cases.iter().map(|c| &c.body).collect();
                    // A `break` in it ends the switch alone.
                    let round = now.round;
                    self.ways(f, info, &bodies, all_go(*selector), &mut now)?;
                    now.round = round;
                }
                S::Loop { body, continuing, .. } => {
                    // One that counts between two numbers of the text goes on for all pixels alike, though it asks a variable.
                    let counts = crate::steps::counts(self.module, f, block, statement);
                    let asked = if counts { body.iter().position(|s| matches!(s, S::If { .. })) } else { None };
                    let round = |even: bool| -> Result<After, Span> {
                        let mut now = After { round: even, function: even };
                        if let Some(at) = asked {
                            now = self.part(f, info, body, at + 1, now)?;
                        } else {
                            now = self.block(f, info, body, now.round)?;
                        }
                        self.block(f, info, continuing, now.round && now.function)?;
                        Ok(now)
                    };
                    let first = round(is_even)?;
                    // Whoever left it early isn't there in the next round.
                    if is_even && !(first.round && first.function) {
                        round(false)?;
                    }
                    now.function &= first.function;
                }
                _ => {}
            }
        }
        Ok(now)
    }

    /// The rest of a block from there on.
    fn part(&self, f: &Function, info: &FunctionInfo, block: &Block, from: usize, now: After) -> Result<After, Span> {
        let mut rest = Block::new();
        block.span_iter().skip(from).for_each(|(s, span)| rest.push(s.clone(), *span));
        self.block(f, info, &rest, now.round && now.function)
    }

    /// Several ways of which a pixel takes one.
    fn ways(&self, f: &Function, info: &FunctionInfo, ways: &[&Block], all_go: bool, now: &mut After) -> Result<(), Span> {
        for way in ways {
            let after = self.block(f, info, way, all_go)?;
            if all_go {
                now.round &= after.round;
                now.function &= after.function;
            } else {
                now.round &= !leaves(way, false);
                now.function &= !leaves(way, true);
            }
        }
        Ok(())
    }

    /// Whether this function or one that it calls asks for its neighbours.
    fn has(&self, h: Handle<Function>) -> bool {
        // naga refuses functions in a circle, so this ends.
        fn calls(b: &Block, to: &mut Vec<Handle<Function>>) {
            for s in b.iter() {
                match s {
                    S::Call { function, .. } => to.push(*function),
                    S::Block(b) => calls(b, to),
                    S::If { accept, reject, .. } => [accept, reject].into_iter().for_each(|b| calls(b, to)),
                    S::Switch { cases, .. } => cases.iter().for_each(|c| calls(&c.body, to)),
                    S::Loop { body, continuing, .. } => [body, continuing].into_iter().for_each(|b| calls(b, to)),
                    _ => {}
                }
            }
        }
        let (mut open, mut seen) = (vec![h], std::collections::HashSet::new());
        while let Some(h) = open.pop() {
            if seen.insert(h) {
                let f = &self.module.functions[h];
                if f.expressions.iter().any(|(_, e)| asks(e)) {
                    return true;
                }
                calls(&f.body, &mut open);
            }
        }
        false
    }
}

fn asks(e: &E) -> bool {
    matches!(e, E::Derivative { .. } | E::ImageSample { level: SampleLevel::Auto | SampleLevel::Bias(_), .. })
}

/// Whether some way out of the function is in there, or else out of a round of the loop around it.
fn leaves(block: &Block, function: bool) -> bool {
    block.iter().any(|s| match s {
        S::Return { .. } | S::Kill => function,
        S::Break | S::Continue => !function,
        S::Block(b) => leaves(b, function),
        S::If { accept, reject, .. } => leaves(accept, function) || leaves(reject, function),
        S::Switch { cases, .. } => cases.iter().any(|c| c.body.iter().any(|s| matches!(s, S::Continue)) && !function || function && leaves(&c.body, true)),
        S::Loop { body, continuing, .. } => function && (leaves(body, true) || leaves(continuing, true)),
        _ => false,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const HEAD: &str = "struct Row { kind: u32 }\n@group(0) @binding(0) var<storage, read> rows: array<Row>;\nfn wide(x: f32) -> f32 { return fwidth(x); }\n";

    fn of(body: &str) -> Option<String> {
        let own = format!("fn mine(x: f32) -> f32 {{\n  var s = x;\n  {body}\n  return s;\n}}\n");
        let code = format!("{HEAD}{own}@fragment fn main(@location(0) x: f32) -> @location(0) vec4f {{ return vec4f(mine(x)); }}\n");
        naga::front::wgsl::parse_str(&code).unwrap_or_else(|e| panic!("{body}: {}", e.message()));
        fault(&code, &own)
    }

    #[test]
    fn where_all_pixels_come_by_everything_goes() {
        for body in [
            "s = dpdx(x);",
            "s = wide(x); if (x > 1.0) { s = 2.0; } s += dpdy(x);",
            "if (rows[0].kind == 1u) { s = dpdx(x); }",
            "for (var i = 0; i < 4; i++) { s += dpdx(x); }",
            "for (var i = 0.0; i < 4.0; i += 1.0) { s += dpdx(x); }",
            "if (x > 1.0) { s = sin(x); } else { s = 1.0; }",
            "switch (u32(x)) { case 1u: { s = 2.0; break; } default: {} } s += dpdx(x);",
            "for (var i = 0; i < 4; i++) { if (x > 1.0) { break; } s += 1.0; } s += dpdx(x);",
        ] {
            assert_eq!(of(body), None, "{body}");
        }
    }

    #[test]
    fn behind_an_if_nobody_asks_for_neighbours() {
        for body in [
            "if (x > 1.0) { s = dpdx(x); }",
            "if (x > 1.0) { } else { s = wide(x); }",
            "if (x > 1.0) { return 1.0; } s = dpdx(x);",
            "switch (u32(x)) { case 1u: { s = fwidth(x); } default: {} }",
            "for (var i = 0; i < 4; i++) { s += dpdx(x); if (s > 1.0) { break; } }",
            "for (var i = 0; i < 4; i++) { if (s > 1.0) { continue; } s += dpdx(x); }",
            "for (var i = 0; i < 4; i++) { if (s > 1.0) { return s; } } s = dpdx(x);",
            "if (rows[u32(x)].kind == 1u) { s = dpdx(x); }",
            "let n = min(x, 4.0); for (var i = 0.0; i < n; i += 1.0) { s += dpdx(x); }",
        ] {
            let said = of(body).unwrap_or_else(|| panic!("{body} passes"));
            assert!(said.starts_with("line 3: "), "{body}: {said}");
        }
    }
}
