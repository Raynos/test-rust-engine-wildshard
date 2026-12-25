//! A canvas for writing, as far as the engine writes: one line of text in the system's font, or a shape of
//! straight lines, its edge and its filling. CoreText and CoreGraphics draw it.

use std::cell::RefCell;

use crate::JsValue;
use crate::value::{Object, sort};

type Done<T = ()> = Result<T, JsValue>;

pub(crate) struct Paper {
    size: [u32; 2],
    state: RefCell<State>,
}
struct State {
    /// In pixels, for the letters and for the line of their edge.
    letters: f64,
    edge: f64,
    /// Red, green and blue, of the line and of the filling.
    colours: [[f64; 3]; 2],
    /// The corners of a shape.
    path: Vec<[f64; 2]>,
    /// Rows from the top down. The colours are multiplied by the last of the four.
    pixels: Vec<u8>,
}

impl Paper {
    pub fn new(width: u32, height: u32) -> Paper {
        Paper {
            size: [width, height],
            state: RefCell::new(State {
                letters: 10.0,
                edge: 1.0,
                colours: [[0.0; 3]; 2],
                path: Vec::new(),
                pixels: vec![0; width as usize * height as usize * 4],
            }),
        }
    }
}

sort!(OffscreenCanvasRenderingContext2d: Object, |v| v.as_host::<Paper>().is_some());

/// `#fff` or `#ffffff`
fn colour(s: &str) -> Option<[f64; 3]> {
    let s = s.strip_prefix('#')?;
    let (n, most) = match s.len() {
        3 => (1usize, 15.0),
        6 => (2, 255.0),
        _ => return None,
    };
    let one =
        |i: usize| Some(f64::from(u8::from_str_radix(s.get(i * n..(i + 1) * n)?, 16).ok()?) / most);
    Some([one(0)?, one(1)?, one(2)?])
}
/// The size in `600 42px system-ui`.
fn pixels(font: &str) -> Option<f64> {
    let mut words = font.split(' ');
    words.find_map(|w| w.strip_suffix("px")?.parse().ok())
}

impl OffscreenCanvasRenderingContext2d {
    fn paper(&self) -> &Paper {
        self.as_host().expect("a canvas to write on")
    }
    fn set(&self, f: impl FnOnce(&mut State)) {
        f(&mut self.paper().state.borrow_mut());
    }
    /// Always the system's own, in half bold.
    pub fn set_font(&self, font: &str) {
        self.set(|s| s.letters = pixels(font).unwrap_or(s.letters));
    }
    pub fn set_line_width(&self, w: f64) {
        self.set(|s| s.edge = w);
    }
    pub fn set_stroke_style_str(&self, c: &str) {
        self.set(|s| s.colours[0] = colour(c).unwrap_or_default());
    }
    pub fn set_fill_style_str(&self, c: &str) {
        self.set(|s| s.colours[1] = colour(c).unwrap_or_default());
    }
    // This is how it always writes.
    pub fn set_text_align(&self, v: &str) {
        debug_assert_eq!(v, "center");
    }
    pub fn set_text_baseline(&self, v: &str) {
        debug_assert_eq!(v, "alphabetic");
    }
    pub fn set_line_join(&self, v: &str) {
        debug_assert_eq!(v, "round");
    }
    /// All of it, whatever is asked for.
    pub fn clear_rect(&self, _: f64, _: f64, _: f64, _: f64) {
        self.set(|s| s.pixels.fill(0));
    }
    pub fn measure_text(&self, text: &str) -> Done<TextMetrics> {
        let letters = self.paper().state.borrow().letters;
        Ok(TextMetrics(draw::width(text, letters)?))
    }
    pub fn stroke_text(&self, text: &str, x: f64, y: f64) -> Done {
        self.write(text, [x, y], true)
    }
    pub fn fill_text(&self, text: &str, x: f64, y: f64) -> Done {
        self.write(text, [x, y], false)
    }
    fn write(&self, text: &str, at: [f64; 2], is_edge: bool) -> Done {
        let paper = self.paper();
        let s = &mut *paper.state.borrow_mut();
        let line = is_edge.then_some(s.edge);
        let colour = s.colours[usize::from(!is_edge)];
        draw::write(&mut s.pixels, paper.size, text, s.letters, at, line, colour)
    }
    pub fn begin_path(&self) {
        self.set(|s| s.path.clear());
    }
    pub fn line_to(&self, x: f64, y: f64) {
        self.set(|s| s.path.push([x, y]));
    }
    /// It always is.
    pub fn close_path(&self) {}
    pub fn stroke(&self) {
        self.shape(true);
    }
    pub fn fill(&self) {
        self.shape(false);
    }
    fn shape(&self, is_edge: bool) {
        let paper = self.paper();
        let s = &mut *paper.state.borrow_mut();
        let line = is_edge.then_some(s.edge);
        let colour = s.colours[usize::from(!is_edge)];
        // As in a browser nobody hears of it: then the shape is missing.
        let _ = draw::shape(&mut s.pixels, paper.size, &s.path, line, colour);
    }
    /// All of it. The colours are as they were given, not multiplied.
    pub fn get_image_data(&self, _: i32, _: i32, _: i32, _: i32) -> Done<ImageData> {
        let mut all = self.paper().state.borrow().pixels.clone();
        for [r, g, b, a] in all.as_chunks_mut::<4>().0 {
            let whole = u32::from(*a);
            for c in [r, g, b] {
                let v = (u32::from(*c) * 255 + whole / 2).checked_div(whole);
                *c = v.map_or(0, |v| v.min(255) as u8);
            }
        }
        Ok(ImageData(all))
    }
}

pub struct TextMetrics(f64);
impl TextMetrics {
    pub fn width(&self) -> f64 {
        self.0
    }
}
pub struct ImageData(Vec<u8>);
pub struct Clamped<T>(pub T);
impl ImageData {
    pub fn data(&self) -> Clamped<Vec<u8>> {
        Clamped(self.0.clone())
    }
}

#[cfg(not(target_os = "macos"))]
mod draw {
    use super::Done;

    const NOBODY: &str = "only a Mac can write here";
    pub fn width(_: &str, _: f64) -> Done<f64> {
        Err(NOBODY.into())
    }
    pub fn write(
        _: &mut [u8],
        _: [u32; 2],
        _: &str,
        _: f64,
        _: [f64; 2],
        _: Option<f64>,
        _: [f64; 3],
    ) -> Done {
        Err(NOBODY.into())
    }
    pub fn shape(_: &mut [u8], _: [u32; 2], _: &[[f64; 2]], _: Option<f64>, _: [f64; 3]) -> Done {
        Err(NOBODY.into())
    }
}

#[cfg(target_os = "macos")]
mod draw {
    use std::ffi::c_void;
    use std::ptr::{NonNull, null, null_mut};

    use super::Done;

    type Ref = *const c_void;
    /// Only its address counts.
    #[repr(C)]
    struct CallBacks([u8; 0]);

    // From the headers of the three frameworks.
    #[link(name = "CoreFoundation", kind = "framework")]
    unsafe extern "C" {
        static kCFBooleanTrue: Ref;
        static kCFTypeDictionaryKeyCallBacks: CallBacks;
        static kCFTypeDictionaryValueCallBacks: CallBacks;
        fn CFRelease(what: Ref);
        fn CFStringCreateWithBytes(by: Ref, all: *const u8, len: isize, code: u32, more: u8)
        -> Ref;
        fn CFDictionaryCreate(
            by: Ref,
            keys: *const Ref,
            values: *const Ref,
            len: isize,
            of_keys: *const CallBacks,
            of_values: *const CallBacks,
        ) -> Ref;
        fn CFAttributedStringCreate(by: Ref, text: Ref, how: Ref) -> Ref;
    }
    #[link(name = "CoreText", kind = "framework")]
    unsafe extern "C" {
        static kCTFontAttributeName: Ref;
        static kCTForegroundColorFromContextAttributeName: Ref;
        fn CTFontCreateUIFontForLanguage(which: u32, size: f64, language: Ref) -> Ref;
        fn CTLineCreateWithAttributedString(text: Ref) -> Ref;
        fn CTLineGetTypographicBounds(
            line: Ref,
            up: *mut f64,
            down: *mut f64,
            gap: *mut f64,
        ) -> f64;
        fn CTLineDraw(line: Ref, on: Ref);
    }
    #[link(name = "CoreGraphics", kind = "framework")]
    unsafe extern "C" {
        fn CGColorSpaceCreateDeviceRGB() -> Ref;
        fn CGBitmapContextCreate(
            to: *mut c_void,
            width: usize,
            height: usize,
            bits: usize,
            row: usize,
            space: Ref,
            how: u32,
        ) -> Ref;
        fn CGContextSetTextDrawingMode(on: Ref, mode: i32);
        fn CGContextSetLineWidth(on: Ref, w: f64);
        fn CGContextSetLineJoin(on: Ref, join: i32);
        fn CGContextSetRGBStrokeColor(on: Ref, r: f64, g: f64, b: f64, a: f64);
        fn CGContextSetRGBFillColor(on: Ref, r: f64, g: f64, b: f64, a: f64);
        fn CGContextSetTextPosition(on: Ref, x: f64, y: f64);
        fn CGContextBeginPath(on: Ref);
        fn CGContextMoveToPoint(on: Ref, x: f64, y: f64);
        fn CGContextAddLineToPoint(on: Ref, x: f64, y: f64);
        fn CGContextClosePath(on: Ref);
        fn CGContextDrawPath(on: Ref, mode: i32);
        fn CGContextFlush(on: Ref);
    }
    const UTF8: u32 = 0x0800_0100;
    /// `kCTFontUIFontEmphasizedSystem`
    const HALF_BOLD: u32 = 3;
    /// `kCGImageAlphaPremultipliedLast`: red, green, blue, alpha.
    const RGBA: u32 = 1;
    const FILL: i32 = 0;
    const STROKE: i32 = 1;
    const ROUND: i32 = 1;
    /// `kCGPathFill` and `kCGPathStroke`
    const PATH: [i32; 2] = [0, 2];

    /// Something of the system's that we have made, and give back.
    struct Own(NonNull<c_void>);
    impl Own {
        fn of(r: Ref) -> Done<Own> {
            let r = NonNull::new(r.cast_mut());
            r.map(Own).ok_or("the system can't write this".into())
        }
        fn get(&self) -> Ref {
            self.0.as_ptr()
        }
    }
    impl Drop for Own {
        fn drop(&mut self) {
            // SAFETY: ours, and given back once.
            unsafe { CFRelease(self.get()) };
        }
    }

    fn line(text: &str, letters: f64) -> Done<Own> {
        // SAFETY: as the headers have it. Everything that is handed over lives until the end of the call,
        // and whoever needs it longer keeps it for itself.
        unsafe {
            let font = CTFontCreateUIFontForLanguage(HALF_BOLD, letters, null());
            let font = Own::of(font)?;
            let len = text.len() as isize;
            let text = Own::of(CFStringCreateWithBytes(null(), text.as_ptr(), len, UTF8, 0))?;
            let keys = [
                kCTFontAttributeName,
                kCTForegroundColorFromContextAttributeName,
            ];
            let values = [font.get(), kCFBooleanTrue];
            let how = Own::of(CFDictionaryCreate(
                null(),
                keys.as_ptr(),
                values.as_ptr(),
                2,
                &raw const kCFTypeDictionaryKeyCallBacks,
                &raw const kCFTypeDictionaryValueCallBacks,
            ))?;
            let text = Own::of(CFAttributedStringCreate(null(), text.get(), how.get()))?;
            Own::of(CTLineCreateWithAttributedString(text.get()))
        }
    }
    fn long(line: &Own) -> f64 {
        // SAFETY: a line, and it may be asked for the width alone.
        unsafe { CTLineGetTypographicBounds(line.get(), null_mut(), null_mut(), null_mut()) }
    }

    pub fn width(text: &str, letters: f64) -> Done<f64> {
        Ok(long(&line(text, letters)?))
    }

    /// Lets `f` draw on the pixels, in this colour and with an edge that wide. The y there goes up.
    fn on(
        pixels: &mut [u8],
        [wide, high]: [u32; 2],
        edge: Option<f64>,
        [r, g, b]: [f64; 3],
        f: impl FnOnce(Ref),
    ) -> Done {
        let [w, h] = [wide, high].map(|n| n as usize);
        assert_eq!(pixels.len(), w * h * 4);
        // SAFETY: the pixels are as many as said, and nobody else has them until the canvas is given back
        // at the end of the block.
        unsafe {
            let space = Own::of(CGColorSpaceCreateDeviceRGB())?;
            let to = pixels.as_mut_ptr().cast();
            let on = CGBitmapContextCreate(to, w, h, 8, w * 4, space.get(), RGBA);
            let on = Own::of(on)?;
            CGContextSetLineWidth(on.get(), edge.unwrap_or(0.0));
            CGContextSetLineJoin(on.get(), ROUND);
            CGContextSetRGBStrokeColor(on.get(), r, g, b, 1.0);
            CGContextSetRGBFillColor(on.get(), r, g, b, 1.0);
            f(on.get());
            CGContextFlush(on.get());
        }
        Ok(())
    }

    /// Writes one line round `at`, whose y goes down. With `edge` only the edge, that wide.
    pub fn write(
        pixels: &mut [u8],
        size: [u32; 2],
        text: &str,
        letters: f64,
        at: [f64; 2],
        edge: Option<f64>,
        colour: [f64; 3],
    ) -> Done {
        let line = line(text, letters)?;
        let (x, y) = (at[0] - long(&line) / 2.0, f64::from(size[1]) - at[1]);
        // SAFETY: a canvas and a line, both there until the end.
        on(pixels, size, edge, colour, |on| unsafe {
            CGContextSetTextDrawingMode(on, if edge.is_some() { STROKE } else { FILL });
            CGContextSetTextPosition(on, x, y);
            CTLineDraw(line.get(), on);
        })
    }

    /// The same for a shape with these corners.
    pub fn shape(
        pixels: &mut [u8],
        size: [u32; 2],
        corners: &[[f64; 2]],
        edge: Option<f64>,
        colour: [f64; 3],
    ) -> Done {
        let Some((&first, rest)) = corners.split_first() else {
            return Ok(());
        };
        let up = |y| f64::from(size[1]) - y;
        // SAFETY: a canvas that is there until the end, and otherwise only numbers.
        on(pixels, size, edge, colour, |on| unsafe {
            CGContextBeginPath(on);
            CGContextMoveToPoint(on, first[0], up(first[1]));
            for c in rest {
                CGContextAddLineToPoint(on, c[0], up(c[1]));
            }
            CGContextClosePath(on);
            CGContextDrawPath(on, PATH[usize::from(edge.is_some())]);
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn it_reads_what_the_engine_asks_for() {
        assert_eq!(pixels("600 42px system-ui, sans-serif"), Some(42.0));
        assert_eq!(colour("#fff"), Some([1.0; 3]));
        assert_eq!(colour("#000"), Some([0.0; 3]));
        assert_eq!(colour("#cc0033"), colour("#c03"));
        assert_eq!(colour("white"), None);
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn a_shape_lies_where_its_corners_are() {
        let c: OffscreenCanvasRenderingContext2d = JsValue::host(Paper::new(64, 64)).into();
        c.set_fill_style_str("#ff0033");
        c.begin_path();
        for (x, y) in [(8.0, 4.0), (24.0, 4.0), (24.0, 14.0), (8.0, 14.0)] {
            c.line_to(x, y);
        }
        c.close_path();
        c.fill();
        let all = c.get_image_data(0, 0, 64, 64).unwrap().data().0;
        let red = all.as_chunks::<4>().0.iter().enumerate();
        let red: Vec<usize> = red
            .filter(|p| *p.1 == [255, 0, 51, 255])
            .map(|p| p.0)
            .collect();
        assert_eq!(
            (red.len(), red[0], red[159]),
            (160, 4 * 64 + 8, 13 * 64 + 23)
        );
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn a_name_is_white_with_a_black_edge_in_the_middle() {
        let c: OffscreenCanvasRenderingContext2d = JsValue::host(Paper::new(512, 64)).into();
        c.set_font("600 42px system-ui");
        c.set_line_width(9.0);
        c.set_stroke_style_str("#000");
        c.set_fill_style_str("#fff");
        let long = |text| c.measure_text(text).unwrap().width();
        assert!(long("Fox") > 40.0 && long("Fox Fox") > 2.0 * long("Fox"));
        c.stroke_text("Fox", 256.0, 46.0).unwrap();
        c.fill_text("Fox", 256.0, 46.0).unwrap();
        let all = c.get_image_data(0, 0, 512, 64).unwrap().data().0;
        let of = |want: [u8; 4]| -> Vec<usize> {
            let all = all.as_chunks::<4>().0.iter().enumerate();
            all.filter(|p| *p.1 == want).map(|p| p.0).collect()
        };
        let (white, black) = (of([255; 4]), of([0, 0, 0, 255]));
        assert!(white.len() > 200 && black.len() > 200);
        // In the middle, with its feet on the line.
        let x = white.iter().map(|i| i % 512);
        let (from, to) = (x.clone().min().unwrap(), x.max().unwrap());
        assert!((from + to).abs_diff(512) < 12, "{from} to {to}");
        let feet = white.iter().map(|i| i / 512).max().unwrap();
        assert!((44..=46).contains(&feet), "{feet}");
        c.clear_rect(0.0, 0.0, 512.0, 64.0);
        let all = c.get_image_data(0, 0, 512, 64).unwrap().data().0;
        assert!(all.iter().all(|b| *b == 0));
    }
}
