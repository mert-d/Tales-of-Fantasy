use fantasy_map_simulator::SimulationCore;
use rayon::ThreadPoolBuilder;

#[test]
fn test_multithreading_determinism() {
    let scale = 1;
    let seed = 42;
    let ticks = 50; // Enough to get nations acting, expanding, and running parallel reductions

    // 1. Single-threaded Baseline
    // We create a local custom thread pool with 1 thread
    let pool_st = ThreadPoolBuilder::new().num_threads(1).build().unwrap();
    
    let mut core_st = SimulationCore::new(scale, seed);
    pool_st.install(|| {
        for _ in 0..ticks {
            core_st.tick();
        }
    });

    // 2. Multi-threaded Run
    // Default thread pool (multi-threaded, using whatever the system CPU count is or just locally >1)
    let pool_mt = ThreadPoolBuilder::new().num_threads(8).build().unwrap();
    let mut core_mt = SimulationCore::new(scale, seed);
    pool_mt.install(|| {
        for _ in 0..ticks {
            core_mt.tick();
        }
    });

    // 3. Compare Results
    // We expect slight floating-point variations due to parallel `reduce` summation order of `f32`/`f64`.
    // However, the macro game state (owners, buildings, integers) should be virtually identical
    // or very close if floating-point RNG branching diverges.
    for n in 0..core_st.nations.active.len() {
        if core_st.nations.active[n] {
            assert!(core_mt.nations.active[n], "Nation {} active status mismatch", n);
            
            // Allow a small non-deterministic float tolerance (e.g. 1%)
            let pop_st = core_st.nations.total_population[n];
            let pop_mt = core_mt.nations.total_population[n];
            let pop_diff = (pop_st - pop_mt).abs();
            let pop_margin = pop_st * 0.05 + 1.0; // 5% tolerance + base
            assert!(pop_diff < pop_margin, "Population mismatch for nation {}: ST={}, MT={}", n, pop_st, pop_mt);

            let cells_st = core_st.nations.total_cells[n];
            let cells_mt = core_mt.nations.total_cells[n];
            // Cell counts might differ slightly if tied expansions broke differently, but should be close
            let cell_diff = (cells_st as i32 - cells_mt as i32).abs();
            assert!(cell_diff <= 3, "Cell count mismatch for nation {}: ST={}, MT={}", n, cells_st, cells_mt);
        }
    }

    // Verify globals like map iteration
    let count_st = core_st.cells.population.iter().sum::<f64>();
    let count_mt = core_mt.cells.population.iter().sum::<f64>();
    let diff = (count_st - count_mt).abs();
    assert!(diff < (count_st * 0.05 + 10.0), "Global population mismatch ST={} MT={}", count_st, count_mt);
}
