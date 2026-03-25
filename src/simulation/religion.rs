// simulation/religion.rs
use crate::core::ecs::{CellStore, NationStore};
use crate::core::constants::*;
use rayon::prelude::*;

pub fn assign_initial_religion(nations: &mut NationStore, nation_id: usize, seed: u64) {
    let race = nations.race_id[nation_id];
    
    // Simple LCG for deterministic randomness based on nation seed
    let mut rng = seed.wrapping_mul(0x5bd1e995);
    rng ^= rng >> 15;
    let roll = (rng % 100) as u8;

    let religion = match race {
        RACE_HUMAN => if roll < 60 { RELIGION_SOLAR } else { RELIGION_TRADE },
        RACE_ELF => if roll < 60 { RELIGION_NATURE } else { RELIGION_ARCANE },
        RACE_DWARF => if roll < 70 { RELIGION_FORGE } else { RELIGION_WAR },
        RACE_ORC => if roll < 70 { RELIGION_WAR } else { RELIGION_DEATH },
        RACE_UNDEAD => if roll < 80 { RELIGION_DEATH } else { RELIGION_ARCANE },
        _ => RELIGION_NONE,
    };

    nations.state_religion[nation_id] = religion;
}

pub fn tick_religion(cells: &mut CellStore, nations: &mut NationStore, width: i32, height: i32) {
    // 1. Temple Spreading
    // BFS from each temple. Radius 3.
    let temple_cells: Vec<(usize, u8, i16)> = (0..cells.count)
        .into_par_iter()
        .filter(|&i| (cells.building_mask[i] & BLD_TEMPLE) != 0 && cells.owner_id[i] != -1)
        .map(|i| {
            let owner = cells.owner_id[i];
            let religion = nations.state_religion[owner as usize];
            (i, religion, owner)
        })
        .collect();

    for (center_idx, religion, owner) in temple_cells {
        if religion == RELIGION_NONE { continue; }
        
        // Spread to radius 3
        let affected = crate::world::hex::cells_in_radius(cells, center_idx, RELIGION_TEMPLE_RADIUS);
        for idx in affected {
            // Only spread to cells owned by the same nation or neutral? 
            // In the plan: "cells owned by the same nation"
            if cells.owner_id[idx] == owner && cells.religion_id[idx] != religion {
                // Spread chance
                let dynamic_seed = (cells.population[idx] as usize).wrapping_add(idx);
                let mut hash = idx.wrapping_mul(0x5bd1e995).wrapping_add(dynamic_seed);
                hash ^= hash >> 15;
                let roll = (hash % 1000) as f32 * 0.001;

                if roll < RELIGION_SPREAD_CHANCE {
                    cells.religion_id[idx] = religion;
                    
                    crate::api::events::push_event(
                        "religion_spread",
                        &serde_json::json!({
                            "cell_id": idx,
                            "religion_id": religion,
                            "nation_id": owner
                        })
                    );
                }
            }
        }
    }

    // 2. Compute Religious Unity & Apply Buffs
    for n in 0..MAX_NATIONS {
        if !nations.active[n] { continue; }
        
        let state_rel = nations.state_religion[n];
        if state_rel == RELIGION_NONE {
            nations.religious_unity[n] = 0.0;
            continue;
        }

        let mut matching_cells = 0;
        let mut total_cells = 0;
        
        for i in 0..cells.count {
            if cells.owner_id[i] == n as i16 {
                total_cells += 1;
                if cells.religion_id[i] == state_rel {
                    matching_cells += 1;
                } else {
                    // Religious conflict increases revolt risk slightly
                    cells.revolt_risk[i] += RELIGION_CONFLICT_REVOLT_PENALTY;
                }
            }
        }

        let unity = if total_cells > 0 { matching_cells as f32 / total_cells as f32 } else { 0.0 };
        nations.religious_unity[n] = unity;

        // Apply dynamic buffs to nation multipliers
        // We'll reset them first to race base or just add on top if others modify it. 
        // Actually scheduler might need to recalculate these.
        // For now, let's just adjust the cached nation multipliers.
        
        let multiplier = if unity >= RELIGION_UNITY_THRESHOLD { 1.2 } else { unity * 1.0 };
        
        match state_rel {
            RELIGION_SOLAR => nations.mod_growth[n] *= 1.0 + (0.15 * multiplier),
            RELIGION_WAR => nations.mod_combat[n] *= 1.0 + (0.15 * multiplier),
            RELIGION_ARCANE => nations.mod_magic[n] *= 1.0 + (0.20 * multiplier),
            _ => {}
        }
        
        // Stability bonus
        if unity >= RELIGION_UNITY_THRESHOLD {
            nations.avg_stability[n] += RELIGION_UNITY_STABILITY_BONUS;
        }
    }
}
