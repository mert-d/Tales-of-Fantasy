// simulation/trade.rs
use crate::core::ecs::{CellStore, NationStore};
use crate::core::constants::*;
use crate::world::hex::{hex_distance, HEX_NEIGHBORS, axial_to_offset};
use rayon::prelude::*;

pub struct TradeRouteStore {
    pub count: usize,
    pub active: Vec<bool>,
    pub nation_a: Vec<u8>,
    pub nation_b: Vec<u8>,
    pub value: Vec<f64>,
    pub has_road: Vec<bool>,
    pub has_harbor: Vec<bool>,
}

impl TradeRouteStore {
    pub fn new() -> Self {
        let n = MAX_TRADE_ROUTES;
        Self {
            count: 0,
            active: vec![false; n],
            nation_a: vec![0; n],
            nation_b: vec![0; n],
            value: vec![0.0; n],
            has_road: vec![false; n],
            has_harbor: vec![false; n],
        }
    }
}

pub fn tick_trade(cells: &CellStore, nations: &mut NationStore, width: i32, height: i32) {
    let n_count = nations.active.len();
    
    // Reset trade stats for the tick
    for n in 0..n_count {
        if !nations.active[n] { continue; }
        nations.trade_income[n] = 0.0;
        nations.trade_partner_count[n] = 0;
    }

    // Identify pairs of nations that can trade
    // We'll iterate through all unique pairs (i, j) where i < j
    for i in 0..n_count {
        if !nations.active[i] { continue; }
        for j in (i + 1)..n_count {
            if !nations.active[j] { continue; }

            let idx_ij = i * MAX_NATIONS + j;
            let idx_ji = j * MAX_NATIONS + i;

            // Enemies don't trade
            if nations.relations[idx_ij] == DIPLO_WAR { continue; }

            // Check if they share a border or both have harbors for overseas trade
            let shared_border = nations.shared_borders[idx_ij] > 0;
            
            // For harbor check, we need to know if the nation HAS any harbor.
            // Optimization: we could cache this in NationStore, but for now we'll check cells.
            // Let's assume for simplicity we only check the capitals for roads/harbors in this first pass
            // or we could do a quick scan of their respective cell ownerships.
            let mut has_harbor_i = false;
            let mut has_harbor_j = false;
            let mut has_road_i = false;
            let mut has_road_j = false;

            // Quick scan for harbors/roads in owned cells (could be parallelized if needed)
            // But let's check capitals first as a proxy for high-level connectivity
            let cap_i = nations.capital_cell_id[i];
            let cap_j = nations.capital_cell_id[j];
            
            if (cells.building_mask[cap_i] & BLD_HARBOR) != 0 { has_harbor_i = true; }
            if (cells.building_mask[cap_j] & BLD_HARBOR) != 0 { has_harbor_j = true; }
            if (cells.building_mask[cap_i] & BLD_ROAD) != 0 { has_road_i = true; }
            if (cells.building_mask[cap_j] & BLD_ROAD) != 0 { has_road_j = true; }

            let harbor_trade = has_harbor_i && has_harbor_j;
            
            if !shared_border && !harbor_trade { continue; }

            // Calculate trade value
            let gold_i = nations.gold[i];
            let gold_j = nations.gold[j];
            let mut trade_value = gold_i.min(gold_j) * TRADE_BASE_RATE;

            // Modifiers
            if has_road_i && has_road_j { trade_value *= TRADE_ROAD_BONUS; }
            if harbor_trade { trade_value *= TRADE_HARBOR_BONUS; }
            if nations.relations[idx_ij] == DIPLO_ALLY { trade_value *= (1.0 + DIPLO_ALLIANCE_GOLD_BONUS); }
            
            if nations.state_religion[i] == RELIGION_TRADE || nations.state_religion[j] == RELIGION_TRADE {
                trade_value *= (1.0 + RELIGION_TRADE_GOLD_BONUS);
            }

            // Resource scarcity bonus
            // Compare resource ownership (aggregated or capital proximity?)
            // Let's use capital proximity resources as a proxy for now
            let res_i = cells.resource_mask[cap_i];
            let res_j = cells.resource_mask[cap_j];
            
            let strategic = RES_IRON | RES_MITHRIL | RES_DRAGONBONE | RES_STEEL;
            let scarcity_a = (res_i & strategic) & !(res_j & strategic);
            let scarcity_b = (res_j & strategic) & !(res_i & strategic);
            
            if scarcity_a != 0 { trade_value += TRADE_SCARCITY_BONUS; }
            if scarcity_b != 0 { trade_value += TRADE_SCARCITY_BONUS; }

            // Cap trade value to avoid infinite loops/explosions
            trade_value = trade_value.min(500.0);

            // Apply trade income
            nations.gold[i] += trade_value;
            nations.gold[j] += trade_value;
            nations.trade_income[i] += trade_value;
            nations.trade_income[j] += trade_value;
            nations.trade_partner_count[i] += 1;
            nations.trade_partner_count[j] += 1;
        }
    }
}
