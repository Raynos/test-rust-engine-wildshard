//! The options in the page's address. `web/README.md` lists them.

use gpu::rows::Lacks;

use crate::flight::Pose;
use crate::share::Share;
use crate::who::{Called, Who};

/// Whom the page or its address wants to be, by name: they don't know whom the world has.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Asked {
    Nobody,
    Always(Called),
    #[default]
    Zones,
}

/// Whom one wants to be on foot.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Choice {
    /// Nobody: one sees with one's own eyes.
    Nobody,
    Always(Who),
    /// The spirit on the roads, and in each zone its hero.
    #[default]
    Zones,
}
impl Asked {
    /// Whoever the world doesn't have is the zone's own.
    pub fn choice(self) -> Choice {
        match self {
            Asked::Nobody => Choice::Nobody,
            Asked::Zones => Choice::Zones,
            Asked::Always(called) => called.who().map_or(Choice::Zones, Choice::Always),
        }
    }
    /// As a number, above 0, by which the page tells its worker.
    pub fn number(self) -> usize {
        match self {
            Asked::Nobody => 1,
            Asked::Zones => 2,
            Asked::Always(called) => 3 + called.number() as usize,
        }
    }
    /// None: nobody has said anything.
    pub fn numbered(n: usize) -> Option<Asked> {
        match n {
            0 => None,
            1 => Some(Asked::Nobody),
            2 => Some(Asked::Zones),
            n => Some(Asked::Always(Called::numbered(n as u32 - 3))),
        }
    }
}

/// `Params::late`: from here on the last pages come whether anybody needs them or not.
pub const LATE_AT_ONCE: u32 = 2;

#[derive(Clone, Debug, PartialEq)]
pub struct Params {
    /// Shard files under `/data/`, without `.wshard`. Without any, the made-up test world.
    pub zones: Vec<String>,
    /// A world file there, without `.wsworld`, which names its own shards.
    pub world: Option<String>,
    /// What stands behind the names of the world's files and the tables online, such as "-43": the page says so,
    /// `tools/pages/names.ts` has it, and no address can. Empty on a page that isn't online.
    pub made: String,
    /// What held in this browser on earlier visits: `rests.rs`.
    pub rested: String,
    /// `remembers=0`: detail grows from as little as it did before anybody remembered, to compare.
    pub remembers: bool,
    /// The zones fill `copies` x `copies` cells, shuffled.
    pub copies: i32,
    /// How long to measure, in seconds; 0 goes on for ever.
    pub secs: f64,
    pub pipelines: usize,
    pub shaders: usize,
    pub ops: usize,
    /// Where the real shaders fade out, in metres. The contract's 240, or `None` to draw
    /// them at any distance, which is the heaviest case.
    pub live: Option<f32>,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub scale: f32,
    /// So many pixels are drawn for one of the page's own, but never more than the screen has. 0: all that it has.
    pub density: f32,
    /// How much of the card to take. `None`: what fits the machine.
    pub pools: Option<Share>,
    /// So many pages in place of what `pools` has: for trials.
    pub pages: Option<u32>,
    /// So many of them at first, `PoolSizes::first`.
    pub first: Option<u32>,
    /// What a computer's pool has beyond its first pages (`gpu::late`) comes as soon as somebody near needs it (1), or in any case at
    /// the start (`LATE_AT_ONCE`). 0: all pages are there before anything else, in one buffer. 3: as 2, but the card says no.
    pub late: u32,
    /// So many of the tiles at first, `PoolSizes::tiles_first`.
    pub first_tiles: Option<u32>,
    /// So many tiles in place of what the pools' size has.
    pub tiles: Option<u32>,
    /// Workers that load, 1 to 4. Fewer only to measure what they are good for.
    pub loaders: Option<u32>,
    /// Pieces of docs/memory-1gb-plan.md, all off: `tight`, `most`, `shows`, `hidefolk`, `fixed` and `ring` in the address.
    pub trials: gpu::rows::Trials,
    /// Whether a computer in high graphics is a lean one, `Trials::lean`: fixed small stores, one pass and rules of its own for what a
    /// full list draws. `LEAN_COMPUTERS` without a word, `lean=1` for whoever tries it.
    pub lean: bool,
    /// Whether a lean computer's device that is opened for a place with very many shapes gives them more pages, `sizes_at`. Off.
    pub roomy: bool,
    /// Whether shapes are packed while loading, `trials.tight`. Without a word computers and iPhones do: `on_machine`.
    pub tight: Option<bool>,
    /// Millions of bytes that may be on their way at once: answers, downloads and zones that are being opened. 0: as before.
    /// `None`: by the machine, `OnBrowser::way`.
    pub way: Option<u32>,
    /// Whether shapes that lay on the card stay ready in memory for when one comes back.
    pub ready: bool,
    /// Whether the loaders' answers give their memory back as soon as they are on the card, and not when the browser tidies up.
    /// `gives=0`: the old way.
    pub gives: bool,
    /// The world's air, `gpu::rows::AIR`, or with `airs` the numbers that stand there, as many as are given. `None`: on computers in high
    /// graphics, for the zones that ask for it. `air=0`: nowhere. `air=1`: all of it in every zone, to try it out.
    pub air: Option<bool>,
    pub airs: gpu::rows::Air,
    /// After so many seconds in which nobody asked for anything all loaders but one end: see `rest`. 0: never. `None`: by the
    /// browser, `OnBrowser::rests`.
    pub rests: Option<f64>,
    /// Frames the graphics card may be behind.
    pub ahead: u64,
    /// So many pictures a second the picture's size has to hold: `fit::Pace::held`. 0: `ms` alone decides, and so it
    /// does without a word about it, but on a phone in low graphics: `PHONES_HOLD`.
    pub hold: Option<f64>,
    /// So many pictures a second are enough. 0: as many as the screen shows.
    pub fps: f64,
    pub cap: usize,
    /// Shaders made at once until one can fly.
    pub compiles: usize,
    /// KB of a piece, only to measure what the size is good for: on a visit with an empty disk.
    pub packs: Option<u32>,
    /// KB that nobody wants between two pieces of one request, at most.
    pub gap: Option<u32>,
    /// Little is loaded ahead at once: `Line::gently`. Where nobody says anything about it the browser decides: `OnBrowser::gently`.
    pub gently: Option<bool>,
    /// Every so many seconds the browser gets a reason to tidy up, for trials: see `tidy`. 0: never.
    pub tidy: f64,
    /// The line that loads ahead knows where a zone's models stand: `Spots`. See `Params::knows`.
    pub stands: bool,
    /// Triangles that a copied shape may have for each pixel of the disc round it before its coarser form takes over, or 0
    /// for as many as there are: see `fewer.rs`. `DENSE` on lean computers.
    pub dense: Option<f32>,
    /// How much is left of the distances at which small and near things end in a zone with far too many shapes, 1 for all: see
    /// `ends.rs`. For trials: nothing sets it by itself yet.
    pub ends: Option<f32>,
    /// `Trials::shows`, if the address says so.
    pub shows: Option<u32>,
    /// What is wanted takes its neighbours along: `order::ALONG`. See `Params::rides`.
    pub along: bool,
    /// Until one can fly, only what that needs is asked for.
    pub only: bool,
    /// Until one can fly, so many times as much counts an outline that is wrong against the sky.
    pub sky: f32,
    /// Percent of the picture's height that the far shape of a zone may be wrong by when a flight begins.
    pub shown: f32,
    /// Percent of the picture's height that an outline of a far zone may be wrong by against the sky when a flight
    /// begins. A zone with a worse one waits in mist until it's right. 0: none does.
    pub mist: f32,
    pub overlay: bool,
    /// The loading screen; `web/loading.js` reads it for itself.
    pub loading: bool,
    /// The camera goes through everything. Key N.
    pub noclip: bool,
    /// Starts on foot. Key F.
    pub walk: bool,
    /// Where one starts, if not in the middle: seven numbers, as they stand in a pose behind its time. The app takes it as an
    /// option. No address of the page can: there it is where the page before stood, when it loaded itself again.
    pub at: Option<Pose>,
    /// Whom one sees from behind on foot, if one doesn't look through their eyes.
    pub hero: Asked,
    /// Seconds in which one body turns into another.
    pub change: f32,
    /// A made-up crowd, to look at and to measure: `made_up.rs`.
    pub crowd: usize,
    /// So many of them ride, close by.
    pub riders: usize,
    /// The made-up crowd has names over their heads.
    pub names: bool,
    /// The people who live in the zones are there.
    pub folk: bool,
    /// Samples a pixel: 1, or 4 for smooth edges.
    pub aa: u32,
    /// How many times as far out all plants of a field stand. 0 is no plants. Below 1 they are wider, too: `grow.wgsl`.
    pub plants: f32,
    /// The share of its full distance out to which every step of detail is shown, land, copies
    /// and plants alike.
    pub detail: f32,
    /// Pixels of error by which detail comes back in a second where there is room. 0: slowly, and only
    /// in flight. `Config::back_px_per_s`.
    pub back: f32,
    /// Things are asked for so many seconds of flight at top speed before they are needed: `Config::lead_s`. Near the ground
    /// that is 100 m/s, so a second of it is 100 m, also for somebody who walks.
    pub lead: f32,
    /// `Config::behind_in_flight`: so many halvings coarser is what lies behind the camera while one flies. A trial for low
    /// graphics: less is copied. 0 is off, 2 the most.
    pub behind: f32,
    /// Kilobytes copied to the graphics card in 1/120 s, at the most: `Config::frame_bytes`. Where the address says nothing:
    /// `Params::copies`.
    pub copied: Option<u32>,
    /// In fast flight detail is chosen for a picture of only this part of its height: `World::swift`. What is near flies past
    /// before anybody could look at it, and loading it takes a hot phone the power that its pictures need. 1 is off.
    /// Where the address says nothing the pools decide: `swift_on`.
    pub swift: Option<f32>,
    /// While the picture is drawn much smaller than the canvas, detail is chosen for so much of its height at least:
    /// `steering::Fewer`. 1 is off.
    pub fewer: f32,
    /// Seconds until whoever stops after such flight has all of the detail again.
    pub regain: f32,
    /// A picture is sent before the streamer works for the next one: `World::update`. For Safari, which begins a worker's next
    /// picture only when the graphics card is done with the last, so that otherwise each of the two waits for the other.
    pub early: bool,
    /// Small pictures that repeat lie on the card as pictures of their own, `small.rs`. `small=0` is off: `Params::small_whole`.
    pub small: Option<bool>,
    /// Of so many pictures one is drawn, and the others are that one, moved to where the camera is then: `Renderer::draw_between`.
    pub between: u32,
    /// Where only few of the zones' own shaders are made: 1 loads no picture that nothing reads, 2 no near page either.
    pub worn: u32,
    /// Where all of the zones' own shaders are made: what only those read comes no further off than they draw. `apart=0` loads it as
    /// far off as it would show.
    pub apart: bool,
    /// 0: each page on the card takes 16 KiB. 1: only as many pieces of 2 KiB as it needs. 2: the same, and what lies there can
    /// be checked, see `right_pages`. Without a word 1: see `Params::in_pieces`.
    pub pieces: Option<u32>,
    /// `Config::far_first` near a very large kind, for trials: 0.75 as everywhere else, 0 where all detail gives way alike.
    pub far_first: Option<f32>,
    /// `stays=0`: on a lean computer large copies give way with the land again, for trials: `Config::copies_stay`.
    pub stays: bool,
    /// `look=90`: on a lean computer zones' own look stays up to so many metres off, for trials: `Config::look_least`.
    pub look: f32,
    /// `turns=1` and `big=8`: the same for `Config::turns` and `Config::big`.
    pub turns: f32,
    pub big: f32,
    /// When the pages are full, what lies outside the view gives way first: `Config::view_first`.
    /// With `view=0` everything around gives way together.
    pub view: bool,
    /// The low graphics, which phones get by themselves: `Params::go_low`.
    pub low: bool,
    /// It runs on a phone or a tablet: `on_machine`. High graphics there are drawn finer, but take no more memory.
    pub phone: bool,
    /// So many of the zones' own shaders may be there at once, and those of a zone that loses its seat are dropped. Without it
    /// `needs::BUDGETS` says how many sit, and they stay as long as there is room. See `OnBrowser::own`.
    pub own: Option<u32>,
    /// Zones wear the painted look also close by, and only what can't do without gets its own shader: `needs::Shaders`.
    pub painted: u32,
    /// So many times smaller each way the sky is drawn: `gpu::rows::Setup::sky_smaller`.
    pub skies: u32,
    /// Painted floors take their colours from a picture of them: `floors.rs`.
    pub floors: bool,
    /// The ring road has its lines in the painted look, where that is seen close by: `gpu::rows::Setup::road`. Off only to compare.
    pub road: bool,
    /// Every shader has only the parts it uses: `gpu::rows::Setup::parts`. Off until a release renews the phones' shaders anyway.
    pub parts: bool,
    /// They have a grain from close by: `format::coder::grain`.
    pub grain: bool,
    /// Leave out what near ground and buildings hide.
    pub hiding: bool,
    /// The least size of a near trunk that hides things, in thousandths of half the screen's height. 0: none does.
    pub trunks: u32,
    /// The world in two passes, the second only what the first doesn't hide: `Setup::passes`. 1: where that pays, 2: always.
    pub passes: u32,
    /// `Setup::once`. 0 keeps the first pass's samples for the second, as up to release 60.4: 375 MB more in the wood, but 20 took
    /// 1.05 ms longer there (quiet, 29 December). `once=1` in the address is 20.
    pub once: u32,
    /// 1: what zones are trying out in light and picture, 2: and shadows and an even glow in all of them. And how strong the wide glow is: `looks::try_out`.
    pub looks: u32,
    pub wide: f32,
    /// The shadow picture: 0 never, 1 where a zone asks for it, 2 the same but drawn anew each time.
    pub sun: u32,
    /// Live shadows fall only on land with the same sun as the zone that throws them, but for its rim: `World::number_of`. Off, `own_sun=1`, until its
    /// pictures have been looked at. Without it every zone with live shadows throws them on all land that reads them.
    pub own_sun: bool,
    /// The picture gets darker towards its corners, in zones whose original does.
    pub frame: bool,
    /// For trials: dark lines where things meet are so strong in every zone, or none with 0: `Look::contact`.
    pub contact: Option<f32>,
    /// Shafts of sun, in zones whose original has them, if the address says something of them: `Params::has_shafts`.
    pub shafts: Option<bool>,
    /// Sunbeams in the air, if the address says something of them: `Params::has_beams`.
    pub beams: Option<bool>,
    /// The eye that gets used to dark and bright, in zones that ask for one: `Params::has_eye`.
    pub eye: Option<bool>,
    /// Mips that low graphics read a texture from: 1, or 2 as high ones always do, to compare. `Setup::one_mip`.
    pub mips: u32,
    /// What the card counts as not having, so that any Mac shows what a lesser one would.
    pub lacks: Lacks,
    /// So many helpers make every pipeline before the card that draws does. 0: that one makes them alone. Without a word
    /// about it the browser's engine decides: `OnBrowser::makers`.
    pub makers: Option<u32>,
    /// Every shader is new to this card, another time for each number but 0.
    pub fresh: u32,
    /// The card times its passes, once all is loaded. Some Macs lose the card by that.
    pub clock: bool,
    /// Milliseconds a frame may take on the card before detail gives way. 0: as long as it likes.
    pub ms: f32,
    /// To find out what costs what, see `FrameView::test`.
    pub hide: u32,
    pub within: u32,
    /// A new device on the way to another place, see trip.rs: 0 never, 1 on every lean computer, and otherwise only where the stores are
    /// the large ones. For a test, 2 and 3: the new one is refused once each time, or always.
    pub anew: Option<u32>,
    /// `Renderer::reads`.
    pub reads: u32,
    /// `Renderer::edges`.
    pub edges: bool,
    /// `Renderer::shares_cuts`, for low graphics.
    pub shared: bool,
    /// The glow round things brighter than white.
    pub bloom: bool,
    /// Kills the graphics device this long after measuring starts, to test recovery.
    pub lose: Option<f64>,
    /// The same, in seconds since the page was opened.
    pub lose_at: Vec<f64>,
    /// As if for this reason; by itself the browser says that we did it.
    pub lose_why: Option<String>,
}

impl Default for Params {
    fn default() -> Self {
        Params {
            zones: Vec::new(),
            world: None,
            made: String::new(),
            rested: String::new(),
            remembers: true,
            copies: 1,
            secs: 0.0,
            pipelines: 48,
            shaders: 8,
            ops: 150,
            live: None,
            width: None,
            height: None,
            scale: 1.0,
            density: 0.0,
            pools: None,
            pages: None,
            first: None,
            first_tiles: None,
            tiles: None,
            late: 1,
            loaders: None,
            trials: gpu::rows::Trials::default(),
            lean: LEAN_COMPUTERS,
            roomy: false,
            tight: None,
            way: None,
            ready: false,
            gives: true,
            air: None,
            airs: gpu::rows::AIR,
            rests: None,
            ahead: 4,
            fps: 0.0,
            hold: None,
            cap: 192,
            compiles: 4,
            packs: None,
            gap: None,
            gently: None,
            tidy: 0.0,
            stands: true,
            dense: None,
            ends: None,
            shows: None,
            along: true,
            only: false,
            sky: 1.0,
            shown: 7.5,
            mist: 0.0,
            overlay: true,
            loading: true,
            noclip: true,
            walk: false,
            at: None,
            hero: Asked::Zones,
            change: crate::change::TAKES,
            crowd: 0,
            riders: 0,
            names: false,
            folk: true,
            aa: 4,
            plants: 1.0,
            detail: 1.0,
            back: 0.8,
            lead: 1.0,
            behind: 0.0,
            copied: None,
            swift: None,
            fewer: 1.0,
            regain: 2.0,
            early: false,
            small: None,
            between: 0,
            worn: 0,
            apart: true,
            pieces: None,
            far_first: None,
            stays: true,
            look: 0.0,
            turns: 0.4,
            big: 4.0,
            view: true,
            low: false,
            phone: false,
            own: None,
            painted: 0,
            skies: 1,
            floors: false,
            road: true,
            parts: false,
            grain: false,
            hiding: true,
            trunks: 20,
            passes: 1,
            once: 0,
            looks: 0,
            wide: 1.0,
            sun: 1,
            own_sun: false,
            frame: true,
            contact: None,
            shafts: None,
            beams: None,
            eye: None,
            mips: 1,
            lacks: Lacks::default(),
            fresh: 0,
            makers: None,
            clock: false,
            ms: 6.0,
            hide: 0,
            within: 0,
            anew: None,
            reads: 1,
            edges: false,
            shared: false,
            bloom: false,
            lose: None,
            lose_at: Vec::new(),
            lose_why: None,
        }
    }
}

/// Pages of a computer in low graphics at most, reckoned as whole ones. In pieces they hold a city at 60 % of its detail and rest,
/// where 49,152 whole ones had 3 % and never did. Counted on 28 December 2026, at 1,504 rows.
const LOW_PAGES: u32 = 54_000;
/// With pages in pieces so many are there at first: as much fits as into 45,504 whole ones.
const PIECES_AT_FIRST: u32 = 39_500;

/// What the page's settings have a switch for: `web/menu.js`.
const SWITCHES: [&str; 4] = ["density", "sun", "bloom", "aa"];

impl Params {
    /// Whether anything is made and drawn for shafts of sun. Never in low graphics, and on phones only for who asks for it, until
    /// their price is known there.
    pub fn has_shafts(&self) -> bool {
        !self.low && self.shafts.unwrap_or(!self.phone)
    }

    /// `View::air`.
    pub fn air(&self) -> gpu::rows::Air {
        if self.air.unwrap_or(!self.low && !self.phone) { self.airs } else { Default::default() }
    }

    /// The same for sunbeams in the air.
    pub fn has_beams(&self) -> bool {
        !self.low && self.beams.unwrap_or(!self.phone)
    }

    /// Whether small pictures that repeat lie on the card whole. Up to 8 MB there, so not on phones and not in low graphics.
    pub fn small_whole(&self) -> bool {
        self.small.unwrap_or(!self.low && !self.phone)
    }

    /// Whether a zone that asks for an eye has one. On phones and in low graphics only for who asks for it, until its price is known.
    pub fn has_eye(&self) -> bool {
        self.eye.unwrap_or(!self.low && !self.phone)
    }

    /// See `pieces`. Phones too: in the same 8,192 pages floating islands, a night market and a wood of pines come out much finer.
    pub fn in_pieces(&self) -> u32 {
        self.pieces.unwrap_or(1)
    }

    /// `sizes` of a device that is opened for one place. `large`: `steering::wants_all_pages` of the zone there.
    pub fn sizes_at(&self, share: Share, large: bool) -> gpu::rows::PoolSizes {
        let trials = gpu::rows::Trials { roomy: self.roomy && large && self.trials.lean, ..self.trials };
        Params { trials, ..self.clone() }.sizes(share)
    }

    pub fn sizes(&self, share: Share) -> gpu::rows::PoolSizes {
        let sizes = share.sizes();
        if self.trials.lean {
            let lean = gpu::rows::PoolSizes { trials: self.trials, ..sizes }.lean();
            let pages = self.pages.unwrap_or(lean.pages);
            let tiles = self.tiles.map_or(lean.tiles, |n| n.next_multiple_of(8));
            return gpu::rows::PoolSizes { pages, first: pages, tiles, tiles_first: tiles, ..lean };
        }
        let first = if self.in_pieces() > 0 { sizes.first.min(PIECES_AT_FIRST) } else { sizes.first };
        // Eight tiles lie side by side in each layer of their picture.
        let tiles = self.tiles.map_or(sizes.tiles, |n| n.next_multiple_of(8));
        // Half of them were read by nobody. A phone needs up to 3,986 without those, reckoned from a count of 57 places of the
        // ten zones on 27 December 2026, and it may need 95 % of its pool: 4,134 of 4,352.
        let tiles = match self.worn > 0 && self.painted > 0 && self.tiles.is_none() {
            true => (tiles / 2).max(tiles.min(4_352)),
            false => tiles,
        };
        // An iPhone 13 has 60 pictures a second with so many in low graphics, and its page stays under 900 MB. In high ones it was
        // ended for its memory with 12,288.
        let pages = match (self.low, self.phone) {
            (true, _) | (_, true) if has_few(sizes) => sizes.pages.min(8_192),
            (true, _) => sizes.pages.min(LOW_PAGES),
            _ => sizes.pages,
        };
        // Packed, a computer's store holds as much in five eighths of the room. What the address asks for counts as it is.
        let ours = gpu::rows::PoolSizes { pages, first, ..sizes };
        let gpu::rows::PoolSizes { pages, first, .. } = if self.trials.tight { ours.packed() } else { ours };
        gpu::rows::PoolSizes { trials: self.trials, pages: self.pages.unwrap_or(pages), first: self.first.unwrap_or(first), tiles, tiles_first: self.first_tiles.map_or(sizes.tiles_first, |n| n.next_multiple_of(8)), ..sizes }
    }

    /// Whether each way to another place has a device of its own: trip.rs.
    pub fn goes_anew(&self, share: Share) -> bool {
        cfg!(target_arch = "wasm32") && self.trials.lean && self.anew.map_or(!share.is_small(), |n| n > 0)
    }

    /// `swift` with these pools. In low graphics an iPhone's take half: hot and with `between=2`, one had 60 pictures a second in
    /// fast flight then, and 54 to 59 without. Only over 25 m/s: whoever stands, walks or rides sees all of it.
    pub fn swift_on(&self, share: Share) -> f32 {
        let less = self.low && has_few(share.sizes());
        self.swift.unwrap_or(if less { 0.5 } else { 1.0 })
    }

    /// `copied` in bytes. With 512 KB up to 39 % of the picture stood there without its colours in flight at 40 m/s through a city,
    /// with 1 MB up to 3 %, and 99 of 100 pictures took the processor as long as before. With 2 MB they took it 1.5 ms longer.
    /// Phones and low graphics keep the half until somebody has measured the whole there.
    pub fn copies(&self) -> u32 {
        self.copied.unwrap_or(if self.low || self.phone { 512 } else { 1024 }) * 1024
    }

    /// Whether its loaders say where models stand. Not on a phone, which asks for the same in the same order as before, nor where
    /// little is loaded ahead.
    pub fn knows(&self) -> bool {
        self.stands && !self.phone && self.gently != Some(true)
    }
    /// Whether requests take neighbours along. Where and why not, as above.
    pub fn rides(&self) -> bool {
        self.along && !self.phone && self.gently != Some(true)
    }

    /// What goes by the machine and not by the graphics that are picked, except where the address has said it. `browser`: what
    /// it calls itself.
    pub fn on_machine(&mut self, browser: &str, phone: bool) {
        self.phone = phone;
        let on = OnBrowser::of(browser, phone, self.low);
        self.makers.get_or_insert(on.makers);
        self.loaders.get_or_insert(on.loaders);
        self.rests.get_or_insert(on.rests);
        self.way.get_or_insert(on.way);
        self.gently.get_or_insert(on.gently);
        // An iPhone 13 was as fast with packed shapes as with plain ones, 37 to 38 pictures a second over four visits begun at the same
        // warmth, in the same memory, and nearer shapes fit into its store. Nobody has tried it on an Android phone.
        self.trials.tight = *self.tight.get_or_insert(!phone || is_safaris(browser));
        // `?tight=0` is the page as it was before, to compare.
        self.trials.lean = self.lean && !phone && !self.low && self.trials.tight;
        if self.trials.lean {
            // One pass, and nothing that comes later.
            (self.passes, self.once, self.late, self.trials.tight) = (0, 0, 0, true);
            self.dense.get_or_insert(DENSE);
            self.trials.shows = self.shows.unwrap_or(1);
            // Small corners, `Trials::thin`, took 54 MB off the peak, and the edges of joints between paving stones frayed by a pixel. So they
            // stay off, and no word in the address asks for them.
            self.look = if self.look > 0.0 { self.look } else { LEAN_LOOK };
        }
        if phone && self.low {
            self.hold.get_or_insert(PHONES_HOLD);
        }
        // The painted look has few shaders anyway.
        let most = if self.trials.lean { Some(LEAN_OWN) } else { on.own };
        self.own = self.own.or(most.filter(|_| self.painted == 0));
    }

    /// Real zones, and not the made-up test world.
    pub fn real(&self) -> bool {
        self.world.is_some() || !self.zones.is_empty()
    }

    /// The address of a file that goes with the world as a whole.
    pub fn beside(&self, name: &str, ending: &str) -> String {
        beside(&self.made, name, ending)
    }

    /// The options in an address, or nothing if none of them is ours: Facebook, mail programs and others
    /// hang their own names on a link that somebody shares. What they say is nobody's business here, and
    /// may stand for a person, so it doesn't go into a report either.
    pub fn ours(query: &str) -> &str {
        let known = |part: &str| {
            let (name, value) = part.split_once('=').unwrap_or((part, "1"));
            Params::default().set(name, value) != Some(false)
        };
        let mut parts = query.trim_start_matches('?').split('&');
        if parts.any(known) { query } else { "" }
    }

    /// What the low graphics are. Measured on an iPhone 13, on which one zone's own shaders alone gave 8 pictures a
    /// second.
    fn go_low(&mut self) {
        self.low = true;
        // Water has its own shader here too: painted it is one smooth colour, without waves, foam or light on it. On an iPhone 13
        // that costs nothing in a wide bay, and 2 to 3 of 45 pictures a second with its shore all over the screen.
        self.painted = 3;
        self.floors = true;
        self.grain = true;
        // Four samples took three quarters of the time there: a wood went from 14 pictures a second to 58.
        self.aa = 1;
        self.edges = true;
        // The size stays as it is picked, or the picture would get soft and sharp by itself.
        (self.density, self.ms) = (1.0, 0.0);
        self.sun = 0;
        self.fps = 60.0;
        // Safari begins a picture only when the card is done with the last. A chip that has to wait in between slows its clock.
        self.early = true;
        self.worn = 2;
        // What takes a hot phone its pictures in flight is the loading. So less is asked for ahead, and plants stand as far out as
        // one can tell them apart. For how many loaders do it see `OnBrowser::loaders`.
        (self.lead, self.plants) = (0.25, 0.35);
    }

    /// `low`: what the page's setting says, and `picked` its switches, written like an address. The address goes before
    /// both, also in every single thing that low graphics change.
    pub fn on_page(query: &str, low: bool, picked: &str) -> Result<Params, String> {
        let ours = Params::ours(query).trim_start_matches('?');
        let mut told = ours.split('&').filter_map(|part| match part {
            "low" | "low=1" | "low=true" => Some(true),
            "low=0" | "low=false" => Some(false),
            _ => None,
        });
        Params::read(ours, told.next_back().unwrap_or(low), picked)
    }

    /// Reads `?mode=scene&secs=30`. Beside an option of ours, one it doesn't know is an error, so a
    /// typing mistake can't quietly spoil a measurement.
    pub fn parse(query: &str) -> Result<Params, String> {
        Params::on_page(query, false, "")
    }

    fn read(query: &str, low: bool, picked: &str) -> Result<Params, String> {
        let mut p = Params::default();
        if low {
            p.go_low();
        }
        let parts = || {
            let all = query.split('&');
            all.filter(|s| !s.is_empty())
        };
        let any = |names: &[&str]| parts().any(|s| names.iter().any(|n| s.starts_with(n)));
        // The made-up test world is only for who asks for a `mode` and no zone.
        if !any(&["zone=", "world=", "mode="]) {
            p.world = Some(WORLD.into());
        }
        if p.real() || any(&["zone=", "world="]) {
            // A real zone starts out as the contract says it should look.
            (p.live, p.bloom) = (Some(240.0), true);
        }
        // They come out of the browser's store, where anything may stand. What makes no sense is as if it weren't there.
        for (name, value) in picked.split('&').filter_map(|s| s.split_once('=')) {
            if SWITCHES.contains(&name) {
                p.set(name, value);
            }
        }
        for part in parts() {
            let (name, value) = part.split_once('=').unwrap_or((part, "1"));
            match p.set(name, value) {
                Some(true) => {}
                Some(false) => return Err(format!("can't use {name}=…")),
                None => return Err(format!("can't use {name}={value}")),
            }
        }
        Ok(p)
    }

    /// None: it can't have this value. `Some(false)`: nobody knows the name.
    fn set(&mut self, name: &str, value: &str) -> Option<bool> {
        fn between<T: std::str::FromStr + PartialOrd>(v: &str, low: T, high: T) -> Option<T> {
            v.parse().ok().filter(|n| *n >= low && *n <= high)
        }
        let on = || match value {
            "1" | "true" => Some(true),
            "0" | "false" => Some(false),
            _ => None,
        };
        match name {
            "mode" => (value == "scene").then_some(())?, // the made-up test world: `read`
            "zone" => {
                self.zones = value.split(',').map(file_name).collect::<Option<_>>()?;
            }
            "world" => self.world = Some(file_name(value)?),
            "copies" => self.copies = between(value, 1, 9)?,
            "secs" => self.secs = between(value, 0.0, 86_400.0)?,
            "pipelines" => self.pipelines = between(value, 1, 192)?,
            "shaders" => self.shaders = between(value, 1, 8)?,
            "ops" => self.ops = between(value, 12, 1200)?,
            "live" if value == "all" => self.live = None,
            "live" => self.live = Some(between(value, 1.0, 1e6)?),
            "w" => self.width = Some(between(value, 16, 8192)?),
            "h" => self.height = Some(between(value, 16, 8192)?),
            // A size from the address stands as it is.
            "scale" => (self.scale, self.density) = (between(value, 0.1, 2.0)?, 0.0),
            "density" => self.density = between(value, 0.0, 4.0)?,
            "pools" => self.pools = Some(Share::named(value)?),
            "pages" => self.pages = Some(between(value, 2_048, 65_536)?),
            "first" => self.first = Some(between(value, 2_048, 65_536)?),
            "late" => self.late = between(value, 0, 3)?,
            "firsttiles" => self.first_tiles = Some(between(value, 512, 32_768)?),
            "tiles" => self.tiles = Some(between(value, 512, 32_768)?),
            "cap" => self.cap = between(value, 48, 192)?,
            "compiles" => self.compiles = between(value, 1, 48)?,
            "packs" => self.packs = Some(between(value, 1, 64)?),
            "gap" => self.gap = Some(between(value, 0, 64)?),
            "gently" => self.gently = Some(value != "0"),
            "tidy" => self.tidy = between(value, 0.0, 60.0)?,
            "stands" => self.stands = on()?,
            "dense" => self.dense = Some(between(value, 0.0, 64.0)?),
            "ends" => self.ends = Some(between(value, 0.1, 1.0)?),
            "along" => self.along = on()?,
            "only" => self.only = on()?,
            "sky" => self.sky = between(value, 1.0, 4.0)?,
            "mist" => self.mist = between(value, 0.0, 10.0)?,
            "shown" => self.shown = between(value, 0.5, 100.0)?,
            "worn" => self.worn = between(value, 0, 2)?,
            "apart" => self.apart = on()?,
            "pieces" => self.pieces = Some(between(value, 0, 2)?),
            "turns" => self.turns = between(value, 0.0, 1.0)?,
            "big" => self.big = between(value, 0.0, 100.0)?,
            "look" => self.look = between(value, 0.0, 240.0)?,
            "stays" => self.stays = on()?,
            "farfirst" => self.far_first = Some(between(value, 0.0, 1.0)?),
            "loaders" => self.loaders = Some(between(value, 1, 4)?),
            "tight" => {
                self.trials.tight = on()?;
                self.tight = Some(self.trials.tight);
            }
            "most" => self.trials.most = between(value, 0, 20_000)?,
            "shows" => (self.trials.shows, self.shows) = (between(value, 0, 2)?, Some(between(value, 0, 2)?)),
            "hidefolk" => self.trials.hides_folk = on()?,
            "fixed" => self.trials.fixed = on()?,
            "ring" => self.trials.ring = on()?,
            "lean" => self.lean = on()?,
            "roomy" => self.roomy = on()?,
            "way" => self.way = Some(between(value, 0, 1_000)?),
            "ready" => self.ready = on()?,
            "gives" => self.gives = on()?,
            "air" => self.air = Some(on()?),
            "airs" => {
                let own = value.split(',').map(|v| between(v, -1e6, 1e6)).collect::<Option<Vec<f32>>>()?;
                self.airs.as_flattened_mut().get_mut(..own.len())?.copy_from_slice(&own);
            }
            "rests" => self.rests = Some(between(value, 0.0, 3_600.0)?),
            "ahead" => self.ahead = between(value, 1, 4)?,
            "hold" => self.hold = Some(between(value, 0.0, 240.0)?),
            "fps" => self.fps = between(value, 0.0, 240.0)?,
            "overlay" => self.overlay = on()?,
            "loading" => self.loading = on()?,
            "menu" => _ = on()?, // for web/menu.js
            "bench" => {} // for web/menu.js
            "renew" => _ = between(value, 0, 1_000)?, // for web/index.html
            "noclip" => self.noclip = on()?,
            "walk" => self.walk = on()?,
            #[cfg(any(test, feature = "native"))] // the page has one world and no such option
            "at" => {
                let mut all = value.split(',').map(|v| between(v, -1e6, 1e6));
                let mut pose = [0.0; crate::flight::POSE];
                for n in &mut pose[1..] {
                    *n = all.next()??;
                }
                self.at = all.next().is_none().then_some(pose);
                self.at?;
            }
            "hero" => {
                self.hero = match value {
                    "0" => Asked::Nobody,
                    // Links of the first pages have 1 for the only hero there was. It isn't anybody's name.
                    "1" | "auto" => Asked::Zones,
                    name => Asked::Always(Called::of(name)?),
                }
            }
            "change" => self.change = between(value, 0.0, 60.0)?,
            "crowd" => self.crowd = between(value, 0, crate::others::MOST)?,
            "riders" => self.riders = between(value, 0, crate::others::MOST)?,
            "names" => self.names = on()?,
            "folk" => self.folk = on()?,
            "aa" => self.aa = value.parse().ok().filter(|n| matches!(n, 1 | 4))?,
            "plants" => self.plants = between(value, 0.0, 4.0)?,
            "detail" => self.detail = between(value, 0.25, 4.0)?,
            "back" => self.back = between(value, 0.0, 4.0)?,
            "view" => self.view = on()?,
            "low" => _ = on()?, // `on_page` has read it before all others
            "own" => self.own = Some(between(value, 1, format::limits::SHADERS.most)?),
            "painted" => self.painted = between(value, 0, 4)?,
            "floors" => self.floors = on()?,
            "road" => self.road = on()?,
            "parts" => self.parts = on()?,
            "grain" => self.grain = on()?,
            "skies" => self.skies = between(value, 1, 8)?,
            "hiding" => self.hiding = on()?,
            "trunks" => self.trunks = between(value, 0, 1000)?,
            "passes" => self.passes = between(value, 0, 2)?,
            // 1 is as much as by itself.
            "once" => self.once = match between(value, 0, 200)? { 1 => 20, n => n },
            "frame" => self.frame = on()?,
            "contact" => self.contact = Some(between(value, 0.0, 2.0)?),
            "shafts" => self.shafts = Some(on()?),
            "beams" => self.beams = Some(on()?),
            "eye" => self.eye = Some(on()?),
            "mips" => self.mips = between(value, 1, 2)?,
            "looks" => self.looks = between(value, 0, 2)?,
            "wide" => self.wide = between(value, 0.0, 4.0)?,
            "sun" => self.sun = between(value, 0, 2)?,
            "own_sun" => self.own_sun = on()?,
            "lacks" => self.lacks = Lacks::named(value)?,
            "makers" => self.makers = Some(between(value, 0, 8)?),
            "fresh" => self.fresh = between(value, 0, 9_999)?,
            "clock" => self.clock = on()?,
            "ms" => self.ms = between(value, 0.0, 100.0)?,
            "lead" => self.lead = between(value, 0.0, 4.0)?,
            "copied" => self.copied = Some(between(value, 64.0, 4096.0)? as u32),
            "behind" => self.behind = between(value, 0.0, 2.0)?,
            "swift" => self.swift = Some(between(value, 0.25, 1.0)?),
            "fewer" => self.fewer = between(value, 0.5, 1.0)?,
            "remembers" => self.remembers = on()?,
            "regain" => self.regain = between(value, 0.5, 20.0)?,
            "early" => self.early = on()?,
            "small" => self.small = Some(on()?),
            "between" => self.between = between(value, 0.0, 4.0)? as u32,
            "hide" => self.hide = between(value, 0, 3)?,
            "anew" => self.anew = Some(between(value, 0, 3)?),
            "within" => self.within = between(value, 0, 80)?,
            "reads" => self.reads = between(value, 1, 60)?,
            "bloom" => self.bloom = on()?,
            "edges" => self.edges = on()?,
            "shared" => self.shared = on()?,
            "lose" => self.lose = Some(between(value, 0.0, 86_400.0)?),
            "lose_at" => {
                let all = value.split(',').map(|v| between(v, 0.0, 86_400.0));
                self.lose_at = all.collect::<Option<_>>()?;
            }
            "lose_why" => {
                self.lose_why = Some(match value {
                    "memory" => "unknown: made up for a test: Insufficient Memory".into(),
                    "unknown" => "unknown: made up for a test".into(),
                    _ => return None,
                })
            }
            _ => return Some(false),
        }
        Some(true)
    }
}

/// The world an address without any option opens.
pub const WORLD: &str = "world";

/// A plain file name, which can't lead out of the data folder.
fn file_name(s: &str) -> Option<String> {
    let plain = |c: char| c.is_ascii_alphanumeric() || "-_.".contains(c);
    let good = !s.is_empty() && !s.starts_with('.') && s.chars().all(plain);
    good.then(|| s.into())
}

/// As many pages as an iPhone gets, or fewer.
/// Of `Params::way` millions of bytes: so many pages that may be asked for and not yet copied, and bytes of downloads. The rest is
/// for the zone that is being opened. Of 60 that is 16.8 MB of pages, 8 of downloads and 35 for the zone.
pub fn on_the_way(way: u32) -> [u64; 2] {
    let bytes = way as u64 * 1_000_000;
    [(bytes * 28 / 100).div_ceil(gpu::rows::PAGE_BYTES as u64), bytes * 2 / 15]
}

fn has_few(sizes: gpu::rows::PoolSizes) -> bool {
    sizes.pages <= gpu::rows::PoolSizes::IPHONE.pages
}

/// What the browser and the machine decide, where neither the address nor the settings have said it. All of it that is special
/// about a browser stands here. The browser's name decides, because the workers start before the card is known. Every browser on an
/// iPhone is Safari inside, and Chrome's name has Safari's engine in it too, but also its own: `is_safaris`.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct OnBrowser {
    /// How many workers load. What takes a hot iPhone 13 its pictures in flight is the loading, so one does it there. Each has a
    /// memory of its own too, which never shrinks: so two do it on a computer with Chrome's engine, 65 MB more than one. With one, up to
    /// 3,800 pages of a dense city still waited 16 s after a jump there.
    pub loaders: u32,
    /// `Params::way`: so that what is under way never piles up behind the loader.
    pub way: u32,
    /// After how many quiet seconds all loaders but one end: see `rest`. Only where ten fresh jumps out of ten had all their
    /// groups after it, and that is Chrome's engine on a computer in high graphics. An iPhone has one loader, so nothing could end
    /// there. Safari on a Mac has four, but there it isn't proved.
    pub rests: f64,
    /// Whether little is loaded ahead at once: on an iPhone, for the same reason. How much a full line takes from a hot one's
    /// pictures nobody has measured yet.
    pub gently: bool,
    /// How many helpers make the shaders. In Safari's engine the picture stands still while its card makes one: an iPhone 13 flew
    /// 57 s after a first visit began, and with a helper after 9. A Mac gets no helper: nobody has shown that it gains, and in the
    /// one visit that was tried all was sharp far later with it.
    pub makers: u32,
    /// How many of the zones' own shaders may be there at once, if fewer than elsewhere. Safari ends a page whose graphics process
    /// takes 300 MB, and there each shader stays with all that was read of it: an iPhone 13 came to 290 MB. The largest of the ten
    /// zones has 20 of its own beside its sky. One twelfth stays free, so 40 hold that one and, but for one pair, any second zone.
    /// What has no seat keeps its painted look.
    pub own: Option<u32>,
}

impl OnBrowser {
    /// `name`: what the browser calls itself. `low`: with the low graphics.
    pub fn of(name: &str, phone: bool, low: bool) -> OnBrowser {
        let (safaris, less) = (is_safaris(name), low || phone);
        // Where it was weighed: Chrome's engine on a computer, in high graphics.
        let weighed = !less && name.contains("Chrome/");
        OnBrowser {
            loaders: if less && safaris { 1 } else if weighed { 2 } else { 4 },
            way: if weighed { 60 } else { 0 },
            rests: if weighed { 10.0 } else { 0.0 },
            gently: less && safaris,
            makers: (phone && safaris) as u32,
            own: (phone && safaris).then_some(PHONES_OWN),
        }
    }
}

/// A phone in low graphics draws as many pixels as let it have so many pictures a second, from 0.8 each way for one of the page's own up to
/// what `density` says, 1.5 without a pick. One alone was a ninth of an iPhone's screen: no sign in a town could be read.
const PHONES_HOLD: f64 = 36.0;

/// See `OnBrowser::own`.
pub const PHONES_OWN: u32 = 40;

/// The one switch for lean computers. Off: a computer has the stores, the shaders and the rules that it has online. It goes on once such a page
/// starts as fast as the one before, and has passed the smoke test, the small store and the look at each place.
pub const LEAN_COMPUTERS: bool = false;

/// The same for lean computers. The driver keeps room for the shaders that are alive: with 82 of the zones' own it was 466 MB, with 40 it was 415.
pub const LEAN_OWN: u32 = 40;

/// And in a kind as large as a city zones' own look stays so many metres off there, elsewhere `steering::LOOK`. Smoke, flames and railings are nothing but that look, and the writing on
/// signs and the lamps' light on a street come from it: nearer than this they were pale slabs. A house's wall that was built for it changes to
/// its painted one at 92 to 112 m, and at 67 to 81 m with this: each metre more takes pages from the land.
pub const LEAN_LOOK: f32 = 90.0;

/// Whether the browser that calls itself `name` runs on a phone or a tablet, where no page has said so: `phone.js` decides it
/// once for all of the page and the engine, and knows a few more tablets. An iPad says that it's a Mac, but no Mac has a touch
/// screen.
pub fn is_phone(name: &str, touch_points: i32) -> bool {
    let named = |n: &str| name.contains(n);
    ["iPhone", "iPad", "Android"].into_iter().any(named) || named("Macintosh") && touch_points > 1
}

fn is_safaris(name: &str) -> bool {
    name.contains("AppleWebKit/") && !name.contains("Chrome/")
}

/// The address of a file by what a page says of its names in `<meta name="made">`: all that go with it, with a space between.
/// Online each name says what is in the file, `world-520917355.kinds`: `tools/pages/names.ts`. Nothing is said for a page on this
/// computer, and the names are plain.
pub fn beside(made: &str, name: &str, ending: &str) -> String {
    let own = |stem: &str| {
        let is_own = |n: &&str| {
            let end = n.strip_prefix(stem).and_then(|n| n.strip_prefix('-'));
            let end = end.and_then(|n| n.strip_suffix(ending)?.strip_suffix('.'));
            end.is_some_and(|e| !e.contains('-'))
        };
        made.split(' ').find(is_own)
    };
    let name = version_of(name).map_or(name, |v| &name[v.len()..]);
    let plainer = versions(made).find_map(|v| own(&format!("{v}{name}")));
    match plainer.or_else(|| own(name)) {
        // Not as one text: `tools/pages/asked.ts` looks for whole names, and this can be any.
        Some(file) => [".", "data", file].join("/"),
        None => format!("./data/{name}.{ending}"),
    }
}

/// `Params::dense` on a lean computer: two pixels of its disc for each triangle.
const DENSE: f32 = 0.5;

/// Before the name of a file that stands in for another one on phones, on computers with little graphics memory, and in low graphics anywhere: a zone that is too much for a phone has a
/// plainer file of its own, with tables of its own, and with it goes a world file that knows it. All else is the same for everybody.
/// The zone keeps its name wherever one is said.
const LEAN: &str = "lean_";
/// A zone may have one more, for a phone that packs its shapes, as iPhones do: its store holds more of them than plain ones.
const PHONE: &str = "phone_";
/// Who takes which, the best first. A phone must never get the whole file of a zone that has any plainer.
const ON_A_PHONE: [&str; 2] = [LEAN, PHONE];
const ON_A_PHONE_PACKED: [&str; 2] = [PHONE, LEAN];
const ON_A_COMPUTER: [&str; 1] = [LEAN];

/// With what a file's name begins that isn't for everybody.
fn version_of(name: &str) -> Option<&'static str> {
    ON_A_PHONE.into_iter().find(|v| name.starts_with(v))
}

/// The versions that a page takes: its names begin with a word for them, `phone_,lean_ world-11.wsworld …`. None stands before a page that takes
/// what is for everybody. (All names of files have a dot.)
fn versions(made: &str) -> impl Iterator<Item = &'static str> {
    let first = made.split(' ').next().filter(|w| !w.contains('.')).unwrap_or_default();
    first.split(',').filter_map(version_of)
}

/// `made`, as somebody reads it who takes these versions: those that the page has. `phone_` only counts with a world file of its own:
/// another version's world has the sum of another file in it, and the zone would be refused.
fn taking(made: String, row: &[&str]) -> String {
    let has = |v: &str| made.split(' ').any(|n| n.starts_with(v) && if v == LEAN { n.contains('.') } else { n.ends_with(".wsworld") });
    let has: Vec<&str> = row.iter().copied().filter(|v| has(v)).collect();
    if has.is_empty() || versions(&made).next().is_some() { made } else { format!("{} {made}", has.join(",")) }
}

/// The names that a page goes by. Low graphics take the plainer files, and a phone always does: it has no room for the others with
/// high graphics either. `packed`: whether it packs its shapes, `trials.tight` once that is settled. The file for that is too much for any store
/// of a phone or a small computer that doesn't. `plainer`: whether the page begins with few pages. With a small one a computer takes them too: in 24,000 pages the whole of a large city
/// never came to rest, and houses 40 m off had no fronts. Nothing else decides it, so neither the menu nor the map can ask for another.
pub fn files_for(made: String, low: bool, phone: bool, packed: bool, plainer: bool) -> String {
    match (phone, packed) {
        (true, true) => taking(made, &ON_A_PHONE_PACKED),
        (true, false) => taking(made, &ON_A_PHONE),
        _ if low || plainer => taking(made, &ON_A_COMPUTER),
        _ => made,
    }
}

/// Which versions a page takes that goes by these names, the best first, for the loading screen: it adds up the same files.
pub fn taken(made: &str) -> String {
    versions(made).collect::<Vec<_>>().join(",")
}

/// Whether a page that goes by these names takes a plainer file for this zone. It is there if its tables are.
pub fn is_plain(made: &str, name: &str) -> bool {
    plainer(made, name).is_some()
}

/// Which version of this zone a page takes that goes by these names, or `None` for the one for everybody.
fn plainer(made: &str, name: &str) -> Option<&'static str> {
    beside(made, name, "tables").rsplit('/').next().and_then(version_of)
}

/// The address of a zone's own file. It has no sum in its name.
pub fn zone(made: &str, name: &str) -> String {
    format!("./data/{}{name}.wshard", plainer(made, name).unwrap_or_default())
}

/// The same for what goes with the world file at this address.
pub fn with(world: &str, made: &str, ending: &str) -> String {
    let file = world.rsplit('/').next().unwrap_or(world);
    let stem = file.strip_suffix(".wsworld").unwrap_or(file);
    let name = match made.split(' ').any(|n| n == file) {
        true => stem.rsplit_once('-').map_or(stem, |(name, _)| name),
        false => stem,
    };
    beside(made, name, ending)
}

#[cfg(test)]
mod tests {
    use gpu::rows::{PoolSizes, Trials};

    use super::*;

    #[test]
    fn names_of_a_release() {
        let mut p = Params::default();
        assert_eq!(p.beside("world", "kinds"), "./data/world.kinds");
        p.made = "sky-520917355.floor sky-reach-50.floor sky-reach-168430090.tables world-50.ways world-614902218.wsworld world-2.kinds".into();
        assert_eq!(p.beside("world", "wsworld"), "./data/world-614902218.wsworld");
        assert_eq!(p.beside("world", "ways"), "./data/world-50.ways");
        // Of two zones one name may begin with the other's.
        assert_eq!(p.beside("sky", "floor"), "./data/sky-520917355.floor");
        assert_eq!(p.beside("sky-reach", "floor"), "./data/sky-reach-50.floor");
        assert_eq!(p.beside("sky", "tables"), "./data/sky.tables", "nobody has made that one");
        // What lies beside a file whose address one has.
        assert_eq!(with("./data/world-614902218.wsworld", &p.made, "kinds"), "./data/world-2.kinds");
        assert_eq!(with("./data/world-614902218.wsworld", &p.made, "traits"), "./data/world.traits");
        assert_eq!(with("./data/81-four.wsworld", &p.made, "kinds"), "./data/81-four.kinds");
        assert_eq!(with("./data/world.wsworld", "", "kinds"), "./data/world.kinds");
        assert_eq!(zone(&p.made, "sky-reach"), "./data/sky-reach.wshard");
    }

    /// A zone with a plainer file for low graphics: all that is its own comes from there, and all else from where it was.
    #[test]
    fn low_graphics_take_the_plainer_files() {
        let names = "world-11.wsworld lean_world-22.wsworld world-33.kinds lean_world-44.kinds world-55.traits \
                     city-66.tables lean_city-77.tables city-88.floor sky-99.tables";
        let low = files_for(names.into(), true, false, false, false);
        for (made, world, kinds, tables, file) in [
            (names, "world-11.wsworld", "world-33.kinds", "city-66.tables", "city.wshard"),
            (&low, "lean_world-22.wsworld", "lean_world-44.kinds", "lean_city-77.tables", "lean_city.wshard"),
        ] {
            let at = beside(made, "world", "wsworld");
            assert_eq!(at, format!("./data/{world}"));
            assert_eq!(with(&at, made, "kinds"), format!("./data/{kinds}"));
            assert_eq!(with(&at, made, "traits"), "./data/world-55.traits");
            assert_eq!(beside(made, "city", "tables"), format!("./data/{tables}"));
            assert_eq!(beside(made, "city", "floor"), "./data/city-88.floor");
            assert_eq!(zone(made, "city"), format!("./data/{file}"));
            assert_eq!((zone(made, "sky"), beside(made, "sky", "tables")), ("./data/sky.wshard".into(), "./data/sky-99.tables".into()));
        }
        assert_eq!(files_for(low.clone(), true, false, false, false), low);
        assert_eq!(files_for("world-11.wsworld".into(), true, true, true, true), "world-11.wsworld", "nothing plainer is there");
        assert_eq!(Params::parse("?zone=a&made=-42").unwrap_err(), "can't use made=…");
    }

    /// The whole city takes 58 MB of a loader only to open, so a phone that got it once would be ended.
    #[test]
    fn a_phone_never_gets_the_file_that_has_a_plainer_one() {
        let made = "world-11.wsworld lean_world-22.wsworld city-66.tables lean_city-77.tables sky-99.tables";
        let share = |name| Share::named(name).unwrap();
        let on = |query: &str, low: bool, picked: &str, phone: bool, share: Share| {
            let p = Params::on_page(query, low, picked).unwrap();
            let made = files_for(made.into(), p.low, phone, p.trials.tight, p.pools.unwrap_or(share).is_small());
            let tables = beside(&made, "city", "tables");
            assert_eq!(tables.contains("lean_"), zone(&made, "city").contains("lean_"), "never one with the other's tables");
            zone(&made, "city")
        };
        let file = |query: &str, low, picked: &str, phone| on(query, low, picked, phone, share("large"));
        let (plainer, whole) = ("./data/lean_city.wshard", "./data/city.wshard");
        for query in ["", "?zone=city", "?world=world", "?low=0", "?zone=city&low=0", "?low=0&pools=large", "?pools=large&pages=62000", "?density=2&sun=1&aa=4"] {
            for (low, picked) in [(true, ""), (false, ""), (false, "density=2")] {
                assert_eq!(file(query, low, picked, true), plainer, "a phone with {query}, low graphics {low}");
            }
        }
        assert_eq!([file("", true, "", false), file("?low=1", false, "", false)], [plainer; 2], "low graphics on a computer");
        assert_eq!([file("", false, "", false), file("?zone=city&low=0", true, "", false)], [whole; 2]);
        // A computer with little graphics memory, in high graphics too, and the address may say which size it plays.
        assert_eq!(["large", "middle", "small", "tiny"].map(|n| on("", false, "", false, share(n))), [whole, whole, plainer, plainer]);
        assert_eq!([on("?pools=small", false, "", false, share("large")), on("?pools=large", false, "", false, share("small"))], [plainer, whole]);
    }

    /// A zone may have a file for computers, a plainer one, and one for phones that pack.
    #[test]
    fn a_phone_that_packs_may_have_a_file_of_its_own() {
        // For whom: a computer in high graphics and in low ones, a phone that packs and one that doesn't, a computer with little graphics memory.
        // What a computer packs and which graphics a phone has makes no difference.
        let who = [(false, false, None, false), (true, false, None, false), (false, true, Some(true), false), (true, true, Some(false), false), (false, false, None, true)];
        // Without a world file of its own a version doesn't count: another's knows another file.
        let half = "world-1.wsworld lean_world-2.wsworld city-3.tables lean_city-4.tables phone_city-5.tables";
        for (low, phone, packed) in [(false, true, true), (true, true, false), (true, true, true), (true, false, false)] {
            assert_eq!(zone(&files_for(half.into(), low, phone, packed, false), "city"), "./data/lean_city.wshard");
        }
        for (there, takes) in [
            (&["", "phone_", "lean_"][..], ["", "lean_", "phone_", "lean_", "lean_"]),
            (&["", "lean_"], ["", "lean_", "lean_", "lean_", "lean_"]),
            // Whoever makes a page should never leave out `lean_`, but a phone wouldn't get the whole one for it.
            (&["", "phone_"], ["", "", "phone_", "phone_", ""]),
            (&[""], [""; 5]),
        ] {
            // Another zone has one file for all, and its name begins as a version does.
            let names: Vec<String> = there.iter().flat_map(|v| [format!("{v}world-1.wsworld"), format!("{v}world-2.kinds"), format!("{v}city-3.tables")]).collect();
            let names = [&names.join(" "), "city-4.floor phoneland-5.tables"].join(" ");
            let ways = who.into_iter().zip(takes).flat_map(|((low, phone, packed, small), v)| {
                let (lows, packs) = (if phone { vec![true, false] } else { vec![low] }, packed.map_or(vec![true, false], |p| vec![p]));
                lows.into_iter().flat_map(move |l| packs.clone().into_iter().map(move |p| (l, phone, p, small, v)))
            });
            for (low, phone, packed, small, v) in ways {
                let made = files_for(names.clone(), low, phone, packed, small);
                assert_eq!(taken(&made).split(',').next(), Some(v), "the loading screen hears of it");
                let at = beside(&made, "world", "wsworld");
                assert_eq!(at, format!("./data/{v}world-1.wsworld"), "{there:?}, low {low}, phone {phone}, packed {packed}, small {small}");
                assert_eq!(with(&at, &made, "kinds"), format!("./data/{v}world-2.kinds"), "a world and its kinds go together");
                assert_eq!([beside(&made, "city", "tables"), zone(&made, "city")], [format!("./data/{v}city-3.tables"), format!("./data/{v}city.wshard")]);
                assert_eq!((beside(&made, "city", "floor"), is_plain(&made, "city")), ("./data/city-4.floor".into(), !v.is_empty()));
                assert_eq!((zone(&made, "phoneland"), is_plain(&made, "phoneland")), ("./data/phoneland.wshard".into(), false));
            }
        }
    }

    /// Nothing changes for a page whose world has no `phone_` file: whoever comes asks for the same addresses as before there were any.
    #[test]
    fn without_a_file_for_phones_all_is_asked_as_before() {
        // The rule as it was: one word for all who take the plainer files, and `lean_` the only plainer ones.
        fn own<'a>(made: &'a str, stem: &str, ending: &str) -> Option<&'a str> {
            made.split(' ').find(|n| {
                let end = n.strip_prefix(stem).and_then(|n| n.strip_prefix('-')).and_then(|n| n.strip_suffix(ending)?.strip_suffix('.'));
                end.is_some_and(|e| !e.contains('-'))
            })
        }
        let beside_before = |made: &str, plainer: bool, name: &str, ending: &str| {
            let name = name.strip_prefix("lean_").unwrap_or(name);
            let lean = if plainer { own(made, &format!("lean_{name}"), ending) } else { None };
            lean.or_else(|| own(made, name, ending)).map_or(format!("./data/{name}.{ending}"), |f| format!("./data/{f}"))
        };
        let zone_before = |made: &str, plainer: bool, name: &str| {
            let is_plain = beside_before(made, plainer, name, "tables").starts_with("./data/lean_");
            (format!("./data/{}{name}.wshard", if is_plain { "lean_" } else { "" }), is_plain)
        };
        let with_lean = "world-11.wsworld lean_world-22.wsworld world-33.kinds lean_world-44.kinds world-55.traits world-56.ways lean_world-57.ways \
                         city-66.tables lean_city-77.tables city-88.floor sky-99.tables sky-reach-12.tables lean_sky-reach-13.tables phoneland-14.tables";
        let without = "world-11.wsworld world-33.kinds world-55.traits city-66.tables city-88.floor sky-99.tables";
        for made in ["", without, with_lean] {
            for who in 0..16 {
                let [low, phone, packed, small] = [1, 2, 4, 8].map(|bit| who & bit != 0);
                let (now, plainer) = (files_for(made.into(), low, phone, packed, small), low || phone || small);
                for name in ["world", "lean_world", "city", "lean_city", "sky", "sky-reach", "phoneland", "nobody"] {
                    for ending in ["wsworld", "kinds", "traits", "ways", "tables", "floor", "winds"] {
                        assert_eq!(beside(&now, name, ending), beside_before(made, plainer, name, ending), "{name}.{ending}, who {who:04b}");
                    }
                }
                for name in ["city", "sky", "sky-reach", "phoneland", "nobody"] {
                    assert_eq!((zone(&now, name), is_plain(&now, name)), zone_before(made, plainer, name), "{name}, who {who:04b}");
                }
            }
        }
    }

    #[test]
    fn reads_the_address() {
        assert_eq!(Params::parse("?mode=scene"), Ok(Params::default()));
        let p = Params::parse("").unwrap();
        assert_eq!(p, Params::parse("?world=world").unwrap());
        assert!(p.real() && Params::parse("?menu=0").unwrap().real());
        assert!(p.view && !Params::parse("?view=0").unwrap().view);
        let p = Params::parse("?mode=scene&secs=60&live=240&noclip=0").unwrap();
        assert_eq!((p.real(), p.secs, p.live, p.noclip), (false, 60.0, Some(240.0), false));
        assert!(Params::parse("?mode=compile").is_err() && Params::parse("?mode=scene&stop=1").is_err());
        let lacks = Params::parse("?lacks=astc,limits").unwrap().lacks;
        assert!(lacks.has("texture-compression-astc") && lacks.has("limits") && !lacks.has("shader-f16"));
    }

    #[test]
    fn low_graphics_come_from_the_page_unless_the_address_says_otherwise() {
        let of = |query: &str, low| {
            let p = Params::on_page(query, low, "").unwrap();
            (p.low, p.painted, p.fps)
        };
        let (full, low) = ((false, 0, 0.0), (true, 3, 60.0));
        assert_eq!([of("", false), of("?menu=0", false), of("", true), of("?menu=0", true)], [full, full, low, low]);
        assert_eq!([of("?low=1", false), of("?low", false), of("?low=0", true)], [low, low, full]);
        // One thing alone, wherever it stands in the address.
        assert_eq!([of("?painted=0&low=1", false), of("?painted=0", true)], [(true, 0, 60.0); 2]);
        assert_eq!(of("?fps=0", true), (true, 3, 0.0));
        assert!(Params::parse("?low=2").is_err());
        // But for `gives` the pieces of the 1 GB plan are off everywhere, and whoever asks for one gets that one alone, down to the stores.
        let plan = |query: &str| {
            let p = Params::on_page(query, false, "").unwrap();
            let sizes = p.sizes(Share::named("large").unwrap());
            let plain = Params::default().sizes(Share::named("large").unwrap());
            // Packed shapes need less room, and that is all they change here.
            let as_big = if p.trials.tight { plain.packed() } else { plain };
            assert_eq!((sizes.trials, PoolSizes { trials: Trials::default(), ..sizes }), (p.trials, as_big));
            (p.trials, p.way.unwrap_or(0), p.ready, p.gives)
        };
        let off = Trials::default();
        assert_eq!(plan(""), (off, 0, false, true));
        assert_eq!(plan("?tight=1"), (Trials { tight: true, ..off }, 0, false, true));
        assert!(Params::parse("?tight=1&thin=1").is_err(), "small corners fray, so nobody can ask for them");
        assert_eq!(plan("?thin=1"), (off, 0, false, true));
        assert_eq!(plan("?most=2000&shows=2&hidefolk=1"), (Trials { most: 2000, shows: 2, hides_folk: true, ..off }, 0, false, true));
        assert_eq!(plan("?fixed=1&ring=1&way=60&ready=1&gives=0"), (Trials { fixed: true, ring: true, ..off }, 60, true, false));
        assert!(Params::parse("?shows=3").is_err());

        // Pictures that nothing reads need no room.
        let tiles = |query: &str, size| Params::on_page(query, false, "").unwrap().sizes(Share::named(size).unwrap()).tiles;
        assert_eq!([tiles("", "large"), tiles("?low=1", "large"), tiles("?low=1&worn=0", "large")], [16_384, 8_192, 16_384]);
        // But a phone needs most of its pool, and High all of it.
        assert_eq!([tiles("?low=1", "iphone"), tiles("?low=1", "phone"), tiles("?low=1", "small")], [4_352; 3]);
        assert_eq!([tiles("", "iphone"), tiles("", "phone")], [6_144; 2]);
        assert_eq!([tiles("?low=1", "tiny"), tiles("?low=1&tiles=4000", "tiny")], [1_024, 4_000]);
        // Only the iPhone's share has fewer pages then, unless the address says how many.
        let pages = |query: &str, size| Params::on_page(query, false, "").unwrap().sizes(Share::named(size).unwrap()).pages;
        assert_eq!([pages("", "iphone"), pages("?low=1", "iphone"), pages("?low=1&pages=12288", "iphone")], [12_288, 8_192, 12_288]);
        assert_eq!([pages("?low=1", "tiny"), pages("?low=1", "small") - pages("", "small")], [4_096, 0]);
        assert_eq!([pages("", "phone"), pages("?low=1", "phone")], [16_384; 2]);
        let of_loading = |query: &str| {
            let p = Params::on_page(query, false, "").unwrap();
            (p.lead, p.loaders, p.plants)
        };
        assert_eq!([of_loading(""), of_loading("?low=1")], [(1.0, None, 1.0), (0.25, None, 0.35)]);
        assert_eq!(of_loading("?low=1&loaders=2&plants=1&lead=1"), (1.0, Some(2), 1.0));
        let copies = |query: &str, phone: bool| {
            let mut p = Params::on_page(query, false, "").unwrap();
            p.on_machine("", phone);
            p.copies() >> 10
        };
        assert_eq!([copies("", false), copies("?low=1", false), copies("", true), copies("?copied=2048", true)], [1024, 512, 512, 2048]);
        // A phone with more room flies fast with all detail.
        let swift = |query: &str, size| Params::on_page(query, false, "").unwrap().swift_on(Share::named(size).unwrap());
        assert_eq!([swift("", "iphone"), swift("?low=1", "iphone"), swift("?low=1", "tiny"), swift("?low=1", "phone")], [1.0, 0.5, 0.5, 1.0]);
        assert_eq!([swift("?low=1&swift=1", "iphone"), swift("?swift=.7", "phone")], [1.0, 0.7]);
        // Somebody else's options aren't ours, and take nothing away.
        assert_eq!(of("?fbclid=low", true), low);
    }

    /// More pages only where the address asks for it, only on a lean computer and only in a place with very many shapes.
    #[test]
    fn a_place_with_very_many_shapes_may_have_a_roomier_store() {
        let sizes = |query: &str, phone: bool, large: bool| {
            let mut p = Params::on_page(query, phone, "").unwrap();
            p.on_machine("", phone);
            let s = p.sizes_at(Share::named(if phone { "iphone" } else { "large" }).unwrap(), large);
            (s.pages, s.first, s.indices / 3)
        };
        let usual = sizes("?lean=1", false, false);
        assert_eq!([sizes("?lean=1", false, true), sizes("?lean=1&roomy=1", false, false)], [usual; 2]);
        assert_eq!(sizes("?lean=1&roomy=1", false, true), (gpu::rows::ROOMY_PAGES, gpu::rows::ROOMY_PAGES, usual.2));
        assert_eq!([sizes("?roomy=1", true, true), sizes("?lean=1&roomy=1", true, true)], [sizes("", true, true); 2]);
        assert_eq!(sizes("?roomy=1", false, true), sizes("", false, true));
    }

    /// While `LEAN_COMPUTERS` is off, a computer that nobody asks to be lean has nothing of it, and no phone ever has.
    #[test]
    fn nobody_is_lean_without_a_word() {
        let of = |query: &str, phone: bool| {
            let mut p = Params::on_page(query, phone, "").unwrap();
            p.on_machine("", phone);
            let sizes = p.sizes(Share::named(if phone { "iphone" } else { "large" }).unwrap());
            (sizes.trials.lean, sizes.trials.shows, p.dense, p.look, p.passes, p.once, p.late, p.goes_anew(Share::named("large").unwrap()))
        };
        let plain = Params::default();
        assert_eq!(LEAN_COMPUTERS, plain.lean);
        let usual = (false, 0, None, 0.0, plain.passes, plain.once, plain.late, false);
        assert_eq!(of("?lean=0", false), usual);
        assert!(LEAN_COMPUTERS || of("", false) == usual);
        assert!([of("", true), of("?lean=1", true), of("?lean=1&low=1", false), of("?lean=1&tight=0", false)].iter().all(|o| !o.0));
        assert!(of("?lean=1", false).0);
    }

    /// One store, one form, for all zones of a visit: computers and iPhones pack, other phones don't, and the address has the last word.
    #[test]
    fn computers_and_iphones_pack_their_shapes_and_the_address_has_the_last_word() {
        const IPHONE: &str = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1";
        let packs = |query: &str, phone: bool| {
            let mut p = Params::on_page(query, phone, "").unwrap();
            p.on_machine("", phone);
            p.sizes(Share::named(if phone { "iphone" } else { "large" }).unwrap()).trials.tight
        };
        assert_eq!([packs("", true), packs("?low=0", true), packs("", false), packs("?low=1", false)], [false, false, true, true]);
        assert_eq!([packs("?tight=1", true), packs("?tight=0", false)], [true, false]);
        let on_iphone = |query: &str| {
            let mut p = Params::on_page(query, true, "").unwrap();
            p.on_machine(IPHONE, true);
            p.trials.tight
        };
        assert_eq!(["", "?low=0", "?tight=0"].map(on_iphone), [true, true, false]);
        // A computer's store holds as much as before in five eighths of the room, and a phone's keeps its size.
        let store = |query: &str, name: &str| {
            let s = Params::on_page(query, false, "").unwrap().sizes(Share::named(name).unwrap());
            (s.pages, s.first, s.rows())
        };
        assert_eq!([store("", "large"), store("?tight=1", "large")], [(62_000, 39_500, 2_480.0), (38_750, 24_685, 2_480.0)]);
        assert_eq!(store("?tight=1&pages=24000&first=24000", "large").0, 24_000);
        for name in ["small", "iphone", "tiny"] {
            assert_eq!(store("?tight=1", name), store("", name));
        }
    }

    #[test]
    fn only_phones_in_low_graphics_hold_so_many_pictures() {
        let of = |query: &str, phone| {
            let mut p = Params::on_page(query, false, "density=1.5").unwrap();
            p.on_machine("", phone);
            (p.hold, p.density)
        };
        assert_eq!([of("?low=1", true), of("?low=1", false), of("", true)], [(Some(PHONES_HOLD), 1.5), (None, 1.5), (None, 1.5)]);
        assert_eq!([of("?low=1&hold=0", true), of("?low=1&hold=30&density=1", true)], [(Some(0.0), 1.5), (Some(30.0), 1.0)]);
    }

    fn makers_of(name: &str, phone: bool) -> u32 {
        OnBrowser::of(name, phone, false).makers
    }
    fn loaders_of(name: &str, less: bool) -> u32 {
        OnBrowser::of(name, false, less).loaders
    }
    fn rests_of(name: &str, less: bool) -> f64 {
        OnBrowser::of(name, false, less).rests
    }
    fn loads_gently(name: &str, less: bool) -> bool {
        OnBrowser::of(name, false, less).gently
    }

    #[test]
    fn a_helper_makes_the_shaders_in_safaris_engine_on_phones_and_tablets_only() {
        const KIT: &str = "AppleWebKit/605.1.15 (KHTML, like Gecko)";
        let phone = format!("Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) {KIT}");
        let mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)";
        let safari = [
            format!("{phone} Version/27.2 Mobile/15E148 Safari/604.1"),
            format!("{phone} CriOS/159.0.0.0 Mobile/15E148 Safari/604.1"),
            format!("{phone} Mobile/15E148"), // a page inside an app
            format!("{mac} {KIT} Version/27.2 Safari/605.1.15"), // an iPad, or a Mac
        ];
        assert!(safari.iter().all(|name| makers_of(name, true) == 1 && loaders_of(name, true) == 1 && loaders_of(name, false) == 4));
        assert!(safari.iter().all(|name| loads_gently(name, true) && !loads_gently(name, false)));
        let of = |name: &str, touch_points| makers_of(name, is_phone(name, touch_points));
        assert!(safari[..3].iter().all(|name| of(name, 5) == 1));
        assert_eq!([of(&safari[3], 5), of(&safari[3], 0)], [1, 0], "an iPad, and a Mac");
        let others = [
            format!("{mac} AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36"),
            "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36".into(),
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:148.0) Gecko/20100101 Firefox/148.0".into(),
        ];
        // An Android phone has the pools of a card that takes more, and as many loaders as a computer.
        assert!(others.iter().all(|name| makers_of(name, true) == 0 && loaders_of(name, true) == 4 && !loads_gently(name, true)));
        // Two loaders, and a limit on what is under way: Chrome's engine on a computer in high graphics.
        assert_eq!([(&others[0], false), (&others[0], true), (&others[1], true), (&others[2], false), (&safari[3], false)].map(|(name, less)| {
            let on = OnBrowser::of(name, false, less);
            (on.loaders, on.way)
        }), [(2, 60), (4, 0), (4, 0), (4, 0), (4, 0)]);
        // Loaders end only where that is proved: Chrome's engine, on a computer, in high graphics.
        assert_eq!([rests_of(&others[0], false), rests_of(&others[0], true), rests_of(&others[1], true), rests_of(&others[2], false)], [10.0, 0.0, 0.0, 0.0]);
        assert!(safari.iter().all(|name| [true, false].iter().all(|&less| rests_of(name, less) == 0.0)));
        let rests = |query: &str, name: &str, phone| {
            let mut p = Params::on_page(query, false, "").unwrap();
            p.on_machine(name, phone);
            p.rests
        };
        assert_eq!([rests("", &others[0], false), rests("?low=1", &others[0], false), rests("", &others[1], true)], [Some(10.0), Some(0.0), Some(0.0)]);
        assert_eq!([rests("?rests=0", &others[0], false), rests("?rests=10", &safari[3], false)], [Some(0.0), Some(10.0)], "the address goes before it");
        // Phones, and whoever loads gently, ask for the same as before.
        let knows = |query: &str, name: &str, phone| {
            let mut p = Params::on_page(query, false, "").unwrap();
            p.on_machine(name, phone);
            [p.knows(), p.rides()]
        };
        assert_eq!([knows("", &others[0], false), knows("?low=1", &others[0], false), knows("", &safari[3], false)], [[true; 2]; 3]);
        assert_eq!([knows("?stands=1&along=1", &others[1], true), knows("?gently=1", &others[0], false)], [[false; 2]; 2]);
        assert_eq!([knows("?stands=0", &others[0], false), knows("?along=0", &others[0], false)], [[false, true], [true, false]]);
        // The address goes before it.
        assert_eq!([Params::parse("").unwrap().makers, Params::parse("?makers=0").unwrap().makers], [None, Some(0)]);
    }

    #[test]
    fn a_phone_takes_no_more_memory_with_high_graphics() {
        use crate::share::{Machine, Taken};
        const KIT: &str = "AppleWebKit/605.1.15 (KHTML, like Gecko)";
        let iphone = format!("Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) {KIT} Version/27.2 Mobile/15E148 Safari/604.1");
        let mac = format!("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) {KIT} Version/27.2 Safari/605.1.15");
        let android = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36";
        // As the page starts: `phone.js` says what is picked, and the machine the rest.
        let of = |browser: &str, touch_points, apple, low, picked: &str| {
            let phone = is_phone(browser, touch_points);
            let mut p = Params::on_page("", low, picked).unwrap();
            p.on_machine(browser, phone);
            let machine = Machine { memory: None, phone, card: Some(gpu::rows::Card { apple }) };
            let share = Taken::begin(machine, false, None, None, 0).0.share;
            let sizes = p.sizes(share);
            let samples = p.aa.min(share.samples());
            ((share.name(), sizes.pages, sizes.tiles, samples), (p.loaders, p.gently, p.makers))
        };
        let (high, custom) = ("density=2", "density=2&sun=0&bloom=0&aa=4");
        let gentle = (Some(1), Some(true), Some(1));
        for (browser, touch_points) in [(&iphone, 5), (&mac, 5)] {
            assert_eq!(of(browser, touch_points, true, false, high), (("iphone", 8_192, 6_144, 1), gentle));
            assert_eq!(of(browser, touch_points, true, false, custom), (("iphone", 8_192, 6_144, 1), gentle));
            assert_eq!(of(browser, touch_points, true, true, ""), (("iphone", 8_192, 4_352, 1), gentle));
            assert_eq!(of(browser, touch_points, true, true, "density=2&sun=1&aa=4"), (("iphone", 8_192, 4_352, 1), gentle));
        }
        // All others hold as much as they did, packed into five eighths of the pages. A lean computer has fixed stores, and in low graphics it is
        // like any other.
        let full = (Some(4), Some(false), Some(0));
        assert_eq!(of(&mac, 0, true, false, ""), (("large", 38_750, 16_384, 4), full));
        assert_eq!(of(&mac, 0, true, true, ""), (("large", 33_750, 8_192, 1), (Some(1), Some(true), Some(0))));
        assert_eq!(of(&mac, 0, true, false, "lean=1"), of(&mac, 0, true, false, ""), "nobody picks it in the menu");
        let lean = |low| {
            let mut p = Params::on_page("?lean=1", low, "").unwrap();
            p.on_machine(&mac, false);
            let sizes = p.sizes(Share::named("large").unwrap());
            (sizes.pages, sizes.tiles, p.aa)
        };
        assert_eq!([lean(false), lean(true)], [(gpu::rows::LEAN_PAGES[0], 7_168, 4), (33_750, 8_192, 1)]);
        assert_eq!(of(android, 5, false, false, high), (("phone", 16_384, 6_144, 1), full));
        assert_eq!(of(android, 5, false, true, ""), (("phone", 16_384, 4_352, 1), full));
        // Nor do more of the zones' own shaders stay than a few: only there, and not in low graphics, which make hardly any.
        let own = |browser: &str, phone, query: &str| {
            let mut p = Params::parse(query).unwrap();
            p.on_machine(browser, phone);
            let most = crate::needs::budgets(p.own, &gpu::rows::PoolSizes::LAPTOP)[stream::seats::SHADERS][0];
            (p.own, stream::seats::most_of(most))
        };
        assert_eq!([own(&iphone, true, ""), own(&mac, true, ""), own(&mac, false, "?lean=1")], [(Some(40), 37); 3]);
        assert_eq!([own(&iphone, true, "?low"), own(&mac, false, ""), own(android, true, "")], [(None, 76); 3]);
        assert_eq!([own(&mac, false, "?lean=1&low"), own(&mac, false, "?low")], [(None, 76); 2]);
        assert_eq!(own(&mac, false, "?lean=1&own=82").1, 76);
        assert_eq!(["?own=22", "?own=32", "?own=82"].map(|q| own(&iphone, true, q).1), [21, 30, 76]);
        // The address goes before it.
        // Its pages lie in pieces, as a computer's: more shapes in the same room.
        let pieces = |query: &str, phone| {
            let mut p = Params::parse(query).unwrap();
            p.on_machine(&iphone, phone);
            p.in_pieces()
        };
        assert_eq!([pieces("?low=1", true), pieces("", true), pieces("", false), pieces("?pieces=0", true)], [1, 1, 1, 0]);
        let mut p = Params::parse("?pages=12288&loaders=4&gently=0&makers=0").unwrap();
        p.on_machine(&iphone, true);
        assert_eq!((p.sizes(Share::named("iphone").unwrap()).pages, p.loaders, p.gently, p.makers), (12_288, Some(4), Some(false), Some(0)));
    }

    #[test]
    fn low_graphics_have_no_shafts_of_sun_and_phones_none_unasked() {
        let iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1";
        let has = |query: &str, low, phone| {
            let mut p = Params::on_page(query, low, "").unwrap();
            if phone {
                p.on_machine(iphone, true);
            }
            p.has_shafts()
        };
        let asked = |low, phone| ["", "?shafts=0", "?shafts=1"].map(|q| has(q, low, phone));
        assert_eq!(asked(false, false), [true, false, true]);
        assert_eq!(asked(false, true), [false, false, true]);
        assert_eq!([asked(true, false), asked(true, true)], [[false; 3]; 2]);
        assert!(!has("?low&shafts=1", false, false));
        // The world's air: on computers in high graphics, and with other numbers for whoever tries them.
        let air = |query: &str, phone| Params { phone, ..Params::parse(query).unwrap() }.air();
        let (all, none) = (gpu::rows::AIR, gpu::rows::Air::default());
        assert_eq!([air("", false), air("?low=1", false), air("", true), air("?air=0", false), air("?air=1", true)], [all, none, none, none, all]);
        assert_eq!(air("?airs=0.5,900", false)[0], [0.5, 900.0, all[0][2], all[0][3]]);
        assert!(Params::parse("?airs=warm").is_err());
        let beams = |query: &str, phone| Params { phone, ..Params::parse(query).unwrap() }.has_beams();
        assert_eq!([beams("", false), beams("?beams=0", false), beams("?low&beams=1", false), beams("", true), beams("?beams=1", true)], [true, false, false, false, true]);
    }

    #[test]
    fn a_zones_eye_is_for_computers_until_a_phone_has_been_asked_what_it_costs() {
        let has = |query: &str, phone| Params { phone, ..Params::parse(query).unwrap() }.has_eye();
        assert_eq!([has("", false), has("?eye=0", false), has("?low", false), has("", true)], [true, false, false, false]);
        assert!(has("?eye=1", true) && has("?low&eye=1", false));
    }

    /// One mip is for low graphics alone, and the address can take it back there. High ones mix two whatever it says.
    #[test]
    fn only_low_graphics_read_one_mip_and_the_address_can_give_two() {
        let one = |query: &str, low| {
            let p = Params::on_page(query, low, "").unwrap();
            let share = Share::named("laptop").unwrap();
            let setup = crate::share::Taken::new(share, false, None).setup(p.aa);
            gpu::rows::Setup { low: p.low, two_mips: p.mips > 1, ..setup }.one_mip()
        };
        assert_eq!(["", "?mips=1", "?mips=2", "?low=0"].map(|q| one(q, true)), [true, true, false, false]);
        assert_eq!(["", "?mips=1", "?mips=2", "?low"].map(|q| one(q, false)), [false, false, false, true]);
        assert!(["?mips=0", "?mips=3"].iter().all(|q| Params::on_page(q, true, "").is_err()));
    }

    #[test]
    fn switches_go_before_low_graphics_and_the_address_before_both() {
        let of = |query: &str, low, picked: &str| {
            let p = Params::on_page(query, low, picked).unwrap();
            (p.density, p.sun, p.bloom, p.aa)
        };
        assert_eq!([of("", false, ""), of("", true, "")], [(0.0, 1, true, 4), (1.0, 0, true, 1)]);
        assert_eq!(of("", true, "density=1.5&sun=1&bloom=0"), (1.5, 1, false, 1));
        assert_eq!(of("?density=2&sun=0", true, "density=1.5&sun=1"), (2.0, 0, true, 1));
        assert_eq!(of("?scale=0.5", true, "density=1.5").0, 0.0);
        // Nothing else can be picked there, and what makes no sense does no harm.
        assert_eq!(of("", true, "density=NaN&sun=7&low=0&zone=x&&="), (1.0, 0, true, 1));
    }

    #[test]
    fn a_zone_brings_its_own_defaults() {
        let p = Params::parse("?bloom=0&zone=glowfen.travel,village&copies=3").unwrap();
        assert_eq!(p.zones, ["glowfen.travel", "village"]);
        assert_eq!((p.live, p.bloom, p.copies), (Some(240.0), false, 3));
    }

    #[test]
    fn the_zones_say_who_one_is_unless_the_address_does() {
        let who = |s: &str| Params::parse(s).unwrap().hero;
        assert_eq!(who(""), Asked::Zones);
        assert_eq!(who("?hero=auto"), Asked::Zones);
        assert_eq!(who("?hero=spirit"), Asked::Always(Called::SPIRIT));
        assert_eq!(who("?hero=spirit").choice(), Choice::Always(Who::SPIRIT));
        assert_eq!(who("?hero=king").choice(), Choice::Zones, "this world has none");
        assert_eq!(who("?hero=0"), Asked::Nobody);
        assert_eq!(Asked::numbered(0), None);
        for s in ["?hero=0", "?hero=auto", "?hero=spirit", "?hero=rook"] {
            assert_eq!(Asked::numbered(who(s).number()), Some(who(s)));
        }
        assert!(Params::parse("?hero=King").is_err());
    }

    #[test]
    fn a_place_can_be_the_start() {
        let at = |s: &str| Params::parse(s).unwrap().at;
        let there = [0.0, -2.0, 3.0, 279.0, 45.5, -150.0, 0.278, -0.255];
        assert_eq!(at("?at=-2,3,279,45.5,-150,0.278,-0.255"), Some(there));
        assert_eq!(at(""), None);
    }

    #[test]
    fn a_shared_link_opens_the_world() {
        for link in [
            "?fbclid=abc",
            "?utm_source=x&utm_medium=y",
            "?x=1",
            "?x",
            "?=1",
            "?&",
            "?",
        ] {
            assert_eq!(Params::parse(link), Params::parse(""), "{link}");
            assert_eq!(Params::ours(link), "", "{link}");
        }
        assert_eq!(Params::ours("?menu=0"), "?menu=0");
        // What a stranger's option says isn't repeated.
        let e = Params::parse("?world=world&fbclid=abc").unwrap_err();
        assert!(e.contains("fbclid=") && !e.contains("abc"), "{e}");
    }

    /// `web/loading.js` writes only these into a report.
    #[test]
    fn the_page_knows_our_options() {
        let page = include_str!("../../../web/loading.js");
        let list = page.split("const OPTIONS = \"").nth(1).unwrap();
        let list = list.split('"').next().unwrap();
        for name in list.split(' ') {
            let known = Params::default().set(name, "no such value") != Some(false);
            assert!(known, "{name}");
        }
        assert!(list.split(' ').count() > 40);
    }

    #[test]
    fn refuses_mistakes() {
        for bad in [
            "?mod=scene&secs=8",
            "?world=world&fbclid=1",
            "?fbclid=1&menu=0",
            "?aa=3",
            "?lacks=",
            "?lacks=astc,bc",
            "?aa=3&fbclid=1",
            "?secs=fast",
            "?secs=-1",
            "?shaders=9",
            "?secs=NaN",
            "?zone=../x",
            "?zone=",
            "?zone=a,",
            "?world=.x",
            "?at=1,2,3",
            "?at=1,2,3,4,5,6,7,8",
            "?at=1,2,3,4,5,6,NaN",
        ] {
            assert!(Params::parse(bad).is_err(), "{bad}");
        }
    }
}
