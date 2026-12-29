//! What a shader from outside costs, counted in its text. A pack says so too, but whoever made it can write any number there.
//! A shader that never ends stops the graphics card for everything on that computer, so each loop has to say in the text itself
//! how often it goes round. This is the one place that decides it, for the shaders of zones and of what lives in them.
//!
//! A step is one sum, one comparison or one function of WGSL such as `sin`, whether for a number or a vector. The engine's own
//! helpers count as what they are made of. Both sides of an `if` count, since pixels beside each other can go both ways.

use gpu::wgsl::{self, ZoneShader};
use naga::{BinaryOperator as Bin, Block, Expression as E, Function, Handle, Literal, LocalVariable, MathFunction, Module, Span, Statement as S, UnaryOperator};
use std::collections::HashMap;
use std::ops::{AddAssign, Range};

/// What a zone's shader may cost by this count, all in one place. What stands behind a number is the most that any of ours takes.
/// Nine Dragon City isn't in it yet, and neither is any haze: `examples/steps.rs` counts them.
struct Most {
    pixel: Cost,
    corner: Cost,
    /// Of the zone's air, which every pixel of the zone pays on top.
    haze: Cost,
    /// Bytes of its text, which is as long as that of a whole group.
    text: usize,
}
const MOST: Most = Most {
    pixel: Cost { steps: 16_000, reads: 600 }, // 11,443 and 432
    corner: Cost { steps: 1_200, reads: 32 },  // 575
    haze: Cost { steps: 1_000, reads: 16 },
    text: 64 * 1024, // 28,925
};
/// What a pack from outside may make the cook take of the computer's memory, see `room`.
pub(crate) struct Makes {
    /// Bytes of the pack's own list, its JSON.
    pub list: u64,
    /// Bytes, unpacked: of shapes, of pictures, and of leaves, fields, ways and what else there is.
    pub shapes: u64,
    pub pictures: u64,
    pub rest: u64,
    pub copies: u64,
    /// Triangles of all copies.
    pub placed: u64,
    /// Points and triangles, copy by copy, of what isn't kept as copies.
    pub unfolded: u64,
    /// The same of solid shapes.
    pub solid: u64,
    /// Places under level faces.
    pub under: u64,
    pub movers: u64,
    /// Things that movers carry, times the places that they carry them to.
    pub moments: u64,
}
/// Chosen, not counted: how much memory a cook takes with these isn't measured yet. Behind each stands the most that any of ours has,
/// and that is one zone, the largest by far, but for the last.
pub(crate) const MAKES: Makes = Makes {
    list: 32_000_000,        // 13,281,893
    shapes: 2_500_000_000,   // 1,551,189,068
    pictures: 3_000_000_000, // 1,897,718,593
    rest: 400_000_000,       // 126,724,892
    copies: 3_000_000,       // 1,388,733
    placed: 400_000_000,     // 123,649,007
    unfolded: 150_000_000,   // 92,899,605
    solid: 12_000_000,       // 5,233,614
    under: 200_000_000,      // 76,340,000, about
    movers: 1_024,           // 169
    moments: 3_000_000,      // 942,953
};
/// Rounds of one loop. The square of the city asks each of its 73 lying lights. The steps of a round count every time, so more rounds buy nothing.
pub const ROUNDS: u64 = 96;
/// Bytes of a function's own variables, of those that a text keeps for all its functions, and of its fixed lists.
const ROOM: u64 = 16_384;

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Cost {
    pub steps: u64,
    /// How often it looks into a picture.
    pub reads: u64,
}

impl AddAssign for Cost {
    fn add_assign(&mut self, b: Cost) {
        self.steps = self.steps.saturating_add(b.steps);
        self.reads = self.reads.saturating_add(b.reads);
    }
}

impl Cost {
    fn times(self, n: u64) -> Cost {
        Cost { steps: self.steps.saturating_mul(n), reads: self.reads.saturating_mul(n) }
    }
    fn max(self, b: Cost) -> Cost {
        Cost { steps: self.steps.max(b.steps), reads: self.reads.max(b.reads) }
    }
}

/// What one shader costs at most.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Costs {
    pub pixel: Cost,
    pub corner: Cost,
    pub haze: Cost,
}

/// Of a zone's shader `name`: `surface_name` and `far_name` are asked for each pixel, `move_name` for each corner, and `haze_name` for
/// each pixel of the whole zone. The most of high and of low graphics, whose text stands between marks that look like comments.
pub fn of_zone(name: &str, text: &str) -> Result<Costs, String> {
    let [high, low] = of_graphics(&[name], text)?;
    let ([high], [low]) = (&high[..], &low[..]) else { return Err("it can't be counted".into()) };
    Ok(Costs { pixel: high.pixel.max(low.pixel), corner: high.corner.max(low.corner), haze: high.haze.max(low.haze) })
}

/// The same for shaders that share one text, in high and then in low graphics: each time in the very text that the card gets. A line
/// that an error names is one of that text, without the marks.
pub fn of_graphics(names: &[&str], text: &str) -> Result<[Vec<Costs>; 2], String> {
    if let Some(wrong) = wgsl::wrong_marks(text) {
        return Err(wrong.into());
    }
    let [high, low] = [false, true].map(|low| wgsl::for_graphics(text, low));
    let is_marked = high != low;
    let of = |what: &str, text: &str| of_text(names, text).map_err(|e| if is_marked { format!("in {what} graphics, {e}") } else { e });
    let in_high = of("high", &high)?;
    let in_low = if is_marked { of("low", &low)? } else { in_high.clone() };
    Ok([in_high, in_low])
}

fn of_text(names: &[&str], text: &str) -> Result<Vec<Costs>, String> {
    is_plain(text)?;
    // The text comes with the first of them.
    let shader = |(i, name): (usize, &&str)| ZoneShader {
        name: name.to_string(),
        wgsl: if i == 0 { text.into() } else { String::new() },
        moves: text.contains(&format!("fn move_{name}(")),
    };
    let own: Vec<ZoneShader> = names.iter().enumerate().map(shader).collect();
    let code = wgsl::Uses::from_bits(0).code(&wgsl::group(&own, wgsl::Alpha::Solid));
    let starts: Vec<String> = names.iter().flat_map(|n| ["surface", "far", "move", "haze"].map(|w| format!("{w}_{n}"))).collect();
    // Its fixed lists stand before its functions by now.
    let costs = of(&code, &wgsl::tables(text), &starts, Stands::Beside(names.len() as u64))?;
    let one = |c: &[Cost; 4]| Costs { pixel: c[0].max(c[1]), corner: c[2], haze: c[3] };
    Ok(costs.as_chunks::<4>().0.iter().map(one).collect())
}

/// Whether a zone's shader ends, keeps to itself and costs no more than it may, whatever its pack says.
pub fn may_cost(name: &str, text: &str) -> Result<(), String> {
    // Before anybody reads it.
    if text.len() > MOST.text {
        return Err(format!("its text has {} bytes, and {} are the most", text.len(), MOST.text));
    }
    fits(&of_zone(name, text)?)
}

/// Whether that is no more than a zone's shader may cost.
pub fn fits(costs: &Costs) -> Result<(), String> {
    for (what, has, most) in [("a pixel", costs.pixel, MOST.pixel), ("a corner", costs.corner, MOST.corner), ("its haze in a pixel", costs.haze, MOST.haze)] {
        if has.steps > most.steps || has.reads > most.reads {
            return Err(format!(
                "it takes {} steps and {} reads of pictures for {what}, and {} and {} are the most",
                has.steps, has.reads, most.steps, most.reads
            ));
        }
    }
    Ok(())
}

/// Where a text from outside is called.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Stands {
    /// Beside others, in a `switch` that goes by the pixel. Chrome refuses `dpdx` and its like there, and whoever throws a pixel away
    /// does so before the engine has mixed in the painted look. So many shaders share the text, and each may keep as much as one alone.
    Beside(u64),
    /// By itself, where every pixel comes by. `even.rs` looks after the rest.
    Alone,
}

/// What these functions cost, each by itself; one that isn't there costs nothing. `code` is the whole text that the card gets, and `own` the
/// part of it that comes from outside. That has to have passed `is_plain`. An error is a sentence for its author.
pub fn of<T: AsRef<str>>(code: &str, own: &str, starts: &[T], stands: Stands) -> Result<Vec<Cost>, String> {
    let begins = code.find(own).ok_or("its text isn't in the whole one")?;
    let module = naga::front::wgsl::parse_str(code).map_err(|e| {
        let line = e.location(code).map(|l| l.offset as usize).filter(|o| (begins..=begins + own.len()).contains(o));
        let line = line.map_or(String::new(), |o| format!("line {}: ", code[begins..o].matches('\n').count() + 1));
        format!("{line}it isn't right WGSL: {}", e.message())
    })?;
    let mut all = Counter { module: &module, code, own: begins..begins + own.len(), stands, done: HashMap::new(), open: Vec::new() };
    let mut kept = 0u64;
    for (h, v) in module.global_variables.iter().filter(|(h, _)| all.is_own(module.global_variables.get_span(*h))) {
        kept = kept.saturating_add(all.size(v.ty));
        if v.space != naga::AddressSpace::Private {
            return Err(all.at(module.global_variables.get_span(h), "it has memory of its own that isn't `var<private>`"));
        }
    }
    let lists = module.constants.iter().filter(|(h, _)| all.is_own(module.constants.get_span(*h)));
    let lists = lists.map(|(_, c)| all.size(c.ty)).fold(0, u64::saturating_add);
    let most = if let Stands::Beside(shaders) = stands { ROOM * shaders } else { ROOM };
    for (what, room) in [("variables", kept), ("fixed lists and constants", lists)] {
        if room > most {
            return Err(format!("its own {what} take {room} bytes, and {most} are the most"));
        }
    }
    // Those too that nobody calls: the card's driver reads them all the same.
    for (h, _) in module.functions.iter() {
        if all.is_own(module.functions.get_span(h)) {
            all.function(h)?;
        }
    }
    let mut costs = Vec::with_capacity(starts.len());
    for name in starts {
        let start = module.functions.iter().find(|(_, f)| f.name.as_deref() == Some(name.as_ref()));
        costs.push(match start {
            Some((h, _)) => all.function(h)?,
            None => Cost::default(),
        });
    }
    Ok(costs)
}

/// Only functions, constants, structs, and numbers that one function keeps for the next in a `var<private>`: nothing that speaks to the
/// card by itself. A text with marks for low graphics has to come here as the card gets it, for they look like comments.
pub fn is_plain(text: &str) -> Result<(), String> {
    // Comments end at other signs too than the plain line break, and what follows would be code that nobody sees here.
    if let Some(c) = text.chars().find(|c| c.is_control() && !matches!(c, '\n' | '\t') || matches!(c, '\u{2028}' | '\u{2029}' | '\u{200e}' | '\u{200f}')) {
        return Err(format!("it holds a hidden sign, {}", c.escape_unicode()));
    }
    let code = without_comments(text)?;
    if code.contains('@') {
        return Err("it has an `@`: a shader from outside has no entry points and no bindings of its own".into());
    }
    let mut words = code.split(|c: char| !(c.is_alphanumeric() || c == '_' || c == '<')).filter(|w| !w.is_empty());
    let is_barred = |w: &&str| w.starts_with("var<") && *w != "var<private" || ["override", "enable", "requires", "diagnostic"].contains(w);
    match words.find(is_barred) {
        Some(w) => Err(format!("it says `{w}`: a shader from outside has only functions, constants, structs and `var<private>`")),
        // With blanks between them.
        None if code.split_whitespace().collect::<Vec<_>>().join(" ").contains("var <") => Err("it says `var <`: write `var<private>`, without a blank".into()),
        None => Ok(()),
    }
}

/// WGSL lets comments in `/* */` stand in one another, and what cuts a zone's text into its parts doesn't. So two readers would tell the end
/// of such a comment in two ways, and code could hide between them.
fn without_comments(text: &str) -> Result<String, String> {
    let (mut out, mut rest) = (String::new(), text);
    while let Some(at) = rest.find('/') {
        out.push_str(&rest[..at]);
        rest = &rest[at..];
        if rest.starts_with("//") {
            rest = &rest[rest.find('\n').unwrap_or(rest.len())..];
        } else if let Some(inside) = rest.strip_prefix("/*") {
            let (inside, after) = inside.split_once("*/").ok_or("a comment `/*` has no end")?;
            if inside.contains("/*") {
                return Err("a comment `/*` stands in another one".into());
            }
            out.push(' ');
            rest = after;
        } else {
            out.push('/');
            rest = &rest[1..];
        }
    }
    Ok(out + rest)
}

struct Counter<'a> {
    module: &'a Module,
    code: &'a str,
    /// Where the text from outside lies in `code`.
    own: Range<usize>,
    stands: Stands,
    done: HashMap<Handle<Function>, Cost>,
    /// Being counted now.
    open: Vec<Handle<Function>>,
}

const ENDLESS: &str = "nobody can tell here when this loop ends. Let it count from one number to another, as in \
    `for (var i = 0; i < 9; i++)`, and don't change `i` inside. A number that is worked out needs a most, as in `i < min(n, 9)`";
const ASKS: &str = "a zone's shader can't ask the pixels beside it, for Chrome refuses `dpdx`, `dpdy` and `fwidth` there. \
    `p.ddx_uv` and `p.ddy_uv` say how far the picture goes on";
const THROWS: &str = "a zone's shader can't `discard`. Give the surface an alpha of 0, in a material that is cut out";

impl Counter<'_> {
    /// Bytes.
    fn size(&self, ty: Handle<naga::Type>) -> u64 {
        self.module.types[ty].inner.try_size(self.module.to_ctx()).map_or(u64::MAX, u64::from)
    }

    fn is_own(&self, at: Span) -> bool {
        at.to_range().is_some_and(|r| self.own.contains(&r.start))
    }

    fn at(&self, at: Span, why: &str) -> String {
        let begins = at.to_range().map_or(self.own.start, |r| r.start).max(self.own.start);
        format!("line {}: {why}", self.code[self.own.start..begins].matches('\n').count() + 1)
    }

    fn function(&mut self, h: Handle<Function>) -> Result<Cost, String> {
        if let Some(cost) = self.done.get(&h) {
            return Ok(*cost);
        }
        let (f, span) = (&self.module.functions[h], self.module.functions.get_span(h));
        if self.open.contains(&h) {
            return Err(self.at(span, "a function calls itself, and nobody can tell here how often"));
        }
        let is_own = self.is_own(span);
        if is_own {
            self.keeps_to_itself(f, span)?;
        }
        self.open.push(h);
        let cost = self.block(f, &f.body, is_own)?;
        self.open.pop();
        self.done.insert(h, cost);
        Ok(cost)
    }

    /// It takes what it needs through the engine's helpers, and no more memory than a few numbers.
    fn keeps_to_itself(&self, f: &Function, span: Span) -> Result<(), String> {
        let is_ours = |g: Handle<naga::GlobalVariable>| !self.is_own(self.module.global_variables.get_span(g));
        if let Some((h, _)) = f.expressions.iter().find(|(_, e)| matches!(e, E::GlobalVariable(g) if is_ours(*g))) {
            let at = f.expressions.get_span(h);
            return Err(self.at(at, "it reaches into the engine's own memory. Use the helpers, such as `ws_tex`"));
        }
        let asks = |e: &E| matches!(e, E::Derivative { .. } | E::ImageSample { .. });
        if matches!(self.stands, Stands::Beside(_))
            && let Some((h, _)) = f.expressions.iter().find(|(_, e)| asks(e))
        {
            return Err(self.at(f.expressions.get_span(h), ASKS));
        }
        let zeros = f.expressions.iter().map(|(_, e)| if let E::ZeroValue(ty) = e { self.size(*ty) } else { 0 });
        let room: u64 = f.local_variables.iter().map(|(_, v)| self.size(v.ty)).chain(zeros).fold(0, u64::saturating_add);
        if room > ROOM {
            return Err(self.at(span, &format!("the variables of this function take {room} bytes, and {ROOM} are the most")));
        }
        Ok(())
    }

    fn block(&mut self, f: &Function, block: &Block, is_own: bool) -> Result<Cost, String> {
        let mut cost = Cost::default();
        for (i, (statement, span)) in block.span_iter().enumerate() {
            match statement {
                S::Emit(range) => range.clone().for_each(|h| cost += of_one(&f.expressions[h])),
                S::Block(b) => cost += self.block(f, b, is_own)?,
                S::If { accept, reject, .. } => {
                    cost += self.block(f, accept, is_own)?;
                    cost += self.block(f, reject, is_own)?;
                }
                S::Switch { cases, .. } => {
                    for case in cases {
                        cost += self.block(f, &case.body, is_own)?;
                    }
                }
                S::Loop { body, continuing, break_if } => {
                    let rounds = rounds(self.module, f, &block[..i], body, continuing).filter(|_| break_if.is_none());
                    let rounds = match rounds.map(|r| r.most) {
                        // Ours may end by themselves: a look into a picture goes on to a coarser one until it finds one that is here,
                        // which is nearly always the first. They are the same for every shader, so what counts is how often they are called.
                        None if !is_own => 1,
                        None => return Err(self.at(*span, ENDLESS)),
                        Some(n) if is_own && n > ROUNDS => {
                            return Err(self.at(*span, &format!("this loop goes round {n} times, and {ROUNDS} are the most")));
                        }
                        Some(n) => n,
                    };
                    let mut once = self.block(f, body, is_own)?;
                    once += self.block(f, continuing, is_own)?;
                    cost += once.times(rounds);
                }
                S::Call { function, .. } => {
                    cost += self.function(*function)?;
                    cost += Cost { steps: 1, reads: 0 };
                }
                S::Kill if is_own && matches!(self.stands, Stands::Beside(_)) => return Err(self.at(*span, THROWS)),
                _ => {}
            }
        }
        Ok(cost)
    }
}

fn of_one(e: &E) -> Cost {
    match e {
        E::Unary { .. } | E::Binary { .. } | E::Select { .. } | E::Derivative { .. } | E::Relational { .. } | E::Math { .. } | E::As { .. } => Cost { steps: 1, reads: 0 },
        E::ImageSample { .. } | E::ImageLoad { .. } => Cost { steps: 1, reads: 1 },
        _ => Cost::default(),
    }
}

/// Whether this loop, a statement of `block`, counts between two numbers of the text, and so goes round as often for each pixel.
pub(crate) fn counts(module: &Module, f: &Function, block: &Block, which: &S) -> bool {
    let at = block.iter().position(|s| std::ptr::eq(s, which));
    let S::Loop { body, continuing, break_if: None } = which else { return false };
    at.is_some_and(|at| rounds(module, f, &block[..at], body, continuing).is_some_and(|r| r.always))
}

struct Rounds {
    most: u64,
    /// It goes round so often for everybody, unless something in it breaks off.
    always: bool,
}

/// How often a loop goes round at most, if it says so itself: it counts one variable from a number to another in equal steps, and
/// nothing else writes to that. `before` is what stands before it in the same block.
fn rounds(module: &Module, f: &Function, before: &[S], body: &Block, continuing: &Block) -> Option<Rounds> {
    let exact = |h: Handle<E>| exact(module, f, h);
    // `if (i < 9) {} else { break; }`, and nothing before it.
    let asks = body.iter().find(|s| !matches!(s, S::Emit(_)))?;
    let S::If { condition, accept, reject } = asks else { return None };
    if !accept.is_empty() || !matches!(reject[..], [S::Break]) || !is_new(body, *condition) {
        return None;
    }
    let E::Binary { op, left, right } = f.expressions[*condition] else { return None };
    let counter = loaded(f, left).filter(|_| is_new(body, left))?;
    let (end, always) = end(module, f, right)?;

    // `i = i + 1`, once.
    let mut steps = continuing.iter().filter(|s| !matches!(s, S::Emit(_)));
    let (Some(S::Store { pointer, value }), None) = (steps.next(), steps.next()) else { return None };
    if local(f, *pointer) != Some(counter) || !is_new(continuing, *value) {
        return None;
    }
    let E::Binary { op: Bin::Add, left, right } = f.expressions[*value] else { return None };
    let is_counter = |h| loaded(f, h) == Some(counter) && is_new(continuing, h);
    let step = if is_counter(left) { exact(right) } else { exact(left).filter(|_| is_counter(right)) }?;
    if step <= 0 || op != Bin::Less && op != Bin::LessEqual {
        return None;
    }

    // Where it begins: what was written right before the loop, or else what it is made with.
    let start = match before.iter().rev().find(|s| !matches!(s, S::Emit(_))) {
        Some(S::Store { pointer, value }) if local(f, *pointer) == Some(counter) => (exact(*value)?, 2),
        _ => (f.local_variables[counter].init.map_or(Some(0), exact)?, 1),
    };
    if writes(f, &f.body, counter)? != start.1 {
        return None;
    }
    // All three are small, see `FAR`, so neither this nor the counter itself runs over.
    let way = end - start.0 + i64::from(op == Bin::LessEqual);
    Some(Rounds { most: u64::try_from(way).map_or(0, |way| way.div_ceil(step.unsigned_abs())), always })
}

/// How often the text writes to this variable. None if somebody else gets it and could.
fn writes(f: &Function, block: &Block, to: Handle<LocalVariable>) -> Option<usize> {
    let mut n = 0;
    for s in block.iter() {
        n += match s {
            S::Store { pointer, .. } => usize::from(local(f, *pointer) == Some(to)),
            S::Call { arguments, .. } if arguments.iter().any(|a| local(f, *a) == Some(to)) => return None,
            S::Block(b) => writes(f, b, to)?,
            S::If { accept, reject, .. } => writes(f, accept, to)? + writes(f, reject, to)?,
            S::Switch { cases, .. } => cases.iter().map(|c| writes(f, &c.body, to)).sum::<Option<usize>>()?,
            S::Loop { body, continuing, .. } => writes(f, body, to)? + writes(f, continuing, to)?,
            _ => 0,
        };
    }
    Some(n)
}

/// Is it worked out in this block itself, so anew in each round?
fn is_new(block: &Block, h: Handle<E>) -> bool {
    block.iter().any(|s| matches!(s, S::Emit(r) if r.clone().any(|e| e == h)))
}

fn local(f: &Function, h: Handle<E>) -> Option<Handle<LocalVariable>> {
    if let E::LocalVariable(v) = f.expressions[h] { Some(v) } else { None }
}

fn loaded(f: &Function, h: Handle<E>) -> Option<Handle<LocalVariable>> {
    if let E::Load { pointer } = f.expressions[h] { local(f, pointer) } else { None }
}

/// Numbers are told here in such parts of a whole one. Sums of them are exact on a card too, as far as `FAR`.
const PARTS: i64 = 256;
/// A loop may begin, go on by and end at no more. Beyond that a card may round a fraction, and a loop up to the largest whole number
/// there is begins again below zero.
const FAR: i64 = 4_096 * PARTS;

/// A number of the text, in `PARTS`.
fn exact(module: &Module, f: &Function, h: Handle<E>) -> Option<i64> {
    let fraction = |n: f64| Some(n * PARTS as f64).filter(|n| n.fract() == 0.0 && n.abs() <= FAR as f64).map(|n| n as i64);
    let number = |l: &Literal| match *l {
        Literal::I32(n) => i64::from(n).checked_mul(PARTS),
        Literal::U32(n) => i64::from(n).checked_mul(PARTS),
        Literal::AbstractInt(n) => n.checked_mul(PARTS),
        Literal::F32(n) => fraction(n.into()),
        Literal::AbstractFloat(n) => fraction(n),
        _ => None,
    };
    let is = match &f.expressions[h] {
        E::Literal(l) => number(l),
        E::Constant(c) => match &module.global_expressions[module.constants[*c].init] {
            E::Literal(l) => number(l),
            _ => None,
        },
        E::Unary { op: UnaryOperator::Negate, expr } => exact(module, f, *expr)?.checked_neg(),
        _ => None,
    };
    is.filter(|n| n.abs() <= FAR)
}

/// What a loop ends at, at most, and whether it is just that for everybody. What is worked out needs `min(n, 9)` or `clamp(n, 1, 9)`
/// around it.
fn end(module: &Module, f: &Function, h: Handle<E>) -> Option<(i64, bool)> {
    let exact = |h: Handle<E>| exact(module, f, h);
    if let Some(n) = exact(h) {
        return Some((n, true));
    }
    match f.expressions[h] {
        E::Math { fun: MathFunction::Min, arg, arg1: Some(b), .. } => exact(b).or_else(|| exact(arg)).map(|n| (n, false)),
        // With its ends the wrong way round a card may give either of them.
        E::Math { fun: MathFunction::Clamp, arg1: Some(low), arg2: Some(high), .. } => Some((exact(low)?.max(exact(high)?), false)),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const HEAD: &str = "fn helper(x: f32) -> f32 { return sin(x) * 2.0; }\n@group(0) @binding(0) var<storage> own: array<f32>;\n";

    fn cost(body: &str) -> Result<u64, String> {
        text(&format!("fn mine(x: f32) -> f32 {{\n  var s = x;\n  {body}\n  return s;\n}}\n"))
    }

    fn text(own: &str) -> Result<u64, String> {
        is_plain(own)?;
        of(&format!("{HEAD}{own}"), own, &["mine"], Stands::Beside(1)).map(|c| c[0].steps)
    }

    #[test]
    fn steps_are_counted_in_the_text() {
        assert_eq!(cost(""), Ok(0));
        assert_eq!(cost("s += x * 2.0;"), Ok(2));
        assert_eq!(cost("s = helper(s);"), Ok(3), "what the helper does, and the call");
        assert_eq!(cost("if (x > 1.0) { s *= 2.0; } else { s = sin(s) + 1.0; }"), Ok(4), "both ways");
    }

    /// 1 in the body, 1 to go on and 1 to ask.
    #[test]
    fn a_loop_counts_with_every_round() {
        assert_eq!(cost("for (var i = 0; i < 9; i++) { s *= 1.5; }"), Ok(27));
        assert_eq!(cost("for (var i = -1; i <= 1; i++) { s *= 1.5; }"), Ok(9));
        assert_eq!(cost("for (var i = 1u; i < 8u; i += 3u) { s *= 1.5; }"), Ok(9));
        assert_eq!(cost("for (var i = 0; i < 4; i++) { for (var j = 0; j < 3; j++) { s *= 1.5; } }"), Ok(4 * (9 + 2)));
        assert_eq!(cost("for (var i = 0; i < 4; i++) { if (s > 2.0) { break; } s *= 1.5; if (s > 1.0) { continue; } }"), Ok(20));
        assert_eq!(text("const N = 5;\nfn mine(x: f32) -> f32 { var s = x; for (var i = 0; i < N; i++) { s *= 1.5; } return s; }"), Ok(15));
        assert_eq!(cost("for (var i = 5; i < 2; i++) { s *= 1.5; }"), Ok(0));
        assert_eq!(cost("for (var i = 0; i < 96; i++) { s *= 1.5; }"), Ok(288));
        assert_eq!(cost("for (var i = 0.0; i < 9.0; i += 1.0) { s *= 1.5; }"), Ok(27));
        assert_eq!(cost("for (var i = 0.5; i < 4.0; i += 1.0) { s *= 1.5; }"), Ok(12));
        assert_eq!(cost("for (var i = 0.0; i <= 1.0; i += 0.25) { s *= 1.5; }"), Ok(15));
    }

    /// What is worked out costs one step, and so does `min` or `clamp`.
    #[test]
    fn a_loop_may_end_sooner_than_its_most() {
        assert_eq!(cost("let n = clamp(ceil(x), 1.0, 4.0); for (var i = 0.5; i < n; i += 1.0) { s *= 1.5; }"), Ok(2 + 12));
        assert_eq!(cost("let n = clamp(ceil(x), 4.0, 1.0); for (var i = 0.5; i < n; i += 1.0) { s *= 1.5; }"), Ok(2 + 12));
        assert_eq!(cost("let n = min(ceil(x), 4.0); for (var i = 0.0; i < n; i += 1.0) { s *= 1.5; }"), Ok(2 + 12));
        assert_eq!(cost("let n = min(5, i32(x)); for (var i = 0; i < n; i++) { s *= 1.5; }"), Ok(2 + 15));
    }

    #[test]
    fn a_loop_without_a_sure_end_is_refused() {
        for body in [
            "while (s < 2.0) { s *= 1.5; }",
            "loop { s *= 1.5; if (s > 9.0) { break; } }",
            "loop { s *= 1.5; continuing { break if s > 9.0; } }",
            "for (;;) { s *= 1.5; }",
            "for (var i = 0; i < i32(x); i++) { s *= 1.5; }",
            "for (var i = i32(x); i < 9; i++) { s *= 1.5; }",
            "for (var i = 0; i < 9; i++) { i = 0; }",
            "for (var i = 0; i < 9; i++) { i--; }",
            "for (var i = 0; i < 9; i++) { let p = &i; *p = 0; }",
            "for (var i = 0; i < 9; i++) { if (s > 1.0) { i -= 1; } }",
            "for (var i = 0; i < 9; i += 0) { s *= 1.5; }",
            "for (var i = 0; i < 9; i--) { s *= 1.5; }",
            "for (var i = 0; i < 9; ) { s *= 1.5; }",
            "for (var i = 0; i != 9; i += 2) { s *= 1.5; }",
            "for (var i = 0.0; i < x; i += 1.0) { s *= 1.5; }",
            "for (var i = 0.0; i < max(x, 9.0); i += 1.0) { s *= 1.5; }",
            "for (var i = 0.0; i < clamp(x, 0.0, x); i += 1.0) { s *= 1.5; }",
            "for (var i = 0.0; i < 1.0; i += 0.1) { s *= 1.5; }",
            "for (var i = 0.0; i < 9.0; i += 1e-9) { s *= 1.5; }",
            // From here on a card can't add 1, or begins again below zero.
            "for (var i = 16777216.0; i < 16777220.0; i += 1.0) { s *= 1.5; }",
            "for (var i = 2147483640; i <= 2147483647; i++) { s *= 1.5; }",
            "for (var i = 4294967290u; i < 4294967295u; i += 3u) { s *= 1.5; }",
            "var i = 0; let goes = i < 9; for (; goes; i++) { s *= 1.5; }",
            "var i = 0; let was = i; for (; was < 9; i++) { s *= 1.5; }",
            "var i = 0; let was = i; for (; i < 9; i = was + 1) { s *= 1.5; }",
            "var n = 9; for (var i = 0; i < n; i++) { n++; }",
        ] {
            let said = cost(body).expect_err(body);
            assert!(said.starts_with("line 3: ") && said.contains("when this loop ends"), "{body}: {said}");
        }
        let reset = "fn back(p: ptr<function, i32>) { *p = 0; }\nfn mine(x: f32) -> f32 { for (var i = 0; i < 9; i++) { back(&i); } return x; }";
        assert!(text(reset).unwrap_err().contains("when this loop ends"));
        let unused = "fn mine(x: f32) -> f32 { return x; }\nfn other(x: f32) -> f32 { loop { } return x; }";
        assert!(text(unused).unwrap_err().starts_with("line 2: "));
        assert_eq!(cost("for (var i = 0; i < 97; i++) { s *= 1.5; }"), Err("line 3: this loop goes round 97 times, and 96 are the most".into()));
        assert!(cost("for (var i = 0.0; i < 4000.0; i += 0.25) { s *= 1.5; }").unwrap_err().contains("16000 times"));
    }

    #[test]
    fn a_text_may_keep_numbers_and_little_of_them() {
        let own = |size: u32| format!("var<private> kept: array<f32, {size}>;\nfn mine(x: f32) -> f32 {{ kept[0] = x; return kept[0] * 2.0; }}\n");
        assert_eq!(text(&own(4)), Ok(1));
        assert!(text(&own(5000)).unwrap_err().contains("its own variables take 20000 bytes"));
        let list = "const kept = array<f32, 5000>();\nfn mine(x: f32) -> f32 { return kept[u32(x)]; }\n";
        assert!(text(list).unwrap_err().contains("its own fixed lists and constants take 20000 bytes"));
        for odd in ["var<workgroup> a: f32;", "var<storage> a: f32;", "var <private> a: f32;", "@group(0) var<private> a: f32;"] {
            assert!(is_plain(odd).is_err(), "{odd}");
        }
    }

    /// The text of a zone's shader `mill`, whole.
    fn mill(body: &str, more: &str) -> String {
        format!(
            "fn surface_mill(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {{\n  var s = p.dist;\n  {body}\n  \
             return Surface(vec3f(s), 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 1.0);\n}}\n{more}"
        )
    }

    #[test]
    fn what_low_graphics_do_instead_counts_too() {
        let of = |body: &str| of_zone("mill", &mill(body, "")).map(|c| c.pixel.steps);
        let plain = of("").unwrap();
        assert_eq!(of("/*ws_high*/s *= 2.0;/*ws_low s = sin(s) * 2.0 + 1.0;*/"), Ok(plain + 3));
        assert_eq!(of("/*ws_high*/s = sin(s) * 2.0;/*ws_low */"), Ok(plain + 2));
        let said = of("/*ws_high*/s *= 2.0;/*ws_low loop { s *= 2.0; if (s > 9.0) { break; } }*/").unwrap_err();
        assert!(said.starts_with("in low graphics, line 3: nobody can tell"), "{said}");
        assert!(of("/*ws_high*/s *= 2.0;/*ws_low s = f32(ws_pages[0]);*/").unwrap_err().contains("the engine's own memory"));
        assert!(of("/*ws_high*/s *= 2.0;").unwrap_err().contains("other half"));
        assert!(of("/*ws_high*/s *= 2.0;/*ws_low s = 1.0; /* so*/").unwrap_err().contains("no end"));
    }

    #[test]
    fn a_haze_is_counted_by_itself() {
        let haze = |body: &str| format!("fn haze_mill(light: vec3f, p: PixelIn, m: MaterialRow, z: ZoneRow) -> vec3f {{ {body} }}\n");
        let costs = of_zone("mill", &mill("", &haze("return light * 2.0;"))).unwrap();
        assert_eq!((costs.haze.steps, costs.pixel), (1, of_zone("mill", &mill("", "")).unwrap().pixel));
        let dear = haze("var x = light; for (var i = 0; i < 32; i++) { for (var j = 0; j < 32; j++) { x *= 0.5; } } return x;");
        assert!(may_cost("mill", &mill("", &dear)).unwrap_err().contains("for its haze in a pixel, and 1000 and 16 are the most"));
    }

    #[test]
    fn a_shader_that_is_too_dear_is_refused() {
        assert_eq!(may_cost("mill", &mill("s *= 2.0;", "")), Ok(()));
        let rounds = |n: u32| format!("for (var i = 0; i < 32; i++) {{ for (var j = 0; j < {n}; j++) {{ s = sin(s) * 1.5 + 0.1; }} }}");
        assert_eq!(may_cost("mill", &mill(&rounds(16), "")), Ok(()));
        assert!(may_cost("mill", &mill(&rounds(32).repeat(4), "")).unwrap_err().contains("for a pixel, and 16000 and 600 are the most"));
        let moves = format!("fn move_mill(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {{ var s = v.time; {} return vec3f(s); }}\n", rounds(16));
        assert!(may_cost("mill", &mill("", &moves)).unwrap_err().contains("for a corner, and 1200 and 32 are the most"));
        assert!(may_cost("mill", &mill("", &format!("//{}\n", "a".repeat(MOST.text)))).unwrap_err().contains("bytes, and 65536 are the most"));
    }

    #[test]
    fn several_shaders_of_one_text_are_told_apart() {
        let two = format!("{}{}", mill("", ""), mill("s *= 2.0;", "").replace("surface_mill", "surface_barn"));
        let [high, low] = of_graphics(&["mill", "barn"], &two).unwrap();
        assert_eq!((high.len(), high[0].pixel.steps + 1), (2, high[1].pixel.steps));
        assert_eq!(high, low);
    }

    #[test]
    fn a_zones_shader_asks_nobody_beside_it_and_throws_nothing_away() {
        for body in ["s = dpdx(s);", "s += dpdy(s);", "s = fwidth(s);"] {
            let said = cost(body).unwrap_err();
            assert!(said.starts_with("line 3: ") && said.contains("can't ask the pixels beside it"), "{body}: {said}");
        }
        assert!(cost("if (s > 1.0) { discard; }").unwrap_err().contains("can't `discard`"));
        let own = "fn mine(x: f32) -> f32 { return dpdx(x); }\n";
        assert_eq!(of(&format!("{HEAD}{own}"), own, &["mine"], Stands::Alone).map(|c| c[0].steps), Ok(1), "bodies may");
    }

    #[test]
    fn the_engines_own_loops_count_once() {
        let head = "fn helper(x: f32) -> f32 { var s = x; loop { s *= 1.5; if (s > 9.0) { break; } } return s; }\n";
        let own = "fn mine(x: f32) -> f32 { return helper(x); }\n";
        assert_eq!(of(&format!("{head}{own}"), own, &["mine"], Stands::Beside(1)).map(|c| c[0].steps), Ok(3));
    }

    #[test]
    fn nothing_calls_itself_or_reaches_out() {
        assert!(text("fn mine(x: f32) -> f32 { return mine(x); }").is_err());
        assert!(text("fn mine(x: f32) -> f32 { return b(x); }\nfn b(x: f32) -> f32 { return mine(x); }").is_err());
        assert!(cost("s = own[0];").unwrap_err().contains("the engine's own memory"));
        assert!(cost("var a: array<f32, 100000>; s = a[0];").unwrap_err().contains("400"));
        assert!(cost("s = nobody(s);").unwrap_err().contains("line 3: it isn't right WGSL"));
        for odd in ["@fragment fn f() {}", "var/* */<private> a: f32;", "override a: f32 = 1.0;", "enable f16;", "// \r override a: f32 = 1.0;"] {
            assert!(is_plain(odd).is_err(), "{odd}");
        }
        assert!(is_plain("/* /* */ */ fn f() {}").unwrap_err().contains("in another one"));
        assert!(is_plain("fn f() {} /* so").unwrap_err().contains("no end"));
        for fine in ["// @fragment, override", "/* @ */ fn f() {}", "// /* \nfn f() {}", "fn f(var_: f32) -> bool { return var_ / 2.0 < 1.0; }", "var<private> a: f32;"] {
            assert_eq!(is_plain(fine), Ok(()), "{fine}");
        }
    }
}
