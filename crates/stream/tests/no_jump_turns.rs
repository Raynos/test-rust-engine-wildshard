//! Native ownership check on real assets while a turn outruns delivery.
//! NO_JUMPS_WORLD points at the ten-shard world.wsworld. By Astra.
use format::{Shard, world::World};
use std::{env, fs, path::PathBuf};
use stream::{
    Config, Costs, WorldPos,
    brain::{NO_SLOT, PAGE},
    real::RealZone,
    sim::{flight::Rig, host::Net, model::World as Layout, parting::unmarked},
};

#[test]
#[ignore = "requires the ten local release shards"]
fn small_pool_reversals() {
    let path = PathBuf::from(env::var_os("NO_JUMPS_WORLD").expect("set NO_JUMPS_WORLD"));
    let data = fs::read(&path).unwrap();
    let w = World::parse(&data).unwrap();
    assert_eq!(w.shards.len(), 10);
    let (mut zones, mut costs) = (Vec::new(), Vec::new());
    for row in w.shards {
        let name = std::str::from_utf8(&row.name)
            .unwrap()
            .trim_end_matches('\0');
        let data = fs::read(path.with_file_name(format!("{name}.wshard"))).unwrap();
        assert_eq!(
            row.root_hash,
            Shard::parse(&data).unwrap().root.header.root_hash
        );
        zones.push(RealZone::read(&data).unwrap());
        costs.push(Costs::of(&Shard::parse(&data).unwrap()).unwrap());
        println!("loaded {name}");
    }
    let cells: Vec<_> = w.cells.iter().map(|cell| cell.shard).collect();
    let layout = Layout::from_layout(zones, &cells);
    for hz in [30, 120] {
        let cfg = Config {
            rows: 960.0,
            aspect: 2992.0 / 1504.0,
            page_slots: 24000,
            page_limit: 20400,
            tile_slots: 8192,
            tile_limit: 6963,
            seen_tris: 4286054.0,
            // So few that kinds lose their seats and get them back.
            seats: [10, 6, 4, 3, 4],
            ..Config::laptop()
        };
        let mut rig = Rig::new(
            cfg,
            Net {
                gpu_delay: 3,
                ..Net::internet()
            },
            &layout,
            7,
        );
        rig.step = 1.0 / f64::from(hz);
        rig.host.costs = costs.clone();
        let (mut thin, mut early) = (0, 0);
        // Twice, so that each kind opens again.
        for (k, zone) in w
            .shards
            .iter()
            .enumerate()
            .chain(w.shards.iter().enumerate())
        {
            let cell = layout
                .places
                .iter()
                .position(|p| p.content == k as u32)
                .unwrap();
            let origin = layout.places[cell].origin;
            let at = WorldPos::new(
                origin.cell[0],
                origin.cell[1],
                [0.0, zone.ground + 8.0, 0.0],
            );
            let mut pages = 0;
            let mut pending = 0;
            for i in 0..=2 * hz {
                rig.brain
                    .look([0., -0.1, if (i * 4 / hz) % 2 == 0 { 1. } else { -1. }]);
                rig.frame(at, [0.; 3], i == 0, &mut |f| f());
                rig.check()
                    .unwrap_or_else(|e| panic!("zone {k} {hz} Hz frame {i}: {e}"));
                let [drawn, bare, before] = unmarked(&rig.brain, &costs);
                assert_eq!(
                    bare, 0,
                    "zone {k} {hz} Hz frame {i}: of {drawn} batches that thin"
                );
                (thin, early) = (thin + drawn, early + before);
                if i > 0 && i * 4 % hz < 4 {
                    pending = pending.max(rig.brain.stats.queued + rig.brain.stats.in_flight);
                }
                for &n in rig.brain.changed() {
                    let e = rig.host.gpu.entries[n as usize];
                    if e.kind == PAGE && e.slot != NO_SLOT && usize::from(e.cell) == cell {
                        pages += 1;
                    }
                }
            }
            println!("{hz} Hz zone {k}, {pages} page updates, peak {pending} pending on turn");
            assert!(pages > 0 && pending > 0);
        }
        println!(
            "{hz} Hz: {thin} batches that thin, {early} linked before their costs, {} tables came",
            rig.host.tables_came
        );
        assert!(thin > 0 && early > 0 && rig.host.tables_came > 40);
    }
}
