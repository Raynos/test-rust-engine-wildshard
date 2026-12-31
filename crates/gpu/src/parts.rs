//! What a shader is made of: its functions, structs, constants and variables, as text.
//!
//! With `Setup::parts` every shader gets only what it uses, `only`. Safari gives all functions, variables and numbers of a text new
//! names, counted from its top, before the system sees it. So one more function near the top is a new name for all that comes after
//! it, and an iPhone, which keeps what it has made by its text, makes every shader anew: 36 s at the first start after a release.
//! Cut to its parts, a change reaches those shaders that use what was changed, and no others.

use std::collections::{BTreeSet, HashMap};

/// WGSL cut into what stands at its top level, without comments.
pub fn top_level(code: &str) -> Vec<String> {
    cut(&bare(code)).into_iter().map(str::to_string).collect()
}

/// How long the comment is that a text begins with. In WGSL one may lie inside another, and one that never ends takes all.
fn comment(text: &str) -> usize {
    let (b, mut deep, mut i) = (text.as_bytes(), 0, 0);
    while i + 1 < b.len() {
        match [b[i], b[i + 1]] {
            [b'/', b'*'] => deep += 1,
            [b'*', b'/'] => deep -= 1,
            _ => {
                i += 1;
                continue;
            }
        }
        i += 2;
        if deep == 0 {
            return i;
        }
    }
    text.len()
}

/// Without comments.
fn bare(code: &str) -> String {
    let (mut out, mut rest) = (String::with_capacity(code.len()), code);
    while let Some(at) = rest.find('/') {
        let (before, from) = rest.split_at(at);
        out.push_str(before);
        rest = if from.starts_with("//") {
            from.find('\n').map_or("", |k| &from[k..])
        } else if from.starts_with("/*") {
            out.push(' ');
            &from[comment(from)..]
        } else {
            out.push('/');
            &from[1..]
        };
    }
    out + rest
}

/// What stands at the top level of a text without comments.
fn cut(code: &str) -> Vec<&str> {
    let (mut out, mut deep, mut start) = (Vec::new(), 0, 0);
    for (i, c) in code.bytes().enumerate() {
        match c {
            b'{' | b'(' => deep += 1,
            b'}' | b')' => deep -= 1,
            b';' => {}
            _ => continue,
        }
        if deep == 0 && matches!(c, b'}' | b';') {
            out.push(code[start..=i].trim());
            start = i + 1;
        }
    }
    out.push(code[start..].trim());
    out.retain(|t| !t.is_empty() && *t != ";");
    out
}

/// Runs of letters, digits and _, but no part of a number.
pub fn words(text: &str) -> impl Iterator<Item = &str> {
    text.split(|c: char| !c.is_ascii_alphanumeric() && c != '_').filter(|w| w.starts_with(|c: char| !c.is_ascii_digit()))
}

/// The name that a piece of the top level gives.
pub fn declared(text: &str) -> &str {
    let mut all = words(text).skip_while(|w| !matches!(*w, "fn" | "struct" | "const" | "var" | "alias" | "override"));
    let what = all.next();
    let name = all.next().unwrap_or("");
    // (`var<private> name`, `var<storage, read> name`)
    if what == Some("var") && matches!(name, "private" | "workgroup" | "uniform" | "storage" | "function") {
        all.find(|w| !matches!(*w, "read" | "write" | "read_write")).unwrap_or("")
    } else {
        name
    }
}

/// Steps as `wgsl()` in packages/sdk/src/shader.ts counts them.
pub fn steps(text: &str) -> u32 {
    let b = text.as_bytes();
    let word = |c: u8| c.is_ascii_alphanumeric() || c == b'_';
    let (mut n, mut i) = (0, 0);
    while i < b.len() {
        let next = b.get(i + 1).copied().unwrap_or(0);
        match b[i] {
            b'-' | b'+' | b'*' | b'/' | b'%' => n += !matches!(next, b'=' | b'>') as u32,
            b'<' | b'>' => {
                n += 1;
                i += (next == b'=') as usize;
            }
            b'&' | b'|' if next == b[i] => {
                n += 1;
                i += 1;
            }
            c if word(c) => {
                let end = i + b[i..].iter().take_while(|c| word(**c)).count();
                let open = b[end..].iter().find(|c| !c.is_ascii_whitespace());
                n += (c.is_ascii_lowercase() && open == Some(&b'(')) as u32;
                i = end - 1;
            }
            _ => {}
        }
        i += 1;
    }
    n
}

/// What functions called `roots` need of a text, themselves too, in its order.
pub fn needed(code: &str, roots: &[String]) -> Vec<String> {
    let texts = top_level(code);
    let (mut seen, mut left) = (BTreeSet::new(), Vec::new());
    left.extend((0..texts.len()).filter(|&k| roots.iter().any(|r| r == declared(&texts[k]))));
    while let Some(k) = left.pop() {
        if seen.insert(k) {
            let asks: BTreeSet<&str> = words(&texts[k]).collect();
            left.extend((0..texts.len()).filter(|&i| i != k && asks.contains(declared(&texts[i]))));
        }
    }
    seen.into_iter().map(|k| texts[k].clone()).collect()
}

/// Is this function one that a pipeline starts with?
fn is_entry(text: &str) -> bool {
    ["@vertex", "@fragment", "@compute"].iter().any(|stage| text.contains(stage))
}

/// The same shader with nothing in it that its entry points don't use, or that those named `entries` don't. The order stays, and
/// comments go.
pub fn only(code: &str, entries: Option<&[&str]>) -> String {
    let [one] = only_each(code, [entries]);
    one
}

/// `only` for several, with the text read once: a zone's shader is asked for between two pictures.
pub fn only_each<const N: usize>(code: &str, each: [Option<&[&str]>; N]) -> [String; N] {
    let code = bare(code);
    let texts = cut(&code);
    let names: Vec<&str> = texts.iter().map(|t| declared(t)).collect();
    let of: HashMap<&str, usize> = names.iter().enumerate().filter(|n| !n.1.is_empty()).map(|(i, n)| (*n, i)).collect();
    // What has no name says something about the whole text, such as `enable f16;`. And a pipeline that gives a number to an
    // `override` fails if the text has none of that name.
    let always = |i: usize| names[i].is_empty() || texts[i].starts_with("override") || texts[i].starts_with("@id");
    let mut uses: Vec<Option<Vec<usize>>> = vec![None; texts.len()];
    each.map(|entries| {
        let is_root = |&i: &usize| always(i) || is_entry(texts[i]) && entries.is_none_or(|e| e.contains(&names[i]));
        let mut left: Vec<usize> = (0..texts.len()).filter(is_root).collect();
        let mut stays = vec![false; texts.len()];
        while let Some(i) = left.pop() {
            if !std::mem::replace(&mut stays[i], true) {
                let uses = uses[i].get_or_insert_with(|| words(texts[i]).filter_map(|w| of.get(w).copied()).collect());
                left.extend(uses.iter().filter(|&&k| !stays[k]));
            }
        }
        let mut out = String::with_capacity(code.len());
        for (text, _) in texts.iter().zip(stays).filter(|t| t.1) {
            out.push_str(text);
            out.push('\n');
        }
        out
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_text_keeps_what_its_entry_points_use() {
        let code = "enable f16;
override MOST: f32;
struct Row { at: vec4f }  // a comment
struct Nobody { at: vec4f }
@group(0) @binding(0) var<storage, read> rows: array<Row>;
@group(0) @binding(1) var<storage, read_write> out: array<f32>;
@group(0) @binding(2) var picture: texture_2d<f32>;
var<private> here: f32 = SIZE;
const SIZE = 4.0;
const OTHER = 5.0;
fn low(i: u32) -> f32 { return rows[i].at.x + here; }
fn high(i: u32) -> f32 { return low(i) * OTHER; }
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(high(i)); }
@fragment fn fs() -> @location(0) vec4f { return textureLoad(picture, vec2i(0), 0); }";
        let names = |code: &str| top_level(code).iter().map(|t| declared(t).to_string()).collect::<Vec<_>>();
        assert_eq!(names(code), ["", "MOST", "Row", "Nobody", "rows", "out", "picture", "here", "SIZE", "OTHER", "low", "high", "vs", "fs"]);
        assert_eq!(names(&only(code, None)), ["", "MOST", "Row", "rows", "picture", "here", "SIZE", "OTHER", "low", "high", "vs", "fs"]);
        assert_eq!(names(&only(code, Some(&["fs"]))), ["", "MOST", "picture", "fs"]);
        assert!(!only(code, None).contains("comment"));
        assert_eq!(only_each(code, [None, Some(&["fs"])]), [only(code, None), only(code, Some(&["fs"]))]);
        assert_eq!(top_level("const A = 6 / 2; /* (one */ const B = 1 /* two */ + 2; // }\n;const C = 3;"), ["const A = 6 / 2;", "const B = 1   + 2;", "const C = 3;"]);
        assert_eq!(top_level("const A = 1; /* const B = /* 2 */ 3; */ const C = 4; /* open"), ["const A = 1;", "const C = 4;"]);
    }
}
