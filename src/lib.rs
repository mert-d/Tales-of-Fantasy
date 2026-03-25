// lib.rs

pub mod core;
pub mod world;
pub mod simulation;
pub mod ai;
pub mod api;

use core::ecs::{CellStore, NationStore};
use core::scheduler::TickScheduler;

pub struct SimulationCore {
    pub seed: u64,
    pub width: usize,
    pub height: usize,
    
    pub cells: CellStore,
    pub nations: NationStore,
    pub armies: simulation::army::ArmyStore,
    pub heroes: simulation::heroes::HeroStore,
    pub season: u8,
    pub scheduler: TickScheduler,

    pub event_callback: Option<api::events::EventCallback>,
}

impl SimulationCore {
    pub fn new(scale: usize, seed: u64) -> Self {
        let width = scale * 256;
        let height = scale * 256;
        let count = width * height;

        let mut cells = CellStore::new(count);
        crate::world::worldgen::generate_world(&mut cells, width, height, seed as u32);

        Self {
            seed,
            width,
            height,
            cells,
            nations: NationStore::new(),
            armies: simulation::army::ArmyStore::new(),
            heroes: simulation::heroes::HeroStore::new(),
            season: crate::core::constants::SEASON_SPRING,
            scheduler: TickScheduler::new(),
            event_callback: None,
        }
    }

    pub fn tick(&mut self) {
        self.scheduler.tick(
            &mut self.cells, &mut self.nations, &mut self.armies,
            &mut self.heroes, &mut self.season, self.event_callback,
        );
    }
}

