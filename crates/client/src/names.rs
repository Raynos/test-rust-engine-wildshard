//! What stands over whose head: the nearest few names, each painted once.

use glam::Vec3;
use gpu::names::{NameRow, ROWS};
use net::{Name, Stance};

use crate::camera::WorldPos;
use crate::others::Other;

/// Metres up to which a name is wholly there, and from which on it isn't there at all.
const FADES: [f32; 2] = [40.0, 45.0];
/// Its height with the edge round it: in metres, and the least and most in points of the screen.
const HIGH: f32 = 0.34;
const POINTS: [f32; 2] = [20.0, 34.0];
/// Metres over the soles of the feet: standing, and lying in the water.
const OVER: f32 = 2.05;
const OVER_DIVER: f32 = 1.0;
/// Towards the camera, or hair would hide it.
const NEARER: f32 = 0.3;

/// How large things are in the picture.
#[derive(Clone, Copy, Debug)]
pub struct Scale {
    /// Pixels of a metre that is a metre away.
    pub metre: f32,
    /// Pixels of a point on the screen.
    pub point: f32,
}

/// Which name is in which row of the texture.
#[derive(Default)]
pub struct Names {
    rows: [Option<(Name, f32)>; ROWS],
    /// The picture in which each row was last shown.
    shown: [u32; ROWS],
    picture: u32,
    near: Vec<(f32, Vec3, Name, f32)>,
    draws: Vec<NameRow>,
}

impl Names {
    /// The card was lost, and all that was painted.
    pub fn new_card(&mut self) {
        *self = Self::default();
    }

    /// Those of this picture, the furthest first. `hint` says what E does, there. `paint` puts a name into a row, and says how much of its width that
    /// takes: at most once a picture, since it costs a little.
    pub fn go(
        &mut self,
        others: &[Other],
        hint: Option<(WorldPos, Name)>,
        eye: WorldPos,
        scale: Scale,
        paint: impl FnOnce(usize, &Name) -> f32,
    ) -> &[NameRow] {
        self.picture = self.picture.wrapping_add(1);
        self.near.clear();
        self.draws.clear();
        for o in others.iter().filter(|o| !o.empty) {
            let Some(name) = o.name else { continue };
            let over = match (o.stance, o.steed) {
                (_, Some(steed)) => OVER + steed.higher,
                (Stance::Dives, _) => OVER_DIVER,
                _ => OVER,
            };
            let at = o.at.from(eye) + Vec3::Y * over;
            let far = at.length();
            if far < FADES[1] {
                self.near.push((far, at, name, o.shows));
            }
        }
        if let Some((at, name)) = hint {
            let at = at.from(eye);
            self.near.push((at.length(), at, name, 1.0));
        }
        self.near.sort_unstable_by(|a, b| a.0.total_cmp(&b.0));
        self.near.truncate(ROWS);
        // First who has one, so that nobody takes it from them.
        for (_, _, name, _) in &self.near {
            if let Some(row) = self.row(name) {
                self.shown[row] = self.picture;
            }
        }
        let new = self.near.iter().find(|n| self.row(&n.2).is_none());
        if let Some((_, _, name, _)) = new {
            let ago = |r: &usize| match self.rows[*r] {
                Some(_) => self.picture.wrapping_sub(self.shown[*r]),
                None => u32::MAX,
            };
            // Of as many rows as names one is free, or was shown longest ago.
            if let Some(row) = (0..ROWS).max_by_key(ago).filter(|r| ago(r) > 0) {
                self.rows[row] = Some((*name, paint(row, name)));
                self.shown[row] = self.picture;
            }
        }
        for (far, at, name, shows) in self.near.iter().rev() {
            let Some(row) = self.row(name) else { continue };
            let part = ((FADES[1] - far) / (FADES[1] - FADES[0])).clamp(0.0, 1.0);
            let high = (HIGH * scale.metre / far.max(0.1))
                .clamp(POINTS[0] * scale.point, POINTS[1] * scale.point);
            let wide = self.rows[row].map_or(0.0, |r| r.1);
            self.draws.push(NameRow {
                at: (*at * (1.0 - NEARER / far.max(2.0 * NEARER)))
                    .extend(part * shows)
                    .into(),
                look: [row as f32, wide, high, 0.0],
            });
        }
        &self.draws
    }

    fn row(&self, name: &Name) -> Option<usize> {
        self.rows
            .iter()
            .position(|r| r.is_some_and(|r| r.0 == *name))
    }
}

#[cfg(any(target_arch = "wasm32", feature = "native"))]
pub use card::NamesOnCard;

#[cfg(any(target_arch = "wasm32", feature = "native"))]
mod card {
    use super::*;
    use gpu::js::obj;
    use gpu::names::{self as painter, NamesPainter, Tools};
    use gpu::renderer::Renderer;
    use std::cell::RefCell;
    use std::rc::Rc;
    use wasm_bindgen::prelude::*;
    use wasm_bindgen_futures::spawn_local;
    use web_sys::{OffscreenCanvas, OffscreenCanvasRenderingContext2d};

    /// Pixels of the letters, and of the edge round them to both sides together.
    const LETTERS: f64 = 42.0;
    const EDGE: f64 = 13.0;

    type Inbox = Rc<RefCell<Option<Result<NamesPainter, String>>>>;

    /// Nothing of it is there until somebody with a name is.
    #[derive(Default)]
    pub struct NamesOnCard {
        names: Names,
        comes: Option<Inbox>,
        failed: bool,
        paper: Option<OffscreenCanvasRenderingContext2d>,
    }

    fn paper() -> Result<OffscreenCanvasRenderingContext2d, JsValue> {
        let canvas = OffscreenCanvas::new(painter::WIDE, painter::HIGH)?;
        let options = obj(&[("willReadFrequently", true.into())]);
        let c = canvas.get_context_with_context_options("2d", &options)?;
        let c: OffscreenCanvasRenderingContext2d = c.ok_or("no 2d canvas")?.unchecked_into();
        c.set_text_align("center");
        c.set_text_baseline("alphabetic");
        c.set_line_join("round");
        c.set_line_width(EDGE);
        Ok(c)
    }

    /// Somebody who lives here has a small house instead of the word that says so, and is less bright than people are.
    const HOUSE: f64 = 0.62;
    const GAP: f64 = 0.2;
    const LIVES_HERE: &str = "#cfe3d2";

    /// Its walls and roof, `size` wide, with the left foot at `x`, `y`.
    fn house(c: &OffscreenCanvasRenderingContext2d, x: f64, y: f64, size: f64) {
        let points = [
            (0.12, 0.0),
            (0.12, -0.5),
            (-0.04, -0.5),
            (0.5, -1.0),
            (1.04, -0.5),
            (0.88, -0.5),
            (0.88, 0.0),
            (0.62, 0.0),
            (0.62, -0.32),
            (0.38, -0.32),
            (0.38, 0.0),
        ];
        c.begin_path();
        for (a, b) in points {
            c.line_to(x + a * size, y + b * size);
        }
        c.close_path();
        c.stroke();
        c.fill();
    }

    /// The name, white with a black edge, in the middle of the row. And how much of its width that takes.
    fn write(
        c: &OffscreenCanvasRenderingContext2d,
        name: &Name,
    ) -> Result<(Vec<u8>, f32), JsValue> {
        let is_home = name.is_a_bots();
        let name = match name.as_str().split_once(' ') {
            Some((_, own)) if is_home => own,
            _ => name.as_str(),
        };
        let [wide, high] = [painter::WIDE, painter::HIGH].map(f64::from);
        let font = |size: f64| {
            c.set_font(&format!(
                "600 {size}px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
            ));
        };
        font(LETTERS);
        let aside = if is_home {
            LETTERS * (HOUSE + GAP)
        } else {
            0.0
        };
        let long = c.measure_text(name)?.width() + aside;
        let part = ((wide - 2.0 * EDGE) / long.max(1.0)).min(1.0);
        font((LETTERS * part).floor());
        c.clear_rect(0.0, 0.0, wide, high);
        c.set_stroke_style_str("#000");
        c.set_fill_style_str(if is_home { LIVES_HERE } else { "#fff" });
        let foot = high * 0.72;
        if is_home {
            house(c, (wide - long * part) / 2.0, foot, LETTERS * HOUSE * part);
        }
        let middle = (wide + aside * part) / 2.0;
        c.stroke_text(name, middle, foot)?;
        c.fill_text(name, middle, foot)?;
        let seen = c.get_image_data(0, 0, wide as i32, high as i32)?;
        let takes = ((long * part + 2.0 * EDGE) / wide).min(1.0);
        Ok((seen.data().0, takes as f32))
    }

    impl NamesOnCard {
        pub fn new_card(&mut self) {
            *self = Self::default();
        }

        /// Before the frame is drawn. Returns what went wrong, once.
        pub fn go(
            &mut self,
            r: &mut Renderer,
            others: &[Other],
            hint: Option<(WorldPos, Name)>,
            eye: WorldPos,
            scale: Scale,
        ) -> Option<String> {
            let wrong = self.make(r, others, hint.is_some());
            let Some(mut painter) = r.names.take() else {
                return wrong;
            };
            let paper = &mut self.paper;
            let rows = self.names.go(others, hint, eye, scale, |row, name| {
                if paper.is_none() {
                    *paper = self::paper().ok();
                }
                let written = paper.as_ref().and_then(|c| write(c, name).ok());
                let Some((painted, wide)) = written else {
                    return 0.0;
                };
                painter.paint(&r.gpu, row as u32, &painted);
                wide
            });
            painter.put(&r.pools, rows);
            r.names = Some(painter);
            wrong
        }

        fn make(&mut self, r: &mut Renderer, others: &[Other], hint: bool) -> Option<String> {
            if let Some(inbox) = &self.comes {
                let news = inbox.borrow_mut().take()?;
                self.comes = None;
                match news {
                    Ok(painter) => r.names = Some(painter),
                    Err(why) => {
                        self.failed = true;
                        return Some(format!("no names: {why}"));
                    }
                }
            }
            let wanted = hint || others.iter().any(|o| o.name.is_some());
            if r.names.is_some() || self.failed || !wanted {
                return None;
            }
            let inbox = Inbox::default();
            let there = inbox.clone();
            let tools = Tools::new(&r.gpu, &r.pools);
            spawn_local(async move {
                let made = match tools {
                    Ok(tools) => NamesPainter::new(tools).await,
                    Err(e) => Err(e),
                };
                *there.borrow_mut() = Some(made);
            });
            self.comes = Some(inbox);
            None
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::params::Choice;
    use crate::steeds::Steed;

    const EYE: WorldPos = WorldPos {
        cell: [0, 0],
        pos: Vec3::ZERO,
    };
    const SCALE: Scale = Scale {
        metre: 900.0,
        point: 2.0,
    };

    fn called(id: u32, far: f32) -> Other {
        Other {
            id,
            choice: Choice::Zones,
            at: WorldPos::new([0, 0], Vec3::new(0.0, -OVER, -far)),
            velocity: Vec3::ZERO,
            yaw: 0.0,
            on_ground: true,
            stance: Stance::Plain,
            waves: None,
            name: Name::of(&format!("Walker {id}")),
            steed: None,
            ride: None,
            empty: false,
            shows: 1.0,
        }
    }

    #[test]
    fn the_nearest_thirty_are_painted_once_each_and_then_only_shown() {
        let mut names = Names::default();
        let others: Vec<Other> = (0..100).map(|i| called(i, 1.0 + i as f32 * 0.4)).collect();
        let mut painted = Vec::new();
        for _ in 0..ROWS + 20 {
            let mut one = 0;
            names.go(&others, None, EYE, SCALE, |row, name| {
                painted.push((row, *name));
                one += 1;
                0.5
            });
            assert!(one <= 1);
        }
        // Each into a row of its own.
        assert_eq!(painted.len(), ROWS);
        let mut rows: Vec<usize> = painted.iter().map(|p| p.0).collect();
        rows.sort_unstable();
        rows.dedup();
        assert_eq!(rows.len(), ROWS);
        let draws = names.go(&others, None, EYE, SCALE, |_, _| panic!("nobody is new"));
        assert_eq!(draws.len(), ROWS);
        // The furthest first, so that the nearer ones are over them.
        assert!(draws.windows(2).all(|d| d[0].at[2] < d[1].at[2]));

        // Somebody new among them takes the row of who isn't there any more, and nobody's who is.
        let mut then = others.clone();
        then[3] = called(500, 2.0);
        let mut took = None;
        let draws = names.go(&then, None, EYE, SCALE, |row, _| {
            took = Some(row);
            0.5
        });
        assert_eq!(draws.len(), ROWS);
        let was = painted
            .iter()
            .find(|p| Some(p.1) == others[3].name)
            .unwrap();
        assert_eq!(took, Some(was.0));
    }

    #[test]
    fn a_name_can_be_read_up_to_40_m_and_is_gone_at_45() {
        let of = |o: Other| {
            let mut names = Names::default();
            names.go(&[o], None, EYE, SCALE, |_, _| 0.5).first().copied()
        };
        let [near, mid, far] = [2.0, 10.0, 39.0].map(|d| of(called(1, d)).unwrap());
        // 20 points of the screen at the least, and 34 at the most.
        assert_eq!([near.look[2], far.look[2]], [68.0, 40.0]);
        assert!((40.0..68.0).contains(&mid.look[2]));
        assert_eq!([near.at[3], far.at[3]], [1.0, 1.0]);
        let fades = of(called(1, 42.5)).unwrap().at[3];
        assert!((fades - 0.5).abs() < 0.01, "{fades}");
        assert_eq!(of(called(1, 45.1)), None);
        assert_eq!(
            of(Other {
                shows: 0.25,
                ..called(1, 5.0)
            })
            .unwrap()
            .at[3],
            0.25
        );
        // Over the head, wherever that is.
        let rides = of(Other {
            steed: Steed::told(3),
            ..called(1, 10.0)
        })
        .unwrap();
        assert!(rides.at[1] > mid.at[1] + 1.0);
        for nobody in [
            Other {
                empty: true,
                ..called(1, 5.0)
            },
            Other {
                name: None,
                ..called(1, 5.0)
            },
        ] {
            assert_eq!(of(nobody), None);
        }
    }
    #[test]
    fn what_e_does_stands_there_with_nobody_around() {
        let mut names = Names::default();
        let at = WorldPos::new([0, 0], Vec3::NEG_Z * 2.0);
        let hint = Name::of("E Talk").unwrap();
        let rows = names.go(&[], Some((at, hint)), EYE, SCALE, |_, n| {
            assert_eq!(*n, hint);
            0.5
        });
        assert_eq!(rows.len(), 1);
    }
}
