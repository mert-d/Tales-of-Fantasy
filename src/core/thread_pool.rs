// core/thread_pool.rs
use std::sync::Once;
use rayon::ThreadPoolBuilder;

static INIT: Once = Once::new();

pub fn init_thread_pool(num_threads: usize) {
    INIT.call_once(|| {
        if num_threads > 0 {
            let _ = ThreadPoolBuilder::new()
                .num_threads(num_threads)
                .build_global();
        }
    });
}
