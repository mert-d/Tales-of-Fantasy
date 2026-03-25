// simulation/disasters.rs
use crate::core::ecs::{CellStore, NationStore};
use crate::core::constants::*;
use crate::simulation::army::ArmyStore;
use crate::simulation::heroes::HeroStore;

pub fn tick_disasters(
    cells: &mut CellStore,
    nations: &mut NationStore,
    armies: &mut ArmyStore,
    heroes: &mut HeroStore,
    current_tick: u64,
    width: i32,
    height: i32,
) {
    // ── Plague Spreading (every tick) ──
    tick_plague_spread(cells, current_tick, width, height);

    // ── Major disasters only every N ticks ──
    if current_tick % DISASTER_CHECK_INTERVAL != 0 {
        return;
    }

    tick_earthquakes(cells, nations, armies, heroes, current_tick);
    tick_eruptions(cells, nations, armies, heroes, current_tick);
}

fn tick_plague_spread(cells: &mut CellStore, current_tick: u64, width: i32, height: i32) {
    // Collect cells with active plague
    let mut plague_sources = Vec::new();
    for i in 0..cells.count {
        if cells.plague_timer[i] > 0 {
            plague_sources.push(i);
        }
    }

    for src in plague_sources {
        let q = cells.hex_q[src];
        let r = cells.hex_r[src];

        for &(dq, dr) in &crate::world::hex::HEX_NEIGHBORS {
            let nq = q + dq;
            let nr = r + dr;
            let (ncol, nrow) = crate::world::hex::axial_to_offset(nq, nr);
            if ncol < 0 || ncol >= width || nrow < 0 || nrow >= height { continue; }

            let n_id = (nrow * width + ncol) as usize;
            if cells.plague_timer[n_id] > 0 { continue; } // Already plagued
            if cells.population[n_id] < 10.0 { continue; } // Too sparse to spread

            let mut chance = PLAGUE_SPREAD_CHANCE;

            // Roads and harbors accelerate plague
            if (cells.building_mask[n_id] & BLD_ROAD) != 0 || (cells.building_mask[n_id] & BLD_HARBOR) != 0 {
                chance *= 2.0;
            }

            // Deterministic roll
            let mut hash = n_id.wrapping_mul(0x5bd1e995).wrapping_add(current_tick as usize).wrapping_add(src);
            hash ^= hash >> 15;
            let roll = (hash % 10000) as f32 * 0.0001;

            if roll < chance {
                cells.plague_timer[n_id] = 5; // Shorter than god-tool plague (10)
            }
        }
    }
}

fn tick_earthquakes(
    cells: &mut CellStore,
    _nations: &mut NationStore,
    _armies: &mut ArmyStore,
    _heroes: &mut HeroStore,
    current_tick: u64,
) {
    // Only trigger on land cells; collect epicenters first to avoid borrow issues
    let mut epicenters = Vec::new();

    for i in 0..cells.count {
        let biome = cells.biome[i];
        // Skip water
        if biome == BIOME_OCEAN || biome == BIOME_LAKE { continue; }
        // Higher chance for mountain/volcanic regions
        let mut chance = EARTHQUAKE_CHANCE;
        if biome == BIOME_MOUNTAIN || biome == BIOME_VOLCANIC {
            chance *= 3.0;
        }

        let mut hash = i.wrapping_mul(0x5bd1e995).wrapping_add(current_tick as usize);
        hash ^= hash >> 15;
        let roll = (hash % 100000) as f32 * 0.00001;

        if roll < chance {
            epicenters.push(i);
        }
    }

    for epicenter in epicenters {
        apply_earthquake(cells, epicenter, EARTHQUAKE_RADIUS, current_tick);
    }
}

pub fn apply_earthquake(cells: &mut CellStore, epicenter: usize, radius: i32, current_tick: u64) {
    let affected = crate::world::hex::cells_in_radius(cells, epicenter, radius);
    let mut buildings_destroyed = 0u32;

    for idx in &affected {
        let i = *idx;
        cells.earthquake_dmg[i] = 1;

        // Destroy buildings probabilistically
        let mask = cells.building_mask[i];
        if mask != 0 {
            let mut new_mask = mask;
            for bit in 0..12 {
                let flag = 1u32 << bit;
                if (mask & flag) != 0 {
                    let mut hash = i.wrapping_mul(0x5bd1e995).wrapping_add(bit).wrapping_add(current_tick as usize);
                    hash ^= hash >> 15;
                    let roll = (hash % 10000) as f32 * 0.0001;
                    if roll < EARTHQUAKE_BUILDING_DESTROY_CHANCE {
                        new_mask &= !flag;
                        buildings_destroyed += 1;
                    }
                }
            }
            cells.building_mask[i] = new_mask;

            // If fortress was destroyed, reduce garrison
            if (mask & BLD_FORTRESS) != 0 && (new_mask & BLD_FORTRESS) == 0 {
                cells.garrison[i] *= 0.5;
            }
        }

        // Population loss (5-10%)
        let mut hash = i.wrapping_mul(0x5bd1e995).wrapping_add(current_tick as usize + 999);
        hash ^= hash >> 15;
        let loss_pct = 0.05 + (hash % 50) as f64 * 0.001; // 5% to 10%
        cells.population[i] *= 1.0 - loss_pct;
    }

    crate::api::events::push_event(
        "earthquake",
        &serde_json::json!({
            "epicenter": epicenter,
            "radius": radius,
            "buildings_destroyed": buildings_destroyed
        }),
    );
}

fn tick_eruptions(
    cells: &mut CellStore,
    _nations: &mut NationStore,
    armies: &mut ArmyStore,
    heroes: &mut HeroStore,
    current_tick: u64,
) {
    let mut eruption_cells = Vec::new();

    for i in 0..cells.count {
        if cells.biome[i] != BIOME_VOLCANIC { continue; }

        let mut hash = i.wrapping_mul(0x5bd1e995).wrapping_add(current_tick as usize + 7777);
        hash ^= hash >> 15;
        let roll = (hash % 10000) as f32 * 0.0001;

        if roll < ERUPTION_CHANCE {
            eruption_cells.push(i);
        }
    }

    for epicenter in eruption_cells {
        apply_eruption(cells, armies, heroes, epicenter, ERUPTION_RADIUS);
    }
}

pub fn apply_eruption(
    cells: &mut CellStore,
    armies: &mut ArmyStore,
    heroes: &mut HeroStore,
    epicenter: usize,
    radius: i32,
) {
    let affected = crate::world::hex::cells_in_radius(cells, epicenter, radius);

    for idx in &affected {
        let i = *idx;
        cells.biome[i] = BIOME_VOLCANIC;
        cells.population[i] = 0.0;
        cells.building_mask[i] = 0;
        cells.garrison[i] = 0.0;
        cells.owner_id[i] = -1;
        cells.earthquake_dmg[i] = 1;
    }

    // Destroy armies in eruption zone
    for a in 0..MAX_ARMIES {
        if !armies.active[a] { continue; }
        if affected.contains(&armies.cell_id[a]) {
            armies.active[a] = false;
        }
    }

    // Kill heroes in eruption zone
    for h in 0..MAX_HEROES {
        if !heroes.active[h] { continue; }
        if affected.contains(&heroes.cell_id[h]) {
            let owner = heroes.owner_id[h];
            let name = heroes.name[h].clone();
            heroes.active[h] = false;
            if owner >= 0 && (owner as usize) < MAX_NATIONS {
                // Note: Don't apply instability here to avoid needing cells+nations borrow
                // The death event already signals the frontend
            }
            crate::api::events::push_event(
                "hero_died",
                &serde_json::json!({
                    "nation_id": owner,
                    "hero_name": name,
                    "cause": "eruption",
                    "cell_id": heroes.cell_id[h]
                }),
            );
        }
    }

    crate::api::events::push_event(
        "eruption",
        &serde_json::json!({
            "epicenter": epicenter,
            "radius": radius
        }),
    );
}
