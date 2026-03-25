// world/hex.rs

// ─── Axial vs Offset Math ───
// We use an "even-r" horizontal layout where flat-topped hexes are organized in rows,
// and even rows are shifted right by half a hex. Wait, pointy-top is often better for isometric but we'll use pointy top with even-r.

pub fn axial_to_offset(q: i32, r: i32) -> (i32, i32) {
    let col = q + (r >> 1);
    let row = r;
    (col, row)
}

pub fn offset_to_axial(col: i32, row: i32) -> (i32, i32) {
    let q = col - (row >> 1);
    let r = row;
    (q, r)
}

pub fn hex_distance(q1: i32, r1: i32, q2: i32, r2: i32) -> i32 {
    let s1 = -q1 - r1;
    let s2 = -q2 - r2;
    (q1 - q2).abs().max((r1 - r2).abs()).max((s1 - s2).abs())
}

// Neighbor Offsets
pub const HEX_NEIGHBORS: [(i32, i32); 6] = [
    (1, 0),   // East
    (-1, 0),  // West
    (1, -1),  // North East
    (-1, 1),  // South West
    (0, -1),  // North West
    (0, 1),   // South East
];

pub fn cells_in_radius(cells: &crate::core::ecs::CellStore, center_id: usize, radius: i32) -> Vec<usize> {
    let mut result = Vec::new();
    let cq = cells.hex_q[center_id];
    let cr = cells.hex_r[center_id];
    
    for i in 0..cells.count {
        if hex_distance(cq, cr, cells.hex_q[i], cells.hex_r[i]) <= radius {
            result.push(i);
        }
    }
    result
}
