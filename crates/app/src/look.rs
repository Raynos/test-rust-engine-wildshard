//! How the menu and the map look: colours, letters and pictures, all as in the page (`web/menu.css`).
//! And the way from egui's shapes to triangles for `stand::Brush`.

use std::collections::HashMap;
use std::sync::Arc;

use egui::epaint::{ImageData, Primitive, StrokeKind};
use egui::text::{LayoutJob, TextFormat};
use egui::{
    Align2, Color32, Context, FontData, FontDefinitions, FontFamily, FontId, FullOutput, Galley,
    Mesh, Painter, Pos2, Rect, Shape, Stroke, TextureHandle, TextureId, TextureOptions, Vec2, pos2,
    vec2,
};
use stand::{Corner, Drawing, Image, Part};

/// Straight alpha, as in the style sheets.
pub fn glass(r: u8, g: u8, b: u8, alpha: f32) -> Color32 {
    Color32::from_rgba_unmultiplied(r, g, b, (alpha * 255.0).round() as u8)
}
pub const CYAN: Color32 = Color32::from_rgb(0x8f, 0xe3, 0xff);
pub const AMBER: Color32 = Color32::from_rgb(0xff, 0xcd, 0x73);
pub const TEXT: Color32 = Color32::from_rgb(0xe6, 0xf2, 0xf8);
pub const NAVY: Color32 = Color32::from_rgb(0x07, 0x14, 0x20);
pub fn dim() -> Color32 {
    glass(196, 220, 232, 0.78)
}
pub fn line() -> Color32 {
    glass(143, 227, 255, 0.3)
}
pub fn faint() -> Color32 {
    glass(143, 227, 255, 0.12)
}
/// The button that one can't miss, from its upper edge to its lower one.
pub const BRIGHT: [Color32; 2] = [
    Color32::from_rgb(0xc8, 0xf2, 0xff),
    Color32::from_rgb(0x9b, 0xe6, 0xff),
];

/// What the page's style sheets ask a Mac for: the first of these that is there.
const WIDE: [&str; 2] = [
    "/System/Library/Fonts/Supplemental/DIN Alternate Bold.ttf",
    "/System/Library/Fonts/Avenir Next Condensed.ttc",
];
const MONO: [&str; 3] = [
    "/System/Library/Fonts/SFNSMono.ttf",
    "/System/Library/Fonts/Menlo.ttc",
    "/System/Library/Fonts/Monaco.ttf",
];
const SERIF: &str = "serif";
const SERIF_BOLD: &str = "bold serif";
const SERIFS: [&str; 2] = [
    "/System/Library/Fonts/Supplemental/Georgia.ttf",
    "/System/Library/Fonts/Times.ttc",
];
const BOLD_SERIFS: [&str; 2] = [
    "/System/Library/Fonts/Supplemental/Georgia Bold.ttf",
    "/System/Library/Fonts/Times.ttc",
];
/// For signs that those two don't have.
const REST: [&str; 2] = [
    "/System/Library/Fonts/SFNS.ttf",
    "/System/Library/Fonts/Menlo.ttc",
];
/// And for the small house of who lives here, which the system's own font doesn't have either.
const SIGNS: [&str; 2] = [
    "/System/Library/Fonts/Menlo.ttc",
    "/System/Library/Fonts/Apple Symbols.ttf",
];

fn fonts() -> FontDefinitions {
    let mut all = FontDefinitions::empty();
    let mut add = |family: FontFamily, files: &[&str]| {
        let there = files
            .iter()
            .find_map(|f| Some((*f, std::fs::read(f).ok()?)));
        if let Some((name, bytes)) = there {
            let data = Arc::new(FontData::from_owned(bytes));
            all.font_data.insert(name.into(), data);
            all.families.entry(family).or_default().push(name.into());
        }
    };
    add(FontFamily::Proportional, &WIDE);
    add(FontFamily::Monospace, &MONO);
    add(FontFamily::Name(SERIF.into()), &SERIFS);
    add(FontFamily::Name(SERIF_BOLD.into()), &BOLD_SERIFS);
    add(FontFamily::Name(SERIF.into()), &REST);
    add(FontFamily::Name(SERIF_BOLD.into()), &REST);
    add(FontFamily::Proportional, &REST);
    add(FontFamily::Monospace, &REST);
    add(FontFamily::Proportional, &SIGNS);
    add(FontFamily::Monospace, &SIGNS);
    all
}

/// A context with the page's letters and colours.
pub fn context() -> Context {
    let ctx = Context::default();
    ctx.set_fonts(fonts());
    ctx.all_styles_mut(|s| {
        s.animation_time = 0.15;
        s.interaction.selectable_labels = false;
        s.visuals.override_text_color = Some(TEXT);
        s.visuals.selection.bg_fill = glass(143, 227, 255, 0.35);
        s.visuals.selection.stroke = Stroke::new(1.0, TEXT);
        s.visuals.text_cursor.stroke = Stroke::new(1.5, CYAN);
        s.spacing.item_spacing = Vec2::ZERO;
    });
    ctx
}

#[derive(Clone, Copy, PartialEq)]
pub enum Face {
    /// For names and headings.
    Wide,
    Mono,
    /// As in a book, for whom a zone lets speak like that.
    Serif,
    SerifBold,
}
/// A sort of letters: the face, points, and the space between two as a part of that.
#[derive(Clone, Copy)]
pub struct Type(pub Face, pub f32, pub f32);
pub const PLAIN: Type = Type(Face::Mono, 12.0, 0.0);

/// Text in lines no longer than `wide`.
pub fn laid(p: &Painter, text: &str, t: Type, colour: Color32, wide: f32) -> Arc<Galley> {
    let Type(face, size, space) = t;
    let family = match face {
        Face::Wide => FontFamily::Proportional,
        Face::Mono => FontFamily::Monospace,
        Face::Serif => FontFamily::Name(SERIF.into()),
        Face::SerifBold => FontFamily::Name(SERIF_BOLD.into()),
    };
    let format = TextFormat {
        font_id: FontId::new(size, family),
        extra_letter_spacing: space * size,
        color: colour,
        ..Default::default()
    };
    let mut job = LayoutJob::single_section(text.into(), format);
    job.wrap.max_width = wide;
    p.layout_job(job)
}
/// One line of text, and where it came to stand.
pub fn text(p: &Painter, at: Pos2, hold: Align2, text: &str, t: Type, c: Color32) -> Rect {
    let g = laid(p, text, t, c, f32::INFINITY);
    let to = hold.anchor_size(at, g.size());
    p.galley(to.min, g, c);
    to
}
/// The same with a soft dark edge, for text that stands right on the picture.
pub fn text_on_picture(p: &Painter, at: Pos2, says: &str, t: Type, c: Color32) -> Rect {
    let dark = glass(3, 8, 15, 0.22);
    for by in [[1.0, 1.0], [-1.0, 1.0], [0.0, 2.0], [0.0, -1.0], [2.0, 3.0]] {
        let at = at + Vec2::from(by) * (t.1 / 40.0).max(0.6);
        text(p, at, Align2::LEFT_TOP, says, t, dark);
    }
    text(p, at, Align2::LEFT_TOP, says, t, c)
}

/// A rectangle whose colour goes from its upper edge to its lower one.
pub fn shade_down(p: &Painter, r: Rect, [top, low]: [Color32; 2]) {
    four(p, r, [top, top, low, low]);
}
pub fn shade_right(p: &Painter, r: Rect, [left, right]: [Color32; 2]) {
    four(p, r, [left, right, left, right]);
}
fn four(p: &Painter, r: Rect, colours: [Color32; 4]) {
    let mut m = Mesh::default();
    let corners = [
        r.left_top(),
        r.right_top(),
        r.left_bottom(),
        r.right_bottom(),
    ];
    for (at, c) in corners.into_iter().zip(colours) {
        m.colored_vertex(at, c);
    }
    m.add_triangle(0, 1, 2);
    m.add_triangle(2, 1, 3);
    p.add(Shape::mesh(m));
}
pub fn frame(p: &Painter, r: Rect, width: f32, c: Color32) {
    p.rect_stroke(r, 0.0, Stroke::new(width, c), StrokeKind::Inside);
}
/// A dark panel with its shadow.
pub fn panel(p: &Painter, r: Rect, alpha: f32) {
    let shadow = egui::Shadow {
        offset: [0, 14],
        blur: 44,
        spread: 0,
        color: glass(0, 0, 0, 0.4),
    };
    p.add(shadow.as_shape(r, 0.0));
    p.rect_filled(r, 0.0, glass(6, 10, 18, alpha));
    frame(p, r, 1.0, line());
}

/// The page's pictures: in the program, so that one of them is there with the first picture.
macro_rules! pictures {
    ($($name:literal)*) => {
        fn file(name: &str) -> Option<&'static [u8]> {
            Some(match name {
                // The village's wide one is the loading screen's.
                "village-wide" => include_bytes!("../../../web/loading.webp"),
                $($name => include_bytes!(concat!("../../../web/menu/", $name, ".webp")),)*
                _ => return None,
            })
        }
        #[cfg(test)]
        const ALL: &[&str] = &["village-wide", $($name),*];
    };
}
pictures! {
    "brasscap" "brasscap-wide" "above-brasscap"
    "cratefall" "cratefall-wide" "above-cratefall"
    "driftwood" "driftwood-wide" "above-driftwood"
    "glowfen" "glowfen-wide" "above-glowfen"
    "mossgate" "mossgate-wide" "above-mossgate"
    "nalati" "nalati-wide" "above-nalati"
    "pine-hollow" "pine-hollow-wide" "above-pine-hollow"
    "signal-dunes" "signal-dunes-wide" "above-signal-dunes"
    "sky-reach" "sky-reach-wide" "above-sky-reach"
    "village" "above-village"
}

/// A picture that lies on the card: the largest first, then its halves, so that a small one doesn't flicker.
pub struct Picture {
    pub size: Vec2,
    halves: Vec<TextureHandle>,
}
impl Picture {
    /// The one to draw with so many pixels across.
    pub fn at(&self, pixels: f32) -> TextureId {
        let fits = |h: &&TextureHandle| h.resolution()[0] as f32 >= pixels * 0.9;
        let best = self.halves.iter().rev().find(fits);
        best.unwrap_or(&self.halves[0]).id()
    }
}

type Pixels = ([usize; 2], Vec<u8>);
fn unpacked(bytes: &[u8]) -> Option<Pixels> {
    let mut from = image_webp::WebPDecoder::new(std::io::Cursor::new(bytes)).ok()?;
    let (w, h) = from.dimensions();
    let mut raw = vec![0; from.output_buffer_size()?];
    from.read_image(&mut raw).ok()?;
    let rgba = if from.has_alpha() {
        raw
    } else {
        let three = raw.as_chunks::<3>().0;
        three
            .iter()
            .flat_map(|[r, g, b]| [*r, *g, *b, 255])
            .collect()
    };
    Some(([w as usize, h as usize], rgba))
}
/// Half as large each way.
fn halved(([w, h], from): &Pixels) -> Pixels {
    let (hw, hh) = (w / 2, h / 2);
    let mut to = Vec::with_capacity(hw * hh * 4);
    for y in 0..hh {
        for x in 0..hw {
            for c in 0..4 {
                let one = |dx, dy| u32::from(from[((y * 2 + dy) * w + x * 2 + dx) * 4 + c]);
                to.push(((one(0, 0) + one(1, 0) + one(0, 1) + one(1, 1) + 2) / 4) as u8);
            }
        }
    }
    ([hw, hh], to)
}

/// Those that somebody has asked for. They are unpacked on another thread.
#[derive(Default)]
pub struct Pictures {
    there: HashMap<String, Option<Picture>>,
    come: Vec<(String, std::sync::mpsc::Receiver<Vec<Pixels>>)>,
}
impl Pictures {
    /// None while it isn't there yet. `is_first`: waits for it.
    pub fn get(&mut self, ctx: &Context, name: &str, is_first: bool) -> Option<&Picture> {
        let is_asked = self.there.contains_key(name) || self.come.iter().any(|c| c.0 == name);
        if !is_asked {
            let Some(bytes) = file(name) else {
                self.there.insert(name.into(), None);
                return None;
            };
            // Those from above are drawn at every size.
            let least = if name.starts_with("above-") {
                32
            } else {
                usize::MAX
            };
            let (to, from) = std::sync::mpsc::channel();
            let ring = ctx.clone();
            std::thread::spawn(move || {
                let mut all: Vec<Pixels> = unpacked(bytes).into_iter().collect();
                while all.last().is_some_and(|p| p.0[0] / 2 >= least) {
                    all.extend(all.last().map(halved));
                }
                let _ = to.send(all);
                ring.request_repaint();
            });
            self.come.push((name.into(), from));
        }
        self.come.retain(|(name, from)| {
            let got = if is_first {
                from.recv().ok()
            } else {
                from.try_recv().ok()
            };
            let Some(all) = got else { return true };
            let size = all.first().map(|p| vec2(p.0[0] as f32, p.0[1] as f32));
            let halves = all.iter().map(|(size, rgba)| {
                let image = egui::ColorImage::from_rgba_unmultiplied(*size, rgba);
                ctx.load_texture(name, image, TextureOptions::LINEAR)
            });
            let halves = halves.collect();
            let one = size.map(|size| Picture { size, halves });
            self.there.insert(name.clone(), one);
            false
        });
        self.there.get(name)?.as_ref()
    }
}

/// Fills `to` with the picture and cuts off what is too much. `low`: which part of that is cut above.
pub fn cover(p: &Painter, to: Rect, picture: &Picture, low: f32, tint: Color32) {
    let scale = (to.width() / picture.size.x).max(to.height() / picture.size.y);
    let seen = to.size() / (picture.size * scale);
    let from = pos2((1.0 - seen.x) * 0.5, (1.0 - seen.y) * low);
    p.image(
        picture.halves[0].id(),
        to,
        Rect::from_min_size(from, seen),
        tint,
    );
}

fn number(id: TextureId) -> u64 {
    match id {
        TextureId::Managed(n) => n,
        TextureId::User(n) => n | 1 << 63,
    }
}

/// What egui wants drawn, as triangles. `size` is the picture's in pixels.
pub fn drawing(ctx: &Context, mut out: FullOutput, size: [u32; 2]) -> Drawing {
    let scale = out.pixels_per_point;
    let mut images = Vec::new();
    for (id, news) in std::mem::take(&mut out.textures_delta.set) {
        for d in news {
            let ImageData::Color(image) = &d.image;
            images.push(Image {
                id: number(id),
                at: d.pos.map(|p| p.map(|v| v as u32)),
                size: image.resolution().map(|v| v as u32),
                pixels: image.pixels().iter().flat_map(|c| c.to_array()).collect(),
            });
        }
    }
    let gone = std::mem::take(&mut out.textures_delta.free);
    let gone = gone.into_iter().map(number).collect();
    let edge = |v: f32, most: u32| (v * scale).round().clamp(0.0, most as f32) as u32;
    let mut parts = Vec::new();
    for c in ctx.tessellate(std::mem::take(&mut out.shapes), scale) {
        let Primitive::Mesh(m) = c.primitive else {
            continue;
        };
        let from = [
            edge(c.clip_rect.min.x, size[0]),
            edge(c.clip_rect.min.y, size[1]),
        ];
        let to = [
            edge(c.clip_rect.max.x, size[0]),
            edge(c.clip_rect.max.y, size[1]),
        ];
        parts.push(Part {
            clip: [
                from[0],
                from[1],
                to[0].saturating_sub(from[0]),
                to[1].saturating_sub(from[1]),
            ],
            image: number(m.texture_id),
            corners: m.vertices.iter().map(corner).collect(),
            indices: m.indices,
        });
    }
    Drawing {
        images,
        gone,
        points: size.map(|v| v as f32 / scale),
        parts,
    }
}
fn corner(v: &egui::epaint::Vertex) -> Corner {
    Corner {
        at: v.pos.into(),
        uv: v.uv.into(),
        colour: v.color.to_array(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_picture_can_be_read() {
        for name in ALL {
            let ([w, h], rgba) = unpacked(file(name).unwrap()).expect(name);
            assert_eq!(rgba.len(), w * h * 4, "{name}");
            if name.starts_with("above-") {
                assert_eq!([w, h], [512, 512], "{name}");
                assert_eq!(halved(&([w, h], rgba)).0, [256, 256]);
            }
        }
    }
}
