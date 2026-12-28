//! What a zone's shader is made of: its functions, structs, constants and variables, as text.

use std::collections::BTreeSet;

/// WGSL cut into what stands at its top level, without comments.
pub fn top_level(code: &str) -> Vec<String> {
    let (mut out, mut now, mut deep, mut rest) = (Vec::new(), String::new(), 0, code);
    while let Some(c) = rest.chars().next() {
        if rest.starts_with("//") {
            rest = rest.find('\n').map_or("", |k| &rest[k..]);
            continue;
        }
        if rest.starts_with("/*") {
            rest = rest.find("*/").map_or("", |k| &rest[k + 2..]);
            now.push(' ');
            continue;
        }
        now.push(c);
        rest = &rest[c.len_utf8()..];
        deep += matches!(c, '{' | '(') as i32 - matches!(c, '}' | ')') as i32;
        if deep == 0 && matches!(c, '}' | ';') {
            out.push(now.trim().to_string());
            now.clear();
        }
    }
    out.push(now.trim().to_string());
    out.retain(|t| !t.is_empty() && t != ";");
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
    // (`var<private> name`)
    if what == Some("var") && matches!(name, "private" | "workgroup") { all.next().unwrap_or("") } else { name }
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
