// simulation/diplomacy.rs
use crate::core::ecs::{CellStore, NationStore};
use crate::core::constants::*;
use crate::world::hex::{HEX_NEIGHBORS, axial_to_offset};
use rayon::prelude::*;

pub fn tick_diplomacy(cells: &CellStore, nations: &mut NationStore, width: i32, height: i32, _cb: Option<crate::api::events::EventCallback>) {
    let n_count = MAX_NATIONS;

    for i in 0..(n_count * n_count) {
        nations.shared_borders[i] = 0;
    }

    // 2. Count shared borders in parallel
    let border_counts = (0..cells.count).into_par_iter().fold(
        || vec![0_u16; n_count * n_count],
        |mut acc, c| {
            let owner = cells.owner_id[c];
            if owner == -1 || (cells.flags[c] & FLAG_BORDER) == 0 { return acc; }
            
            let q = cells.hex_q[c];
            let r = cells.hex_r[c];
            
            for &(dq, dr) in &HEX_NEIGHBORS {
                let (ncol, nrow) = axial_to_offset(q + dq, r + dr);
                if ncol >= 0 && ncol < width && nrow >= 0 && nrow < height {
                    let n_id = (nrow * width + ncol) as usize;
                    let n_owner = cells.owner_id[n_id];
                    if n_owner != -1 && n_owner != owner {
                        let idx = owner as usize * n_count + n_owner as usize;
                        acc[idx] = acc[idx].saturating_add(1);
                    }
                }
            }
            acc
        }
    ).reduce(
        || vec![0_u16; n_count * n_count],
        |mut a, b| {
            for i in 0..a.len() {
                a[i] = a[i].saturating_add(b[i]);
            }
            a
        }
    );

    for i in 0..(n_count * n_count) {
        nations.shared_borders[i] = border_counts[i];
    }

    // 3. Update relation scores & 4. State transitions
    for i in 0..nations.active.len() {
        if !nations.active[i] { continue; }
        for j in 0..nations.active.len() {
            if !nations.active[j] || i == j { continue; }

            let idx = i * n_count + j;
            let current_state = nations.relations[idx];
            
            let mut target_score = 0.0;
            
            let borders = nations.shared_borders[idx] as f32;
            target_score -= borders * 0.5;

            let pop_i = nations.total_population[i].max(1.0);
            let pop_j = nations.total_population[j].max(1.0);
            let ratio = pop_i / pop_j;
            if ratio > 3.0 {
                target_score -= 10.0; 
            } else if ratio < 0.33 {
                target_score += 10.0; 
            }

            let mut shared_enemies = 0;
            for k in 0..nations.active.len() {
                if k != i && k != j && nations.active[k] {
                    if nations.relations[i * n_count + k] == DIPLO_WAR && nations.relations[j * n_count + k] == DIPLO_WAR {
                        shared_enemies += 1;
                    }
                }
            }
            target_score += shared_enemies as f32 * 20.0;

            if nations.race_id[i] == nations.race_id[j] {
                target_score += 15.0;
            } else {
                target_score -= 5.0;
            }

            if current_state == DIPLO_ALLY {
                target_score += 30.0; 
            } else if current_state == DIPLO_WAR {
                target_score -= 30.0;
            } else if current_state == DIPLO_NON_AGGRESSION {
                target_score += 10.0;
            }
            
            let diff = target_score - nations.relation_score[idx];
            nations.relation_score[idx] += diff.signum() * 0.5_f32.min(diff.abs());
            let score = nations.relation_score[idx];

            if current_state != DIPLO_WAR && score < DIPLO_WAR_THRESHOLD {
                nations.relations[idx] = DIPLO_WAR;
                nations.relations[j * n_count + i] = DIPLO_WAR; 
                
                if i < j {
                    crate::api::events::push_event(
                        "war_declared",
                        &serde_json::json!({
                            "attacker": i,
                            "defender": j
                        })
                    );
                }
            } else if current_state != DIPLO_ALLY && score > DIPLO_ALLIANCE_THRESHOLD {
                nations.relations[idx] = DIPLO_ALLY;
                nations.relations[j * n_count + i] = DIPLO_ALLY;
                
                if i < j {
                    crate::api::events::push_event(
                        "alliance_formed",
                        &serde_json::json!({
                            "nation_a": i,
                            "nation_b": j
                        })
                    );
                }
            } else if current_state == DIPLO_WAR && score > DIPLO_WAR_THRESHOLD + 15.0 { 
                 nations.relations[idx] = DIPLO_NEUTRAL;
                 nations.relations[j * n_count + i] = DIPLO_NEUTRAL;
                 if i < j {
                    crate::api::events::push_event(
                        "peace_treaty",
                        &serde_json::json!({
                            "nation_a": i,
                            "nation_b": j
                        })
                    );
                }
            } else if current_state == DIPLO_NEUTRAL && score > DIPLO_NON_AGGRESSION_THRESHOLD && score <= DIPLO_ALLIANCE_THRESHOLD {
                nations.relations[idx] = DIPLO_NON_AGGRESSION;
                nations.relations[j * n_count + i] = DIPLO_NON_AGGRESSION;
            } else if current_state == DIPLO_NON_AGGRESSION && score < DIPLO_NON_AGGRESSION_THRESHOLD - 5.0 {
                nations.relations[idx] = DIPLO_NEUTRAL;
                nations.relations[j * n_count + i] = DIPLO_NEUTRAL;
            }
            
            if current_state == DIPLO_ALLY {
                let bonus = (nations.total_population[j] * 0.0001).max(0.1); 
                nations.gold[i] += bonus * DIPLO_ALLIANCE_GOLD_BONUS;
            }
        }
    }
}
