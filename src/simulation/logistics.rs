// simulation/logistics.rs
use crate::core::ecs::{CellStore, NationStore, RACE_TRAITS};
use crate::world::pathfinding::compute_flow_field;
use rayon::prelude::*;

pub fn tick_logistics(cells: &mut CellStore, nations: &NationStore, width: i32, height: i32) {
    // 1. Reset all supply to 0
    for i in 0..cells.count {
        cells.supply_eff[i] = 0.0;
        cells.dist_to_capital[i] = u16::MAX;
    }

    // 2. Parallelize per-nation logic
    let active_nations: Vec<usize> = (0..nations.active.len())
        .filter(|&id| nations.active[id])
        .collect();

    // Map each nation to its calculated supplies
    let nation_supplies: Vec<Vec<(usize, f32, u16)>> = active_nations.into_par_iter().map(|nation_id| {
        let mut dist_buf = vec![f32::MAX; cells.count];
        let capital = nations.capital_cell_id[nation_id];
        let sources = [capital];
        let max_cost = 100.0; 

        // Compute Dijkstra graph from the capital outwards
        // We need a read-only view of cells. compute_flow_field takes `&CellStore`.
        compute_flow_field(cells, width, height, &sources, &mut dist_buf, max_cost);

        let base_supply = 1.0; 
        let k = 0.05; 
        
        let mut updates = Vec::new();
        // We only write to cells owned by this nation
        for i in 0..cells.count {
            if cells.owner_id[i] == nation_id as i16 {
                let d = dist_buf[i];
                if d < f32::MAX {
                    let eff = base_supply * (-k * d).exp();
                    updates.push((i, eff, d as u16));
                } else {
                    updates.push((i, 0.0, u16::MAX));
                }
            }
        }
        updates
    }).collect();

    // 3. Sequentially apply the updates
    for updates in nation_supplies {
        for (i, eff, dist) in updates {
            cells.supply_eff[i] = eff;
            cells.dist_to_capital[i] = dist;
        }
    }
}
