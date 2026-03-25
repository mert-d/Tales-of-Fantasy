// core/ecs.rs

use super::constants::*;

pub struct CellStore {
    pub count: usize, // total cells (width * height)

    // ─── Hex Coordinates ───
    pub hex_q: Vec<i32>,
    pub hex_r: Vec<i32>,

    // ─── Terrain ───
    pub elevation: Vec<f32>,
    pub moisture: Vec<f32>,
    pub temperature: Vec<f32>,
    pub biome: Vec<u8>,
    pub base_fertility: Vec<f32>,
    pub base_defense: Vec<f32>,
    pub movement_cost: Vec<f32>,
    pub resource_mask: Vec<u16>,

    // ─── Ownership & Politics ───
    pub owner_id: Vec<i16>,     // -1 = unclaimed
    pub culture_id: Vec<i16>,
    pub revolt_risk: Vec<f32>,
    pub religion_id: Vec<u8>,
    pub culture_timer: Vec<u16>,

    // ─── Demographics ───
    pub population: Vec<f64>,
    pub carrying_cap: Vec<f32>,
    pub growth_rate: Vec<f32>,
    pub cdi: Vec<f32>,
    pub plague_timer: Vec<u8>,
    pub famine_timer: Vec<u8>,
    pub bless_timer: Vec<u8>,

    // ─── Buildings ───
    pub building_mask: Vec<u32>,
    pub building_slots: Vec<u8>,

    // ─── Logistics ───
    pub supply_eff: Vec<f32>,
    pub dist_to_capital: Vec<u16>,

    // ─── Combat ───
    pub garrison: Vec<f32>,
    pub fort_defense: Vec<f32>,
    pub combat_active: Vec<u8>,

    // ─── Influence / Expansion ───
    pub influence: Vec<f32>,
    pub influence_owner: Vec<i16>,

    // ─── Economy ───
    pub gold_output: Vec<f32>,

    // ─── Seasonal / Disaster State ───
    pub drought_timer: Vec<u8>,
    pub earthquake_dmg: Vec<u8>,

    // ─── Activity flags ───
    pub flags: Vec<u8>,
}

impl CellStore {
    pub fn new(count: usize) -> Self {
        Self {
            count,
            hex_q: vec![0; count],
            hex_r: vec![0; count],
            elevation: vec![0.0; count],
            moisture: vec![0.0; count],
            temperature: vec![0.0; count],
            biome: vec![0; count],
            base_fertility: vec![0.0; count],
            base_defense: vec![0.0; count],
            movement_cost: vec![0.0; count],
            resource_mask: vec![0; count],
            owner_id: vec![-1; count],
            culture_id: vec![-1; count],
            revolt_risk: vec![0.0; count],
            religion_id: vec![0; count],
            culture_timer: vec![0; count],
            population: vec![0.0; count],
            carrying_cap: vec![0.0; count],
            growth_rate: vec![0.0; count],
            cdi: vec![0.0; count],
            plague_timer: vec![0; count],
            famine_timer: vec![0; count],
            bless_timer: vec![0; count],
            building_mask: vec![0; count],
            building_slots: vec![0; count],
            supply_eff: vec![0.0; count],
            dist_to_capital: vec![0; count],
            garrison: vec![0.0; count],
            fort_defense: vec![0.0; count],
            combat_active: vec![0; count],
            influence: vec![0.0; count],
            influence_owner: vec![-1; count],
            gold_output: vec![0.0; count],
            drought_timer: vec![0; count],
            earthquake_dmg: vec![0; count],
            flags: vec![FLAG_SLEEPING; count],
        }
    }
}

pub struct NationStore {
    // ─── Identity ───
    pub active: Vec<bool>,
    pub race_id: Vec<u8>,
    pub capital_cell_id: Vec<usize>,
    pub name: Vec<String>,
    pub color: Vec<u32>,

    // ─── Aggregate Stats ───
    pub total_population: Vec<f64>,
    pub total_cells: Vec<u32>,
    pub total_garrison: Vec<f64>,
    pub avg_supply_eff: Vec<f32>,
    pub avg_stability: Vec<f32>,

    // ─── Economy ───
    pub gold: Vec<f64>,
    pub science_points: Vec<f64>,
    pub mana_points: Vec<f64>,
    pub science_per_tick: Vec<f32>,
    pub mana_per_tick: Vec<f32>,

    // ─── Tech & Magic ───
    pub tech_unlocked: Vec<u32>,
    pub magic_unlocked: Vec<u32>,
    pub active_blessings: Vec<u16>,

    // ─── Cached Race Multipliers ───
    pub mod_growth: Vec<f32>,
    pub mod_combat: Vec<f32>,
    pub mod_movement: Vec<f32>,
    pub mod_magic: Vec<f32>,

    // ─── Diplomacy & AI ───
    pub relations: Vec<i8>, // Flat MAX_NATIONS x MAX_NATIONS matrix
    pub relation_score: Vec<f32>,
    pub shared_borders: Vec<u16>,
    pub ai_strategy: Vec<u8>,
    pub hero_count: Vec<u8>,
    pub state_religion: Vec<u8>,
    pub religious_unity: Vec<f32>,

    // ─── Trade ───
    pub trade_income: Vec<f64>,
    pub trade_partner_count: Vec<u8>,
    pub gold_per_tick: Vec<f64>,
}

impl NationStore {
    pub fn new() -> Self {
        let n = MAX_NATIONS;
        Self {
            active: vec![false; n],
            race_id: vec![0; n],
            capital_cell_id: vec![0; n],
            name: vec![String::new(); n],
            color: vec![0; n],
            total_population: vec![0.0; n],
            total_cells: vec![0; n],
            total_garrison: vec![0.0; n],
            avg_supply_eff: vec![0.0; n],
            avg_stability: vec![0.0; n],
            gold: vec![0.0; n],
            science_points: vec![0.0; n],
            mana_points: vec![0.0; n],
            science_per_tick: vec![0.0; n],
            mana_per_tick: vec![0.0; n],
            tech_unlocked: vec![0; n],
            magic_unlocked: vec![0; n],
            active_blessings: vec![0; n],
            mod_growth: vec![0.0; n],
            mod_combat: vec![0.0; n],
            mod_movement: vec![0.0; n],
            mod_magic: vec![0.0; n],
            relations: vec![DIPLO_NEUTRAL; n * n],
            relation_score: vec![0.0; n * n],
            shared_borders: vec![0; n * n],
            ai_strategy: vec![AI_SURVIVE; n],
            hero_count: vec![0; n],
            state_religion: vec![0; n],
            religious_unity: vec![0.0; n],
            trade_income: vec![0.0; n],
            trade_partner_count: vec![0; n],
            gold_per_tick: vec![0.0; n],
        }
    }
}

pub struct RaceTraits {
    pub growth: f32,
    pub combat: f32,
    pub movement: f32,
    pub magic: f32,
    pub fort_bonus: f32,
    pub fert_bonus: f32,
}

pub const RACE_TRAITS: [RaceTraits; 5] = [
    // HUMAN = 0
    RaceTraits { growth: 1.00, combat: 1.00, movement: 1.00, magic: 1.00, fort_bonus: 1.00, fert_bonus: 1.10 },
    // ELF = 1
    RaceTraits { growth: 0.70, combat: 0.90, movement: 1.20, magic: 1.50, fort_bonus: 0.80, fert_bonus: 1.30 },
    // DWARF = 2
    RaceTraits { growth: 0.85, combat: 1.10, movement: 0.80, magic: 0.70, fort_bonus: 1.50, fert_bonus: 0.90 },
    // ORC = 3
    RaceTraits { growth: 1.30, combat: 1.25, movement: 1.10, magic: 0.40, fort_bonus: 0.70, fert_bonus: 0.80 },
    // UNDEAD = 4
    RaceTraits { growth: 0.50, combat: 1.15, movement: 0.90, magic: 1.20, fort_bonus: 1.10, fert_bonus: 0.00 },
];
