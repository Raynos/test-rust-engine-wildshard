//! What somebody of a zone says, in a box that looks as the zone wants it: what `web/talk.js` does for the page, from the
//! same two words of the engine and with the same look.

use std::sync::Arc;
use std::time::{Duration, Instant};

use egui::{Align2, Color32, Galley, Painter, Rect, Shape, Stroke, StrokeKind, pos2, vec2};

use crate::look::{self, Face, Type};

/// Milliseconds after a letter, a comma and a full stop.
type Speed = [f32; 3];

/// A zone's own look. What it doesn't say is as here.
#[derive(Clone, Debug, PartialEq)]
struct Look {
    has_serifs: bool,
    /// Points at the most, and as a part of the window's width.
    wide: [f32; 2],
    foot: f32,
    /// Above and below the words, and beside them.
    pad: [f32; 3],
    round: f32,
    edge: (f32, bool, Color32),
    side: (f32, Color32),
    cloth: [Color32; 2],
    plate: Color32,
    plate_edge: Color32,
    shade: f32,
    name: (f32, Color32),
    role: (f32, Color32),
    /// Points at the least, hundredths of the window's width, points at the most.
    text: ([f32; 3], Color32),
    more: Color32,
    key: [Color32; 3],
    speed: Speed,
    words: [String; 2],
}
impl Default for Look {
    fn default() -> Self {
        let white = |alpha| look::glass(255, 255, 255, alpha);
        Self {
            has_serifs: false,
            wide: [720.0, 0.9],
            foot: 0.05,
            pad: [18.0, 22.0, 14.0],
            round: 8.0,
            edge: (1.0, false, white(0.33)),
            side: (1.0, white(0.2)),
            cloth: [look::glass(16, 22, 30, 0.94), look::glass(10, 14, 20, 0.96)],
            plate: look::glass(16, 22, 30, 1.0),
            plate_edge: white(0.33),
            shade: 0.4,
            name: (17.0, Color32::WHITE),
            role: (14.0, look::glass(200, 210, 218, 1.0)),
            text: ([18.0, 1.6, 24.0], Color32::WHITE),
            more: Color32::WHITE,
            key: [look::glass(34, 42, 51, 1.0), white(0.4), Color32::WHITE],
            speed: [0.0; 3],
            words: ["Continue".into(), "Finish".into()],
        }
    }
}

/// `#rrggbb`, or `#rrggbbaa`.
fn colour(text: &str) -> Option<Color32> {
    let hex = text
        .strip_prefix('#')
        .filter(|h| h.is_ascii() && matches!(h.len(), 6 | 8))?;
    let part = |i: usize| {
        hex.get(i..i + 2)
            .map_or(Some(255), |p| u8::from_str_radix(p, 16).ok())
    };
    let [r, g, b, a] = [part(0)?, part(2)?, part(4)?, part(6)?];
    Some(look::glass(r, g, b, f32::from(a) / 255.0))
}

impl Look {
    /// A name and a value in each line. What nobody here knows is left alone.
    fn read(text: &str) -> Self {
        let mut l = Self::default();
        for (name, value) in text.lines().filter_map(|line| line.split_once('\t')) {
            let words: Vec<&str> = value.split(' ').collect();
            let number = |i: usize| words.get(i).and_then(|w| w.parse::<f32>().ok());
            let tint = |i: usize| words.get(i).copied().and_then(colour);
            let mut put = || {
                match name {
                    "font" => l.has_serifs = value.ends_with("serif") && !value.contains("sans"),
                    "wide" => l.wide = [number(0)?, number(1)?],
                    "foot" => l.foot = number(0)?,
                    "pad" => l.pad = [number(0)?, number(1)?, number(2)?],
                    "round" => l.round = number(0)?,
                    "edge" => l.edge = (number(0)?, words.get(1) == Some(&"double"), tint(2)?),
                    "side" => l.side = (number(0)?, tint(2)?),
                    "box" => l.cloth = [tint(0)?, tint(words.len() - 1)?],
                    "plate" => l.plate = tint(0)?,
                    "plate_edge" => l.plate_edge = tint(0)?,
                    "shade" => l.shade = number(0)?,
                    "name" => l.name = (number(0)?, tint(1)?),
                    "role" => l.role = (number(0)?, tint(1)?),
                    "text" => l.text = ([number(0)?, number(1)?, number(2)?], tint(3)?),
                    "more" => l.more = tint(0)?,
                    "key" => l.key = [tint(0)?, tint(1)?, tint(2)?],
                    "types" => l.speed = [number(0)?, number(1)?, number(2)?],
                    "continue" => l.words[0] = value.into(),
                    "finish" => l.words[1] = value.into(),
                    _ => {}
                }
                Some(())
            };
            let _ = put();
        }
        l
    }
}

/// How many letters are there after so many milliseconds.
fn letters(text: &str, [letter, comma, stop]: Speed, mut ms: f32) -> usize {
    let all = text.chars().count();
    if letter <= 0.0 {
        return all;
    }
    let mut last = ' ';
    for (n, c) in text.chars().enumerate() {
        ms -= match last {
            '.' | '!' | '?' => stop,
            ',' | ';' | ':' | '—' => comma,
            _ => letter,
        };
        if ms < 0.0 {
            return n;
        }
        last = c;
    }
    all
}

#[derive(Debug)]
struct Line {
    name: String,
    role: String,
    text: String,
    is_last: bool,
    /// What one can say to it, each with the number by which the engine knows it.
    answers: Vec<(u32, String)>,
}
impl Line {
    /// Name, role, "line lines recording answers", the answers and the text, each in a line of its own.
    fn read(said: &str) -> Option<Self> {
        let mut parts = said.splitn(4, '\n');
        let (name, role) = (parts.next()?.into(), parts.next()?.into());
        let mut at = parts.next()?.split(' ');
        let (now, many) = (at.next()?, at.next()?);
        let asks: usize = at.nth(1).and_then(|n| n.parse().ok()).unwrap_or(0);
        let mut text = parts.next()?;
        let mut answers = Vec::new();
        for _ in 0..asks {
            let (own, rest) = text.split_once('\n')?;
            let (n, says) = own.split_once(' ')?;
            answers.push((n.parse().ok()?, says.into()));
            text = rest;
        }
        Some(Self {
            name,
            role,
            text: text.into(),
            is_last: now == many,
            answers,
        })
    }
}

#[derive(Debug)]
pub struct Talk {
    /// The engine's words, as they were last read.
    said: [String; 2],
    look: Look,
    line: Option<Line>,
    since: Instant,
    is_hurried: bool,
}
impl Default for Talk {
    fn default() -> Self {
        Self {
            said: Default::default(),
            look: Look::default(),
            line: None,
            since: Instant::now(),
            is_hurried: false,
        }
    }
}

impl Talk {
    /// `look` and `talk` are what the engine said last.
    pub fn follow(&mut self, look: &str, talk: &str, now: Instant) {
        if self.said[0] != look {
            self.said[0] = look.into();
            self.look = Look::read(look);
        }
        if self.said[1] != talk {
            self.said[1] = talk.into();
            self.line = Line::read(talk);
            (self.since, self.is_hurried) = (now, false);
        }
    }
    pub fn is_open(&self) -> bool {
        self.line.is_some()
    }
    /// It is a question, and waits for one of its answers.
    pub fn asks(&self) -> bool {
        self.line.as_ref().is_some_and(|l| !l.answers.is_empty())
    }
    /// The engine's key for the nth answer: `Digit1` is the first.
    pub fn answer(&self, code: &str) -> Option<String> {
        let digit = code.strip_prefix("Digit").or(code.strip_prefix("Numpad"))?;
        let nth = digit.parse::<usize>().ok()?.checked_sub(1)?;
        let (n, _) = self.line.as_ref()?.answers.get(nth)?;
        Some(format!("Answer{n}"))
    }
    /// How many letters are there by now. None: nobody speaks.
    pub fn shown(&self, now: Instant) -> Option<usize> {
        let line = self.line.as_ref()?;
        if self.is_hurried {
            return Some(line.text.chars().count());
        }
        let since: Duration = now.saturating_duration_since(self.since);
        Some(letters(
            &line.text,
            self.look.speed,
            since.as_secs_f32() * 1000.0,
        ))
    }
    /// All of the line at once. False: it was there.
    pub fn hurry(&mut self, now: Instant) -> bool {
        let all = self.line.as_ref().map(|l| l.text.chars().count());
        let is_new = self.shown(now) < all;
        self.is_hurried |= is_new;
        is_new
    }

    pub fn draw(&self, p: &Painter, screen: Rect, now: Instant) {
        let (Some(line), Some(shown)) = (&self.line, self.shown(now)) else {
            return;
        };
        let l = &self.look;
        let shade = look::glass(8, 4, 3, l.shade);
        let low = Rect::from_min_max(pos2(screen.left(), screen.center().y), screen.max);
        look::shade_down(p, low, [Color32::TRANSPARENT, shade]);

        let wide = l.wide[0].min(l.wide[1] * screen.width());
        let ([least, grows, most], ink) = l.text;
        let size = (grows / 100.0 * screen.width()).clamp(least, most);
        let (face, bold) = match l.has_serifs {
            true => (Face::Serif, Face::SerifBold),
            false => (Face::Wide, Face::Wide),
        };
        let words = wide - 2.0 * l.pad[1] - 34.0;
        let laid = |says: &str, c| -> Arc<Galley> {
            look::laid(p, says, Type(face, size, 0.0), c, words.max(60.0))
        };
        // All of the line is laid, so that no word jumps to the next row while it comes.
        let whole = laid(&line.text, ink);
        let row = size * 1.42;
        let rows = whole.rows.len().max(2) as f32;
        // The answers stand one under another, and in place of the word at the foot.
        const ANSWER: f32 = 34.0;
        let below = match line.answers.len() {
            0 => 32.0,
            n => n as f32 * ANSWER,
        };
        let high = l.pad[0] + rows * row + 8.0 + below + l.pad[2];
        let foot = screen.bottom() - l.foot * screen.height();
        let left = screen.center().x - wide / 2.0;
        let r = Rect::from_min_max(pos2(left, foot - high), pos2(left + wide, foot));

        // The box, and its edges: two thin lines for one that is double.
        let shadow = egui::Shadow {
            offset: [0, 10],
            blur: 32,
            spread: 0,
            color: look::glass(18, 9, 5, 0.53),
        };
        p.add(shadow.as_shape(r, l.round));
        look::shade_down(p, r, l.cloth);
        let (thick, is_double, c) = l.edge;
        let across = |y: f32, thick: f32| {
            p.rect_filled(
                Rect::from_min_size(pos2(r.left(), y), vec2(wide, thick)),
                0.0,
                c,
            );
        };
        if is_double {
            let one = thick / 3.0;
            [
                r.top(),
                r.top() + 2.0 * one,
                r.bottom() - one,
                r.bottom() - thick,
            ]
            .into_iter()
            .for_each(|y| across(y, one));
        } else {
            across(r.top(), thick);
            across(r.bottom() - thick, thick);
        }
        for x in [r.left(), r.right() - l.side.0] {
            let to = Rect::from_min_size(pos2(x, r.top()), vec2(l.side.0, r.height()));
            p.rect_filled(to, 0.0, l.side.1);
        }

        if !line.name.is_empty() {
            let any = f32::INFINITY;
            let name = look::laid(p, &line.name, Type(bold, l.name.0, 0.04), l.name.1, any);
            let role = look::laid(p, &line.role, Type(face, l.role.0, 0.03), l.role.1, any);
            let gap = if line.role.is_empty() { 0.0 } else { 10.0 };
            let size = vec2(
                name.size().x + gap + role.size().x + 28.0,
                name.size().y + 12.0,
            );
            let to = Rect::from_min_size(pos2(r.left() + 16.0, r.top() - size.y + 1.0), size);
            let round = egui::CornerRadius {
                nw: 5,
                ne: 5,
                sw: 0,
                se: 0,
            };
            p.rect_filled(to, round, l.plate);
            p.rect_stroke(
                to,
                round,
                Stroke::new(1.0, l.plate_edge),
                StrokeKind::Inside,
            );
            let foot = to.bottom() - 6.0;
            let at = pos2(to.left() + 14.0, foot - name.size().y);
            let beside = pos2(at.x + name.size().x + gap, foot - role.size().y - 1.0);
            p.galley(at, name, l.name.1);
            p.galley(beside, role, l.role.1);
        }

        // Each row by itself, as far apart as on the page.
        let mut from = 0;
        for (n, one) in whole.rows.iter().enumerate() {
            let many = one.row.glyphs.len();
            let part = line
                .text
                .chars()
                .skip(from)
                .take(many.min(shown.saturating_sub(from)));
            let part: String = part.collect();
            let at = pos2(r.left() + l.pad[1], r.top() + l.pad[0] + n as f32 * row);
            look::text(p, at, Align2::LEFT_TOP, &part, Type(face, size, 0.0), ink);
            from += many + usize::from(one.ends_with_newline);
        }

        if !line.answers.is_empty() {
            let is_whole = shown >= line.text.chars().count();
            let top = r.bottom() - l.pad[2] - below;
            for (n, (_, says)) in line.answers.iter().enumerate().filter(|_| is_whole) {
                let at = pos2(r.left() + l.pad[1], top + n as f32 * ANSWER);
                let key = Rect::from_min_size(at + vec2(0.0, 5.0), vec2(25.0, 24.0));
                p.rect_filled(key, 4.0, l.key[0]);
                p.rect_stroke(key, 4.0, Stroke::new(1.0, l.key[1]), StrokeKind::Inside);
                let t = Type(Face::Wide, 14.0, 0.0);
                let number = (n + 1).to_string();
                look::text(p, key.center(), Align2::CENTER_CENTER, &number, t, l.key[2]);
                let at = pos2(key.right() + 10.0, key.center().y);
                look::text(p, at, Align2::LEFT_CENTER, says, Type(face, 16.0, 0.0), ink);
            }
            return;
        }
        let word = &l.words[usize::from(line.is_last)];
        let middle = r.bottom() - l.pad[2] - 14.0;
        let arrow = pos2(r.right() - l.pad[1] - 8.0, middle);
        let points = [vec2(-6.0, -4.0), vec2(6.0, -4.0), vec2(0.0, 4.0)].map(|by| arrow + by);
        p.add(Shape::convex_polygon(points.into(), l.more, Stroke::NONE));
        let at = pos2(arrow.x - 16.0, middle);
        let said = look::text(
            p,
            at,
            Align2::RIGHT_CENTER,
            word,
            Type(bold, 16.0, 0.02),
            l.more,
        );
        let key = Rect::from_center_size(pos2(said.left() - 21.0, middle), vec2(25.0, 24.0));
        p.rect_filled(key, 4.0, l.key[0]);
        p.rect_stroke(key, 4.0, Stroke::new(1.0, l.key[1]), StrokeKind::Inside);
        let t = Type(Face::Wide, 14.0, 0.0);
        look::text(p, key.center(), Align2::CENTER_CENTER, "E", t, l.key[2]);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_look_is_read_and_what_is_wrong_in_it_changes_nothing() {
        let l = Look::read(
            "font\tGeorgia, serif\nwide\t880 0.81\nedge\t3 double #b88949\ntypes\t22 90 200\nname\tlarge\n\
             box\t#43251b #170e0b\nnobody\tknows",
        );
        assert!(l.has_serifs && l.edge.1);
        assert_eq!((l.wide, l.speed), ([880.0, 0.81], [22.0, 90.0, 200.0]));
        assert_eq!(l.cloth[1], Color32::from_rgb(0x17, 0x0e, 0x0b));
        assert_eq!(l.name, Look::default().name);
        assert!(!Look::read("font\tsystem-ui, sans-serif").has_serifs);
        assert_eq!(colour("#12345"), None);
        assert_eq!(colour("#zz3456"), None);
    }
    #[test]
    fn letters_come_one_by_one_and_wait_after_a_full_stop() {
        let speed = [20.0, 90.0, 200.0];
        assert_eq!(letters("No. Yes", speed, 0.0), 0);
        assert_eq!(letters("No. Yes", speed, 61.0), 3);
        assert_eq!(letters("No. Yes", speed, 200.0), 3);
        assert_eq!(letters("No. Yes", speed, 261.0), 4);
        assert_eq!(letters("No. Yes", speed, 9e9), 7);
        assert_eq!(letters("No.", [0.0; 3], 0.0), 3);
    }
    #[test]
    fn a_press_first_shows_the_whole_line() {
        let (mut t, now) = (Talk::default(), Instant::now());
        t.follow(
            "types\t20 90 200",
            "Ada\nSheriff\n1 2\nMorning.\nQuiet.",
            now,
        );
        assert_eq!(t.line.as_ref().unwrap().text, "Morning.\nQuiet.");
        assert_eq!(t.shown(now), Some(0));
        assert!(t.hurry(now));
        assert_eq!(t.shown(now), Some(15));
        assert!(!t.hurry(now));
        t.follow(
            "types\t20 90 200",
            "Ada\nSheriff\n2 3  2\n0 Yes, I do.\n3 No.\nDo you?\nWell?",
            now,
        );
        assert_eq!(t.line.as_ref().unwrap().text, "Do you?\nWell?");
        assert!(t.asks() && t.hurry(now));
        assert_eq!(t.answer("Digit2").as_deref(), Some("Answer3"));
        assert_eq!((t.answer("Digit3"), t.answer("KeyE")), (None, None));
        t.follow("types\t20 90 200", "", now);
        assert!(!t.is_open() && !t.hurry(now));
    }
}
