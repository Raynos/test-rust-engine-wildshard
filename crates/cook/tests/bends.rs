//! One shader for cloth and for a deck: what it leaves where it is holds people, the rest doesn't.

use cook::evaluate::Evaluator;
use cook::wspack::{Alpha, Collider, IDENTITY, Kind, Material, Pack, PackBuilder, ShaderModule, SurfaceUse};
use cook::{scene, solid, texture::Pictures};

#[test]
fn only_what_stands_still_is_solid() {
    let mut b = PackBuilder::new("bends", [-250.0, 0.0, -250.0, 250.0, 60.0, 250.0]);
    b.json.shaders.push(ShaderModule {
        name: "paint".into(),
        // Red sways everywhere, green only east of x = 100, and blue away from who is near.
        wgsl: "fn move_paint(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let near = 1.0 - smoothstep(2.0, 5.0, distance(v.eye, v.pos));
  return vec3f(v.col.r * sin(v.time) + v.col.g * step(100.0, v.origin.x) + v.col.b * near, 0.0, 0.0) * 0.5;
}
fn surface_paint(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface { return Surface(p.col.rgb, 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 0.0); }".into(),
        hash: "paint".into(),
        nodes: 10,
        textures: 0,
        max_offset: 1.0,
        uses_extra: vec![],
        kinds: None,
        animated: true,
    });
    let surface = Some(SurfaceUse { shader: 0, params: vec![], textures: vec![] });
    let look = Material { name: "paint".into(), alpha: Alpha::Opaque, standard: None, surface, ..b.json.materials[0].clone() };
    b.json.materials.push(look);
    // A board of 8 m from x on, and the colour of its far edge.
    let board = |x: f32, edge: [f32; 3]| {
        let pos = [[x, 5.0, 0.0], [x, 5.0, 8.0], [x + 8.0, 5.0, 8.0], [x + 8.0, 5.0, 0.0]];
        let far = [edge[0], edge[1], edge[2], 1.0];
        (pos, [[0.0, 0.0, 0.0, 1.0], [0.0, 0.0, 0.0, 1.0], far, far])
    };
    // Cloth and deck in one shape.
    let ((deck, still), (cloth, sways)) = (board(0.0, [0.0; 3]), board(20.0, [1.0, 0.0, 0.0]));
    let tris = [[0, 1, 2], [0, 2, 3], [4, 5, 6], [4, 6, 7]];
    let both = b.mesh("both", &[deck, cloth].concat(), &tris, &[still, sways].concat());
    b.place(both, 1, Kind::Static, &[IDENTITY]);
    b.json.colliders.push(Collider { mesh: both, instances: None, surface: "wood".into(), mover: None, always: false, on_foot: false });
    let at = |x: f32, z: f32| [1.0, 0.0, 0.0, x, 0.0, 1.0, 0.0, 20.0, 0.0, 0.0, 1.0, z];
    let mut alone = |name: &str, edge: [f32; 3], places: &[[f32; 12]]| {
        let (pos, col) = board(0.0, edge);
        let mesh = b.mesh(name, &pos, &tris[..2], &col);
        b.place(mesh, 1, Kind::Static, places);
    };
    // The last of many copies moves, and so none of them holds.
    let west: Vec<_> = (0..40).map(|i| at(-200.0 + (i % 10) as f32 * 12.0, (i / 10) as f32 * 12.0)).collect();
    alone("west", [0.0, 1.0, 0.0], &west);
    alone("one in the east", [0.0, 1.0, 0.0], &[west, vec![at(150.0, 0.0)]].concat());
    alone("shy", [0.0, 0.0, 1.0], &[at(0.0, 60.0)]);
    // A bridge that is only light, and one of the two that the author says holds.
    let light = Material { name: "light".into(), alpha: Alpha::Add, ..b.json.materials[0].clone() };
    b.json.materials.push(light);
    for (name, x, always) in [("dim", -40.0, false), ("bright", -60.0, true)] {
        let (pos, col) = board(x, [0.0; 3]);
        let mesh = b.mesh(name, &pos, &tris[..2], &col);
        b.place(mesh, 2, Kind::Static, &[IDENTITY]);
        b.json.colliders.push(Collider { mesh, instances: None, surface: "wood".into(), mover: None, always, on_foot: false });
    }
    let bytes = b.finish();

    let pack = Pack::read(&bytes).expect("a good pack");
    let src = scene::sources(&pack).expect("shapes");
    let sets = scene::sets(&pack).expect("placements");
    let pictures = Pictures::new(&pack).expect("pictures");
    let shaders = Evaluator::new(&pack, &pictures).expect("shaders").expect("one shader");
    let holds = |shaders| {
        let all = solid::drawn(&pack, &src, &sets, shaders).expect("drawn");
        let mut names: Vec<_> = all.iter().map(|t| pack.json.meshes[t.2].name.as_str()).collect();
        names.dedup();
        (names, all.iter().filter(|t| t.2 == both).all(|t| t.0.iter().all(|p| p.x < 10.0)))
    };
    assert_eq!(holds(Some(&shaders)), (vec!["both", "west", "bright"], true));
    assert_eq!(holds(None).0, vec!["bright"], "without its shader nobody knows what stands still");

    let told = |shaders| solid::solid(&pack, &src, &sets, shaders).expect("solid").notes.join("\n");
    let warned = |m2: f32| format!("people fall through {m2} m2 of 'both'");
    // 8 m are 17 points of half a metre.
    let (one, two) = (17.0 * 17.0 / 4.0_f32, 2.0 * 17.0 * 17.0 / 4.0_f32);
    assert!(told(Some(&shaders)).contains(&warned(one.floor())), "{}", told(Some(&shaders)));
    assert!(told(None).contains(&warned(two.floor())), "{}", told(None));
    assert!(told(None).contains("of 'dim'") && !told(None).contains("of 'bright'"), "{}", told(None));
}

/// A wall of "waterfall rock" sounds like water. Whoever says that it is solid is believed, and of two such walls only
/// that one. What one sees through stays soft, and so do the leaves of a tree whose trunk is meant.
#[test]
fn what_an_author_says_goes_before_the_name_of_a_material() {
    let mut b = PackBuilder::new("named", [-250.0, 0.0, -250.0, 250.0, 60.0, 250.0]);
    for (name, alpha) in [("waterfall rock", Alpha::Opaque), ("frosted glass", Alpha::Blend), ("leaves", Alpha::Opaque)] {
        let look = Material { name: name.into(), alpha, ..b.json.materials[0].clone() };
        b.json.materials.push(look);
    }
    let walls = [("meant", 1, Kind::Static, true), ("forgotten", 1, Kind::Static, false), ("pane", 2, Kind::Static, true), ("crown", 3, Kind::Tree, true)];
    for (i, (name, material, kind, marked)) in walls.into_iter().enumerate() {
        let x = i as f32 * 20.0;
        let pos = [[x, 0.0, 0.0], [x + 8.0, 0.0, 0.0], [x + 8.0, 5.0, 0.0], [x, 5.0, 0.0]];
        let mesh = b.mesh(name, &pos, &[[0, 1, 2], [0, 2, 3]], &[[1.0; 4]; 4]);
        let instances = Some(b.json.instances.len());
        b.place(mesh, material, kind, &[IDENTITY]);
        if marked {
            b.json.colliders.push(Collider { mesh, instances, surface: "rock".into(), mover: None, always: false, on_foot: false });
        }
    }
    let bytes = b.finish();
    let pack = Pack::read(&bytes).expect("a good pack");
    let (src, sets) = (scene::sources(&pack).expect("shapes"), scene::sets(&pack).expect("placements"));
    let mut holds: Vec<_> = solid::drawn(&pack, &src, &sets, None).expect("drawn").iter().map(|t| pack.json.meshes[t.2].name.as_str()).collect();
    holds.dedup();
    assert_eq!(holds, ["meant"]);
}

/// Moss on a roof stands as still as the roof, and yet nobody is held up or shut in by it, but where the author
/// made the place solid. Mossgate had two pits of it that nobody got out of.
#[test]
fn what_grows_is_solid_only_on_the_authors_floor() {
    let mut b = PackBuilder::new("grows", [-50.0, 0.0, -50.0, 50.0, 60.0, 50.0]);
    b.json.shaders.push(ShaderModule {
        name: "sway".into(),
        wgsl: "fn move_sway(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f { return vec3f(v.col.r * sin(v.time), 0.0, 0.0); }
fn surface_sway(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface { return Surface(p.col.rgb, 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 0.0); }".into(),
        hash: "sway".into(),
        nodes: 10,
        textures: 0,
        max_offset: 1.0,
        uses_extra: vec![],
        kinds: None,
        animated: true,
    });
    let surface = Some(SurfaceUse { shader: 0, params: vec![], textures: vec![] });
    for name in ["plant", "old moss", "sail"] {
        let look = Material { name: name.into(), alpha: Alpha::Opaque, standard: None, surface: surface.clone(), ..b.json.materials[0].clone() };
        b.json.materials.push(look);
    }
    let black = [[0.0, 0.0, 0.0, 1.0]; 8];
    let board = |x: f32, y: f32| [[x, y, 0.0], [x, y, 8.0], [x + 8.0, y, 8.0], [x + 8.0, y, 0.0]];
    let wall = |x: f32| [[x, 5.0, 0.0], [x, 5.0, 8.0], [x, 9.0, 8.0], [x, 9.0, 0.0]];
    let (one, two) = ([[0, 1, 2], [0, 2, 3]], [[0, 1, 2], [0, 2, 3], [4, 5, 6], [4, 6, 7]]);
    // Moss on the author's floor and on over open air beside it, with a curtain hanging down to the floor.
    let floor = b.mesh("floor", &board(0.0, 5.0), &one, &black[..4]);
    b.json.colliders.push(Collider { mesh: floor, instances: None, surface: "wood".into(), mover: None, always: false, on_foot: false });
    let carpet = b.mesh("carpet", &[board(0.0, 5.1), board(8.0, 5.1)].concat(), &two, &black);
    let curtain = b.mesh("curtain", &wall(4.0), &one, &black[..4]);
    let roof = b.mesh("roof", &board(0.0, 12.0), &one, &black[..4]);
    let sail = b.mesh("sail", &board(20.0, 12.0), &one, &black[..4]);
    for (mesh, material) in [(carpet, 1), (curtain, 1), (roof, 2), (sail, 3)] {
        b.place(mesh, material, Kind::Static, &[IDENTITY]);
    }
    let bytes = b.finish();
    let pack = Pack::read(&bytes).expect("a good pack");
    let src = scene::sources(&pack).expect("shapes");
    let sets = scene::sets(&pack).expect("placements");
    let pictures = Pictures::new(&pack).expect("pictures");
    let shaders = Evaluator::new(&pack, &pictures).expect("shaders").expect("one shader");
    let all = solid::drawn(&pack, &src, &sets, Some(&shaders)).expect("drawn");
    let of = |mesh| all.iter().filter(|t| t.2 == mesh).collect::<Vec<_>>();
    assert_eq!([carpet, curtain, roof, sail].map(|m| of(m).len()), [2, 0, 0, 2]);
    assert!(of(carpet).iter().all(|t| t.0.iter().all(|p| p.x <= 8.0)), "beside the floor the moss holds nobody");
}

/// A sheet looks whole, and people go through it if its author says so. The word water does the same, with a warning.
#[test]
fn what_its_author_calls_soft_lets_people_through() {
    let mut b = PackBuilder::new("sheets", [-250.0, 0.0, -250.0, 250.0, 60.0, 250.0]);
    let wet = Material { name: "pond water".into(), ..b.json.materials[0].clone() };
    b.json.materials.push(wet);
    let place = |b: &mut PackBuilder, name: &str, x: f32, material: usize| {
        let pos = [[x, 5.0, 0.0], [x, 5.0, 8.0], [x + 8.0, 5.0, 8.0], [x + 8.0, 5.0, 0.0]];
        let mesh = b.mesh(name, &pos, &[[0, 1, 2], [0, 2, 3]], &[[1.0; 4]; 4]);
        b.place(mesh, material, Kind::Static, &[IDENTITY])
    };
    place(&mut b, "floor", 0.0, 0);
    let sheet = place(&mut b, "sheet", 20.0, 0);
    place(&mut b, "pond", 40.0, 1);
    b.json.instances[sheet].solid = Some(false);
    let bytes = b.finish();
    let pack = Pack::read(&bytes).expect("a pack");
    let (src, sets) = (scene::sources(&pack).expect("sources"), scene::sets(&pack).expect("sets"));
    let all = solid::drawn(&pack, &src, &sets, None).expect("drawn");
    assert!(all.iter().all(|t| t.0.iter().all(|p| p.x < 10.0)) && !all.is_empty());
    let notes = solid::solid(&pack, &src, &sets, None).expect("solid").notes.join("\n");
    assert!(notes.contains("not solid, as its author says: 1"), "{notes}");
    assert!(notes.contains("WARNING: not solid, only since its name says water"), "{notes}");
}
