// simulation/heroes.rs
use crate::core::ecs::{CellStore, NationStore};
use crate::core::constants::*;
use crate::simulation::army::ArmyStore;

pub struct HeroStore {
    pub active: Vec<bool>,
    pub owner_id: Vec<i16>,
    pub name: Vec<String>,
    pub cell_id: Vec<usize>,
    pub role: Vec<u8>,
    pub age_ticks: Vec<u16>,
    pub attached_army: Vec<i32>, // Army index if COMMANDER, -1 otherwise
}

impl HeroStore {
    pub fn new() -> Self {
        let n = MAX_HEROES;
        Self {
            active: vec![false; n],
            owner_id: vec![-1; n],
            name: vec![String::new(); n],
            cell_id: vec![0; n],
            role: vec![0; n],
            age_ticks: vec![0; n],
            attached_army: vec![-1; n],
        }
    }
}

pub fn tick_heroes(
    cells: &mut CellStore,
    nations: &mut NationStore,
    heroes: &mut HeroStore,
    armies: &mut ArmyStore,
    _season: u8,
    current_tick: u64,
    width: i32,
    height: i32,
) {
    // ── 1. Aging & Death ──
    for h in 0..MAX_HEROES {
        if !heroes.active[h] { continue; }

        heroes.age_ticks[h] += 1;

        if heroes.age_ticks[h] > HERO_LIFESPAN_TICKS {
            kill_hero(h, heroes, cells, nations, "old_age");
            continue;
        }

        // Check if hero's nation is still alive
        let owner = heroes.owner_id[h];
        if owner < 0 || !nations.active[owner as usize] {
            heroes.active[h] = false;
            continue;
        }
    }

    // ── 2. Role Behaviors ──
    for h in 0..MAX_HEROES {
        if !heroes.active[h] { continue; }

        let owner = heroes.owner_id[h] as usize;

        match heroes.role[h] {
            HERO_ROLE_COMMANDER => {
                tick_commander(h, heroes, armies, nations);
            }
            HERO_ROLE_EXPLORER => {
                tick_explorer(h, heroes, cells, nations, width, height);
            }
            HERO_ROLE_GOVERNOR => {
                tick_governor(h, heroes, cells, nations, width, height);
            }
            _ => {}
        }
    }

    // ── 3. Spawning ──
    for n in 0..MAX_NATIONS {
        if !nations.active[n] { continue; }
        if nations.total_population[n] < HERO_SPAWN_POP_THRESHOLD { continue; }
        if nations.hero_count[n] as usize >= HERO_MAX_PER_NATION { continue; }

        // Deterministic spawn roll
        let mut hash = n.wrapping_mul(0x5bd1e995).wrapping_add(current_tick as usize);
        hash ^= hash >> 15;
        let roll = (hash % 10000) as f32 * 0.0001;
        if roll >= HERO_SPAWN_CHANCE { continue; }

        // Find empty hero slot
        let mut slot = usize::MAX;
        for h in 0..MAX_HEROES {
            if !heroes.active[h] {
                slot = h;
                break;
            }
        }
        if slot == usize::MAX { continue; }

        // Generate name using existing name generator
        let seed = (current_tick as u64) ^ (n as u64).rotate_left(16) ^ (slot as u64).rotate_left(32);
        let hero_name = crate::world::names::generate_name(nations.race_id[n], seed);

        // Choose role based on strategy
        let role = match nations.ai_strategy[n] {
            AI_CONQUER => HERO_ROLE_COMMANDER,
            AI_EXPAND => HERO_ROLE_EXPLORER,
            AI_FORTIFY | AI_SURVIVE => HERO_ROLE_GOVERNOR,
            AI_RESEARCH => {
                // Alternate between explorer and governor
                if (current_tick % 2) == 0 { HERO_ROLE_EXPLORER } else { HERO_ROLE_GOVERNOR }
            }
            _ => HERO_ROLE_COMMANDER,
        };

        let capital = nations.capital_cell_id[n];
        heroes.active[slot] = true;
        heroes.owner_id[slot] = n as i16;
        heroes.name[slot] = hero_name.clone();
        heroes.cell_id[slot] = capital;
        heroes.role[slot] = role;
        heroes.age_ticks[slot] = 0;
        heroes.attached_army[slot] = -1;
        nations.hero_count[n] += 1;

        let role_name = match role {
            HERO_ROLE_COMMANDER => "Commander",
            HERO_ROLE_EXPLORER => "Explorer",
            HERO_ROLE_GOVERNOR => "Governor",
            _ => "Unknown",
        };

        crate::api::events::push_event(
            "hero_born",
            &serde_json::json!({
                "nation_id": n,
                "hero_name": hero_name,
                "role": role_name,
                "cell_id": capital
            }),
        );
    }
}

fn kill_hero(
    h: usize,
    heroes: &mut HeroStore,
    cells: &mut CellStore,
    nations: &mut NationStore,
    cause: &str,
) {
    let owner = heroes.owner_id[h];
    let hero_cell = heroes.cell_id[h];
    let name = heroes.name[h].clone();

    heroes.active[h] = false;

    if owner >= 0 && (owner as usize) < MAX_NATIONS {
        let o = owner as usize;
        if nations.hero_count[o] > 0 {
            nations.hero_count[o] -= 1;
        }

        // Apply instability around hero's last location
        let hq = cells.hex_q[hero_cell];
        let hr = cells.hex_r[hero_cell];
        for i in 0..cells.count {
            if cells.owner_id[i] == owner {
                let dist = crate::world::hex::hex_distance(hq, hr, cells.hex_q[i], cells.hex_r[i]);
                if dist <= 5 {
                    cells.revolt_risk[i] = (cells.revolt_risk[i] + HERO_DEATH_INSTABILITY).min(1.0);
                }
            }
        }
    }

    crate::api::events::push_event(
        "hero_died",
        &serde_json::json!({
            "nation_id": owner,
            "hero_name": name,
            "cause": cause,
            "cell_id": hero_cell
        }),
    );
}

fn tick_commander(
    h: usize,
    heroes: &mut HeroStore,
    armies: &mut ArmyStore,
    nations: &NationStore,
) {
    let owner = heroes.owner_id[h];

    // Check if currently attached army is still alive
    let attached = heroes.attached_army[h];
    if attached >= 0 {
        let a = attached as usize;
        if a < MAX_ARMIES && armies.active[a] && armies.owner_id[a] == owner {
            // Army still alive, follow it
            heroes.cell_id[h] = armies.cell_id[a];
            return;
        }
        // Attached army is dead; try to reattach
        heroes.attached_army[h] = -1;
    }

    // Find closest friendly army without a hero
    let hq = heroes.cell_id[h];
    let mut best_army = -1i32;
    let mut best_dist = i32::MAX;

    let occupied: Vec<i32> = (0..MAX_HEROES)
        .filter(|&i| heroes.active[i] && heroes.role[i] == HERO_ROLE_COMMANDER && heroes.attached_army[i] >= 0)
        .map(|i| heroes.attached_army[i])
        .collect();

    for a in 0..MAX_ARMIES {
        if !armies.active[a] || armies.owner_id[a] != owner { continue; }
        if occupied.contains(&(a as i32)) { continue; }

        // Simple distance heuristic (cell ID proximity — not exact but fast)
        let dist = (hq as i32 - armies.cell_id[a] as i32).abs();
        if dist < best_dist {
            best_dist = dist;
            best_army = a as i32;
        }
    }

    if best_army >= 0 {
        heroes.attached_army[h] = best_army;
        heroes.cell_id[h] = armies.cell_id[best_army as usize];
    }
}

fn tick_explorer(
    h: usize,
    heroes: &mut HeroStore,
    cells: &mut CellStore,
    nations: &NationStore,
    width: i32,
    height: i32,
) {
    let hero_cell = heroes.cell_id[h];
    let owner = heroes.owner_id[h];
    let hq = cells.hex_q[hero_cell];
    let hr = cells.hex_r[hero_cell];

    // Move towards nearest unclaimed cell
    let mut best_target = usize::MAX;
    let mut min_dist = i32::MAX;

    for i in 0..cells.count {
        if cells.owner_id[i] != -1 { continue; }
        // Skip ocean/lake
        if cells.biome[i] == BIOME_OCEAN || cells.biome[i] == BIOME_LAKE { continue; }

        let dist = crate::world::hex::hex_distance(hq, hr, cells.hex_q[i], cells.hex_r[i]);
        if dist <= HERO_EXPLORE_RADIUS && dist < min_dist {
            min_dist = dist;
            best_target = i;
        }
    }

    if best_target != usize::MAX {
        // Move one step toward target
        let tq = cells.hex_q[best_target];
        let tr = cells.hex_r[best_target];

        let mut best_next = hero_cell;
        let mut best_next_dist = crate::world::hex::hex_distance(hq, hr, tq, tr);

        for &(dq, dr) in &crate::world::hex::HEX_NEIGHBORS {
            let nq = hq + dq;
            let nr = hr + dr;
            let (ncol, nrow) = crate::world::hex::axial_to_offset(nq, nr);
            if ncol < 0 || ncol >= width || nrow < 0 || nrow >= height { continue; }

            let n_id = (nrow * width + ncol) as usize;
            let dist = crate::world::hex::hex_distance(nq, nr, tq, tr);
            if dist < best_next_dist && cells.movement_cost[n_id] < 10.0 {
                best_next_dist = dist;
                best_next = n_id;
            }
        }

        heroes.cell_id[h] = best_next;

        // Report any resources found in exploration radius
        if cells.resource_mask[best_next] != 0 && cells.owner_id[best_next] == -1 {
            crate::api::events::push_event(
                "resource_discovered",
                &serde_json::json!({
                    "nation_id": owner,
                    "cell_id": best_next,
                    "resources": cells.resource_mask[best_next]
                }),
            );
        }
    } else {
        // No unclaimed cells nearby, return to capital
        let owner_usize = owner as usize;
        if owner_usize < MAX_NATIONS && nations.active[owner_usize] {
            heroes.cell_id[h] = nations.capital_cell_id[owner_usize];
        }
    }
}

fn tick_governor(
    h: usize,
    heroes: &mut HeroStore,
    cells: &mut CellStore,
    nations: &NationStore,
    _width: i32,
    _height: i32,
) {
    let owner = heroes.owner_id[h];
    let owner_usize = owner as usize;
    if owner_usize >= MAX_NATIONS || !nations.active[owner_usize] { return; }

    // Governor stays at capital
    let capital = nations.capital_cell_id[owner_usize];
    heroes.cell_id[h] = capital;

    // Reduce revolt risk in radius 3 of capital
    let cq = cells.hex_q[capital];
    let cr = cells.hex_r[capital];

    for i in 0..cells.count {
        if cells.owner_id[i] != owner { continue; }
        let dist = crate::world::hex::hex_distance(cq, cr, cells.hex_q[i], cells.hex_r[i]);
        if dist <= 3 {
            cells.revolt_risk[i] = (cells.revolt_risk[i] - HERO_STABILITY_BONUS * 0.1).max(0.0);
        }
    }
}

/// Check if a hero commander is attached to a given army
pub fn hero_combat_bonus_for_army(heroes: &HeroStore, army_idx: usize) -> f32 {
    for h in 0..MAX_HEROES {
        if heroes.active[h]
            && heroes.role[h] == HERO_ROLE_COMMANDER
            && heroes.attached_army[h] == army_idx as i32
        {
            return HERO_COMBAT_BONUS;
        }
    }
    0.0
}
