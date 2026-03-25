// simulation/demographics.rs
use crate::core::ecs::{CellStore, NationStore, RACE_TRAITS};
use crate::core::constants::*;

pub fn spawn_nation(nations: &mut NationStore, race_id: u8, mut name: String, capital_cell_id: usize) -> (usize, String) {
    // Find empty slot
    let mut nation_id = 0;
    while nation_id < MAX_NATIONS && nations.active[nation_id] {
        nation_id += 1;
    }
    
    if nation_id >= MAX_NATIONS { return (usize::MAX, name); } // No slots
    
    if name.is_empty() || name == "Unknown" {
        // Mix capital cell and nation id for a deterministic seed
        let seed = (capital_cell_id as u64) ^ (nation_id as u64).rotate_left(32);
        name = crate::world::names::generate_name(race_id, seed);
    }
    
    nations.active[nation_id] = true;
    nations.race_id[nation_id] = race_id;
    nations.name[nation_id] = name.clone();
    nations.capital_cell_id[nation_id] = capital_cell_id;
    
    // Layer 2: Cache Race Traits
    let traits = &RACE_TRAITS[race_id as usize];
    nations.mod_growth[nation_id] = traits.growth;
    nations.mod_combat[nation_id] = traits.combat;
    nations.mod_magic[nation_id] = traits.magic;
    
    // Phase 5: Initial Religion based on race affinity
    crate::simulation::religion::assign_initial_religion(nations, nation_id, capital_cell_id as u64);
    
    (nation_id, name)
}

pub fn tick_demographics(cells: &mut CellStore, nations: &mut NationStore, season: u8) {
    // 0. Reset Aggregates
    for i in 0..MAX_NATIONS {
        nations.total_population[i] = 0.0;
        nations.total_cells[i] = 0;
        nations.total_garrison[i] = 0.0;
    }

    let CellStore {
        count: _count,
        owner_id,
        base_fertility,
        building_mask,
        supply_eff,
        garrison,
        population,
        carrying_cap,
        growth_rate,
        famine_timer,
        bless_timer,
        plague_timer,
        drought_timer,
        temperature,
        ..
    } = cells;

    // Use Rayon to parallelize growth logic. We will fold the nation aggregates.
    use rayon::prelude::*;
    
    // We zip the mutable slices together
    let aggregates: [(f64, u32, f64); MAX_NATIONS] = rayon::iter::IntoParallelIterator::into_par_iter((
        population.as_mut_slice(),
        carrying_cap.as_mut_slice(),
        growth_rate.as_mut_slice(),
        famine_timer.as_mut_slice(),
        bless_timer.as_mut_slice(),
        plague_timer.as_mut_slice(),
        drought_timer.as_mut_slice(),
    )).enumerate().fold(
        || [(0.0, 0, 0.0); MAX_NATIONS],
        |mut acc, (i, (pop, cap, rate, fam, bless, plague, drought))| {
            let owner = owner_id[i];
            if owner == -1 {
                return acc; // Unowned cells do not grow population
            }
            
            let owner_idx = owner as usize;
            let p = *pop;
            
            let mut actual_starting_p = p;
            if p < 1.0 {
                actual_starting_p += 0.5;
                *pop = actual_starting_p;
                if actual_starting_p < 1.0 {
                    return acc;
                }
            }
            
            let p = actual_starting_p;
            
            let base_k = 100.0 + (base_fertility[i] * 900.0);
            let farm_bonus = if (building_mask[i] & BLD_FARM) != 0 { 2.0 } else { 1.0 };
            let mut k = base_k * farm_bonus as f32;

            let base_r = 0.002;
            let race_mod = nations.mod_growth[owner_idx];
            let mut r = base_r * race_mod;

            if *fam > 0 {
                k = 0.0;
                *fam -= 1;
            }
            if *bless > 0 {
                r *= 2.0;
                *bless -= 1;
            }

            // Drought: severely reduces carrying capacity
            if *drought > 0 {
                k *= 0.3;
                *drought -= 1;
            }

            // Seasonal growth modifier
            let season_mod = crate::simulation::seasons::seasonal_growth_modifier(temperature[i], season);
            r *= season_mod;

            *cap = k;
            *rate = r;

            let k_f64 = k as f64;
            let p_new = if k_f64 > 0.0 {
                p + (r as f64 * p * (1.0 - p / k_f64))
            } else {
                p
            };
            
            let supply = supply_eff[i] as f64;
            let mut actual_p = p_new;
            if k_f64 == 0.0 {
                actual_p -= actual_p * 0.1;
            } else if supply < 0.5 && actual_p > k_f64 * 0.5 {
                let death_rate = (0.5 - supply) * 0.1; 
                actual_p -= actual_p * death_rate;
            }

            if *plague > 0 {
                actual_p *= 0.85;
                *plague -= 1;
            }

            let capped = if k_f64 > 0.0 { actual_p.min(k_f64 * 2.0) } else { actual_p };
            *pop = capped.max(0.0);
            
            // Aggregate
            acc[owner_idx].0 += *pop;
            acc[owner_idx].1 += 1;
            acc[owner_idx].2 += garrison[i] as f64;
            
            acc
        }
    ).reduce(
        || [(0.0, 0, 0.0); MAX_NATIONS],
        |mut a, b| {
            for i in 0..MAX_NATIONS {
                a[i].0 += b[i].0;
                a[i].1 += b[i].1;
                a[i].2 += b[i].2;
            }
            a
        }
    );

    // Apply aggregates
    for i in 0..MAX_NATIONS {
        nations.total_population[i] = aggregates[i].0;
        nations.total_cells[i] = aggregates[i].1;
        nations.total_garrison[i] = aggregates[i].2;
    }
}

