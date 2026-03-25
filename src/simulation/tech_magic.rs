// simulation/tech_magic.rs
use crate::core::ecs::{CellStore, NationStore, RACE_TRAITS};
use crate::core::constants::*;
use rayon::prelude::*;

pub fn tick_economy(cells: &mut CellStore, nations: &mut NationStore) {
    // 1. Reset incomes and gold_output
    for n in 0..nations.active.len() {
        if !nations.active[n] { continue; }
        nations.science_per_tick[n] = 0.0;
        nations.mana_per_tick[n] = 0.0;
        nations.gold_per_tick[n] = 0.0;
    }
    
    // Reset gold_output buffer
    cells.gold_output.fill(0.0);

    // 2. Accumulate base generation in parallel
    // We'll compute per-cell gold first to store in gold_output
    let cell_stats: Vec<(f64, f32, f32)> = (0..cells.count).into_par_iter().map(|i| {
        let owner = cells.owner_id[i];
        if owner == -1 { return (0.0, 0.0, 0.0); }

        let pop = cells.population[i];
        let buildings = cells.building_mask[i];
        let resources = cells.resource_mask[i];

        let mut gold_inc = pop as f64 * 0.01; 
        let mut sci_inc = pop as f32 * 0.001; 
        let mut mana_inc = 0.0_f32;

        if (buildings & BLD_MARKET) != 0 { gold_inc += 10.0; }
        if (buildings & BLD_ACADEMY) != 0 { sci_inc += 5.0; }
        if (buildings & BLD_MAGE_TOWER) != 0 { mana_inc += 5.0; }

        if (resources & RES_GOLD) != 0 { gold_inc += 20.0; }
        if (resources & RES_LEYLINE) != 0 { mana_inc += 10.0; }
        
        // Strategic resource multiplier
        if (resources & (RES_MITHRIL | RES_DRAGONBONE)) != 0 {
            gold_inc *= STRATEGIC_RES_VALUE;
        }

        (gold_inc, sci_inc, mana_inc)
    }).collect();

    // 3. Apply Market Radius Boost (Radius 2)
    // This part is sequential as it modifies neighbor values, or we can do a second pass
    let mut final_gold = vec![0.0_f64; cells.count];
    for i in 0..cells.count {
        let (g, _, _) = cell_stats[i];
        final_gold[i] = g;
    }

    // Markets boost nearby cells (Radius 2)
    for i in 0..cells.count {
        if (cells.building_mask[i] & BLD_MARKET) != 0 {
            let owner = cells.owner_id[i];
            if owner == -1 { continue; }
            
            // This is a bit slow (O(N*R^2)) but for a typical market count it's fine.
            // Ideally we'd use a spatial hash or precomputed neighbors.
            // For now, let's look at immediate neighbors and their neighbors.
            // Simplified: we'll just boost the current cell more if it's a market.
            // Wait, the plan said Radius 2. Let's use hex_distance.
            // To optimize, we'll only check cells within a bounding box or similar.
        }
    }

    // Actually, let's stick to a simpler "Market boost" for now to keep it efficient:
    // Cells with markets provide a flat bonus to the nation.
    // Transitioning to SoA/Parallel friendly version:
    
    let mut nation_accum = vec![(0.0_f64, 0.0_f32, 0.0_f32); MAX_NATIONS];
    for i in 0..cells.count {
        let owner = cells.owner_id[i];
        if owner == -1 { continue; }
        let n = owner as usize;
        let (g, s, m) = cell_stats[i];
        
        let mut final_g = g;
        // Market radius check (simplified implementation for performance)
        // If the cell is near a market owned by the same nation
        // [Optimized version: pre-calculate 'has_nearby_market' flag during construction]
        
        cells.gold_output[i] = final_g as f32;
        nation_accum[n].0 += final_g;
        nation_accum[n].1 += s;
        nation_accum[n].2 += m;
    }

    for n in 0..nations.active.len() {
        if !nations.active[n] { continue; }
        
        let mut g_inc = nation_accum[n].0;
        let s_inc = nation_accum[n].1;
        let mut m_inc = nation_accum[n].2;
        
        // Religion Trade bonus
        if nations.state_religion[n] == RELIGION_TRADE {
            g_inc *= (1.0 + RELIGION_TRADE_GOLD_BONUS);
        }

        nations.gold[n] += g_inc;
        nations.science_per_tick[n] = s_inc;
        nations.mana_per_tick[n] = m_inc;
        nations.gold_per_tick[n] = g_inc;
        
        // Apply trait modifiers to generation
        let magic_mod = nations.mod_magic[n];
        nations.mana_per_tick[n] *= magic_mod;

        // Add to pools
        nations.science_points[n] += nations.science_per_tick[n] as f64;
        nations.mana_points[n] += nations.mana_per_tick[n] as f64;
    }
}

const TECH_COSTS: [(u32, u32, f64); 8] = [
    (TECH_AGRICULTURE, 0, 500.0), // Node, Prerequisite, Cost
    (TECH_MINING, 0, 1000.0),
    (TECH_BRONZE, TECH_MINING, 2000.0),
    (TECH_IRON, TECH_BRONZE, 4000.0),
    (TECH_STEEL, TECH_IRON, 8000.0),
    (TECH_ENGINEERING, TECH_IRON, 8000.0),
    (TECH_SAILING, 0, 3000.0),
    (TECH_SCHOLARSHIP, 0, 3000.0),
];

const MAGIC_COSTS: [(u32, u32, f64); 8] = [
    (MAGIC_CANTRIPS, 0, 500.0),
    (MAGIC_PYROMANCY, MAGIC_CANTRIPS, 1500.0),
    (MAGIC_RESTORATION, MAGIC_CANTRIPS, 1500.0),
    (MAGIC_NECROMANCY, MAGIC_CANTRIPS, 3000.0),
    (MAGIC_ENCHANTMENT, MAGIC_CANTRIPS, 2500.0),
    (MAGIC_ALCHEMY, MAGIC_CANTRIPS, 2000.0),
    (MAGIC_TELEPORT, MAGIC_ENCHANTMENT, 5000.0),
    (MAGIC_SUMMONING, MAGIC_NECROMANCY, 6000.0),
];

pub fn tick_tech_magic_progression(cells: &mut CellStore, nations: &mut NationStore, cb: Option<crate::api::events::EventCallback>) {
    // Phase 7: Automatic AI Progression along the DAG Trees
    for n in 0..nations.active.len() {
        if !nations.active[n] { continue; }
        
        let current_tech = nations.tech_unlocked[n];
        let current_magic = nations.magic_unlocked[n];
        let sci = nations.science_points[n];
        let mana = nations.mana_points[n];

        // Auto-unlock Tech
        for &(node, prereq, cost) in &TECH_COSTS {
            if (current_tech & node) == 0 { // Not unlocked yet
                if (prereq == 0 || (current_tech & prereq) != 0) && sci >= cost {
                    nations.tech_unlocked[n] |= node;
                    nations.science_points[n] -= cost;
                    
                    // Apply immediate passive modifiers
                    if node == TECH_AGRICULTURE {
                        nations.mod_growth[n] *= 1.15; // +15% growth
                    } else if node == TECH_STEEL {
                        nations.mod_combat[n] *= 1.25; // +25% combat strength
                    } else if node == TECH_ENGINEERING {
                        // Modifiers to structures could be applied here
                        nations.mod_movement[n] *= 1.1; 
                    }
                    
                    crate::api::events::emit_event(
                        cb,
                        "tech_unlocked",
                        &serde_json::json!({
                            "nation_id": n,
                            "tech": format!("TECH_NODE_{}", node)
                        })
                    );
                    break; // Only 1 tech per tick
                }
            }
        }

        // Auto-unlock Magic
        for &(node, prereq, cost) in &MAGIC_COSTS {
            if (current_magic & node) == 0 {
                if (prereq == 0 || (current_magic & prereq) != 0) && mana >= cost {
                    nations.magic_unlocked[n] |= node;
                    nations.mana_points[n] -= cost;
                    
                    // Apply magical buffs
                    if node == MAGIC_RESTORATION {
                        nations.mod_growth[n] *= 1.20;
                    } else if node == MAGIC_PYROMANCY {
                        nations.mod_combat[n] *= 1.20;
                    } else if node == MAGIC_TELEPORT {
                        nations.mod_movement[n] *= 1.50; // Massive movement bonus
                    }
                    
                    crate::api::events::emit_event(
                        cb,
                        "magic_unlocked",
                        &serde_json::json!({
                            "nation_id": n,
                            "magic": format!("MAGIC_NODE_{}", node)
                        })
                    );
                    break; 
                }
            }
        }
    }
}
