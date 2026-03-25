// tests/integration_test.rs
use fantasy_map_simulator::SimulationCore;
use fantasy_map_simulator::api::ffi::*;
use std::ffi::CString;

#[test]
fn test_core_lifecycle_and_tick() {
    // sim_create with scale 1 -> 256x256 map
    let core_raw = sim_create(1, 42);
    assert!(!core_raw.is_null());

    let width = sim_get_map_width(core_raw);
    let height = sim_get_map_height(core_raw);
    assert_eq!(width, 256);
    assert_eq!(height, 256);

    let count = sim_get_cell_count(core_raw);
    assert_eq!(count, 256 * 256);

    // Spawn 2 nations
    let name_orc = CString::new("Orc Horde").unwrap();
    let name_elf = CString::new("Elven Concord").unwrap();

    let id1 = sim_spawn_nation(core_raw, 1000, 3, name_orc.as_ptr());
    let id2 = sim_spawn_nation(core_raw, 2000, 1, name_elf.as_ptr());

    assert_eq!(id1, 0);
    assert_eq!(id2, 1);

    // Initial check: The capital cell got pop = 500
    let pop_ptr = sim_get_population_buffer(core_raw);
    let cap_pop = unsafe { *pop_ptr.add(1000) };
    assert_eq!(cap_pop, 500.0);

    // Tick the simulation 10 times
    for _ in 0..10 {
        sim_tick(core_raw);
    }

    // Check pop changed
    let new_pop = unsafe { *pop_ptr.add(1000) };
    assert!(new_pop != 500.0); // Should shrink or grow towards K

    // Ensure pointers are stable
    let flags_ptr = sim_get_flags_buffer(core_raw);
    let cap_flag = unsafe { *flags_ptr.add(1000) };
    // It should be marked as sleeping or active border depending on expansion
    assert!((cap_flag & fantasy_map_simulator::core::constants::FLAG_SLEEPING) != 0 || 
            (cap_flag & fantasy_map_simulator::core::constants::FLAG_BORDER) != 0);

    sim_destroy(core_raw);
}

#[test]
fn test_army_buffers() {
    let core_raw = sim_create(1, 42);
    
    // Check initial army count is 0
    let army_count = sim_get_army_count(core_raw);
    assert_eq!(army_count, 0);

    // Get buffers to ensure they are valid and don't panic
    let active_ptr = sim_get_army_active_buffer(core_raw);
    let owner_ptr = sim_get_army_owner_buffer(core_raw);
    let size_ptr = sim_get_army_size_buffer(core_raw);
    
    assert!(!active_ptr.is_null());
    assert!(!owner_ptr.is_null());
    assert!(!size_ptr.is_null());

    // Clean up
    sim_destroy(core_raw);
}
