// simulation/construction.rs
use crate::core::ecs::{CellStore, NationStore};
use crate::core::constants::*;
use rayon::prelude::*;

pub fn tick_construction(cells: &mut CellStore, nations: &mut NationStore, _cb: Option<crate::api::events::EventCallback>) {
    let active_nations: Vec<usize> = (0..nations.active.len())
        .filter(|&id| nations.active[id])
        .collect();

    // Compute constructions in parallel
    let constructions: Vec<(usize, usize, u32, f64)> = active_nations.into_par_iter().filter_map(|n| {
        let strategy = nations.ai_strategy[n];
        let gold = nations.gold[n];
        
        if gold < 50.0 { return None; }
        
        let target_building = match strategy {
            AI_EXPAND => BLD_FARM | BLD_ROAD | BLD_HARBOR,
            AI_FORTIFY => BLD_FORTRESS | BLD_WALL,
            AI_RESEARCH => BLD_ACADEMY | BLD_MAGE_TOWER,
            AI_CONQUER => BLD_BARRACKS | BLD_MINE | BLD_MARKET,
            AI_SURVIVE => BLD_FARM | BLD_WALL,
            _ => 0,
        };
        
        if target_building == 0 { return None; }
        
        let mut best_cell = usize::MAX;
        let mut best_score = 0.0;
        let mut chosen_bld = 0;
        let mut chosen_cost = f64::MAX;
        
        for i in 0..cells.count {
            if cells.owner_id[i] != n as i16 { continue; }
            
            let mask = cells.building_mask[i];
            let res = cells.resource_mask[i];
            
            let dynamic_seed = (nations.gold[n] as usize).wrapping_add(cells.count);
            let mut hash = i.wrapping_mul(0x5bd1e995).wrapping_add(dynamic_seed);
            hash ^= hash >> 15;
            hash = hash.wrapping_mul(n.wrapping_add(1));
            let jitter_f = (hash % 10000) as f64 * 0.001; 
            
            if (target_building & BLD_FARM) != 0 && (mask & BLD_FARM) == 0 && gold >= 50.0 {
                let score = (cells.base_fertility[i] as f64) * 10.0 + jitter_f;
                if score > best_score { best_score = score as f64; best_cell = i; chosen_bld = BLD_FARM; chosen_cost = 50.0; }
            }
            
            if (target_building & BLD_FORTRESS) != 0 && (mask & BLD_FORTRESS) == 0 && gold >= 200.0 {
                let mut score = if (cells.flags[i] & FLAG_BORDER) != 0 { 20.0 } else { 5.0 };
                score += jitter_f;
                if score > best_score { best_score = score as f64; best_cell = i; chosen_bld = BLD_FORTRESS; chosen_cost = 200.0; }
            }
            
            if (target_building & BLD_MINE) != 0 && (mask & BLD_MINE) == 0 && gold >= 100.0 {
                if (res & (RES_IRON | RES_GOLD | RES_GEMS | RES_STONE | RES_MITHRIL)) != 0 {
                    let score = 15.0 + jitter_f;
                    if score > best_score { best_score = score as f64; best_cell = i; chosen_bld = BLD_MINE; chosen_cost = 100.0; }
                }
            }

            if (target_building & BLD_ACADEMY) != 0 && (mask & BLD_ACADEMY) == 0 && gold >= 300.0 {
                let mut score = if i == nations.capital_cell_id[n] { 25.0 } else { 10.0 };
                score += jitter_f;
                if score > best_score { best_score = score as f64; best_cell = i; chosen_bld = BLD_ACADEMY; chosen_cost = 300.0; }
            }

            if (target_building & BLD_MARKET) != 0 && (mask & BLD_MARKET) == 0 && gold >= 200.0 {
                let pop_score = cells.population[i] as f64 * 0.02;
                let res_score = (cells.resource_mask[i].count_ones() as f64) * 5.0;
                let score = 12.0 + pop_score + res_score + jitter_f;
                if score > best_score { best_score = score; best_cell = i; chosen_bld = BLD_MARKET; chosen_cost = 200.0; }
            }

            if (target_building & BLD_HARBOR) != 0 && (mask & BLD_HARBOR) == 0 && gold >= 250.0 {
                // Check if coastal (adjacent to water)
                let is_coastal = (0..6).any(|dir| {
                    let q = cells.hex_q[i];
                    let r = cells.hex_r[i];
                    let (dq, dr) = crate::world::hex::HEX_NEIGHBORS[dir];
                    let (ncol, nrow) = crate::world::hex::axial_to_offset(q + dq, r + dr);
                    // Use a simplified check for water biomes
                    if ncol >= 0 && ncol < 256 && nrow >= 0 && nrow < 256 { // Assuming 256x256 for simple check
                         let n_idx = (nrow * 256 + ncol) as usize;
                         if n_idx < cells.count {
                             let b = cells.biome[n_idx];
                             return b == BIOME_OCEAN || b == BIOME_LAKE;
                         }
                    }
                    false
                });

                if is_coastal {
                    let score = 15.0 + jitter_f;
                    if score > best_score { best_score = score as f64; best_cell = i; chosen_bld = BLD_HARBOR; chosen_cost = 250.0; }
                }
            }

            // Temple logic: any strategy can build if gold >= 150 and nation has < 3 temples
            if (mask & BLD_TEMPLE) == 0 && gold >= 150.0 {
                // Count temples for this nation
                // Optimization: we should really have a temple_count in NationStore, but for now we iterate
                let mut temple_count = 0;
                for j in 0..cells.count {
                    if cells.owner_id[j] == n as i16 && (cells.building_mask[j] & BLD_TEMPLE) != 0 {
                        temple_count += 1;
                    }
                }

                if temple_count < 3 {
                    let pop_score = cells.population[i] as f64 * 0.01;
                    let dist_score = if i == nations.capital_cell_id[n] { 10.0 } else { 0.0 };
                    let score = 8.0 + pop_score + dist_score + jitter_f;
                    if score > best_score { 
                        best_score = score; 
                        best_cell = i; 
                        chosen_bld = BLD_TEMPLE; 
                        chosen_cost = 150.0; 
                    }
                }
            }
        }
        
        if best_cell != usize::MAX {
            // Push event to thread-local buffer
            crate::api::events::push_event(
                "building_constructed",
                &serde_json::json!({
                    "nation_id": n,
                    "cell_id": best_cell,
                    "building_mask": chosen_bld
                })
            );
            Some((n, best_cell, chosen_bld, chosen_cost))
        } else {
            None
        }
    }).collect();

    // Sequentially apply the results
    for (n, cell_id, bld_mask, cost) in constructions {
        cells.building_mask[cell_id] |= bld_mask;
        nations.gold[n] -= cost;
    }
}
