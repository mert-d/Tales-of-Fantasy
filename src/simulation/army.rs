// simulation/army.rs
use crate::core::ecs::{CellStore, NationStore};
use crate::core::constants::*;
use rayon::prelude::*;

pub struct ArmyStore {
    pub count: usize,
    pub active: Vec<bool>,
    pub owner_id: Vec<i16>,       
    pub cell_id: Vec<usize>,      
    pub target_cell: Vec<usize>,  
    pub size: Vec<f64>,           
    pub morale: Vec<f32>,         
    pub supply: Vec<f32>,         
    pub movement_points: Vec<f32>,
    pub origin_cell: Vec<usize>,  
}

impl ArmyStore {
    pub fn new() -> Self {
        let n = MAX_ARMIES;
        Self {
            count: 0,
            active: vec![false; n],
            owner_id: vec![-1; n],
            cell_id: vec![0; n],
            target_cell: vec![0; n],
            size: vec![0.0; n],
            morale: vec![0.0; n],
            supply: vec![0.0; n],
            movement_points: vec![0.0; n],
            origin_cell: vec![0; n],
        }
    }
}

pub fn tick_recruitment(
    cells: &mut CellStore,
    nations: &mut NationStore,
    armies: &mut ArmyStore,
    _width: i32,
    _height: i32,
) {
    for n in 0..nations.active.len() {
        if !nations.active[n] { continue; }
        
        let strategy = nations.ai_strategy[n];
        if strategy != AI_CONQUER && strategy != AI_EXPAND {
            continue;
        }

        let mut army_count = 0;
        for i in 0..MAX_ARMIES {
            if armies.active[i] && armies.owner_id[i] == n as i16 {
                army_count += 1;
            }
        }
        
        if army_count >= MAX_ARMIES_PER_NATION {
            continue;
        }

        let mut best_cell = usize::MAX;
        let mut best_pop = ARMY_RECRUIT_POP_THRESHOLD;

        for c in 0..cells.count {
            if cells.owner_id[c] == n as i16 && (cells.flags[c] & FLAG_BORDER) != 0 {
                let pop = cells.population[c];
                if pop > best_pop {
                    best_pop = pop;
                    best_cell = c;
                }
            }
        }

        if best_cell != usize::MAX && nations.gold[n] >= ARMY_RECRUIT_GOLD_COST {
            nations.gold[n] -= ARMY_RECRUIT_GOLD_COST;
            let recruit_count = cells.population[best_cell] * ARMY_RECRUIT_FRACTION;
            cells.population[best_cell] -= recruit_count;
            
            for a in 0..MAX_ARMIES {
                if !armies.active[a] {
                    armies.active[a] = true;
                    armies.owner_id[a] = n as i16;
                    armies.cell_id[a] = best_cell;
                    armies.target_cell[a] = best_cell;
                    armies.size[a] = recruit_count;
                    armies.morale[a] = 1.0;
                    armies.supply[a] = 1.0;
                    armies.movement_points[a] = 0.0;
                    armies.origin_cell[a] = best_cell;
                    armies.count += 1;
                    break;
                }
            }
        }
    }
}

pub fn tick_army_movement(
    cells: &mut CellStore,
    nations: &NationStore,
    armies: &mut ArmyStore,
    width: i32,
    height: i32,
) {
    // Phase 1: Parallel target finding and path stepping
    let ArmyStore {
        active,
        owner_id,
        cell_id,
        target_cell,
        movement_points,
        ..
    } = armies;

    rayon::iter::IntoParallelIterator::into_par_iter((
        active.as_mut_slice(),
        owner_id.as_mut_slice(),
        cell_id.as_mut_slice(),
        target_cell.as_mut_slice(),
        movement_points.as_mut_slice(),
    )).for_each(|(is_active, o_id, c_id, t_id, mp)| {
        if !*is_active { return; }
        
        let owner = *o_id as usize;
        let speed_mod = nations.mod_movement[owner];
        *mp += ARMY_BASE_MOVEMENT * speed_mod;

        if *t_id == *c_id {
            let mut best_target = usize::MAX;
            let mut min_dist = i32::MAX;
            let cq = cells.hex_q[*c_id];
            let cr = cells.hex_r[*c_id];
            
            for c in 0..cells.count {
                if cells.owner_id[c] != owner as i16 {
                    let mut valid = false;
                    let other_owner = cells.owner_id[c];
                    
                    if other_owner == -1 && nations.ai_strategy[owner] == AI_EXPAND {
                        valid = true;
                    } else if other_owner != -1 {
                        let rel = nations.relations[owner * MAX_NATIONS + other_owner as usize];
                        if rel == DIPLO_WAR {
                            valid = true;
                        }
                    }
                    
                    if valid {
                        let dist = crate::world::hex::hex_distance(cq, cr, cells.hex_q[c], cells.hex_r[c]);
                        if dist < min_dist {
                            min_dist = dist;
                            best_target = c;
                        }
                    }
                }
            }
            if best_target != usize::MAX {
                *t_id = best_target;
            }
        }

        while *mp > 0.0 && *t_id != *c_id {
            let tq = cells.hex_q[*t_id];
            let tr = cells.hex_r[*t_id];
            
            let cq = cells.hex_q[*c_id];
            let cr = cells.hex_r[*c_id];
            
            let mut best_next = usize::MAX;
            let mut min_dist_to_target = crate::world::hex::hex_distance(cq, cr, tq, tr);
            
            for &(dq, dr) in &crate::world::hex::HEX_NEIGHBORS {
                let nq = cq + dq;
                let nr = cr + dr;
                let (ncol, nrow) = crate::world::hex::axial_to_offset(nq, nr);
                
                if ncol >= 0 && ncol < width && nrow >= 0 && nrow < height {
                    let n_id = (nrow * width + ncol) as usize;
                    let dist = crate::world::hex::hex_distance(nq, nr, tq, tr);
                    let m_cost = cells.movement_cost[n_id];
                    if dist < min_dist_to_target && m_cost < 10.0 {
                        min_dist_to_target = dist;
                        best_next = n_id;
                    }
                }
            }

            if best_next != usize::MAX {
                let cost = cells.movement_cost[best_next];
                if *mp >= cost {
                    *mp -= cost;
                    *c_id = best_next;
                    
                    let current_owner = cells.owner_id[best_next];
                    if current_owner != -1 && current_owner != owner as i16 {
                        *mp = 0.0; 
                    }
                } else {
                    *mp = 0.0;
                    break;
                }
            } else {
                *t_id = *c_id;
                break;
            }
        }
    });

    // Phase 2: Sequential Supply and Morale Application
    for a in 0..MAX_ARMIES {
        if !armies.active[a] { continue; }
        
        let owner = armies.owner_id[a] as usize;
        let curr_cell = armies.cell_id[a];
        if cells.owner_id[curr_cell] == owner as i16 {
            armies.supply[a] = (armies.supply[a] + 0.1).min(1.0);
            armies.morale[a] = (armies.morale[a] + 0.05).min(1.0);
        } else {
            armies.supply[a] -= ARMY_SUPPLY_DECAY;
            if armies.supply[a] < 0.1 {
                armies.supply[a] = 0.0;
                armies.morale[a] -= 0.05;
            }
        }
    }
}

pub fn tick_combat(
    cells: &mut CellStore,
    nations: &mut NationStore,
    armies: &mut ArmyStore,
    _width: i32,
    _height: i32,
    _cb: Option<crate::api::events::EventCallback>,
) {
    for a in 0..MAX_ARMIES {
        if !armies.active[a] { continue; }
        
        let a_owner = armies.owner_id[a];
        let a_cell = armies.cell_id[a];
        
        let mut target_army = usize::MAX;
        
        for b in 0..MAX_ARMIES {
            if !armies.active[b] || a == b { continue; }
            let b_owner = armies.owner_id[b];
            
            if nations.relations[a_owner as usize * MAX_NATIONS + b_owner as usize] == DIPLO_WAR {
                let dist = crate::world::hex::hex_distance(
                    cells.hex_q[a_cell], cells.hex_r[a_cell],
                    cells.hex_q[armies.cell_id[b]], cells.hex_r[armies.cell_id[b]]
                );
                
                if dist <= 1 {
                    target_army = b;
                    break;
                }
            }
        }
        
        if target_army != usize::MAX {
            let dt = 1.0;
            
            let mut a_def = 1.0;
            if cells.biome[a_cell] == BIOME_MOUNTAIN { a_def *= 2.0; }
            if (cells.building_mask[a_cell] & BLD_FORTRESS) != 0 { a_def *= 1.5; }
            
            let b_cell = armies.cell_id[target_army];
            let mut b_def = 1.0;
            if cells.biome[b_cell] == BIOME_MOUNTAIN { b_def *= 2.0; }
            if (cells.building_mask[b_cell] & BLD_FORTRESS) != 0 { b_def *= 1.5; }
            
            let a_dmg = ((nations.mod_combat[a_owner as usize] as f64) * armies.size[a] * (armies.supply[a] as f64)) / (b_def as f64);
            let b_dmg = ((nations.mod_combat[armies.owner_id[target_army] as usize] as f64) * armies.size[target_army] * (armies.supply[target_army] as f64)) / (a_def as f64);
            
            let beta = 0.01;
            armies.size[target_army] -= beta * a_dmg * dt;
            armies.size[a] -= beta * b_dmg * dt;
            
            let check_rout = |army_id: usize, armies: &mut ArmyStore| {
                if armies.size[army_id] < ARMY_MIN_SIZE || armies.morale[army_id] < ARMY_MORALE_ROUT {
                    armies.active[army_id] = false;
                    return true;
                }
                false
            };
            
            let a_routed = check_rout(a, armies);
            let b_routed = check_rout(target_army, armies);
            
            if !a_routed && !b_routed {
                crate::api::events::push_event(
                    "battle",
                    &serde_json::json!({
                        "attacker": a_owner,
                        "defender": armies.owner_id[target_army],
                        "cell_id": a_cell
                    })
                );
            }
        } else {
            let c_owner = cells.owner_id[a_cell];
            if c_owner != -1 && c_owner != a_owner {
                let cell_rel = nations.relations[a_owner as usize * MAX_NATIONS + c_owner as usize];
                if cell_rel == DIPLO_WAR {
                    let cell_def = cells.base_defense[a_cell] + cells.garrison[a_cell] + 10.0;
                    let a_dmg = (nations.mod_combat[a_owner as usize] * (armies.size[a] as f32) * armies.supply[a]) * 0.01;
                    
                    cells.garrison[a_cell] -= a_dmg;
                    armies.size[a] -= (cell_def as f64) * 0.01;
                    
                    if cells.garrison[a_cell] <= 0.0 {
                        let old_owner = cells.owner_id[a_cell];
                        cells.owner_id[a_cell] = a_owner;
                        crate::api::events::push_event(
                            "cell_conquered",
                            &serde_json::json!({
                                "cell_id": a_cell,
                                "old_owner": old_owner,
                                "new_owner": a_owner
                            })
                        );
                    }
                    
                    if armies.size[a] < ARMY_MIN_SIZE || armies.morale[a] < ARMY_MORALE_ROUT {
                        armies.active[a] = false;
                    }
                }
            }
        }
    }
}
