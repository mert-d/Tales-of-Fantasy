// simulation/seasons.rs
use crate::core::ecs::CellStore;
use crate::core::constants::*;

/// Advances the season based on tick count, applies drought timers in summer for arid cells,
/// and returns the new season. Emits a `season_changed` event if the season changed.
pub fn tick_seasons(
    cells: &mut CellStore,
    current_tick: u64,
    prev_season: u8,
) -> u8 {
    let new_season = ((current_tick / SEASON_TICKS) % 4) as u8;

    // Emit event if season changed
    if new_season != prev_season {
        let season_name = match new_season {
            SEASON_SPRING => "Spring",
            SEASON_SUMMER => "Summer",
            SEASON_AUTUMN => "Autumn",
            SEASON_WINTER => "Winter",
            _ => "Unknown",
        };
        crate::api::events::push_event(
            "season_changed",
            &serde_json::json!({
                "season": season_name,
                "season_id": new_season,
                "tick": current_tick
            }),
        );
    }

    // Summer: roll drought chance for arid cells (moisture < 0.3, temperature > 0.6)
    if new_season == SEASON_SUMMER {
        for i in 0..cells.count {
            if cells.moisture[i] < 0.3 && cells.temperature[i] > 0.6 && cells.drought_timer[i] == 0 {
                // Deterministic random roll
                let mut hash = i.wrapping_mul(0x5bd1e995).wrapping_add(current_tick as usize);
                hash ^= hash >> 15;
                let roll = (hash % 10000) as f32 * 0.0001;
                if roll < SUMMER_DROUGHT_CHANCE {
                    cells.drought_timer[i] = DROUGHT_DURATION;
                }
            }
        }
    }

    new_season
}

/// Returns seasonal growth modifier for a cell based on its temperature and the current season.
/// Called by demographics to adjust growth rate.
pub fn seasonal_growth_modifier(temperature: f32, season: u8) -> f32 {
    match season {
        SEASON_WINTER => {
            if temperature < 0.4 {
                WINTER_GROWTH_PENALTY
            } else {
                1.0
            }
        }
        SEASON_SUMMER => SUMMER_GROWTH_BONUS,
        _ => 1.0,
    }
}

/// Returns true if an army should suffer winter attrition at this cell.
pub fn is_winter_attrition_zone(temperature: f32, season: u8) -> bool {
    season == SEASON_WINTER && temperature < 0.3
}
