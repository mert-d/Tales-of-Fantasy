// simulation/migration.rs
use crate::core::ecs::{CellStore, NationStore};
use crate::core::constants::*;

pub fn tick_migration(
    cells: &mut CellStore,
    nations: &NationStore,
    width: i32,
    height: i32,
) {
    // Two-pass approach: collect migrations first, apply second (avoids aliasing issues)
    let mut migrations: Vec<(usize, usize, f64)> = Vec::new(); // (source, target, amount)

    for i in 0..cells.count {
        let owner = cells.owner_id[i];
        if owner == -1 { continue; }
        if cells.population[i] < 5.0 { continue; }

        let q = cells.hex_q[i];
        let r = cells.hex_r[i];
        let pop = cells.population[i];
        let cap = cells.carrying_cap[i] as f64;

        // ── 1. Overcrowding outflow ──
        if cap > 0.0 && (pop / cap) > MIGRATION_OVERCROWD_THRESHOLD {
            let mut best_target = usize::MAX;
            let mut best_ratio = f64::MAX;

            for &(dq, dr) in &crate::world::hex::HEX_NEIGHBORS {
                let (ncol, nrow) = crate::world::hex::axial_to_offset(q + dq, r + dr);
                if ncol < 0 || ncol >= width || nrow < 0 || nrow >= height { continue; }

                let n_id = (nrow * width + ncol) as usize;

                // Only migrate to same-owner cells
                if cells.owner_id[n_id] != owner { continue; }
                // Skip water
                if cells.biome[n_id] == BIOME_OCEAN || cells.biome[n_id] == BIOME_LAKE { continue; }

                let n_cap = cells.carrying_cap[n_id] as f64;
                if n_cap <= 0.0 { continue; }

                let ratio = cells.population[n_id] / n_cap;
                if ratio < best_ratio {
                    best_ratio = ratio;
                    best_target = n_id;
                }
            }

            if best_target != usize::MAX && best_ratio < MIGRATION_OVERCROWD_THRESHOLD {
                let amount = pop * MIGRATION_FRACTION;
                migrations.push((i, best_target, amount));
            }
        }

        // ── 2. War refugee flight ──
        if (cells.flags[i] & FLAG_COMBAT) != 0 || cells.combat_active[i] > 0 {
            let mut best_safe = usize::MAX;
            let mut best_safety = -1.0f32;

            for &(dq, dr) in &crate::world::hex::HEX_NEIGHBORS {
                let (ncol, nrow) = crate::world::hex::axial_to_offset(q + dq, r + dr);
                if ncol < 0 || ncol >= width || nrow < 0 || nrow >= height { continue; }

                let n_id = (nrow * width + ncol) as usize;

                // Flee to same-owner or allied territory
                let n_owner = cells.owner_id[n_id];
                if n_owner == -1 { continue; }
                if cells.biome[n_id] == BIOME_OCEAN || cells.biome[n_id] == BIOME_LAKE { continue; }

                let is_safe = if n_owner == owner {
                    true
                } else {
                    let rel = nations.relations[owner as usize * MAX_NATIONS + n_owner as usize];
                    rel == DIPLO_ALLY || rel == DIPLO_NON_AGGRESSION
                };

                if !is_safe { continue; }

                // Prefer cells without combat
                let safety = cells.supply_eff[n_id] - if cells.combat_active[n_id] > 0 { 1.0 } else { 0.0 };
                if safety > best_safety {
                    best_safety = safety;
                    best_safe = n_id;
                }
            }

            if best_safe != usize::MAX {
                let amount = pop * MIGRATION_WAR_REFUGEE_FRACTION;
                migrations.push((i, best_safe, amount));
            }
        }
    }

    // ── Apply all migrations (sequential write pass) ──
    for (src, dst, amount) in migrations {
        let actual = amount.min(cells.population[src] * 0.5); // Never take more than half
        if actual < 1.0 { continue; }

        cells.population[src] -= actual;
        cells.population[dst] += actual;
        // Clamp destination to carrying capacity to prevent overflow
        let dst_cap = cells.carrying_cap[dst] as f64;
        if dst_cap > 0.0 && cells.population[dst] > dst_cap {
            cells.population[dst] = dst_cap;
        }
    }
}
