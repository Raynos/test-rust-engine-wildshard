//! The scene pack. Unknown fields, bad references and numbers out of range are errors,
//! with the field's name, so that nothing an author made is dropped quietly.

use format::types::GRADE_SIDE;
use serde::{Deserialize, Serialize};
use std::fmt::Write as _;

pub type Result<T> = std::result::Result<T, String>;
type V3 = [f32; 3];

#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Ref {
    /// Bytes from the start of the data.
    pub at: u64,
    /// Whole elements: points for f32x3, placements for f32x12.
    pub n: u64,
}

macro_rules! json {
    ($($(#[$m:meta])* $name:ident { $($(#[$fm:meta])* $f:ident: $t:ty,)* })*) => {
        $(
            $(#[$m])*
            #[derive(Clone, Debug, Serialize, Deserialize)]
            #[serde(deny_unknown_fields, rename_all = "camelCase")]
            pub struct $name { $($(#[$fm])* pub $f: $t,)* }
        )*
    };
}
macro_rules! words {
    ($($name:ident { $($v:ident,)* })*) => {
        $(
            #[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
            #[serde(rename_all = "lowercase")]
            pub enum $name { $($v,)* }
        )*
    };
}

words! {
    Kind { Static, Plant, Tree, Rock, }
    Far { Auto, None, Card, Keep, }
    Side { Front, Double, }
    Alpha { Opaque, Mask, Blend, Add, }
    Screen { Refract, Mirror, }
    Meanwhile { Nothing, Whole, }
    Wrap { Repeat, Clamp, }
    MoverKind { Track, Switch, Craft, }
    Ease { Linear, Smooth, }
    RideKind { Board, Animal, Boat, Flyer, Swimmer, }
    Edge { North, South, East, West, Middle, }
}

json! {
    Json {
        zone: Zone,
        meshes: Vec<Mesh>,
        materials: Vec<Material>,
        textures: Vec<Texture>,
        shaders: Vec<ShaderModule>,
        instances: Vec<Instances>,
        spaces: Vec<Space>,
        openings: Vec<Opening>,
        movers: Vec<Mover>,
        lights: Vec<Light>,
        live: Vec<Live>,
        colliders: Vec<Collider>,
        spawns: Vec<Spawn>,
        rides: Vec<Ride>,
        routes: Vec<Route>,
        fields: Vec<Field>,
        losses: Vec<String>,
    }
    Zone {
        slug: String,
        name: String,
        seed: f64,
        source: String,
        bounds: [f32; 6],
        ground: f32,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        budget: Option<Budget>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        open: Option<Vec<MeantOpen>>,
        /// What its cliffs wear beside the roads. Only `tools/world` reads it, and takes it out where it lays the roads.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        cliffs: Option<serde_json::Value>,
    }
    /// Where the zone's shape is meant to be open at the line where the road ring begins, such as at a water or a gate:
    /// `west`, `east`, `north` or `south`, from where to where along it, and what for.
    MeantOpen { side: String, from: f32, to: f32, why: String, }
    /// What the zone asks for its shaders, when the usual isn't enough, and what for.
    Budget { groups: usize, steps: u32, why: String, }
    Mesh {
        name: String,
        pos: Ref,
        idx: Ref,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        nrm: Option<Ref>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        uv: Option<Ref>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        col: Option<Ref>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        extra: Option<Vec<Extra>>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        leaves: Option<Leaves>,
        /// Leaves as numbers, see `crate::foliage`.
        foliage: Option<Foliage>,
        /// Rectangles on walls, see `crate::panels`.
        panels: Option<PanelList>,
    }
    PanelList {
        /// Five numbers each: `packages/sdk/src/panels.ts` says which.
        walls: Ref,
        /// Thirteen each.
        rows: Ref,
        laws: Vec<u32>,
    }
    Foliage {
        fine: LeafForm,
        plain: LeafForm,
        /// Twenty numbers a leaf: `packages/sdk/src/foliage.ts` says which.
        rows: Ref,
        /// They are stems.
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        tubes: bool,
    }
    LeafForm {
        points: usize,
        /// Six numbers a point, all kinds after one another.
        corners: Ref,
        triangles: Vec<u8>,
    }
    Leaves { each: u32, steps: Vec<(u32, f64)>, }
    LowFog { density: f32, height: f32, }
    SunFog { color: V3, power: f32, }
    /// Lies over what is painted, in the place of what the zone's own shaders lay there: 1 - exp(-density x metres).
    Veil { color: V3, density: f32, }
    Extra { name: String, size: u32, data: Ref, }
    Instances {
        mesh: usize,
        material: usize,
        space: usize,
        xf: Ref,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        tint: Option<Ref>,
        kind: Kind,
        /// Long thin strands that hang, with beads on them: `strands()` in the SDK.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        strands: Option<bool>,
        /// Small plants of a crowd that aren't of the kind `plant`: `undergrowth()` in the SDK.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        undergrowth: Option<bool>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        far: Option<Far>,
        /// With `far: none`: metres at which the last copy is gone.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        gone: Option<f32>,
        /// Metres from which they thin out. Only with `gone`.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        thin: Option<f32>,
        /// Only with `gone`: its coarser shapes come so many times later, 2, 4 or 8. For what is round and bright before the dark.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        rounder: Option<u32>,
        /// Metres up to which it is kept loaded at full detail, if that is further than `gone`. Lower detail loads less far, and what
        /// isn't loaded isn't drawn. Only with `gone`.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        loads: Option<f32>,
        /// Of a plain shape that stands in from afar for something that leaves, at the very same places: metres nearer than which it
        /// isn't drawn, as long as that is there. Not with `gone`.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        starts: Option<f32>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        mover: Option<usize>,
        /// False if it throws no shade, such as a ceiling of water.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        shade: Option<bool>,
        /// False if it throws no shadow in the room: neither in the light that is baked from the sun, nor in the page's
        /// picture of what the sun sees. It still takes sky from what stands around it.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        casts: Option<bool>,
        /// False if people go through it. Without it the cook decides.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        solid: Option<bool>,
    }
    Material {
        name: String,
        side: Side,
        alpha: Alpha,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        cutoff: Option<f32>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        screen: Option<Screen>,
        /// False if its shader does its own fog.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        fog: Option<bool>,
        /// False if it wears its own shader even where Low graphics paint the rest. `surface` only.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        painted: Option<bool>,
        /// What is cut out: what stands there until its shader is ready. `surface` only.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        meanwhile: Option<Meanwhile>,
        /// False if it gets the whole sun, whatever stands before it.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        takes_shade: Option<bool>,
        /// True if its shader works its light out by itself, from pictures of its own: then none is stored for it, neither
        /// sun nor sky. Its shader has to return finished light.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        own_light: Option<bool>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        standard: Option<Standard>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        surface: Option<SurfaceUse>,
        /// It keeps its picture far away. `surface` only, and its shader has `far_NAME`.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        far: Option<Keeps>,
    }
    /// `look`: materials of one name share one look out there, that of the first. `turns`: see `Material::turns`.
    Keeps { look: String, turns: Vec<f32>, }
    Standard {
        color: V3,
        rough: f32,
        metal: f32,
        emissive: V3,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        map: Option<usize>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        normal: Option<usize>,
        vertex_color: bool,
    }
    SurfaceUse { shader: usize, params: Vec<f32>, textures: Vec<usize>, }
    ShaderModule {
        name: String,
        wgsl: String,
        hash: String,
        nodes: u32,
        textures: u32,
        max_offset: f32,
        uses_extra: Vec<String>,
        /// Those of them that name a kind, such as the number of a picture: no triangle joins two.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        kinds: Option<Vec<String>>,
        animated: bool,
    }
    Texture {
        name: String,
        w: u32,
        h: u32,
        layers: u32,
        srgb: bool,
        wrap: Wrap,
        rgba: Ref,
        /// It holds numbers and not colours, say heights: one channel, alike in red, green and blue, that the file keeps
        /// without loss. Left out where it is false.
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        exact: bool,
        /// An exact picture that is always whole on the card, four texels to one: `texture_form::WHOLE8`.
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        whole: bool,
        /// It is read by place, say light in a room. Left out for all others.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        placed: Option<PlacedBy>,
    }
    /// Where in the zone a picture's texels are read. `squares` has 10 numbers for each square of texels: x, y, width and
    /// height in texels, then the lowest and highest corner of the box, in metres, for whose places a shader reads it.
    /// `reach`: metres from a surface's point to the farthest place that it asks for. `missing`: what it gives until the
    /// texels are there, or their average.
    PlacedBy {
        reach: f32,
        squares: Ref,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        missing: Option<[u8; 4]>,
    }
    Space {
        name: String,
        sun: Option<Sun>,
        sky: Sky,
        ambient: Ambient,
        fog: Fog,
        halo: V3,
        exposure: f32,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        glow: Option<f32>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        grade: Option<Ref>,
        /// Metres, and the share of the view that mist hides at that distance. Only for the
        /// cook's warnings.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        mist: Option<[f32; 2]>,
        /// Corners get the light that suits the faces around them, not that at the corner alone.
        #[serde(default, rename = "faceLight", skip_serializing_if = "Option::is_none")]
        face_light: Option<bool>,
        #[serde(rename = "box")]
        bounds: [f32; 6],
    }
    Sun {
        dir: V3,
        color: V3,
        /// Where the room asks for the sun's shade of a point, if not right at it.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        offset: Option<SunOffset>,
    }
    /// Metres from a point: along its normal, and from there on towards the sun. What stands nearer throws no shade
    /// on it. A shadow picture's `normalBias` and `bias` do the same.
    SunOffset { normal: f32, along: f32, }
    Sky {
        zenith: V3,
        horizon: V3,
        ground: V3,
        /// A material whose shader draws the sky.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        material: Option<usize>,
    }
    Ambient { up: V3, down: V3, }
    Fog {
        color: V3,
        density: f32,
        start: f32,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        low: Option<LowFog>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        most: Option<f32>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        sun: Option<SunFog>,
        /// Metres over y 0 to which it stands, if that is more than the zone's things reach.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        height: Option<f32>,
        /// The share of it that lies on what stands past the zone's border, seen from inside.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        beyond: Option<f32>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        veil: Option<Veil>,
    }
    Opening { from: usize, to: usize, quad: Vec<V3>, }
    Mover {
        name: String,
        kind: MoverKind,
        parent: i32,
        period: f32,
        phase: f32,
        keys: Ref,
        ease: Ease,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        spin: Option<Spin>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        wave: Option<Wave>,
    }
    Spin { axis: V3, turns_per_period: f32, }
    Wave { axis: V3, metres: f32, times: f32, }
    Light {
        space: usize,
        pos: V3,
        color: V3,
        range: f32,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        cone: Option<Cone>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        pulse: Option<Pulse>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        mover: Option<usize>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        live: Option<usize>,
    }
    Cone { dir: V3, inner: f32, outer: f32, }
    Pulse { period: f32, min: f32, }
    Live { name: String, value: f32, }
    Collider {
        mesh: usize,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        instances: Option<usize>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        mover: Option<usize>,
        surface: String,
        /// It holds people as it is, whatever is drawn there.
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        always: bool,
        /// Only whoever is on foot is held by it.
        #[serde(default, skip_serializing_if = "std::ops::Not::not", rename = "onFoot")]
        on_foot: bool,
    }
    Spawn { pos: V3, facing: f32, }
    Ride {
        name: String,
        kind: RideKind,
        pos: V3,
        facing: f32,
        mover: i32,
        cruise: f32,
        boost: f32,
    }
    Field {
        name: String,
        meshes: Vec<usize>,
        material: usize,
        space: usize,
        origin: [f32; 2],
        step: f32,
        w: u32,
        h: u32,
        height: Ref,
        density: Ref,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        tint: Option<Ref>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        tall: Option<Ref>,
        per_m2: f32,
        size: [f32; 2],
        upright: f32,
        reach: f32,
        /// As for instances.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        casts: Option<bool>,
    }
    Route { name: String, pts: Ref, width: f32, from: Edge, to: Edge, }
}

/// A pack's JSON, and the data behind it. Nothing in them is looked at yet.
pub(crate) fn halves(bytes: &[u8]) -> Result<(&[u8], &[u8])> {
    if bytes.len() < 16 || &bytes[..8] != MAGIC {
        return Err("not a scene pack: it doesn't start with WSPACK1".into());
    }
    let word = |at: usize| u32::from_le_bytes([0, 1, 2, 3].map(|i| bytes[at + i]));
    let len = word(8) as usize;
    if word(12) != 0 {
        return Err("scene pack header: the word at 12 must be zero".into());
    }
    let end = 16 + len;
    let text = bytes.get(16..end).ok_or("scene pack ends inside its JSON")?;
    let data_at = end.next_multiple_of(16);
    if bytes.len() < data_at || bytes[end..data_at].iter().any(|&b| b != 0) {
        return Err("scene pack: the gap after the JSON must be zeros".into());
    }
    Ok((text, &bytes[data_at..]))
}

/// The bytes that a reference names, with so many for each of its elements.
pub(crate) fn within<'a>(data: &'a [u8], r: Ref, element: usize, what: &str) -> Result<&'a [u8]> {
    if !r.at.is_multiple_of(16) {
        return Err(format!("{what}: array at {} isn't on a multiple of 16", r.at));
    }
    let end = (r.n as u128) * element as u128 + r.at as u128;
    if end > data.len() as u128 {
        return Err(format!("{what}: array at {} with {} elements ends outside the file", r.at, r.n));
    }
    Ok(&data[r.at as usize..end as usize])
}

/// A pack whose references have all been checked.
#[derive(Clone)]
pub struct Pack {
    pub json: Json,
    data: Vec<u8>,
}

const MAGIC: &[u8; 8] = b"WSPACK1\n";

impl Pack {
    /// By material: which of the zone's looks that keep their picture far away it is, counted by the first material
    /// of each. See `format::far`.
    pub fn far_looks(&self) -> Result<Vec<Option<u8>>> {
        let mut names: Vec<&str> = Vec::new();
        let list = self.json.materials.iter().enumerate().map(|(i, m)| {
            let Some(far) = &m.far else { return Ok(None) };
            let bad = |what: &str| Err(format!("materials[{i}] ({}): keeps its picture far away, but {what}", m.name));
            let Some(s) = &m.surface else { return bad("has no shader of the zone's") };
            let Some(shader) = self.json.shaders.get(s.shader) else { return bad("its shader isn't there") };
            // (A mask loses its holes with the baked look: its author has said that it has none there, `whole` in the SDK.)
            if !matches!(m.alpha, Alpha::Opaque | Alpha::Mask) {
                return bad("one can see through it");
            }
            if !shader.wgsl.contains(&format!("fn far_{}(", shader.name)) {
                return bad(&format!("its shader has no function far_{}", shader.name));
            }
            if far.turns.len() != s.textures.len() || far.turns.iter().any(|t| !(0.0..=1000.0).contains(t)) {
                return bad("`turns` isn't one number from 0 to 1000 for each texture");
            }
            if far.turns.iter().skip(6).any(|t| *t > 0.0) {
                return bad("`far_` may read the first six textures only");
            }
            let k = names.iter().position(|n| *n == far.look).unwrap_or_else(|| {
                names.push(&far.look);
                names.len() - 1
            });
            if k > 1 {
                return bad("the zone has two such looks already");
            }
            Ok(Some(k as u8))
        });
        list.collect()
    }
    pub fn read(bytes: &[u8]) -> Result<Self> {
        let (text, data) = halves(bytes)?;
        let json: Json = serde_json::from_slice(text).map_err(|e| format!("scene pack: {e}"))?;
        let pack = Self { json, data: data.to_vec() };
        pack.check()?;
        Ok(pack)
    }

    /// Puts more behind the data and says where it lies.
    pub fn add(&mut self, bytes: &[u8]) -> u64 {
        self.data.resize(self.data.len().next_multiple_of(16), 0);
        let at = self.data.len() as u64;
        self.data.extend_from_slice(bytes);
        at
    }

    fn raw<const N: usize>(&self, r: Ref, element: usize, what: &str) -> Result<&[[u8; N]]> {
        Ok(within(&self.data, r, element, what)?.as_chunks::<N>().0)
    }
    pub fn floats(&self, r: Ref, size: usize, what: &str) -> Result<Vec<f32>> {
        let v: Vec<f32> =
            self.raw::<4>(r, size * 4, what)?.iter().map(|b| f32::from_le_bytes(*b)).collect();
        match v.iter().position(|x| !x.is_finite()) {
            Some(i) => Err(format!("{what}: element {} isn't a finite number", i / size)),
            None => Ok(v),
        }
    }
    pub fn vectors<const N: usize>(&self, r: Ref, what: &str) -> Result<Vec<[f32; N]>> {
        Ok(self.floats(r, N, what)?.as_chunks::<N>().0.to_vec())
    }
    pub fn squares(&self, p: &PlacedBy, what: &str) -> Result<Vec<[f32; 10]>> {
        self.vectors(p.squares, &format!("{what}.placed.squares"))
    }
    pub fn indices(&self, r: Ref, what: &str) -> Result<Vec<u32>> {
        Ok(self.raw::<4>(r, 4, what)?.iter().map(|b| u32::from_le_bytes(*b)).collect())
    }
    pub fn bytes(&self, r: Ref, what: &str) -> Result<&[u8]> {
        Ok(self.raw::<1>(r, 1, what)?.as_flattened())
    }
    pub fn texels(&self, r: Ref, what: &str) -> Result<&[[u8; 4]]> {
        self.raw::<4>(r, 4, what)
    }

    fn check(&self) -> Result<()> {
        let j = &self.json;
        let within = |i: usize, n: usize, what: String| {
            if i < n { Ok(()) } else { Err(format!("{what} is {i}, but there are only {n}")) }
        };
        let finite = |v: &[f32], what: String| {
            if v.iter().all(|x| x.is_finite()) { Ok(()) } else { Err(format!("{what} isn't finite")) }
        };
        let b = j.zone.bounds;
        finite(&b, "zone.bounds".into())?;
        finite(&[j.zone.ground], "zone.ground".into())?;
        if (0..3).any(|i| b[i] > b[i + 3]) {
            return Err("zone.bounds: min is above max".into());
        }
        for (i, m) in j.meshes.iter().enumerate() {
            let what = format!("meshes[{i}] ({})", m.name);
            self.floats(m.pos, 3, &format!("{what}.pos"))?;
            let idx = self.indices(m.idx, &format!("{what}.idx"))?;
            if idx.len() % 3 != 0 || idx.iter().any(|&k| k as u64 >= m.pos.n) {
                return Err(format!("{what}.idx: not triangles, or a point past the end"));
            }
            let per_point = [("nrm", m.nrm, 3), ("uv", m.uv, 2), ("col", m.col, 4)];
            for (name, r, size) in per_point {
                if let Some(r) = r {
                    self.floats(r, size, &format!("{what}.{name}"))?;
                    if r.n != m.pos.n {
                        return Err(format!("{what}.{name}: {} values for {} points", r.n, m.pos.n));
                    }
                }
            }
            let mut total = 0;
            if let Some(l) = &m.leaves {
                self.check_leaves(l, m.idx.n, &what)?;
            }
            for e in m.extra.iter().flatten() {
                if !(1..=4).contains(&e.size) || e.data.n != m.pos.n {
                    return Err(format!("{what}.extra {}: wrong size or count", e.name));
                }
                self.floats(e.data, e.size as usize, &format!("{what}.extra {}", e.name))?;
                total += e.size;
            }
            if total > 4 {
                return Err(format!("{what}.extra: {total} numbers a point; at most 4 fit"));
            }
        }
        for (i, m) in j.materials.iter().enumerate() {
            let what = format!("materials[{i}] ({})", m.name);
            if m.standard.is_some() == m.surface.is_some() {
                return Err(format!("{what}: needs one of `standard` and `surface`"));
            }
            finite(&[m.cutoff.unwrap_or(0.0)], format!("{what}.cutoff"))?;
            if let Some(s) = &m.standard {
                for t in s.map.iter().chain(&s.normal) {
                    within(*t, j.textures.len(), format!("{what} texture"))?;
                }
                let all = [s.color, s.emissive, [s.rough, s.metal, 0.0]].concat();
                finite(&all, what.clone())?;
            }
            if let Some(s) = &m.surface {
                within(s.shader, j.shaders.len(), format!("{what}.surface.shader"))?;
                if s.params.len() > 32 || s.textures.len() > 16 {
                    return Err(format!("{what}.surface: over 32 params or 16 textures"));
                }
                finite(&s.params, format!("{what}.surface.params"))?;
                for t in &s.textures {
                    within(*t, j.textures.len(), format!("{what} texture"))?;
                }
            }
        }
        for (i, t) in j.textures.iter().enumerate() {
            let what = format!("textures[{i}] ({})", t.name);
            let n = t.w as u64 * t.h as u64 * t.layers as u64;
            if n == 0 || t.w > 8192 || t.h > 8192 || t.layers > 256 {
                return Err(format!("{what}: {} x {} x {}", t.w, t.h, t.layers));
            }
            if t.rgba.n != n {
                return Err(format!("{what}: {} texels, expected {n}", t.rgba.n));
            }
            let texels = self.texels(t.rgba, &what)?;
            if t.whole && j.textures[..i].iter().any(|o| o.whole) {
                return Err(format!("{what}: a zone has one whole picture at most, so put its numbers into the first"));
            }
            if t.whole && (!t.exact || !t.w.is_multiple_of(crate::texture::USEFUL as u32) || t.wrap == Wrap::Repeat) {
                return Err(format!("{what}: a whole picture is an exact one that doesn't repeat, and its width a multiple of {}", crate::texture::USEFUL));
            }
            if let Some(p) = &t.placed {
                if t.whole {
                    return Err(format!("{what}: a whole picture is there for all places at once, so it isn't read by place"));
                }
                if t.srgb || t.layers != 1 || t.wrap != Wrap::Clamp {
                    return Err(format!("{what}: a picture that is read by place has no sRGB, one layer, and ends at its edges"));
                }
                if !p.reach.is_finite() || p.reach < 0.0 {
                    return Err(format!("{what}: it is read {} m away from a surface", p.reach));
                }
                let size = [t.w as f32, t.h as f32];
                for (n, s) in self.squares(p, &what)?.iter().enumerate() {
                    let on = (0..2).all(|k| s[k] >= 0.0 && s[k + 2] > 0.0 && s[k] + s[k + 2] <= size[k]);
                    if !on || (0..3).any(|k| s[k + 4] > s[k + 7] || s[k + 4] < -32000.0 || s[k + 7] > 32000.0) {
                        return Err(format!("{what}: square {n} is {s:?}, which isn't on the picture, or has no box in the zone"));
                    }
                }
            }
            if t.exact {
                if t.srgb || t.layers != 1 {
                    return Err(format!("{what}: an exact picture holds numbers, so it has no sRGB and one layer"));
                }
                if let Some(at) = texels.iter().position(|p| *p != [p[0], p[0], p[0], 255]) {
                    let (x, y) = (at as u32 % t.w, at as u32 / t.w);
                    return Err(format!(
                        "{what}: texel {x}, {y} is {:?}, but an exact picture has one channel: the same in red, green and \
                         blue, and 255 in the fourth",
                        texels[at]
                    ));
                }
            }
        }
        for (i, s) in j.instances.iter().enumerate() {
            let what = format!("instances[{i}]");
            within(s.mesh, j.meshes.len(), format!("{what}.mesh"))?;
            within(s.material, j.materials.len(), format!("{what}.material"))?;
            within(s.space, j.spaces.len(), format!("{what}.space"))?;
            if let Some(m) = s.mover {
                within(m, j.movers.len(), format!("{what}.mover"))?;
            }
            if let Some(starts) = s.starts {
                let bad = |why: &str| Err(format!("{what} ({}): {why}", j.meshes[s.mesh].name));
                if s.far == Some(Far::None) || s.gone.is_some() {
                    return bad("`starts` is for what stays, so not with `far: none` or `gone`");
                }
                if s.mover.is_some() || s.kind == Kind::Plant {
                    return bad("`starts` isn't for plants or for what a mover carries");
                }
                if !(starts > 0.0 && starts <= 500.0) {
                    return bad("`starts` has to be over 0 m and 500 m at most");
                }
            }
            if s.gone.is_some() || s.thin.is_some() || s.loads.is_some() {
                let bad = |why: &str| Err(format!("{what} ({}): {why}", j.meshes[s.mesh].name));
                let Some(gone) = s.gone else { return bad("`thin` and `loads` need `gone`") };
                if s.far != Some(Far::None) {
                    return bad("`gone` needs `far: none`");
                }
                if s.mover.is_some() || s.kind == Kind::Plant {
                    return bad("`gone` isn't for plants or for what a mover carries");
                }
                if !(gone.is_finite() && gone > 0.0) {
                    return bad("`gone` has to be over 0 m");
                }
                if s.thin.is_some_and(|t| !(t >= 0.0 && t <= gone * 0.8001)) {
                    return bad("`thin` has to be from 0 to 0.8 of `gone`");
                }
                if s.loads.is_some_and(|l| !(l.is_finite() && l >= gone)) {
                    return bad("`loads` has to be `gone` or further");
                }
            }
            if s.rounder.is_some_and(|r| ![2, 4, 8, 16].contains(&r) || s.gone.is_none()) {
                return Err(format!("{what} ({}): `rounder` has to be 2, 4, 8 or 16, and needs `gone`", j.meshes[s.mesh].name));
            }
            for (k, x) in self.vectors::<12>(s.xf, &format!("{what}.xf"))?.iter().enumerate() {
                if glam::Mat3::from_cols_array(&[
                    x[0], x[4], x[8], x[1], x[5], x[9], x[2], x[6], x[10],
                ])
                .determinant()
                    <= 0.0
                {
                    return Err(format!("{what}: placement {k} mirrors or has no size"));
                }
            }
            if let Some(t) = s.tint {
                self.floats(t, 4, &format!("{what}.tint"))?;
                if t.n != s.xf.n {
                    return Err(format!("{what}.tint: {} for {} placements", t.n, s.xf.n));
                }
            }
        }
        if j.spaces.is_empty() || j.spaces.len() > 255 {
            return Err(format!("spaces: {} of them; 1 to 255 allowed", j.spaces.len()));
        }
        for (i, s) in j.spaces.iter().enumerate() {
            if let Some(k) = s.sky.material {
                let what = format!("spaces[{i}].sky.material");
                within(k, j.materials.len(), what.clone())?;
                if j.materials[k].surface.is_none() {
                    return Err(format!("{what}: {} has no shader", j.materials[k].name));
                }
            }
            if s.mist.is_some_and(|[metres, share]| !(metres.is_finite() && metres > 0.0 && (0.0..=1.0).contains(&share))) {
                return Err(format!("spaces[{i}].mist: metres over 0, and a share from 0 to 1"));
            }
            let sun = s.sun.as_ref().map_or([[0.0; 3]; 2], |s| [s.dir, s.color]);
            let all = [
                sun[0], sun[1], s.sky.zenith, s.sky.horizon, s.sky.ground, s.ambient.up,
                s.ambient.down, s.fog.color, [s.fog.density, s.fog.start, s.exposure], s.halo,
            ];
            finite(&all.concat(), format!("spaces[{i}]"))?;
            if let Some(r) = s.grade {
                let n = self.texels(r, &format!("spaces[{i}].grade"))?.len();
                if n != GRADE_SIDE.pow(3) {
                    return Err(format!("spaces[{i}].grade has {n} entries, not 32 x 32 x 32"));
                }
            }
            if let Some(o) = s.sun.as_ref().and_then(|s| s.offset.as_ref())
                && ![o.normal, o.along].iter().all(|v| (0.0..=5.0).contains(v))
            {
                return Err(format!("spaces[{i}].sun.offset takes metres from 0 to 5"));
            }
            if let Some(f) = &s.fog.veil {
                finite(&f.color, format!("spaces[{i}].fog.veil"))?;
                if !(f.density > 0.0 && f.density.is_finite()) || s.fog.sun.is_some() {
                    return Err(format!("spaces[{i}].fog.veil needs a density over 0, and no colour towards the sun beside it"));
                }
            }
            if let Some(f) = &s.fog.sun {
                finite(&f.color, format!("spaces[{i}].fog.sun"))?;
                if !(f.power.is_finite() && f.power > 0.0) || s.sun.is_none() {
                    return Err(format!("spaces[{i}].fog.sun needs a power over 0, and a sun"));
                }
            }
            if s.fog.height.is_some_and(|h| !(h.is_finite() && h > 0.0)) {
                return Err(format!("spaces[{i}].fog.height must be over 0"));
            }
            for (what, v) in [("fog.most", s.fog.most), ("fog.beyond", s.fog.beyond), ("glow", s.glow)] {
                if v.is_some_and(|v| !(0.0..=1.0).contains(&v)) {
                    return Err(format!("spaces[{i}].{what} must be 0 to 1"));
                }
            }
        }
        for (i, o) in j.openings.iter().enumerate() {
            within(o.from, j.spaces.len(), format!("openings[{i}].from"))?;
            within(o.to, j.spaces.len(), format!("openings[{i}].to"))?;
            if o.quad.len() != 4 {
                return Err(format!("openings[{i}].quad: {} corners", o.quad.len()));
            }
            finite(&o.quad.concat(), format!("openings[{i}].quad"))?;
        }
        for (i, m) in j.movers.iter().enumerate() {
            // Parents come first, so there can be no loop.
            if m.parent < -1 || m.parent >= i as i32 {
                return Err(format!("movers[{i}] ({}).parent is {}", m.name, m.parent));
            }
            let keys = self.vectors::<8>(m.keys, &format!("movers[{i}].keys"))?;
            if keys.windows(2).any(|k| k[0][0] > k[1][0]) {
                return Err(format!("movers[{i}] ({}).keys: times go backwards", m.name));
            }
            finite(&[m.period, m.phase], format!("movers[{i}]"))?;
        }
        for (i, l) in j.lights.iter().enumerate() {
            within(l.space, j.spaces.len(), format!("lights[{i}].space"))?;
            if let Some(m) = l.mover {
                within(m, j.movers.len(), format!("lights[{i}].mover"))?;
            }
            if let Some(m) = l.live {
                within(m, j.live.len(), format!("lights[{i}].live"))?;
            }
            finite(&[l.pos, l.color, [l.range; 3]].concat(), format!("lights[{i}]"))?;
        }
        for (i, c) in j.colliders.iter().enumerate() {
            within(c.mesh, j.meshes.len(), format!("colliders[{i}].mesh"))?;
            if let Some(k) = c.instances {
                within(k, j.instances.len(), format!("colliders[{i}].instances"))?;
            }
            if let Some(k) = c.mover {
                within(k, j.movers.len(), format!("colliders[{i}].mover"))?;
            }
        }
        for (i, r) in j.rides.iter().enumerate() {
            if r.mover < -1 || r.mover >= j.movers.len() as i32 {
                return Err(format!("rides[{i}].mover is {}", r.mover));
            }
        }
        for (i, f) in j.fields.iter().enumerate() {
            let what = format!("fields[{i}] ({})", f.name);
            if f.meshes.is_empty() || f.meshes.len() > 4 {
                return Err(format!("{what}: {} meshes; 1 to 4 allowed", f.meshes.len()));
            }
            for &m in &f.meshes {
                within(m, j.meshes.len(), format!("{what}.meshes"))?;
            }
            within(f.material, j.materials.len(), format!("{what}.material"))?;
            within(f.space, j.spaces.len(), format!("{what}.space"))?;
            let n = f.w as u64 * f.h as u64;
            if f.w < 2 || f.h < 2 || f.w > 4096 || f.h > 4096 || f.step.is_nan() || f.step <= 0.0 {
                return Err(format!("{what}: a map of {} x {} with step {}", f.w, f.h, f.step));
            }
            let counts = [Some(f.height), Some(f.density), f.tint, f.tall];
            if counts.iter().flatten().any(|r| r.n != n) {
                return Err(format!("{what}: a map doesn't have {} x {} values", f.w, f.h));
            }
            self.floats(f.height, 1, &format!("{what}.height"))?;
            self.bytes(f.density, &format!("{what}.density"))?;
            if let Some(t) = f.tint {
                self.texels(t, &format!("{what}.tint"))?;
            }
            if let Some(t) = f.tall {
                self.bytes(t, &format!("{what}.tall"))?;
            }
            let all = [f.origin[0], f.origin[1], f.step, f.per_m2, f.size[0], f.size[1], f.upright, f.reach];
            finite(&all, what)?;
        }
        for (i, r) in j.routes.iter().enumerate() {
            self.floats(r.pts, 3, &format!("routes[{i}].pts"))?;
        }
        Ok(())
    }

    fn check_leaves(&self, l: &Leaves, indices: u64, what: &str) -> Result<()> {
        let bad = |why: String| Err(format!("{what}.leaves: {why}"));
        // Four leaves of the most points allowed fit a cluster.
        // An unscheduled crown of separate boughs, kept as ordinary geometry up close.
        if l.each == 0 && l.steps.is_empty() { return Ok(()); }
        if l.each == 0 || l.each > 80 {
            return bad(format!("{} triangles each; 1 to 80 allowed", l.each));
        }
        let count = indices / 3 / l.each as u64;
        if count * 3 * l.each as u64 != indices {
            return bad(format!("{indices} indices aren't whole leaves of {}", l.each));
        }
        if l.steps.first() != Some(&(count as u32, 1.0)) {
            return bad(format!("step 0 must be all {count} leaves at scale 1"));
        }
        if l.steps.len() > 60 {
            return bad(format!("{} steps; at most 60 allowed", l.steps.len()));
        }
        for w in l.steps.windows(2) {
            if w[1].0 > w[0].0 || w[1].0 == 0 || !w[1].1.is_finite() || w[1].1 < w[0].1 {
                return bad("each step must keep fewer leaves and make them larger".into());
            }
        }
        Ok(())
    }

    /// What the author's scene had that the pack couldn't hold.
    pub fn losses(&self) -> String {
        let mut s = String::new();
        for l in &self.json.losses {
            let _ = writeln!(s, "  - {l}");
        }
        s
    }
}

/// Builds packs from Rust, for tests.
pub struct PackBuilder {
    pub json: Json,
    data: Vec<u8>,
}

impl PackBuilder {
    pub fn new(slug: &str, bounds: [f32; 6]) -> Self {
        let json = Json {
            zone: Zone {
                slug: slug.into(),
                name: slug.into(),
                seed: 1.0,
                source: "test".into(),
                bounds,
                ground: 0.0,
                budget: None,
                open: None,
                cliffs: None,
            },
            meshes: vec![],
            materials: vec![Material {
                name: "plain".into(),
                side: Side::Front,
                alpha: Alpha::Opaque,
                cutoff: None,
                screen: None,
                fog: None,
                painted: None,
                meanwhile: None,
                takes_shade: None,
                own_light: None,
                standard: Some(Standard {
                    color: [1.0; 3],
                    rough: 1.0,
                    metal: 0.0,
                    emissive: [0.0; 3],
                    map: None,
                    normal: None,
                    vertex_color: true,
                }),
                surface: None,
                far: None,
            }],
            textures: vec![],
            shaders: vec![],
            instances: vec![],
            spaces: vec![Space {
                name: "open".into(),
                sun: Some(Sun { dir: [0.5, 0.7, 0.3], color: [3.0, 2.9, 2.6], offset: None }),
                sky: Sky {
                    zenith: [0.2, 0.4, 0.8],
                    horizon: [0.6, 0.7, 0.8],
                    ground: [0.2; 3],
                    material: None,
                },
                ambient: Ambient { up: [0.6, 0.7, 0.9], down: [0.2; 3] },
                fog: Fog { color: [0.6, 0.7, 0.8], density: 0.0005, start: 50.0, low: None, most: None, sun: None, veil: None, height: None, beyond: None },
                halo: [0.5, 0.6, 0.8],
                exposure: 1.0,
                glow: None,
                grade: None,
                mist: None,
                face_light: None,
                bounds,
            }],
            openings: vec![],
            movers: vec![],
            lights: vec![],
            live: vec![],
            colliders: vec![],
            spawns: vec![],
            rides: vec![],
            routes: vec![],
            fields: vec![],
            losses: vec![],
        };
        Self { json, data: Vec::new() }
    }
    fn push(&mut self, bytes: &[u8], n: usize) -> Ref {
        self.data.resize(self.data.len().next_multiple_of(16), 0);
        let at = self.data.len() as u64;
        self.data.extend_from_slice(bytes);
        Ref { at, n: n as u64 }
    }
    pub fn floats<const N: usize>(&mut self, list: &[[f32; N]]) -> Ref {
        let bytes: Vec<u8> = list.iter().flatten().flat_map(|v| v.to_le_bytes()).collect();
        self.push(&bytes, list.len())
    }
    pub fn indices(&mut self, list: &[[u32; 3]]) -> Ref {
        let bytes: Vec<u8> = list.iter().flatten().flat_map(|v| v.to_le_bytes()).collect();
        self.push(&bytes, list.len() * 3)
    }
    pub fn texels(&mut self, list: &[[u8; 4]]) -> Ref {
        self.push(&list.concat(), list.len())
    }
    pub fn mesh(&mut self, name: &str, pos: &[[f32; 3]], tris: &[[u32; 3]], col: &[[f32; 4]]) -> usize {
        let (pos, idx) = (self.floats(pos), self.indices(tris));
        let col = (!col.is_empty()).then(|| self.floats(col));
        self.json.meshes.push(Mesh {
            name: name.into(),
            pos,
            idx,
            nrm: None,
            uv: None,
            col,
            extra: None,
            leaves: None,
            foliage: None,
            panels: None,
        });
        self.json.meshes.len() - 1
    }
    /// One number for each point of a mesh, which the zone's shader reads under this name.
    pub fn extra(&mut self, mesh: usize, name: &str, values: &[f32]) {
        let values: Vec<[f32; 1]> = values.iter().map(|&v| [v]).collect();
        let data = self.floats(&values);
        self.json.meshes[mesh].extra.get_or_insert_default().push(Extra { name: name.into(), size: 1, data });
    }
    pub fn place(&mut self, mesh: usize, material: usize, kind: Kind, xf: &[[f32; 12]]) -> usize {
        let xf = self.floats(xf);
        self.json.instances.push(Instances {
            mesh,
            material,
            space: 0,
            xf,
            tint: None,
            kind,
            strands: None,
            undergrowth: None,
            far: None,
            gone: None,
            thin: None,
            rounder: None,
            loads: None,
            starts: None,
            mover: None,
            shade: None,
            casts: None,
            solid: None,
        });
        self.json.instances.len() - 1
    }
    /// An sRGB picture that ends at its edges.
    pub fn texture(&mut self, name: &str, w: u32, h: u32, rgba: &[[u8; 4]]) -> usize {
        let at = self.data.len() as u64;
        self.data.extend(rgba.as_flattened());
        self.data.resize(self.data.len().next_multiple_of(16), 0);
        self.json.textures.push(Texture {
            name: name.into(),
            w,
            h,
            layers: 1,
            srgb: true,
            wrap: Wrap::Clamp,
            rgba: Ref { at, n: rgba.len() as u64 },
            exact: false,
            whole: false,
            placed: None,
        });
        self.json.textures.len() - 1
    }
    /// A picture of numbers: one channel that the file keeps without loss.
    pub fn numbers(&mut self, name: &str, w: u32, h: u32, values: &[u8]) -> usize {
        let i = self.linear(name, w, h, &values.iter().map(|&v| [v, v, v, 255]).collect::<Vec<_>>());
        self.json.textures[i].exact = true;
        i
    }
    /// One that is always whole on the card: four numbers side by side are one of its texels there.
    pub fn whole(&mut self, name: &str, w: u32, h: u32, values: &[u8]) -> usize {
        let i = self.numbers(name, w, h, values);
        self.json.textures[i].whole = true;
        self.json.textures[i].wrap = Wrap::Clamp;
        i
    }
    /// Says of a picture that it is read by place.
    pub fn placed(&mut self, texture: usize, reach: f32, missing: Option<[u8; 4]>, squares: &[[f32; 10]]) {
        let squares = self.floats(squares);
        self.json.textures[texture].placed = Some(PlacedBy { reach, squares, missing });
    }
    /// As [`Self::texture`], but not sRGB.
    pub fn linear(&mut self, name: &str, w: u32, h: u32, rgba: &[[u8; 4]]) -> usize {
        let i = self.texture(name, w, h, rgba);
        self.json.textures[i].srgb = false;
        i
    }
    pub fn finish(self) -> Vec<u8> {
        let text = serde_json::to_vec(&self.json).expect("plain data");
        let mut out = MAGIC.to_vec();
        out.extend((text.len() as u32).to_le_bytes());
        out.extend([0; 4]);
        out.extend(text);
        out.resize(out.len().next_multiple_of(16), 0);
        out.extend(self.data);
        out
    }
}

/// The placement that changes nothing.
pub const IDENTITY: [f32; 12] = [1., 0., 0., 0., 0., 1., 0., 0., 0., 0., 1., 0.];
