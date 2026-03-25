// core/constants.rs

// ─── Map & Chunk Constants ───
pub const CHUNK_SIZE: usize = 16; 
pub const MAX_NATIONS: usize = 64;

// ─── Army Constants ───
pub const MAX_ARMIES: usize = 1024;
pub const MAX_ARMIES_PER_NATION: usize = 32;
pub const ARMY_RECRUIT_POP_THRESHOLD: f64 = 60.0;  // Min population to recruit from
pub const ARMY_RECRUIT_FRACTION: f64 = 0.30;         // Take 30% of cell pop
pub const ARMY_RECRUIT_GOLD_COST: f64 = 50.0;
pub const ARMY_MIN_SIZE: f64 = 10.0;
pub const ARMY_BASE_MOVEMENT: f32 = 2.0;
pub const ARMY_MORALE_ROUT: f32 = 0.2;
pub const ARMY_SUPPLY_DECAY: f32 = 0.05;

// ─── Biomes (u8) ───
pub const BIOME_OCEAN: u8 = 0;
pub const BIOME_LAKE: u8 = 1;
pub const BIOME_BEACH: u8 = 2;
pub const BIOME_DESERT: u8 = 3;
pub const BIOME_SAVANNA: u8 = 4;
pub const BIOME_GRASSLAND: u8 = 5;
pub const BIOME_FOREST: u8 = 6;
pub const BIOME_RAINFOREST: u8 = 7;
pub const BIOME_TAIGA: u8 = 8;
pub const BIOME_TUNDRA: u8 = 9;
pub const BIOME_SNOW: u8 = 10;
pub const BIOME_MOUNTAIN: u8 = 11;
pub const BIOME_SWAMP: u8 = 12;
pub const BIOME_VOLCANIC: u8 = 13;
pub const BIOME_MAGIC_FOREST: u8 = 14;
pub const BIOME_CRYSTAL_CAVES: u8 = 15;
pub const BIOME_CORRUPTED_WASTES: u8 = 16;
pub const BIOME_GLOWING_UNDERDARK: u8 = 17;

// ─── Resources (Bitmask u16) ───
pub const RES_IRON: u16         = 1 << 0;
pub const RES_GOLD: u16         = 1 << 1;
pub const RES_GEMS: u16         = 1 << 2;
pub const RES_LEYLINE: u16      = 1 << 3;
pub const RES_FERTILE_SOIL: u16 = 1 << 4;
pub const RES_STONE: u16        = 1 << 5;
pub const RES_WOOD: u16         = 1 << 6;
pub const RES_MITHRIL: u16      = 1 << 7;
pub const RES_DRAGONBONE: u16   = 1 << 8;
pub const RES_MANA_CRYSTAL: u16 = 1 << 9;
pub const RES_STEEL: u16        = 1 << 10;

// ─── Buildings (Bitmask u32) ───
pub const BLD_FARM: u32         = 1 << 0;
pub const BLD_FORTRESS: u32     = 1 << 1;
pub const BLD_MAGE_TOWER: u32   = 1 << 2;
pub const BLD_MARKET: u32       = 1 << 3;
pub const BLD_BARRACKS: u32     = 1 << 4;
pub const BLD_TEMPLE: u32       = 1 << 5;
pub const BLD_MINE: u32         = 1 << 6;
pub const BLD_LUMBER_MILL: u32  = 1 << 7;
pub const BLD_ACADEMY: u32      = 1 << 8;
pub const BLD_HARBOR: u32       = 1 << 9;
pub const BLD_ROAD: u32         = 1 << 10;
pub const BLD_WALL: u32         = 1 << 11;

// ─── Technology Nodes (Bitmask u32) ───
pub const TECH_AGRICULTURE: u32 = 1 << 0;
pub const TECH_MINING: u32      = 1 << 1;
pub const TECH_BRONZE: u32      = 1 << 2;
pub const TECH_IRON: u32        = 1 << 3;
pub const TECH_STEEL: u32       = 1 << 4;
pub const TECH_ENGINEERING: u32 = 1 << 5;
pub const TECH_SAILING: u32     = 1 << 6;
pub const TECH_SCHOLARSHIP: u32 = 1 << 7;

// ─── Magic Nodes (Bitmask u32) ───
pub const MAGIC_CANTRIPS: u32   = 1 << 0;
pub const MAGIC_PYROMANCY: u32  = 1 << 1;
pub const MAGIC_RESTORATION: u32= 1 << 2;
pub const MAGIC_NECROMANCY: u32 = 1 << 3;
pub const MAGIC_ENCHANTMENT: u32= 1 << 4;
pub const MAGIC_ALCHEMY: u32    = 1 << 5;
pub const MAGIC_TELEPORT: u32   = 1 << 6;
pub const MAGIC_SUMMONING: u32  = 1 << 7;

// ─── Races (u8) ───
pub const RACE_HUMAN: u8 = 0;
pub const RACE_ELF: u8 = 1;
pub const RACE_DWARF: u8 = 2;
pub const RACE_ORC: u8 = 3;
pub const RACE_UNDEAD: u8 = 4;

// ─── Cell Flags (Bitmask u8) ───
pub const FLAG_ACTIVE: u8       = 1 << 0;
pub const FLAG_BORDER: u8       = 1 << 1;
pub const FLAG_COMBAT: u8       = 1 << 2;
pub const FLAG_SLEEPING: u8     = 1 << 3;

// ─── AI Strategy (u8) ───
pub const AI_EXPAND: u8     = 0;
pub const AI_FORTIFY: u8    = 1;
pub const AI_RESEARCH: u8   = 2;
pub const AI_CONQUER: u8    = 3;
pub const AI_SURVIVE: u8    = 4;

// ─── Diplomacy (i8) ───
pub const DIPLO_WAR: i8     = -1;
pub const DIPLO_NEUTRAL: i8 = 0;
pub const DIPLO_ALLY: i8    = 1;
pub const DIPLO_NON_AGGRESSION: i8 = 2;
pub const DIPLO_VASSAL: i8  = 3; // Stretch goal

// ─── Diplomacy Scoring ───
pub const DIPLO_ALLIANCE_THRESHOLD: f32 = 40.0;
pub const DIPLO_WAR_THRESHOLD: f32 = -30.0;
pub const DIPLO_NON_AGGRESSION_THRESHOLD: f32 = 15.0;
pub const DIPLO_VASSAL_POWER_RATIO: f32 = 5.0;
pub const DIPLO_VASSAL_TRIBUTE_RATE: f64 = 0.20;
pub const DIPLO_ALLIANCE_GOLD_BONUS: f64 = 0.10;
// ─── Religions (u8) ───
pub const RELIGION_NONE: u8      = 0;
pub const RELIGION_SOLAR: u8     = 1;   // Growth bonus
pub const RELIGION_NATURE: u8    = 2;   // Fertility bonus
pub const RELIGION_WAR: u8       = 3;   // Combat bonus
pub const RELIGION_ARCANE: u8    = 4;   // Magic bonus
pub const RELIGION_TRADE: u8     = 5;   // Gold bonus
pub const RELIGION_DEATH: u8     = 6;   // Necromancy bonus
pub const RELIGION_FORGE: u8     = 7;   // Building cost reduction
pub const RELIGION_SEA: u8       = 8;   // Movement bonus on water
pub const RELIGION_COUNT: usize  = 9;   // Including NONE

// ─── Cultural Diffusion Constants ───
pub const CULTURE_ASSIMILATION_TICKS: u16 = 50;  // Ticks before conquered culture assimilates
pub const CULTURE_SPREAD_CHANCE: f32 = 0.15;     // Base probability per tick per neighbor
pub const CULTURE_MATCH_REVOLT_BONUS: f32 = 0.1; // Revolt risk reduction for cultural match
pub const CULTURE_MISMATCH_REVOLT_PENALTY: f32 = 0.2; // Revolt risk increase for mismatch

// ─── Religion Constants ───
pub const RELIGION_TEMPLE_RADIUS: i32 = 3;          // Tiles a temple can spread religion to
pub const RELIGION_SPREAD_CHANCE: f32 = 0.10;        // Per-tick chance to convert a cell in radius
pub const RELIGION_UNITY_THRESHOLD: f32 = 0.80;      // % same religion for unity bonus
pub const RELIGION_UNITY_STABILITY_BONUS: f32 = 0.10; // Stability bonus when unified
pub const RELIGION_CONFLICT_REVOLT_PENALTY: f32 = 0.05; // Revolt risk per mixed-religion tick
// ─── Trade & Economy Constants ───
pub const TRADE_BASE_RATE: f64 = 0.05;          // 5% of min(gold_A, gold_B)
pub const TRADE_ROAD_BONUS: f64 = 1.5;          // 1.5× multiplier if both have roads
pub const TRADE_HARBOR_BONUS: f64 = 2.0;        // 2× for harbor-connected overseas trade
pub const MARKET_RADIUS: i32 = 2;               // Market boosts cells within radius 2
pub const MARKET_GOLD_MULTIPLIER: f64 = 1.5;    // 50% gold boost from market
pub const STRATEGIC_RES_VALUE: f64 = 3.0;       // Mithril/Dragonbone gold multiplier
pub const TRADE_SCARCITY_BONUS: f64 = 10.0;     // Bonus if partner has resource you lack
pub const MAX_TRADE_ROUTES: usize = 256;        // Max active routes in TradeRouteStore
pub const RELIGION_TRADE_GOLD_BONUS: f64 = 0.15; // 15% gold bonus for Trade religion

// ─── Seasons ───
pub const SEASON_SPRING: u8 = 0;
pub const SEASON_SUMMER: u8 = 1;
pub const SEASON_AUTUMN: u8 = 2;
pub const SEASON_WINTER: u8 = 3;
pub const SEASON_TICKS: u64 = 50;               // Ticks per season (200 ticks = 1 year)

// ─── Season Modifiers ───
pub const WINTER_GROWTH_PENALTY: f32 = 0.50;    // 50% growth reduction in cold biomes
pub const SUMMER_GROWTH_BONUS: f32 = 1.25;      // 25% growth boost
pub const SUMMER_DROUGHT_CHANCE: f32 = 0.002;   // Per-cell chance per tick in arid biomes
pub const WINTER_ATTRITION_RATE: f32 = 0.03;    // Army attrition in cold biomes during winter

// ─── Natural Disasters ───
pub const DISASTER_CHECK_INTERVAL: u64 = 25;    // Only roll disasters every N ticks
pub const EARTHQUAKE_CHANCE: f32 = 0.0005;      // Per-cell chance when check fires
pub const EARTHQUAKE_RADIUS: i32 = 3;
pub const ERUPTION_CHANCE: f32 = 0.003;         // Only on VOLCANIC biome cells
pub const ERUPTION_RADIUS: i32 = 4;
pub const PLAGUE_SPREAD_CHANCE: f32 = 0.05;     // Per-neighbor per-tick if plague_timer > 0
pub const DROUGHT_DURATION: u8 = 20;            // Ticks of reduced fertility
pub const EARTHQUAKE_BUILDING_DESTROY_CHANCE: f32 = 0.4;

// ─── Heroes ───
pub const MAX_HEROES: usize = 256;
pub const HERO_SPAWN_POP_THRESHOLD: f64 = 5000.0;
pub const HERO_SPAWN_CHANCE: f32 = 0.02;
pub const HERO_MAX_PER_NATION: usize = 4;
pub const HERO_COMBAT_BONUS: f32 = 0.20;
pub const HERO_STABILITY_BONUS: f32 = 0.15;
pub const HERO_EXPLORE_RADIUS: i32 = 5;
pub const HERO_DEATH_INSTABILITY: f32 = 0.3;
pub const HERO_LIFESPAN_TICKS: u16 = 500;
pub const HERO_ROLE_COMMANDER: u8 = 0;
pub const HERO_ROLE_EXPLORER: u8 = 1;
pub const HERO_ROLE_GOVERNOR: u8 = 2;

// ─── Migration ───
pub const MIGRATION_OVERCROWD_THRESHOLD: f64 = 0.85;
pub const MIGRATION_FRACTION: f64 = 0.05;
pub const MIGRATION_WAR_REFUGEE_FRACTION: f64 = 0.10;
pub const MIGRATION_PROSPERITY_PULL: f64 = 0.02;
