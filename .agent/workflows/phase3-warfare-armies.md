---
description: "Phase 3: Real Warfare & Armies — Army entities, Lanchester combat, hex movement, army overlay"
---

# Phase 3: Real Warfare & Armies

**Goal**: Replace influence-only expansion with real army entities that move, fight, and conquer.

## Prerequisites
- Phase 1 & 2 completed
- `cargo build --release` succeeds

## Steps

### 3.1 Army Entity Store
1. Create `src/simulation/army.rs`
2. Define `ArmyStore` as SoA:
```rust
pub struct ArmyStore {
    pub count: usize,
    pub active: Vec<bool>,
    pub owner_id: Vec<i16>,       // Which nation owns this army
    pub cell_id: Vec<usize>,      // Current hex position
    pub target_cell: Vec<usize>,  // Target hex (pathfinding destination)
    pub size: Vec<f64>,           // Number of troops
    pub morale: Vec<f32>,         // 0.0-1.0
    pub supply: Vec<f32>,         // 0.0-1.0, degrades away from capital
    pub movement_points: Vec<f32>,// Remaining movement this tick
}
```
3. Add `ArmyStore` to `SimulationCore` in `src/lib.rs`
4. Add army constants to `src/core/constants.rs`: `MAX_ARMIES = 256`
5. Update `src/simulation/mod.rs` to export `army`

### 3.2 Army Recruitment
In `army.rs`, add `tick_recruitment`:
- For each active nation with AI_CONQUER or AI_EXPAND strategy:
  - Find border cells with population > 200
  - Recruit: take 30% of population as army troops, spend gold
  - Create new army entity at that cell
  - Max 4 armies per nation

### 3.3 Army Movement
In `army.rs`, add `tick_army_movement`:
- Each army moves toward `target_cell` along the hex pathfinding flow field
- Movement speed = `nations.mod_movement[owner] / cells.movement_cost[current_cell]`
- Consume movement_points per hex traversed
- If army enters enemy territory → mark cells for combat

### 3.4 Combat Resolution
In `army.rs` or updated `warfare.rs`:
- When two armies occupy the same cell or adjacent cells:
  - Lanchester Square Law: `casualties_A = β × B² × dt`
  - Modifiers: terrain defense, tech bonuses, race combat modifier, fortress bonus
  - Losing army retreats when morale < 0.2 or size < 20% of original
  - Victorious army claims the cell for its nation
- Emit "battle" events with attacker/defender/outcome

### 3.5 Wire into Scheduler
1. Open `src/core/scheduler.rs`
2. Add new phases between Expansion and current Warfare:
   - Phase 5.5: `army::tick_recruitment`
   - Phase 5.6: `army::tick_army_movement`
   - Phase 6 (updated): `army::tick_combat` (replaces old tick_warfare)

### 3.6 Army Visualization
1. Open `frontend/engine/overlay.js`
2. Add army rendering:
   - Request army positions via new FFI buffer or JSON message
   - Draw army tokens (sword icon for small, shield+sword for large)
   - Show army size number next to token
   - Animate movement between hexes (lerp positions)
3. Add combat clash effects: sparks or crossed-sword animation at battle locations

### 3.7 War Declaration
1. In `src/simulation/diplomacy.rs` (or `army.rs`):
   - Nations must set `relations[a][b] = DIPLO_WAR` before armies can enter enemy territory
   - AI automatically declares war when CONQUER strategy targets a specific neighbor
   - Emit "war_declared" event

## Verification
// turbo
1. `cargo build --release` — no errors
2. `npm run dev` → spawn 2+ nations → let them expand until borders meet
3. Verify armies spawn at border cells after ticks advance
4. Verify armies move toward enemy territory
5. Verify combat occurs and cells change ownership
6. Verify toast notifications for battles and war declarations
7. Verify army icons visible on overlay
