// simulation/warfare.rs
use std::collections::BinaryHeap;
use std::cmp::Ordering;
use crate::core::ecs::{CellStore, NationStore};
use crate::core::constants::*;
use crate::world::hex::{HEX_NEIGHBORS, axial_to_offset};

#[derive(Copy, Clone, PartialEq)]
struct InfluenceState {
    influence: f32,
    cell_id: usize,
}
impl Eq for InfluenceState {}
impl Ord for InfluenceState {
    fn cmp(&self, other: &Self) -> Ordering {
        // Max-heap by influence
        self.influence.partial_cmp(&other.influence)
            .unwrap_or(Ordering::Equal)
            .then_with(|| self.cell_id.cmp(&other.cell_id))
    }
}
impl PartialOrd for InfluenceState {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}

pub fn tick_expansion(cells: &mut CellStore, nations: &NationStore, width: i32, height: i32, cb: Option<crate::api::events::EventCallback>) {
    // 1. Reset influence
    for i in 0..cells.count {
        cells.influence[i] = 0.0;
        cells.influence_owner[i] = -1;
    }

    // 2. Propagate influence. We do a multi-source Dijkstra from all owned cells
    // outward, but influence drops by movement cost.
    let mut heap = BinaryHeap::new();

    // Seed heap with capital cities with massive influence, or all owned cells with
    // influence based on population. Let's seed capitals.
    for n in 0..nations.active.len() {
        if !nations.active[n] { continue; }
        
        // Base influence projection
        let mut base_inf = 5.0; 
        
        // Every 500 population adds 1.0 influence, up to a max of +10.0
        let pop_inf = (nations.total_population[n] as f32 / 500.0).min(10.0);
        base_inf += pop_inf;
        
        let cap = nations.capital_cell_id[n];
        if cap < cells.count {
            cells.influence[cap] = base_inf;
            cells.influence_owner[cap] = n as i16;
            heap.push(InfluenceState { influence: base_inf, cell_id: cap });
        }
        
        // Also seed fortresses as secondary projectors
        for i in 0..cells.count {
            if cells.owner_id[i] == n as i16 && (cells.building_mask[i] & BLD_FORTRESS) != 0 {
                let inf = 6.0; // Reduced from 10.0 to limit fortress creeping
                if inf > cells.influence[i] {
                    cells.influence[i] = inf;
                    cells.influence_owner[i] = n as i16;
                    heap.push(InfluenceState { influence: inf, cell_id: i });
                }
            }
        }
    }

    while let Some(InfluenceState { influence, cell_id }) = heap.pop() {
        if influence < cells.influence[cell_id] { continue; }
        
        let owner = cells.influence_owner[cell_id];
        let q = cells.hex_q[cell_id];
        let r = cells.hex_r[cell_id];

        for &(dq, dr) in &HEX_NEIGHBORS {
            let (ncol, nrow) = axial_to_offset(q + dq, r + dr);
            if ncol < 0 || ncol >= width || nrow < 0 || nrow >= height { continue; }
            
            let n_id = (nrow * width + ncol) as usize;
            
            let move_cost = cells.movement_cost[n_id];
            if move_cost > 10.0 { continue; } // Impassable

            // Influence decays heavily by movement cost to restrict blobs
            let decay = move_cost * 3.5; 
            let next_inf = influence - decay;

            if next_inf > 0.0 && next_inf > cells.influence[n_id] {
                cells.influence[n_id] = next_inf;
                cells.influence_owner[n_id] = owner;
                heap.push(InfluenceState { influence: next_inf, cell_id: n_id });
                
                // If it was unowned, colonize it!
                if cells.owner_id[n_id] == -1 {
                    cells.owner_id[n_id] = owner;
                    // Wake the cell
                    cells.flags[n_id] &= !FLAG_SLEEPING;
                    cells.flags[n_id] |= FLAG_ACTIVE;
                }
            }
        }
    }
}

pub fn tick_warfare(cells: &mut CellStore, nations: &NationStore, cb: Option<crate::api::events::EventCallback>) {
    // Basic Lanchester Square Law on contested borders mapping
    // dA/dt = -E_B * B * Supply_B
    
    // In a grid, combat occurs when garrisons from nation A attack nation B's cell.
    // For now, if a cell is flagged COMBAT_ACTIVE, it resolves garrison attrition.
    
    // As a placeholder for full pathfinding army movement, we'll just atrophy fighting cells.
    for i in 0..cells.count {
        if cells.combat_active[i] == 0 { continue; }
        
        // This would involve finding the attacker's power vs the defender's.
        // Simplified: Attrition based on supply.
        let def_eff = cells.supply_eff[i];
        
        // If defending cell has no garrison, it gets conquered by highest influence nearby
        if cells.garrison[i] <= 0.0 {
            let inf_owner = cells.influence_owner[i];
            let old_owner = cells.owner_id[i];
            if inf_owner != -1 && inf_owner != old_owner {
                cells.owner_id[i] = inf_owner;
                
                crate::api::events::emit_event(
                    cb,
                    "cell_conquered",
                    &serde_json::json!({
                        "cell_id": i,
                        "old_owner": old_owner,
                        "new_owner": inf_owner
                    })
                );
            }
            cells.combat_active[i] = 0;
            cells.flags[i] &= !FLAG_COMBAT;
        } else {
            // Take damage
            let dmg = 10.0 * (1.5 - def_eff);
            cells.garrison[i] -= dmg;
        }
    }
}
