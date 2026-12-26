//! The music of the place where the player is, as `web/music.js` plays it in the page: each zone its own, and
//! one piece for the roads between them. The files lie with the world's data. Whatever goes wrong here ends in
//! silence.

use std::collections::{HashMap, VecDeque};
use std::path::{Path, PathBuf};
use std::sync::mpsc::{Receiver, channel};
use std::time::{Duration, Instant};

use client::native::Place;
use objc2::AnyThread;
use objc2::rc::Retained;
use objc2_avf_audio::{
    AVAudioEngine, AVAudioEngineManualRenderingMode, AVAudioEngineManualRenderingStatus,
    AVAudioFile, AVAudioFormat, AVAudioMixing, AVAudioPCMBuffer, AVAudioPlayerNode,
    AVAudioPlayerNodeBufferOptions,
};
use objc2_foundation::{NSString, NSURL};

/// At the start, as in the page.
pub const VOLUME: f32 = 0.7;
/// Seconds before and after each loop in its file.
const EDGE: f64 = 0.25;
const FADE: Duration = Duration::from_secs(2);
/// A zone's own land ends 250 m from its middle. Its music comes a little inside of that and goes a little outside.
const COMES: f64 = 244.0;
const GOES: f64 = 257.0;
/// So long somebody has to be at another place before the music follows.
const STAYS: Duration = Duration::from_millis(1500);
/// Whoever crosses zones in seconds hears the road, until slow again. Metres in a second, over the last few.
const TRAVELS: f64 = 110.0;
const ARRIVES: f64 = 60.0;
const SPEED_OVER: Duration = Duration::from_secs(3);
/// Behind the menu and the map.
pub const QUIET: f32 = 0.35;
/// Seconds in which it gets most of the way to another loudness.
const TURNS: f32 = 0.3;
/// After a file that didn't open.
const AGAIN: Duration = Duration::from_secs(60);
const ROADS: &str = "roads";
/// Into memory: so many numbers a second, and at a time.
const RATE: f64 = 32_000.0;
const PART: u32 = 4096;
fn by_hand() -> Option<Retained<AVAudioFormat>> {
    // SAFETY: a plain call.
    unsafe {
        AVAudioFormat::initStandardFormatWithSampleRate_channels(AVAudioFormat::alloc(), RATE, 2)
    }
}

/// Seconds of each loop. `tools/music/render.ts` writes them into the page's script, and only there.
fn loops() -> HashMap<&'static str, f64> {
    let script = include_str!("../../../web/music.js");
    let list = script
        .split_once("const LOOPS = {")
        .and_then(|s| s.1.split_once('}'));
    let line = |l: &'static str| {
        let (name, seconds) = l.trim().trim_end_matches(',').split_once(": ")?;
        Some((name.trim_matches('\''), seconds.parse().ok()?))
    };
    list.map_or("", |l| l.0).lines().filter_map(line).collect()
}

/// Which piece belongs to where the player is.
struct Follow {
    loops: HashMap<&'static str, f64>,
    steps: VecDeque<(Instant, [f64; 2])>,
    is_fast: bool,
    next: Option<(&'static str, Instant)>,
}
impl Follow {
    fn look(&mut self, now: Instant, at: &Place, plays: Option<&str>) {
        self.steps.push_back((now, at.world));
        while now - self.steps[0].0 > SPEED_OVER {
            self.steps.pop_front();
        }
        let (since, from) = self.steps[0];
        let secs = (now - since).as_secs_f64();
        let way = (at.world[0] - from[0]).hypot(at.world[1] - from[1]);
        let speed = if secs > 1.5 { way / secs } else { 0.0 };
        self.is_fast = speed > if self.is_fast { ARRIVES } else { TRAVELS };
        let was = plays.or(self.next.map(|n| n.0));
        let edge = if was == Some(&at.kind) { GOES } else { COMES };
        let is_inside = at.at[0].abs().max(at.at[1].abs()) < edge;
        let known = self.loops.get_key_value(&at.kind[..]);
        let piece = known
            .filter(|_| is_inside && !self.is_fast)
            .map_or(ROADS, |k| k.0);
        if self.next.is_none_or(|n| n.0 != piece) {
            self.next = Some((piece, now));
        }
    }
}

/// One loop, unpacked.
struct Piece(Retained<AVAudioPCMBuffer>);
// SAFETY: the thread that fills it gives it away and keeps nothing of it.
unsafe impl Send for Piece {}

fn unpacked(file: &Path, seconds: f64) -> Option<Piece> {
    let url = NSURL::fileURLWithPath(&NSString::from_str(file.to_str()?));
    // SAFETY: plain calls; the buffer has room for `frames`, and nobody else has it yet.
    unsafe {
        let file = AVAudioFile::initForReading_error(AVAudioFile::alloc(), &url).ok()?;
        let format = file.processingFormat();
        let of = |s: f64| (s * format.sampleRate()).round();
        let frames = of(seconds) as u32;
        file.setFramePosition(of(EDGE) as i64);
        let buffer = AVAudioPCMBuffer::initWithPCMFormat_frameCapacity(
            AVAudioPCMBuffer::alloc(),
            &format,
            frames,
        )?;
        file.readIntoBuffer_frameCount_error(&buffer, frames).ok()?;
        (buffer.frameLength() == frames).then_some(Piece(buffer))
    }
}

struct Track {
    name: &'static str,
    node: Retained<AVAudioPlayerNode>,
    /// When it began to come or to go, and whether it goes.
    since: Instant,
    goes: bool,
}
impl Track {
    /// Both together are equally loud all the while.
    fn level(&self, now: Instant) -> f32 {
        let part = ((now - self.since).as_secs_f32() / FADE.as_secs_f32()).min(1.0);
        let part = if self.goes { 1.0 - part } else { part };
        (part * std::f32::consts::FRAC_PI_2).sin()
    }
    fn is_gone(&self, now: Instant) -> bool {
        self.goes && now - self.since >= FADE
    }
}

/// From one loudness towards another, in this time.
fn nearer(from: f32, to: f32, time: Duration) -> f32 {
    to + (from - to) * (-time.as_secs_f32() / TURNS).exp()
}

pub struct Music {
    folder: PathBuf,
    volume: f32,
    /// How loud it is of that, and since when.
    loud: (f32, Instant),
    follow: Follow,
    engine: Option<Retained<AVAudioEngine>>,
    tracks: Vec<Track>,
    /// What is being unpacked.
    comes: Option<(&'static str, Receiver<Option<Piece>>)>,
    failed: HashMap<&'static str, Instant>,
}

impl Music {
    /// `volume` goes from 0 to 1. Nothing sounds before [`Music::go_on`].
    pub fn new(folder: &Path, volume: f32) -> Music {
        Music {
            folder: folder.into(),
            volume,
            loud: (0.0, Instant::now()),
            follow: Follow {
                loops: loops(),
                steps: VecDeque::new(),
                is_fast: false,
                next: None,
            },
            engine: None,
            tracks: Vec::new(),
            comes: None,
            failed: HashMap::new(),
        }
    }
    /// The same into memory: an engine that renders by hand has no device, so nothing sounds. None if it can't be.
    pub fn in_memory(folder: &Path, volume: f32) -> Option<Music> {
        let mut m = Music::new(folder, volume);
        // SAFETY: plain calls on objects of our own.
        unsafe {
            let engine = AVAudioEngine::new();
            let format = by_hand()?;
            let offline = AVAudioEngineManualRenderingMode::Offline;
            engine
                .enableManualRenderingMode_format_maximumFrameCount_error(offline, &format, PART)
                .ok()?;
            m.engine = Some(engine);
        }
        Some(m)
    }
    /// Writes ten seconds of what would be heard now, both sides mixed, as numbers of four bytes.
    pub fn write_down(&mut self, to: &Path) -> Result<(), String> {
        let engine = self.engine.as_ref().ok_or("no engine for the music")?;
        let mut all: Vec<u8> = Vec::new();
        // SAFETY: plain calls; the pointers are to a buffer that lives here, read within its length.
        unsafe {
            let format = by_hand().ok_or("no format for the music")?;
            let out = AVAudioPCMBuffer::initWithPCMFormat_frameCapacity(
                AVAudioPCMBuffer::alloc(),
                &format,
                PART,
            )
            .ok_or("no room for the music")?;
            while engine.isRunning() && all.len() < 4 * 10 * RATE as usize {
                let how: AVAudioEngineManualRenderingStatus = objc2::msg_send![
                    &**engine,
                    renderOffline: PART,
                    toBuffer: &*out,
                    error: std::ptr::null_mut::<*mut objc2_foundation::NSError>()
                ];
                if how != AVAudioEngineManualRenderingStatus::Success {
                    return Err(format!("the music can't be rendered: {how:?}"));
                }
                let n = out.frameLength() as usize;
                let sides = [0, 1].map(|i| {
                    std::slice::from_raw_parts((*out.floatChannelData().add(i)).as_ptr(), n)
                });
                for (l, r) in sides[0].iter().zip(sides[1]) {
                    all.extend(((l + r) / 2.0).to_le_bytes());
                }
            }
        }
        std::fs::write(to, &all).map_err(|e| format!("{}: {e}", to.display()))?;
        println!(
            "{}: {:.1} s of music",
            to.display(),
            all.len() as f64 / 4.0 / RATE
        );
        Ok(())
    }

    pub fn set_volume(&mut self, v: f32) {
        self.volume = v.clamp(0.0, 1.0);
    }

    /// Call it often. `at` is None while there is no world, `is_seen` is false while the window isn't, and
    /// `loud` goes from 0 to 1: how loud it is to be for now, whatever the player has set.
    pub fn go_on(&mut self, now: Instant, at: Option<&Place>, is_seen: bool, loud: f32) {
        self.loud = (nearer(self.loud.0, loud, now - self.loud.1), now);
        let is_silent = loud == 0.0 && self.loud.0 < 0.01;
        if self.volume == 0.0 || !is_seen || is_silent {
            self.rest();
            return;
        }
        let Some(at) = at.filter(|_| loud > 0.0) else {
            return self.fade(now);
        };
        let plays = self.tracks.iter().find(|t| !t.goes).map(|t| t.name);
        self.follow.look(now, at, plays);
        self.fade(now);
        let Some((next, since)) = self.follow.next else {
            return;
        };
        if let Some((name, from)) = &self.comes {
            let Ok(piece) = from.try_recv() else { return };
            let name = *name;
            self.comes = None;
            match piece {
                Some(piece) if name == next => drop(self.change(now, name, &piece)),
                Some(_) => {}
                None => drop(self.failed.insert(name, now)),
            }
            return;
        }
        let is_changing = self.tracks.iter().any(|t| t.goes);
        if plays == Some(next) || is_changing || (plays.is_some() && now - since < STAYS) {
            return;
        }
        if self.failed.get(next).is_some_and(|t| now - *t < AGAIN) {
            // This place's file is missing: silence, not the music of another place.
            self.let_go(now);
            return;
        }
        let (to, from) = channel();
        let name = format!("music-{next}.m4a");
        let file = stand::path_of(&name).unwrap_or(self.folder.join(&name));
        let seconds = self.follow.loops[next];
        std::thread::spawn(move || to.send(unpacked(&file, seconds)));
        self.comes = Some((next, from));
    }

    fn let_go(&mut self, now: Instant) {
        for t in self.tracks.iter_mut().filter(|t| !t.goes) {
            (t.goes, t.since) = (true, now);
        }
    }

    /// From what plays to another piece.
    fn change(&mut self, now: Instant, name: &'static str, piece: &Piece) -> Option<()> {
        // SAFETY: plain calls on objects of our own, all from this thread.
        unsafe {
            let engine = self.engine.get_or_insert_with(|| AVAudioEngine::new());
            let node = AVAudioPlayerNode::new();
            engine.attachNode(&node);
            let format = piece.0.format();
            engine.connect_to_format(&node, &engine.mainMixerNode(), Some(&format));
            node.setVolume(0.0);
            node.scheduleBuffer_atTime_options_completionHandler(
                &piece.0,
                None,
                AVAudioPlayerNodeBufferOptions::Loops,
                std::ptr::null_mut(),
            );
            self.let_go(now);
            self.tracks.push(Track {
                name,
                node,
                since: now,
                goes: false,
            });
        }
        self.fade(now);
        Some(())
    }

    /// Everything as loud as it is now, and running.
    fn fade(&mut self, now: Instant) {
        let Some(engine) = &self.engine else { return };
        let gone = |t: &mut Track| t.is_gone(now);
        // SAFETY: plain calls on objects of our own, all from this thread.
        unsafe {
            for t in self.tracks.extract_if(.., gone) {
                t.node.stop();
                engine.detachNode(&t.node);
            }
            if self.tracks.is_empty() {
                engine.pause();
                return;
            }
            // Also after headphones came or went, which stops it.
            if !engine.isRunning() && engine.startAndReturnError().is_err() {
                return;
            }
            // As in the page: ears count in powers.
            engine
                .mainMixerNode()
                .setOutputVolume(self.volume * self.volume * self.loud.0);
            for t in &self.tracks {
                t.node.setVolume(t.level(now));
                if !t.node.isPlaying() {
                    t.node.play();
                }
            }
        }
    }

    fn rest(&self) {
        // SAFETY: a plain call.
        if let Some(e) = self.engine.as_ref().filter(|e| unsafe { e.isRunning() }) {
            unsafe { e.pause() };
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use objc2_foundation::NSError;

    fn follow() -> Follow {
        Music::new(Path::new("/nowhere"), VOLUME).follow
    }
    fn place(kind: &str, x: f64, world: f64) -> Place {
        Place {
            kind: kind.into(),
            at: [x, 0.0],
            world: [world, 0.0],
        }
    }

    #[test]
    fn the_script_of_the_page_says_how_long_each_loop_is() {
        let all = loops();
        assert!(all.len() >= 11 && all.contains_key(ROADS), "{all:?}");
        assert!(all.values().all(|s| (60.0..240.0).contains(s)), "{all:?}");
    }

    #[test]
    fn it_gets_quieter_and_never_jumps() {
        let (mut loud, step) = (1.0, Duration::from_millis(50));
        for _ in 0..60 {
            let next = nearer(loud, QUIET, step);
            assert!(next <= loud && loud - next < 0.12, "{loud} {next}");
            loud = next;
        }
        assert!((loud - QUIET).abs() < 0.001);
        // After a long pause it is there at once.
        assert_eq!(nearer(0.0, 1.0, Duration::from_secs(60)), 1.0);
    }

    #[test]
    fn each_zone_has_its_own_piece_and_the_roads_have_theirs() {
        let (mut f, now) = (follow(), Instant::now());
        let mut next = |x, kind: &str, plays| {
            f.look(now, &place(kind, x, 0.0), plays);
            f.next.unwrap().0
        };
        assert_eq!(next(0.0, "mossgate", None), "mossgate");
        assert_eq!(next(250.0, "mossgate", Some("mossgate")), "mossgate");
        assert_eq!(next(250.0, "mossgate", Some(ROADS)), ROADS);
        assert_eq!(next(260.0, "mossgate", Some("mossgate")), ROADS);
        assert_eq!(next(0.0, "nobody-knows-it", None), ROADS);
    }

    #[test]
    fn whoever_is_fast_hears_the_road() {
        let (mut f, from) = (follow(), Instant::now());
        for i in 0..100 {
            let at = f64::from(i) * 0.05;
            let now = from + Duration::from_secs_f64(at);
            f.look(now, &place("village", 0.0, at * 200.0), Some(ROADS));
        }
        assert_eq!(f.next.unwrap().0, ROADS);
    }

    /// Rendered into memory: no device is opened, and nothing sounds.
    /// The player goes from place to place as in play, but into a buffer: an engine that renders by hand has no
    /// device, so nothing sounds.
    #[test]
    fn every_place_plays_its_own_piece() {
        let folder = std::env::var("MUSIC").unwrap_or_default();
        if !Path::new(&folder).join("music-roads.m4a").is_file() {
            eprintln!("skipped: MUSIC doesn't say where the files are");
            return;
        }
        let mut m = Music::new(Path::new(&folder), 1.0);
        // SAFETY: plain calls; the pointers are to buffers that live here, read within their length.
        let (engine, out) = unsafe {
            let engine = AVAudioEngine::new();
            let format = AVAudioFormat::initStandardFormatWithSampleRate_channels(
                AVAudioFormat::alloc(),
                32_000.0,
                2,
            )
            .unwrap();
            let offline = AVAudioEngineManualRenderingMode::Offline;
            engine
                .enableManualRenderingMode_format_maximumFrameCount_error(offline, &format, 4096)
                .unwrap();
            let out = AVAudioPCMBuffer::initWithPCMFormat_frameCapacity(
                AVAudioPCMBuffer::alloc(),
                &format,
                4096,
            )
            .unwrap();
            (engine, out)
        };
        m.engine = Some(engine.clone());
        let mut now = Instant::now();
        let mut names: Vec<_> = loops().into_keys().collect();
        names.sort_unstable();
        for name in names {
            let at = match name {
                ROADS => place("village", 300.0, 0.0),
                zone => place(zone, 0.0, 0.0),
            };
            let mut rounds = 0;
            while m.tracks.len() != 1 || m.tracks[0].name != name {
                now += Duration::from_millis(50);
                m.go_on(now, Some(&at), true, 1.0);
                std::thread::sleep(Duration::from_millis(2));
                rounds += 1;
                assert!(rounds < 10_000, "{name} never comes");
            }
            m.go_on(now + FADE, Some(&at), true, 1.0);
            now += FADE;
            let (mut sum, mut n) = (0.0, 0);
            while n < 320_000 {
                // SAFETY: as above.
                unsafe {
                    let how: AVAudioEngineManualRenderingStatus = objc2::msg_send![
                        &engine,
                        renderOffline: 4096_u32,
                        toBuffer: &*out,
                        error: std::ptr::null_mut::<*mut NSError>()
                    ];
                    assert_eq!(how, AVAudioEngineManualRenderingStatus::Success);
                    let left = (*out.floatChannelData()).as_ptr();
                    let part = std::slice::from_raw_parts(left, out.frameLength() as usize);
                    sum += part.iter().map(|v| f64::from(v * v)).sum::<f64>();
                    n += part.len();
                }
            }
            let loud = (sum / n as f64).sqrt();
            println!("{name}: loudness {loud:.4} over ten seconds");
            assert!(loud > 0.005, "{name} is silent: {loud}");
        }
    }
    #[test]
    fn a_loop_comes_goes_on_without_a_seam_and_isnt_silent() {
        let folder = std::env::var("MUSIC").unwrap_or_default();
        let file = Path::new(&folder).join("music-roads.m4a");
        if !file.is_file() {
            eprintln!("skipped: MUSIC doesn't say where the files are");
            return;
        }
        let seconds = loops()[ROADS];
        let piece = unpacked(&file, seconds).expect("it opens");
        let mut m = Music::new(Path::new(&folder), 1.0);
        // SAFETY: plain calls; the pointers are to buffers that live here, read within their length.
        unsafe {
            let engine = AVAudioEngine::new();
            let format = AVAudioFormat::initStandardFormatWithSampleRate_channels(
                AVAudioFormat::alloc(),
                32_000.0,
                2,
            )
            .unwrap();
            let offline = AVAudioEngineManualRenderingMode::Offline;
            engine
                .enableManualRenderingMode_format_maximumFrameCount_error(offline, &format, 4096)
                .unwrap();
            m.engine = Some(engine.clone());
            let began = Instant::now();
            m.loud = (1.0, began);
            m.change(began, ROADS, &piece).unwrap();
            m.fade(began + FADE);
            let out = AVAudioPCMBuffer::initWithPCMFormat_frameCapacity(
                AVAudioPCMBuffer::alloc(),
                &format,
                4096,
            )
            .unwrap();
            let frames = (seconds * 32_000.0).round() as usize;
            let mut all = Vec::new();
            while all.len() < frames + 64_000 {
                let how: AVAudioEngineManualRenderingStatus = objc2::msg_send![
                    &engine,
                    renderOffline: 4096_u32,
                    toBuffer: &*out,
                    error: std::ptr::null_mut::<*mut NSError>()
                ];
                assert_eq!(how, AVAudioEngineManualRenderingStatus::Success);
                let left = (*out.floatChannelData()).as_ptr();
                let n = out.frameLength() as usize;
                all.extend_from_slice(std::slice::from_raw_parts(left, n));
            }
            let loud = |s: &[f32]| (s.iter().map(|v| v * v).sum::<f32>() / s.len() as f32).sqrt();
            assert!(loud(&all) > 0.01, "silent: {}", loud(&all));
            // The second round is the first one again, and no step at the seam is larger than elsewhere.
            let step = |s: &[f32]| {
                s.windows(2)
                    .map(|w| (w[1] - w[0]).abs())
                    .fold(0.0, f32::max)
            };
            let seam = step(&all[frames - 32..frames + 32]);
            let near = step(&all[frames - 16_000..frames - 32]);
            assert!(
                seam <= near * 1.5,
                "a step of {seam} at the seam, and {near} before it"
            );
            let apart = all[20_000..60_000].iter().zip(&all[frames + 20_000..]);
            let apart = apart.map(|(a, b)| (a - b).abs()).fold(0.0, f32::max);
            assert!(apart < 1e-3, "the second round is another: {apart}");
        }
    }
}
