// Named places of Nine Dragon Stack. Authored by the world builder; quests, NPCs and spawns refer to these ids.
// x: west(-)..east(+), z: north(-)..south(+). y comes from the level floor unless given.
// The world generator builds a landmark at each of these; `r` is the trigger radius for "reach" objectives.

export interface PlaceDef {
  id: string;
  level: number; // 1..9
  x: number;
  z: number;
  r: number;
  name: string;
  zh: string;
  /** what stands here, for writers */
  desc: string;
  /** height above the level floor, when the place is not on the street */
  dy?: number;
}

const P = (id: string, level: number, x: number, z: number, r: number, name: string, zh: string, desc: string, dy?: number): PlaceDef => ({ id, level, x, z, r, name, zh, desc, dy });

export const PLACES: PlaceDef[] = [
  // ---- Level 5: Taiping Ward (street level, enemy levels 1-3) — the peaceful start
  P('square', 5, 0, 92, 30, 'Nine Dragon Square', '九龍坊', 'Start. Pale stone square under a lantern canopy, south of the Dragon\'s Throat.'),
  P('bounty_wall', 5, 38, 96, 5, 'Bounty Wall', '懸賞牆', 'Long plaster wall on the square, pasted with bounty notices.'),
  P('teahouse', 5, -49, 89, 6, 'Jade Rabbit Teahouse', '玉兔茶樓', 'Three-storey timber teahouse on the west of the square. Granny Mei keeps it.'),
  P('shrine', 5, 48, 77, 6, 'Tin Hau Shrine', '天后宮', 'Small temple east of the square, incense burner and stone lions.'),
  P('wishing_tree', 5, -22, 92, 6, 'Wishing Banyan', '許願樹', 'Old banyan hung with red ribbons and lanterns.'),
  P('heart_pavilion', 5, 0, 0, 9, 'Heart Pavilion', '龍心亭', 'Pavilion hung in the middle of the Dragon\'s Throat, reached by four red bridges. Holds the level-5 dragon seal.'),
  P('gate_south', 5, 0, 229, 10, 'South Gate', '南門', 'City gate; the road beyond leaves the zone.'),
  P('gate_north', 5, 0, -229, 10, 'North Gate', '北門', 'City gate; closed road to the north.'),
  P('gate_east', 5, 229, 0, 10, 'East Gate', '東門', 'City gate.'),
  P('gate_west', 5, -229, 0, 10, 'West Gate', '西門', 'City gate.'),
  P('bonesetter', 5, -120, 60, 6, 'Dr. Fong\'s Bonesetter', '方氏跌打', 'Clinic in a back lane; teaches the dodge and sells tonics.'),
  P('rat_alley', 5, 120, -60, 14, 'Rat Alley', '老鼠巷', 'Dead-end alleys where the Rat Gang (level 1-3 thugs) lurk.'),
  P('pawnshop', 5, 70, 150, 6, 'Taiping Pawnshop', '太平大押', 'Pawnbroker: buys loot, sells gear.'),
  P('sweeper_yard', 5, -110, -110, 14, 'Sweeper Yard', '掃街機廠', 'Yard of rogue street-sweeper drones (level 2-3).'),

  // ---- Level 4: Lantern Market (levels 4-6)
  P('market_cross', 4, 0, -95, 20, 'Lantern Market', '燈籠夜市', 'The great night-market street under a roof of lanterns.'),
  P('mahjong', 4, -80, 86, 7, 'Thirteen Orphans Parlour', '十三么麻雀館', 'Mahjong parlour; triad money is washed here.'),
  P('cricket_pit', 4, 140, 70, 10, 'Cricket Pit', '蟋蟀坑', 'Sunken fight pit ringed with benches. Arena fights.'),
  P('noodle', 4, -46, -22, 6, 'Auntie Seven\'s Noodles', '七姑麵檔', 'Noodle stall by the Throat rim. Heals and gossip.'),
  P('red_pole_den', 4, -195, 101, 14, 'Red Pole Den', '紅棍堂', 'Triad den of the Neon Visors (level 5-6), an elite lieutenant inside.'),
  P('fortune', 4, 40, 150, 5, 'Blind Seer\'s Booth', '盲公算命', 'Fortune teller with a glowing abacus.'),
  P('cablecar_4', 4, -46, -7, 6, 'Cable Car Landing', '纜車落點', 'Lower station of the Throat cable car.'),
  P('dock_4', 4, 38, -38, 6, 'Dragon Line Dock', '龍脈碼頭', 'Fast-travel dock on the Throat rim.'),

  // ---- Level 6: Teahouse Terraces (levels 4-6)
  P('opera', 6, 0, -110, 16, 'Opera Stage', '戲臺', 'Open-air Cantonese opera stage over the north avenue. A set-piece fight happens on stage.'),
  P('bird_garden', 6, -140, 60, 12, 'Songbird Garden', '雀鳥園', 'Garden of bamboo cages and old men; robot songbirds.'),
  P('cablecar_6', 6, 4, 48, 6, 'Cable Car Station', '纜車站', 'Cable car that crosses the Throat down to the Lantern Market.'),
  P('cloud_mist', 6, 110, -40, 7, 'Cloud-Mist Teahouse', '雲霧茶館', 'Tea master Lu teaches the umbrella glide here.'),
  P('calligrapher', 6, -60, -150, 6, 'Calligrapher\'s Studio', '墨齋', 'Studio of the seal-carver who reads the dragon seals.'),
  P('throat_leap', 6, -31, -31, 5, 'The Leap', '龍躍板', 'A plank out over the Dragon\'s Throat. Couriers have always jumped from here.'),
  P('visor_roost', 6, 180, -170, 14, 'Visor Roost', '霓虹巢', 'Rooftop triad roost (level 5-6), reached by rooftop run.', 16),

  // ---- Level 3: Ghost Alleys (levels 7-9)
  P('paper_street', 3, 0, 100, 16, 'Paper Offering Street', '紙紮街', 'Street of joss-paper shops: paper houses, paper servants, paper cars.'),
  P('coffin_row', 3, -110, -40, 14, 'Coffin Row', '棺材巷', 'Coffin homes stacked like drawers. Jiangshi hop here after dark (always dark).'),
  P('priest', 3, 74, -72, 6, 'Altar of Wires', '線壇', 'A Taoist cyber-priest\'s altar; sells talismans, starts the jiangshi quest.'),
  P('black_clinic', 3, 150, 64, 6, 'Black Lotus Clinic', '黑蓮診所', 'Black-market cyberware surgeon.'),
  P('ossuary', 3, -170, 80, 14, 'The Ossuary', '骨殖房', 'Lair of an elder jiangshi (elite).'),
  P('ink_pool', 3, -146, -124, 12, 'Ink Pool', '墨池', 'The bottom of the Inkwell: a black pool with a drowned shrine.'),

  // ---- Level 7: Rail City (levels 7-9)
  P('station_south', 7, 0, 97.5, 10, 'Southern Cross Station', '南十字站', 'Monorail station over the south avenue.', 14),
  P('station_north', 7, 0, -97.5, 10, 'Northern Cross Station', '北十字站', 'Monorail station over the north avenue.', 14),
  P('needle_tower', 7, 92, -92, 12, 'Needle Tower', '針樓', 'The tower the monorail runs straight through.', 14),
  P('depot', 7, -160, 152, 14, 'Rail Depot', '車廠', 'Train depot; Iron Rail gang (level 8-9) strip stolen cars here.'),
  P('signal_tower', 7, 170, -56, 8, 'Signal Tower', '信號塔', 'Signal tower with a great brass lever.'),
  P('iron_rail_hq', 7, 62, -166, 14, 'Iron Rail Hall', '鐵軌堂', 'Triad hall; the lieutenant who runs the monorail racket.'),

  // ---- Level 2: Rust Foundry (levels 10-12)
  P('great_furnace', 2, -106, -60, 16, 'Great Furnace', '大爐', 'The furnace that burns the city\'s refuse; molten glow, catwalks.'),
  P('pump_hall', 2, 120, 76, 14, 'Pump Hall', '泵房', 'Colossal pumps that hold the black water down.'),
  P('scrapyard', 2, -60, 150, 16, 'Scrapyard', '廢鐵場', 'Mountains of scrap and scavenger mechs (level 10-11).'),
  P('smith', 2, 40, -60, 6, 'Old Tie\'s Forge', '鐵叔鋪', 'Weaponsmith: upgrades weapons.'),
  P('coolant_canal', 2, 150, -40, 14, 'Coolant Canal', '冷卻渠', 'A canal of glowing coolant crossed by pipes.'),
  P('slag_pit', 2, -180, -170, 16, 'Slag Pit', '渣坑', 'Arena of cooling slag; elite welder-mech.'),

  // ---- Level 8: Cloud Pavilions (levels 10-12)
  P('jade_garden', 8, 0, 116, 18, 'Jade Garden', '翠園', 'Glass garden with koi pond and moon bridge.'),
  P('glass_teahouse', 8, -100, 48, 8, 'Glass Teahouse', '琉璃茶室', 'Teahouse of glass and white lacquer for the rich.'),
  P('observatory', 8, 114, -112, 10, 'Star Observatory', '觀星臺', 'Brass armillary sphere under the aurora screen.'),
  P('barracks', 8, -170, -40, 14, 'Porcelain Barracks', '白瓷營', 'Barracks of the porcelain android guards (level 10-12).'),
  P('archive', 8, 150, 60, 8, 'Hall of Records', '檔案閣', 'Archive where the city\'s deeds are kept.'),
  P('pagoda_root', 8, 0, 46, 8, 'Under the Pagoda', '塔根', 'The Throat rim on level 8, right under the humming root of the server pagoda.'),

  // ---- Level 1: The Sump (levels 13-15)
  P('sump_dock', 1, 0, 70, 10, 'Sump Dock', '淵底碼頭', 'Stone quay at the foot of the Throat; sampans.'),
  P('ferryman', 1, 30, 62, 5, 'The Ferryman', '擺渡人', 'A ferryman who poles you across the black water.'),
  P('fort_gate', 1, -58, -133, 10, 'Fort Gate', '寨門', 'Gate of the old stone fort the whole city was built on. Dungeon exit / final hall.'),
  P('fort_breach', 1, -207, -133, 8, 'Fort Breach', '寨缺', 'Collapsed wall at the back of the fort: the dungeon entrance.'),
  P('gangway', 1, 112, 112, 8, 'Golden Carp Gangway', '金鯉舫跳板', 'Gangway to the gilded floating restaurant. Dungeon entrance.'),
  P('shanty', 1, 140, -42, 16, 'Stilt Village', '棚屋村', 'Stilt shanties and fishing drones.'),
  P('drowned_shrine', 1, -152, 142, 12, 'Drowned Shrine', '沉廟', 'Shrine under the Rain Well, in a permanent column of rain.'),

  // ---- Level 9: The Crown (levels 16-18, endgame 20)
  P('crown_landing', 9, 134, 110, 10, 'Crown Landing', '冠臺', 'Where the Lantern Well stair comes out into the storm.'),
  P('antenna_forest', 9, -100, 80, 20, 'Antenna Forest', '天線林', 'Forest of masts and dishes; storm monks.'),
  P('storm_temple', 9, 110, -100, 14, 'Storm Temple', '風雷寺', 'Open temple of lightning rods and prayer flags.'),
  P('pagoda_roof', 9, 0, 7, 12, 'Pagoda Cradle', '塔架', 'Bridges meet over the Throat on the roof of the server pagoda. Dungeon entrance.'),
  P('typhoon_vista', 9, -200, -200, 10, 'Typhoon Wall', '颱風壁', 'The edge of the crown, looking into the storm.'),
  P('dragon_crown', 9, 0, 0, 16, 'Dragon Crown', '龍冠臺', 'The ring platform high on the central spire. Final boss arena.', 34),

  // ---- Dragon Line docks on the Throat rim, one per level (dock_4 is listed with the Lantern Market)
  P('dock_1', 1, 43, -43, 5, 'Dragon Line Dock', '龍脈碼頭', 'Fast-travel dock on the Throat rim.'),
  P('dock_2', 2, 38, -38, 5, 'Dragon Line Dock', '龍脈碼頭', 'Fast-travel dock on the Throat rim.'),
  P('dock_3', 3, 38, -38, 5, 'Dragon Line Dock', '龍脈碼頭', 'Fast-travel dock on the Throat rim.'),
  P('dock_5', 5, 38, -38, 5, 'Dragon Line Dock', '龍脈碼頭', 'Fast-travel dock on the Throat rim.'),
  P('dock_6', 6, 38, -38, 5, 'Dragon Line Dock', '龍脈碼頭', 'Fast-travel dock on the Throat rim.'),
  P('dock_7', 7, 44.4, -31.6, 5, 'Dragon Line Dock', '龍脈碼頭', 'Fast-travel dock on the Throat rim.'),
  P('dock_8', 8, 38, -38, 5, 'Dragon Line Dock', '龍脈碼頭', 'Fast-travel dock on the Throat rim.'),
  P('dock_9', 9, 38, -38, 5, 'Dragon Line Dock', '龍脈碼頭', 'Fast-travel dock on the Throat rim.'),
];

export const PLACE_BY_ID: Record<string, PlaceDef> = Object.fromEntries(PLACES.map((p) => [p.id, p]));

/** Fast-travel docks of the Dragon Line: one per level on the Throat rim (north-east). */
export const DOCK = { x: 38, z: -38 };
