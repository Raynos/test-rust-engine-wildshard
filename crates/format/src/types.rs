//! Every record in a `.wshard`. Plain data, little-endian, no hidden padding, 4-byte
//! alignment. The compiler checks each size at the bottom of this file.

use bytemuck::{Pod, Zeroable};

macro_rules! records {
    ($($(#[$m:meta])* $name:ident = $size:literal { $($(#[$fm:meta])* $f:ident: $t:ty,)* })*) => {
        $(
            $(#[$m])*
            #[repr(C)]
            #[derive(Clone, Copy, Debug, PartialEq, Pod, Zeroable)]
            pub struct $name { $($(#[$fm])* pub $f: $t,)* }
            const _: () = assert!(size_of::<$name>() == $size && align_of::<$name>() <= 4);
            impl Default for $name { fn default() -> Self { Self::zeroed() } }
        )*
    };
}
pub(crate) use records;

/// A u64 with 4-byte alignment, low word first.
#[repr(transparent)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Pod, Zeroable)]
pub struct U64(pub [u32; 2]);
impl U64 {
    pub const fn new(v: u64) -> Self {
        Self([v as u32, (v >> 32) as u32])
    }
    pub const fn get(self) -> u64 {
        self.0[0] as u64 | ((self.0[1] as u64) << 32)
    }
}

pub const MAGIC: [u8; 8] = *b"WSHARD2\n";
/// Must match exactly.
pub const MAJOR: u16 = 2;
/// Newer minor versions only add chunks.
pub const MINOR: u16 = 0;

pub mod chunk_flags {
    /// A reader that doesn't know this chunk must refuse the file.
    pub const REQUIRED: u16 = 1;
    /// Its records are packed with zstd, and `len` is what is stored. Not in a `.wshard`.
    pub const PACKED: u16 = 2;
}
/// `Page::kind`.
pub mod page_kind {
    /// Clusters, points and triangles.
    pub const GEOMETRY: u8 = 1;
    /// 16 more bytes for each point of one geometry page.
    pub const NEAR: u8 = 2;
    /// Placements of models.
    pub const INSTANCES: u8 = 3;
}
pub mod page_flags {
    /// Used from beyond 16 km, so loaded with the world and never dropped.
    pub const PINNED: u8 = 1;
}
pub mod group_flags {
    /// The group's pages hold placements. While it is drawn, each placement draws its
    /// model with that model's own groups; when it isn't, the merged form in the zone's
    /// own shape is drawn (or nothing, with FADES).
    pub const BATCH: u8 = 1;
    /// Nothing replaces this group beyond its distance. Its placements thin out by rank.
    pub const FADES: u8 = 2;
    /// See `page_flags::PINNED`.
    pub const PINNED: u8 = 4;
    /// Only leaves: loose ones, or joined into one mesh far away. A group without this holds
    /// no leaves, but for the last two of a model and the zone's last.
    pub const LEAVES: u8 = 8;
    /// Only shapes whose material is `material_flags::LIVE`. One single step, and its near pages
    /// belong to it at every distance.
    pub const LIVE: u8 = 16;
}
pub mod cluster_flags {
    /// Seen from both sides; the cone must not be used.
    pub const DOUBLE_SIDED: u32 = 1;
    /// Normals come from the triangle, not the points.
    pub const FLAT: u32 = 2;
    /// `colour * glow` is finished light: no sun, no sky.
    pub const UNLIT: u32 = 4;
    /// Alpha tested.
    pub const MASK: u32 = 8;
    /// Drawn after solid things, blended.
    pub const BLEND: u32 = 16;
    /// Added to the picture.
    pub const ADD: u32 = 32;
    /// The points have UVs.
    pub const HAS_UV: u32 = 64;
    /// Throws no shadow in the picture that the page makes of what the sun sees. For a loose leaf too, so it lies
    /// above the points per leaf. Not set in older files: there everything throws one.
    pub const NO_SHADOW: u32 = 1 << 15;
    /// Loose leaves: no triangle shares an edge with anything but its own leaf. Between
    /// levels each one shrinks to its middle or grows about it.
    /// On a uniform leaf slide bits 8..14 give points per leaf and bits
    /// 16..31 the surviving width ratio times 4096. Zero stride keeps
    /// the ordinary linear morph, including in older files.
    pub const LOOSE: u32 = 128;
    /// In the painted look, not loose: some of its points are of a look that keeps its picture. See [`crate::far`].
    /// Loose leaves have other uses for the bit, and never wear one.
    pub const FAR_LOOK: u32 = 256;
}
pub mod material_flags {
    /// `standard` only: the point's colour multiplies `color`.
    pub const VERTEX_COLOR: u32 = 1;
    /// Its shader does its own fog: the engine adds none.
    pub const NO_FOG: u32 = 2;
    /// Keeps its own shader at every distance: no painted colours, and no blend towards them.
    pub const LIVE: u32 = 4;
    /// It keeps its picture far away, where all else wears the painted look: its shader has `far_NAME`, and each far
    /// point says how much of it is this material. A zone has two such looks at most. `KEEPS[k]` is on every material
    /// of look `k`; the first of them speaks for all. See [`crate::far`].
    pub const KEEPS: [u32; 2] = [8, 16];
    /// It wears its own shader even where Low graphics paint the rest: what is nothing without it, such as the sea's
    /// underside. A page that doesn't know it paints it.
    pub const NEVER_PAINTED: u32 = 32;
    /// Cut out, and until its own shader is ready nothing stands there, or all of it. Without either the holes are those of its
    /// first picture, and with one that repeats nothing stands there. A page that doesn't know them does that too.
    pub const MEANWHILE: [u32; 2] = [64, 128];
}
pub mod alpha {
    pub const OPAQUE: u8 = 0;
    pub const MASK: u8 = 1;
    pub const BLEND: u8 = 2;
    pub const ADD: u8 = 3;
}
pub mod model_kind {
    pub const ZONE: u8 = 0;
    pub const STATIC: u8 = 1;
    pub const PLANT: u8 = 2;
    pub const TREE: u8 = 3;
    pub const ROCK: u8 = 4;
}
/// `Segment::codec`.
pub mod codec_id {
    /// Pages as they are.
    pub const RAW: u8 = 0;
    /// Pages filtered (see `codec`), then zstd.
    pub const FILTER_ZSTD: u8 = 1;
    /// Plain zstd. Texture tiles.
    pub const ZSTD: u8 = 2;
}

records! {
    /// The first 256 bytes of the file.
    Header = 256 {
        magic: [u8; 8],
        major: u16,
        minor: u16,
        /// Header plus chunk table, in bytes. `root_hash` covers this much.
        root_len: u32,
        file_len: U64,
        chunk_count: u32,
        flags: u32,
        zone_id: [u8; 16],
        /// Everything solid, movers left out, in zone metres.
        bounds_min: [f32; 3],
        /// Height of the main ground.
        ground: f32,
        bounds_max: [f32; 3],
        page_size: u32,
        page_count: u32,
        group_count: u32,
        edge_count: u32,
        segment_count: u32,
        /// How many of each are in table part 0. The rest are in part 1.
        far_pages: u32,
        far_groups: u32,
        far_edges: u32,
        far_segments: u32,
        /// These come first of all.
        pinned_pages: u32,
        pinned_groups: u32,
        tile_count: u32,
        tile_segment_count: u32,
        model_count: u32,
        instance_count: u32,
        seed: u32,
        /// 1 is ASTC 4x4.
        texture_family: u32,
        /// 0, or the cell this copy was stamped for.
        stamp: U64,
        /// Pages whose tier is t. Pages are sorted by falling tier after the pinned ones.
        tier_pages: [u32; 12],
        /// First 8 hex digits of the commit that the cook was built from, or 0 if unknown.
        cook_commit: u32,
        /// 1 if the cook's own source had changes that weren't in that commit.
        cook_changed: u32,
        reserved: [u32; 4],
        /// BLAKE3 of the first `root_len` bytes with this field zero.
        root_hash: [u8; 32],
    }

    ChunkEntry = 48 {
        tag: [u8; 4],
        /// Tables come in two parts: 0 for far tiers, 1 for near ones.
        part: u16,
        flags: u16,
        offset: U64,
        len: u32,
        count: u32,
        stride: u32,
        reserved: u32,
        /// Start of the BLAKE3 of the chunk. Zero for GEOM and TEXD, whose segments
        /// carry their own.
        hash: [u8; 16],
    }

    /// The unit of download, checksum and disk cache: up to 16 pages of one tier.
    Segment = 48 {
        offset: U64,
        stored: u32,
        raw: u32,
        first_page: u32,
        page_count: u16,
        codec: u8,
        tier: u8,
        hash: [u8; 16],
        reserved: [u32; 2],
    }

    /// The unit of memory.
    PageEntry = 48 {
        /// Encloses its groups' spheres, in the zone's (or the only model's) metres.
        sphere: [f32; 4],
        segment: u32,
        /// The NEAR page that goes with this geometry page, or NONE.
        near_page: u32,
        /// For GEOMETRY and INSTANCES: groups `first_group .. first_group + group_count`.
        /// For NEAR: `first_group` is the geometry page it belongs to.
        first_group: u32,
        group_count: u16,
        cluster_count: u16,
        point_count: u16,
        triangle_count: u16,
        kind: u8,
        tier: u8,
        flags: u8,
        space: u8,
        /// Largest error among its groups.
        error: f32,
        reserved: u32,
    }

    /// The unit of detail. All clusters of a group appear, move and go together.
    Group = 64 {
        /// Encloses the group and every finer group it leads to. In the model's metres.
        sphere: [f32; 4],
        /// Metres of error if the coarser form is shown instead. At least twice that of
        /// every finer group below it. `NEVER` if there is no coarser form.
        error: f32,
        /// Metres between this group's own shape and the source. Far away it can be more than
        /// `error`, which only says when the coarser form takes over.
        own_error: f32,
        first_page: u32,
        page_count: u16,
        cluster_count: u16,
        /// Edges `first_edge ..`: first the parents (groups that hold this group's
        /// coarser form), then the children (groups whose coarser form is in this one).
        first_edge: u32,
        parent_count: u16,
        child_count: u16,
        triangle_count: u32,
        model: u16,
        tier: u8,
        flags: u8,
        reserved: [u32; 4],
    }

    /// A shape with its own tree of detail. Model 0 is the zone itself.
    Model = 64 {
        sphere: [f32; 4],
        /// Position = origin + coordinate * 2^-grid_log2, in metres.
        origin: [f32; 3],
        grid_log2: i32,
        /// Edges that list the model's coarsest groups.
        first_root: u32,
        root_count: u32,
        name: u32,
        kind: u8,
        flags: u8,
        reserved0: u16,
        triangle_count: u32,
        /// The one group whose coarser form is the far record (the zone), or that has none
        /// and stays (other models). NONE if the model is empty.
        top: u32,
        reserved: [u32; 2],
    }

    /// The first 64 bytes of every GEOMETRY, NEAR and INSTANCES page.
    PageHeader = 64 {
        kind: u8,
        version: u8,
        tier: u8,
        flags: u8,
        page: u32,
        first_group: u32,
        group_count: u16,
        /// Clusters, or runs in an INSTANCES page.
        cluster_count: u16,
        /// Byte offsets inside the page.
        cluster_offset: u16,
        point_offset: u16,
        triangle_offset: u16,
        /// Points, or placements.
        point_count: u16,
        triangle_count: u16,
        reserved0: u16,
        /// The mover that carries these placements, or -1.
        mover: i32,
        stamp: U64,
        reserved: [u32; 6],
    }

    /// Up to 64 points and 96 triangles of one material and one space.
    Cluster = 64 {
        /// Bounds of the cluster at every morph weight, in the model's metres.
        center: [f32; 3],
        radius: f32,
        origin: [f32; 3],
        grid_log2: i8,
        /// uv = uv_offset + stored * 2^-uv_log2.
        uv_log2: [i8; 2],
        space: u8,
        uv_offset: [f32; 2],
        /// Axis (x127) and cutoff: hidden if dot(view, axis) >= cutoff / 127 (see docs).
        cone: [i8; 4],
        first_point: u16,
        /// In triangles, not bytes.
        first_triangle: u16,
        point_count: u8,
        triangle_count: u8,
        material: u16,
        /// The group it belongs to, which gives its morph weight.
        group: u32,
        /// The finer group that replaces it, or NONE. Hidden while that group is drawn.
        source: u32,
        flags: u32,
    }

    /// Extra data of a point, in a NEAR page, in the order of the geometry page's points.
    NearPoint = 16 {
        /// The author's own point colour, 4 x f16.
        color: [u16; 4],
        /// The shader's extra value, 4 x f16.
        extra: [u16; 4],
    }

    /// Placements `first .. first + count` of one model in an INSTANCES page.
    InstanceRun = 16 {
        model: u16,
        first: u16,
        count: u16,
        space: u8,
        flags: u8,
        /// Up to this distance all are shown; at `gone_at` none are. Zero means no thinning.
        thin_from: f32,
        gone_at: f32,
    }

    /// One placement.
    Instance = 32 {
        pos: [f32; 3],
        /// x, y, z of a unit quaternion with w >= 0, x32767.
        rot: [i16; 3],
        /// Place in the fixed thinning order: 0 goes last, 65535 first.
        rank: u16,
        /// 3 x f16.
        scale: [u16; 3],
        /// How much sun and sky reach this spot. Multiplies the points' own.
        light: [u8; 2],
        /// r, g, b as square roots of linear, then opacity.
        tint: [u8; 4],
    }

    /// Light, sky and fog of one space. The first 128 bytes are the shader's `ZoneRow`.
    Space = 256 {
        /// w = fog start.
        sun_dir: [f32; 4],
        /// w = exposure.
        sun_col: [f32; 4],
        sky_zenith: [f32; 4],
        sky_horizon: [f32; 4],
        sky_ground: [f32; 4],
        amb_up: [f32; 4],
        amb_down: [f32; 4],
        /// rgb, density.
        fog: [f32; 4],
        halo: [f32; 4],
        box_min: [f32; 3],
        name: u32,
        box_max: [f32; 3],
        /// Material whose shader draws the sky, or NONE.
        sky_material: u32,
        /// Its table of final colours in GRAD, counted from 1. 0 for the engine's own curve.
        grade: u32,
        /// What the fog's colour turns to towards the sun, and how fast: the power. 0 for one colour all round.
        sun_fog: [f32; 4],
        reserved: [f32; 15],
    }

    Opening = 64 {
        from: u16,
        to: u16,
        reserved: [u32; 3],
        quad: [[f32; 3]; 4],
    }

    /// The last 192 bytes are the shader's `MaterialRow`.
    Material = 256 {
        name: u32,
        alpha: u8,
        double_sided: u8,
        /// 0, 1 refract, 2 mirror.
        screen: u8,
        /// 0 standard, 1 surface.
        kind: u8,
        /// Shader function number, or NONE.
        shader: u32,
        cutoff: f32,
        color: [f32; 3],
        rough: f32,
        emissive: [f32; 3],
        metal: f32,
        /// See `material_flags`.
        flags: u32,
        /// With `KEEPS`, for each of its first six textures: the fewest times that `far_NAME` lays it on a metre, as
        /// a half float. 0 if it doesn't read it. The page keeps as much of the texture as that shows.
        turns: [u16; 6],
        params: [[f32; 4]; 8],
        /// Texture numbers or NONE. Standard materials: 0 is colour, 1 is normal.
        textures: [u32; 16],
    }

    /// Several shader functions compiled as one job.
    ShaderGroup = 64 {
        hash: [u8; 16],
        /// Bytes in the WGSL chunk.
        wgsl_offset: u32,
        wgsl_len: u32,
        first_function: u32,
        function_count: u16,
        /// Most textures one function samples.
        textures: u16,
        nodes: u32,
        flags: u32,
        reserved: [u32; 6],
    }

    ShaderFunction = 64 {
        /// The `NAME` in `surface_NAME`, zero padded.
        name: [u8; 40],
        group: u32,
        nodes: u32,
        textures: u16,
        /// Bit 0: has `move_NAME`. Bit 1: animated. Bit 2: reads the extra value. Bit 3: has `far_NAME`.
        /// Bit 4: has `haze_NAME`, which only counts for the shader of the first space's sky.
        flags: u16,
        /// Metres `move_NAME` may shift a point.
        max_offset: f32,
        reserved: [u32; 2],
    }

    Texture = 64 {
        name: u32,
        width: u16,
        height: u16,
        layers: u16,
        mips: u16,
        /// Bit 0: sRGB. Bit 1: repeats.
        flags: u32,
        /// `TextureMip` number `first_mip + layer * mips + mip`.
        first_mip: u32,
        /// Mean colour, linear.
        average: [f32; 4],
        /// First mip that is packed with others in one tile.
        first_tail_mip: u32,
        /// How its tiles are stored: see `zone::texture_form`.
        form: u32,
        reserved: [u32; 5],
    }

    /// A picture of the zone's ground from above, for far away: see docs/format.md section 6.
    Ground = 64 {
        /// Its texture: sRGB, one layer, `GROUND_MIPS` mips.
        texture: u32,
        /// Metres it covers each way. Always one cell, `GROUND_CELL`.
        width: f32,
        /// Least x and z, in zone metres. Always minus half of that.
        corner: [f32; 2],
        /// How much of the cell is ground, 0 to 1.
        share: f32,
        /// Linear mean colour of what is ground.
        average: [f32; 3],
        /// Light on the ground in clusters that light themselves (`UNLIT`), before exposure.
        light: [f32; 3],
        reserved: [u32; 5],
    }

    /// Where one mip of one layer lives.
    TextureMip = 16 {
        first_tile: u32,
        tiles_x: u16,
        tiles_y: u16,
        /// Texel of its first useful texel inside the tile: 4 for whole tiles.
        x: u16,
        y: u16,
        width: u16,
        height: u16,
    }

    /// A picture that is read by place, say the light in a room: see docs/format.md section 5. It has its full
    /// size alone. `first_box` is the [`TileBox`] of its first tile, and the others follow in their order.
    Placed = 16 {
        texture: u32,
        /// Metres from a surface's point to the farthest place that its shader asks for.
        reach: f32,
        first_box: u32,
        /// What it gives until its tile is there: four numbers of 7 bits, red lowest.
        missing: u32,
    }

    /// The part of the zone whose surfaces read a tile, in whole metres, rounded outwards. Nothing reads a tile
    /// whose `low` is above its `high`.
    TileBox = 12 {
        low: [i16; 3],
        high: [i16; 3],
    }

    Mover = 128 {
        name: u32,
        /// 0 track, 1 switch, 2 craft.
        kind: u8,
        /// 0 linear, 1 smooth.
        ease: u8,
        flags: u16,
        /// Mover number or -1.
        parent: i32,
        period: f32,
        phase: f32,
        first_key: u32,
        key_count: u32,
        spin_turns: f32,
        spin_axis: [f32; 3],
        wave_metres: f32,
        wave_axis: [f32; 3],
        wave_times: f32,
        /// Box everything it carries can reach, in zone metres.
        swept_min: [f32; 3],
        swept_max: [f32; 3],
        reserved: [u32; 10],
    }

    /// One pose of a mover's path.
    ClipKey = 32 {
        time: f32,
        pos: [f32; 3],
        rot: [f32; 4],
    }

    Light = 96 {
        pos: [f32; 3],
        range: f32,
        color: [f32; 3],
        space: u32,
        cone_dir: [f32; 3],
        /// Half angles. `cone_outer` 0 means no cone.
        cone_inner: f32,
        cone_outer: f32,
        /// 0 means steady.
        pulse_period: f32,
        pulse_min: f32,
        /// -1 for none.
        mover: i32,
        /// Live value that multiplies the colour, or -1.
        live: i32,
        reserved: [u32; 7],
    }

    LiveValue = 32 { name: [u8; 28], value: f32, }

    Spawn = 16 { pos: [f32; 3], facing: f32, }

    Ride = 48 {
        name: u32,
        /// 0 board, 1 animal, 2 boat, 3 flyer, 4 swimmer.
        kind: u32,
        mover: i32,
        facing: f32,
        pos: [f32; 3],
        cruise: f32,
        boost: f32,
        reserved: [u32; 3],
    }

    Route = 32 {
        name: u32,
        /// In the ROPT chunk.
        first_point: u32,
        point_count: u32,
        width: f32,
        /// 0 north, 1 south, 2 east, 3 west, 4 middle.
        from: u8,
        to: u8,
        reserved0: u16,
        reserved: [u32; 3],
    }

    /// A solid shape. Its triangles are in the COLP and COLI chunks until walking arrives.
    Collider = 48 {
        surface: u32,
        /// Mover number or -1.
        mover: i32,
        first_point: u32,
        point_count: u32,
        first_index: u32,
        index_count: u32,
        reserved: [u32; 6],
    }

    RoutePoint = 12 { pos: [f32; 3], }
}

/// Sizes of the ground picture's mips. Each is whole tiles, six in all.
pub const GROUND_MIPS: [u16; 3] = [240, 120, 60];
/// Metres from one zone to the next, which is what a ground picture covers.
pub const GROUND_CELL: f32 = 562.5;
/// Metres from the eye where the picture takes over from the points' own colours, where its
/// second mip takes over from the first, and its last from the second. Each by smoothstep.
pub const GROUND_BANDS: [[f32; 2]; 3] = [[3_000.0, 4_000.0], [9_000.0, 12_000.0], [18_000.0, 23_000.0]];
/// Seconds in which a picture that arrives late comes in.
pub const GROUND_EASE: f32 = 0.4;

/// Entries on a side of a table of final colours.
pub const GRADE_SIDE: usize = 32;
/// 32 x 32 x 32 finished sRGB colours, red fastest, then green, then blue. Entry i stands
/// for light `exp2(i / 31 * 16 - 10) - exp2(-10)`.
#[repr(transparent)]
#[derive(Clone, Copy, Debug, PartialEq, Eq, bytemuck::Pod, bytemuck::Zeroable)]
pub struct GradeTable(pub [[u8; 4]; GRADE_SIDE * GRADE_SIDE * GRADE_SIDE]);

/// Chunk tags.
pub mod tag {
    pub const WRLD: [u8; 4] = *b"WRLD";
    pub const SPAC: [u8; 4] = *b"SPAC";
    pub const OPEN: [u8; 4] = *b"OPEN";
    /// Tables of final colours. Only needed near the zone.
    pub const GRAD: [u8; 4] = *b"GRAD";
    pub const MATL: [u8; 4] = *b"MATL";
    pub const MODL: [u8; 4] = *b"MODL";
    pub const GRUP: [u8; 4] = *b"GRUP";
    pub const EDGE: [u8; 4] = *b"EDGE";
    /// Where the copies of each model stand. Only in zone files.
    pub const REAC: [u8; 4] = *b"REAC";
    pub const PTAB: [u8; 4] = *b"PTAB";
    pub const SEGS: [u8; 4] = *b"SEGS";
    pub const GEOM: [u8; 4] = *b"GEOM";
    pub const SHDR: [u8; 4] = *b"SHDR";
    pub const SHFN: [u8; 4] = *b"SHFN";
    pub const WGSL: [u8; 4] = *b"WGSL";
    pub const TEXT: [u8; 4] = *b"TEXT";
    pub const TMIP: [u8; 4] = *b"TMIP";
    pub const TSEG: [u8; 4] = *b"TSEG";
    pub const TEXD: [u8; 4] = *b"TEXD";
    pub const MOVR: [u8; 4] = *b"MOVR";
    pub const CLIP: [u8; 4] = *b"CLIP";
    pub const LITE: [u8; 4] = *b"LITE";
    pub const LIVE: [u8; 4] = *b"LIVE";
    pub const SPWN: [u8; 4] = *b"SPWN";
    pub const RIDE: [u8; 4] = *b"RIDE";
    pub const ROUT: [u8; 4] = *b"ROUT";
    pub const ROPT: [u8; 4] = *b"ROPT";
    pub const COLL: [u8; 4] = *b"COLL";
    pub const COLP: [u8; 4] = *b"COLP";
    pub const COLI: [u8; 4] = *b"COLI";
    /// The picture of the ground.
    pub const GRND: [u8; 4] = *b"GRND";
    /// Pictures that are read by place, and the places of their tiles.
    pub const PLAC: [u8; 4] = *b"PLAC";
    pub const TBOX: [u8; 4] = *b"TBOX";
    /// Fields of plants: see field.rs.
    pub const FELD: [u8; 4] = *b"FELD";
    /// What is solid: see solid.rs. The tables, and the pages.
    pub const SOLI: [u8; 4] = *b"SOLI";
    pub const SOLD: [u8; 4] = *b"SOLD";
}

impl TileBox {
    pub const NOWHERE: Self = Self { low: [i16::MAX; 3], high: [i16::MIN; 3] };
    /// The square of the distance from a place to the box, or None if nothing reads the tile.
    pub fn away2(&self, at: [f32; 3]) -> Option<f32> {
        let off = |k: usize| (f32::from(self.low[k]) - at[k]).max(at[k] - f32::from(self.high[k])).max(0.0);
        (self.low[0] <= self.high[0]).then(|| (0..3).map(|k| off(k) * off(k)).sum())
    }
}
