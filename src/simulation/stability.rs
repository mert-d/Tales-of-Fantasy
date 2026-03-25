// simulation/stability.rs
use crate::core::ecs::{CellStore, NationStore};
use rayon::prelude::*;

pub fn tick_stability(cells: &mut CellStore, nations: &mut NationStore, _cb: Option<crate::api::events::EventCallback>) {
    let CellStore {
        count,
        owner_id,
        dist_to_capital,
        supply_eff,
        culture_id,
        revolt_risk,
        flags,
        ..
    } = cells;

    // Use Rayon for parallel revolt risk calculation and highest score reduction
    let (highest_score, best_rebellion_cell) = revolt_risk.par_iter_mut().enumerate().map(|(i, risk_ptr)| {
        let owner = owner_id[i];
        if owner == -1 { 
            *risk_ptr = 0.0;
            return (0.0_f32, usize::MAX);
        }

        let dist = if dist_to_capital[i] == u16::MAX {
            200.0
        } else {
            dist_to_capital[i] as f32
        };
        let supply = supply_eff[i];

        let mut target_risk = (dist * 0.003) + (1.0 - supply) * 0.2;

        if culture_id[i] != owner {
            target_risk += 0.2;
        } else {
            target_risk -= 0.1; 
        }

        let new_risk = *risk_ptr + (target_risk - *risk_ptr) * 0.05;
        *risk_ptr = new_risk.clamp(0.0, 1.0);

        if *risk_ptr >= 0.95 {
            let dynamic_seed = (nations.total_population[owner as usize] as usize).wrapping_add(*count);
            let mut hash = i.wrapping_mul(0x5bd1e995).wrapping_add(dynamic_seed);
            hash ^= hash >> 15;
            let jitter = (hash % 1000) as f32 * 0.0001; 
            
            let score = *risk_ptr + jitter;
            (score, i)
        } else {
            (0.0_f32, usize::MAX)
        }
    }).reduce(
        || (0.0_f32, usize::MAX),
        |a, b| if a.0 > b.0 { a } else { b }
    );

    let rebellion_cell = best_rebellion_cell;
    if rebellion_cell != usize::MAX {
        let owner = cells.owner_id[rebellion_cell];
        let culture = cells.culture_id[rebellion_cell];
        
        let (rebel_id, final_name) = crate::simulation::demographics::spawn_nation(
            nations, 
            nations.race_id[owner as usize], 
            String::new(), 
            rebellion_cell
        );

        if rebel_id != usize::MAX {
            for i in 0..cells.count {
                if cells.owner_id[i] == owner && cells.culture_id[i] == culture && cells.revolt_risk[i] >= 0.8 {
                    cells.owner_id[i] = rebel_id as i16;
                    cells.revolt_risk[i] = 0.0;
                    cells.flags[i] &= !crate::core::constants::FLAG_SLEEPING;
                    cells.flags[i] |= crate::core::constants::FLAG_ACTIVE;
                }
            }

            nations.relations[rebel_id * crate::core::constants::MAX_NATIONS + owner as usize] = crate::core::constants::DIPLO_WAR;
            nations.relations[owner as usize * crate::core::constants::MAX_NATIONS + rebel_id] = crate::core::constants::DIPLO_WAR;
            
            nations.ai_strategy[rebel_id] = crate::core::constants::AI_CONQUER;

            crate::api::events::push_event(
                "nation_spawned",
                &serde_json::json!({
                    "nation_id": rebel_id,
                    "race_id": nations.race_id[rebel_id],
                    "name": final_name,
                    "capital_cell": rebellion_cell
                })
            );

            crate::api::events::push_event(
                "rebellion",
                &serde_json::json!({
                    "nation_id": rebel_id,
                    "parent_nation": owner,
                    "epicenter": rebellion_cell
                })
            );
        }
    }
}

pub fn tick_cultural_diffusion(cells: &mut CellStore, nations: &NationStore, width: i32, height: i32) {
    let CellStore {
        count,
        owner_id,
        culture_id,
        culture_timer,
        population,
        hex_q,
        hex_r,
        ..
    } = cells;

    // We process assimilation and spreading
    // Parallelizing this with Rayon
    (0..*count).into_par_iter().for_each(|i| {
        let owner = owner_id[i];
        if owner == -1 { return; }

        let current_culture = culture_id[i];
        
        // 1. Handle Assimilation Countdown
        if current_culture != owner {
            let timer = unsafe { 
                // SAFETY: We have &mut CellStore, but Rayon gives us i. We need to be careful with aliasing.
                // However, each index i is unique here.
                let timer_ptr = culture_timer.as_ptr() as *mut u16;
                &mut *timer_ptr.add(i)
            };

            if *timer > 0 {
                // Decay timer. Faster if same race.
                let owner_race = nations.race_id[owner as usize];
                // If original culture was an existing nation, we'd check its race. 
                // Since cultures are just IDs (nation IDs), we check if that nation is active.
                let mut speed = 1;
                if current_culture >= 0 && (current_culture as usize) < nations.active.len() {
                    let culture_race = nations.race_id[current_culture as usize];
                    if owner_race == culture_race {
                        speed = 2;
                    }
                }
                
                if *timer <= speed {
                    *timer = 0;
                    // Assimilate!
                    unsafe {
                        let cid_ptr = culture_id.as_ptr() as *mut i16;
                        *cid_ptr.add(i) = owner;
                    }
                    crate::api::events::push_event(
                        "culture_assimilated",
                        &serde_json::json!({
                            "cell_id": i,
                            "nation_id": owner
                        })
                    );
                } else {
                    *timer -= speed;
                }
            } else {
                // Timer is 0 but culture doesn't match? This means it was just conquered.
                // Initialize timer.
                *timer = crate::core::constants::CULTURE_ASSIMILATION_TICKS;
            }
        }

        // 2. Cultural Spreading
        // If this cell has the owner's culture, it helps spread it to neighbors
        if current_culture == owner {
            let q = hex_q[i];
            let r = hex_r[i];
            let pop = population[i];

            for (dq, dr) in crate::world::hex::HEX_NEIGHBORS {
                let (ncol, nrow) = crate::world::hex::axial_to_offset(q + dq, r + dr);
                if ncol < 0 || ncol >= width || nrow < 0 || nrow >= height { continue; }
                
                let n_idx = (nrow * width + ncol) as usize;
                
                // Neighbor must have same owner but different culture
                if owner_id[n_idx] == owner && culture_id[n_idx] != owner {
                    // Spread chance
                    let mut chance = crate::core::constants::CULTURE_SPREAD_CHANCE;
                    
                    // Bonus if high population
                    if pop > 500.0 { chance *= 1.5; }
                    
                    // Standard LCG-ish jitter for spread
                    let dynamic_seed = (pop as usize).wrapping_add(i);
                    let mut hash = n_idx.wrapping_mul(0x5bd1e995).wrapping_add(dynamic_seed);
                    hash ^= hash >> 15;
                    let rand_val = (hash % 1000) as f32 * 0.001;

                    if rand_val < chance {
                        unsafe {
                            let timer_ptr = culture_timer.as_ptr() as *mut u16;
                            let n_timer = &mut *timer_ptr.add(n_idx);
                            if *n_timer > 5 {
                                *n_timer -= 5; // Direct push to assimilation
                            } else {
                                *n_timer = 1; // Almost there
                            }
                        }
                    }
                }
            }
        }
    });
}
