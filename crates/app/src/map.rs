//! The map, as in the page (`web/map.js`): a small round one while one flies or walks, and with M the
//! whole world, where a click takes one.

use std::f32::consts::TAU;

use egui::epaint::{PathShape, Vertex};
use egui::{
    Align2, Color32, Context, CursorIcon, Id, Key, Mesh, Painter, Pos2, Rect, Sense, Shape, Stroke,
    TextureId, Ui, Vec2, pos2, vec2,
};

use crate::lands::{CELL, Cell, HALF, Lands, Place, facts, name_of, turned};
use crate::look::{self, AMBER, CYAN, Face, PLAIN, Pictures, TEXT, Type, glass};

/// The roads between zones: as wide, with such a roundabout and such ways in. Metres.
const ROAD: f64 = 14.0;
const ROUND: f64 = 15.0;
const ISLAND: f64 = 6.5;
const GATES: [[[f64; 2]; 2]; 4] = [
    [[-281.0, 0.0], [-249.0, 0.0]],
    [[249.0, 0.0], [281.0, 0.0]],
    [[0.0, -281.0], [0.0, -249.0]],
    [[0.0, 249.0], [0.0, 281.0]],
];
/// Metres from the middle of the small map to its edge, in the air and on foot.
const FAR: f32 = 560.0;
const NEAR: f32 = 300.0;
/// Points: from here on a zone shows its roads and its name, and from here on a click means a spot and
/// not the zone.
const NAMED: f64 = 92.0;
const EXACT: f64 = 48.0;
/// A zone smaller than the first begins to melt into its one colour, and from the second on it is only that.
const MELTS: f64 = 110.0;
const MELTED: f64 = 44.0;
/// So many zones the big map shows from left to right when it is first opened, but none smaller than that.
const ACROSS: f64 = 7.0;
const SMALLEST: f64 = 110.0;
/// Points for a metre, at most.
const NEAREST: f64 = 1.7;
const GLIDE: f64 = 0.26;

const SEA: Color32 = Color32::from_rgb(8, 18, 28);
const WAY: Color32 = Color32::from_rgb(0xd5, 0xdd, 0xe0);
const GREEN: Color32 = Color32::from_rgb(0x5d, 0x7a, 0x55);
const INK: Color32 = Color32::from_rgb(5, 18, 28);
fn rim() -> Color32 {
    glass(8, 16, 26, 0.62)
}

/// Where the player is.
#[derive(Clone, Copy, Debug, Default)]
pub struct Me {
    pub cell: Cell,
    /// In metres from the middle of the world.
    pub at: [f64; 2],
    pub heading: f64,
    pub on_foot: bool,
    /// How many are here, with the player. Less than nobody if the server lets this program not in: see `word`.
    pub people: i32,
}

fn plain(kind: &str) -> Color32 {
    let [r, g, b] = facts(kind).colour;
    Color32::from_rgb(r, g, b)
}
/// What stands under the small map about other people.
fn word(people: i32) -> Option<String> {
    Some(match people {
        // An older program and a newer server, or the other way round.
        -1 => "update to see others".into(),
        -2 => "too many people".into(),
        2.. => format!("{people} people here"),
        _ => return None,
    })
}
/// The corners of a picture, in the order of a square's: turned by quarters, anti-clockwise from above.
fn picture_corners(turn: u8) -> [Pos2; 4] {
    let all = [
        pos2(0.0, 0.0),
        pos2(1.0, 0.0),
        pos2(1.0, 1.0),
        pos2(0.0, 1.0),
    ];
    [0, 1, 2, 3].map(|i| all[(i + usize::from(turn)) % 4])
}

fn arrow(p: &Painter, at: Pos2, heading: f32, size: f32) {
    let (s, c) = (-heading).sin_cos();
    let to = |x: f32, y: f32| at + vec2(x * c - y * s, x * s + y * c) * size;
    let [tip, right, notch, left] = [to(0.0, -1.0), to(0.72, 0.8), to(0.0, 0.42), to(-0.72, 0.8)];
    let edge = Stroke::new(size * 0.42, INK);
    p.add(PathShape::closed_line(vec![tip, right, notch, left], edge));
    for half in [[tip, right, notch], [tip, notch, left]] {
        p.add(Shape::convex_polygon(half.to_vec(), CYAN, Stroke::NONE));
    }
}

// The small one.

/// Points of its ground, and how far its middle is from the picture's right and upper edges.
const RADIUS: f32 = 86.0;
const FROM_EDGE: Vec2 = vec2(20.0 + RADIUS, 44.0 + RADIUS);
/// The circle's edge is cut into so many.
const EDGES: usize = 64;

/// Triangles cut off at the edge of a circle round 0, and then put where the circle is.
struct Disc {
    middle: Pos2,
    mesh: Mesh,
}
impl Disc {
    fn new(middle: Pos2, image: TextureId) -> Disc {
        let mesh = Mesh::with_texture(image);
        Disc { middle, mesh }
    }
    /// A convex shape, its corners from the circle's middle.
    fn add(&mut self, corners: [(Vec2, Pos2); 4], colour: Color32) {
        let mut shape: Vec<(Vec2, Pos2)> = corners.to_vec();
        if corners.iter().any(|c| c.0.length_sq() > RADIUS * RADIUS) {
            for i in 0..EDGES {
                let out = Vec2::angled(TAU * i as f32 / EDGES as f32);
                // How far inside of this edge.
                let deep = |c: &(Vec2, Pos2)| RADIUS - c.0.dot(out);
                if shape.iter().all(|c| deep(c) >= 0.0) {
                    continue;
                }
                let mut left = Vec::with_capacity(shape.len() + 2);
                for (n, a) in shape.iter().enumerate() {
                    let b = &shape[(n + 1) % shape.len()];
                    let (da, db) = (deep(a), deep(b));
                    if da >= 0.0 {
                        left.push(*a);
                    }
                    if (da >= 0.0) != (db >= 0.0) {
                        let part = da / (da - db);
                        left.push((a.0 + (b.0 - a.0) * part, a.1 + (b.1 - a.1) * part));
                    }
                }
                shape = left;
                if shape.len() < 3 {
                    return;
                }
            }
        }
        let from = self.mesh.vertices.len() as u32;
        self.mesh
            .vertices
            .extend(shape.iter().map(|(at, uv)| Vertex {
                pos: self.middle + *at,
                uv: *uv,
                color: colour,
            }));
        for n in 1..shape.len() as u32 - 1 {
            self.mesh.add_triangle(from, from + n, from + n + 1);
        }
    }
    /// A piece of a road.
    fn stroke(&mut self, a: Vec2, b: Vec2, wide: f32, colour: Color32) {
        let along = (b - a).normalized() * wide * 0.5;
        let aside = along.rot90();
        // A little longer, so that no gap opens in a bend.
        let (a, b) = (a - along * 0.6, b + along * 0.6);
        let uv = egui::epaint::WHITE_UV;
        self.add(
            [
                (a + aside, uv),
                (b + aside, uv),
                (b - aside, uv),
                (a - aside, uv),
            ],
            colour,
        );
    }
}

#[derive(Default)]
pub struct Small {
    /// Metres from the middle to the edge, now.
    reach: f32,
}
impl Small {
    /// Up is what lies ahead, so left on it is left on the screen, and a small N says where north is.
    pub fn show(&mut self, p: &Painter, screen: Rect, lands: &Lands, me: &Me, pics: &mut Pictures) {
        let wanted = if me.on_foot { NEAR } else { FAR };
        let is_there = self.reach == 0.0 || (wanted - self.reach).abs() < 1.0;
        self.reach = if is_there {
            wanted
        } else {
            self.reach + (wanted - self.reach) * 0.1
        };
        let middle = pos2(screen.right() - FROM_EDGE.x, screen.top() + FROM_EDGE.y);
        p.circle_filled(middle, RADIUS + 2.0, glass(6, 14, 22, 0.9));
        let k = f64::from(RADIUS / self.reach);
        let (s, c) = me.heading.sin_cos();
        let to = |[x, z]: [f64; 2]| {
            let (x, z) = ((x - me.at[0]) * k, (z - me.at[1]) * k);
            vec2((x * c - z * s) as f32, (x * s + z * c) as f32)
        };
        let half = CELL as f32 * k as f32 * std::f32::consts::FRAC_1_SQRT_2;
        let near = |cell: Cell| {
            let middle = to(cell.map(|v| f64::from(v) * CELL));
            middle.length() < RADIUS + half
        };
        let around = (-1..=1).flat_map(|z| (-1..=1).map(move |x| [x, z]));
        let cells: Vec<Cell> = around
            .map(|[x, z]| [me.cell[0] + x, me.cell[1] + z])
            .filter(|cell| near(*cell))
            .collect();
        for cell in &cells {
            let Some(kind) = lands.at(*cell) else {
                continue;
            };
            let [x, z] = cell.map(|v| f64::from(v) * CELL);
            let square = [[-HALF, -HALF], [HALF, -HALF], [HALF, HALF], [-HALF, HALF]];
            let square = square.map(|[dx, dz]| to([x + dx, z + dz]));
            let wide = CELL as f32 * k as f32 * p.pixels_per_point();
            let picture = pics.get(p.ctx(), &format!("above-{kind}"), false);
            let (image, tint) = match picture {
                Some(there) => (there.at(wide), Color32::WHITE),
                None => (TextureId::default(), plain(kind)),
            };
            let uv = match picture {
                Some(_) => picture_corners(lands.turn_at(*cell)),
                None => [egui::epaint::WHITE_UV; 4],
            };
            let mut disc = Disc::new(middle, image);
            disc.add([0, 1, 2, 3].map(|i| (square[i], uv[i])), tint);
            p.add(Shape::mesh(disc.mesh));
        }
        let mut disc = Disc::new(middle, TextureId::default());
        for (colour, more) in [(rim(), 1.5f32), (WAY, 0.0)] {
            for cell in &cells {
                let Some(kind) = lands.at(*cell) else {
                    continue;
                };
                let turn = -i32::from(lands.turn_at(*cell));
                let [x, z] = cell.map(|v| f64::from(v) * CELL);
                let put = |at: [f64; 2]| {
                    let [dx, dz] = turned(turn, at);
                    to([x + dx, z + dz])
                };
                let f = facts(kind);
                let own = f.roads.iter().flat_map(|(wide, lines)| lines.iter().map(|l| (*wide, &l[..])));
                for (wide, road) in own.chain(GATES.iter().map(|g| (f.wide, &g[..]))) {
                    let wide = ((wide * 0.6 * k) as f32).max(1.4) + more;
                    for two in road.windows(2) {
                        disc.stroke(put(two[0]), put(two[1]), wide, colour);
                    }
                }
                let wide = ((ROAD * k) as f32).max(2.0) + more;
                let square = [[-HALF, -HALF], [HALF, -HALF], [HALF, HALF], [-HALF, HALF]];
                let square = square.map(|[dx, dz]| to([x + dx, z + dz]));
                for i in 0..4 {
                    disc.stroke(square[i], square[(i + 1) % 4], wide, colour);
                }
            }
        }
        p.add(Shape::mesh(disc.mesh));
        p.circle_stroke(
            middle,
            RADIUS + 0.5,
            Stroke::new(3.0, glass(6, 14, 22, 0.9)),
        );
        p.circle_stroke(
            middle,
            RADIUS + 2.5,
            Stroke::new(1.0, glass(143, 227, 255, 0.45)),
        );
        arrow(p, middle, 0.0, 10.0);
        let north = middle + vec2(s as f32, -c as f32) * RADIUS;
        p.circle_filled(north, 9.0, Color32::from_rgb(6, 16, 26));
        let sign = Type(Face::Wide, 13.0, 0.0);
        look::text(p, north, Align2::CENTER_CENTER, "N", sign, CYAN);
        let Some(kind) = lands.at(me.cell) else {
            return;
        };
        let plate = |y: f32, high: f32, says: &str, t: Type, c: Color32| {
            let g = look::laid(p, says, t, c, f32::INFINITY);
            let wide = (g.size().x + 14.0).min(192.0);
            let r = Rect::from_center_size(pos2(middle.x, y + high * 0.5), vec2(wide, high));
            p.rect_filled(r, 0.0, glass(6, 14, 22, 0.78));
            p.galley(r.center() - g.size() * 0.5, g, c);
        };
        let low = middle.y + RADIUS + 8.0;
        let name = name_of(kind).to_uppercase();
        plate(low, 21.0, &name, Type(Face::Wide, 14.0, 0.1), TEXT);
        if let Some(who) = word(me.people) {
            plate(low - 20.0, 17.0, &who, Type(Face::Wide, 12.5, 0.0), CYAN);
        }
    }
}

// The big one.

/// The middle of the picture in the world's metres, and points for a metre.
#[derive(Clone, Copy, Debug, PartialEq)]
struct View {
    x: f64,
    z: f64,
    k: f64,
}

/// What the player wants from the map.
pub enum Wish {
    Close,
    Go(Place),
}

#[derive(Default)]
pub struct Big {
    view: Option<View>,
    /// From where to where it goes, and since when.
    aim: Option<(View, View, f64)>,
    chosen: Option<Place>,
}

const WINDS: [&str; 8] = [
    "north",
    "north-east",
    "east",
    "south-east",
    "south",
    "south-west",
    "west",
    "north-west",
];

impl Big {
    /// With the player in the middle, and later as near as it was left.
    pub fn open(&mut self, me: &Me) {
        (self.chosen, self.aim) = (None, None);
        let k = self.view.map_or(0.0, |v| v.k);
        let [x, z] = me.at;
        self.view = Some(View { x, z, k });
    }

    fn first(screen: Rect) -> f64 {
        (f64::from(screen.width()) / ACROSS).max(SMALLEST) / CELL
    }
    fn hold(v: View, screen: Rect, lands: &Lands) -> View {
        let [w, h] = [screen.width(), screen.height()].map(f64::from);
        let whole = f64::from(lands.side()) * CELL;
        let least = (w.min(h) / whole * 0.94).min(NEAREST);
        let k = v.k.clamp(least, NEAREST);
        // The world never leaves the picture, and stands in the middle where all of it fits.
        let side = whole / 2.0;
        let room = |long: f64| (side - long / 2.0 / k + (120.0 / k).min(side)).max(0.0);
        View {
            k,
            x: v.x.clamp(-room(w), room(w)),
            z: v.z.clamp(-room(h), room(h)),
        }
    }
    fn glide(&mut self, to: View, screen: Rect, lands: &Lands, now: f64) {
        if let Some(from) = self.view {
            self.aim = Some((from, Self::hold(to, screen, lands), now));
        }
    }
    /// Closer by a factor, and the place under `at` stays where it is.
    fn zoomed(
        &self,
        by: f64,
        at: Pos2,
        screen: Rect,
        lands: &Lands,
        is_soft: bool,
    ) -> Option<View> {
        let from = self.aim.filter(|_| is_soft).map(|a| a.1).or(self.view)?;
        let k = Self::hold(
            View {
                k: from.k * by,
                ..from
            },
            screen,
            lands,
        )
        .k;
        let off = at - screen.center();
        let more = 1.0 / from.k - 1.0 / k;
        Some(View {
            k,
            x: from.x + f64::from(off.x) * more,
            z: from.z + f64::from(off.y) * more,
        })
    }
    /// What a click there means: a spot, or from high up the zone.
    fn place_at(v: View, at: Pos2, screen: Rect, lands: &Lands) -> Option<Place> {
        let off = at - screen.center();
        let spot = [v.x + f64::from(off.x) / v.k, v.z + f64::from(off.y) / v.k];
        let cell = spot.map(|m| (m / CELL).round() as i32);
        let exact = v.k * CELL >= EXACT;
        Some(Place {
            cell,
            kind: lands.at(cell)?.into(),
            exact,
            at: if exact {
                spot
            } else {
                cell.map(|c| f64::from(c) * CELL)
            },
        })
    }

    pub fn show(
        &mut self,
        ui: &mut Ui,
        lands: &Lands,
        me: &Me,
        pics: &mut Pictures,
    ) -> Option<Wish> {
        let screen = ui.max_rect();
        let now = ui.input(|i| i.time);
        let mut v = self.view?;
        if v.k == 0.0 {
            v.k = Self::first(screen);
        }
        v = Self::hold(v, screen, lands);
        if let Some((from, to, since)) = self.aim {
            let t = ((now - since) / GLIDE).clamp(0.0, 1.0);
            let s = 1.0 - (1.0 - t).powi(3);
            let k = from.k * (to.k / from.k).powf(s);
            // The middle goes as the zoom does, so that the place under the mouse stays there.
            let share = if (to.k - from.k).abs() < 1e-6 {
                s
            } else {
                (1.0 / from.k - 1.0 / k) / (1.0 / from.k - 1.0 / to.k)
            };
            v = View {
                k,
                x: from.x + (to.x - from.x) * share,
                z: from.z + (to.z - from.z) * share,
            };
            if t >= 1.0 {
                self.aim = None;
            }
            ui.ctx().request_repaint();
        }
        self.view = Some(v);
        let mut wish = None;
        let ground = ui.interact(screen, Id::unique("map"), Sense::click_and_drag());
        let under = ground.hover_pos().filter(|_| ground.hovered());
        if ground.dragged() {
            let by = ground.drag_delta();
            self.aim = None;
            let to = View {
                x: v.x - f64::from(by.x) / v.k,
                z: v.z - f64::from(by.y) / v.k,
                ..v
            };
            v = Self::hold(to, screen, lands);
            self.view = Some(v);
        }
        if let Some(at) = ground.interact_pointer_pos() {
            if ground.double_clicked() {
                if let Some(to) = self.zoomed(2.5, at, screen, lands, true) {
                    self.glide(to, screen, lands, now);
                }
            } else if ground.clicked() {
                self.chosen = Self::place_at(v, at, screen, lands);
            }
        }
        let (scroll, pinch) = ui.input(|i| (i.smooth_scroll_delta().y, i.zoom_delta()));
        let by = f64::from(pinch) * (f64::from(scroll.clamp(-240.0, 240.0)) * 0.0044).exp();
        if by != 1.0
            && let Some(at) = under
            && let Some(to) = self.zoomed(by, at, screen, lands, false)
        {
            self.aim = None;
            v = Self::hold(to, screen, lands);
            self.view = Some(v);
        }
        let hand = if ground.dragged() {
            CursorIcon::Grabbing
        } else {
            CursorIcon::Crosshair
        };
        let ground = ground.on_hover_cursor(hand);
        let p = ui.painter().clone();
        paint(&p, screen, v, lands, me, self.chosen.as_ref(), pics);

        // The keys of the page.
        let is = |k: Key| ui.input(|i| i.key_pressed(k));
        if is(Key::Escape) || is(Key::M) {
            wish = Some(Wish::Close);
        }
        let mut step = Vec2::ZERO;
        for (key, by) in [
            (Key::ArrowLeft, vec2(-1.0, 0.0)),
            (Key::ArrowRight, vec2(1.0, 0.0)),
            (Key::ArrowUp, vec2(0.0, -1.0)),
            (Key::ArrowDown, vec2(0.0, 1.0)),
        ] {
            if is(key) {
                step += by;
            }
        }
        if step != Vec2::ZERO {
            let from = self.aim.map_or(v, |a| a.1);
            let to = View {
                x: from.x + f64::from(step.x) * 120.0 / v.k,
                z: from.z + f64::from(step.y) * 120.0 / v.k,
                ..from
            };
            self.glide(to, screen, lands, now);
        }
        let mut closer = None;
        if is(Key::Equals) || is(Key::Plus) {
            closer = Some(1.5);
        } else if is(Key::Minus) {
            closer = Some(1.0 / 1.5);
        }

        // The head, and the buttons.
        let head = Type(Face::Wide, 34.0, 0.1);
        let g = look::laid(&p, "MAP", head, TEXT, f32::INFINITY);
        let r = Rect::from_min_size(screen.min + vec2(36.0, 34.0), g.size() + vec2(32.0, 6.0));
        p.rect_filled(r, 0.0, glass(6, 10, 18, 0.84));
        p.galley(r.min + vec2(16.0, 3.0), g, TEXT);
        let right = screen.right() - 36.0;
        let close = Rect::from_min_size(pos2(right - 84.0, screen.top() + 34.0), vec2(84.0, 46.0));
        if key(ui, close, "Close", PLAIN, "Close the map") {
            wish = Some(Wish::Close);
        }
        let low = screen.bottom() - 36.0;
        let tool = |n: f32| {
            let top = low - 46.0 * 3.0 - 2.0 + 47.0 * n;
            Rect::from_min_size(pos2(right - 46.0, top), vec2(46.0, 46.0))
        };
        let sign = Type(Face::Mono, 24.0, 0.0);
        if key(ui, tool(0.0), "+", sign, "Zoom in") {
            closer = Some(2.0);
        }
        if key(ui, tool(1.0), "\u{2212}", sign, "Zoom out") {
            closer = Some(0.5);
        }
        if key(ui, tool(2.0), "", sign, "Show where I am") {
            let [x, z] = me.at;
            let k = v.k.max(Self::first(screen));
            self.glide(View { x, z, k }, screen, lands, now);
        }
        arrow(&p, tool(2.0).center(), 0.0, 9.0);
        if let Some(by) = closer
            && let Some(to) = self.zoomed(by, screen.center(), screen, lands, true)
        {
            self.glide(to, screen, lands, now);
        }

        let hovers = under.filter(|_| !ground.dragged());
        let hovers = hovers.and_then(|at| Self::place_at(v, at, screen, lands));
        let is_enter = ui.input(|i| i.key_pressed(Key::Enter));
        if self.card(ui, screen, lands, me, hovers) || (is_enter && self.chosen.is_some()) {
            wish = self.chosen.clone().map(Wish::Go);
        } else if is_enter {
            self.chosen = Self::place_at(v, screen.center(), screen, lands);
        }
        wish
    }

    /// The chosen place, or the one under the mouse, or where one is. True if one wants to go there.
    fn card(
        &self,
        ui: &mut Ui,
        screen: Rect,
        lands: &Lands,
        me: &Me,
        under: Option<Place>,
    ) -> bool {
        let own = Place {
            cell: me.cell,
            kind: lands.at(me.cell).unwrap_or_default().into(),
            exact: true,
            at: me.at,
        };
        let is_me = self.chosen.is_none() && under.is_none();
        let place = self.chosen.clone().or(under).unwrap_or(own);
        let what = match () {
            () if self.chosen.is_some() => "Chosen",
            () if is_me => "You are here",
            () => "Under the pointer",
        };
        let name = match &place.kind[..] {
            "" => "Nothing".into(),
            kind => name_of(kind).to_uppercase(),
        };
        let cell = format!("{} {}", place.cell[0], place.cell[1]);
        let facts = if is_me {
            format!("{cell} · click a place to go there")
        } else {
            format!("{cell} · {} of you", way_to(me.at, place.at))
        };
        let high = if self.chosen.is_some() { 162.0 } else { 99.0 };
        let low = pos2(screen.left() + 36.0, screen.bottom() - 36.0);
        let r = Rect::from_min_max(pos2(low.x, low.y - high), pos2(low.x + 350.0, low.y));
        // The map under it doesn't get this click.
        ui.interact(r, Id::unique("map card"), Sense::click_and_drag());
        let p = ui.painter().clone();
        look::panel(&p, r, 0.88);
        let (x, top) = (r.left() + 20.0, r.top() + 13.0);
        let left = Align2::LEFT_TOP;
        look::text(&p, pos2(x, top), left, what, PLAIN, look::dim());
        let title = Type(Face::Wide, 28.0, 0.08);
        look::text(&p, pos2(x, top + 18.0), left, &name, title, TEXT);
        look::text(&p, pos2(x, top + 54.0), left, &facts, PLAIN, look::dim());
        if self.chosen.is_none() {
            return false;
        }
        let go = Rect::from_min_max(pos2(x, r.bottom() - 66.0), r.max - vec2(20.0, 16.0));
        bright(ui, go, "GO HERE", Type(Face::Wide, 22.0, 0.12))
    }
}

/// `420 m north-east`
fn way_to(from: [f64; 2], to: [f64; 2]) -> String {
    let (dx, dz) = (to[0] - from[0], to[1] - from[1]);
    let far = dx.hypot(dz);
    let eighth = (dx.atan2(-dz) / std::f64::consts::FRAC_PI_4).round() as i32;
    let wind = WINDS[eighth.rem_euclid(8) as usize];
    if far < 1000.0 {
        format!("{:.0} m {wind}", (far / 10.0).round() * 10.0)
    } else {
        format!("{:.1} km {wind}", far / 1000.0)
    }
}

/// A square button of dark glass. True when it was pressed.
fn key(ui: &mut Ui, r: Rect, sign: &str, t: Type, says: &str) -> bool {
    let b = ui.interact(r, Id::unique(says), Sense::click());
    let b = b.on_hover_cursor(CursorIcon::PointingHand);
    let p = ui.painter();
    let ground = if b.hovered() {
        glass(20, 44, 62, 0.94)
    } else {
        glass(6, 10, 18, 0.84)
    };
    p.rect_filled(r, 0.0, ground);
    let is_marked = b.has_focus();
    look::frame(
        p,
        r,
        if is_marked { 2.0 } else { 1.0 },
        if is_marked { CYAN } else { look::line() },
    );
    look::text(p, r.center(), Align2::CENTER_CENTER, sign, t, CYAN);
    b.clicked()
}
/// The button that one can't miss.
pub fn bright(ui: &mut Ui, r: Rect, says: &str, t: Type) -> bool {
    let b = ui.interact(r, Id::unique(says), Sense::click());
    let b = b.on_hover_cursor(CursorIcon::PointingHand);
    let p = ui.painter();
    look::shade_down(p, r, look::BRIGHT);
    if b.hovered() || b.has_focus() {
        look::frame(p, r.expand(3.0), 2.0, Color32::from_rgb(0xea, 0xf8, 0xff));
    }
    look::text(p, r.center(), Align2::CENTER_CENTER, says, t, look::NAVY);
    b.clicked()
}

fn paint(
    p: &Painter,
    screen: Rect,
    v: View,
    lands: &Lands,
    me: &Me,
    chosen: Option<&Place>,
    pics: &mut Pictures,
) {
    let (ctx, scale): (&Context, f32) = (p.ctx(), p.pixels_per_point());
    p.rect_filled(screen, 0.0, SEA);
    let middle = screen.center();
    let at = |[x, z]: [f64; 2]| middle + vec2(((x - v.x) * v.k) as f32, ((z - v.z) * v.k) as f32);
    // On whole pixels, so that no line stays open between two zones.
    let edge = |x: i32, z: i32| {
        let to = at([f64::from(x) * CELL - HALF, f64::from(z) * CELL - HALF]);
        pos2((to.x * scale).round(), (to.y * scale).round()) / scale
    };
    let cell = CELL * v.k;
    let seen = |mid: f64, long: f32, by: f64| {
        let end = mid + by * f64::from(long) / 2.0 / v.k;
        (((end + HALF) / CELL).floor() as i32).clamp(-lands.half, lands.half)
    };
    let (w, h) = (screen.width(), screen.height());
    let (x0, x1) = (seen(v.x, w, -1.0), seen(v.x, w, 1.0));
    let (z0, z1) = (seen(v.z, h, -1.0), seen(v.z, h, 1.0));
    let cells = || (z0..=z1).flat_map(move |z| (x0..=x1).map(move |x| [x, z]));
    let shown = ((cell - MELTED) / (MELTS - MELTED)).clamp(0.0, 1.0) as f32;
    let mut ground = Mesh::default();
    let mut tops = Vec::new();
    for [x, z] in cells() {
        let Some(kind) = lands.at([x, z]) else {
            continue;
        };
        let r = Rect::from_min_max(edge(x, z), edge(x + 1, z + 1));
        ground.add_colored_rect(r, plain(kind));
        if shown == 0.0 {
            continue;
        }
        let Some(there) = pics.get(ctx, &format!("above-{kind}"), false) else {
            continue;
        };
        let mut m = Mesh::with_texture(there.at(r.width() * scale));
        let corners = [
            r.left_top(),
            r.right_top(),
            r.right_bottom(),
            r.left_bottom(),
        ];
        let uvs = picture_corners(lands.turn_at([x, z]));
        for (pos, uv) in corners.into_iter().zip(uvs) {
            let color = Color32::WHITE.gamma_multiply(shown);
            m.vertices.push(Vertex { pos, uv, color });
        }
        m.add_triangle(0, 1, 2);
        m.add_triangle(0, 2, 3);
        tops.push(Shape::mesh(m));
    }
    p.add(Shape::mesh(ground));
    p.extend(tops);

    // The roads between the zones, and near by those in them.
    let whole = lands.half as f64 * CELL + HALF;
    let (low, high) = (at([-whole, -whole]), at([whole, whole]));
    let net = |wide: f32, colour: Color32| {
        let s = Stroke::new(wide, colour);
        for x in x0..=x1 + 1 {
            let x = at([f64::from(x) * CELL - HALF, 0.0]).x;
            p.vline(x, low.y.max(screen.top())..=high.y.min(screen.bottom()), s);
        }
        for z in z0..=z1 + 1 {
            let z = at([0.0, f64::from(z) * CELL - HALF]).y;
            p.hline(low.x.max(screen.left())..=high.x.min(screen.right()), z, s);
        }
    };
    let k = v.k as f32;
    if cell < NAMED {
        let alpha = (cell / 90.0).clamp(0.16, 0.6) as f32;
        net((ROAD as f32 * k).max(0.75), glass(5, 12, 20, alpha));
    } else {
        let wide = (ROAD as f32 * k).max(2.0);
        let crossings = || {
            let all = (z0..=z1 + 1).flat_map(|z| (x0..=x1 + 1).map(move |x| [x, z]));
            all.map(|c| at(c.map(|v| f64::from(v) * CELL - HALF)))
        };
        for (colour, more) in [(rim(), (1.6 * k).max(1.5)), (WAY, 0.0)] {
            for c in cells() {
                let Some(kind) = lands.at(c) else {
                    continue;
                };
                let f = facts(kind);
                let turn = -i32::from(lands.turn_at(c));
                let put = |wide: f64, r: &[[f64; 2]]| {
                    let one = |to: &[f64; 2]| {
                        let [x, z] = turned(turn, *to);
                        at([f64::from(c[0]) * CELL + x, f64::from(c[1]) * CELL + z])
                    };
                    let own = Stroke::new((wide as f32 * 0.6 * k).max(1.4) + more, colour);
                    p.line(r.iter().map(one).collect(), own);
                };
                f.roads.iter().for_each(|(wide, lines)| lines.iter().for_each(|l| put(*wide, l)));
                GATES.iter().for_each(|g| put(f.wide, g));
            }
            net(wide + more, colour);
            let round = (ROUND as f32 * k).max(wide * 0.8) + more / 2.0;
            for c in crossings() {
                p.circle_filled(c, round, colour);
            }
        }
        if ROUND as f32 * k >= 5.0 {
            for c in crossings() {
                p.circle_filled(c, ISLAND as f32 * k, GREEN);
            }
        }
        let size = (cell / 9.0).clamp(12.0, 22.0) as f32;
        let dark = glass(4, 10, 16, 0.5);
        for c in cells() {
            let Some(kind) = lands.at(c) else {
                continue;
            };
            let [x, z] = c.map(|v| f64::from(v) * CELL);
            let to = at([x, z - HALF * 0.62]);
            let t = Type(Face::Wide, size, 0.0);
            let name = name_of(kind).to_uppercase();
            for i in 0..8 {
                let by = Vec2::angled(TAU * i as f32 / 8.0) * size * 0.11;
                look::text(p, to + by, Align2::CENTER_CENTER, &name, t, dark);
            }
            let bright = Color32::from_rgb(0xf2, 0xfb, 0xff);
            look::text(p, to, Align2::CENTER_CENTER, &name, t, bright);
        }
    }
    if let Some(c) = chosen {
        let to = at(c.at);
        for (wide, colour) in [(4.0, INK), (2.0, AMBER)] {
            let s = Stroke::new(wide, colour);
            if c.exact {
                p.circle_stroke(to, 9.0, s);
            } else {
                let half = (HALF as f32 * k).max(5.0);
                let r = Rect::from_center_size(to, Vec2::splat(half * 2.0));
                p.rect_stroke(r, 0.0, s, egui::epaint::StrokeKind::Middle);
            }
        }
        if c.exact {
            p.circle_filled(to, 3.0, AMBER);
        }
    }
    arrow(p, at(me.at), me.heading as f32, 12.0);
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::lands::tests::made_up;

    fn screen() -> Rect {
        Rect::from_min_size(Pos2::ZERO, vec2(1280.0, 800.0))
    }

    #[test]
    fn a_click_finds_its_place_and_a_zoom_keeps_it() {
        let lands = made_up();
        let mut big = Big::default();
        big.open(&Me::default());
        let k = Big::first(screen());
        let v = Big::hold(
            View {
                k,
                ..big.view.unwrap()
            },
            screen(),
            &lands,
        );
        big.view = Some(v);
        let here = Big::place_at(v, screen().center(), screen(), &lands).unwrap();
        assert_eq!((here.cell, here.exact), ([0, 0], true));
        let at = pos2(900.0, 300.0);
        let before = Big::place_at(v, at, screen(), &lands).unwrap();
        let near = big.zoomed(1.5, at, screen(), &lands, false).unwrap();
        let after = Big::place_at(near, at, screen(), &lands).unwrap();
        assert_eq!(before.cell, after.cell);
        assert!((before.at[0] - after.at[0]).abs() < 1e-3);
        // As far out as it goes, the whole world is seen.
        let far = Big::hold(View { k: 0.0, ..v }, screen(), &lands);
        assert!(far.k * CELL * 5.0 <= 800.0);
    }

    #[test]
    fn the_way_there() {
        assert_eq!(way_to([0.0, 0.0], [0.0, -423.0]), "420 m north");
        assert_eq!(way_to([0.0, 0.0], [2000.0, 2000.0]), "2.8 km south-east");
        assert_eq!(way_to([0.0, 0.0], [-1.0, 0.0]), "0 m west");
    }

    #[test]
    fn nothing_leaves_the_round_map() {
        let mut d = Disc::new(Pos2::ZERO, TextureId::default());
        let far = 400.0;
        let square = [[-far, -far], [far, -far], [far, far], [-far, far]];
        let uv = picture_corners(0);
        let corners = [0, 1, 2, 3].map(|i| (Vec2::from(square[i]), uv[i]));
        d.add(corners, Color32::WHITE);
        assert!(d.mesh.vertices.len() >= EDGES);
        for v in &d.mesh.vertices {
            let long = v.pos.to_vec2().length();
            assert!(long < RADIUS * 1.01 && long > RADIUS * 0.99, "{long}");
            // The picture isn't bent.
            assert!((v.uv.x - (v.pos.x + far) / far / 2.0).abs() < 1e-3);
        }
        let there = d.mesh.vertices.len();
        d.add(
            corners.map(|(at, uv)| (at + vec2(900.0, 0.0), uv)),
            Color32::WHITE,
        );
        assert_eq!(d.mesh.vertices.len(), there);
    }
}
