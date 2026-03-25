// core/spatial.rs
use crate::core::ecs::CellStore;
use crate::core::constants::*;
use crate::world::hex::{HEX_NEIGHBORS, axial_to_offset};
use rayon::prelude::*;

pub fn update_cell_sleeping(cells: &mut CellStore, width: i32, height: i32) {
    let CellStore {
        count,
        owner_id,
        combat_active,
        hex_q,
        hex_r,
        flags,
        ..
    } = cells;

    flags.par_iter_mut().enumerate().for_each(|(i, flag)| {
        let owner = owner_id[i];
        if owner == -1 {
            *flag |= FLAG_SLEEPING;
            return;
        }

        if combat_active[i] != 0 {
            *flag &= !FLAG_SLEEPING;
            return;
        }

        let q = hex_q[i];
        let r = hex_r[i];
        
        let mut is_border = false;

        for &(dq, dr) in &HEX_NEIGHBORS {
            let (ncol, nrow) = axial_to_offset(q + dq, r + dr);
            if ncol < 0 || ncol >= width || nrow < 0 || nrow >= height {
                continue; 
            }
            
            let n_id = (nrow * width + ncol) as usize;
            if owner_id[n_id] != owner {
                is_border = true;
                break;
            }
        }

        if is_border {
            *flag &= !FLAG_SLEEPING;
            *flag |= FLAG_BORDER;
        } else {
            *flag |= FLAG_SLEEPING;
            *flag &= !FLAG_BORDER;
        }
    });
}
