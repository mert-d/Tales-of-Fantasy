// world/pathfinding.rs
use std::collections::BinaryHeap;
use std::cmp::Ordering;
use crate::core::ecs::CellStore;
use super::hex::{HEX_NEIGHBORS, offset_to_axial, axial_to_offset};

#[derive(Copy, Clone, PartialEq)]
struct State {
    cost: f32,
    cell_id: usize,
}

impl Eq for State {}

impl Ord for State {
    fn cmp(&self, other: &Self) -> Ordering {
        // Notice that the we flip the ordering on costs.
        // In case of a tie we compare positions - this step is necessary
        // to make implementations of `PartialEq` and `Ord` consistent.
        other.cost.partial_cmp(&self.cost)
            .unwrap_or(Ordering::Equal)
            .then_with(|| self.cell_id.cmp(&other.cell_id))
    }
}

impl PartialOrd for State {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}

/// Computes a Dijkstra flow field outwards from a list of source cells (e.g., capitals).
/// Output arrays:
/// `distances`: initialized to f32::MAX, will hold movement cost distances.
pub fn compute_flow_field(
    cells: &CellStore,
    width: i32,
    height: i32,
    sources: &[usize],
    distances: &mut [f32],
    max_cost: f32,
) {
    let mut heap = BinaryHeap::new();

    // Initialize sources
    for &src in sources {
        distances[src] = 0.0;
        heap.push(State { cost: 0.0, cell_id: src });
    }

    while let Some(State { cost, cell_id }) = heap.pop() {
        // Important: if we found a shorter path to `cell_id` before expanding it, skip
        if cost > distances[cell_id] {
            continue;
        }

        let q = cells.hex_q[cell_id];
        let r = cells.hex_r[cell_id];

        // Expand to 6 neighbors
        for &(dq, dr) in &HEX_NEIGHBORS {
            let nq = q + dq;
            let nr = r + dr;
            
            let (ncol, nrow) = axial_to_offset(nq, nr);
            if ncol < 0 || ncol >= width || nrow < 0 || nrow >= height {
                continue; // out of bounds
            }
            
            let n_id = (nrow * width + ncol) as usize;

            // Only flow through traversable cells (e.g. valid movement cost)
            let move_cost = cells.movement_cost[n_id];
            if move_cost > 10.0 { continue; } // Impassable (like mountains without roads)

            let next_cost = cost + move_cost;

            if next_cost < max_cost && next_cost < distances[n_id] {
                heap.push(State { cost: next_cost, cell_id: n_id });
                distances[n_id] = next_cost;
            }
        }
    }
}
