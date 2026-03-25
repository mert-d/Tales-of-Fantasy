---
description: "Phase 9: Advanced Simulation — Natural disasters, heroes, seasons, population migration"
---

# Phase 9: Advanced Simulation

**Goal**: Add Dwarf Fortress-level simulation depth with disasters, heroes, seasons, and migration.

## Prerequisites
- Phases 1-6 completed (all core systems working)
- `cargo build --release` succeeds

## Steps

### 9.1 Natural Disasters
1. In `src/core/scheduler.rs`, add a random disaster check each tick:
   - 0.1% chance per tick of a random disaster
   - **Earthquake**: damage buildings in radius, shift elevation slightly
   - **Volcanic Eruption**: if VOLCANIC biome exists, spread lava (VOLCANIC biome) to adjacent cells, destroy everything
   - **Plague**: population-killing wave that spreads between adjacent owned cells over N ticks
   - **Drought**: temporarily set fertility to 0 in a region for 20 ticks
2. Each disaster emits events → toast notifications → VFX (screen shake, flash)
3. God tools can also trigger these manually

### 9.2 Heroes & Legends
1. Create `src/simulation/heroes.rs`
2. Define `HeroStore` as SoA:
   - `name`, `owner_id`, `cell_id`, `hero_type` (WARRIOR, MAGE, EXPLORER, GOVERNOR)
   - `power`, `experience`, `alive`
3. Hero mechanics:
   - Nations with population > 5000 have 5% chance per tick to spawn a hero
   - WARRIOR heroes lead armies → +30% combat strength
   - MAGE heroes boost magic research → +50% mana generation
   - EXPLORER heroes discover hidden resources on their cell
   - GOVERNOR heroes reduce revolt risk in their region
4. Hero death = major event → instability, mourning period
5. Show heroes on overlay as special star icons

### 9.3 Seasons & Climate
1. Add a `season` counter to `SimulationCore` (cycles every 100 ticks: Spring → Summer → Autumn → Winter)
2. Season effects:
   - **Spring**: +20% growth rate
   - **Summer**: +10% growth, drought risk in desert biomes
   - **Autumn**: normal
   - **Winter**: -30% growth in cold biomes, +50% movement cost in snow/tundra, army attrition if low supply
3. Show current season in the time controls panel UI
4. Subtly tint the entire map (warm in summer, cool in winter) via shader uniform

### 9.4 Population Migration
1. In `src/simulation/demographics.rs`:
   - Overcrowded cells (population > 1.2 × carrying_cap) push migrants to adjacent underpopulated cells
   - War zone cells lose population to nearby safe cells (refugees)
   - Prosperous nations (high gold, high stability) attract immigration from poor neighbors
   - Migration preserves culture_id of origin

### 9.5 Historical Chronicle
1. Store major events in a circular buffer (last 200 events)
2. Add a "History" panel to the UI showing a scrollable timeline
3. Events include: nation founded, war declared, alliance formed, tech unlocked, hero born/died, disaster struck

## Verification
1. Run simulation for 500+ ticks → verify seasons cycle (check season display)
2. Verify occasional natural disasters fire and affect the map
3. Verify heroes spawn for large nations and provide their bonuses
4. Verify population migrates from overcrowded cells
5. Check history panel shows chronological event log
