// core/scheduler.rs
use super::ecs::{CellStore, NationStore};

pub struct TickScheduler {
    pub current_tick: u64,
}

impl TickScheduler {
    pub fn new() -> Self {
        Self { current_tick: 0 }
    }

    pub fn tick(&mut self, core_cells: &mut CellStore, nations: &mut NationStore, armies: &mut crate::simulation::army::ArmyStore, heroes: &mut crate::simulation::heroes::HeroStore, season: &mut u8, cb: Option<crate::api::events::EventCallback>) {
        let w = core_cells.count as f64;
        let width = f64::sqrt(w) as i32;
        let height = width;

        // Phase 0  ── Seasons (before demographics so growth modifiers apply)
        *season = crate::simulation::seasons::tick_seasons(core_cells, self.current_tick, *season);

        // Phase 1  ── Demographics (reads drought_timer, seasonal growth modifier)
        crate::simulation::demographics::tick_demographics(core_cells, nations, *season);
        
        // Phase 2  ── Construction
        crate::simulation::construction::tick_construction(core_cells, nations, cb.clone());
        
        // Phase 3  ── Logistics
        crate::simulation::logistics::tick_logistics(core_cells, nations, width, height);

        // Phase 4  ── Economy
        crate::simulation::tech_magic::tick_economy(core_cells, nations);
        
        // Phase 4.5 ── Trade
        crate::simulation::trade::tick_trade(core_cells, nations, width, height);

        // Phase 5  ── AI Decision
        crate::ai::strategy::evaluate_strategies(nations);

        // Phase 5.5 ── Diplomacy
        crate::simulation::diplomacy::tick_diplomacy(core_cells, nations, width, height, cb.clone());

        // Phase 6  ── Expansion
        crate::simulation::warfare::tick_expansion(core_cells, nations, width, height, cb.clone());
        
        // Phase 6.5 ── Recruitment
        crate::simulation::army::tick_recruitment(core_cells, nations, armies, width, height);

        // Phase 6.6 ── Army Movement
        crate::simulation::army::tick_army_movement(core_cells, nations, armies, width, height);
        
        // Phase 7  ── Warfare / Combat
        crate::simulation::army::tick_combat(core_cells, nations, armies, width, height, cb.clone());

        // Phase 8  ── Tech/Magic
        crate::simulation::tech_magic::tick_tech_magic_progression(core_cells, nations, cb.clone());

        // Phase 8.5 ── Stability
        crate::simulation::stability::tick_stability(core_cells, nations, cb.clone());
        
        // Phase 8.6 ── Cultural Diffusion
        crate::simulation::stability::tick_cultural_diffusion(core_cells, nations, width, height);

        // Phase 8.7 ── Religion
        crate::simulation::religion::tick_religion(core_cells, nations, width, height);

        // Phase 8.8 ── Natural Disasters
        crate::simulation::disasters::tick_disasters(core_cells, nations, armies, heroes, self.current_tick, width, height);

        // Phase 8.9 ── Heroes
        crate::simulation::heroes::tick_heroes(core_cells, nations, heroes, armies, *season, self.current_tick, width, height);

        // Phase 8.95 ── Population Migration
        crate::simulation::migration::tick_migration(core_cells, nations, width, height);

        // Phase 9  ── Cleanup / Spatial Partitioning
        crate::core::spatial::update_cell_sleeping(core_cells, width, height);
        
        self.current_tick += 1;
    }
}

