// world/worldgen.rs

use noise::{Fbm, MultiFractal, NoiseFn, Simplex};
use crate::core::ecs::CellStore;
use crate::core::constants::*;
use super::hex::offset_to_axial;

// Base values for biome traits. Order corresponds to the BIOME_ constants.
const BIOME_FERTILITY: [f32; 18] = [
    0.0,  // OCEAN
    0.0,  // LAKE
    0.1,  // BEACH
    0.05, // DESERT
    0.4,  // SAVANNA
    0.7,  // GRASSLAND
    0.8,  // FOREST
    1.0,  // RAINFOREST
    0.3,  // TAIGA
    0.1,  // TUNDRA
    0.0,  // SNOW
    0.1,  // MOUNTAIN
    0.6,  // SWAMP
    0.2,  // VOLCANIC
    0.9,  // MAGIC_FOREST
    0.0,  // CRYSTAL_CAVES
    0.0,  // CORRUPTED_WASTES
    0.1,  // GLOWING_UNDERDARK
];

const BIOME_MOVEMENT: [f32; 18] = [
    5.0,  // OCEAN (impassable/ships)
    5.0,  // LAKE
    1.2,  // BEACH
    1.5,  // DESERT
    1.0,  // SAVANNA
    1.0,  // GRASSLAND
    1.5,  // FOREST
    2.5,  // RAINFOREST
    1.8,  // TAIGA
    1.2,  // TUNDRA
    2.0,  // SNOW
    3.5,  // MOUNTAIN
    3.0,  // SWAMP
    2.0,  // VOLCANIC
    1.8,  // MAGIC_FOREST
    4.0,  // CRYSTAL_CAVES
    2.5,  // CORRUPTED_WASTES
    3.0,  // GLOWING_UNDERDARK
];

pub fn generate_world(cells: &mut CellStore, width: usize, height: usize, seed: u32) {
    let fbm_elev = Fbm::<Simplex>::new(seed)
        .set_octaves(6)
        .set_frequency(0.015);

    let fbm_moist = Fbm::<Simplex>::new(seed + 1)
        .set_octaves(4)
        .set_frequency(0.02);

    let fbm_temp = Fbm::<Simplex>::new(seed + 2)
        .set_octaves(4)
        .set_frequency(0.01);

    for row in 0..height {
        for col in 0..width {
            let i = row * width + col;
            
            // Map offsets to axial offset to ensure noise scales perfectly across hex grid geometry
            let (q, r) = offset_to_axial(col as i32, row as i32);
            cells.hex_q[i] = q;
            cells.hex_r[i] = r;

            // Treat hex coordinates roughly as cartesian purely for noise lookup scaling
            // Hex spacing: dx = sqrt(3), dy = 1.5, but for noise standard grid is fine
            let nx = col as f64;
            let ny = row as f64;

            // Map [-1, 1] noise output bounded to [0, 1]
            let n_e = (fbm_elev.get([nx, ny]) + 1.0) * 0.5;
            let n_m = (fbm_moist.get([nx, ny]) + 1.0) * 0.5;
            
            // Temperature is gradient based on altitude (y) plus some noise
            let lat_gradient = 1.0 - ((row as f64 - height as f64 / 2.0).abs() / (height as f64 / 2.0));
            // Add slight noise to latitude
            let n_t = lat_gradient * 0.7 + ((fbm_temp.get([nx, ny]) + 1.0) * 0.5) * 0.3;
            
            let e = n_e.clamp(0.0, 1.0) as f32;
            let m = n_m.clamp(0.0, 1.0) as f32;
            let mut t = n_t.clamp(0.0, 1.0) as f32;

            // Elevation directly cools temperature
            if e > 0.7 {
                t -= (e - 0.7) * 1.5; 
                t = t.max(0.0);
            }

            // Pseudo-random seed for local cell magical variance
            let cell_magic = ((q * 31) ^ (r * 17)).abs() % 100;

            let e_final = e;
            let m_final = m;
            let t_final = t;

            cells.elevation[i] = e_final;
            cells.moisture[i] = m_final;
            cells.temperature[i] = t_final;

            let biome = get_biome(e_final, m_final, t_final, cell_magic);
            cells.biome[i] = biome;

            cells.base_fertility[i] = BIOME_FERTILITY[biome as usize];
            
            let mut def = 1.0;
            if e_final > 0.75 { def += 1.5; }
            else if e_final > 0.6 { def += 0.5; }
            if biome == BIOME_SWAMP || biome == BIOME_RAINFOREST || biome == BIOME_MOUNTAIN || biome == BIOME_CORRUPTED_WASTES {
                def += 1.0;
            }
            if biome == BIOME_MAGIC_FOREST {
                def += 2.0; // Enchanted woods are deadly to invaders
            }
            cells.base_defense[i] = def;

            let mut move_cost = BIOME_MOVEMENT[biome as usize];
            if e_final > 0.8 { move_cost += 2.0; } 
            cells.movement_cost[i] = move_cost;

            // Expanded Resources
            let mut resources = 0u16;
            
            if e_final > 0.6 { resources |= RES_STONE; }
            if e_final > 0.7 && cell_magic % 5 == 0 { resources |= RES_IRON; }
            
            if e_final > 0.8 && cell_magic % 11 == 0 { resources |= RES_GOLD; }
            if e_final > 0.85 && cell_magic % 23 == 0 { resources |= RES_MITHRIL; }
            if biome == BIOME_VOLCANIC && cell_magic % 7 == 0 { resources |= RES_DRAGONBONE; }
            
            if biome == BIOME_FOREST || biome == BIOME_RAINFOREST || biome == BIOME_TAIGA {
                resources |= RES_WOOD;
            }
            if biome == BIOME_MAGIC_FOREST {
                resources |= RES_WOOD;
                if cell_magic % 3 == 0 { resources |= RES_MANA_CRYSTAL; }
            }
            if biome == BIOME_CRYSTAL_CAVES {
                resources |= RES_GEMS;
                resources |= RES_MANA_CRYSTAL;
            }
            
            if cells.base_fertility[i] > 0.6 {
                resources |= RES_FERTILE_SOIL;
            }

            // Leylines grid
            if (e_final > 0.4 && e_final < 0.6) && (m_final > 0.4 && m_final < 0.6) && (q.abs() % 17 == 0) {
                resources |= RES_LEYLINE;
                if cell_magic % 2 == 0 { resources |= RES_GEMS; }
            }

            cells.resource_mask[i] = resources;
        }
    }
}

// Intercept standard biomes with magical variants
fn get_biome(e: f32, m: f32, t: f32, magic: i32) -> u8 {
    // 5% chance for a deep ocean to have an abyssal/corrupted flavor
    if e < 0.3 {
        if magic < 5 { return BIOME_GLOWING_UNDERDARK; }
        return BIOME_OCEAN;
    } else if e < 0.35 {
        if t < 0.2 { return BIOME_SNOW; } 
        return BIOME_BEACH;
    }

    if e > 0.9 && t > 0.7 {
        return BIOME_VOLCANIC;
    }

    if e > 0.8 {
        if magic < 10 { return BIOME_CRYSTAL_CAVES; }
        if t < 0.3 { return BIOME_SNOW; }
        return BIOME_MOUNTAIN;
    }

    if magic < 2 {
        return BIOME_CORRUPTED_WASTES; // 2% chance anywhere
    }

    if t < 0.2 {
        return BIOME_SNOW;
    } else if t < 0.4 {
        if m < 0.3 { return BIOME_TUNDRA; }
        return BIOME_TAIGA;
    } else if t < 0.7 {
        if m < 0.2 { return BIOME_DESERT; }
        if m < 0.5 { return BIOME_GRASSLAND; }
        if m < 0.8 { 
            if magic < 15 { return BIOME_MAGIC_FOREST; }
            return BIOME_FOREST; 
        }
        return BIOME_SWAMP;
    } else {
        if m < 0.2 { return BIOME_DESERT; }
        if m < 0.4 { return BIOME_SAVANNA; }
        if m < 0.7 { 
            if magic < 15 { return BIOME_MAGIC_FOREST; }
            return BIOME_FOREST; 
        }
        return BIOME_RAINFOREST;
    }
}
