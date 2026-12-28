//! Two features can't take the same number of the frame's record. Some are filled by `View::row`, others later by the
//! renderer, which would write over them without any error. So what the renderer fills has to be 0 in `View::row`, and
//! only one line of the renderer may fill it.

const ROWS: &str = include_str!("../src/rows.rs");
const RENDERER: &str = include_str!("../src/renderer.rs");
/// The mist's own: `View::row` says that there is some, and the renderer whether it can be drawn yet.
const SHARED: &str = "mist_from[2]";

/// The four numbers that `View::row` puts into a field, as they stand in the code.
fn filled<'a>(rows: &'a str, field: &str) -> Vec<&'a str> {
    let from = rows.find("\n        let mut row = FrameRow {\n").expect("no `View::row`");
    let start = format!("\n            {field}: ");
    let at = from
        + rows[from..]
            .find(&start)
            .unwrap_or_else(|| panic!("no {field}"))
        + start.len();
    // Up to the next line that is no further in: that is the next field.
    let next = |i: &usize| rows[*i + 13..].starts_with(|c: char| c.is_ascii_lowercase());
    let mut ends = rows[at..]
        .match_indices("\n            ")
        .map(|(i, _)| at + i);
    let text = &rows[at..ends.find(next).unwrap_or(rows.len())];
    if let Some((_, w)) = text.rsplit_once(".extend(") {
        return vec![
            "?",
            "?",
            "?",
            w.split(").into()")
                .next()
                .unwrap()
                .split(")\n")
                .next()
                .unwrap(),
        ];
    }
    // The last list in it, with whatever lists stand inside that one.
    let (mut depth, mut cuts, mut last) = (0, vec![], vec![]);
    for (i, c) in text.char_indices() {
        match c {
            '[' if depth == 0 => (depth, cuts) = (1, vec![i]),
            '[' | '(' if depth > 0 => depth += 1,
            ']' if depth == 1 => {
                cuts.push(i);
                last = cuts
                    .windows(2)
                    .map(|w| text[w[0] + 1..w[1]].trim())
                    .collect();
                depth = 0;
            }
            ']' | ')' if depth > 0 => depth -= 1,
            ',' if depth == 1 => cuts.push(i),
            _ => {}
        }
    }
    match last[..] {
        [all] => vec![all.split(';').next().unwrap(); 4],
        _ => last,
    }
}

/// What is taken twice.
fn twice(rows: &str, renderer: &str) -> Vec<String> {
    let mut seen = vec![];
    let mut wrong = vec![];
    for line in renderer
        .lines()
        .filter_map(|l| l.trim().strip_prefix("row."))
    {
        let Some((place, value)) = line.split_once(" = ") else {
            continue;
        };
        // To switch something off is no use of its own.
        let Some((field, n)) = place.strip_suffix(']').and_then(|p| p.split_once('[')) else {
            continue;
        };
        if value == "0.0;" || place == SHARED {
            continue;
        }
        let has = filled(rows, field)[n.parse::<usize>().unwrap()];
        if !["0", "0.0"].contains(&has) || seen.contains(&place) {
            wrong.push(format!("{place}: {has}, and the renderer's {value}"));
        }
        seen.push(place);
    }
    assert!(
        seen.len() > 1,
        "the renderer's lines look different now: this test finds none"
    );
    wrong
}

#[test]
fn no_number_of_the_frame_is_taken_twice() {
    assert_eq!(twice(ROWS, RENDERER), [""; 0]);
}

/// So it was on 25 December 2026, when two branches came together: the shadow picture and the wall under Sky Reach.
#[test]
fn a_number_taken_twice_is_found() {
    let rows = ROWS.replace("self.sky_look, 0.0]", "self.sky_look, self.open_below()]");
    assert!(rows != ROWS, "that line looks different now");
    assert_eq!(twice(&rows, RENDERER).len(), 1);
    let renderer = format!("{RENDERER}\n        row.soft[3] = other;");
    assert_eq!(twice(ROWS, &renderer).len(), 1);
}
