//! The main menu, which is the pause later, and the sheet that says why nothing goes on. Words, colours and
//! order are those of the page: `web/menu.js`, `web/menu.css` and the errors of `web/loading.js`.

use client::who::Who;
use egui::{
    Align2, Color32, CursorIcon, FontId, Id, Mesh, Painter, Pos2, Rect, Response, Sense, Shape,
    TextEdit, Ui, UiBuilder, Vec2, pos2, vec2,
};

use crate::lands::{Lands, home, inside, is_early, name_of};
use crate::look::{self, AMBER, CYAN, Face, NAVY, Pictures, TEXT, Type, dim, faint, glass, line};
use crate::map::bright;
use crate::saved::Saved;

/// So many cards at most, however many kinds of zone the world has.
pub const CARDS: usize = 12;
const OPENS: f32 = 0.32;
const LEFT: Align2 = Align2::LEFT_CENTER;
const MIDDLE: Align2 = Align2::CENTER_CENTER;
const RIGHT: Align2 = Align2::RIGHT_CENTER;
const SMALL: Type = look::PLAIN;
const PLAIN: Type = Type(Face::Mono, 13.0, 0.0);
fn wide(size: f32, space: f32) -> Type {
    Type(Face::Wide, size, space)
}

/// What the player wants.
#[derive(Clone, Debug, PartialEq)]
pub enum Act {
    /// PLAY, or Resume.
    Play,
    /// A card, at the start.
    Choose(String),
    /// A card, in the pause.
    Travel(String),
    Tour,
    CallMe(String),
    Full(bool),
    Restart,
    Copy(String),
    Quit,
}

const FINER: &str = "Ready to fly. Detail is coming.";
/// As in the page, where the server may be the reason too.
const NO_HERO: &str =
    "The graphics card doesn't show anybody this time. You see through your own eyes.";

/// How things stand now.
pub struct Facts<'a> {
    pub is_paused: bool,
    /// One can fly.
    pub is_ready: bool,
    /// And all of the world is there.
    pub is_whole: bool,
    /// Nobody could be shown on foot.
    pub no_hero: bool,
    /// From 0 to 1, until then.
    pub share: f32,
    /// PLAY was pressed too soon.
    pub waits: bool,
    /// The zone where the player is.
    pub here: Option<&'a str>,
    /// Quarters of the keys with arrows, since the last time: to the right, and down.
    pub arrows: &'a [[i32; 2]],
    pub is_escape: bool,
    /// The last thing that was pressed was a key.
    pub by_keys: bool,
    pub is_full: bool,
    pub can_tour: bool,
}

#[derive(Clone, Copy, Debug, PartialEq)]
enum Sheet {
    Controls,
    Settings,
}

#[derive(Default)]
pub struct Menu {
    /// The card that is open. At the start none is, as long as one goes on from where one was.
    pub chosen: Option<String>,
    pub row: Vec<String>,
    first: usize,
    sheet: Option<Sheet>,
    /// How far the sheet is scrolled, and how high all of it was the last time.
    scrolled: f32,
    high: f32,
    shows_credits: bool,
    /// While somebody writes it.
    name: Option<String>,
    /// What can have the focus in the sheet, in its order.
    order: Vec<Id>,
    /// PLAY gets it with the next picture.
    wants_play: bool,
}

fn id(name: &str) -> Id {
    Id::unique(("menu", name))
}

/// Which keys do what, as in the page.
const KEYS: [(&[&str], &str); 15] = [
    (&["Mouse"], "look; click the picture first"),
    (&["W", "A", "S", "D"], "fly"),
    (&["Q", "E"], "down, up"),
    (&["Wheel"], "how fast"),
    (&["N"], "noclip on or off: fly through everything, or not"),
    (&["F"], "walk, or fly again"),
    (&["E"], "on foot: talk to who is in front of you; Esc ends it"),
    (&["B"], "onto the hoverboard, or off it"),
    (&["V"], "wave to others, on foot or on a ride"),
    (
        &["⌂"],
        "at a name: somebody who lives here, played by the computer",
    ),
    (
        &["H"],
        "onto the zone's own mount, or off it: a horse, say, or a boat where there is water; where a zone has none, nothing comes; a ship waits where you leave it, and others can stand on it",
    ),
    (&["Shift"], "run, on foot; gallop; sail or fly faster"),
    (
        &["Space"],
        "jump, on foot, on the board and on a ride; on foot, hold it in the air to glide",
    ),
    (
        &["Space", "Q"],
        "in water: up or out of it, and dive; on the flying ship: up and down",
    ),
    (&["M"], "the map: click a place to go there"),
];
const TOUR_KEY: (&[&str], &str) = (&["P"], "let the camera fly by itself");
const MENU_KEY: (&[&str], &str) = (&["Esc"], "this menu");
/// The Mac's own.
const FULL_KEY: (&[&str], &str) = (&["Ctrl", "Cmd", "F"], "full screen, or a window again");

const CREDITS: &str = include_str!(concat!(env!("OUT_DIR"), "/credits.txt"));
/// What a licence wants to be seen without opening anything, as in the page.
const BUILT_WITH: &str = "Built with Fish Audio: the people's voices are machine-made. Their shapes are from MHR by Meta.";
const OWN_CREDITS: &str = "\n\nThis app is also made of parts by others. Their licences lie in it: \
                           Contents/Resources/licences.txt.\n";

/// Something that can be pressed.
fn press(ui: &Ui, r: Rect, id: Id) -> Response {
    let sees = r.intersect(ui.clip_rect());
    let b = ui.interact(sees, id, Sense::click());
    b.on_hover_cursor(CursorIcon::PointingHand)
}

/// The picture behind the menu, darker where words stand on it.
pub fn shade(p: &Painter, screen: Rect) {
    let dark = |a: f32| glass(3, 8, 15, a);
    // Round the name, a quarter of an ellipse.
    let mut m = Mesh::default();
    m.colored_vertex(screen.min, dark(0.6));
    const STEPS: u32 = 24;
    for i in 0..=STEPS {
        let (s, c) = (std::f32::consts::FRAC_PI_2 * i as f32 / STEPS as f32).sin_cos();
        m.colored_vertex(screen.min + vec2(900.0 * c, 330.0 * s), dark(0.0));
        if i > 0 {
            m.add_triangle(0, i, i + 1);
        }
    }
    p.add(Shape::mesh(m));
    let (w, h) = (screen.width(), screen.height());
    let left = Rect::from_min_size(screen.min, vec2(w * 0.46, h));
    look::shade_right(p, left, [dark(0.5), dark(0.0)]);
    let low = |a: f32| glass(4, 8, 14, a);
    for (from, to, dark) in [(0.52, 0.84, [0.0, 0.78]), (0.84, 1.0, [0.78, 0.92])] {
        let part = Rect::from_min_max(
            pos2(screen.left(), screen.top() + h * from),
            pos2(screen.right(), screen.top() + h * to),
        );
        look::shade_down(p, part, dark.map(low));
    }
}

/// WILD and SHARD. Returns the lower edge.
fn mark(p: &Painter, at: Pos2, size: f32, high: f32) -> f32 {
    let t = wide(size, 0.08);
    let first = look::laid(p, "WILD", t, TEXT, f32::INFINITY).size();
    let at_ = at + vec2(0.0, (size * high - first.y) / 2.0);
    let one = look::text_on_picture(p, at_, "WILD", t, TEXT);
    look::text_on_picture(p, pos2(one.right(), at_.y), "SHARD", t, CYAN);
    at.y + size * high
}

impl Menu {
    /// PLAY has the focus from now on, and no sheet is open.
    pub fn open(&mut self) {
        (self.sheet, self.wants_play) = (None, true);
    }
    /// Which kinds there are, in the order of the cards.
    pub fn fill(&mut self, row: Vec<String>) {
        self.row = row;
        self.first = 0;
    }
    fn show_card(&mut self, at: usize) {
        if at < self.first {
            self.first = at;
        } else if at >= self.first + CARDS {
            self.first = at + 1 - CARDS;
        }
    }
    /// Somebody is writing: letters are no keys now.
    pub fn is_writing(&self) -> bool {
        self.name.is_some()
    }

    pub fn show(
        &mut self,
        ui: &mut Ui,
        f: &Facts,
        saved: &mut Saved,
        lands: &Lands,
        pics: &mut Pictures,
    ) -> Option<Act> {
        let screen = ui.max_rect();
        let p = ui.painter().clone();
        let is_low = screen.height() < 700.0;
        let mut act = None;
        if std::mem::take(&mut self.wants_play) {
            ui.memory_mut(|m| m.request_focus(id("play")));
        }

        let left = screen.left() + 36.0;
        let top = screen.top() + if is_low { 20.0 } else { 34.0 };
        let mut y = if f.is_paused {
            mark(&p, pos2(left, top), 54.0, 1.0)
        } else {
            let size = (screen.width() * 0.074).clamp(52.0, 128.0);
            mark(&p, pos2(left, top), if is_low { 54.0 } else { size }, 0.95)
        };
        if !f.is_paused {
            let says = "Fly anywhere. Places far away load when you go there.";
            look::text_on_picture(&p, pos2(left, y + 10.0), says, PLAIN, TEXT);
            y += 30.0;
        }

        // From below: the cards, then what one can do.
        let mut low = screen.bottom() - 16.0;
        if self.row.len() > 1 {
            let high = if is_low {
                120.0
            } else {
                (screen.height() * 0.21).clamp(150.0, 236.0)
            };
            let cards =
                Rect::from_min_max(pos2(left, low - high), pos2(screen.right() - 36.0, low));
            act = self.cards(ui, cards, f, lands, pics).or(act);
            low = cards.top() - 28.0;
        }
        low -= if is_low { 14.0 } else { 26.0 };
        let wide_ = if screen.width() <= 1100.0 {
            320.0
        } else {
            384.0
        };
        let nav = Rect::from_min_max(pos2(left, y), pos2(left + wide_, low));
        act = self.nav(ui, nav, is_low, f).or(act);
        if let Some(sheet) = self.sheet {
            let x = nav.right() + 28.0;
            let end = (x + 600.0).min(screen.right() - 36.0);
            let room = Rect::from_min_max(pos2(x, y.min(low - 120.0)), pos2(end, low));
            act = self.board(ui, room, sheet, f, saved).or(act);
        }
        self.keys(ui, f).or(act)
    }

    fn play_fact(&self, f: &Facts) -> String {
        if f.is_paused {
            let here = f.here.map(|h| format!("You are {}", inside(h)));
            return here.unwrap_or_default();
        }
        if !f.is_ready {
            return "Starts once everything is here".into();
        }
        match (&self.chosen, f.here) {
            (Some(kind), _) => format!("Start {}", inside(kind)),
            (None, Some(kind)) => format!("Go on where you were, {}", inside(kind)),
            _ => "Go on where you were".into(),
        }
    }

    fn nav(&mut self, ui: &mut Ui, room: Rect, is_low: bool, f: &Facts) -> Option<Act> {
        let p = ui.painter().clone();
        let mut act = None;
        let items = [
            f.can_tour.then_some(("Fly by itself", None)),
            Some(("Controls", Some(Sheet::Controls))),
            Some(("Settings", Some(Sheet::Settings))),
        ];
        let items: Vec<_> = items.into_iter().flatten().collect();
        let play_high = if is_low { 72.0 } else { 92.0 };
        let between = if f.is_paused { 14.0 } else { 36.0 };
        let mut y = room.bottom() - play_high - between - 45.0 * items.len() as f32;

        let r = Rect::from_min_size(pos2(room.left(), y), vec2(room.width(), play_high));
        let b = press(ui, r, id("play"));
        let is_full = f.is_paused || f.is_ready;
        let (name, small) = if is_full {
            for (more, a) in [(14.0, 0.05), (9.0, 0.08), (4.0, 0.12)] {
                p.rect_filled(r.expand(more), more, glass(143, 227, 255, a));
            }
            look::shade_down(&p, r, look::BRIGHT);
            (NAVY, glass(7, 20, 32, 0.82))
        } else {
            // Dark glass, and it fills up.
            p.rect_filled(r, 0.0, glass(8, 24, 38, 0.84));
            let part = Rect::from_min_size(r.min, vec2(r.width() * f.share, r.height()));
            p.rect_filled(part, 0.0, glass(64, 140, 170, 0.62));
            look::frame(&p, r, 1.0, CYAN);
            (
                Color32::from_rgb(0xf2, 0xfb, 0xff),
                Color32::from_rgb(0xe2, 0xf3, 0xfb),
            )
        };
        if b.hovered() || (b.has_focus() && f.by_keys) {
            look::frame(&p, r.expand(2.0), 2.0, NAVY);
            look::frame(&p, r.expand(4.0), 2.0, Color32::from_rgb(0xea, 0xf8, 0xff));
        }
        let says = if f.is_paused { "RESUME" } else { "PLAY" };
        let size = if is_low { 32.0 } else { 42.0 };
        let x = r.left() + 26.0;
        let mid = r.center().y;
        let fact = self.play_fact(f);
        let up = if fact.is_empty() { 0.0 } else { size * 0.24 };
        look::text(&p, pos2(x, mid - up), LEFT, says, wide(size, 0.14), name);
        look::text(&p, pos2(x, mid + size * 0.56), LEFT, &fact, SMALL, small);
        if b.clicked() {
            act = Some(Act::Play);
        }
        y = r.bottom();
        if !f.is_paused {
            let r = Rect::from_min_size(pos2(room.left(), y), vec2(room.width(), 28.0));
            p.rect_filled(r, 0.0, glass(4, 10, 18, 0.74));
            let (says, c) = match (f.is_ready, f.waits) {
                (true, _) if f.is_whole => ("Ready to fly", CYAN),
                (true, _) => (FINER, CYAN),
                (_, true) => ("Loading. It starts by itself.", TEXT),
                _ => ("Loading", TEXT),
            };
            look::text(&p, pos2(x, r.center().y), LEFT, says, SMALL, c);
        }
        y += between;

        for (name, sheet) in items {
            y += 1.0;
            let r = Rect::from_min_size(pos2(room.left(), y), vec2(room.width(), 44.0));
            y += 44.0;
            let b = press(ui, r, id(name));
            let is_open = sheet.is_some() && sheet == self.sheet;
            let is_on = is_open || b.hovered() || (b.has_focus() && f.by_keys);
            let ground = if is_on {
                glass(20, 44, 62, 0.86)
            } else {
                glass(6, 10, 18, 0.66)
            };
            p.rect_filled(r, 0.0, ground);
            if is_on {
                let edge = Rect::from_min_size(r.min, vec2(3.0, r.height()));
                p.rect_filled(edge, 0.0, CYAN);
            }
            let c = if is_on { CYAN } else { TEXT };
            let at = pos2(x, r.center().y);
            look::text(&p, at, LEFT, &name.to_uppercase(), wide(20.0, 0.12), c);
            if b.clicked() {
                match sheet {
                    Some(s) if is_open => self.close(ui, s),
                    Some(s) => {
                        (self.sheet, self.scrolled, self.high) = (Some(s), 0.0, 0.0);
                        self.shows_credits = false;
                    }
                    None => act = Some(Act::Tour),
                }
            }
        }
        act
    }

    fn close(&mut self, ui: &Ui, sheet: Sheet) {
        self.sheet = None;
        self.name = None;
        let opener = match sheet {
            Sheet::Controls => "Controls",
            Sheet::Settings => "Settings",
        };
        ui.memory_mut(|m| m.request_focus(id(opener)));
    }

    fn cards(
        &mut self,
        ui: &mut Ui,
        room: Rect,
        f: &Facts,
        lands: &Lands,
        pics: &mut Pictures,
    ) -> Option<Act> {
        let p = ui.painter().clone();
        let says = if f.is_paused {
            ["Go to a zone", "Enter goes there, Esc resumes"]
        } else {
            [
                "Where do you want to start?",
                "\u{2190} \u{2192} to choose, Enter to play",
            ]
        };
        let y = room.top() - 19.0;
        look::text(&p, pos2(room.left(), y), LEFT, says[0], SMALL, TEXT);
        look::text(&p, pos2(room.right(), y), RIGHT, says[1], SMALL, dim());

        let shown: Vec<String> = self
            .row
            .iter()
            .skip(self.first)
            .take(CARDS)
            .cloned()
            .collect();
        let ctx = ui.ctx().clone();
        let grown: Vec<f32> = shown
            .iter()
            .map(|kind| {
                let is_open = self.chosen.as_ref() == Some(kind);
                let ease = egui::emath::easing::cubic_out;
                let id = id("grown").with(kind);
                1.0 + 1.7 * ctx.animate_bool_with_time_and_easing(id, is_open, OPENS, ease)
            })
            .collect();
        let all: f32 = grown.iter().sum();
        let long = room.width() - 8.0 * (shown.len() as f32 - 1.0);
        let mut x = room.left();
        let mut act = None;
        for (kind, grown) in shown.iter().zip(grown) {
            let r =
                Rect::from_min_size(pos2(x, room.top()), vec2(long * grown / all, room.height()));
            x = r.right() + 8.0;
            let is_open = self.chosen.as_ref() == Some(kind);
            let b = press(ui, r, id("card").with(kind));
            let c = p.with_clip_rect(r.expand(1.0));
            c.rect_filled(r, 0.0, Color32::from_rgb(0x0d, 0x1a, 0x26));
            if let Some(there) = pics.get(&ctx, kind, false) {
                let grey = if is_open || b.hovered() { 255 } else { 204 };
                look::cover(&c, r, there, 0.5, Color32::from_gray(grey));
            }
            let low = Rect::from_min_max(pos2(r.left(), r.top() + r.height() * 0.48), r.max);
            look::shade_down(&c, low, [glass(4, 8, 14, 0.0), glass(4, 8, 14, 0.86)]);
            let is_marked = b.has_focus() && f.by_keys;
            if is_open || is_marked {
                look::frame(&c, r, 2.0, CYAN);
            } else {
                look::frame(&c, r, 1.0, line());
            }
            if is_marked {
                look::frame(&c, r.shrink(2.0), 3.0, glass(7, 20, 32, 0.7));
            }
            let name = name_of(kind).to_uppercase();
            let left = r.left() + if is_open { 16.0 } else { 12.0 };
            if is_open {
                let low = r.bottom();
                let t = wide(27.0, 0.05);
                look::text(
                    &c,
                    pos2(left, low - 30.0),
                    Align2::LEFT_BOTTOM,
                    &name,
                    t,
                    TEXT,
                );
                let about = if !f.is_paused && is_early(kind) {
                    "Early version".into()
                } else if !f.is_paused {
                    let [many, all] = lands.many(kind);
                    format!("{many} of {all} zones")
                } else if f.here == Some(kind) {
                    "You are here".into()
                } else if is_early(kind) {
                    "Go there, early version".into()
                } else {
                    "Go there".into()
                };
                look::text(
                    &c,
                    pos2(left, low - 11.0),
                    Align2::LEFT_BOTTOM,
                    &about,
                    SMALL,
                    dim(),
                );
            } else {
                let size = (ui.max_rect().width() * 0.0095).clamp(12.0, 16.0);
                let g = look::laid(&c, &name, wide(size, 0.05), TEXT, r.width() - 20.0);
                c.galley(pos2(left, r.bottom() - 7.0 - g.size().y), g, TEXT);
            }
            if b.clicked() {
                act = Some(if f.is_paused {
                    Act::Travel(kind.clone())
                } else if f.by_keys || b.double_clicked() {
                    self.chosen = Some(kind.clone());
                    Act::Play
                } else {
                    Act::Choose(kind.clone())
                });
            }
        }
        act
    }

    /// World, Controls and Settings open beside the list.
    fn board(
        &mut self,
        ui: &mut Ui,
        room: Rect,
        sheet: Sheet,
        f: &Facts,
        saved: &mut Saved,
    ) -> Option<Act> {
        const HEAD: f32 = 16.0 + 37.0 + 12.0;
        const FOOT: f32 = 20.0;
        let most = room.height();
        let high = (HEAD + self.high + FOOT).min(most);
        let r = Rect::from_min_max(pos2(room.left(), room.bottom() - high), room.max);
        let all = ui.interact(r, id("sheet"), Sense::hover());
        look::panel(ui.painter(), r, 0.84);
        let inner = r.shrink2(vec2(24.0, 0.0));
        let title = match sheet {
            Sheet::Controls => "CONTROLS",
            Sheet::Settings => "SETTINGS",
        };
        let mid = r.top() + 16.0 + 18.0;
        look::text(
            ui.painter(),
            pos2(inner.left(), mid),
            LEFT,
            title,
            wide(26.0, 0.1),
            TEXT,
        );
        self.order.clear();
        let back = Rect::from_center_size(pos2(inner.right() - 16.0, mid), vec2(60.0, 36.0));
        let b = press(ui, back, id("Back"));
        look::text(ui.painter(), back.center(), MIDDLE, "Back", SMALL, CYAN);
        if b.has_focus() && f.by_keys {
            look::frame(ui.painter(), back, 2.0, CYAN);
        }
        let mut act = None;

        let page = Rect::from_min_max(
            pos2(r.left(), r.top() + HEAD),
            pos2(r.right(), r.bottom() - 1.0),
        );
        let hidden = (HEAD + self.high + FOOT - high).max(0.0);
        if all.contains_pointer() {
            self.scrolled -= ui.input(|i| i.smooth_scroll_delta().y);
        }
        self.scrolled = self.scrolled.clamp(0.0, hidden);
        let from = pos2(inner.left(), page.top() - self.scrolled);
        let place = Rect::from_min_size(from, vec2(inner.width(), 1e5));
        let mut child = ui.new_child(UiBuilder::new().max_rect(place).id_salt("page"));
        child.set_clip_rect(page.intersect(ui.clip_rect()));
        let end = match sheet {
            Sheet::Controls => controls(&child, place, f),
            Sheet::Settings => self.settings(&mut child, place, f, saved, &mut act),
        };
        if (end - from.y - self.high).abs() > 0.5 {
            self.high = end - from.y;
            ui.ctx().request_repaint();
        }
        if hidden > 0.0 {
            let long = page.height() * page.height() / (page.height() + hidden);
            let at = (page.height() - long) * self.scrolled / hidden;
            let bar = Rect::from_min_size(pos2(r.right() - 6.0, page.top() + at), vec2(3.0, long));
            ui.painter().rect_filled(bar, 1.5, line());
        }
        self.order.push(id("Back"));
        if b.clicked() {
            self.close(ui, sheet);
        }
        act
    }

    fn settings(
        &mut self,
        ui: &mut Ui,
        room: Rect,
        f: &Facts,
        saved: &mut Saved,
        act: &mut Option<Act>,
    ) -> f32 {
        let mut y = room.top();
        let mut rows = Rows {
            ui,
            f,
            order: &mut self.order,
        };
        let on = [("On", true), ("Off", false)];
        let r = rows.row(room, &mut y, "Numbers in the corner", 48.0);
        if let Some(v) = rows.choices(r, "numbers", &on, saved.numbers) {
            saved.numbers = v;
        }
        let r = rows.row(room, &mut y, "Mouse speed", 48.0);
        let says = format!("{:.1} \u{d7}", saved.mouse);
        let v = rows.slide(r, "mouse", saved.mouse as f32, [0.2, 3.0], &says);
        if let Some(v) = v {
            saved.mouse = f64::from(v);
        }
        let r = rows.row(room, &mut y, "Music", 48.0);
        let says = match (saved.music * 100.0).round() {
            0.0 => "off".into(),
            v => format!("{v:.0}%"),
        };
        if let Some(v) = rows.slide(r, "music", saved.music, [0.0, 1.0], &says) {
            saved.music = v;
        }
        let r = rows.row(room, &mut y, "Full screen", 48.0);
        if let Some(v) = rows.choices(r, "full", &on, f.is_full) {
            *act = Some(Act::Full(v));
        }

        let r = rows.row(room, &mut y, "Your name, over your head", 48.0);
        let field = Rect::from_min_max(pos2(r.right() - 210.0, r.center().y - 18.0), r.max);
        let field = Rect::from_min_size(field.min, vec2(210.0, 36.0));
        rows.ui.painter().rect_filled(field, 0.0, faint());
        look::frame(rows.ui.painter(), field, 1.0, line());
        let (it, mut text) = (id("name"), self.name.clone().unwrap_or(saved.name.clone()));
        let edit = TextEdit::singleline(&mut text)
            .id(it)
            .frame(egui::Frame::NONE)
            .font(FontId::monospace(16.0))
            .char_limit(16);
        let b = rows.ui.put(field.shrink2(vec2(12.0, 6.0)), edit);
        rows.order.push(it);
        if b.has_focus() {
            look::frame(rows.ui.painter(), field.expand(2.0), 2.0, CYAN);
            self.name = Some(text);
        } else if self.name.take().is_some() || b.lost_focus() {
            *act = Some(Act::CallMe(text));
        }

        // Whom one walks as.
        // Once the world has said whom it has.
        let list = Who::list();
        let all: Vec<[&str; 3]> = list
            .lines()
            .filter_map(|l| {
                let parts: Vec<&str> = l.split('\t').collect();
                parts.try_into().ok()
            })
            .collect();
        let mut options = vec![("Automatic", "auto")];
        options.extend(all.iter().map(|[name, text, _]| (*text, *name)));
        let now = options
            .iter()
            .find(|o| o.1 == saved.hero)
            .map_or("auto", |o| o.1);
        let high = rows.choices_high(room.width() - 90.0, &options).max(48.0) + 14.0;
        let r = rows.row(room, &mut y, "Walk as", high);
        if let Some(who) = rows.choices(r, "hero", &options, now) {
            saved.hero = who.into();
        }
        let homes = all.iter().filter(|h| !h[2].is_empty());
        let homes: Vec<String> = homes.map(|[_, t, zone]| format!("{t} in {zone}")).collect();
        let homes = format!(
            "Automatic: the spirit on the roads, and in a zone its hero: {}.",
            homes.join(", ")
        );
        let g = look::laid(rows.ui.painter(), &homes, SMALL, dim(), room.width());
        y += 8.0;
        let tall = g.size().y;
        rows.ui.painter().galley(pos2(room.left(), y), g, dim());
        y += tall + 14.0;
        if f.no_hero {
            let g = look::laid(rows.ui.painter(), NO_HERO, SMALL, AMBER, room.width());
            let tall = g.size().y;
            rows.ui.painter().galley(pos2(room.left(), y), g, AMBER);
            y += tall + 14.0;
        }

        // Whose work is in it.
        let r = rows.row(room, &mut y, "", 44.0);
        let b = press(rows.ui, r, id("Credits"));
        rows.order.push(id("Credits"));
        let is_marked = b.hovered() || (b.has_focus() && f.by_keys);
        let c = if is_marked { CYAN } else { dim() };
        let sign = if self.shows_credits {
            "\u{25be}"
        } else {
            "\u{25b8}"
        };
        let at = pos2(r.left(), r.center().y);
        look::text(
            rows.ui.painter(),
            at,
            LEFT,
            &format!("{sign} Credits"),
            SMALL,
            c,
        );
        if b.clicked() {
            self.shows_credits = !self.shows_credits;
        }
        let t = Type(Face::Mono, 10.5, 0.0);
        let g = look::laid(rows.ui.painter(), BUILT_WITH, t, dim(), room.width());
        let tall = g.size().y;
        rows.ui.painter().galley(pos2(room.left(), y), g, dim());
        y += tall + 12.0;
        if self.shows_credits {
            let own = format!("Wildshard {}\n\n", crate::window::build());
            for part in [&own, CREDITS, OWN_CREDITS] {
                let t = Type(Face::Mono, 10.5, 0.0);
                let g = look::laid(rows.ui.painter(), part, t, dim(), room.width());
                let tall = g.size().y;
                rows.ui.painter().galley(pos2(room.left(), y), g, dim());
                y += tall;
            }
        }
        y
    }

    /// What the page's `onKey` does. Enter is a click on whatever has the focus.
    fn keys(&mut self, ui: &Ui, f: &Facts) -> Option<Act> {
        if f.is_escape {
            match self.sheet {
                Some(s) => self.close(ui, s),
                None if f.is_paused => return Some(Act::Play),
                None => {}
            }
        }
        let mut act = None;
        for [right, down] in f.arrows {
            let focus = ui.memory(|m| m.focused());
            let step = |list: &[Id], by: i32| {
                let at = list.iter().position(|i| Some(*i) == focus);
                let next = at.map_or(0, |at| (at as i32 + by).rem_euclid(list.len() as i32));
                if let Some(next) = list.get(next as usize) {
                    ui.memory_mut(|m| m.request_focus(*next));
                }
            };
            if self.sheet.is_some() {
                if *right != 0
                    && [id("mouse"), id("music"), id("name")]
                        .map(Some)
                        .contains(&focus)
                {
                    continue;
                }
                step(&self.order, right + down);
            } else if *right != 0 && self.row.len() > 1 {
                let now = self.chosen.as_deref().or(f.here);
                let at = self
                    .row
                    .iter()
                    .position(|k| Some(&k[..]) == now)
                    .unwrap_or(0);
                let next = (at as i32 + right).rem_euclid(self.row.len() as i32) as usize;
                let kind = self.row[next].clone();
                self.show_card(next);
                let was = self.row.iter().map(|k| id("card").with(k));
                let was_card = was.map(Some).any(|i| i == focus);
                if f.is_paused || was_card {
                    ui.memory_mut(|m| m.request_focus(id("card").with(&kind)));
                }
                if f.is_paused {
                    self.chosen = Some(kind);
                } else {
                    act = Some(Act::Choose(kind));
                }
            } else if *down != 0 {
                let mut list = vec![id("play")];
                if f.can_tour {
                    list.push(id("Fly by itself"));
                }
                list.extend([id("Controls"), id("Settings")]);
                if let Some(kind) = &self.chosen {
                    list.push(id("card").with(kind));
                }
                step(&list, *down);
            }
        }
        act
    }
}

fn controls(ui: &Ui, room: Rect, f: &Facts) -> f32 {
    let p = ui.painter();
    let mut all: Vec<(&[&str], &str)> = KEYS.to_vec();
    if f.can_tour {
        all.push(TOUR_KEY);
    }
    all.extend([MENU_KEY, FULL_KEY]);
    let t = wide(14.0, 0.04);
    let size = |k: &str| (look::laid(p, k, t, CYAN, f32::INFINITY).size().x + 18.0).max(28.0);
    let long = |keys: &[&str]| keys.iter().map(|k| size(k) + 5.0).sum::<f32>() - 5.0;
    let first = all.iter().map(|k| long(k.0)).fold(0.0, f32::max);
    let mut y = room.top();
    for (keys, what) in all {
        let x = room.left() + first + 22.0;
        let g = look::laid(p, what, PLAIN, TEXT, room.right() - x);
        let high = g.size().y.max(28.0) + 14.0;
        p.hline(room.x_range(), y + 0.5, egui::Stroke::new(1.0, faint()));
        let mut at = room.left();
        for k in keys {
            let r = Rect::from_center_size(
                pos2(at + size(k) / 2.0, y + high / 2.0),
                vec2(size(k), 28.0),
            );
            p.rect_filled(r, 0.0, faint());
            look::frame(p, r, 1.0, line());
            look::text(p, r.center(), MIDDLE, k, t, CYAN);
            at = r.right() + 5.0;
        }
        p.galley(pos2(x, y + (high - g.size().y) / 2.0), g, TEXT);
        y += high;
    }
    y
}

/// The rows of the settings.
struct Rows<'a, 'b> {
    ui: &'a mut Ui,
    f: &'a Facts<'b>,
    order: &'a mut Vec<Id>,
}
impl Rows<'_, '_> {
    fn row(&mut self, room: Rect, y: &mut f32, name: &str, high: f32) -> Rect {
        let r = Rect::from_min_size(pos2(room.left(), *y), vec2(room.width(), high));
        *y += high;
        let p = self.ui.painter();
        p.hline(r.x_range(), r.top() + 0.5, egui::Stroke::new(1.0, faint()));
        look::text(p, pos2(r.left(), r.center().y), LEFT, name, PLAIN, TEXT);
        r
    }
    /// Where each choice goes, from the right upper corner of all of them.
    fn placed<T>(&self, room: f32, options: &[(&str, T)]) -> (Vec<Rect>, Vec2) {
        const HIGH: f32 = 34.0;
        let p = self.ui.painter();
        let size =
            |t: &str| (look::laid(p, t, PLAIN, TEXT, f32::INFINITY).size().x + 28.0).max(72.0);
        let mut lines: Vec<Vec<f32>> = vec![Vec::new()];
        for (text, _) in options {
            let w = size(text);
            let used: f32 = lines.last().map_or(0.0, |l| l.iter().sum());
            if used > 0.0 && used + w > room {
                lines.push(Vec::new());
            }
            if let Some(l) = lines.last_mut() {
                l.push(w);
            }
        }
        let most = lines.iter().map(|l| l.iter().sum()).fold(0.0, f32::max);
        let mut all = Vec::new();
        for (i, l) in lines.iter().enumerate() {
            let mut x = -l.iter().sum::<f32>();
            for w in l {
                all.push(Rect::from_min_size(
                    pos2(x, i as f32 * HIGH),
                    vec2(*w, HIGH),
                ));
                x += w;
            }
        }
        (all, vec2(most, lines.len() as f32 * HIGH))
    }
    fn choices_high<T>(&self, room: f32, options: &[(&str, T)]) -> f32 {
        self.placed(room, options).1.y
    }
    /// A row of choices, of which one is on.
    fn choices<T: Copy + PartialEq>(
        &mut self,
        r: Rect,
        name: &str,
        options: &[(&str, T)],
        now: T,
    ) -> Option<T> {
        let (all, size) = self.placed(r.width() - 90.0, options);
        let corner = pos2(r.right(), r.center().y - size.y / 2.0);
        let p = self.ui.painter().clone();
        let around = Rect::from_min_size(corner - vec2(size.x, 0.0), size);
        let mut picked = None;
        for ((text, value), at) in options.iter().zip(all) {
            let it = id(name).with(text);
            let r = at.translate(corner.to_vec2());
            let b = press(self.ui, r, it);
            self.order.push(it);
            let c = if *value == now {
                p.rect_filled(r, 0.0, CYAN);
                NAVY
            } else if b.hovered() {
                p.rect_filled(r, 0.0, faint());
                Color32::WHITE
            } else {
                dim()
            };
            look::text(&p, r.center(), MIDDLE, text, PLAIN, c);
            if b.has_focus() && self.f.by_keys {
                look::frame(&p, r.expand(2.0), 2.0, CYAN);
            }
            if b.clicked() {
                picked = Some(*value);
            }
        }
        look::frame(&p, around, 1.0, line());
        picked
    }
    /// In steps of a tenth.
    fn slide(
        &mut self,
        r: Rect,
        name: &str,
        now: f32,
        [least, most]: [f32; 2],
        says: &str,
    ) -> Option<f32> {
        const LONG: f32 = 210.0;
        let p = self.ui.painter().clone();
        let at = pos2(r.right(), r.center().y);
        look::text(&p, at, RIGHT, says, PLAIN, TEXT);
        let room = Rect::from_min_size(
            pos2(r.right() - 58.0 - LONG, r.center().y - 14.0),
            vec2(LONG, 28.0),
        );
        let b = self.ui.interact(
            room.intersect(self.ui.clip_rect()),
            id(name),
            Sense::click_and_drag(),
        );
        self.order.push(id(name));
        let way = Rect::from_center_size(room.center(), vec2(LONG - 16.0, 4.0));
        let part = ((now - least) / (most - least)).clamp(0.0, 1.0);
        let knob = pos2(way.left() + way.width() * part, way.center().y);
        p.rect_filled(way, 2.0, line());
        p.rect_filled(
            Rect::from_min_max(way.min, pos2(knob.x, way.bottom())),
            2.0,
            CYAN,
        );
        p.circle_filled(knob, 8.0, CYAN);
        let mut new = None;
        if b.has_focus() && self.f.by_keys {
            look::frame(&p, room.expand(2.0), 2.0, CYAN);
            let by: i32 = self.f.arrows.iter().map(|a| a[0]).sum();
            new = (by != 0).then_some(now + by as f32 * 0.1);
        }
        if (b.is_pointer_button_down_on() || b.clicked())
            && let Some(at) = b.interact_pointer_pos()
        {
            new = Some(least + (at.x - way.left()) / way.width() * (most - least));
        }
        let new = (new? * 10.0).round() / 10.0;
        let new = new.clamp(least, most);
        (new != now).then_some(new)
    }
}

/// Why nothing goes on.
pub struct Trouble {
    pub why: String,
    pub report: String,
    is_copied: bool,
}

type Fault = (
    &'static [&'static str],
    &'static str,
    &'static [&'static str],
);
const AGAIN: &str = "If it happens again, copy the details and send them to us.";
/// Signs in what the engine says, a title, and what helps. The first that fits is taken.
const FAULTS: [Fault; 8] = [
    (
        &["Blocked"],
        "The graphics card went away, and a part of the picture didn't come back",
        &[
            "The engine opened the card again, but it doesn't use the shader again that was running then.",
            "Start again.",
            AGAIN,
        ],
    ),
    (
        &["graphics card was lost"],
        "The graphics card went away again and again",
        &["Close other programs that draw a lot.", "Start again."],
    ),
    (
        &["ASTC", "no graphics card"],
        "This graphics card can't show this world",
        &[
            "The world's textures need a card that reads ASTC or BC7, and this one reads neither.",
        ],
    ),
    (
        &["the pools need", "no room for the pools"],
        "This graphics card has too little room",
        &[
            "The world needs more memory than this card gives.",
            "Close other programs that draw a lot.",
        ],
    ),
    (
        &["has changed since this world was made"],
        "The files don't fit together",
        &["A part of the world is from another version. Get the app anew."],
    ),
    (
        &["wsworld", "wshard", "status 404"],
        "A part of the world is missing",
        &["The app isn't whole. Get it anew."],
    ),
    (
        &["nothing new has come"],
        "The world stopped loading",
        &[
            "Close other programs that draw a lot.",
            "Start again.",
            AGAIN,
        ],
    ),
    (
        &[crate::window::STILL],
        "The picture stopped",
        &[
            "It goes on by itself if the graphics card answers again.",
            "Start again.",
            AGAIN,
        ],
    ),
];
const STOPPED: Fault = (&[], "The engine stopped", &["Start again.", AGAIN]);

impl Trouble {
    pub fn new(why: String, report: String) -> Trouble {
        Trouble {
            why,
            report,
            is_copied: false,
        }
    }
    pub fn title(&self) -> &'static str {
        self.fault().1
    }
    fn fault(&self) -> &'static Fault {
        let fits = |f: &&Fault| f.0.iter().any(|sign| self.why.contains(sign));
        FAULTS.iter().find(fits).unwrap_or(&STOPPED)
    }

    pub fn show(&mut self, ui: &mut Ui) -> Option<Act> {
        let screen = ui.max_rect();
        let p = ui.painter().clone();
        p.rect_filled(screen, 0.0, glass(4, 8, 14, 0.75));
        let (_, title, help) = self.fault();
        let r = Rect::from_center_size(
            screen.center(),
            vec2(
                (screen.width() - 40.0).min(760.0),
                (screen.height() - 40.0).min(520.0),
            ),
        );
        look::panel(&p, r, 0.95);
        let inner = r.shrink(24.0);
        let mut y = inner.top();
        let mut say = |text: &str, t: Type, c: Color32, after: f32| {
            let g = look::laid(&p, text, t, c, inner.width());
            let tall = g.size().y;
            p.galley(pos2(inner.left(), y), g, c);
            y += tall + after;
        };
        say(title, wide(26.0, 0.02), AMBER, 14.0);
        for (i, h) in help.iter().enumerate() {
            say(&format!("{}. {h}", i + 1), PLAIN, TEXT, 6.0);
        }
        let low = inner.bottom() - 44.0;
        let details = Rect::from_min_max(
            pos2(inner.left(), y + 12.0),
            pos2(inner.right(), low - 14.0),
        );
        look::frame(&p, details, 1.0, line());
        let c = p.with_clip_rect(details.shrink(4.0));
        let t = Type(Face::Mono, 11.0, 0.0);
        let g = look::laid(&c, &self.report, t, dim(), details.width() - 20.0);
        c.galley(details.min + vec2(10.0, 8.0), g, dim());

        let mut act = None;
        let first = Rect::from_min_size(pos2(inner.left(), low), vec2(190.0, 44.0));
        if bright(ui, first, "START AGAIN", wide(20.0, 0.1)) {
            act = Some(Act::Restart);
        }
        let mut x = first.right() + 12.0;
        let copy = if self.is_copied {
            "Copied"
        } else {
            "Copy report"
        };
        for (text, does) in [(copy, Act::Copy(self.report.clone())), ("Quit", Act::Quit)] {
            let r = Rect::from_min_size(pos2(x, low), vec2(130.0, 44.0));
            x = r.right() + 12.0;
            let b = press(ui, r, id("trouble").with(does_name(&does)));
            if b.hovered() || b.has_focus() {
                p.rect_filled(r, 0.0, glass(143, 227, 255, 0.16));
            }
            look::frame(&p, r, 1.0, CYAN);
            look::text(&p, r.center(), MIDDLE, text, SMALL, CYAN);
            if b.clicked() {
                self.is_copied |= matches!(does, Act::Copy(_));
                act = Some(does);
            }
        }
        act
    }
}
fn does_name(a: &Act) -> &'static str {
    match a {
        Act::Copy(_) => "copy",
        _ => "quit",
    }
}

/// Which card stands open when somebody starts for the first time.
pub fn first_card(row: &[String]) -> Option<String> {
    row.iter().find(|k| *k == home()).or(row.first()).cloned()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_words_are_the_pages() {
        let menu = include_str!("../../../web/menu.js");
        let all = KEYS.iter().chain([&TOUR_KEY, &MENU_KEY]);
        for (keys, what) in all {
            let names: Vec<String> = keys.iter().map(|k| format!("\"{k}\"")).collect();
            let line = format!("[[{}], \"{what}\"]", names.join(", "));
            assert!(menu.contains(&line), "{line}");
        }
        // Not "Numbers in the corner": the page has three ways there, and this app only on and off.
        for text in [
            "Fly anywhere. Places far away load when you go there.",
            "Go to a zone",
            "Enter goes there, Esc resumes",
            "Where do you want to start?",
            "← → to choose, Enter to play",
            "Starts once everything is here",
            "Ready to fly",
            FINER,
            "Fly by itself",
            "Controls",
            "Settings",
            "You are here",
            "Go there",
            "Mouse speed",
            "Music",
            "Your name, over your head",
            "Walk as",
            "Automatic: the spirit on the roads, and in a zone its hero: ",
            "Credits",
        ] {
            assert!(menu.contains(text), "{text}");
        }
        let faults = include_str!("../../../web/loading.js");
        for i in [0, 1, 2, 3] {
            assert!(faults.contains(FAULTS[i].1), "{}", FAULTS[i].1);
        }
    }

    #[test]
    fn trouble_finds_its_help() {
        let say = |why: &str| Trouble::new(why.into(), String::new()).fault().1;
        let lost = "The graphics card was lost 4 times: gone.";
        assert_eq!(say(lost), "The graphics card went away again and again");
        assert_eq!(say("nobody knows this"), "The engine stopped");
        assert_eq!(say(crate::window::STILL), "The picture stopped");
        assert_eq!(say(&crate::ui::silent()), "The world stopped loading");
    }

    #[test]
    fn the_village_opens_first() {
        let row = ["nalati", "village"].map(String::from);
        assert_eq!(first_card(&row), Some("village".into()));
        assert_eq!(first_card(&row[..1]), Some("nalati".into()));
    }
}
