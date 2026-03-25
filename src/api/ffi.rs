// api/ffi.rs
use std::ffi::{c_char, CString};
use crate::SimulationCore;
use super::events::EventCallback;

// ─── Lifecycle ───

#[no_mangle]
pub extern "C" fn sim_init_thread_pool(num_threads: usize) {
    crate::core::thread_pool::init_thread_pool(num_threads);
}

#[no_mangle]
pub extern "C" fn sim_create(scale: i32, seed: u64) -> *mut SimulationCore {
    let core = Box::new(SimulationCore::new(scale as usize, seed));
    Box::into_raw(core)
}

#[no_mangle]
pub extern "C" fn sim_destroy(core: *mut SimulationCore) {
    if !core.is_null() {
        unsafe {
            let _ = Box::from_raw(core);
            // Drop happens here
        }
    }
}

#[no_mangle]
pub extern "C" fn sim_tick(core: *mut SimulationCore) {
    let core = unsafe {
        assert!(!core.is_null());
        &mut *core
    };
    core.tick();
    
    // Flush all events accumulated by worker threads during the tick
    crate::api::events::flush_events(core.event_callback);
}

#[no_mangle]
pub extern "C" fn sim_set_event_callback(core: *mut SimulationCore, callback: EventCallback) {
    let core = unsafe { &mut *core };
    core.event_callback = Some(callback);
}

// ─── Query / Zero-Copy Pointers ───

#[no_mangle]
pub extern "C" fn sim_get_map_width(core: *const SimulationCore) -> i32 {
    unsafe { (*core).width as i32 }
}

#[no_mangle]
pub extern "C" fn sim_get_map_height(core: *const SimulationCore) -> i32 {
    unsafe { (*core).height as i32 }
}

#[no_mangle]
pub extern "C" fn sim_get_cell_count(core: *const SimulationCore) -> usize {
    unsafe { (*core).cells.count }
}

#[no_mangle]
pub extern "C" fn sim_get_biome_buffer(core: *const SimulationCore) -> *const u8 {
    unsafe { (*core).cells.biome.as_ptr() }
}

#[no_mangle]
pub extern "C" fn sim_get_owner_buffer(core: *const SimulationCore) -> *const i16 {
    unsafe { (*core).cells.owner_id.as_ptr() }
}

#[no_mangle]
pub extern "C" fn sim_get_culture_buffer(core: *const SimulationCore) -> *const i16 {
    unsafe { (*core).cells.culture_id.as_ptr() }
}

#[no_mangle]
pub extern "C" fn sim_get_population_buffer(core: *const SimulationCore) -> *const f64 {
    unsafe { (*core).cells.population.as_ptr() }
}

#[no_mangle]
pub extern "C" fn sim_get_garrison_buffer(core: *const SimulationCore) -> *const f32 {
    unsafe { (*core).cells.garrison.as_ptr() }
}

#[no_mangle]
pub extern "C" fn sim_get_supply_buffer(core: *const SimulationCore) -> *const f32 {
    unsafe { (*core).cells.supply_eff.as_ptr() }
}

#[no_mangle]
pub extern "C" fn sim_get_building_mask_buffer(core: *const SimulationCore) -> *const u32 {
    unsafe { (*core).cells.building_mask.as_ptr() }
}

#[no_mangle]
pub extern "C" fn sim_get_resource_mask_buffer(core: *const SimulationCore) -> *const u16 {
    unsafe { (*core).cells.resource_mask.as_ptr() }
}

#[no_mangle]
pub extern "C" fn sim_get_elevation_buffer(core: *const SimulationCore) -> *const f32 {
    unsafe { (*core).cells.elevation.as_ptr() }
}

#[no_mangle]
pub extern "C" fn sim_get_influence_buffer(core: *const SimulationCore) -> *const f32 {
    unsafe { (*core).cells.influence.as_ptr() }
}

#[no_mangle]
pub extern "C" fn sim_get_influence_owner_buffer(core: *const SimulationCore) -> *const i16 {
    unsafe { (*core).cells.influence_owner.as_ptr() }
}

#[no_mangle]
pub extern "C" fn sim_get_flags_buffer(core: *const SimulationCore) -> *const u8 {
    unsafe { (*core).cells.flags.as_ptr() }
}

#[no_mangle]
pub extern "C" fn sim_get_army_count(core: *const SimulationCore) -> usize {
    unsafe { (*core).armies.count }
}

#[no_mangle]
pub extern "C" fn sim_get_army_active_buffer(core: *const SimulationCore) -> *const bool {
    unsafe { (*core).armies.active.as_ptr() }
}

#[no_mangle]
pub extern "C" fn sim_get_army_owner_buffer(core: *const SimulationCore) -> *const i16 {
    unsafe { (*core).armies.owner_id.as_ptr() }
}

#[no_mangle]
pub extern "C" fn sim_get_army_cell_buffer(core: *const SimulationCore) -> *const usize {
    unsafe { (*core).armies.cell_id.as_ptr() }
}

#[no_mangle]
pub extern "C" fn sim_get_army_size_buffer(core: *const SimulationCore) -> *const f64 {
    unsafe { (*core).armies.size.as_ptr() }
}

#[no_mangle]
pub extern "C" fn sim_get_army_morale_buffer(core: *const SimulationCore) -> *const f32 {
    unsafe { (*core).armies.morale.as_ptr() }
}

#[no_mangle]
pub extern "C" fn sim_get_religion_buffer(core: *const SimulationCore) -> *const u8 {
    unsafe { (*core).cells.religion_id.as_ptr() }
}

#[no_mangle]
pub extern "C" fn sim_get_gold_output_buffer(core: *const SimulationCore) -> *const f32 {
    unsafe { (*core).cells.gold_output.as_ptr() }
}

// ─── Nation & Diplomacy Getters ───
#[no_mangle]
pub extern "C" fn sim_get_nation_active_buffer(core: *const SimulationCore) -> *const bool {
    unsafe { (*core).nations.active.as_ptr() }
}

#[no_mangle]
pub extern "C" fn sim_get_nation_pop_buffer(core: *const SimulationCore) -> *const f64 {
    unsafe { (*core).nations.total_population.as_ptr() }
}

#[no_mangle]
pub extern "C" fn sim_get_nation_garrison_buffer(core: *const SimulationCore) -> *const f64 {
    unsafe { (*core).nations.total_garrison.as_ptr() }
}

#[no_mangle]
pub extern "C" fn sim_get_relations_buffer(core: *const SimulationCore) -> *const i8 {
    unsafe { (*core).nations.relations.as_ptr() }
}

#[no_mangle]
pub extern "C" fn sim_get_relation_scores_buffer(core: *const SimulationCore) -> *const f32 {
    unsafe { (*core).nations.relation_score.as_ptr() }
}

#[no_mangle]
pub extern "C" fn sim_get_nation_gold_buffer(core: *const SimulationCore) -> *const f64 {
    unsafe { (*core).nations.gold.as_ptr() }
}

#[no_mangle]
pub extern "C" fn sim_get_nation_trade_income_buffer(core: *const SimulationCore) -> *const f64 {
    unsafe { (*core).nations.trade_income.as_ptr() }
}

#[no_mangle]
pub extern "C" fn sim_get_nation_gold_per_tick_buffer(core: *const SimulationCore) -> *const f64 {
    unsafe { (*core).nations.gold_per_tick.as_ptr() }
}

// ─── Commands ───

#[no_mangle]
pub extern "C" fn sim_spawn_nation(
    core: *mut SimulationCore,
    cell_id: usize,
    race_id: u8,
    name_ptr: *const c_char,
) -> usize {
    let core = unsafe { &mut *core };
    let name = unsafe {
        if name_ptr.is_null() {
            String::from("Unknown")
        } else {
            match std::ffi::CStr::from_ptr(name_ptr).to_str() {
                Ok(s) => s.to_owned(),
                Err(_) => String::from("InvalidName"),
            }
        }
    };
    
    let (nation_id, final_name) = crate::simulation::demographics::spawn_nation(&mut core.nations, race_id, name, cell_id);
    
    if nation_id != usize::MAX && cell_id < core.cells.count {
        core.cells.owner_id[cell_id] = nation_id as i16;
        core.cells.culture_id[cell_id] = nation_id as i16;
        core.cells.religion_id[cell_id] = core.nations.state_religion[nation_id];
        core.cells.population[cell_id] = 500.0;
        core.cells.supply_eff[cell_id] = 1.0;
        core.cells.flags[cell_id] &= !crate::core::constants::FLAG_SLEEPING;
        core.cells.flags[cell_id] |= crate::core::constants::FLAG_ACTIVE;
        
        crate::api::events::push_event(
            "nation_spawned",
            &serde_json::json!({
                "nation_id": nation_id,
                "race_id": race_id,
                "name": final_name,
                "capital_cell": cell_id
            })
        );
        crate::api::events::flush_events(core.event_callback);
    }
    
    nation_id
}

#[no_mangle]
pub extern "C" fn sim_meteor_strike(core: *mut SimulationCore, cell_id: usize, radius: i32) {
    let core = unsafe { &mut *core };
    if cell_id >= core.cells.count { return; }
    
    let affected = crate::world::hex::cells_in_radius(&core.cells, cell_id, radius);
    for idx in affected {
        core.cells.biome[idx] = crate::core::constants::BIOME_VOLCANIC;
        core.cells.population[idx] = 0.0;
        core.cells.building_mask[idx] = 0;
        core.cells.garrison[idx] = 0.0;
    }
    
    crate::api::events::push_event(
        "meteor",
        &serde_json::json!({"cell_id": cell_id, "radius": radius})
    );
    crate::api::events::flush_events(core.event_callback);
}

#[no_mangle]
pub extern "C" fn sim_raise_mountain(core: *mut SimulationCore, cell_id: usize, radius: i32) {
    let core = unsafe { &mut *core };
    if cell_id >= core.cells.count { return; }
    
    let affected = crate::world::hex::cells_in_radius(&core.cells, cell_id, radius);
    for idx in affected {
        core.cells.biome[idx] = crate::core::constants::BIOME_MOUNTAIN;
        core.cells.elevation[idx] = 0.95;
        core.cells.movement_cost[idx] = 3.5;
        core.cells.base_fertility[idx] = 0.1;
    }
    
    crate::api::events::push_event(
        "raise_mountain",
        &serde_json::json!({"cell_id": cell_id, "radius": radius})
    );
    crate::api::events::flush_events(core.event_callback);
}

#[no_mangle]
pub extern "C" fn sim_plague(core: *mut SimulationCore, cell_id: usize, radius: i32) {
    let core = unsafe { &mut *core };
    if cell_id >= core.cells.count { return; }
    
    let affected = crate::world::hex::cells_in_radius(&core.cells, cell_id, radius);
    for idx in affected {
        core.cells.plague_timer[idx] = 10;
    }
    crate::api::events::push_event("plague", &serde_json::json!({"cell_id": cell_id, "radius": radius}));
    crate::api::events::flush_events(core.event_callback);
}

#[no_mangle]
pub extern "C" fn sim_famine(core: *mut SimulationCore, cell_id: usize, radius: i32) {
    let core = unsafe { &mut *core };
    if cell_id >= core.cells.count { return; }
    
    let affected = crate::world::hex::cells_in_radius(&core.cells, cell_id, radius);
    for idx in affected {
        core.cells.famine_timer[idx] = 15;
    }
    crate::api::events::push_event("famine", &serde_json::json!({"cell_id": cell_id, "radius": radius}));
    crate::api::events::flush_events(core.event_callback);
}

#[no_mangle]
pub extern "C" fn sim_bless(core: *mut SimulationCore, cell_id: usize, radius: i32) {
    let core = unsafe { &mut *core };
    if cell_id >= core.cells.count { return; }
    
    let affected = crate::world::hex::cells_in_radius(&core.cells, cell_id, radius);
    for idx in affected {
        core.cells.bless_timer[idx] = 20;
    }
    crate::api::events::push_event("bless", &serde_json::json!({"cell_id": cell_id, "radius": radius}));
    crate::api::events::flush_events(core.event_callback);
}

#[no_mangle]
pub extern "C" fn sim_terraform(core: *mut SimulationCore, cell_id: usize, biome_id: u8, radius: i32) {
    let core = unsafe { &mut *core };
    if cell_id >= core.cells.count { return; }
    
    let affected = crate::world::hex::cells_in_radius(&core.cells, cell_id, radius);
    for idx in affected {
        core.cells.biome[idx] = biome_id;
    }
    crate::api::events::push_event("terraform", &serde_json::json!({"cell_id": cell_id, "biome_id": biome_id, "radius": radius}));
    crate::api::events::flush_events(core.event_callback);
}

// ─── Helpers ───

#[no_mangle]
pub extern "C" fn sim_free_string(s: *mut c_char) {
    if s.is_null() { return; }
    unsafe {
        let _ = CString::from_raw(s);
    }
}

// ─── Phase 9: Season & Disaster Getters ───

#[no_mangle]
pub extern "C" fn sim_get_season(core: *const SimulationCore) -> u8 {
    unsafe { (*core).season }
}

#[no_mangle]
pub extern "C" fn sim_get_current_tick(core: *const SimulationCore) -> u64 {
    unsafe { (*core).scheduler.current_tick }
}

#[no_mangle]
pub extern "C" fn sim_get_drought_buffer(core: *const SimulationCore) -> *const u8 {
    unsafe { (*core).cells.drought_timer.as_ptr() }
}

// ─── Phase 9: Hero Getters ───

#[no_mangle]
pub extern "C" fn sim_get_hero_count(core: *const SimulationCore) -> usize {
    unsafe {
        (*core).heroes.active.iter().filter(|&&a| a).count()
    }
}

#[no_mangle]
pub extern "C" fn sim_get_hero_active_buffer(core: *const SimulationCore) -> *const bool {
    unsafe { (*core).heroes.active.as_ptr() }
}

#[no_mangle]
pub extern "C" fn sim_get_hero_owner_buffer(core: *const SimulationCore) -> *const i16 {
    unsafe { (*core).heroes.owner_id.as_ptr() }
}

#[no_mangle]
pub extern "C" fn sim_get_hero_cell_buffer(core: *const SimulationCore) -> *const usize {
    unsafe { (*core).heroes.cell_id.as_ptr() }
}

#[no_mangle]
pub extern "C" fn sim_get_hero_role_buffer(core: *const SimulationCore) -> *const u8 {
    unsafe { (*core).heroes.role.as_ptr() }
}

// ─── Phase 9: God Tool Commands ───

#[no_mangle]
pub extern "C" fn sim_trigger_earthquake(core: *mut SimulationCore, cell_id: usize, radius: i32) {
    let core = unsafe { &mut *core };
    if cell_id >= core.cells.count { return; }
    
    crate::simulation::disasters::apply_earthquake(
        &mut core.cells, cell_id, radius, core.scheduler.current_tick,
    );
    crate::api::events::flush_events(core.event_callback);
}

#[no_mangle]
pub extern "C" fn sim_trigger_eruption(core: *mut SimulationCore, cell_id: usize, radius: i32) {
    let core = unsafe { &mut *core };
    if cell_id >= core.cells.count { return; }
    
    crate::simulation::disasters::apply_eruption(
        &mut core.cells, &mut core.armies, &mut core.heroes, cell_id, radius,
    );
    crate::api::events::flush_events(core.event_callback);
}

